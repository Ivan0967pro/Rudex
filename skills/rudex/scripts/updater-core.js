"use strict";

process.noAsar = true;

const fs = require("fs");
const path = require("path");
const os = require("os");
const zlib = require("zlib");
const crypto = require("crypto");
const http = require("http");
const https = require("https");
const { execFileSync, spawn, spawnSync } = require("child_process");
const { URL } = require("url");

const REPO_OWNER = "Ivan0967pro";
const REPO_NAME = "Rudex";
const DEFAULT_BRANCH = "main";
const API_LATEST_RELEASE_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const WEB_LATEST_RELEASE_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const RAW_MANIFEST_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${DEFAULT_BRANCH}/plugin.json`;
const API_COMMIT_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/${DEFAULT_BRANCH}`;
const ATOM_FEED_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/commits/${DEFAULT_BRANCH}.atom`;
const ARCHIVE_ZIP_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/archive/refs/heads/${DEFAULT_BRANCH}.zip`;
const DEFAULT_CHECK_INTERVAL_MS = 30 * 60 * 1000;
const DEFAULT_SNOOZE_MS = 6 * 60 * 60 * 1000;
const MAX_ZIP_BYTES = 50 * 1024 * 1024;

const ALLOWED_GITHUB_HOSTS = new Set([
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "codeload.github.com",
  "raw.githubusercontent.com",
]);

const SENSITIVE_REDIRECT_HEADERS = new Set([
  "authorization",
  "cookie",
  "proxy-authorization",
  "x-github-token",
  "if-none-match",
  "if-modified-since",
]);

function compareSemver(a, b) {
  const parse = (v) => {
    const stripped = String(v || "").trim().replace(/^v/i, "").split("+")[0];
    const m = /^(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+)|\.([A-Za-z][0-9A-Za-z.-]*)|([A-Za-z][0-9A-Za-z.-]*))?$/.exec(stripped);
    const core = m ? m[1] : stripped.split("-")[0];
    const preStr = m ? (m[2] || m[3] || m[4] || "") : (stripped.indexOf("-") !== -1 ? stripped.slice(stripped.indexOf("-") + 1) : "");
    const parts = core.split(".").map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) ? n : 0;
    });
    while (parts.length < 3) parts.push(0);
    const pre = preStr
      ? preStr
          .split(".")
          .filter(Boolean)
          .map((id) => (/^\d+$/.test(id) ? { num: true, v: parseInt(id, 10) } : { num: false, v: id }))
      : [];
    return { parts, pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.parts.length, pb.parts.length);
  for (let i = 0; i < len; i += 1) {
    const da = pa.parts[i] || 0;
    const db = pb.parts[i] || 0;
    if (da !== db) return da - db;
  }
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;
  const plen = Math.max(pa.pre.length, pb.pre.length);
  for (let i = 0; i < plen; i += 1) {
    if (i >= pa.pre.length) return -1;
    if (i >= pb.pre.length) return 1;
    const ia = pa.pre[i];
    const ib = pb.pre[i];
    if (ia.num && ib.num) {
      if (ia.v !== ib.v) return ia.v - ib.v;
    } else if (ia.num !== ib.num) {
      return ia.num ? -1 : 1;
    } else if (ia.v !== ib.v) {
      return ia.v < ib.v ? -1 : 1;
    }
  }
  return 0;
}

function extractCommitShaFromText(str) {
  const m = /\b([0-9a-f]{40})\b/i.exec(String(str || ""));
  return m ? m[1].toLowerCase() : "";
}

function parseReleaseHighlights(body, limit = 6) {
  const maxItems = Math.max(1, Math.min(10, Number(limit) || 6));
  const out = [];
  if (typeof body !== "string" || !body.trim()) return out;
  const stripMd = (s) => String(s || "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  for (const rawLine of body.split(/\r?\n/)) {
    const m = /^\s*[-*]\s+\*\*([^*]{2,120})\*\*(?:\s*(?:—|–|-|:)\s*(.+))?$/.exec(rawLine);
    if (!m || !m[1]) continue;
    const rawTitle = stripMd(m[1]);
    if (!rawTitle) continue;
    const title = rawTitle.length > 76 ? `${rawTitle.slice(0, 73).trimEnd()}…` : rawTitle;
    let desc = "";
    if (m[2]) {
      const cleaned = stripMd(m[2]);
      const firstSent = cleaned.split(/(?<=[.!?])\s+/)[0] || cleaned;
      const base = firstSent.length >= 28 ? firstSent : cleaned;
      desc = base.length > 150 ? `${base.slice(0, 147).trimEnd()}…` : base;
    }
    out.push({ title, desc });
    if (out.length >= maxItems) break;
  }
  return out;
}

function extractCommitShaFromReleaseBody(body) {
  const m = /^\s*(?:[-*]\s+)?Commit:\s*`?([0-9a-f]{40})`?\b/im.exec(String(body || ""));
  return m ? m[1].toLowerCase() : "";
}

function parseRateLimitInfo(status, headers = {}) {
  const hdrs = {};
  if (headers && typeof headers === "object") {
    for (const [k, v] of Object.entries(headers)) {
      hdrs[String(k).toLowerCase()] = Array.isArray(v) ? v[0] : v;
    }
  }
  const remaining = hdrs["x-ratelimit-remaining"];
  const resetRaw = hdrs["x-ratelimit-reset"];
  const retryAfterRaw = hdrs["retry-after"];
  let retryAfter = null;
  if (retryAfterRaw !== undefined && retryAfterRaw !== null && String(retryAfterRaw).trim() !== "") {
    const s = String(retryAfterRaw).trim();
    if (/^\d+$/.test(s)) {
      retryAfter = Math.max(0, parseInt(s, 10));
    } else {
      const ts = Date.parse(s);
      if (Number.isFinite(ts)) {
        retryAfter = Math.max(0, Math.ceil((ts - Date.now()) / 1000));
      }
    }
  }
  let rateLimitReset = null;
  if (resetRaw !== undefined && resetRaw !== null && /^\d+$/.test(String(resetRaw).trim())) {
    rateLimitReset = parseInt(String(resetRaw).trim(), 10);
    if (retryAfter === null) {
      retryAfter = Math.max(0, Math.ceil(rateLimitReset - Date.now() / 1000));
    }
  }
  const rateLimited =
    status === 429 ||
    (status === 403 && (String(remaining).trim() === "0" || retryAfter !== null || rateLimitReset !== null));
  return { rateLimited, retryAfter, rateLimitReset };
}

function computeFileSha256(filePath) {
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.allocUnsafe(256 * 1024);
    while (true) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (n <= 0) break;
      hash.update(n === buf.length ? buf : buf.subarray(0, n));
    }
    return hash.digest("hex").toLowerCase();
  } finally {
    fs.closeSync(fd);
  }
}

function parseSha256Sums(text) {
  const map = {};
  const lines = String(text || "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line);
    if (!m) continue;
    const hex = m[1].toLowerCase();
    const rawName = m[2].trim();
    const baseName = path.basename(rawName.replace(/\\/g, "/"));
    if (baseName) {
      map[baseName] = hex;
      map[baseName.toLowerCase()] = hex;
    }
  }
  return map;
}

function verifyFileSha256(filePath, expectedHex) {
  const exp = String(expectedHex || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(exp)) {
    return { ok: false, actual: "", expected: exp, reason: "INVALID_EXPECTED_SHA256" };
  }
  const actual = computeFileSha256(filePath);
  return {
    ok: actual === exp,
    actual,
    expected: exp,
  };
}

function readZipEocdComment(zipPath) {
  let fd = null;
  try {
    if (!zipPath || !fs.existsSync(zipPath)) return "";
    const st = fs.statSync(zipPath);
    if (!st.isFile() || st.size < 22) return "";
    const tailLen = Math.min(st.size, 65560);
    const startOffset = st.size - tailLen;
    const buf = Buffer.allocUnsafe(tailLen);
    fd = fs.openSync(zipPath, "r");
    let total = 0;
    while (total < tailLen) {
      const n = fs.readSync(fd, buf, total, tailLen - total, startOffset + total);
      if (n <= 0) break;
      total += n;
    }
    const view = total === tailLen ? buf : buf.subarray(0, total);
    for (let pos = view.length - 22; pos >= 0; pos -= 1) {
      if (
        view[pos] === 0x50 &&
        view[pos + 1] === 0x4b &&
        view[pos + 2] === 0x05 &&
        view[pos + 3] === 0x06
      ) {
        const commentLen = view.readUInt16LE(pos + 20);
        if (pos + 22 + commentLen === view.length) {
          return view.subarray(pos + 22, pos + 22 + commentLen).toString("utf8").trim();
        }
      }
    }
    return "";
  } catch (_e) {
    return "";
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_e) {}
    }
  }
}

function readGitHeadMeta(repoRoot) {
  const empty = { commitSha: "", commitShort: "", commitDate: "" };
  try {
    if (!repoRoot) return empty;
    const gitDir = path.join(repoRoot, ".git");
    if (!fs.existsSync(gitDir)) return empty;
    const headPath = path.join(gitDir, "HEAD");
    if (!fs.existsSync(headPath)) return empty;
    const headText = fs.readFileSync(headPath, "utf8").trim();
    let commitSha = "";
    const refM = /^ref:\s*(.+)$/i.exec(headText);
    if (/^[0-9a-f]{40}$/i.test(headText)) {
      commitSha = headText.toLowerCase();
    } else if (refM && refM[1]) {
      const refRel = refM[1].trim();
      const looseRefPath = path.join(gitDir, ...refRel.split("/"));
      if (fs.existsSync(looseRefPath)) {
        const val = fs.readFileSync(looseRefPath, "utf8").trim();
        if (/^[0-9a-f]{40}$/i.test(val)) commitSha = val.toLowerCase();
      } else {
        const packedPath = path.join(gitDir, "packed-refs");
        if (fs.existsSync(packedPath)) {
          const lines = fs.readFileSync(packedPath, "utf8").split(/\r?\n/);
          for (let i = 0; i < lines.length; i += 1) {
            const line = lines[i].trim();
            if (!line || line.startsWith("#") || line.startsWith("^")) continue;
            const parts = line.split(/\s+/);
            if (parts.length >= 2 && parts[1] === refRel && /^[0-9a-f]{40}$/i.test(parts[0])) {
              commitSha = parts[0].toLowerCase();
              break;
            }
          }
        }
      }
    }
    if (!commitSha) return empty;
    let commitDate = "";
    try {
      const iso = execFileSync("git", ["show", "-s", "--format=%cI", "HEAD"], {
        cwd: repoRoot,
        encoding: "utf8",
        timeout: 1500,
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      });
      if (iso && iso.trim()) commitDate = iso.trim();
    } catch (_e) {}
    return {
      commitSha,
      commitShort: commitSha.slice(0, 7),
      commitDate,
    };
  } catch (_e) {
    return empty;
  }
}

function evaluateUpdateAvailability(installed, remote) {
  const inst = installed && typeof installed === "object" ? installed : {};
  const rem = remote && typeof remote === "object" ? remote : {};
  const instVer = String(inst.version || "0.0.0").trim() || "0.0.0";
  const remVer = String(rem.version || "").trim();
  const remSha = String(rem.commitSha || "").trim().toLowerCase();
  const instSha = String(inst.commitSha || "").trim().toLowerCase();
  const updateKey = `${remVer || instVer}:${remSha ? remSha.slice(0, 12) : "release"}`;

  const verCmp = remVer ? compareSemver(remVer, instVer) : 0;
  if (verCmp > 0) {
    return { available: true, reason: "version", updateKey };
  }
  if (verCmp < 0) {
    return { available: false, reason: "ahead-version", updateKey };
  }

  if (remSha && instSha) {
    if (remSha === instSha) {
      return { available: false, reason: "up-to-date", updateKey };
    }
    const remMs = Date.parse(rem.commitDate || "") || 0;
    const instMs = Date.parse(inst.commitDate || "") || Date.parse(inst.patchedAt || "") || 0;
    if (remMs > 0 && instMs > 0 && remMs < instMs - 60000) {
      return { available: false, reason: "local-newer", updateKey };
    }
    return { available: true, reason: "commit", updateKey };
  }

  if (remSha && !instSha) {
    const remMs = Date.parse(rem.commitDate || "") || 0;
    const patchMs = Date.parse(inst.patchedAt || "") || 0;
    if (remMs > 0 && patchMs > 0 && remMs > patchMs + 120000) {
      return { available: true, reason: "newer-commit-time", updateKey };
    }
    return { available: false, reason: "up-to-date-no-sha", updateKey };
  }

  return { available: false, reason: "up-to-date", updateKey };
}

function isLoopbackHostname(hostname) {
  const h = String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "::1" || h === "127.0.0.1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h);
}

function isAllowedGithubHost(hostname) {
  const h = String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  return ALLOWED_GITHUB_HOSTS.has(h);
}

function stripSensitiveHeadersForCrossOrigin(opts = {}, prevOrigin = "", nextOrigin = "") {
  if (!prevOrigin || !nextOrigin || prevOrigin === nextOrigin) return opts;
  const cleanedHeaders = {};
  if (opts.headers && typeof opts.headers === "object") {
    for (const [k, v] of Object.entries(opts.headers)) {
      if (!SENSITIVE_REDIRECT_HEADERS.has(String(k).toLowerCase())) {
        cleanedHeaders[k] = v;
      }
    }
  }
  const nextOpts = Object.assign({}, opts, { headers: cleanedHeaders });
  delete nextOpts.ifNoneMatch;
  return nextOpts;
}

function parseAllowedHttpUrl(targetUrl, prevProtocol = "", prevHostname = "") {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch (_err) {
    throw new Error(`Invalid URL: ${targetUrl}`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`Blocked URL containing credentials: ${parsed.origin}`);
  }
  const nextHost = parsed.hostname;
  const nextIsLoopback = isLoopbackHostname(nextHost);
  if (!nextIsLoopback && parsed.port) {
    throw new Error(`Blocked non-default port in download URL: ${parsed.origin}`);
  }
  const prevWasRedirect = Boolean(prevProtocol);
  const prevWasLoopback = prevHostname ? isLoopbackHostname(prevHostname) : false;

  if (parsed.protocol === "http:") {
    if (prevProtocol === "https:") {
      throw new Error(`Blocked insecure HTTP redirect downgrade from HTTPS: ${parsed.origin}`);
    }
    if (!nextIsLoopback) {
      throw new Error(`Blocked insecure HTTP URL for non-loopback host: ${nextHost}`);
    }
    if (prevWasRedirect && prevHostname && !prevWasLoopback) {
      throw new Error(`Blocked redirect to loopback host: ${nextHost}`);
    }
  } else if (parsed.protocol === "https:") {
    if (!isAllowedGithubHost(nextHost)) {
      const allowLocalLoopback = nextIsLoopback && (!prevWasRedirect || (prevHostname && prevWasLoopback));
      if (!allowLocalLoopback) {
        throw new Error(
          prevWasRedirect
            ? `Blocked HTTPS redirect to untrusted host: ${nextHost}`
            : `Blocked HTTPS URL for untrusted host: ${nextHost}`
        );
      }
    } else {
      const hostLow = String(nextHost || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
      if (
        hostLow === "github.com" ||
        hostLow === "api.github.com" ||
        hostLow === "codeload.github.com" ||
        hostLow === "raw.githubusercontent.com"
      ) {
        let decodedPath = parsed.pathname || "/";
        try {
          decodedPath = decodeURIComponent(decodedPath);
        } catch (_decErr) {
          throw new Error(`Invalid URL encoding in GitHub path: ${parsed.pathname}`);
        }
        const normPath = path.posix.normalize(decodedPath).toLowerCase();
        const ownerRepo = `${REPO_OWNER}/${REPO_NAME}`.toLowerCase();
        const requiredPrefix = hostLow === "api.github.com" ? `/repos/${ownerRepo}/` : `/${ownerRepo}/`;
        if (decodedPath.includes("\\") || normPath.includes("/../") || !normPath.startsWith(requiredPrefix)) {
          throw new Error(`Blocked GitHub URL outside ${REPO_OWNER}/${REPO_NAME}: ${parsed.origin}${parsed.pathname}`);
        }
      }
    }
  }
  return parsed;
}

function httpGetBuffer(targetUrl, opts = {}, redirectCount = 0, prevProtocol = "", prevHostname = "") {
  const maxRedirects = typeof opts.maxRedirects === "number" ? opts.maxRedirects : 6;
  const timeoutMs = typeof opts.timeoutMs === "number" ? opts.timeoutMs : 15000;
  const maxBytes = typeof opts.maxBytes === "number" ? opts.maxBytes : MAX_ZIP_BYTES;

  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(val);
    };

    let parsed;
    try {
      parsed = parseAllowedHttpUrl(targetUrl, prevProtocol, prevHostname);
    } catch (err) {
      done(err);
      return;
    }

    const client = parsed.protocol === "http:" ? http : https;
    const headers = Object.assign(
      {
        "User-Agent": "Rudex-Updater",
      },
      opts.headers || {}
    );
    if (opts.accept) headers.Accept = opts.accept;
    if (opts.ifNoneMatch) headers["If-None-Match"] = opts.ifNoneMatch;

    const req = client.request(
      parsed,
      {
        method: "GET",
        headers,
      },
      (res) => {
        const status = res.statusCode || 0;
        const loc = res.headers && res.headers.location;
        if (loc && [301, 302, 303, 307, 308].includes(status)) {
          res.resume();
          if (opts.followRedirects === false) {
            done(null, { status, headers: res.headers || {}, body: Buffer.alloc(0) });
            return;
          }
          if (redirectCount >= maxRedirects) {
            done(new Error("Too many HTTP redirects"));
            return;
          }
          let nextParsed;
          try {
            nextParsed = new URL(loc, parsed);
          } catch (err) {
            done(new Error("Invalid redirect location"));
            return;
          }
          const nextOpts = stripSensitiveHeadersForCrossOrigin(opts, parsed.origin, nextParsed.origin);
          httpGetBuffer(nextParsed.toString(), nextOpts, redirectCount + 1, parsed.protocol, parsed.hostname).then(
            (v) => done(null, v),
            (e) => done(e)
          );
          return;
        }

        if (status === 304) {
          res.resume();
          done(null, { status: 304, headers: res.headers || {}, body: Buffer.alloc(0) });
          return;
        }

        const chunks = [];
        let totalBytes = 0;
        res.on("data", (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes > maxBytes) {
            req.destroy();
            res.destroy();
            done(new Error(`Response exceeded max size (${maxBytes} bytes)`));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          done(null, {
            status,
            headers: res.headers || {},
            body: Buffer.concat(chunks),
          });
        });
        res.on("error", (err) => done(err));
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Request timeout after ${timeoutMs}ms`));
    });
    req.on("error", (err) => done(err));
    req.end();
  });
}

function httpDownloadToFile(targetUrl, destPath, opts = {}, redirectCount = 0, prevProtocol = "", prevHostname = "") {
  const maxRedirects = typeof opts.maxRedirects === "number" ? opts.maxRedirects : 6;
  const timeoutMs = typeof opts.timeoutMs === "number" ? opts.timeoutMs : 60000;
  const maxBytes = typeof opts.maxBytes === "number" ? opts.maxBytes : MAX_ZIP_BYTES;

  return new Promise((resolve, reject) => {
    let settled = false;
    let activeWs = null;
    const cleanupPartial = () => {
      try {
        if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
      } catch (_e) {}
    };
    const done = (err, val) => {
      if (settled) return;
      settled = true;
      if (err) {
        if (activeWs && !activeWs.closed) {
          const wsRef = activeWs;
          activeWs = null;
          let cleaned = false;
          const finishErr = () => {
            if (cleaned) return;
            cleaned = true;
            cleanupPartial();
            reject(err);
          };
          wsRef.once("close", finishErr);
          try { wsRef.destroy(); } catch {}
          setTimeout(finishErr, 300).unref();
          return;
        }
        cleanupPartial();
        reject(err);
      } else {
        resolve(val);
      }
    };

    let parsed;
    try {
      parsed = parseAllowedHttpUrl(targetUrl, prevProtocol, prevHostname);
    } catch (err) {
      done(err);
      return;
    }

    const client = parsed.protocol === "http:" ? http : https;
    const headers = Object.assign({ "User-Agent": "Rudex-Updater" }, opts.headers || {});
    if (opts.accept && !headers.Accept && !headers.accept) headers.Accept = opts.accept;
    const req = client.request(parsed, { method: "GET", headers }, (res) => {
      const status = res.statusCode || 0;
      const loc = res.headers && res.headers.location;
      if (loc && [301, 302, 303, 307, 308].includes(status)) {
        res.resume();
        if (redirectCount >= maxRedirects) {
          done(new Error("Too many HTTP redirects"));
          return;
        }
        let nextParsed;
        try {
          nextParsed = new URL(loc, parsed);
        } catch (_err) {
          done(new Error("Invalid redirect location"));
          return;
        }
        const nextOpts = stripSensitiveHeadersForCrossOrigin(opts, parsed.origin, nextParsed.origin);
        httpDownloadToFile(nextParsed.toString(), destPath, nextOpts, redirectCount + 1, parsed.protocol, parsed.hostname).then(
          (v) => done(null, v),
          (e) => done(e)
        );
        return;
      }

      if (status < 200 || status >= 300) {
        res.resume();
        done(new Error(`HTTP ${status} while downloading update archive`));
        return;
      }

      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const ws = fs.createWriteStream(destPath);
      activeWs = ws;
      let totalBytes = 0;
      let streamFinished = false;

      res.on("data", (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > maxBytes) {
          req.destroy();
          res.destroy();
          ws.destroy();
          done(new Error(`Archive exceeded max allowed size (${maxBytes} bytes)`));
        }
      });
      res.on("aborted", () => {
        ws.destroy();
        done(new Error("Download aborted before completion"));
      });
      res.on("error", (err) => {
        ws.destroy();
        done(err);
      });
      ws.on("error", (err) => {
        req.destroy();
        done(err);
      });
      ws.on("finish", () => {
        streamFinished = true;
        if (res.complete === false) {
          done(new Error("Incomplete update archive download"));
          return;
        }
        if (ws.closed) {
          done(null, { path: destPath, sizeBytes: totalBytes });
        }
      });
      ws.on("close", () => {
        if (!streamFinished) {
          done(new Error("Update archive write stream closed prematurely"));
          return;
        }
        if (res.complete === false) {
          done(new Error("Incomplete update archive download"));
          return;
        }
        done(null, { path: destPath, sizeBytes: totalBytes });
      });
      res.pipe(ws);
    });

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Download timeout after ${timeoutMs}ms`));
    });
    req.on("error", (err) => done(err));
    req.end();
  });
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function parseGithubAtomFeed(xmlText) {
  const xml = String(xmlText || "");
  const entryM = /<entry\b[^>]*>([\s\S]*?)<\/entry>/i.exec(xml);
  if (!entryM) return null;
  const entry = entryM[1];
  const linkM = /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/i.exec(entry);
  const idM = /<id\b[^>]*>([\s\S]*?)<\/id>/i.exec(entry);
  const updatedM = /<updated\b[^>]*>([\s\S]*?)<\/updated>/i.exec(entry);
  const titleM = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(entry);

  const htmlUrl = linkM ? decodeXmlEntities(linkM[1].trim()) : "";
  const commitSha = extractCommitShaFromText(htmlUrl) || extractCommitShaFromText(idM ? idM[1] : "");
  if (!commitSha) return null;

  const rawTitle = titleM ? decodeXmlEntities(titleM[1]) : "";
  const commitMessage = rawTitle.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || "";
  return {
    commitSha,
    commitShort: commitSha.slice(0, 7),
    commitDate: updatedM ? updatedM[1].trim() : "",
    commitMessage: commitMessage.slice(0, 120),
    htmlUrl,
  };
}

async function resolveWebLatestReleaseFallback(opts = {}) {
  const timeoutMs = typeof opts.timeoutMs === "number" ? opts.timeoutMs : 15000;
  const webLatestUrl = opts.webReleaseLatestUrl || WEB_LATEST_RELEASE_URL;
  const res = await httpGetBuffer(webLatestUrl, {
    timeoutMs: Math.min(timeoutMs, 10000),
    accept: "text/html,application/xhtml+xml,*/*",
    followRedirects: false,
    maxBytes: 256 * 1024,
  });
  if (!res || ![301, 302, 303, 307, 308].includes(res.status) || !res.headers || !res.headers.location) {
    return null;
  }
  const baseParsed = parseAllowedHttpUrl(webLatestUrl);
  const nextParsed = parseAllowedHttpUrl(new URL(String(res.headers.location), baseParsed).toString(), baseParsed.protocol, baseParsed.hostname);
  const tagMatch = /\/releases\/tag\/([^/?#]+)$/i.exec(nextParsed.pathname || "");
  if (!tagMatch || !tagMatch[1]) return null;
  const tagName = decodeURIComponent(tagMatch[1]).trim();
  const relVersion = tagName.replace(/^v/i, "").trim();
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(relVersion)) return null;

  const zipName = `rudex-v${relVersion}.zip`;
  const downloadBase = opts.webReleaseDownloadBaseUrl
    ? String(opts.webReleaseDownloadBaseUrl).replace(/\/+$/, "")
    : `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/${encodeURIComponent(tagName)}`;
  const archiveUrl = `${downloadBase}/${encodeURIComponent(zipName)}`;
  const checksumUrl = `${downloadBase}/SHA256SUMS.txt`;

  const sumRes = await httpGetBuffer(checksumUrl, {
    timeoutMs: Math.min(timeoutMs, 10000),
    accept: "text/plain, */*",
    maxBytes: 256 * 1024,
  });
  if (!sumRes || sumRes.status < 200 || sumRes.status >= 300) return null;
  const sumText = sumRes.body.toString("utf8");
  const sums = parseSha256Sums(sumText);
  const sha256 = sums[zipName] || sums[zipName.toLowerCase()] || "";
  if (!/^[0-9a-f]{64}$/i.test(sha256)) return null;
  const commitSha = extractCommitShaFromReleaseBody(sumText) || extractCommitShaFromText(sumText) || "";

  return {
    ok: true,
    etag: "",
    remote: {
      version: relVersion,
      tagName,
      commitSha,
      commitShort: commitSha ? commitSha.slice(0, 7) : "",
      commitDate: "",
      commitMessage: `Rudex ${tagName}`,
      highlights: [],
      htmlUrl: nextParsed.toString(),
      archiveUrl,
      sha256,
      checksumUrl,
      source: "release",
      fallback: "web-redirect",
    },
  };
}

async function checkRemoteRelease(opts = {}) {
  const bypassCache = Boolean(opts.bypassCache);
  const timeoutMs = typeof opts.timeoutMs === "number" ? opts.timeoutMs : 15000;
  const prevEtag = !bypassCache && typeof opts.prevEtag === "string" ? opts.prevEtag : "";
  const prevRemote = opts.prevRemote && typeof opts.prevRemote === "object" ? opts.prevRemote : null;
  const allowUnverifiedBranch = Boolean(opts.allowUnverifiedBranch === true);
  const isDevChannel = opts.channel === "dev";
  const canFallbackToBranch = allowUnverifiedBranch || isDevChannel;
  const tryReleaseApi =
    Boolean(opts.releaseApiUrl) ||
    (!opts.manifestUrl && !opts.commitApiUrl && !isDevChannel);

  if (tryReleaseApi) {
    const relUrl = opts.releaseApiUrl || API_LATEST_RELEASE_URL;
    const probeBranchAhead = async (baseVersion) => {
      if (!canFallbackToBranch) return false;
      if (!baseVersion || (!opts.manifestUrl && relUrl !== API_LATEST_RELEASE_URL)) return false;
      try {
        const probeManifestUrl = opts.manifestUrl || RAW_MANIFEST_URL;
        const probeUrl = bypassCache
          ? `${probeManifestUrl}${probeManifestUrl.includes("?") ? "&" : "?"}t=${Date.now()}`
          : probeManifestUrl;
        const mRes = await httpGetBuffer(probeUrl, {
          timeoutMs: Math.min(timeoutMs, 6000),
          accept: "application/json",
          maxBytes: 256 * 1024,
        });
        if (mRes && mRes.status >= 200 && mRes.status < 300) {
          const mPkg = JSON.parse(mRes.body.toString("utf8"));
          const branchVer = mPkg && typeof mPkg.version === "string" ? mPkg.version.trim() : "";
          if (branchVer && compareSemver(branchVer, baseVersion) > 0) {
            return true;
          }
        }
      } catch (_probeErr) {}
      return false;
    };
    try {
      const relRes = await httpGetBuffer(relUrl, {
        timeoutMs,
        accept: "application/vnd.github+json",
        ifNoneMatch: prevEtag && prevRemote && prevRemote.source === "release" ? prevEtag : undefined,
        maxBytes: 2 * 1024 * 1024,
      });
      if (relRes && relRes.status === 304 && prevRemote) {
        const cachedBranchAhead = canFallbackToBranch ? await probeBranchAhead(prevRemote.version) : false;
        if (!cachedBranchAhead) {
          return {
            ok: true,
            notModified: true,
            etag: (relRes.headers && relRes.headers.etag) || prevEtag,
            remote: prevRemote,
          };
        }
      } else if (relRes && relRes.status >= 200 && relRes.status < 300) {
        const data = JSON.parse(relRes.body.toString("utf8"));
        if (data && !data.draft && typeof data.tag_name === "string" && data.tag_name.trim()) {
          const tagName = data.tag_name.trim();
          const relVersion = tagName.replace(/^v/i, "").trim();
          const assets = Array.isArray(data.assets) ? data.assets : [];
          const expectedZipName = `rudex-v${relVersion}.zip`.toLowerCase();
          const zipAsset =
            assets.find(
              (a) =>
                a &&
                typeof a.name === "string" &&
                a.name.toLowerCase() === expectedZipName &&
                typeof a.browser_download_url === "string"
            ) ||
            assets.find(
              (a) => a && typeof a.name === "string" && /\.zip$/i.test(a.name) && typeof a.browser_download_url === "string"
            );
          const sumAsset = assets.find(
            (a) =>
              a &&
              typeof a.name === "string" &&
              /^(sha256sums|checksums)(\.txt)?$|\.sha256(\.txt)?$/i.test(a.name) &&
              typeof a.browser_download_url === "string"
          );
          const archiveUrl =
            (zipAsset && zipAsset.browser_download_url) ||
            (typeof data.zipball_url === "string" && data.zipball_url) ||
            `https://github.com/${REPO_OWNER}/${REPO_NAME}/archive/refs/tags/${encodeURIComponent(tagName)}.zip`;

          // Only probe unverified branch drift when caller explicitly opts in (allowUnverifiedBranch / dev channel)
          const branchIsAheadOfRelease = canFallbackToBranch ? await probeBranchAhead(relVersion) : false;
          if (!branchIsAheadOfRelease) {
            let sha256 = "";
            let checksumUrl = "";
            if (sumAsset && sumAsset.browser_download_url && zipAsset && zipAsset.name) {
              checksumUrl = sumAsset.browser_download_url;
              let sumErrMsg = "";
              try {
                const sumRes = await httpGetBuffer(checksumUrl, {
                  timeoutMs: Math.min(timeoutMs, 10000),
                  accept: "text/plain, */*",
                  maxBytes: 256 * 1024,
                });
                if (!sumRes || sumRes.status < 200 || sumRes.status >= 300) {
                  sumErrMsg = `HTTP ${sumRes ? sumRes.status : 0} fetching ${sumAsset.name}`;
                } else {
                  const sums = parseSha256Sums(sumRes.body.toString("utf8"));
                  sha256 = sums[zipAsset.name] || sums[zipAsset.name.toLowerCase()] || "";
                  if (!/^[0-9a-f]{64}$/i.test(sha256)) {
                    sumErrMsg = `Checksum entry missing for ${zipAsset.name} in ${sumAsset.name}`;
                  }
                }
              } catch (sumErr) {
                sumErrMsg = sumErr && sumErr.message ? sumErr.message : String(sumErr);
              }
              if (sumErrMsg) {
                return { ok: false, rateLimited: false, retryAfter: null, error: `Release SHA-256 verification metadata unavailable: ${sumErrMsg}` };
              }
            } else if (opts.requireChecksum === true && !canFallbackToBranch) {
              return { ok: false, rateLimited: false, retryAfter: null, error: "Release SHA-256 verification metadata unavailable: SHA256SUMS.txt asset missing" };
            }

            let releaseSummary = "";
            const releaseHighlights = parseReleaseHighlights(data.body, 6);
            if (typeof data.body === "string" && data.body.trim()) {
              const bulletTitles = [];
              for (const line of data.body.split(/\r?\n/)) {
                const m = /^\s*[-*]\s+\*\*([^*]{2,120})\*\*/.exec(line);
                if (m && m[1]) {
                  const cleanTitle = m[1].trim();
                  bulletTitles.push(cleanTitle.length > 64 ? `${cleanTitle.slice(0, 61).trimEnd()}…` : cleanTitle);
                }
                if (bulletTitles.length >= 3) break;
              }
              if (bulletTitles.length > 0) releaseSummary = bulletTitles.join(" · ");
            }
            const relCommitSha =
              extractCommitShaFromText(data.target_commitish) ||
              extractCommitShaFromReleaseBody(data.body) ||
              "";

            return {
              ok: true,
              etag: (relRes.headers && relRes.headers.etag) || "",
              remote: {
                version: relVersion,
                tagName,
                commitSha: relCommitSha,
                commitShort: relCommitSha ? relCommitSha.slice(0, 7) : "",
                commitDate: String(data.published_at || data.created_at || ""),
                commitMessage: String(releaseSummary || data.name || tagName).slice(0, 140),
                highlights: releaseHighlights,
                htmlUrl: typeof data.html_url === "string" ? data.html_url : "",
                archiveUrl,
                sha256,
                checksumUrl,
                source: "release",
              },
            };
          }
        } else if (!canFallbackToBranch) {
          return {
            ok: false,
            rateLimited: false,
            retryAfter: null,
            error: "GitHub Releases API returned no published release tag",
          };
        }
      } else if (!canFallbackToBranch) {
        const st = relRes ? relRes.status : 0;
        const rl = parseRateLimitInfo(st, (relRes && relRes.headers) || {});
        const allowWebFallback = relUrl === API_LATEST_RELEASE_URL || Boolean(opts.webReleaseLatestUrl);
        if (allowWebFallback && (rl.rateLimited || st === 403 || st === 429 || st >= 500)) {
          try {
            const webFallback = await resolveWebLatestReleaseFallback(opts);
            if (webFallback && webFallback.ok && webFallback.remote) {
              return webFallback;
            }
          } catch (_wfErr) {}
        }
        return {
          ok: false,
          status: st,
          rateLimited: rl.rateLimited,
          retryAfter: rl.retryAfter,
          error: rl.rateLimited
            ? `GitHub API rate limit exceeded (HTTP ${st})${rl.retryAfter !== null ? `; retry after ${rl.retryAfter}s` : ""}`
            : `GitHub Releases API returned HTTP ${st}`,
        };
      }
    } catch (relErr) {
      if (!canFallbackToBranch) {
        const allowWebFallback = relUrl === API_LATEST_RELEASE_URL || Boolean(opts.webReleaseLatestUrl);
        if (allowWebFallback) {
          try {
            const webFallback = await resolveWebLatestReleaseFallback(opts);
            if (webFallback && webFallback.ok && webFallback.remote) {
              return webFallback;
            }
          } catch (_wfErr) {}
        }
        return {
          ok: false,
          rateLimited: false,
          retryAfter: null,
          error: (relErr && relErr.message) || "Failed to reach GitHub Releases API",
        };
      }
    }
  }

  const rawManifestUrl = opts.manifestUrl || RAW_MANIFEST_URL;
  const manifestUrl = bypassCache
    ? `${rawManifestUrl}${rawManifestUrl.includes("?") ? "&" : "?"}t=${Date.now()}`
    : rawManifestUrl;
  const commitApiUrl = opts.commitApiUrl || API_COMMIT_URL;
  const atomFeedUrl = typeof opts.atomFeedUrl === "string"
    ? opts.atomFeedUrl
    : (commitApiUrl === API_COMMIT_URL ? ATOM_FEED_URL : "");

  const commitIfNoneMatch = prevEtag && (!prevRemote || prevRemote.source !== "release") ? prevEtag : undefined;
  const [manSettled, apiSettled] = await Promise.allSettled([
    httpGetBuffer(manifestUrl, { timeoutMs, accept: "application/json", maxBytes: 1024 * 1024 }),
    httpGetBuffer(commitApiUrl, {
      timeoutMs,
      accept: "application/vnd.github+json",
      ifNoneMatch: commitIfNoneMatch,
      maxBytes: 2 * 1024 * 1024,
    }),
  ]);

  let manifestOk = false;
  let remoteVersion = "";
  let manifestErr = "";

  if (manSettled.status === "fulfilled" && manSettled.value.status >= 200 && manSettled.value.status < 300) {
    try {
      const pkg = JSON.parse(manSettled.value.body.toString("utf8"));
      if (pkg && typeof pkg.version === "string" && pkg.version.trim()) {
        remoteVersion = pkg.version.trim();
        manifestOk = true;
      } else {
        manifestErr = "Manifest missing version field";
      }
    } catch (err) {
      manifestErr = err && err.message ? err.message : "Invalid manifest JSON";
    }
  } else if (manSettled.status === "fulfilled") {
    manifestErr = `HTTP ${manSettled.value.status}`;
  } else {
    manifestErr = manSettled.reason && manSettled.reason.message ? manSettled.reason.message : String(manSettled.reason);
  }

  let apiOk = false;
  let nextEtag = prevEtag;
  let commitSha = "";
  let commitDate = "";
  let commitMessage = "";
  let htmlUrl = "";
  let apiErr = "";

  let apiRateLimit = { rateLimited: false, retryAfter: null };
  if (apiSettled.status === "fulfilled") {
    const res = apiSettled.value;
    if (res.status === 304 && prevRemote) {
      apiOk = true;
      nextEtag = (res.headers && res.headers.etag) || prevEtag;
      commitSha = String(prevRemote.commitSha || "");
      commitDate = String(prevRemote.commitDate || "");
      commitMessage = String(prevRemote.commitMessage || "");
      htmlUrl = String(prevRemote.htmlUrl || "");
    } else if (res.status >= 200 && res.status < 300) {
      try {
        const data = JSON.parse(res.body.toString("utf8"));
        if (data && typeof data.sha === "string" && data.sha.trim()) {
          apiOk = true;
          nextEtag = (res.headers && res.headers.etag) || "";
          commitSha = data.sha.trim().toLowerCase();
          const cObj = data.commit && typeof data.commit === "object" ? data.commit : {};
          const committer = cObj.committer && typeof cObj.committer === "object" ? cObj.committer : {};
          const author = cObj.author && typeof cObj.author === "object" ? cObj.author : {};
          commitDate = String(committer.date || author.date || "");
          const rawMsg = String(cObj.message || "");
          const firstLine = rawMsg.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || "";
          commitMessage = firstLine.slice(0, 120);
          htmlUrl = typeof data.html_url === "string" ? data.html_url : "";
        } else {
          apiErr = "Commit API response missing sha";
        }
      } catch (err) {
        apiErr = err && err.message ? err.message : "Invalid commit API JSON";
      }
    } else {
      apiRateLimit = parseRateLimitInfo(res.status, res.headers || {});
      apiErr = `HTTP ${res.status}`;
    }
  } else {
    apiErr = apiSettled.reason && apiSettled.reason.message ? apiSettled.reason.message : String(apiSettled.reason);
  }

  let usedAtomFeed = false;
  if (!apiOk && atomFeedUrl) {
    try {
      const feedRes = await httpGetBuffer(atomFeedUrl, {
        timeoutMs,
        accept: "application/atom+xml, application/xml, text/xml",
        maxBytes: 2 * 1024 * 1024,
      });
      if (feedRes && feedRes.status >= 200 && feedRes.status < 300) {
        const parsedFeed = parseGithubAtomFeed(feedRes.body.toString("utf8"));
        if (parsedFeed && parsedFeed.commitSha) {
          apiOk = true;
          usedAtomFeed = true;
          nextEtag = "";
          commitSha = parsedFeed.commitSha;
          commitDate = parsedFeed.commitDate;
          commitMessage = parsedFeed.commitMessage;
          htmlUrl = parsedFeed.htmlUrl;
        }
      }
    } catch (_e) {}
  }

  if (!manifestOk && !apiOk) {
    return {
      ok: false,
      rateLimited: apiRateLimit.rateLimited,
      retryAfter: apiRateLimit.retryAfter,
      error: apiErr || manifestErr || "Failed to reach update endpoints",
    };
  }

  if (manifestOk && !apiOk && prevRemote && prevRemote.version === remoteVersion && prevRemote.commitSha) {
    commitSha = String(prevRemote.commitSha || "");
    commitDate = String(prevRemote.commitDate || "");
    commitMessage = String(prevRemote.commitMessage || "");
    htmlUrl = String(prevRemote.htmlUrl || "");
  }

  const finalVersion = remoteVersion || (prevRemote && prevRemote.version) || "";
  return {
    ok: true,
    etag: apiOk ? nextEtag : "",
    remote: Object.assign(
      {
        version: finalVersion,
        commitSha,
        commitShort: commitSha ? commitSha.slice(0, 7) : "",
        commitDate,
        commitMessage,
        htmlUrl,
      },
      usedAtomFeed ? { source: "atom" } : {}
    ),
  };
}

function findPluginRootInDir(rootDir, maxDepth = 2) {
  const queue = [{ dir: rootDir, depth: 0 }];
  while (queue.length > 0) {
    const cur = queue.shift();
    const manifestPath = path.join(cur.dir, "plugin.json");
    const installJsPath = path.join(cur.dir, "skills", "rudex", "scripts", "install.js");
    if (fs.existsSync(manifestPath) && fs.existsSync(installJsPath)) {
      try {
        const pluginJson = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        if (pluginJson && pluginJson.name === "rudex") {
          return {
            sourceDir: cur.dir,
            installJsPath,
            pluginJson,
            hasPcEngine:
              fs.existsSync(path.join(cur.dir, "skills", "rudex", "pc-engine", "rudex-pc-unix.js")) ||
              fs.existsSync(path.join(cur.dir, "skills", "rudex", "pc-engine", "bin", "rudex-pc.exe")),
            hasRudexPcSkill: fs.existsSync(path.join(cur.dir, "skills", "rudex-pc", "SKILL.md")),
            hasSshEngine: fs.existsSync(path.join(cur.dir, "skills", "rudex", "ssh-engine", "rudex-ssh.js")),
            hasRudexSshSkill: fs.existsSync(path.join(cur.dir, "skills", "rudex-ssh", "SKILL.md")),
            hasPhoneEngine: fs.existsSync(path.join(cur.dir, "skills", "rudex", "phone-engine", "rudex-phone.js")),
            hasRudexPhoneSkill: fs.existsSync(path.join(cur.dir, "skills", "rudex-phone", "SKILL.md")),
          };
        }
      } catch (_e) {}
    }
    if (cur.depth < maxDepth) {
      try {
        const ents = fs.readdirSync(cur.dir, { withFileTypes: true });
        for (let i = 0; i < ents.length; i += 1) {
          if (ents[i].isDirectory()) {
            queue.push({ dir: path.join(cur.dir, ents[i].name), depth: cur.depth + 1 });
          }
        }
      } catch (_e) {}
    }
  }
  return null;
}

const UPDATER_CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

const HAS_NATIVE_UPDATER_CRC32 = typeof zlib.crc32 === "function";

function computeBufferCrc32(buf) {
  if (HAS_NATIVE_UPDATER_CRC32) {
    return zlib.crc32(buf) >>> 0;
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = UPDATER_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Zero-dependency pure Node.js ZIP extractor (STORE & DEFLATE) via built-in zlib.
 * Avoids spawning powershell.exe / cmd.exe / unzip / python3 during in-app skill updates
 * across Windows 10/11, macOS, and minimal Linux environments, and enforces Zip-Slip protection.
 */
function extractZipPureNode(zipPath, destDir) {
  const st = fs.statSync(zipPath);
  if (!st.isFile() || st.size < 22 || st.size > MAX_ZIP_BYTES) {
    throw new Error("Invalid ZIP archive size");
  }
  const buf = fs.readFileSync(zipPath);
  let eocdPos = -1;
  const minPos = Math.max(0, buf.length - 65560);
  for (let pos = buf.length - 22; pos >= minPos; pos -= 1) {
    if (
      buf[pos] === 0x50 &&
      buf[pos + 1] === 0x4b &&
      buf[pos + 2] === 0x05 &&
      buf[pos + 3] === 0x06
    ) {
      const commentLen = buf.readUInt16LE(pos + 20);
      if (pos + 22 + commentLen === buf.length) {
        eocdPos = pos;
        break;
      }
    }
  }
  if (eocdPos === -1) {
    throw new Error("ZIP End-of-Central-Directory record not found");
  }

  const totalEntries = buf.readUInt16LE(eocdPos + 10);
  const cdSize = buf.readUInt32LE(eocdPos + 12);
  const cdOffset = buf.readUInt32LE(eocdPos + 16);
  const MAX_ZIP_ENTRIES = 5000;
  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error("ZIP64 archive requires external extractor");
  }
  if (totalEntries > MAX_ZIP_ENTRIES) {
    const e = new Error(`ZIP archive exceeds maximum allowed entry count (${MAX_ZIP_ENTRIES})`);
    e.fatal = true;
    throw e;
  }
  if (cdOffset + cdSize > buf.length) {
    throw new Error("Corrupted ZIP central directory bounds");
  }

  const resolvedDest = path.resolve(destDir);
  const destPrefix = resolvedDest.endsWith(path.sep) ? resolvedDest : resolvedDest + path.sep;
  fs.mkdirSync(resolvedDest, { recursive: true });

  const MAX_UNCOMPRESSED_BYTES = 250 * 1024 * 1024;
  let totalUncompressed = 0;
  let actualUncompressed = 0;
  let offset = cdOffset;
  let extractedCount = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("Corrupted ZIP central directory entry");
    }
    const flags = buf.readUInt16LE(offset + 8);
    if ((flags & 1) !== 0) {
      const e = new Error("Encrypted ZIP entry not supported");
      e.fatal = true;
      throw e;
    }
    const method = buf.readUInt16LE(offset + 10);
    if (method !== 0 && method !== 8) {
      throw new Error(`Unsupported ZIP compression method: ${method}`);
    }
    const expectedCrc = buf.readUInt32LE(offset + 16);
    const compSize = buf.readUInt32LE(offset + 20);
    const uncompSize = buf.readUInt32LE(offset + 24);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const extAttrs = buf.readUInt32LE(offset + 38);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    if (compSize === 0xffffffff || uncompSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new Error("ZIP64 archive entry requires external extractor");
    }

    const entryEnd = offset + 46 + nameLen + extraLen + commentLen;
    if (offset + 46 + nameLen > buf.length || entryEnd > cdOffset + cdSize || entryEnd > buf.length) {
      const e = new Error("Corrupted ZIP central directory entry bounds");
      e.fatal = true;
      throw e;
    }

    const rawName = buf.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    if (rawName.includes("\0")) {
      const e = new Error("Unsafe NUL byte in ZIP entry name");
      e.fatal = true;
      throw e;
    }
    const normName = rawName.replace(/\\/g, "/");
    offset = entryEnd;

    if (!normName || normName.startsWith("/") || /^[a-zA-Z]:/.test(normName)) {
      const e = new Error(`Unsafe absolute ZIP entry blocked: ${rawName}`);
      e.fatal = true;
      throw e;
    }
    const target = path.resolve(resolvedDest, normName);
    if (target !== resolvedDest && !target.startsWith(destPrefix)) {
      const e = new Error(`Unsafe ZIP path traversal blocked: ${rawName}`);
      e.fatal = true;
      throw e;
    }

    const unixMode = (extAttrs >>> 16) & 0o177777;
    if ((unixMode & 0o170000) === 0o120000) {
      const e = new Error(`Unsafe ZIP symlink entry blocked: ${rawName}`);
      e.fatal = true;
      throw e;
    }
    const isDir = normName.endsWith("/") || (unixMode & 0o170000) === 0o040000;
    if (isDir) {
      fs.mkdirSync(target, { recursive: true });
      continue;
    }
    if (target === resolvedDest) {
      const e = new Error(`Unsafe ZIP file entry targeting root dir blocked: ${rawName}`);
      e.fatal = true;
      throw e;
    }

    totalUncompressed += uncompSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      const e = new Error("ZIP archive exceeds maximum allowed uncompressed size");
      e.fatal = true;
      throw e;
    }

    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error("Corrupted ZIP local file header");
    }
    const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    if (dataStart + compSize > buf.length) {
      throw new Error("Truncated ZIP file payload");
    }
    const compSlice = buf.subarray(dataStart, dataStart + compSize);
    const remainingBudget = MAX_UNCOMPRESSED_BYTES - actualUncompressed;
    let data;
    if (method === 0) {
      data = compSlice;
    } else {
      try {
        data = zlib.inflateRawSync(compSlice, { maxOutputLength: Math.max(1, remainingBudget) });
      } catch (infErr) {
        if (infErr && (infErr.code === "ERR_BUFFER_TOO_LARGE" || /maxOutputLength|Cannot create a Buffer/i.test(String(infErr.message || "")))) {
          const e = new Error("ZIP archive exceeds maximum allowed uncompressed size");
          e.fatal = true;
          throw e;
        }
        throw infErr;
      }
    }
    actualUncompressed += data.length;
    if (actualUncompressed > MAX_UNCOMPRESSED_BYTES) {
      const e = new Error("ZIP archive exceeds maximum allowed uncompressed size");
      e.fatal = true;
      throw e;
    }
    if (data.length !== uncompSize) {
      const e = new Error(`Corrupted ZIP entry size mismatch: ${normName}`);
      e.fatal = true;
      throw e;
    }
    if (uncompSize > 0 || expectedCrc !== 0) {
      const actualCrc = computeBufferCrc32(data);
      if (actualCrc !== expectedCrc) {
        const e = new Error(`Corrupted ZIP entry CRC-32 mismatch: ${normName}`);
        e.fatal = true;
        throw e;
      }
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
    const needsExecPerm =
      (unixMode & 0o111) !== 0 ||
      /\.sh$/i.test(normName) ||
      /(?:^|\/)(?:rudex-pc-unix|rudex-ssh|rudex-phone|rudex-motion|rudex-edit-cli|nb3-layers|prepare-s8|install|uninstall|rudex-hook|chrome-devtools-launcher)\.m?js$/i.test(normName);
    if (process.platform !== "win32" && needsExecPerm) {
      try { fs.chmodSync(target, 0o755); } catch (_e) {}
    }
    extractedCount += 1;
  }

  return extractedCount;
}

function extractZipArchive(zipPath, destDir) {
  if (!zipPath || !fs.existsSync(zipPath)) {
    throw new Error("Update archive file not found");
  }
  const fd = fs.openSync(zipPath, "r");
  try {
    const magic = Buffer.allocUnsafe(4);
    const n = fs.readSync(fd, magic, 0, 4, 0);
    if (n < 4 || magic[0] !== 0x50 || magic[1] !== 0x4b || magic[2] !== 0x03 || magic[3] !== 0x04) {
      throw new Error("Downloaded file is not a valid ZIP archive");
    }
  } finally {
    fs.closeSync(fd);
  }

  const resolvedZip = path.resolve(zipPath);
  const resolvedDest = path.resolve(destDir);
  if (fs.existsSync(resolvedDest)) {
    fs.rmSync(resolvedDest, { recursive: true, force: true });
  }
  fs.mkdirSync(path.dirname(resolvedDest), { recursive: true });

  // Strict pure-Node ZIP extraction enforces Zip-Slip, symlink, CRC-32, and 250 MB zip-bomb guards
  // without spawning external OS extractors (which bypass symlink/size protections).
  try {
    extractZipPureNode(resolvedZip, resolvedDest);
  } catch (pureErr) {
    try {
      if (fs.existsSync(resolvedDest)) fs.rmSync(resolvedDest, { recursive: true, force: true });
    } catch (_c) {}
    throw pureErr;
  }

  const found = findPluginRootInDir(resolvedDest, 2);
  if (!found) {
    throw new Error("Rudex plugin manifest and installer not found inside extracted archive");
  }
  return found;
}

function escapeWinBatchSetValue(str) {
  const s = String(str === undefined || str === null ? "" : str);
  if (/[\r\n"]/.test(s)) {
    throw new Error("Unsafe character (quote or newline) in Windows batch path");
  }
  return s.replace(/%/g, "%%");
}

function writeUpdaterRestartScript(exePath, opts = {}) {
  if (process.platform !== "win32" || !exePath) return "";
  const outPath = opts.outPath || path.join(os.tmpdir(), `rudex-update-restart-${Date.now()}.cmd`);
  const removeAsar = Boolean(opts.removeAsar && opts.resourcesDir);
  const safeExe = escapeWinBatchSetValue(exePath);
  const lines = [
    "@echo off",
    "chcp 65001 >nul",
    `set "AGY_EXE=${safeExe}"`,
  ];
  if (removeAsar) {
    lines.push(`set "RES_DIR=${escapeWinBatchSetValue(opts.resourcesDir)}"`);
  }
  lines.push(
    "setlocal EnableDelayedExpansion",
    "ping -n 2 127.0.0.1 >nul",
    "taskkill /IM Antigravity.exe >nul 2>&1",
    "ping -n 3 127.0.0.1 >nul",
    "taskkill /F /IM Antigravity.exe >nul 2>&1",
    "for /L %%I in (1,1,10) do (",
    '  tasklist /FI "IMAGENAME eq Antigravity.exe" 2>nul | find /I "Antigravity.exe" >nul',
    "  if errorlevel 1 goto launch",
    "  ping -n 2 127.0.0.1 >nul",
    ")",
    "tasklist /FI \"IMAGENAME eq Antigravity.exe\" 2>nul | find /I \"Antigravity.exe\" >nul",
    "if not errorlevel 1 goto start_app",
    ":launch"
  );
  if (removeAsar) {
    lines.push(
      'if exist "!RES_DIR!\\app.asar.orig-*" if exist "!RES_DIR!\\app" if exist "!RES_DIR!\\app\\rudex-patch-meta.json" (',
      "  for /L %%R in (1,1,6) do (",
      '    if not exist "!RES_DIR!\\app.asar" goto start_app',
      '    del /F /Q "!RES_DIR!\\app.asar" >nul 2>&1',
      '    if exist "!RES_DIR!\\app.asar" ping -n 2 127.0.0.1 >nul',
      "  )",
      ")"
    );
  }
  lines.push(
    ":start_app",
    'set "ELECTRON_RUN_AS_NODE="',
    'set "ELECTRON_NO_ASAR="',
    'start "" "!AGY_EXE!"',
    "endlocal",
    'del "%~f0" >nul 2>&1',
    ""
  );
  fs.writeFileSync(outPath, lines.join("\r\n"), "utf8");
  return outPath;
}

function posixShellQuote(str) {
  return "'" + String(str || "").replace(/'/g, "'\\''") + "'";
}

/**
 * Pure-ASCII ES3 JScript string serializer so WSH handles Cyrillic/Unicode Windows paths on any locale.
 */
function wshEscapeJsString(str) {
  return JSON.stringify(String(str || "")).replace(/[^\x20-\x7E]/g, (ch) => {
    return "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0");
  });
}

function resolveWscriptExe() {
  if (process.platform !== "win32") return "";
  const sysRoot = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
  const candidates = [
    path.join(sysRoot, "System32", "wscript.exe"),
    path.join(sysRoot, "SysWOW64", "wscript.exe"),
  ];
  for (let i = 0; i < candidates.length; i += 1) {
    try {
      if (fs.existsSync(candidates[i])) return candidates[i];
    } catch (_e) {}
  }
  return "";
}

function quoteWinCmdArg(arg) {
  const s = String(arg === undefined || arg === null ? "" : arg);
  if (!s) return '""';
  if (!/[\s"&|<>^()]/.test(s)) return s;
  return '"' + s.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, "$1$1") + '"';
}

/**
 * Launch a WSH JScript (.js) via wscript.exe (WINDOWS_GUI subsystem).
 * Never opens a console, cmd.exe, PowerShell, or Windows Terminal window on Windows 10 or 11.
 */
function spawnSilentWindowsWsh(scriptPath, opts = {}) {
  if (process.platform !== "win32" || !scriptPath) return false;
  const wscriptExe = resolveWscriptExe();
  if (!wscriptExe) return false;
  try {
    const child = spawn(wscriptExe, ["//B", "//Nologo", "//E:JScript", scriptPath], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: opts.env || process.env,
    });
    if (child && typeof child.on === "function") child.on("error", () => {});
    if (child && typeof child.unref === "function") child.unref();
    return true;
  } catch (_e) {
    return false;
  }
}

/**
 * Write a tiny self-deleting WSH JScript wrapper that runs `exe args...` with SW_HIDE (0).
 * Eliminates the Windows 11 Terminal popup triggered by `spawn(node/cmd, { detached: true })`.
 */
function writeSilentCommandRunnerWsh(exePath, args = [], opts = {}) {
  if (process.platform !== "win32" || !exePath) return "";
  const ts = Date.now();
  const rnd = crypto.randomBytes(4).toString("hex");
  const outPath = opts.outPath || path.join(os.tmpdir(), `rudex-bg-${ts}-${rnd}.js`);
  const cmdLine = [quoteWinCmdArg(exePath)].concat((args || []).map(quoteWinCmdArg)).join(" ");
  const envPatch = opts.envPatch && typeof opts.envPatch === "object" ? opts.envPatch : {};
  const envLines = Object.keys(envPatch).map(
    (k) => `  procEnv(${wshEscapeJsString(k)}) = ${wshEscapeJsString(envPatch[k])};`
  );
  const lines = [
    "var fso = new ActiveXObject('Scripting.FileSystemObject');",
    "var sh = new ActiveXObject('WScript.Shell');",
    "try {",
    "  var procEnv = sh.Environment('Process');",
    ...envLines,
    `  sh.Run(${wshEscapeJsString(cmdLine)}, 0, ${opts.wait ? "true" : "false"});`,
    "} catch (e) {",
    "} finally {",
    "  try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {}",
    "}",
    "",
  ];
  try {
    fs.writeFileSync(outPath, lines.join("\r\n"), "ascii");
    return outPath;
  } catch (_e) {
    return "";
  }
}

function spawnSilentWindowsCommand(exePath, args = [], opts = {}) {
  if (process.platform === "win32") {
    const wscriptExe = resolveWscriptExe();
    if (wscriptExe) {
      const runnerPath = writeSilentCommandRunnerWsh(exePath, args, {
        envPatch: opts.envPatch || {},
        wait: false,
      });
      if (runnerPath && spawnSilentWindowsWsh(runnerPath, { env: opts.env || process.env })) {
        return true;
      }
      if (runnerPath) {
        try { fs.unlinkSync(runnerPath); } catch (_e) {}
      }
    }
  }
  try {
    const child = spawn(exePath, args || [], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: Object.assign({}, opts.env || process.env, opts.envPatch || {}),
    });
    if (child && typeof child.on === "function") child.on("error", () => {});
    if (child && typeof child.unref === "function") child.unref();
    return true;
  } catch (_e) {
    return false;
  }
}

/**
 * Truly invisible WSH JScript restart helper for self-updates on Windows.
 * Zero console/PowerShell/Terminal window; waits cleanly for Antigravity exit and relaunches.
 */
function writeUpdaterRestartWsh(exePath, opts = {}) {
  if (process.platform !== "win32" || !exePath) return "";
  const ts = Date.now();
  const rnd = crypto.randomBytes(4).toString("hex");
  const outPath = opts.outPath || path.join(os.tmpdir(), `rudex-update-restart-${ts}-${rnd}.js`);
  const removeAsar = Boolean(opts.removeAsar && opts.resourcesDir);
  const resDir = opts.resourcesDir || "";
  const expectedAppVersion = typeof opts.expectedAppVersion === "string" ? opts.expectedAppVersion.trim() : "";
  const expectedAsarSize = Number(opts.expectedAsarSize) || 0;
  const expectedAsarMtimeSec = Number(opts.expectedAsarMtimeSec) || 0;
  const lines = [
    "var fso = new ActiveXObject('Scripting.FileSystemObject');",
    "var sh = new ActiveXObject('WScript.Shell');",
    `var agyExe = ${wshEscapeJsString(exePath)};`,
    `var resDir = ${wshEscapeJsString(resDir)};`,
    `var removeAsar = ${removeAsar ? "true" : "false"};`,
    `var expectedVer = ${wshEscapeJsString(expectedAppVersion)};`,
    `var expectedSize = ${expectedAsarSize};`,
    `var expectedMtimeSec = ${expectedAsarMtimeSec};`,
    "var AGY_UI_QUERY = \"SELECT ProcessId FROM Win32_Process WHERE Name = 'Antigravity.exe' AND NOT CommandLine LIKE '%sidecar_sdk%' AND NOT CommandLine LIKE '%--import=%' AND NOT CommandLine LIKE '%install.js%' AND NOT CommandLine LIKE '%rudex-recovery.js%' AND (CommandLine LIKE '%--type=renderer%' OR CommandLine LIKE '%--type=gpu-process%' OR CommandLine LIKE '%--app-path=%' OR NOT CommandLine LIKE '%--type=%')\";",
    "function getAgyPids() {",
    "  try {",
    "    var wmi = GetObject('winmgmts:{impersonationLevel=impersonate}!\\\\\\\\.\\\\root\\\\cimv2');",
    "    var procs = wmi.ExecQuery(AGY_UI_QUERY);",
    "    var pids = [];",
    "    var en = new Enumerator(procs);",
    "    for (; !en.atEnd(); en.moveNext()) { pids.push(en.item().ProcessId); }",
    "    return pids;",
    "  } catch (e) { return null; }",
    "}",
    "function countAgy() {",
    "  var p = getAgyPids();",
    "  return p === null ? -1 : p.length;",
    "}",
    "function killPids(pids, force) {",
    "  if (!pids || pids.length === 0) return;",
    "  for (var k = 0; k < pids.length; k++) {",
    "    try { sh.Run('taskkill ' + (force ? '/F ' : '') + '/PID ' + pids[k], 0, true); } catch (e) {}",
    "  }",
    "}",
    "function hasOrigBackup(dir) {",
    "  try {",
    "    var folder = fso.GetFolder(dir);",
    "    var en = new Enumerator(folder.Files);",
    "    for (; !en.atEnd(); en.moveNext()) {",
    "      var _it = en.item();",
    "      if (String(_it.Name).toLowerCase().indexOf('app.asar.orig-') === 0 && _it.Size > 0) return true;",
    "    }",
    "  } catch (e) {}",
    "  return false;",
    "}",
    "function metaMatchesStaged(metaPath, asarPath) {",
    "  try {",
    "    if (!fso.FileExists(metaPath) || !fso.FileExists(asarPath)) return false;",
    "    var ts = fso.OpenTextFile(metaPath, 1, false);",
    "    var txt = ts.AtEndOfStream ? '' : String(ts.ReadAll());",
    "    ts.Close();",
    "    if (txt.indexOf('\"appVersion\"') < 0) return false;",
    "    if (expectedVer && txt.indexOf('\"' + expectedVer + '\"') < 0) return false;",
    "    if (expectedSize > 0) {",
    "      var af = fso.GetFile(asarPath);",
    "      if (af.Size !== expectedSize) return false;",
    "      if (expectedMtimeSec > 0) {",
    "        var curM = Math.floor(new Date(af.DateLastModified).getTime() / 1000);",
    "        if (Math.abs(curM - expectedMtimeSec) > 2) return false;",
    "      }",
    "    }",
    "    return true;",
    "  } catch (e) { return false; }",
    "}",
    "try {",
    "  WScript.Sleep(1200);",
    "  var pids = getAgyPids();",
    "  if (pids && pids.length > 0) {",
    "    killPids(pids, false);",
    "    WScript.Sleep(2000);",
    "  }",
    "  pids = getAgyPids();",
    "  if (pids && pids.length > 0) {",
    "    killPids(pids, true);",
    "  }",
    "  var finalCount = -1;",
    "  for (var i = 0; i < 15; i++) {",
    "    finalCount = countAgy();",
    "    if (finalCount === 0) break;",
    "    WScript.Sleep(600);",
    "  }",
    "  if (removeAsar && resDir && finalCount === 0) {",
    "    var asarPath = resDir + '\\\\app.asar';",
    "    var metaPath = resDir + '\\\\app\\\\rudex-patch-meta.json';",
    "    if (fso.FileExists(asarPath) && metaMatchesStaged(metaPath, asarPath) && hasOrigBackup(resDir)) {",
    "      for (var r = 0; r < 6; r++) {",
    "        if (!fso.FileExists(asarPath)) break;",
    "        try { fso.DeleteFile(asarPath, true); } catch (e) {}",
    "        if (fso.FileExists(asarPath)) WScript.Sleep(1000);",
    "      }",
    "    }",
    "  }",
    "  if (fso.FileExists(agyExe)) {",
    "    try { var procEnv = sh.Environment('Process'); procEnv.Remove('ELECTRON_RUN_AS_NODE'); } catch (e1) { try { sh.Environment('Process')('ELECTRON_RUN_AS_NODE') = ''; } catch (e1b) {} }",
    "    try { var procEnv2 = sh.Environment('Process'); procEnv2.Remove('ELECTRON_NO_ASAR'); } catch (e2) { try { sh.Environment('Process')('ELECTRON_NO_ASAR') = ''; } catch (e2b) {} }",
    "    sh.Run('\"' + agyExe + '\"', 1, false);",
    "  }",
    "} catch (e) {",
    "} finally {",
    "  try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {}",
    "}",
    "",
  ];
  try {
    fs.writeFileSync(outPath, lines.join("\r\n"), "ascii");
    return outPath;
  } catch (_e) {
    return "";
  }
}

function parseInstallerKeyValues(stdoutText) {
  const out = { status: "", activatorPath: "", exePath: "" };
  const lines = String(stdoutText || "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line.startsWith("STATUS=")) out.status = line.slice("STATUS=".length).trim();
    else if (line.startsWith("ACTIVATOR_PATH=")) out.activatorPath = line.slice("ACTIVATOR_PATH=".length).trim();
    else if (line.startsWith("AGY_EXE=")) out.exePath = line.slice("AGY_EXE=".length).trim();
  }
  return out;
}

// Automatic installs never opt into branch archives, same-version rebuilds
// or pre-releases, even if a manual installation would allow those.
function isIdleRelease(settings, installed, remote, idleSeconds, activity, now = Date.now()) {
  if (settings?.autoInstallUpdates !== true || settings.autoCheckUpdates === false ||
      !Number.isFinite(idleSeconds) || idleSeconds < 300 || activity?.count !== 0 ||
      !Number.isFinite(activity.since) || now - activity.since < 90000) return false;
  return isAutomaticRelease(installed, remote);
}

function isAutomaticRelease(installed, remote) {
  if (remote?.source !== "release" || !/^[a-f0-9]{64}$/i.test(remote.sha256 || "")) return false;
  const version = String(remote.version || "").replace(/^v/,"");
  if (!/^\d+\.\d+\.\d+$/.test(version) || !/^v?\d+\.\d+\.\d+$/.test(installed?.version || "") ||
      compareSemver(version, installed.version) <= 0) return false;
  const url = String(remote.archiveUrl || "").toLowerCase();
  return ["v"+version, version].some(tag =>
    url === `https://github.com/${REPO_OWNER.toLowerCase()}/${REPO_NAME.toLowerCase()}/releases/download/${tag}/rudex-v${version}.zip`);
}

async function installUpdateFromZip(opts = {}) {
  const hasRemoteObj = Boolean(opts.remote && typeof opts.remote === "object");
  const remoteMeta = hasRemoteObj ? opts.remote : {};
  const isReleaseSource = remoteMeta.source === "release";
  const allowUnverifiedBranch = Boolean(opts.allowUnverifiedBranch === true);
  const archiveUrl = opts.archiveUrl || remoteMeta.archiveUrl || ARCHIVE_ZIP_URL;
  const expectedSha256 = String(opts.expectedSha256 || remoteMeta.sha256 || "").trim().toLowerCase();
  const requireChecksum = Boolean(opts.requireChecksum || isReleaseSource || remoteMeta.checksumUrl);
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : () => {};

  if (hasRemoteObj && !isReleaseSource && !allowUnverifiedBranch) {
    throw new Error(
      "Refusing to install unverified non-release update archive (pass allowUnverifiedBranch: true to override)"
    );
  }
  if (!expectedSha256) {
    if (requireChecksum) {
      throw new Error("Missing SHA-256 checksum for required verified update");
    }
    if (!allowUnverifiedBranch) {
      throw new Error(
        "Refusing to install unverified non-release update archive without SHA-256 checksum (pass allowUnverifiedBranch: true to override)"
      );
    }
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-update-"));
  if (process.platform !== "win32") {
    try { fs.chmodSync(tempRoot, 0o700); } catch (_c) {}
  }
  const zipPath = path.join(tempRoot, "rudex-update.zip");
  const extractDir = path.join(tempRoot, "extracted");

  try {
    onProgress("downloading");
    await httpDownloadToFile(archiveUrl, zipPath, {
      timeoutMs: typeof opts.downloadTimeoutMs === "number" ? opts.downloadTimeoutMs : 60000,
      maxBytes: MAX_ZIP_BYTES,
    });

    const runtimePath = opts.runtimePath || process.execPath;
    const childEnv = Object.assign({}, process.env);
    if (!opts.useSystemNode) {
      childEnv.ELECTRON_RUN_AS_NODE = "1";
      childEnv.ELECTRON_NO_ASAR = "1";
    }
    const normExpected = expectedSha256 ? String(expectedSha256).trim().toLowerCase() : "";
    const verifyAndExtractAsync = () => new Promise((resolve, reject) => {
      if (normExpected) onProgress("verifying");
      const prepScript = [
        `"use strict";`,
        `process.noAsar = true;`,
        `try {`,
        `  const mod = require(process.argv[1]);`,
        `  const zPath = process.argv[2];`,
        `  const eDir = process.argv[3];`,
        `  const expSha = process.argv[4] || "";`,
        `  const reqSha = process.argv[5] === "1";`,
        `  const archiveSha256 = mod.computeFileSha256(zPath);`,
        `  let verifiedSha256 = false;`,
        `  if (expSha) {`,
        `    if (!/^[a-f0-9]{64}$/.test(expSha) || archiveSha256 !== expSha) {`,
        `      throw new Error("Update archive SHA-256 checksum mismatch (expected " + expSha + ", got " + archiveSha256 + ")");`,
        `    }`,
        `    verifiedSha256 = true;`,
        `  } else if (reqSha) {`,
        `    throw new Error("Missing SHA-256 checksum for required verified update");`,
        `  }`,
        `  const zipComment = mod.readZipEocdComment(zPath);`,
        `  process.stdout.write("__RUDEX_PREP_STAGE__=extracting\\n");`,
        `  const extracted = mod.extractZipArchive(zPath, eDir);`,
        `  process.stdout.write("__RUDEX_PREP_JSON__=" + JSON.stringify({ archiveSha256, verifiedSha256, zipComment, installJsPath: extracted.installJsPath, pluginJson: extracted.pluginJson }) + "\\n");`,
        `} catch (err) {`,
        `  process.stderr.write("__RUDEX_PREP_ERR__=" + JSON.stringify(err && err.message ? err.message : String(err)) + "\\n");`,
        `  process.exit(1);`,
        `}`,
      ].join("\n");
      const prepEnv = Object.assign({}, process.env);
      if (!opts.useSystemNode) {
        prepEnv.ELECTRON_RUN_AS_NODE = "1";
        prepEnv.ELECTRON_NO_ASAR = "1";
      }
      const prepTimeoutMs = typeof opts.extractTimeoutMs === "number" ? opts.extractTimeoutMs : 120000;
      const MAX_PREP_OUT = 1024 * 1024;
      let stdoutBuf = "";
      let stderrBuf = "";
      let extractingNotified = false;
      let settled = false;
      let timer = null;
      const done = (err, val) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (err) reject(err);
        else resolve(val);
      };
      let prepChild;
      try {
        prepChild = spawn(
          runtimePath,
          ["-e", prepScript, __filename, zipPath, extractDir, normExpected, requireChecksum ? "1" : "0"],
          { env: prepEnv, stdio: ["ignore", "pipe", "pipe"], windowsHide: true }
        );
      } catch (spawnErr) {
        done(spawnErr);
        return;
      }
      timer = setTimeout(() => {
        try { prepChild.kill("SIGKILL"); } catch (_k) {}
        done(new Error(`Timed out verifying/extracting update archive after ${prepTimeoutMs} ms`));
      }, prepTimeoutMs);
      if (timer && typeof timer.unref === "function") timer.unref();
      if (prepChild.stdout) {
        prepChild.stdout.on("data", (chunk) => {
          if (stdoutBuf.length < MAX_PREP_OUT) stdoutBuf += chunk.toString("utf8");
          if (!extractingNotified && stdoutBuf.includes("__RUDEX_PREP_STAGE__=extracting")) {
            extractingNotified = true;
            onProgress("extracting");
          }
        });
      }
      if (prepChild.stderr) {
        prepChild.stderr.on("data", (chunk) => {
          if (stderrBuf.length < MAX_PREP_OUT) stderrBuf += chunk.toString("utf8");
        });
      }
      prepChild.on("error", (err) => done(err));
      prepChild.on("close", (code) => {
        const errMatch = /__RUDEX_PREP_ERR__=(.+)/.exec(stderrBuf);
        if (code !== 0) {
          if (errMatch) {
            try { done(new Error(JSON.parse(errMatch[1]))); return; } catch (_pe) {}
          }
          done(new Error(`Update archive verify/extract helper failed (code ${code === null ? "null" : code}): ${stderrBuf.trim() || "unknown error"}`));
          return;
        }
        const okMatch = /__RUDEX_PREP_JSON__=(.+)/.exec(stdoutBuf);
        if (!okMatch) {
          done(new Error("Update archive verify/extract helper produced no result payload"));
          return;
        }
        try {
          const res = JSON.parse(okMatch[1]);
          if (!extractingNotified) onProgress("extracting");
          done(null, res);
        } catch (parseErr) {
          done(parseErr);
        }
      });
    });

    const useSyncFallback = Boolean(opts.syncExtract === true || typeof spawn !== "function");
    let archiveSha256 = "";
    let verifiedSha256 = false;
    let zipComment = "";
    let installJsPath = "";
    let pluginJson = null;
    if (useSyncFallback) {
      archiveSha256 = computeFileSha256(zipPath);
      if (normExpected) {
        onProgress("verifying");
        if (!/^[a-f0-9]{64}$/.test(normExpected) || archiveSha256 !== normExpected) {
          throw new Error(`Update archive SHA-256 checksum mismatch (expected ${normExpected}, got ${archiveSha256})`);
        }
        verifiedSha256 = true;
      } else if (requireChecksum) {
        throw new Error("Missing SHA-256 checksum for required verified update");
      }
      zipComment = readZipEocdComment(zipPath);
      onProgress("extracting");
      const extractedSync = extractZipArchive(zipPath, extractDir);
      installJsPath = extractedSync.installJsPath;
      pluginJson = extractedSync.pluginJson;
    } else {
      const prepRes = await verifyAndExtractAsync();
      archiveSha256 = prepRes.archiveSha256;
      verifiedSha256 = Boolean(prepRes.verifiedSha256);
      zipComment = prepRes.zipComment || "";
      installJsPath = prepRes.installJsPath;
      pluginJson = prepRes.pluginJson;
    }

    // Download and verification may outlast the idle period.
    if (opts.beforeInstall) {
      if (!verifiedSha256 || pluginJson?.name !== "rudex" ||
          pluginJson.version !== String(remoteMeta.version || "").replace(/^v/,"")) throw new Error("Release manifest mismatch");
      if (!(await opts.beforeInstall())) throw new Error("RUDEX_UPDATE_DEFERRED");
    }
    const zipSha = extractCommitShaFromText(zipComment) || String(remoteMeta.commitSha || "");

    onProgress("installing");
    if (zipSha) childEnv.RUDEX_COMMIT_SHA = zipSha;
    if (remoteMeta.commitDate) childEnv.RUDEX_COMMIT_DATE = String(remoteMeta.commitDate);
    childEnv.RUDEX_ZIP_PATH = zipPath;
    const resDir = opts.resourcesDir || process.resourcesPath || "";
    if (resDir) childEnv.ANTIGRAVITY_RESOURCES_DIR = String(resDir);

    const instArgs = [installJsPath, "--sync-plugin"];
    if (opts.onExitActivate) instArgs.push("--on-exit-activate");
    const runRes = await new Promise((resolve) => {
      const MAX_CAPTURE_BYTES = 2 * 1024 * 1024;
      let stdout = "";
      let stderr = "";
      let settled = false;
      let timer = null;
      const finish = (res) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(res);
      };
      let child;
      try {
        child = spawn(runtimePath, instArgs, {
          env: childEnv,
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        });
      } catch (spawnErr) {
        finish({ status: null, stdout: "", stderr: "", error: spawnErr });
        return;
      }
      timer = setTimeout(() => {
        try { child.kill(); } catch (_k) {}
        finish({ status: null, stdout, stderr, error: new Error("Installer timed out after 90000 ms") });
      }, 90000);
      if (timer && typeof timer.unref === "function") timer.unref();
      if (child.stdout) {
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk) => {
          if (stdout.length < MAX_CAPTURE_BYTES) stdout += chunk.slice(0, MAX_CAPTURE_BYTES - stdout.length);
        });
      }
      if (child.stderr) {
        child.stderr.setEncoding("utf8");
        child.stderr.on("data", (chunk) => {
          if (stderr.length < MAX_CAPTURE_BYTES) stderr += chunk.slice(0, MAX_CAPTURE_BYTES - stderr.length);
        });
      }
      child.on("error", (err) => finish({ status: null, stdout, stderr, error: err }));
      child.on("close", (code) => finish({ status: code, stdout, stderr, error: null }));
    });
    if (runRes.error || runRes.status !== 0) {
      const errOut = (runRes.stderr || runRes.stdout || "").trim();
      const spawnMsg = runRes.error && runRes.error.message ? runRes.error.message : "";
      throw new Error(errOut || spawnMsg || `Installer exited with code ${runRes.status}`);
    }

    const parsed = parseInstallerKeyValues(runRes.stdout);
    return {
      ok: true,
      status: parsed.status || "ACTIVATED",
      activatorPath: parsed.activatorPath,
      exePath: parsed.exePath,
      installedVersion: String((pluginJson && pluginJson.version) || remoteMeta.version || ""),
      installedCommitSha: zipSha,
      verifiedSha256,
      archiveSha256,
    };
  } finally {
    try {
      if (fs.existsSync(tempRoot)) {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      }
    } catch (_e) {}
  }
}

module.exports = {
  isIdleRelease,
  isAutomaticRelease,
  REPO_OWNER,
  REPO_NAME,
  DEFAULT_BRANCH,
  API_LATEST_RELEASE_URL,
  WEB_LATEST_RELEASE_URL,
  RAW_MANIFEST_URL,
  API_COMMIT_URL,
  ATOM_FEED_URL,
  ARCHIVE_ZIP_URL,
  DEFAULT_CHECK_INTERVAL_MS,
  DEFAULT_SNOOZE_MS,
  MAX_ZIP_BYTES,
  compareSemver,
  extractCommitShaFromText,
  extractCommitShaFromReleaseBody,
  parseReleaseHighlights,
  parseRateLimitInfo,
  ALLOWED_GITHUB_HOSTS,
  isAllowedGithubHost,
  computeFileSha256,
  parseSha256Sums,
  verifyFileSha256,
  parseGithubAtomFeed,
  readZipEocdComment,
  readGitHeadMeta,
  evaluateUpdateAvailability,
  httpGetBuffer,
  httpDownloadToFile,
  resolveWebLatestReleaseFallback,
  checkRemoteRelease,
  findPluginRootInDir,
  extractZipPureNode,
  extractZipArchive,
  escapeWinBatchSetValue,
  writeUpdaterRestartScript,
  writeUpdaterRestartWsh,
  isLoopbackHostname,
  parseAllowedHttpUrl,
  posixShellQuote,
  wshEscapeJsString,
  resolveWscriptExe,
  spawnSilentWindowsWsh,
  writeSilentCommandRunnerWsh,
  spawnSilentWindowsCommand,
  installUpdateFromZip,
};
