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
const RAW_MANIFEST_URL = `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${DEFAULT_BRANCH}/plugin.json`;
const API_COMMIT_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/commits/${DEFAULT_BRANCH}`;
const ATOM_FEED_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/commits/${DEFAULT_BRANCH}.atom`;
const ARCHIVE_ZIP_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/archive/refs/heads/${DEFAULT_BRANCH}.zip`;
const DEFAULT_CHECK_INTERVAL_MS = 30 * 60 * 1000;
const DEFAULT_SNOOZE_MS = 6 * 60 * 60 * 1000;
const MAX_ZIP_BYTES = 50 * 1024 * 1024;

function compareSemver(a, b) {
  const parse = (v) => {
    const stripped = String(v || "").trim().replace(/^v/i, "").split("+")[0];
    const dashIdx = stripped.indexOf("-");
    const core = dashIdx === -1 ? stripped : stripped.slice(0, dashIdx);
    const pre = dashIdx === -1 ? "" : stripped.slice(dashIdx + 1);
    const parts = core.split(".").map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) ? n : 0;
    });
    while (parts.length < 3) parts.push(0);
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
  if (!pa.pre && !pb.pre) return 0;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre);
}

function extractCommitShaFromText(str) {
  const m = /\b([0-9a-f]{40})\b/i.exec(String(str || ""));
  return m ? m[1].toLowerCase() : "";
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
        if (pos + 22 + commentLen <= view.length) {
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

function httpGetBuffer(targetUrl, opts = {}, redirectCount = 0) {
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
      parsed = new URL(targetUrl);
    } catch (err) {
      done(new Error(`Invalid URL: ${targetUrl}`));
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
          if (redirectCount >= maxRedirects) {
            done(new Error("Too many HTTP redirects"));
            return;
          }
          let nextUrl;
          try {
            nextUrl = new URL(loc, parsed).toString();
          } catch (err) {
            done(new Error("Invalid redirect location"));
            return;
          }
          httpGetBuffer(nextUrl, opts, redirectCount + 1).then(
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

function httpDownloadToFile(targetUrl, destPath, opts = {}, redirectCount = 0) {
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
          setTimeout(finishErr, 300);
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
      parsed = new URL(targetUrl);
    } catch (_err) {
      done(new Error(`Invalid URL: ${targetUrl}`));
      return;
    }

    const client = parsed.protocol === "http:" ? http : https;
    const headers = Object.assign({ "User-Agent": "Rudex-Updater" }, opts.headers || {});
    const req = client.request(parsed, { method: "GET", headers }, (res) => {
      const status = res.statusCode || 0;
      const loc = res.headers && res.headers.location;
      if (loc && [301, 302, 303, 307, 308].includes(status)) {
        res.resume();
        if (redirectCount >= maxRedirects) {
          done(new Error("Too many HTTP redirects"));
          return;
        }
        let nextUrl;
        try {
          nextUrl = new URL(loc, parsed).toString();
        } catch (_err) {
          done(new Error("Invalid redirect location"));
          return;
        }
        httpDownloadToFile(nextUrl, destPath, opts, redirectCount + 1).then(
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

async function checkRemoteRelease(opts = {}) {
  const bypassCache = Boolean(opts.bypassCache);
  const timeoutMs = typeof opts.timeoutMs === "number" ? opts.timeoutMs : 15000;
  const prevEtag = !bypassCache && typeof opts.prevEtag === "string" ? opts.prevEtag : "";
  const prevRemote = opts.prevRemote && typeof opts.prevRemote === "object" ? opts.prevRemote : null;
  const tryReleaseApi =
    Boolean(opts.releaseApiUrl) ||
    (!opts.manifestUrl && !opts.commitApiUrl && opts.channel !== "dev");

  if (tryReleaseApi) {
    const relUrl = opts.releaseApiUrl || API_LATEST_RELEASE_URL;
    try {
      const relRes = await httpGetBuffer(relUrl, {
        timeoutMs,
        accept: "application/vnd.github+json",
        ifNoneMatch: prevEtag && prevRemote && prevRemote.source === "release" ? prevEtag : undefined,
        maxBytes: 2 * 1024 * 1024,
      });
      if (relRes && relRes.status === 304 && prevRemote) {
        return {
          ok: true,
          notModified: true,
          etag: (relRes.headers && relRes.headers.etag) || prevEtag,
          remote: prevRemote,
        };
      }
      if (relRes && relRes.status >= 200 && relRes.status < 300) {
        const data = JSON.parse(relRes.body.toString("utf8"));
        if (data && !data.draft && typeof data.tag_name === "string" && data.tag_name.trim()) {
          const tagName = data.tag_name.trim();
          const relVersion = tagName.replace(/^v/i, "").trim();
          const assets = Array.isArray(data.assets) ? data.assets : [];
          const zipAsset = assets.find(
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

          let sha256 = "";
          let checksumUrl = "";
          if (sumAsset && sumAsset.browser_download_url) {
            checksumUrl = sumAsset.browser_download_url;
            try {
              const sumRes = await httpGetBuffer(checksumUrl, {
                timeoutMs: Math.min(timeoutMs, 10000),
                accept: "text/plain, */*",
                maxBytes: 256 * 1024,
              });
              if (sumRes && sumRes.status >= 200 && sumRes.status < 300) {
                const sums = parseSha256Sums(sumRes.body.toString("utf8"));
                if (zipAsset && zipAsset.name) {
                  sha256 = sums[zipAsset.name] || sums[zipAsset.name.toLowerCase()] || "";
                } else {
                  const zipKeys = Object.keys(sums).filter((k) => /\.zip$/i.test(k));
                  if (zipKeys.length === 1 || (zipKeys.length === 2 && zipKeys[0].toLowerCase() === zipKeys[1].toLowerCase())) {
                    sha256 = sums[zipKeys[0]] || "";
                  }
                }
              }
            } catch (_sumErr) {}
          }

          let releaseSummary = "";
          if (typeof data.body === "string" && data.body.trim()) {
            const bulletTitles = [];
            for (const line of data.body.split(/\r?\n/)) {
              const m = /^\s*[-*]\s+\*\*([^*]{2,64})\*\*/.exec(line);
              if (m && m[1]) bulletTitles.push(m[1].trim());
              if (bulletTitles.length >= 3) break;
            }
            if (bulletTitles.length > 0) releaseSummary = bulletTitles.join(" · ");
          }
          const relCommitSha =
            extractCommitShaFromText(data.target_commitish) ||
            extractCommitShaFromText(data.body) ||
            "";

          // Guard against main-branch version drift: if production check (or explicit manifestUrl) shows
          // a strictly higher semver in main/plugin.json than the latest GitHub Release tag, fall through to branch!
          let branchIsAheadOfRelease = false;
          if (opts.manifestUrl || relUrl === API_LATEST_RELEASE_URL) {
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
                if (branchVer && compareSemver(branchVer, relVersion) > 0) {
                  branchIsAheadOfRelease = true;
                }
              }
            } catch (_probeErr) {}
          }

          if (!branchIsAheadOfRelease) {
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
                htmlUrl: typeof data.html_url === "string" ? data.html_url : "",
                archiveUrl,
                sha256,
                checksumUrl,
                source: "release",
              },
            };
          }
        }
      }
    } catch (_relErr) {}
  }

  const rawManifestUrl = opts.manifestUrl || RAW_MANIFEST_URL;
  const manifestUrl = bypassCache
    ? `${rawManifestUrl}${rawManifestUrl.includes("?") ? "&" : "?"}t=${Date.now()}`
    : rawManifestUrl;
  const commitApiUrl = opts.commitApiUrl || API_COMMIT_URL;
  const atomFeedUrl = typeof opts.atomFeedUrl === "string"
    ? opts.atomFeedUrl
    : (commitApiUrl === API_COMMIT_URL ? ATOM_FEED_URL : "");

  const [manSettled, apiSettled] = await Promise.allSettled([
    httpGetBuffer(manifestUrl, { timeoutMs, accept: "application/json", maxBytes: 1024 * 1024 }),
    httpGetBuffer(commitApiUrl, {
      timeoutMs,
      accept: "application/vnd.github+json",
      ifNoneMatch: prevEtag || undefined,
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
      apiErr = `HTTP ${res.status}`;
    }
  } else {
    apiErr = apiSettled.reason && apiSettled.reason.message ? apiSettled.reason.message : String(apiSettled.reason);
  }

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
    return { ok: false, error: apiErr || manifestErr || "Failed to reach update endpoints" };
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
    remote: {
      version: finalVersion,
      commitSha,
      commitShort: commitSha ? commitSha.slice(0, 7) : "",
      commitDate,
      commitMessage,
      htmlUrl,
    },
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

function computeBufferCrc32(buf) {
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
      if (pos + 22 + commentLen <= buf.length) {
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
  if (totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error("ZIP64 archive requires external extractor");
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

    const rawName = buf.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    const normName = rawName.replace(/\\/g, "/");
    offset += 46 + nameLen + extraLen + commentLen;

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
    if (((flags & 0x08) === 0 || uncompSize > 0) && data.length !== uncompSize) {
      const e = new Error(`Corrupted ZIP entry size mismatch: ${normName}`);
      e.fatal = true;
      throw e;
    }
    if (uncompSize > 0 && ((flags & 0x08) === 0 || expectedCrc !== 0)) {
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
      /(?:^|\/)(?:rudex-pc-unix|rudex-motion|install|uninstall|rudex-hook)\.js$/i.test(normName);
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

  // Prefer zero-subprocess pure Node extraction (no PowerShell/Terminal popups on Windows, no unzip/python3 needed on Linux)
  let extractedPure = false;
  try {
    extractZipPureNode(resolvedZip, resolvedDest);
    extractedPure = true;
  } catch (pureErr) {
    try {
      if (fs.existsSync(resolvedDest)) fs.rmSync(resolvedDest, { recursive: true, force: true });
    } catch (_c) {}
    if (pureErr && pureErr.fatal) {
      throw pureErr;
    }
  }

  if (!extractedPure) {
    if (process.platform === "win32") {
      const psCmd =
        "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
        "[System.IO.Compression.ZipFile]::ExtractToDirectory($env:RUDEX_ZIP, $env:RUDEX_DEST)";
      const res = spawnSync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", psCmd],
        {
          env: Object.assign({}, process.env, { RUDEX_ZIP: resolvedZip, RUDEX_DEST: resolvedDest }),
          encoding: "utf8",
          timeout: 60000,
          windowsHide: true,
        }
      );
      if (res.status !== 0) {
        const msg = (res.stderr || res.stdout || "").trim() || `PowerShell exit ${res.status}`;
        throw new Error(`Failed to extract update ZIP: ${msg}`);
      }
    } else {
      fs.mkdirSync(resolvedDest, { recursive: true });
      let res = spawnSync("unzip", ["-qo", resolvedZip, "-d", resolvedDest], {
        encoding: "utf8",
        timeout: 60000,
      });
      if ((res.error || res.status !== 0) && process.platform === "darwin") {
        res = spawnSync("ditto", ["-xk", resolvedZip, resolvedDest], {
          encoding: "utf8",
          timeout: 60000,
        });
      }
      if (res.error || res.status !== 0) {
        res = spawnSync("python3", ["-m", "zipfile", "-e", resolvedZip, resolvedDest], {
          encoding: "utf8",
          timeout: 60000,
        });
      }
      if (res.error || res.status !== 0) {
        res = spawnSync("tar", ["-xf", resolvedZip, "-C", resolvedDest], {
          encoding: "utf8",
          timeout: 60000,
        });
      }
      if (res.error || res.status !== 0) {
        const msg = (res.stderr || res.stdout || (res.error && res.error.message) || "").trim() || `Extractor exit ${res.status}`;
        throw new Error(`Failed to extract update ZIP: ${msg}`);
      }
    }
  }

  const found = findPluginRootInDir(resolvedDest, 2);
  if (!found) {
    throw new Error("Rudex plugin manifest and installer not found inside extracted archive");
  }
  return found;
}

function writeUpdaterRestartScript(exePath, opts = {}) {
  if (process.platform !== "win32" || !exePath) return "";
  const outPath = opts.outPath || path.join(os.tmpdir(), `rudex-update-restart-${Date.now()}.cmd`);
  const removeAsar = Boolean(opts.removeAsar && opts.resourcesDir);
  const lines = [
    "@echo off",
    "chcp 65001 >nul",
    `set "AGY_EXE=${exePath}"`,
  ];
  if (removeAsar) {
    lines.push(`set "RES_DIR=${opts.resourcesDir}"`);
  }
  lines.push(
    "setlocal EnableDelayedExpansion",
    "ping -n 2 127.0.0.1 >nul",
    "taskkill /IM Antigravity.exe >nul 2>&1",
    "ping -n 3 127.0.0.1 >nul",
    "taskkill /F /IM Antigravity.exe >nul 2>&1",
    "for /L %%I in (1,1,10) do (",
    ...(removeAsar
      ? [
          '  if exist "!RES_DIR!\\app.asar.orig-*" if exist "!RES_DIR!\\app" (',
          '    del /F /Q "!RES_DIR!\\app.asar" >nul 2>&1',
          '    if not exist "!RES_DIR!\\app.asar" goto launch',
          "  )",
        ]
      : []),
    '  tasklist /FI "IMAGENAME eq Antigravity.exe" 2>nul | find /I "Antigravity.exe" >nul',
    "  if errorlevel 1 goto launch",
    "  ping -n 2 127.0.0.1 >nul",
    ")",
    ":launch"
  );
  if (removeAsar) {
    lines.push(
      'if exist "!RES_DIR!\\app.asar.orig-*" if exist "!RES_DIR!\\app" (',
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
    'start "" "!AGY_EXE!"',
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
  const rnd = Math.random().toString(36).slice(2, 7);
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
  const rnd = Math.random().toString(36).slice(2, 6);
  const outPath = opts.outPath || path.join(os.tmpdir(), `rudex-update-restart-${ts}-${rnd}.js`);
  const removeAsar = Boolean(opts.removeAsar && opts.resourcesDir);
  const resDir = opts.resourcesDir || "";
  const lines = [
    "var fso = new ActiveXObject('Scripting.FileSystemObject');",
    "var sh = new ActiveXObject('WScript.Shell');",
    `var agyExe = ${wshEscapeJsString(exePath)};`,
    `var resDir = ${wshEscapeJsString(resDir)};`,
    `var removeAsar = ${removeAsar ? "true" : "false"};`,
    "function countAgy() {",
    "  try {",
    "    var wmi = GetObject('winmgmts:{impersonationLevel=impersonate}!\\\\\\\\.\\\\root\\\\cimv2');",
    "    var procs = wmi.ExecQuery(\"SELECT ProcessId FROM Win32_Process WHERE Name = 'Antigravity.exe' AND (CommandLine LIKE '%--type=renderer%' OR CommandLine LIKE '%--type=gpu-process%' OR CommandLine LIKE '%--app-path=%' OR (NOT CommandLine LIKE '%--%' AND CommandLine LIKE '%Antigravity.exe%'))\");",
    "    return procs.Count;",
    "  } catch (e) { return 0; }",
    "}",
    "function hasOrigBackup(dir) {",
    "  try {",
    "    var folder = fso.GetFolder(dir);",
    "    var en = new Enumerator(folder.Files);",
    "    for (; !en.atEnd(); en.moveNext()) {",
    "      if (String(en.item().Name).toLowerCase().indexOf('app.asar.orig-') === 0) return true;",
    "    }",
    "  } catch (e) {}",
    "  return false;",
    "}",
    "try {",
    "  WScript.Sleep(1200);",
    "  if (countAgy() > 0) {",
    "    try { sh.Run('taskkill /IM Antigravity.exe', 0, true); } catch (e) {}",
    "    WScript.Sleep(2000);",
    "  }",
    "  if (countAgy() > 0) {",
    "    try { sh.Run('taskkill /F /IM Antigravity.exe', 0, true); } catch (e) {}",
    "  }",
    "  for (var i = 0; i < 15; i++) {",
    "    if (countAgy() === 0) break;",
    "    WScript.Sleep(600);",
    "  }",
    "  if (removeAsar && resDir) {",
    "    var asarPath = resDir + '\\\\app.asar';",
    "    var metaPath = resDir + '\\\\app\\\\rudex-patch-meta.json';",
    "    if (fso.FileExists(asarPath) && fso.FileExists(metaPath) && hasOrigBackup(resDir)) {",
    "      for (var r = 0; r < 6; r++) {",
    "        if (!fso.FileExists(asarPath)) break;",
    "        try { fso.DeleteFile(asarPath, true); } catch (e) {}",
    "        if (fso.FileExists(asarPath)) WScript.Sleep(1000);",
    "      }",
    "    }",
    "  }",
    "  if (fso.FileExists(agyExe)) {",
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

async function installUpdateFromZip(opts = {}) {
  const remoteMeta = opts.remote && typeof opts.remote === "object" ? opts.remote : {};
  const archiveUrl = opts.archiveUrl || remoteMeta.archiveUrl || ARCHIVE_ZIP_URL;
  const expectedSha256 = String(opts.expectedSha256 || remoteMeta.sha256 || "").trim().toLowerCase();
  const requireChecksum = Boolean(opts.requireChecksum);
  const onProgress = typeof opts.onProgress === "function" ? opts.onProgress : () => {};
  const tempRoot = path.join(os.tmpdir(), `rudex-update-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const zipPath = path.join(tempRoot, "rudex-update.zip");
  const extractDir = path.join(tempRoot, "extracted");

  try {
    fs.mkdirSync(tempRoot, { recursive: true });
    onProgress("downloading");
    await httpDownloadToFile(archiveUrl, zipPath, {
      timeoutMs: typeof opts.downloadTimeoutMs === "number" ? opts.downloadTimeoutMs : 60000,
      maxBytes: MAX_ZIP_BYTES,
    });

    const archiveSha256 = computeFileSha256(zipPath);
    let verifiedSha256 = false;
    if (expectedSha256) {
      onProgress("verifying");
      const normExpected = String(expectedSha256).trim().toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(normExpected) || archiveSha256 !== normExpected) {
        throw new Error(`Update archive SHA-256 checksum mismatch (expected ${normExpected}, got ${archiveSha256})`);
      }
      verifiedSha256 = true;
    } else if (requireChecksum) {
      throw new Error("Missing SHA-256 checksum for required verified update");
    }

    const zipSha = extractCommitShaFromText(readZipEocdComment(zipPath)) || String(remoteMeta.commitSha || "");

    onProgress("extracting");
    const { installJsPath, pluginJson } = extractZipArchive(zipPath, extractDir);

    onProgress("installing");
    const runtimePath = opts.runtimePath || process.execPath;
    const childEnv = Object.assign({}, process.env);
    if (!opts.useSystemNode) {
      childEnv.ELECTRON_RUN_AS_NODE = "1";
      childEnv.ELECTRON_NO_ASAR = "1";
    }
    if (zipSha) childEnv.RUDEX_COMMIT_SHA = zipSha;
    if (remoteMeta.commitDate) childEnv.RUDEX_COMMIT_DATE = String(remoteMeta.commitDate);
    childEnv.RUDEX_ZIP_PATH = zipPath;
    const resDir = opts.resourcesDir || process.resourcesPath || "";
    if (resDir) childEnv.ANTIGRAVITY_RESOURCES_DIR = String(resDir);

    const instArgs = [installJsPath, "--sync-plugin"];
    if (opts.onExitActivate) instArgs.push("--on-exit-activate");
    const runRes = spawnSync(runtimePath, instArgs, {
      env: childEnv,
      encoding: "utf8",
      timeout: 90000,
      windowsHide: true,
    });
    if (runRes.status !== 0) {
      const errOut = (runRes.stderr || runRes.stdout || "").trim();
      throw new Error(errOut || `Installer exited with code ${runRes.status}`);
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
  REPO_OWNER,
  REPO_NAME,
  DEFAULT_BRANCH,
  API_LATEST_RELEASE_URL,
  RAW_MANIFEST_URL,
  API_COMMIT_URL,
  ATOM_FEED_URL,
  ARCHIVE_ZIP_URL,
  DEFAULT_CHECK_INTERVAL_MS,
  DEFAULT_SNOOZE_MS,
  MAX_ZIP_BYTES,
  compareSemver,
  extractCommitShaFromText,
  computeFileSha256,
  parseSha256Sums,
  verifyFileSha256,
  parseGithubAtomFeed,
  readZipEocdComment,
  readGitHeadMeta,
  evaluateUpdateAvailability,
  httpGetBuffer,
  httpDownloadToFile,
  checkRemoteRelease,
  findPluginRootInDir,
  extractZipPureNode,
  extractZipArchive,
  writeUpdaterRestartScript,
  writeUpdaterRestartWsh,
  posixShellQuote,
  wshEscapeJsString,
  resolveWscriptExe,
  spawnSilentWindowsWsh,
  writeSilentCommandRunnerWsh,
  spawnSilentWindowsCommand,
  installUpdateFromZip,
};
