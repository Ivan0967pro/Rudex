#!/usr/bin/env node
"use strict";

/**
 * Rudex Edit — Nano Banana 3 (gemini-nano-banana-3) Layer Decomposer & Pure-Node PNG RGBA Inspector.
 *
 * Zero npm / zero Python dependencies (uses Node.js built-in zlib, fs, path, fetch).
 *
 * Subcommands:
 *   inspect-layers <dir> [--clean-fringe] [--fringe-threshold 16] [--manifest out.json]
 *   chroma-key <in.png> -o <out.png> [--color #00ff00] [--tolerance 42] [--feather 18]
 *   decompose <image> --out-dir <dir> [--layers "background_clean,character_full,..."] [--size 2K]
 *   decompose-recursive <fg-rgba.png> --out-dir <dir> [--parts "hair_back,torso,head,..."] [--size 2K]
 *   mask-edit <base.png> <mask.png> --prompt "..." -o <out.png> [--size 2K]
 *   upscale <in.png> -o <out.png> [--size 4K]
 *   svg-layers --prompt "..." --out-dir <dir>
 */

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const NB3_MODEL = "gemini-nano-banana-3";
const NB3_DEFAULT_TIMEOUT_MS = 360000;
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const VALID_THINKING_LEVELS = new Set(["minimal", "medium", "high"]);
const VALID_IMAGE_SIZES = new Set(["1K", "2K", "4K", "8K"]);

// ---------------------------------------------------------------------------
// Pure-Node CRC32 & PNG RGBA Decoder / Encoder
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngRgba(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error("Invalid PNG signature");
  }
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  let plte = null;
  let trns = null;
  const idatParts = [];

  let offset = 8;
  while (offset + 12 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > buf.length) break;
    const data = buf.subarray(dataStart, dataEnd);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "PLTE") {
      plte = data;
    } else if (type === "tRNS") {
      trns = data;
    } else if (type === "IDAT") {
      idatParts.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height) throw new Error("Missing PNG IHDR");
  if (width > 16384 || height > 16384 || width * height > 16384 * 16384) {
    throw new Error(`PNG dimensions exceed safety cap (${width}x${height})`);
  }
  if (interlace !== 0) throw new Error("Interlaced PNG is not supported by offline inspector");
  if (bitDepth !== 8 && bitDepth !== 16) {
    throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);
  }

  const samplesPerPixel = colorType === 6 ? 4 : (colorType === 2 ? 3 : (colorType === 4 ? 2 : 1));
  const bytesPerSample = bitDepth === 16 ? 2 : 1;
  const bpp = samplesPerPixel * bytesPerSample;
  const stride = width * bpp;
  const expectedMin = (stride + 1) * height;
  const raw = zlib.inflateSync(Buffer.concat(idatParts), { maxOutputLength: expectedMin + 1024 });
  if (raw.length < expectedMin) {
    throw new Error(`Truncated PNG IDAT payload (${raw.length} < ${expectedMin})`);
  }

  const recon = Buffer.allocUnsafe(height * stride);
  for (let y = 0; y < height; y += 1) {
    const srcRow = y * (stride + 1);
    const filterType = raw[srcRow];
    const dstRow = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[srcRow + 1 + x];
      const a = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const b = y > 0 ? recon[dstRow - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[dstRow - stride + x - bpp] : 0;
      let out = val;
      if (filterType === 1) out = (val + a) & 0xff;
      else if (filterType === 2) out = (val + b) & 0xff;
      else if (filterType === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filterType === 4) out = (val + paethPredictor(a, b, c)) & 0xff;
      recon[dstRow + x] = out;
    }
  }

  const rgba = Buffer.allocUnsafe(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sOff = y * stride + x * bpp;
      const dOff = (y * width + x) * 4;
      if (colorType === 6) {
        rgba[dOff] = recon[sOff];
        rgba[dOff + 1] = recon[sOff + bytesPerSample];
        rgba[dOff + 2] = recon[sOff + bytesPerSample * 2];
        rgba[dOff + 3] = recon[sOff + bytesPerSample * 3];
      } else if (colorType === 2) {
        rgba[dOff] = recon[sOff];
        rgba[dOff + 1] = recon[sOff + bytesPerSample];
        rgba[dOff + 2] = recon[sOff + bytesPerSample * 2];
        rgba[dOff + 3] = 255;
      } else if (colorType === 4) {
        const g = recon[sOff];
        rgba[dOff] = g;
        rgba[dOff + 1] = g;
        rgba[dOff + 2] = g;
        rgba[dOff + 3] = recon[sOff + bytesPerSample];
      } else if (colorType === 0) {
        const g = recon[sOff];
        rgba[dOff] = g;
        rgba[dOff + 1] = g;
        rgba[dOff + 2] = g;
        rgba[dOff + 3] = 255;
      } else if (colorType === 3 && plte) {
        const idx = recon[sOff];
        rgba[dOff] = plte[idx * 3] || 0;
        rgba[dOff + 1] = plte[idx * 3 + 1] || 0;
        rgba[dOff + 2] = plte[idx * 3 + 2] || 0;
        rgba[dOff + 3] = trns && idx < trns.length ? trns[idx] : 255;
      } else {
        throw new Error(`Unsupported PNG colorType: ${colorType}`);
      }
    }
  }

  return { width, height, rgba, colorType, bitDepth };
}

function makePngChunk(typeStr, data) {
  const typeBuf = Buffer.from(typeStr, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.allocUnsafe((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const dst = y * (stride + 1);
    raw[dst] = 0; // Filter type 0 (None)
    rgba.copy(raw, dst + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    PNG_SIG,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", compressed),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Layer Role, Fringe Cleanup, Auto-Pivot & Manifest Builder
// ---------------------------------------------------------------------------

function inferLayerRole(name) {
  const s = String(name || "").toLowerCase();
  if (/background|bg_|^bg$|backdrop|plate/.test(s)) return "background";
  if (/midground|mg_|props|stage/.test(s)) return "midground";
  if (/foreground|fg_|fx_|petal|spark|smoke/.test(s)) return "foreground_fx";
  if (/hair.?back|back.?hair|ponytail|twintail|braid/.test(s)) return "hair_back";
  if (/hair.?front|bang|fringe|ahoge/.test(s)) return "hair_front";
  if (/bow|ribbon|ear|hat|crown|horn|halo|accessory|acc/.test(s)) return "bow";
  if (/expr|face.?alt|mouth|eyes|blink/.test(s)) return "expression";
  if (/head|face/.test(s)) return "head";
  if (/arm.?l|left.?arm|hand.?l/.test(s)) return "arm_left";
  if (/arm.?r|right.?arm|hand.?r/.test(s)) return "arm_right";
  if (/skirt|dress|lower|legs/.test(s)) return "skirt";
  if (/cape|cloak|wing|tail|scarf/.test(s)) return "cape";
  if (/torso|body|chest|shirt|jacket/.test(s)) return "torso";
  if (/character|hero|subject/.test(s)) return "hero";
  return "prop";
}

const ROLE_Z_ORDER = {
  background: 0,
  midground: 5,
  hair_back: 10,
  cape: 15,
  skirt: 20,
  arm_left: 25,
  torso: 30,
  hero: 30,
  arm_right: 35,
  head: 40,
  expression: 45,
  hair_front: 50,
  bow: 55,
  prop: 60,
  foreground_fx: 70,
};

function computeAutoPivot(role, bbox, width, height) {
  if (!bbox || bbox.width <= 0 || bbox.height <= 0) return [0.5, 0.5];
  const cx = (bbox.x + bbox.width * 0.5) / width;
  const topY = bbox.y / height;
  const botY = (bbox.y + bbox.height) / height;
  const bh = bbox.height / height;
  const leftX = bbox.x / width;
  const rightX = (bbox.x + bbox.width) / width;
  const bw = bbox.width / width;

  let px = cx;
  let py = (bbox.y + bbox.height * 0.5) / height;

  if (role === "head" || role === "expression") {
    py = botY - bh * 0.14; // Neck anchor near bottom-center of head
  } else if (role === "hair_back" || role === "hair_front" || role === "bow") {
    py = topY + bh * 0.16; // Scalp/crown root anchor
  } else if (role === "skirt" || role === "cape") {
    py = topY + bh * 0.12; // Waist / shoulder hang anchor
  } else if (role === "torso" || role === "hero") {
    py = botY - bh * 0.1; // Hip / feet ground anchor
  } else if (role === "arm_left") {
    px = rightX - bw * 0.18;
    py = topY + bh * 0.2; // Right-side shoulder joint (viewer's left)
  } else if (role === "arm_right") {
    px = leftX + bw * 0.18;
    py = topY + bh * 0.2; // Left-side shoulder joint (viewer's right)
  } else if (role === "background") {
    px = 0.5;
    py = 0.5;
  }

  return [
    Math.round(Math.max(0, Math.min(1, px)) * 10000) / 10000,
    Math.round(Math.max(0, Math.min(1, py)) * 10000) / 10000,
  ];
}

function cleanSparseAlphaFringe(rgba, threshold = 16) {
  let cleanedCount = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a > 0 && a < threshold) {
      rgba[i] = 0;
      rgba[i + 1] = 0;
      rgba[i + 2] = 0;
      rgba[i + 3] = 0;
      cleanedCount += 1;
    }
  }
  return cleanedCount;
}

function inspectPngBuffer(buf, opts = {}) {
  const threshold = Number.isFinite(opts.fringeThreshold) ? opts.fringeThreshold : 16;
  const decoded = decodePngRgba(buf);
  const { width, height, rgba } = decoded;
  let fringePixelsFound = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a > 0 && a < threshold) fringePixelsFound += 1;
  }

  let cleanedPixels = 0;
  if (opts.cleanFringe && fringePixelsFound > 0) {
    cleanedPixels = cleanSparseAlphaFringe(rgba, threshold);
  }

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let opaqueCount = 0;
  let semiCount = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a >= threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (a >= 240) opaqueCount += 1;
        else semiCount += 1;
      }
    }
  }

  const totalPixels = width * height;
  const visiblePixels = opaqueCount + semiCount;
  const coveragePct = totalPixels > 0 ? Math.round((visiblePixels / totalPixels) * 10000) / 100 : 0;
  const bbox = maxX >= minX && maxY >= minY
    ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
    : { x: 0, y: 0, width: 0, height: 0 };

  // Detect source-canvas clipped edges (e.g. an arm or ear cut off by the original frame border)
  let topTouch = 0, bottomTouch = 0, leftTouch = 0, rightTouch = 0;
  for (let x = 0; x < width; x += 1) {
    if (rgba[x * 4 + 3] >= threshold || rgba[(width + x) * 4 + 3] >= threshold) topTouch += 1;
    if (rgba[((height - 1) * width + x) * 4 + 3] >= threshold || rgba[((height - 2) * width + x) * 4 + 3] >= threshold) bottomTouch += 1;
  }
  for (let y = 0; y < height; y += 1) {
    if (rgba[(y * width) * 4 + 3] >= threshold || rgba[(y * width + 1) * 4 + 3] >= threshold) leftTouch += 1;
    if (rgba[(y * width + width - 1) * 4 + 3] >= threshold || rgba[(y * width + width - 2) * 4 + 3] >= threshold) rightTouch += 1;
  }
  const edgeMinSpan = Math.max(4, Math.round(Math.min(width, height) * 0.015));
  const clippedEdges = [];
  if (topTouch >= edgeMinSpan) clippedEdges.push("top");
  if (bottomTouch >= edgeMinSpan) clippedEdges.push("bottom");
  if (leftTouch >= edgeMinSpan) clippedEdges.push("left");
  if (rightTouch >= edgeMinSpan) clippedEdges.push("right");

  return {
    width,
    height,
    rgba,
    fringePixelsFound,
    cleanedPixels,
    visiblePixels,
    coveragePct,
    bbox,
    clippedEdges,
    encodedCleaned: cleanedPixels > 0 ? encodePngRgba(width, height, rgba) : null,
  };
}

function inspectLayersDir(dirPath, opts = {}) {
  const absDir = path.resolve(dirPath);
  const onlySet = Array.isArray(opts.onlyFiles) && opts.onlyFiles.length > 0
    ? new Set(opts.onlyFiles.map((f) => path.basename(String(f))))
    : null;
  const files = fs.readdirSync(absDir)
    .filter((f) => /\.png$/i.test(f) && !f.startsWith(".") && (!onlySet || onlySet.has(f)))
    .sort((a, b) => a.localeCompare(b));
  if (files.length === 0) {
    throw new Error(`No PNG files found in ${absDir}`);
  }

  const warnings = [];
  const errors = [];
  let refWidth = 0;
  let refHeight = 0;
  const layers = [];
  let compositeMask = null;

  for (const file of files) {
    const fullPath = path.join(absDir, file);
    const rawBuf = fs.readFileSync(fullPath);
    const res = inspectPngBuffer(rawBuf, {
      cleanFringe: Boolean(opts.cleanFringe),
      fringeThreshold: opts.fringeThreshold ?? 16,
    });

    if (!refWidth) {
      refWidth = res.width;
      refHeight = res.height;
      compositeMask = new Uint8Array(refWidth * refHeight);
    } else if (res.width !== refWidth || res.height !== refHeight) {
      const msg = `Dimension mismatch on ${file}: ${res.width}x${res.height} != ${refWidth}x${refHeight}`;
      warnings.push(msg);
      errors.push(msg);
    }

    if (opts.cleanFringe && res.encodedCleaned) {
      const targetOut = opts.cleanedDir ? path.join(path.resolve(opts.cleanedDir), file) : fullPath;
      fs.mkdirSync(path.dirname(targetOut), { recursive: true });
      fs.writeFileSync(targetOut, res.encodedCleaned);
    }

    const baseName = file.replace(/\.png$/i, "");
    const role = inferLayerRole(baseName);
    if (res.coveragePct < 0.05) {
      const msg = `Layer ${file} (${role}) appears nearly empty (${res.coveragePct}% coverage)`;
      warnings.push(msg);
      if (role === "hero" || role === "head" || role === "torso") errors.push(msg);
    }
    if (role !== "background" && res.coveragePct > 98) {
      warnings.push(`Layer ${file} (${role}) is ${res.coveragePct}% opaque — verify transparent background!`);
    }
    const layerClippedEdges = role === "background" ? [] : res.clippedEdges;
    if (layerClippedEdges.length > 0) {
      warnings.push(
        `Layer ${file} (${role}) touches source canvas edge(s): [${layerClippedEdges.join(", ")}] — outpaint margin or clamp camera/sway so clipped cutoffs stay off-screen!`
      );
    }

    if (compositeMask && res.width === refWidth && res.height === refHeight) {
      for (let p = 0; p < compositeMask.length; p += 1) {
        if (res.rgba[p * 4 + 3] >= (opts.fringeThreshold ?? 16)) compositeMask[p] = 1;
      }
    }

    layers.push({
      id: baseName,
      name: baseName,
      file,
      role,
      zIndex: ROLE_Z_ORDER[role] ?? 30,
      width: res.width,
      height: res.height,
      coveragePct: res.coveragePct,
      fringePixelsFound: res.fringePixelsFound,
      fringePixelsCleaned: res.cleanedPixels,
      bbox: res.bbox,
      clippedEdges: layerClippedEdges,
      pivot: computeAutoPivot(role, res.bbox, res.width, res.height),
    });
  }

  let compositeCovered = 0;
  if (compositeMask) {
    for (let i = 0; i < compositeMask.length; i += 1) compositeCovered += compositeMask[i];
  }
  const compositeCoveragePct = refWidth && refHeight
    ? Math.round((compositeCovered / (refWidth * refHeight)) * 10000) / 100
    : 0;

  layers.sort((a, b) => a.zIndex - b.zIndex || a.name.localeCompare(b.name));

  const manifest = {
    schema_version: "rudex_layers_v2",
    ok: errors.length === 0,
    sourceDir: absDir,
    canvas: { width: refWidth, height: refHeight },
    compositeCoveragePct,
    errors,
    warnings,
    layers,
  };

  if (opts.manifestPath) {
    const outPath = path.resolve(opts.manifestPath);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  }

  return manifest;
}

function resolveLayerFromManifest(manifestPath, roleOrName = "hero") {
  const absManifest = path.resolve(manifestPath);
  if (!fs.existsSync(absManifest)) {
    throw new Error(`Manifest not found: ${absManifest}`);
  }
  const manifest = JSON.parse(fs.readFileSync(absManifest, "utf8"));
  if (manifest.ok === false || (Array.isArray(manifest.errors) && manifest.errors.length > 0)) {
    throw new Error(`Manifest has validation errors: ${(manifest.errors || []).join("; ")}`);
  }
  const query = String(roleOrName || "hero").toLowerCase();
  const baseDir = manifest.sourceDir || path.dirname(absManifest);
  const found = (manifest.layers || []).find((l) =>
    String(l.role || "").toLowerCase() === query ||
    String(l.id || "").toLowerCase() === query ||
    String(l.name || "").toLowerCase().includes(query)
  );
  if (!found) {
    throw new Error(`No layer matching role/name "${roleOrName}" found in ${absManifest}`);
  }
  if (Number(found.coveragePct) < 0.05) {
    throw new Error(`Selected layer "${found.file}" is empty (${found.coveragePct}% coverage)`);
  }
  const absBase = path.resolve(baseDir);
  const rawRel = String(found.file || "").trim();
  if (!rawRel || path.isAbsolute(rawRel) || rawRel.includes("\0")) {
    throw new Error(`Unsafe layer file path in manifest: ${rawRel}`);
  }
  const fullPath = path.resolve(absBase, rawRel);
  const relCheck = path.relative(absBase, fullPath);
  if (!relCheck || relCheck.startsWith("..") || path.isAbsolute(relCheck)) {
    throw new Error(`Layer file escapes manifest directory: ${rawRel}`);
  }
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Resolved layer file missing on disk: ${fullPath}`);
  }
  const realBase = fs.realpathSync(absBase);
  const realFull = fs.realpathSync(fullPath);
  const realRel = path.relative(realBase, realFull);
  if (!realRel || realRel.startsWith("..") || path.isAbsolute(realRel)) {
    throw new Error(`Layer file symlink escapes manifest directory: ${rawRel}`);
  }
  return { layer: found, filePath: realFull, manifest };
}

// ---------------------------------------------------------------------------
// Offline Chroma-Key Helper (Fallback for Opaque image-generator Outputs)
// ---------------------------------------------------------------------------

function parseHexRgb(hex) {
  const clean = String(hex || "#00ff00").trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return [0, 255, 0];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function chromaKeyPngBuffer(buf, opts = {}) {
  const { width, height, rgba } = decodePngRgba(buf);
  const [kr, kg, kb] = parseHexRgb(opts.color || "#00ff00");
  const tol = Number.isFinite(opts.tolerance) ? opts.tolerance : 42;
  const feather = Math.max(1, Number.isFinite(opts.feather) ? opts.feather : 18);
  let keyedPixels = 0;

  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const a = rgba[i + 3];
    if (a === 0) continue;
    const dist = Math.hypot(r - kr, g - kg, b - kb);
    if (dist <= tol) {
      rgba[i] = 0;
      rgba[i + 1] = 0;
      rgba[i + 2] = 0;
      rgba[i + 3] = 0;
      keyedPixels += 1;
    } else if (dist < tol + feather) {
      const ratio = (dist - tol) / feather;
      const newA = Math.round(a * ratio);
      if (newA < 16) {
        rgba[i] = 0;
        rgba[i + 1] = 0;
        rgba[i + 2] = 0;
        rgba[i + 3] = 0;
        keyedPixels += 1;
      } else {
        rgba[i + 3] = newA;
      }
    }
  }

  return { width, height, keyedPixels, pngBuffer: encodePngRgba(width, height, rgba) };
}

// ---------------------------------------------------------------------------
// Nano Banana 3 (gemini-nano-banana-3) v1beta Interactions API Builders & Client
// Verified against official Gemini Interactions v1beta schema:
//   - response_format: { type: "image", mime_type, image_size, aspect_ratio?, background? }
//   - generation_config: { thinking_level, image_config?: { task: "upscale" | "svg_layering" } }
//   - hard masks: annotations: [{ type: "image_metadata", reference_type: "base_image" | "mask" }]
//   - upscale: image-only input (no text prompt, omit aspect_ratio)
// ---------------------------------------------------------------------------

function buildNb3InteractionPayload(opts) {
  const isUpscale = opts.task === "upscale";
  const isSvg = opts.task === "svg_layering";
  const defaultThinking = isUpscale ? "minimal" : "high";
  const thinkingLevel = VALID_THINKING_LEVELS.has(opts.thinkingLevel) ? opts.thinkingLevel : defaultThinking;
  const imageSize = VALID_IMAGE_SIZES.has(opts.imageSize) ? opts.imageSize : "2K";

  const input = [];
  if (Array.isArray(opts.images)) {
    for (const img of opts.images) {
      const part = {
        type: "image",
        data: img.base64,
        mime_type: img.mimeType || "image/png",
      };
      if (img.annotations) {
        part.annotations = img.annotations;
      } else if (img.referenceType) {
        part.annotations = [{ type: "image_metadata", reference_type: img.referenceType }];
      }
      input.push(part);
    }
  }
  // Upscale task requires image-only input (no text prompt, no aspect_ratio)
  if (!isUpscale && opts.prompt) {
    input.push({ type: "text", text: String(opts.prompt) });
  }

  const generationConfig = {};
  if (!isUpscale) {
    generationConfig.thinking_level = isSvg && thinkingLevel === "minimal" ? "medium" : thinkingLevel;
  }
  if (opts.task) {
    generationConfig.image_config = { task: opts.task };
  }
  // NEVER set max_output_tokens on gemini-nano-banana-3!

  const responseFormat = {
    type: "image",
    mime_type: "image/png",
    image_size: imageSize,
  };
  if (!isUpscale && opts.aspectRatio) {
    responseFormat.aspect_ratio = opts.aspectRatio;
  }
  if (!isUpscale && !isSvg) {
    if (opts.background === "transparent" || opts.background === "opaque" || opts.background === "auto") {
      responseFormat.background = opts.background;
    } else {
      responseFormat.background = "auto";
    }
  }

  const payload = {
    model: NB3_MODEL,
    input,
    response_modalities: isSvg ? ["text", "image"] : ["image"],
    generation_config: generationConfig,
    response_format: responseFormat,
  };

  return payload;
}

/**
 * Extract generated images strictly from model output blocks (`steps[type="model_output"]`
 * or top-level `output_image`). NEVER scans `user_input` steps so input reference images
 * are never accidentally mixed into generated layers!
 */
function extractImagesFromNb3Response(json) {
  if (!json || typeof json !== "object") return [];
  const found = [];

  const pushImg = (item) => {
    if (!item || typeof item !== "object") return;
    if (item.type === "image" && typeof item.data === "string" && item.data.length > 0) {
      found.push({
        base64: item.data,
        mimeType: item.mime_type || item.mimeType || "image/png",
        label: item.name || item.label || "",
      });
    } else if (item.inline_data && typeof item.inline_data.data === "string" && item.inline_data.data.length > 0) {
      found.push({
        base64: item.inline_data.data,
        mimeType: item.inline_data.mime_type || "image/png",
        label: "",
      });
    } else if (item.inlineData && typeof item.inlineData.data === "string" && item.inlineData.data.length > 0) {
      found.push({
        base64: item.inlineData.data,
        mimeType: item.inlineData.mimeType || "image/png",
        label: "",
      });
    }
  };

  if (Array.isArray(json.steps)) {
    for (const step of json.steps) {
      if (!step || step.type !== "model_output") continue;
      if (Array.isArray(step.content)) {
        for (const item of step.content) pushImg(item);
      }
    }
    return found;
  }

  if (Array.isArray(json.outputs)) {
    for (const item of json.outputs) pushImg(item);
    return found;
  }

  if (json.output_image && typeof json.output_image.data === "string") {
    pushImg(Object.assign({ type: "image" }, json.output_image));
    return found;
  }

  // Fallback for classic generateContent responses (candidates[].content.parts[])
  if (Array.isArray(json.candidates)) {
    for (const cand of json.candidates) {
      const parts = cand && cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
      for (const p of parts) pushImg(p);
    }
  }

  return found;
}

async function callNb3Api(payload, apiKey, timeoutMs = NB3_DEFAULT_TIMEOUT_MS, retryOpts = {}) {
  const key = apiKey || process.env.GEMINI_API_KEY || "";
  if (!key) {
    const err = new Error(
      "GEMINI_API_KEY is not set. Set GEMINI_API_KEY for direct Nano Banana 3 REST calls, or use the built-in image-generator subagent fallback + `nb3-layers.js chroma-key` + `inspect-layers`."
    );
    err.code = "NO_GEMINI_API_KEY";
    throw err;
  }

  const endpoint = "https://generativelanguage.googleapis.com/v1beta/interactions";
  const maxRetries = Math.max(0, Math.min(3, Number.isInteger(retryOpts.maxRetries) ? retryOpts.maxRetries : 2));
  const sleepFn = typeof retryOpts.sleepFn === "function"
    ? retryOpts.sleepFn
    : (ms) => new Promise((r) => setTimeout(r, ms));

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.max(60000, timeoutMs));
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": key,
        },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      const text = await res.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch {}
      if (!res.ok) {
        // Retry ONLY transient rate-limit / unavailable responses (429 / 503) — never retry 500 or timeouts to avoid double-billing!
        if ((res.status === 429 || res.status === 503) && attempt < maxRetries) {
          const raRaw = res.headers && typeof res.headers.get === "function" ? res.headers.get("retry-after") : null;
          let waitMs = Math.min(30000, 1500 * Math.pow(2, attempt));
          if (raRaw) {
            const secs = Number(raRaw);
            if (Number.isFinite(secs) && secs >= 0) {
              waitMs = Math.min(30000, Math.max(250, Math.round(secs * 1000)));
            } else {
              const dt = Date.parse(raRaw);
              if (Number.isFinite(dt)) {
                waitMs = Math.min(30000, Math.max(250, dt - Date.now()));
              }
            }
          }
          clearTimeout(timer);
          await sleepFn(waitMs);
          continue;
        }
        const rawMsg = (parsed && parsed.error && parsed.error.message) || text.slice(0, 400);
        const safeMsg = key ? String(rawMsg).split(key).join("<redacted-api-key>") : String(rawMsg);
        throw new Error(`Nano Banana 3 HTTP ${res.status}: ${safeMsg}`);
      }
      return parsed;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Nano Banana 3 request exhausted retries");
}

function readImageAsBase64(imgPath) {
  const abs = path.resolve(imgPath);
  const buf = fs.readFileSync(abs);
  const ext = path.extname(abs).toLowerCase();
  const mimeType = ext === ".jpg" || ext === ".jpeg"
    ? "image/jpeg"
    : (ext === ".webp" ? "image/webp" : "image/png");
  return { base64: buf.toString("base64"), mimeType };
}

function buildDecomposePrompt(layerNames, isRecursiveSubPass) {
  const list = layerNames.map((n, i) => `${i + 1}. ${n}`).join("\n");
  if (isRecursiveSubPass) {
    return [
      "Decompose the provided isolated transparent character RGBA image into separate full-canvas transparent PNG layers, one per requested body/costume part:",
      list,
      "",
      "Strict pixel-registration & 2D puppet rigging rules:",
      "- EVERY output PNG MUST keep the exact full-canvas dimensions and exact pixel alignment of the input image (zero cropping, zero shifting, zero rescaling).",
      "- Every output layer MUST have a clean transparent RGBA background with zero halos or checkerboard.",
      "- Extend occluded joint regions by 8-16 pixels behind front layers (e.g., extend torso neck slightly behind head, back hair behind neck/shoulders) so rotating joints during 2D headbop animation never reveals transparent cracks.",
      "- Preserve exact line art, shading, colors, and proportions of the original input.",
    ].join("\n");
  }
  return [
    "Decompose the provided image into separate full-canvas PNG layers in back-to-front order:",
    list,
    "",
    "Strict composition & inpainting rules:",
    "- EVERY output PNG MUST keep the exact full-canvas dimensions and exact pixel coordinates of the input image.",
    "- The background layer must be completely and seamlessly inpainted behind all removed foreground/midground elements so camera parallax never exposes empty holes.",
    "- All midground, hero character, and foreground FX layers must have crisp transparent RGBA backgrounds with zero edge fringes.",
    "- Preserve exact visual style, lighting, colors, and sharpness of the source image.",
  ].join("\n");
}

function splitIntoBatches(items, maxPerBatch = 6) {
  const cap = Math.max(1, Math.min(6, Number(maxPerBatch) || 6));
  const batches = [];
  for (let i = 0; i < items.length; i += cap) {
    batches.push(items.slice(i, i + cap));
  }
  return batches;
}

function saveSvgLayerOutputs(imgs, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const files = [];
  let svgIdx = 0;
  let pngIdx = 0;
  for (const im of imgs) {
    const isSvg = String(im.mimeType || "").toLowerCase().includes("svg");
    const fn = isSvg
      ? `${String(++svgIdx).padStart(2, "0")}_layered.svg`
      : `${String(++pngIdx).padStart(2, "0")}_preview.png`;
    fs.writeFileSync(path.join(outDir, fn), Buffer.from(im.base64, "base64"));
    files.push({ file: fn, mimeType: im.mimeType || (isSvg ? "image/svg+xml" : "image/png") });
  }
  return files;
}

async function runDecomposePipeline(opts) {
  const isRecursive = Boolean(opts.recursive);
  let srcPath = opts.inputPath || "";
  if (opts.fromManifest) {
    const resolved = resolveLayerFromManifest(opts.fromManifest, opts.role || "hero");
    srcPath = resolved.filePath;
  } else if (srcPath && /\.json$/i.test(srcPath)) {
    const resolved = resolveLayerFromManifest(srcPath, opts.role || "hero");
    srcPath = resolved.filePath;
  }
  if (!srcPath) throw new Error("Missing input image or --from-manifest path");

  const outDir = path.resolve(opts.outDir || "layers-out");
  const rawNames = (Array.isArray(opts.names) ? opts.names : String(opts.names || "").split(","))
    .map((s) => String(s).trim().replace(/[^a-zA-Z0-9_-]/g, "_"))
    .filter(Boolean);
  if (rawNames.length === 0) throw new Error("At least one layer/part name is required");

  if (!isRecursive && rawNames.length > 6) throw new RangeError("Pass 1 accepts at most six layers. Split remaining parts recursively.");
  if (new Set(rawNames).size !== rawNames.length) throw new Error("Duplicate layer name");
  const batches = isRecursive ? splitIntoBatches(rawNames, 6) : [rawNames];
  const srcImg = readImageAsBase64(srcPath);
  const apiCaller = typeof opts.apiCaller === "function" ? opts.apiCaller : callNb3Api;
  fs.mkdirSync(outDir, { recursive: true });

  const saved = [];
  for (let b = 0; b < batches.length; b += 1) {
    const names = batches[b];
    const payload = buildNb3InteractionPayload({
      prompt: opts.prompt ? `${opts.prompt}\n\n${buildDecomposePrompt(names, isRecursive)}` : buildDecomposePrompt(names, isRecursive),
      images: [srcImg],
      imageSize: String(opts.imageSize || "2K").toUpperCase(),
      aspectRatio: opts.aspectRatio || undefined,
      thinkingLevel: opts.thinkingLevel || "high",
      background: isRecursive ? "transparent" : (opts.background || "auto"),
    });
    const json = await apiCaller(payload);
    const imgs = extractImagesFromNb3Response(json);
    if (imgs.length === 0) {
      throw new Error(`Nano Banana 3 returned 0 model_output images for batch ${b + 1}`);
    }
    if (!opts.allowPartial && imgs.length !== names.length) {
      throw new Error(
        `Layer count mismatch in batch ${b + 1}: requested ${names.length} (${names.join(", ")}), got ${imgs.length}. Pass --allow-partial only if intentionally accepting partial output.`
      );
    }
    const count = Math.min(imgs.length, names.length);
    for (let i = 0; i < count; i += 1) {
      const idxPrefix = String(saved.length + 1).padStart(2, "0");
      const name = names[i];
      const fileName = `${idxPrefix}_${name}.png`;
      fs.writeFileSync(path.join(outDir, fileName), Buffer.from(imgs[i].base64, "base64"));
      saved.push(fileName);
    }
  }

  const manifestPath = opts.manifestPath || path.join(outDir, "layers-manifest.json");
  const manifest = inspectLayersDir(outDir, {
    cleanFringe: opts.cleanFringe !== false,
    fringeThreshold: Number.isFinite(opts.fringeThreshold) ? opts.fringeThreshold : 16,
    manifestPath,
    onlyFiles: saved,
  });
  if (!manifest.ok) {
    throw new Error(`Layer inspection failed: ${manifest.errors.join("; ")}`);
  }

  return { ok: true, mode: isRecursive ? "decompose-recursive" : "decompose", sourcePath: path.resolve(srcPath), batches: batches.length, saved, manifestPath, manifest };
}

// ---------------------------------------------------------------------------
// CLI Argument Parser & Runner
// ---------------------------------------------------------------------------

const NB3_BOOLEAN_FLAGS = new Set([
  "clean-fringe",
  "chroma-key",
  "allow-partial",
  "recursive",
  "help",
  "version",
]);

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        if (NB3_BOOLEAN_FLAGS.has(key)) {
          flags[key] = true;
        } else {
          const next = argv[i + 1];
          if (next !== undefined && (!next.startsWith("-") || /^-\d/.test(next))) {
            flags[key] = next;
            i += 1;
          } else {
            flags[key] = true;
          }
        }
      }
    } else if (a === "-o" && argv[i + 1]) {
      flags.out = argv[i + 1];
      i += 1;
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

async function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const cmd = pos[0] || "";

  if (!cmd || cmd === "help" || flags.help) {
    console.log([
      "Rudex Edit — Nano Banana 3 Layer & PNG RGBA CLI (zero npm/Python deps)",
      "",
      "Usage:",
      "  node nb3-layers.js inspect-layers <dir> [--clean-fringe] [--fringe-threshold 16] [--manifest out.json]",
      "  node nb3-layers.js chroma-key <in.png> -o <out.png> [--color #00ff00] [--tolerance 42] [--feather 18]",
      "  node nb3-layers.js decompose <image> --out-dir <dir> [--layers bg,mid,character,fg] [--size 2K] [--aspect 9:16]",
      "  node nb3-layers.js decompose-recursive <fg.png|manifest.json> [--from-manifest layers-manifest.json] [--role hero] --out-dir <dir> [--parts hair_back,torso,head,bangs,bow] [--size 2K]",
      "  node nb3-layers.js mask-edit <base.png> <mask.png> --prompt \"...\" -o <out.png> [--size 2K]",
      "  node nb3-layers.js upscale <in.png> -o <out.png> [--size 4K]",
      "  node nb3-layers.js svg-layers --prompt \"...\" --out-dir <dir>",
    ].join("\n"));
    return;
  }

  if (cmd === "inspect-layers") {
    const dir = pos[1];
    if (!dir) throw new Error("Missing <dir> for inspect-layers");
    const manifest = inspectLayersDir(dir, {
      cleanFringe: Boolean(flags["clean-fringe"]),
      fringeThreshold: flags["fringe-threshold"] ? Number(flags["fringe-threshold"]) : 16,
      manifestPath: flags.manifest || flags.out || "",
      cleanedDir: flags["cleaned-dir"] || "",
    });
    console.log(JSON.stringify(manifest, null, 2));
    return;
  }

  if (cmd === "chroma-key") {
    const inFile = pos[1];
    const outFile = flags.out || pos[2];
    if (!inFile || !outFile) throw new Error("Usage: chroma-key <in.png> -o <out.png>");
    const res = chromaKeyPngBuffer(fs.readFileSync(path.resolve(inFile)), {
      color: flags.color || "#00ff00",
      tolerance: flags.tolerance !== undefined ? Number(flags.tolerance) : 42,
      feather: flags.feather !== undefined ? Number(flags.feather) : 18,
    });
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(path.resolve(outFile), res.pngBuffer);
    console.log(JSON.stringify({ ok: true, outFile: path.resolve(outFile), width: res.width, height: res.height, keyedPixels: res.keyedPixels }));
    return;
  }

  if (cmd === "decompose" || cmd === "decompose-recursive") {
    const isRecursive = cmd === "decompose-recursive";
    const defaultList = isRecursive
      ? "hair_back,torso_body,skirt_or_lower,arm_left,arm_right,head_face,hair_front_bangs,bow_or_accessory"
      : "background_clean,midground_props,character_full,foreground_fx";
    const res = await runDecomposePipeline({
      recursive: isRecursive,
      inputPath: pos[1] || "",
      fromManifest: flags["from-manifest"] || "",
      role: flags.role || "hero",
      outDir: flags["out-dir"] || flags.out || "layers-out",
      names: flags.parts || flags.layers || defaultList,
      prompt: flags.prompt || "",
      imageSize: flags.size || "2K",
      aspectRatio: flags.aspect || "",
      thinkingLevel: flags.thinking || "high",
      background: flags.background || "",
      manifestPath: flags.manifest || "",
      cleanFringe: !flags["no-clean"],
      fringeThreshold: flags["fringe-threshold"] ? Number(flags["fringe-threshold"]) : 16,
      allowPartial: Boolean(flags["allow-partial"]),
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (cmd === "mask-edit") {
    const baseImgPath = pos[1];
    const maskImgPath = pos[2];
    const outFile = flags.out || pos[3];
    if (!baseImgPath || !maskImgPath || !outFile || !flags.prompt) {
      throw new Error("Usage: mask-edit <base.png> <mask.png> --prompt \"...\" -o <out.png>");
    }
    const baseImg = readImageAsBase64(baseImgPath);
    const maskImg = readImageAsBase64(maskImgPath);
    const payload = buildNb3InteractionPayload({
      prompt: String(flags.prompt),
      images: [
        Object.assign({}, baseImg, { annotations: [{ type: "image_metadata", reference_type: "base_image" }] }),
        Object.assign({}, maskImg, { annotations: [{ type: "image_metadata", reference_type: "mask" }] }),
      ],
      imageSize: String(flags.size || "2K").toUpperCase(),
      thinkingLevel: flags.thinking || "medium",
      background: flags.background || "transparent",
    });
    const json = await callNb3Api(payload);
    const imgs = extractImagesFromNb3Response(json);
    if (imgs.length === 0) throw new Error("Nano Banana 3 returned 0 model_output images for mask-edit");
    const absOut = path.resolve(outFile);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, Buffer.from(imgs[0].base64, "base64"));
    console.log(JSON.stringify({ ok: true, outFile: absOut }));
    return;
  }

  if (cmd === "upscale") {
    const inFile = pos[1];
    const outFile = flags.out || pos[2];
    if (!inFile || !outFile) throw new Error("Usage: upscale <in.png> -o <out.png> [--size 4K]");
    const payload = buildNb3InteractionPayload({
      images: [readImageAsBase64(inFile)],
      imageSize: String(flags.size || "4K").toUpperCase(),
      task: "upscale",
    });
    const json = await callNb3Api(payload);
    const imgs = extractImagesFromNb3Response(json);
    if (imgs.length === 0) throw new Error("Nano Banana 3 returned 0 model_output images for upscale");
    const absOut = path.resolve(outFile);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, Buffer.from(imgs[0].base64, "base64"));
    console.log(JSON.stringify({ ok: true, outFile: absOut, size: String(flags.size || "4K").toUpperCase() }));
    return;
  }

  if (cmd === "svg-layers") {
    const outDir = path.resolve(flags["out-dir"] || flags.out || "svg-layers-out");
    if (!flags.prompt) throw new Error("Usage: svg-layers --prompt \"...\" --out-dir <dir>");
    const payload = buildNb3InteractionPayload({
      prompt: String(flags.prompt),
      imageSize: String(flags.size || "2K").toUpperCase(),
      aspectRatio: flags.aspect || undefined,
      thinkingLevel: flags.thinking || "high",
      task: "svg_layering",
    });
    const json = await callNb3Api(payload);
    const imgs = extractImagesFromNb3Response(json);
    if (imgs.length === 0) throw new Error("Nano Banana 3 returned 0 model_output assets for svg-layers");
    const files = saveSvgLayerOutputs(imgs, outDir);
    console.log(JSON.stringify({ ok: true, outDir, files }));
    return;
  }

  throw new Error(`Unknown subcommand: ${cmd}`);
}

module.exports = {
  NB3_MODEL,
  decodePngRgba,
  encodePngRgba,
  cleanSparseAlphaFringe,
  inspectPngBuffer,
  inspectLayersDir,
  resolveLayerFromManifest,
  chromaKeyPngBuffer,
  inferLayerRole,
  computeAutoPivot,
  buildNb3InteractionPayload,
  callNb3Api,
  extractImagesFromNb3Response,
  buildDecomposePrompt,
  splitIntoBatches,
  saveSvgLayerOutputs,
  runDecomposePipeline,
};

if (require.main === module) {
  main().catch((err) => {
    console.error(`[nb3-layers] ${err && err.message ? err.message : String(err)}`);
    process.exit(1);
  });
}
