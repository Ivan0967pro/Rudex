"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const zlib = require("zlib");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".avif",
  ".mp4",
  ".webm",
  ".ogg",
  ".opus",
  ".mp3",
  ".m4a",
  ".flac",
  ".aac",
  ".woff2",
  ".zip",
  ".7z",
  ".gz",
  ".pdf",
]);

const MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024;
const MAX_FULL_LOG_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_ARTIFACTS_BYTES = 150 * 1024 * 1024;
const INLINE_TRANSCRIPT_READ_BYTES = 8 * 1024 * 1024;
const STREAM_DEFLATE_MEM_CAP_BYTES = 16 * 1024 * 1024;
const STREAM_HIGH_WATER_MARK = 64 * 1024;
const LOG_SLICE_BYTES = 256 * 1024;
const MAX_BRAIN_CANDIDATES = 60;

const ZIP32_MAX_ENTRIES = 0xfffe;
const ZIP32_MAX_UINT32 = 0xfffffffe;
const ZIP_UTF8_FLAG = 0x0800;
const ZIP_VERSION_MADE_BY_UNIX = 0x0314;
const ZIP_VERSION_NEEDED = 20;
const POSIX_FILE_EXTERNAL_ATTR = (0o100644 << 16) >>> 0;
const POSIX_EXEC_EXTERNAL_ATTR = (0o100755 << 16) >>> 0;

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

const HAS_NATIVE_CRC32 = typeof zlib.crc32 === "function";

function crc32Update(crc, buf) {
  if (HAS_NATIVE_CRC32) {
    return (~zlib.crc32(buf, (~crc) >>> 0)) >>> 0;
  }
  let c = crc >>> 0;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return c >>> 0;
}

function crc32(buf) {
  const b = toRawBuffer(buf);
  if (HAS_NATIVE_CRC32) {
    return zlib.crc32(b) >>> 0;
  }
  return (crc32Update(0xffffffff, b) ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(dateObj) {
  const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
  const year = Math.max(1980, Math.min(2107, d.getFullYear()));
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = d.getHours();
  const minutes = d.getMinutes();
  const seconds = Math.floor(d.getSeconds() / 2);
  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function normalizeZipEntryName(rawName) {
  let s = String(rawName || "").replace(/^[a-zA-Z]:/, "");
  s = s.replace(/\\/g, "/");
  const parts = s
    .split("/")
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .map((seg) => seg.replace(/[:*?"<>|\x00-\x1f]/g, "_"))
    .filter((seg) => seg && seg !== "." && seg !== "..");
  return parts.join("/");
}

function makeUniqueEntryName(rawName, seenLowerSet) {
  const clean = normalizeZipEntryName(rawName) || "file.bin";
  const lowerClean = clean.toLowerCase();
  if (!seenLowerSet.has(lowerClean)) {
    seenLowerSet.add(lowerClean);
    return clean;
  }
  const dotIdx = clean.lastIndexOf(".");
  const slashIdx = clean.lastIndexOf("/");
  const hasExt = dotIdx > slashIdx + 1 && dotIdx > 0;
  const base = hasExt ? clean.slice(0, dotIdx) : clean;
  const ext = hasExt ? clean.slice(dotIdx) : "";
  let n = 2;
  let candidate = `${base} (${n})${ext}`;
  while (seenLowerSet.has(candidate.toLowerCase())) {
    n++;
    candidate = `${base} (${n})${ext}`;
  }
  seenLowerSet.add(candidate.toLowerCase());
  return candidate;
}

function shouldStoreUncompressed(entryName) {
  const dot = entryName.lastIndexOf(".");
  if (dot === -1) return false;
  return STORE_EXTENSIONS.has(entryName.slice(dot).toLowerCase());
}

function assertZip32EntryLimits(entryCount, offset, compSize, uncompSize, nameLen) {
  if (entryCount >= ZIP32_MAX_ENTRIES) {
    throw new Error(`ZIP32 entry limit exceeded (max ${ZIP32_MAX_ENTRIES})`);
  }
  if (nameLen > 0xffff) {
    throw new Error(`ZIP entry filename too long (${nameLen} bytes)`);
  }
  if (compSize > ZIP32_MAX_UINT32 || uncompSize > ZIP32_MAX_UINT32) {
    throw new Error(`ZIP32 single file size limit exceeded (${uncompSize} bytes)`);
  }
  if (offset > ZIP32_MAX_UINT32 || offset + 30 + nameLen + compSize > ZIP32_MAX_UINT32) {
    throw new Error("ZIP32 4GB archive offset limit exceeded");
  }
}

function assertZip32ArchiveLimits(entryCount, centralDirSize, centralOffset) {
  if (entryCount > ZIP32_MAX_ENTRIES) {
    throw new Error(`ZIP32 entry count limit exceeded (${entryCount})`);
  }
  if (centralDirSize > ZIP32_MAX_UINT32) {
    throw new Error(`ZIP32 central directory size limit exceeded (${centralDirSize})`);
  }
  if (centralOffset > ZIP32_MAX_UINT32) {
    throw new Error(`ZIP32 central directory offset limit exceeded (${centralOffset})`);
  }
}

function buildLocalHeader(nameLen, method, dosTime, dosDate, crc, compSize, uncompSize) {
  const hdr = Buffer.alloc(30);
  hdr.writeUInt32LE(0x04034b50, 0);
  hdr.writeUInt16LE(ZIP_VERSION_NEEDED, 4);
  hdr.writeUInt16LE(ZIP_UTF8_FLAG, 6);
  hdr.writeUInt16LE(method, 8);
  hdr.writeUInt16LE(dosTime, 10);
  hdr.writeUInt16LE(dosDate, 12);
  hdr.writeUInt32LE(crc >>> 0, 14);
  hdr.writeUInt32LE(compSize >>> 0, 18);
  hdr.writeUInt32LE(uncompSize >>> 0, 22);
  hdr.writeUInt16LE(nameLen, 26);
  hdr.writeUInt16LE(0, 28);
  return hdr;
}

function buildCentralHeader(nameLen, method, dosTime, dosDate, crc, compSize, uncompSize, offset, isExec) {
  const hdr = Buffer.alloc(46);
  hdr.writeUInt32LE(0x02014b50, 0);
  hdr.writeUInt16LE(ZIP_VERSION_MADE_BY_UNIX, 4);
  hdr.writeUInt16LE(ZIP_VERSION_NEEDED, 6);
  hdr.writeUInt16LE(ZIP_UTF8_FLAG, 8);
  hdr.writeUInt16LE(method, 10);
  hdr.writeUInt16LE(dosTime, 12);
  hdr.writeUInt16LE(dosDate, 14);
  hdr.writeUInt32LE(crc >>> 0, 16);
  hdr.writeUInt32LE(compSize >>> 0, 20);
  hdr.writeUInt32LE(uncompSize >>> 0, 24);
  hdr.writeUInt16LE(nameLen, 28);
  hdr.writeUInt16LE(0, 30);
  hdr.writeUInt16LE(0, 32);
  hdr.writeUInt16LE(0, 34);
  hdr.writeUInt16LE(0, 36);
  hdr.writeUInt32LE(isExec ? POSIX_EXEC_EXTERNAL_ATTR : POSIX_FILE_EXTERNAL_ATTR, 38);
  hdr.writeUInt32LE(offset >>> 0, 42);
  return hdr;
}

function buildEocd(entryCount, centralDirSize, centralOffset, comment) {
  let commentBuf = Buffer.alloc(0);
  if (comment) {
    const raw = Buffer.from(String(comment), "utf8");
    if (raw.length <= 0xffff) {
      commentBuf = raw;
    } else {
      let end = 0xffff;
      while (end > 0 && (raw[end] & 0xc0) === 0x80) end -= 1;
      commentBuf = raw.subarray(0, end);
    }
  }
  const eocd = Buffer.alloc(22 + commentBuf.length);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entryCount, 8);
  eocd.writeUInt16LE(entryCount, 10);
  eocd.writeUInt32LE(centralDirSize >>> 0, 12);
  eocd.writeUInt32LE(centralOffset >>> 0, 16);
  eocd.writeUInt16LE(commentBuf.length, 20);
  if (commentBuf.length > 0) commentBuf.copy(eocd, 22);
  return eocd;
}

function isExecutableEntryName(entryName, explicitExec) {
  if (typeof explicitExec === "boolean") return explicitExec;
  return /\.sh$/i.test(entryName) || /(?:^|\/)(?:rudex-pc-unix|rudex-ssh|rudex-phone|rudex-motion|rudex-edit-cli|nb3-layers|prepare-s8|install|uninstall|rudex-hook|rudex-recovery|guide|bridge|chrome-devtools-launcher)\.m?js$/i.test(entryName);
}

function toRawBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  return Buffer.from(typeof data === "string" ? data : String(data ?? ""), "utf8");
}

function createZipBuffer(entries, mtime, opts = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const seenLower = new Set();
  const localChunks = [];
  const centralChunks = [];
  let centralDirSize = 0;
  let entryCount = 0;
  let offset = 0;

  for (const item of list) {
    if (!item) continue;
    const name = makeUniqueEntryName(item.name, seenLower);
    const nameBuf = Buffer.from(name, "utf8");
    const entryMtime = item.mtime || mtime || new Date();
    const { dosTime, dosDate } = toDosTimeDate(entryMtime);

    let rawBuf;
    if (item.data === undefined && typeof item.filePath === "string" && item.filePath) {
      rawBuf = fs.readFileSync(item.filePath);
    } else {
      rawBuf = toRawBuffer(item.data);
    }

    const crc = crc32(rawBuf);
    let method = 0;
    let payloadBuf = rawBuf;

    if (rawBuf.length > 0 && !shouldStoreUncompressed(name)) {
      const deflated = zlib.deflateRawSync(rawBuf, { level: 6 });
      if (deflated.length < rawBuf.length) {
        method = 8;
        payloadBuf = deflated;
      }
    }

    assertZip32EntryLimits(entryCount, offset, payloadBuf.length, rawBuf.length, nameBuf.length);

    const localHeader = buildLocalHeader(
      nameBuf.length,
      method,
      dosTime,
      dosDate,
      crc,
      payloadBuf.length,
      rawBuf.length
    );
    localChunks.push(localHeader, nameBuf, payloadBuf);

    const centralHeader = buildCentralHeader(
      nameBuf.length,
      method,
      dosTime,
      dosDate,
      crc,
      payloadBuf.length,
      rawBuf.length,
      offset,
      isExecutableEntryName(name, item.executable)
    );
    centralChunks.push(centralHeader, nameBuf);
    centralDirSize += 46 + nameBuf.length;
    offset += 30 + nameBuf.length + payloadBuf.length;
    entryCount++;
  }

  assertZip32ArchiveLimits(entryCount, centralDirSize, offset);

  const centralDirBuf = Buffer.concat(centralChunks, centralDirSize);
  const eocd = buildEocd(entryCount, centralDirSize, offset, opts && opts.comment);

  return Buffer.concat([...localChunks, centralDirBuf, eocd]);
}

function deflateRawAsync(buf, level = 6) {
  return new Promise((resolve, reject) => {
    zlib.deflateRaw(buf, { level }, (err, res) => {
      if (err) reject(err);
      else resolve(res);
    });
  });
}

function measureFileCrcAndSize(filePath, maxBytes) {
  if (typeof maxBytes === "number" && Number.isFinite(maxBytes) && maxBytes <= 0) {
    return Promise.resolve({ crc: 0, size: 0 });
  }
  return new Promise((resolve, reject) => {
    let crcState = 0xffffffff;
    let size = 0;
    const streamOpts = { highWaterMark: STREAM_HIGH_WATER_MARK };
    if (typeof maxBytes === "number" && Number.isFinite(maxBytes) && maxBytes > 0) {
      streamOpts.end = maxBytes - 1;
    }
    const rs = fs.createReadStream(filePath, streamOpts);
    rs.on("data", (chunk) => {
      crcState = crc32Update(crcState, chunk);
      size += chunk.length;
    });
    rs.on("error", reject);
    rs.on("end", () => {
      resolve({
        crc: (crcState ^ 0xffffffff) >>> 0,
        size,
      });
    });
  });
}

async function prepareDiskEntryPayload(filePath, allowDeflate, spillPath, snapshotBytes, level = 6) {
  const hasSnapshot = typeof snapshotBytes === "number" && Number.isFinite(snapshotBytes) && snapshotBytes >= 0;
  if (hasSnapshot && snapshotBytes === 0) {
    return { method: 0, crc: 0, compSize: 0, uncompSize: 0, chunks: null, spillFile: null };
  }
  if (!allowDeflate) {
    let crcState = 0xffffffff;
    let uncompSize = 0;
    let chunks = [];
    let spillStream = null;
    let usedSpill = false;
    const rsOpts = { highWaterMark: STREAM_HIGH_WATER_MARK };
    if (hasSnapshot && snapshotBytes > 0) {
      rsOpts.end = snapshotBytes - 1;
    }
    const waitForStreamEvent = (stream, okEvent) => new Promise((res, rej) => {
      const onOk = () => {
        stream.removeListener("error", onErr);
        res();
      };
      const onErr = (err) => {
        stream.removeListener(okEvent, onOk);
        rej(err);
      };
      stream.once(okEvent, onOk);
      stream.once("error", onErr);
    });
    const rs = fs.createReadStream(filePath, rsOpts);
    try {
      for await (const chunk of rs) {
        crcState = crc32Update(crcState, chunk);
        uncompSize += chunk.length;
        if (!usedSpill && uncompSize <= STREAM_DEFLATE_MEM_CAP_BYTES) {
          chunks.push(chunk);
        } else {
          if (!usedSpill) {
            usedSpill = true;
            spillStream = fs.createWriteStream(spillPath, { mode: 0o600 });
            for (const prev of chunks) {
              if (!spillStream.write(prev)) {
                await waitForStreamEvent(spillStream, "drain");
              }
            }
            chunks = [];
          }
          if (!spillStream.write(chunk)) {
            await waitForStreamEvent(spillStream, "drain");
          }
        }
      }
      if (usedSpill && spillStream) {
        const closePromise = waitForStreamEvent(spillStream, "close");
        spillStream.end();
        await closePromise;
      }
    } catch (err) {
      rs.destroy();
      if (spillStream && !spillStream.closed) spillStream.destroy();
      if (usedSpill) await fs.promises.unlink(spillPath).catch(() => {});
      throw err;
    }
    const crc = (crcState ^ 0xffffffff) >>> 0;
    return {
      method: 0,
      crc,
      compSize: uncompSize,
      uncompSize,
      chunks: uncompSize === 0 || usedSpill ? null : chunks,
      spillFile: uncompSize > 0 && usedSpill ? spillPath : null,
    };
  }

  let crcState = 0xffffffff;
  let uncompSize = 0;
  let compSize = 0;
  let chunks = [];
  let rawChunks = [];
  let spillStream = null;
  let usedSpill = false;

  const rsOpts = { highWaterMark: STREAM_HIGH_WATER_MARK };
  if (hasSnapshot && snapshotBytes > 0) {
    rsOpts.end = snapshotBytes - 1;
  }
  const rs = fs.createReadStream(filePath, rsOpts);
  // Smaller deflate blocks adapt to the different PE sections in the two
  // Windows helpers. Keep normal chat exports at zlib's default memory level.
  const memLevel = level === 9 && /Interop\.UIAutomationClient\.dll$/i.test(filePath) ? 4
    : level === 9 && /rudex-pc\.exe$/i.test(filePath) ? 6 : 8;
  const deflater = zlib.createDeflateRaw({ level, memLevel });

  rs.on("data", (chunk) => {
    crcState = crc32Update(crcState, chunk);
    uncompSize += chunk.length;
    if (rawChunks !== null) {
      if (uncompSize <= STREAM_DEFLATE_MEM_CAP_BYTES) {
        rawChunks.push(chunk);
      } else {
        rawChunks = null;
      }
    }
  });

  const pipePromise = new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      rs.destroy();
      deflater.destroy();
      if (spillStream && !spillStream.closed) {
        let doneClose = false;
        const finishReject = () => {
          if (doneClose) return;
          doneClose = true;
          reject(err);
        };
        spillStream.once("close", finishReject);
        setTimeout(finishReject, 500).unref();
        spillStream.destroy();
      } else {
        reject(err);
      }
    };

    rs.on("error", fail);
    deflater.on("error", fail);
    rs.pipe(deflater);

    deflater.on("data", (c) => {
      if (settled) return;
      compSize += c.length;
      if (!usedSpill && compSize <= STREAM_DEFLATE_MEM_CAP_BYTES) {
        chunks.push(c);
        return;
      }
      if (!usedSpill) {
        usedSpill = true;
        spillStream = fs.createWriteStream(spillPath, { mode: 0o600 });
        spillStream.on("error", fail);
        let ok = true;
        for (const prev of chunks) {
          ok = spillStream.write(prev) && ok;
        }
        chunks = [];
        ok = spillStream.write(c) && ok;
        if (!ok) {
          deflater.pause();
          spillStream.once("drain", () => {
            if (!settled) deflater.resume();
          });
        }
        return;
      }
      if (!spillStream.write(c)) {
        deflater.pause();
        spillStream.once("drain", () => {
          if (!settled) deflater.resume();
        });
      }
    });

    deflater.on("end", () => {
      if (settled) return;
      if (usedSpill && spillStream) {
        spillStream.once("close", () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        });
        spillStream.end();
      } else {
        settled = true;
        resolve();
      }
    });
  });

  try {
    await pipePromise;
  } catch (err) {
    if (usedSpill) {
      await fs.promises.unlink(spillPath).catch(() => {});
    }
    throw err;
  }

  const crc = (crcState ^ 0xffffffff) >>> 0;
  if (uncompSize === 0 || compSize >= uncompSize) {
    chunks = [];
    if (usedSpill) {
      await fs.promises.unlink(spillPath).catch(() => {});
    }
    return {
      method: 0,
      crc,
      compSize: uncompSize,
      uncompSize,
      chunks: uncompSize === 0 ? null : rawChunks,
      spillFile: null,
    };
  }
  rawChunks = null;

  return {
    method: 8,
    crc,
    compSize,
    uncompSize,
    chunks: usedSpill ? null : chunks,
    spillFile: usedSpill ? spillPath : null,
  };
}

function createStreamWriter(outStream) {
  let streamError = null;
  const onFatalError = (err) => {
    if (!streamError) streamError = err;
  };
  outStream.on("error", onFatalError);

  function ensureAlive() {
    if (streamError) throw streamError;
    if (outStream.destroyed || outStream.writableEnded) {
      throw new Error("Output write stream closed unexpectedly");
    }
  }

  function writeChunk(chunk) {
    ensureAlive();
    if (!chunk || chunk.length === 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let done = false;
      const cleanup = () => {
        outStream.off("error", onErr);
        outStream.off("drain", onDrain);
        outStream.off("close", onClose);
      };
      const onErr = (err) => {
        if (done) return;
        done = true;
        cleanup();
        reject(err);
      };
      const onClose = () => {
        if (done) return;
        done = true;
        cleanup();
        reject(streamError || new Error("Output stream closed before draining"));
      };
      const onDrain = () => {
        if (done) return;
        done = true;
        cleanup();
        resolve();
      };
      outStream.once("error", onErr);
      outStream.once("close", onClose);
      const ok = outStream.write(chunk);
      if (ok) {
        done = true;
        cleanup();
        resolve();
      } else {
        outStream.once("drain", onDrain);
      }
    });
  }

  function endAndClose() {
    if (streamError) return Promise.reject(streamError);
    if (outStream.closed) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let done = false;
      const cleanup = () => {
        outStream.off("error", onErr);
        outStream.off("close", onClose);
      };
      const onErr = (err) => {
        if (done) return;
        done = true;
        cleanup();
        reject(err);
      };
      const onClose = () => {
        if (done) return;
        done = true;
        cleanup();
        if (streamError) reject(streamError);
        else resolve();
      };
      outStream.once("error", onErr);
      outStream.once("close", onClose);
      outStream.end();
    });
  }

  function destroyAndWait() {
    if (outStream.closed || outStream.destroyed) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        outStream.removeListener("close", done);
        resolve();
      };
      const timer = setTimeout(done, 500);
      if (timer && typeof timer.unref === "function") timer.unref();
      outStream.once("close", done);
      outStream.destroy();
    });
  }

  return { ensureAlive, writeChunk, endAndClose, destroyAndWait };
}

async function pipeFileToWriter(filePath, writer, expectedBytes, expectedCrc) {
  if (expectedBytes === 0) return;
  let streamed = 0;
  const checkCrc = typeof expectedCrc === "number" && Number.isFinite(expectedCrc);
  let crcState = 0xffffffff;
  const rs = fs.createReadStream(filePath, {
    highWaterMark: STREAM_HIGH_WATER_MARK,
    end: expectedBytes - 1,
  });
  try {
    for await (const chunk of rs) {
      writer.ensureAlive();
      streamed += chunk.length;
      if (streamed > expectedBytes) {
        throw new Error(`File grew while streaming into ZIP: ${filePath}`);
      }
      if (checkCrc) {
        crcState = crc32Update(crcState, chunk);
      }
      await writer.writeChunk(chunk);
    }
    if (streamed !== expectedBytes) {
      throw new Error(`File size changed while streaming into ZIP: ${filePath}`);
    }
    if (checkCrc && ((crcState ^ 0xffffffff) >>> 0) !== (expectedCrc >>> 0)) {
      throw new Error(`File content changed while streaming into ZIP (CRC-32 mismatch): ${filePath}`);
    }
  } finally {
    rs.destroy();
  }
}

async function writeZipFile(outPath, entries, mtime, opts = {}) {
  if (!outPath) {
    throw new Error("outPath is required for writeZipFile");
  }
  const list = Array.isArray(entries) ? entries : [];
  await fs.promises.mkdir(path.dirname(outPath), { recursive: true });

  const tmpToken = `${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
  const tmpOutPath = `${outPath}.rudex-zip-${tmpToken}.tmp`;
  const outStream = fs.createWriteStream(tmpOutPath, { highWaterMark: STREAM_HIGH_WATER_MARK, mode: 0o600 });
  const writer = createStreamWriter(outStream);
  const seenLower = new Set();
  const centralChunks = [];
  let centralDirSize = 0;
  let entryCount = 0;
  let offset = 0;
  const spillBase = `${outPath}.part-${tmpToken}.tmp`;

  try {
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item) continue;

      const name = makeUniqueEntryName(item.name, seenLower);
      const nameBuf = Buffer.from(name, "utf8");
      const isDiskEntry = item.data === undefined && typeof item.filePath === "string" && item.filePath;

      if (isDiskEntry) {
        let fallbackStat = null;
        if (!item.mtime && !mtime) {
          fallbackStat = await fs.promises.stat(item.filePath);
        }
        const entryMtime = item.mtime || mtime || (fallbackStat && fallbackStat.mtime) || new Date();
        const { dosTime, dosDate } = toDosTimeDate(entryMtime);
        const allowDeflate = !shouldStoreUncompressed(name);
        const snapSize = typeof item.size === "number" && Number.isFinite(item.size) && item.size >= 0 ? item.size : undefined;
        const payload = await prepareDiskEntryPayload(item.filePath, allowDeflate, `${spillBase}.${i}`, snapSize, opts.compressionLevel);

        try {
          assertZip32EntryLimits(entryCount, offset, payload.compSize, payload.uncompSize, nameBuf.length);

          const localHeader = buildLocalHeader(
            nameBuf.length,
            payload.method,
            dosTime,
            dosDate,
            payload.crc,
            payload.compSize,
            payload.uncompSize
          );
          await writer.writeChunk(localHeader);
          await writer.writeChunk(nameBuf);

          if (payload.chunks) {
            for (const c of payload.chunks) {
              await writer.writeChunk(c);
            }
            payload.chunks = null;
          } else if (payload.spillFile) {
            await pipeFileToWriter(payload.spillFile, writer, payload.compSize, payload.method === 0 ? payload.crc : undefined);
          } else if (payload.compSize > 0) {
            await pipeFileToWriter(item.filePath, writer, payload.compSize, payload.method === 0 ? payload.crc : undefined);
          }

          const centralHeader = buildCentralHeader(
            nameBuf.length,
            payload.method,
            dosTime,
            dosDate,
            payload.crc,
            payload.compSize,
            payload.uncompSize,
            offset,
            isExecutableEntryName(name, item.executable)
          );
          centralChunks.push(centralHeader, nameBuf);
          centralDirSize += 46 + nameBuf.length;
          offset += 30 + nameBuf.length + payload.compSize;
          entryCount++;
        } finally {
          if (payload.spillFile) {
            await fs.promises.unlink(payload.spillFile).catch(() => {});
          }
        }
      } else {
        const entryMtime = item.mtime || mtime || new Date();
        const { dosTime, dosDate } = toDosTimeDate(entryMtime);
        let rawBuf = toRawBuffer(item.data);
        const uncompSize = rawBuf.length;
        const crc = crc32(rawBuf);
        let method = 0;
        let payloadBuf = rawBuf;

        if (uncompSize > 0 && !shouldStoreUncompressed(name)) {
          const deflated = await deflateRawAsync(rawBuf, opts.compressionLevel);
          if (deflated.length < uncompSize) {
            method = 8;
            payloadBuf = deflated;
          }
        }

        const compSize = payloadBuf.length;
        assertZip32EntryLimits(entryCount, offset, compSize, uncompSize, nameBuf.length);

        const localHeader = buildLocalHeader(
          nameBuf.length,
          method,
          dosTime,
          dosDate,
          crc,
          compSize,
          uncompSize
        );
        await writer.writeChunk(localHeader);
        await writer.writeChunk(nameBuf);
        if (compSize > 0) {
          await writer.writeChunk(payloadBuf);
        }
        rawBuf = null;
        payloadBuf = null;

        const centralHeader = buildCentralHeader(
          nameBuf.length,
          method,
          dosTime,
          dosDate,
          crc,
          compSize,
          uncompSize,
          offset,
          isExecutableEntryName(name, item.executable)
        );
        centralChunks.push(centralHeader, nameBuf);
        centralDirSize += 46 + nameBuf.length;
        offset += 30 + nameBuf.length + compSize;
        entryCount++;
      }
    }

    assertZip32ArchiveLimits(entryCount, centralDirSize, offset);

    for (const c of centralChunks) {
      await writer.writeChunk(c);
    }
    const eocd = buildEocd(entryCount, centralDirSize, offset, opts && opts.comment);
    await writer.writeChunk(eocd);
    await writer.endAndClose();

    try {
      await fs.promises.rename(tmpOutPath, outPath);
    } catch (_rnErr) {
      await fs.promises.copyFile(tmpOutPath, outPath);
      await fs.promises.unlink(tmpOutPath).catch(() => {});
    }

    return offset + centralDirSize + eocd.length;
  } catch (err) {
    await writer.destroyAndWait().catch(() => {});
    await fs.promises.unlink(tmpOutPath).catch(() => {});
    throw err;
  }
}

function normalizePromptCompare(str) {
  return String(str || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120);
}

function normalizeLocale(locale) {
  return String(locale || "ru").trim().toLowerCase().startsWith("en") ? "en" : "ru";
}

function extractMediaInfo(item) {
  if (!item) return { raw: "", basename: "" };
  if (typeof item === "string") {
    const norm = item.trim().replace(/\\/g, "/");
    return { raw: norm, basename: norm ? path.posix.basename(norm) : "" };
  }
  const raw = String(item.uri || item.path || item.name || item.fileName || "").trim();
  const norm = raw.replace(/\\/g, "/");
  return { raw: norm, basename: norm ? path.posix.basename(norm) : "" };
}

function buildLookupMap(src) {
  const exact = new Map();
  const lower = new Map();
  if (!src) return { exact, lower };
  const entries = src instanceof Map ? src.entries() : Object.entries(src);
  for (const [k, v] of entries) {
    if (!k || !v) continue;
    const key = String(k).replace(/\\/g, "/");
    const val = String(v).replace(/\\/g, "/");
    if (!exact.has(key)) exact.set(key, val);
    const lk = key.toLowerCase();
    if (!lower.has(lk)) lower.set(lk, val);
  }
  return { exact, lower };
}

function resolveFromLookup(key, lookup) {
  if (!key) return "";
  if (lookup.exact.has(key)) return lookup.exact.get(key);
  const lk = key.toLowerCase();
  if (lookup.lower.has(lk)) return lookup.lower.get(lk);
  return "";
}

function resolveMediaPath(info, attachLookup, artifactLookup, allowArtifactLookup) {
  const rawLower = info.raw.toLowerCase();
  const uploadMarker = "/.user_uploaded/";
  const markerIdx = rawLower.indexOf(uploadMarker);
  let uploadRel = "";
  if (markerIdx !== -1) {
    uploadRel = info.raw.slice(markerIdx + uploadMarker.length).replace(/^\/+/, "");
  } else if (rawLower.startsWith(".user_uploaded/")) {
    uploadRel = info.raw.slice(".user_uploaded/".length).replace(/^\/+/, "");
  }
  if (uploadRel) {
    const byRel = resolveFromLookup(uploadRel, attachLookup);
    if (byRel) return byRel;
  }

  const byAttachBase = resolveFromLookup(info.basename, attachLookup);
  if (byAttachBase) return byAttachBase;

  if (allowArtifactLookup && artifactLookup) {
    const byArtifactBase = resolveFromLookup(info.basename, artifactLookup);
    if (byArtifactBase) return byArtifactBase;
  }

  return `attachments/${info.basename}`;
}

function formatMarkdownLink(label, targetPath) {
  const safeLabel = String(label || "file").replace(/[\[\]]/g, "\\$&");
  const safeTarget = /[\s()<>]/.test(targetPath) ? `<${targetPath}>` : targetPath;
  return `[${safeLabel}](${safeTarget})`;
}

function createTranscriptFormatterState(opts = {}) {
  const isEn = normalizeLocale(opts.locale) === "en";
  const title = opts.title ? String(opts.title).trim() : "";
  const blocks = [];
  const counts = { messages: 0, userMessages: 0, agentResponses: 0 };

  blocks.push(`# ${title || (isEn ? "Rudex Studio Chat Export" : "Rudex Studio — Экспорт чата")}`);
  blocks.push("");
  if (opts.chatKey) blocks.push(`- **Chat Key:** \`${opts.chatKey}\``);
  if (opts.modelName) blocks.push(`- **Model:** ${opts.modelName}`);
  blocks.push(`- **Exported At:** ${new Date().toISOString()}`);
  blocks.push("");
  blocks.push("---");
  blocks.push("");

  return {
    blocks,
    counts,
    isEn,
    includeThinking: Boolean(opts.includeThinking),
    attachLookup: buildLookupMap(opts.attachmentMap),
    artifactLookup: buildLookupMap(opts.artifactMap),
  };
}

function processTranscriptLine(line, state) {
  const trimmed = line.trim();
  if (!trimmed) return;
  let obj;
  try {
    obj = JSON.parse(trimmed);
  } catch {
    return;
  }
  if (!obj || typeof obj !== "object") return;

  const { blocks, counts, isEn, includeThinking, attachLookup, artifactLookup } = state;
  const ts = obj.created_at ? ` _(${obj.created_at})_` : "";
  const mediaInfos = Array.isArray(obj.media)
    ? obj.media.map(extractMediaInfo).filter((m) => Boolean(m.basename))
    : [];

  if (obj.type === "USER_INPUT") {
    counts.userMessages++;
    counts.messages++;
    blocks.push(`## ${isEn ? "User" : "Пользователь"}${ts}`);
    blocks.push("");
    if (obj.content) blocks.push(String(obj.content).trim());
    if (mediaInfos.length > 0) {
      blocks.push("");
      const links = mediaInfos.map((m) =>
        formatMarkdownLink(m.basename, resolveMediaPath(m, attachLookup, null, false))
      );
      blocks.push(`${isEn ? "Attachments" : "Вложения"}: ` + links.join(", "));
    }
    blocks.push("");
    blocks.push("---");
    blocks.push("");
  } else if (obj.type === "PLANNER_RESPONSE") {
    const content = typeof obj.content === "string" ? obj.content.trim() : "";
    const toolCalls = Array.isArray(obj.tool_calls) ? obj.tool_calls : [];
    const thinking = typeof obj.thinking === "string" ? obj.thinking.trim() : "";
    if (!content && toolCalls.length === 0 && (!includeThinking || !thinking) && mediaInfos.length === 0) {
      return;
    }

    counts.agentResponses++;
    counts.messages++;
    blocks.push(`## ${isEn ? "Agent" : "Агент"}${ts}`);
    blocks.push("");
    if (includeThinking && thinking) {
      blocks.push(`<details><summary>${isEn ? "Thinking" : "Размышления"}</summary>`);
      blocks.push("");
      blocks.push(thinking);
      blocks.push("");
      blocks.push("</details>");
      blocks.push("");
    }
    if (content) {
      blocks.push(content);
      blocks.push("");
    }
    if (toolCalls.length > 0) {
      const names = toolCalls
        .map((tc) => (tc && (tc.name || (tc.function && tc.function.name))) || "tool")
        .slice(0, 24);
      blocks.push(
        `> ${isEn ? "Tool calls" : "Вызовы инструментов"} (${toolCalls.length}): ${names.map((n) => `\`${n}\``).join(", ")}`
      );
      blocks.push("");
    }
    if (mediaInfos.length > 0) {
      const links = mediaInfos.map((m) =>
        formatMarkdownLink(m.basename, resolveMediaPath(m, attachLookup, artifactLookup, true))
      );
      blocks.push(`${isEn ? "Media" : "Медиа"}: ` + links.join(", "));
      blocks.push("");
    }
    blocks.push("---");
    blocks.push("");
  } else if (obj.type === "ERROR_MESSAGE") {
    const content = typeof obj.content === "string" ? obj.content.trim() : "";
    if (!content) return;
    counts.messages++;
    blocks.push(`## ${isEn ? "System Error" : "Ошибка системы"}${ts}`);
    blocks.push("");
    blocks.push(content);
    blocks.push("");
    blocks.push("---");
    blocks.push("");
  }
}

function formatTranscriptToMarkdown(jsonlText, opts = {}) {
  const state = createTranscriptFormatterState(opts);
  const lines = String(jsonlText || "").split(/\r?\n/);
  for (const line of lines) {
    processTranscriptLine(line, state);
  }
  return { markdown: state.blocks.join("\n"), counts: state.counts };
}

async function streamTranscriptToMarkdown(filePath, opts = {}) {
  const state = createTranscriptFormatterState(opts);
  const rs = fs.createReadStream(filePath, { encoding: "utf8", highWaterMark: STREAM_HIGH_WATER_MARK });
  let carry = "";
  try {
    for await (const chunk of rs) {
      const text = carry + chunk;
      const lines = text.split(/\r?\n/);
      carry = lines.pop() ?? "";
      for (const line of lines) {
        processTranscriptLine(line, state);
      }
    }
    if (carry) {
      processTranscriptLine(carry, state);
    }
  } finally {
    rs.destroy();
  }
  return { markdown: state.blocks.join("\n"), counts: state.counts };
}

function formatDomMessagesToMarkdown(domMessages, opts = {}) {
  const isEn = normalizeLocale(opts.locale) === "en";
  const list = Array.isArray(domMessages) ? domMessages : [];
  const blocks = [];
  const counts = { messages: 0, userMessages: 0, agentResponses: 0 };
  const title = opts.title ? String(opts.title).trim() : "";

  blocks.push(`# ${title || (isEn ? "Rudex Studio Chat Export (DOM Snapshot)" : "Rudex Studio — Экспорт чата (DOM-снимок)")}`);
  blocks.push("");
  if (opts.chatKey) blocks.push(`- **Chat Key:** \`${opts.chatKey}\``);
  if (opts.modelName) blocks.push(`- **Model:** ${opts.modelName}`);
  blocks.push(`- **Exported At:** ${new Date().toISOString()}`);
  blocks.push("");
  blocks.push("---");
  blocks.push("");

  for (const msg of list) {
    if (!msg || typeof msg !== "object") continue;
    const text = typeof msg.text === "string" ? msg.text.trim() : "";
    if (!text) continue;
    const isUser = msg.role === "user";
    if (isUser) counts.userMessages++;
    else counts.agentResponses++;
    counts.messages++;
    blocks.push(isUser ? (isEn ? "## User" : "## Пользователь") : (isEn ? "## Agent" : "## Агент"));
    blocks.push("");
    blocks.push(text);
    blocks.push("");
    blocks.push("---");
    blocks.push("");
  }

  return { markdown: blocks.join("\n"), counts };
}

function extractFirstUserInputFromLogSlice(transcriptPath) {
  if (!fs.existsSync(transcriptPath)) return "";
  try {
    const fd = fs.openSync(transcriptPath, "r");
    try {
      const buf = Buffer.alloc(LOG_SLICE_BYTES);
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
      if (bytesRead <= 0) return "";
      const chunk = buf.slice(0, bytesRead).toString("utf8");
      const lines = chunk.split(/\r?\n/);
      for (const line of lines) {
        const t = line.trim();
        if (!t) continue;
        try {
          const obj = JSON.parse(t);
          if (obj && obj.type === "USER_INPUT" && typeof obj.content === "string") {
            return normalizePromptCompare(obj.content);
          }
        } catch {
          // ignore partial trailing line
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "";
  }
  return "";
}

function findBrainDirForChat({ brainBaseDir, chatKey, domMessages }) {
  if (!brainBaseDir || !fs.existsSync(brainBaseDir)) return null;
  const keyStr = typeof chatKey === "string" ? chatKey.trim() : "";

  if (UUID_RE.test(keyStr)) {
    const direct = path.join(brainBaseDir, keyStr);
    try {
      if (fs.existsSync(direct) && fs.statSync(direct).isDirectory()) {
        return { brainDir: direct, brainUuid: keyStr };
      }
    } catch {}
    // Never use another chat's transcript or files for a known UUID.
    return null;
  }

  const msgs = Array.isArray(domMessages) ? domMessages : [];
  const firstUser = msgs.find((m) => m && m.role === "user" && typeof m.text === "string" && m.text.trim());
  const firstNorm = firstUser ? normalizePromptCompare(firstUser.text) : "";
  if (!firstNorm || firstNorm.length < 2) return null;

  const candidates = [];
  try {
    for (const ent of fs.readdirSync(brainBaseDir, { withFileTypes: true })) {
      if (!ent.isDirectory() || !UUID_RE.test(ent.name)) continue;
      const full = path.join(brainBaseDir, ent.name);
      const tPath = path.join(full, ".system_generated", "logs", "transcript.jsonl");
      if (!fs.existsSync(tPath)) continue;
      // Beyond the lookup budget we cannot establish a unique match.
      if (candidates.length >= MAX_BRAIN_CANDIDATES) return null;
      candidates.push({ uuid: ent.name, dir: full, tPath });
    }
  } catch {
    return null;
  }

  let match = null;
  for (const cand of candidates) {
    if (extractFirstUserInputFromLogSlice(cand.tPath) !== firstNorm) continue;
    if (match) return null;
    match = { brainDir: cand.dir, brainUuid: cand.uuid };
  }
  return match;
}

async function collectFilesSafe(dirPath, relPrefix, outList, stats, skipTopDirs, skippedFiles, zipPrefix, resolvedOutPath) {
  let dirExists = false;
  try {
    const dirStat = await fs.promises.stat(dirPath);
    dirExists = dirStat.isDirectory();
  } catch {
    return;
  }
  if (!dirExists) return;

  let ents;
  try {
    ents = await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch (err) {
    skippedFiles.push({
      path: relPrefix ? `${zipPrefix}/${relPrefix}` : zipPrefix,
      reason: "dir_unreadable",
      error: err && err.message ? err.message : String(err),
    });
    return;
  }

  for (const ent of ents) {
    if (skipTopDirs && skipTopDirs.has(ent.name)) continue;
    if (ent.name === ".git" || ent.name === "node_modules") continue;
    const full = path.join(dirPath, ent.name);
    const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;

    if (ent.isDirectory()) {
      await collectFilesSafe(full, rel, outList, stats, null, skippedFiles, zipPrefix, resolvedOutPath);
    } else if (ent.isFile()) {
      if (resolvedOutPath) {
        const candPath = path.resolve(full);
        const sameOut = (process.platform === "win32" || process.platform === "darwin")
          ? candPath.toLowerCase() === resolvedOutPath.toLowerCase()
          : candPath === resolvedOutPath;
        if (sameOut) continue;
      }
      const zipRelPath = `${zipPrefix}/${rel}`;
      try {
        const st = await fs.promises.stat(full);
        if (st.size > MAX_SINGLE_FILE_BYTES) {
          skippedFiles.push({
            path: zipRelPath,
            size: st.size,
            reason: "exceeds_single_file_limit",
            limit: MAX_SINGLE_FILE_BYTES,
          });
          continue;
        }
        if (stats.totalBytes + st.size > MAX_TOTAL_ARTIFACTS_BYTES) {
          skippedFiles.push({
            path: zipRelPath,
            size: st.size,
            reason: "exceeds_total_archive_limit",
            limit: MAX_TOTAL_ARTIFACTS_BYTES,
          });
          continue;
        }
        const fh = await fs.promises.open(full, "r");
        await fh.close();

        stats.totalBytes += st.size;
        outList.push({ full, rel, size: st.size, mtime: st.mtime });
      } catch (err) {
        skippedFiles.push({
          path: zipRelPath,
          reason: "unreadable",
          error: err && err.message ? err.message : String(err),
        });
      }
    }
  }
}

function registerMediaPaths(fileList, zipPrefix, mapObj) {
  for (const f of fileList) {
    const relNorm = f.rel.replace(/\\/g, "/");
    const zipPath = `${zipPrefix}/${relNorm}`;
    if (!mapObj.has(relNorm)) mapObj.set(relNorm, zipPath);
    const base = path.posix.basename(relNorm);
    if (base && !mapObj.has(base)) mapObj.set(base, zipPath);
  }
}

async function buildChatExportArchive(options = {}) {
  const {
    chatKey = "",
    title = "",
    brainBaseDir = "",
    chatRecord = null,
    quotaSummary = null,
    domMessages = [],
    includeAttachments = true,
    includeArtifacts = true,
    includePersona = true,
    includeFullLog = false,
    includeThinking = false,
    locale = "ru",
    pluginVersion = "6.8.0",
    outPath = "",
  } = options;

  if (!outPath) {
    throw new Error("outPath is required for buildChatExportArchive");
  }

  const normLocale = normalizeLocale(locale);
  const isEn = normLocale === "en";
  const resolvedOutPath = path.resolve(outPath);

  const found = findBrainDirForChat({ brainBaseDir, chatKey, domMessages });
  const brainDir = found ? found.brainDir : null;
  const brainUuid = found ? found.brainUuid : null;

  const entries = [];
  const skippedFiles = [];
  const counts = {
    messages: 0,
    userMessages: 0,
    agentResponses: 0,
    attachments: 0,
    artifacts: 0,
  };

  const rec = chatRecord && typeof chatRecord === "object" ? chatRecord : {};
  const modelName =
    (rec.telemetry && rec.telemetry.modelName) ||
    (typeof options.modelName === "string" ? options.modelName : "") ||
    "";
  const resolvedTitle = title || rec.title || "";
  const resolvedChatKey = chatKey || brainUuid || "";

  const mediaStats = { totalBytes: 0 };
  const attachFiles = [];
  const artifactFiles = [];
  const attachmentMap = new Map();
  const artifactMap = new Map();

  if (brainDir && includeAttachments) {
    const uploadDir = path.join(brainDir, ".user_uploaded");
    await collectFilesSafe(uploadDir, "", attachFiles, mediaStats, null, skippedFiles, "attachments", resolvedOutPath);
    registerMediaPaths(attachFiles, "attachments", attachmentMap);
  }

  if (brainDir && includeArtifacts) {
    const skipTop = new Set([".system_generated", ".user_uploaded", "browser_sandbox"]);
    await collectFilesSafe(brainDir, "", artifactFiles, mediaStats, skipTop, skippedFiles, "artifacts", resolvedOutPath);
    registerMediaPaths(artifactFiles, "artifacts", artifactMap);
  }

  let convResult = null;
  let transcriptSource = "dom";
  let transcriptMtime = null;
  const logEntries = [];

  if (brainDir) {
    const tPath = path.join(brainDir, ".system_generated", "logs", "transcript.jsonl");
    try {
      const tStat = await fs.promises.stat(tPath);
      if (tStat.isFile()) {
        if (tStat.size > MAX_FULL_LOG_BYTES) {
          skippedFiles.push({
            path: "logs/transcript.jsonl",
            size: tStat.size,
            reason: "exceeds_log_limit",
            limit: MAX_FULL_LOG_BYTES,
          });
        } else {
          const fh = await fs.promises.open(tPath, "r");
          await fh.close();
          transcriptMtime = tStat.mtime;

          const mdOpts = {
            title: resolvedTitle,
            chatKey: resolvedChatKey,
            modelName,
            includeThinking: Boolean(includeThinking),
            locale: normLocale,
            attachmentMap,
            artifactMap,
          };

          if (tStat.size <= INLINE_TRANSCRIPT_READ_BYTES) {
            const tBuf = await fs.promises.readFile(tPath);
            convResult = formatTranscriptToMarkdown(tBuf.toString("utf8"), mdOpts);
            transcriptSource = "disk";
            logEntries.push({
              name: "logs/transcript.jsonl",
              data: tBuf,
              mtime: tStat.mtime,
            });
          } else {
            convResult = await streamTranscriptToMarkdown(tPath, mdOpts);
            transcriptSource = "disk";
            logEntries.push({
              name: "logs/transcript.jsonl",
              filePath: tPath,
              size: tStat.size,
              mtime: tStat.mtime,
            });
          }
        }
      }
    } catch (err) {
      if (!err || err.code !== "ENOENT") {
        skippedFiles.push({
          path: "logs/transcript.jsonl",
          reason: "unreadable",
          error: err && err.message ? err.message : String(err),
        });
      }
    }

    if (includeFullLog) {
      const tfPath = path.join(brainDir, ".system_generated", "logs", "transcript_full.jsonl");
      try {
        const tfStat = await fs.promises.stat(tfPath);
        if (tfStat.isFile()) {
          if (tfStat.size > MAX_FULL_LOG_BYTES) {
            skippedFiles.push({
              path: "logs/transcript_full.jsonl",
              size: tfStat.size,
              reason: "exceeds_log_limit",
              limit: MAX_FULL_LOG_BYTES,
            });
          } else {
            const fh = await fs.promises.open(tfPath, "r");
            await fh.close();
            logEntries.push({
              name: "logs/transcript_full.jsonl",
              filePath: tfPath,
              size: tfStat.size,
              mtime: tfStat.mtime,
            });
          }
        }
      } catch (err) {
        if (!err || err.code !== "ENOENT") {
          skippedFiles.push({
            path: "logs/transcript_full.jsonl",
            reason: "unreadable",
            error: err && err.message ? err.message : String(err),
          });
        }
      }
    }
  }

  if (!convResult) {
    convResult = formatDomMessagesToMarkdown(domMessages, {
      title: resolvedTitle,
      chatKey: chatKey || "",
      modelName,
      locale: normLocale,
    });
  }

  if (options.requireMessages === true && !convResult.counts.messages) {
    return { ok: false, error: "EXPORT_CHAT_EMPTY" };
  }
  counts.messages = convResult.counts.messages;
  counts.userMessages = convResult.counts.userMessages;
  counts.agentResponses = convResult.counts.agentResponses;

  const exportTime = new Date();
  entries.push({
    name: "conversation.md",
    data: convResult.markdown,
    mtime: transcriptMtime || exportTime,
  });

  for (const le of logEntries) {
    entries.push(le);
  }

  for (const f of attachFiles) {
    entries.push({
      name: `attachments/${f.rel}`,
      filePath: f.full,
      size: f.size,
      mtime: f.mtime,
    });
    counts.attachments++;
  }

  for (const f of artifactFiles) {
    entries.push({
      name: `artifacts/${f.rel}`,
      filePath: f.full,
      size: f.size,
      mtime: f.mtime,
    });
    counts.artifacts++;
  }

  const personaText = typeof rec.personaText === "string" ? rec.personaText.trim() : "";
  if (includePersona && personaText) {
    const personaMd = isEn
      ? [
          "# Agent Persona (Rudex Studio)",
          "",
          `- **Active:** ${rec.personaEnabled ? "Yes" : "No (saved in chat draft)"}`,
          `- **Preset:** ${rec.personaActivePreset || "custom"}`,
          "",
          "## Instruction",
          "",
          personaText,
          "",
        ].join("\n")
      : [
          "# Характер агента (Rudex Studio)",
          "",
          `- **Активен:** ${rec.personaEnabled ? "Да" : "Нет (сохранён в черновике чата)"}`,
          `- **Пресет:** ${rec.personaActivePreset || "custom"}`,
          "",
          "## Инструкция",
          "",
          personaText,
          "",
        ].join("\n");
    entries.push({ name: "persona/character-prompt.md", data: personaMd, mtime: exportTime });
  }

  const telemetryDump = {
    chatKey: resolvedChatKey,
    title: resolvedTitle,
    telemetry: rec.telemetry || null,
    quota: rec.quota || null,
    globalQuotaSummary: quotaSummary || null,
  };
  entries.push({
    name: "studio/telemetry-and-limits.json",
    data: JSON.stringify(telemetryDump, null, 2) + "\n",
    mtime: exportTime,
  });

  if (rec.agentProfile && typeof rec.agentProfile === "object") {
    entries.push({
      name: "studio/agent-profile.json",
      data: JSON.stringify(rec.agentProfile, null, 2) + "\n",
      mtime: exportTime,
    });
  }

  const manifest = {
    exportedAt: exportTime.toISOString(),
    pluginVersion,
    chatKey: resolvedChatKey,
    brainUuid: brainUuid || null,
    title: resolvedTitle,
    modelName,
    locale: normLocale,
    source: transcriptSource,
    counts,
    skippedFiles,
    personaEnabled: Boolean(rec.personaEnabled),
    agentProfileEnabled: Boolean(rec.agentProfile && rec.agentProfile.enabled),
    telemetrySummary: rec.telemetry
      ? {
          lastAvgTps: rec.telemetry.lastAvgTps || 0,
          peakTps: rec.telemetry.peakTps || 0,
          chatTokens: rec.telemetry.chatTokens || 0,
        }
      : null,
  };
  entries.unshift({
    name: "manifest.json",
    data: JSON.stringify(manifest, null, 2) + "\n",
    mtime: exportTime,
  });

  const readmeTxt = [
    "Rudex Studio - Full Chat Context Export",
    "=======================================",
    `Plugin Version: ${pluginVersion}`,
    `Chat Title: ${manifest.title || "(untitled)"}`,
    `Chat Key: ${manifest.chatKey || "(unknown)"}`,
    `Transcript Source: ${transcriptSource}`,
    `Messages: ${counts.messages} (User: ${counts.userMessages}, Agent: ${counts.agentResponses})`,
    `Attachments: ${counts.attachments}`,
    `Artifacts: ${counts.artifacts}`,
    `Skipped Files: ${skippedFiles.length}`,
    `Exported At: ${manifest.exportedAt}`,
    "",
    "Contents:",
    "- manifest.json                     Export metadata, counts, and skipped files",
    "- conversation.md                   Formatted Markdown conversation log",
    "- logs/transcript*.jsonl            Raw Antigravity JSONL logs (when available on disk)",
    "- attachments/                      Uploaded photos and files (.user_uploaded)",
    "- artifacts/                        Workspace artifacts & scratch files",
    "- persona/character-prompt.md       Chat persona instruction (when present)",
    "- studio/agent-profile.json         Chat agent profile & tool policies (when present)",
    "- studio/telemetry-and-limits.json  TPS telemetry & 5h/weekly quota usage",
    "",
  ].join("\r\n");
  entries.unshift({ name: "README-EXPORT.txt", data: readmeTxt, mtime: exportTime });

  const sizeBytes = await writeZipFile(outPath, entries, exportTime);
  return {
    ok: true,
    zipPath: outPath,
    fileName: path.basename(outPath),
    sizeBytes,
    brainFound: Boolean(brainDir),
    brainUuid: brainUuid || "",
    source: transcriptSource,
    counts,
    skippedFiles,
  };
}

const RELEASE_TOP_FILES = [
  ".gitattributes",
  "plugin.json",
  "hooks.json",
  "README.md",
  "README.en.md",
  "SECURITY.md",
  "SECURITY.ru.md",
  "LICENSE",
  "install.ps1",
  "install.sh",
  "Install-Rudex.cmd",
  "Uninstall-Rudex.cmd",
  "uninstall.sh",
];

const RELEASE_TOP_DIRS = ["assets", "skills"];
const RELEASE_DEV_TOP_DIRS = ["docs", "tests"];

const REQUIRED_RELEASE_REL_PATHS = [
  "plugin.json",
  "hooks.json",
  "install.ps1",
  "install.sh",
  "uninstall.sh",
  "Install-Rudex.cmd",
  "Uninstall-Rudex.cmd",
  "skills/rudex/SKILL.md",
  "skills/rudex/scripts/guide.js",
  "skills/rudex/references/maintenance.md",
  "skills/rudex-codex/SKILL.md",
  "skills/rudex-codex/scripts/bridge.js",
  "skills/rudex/resources/dictionary-ru.json",
  "skills/rudex/resources/dom-translator.js",
  "skills/rudex/resources/dynamic-rules-ru.js",
  "skills/rudex/resources/rudex-annotator.js",
  "skills/rudex/resources/rudex-optimizer.js",
  "skills/rudex/resources/rudex-seasonal.js",
  "skills/rudex/resources/rudex-v5-core.js",
  "skills/rudex/resources/rudex-v5-ui.js",
  "skills/rudex/resources/studio-panel.js",
  "skills/rudex/resources/studio-styles.js",
  "skills/rudex/resources/telemetry-engine.js",
  "skills/rudex/resources/theme-engine.js",
  "skills/rudex/scripts/agy-workshop.js",
  "skills/rudex/scripts/electron-shell.js",
  "skills/rudex/scripts/hook-runner.cmd",
  "skills/rudex/scripts/hook-runner.sh",
  "skills/rudex/scripts/chrome-devtools-launcher.mjs",
  "skills/rudex/scripts/i18n-main.js",
  "skills/rudex/scripts/install.js",
  "skills/rudex/scripts/mcp-stdio.js",
  "skills/rudex/scripts/perf-cache-engine.js",
  "skills/rudex/scripts/release.js",
  "skills/rudex/scripts/rudex-hook.js",
  "skills/rudex/scripts/rudex-recovery.js",
  "skills/rudex/scripts/thinking-translator.js",
  "skills/rudex/scripts/uninstall.js",
  "skills/rudex/scripts/updater-core.js",
  "skills/rudex/scripts/zip-builder.js",
  "skills/rudex/pc-engine/live-stream.js",
  "skills/rudex/pc-engine/bin/rudex-pc.exe",
  "skills/rudex/pc-engine/bin/Interop.UIAutomationClient.dll",
  "skills/rudex/pc-engine/rudex-pc-unix.js",
  "skills/rudex/pc-engine/pc-runner.sh",
  "skills/rudex-pc/SKILL.md",
  "skills/rudex-pc/references/paint-studio.md",
  "skills/rudex-pc/scripts/rudex-motion.js",
  "skills/rudex-pc/references/motion-studio.md",
  "skills/rudex/ssh-engine/rudex-ssh.js",
  "skills/rudex/ssh-engine/ssh-runner.sh",
  "skills/rudex/ssh-engine/ssh-runner.cmd",
  "skills/rudex-ssh/SKILL.md",
  "skills/rudex/phone-engine/rudex-phone.js",
  "skills/rudex/phone-engine/phone-runner.sh",
  "skills/rudex/phone-engine/phone-runner.cmd",
  "skills/rudex-phone/SKILL.md",
  "skills/rudex-edit/SKILL.md",
  "skills/rudex-edit/scripts/rudex-edit-cli.js",
  "skills/rudex-edit/scripts/nb3-layers.js",
];

function shouldSkipReleaseEntry(entryName, isDir, relPath = "", includeDevFiles = false) {
  if (!entryName) return true;
  if (entryName === ".DS_Store" || entryName === "Thumbs.db") return true;
  if (/\.log$/i.test(entryName)) return true;
  if (/\.old(\.|$|-)/i.test(entryName) || /^rudex-pc\.old/i.test(entryName)) return true;
  if (isDir) {
    if (entryName === ".git" || entryName === "node_modules" || entryName === "obj" || entryName === "bin-tmp") {
      return true;
    }
    if (!includeDevFiles) {
      const norm = String(relPath || "").replace(/\\/g, "/");
      if (norm === "skills/rudex/pc-engine/src" || norm.endsWith("/pc-engine/src")) {
        return true;
      }
    }
  }
  return false;
}

function compactStudioStylesForSlimRelease(rawText) {
  try {
    const compacted = rawText.replace(
      /(function buildStudioStyles\(\)\s*\{\s*return `)([\s\S]*?)(`;)/,
      (_, head, css, tail) =>
        head +
        css
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/^[ \t]+/gm, "")
          .replace(/[ \t]+$/gm, "")
          .replace(/\n{2,}/g, "\n") +
        tail
    );
    new vm.Script(compacted);
    return compacted;
  } catch {
    return rawText;
  }
}

function compactJsCodeLinesForSlimRelease(rawText) {
  try {
    let state = "code";
    const exprDepths = [];
    let braceDepth = 0;
    const out = [];
    let lineStart = true;
    let segStart = 0;
    let i = 0;
    const n = rawText.length;
    const flush = (end) => {
      if (end > segStart) out.push(rawText.slice(segStart, end));
    };
    const REGEX_PREV_KEYWORDS = new Set(["return", "case", "await", "yield", "in", "of", "else", "do", "typeof", "void", "delete", "throw", "new", "instanceof"]);
    const isRegexAfterCloseParen = (closeIdx) => {
      let depth = 0;
      let j = closeIdx;
      while (j >= 0) {
        const c = rawText.charCodeAt(j);
        if (c === 41) depth += 1;
        else if (c === 40) {
          depth -= 1;
          if (depth === 0) break;
        }
        j -= 1;
      }
      if (depth !== 0) return false;
      j -= 1;
      while (j >= 0 && (rawText.charCodeAt(j) === 32 || rawText.charCodeAt(j) === 9 || rawText.charCodeAt(j) === 10 || rawText.charCodeAt(j) === 13)) j -= 1;
      let endKw = j + 1;
      while (j >= 0) {
        const c = rawText.charCodeAt(j);
        if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36 || (c >= 48 && c <= 57)) j -= 1;
        else break;
      }
      const kw = rawText.slice(j + 1, endKw);
      return kw === "if" || kw === "while" || kw === "for" || kw === "with";
    };
    const isPrevIdentRegexKeyword = (endIdx) => {
      let j = endIdx;
      while (j >= 0) {
        const c = rawText.charCodeAt(j);
        if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36 || (c >= 48 && c <= 57)) j -= 1;
        else break;
      }
      const word = rawText.slice(j + 1, endIdx + 1);
      if (!REGEX_PREV_KEYWORDS.has(word)) return false;
      while (j >= 0 && (rawText.charCodeAt(j) === 32 || rawText.charCodeAt(j) === 9 || rawText.charCodeAt(j) === 10 || rawText.charCodeAt(j) === 13)) j -= 1;
      return j < 0 || rawText.charCodeAt(j) !== 46;
    };
    while (i < n) {
      if (lineStart && state === "code") {
        let j = i;
        while (j < n && (rawText.charCodeAt(j) === 32 || rawText.charCodeAt(j) === 9)) j += 1;
        if (j < n && rawText.charCodeAt(j) === 47 && rawText.charCodeAt(j + 1) === 47) {
          flush(i);
          while (j < n && rawText.charCodeAt(j) !== 10) j += 1;
          if (j < n && rawText.charCodeAt(j) === 10) j += 1;
          i = segStart = j;
          continue;
        }
        if (j < n && (rawText.charCodeAt(j) === 13 || rawText.charCodeAt(j) === 10)) {
          flush(i);
          i = segStart = j + (rawText.charCodeAt(j) === 13 && rawText.charCodeAt(j + 1) === 10 ? 2 : 1);
          continue;
        }
        if (j > i) {
          flush(i);
          segStart = j;
        }
        i = j;
        lineStart = false;
      }
      const ch = rawText.charCodeAt(i);
      const next = rawText.charCodeAt(i + 1);
      if (ch === 13 && next === 10) {
        flush(i);
        out.push("\n");
        i += 2;
        segStart = i;
        if (state === "line") state = "code";
        lineStart = true;
        continue;
      }
      if (ch === 10) {
        i += 1;
        if (state === "line") state = "code";
        lineStart = true;
        continue;
      }
      lineStart = false;
      if (state === "code") {
        if (ch === 39) { state = "sq"; i += 1; continue; }
        if (ch === 34) { state = "dq"; i += 1; continue; }
        if (ch === 96) { state = "tpl"; i += 1; continue; }
        if (ch === 47 && next === 47) { state = "line"; i += 2; continue; }
        if (ch === 47 && next === 42) { state = "blk"; i += 2; continue; }
        if (ch === 47) {
          let k = i - 1;
          while (k >= 0 && (rawText.charCodeAt(k) === 32 || rawText.charCodeAt(k) === 9 || rawText.charCodeAt(k) === 10)) k -= 1;
          const prevCode = k >= 0 ? rawText.charCodeAt(k) : 0;
          const prevCh = k >= 0 ? rawText[k] : "";
          const canBeRegex =
            !prevCode ||
            "([{:;,=!?&|+-*~^%<>".includes(prevCh) ||
            (prevCode === 41 && isRegexAfterCloseParen(k)) ||
            (((prevCode >= 65 && prevCode <= 90) || (prevCode >= 97 && prevCode <= 122)) && isPrevIdentRegexKeyword(k));
          if (canBeRegex) {
            i += 1;
            let inClass = false;
            while (i < n && rawText.charCodeAt(i) !== 10) {
              const rc = rawText.charCodeAt(i);
              i += 1;
              if (rc === 92 && i < n && rawText.charCodeAt(i) !== 10) { i += 1; continue; }
              if (rc === 91) inClass = true;
              else if (rc === 93) inClass = false;
              else if (rc === 47 && !inClass) break;
            }
            continue;
          }
        }
        if (ch === 123) {
          braceDepth += 1;
        } else if (ch === 125) {
          if (exprDepths.length > 0 && exprDepths[exprDepths.length - 1] === braceDepth) {
            exprDepths.pop();
            state = "tpl";
          }
          braceDepth -= 1;
        }
        i += 1;
      } else if (state === "sq") {
        i += 1;
        if (ch === 92 && i < n) i += 1;
        else if (ch === 39) state = "code";
      } else if (state === "dq") {
        i += 1;
        if (ch === 92 && i < n) i += 1;
        else if (ch === 34) state = "code";
      } else if (state === "tpl") {
        if (ch === 92 && i + 1 < n) { i += 2; continue; }
        if (ch === 96) { state = "code"; i += 1; continue; }
        if (ch === 36 && next === 123) {
          i += 2;
          braceDepth += 1;
          exprDepths.push(braceDepth);
          state = "code";
          continue;
        }
        i += 1;
      } else if (state === "blk") {
        i += 1;
        if (ch === 42 && rawText.charCodeAt(i) === 47) { i += 1; state = "code"; }
      } else {
        i += 1;
      }
    }
    flush(n);
    const compacted = out.join("");
    new vm.Script(compacted);
    return compacted;
  } catch {
    return rawText;
  }
}

function collectPluginReleaseEntries(repoRoot, opts = {}) {
  const resolvedRepo = path.resolve(repoRoot || path.resolve(__dirname, "..", "..", ".."));
  const prefix = typeof opts.prefix === "string" ? opts.prefix.replace(/^\/+|\/+$/g, "") : "rudex";
  const includeDevFiles = Boolean(opts && opts.includeDevFiles === true);
  const withPrefix = (rel) => (prefix ? `${prefix}/${rel}` : rel);
  const entries = [];

  for (const topFile of RELEASE_TOP_FILES) {
    if (!includeDevFiles && (topFile === "SECURITY.md" || topFile === "SECURITY.ru.md" || topFile === "README.en.md")) {
      continue;
    }
    const full = path.join(resolvedRepo, topFile);
    if (!fs.existsSync(full)) continue;
    const st = fs.statSync(full);
    if (st.isFile()) {
      // The slim archive has no screenshot assets or source tree. Ship the
      // installation, shortcuts, CLI, safety, current notes and credits.
      if (!includeDevFiles && /^README(?:\.en)?\.md$/.test(topFile)) {
        const sections = fs.readFileSync(full, "utf8").split(/(?=^## )/m);
        let seenRelease = false;
        const keep = sections.filter(part => {
          if (/^## (?:Что нового в v|What's New in v)/.test(part)) {
            if (seenRelease) return false;
            seenRelease = true;
            return true;
          }
          return /^## (?:Установка|Installation|Горячие клавиши|Shortcuts|Удаление и CLI|CLI & Uninstall|Платформы|Platform Support|FAQ и безопасность|Security & FAQ|Контрибьюторы|Contributors)/.test(part);
        });
        if (seenRelease && keep.length >= 6) {
          const intro = topFile === "README.md"
            ? "# Rudex · установка и управление\n\n[English](https://github.com/Ivan0967pro/Rudex/blob/main/README.en.md) · [Полное руководство](https://github.com/Ivan0967pro/Rudex) · [Безопасность](https://github.com/Ivan0967pro/Rudex/blob/main/SECURITY.ru.md)\n\n"
            : "# Rudex · installation and controls\n\n[Русский](README.md) · [Full guide](https://github.com/Ivan0967pro/Rudex/blob/main/README.en.md)\n\n";
          const data = Buffer.from(intro + keep.filter(part => !/^## (?:Платформы|Platform Support|Горячие клавиши|Shortcuts|Контрибьюторы|Contributors)/.test(part)).join(""), "utf8");
          entries.push({ name: withPrefix(topFile), data, size: data.length, mtime: st.mtime, executable: false });
          continue;
        }
      }
      const isSh = /\.sh$/i.test(topFile);
      const isWinScript = /\.(?:cmd|bat|ps1)$/i.test(topFile);
      if (isSh) {
        const lfData = Buffer.from(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, "").replace(/\r\n|\r/g, "\n"), "utf8");
        entries.push({
          name: withPrefix(topFile),
          data: lfData,
          size: lfData.length,
          mtime: st.mtime,
          executable: true,
        });
      } else if (isWinScript) {
        const rawWin = fs.readFileSync(full, "utf8");
        const cleanWin = /\.(?:cmd|bat)$/i.test(topFile) ? rawWin.replace(/^\uFEFF/, "") : rawWin;
        const crlfData = Buffer.from(cleanWin.replace(/\r\n|\r|\n/g, "\r\n"), "utf8");
        entries.push({
          name: withPrefix(topFile),
          data: crlfData,
          size: crlfData.length,
          mtime: st.mtime,
          executable: false,
        });
      } else {
        entries.push({
          name: withPrefix(topFile),
          filePath: full,
          size: st.size,
          mtime: st.mtime,
          executable: false,
        });
      }
    }
  }

  const walkDir = (absDir, relDir) => {
    if (!fs.existsSync(absDir)) return;
    const list = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const ent of list) {
      const rel = `${relDir}/${ent.name}`;
      if (shouldSkipReleaseEntry(ent.name, ent.isDirectory(), rel, includeDevFiles)) continue;
      const full = path.join(absDir, ent.name);
      if (ent.isDirectory()) {
        walkDir(full, rel);
      } else if (ent.isFile()) {
        const st = fs.statSync(full);
        const isSh = /\.sh$/i.test(rel);
        const isWinScript = /\.(?:cmd|bat|ps1)$/i.test(rel);
        if (!includeDevFiles && rel === "skills/rudex/resources/dictionary-ru.json") {
          const data = Buffer.from(JSON.stringify(JSON.parse(fs.readFileSync(full, "utf8"))));
          entries.push({ name: withPrefix(rel), data, size: data.length, mtime: st.mtime, executable: false });
        } else if (!includeDevFiles && rel === "skills/rudex/resources/studio-styles.js") {
          const data = Buffer.from(compactStudioStylesForSlimRelease(fs.readFileSync(full, "utf8")), "utf8");
          entries.push({ name: withPrefix(rel), data, size: data.length, mtime: st.mtime, executable: false });
        } else if (
          !includeDevFiles &&
          (rel === "skills/rudex/resources/studio-panel.js" ||
            rel === "skills/rudex/resources/theme-engine.js" ||
            rel === "skills/rudex/scripts/i18n-main.js")
        ) {
          const data = Buffer.from(compactJsCodeLinesForSlimRelease(fs.readFileSync(full, "utf8")), "utf8");
          entries.push({ name: withPrefix(rel), data, size: data.length, mtime: st.mtime, executable: isExecutableEntryName(rel) });
        } else if (isSh) {
          const lfData = Buffer.from(fs.readFileSync(full, "utf8").replace(/^\uFEFF/, "").replace(/\r\n|\r/g, "\n"), "utf8");
          entries.push({
            name: withPrefix(rel),
            data: lfData,
            size: lfData.length,
            mtime: st.mtime,
            executable: true,
          });
        } else if (isWinScript) {
          const rawWin = fs.readFileSync(full, "utf8");
          const cleanWin = /\.(?:cmd|bat)$/i.test(rel) ? rawWin.replace(/^\uFEFF/, "") : rawWin;
          const crlfData = Buffer.from(cleanWin.replace(/\r\n|\r|\n/g, "\r\n"), "utf8");
          entries.push({
            name: withPrefix(rel),
            data: crlfData,
            size: crlfData.length,
            mtime: st.mtime,
            executable: false,
          });
        } else {
          entries.push({
            name: withPrefix(rel),
            filePath: full,
            size: st.size,
            mtime: st.mtime,
            executable: isExecutableEntryName(rel),
          });
        }
      }
    }
  };

  const topDirs = includeDevFiles ? RELEASE_TOP_DIRS.concat(RELEASE_DEV_TOP_DIRS) : RELEASE_TOP_DIRS;
  for (const dirName of topDirs) {
    walkDir(path.join(resolvedRepo, dirName), dirName);
  }

  const requiredRelPaths = REQUIRED_RELEASE_REL_PATHS;
  const entryNames = new Set(entries.map((e) => e.name));
  const missingReq = [];
  for (const reqRel of requiredRelPaths) {
    const expectedName = withPrefix(reqRel);
    if (!entryNames.has(expectedName)) {
      missingReq.push(reqRel);
    }
  }
  if (missingReq.length > 0) {
    throw new Error(`Missing required Rudex file(s) in release archive: ${missingReq.join(", ")}`);
  }

  return entries;
}

async function buildPluginReleaseArchive(options = {}) {
  const repoRoot = options.repoRoot || path.resolve(__dirname, "..", "..", "..");
  const outPath = options.outPath;
  if (!outPath) {
    throw new Error("outPath is required for buildPluginReleaseArchive");
  }
  const entries = collectPluginReleaseEntries(repoRoot, {
    prefix: options.prefix,
    includeDevFiles: Boolean(options.includeDevFiles === true),
  });
  const comment = options.commitSha ? String(options.commitSha).trim().toLowerCase() : "";
  const sizeBytes = await writeZipFile(outPath, entries, options.mtime || undefined, { comment, compressionLevel: 9 });
  return {
    ok: true,
    zipPath: outPath,
    entryCount: entries.length,
    sizeBytes,
    commitSha: comment,
  };
}

module.exports = {
  crc32,
  createZipBuffer,
  writeZipFile,
  formatTranscriptToMarkdown,
  formatDomMessagesToMarkdown,
  findBrainDirForChat,
  buildChatExportArchive,
  collectPluginReleaseEntries,
  buildPluginReleaseArchive,
  REQUIRED_RELEASE_REL_PATHS,
  ZIP32_MAX_ENTRIES,
  ZIP32_MAX_UINT32,
};
