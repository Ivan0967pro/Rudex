#!/usr/bin/env node
"use strict";

// CRITICAL: When invoked via Antigravity.exe (ELECTRON_RUN_AS_NODE=1) without system Node.js,
// Electron wraps `fs` with ASAR interception so fs.existsSync/copyFileSync/openSync treat
// `app.asar` as a virtual directory and crash with `ENOENT,  not found in ...\app.asar`.
process.noAsar = true;

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const os = require("os");
const vm = require("vm");
const { spawn, spawnSync } = require("child_process");
const { patchElectronShell } = require("./electron-shell.js");
const {
  compareSemver,
  readZipEocdComment,
  extractCommitShaFromText,
  readGitHeadMeta,
  posixShellQuote,
  escapeWinBatchSetValue,
  wshEscapeJsString,
  resolveWscriptExe,
  spawnSilentWindowsWsh,
} = require("./updater-core.js");

const PLUGIN_ROOT = path.resolve(__dirname, "..", "..", "..");
const RESOURCES_SRC_DIR = path.resolve(__dirname, "..", "resources");
const SCRIPTS_SRC_DIR = __dirname;
const PLUGIN_JSON_PATH = path.join(PLUGIN_ROOT, "plugin.json");
const PATCH_META_FILENAME = "rudex-patch-meta.json";
const LEGACY_META_FILENAME = "ru-patch-meta.json";

function shouldSkipPluginSyncEntry(srcPath, entryName, isDir) {
  if (!entryName) return true;
  if (entryName === ".DS_Store" || entryName === "Thumbs.db") return true;
  if (/\.old(\.|$|-)/i.test(entryName) || /^rudex-pc\.old/i.test(entryName)) return true;
  if (isDir) {
    if (entryName === "obj" || entryName === "node_modules") return true;
    const norm = srcPath.replace(/\\/g, "/");
    if (norm.endsWith("/pc-engine/src")) return true;
  }
  return false;
}

/**
 * Resolve Antigravity desktop userData directory across Windows, macOS, Linux.
 */
function getUserDataDir(env = process.env, platform = process.platform) {
  const envUd = env && (env.AGY_STUDIO_USER_DATA || env.AGY_STUDIO_USER_DATA_DIR || env.ANTIGRAVITY_USER_DATA_DIR);
  if (envUd && String(envUd).trim()) {
    return path.resolve(String(envUd).trim());
  }
  const home = (env && (platform === "win32" ? (env.USERPROFILE || env.HOME) : (env.HOME || env.USERPROFILE))) || os.homedir();
  if (platform === "win32") {
    const appData = (env && env.APPDATA) || path.join(home, "AppData", "Roaming");
    return path.join(appData, "Antigravity");
  }
  if (platform === "darwin") {
    return path.join(home, "Library", "Application Support", "Antigravity");
  }
  const xdg = (env && env.XDG_CONFIG_HOME) || path.join(home, ".config");
  return path.join(xdg, "Antigravity");
}

/**
 * Find app.asar.orig-* backups sorted newest semver first.
 */
function findBackups(resourcesDir) {
  if (!resourcesDir || !fs.existsSync(resourcesDir)) return [];
  const entries = fs.readdirSync(resourcesDir);
  const backups = [];
  for (const name of entries) {
    const m = name.match(/^app\.asar\.orig-(.+)$/);
    if (!m) continue;
    const fullPath = path.join(resourcesDir, name);
    try {
      const st = fs.statSync(fullPath);
      if (st.isFile() && st.size > 0) {
        backups.push({ name, version: m[1], path: fullPath, size: st.size });
      }
    } catch (_e) {}
  }
  backups.sort((x, y) => compareSemver(y.version, x.version));
  return backups;
}

/**
 * Detect Antigravity installation resources directory and version.
 */
function detectAntigravity(options = {}) {
  const env = options.env || process.env;
  const platform = options.platform || process.platform;
  const homeDir = (env && (platform === "win32" ? (env.USERPROFILE || env.HOME) : (env.HOME || env.USERPROFILE))) || os.homedir();
  const candidates = [];

  if (env.ANTIGRAVITY_RESOURCES_DIR) {
    candidates.push(path.resolve(env.ANTIGRAVITY_RESOURCES_DIR));
  }

  if (platform === "win32") {
    const localApp = env.LOCALAPPDATA || path.join(homeDir, "AppData", "Local");
    const progFiles = env.ProgramFiles || "C:\\Program Files";
    const progFiles86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    candidates.push(
      path.join(localApp, "Programs", "antigravity", "resources"),
      path.join(localApp, "Programs", "Antigravity", "resources"),
      path.join(localApp, "Programs", "Google Antigravity", "resources"),
      path.join(localApp, "Antigravity", "resources"),
      // App-container launches may redirect LOCALAPPDATA to a package directory.
      // Keep the explicit override and configured locations first.
      path.join(homeDir, "AppData", "Local", "Programs", "Antigravity", "resources"),
      path.join(homeDir, "AppData", "Local", "Programs", "Google Antigravity", "resources"),
      path.join(progFiles, "antigravity", "resources"),
      path.join(progFiles, "Antigravity", "resources"),
      path.join(progFiles, "Google Antigravity", "resources"),
      path.join(progFiles86, "antigravity", "resources")
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/Antigravity.app/Contents/Resources",
      path.join(homeDir, "Applications", "Antigravity.app", "Contents", "Resources"),
      "/Applications/Google Antigravity.app/Contents/Resources",
      path.join(homeDir, "Applications", "Google Antigravity.app", "Contents", "Resources")
    );
  } else {
    const xdgData = env && typeof env.XDG_DATA_HOME === "string" && env.XDG_DATA_HOME.trim()
      ? path.resolve(env.XDG_DATA_HOME.trim())
      : "";
    if (env && typeof env.APPDIR === "string" && env.APPDIR.trim()) {
      candidates.push(path.join(path.resolve(env.APPDIR.trim()), "resources"));
    }
    candidates.push(
      "/usr/share/antigravity/resources",
      "/usr/lib/antigravity/resources",
      "/usr/lib64/antigravity/resources",
      "/usr/local/share/antigravity/resources",
      "/opt/Antigravity/resources",
      "/opt/antigravity/resources",
      "/opt/google/antigravity/resources",
      ...(xdgData ? [
        path.join(xdgData, "antigravity", "resources"),
        path.join(xdgData, "Antigravity", "resources"),
      ] : []),
      path.join(homeDir, ".local", "share", "antigravity", "resources"),
      path.join(homeDir, ".local", "share", "Antigravity", "resources"),
      path.join(homeDir, ".local", "opt", "antigravity", "resources"),
      path.join(homeDir, "Applications", "antigravity", "resources"),
      path.join(homeDir, "Applications", "Antigravity", "resources"),
      ...(xdgData ? [
        path.join(xdgData, "flatpak", "app", "com.google.antigravity", "current", "active", "files", "antigravity", "resources"),
      ] : []),
      path.join(homeDir, ".local", "share", "flatpak", "app", "com.google.antigravity", "current", "active", "files", "antigravity", "resources"),
      "/var/lib/flatpak/app/com.google.antigravity/current/active/files/antigravity/resources",
      "/snap/antigravity/current/resources",
      "/snap/antigravity/current/opt/antigravity/resources",
      "/var/lib/snapd/snap/antigravity/current/resources",
      "/var/lib/snapd/snap/antigravity/current/opt/antigravity/resources"
    );
    if (platform === process.platform && !options.skipPathLookup) {
      try {
        const w = spawnSync("which", ["antigravity"], { encoding: "utf8", timeout: 3000, windowsHide: true });
        const firstBin = w && w.status === 0 && w.stdout ? String(w.stdout).split(/\r?\n/)[0].trim() : "";
        if (firstBin) {
          const realBin = fs.realpathSync(firstBin);
          candidates.push(
            path.join(path.dirname(realBin), "resources"),
            path.join(path.dirname(path.dirname(realBin)), "resources")
          );
        }
      } catch (_e) {}
    }
  }

  const seen = new Set();
  for (const dir of candidates) {
    if (!dir) continue;
    const resolved = path.resolve(dir);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    if (!fs.existsSync(resolved)) continue;

    const asarPath = path.join(resolved, "app.asar");
    const appDir = path.join(resolved, "app");
    const backups = findBackups(resolved);
    if (!fs.existsSync(asarPath) && !fs.existsSync(appDir) && backups.length === 0) continue;

    const rootDir = path.dirname(resolved);
    const versionCandidates = [
      path.join(rootDir, "version"),
      path.join(resolved, "version"),
    ];
    let versionFileText = "";
    let electronVersion = "";
    for (const vf of versionCandidates) {
      try {
        if (fs.existsSync(vf)) {
          versionFileText = fs.readFileSync(vf, "utf8").trim();
          electronVersion = versionFileText.split(/\s+/)[0] || "";
          if (electronVersion) break;
        }
      } catch (_e) {}
    }

    let plistText = "";
    let plistVersion = "";
    if (platform === "darwin") {
      try {
        const plistPath = path.join(rootDir, "Info.plist");
        if (fs.existsSync(plistPath)) {
          plistText = fs.readFileSync(plistPath, "utf8");
          const shortM = /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/i.exec(plistText);
          const verM = /<key>CFBundleVersion<\/key>\s*<string>([^<]+)<\/string>/i.exec(plistText);
          if (shortM && shortM[1]) plistVersion = shortM[1].trim();
          else if (verM && verM[1]) plistVersion = verM[1].trim();
        }
      } catch (_e) {}
    }

    // Canonical product version priority:
    // 1) app.asar/package.json (header-only ~0.3ms read)
    // 2) unpacked app/package.json or resources/package.json
    // 3) macOS Info.plist CFBundleShortVersionString / CFBundleVersion
    // 4) fallback rootDir/version (Electron runtime version, e.g. 44.9.1 — stored separately as electronVersion)
    // 5) backup filename version / "unknown"
    let shellVersion = "";
    if (fs.existsSync(asarPath)) {
      const asarVer = readVersionFromAsar(asarPath);
      if (asarVer) shellVersion = asarVer;
    }
    const pkgCandidates = [
      path.join(appDir, "package.json"),
      path.join(resolved, "package.json"),
    ];
    if (!shellVersion) {
      for (const pkgPath of pkgCandidates) {
        try {
          if (fs.existsSync(pkgPath)) {
            const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
            if (pkg && pkg.version) {
              shellVersion = String(pkg.version).trim();
              break;
            }
          }
        } catch (_e) {}
      }
    }

    const appVersion =
      shellVersion ||
      plistVersion ||
      electronVersion ||
      (backups[0] ? backups[0].version : "unknown");

    let exePath = "";
    let appBundlePath = "";
    if (platform === "win32") {
      const exe = path.join(rootDir, "Antigravity.exe");
      if (fs.existsSync(exe)) exePath = exe;
    } else if (platform === "darwin") {
      appBundlePath = path.dirname(rootDir);
      const macosDir = path.join(rootDir, "MacOS");
      if (fs.existsSync(macosDir)) {
        const darwinBinCandidates = [];
        if (plistText) {
          const execM = /<key>CFBundleExecutable<\/key>\s*<string>([^<]+)<\/string>/i.exec(plistText);
          if (execM && execM[1]) darwinBinCandidates.push(path.join(macosDir, execM[1].trim()));
        }
        darwinBinCandidates.push(
          path.join(macosDir, "Antigravity"),
          path.join(macosDir, "Google Antigravity")
        );
        for (const cand of darwinBinCandidates) {
          if (fs.existsSync(cand)) { exePath = cand; break; }
        }
        if (!exePath) {
          try {
            for (const f of fs.readdirSync(macosDir)) {
              const full = path.join(macosDir, f);
              try {
                if (fs.statSync(full).isFile()) { exePath = full; break; }
              } catch (_e) {}
            }
          } catch (_e) {}
        }
      }
      if (!exePath) exePath = appBundlePath;
    } else {
      const binCandidates = [
        path.join(rootDir, "antigravity"),
        path.join(rootDir, "Antigravity"),
        "/usr/bin/antigravity",
        "/usr/bin/Antigravity",
        "/usr/local/bin/antigravity",
        "/opt/antigravity/antigravity",
        "/opt/Antigravity/Antigravity",
        "/opt/google/antigravity/antigravity",
        path.join(homeDir, ".local", "share", "antigravity", "antigravity"),
      ];
      for (const b of binCandidates) {
        if (fs.existsSync(b)) { exePath = b; break; }
      }
      if (!exePath && platform === process.platform && !options.skipPathLookup) {
        try {
          const w = spawnSync("which", ["antigravity"], { encoding: "utf8", timeout: 3000, windowsHide: true });
          const firstBin = w && w.status === 0 && w.stdout ? String(w.stdout).split(/\r?\n/)[0].trim() : "";
          if (firstBin) {
            exePath = firstBin;
          }
        } catch (_e) {}
      }
    }

    return {
      found: true,
      resourcesDir: resolved,
      rootDir,
      asarPath,
      appDir,
      exePath,
      appBundlePath,
      appVersion,
      electronVersion,
      versionFileText,
      shellVersion: shellVersion || appVersion,
      backups,
    };
  }

  return {
    found: false,
    resourcesDir: "",
    rootDir: "",
    asarPath: "",
    appDir: "",
    exePath: "",
    appBundlePath: "",
    appVersion: "",
    electronVersion: "",
    versionFileText: "",
    shellVersion: "",
    backups: [],
  };
}

/**
 * Read exact byte range from file descriptor (guards against partial readSync).
 */
function readExactSync(fd, length, position) {
  const buf = Buffer.allocUnsafe(length);
  let total = 0;
  while (total < length) {
    const n = fs.readSync(fd, buf, total, length - total, position + total);
    if (n <= 0) break;
    total += n;
  }
  return total === length ? buf : buf.subarray(0, total);
}

function hasValidAsarHeader(asarPath) {
  let fd = null;
  try {
    if (!asarPath || !fs.existsSync(asarPath)) return false;
    const st = fs.statSync(asarPath);
    if (!st.isFile() || st.size < 16) return false;
    fd = fs.openSync(asarPath, "r");
    const pre = readExactSync(fd, 16, 0);
    if (pre.length < 16 || pre.readUInt32LE(0) !== 4) return false;
    const headerSize = pre.readUInt32LE(4);
    const jsonSize = pre.readUInt32LE(12);
    if (!headerSize || !jsonSize || jsonSize > 64 * 1024 * 1024) return false;
    if (st.size < 8 + headerSize || 16 + jsonSize > st.size) return false;
    const hdrBuf = readExactSync(fd, jsonSize, 16);
    if (hdrBuf.length !== jsonSize) return false;
    const hdr = JSON.parse(hdrBuf.toString("utf8"));
    return Boolean(hdr && typeof hdr === "object" && hdr.files && typeof hdr.files === "object");
  } catch (_e) {
    return false;
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_c) {}
    }
  }
}

function readVersionFromAsar(asarPath) {
  let fd = null;
  try {
    if (!asarPath || !fs.existsSync(asarPath)) return "";
    const st = fs.statSync(asarPath);
    if (!st.isFile() || st.size < 16) return "";
    fd = fs.openSync(asarPath, "r");
    const pre = readExactSync(fd, 16, 0);
    if (pre.length < 16 || pre.readUInt32LE(0) !== 4) return "";
    const headerSize = pre.readUInt32LE(4);
    const jsonSize = pre.readUInt32LE(12);
    if (!headerSize || !jsonSize || jsonSize > 16 * 1024 * 1024 || 16 + jsonSize > st.size) return "";
    const hdr = JSON.parse(readExactSync(fd, jsonSize, 16).toString("utf8"));
    const pkgEntry = hdr && hdr.files && hdr.files["package.json"];
    if (!pkgEntry || pkgEntry.unpacked || typeof pkgEntry.size !== "number" || pkgEntry.size <= 0 || pkgEntry.size > 1024 * 1024) return "";
    const offset = parseInt(String(pkgEntry.offset || "0"), 10);
    const dataOffset = 8 + headerSize;
    if (!Number.isFinite(offset) || offset < 0 || dataOffset + offset + pkgEntry.size > st.size) return "";
    const pkg = JSON.parse(readExactSync(fd, pkgEntry.size, dataOffset + offset).toString("utf8"));
    return pkg && typeof pkg.version === "string" ? pkg.version.trim() : "";
  } catch (_e) {
    return "";
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_c) {}
    }
  }
}

/**
 * Extract an Electron ASAR archive into outDir safely.
 */
function unpackAsar(asarPath, outDir) {
  const fd = fs.openSync(asarPath, "r");
  try {
    const archiveFileSize = fs.fstatSync(fd).size;
    const pre = readExactSync(fd, 16, 0);
    if (pre.length < 16) throw new Error(`Corrupted ASAR header (too short): ${asarPath}`);
    if (pre.readUInt32LE(0) !== 4) {
      throw new Error(`Invalid ASAR pickle header prefix: ${asarPath}`);
    }
    const headerSize = pre.readUInt32LE(4);
    const jsonSize = pre.readUInt32LE(12);
    if (!headerSize || !jsonSize || jsonSize > 64 * 1024 * 1024 || 16 + jsonSize > archiveFileSize || 8 + headerSize > archiveFileSize) {
      throw new Error(`Invalid ASAR header sizes (${headerSize}/${jsonSize})`);
    }

    const headerBuf = readExactSync(fd, jsonSize, 16);
    if (headerBuf.length !== jsonSize) {
      throw new Error(`Truncated ASAR header: ${asarPath}`);
    }
    const headerJson = JSON.parse(headerBuf.toString("utf8"));
    const dataOffset = 8 + headerSize;
    const resolvedOut = path.resolve(outDir);
    fs.mkdirSync(resolvedOut, { recursive: true });
    const realOut = fs.realpathSync(resolvedOut);
    const normCmp = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
    const isInsideRoot = (candidate, root) => {
      const c = normCmp(candidate);
      const r = normCmp(root);
      return c === r || c.startsWith(r + (r.endsWith(path.sep) ? "" : path.sep));
    };
    const MAX_SYMLINK_DEPTH = 32;
    const assertSymlinkTargetInsideRoot = (baseDir, linkRaw, label) => {
      if (!linkRaw || linkRaw.includes("\0") || linkRaw.startsWith("/") || linkRaw.startsWith("\\") || path.isAbsolute(linkRaw) || /^[a-zA-Z]:/.test(linkRaw)) {
        throw new Error(`Unsafe absolute ASAR symlink blocked: ${label}`);
      }
      if (!isInsideRoot(baseDir, realOut)) {
        throw new Error(`Unsafe ASAR symlink traversal blocked: ${label}`);
      }
      let cur = baseDir;
      const queue = linkRaw.split(/[\\/]+/).filter(Boolean);
      let depth = 0;
      while (queue.length > 0) {
        const seg = queue.shift();
        if (!seg || seg === ".") continue;
        if (seg === "..") {
          if (normCmp(cur) === normCmp(realOut)) {
            throw new Error(`Unsafe ASAR symlink traversal blocked: ${label}`);
          }
          const parent = path.dirname(cur);
          if (!parent || parent === cur || !isInsideRoot(parent, realOut)) {
            throw new Error(`Unsafe ASAR symlink traversal blocked: ${label}`);
          }
          cur = parent;
          continue;
        }
        const next = path.join(cur, seg);
        if (!isInsideRoot(next, realOut)) {
          throw new Error(`Unsafe ASAR symlink traversal blocked: ${label}`);
        }
        let st = null;
        try { st = fs.lstatSync(next); } catch (_le) { st = null; }
        if (st && st.isSymbolicLink()) {
          depth += 1;
          if (depth > MAX_SYMLINK_DEPTH) {
            throw new Error(`Unsafe ASAR symlink traversal blocked (max depth exceeded): ${label}`);
          }
          const expandedRaw = fs.readlinkSync(next);
          if (!expandedRaw || expandedRaw.includes("\0") || expandedRaw.startsWith("/") || expandedRaw.startsWith("\\") || path.isAbsolute(expandedRaw) || /^[a-zA-Z]:/.test(expandedRaw)) {
            throw new Error(`Unsafe ASAR symlink traversal blocked: ${label}`);
          }
          queue.unshift(...expandedRaw.split(/[\\/]+/).filter(Boolean));
          continue;
        }
        cur = next;
      }
      if (!isInsideRoot(cur, realOut)) {
        throw new Error(`Unsafe ASAR symlink traversal blocked: ${label}`);
      }
    };
    const verifiedDirs = new Map([[resolvedOut, realOut]]);
    const freshCreatedDirs = new Set();
    const ensureSafeDir = (dirPath, label) => {
      const resolvedDir = path.resolve(dirPath);
      const cachedReal = verifiedDirs.get(resolvedDir);
      if (cachedReal) return cachedReal;
      if (!isInsideRoot(resolvedDir, resolvedOut)) {
        throw new Error(`Unsafe ASAR path traversal blocked: ${label}`);
      }
      const rel = path.relative(resolvedOut, resolvedDir);
      let cur = realOut;
      let curResolved = resolvedOut;
      if (rel) {
        const parts = rel.split(path.sep).filter(Boolean);
        for (const part of parts) {
          if (part === "." || part === "..") {
            throw new Error(`Unsafe ASAR path traversal blocked: ${label}`);
          }
          curResolved = path.join(curResolved, part);
          const hit = verifiedDirs.get(curResolved);
          if (hit) {
            cur = hit;
            continue;
          }
          const next = path.join(cur, part);
          let st = null;
          let wasCreated = false;
          if (!freshCreatedDirs.has(cur)) {
            try { st = fs.lstatSync(next); } catch (_le) { st = null; }
          }
          if (st) {
            if (st.isSymbolicLink()) {
              throw new Error(`Unsafe ASAR symlink traversal blocked: ${label}`);
            }
            if (!st.isDirectory()) {
              throw new Error(`Invalid ASAR parent directory (non-directory segment): ${label}`);
            }
          } else {
            fs.mkdirSync(next);
            wasCreated = true;
          }
          const realNext = wasCreated ? next : fs.realpathSync(next);
          if (!isInsideRoot(realNext, realOut)) {
            throw new Error(`Unsafe ASAR path traversal blocked: ${label}`);
          }
          if (wasCreated) freshCreatedDirs.add(realNext);
          verifiedDirs.set(curResolved, realNext);
          cur = realNext;
        }
      }
      verifiedDirs.set(resolvedDir, cur);
      return cur;
    };
    const removeExistingPathLstat = (targetPath) => {
      let st = null;
      try { st = fs.lstatSync(targetPath); } catch (_le) { return; }
      if (st.isSymbolicLink() || !st.isDirectory()) {
        fs.unlinkSync(targetPath);
      } else {
        fs.rmSync(targetPath, { recursive: true, force: true });
      }
    };

    const REUSE_BUF_CAP = 1024 * 1024;
    let reusableBuf = Buffer.allocUnsafe(256 * 1024);
    let fileCount = 0;
    const createdSymlinks = [];
    const walk = (node, relDir) => {
      if (!node || typeof node.files !== "object") return;
      for (const [name, entry] of Object.entries(node.files)) {
        if (!name || name === "." || name === "..") continue;
        if (name.includes("/") || name.includes("\\") || name.includes("\0")) {
          throw new Error(`Unsafe ASAR path traversal blocked: ${relDir}/${name}`);
        }
        const entryLabel = `${relDir}/${name}`;
        const target = path.resolve(resolvedOut, relDir, name);
        if (!isInsideRoot(target, resolvedOut)) {
          throw new Error(`Unsafe ASAR path traversal blocked: ${entryLabel}`);
        }
        if (entry && entry.files) {
          ensureSafeDir(target, entryLabel);
          walk(entry, path.join(relDir, name));
        } else if (entry && entry.link) {
          const linkStr = String(entry.link);
          const linkLabel = `${entryLabel} -> ${linkStr}`;
          if (linkStr.includes("\0") || linkStr.startsWith("/") || linkStr.startsWith("\\") || path.isAbsolute(linkStr) || /^[a-zA-Z]:/.test(linkStr)) {
            throw new Error(`Unsafe absolute ASAR symlink blocked: ${linkLabel}`);
          }
          const realParent = ensureSafeDir(path.dirname(target), entryLabel);
          assertSymlinkTargetInsideRoot(realParent, linkStr, linkLabel);
          const realTarget = path.join(realParent, name);
          removeExistingPathLstat(realTarget);
          try {
            fs.symlinkSync(linkStr, realTarget);
            createdSymlinks.push({ linkPath: realTarget, parentDir: realParent, label: linkLabel });
          } catch (_e) {}
        } else if (entry && typeof entry.size === "number") {
          const realParent = ensureSafeDir(path.dirname(target), entryLabel);
          const realTarget = path.join(realParent, name);
          if (entry.unpacked) {
            const primaryUnpackedDir = asarPath + ".unpacked";
            const fallbackUnpackedDir = path.join(path.dirname(asarPath), "app.asar.unpacked");
            const primarySrc = path.join(primaryUnpackedDir, relDir, name);
            const fallbackSrc = path.join(fallbackUnpackedDir, relDir, name);
            let unpackedSrc = "";
            if (fs.existsSync(primarySrc)) {
              unpackedSrc = primarySrc;
            } else if (fallbackSrc !== primarySrc && fs.existsSync(fallbackSrc)) {
              unpackedSrc = fallbackSrc;
            }
            if (unpackedSrc) {
              removeExistingPathLstat(realTarget);
              fs.copyFileSync(unpackedSrc, realTarget);
            } else {
              console.warn(
                `[Rudex] Warning: unpacked ASAR entry "${relDir ? relDir + "/" : ""}${name}" not found in "${primaryUnpackedDir}"` +
                (fallbackSrc !== primarySrc ? ` or fallback "${fallbackUnpackedDir}"` : "") + "."
              );
              continue;
            }
          } else {
            const offset = parseInt(String(entry.offset || "0"), 10);
            const size = entry.size;
            if (!Number.isFinite(offset) || offset < 0 || !Number.isFinite(size) || size < 0) {
              throw new Error(`Invalid ASAR entry offset/size: ${entryLabel} (${offset}/${size})`);
            }
            if (dataOffset + offset + size > archiveFileSize) {
              throw new Error(`Truncated ASAR entry: ${entryLabel} (expected ${size} bytes at offset ${offset}, archive size ${archiveFileSize})`);
            }
            if (!freshCreatedDirs.has(realParent)) {
              removeExistingPathLstat(realTarget);
            }
            const writeFreshFile = (buf) => {
              if (freshCreatedDirs.has(realParent)) {
                try {
                  fs.writeFileSync(realTarget, buf, { flag: "wx" });
                  return;
                } catch (e) {
                  if (e && e.code === "EEXIST") {
                    removeExistingPathLstat(realTarget);
                    fs.writeFileSync(realTarget, buf);
                    return;
                  }
                  throw e;
                }
              }
              fs.writeFileSync(realTarget, buf);
            };
            if (size === 0) {
              writeFreshFile(Buffer.alloc(0));
            } else if (size <= REUSE_BUF_CAP) {
              if (reusableBuf.length < size) {
                reusableBuf = Buffer.allocUnsafe(size);
              }
              let totalRead = 0;
              while (totalRead < size) {
                const n = fs.readSync(fd, reusableBuf, totalRead, size - totalRead, dataOffset + offset + totalRead);
                if (n <= 0) break;
                totalRead += n;
              }
              if (totalRead !== size) {
                throw new Error(`Truncated ASAR entry: ${entryLabel} (expected ${size} bytes, read ${totalRead})`);
              }
              writeFreshFile(reusableBuf.subarray(0, size));
            } else {
              const data = readExactSync(fd, size, dataOffset + offset);
              if (data.length !== size) {
                throw new Error(`Truncated ASAR entry: ${entryLabel} (expected ${size} bytes, read ${data.length})`);
              }
              writeFreshFile(data);
            }
          }
          if (entry.executable && process.platform !== "win32") {
            try { fs.chmodSync(realTarget, 0o755); } catch (_e) {}
          }
          fileCount += 1;
        }
      }
    };

    walk(headerJson, "");
    for (const sym of createdSymlinks) {
      let st = null;
      try { st = fs.lstatSync(sym.linkPath); } catch (_le) { continue; }
      if (!st.isSymbolicLink()) continue;
      try {
        const actualLink = fs.readlinkSync(sym.linkPath);
        assertSymlinkTargetInsideRoot(sym.parentDir, actualLink, sym.label);
        let resolvedReal = "";
        try { resolvedReal = fs.realpathSync(sym.linkPath); } catch (_re) { resolvedReal = ""; }
        if (resolvedReal && !isInsideRoot(resolvedReal, realOut)) {
          throw new Error(`Unsafe ASAR symlink traversal blocked: ${sym.label}`);
        }
      } catch (symErr) {
        try { removeExistingPathLstat(sym.linkPath); } catch (_ue) {}
        throw symErr;
      }
    }
    return fileCount;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Strip leading `"use strict";` and ONLY trailing EOF `if (typeof module !== "undefined" && module.exports) { ... }` block.
 * Anchored with brace matching to EOF so mid-file blocks can never be truncated.
 */
function stripCjsPrologueEpilogue(source) {
  let text = String(source || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  text = text.replace(/^\s*(["'])use strict\1;\s*/i, "");

  const modRe = /\nif\s*\(\s*typeof\s+module\s*!==\s*(['"])undefined\1\s*&&\s*module\.exports\s*\)\s*\{/g;
  let lastMatch = null;
  let m;
  while ((m = modRe.exec(text)) !== null) {
    lastMatch = m;
  }
  if (!lastMatch) return text.trimEnd();

  const braceStart = lastMatch.index + lastMatch[0].length - 1;
  let depth = 0;
  let quote = null;
  let escaped = false;
  let endPos = -1;

  for (let i = braceStart; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        endPos = i;
        break;
      }
    }
  }

  if (endPos !== -1) {
    const trailing = text.slice(endPos + 1).trim();
    if (!trailing) {
      text = text.slice(0, lastMatch.index);
    }
  }

  return text.trimEnd();
}

function resolveSourceCommitMeta(repoRoot = PLUGIN_ROOT) {
  let commitSha = extractCommitShaFromText(process.env.RUDEX_COMMIT_SHA || "");
  if (!commitSha && Array.isArray(process.argv)) {
    for (let i = 0; i < process.argv.length; i += 1) {
      const arg = String(process.argv[i] || "");
      if (arg.startsWith("--commit-sha=")) {
        commitSha = extractCommitShaFromText(arg.slice("--commit-sha=".length));
        if (commitSha) break;
      }
    }
  }
  if (!commitSha && process.env.RUDEX_ZIP_PATH) {
    commitSha = extractCommitShaFromText(readZipEocdComment(process.env.RUDEX_ZIP_PATH));
  }
  const gitMeta = readGitHeadMeta(repoRoot);
  if (!commitSha && gitMeta.commitSha) {
    commitSha = gitMeta.commitSha;
  }
  const commitDate = String(process.env.RUDEX_COMMIT_DATE || gitMeta.commitDate || "").trim();
  return {
    commitSha,
    commitShort: commitSha ? commitSha.slice(0, 7) : "",
    commitDate,
  };
}

function readPluginMeta(resourcesDir = RESOURCES_SRC_DIR, pluginJsonPath = PLUGIN_JSON_PATH) {
  let pkg = {};
  try {
    pkg = JSON.parse(fs.readFileSync(pluginJsonPath, "utf8"));
  } catch (_e) {}

  let dictEntries = 0;
  try {
    const dict = JSON.parse(fs.readFileSync(path.join(resourcesDir, "dictionary-ru.json"), "utf8"));
    dictEntries = Object.keys(dict).length;
  } catch (_e) {}

  let dynamicRulesCount = 0;
  try {
    const dyn = require(path.resolve(resourcesDir, "dynamic-rules-ru.js"));
    if (Array.isArray(dyn.DYNAMIC_RULES)) {
      dynamicRulesCount =
        dyn.DYNAMIC_RULES.length +
        (Array.isArray(dyn.SWARM_DYNAMIC_RULES) ? dyn.SWARM_DYNAMIC_RULES.length : 0);
    }
  } catch (_e) {}

  const commitMeta = resolveSourceCommitMeta(path.dirname(pluginJsonPath));
  const versionStr = pkg.version || "6.8.0";
  let releaseHighlights = [];
  try {
    const readmePath = path.join(path.dirname(pluginJsonPath), "README.md");
    if (fs.existsSync(readmePath)) {
      const readmeText = fs.readFileSync(readmePath, "utf8");
      const headers = [`## What's New in v${versionStr}`, `## Что нового в v${versionStr}`];
      const header = headers.find((h) => readmeText.includes(h)) || headers[0];
      const hIdx = readmeText.indexOf(header);
      if (hIdx !== -1) {
        const rest = readmeText.slice(hIdx + header.length);
        const nextSec = rest.search(/\r?\n---\r?\n|\r?\n##\s+/);
        const section = (nextSec === -1 ? rest : rest.slice(0, nextSec)).trim();
        const stripMd = (s) => String(s || "")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .replace(/[`*_~]/g, "")
          .replace(/\s+/g, " ")
          .trim();
        for (const ln of section.split(/\r?\n/)) {
          const m = /^\s*[-*]\s+\*\*([^*]{2,120})\*\*(?:\s*(?:—|–|-|:)\s*(.+))?$/.exec(ln);
          if (!m || !m[1]) continue;
          const rt = stripMd(m[1]);
          if (!rt) continue;
          const title = rt.length > 76 ? `${rt.slice(0, 73).trimEnd()}…` : rt;
          let desc = "";
          if (m[2]) {
            const cl = stripMd(m[2]);
            const fsnt = cl.split(/(?<=[.!?])\s+/)[0] || cl;
            const base = fsnt.length >= 28 ? fsnt : cl;
            desc = base.length > 150 ? `${base.slice(0, 147).trimEnd()}…` : base;
          }
          releaseHighlights.push({ title, desc });
          if (releaseHighlights.length >= 6) break;
        }
      }
    }
  } catch (_e) {}

  return {
    name: pkg.name || "rudex",
    displayName: pkg.displayName || "Rudex",
    version: versionStr,
    dictEntries,
    dynamicRulesCount,
    commitSha: commitMeta.commitSha,
    commitShort: commitMeta.commitShort,
    commitDate: commitMeta.commitDate,
    releaseHighlights,
  };
}

/**
 * Assemble the sandboxed renderer preload bundle from Rudex resources.
 */
function buildPreloadSnippet(resourcesDir = RESOURCES_SRC_DIR, pluginMeta = readPluginMeta(resourcesDir)) {
  const dictPath = path.join(resourcesDir, "dictionary-ru.json");
  const dictRaw = fs.readFileSync(dictPath, "utf8");
  const dictParsed = JSON.parse(dictRaw);
  const dictJson = JSON.stringify(dictParsed);

  const loadStripped = (file) => {
    const full = path.join(resourcesDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing required Rudex preload resource: ${file} (expected at ${full})`);
    }
    return stripCjsPrologueEpilogue(fs.readFileSync(full, "utf8"));
  };

  const dynSrc = loadStripped("dynamic-rules-ru.js");
  const domSrc = loadStripped("dom-translator.js");
  const telSrc = loadStripped("telemetry-engine.js");
  const seasonalSrc = loadStripped("rudex-seasonal.js");
  const themeSrc = loadStripped("theme-engine.js");
  const stylesSrc = loadStripped("studio-styles.js");
  const v5CoreSrc = loadStripped("rudex-v5-core.js");
  const v5UiSrc = loadStripped("rudex-v5-ui.js");
  const annSrc = loadStripped("rudex-annotator.js");
  const optSrc = loadStripped("rudex-optimizer.js");
  const panelSrc = loadStripped("studio-panel.js");

  const snippet = [
    "// === RUDEX_I18N_START ===",
    `;(() => {`,
    `"use strict";`,
    `try {`,
    `const _ipc = (typeof electron_1 !== "undefined" && electron_1 && electron_1.ipcRenderer) || (typeof require === "function" ? require("electron").ipcRenderer : null);`,
    `const _webFrame = (typeof electron_1 !== "undefined" && electron_1 && electron_1.webFrame) || (typeof require === "function" ? require("electron").webFrame : null);`,
    `if (!_ipc || typeof document === "undefined") return;`,
    dynSrc,
    `const DICT = ${dictJson};`,
    domSrc,
    telSrc,
    `const STUDIO_META = ${JSON.stringify(pluginMeta)};`,
    seasonalSrc,
    themeSrc,
    stylesSrc,
    v5CoreSrc,
    v5UiSrc,
    annSrc,
    optSrc,
    panelSrc,
    `const _rawBootLocale = (() => { try { return _ipc.sendSync("agy-i18n:get-locale-sync"); } catch (_e) { return ""; } })();`,
    `if (_rawBootLocale === "__disabled__") return;`,
    `const _bootLocale = _rawBootLocale === "en" ? "en" : (_rawBootLocale === "ru" ? "ru" : (typeof navigator !== "undefined" && /^ru(?:[-_]|$)/i.test(String(navigator.language || "")) ? "ru" : "en"));`,
    `const _voiceBoot = (() => { try { return _ipc.sendSync("agy-studio:get-voice-boot-sync"); } catch (_e) { return null; } })();`,
    `const _bootState = (() => { try { return _ipc.sendSync("agy-studio:get-boot-state-sync"); } catch (_e) { return null; } })();`,
    `if (typeof bootMainWorldVoiceEarly === "function") { try { bootMainWorldVoiceEarly({ window: typeof window !== "undefined" ? window : globalThis, webFrame: _webFrame, ipcRenderer: _ipc, boot: _voiceBoot, locale: _bootLocale }); } catch (_e) {} }`,
    `if (typeof bootMainWorldNativeContextPatch === "function") { try { bootMainWorldNativeContextPatch({ window: typeof window !== "undefined" ? window : globalThis, document, webFrame: _webFrame, ipcRenderer: _ipc }); } catch (_e) {} }`,
    `const _translator = createDomTranslator({ document, window: typeof window !== "undefined" ? window : globalThis, dictionary: DICT, applyDynamicRules: typeof applyDynamicRules === "function" ? applyDynamicRules : () => null, initialLocale: _bootLocale, initialGreeting: _bootState && _bootState.greeting ? _bootState.greeting : null, initialCustomLabels: _bootState && Array.isArray(_bootState.customLabels) ? _bootState.customLabels : [] });`,
    `const _studioPanel = createStudioPanel({ document, window: typeof window !== "undefined" ? window : globalThis, ipcRenderer: _ipc, webFrame: _webFrame, translator: _translator, initialLocale: _bootLocale, initialBoot: _bootState, pluginMeta: STUDIO_META, buildStyles: typeof buildStudioStyles === "function" ? buildStudioStyles : null });`,
    `let _earlyThemeRanWithShell = false;`,
    `if (_bootState && typeof _studioPanel.bootEarlyTheme === "function") { try { _earlyThemeRanWithShell = Boolean(document.head && document.body); _studioPanel.bootEarlyTheme(); } catch (_e) { _earlyThemeRanWithShell = false; } }`,
    `_ipc.on("agy-i18n:locale-changed", (_event, nextLocale) => { try { _translator.setLocale(nextLocale); } catch (_e) {} try { _studioPanel.setLocale(nextLocale); } catch (_e) {} });`,
    `_ipc.on("agy-studio:toggle-panel", () => { try { _studioPanel.toggleOpen(); } catch (_e) {} });`,
    `_ipc.on("agy-studio:toggle-live-edit", () => { try { _studioPanel.toggleLiveEditPopover(); } catch (_e) {} });`,
    `_ipc.on("agy-studio:hotkey-action", (_event, payload) => { try { if (typeof _studioPanel.handleHotkeyAction === "function") _studioPanel.handleHotkeyAction(payload && payload.action); } catch (_e) {} });`,
    `_ipc.on("agy-studio:live-edits-changed", (_event, payload) => { try { _studioPanel.applyLiveEditsUpdate(payload); } catch (_e) {} });`,
    `_ipc.on("agy-studio:settings-changed", (_event, nextState) => { try { _studioPanel.applyRemoteState(nextState); } catch (_e) {} });`,
    `_ipc.on("agy-studio:quota-restored", (_event, payload) => { try { if (typeof _studioPanel.handleQuotaRestored === "function") _studioPanel.handleQuotaRestored(payload); } catch (_e) {} });`,
    `_ipc.on("agy-studio:notification-clicked", (_event, payload) => { try { if (typeof _studioPanel.handleNotificationClicked === "function") _studioPanel.handleNotificationClicked(payload); } catch (_e) {} });`,
    `_ipc.on("agy-studio:os-summon", (_event, payload) => { try { if (typeof _studioPanel.handleOsSummon === "function") _studioPanel.handleOsSummon(payload); } catch (_e) {} });`,
    `_ipc.on("agy-studio:update-status", (_event, payload) => { try { _studioPanel.applyUpdateStatus(payload); } catch (_e) {} });`,
    `_ipc.on("agy-studio:probe-idle", (_event, id) => { let idle = false; try { idle = _studioPanel.isIdleForUpdate() === true; } catch {} _ipc.invoke("agy-studio:report-idle", { id, idle }).catch(() => {}); });`,
    `_ipc.on("agy-studio:plugin-removed", () => { try { if (typeof _studioPanel.destroy === "function") _studioPanel.destroy(); } catch (_e) {} try { if (typeof _translator.setCustomLabels === "function") _translator.setCustomLabels([]); if (typeof _translator.setGreetingConfig === "function") _translator.setGreetingConfig({ enabled: false }); if (typeof _translator.setLocale === "function") _translator.setLocale("en"); if (typeof _translator.destroy === "function") _translator.destroy(); } catch (_e) {} try { if (_webFrame && typeof _webFrame.setZoomFactor === "function") _webFrame.setZoomFactor(1); } catch (_e) {} try { if (_webFrame && typeof _webFrame.executeJavaScript === "function") _webFrame.executeJavaScript("try{if(window.__RUDEX_VOICE_PATCH__){if(typeof window.__RUDEX_VOICE_PATCH__.disable==='function'){window.__RUDEX_VOICE_PATCH__.disable();}else{window.__RUDEX_VOICE_PATCH__.enabled=false;window.__RUDEX_VOICE_PATCH__.disabled=true;}}window.postMessage({__rudexVoice:'disable-all'},'*');}catch(_e){}").catch(() => {}); } catch (_e) {} });`,
    `const _bootRudex = () => { try { if (_bootState && !_earlyThemeRanWithShell && typeof _studioPanel.bootEarlyTheme === "function") { _earlyThemeRanWithShell = Boolean(document.head && document.body); _studioPanel.bootEarlyTheme(); } } catch (_e) {} try { _translator.init(); } catch (_e) {} try { _studioPanel.init(); } catch (_e) { globalThis.__RUDEX_PRELOAD_ERROR__ = String((_e && _e.message) || _e || "studio_init_error"); } };`,
    `if (document.readyState === "loading") { if (document.documentElement) { try { _translator.init(); } catch (_e) {} } document.addEventListener("DOMContentLoaded", _bootRudex, { once: true }); } else { _bootRudex(); }`,
    `} catch (err) { globalThis.__RUDEX_PRELOAD_ERROR__ = String((err && err.message) || err || "preload_error"); console.error("[Rudex] Preload initialization failed:", err); }`,
    `})();`,
    // Isolated fail-safe updater/recovery pill: zero coupling to studio-panel.js.
    // Dormant (0 DOM nodes) whenever Studio mounts normally; activates ONLY if Studio threw or failed to mount.
    `;(() => {`,
    `"use strict";`,
    `try {`,
    `const _ipc = (typeof electron_1 !== "undefined" && electron_1 && electron_1.ipcRenderer) || (typeof require === "function" ? require("electron").ipcRenderer : null);`,
    `if (!_ipc || typeof document === "undefined") return;`,
    `const _proto = typeof window !== "undefined" && window.location && typeof window.location.protocol === "string" ? window.location.protocol : "";`,
    `if (/^(data:|about:)$/i.test(_proto)) return;`,
    `let _disabled = false;`,
    `try { if (_ipc.sendSync("agy-i18n:get-locale-sync") === "__disabled__") _disabled = true; } catch (_e) {}`,
    `if (_disabled) return;`,
    `let _fsHost = null;`,
    `const _removeFs = () => { _disabled = true; try { if (_fsHost && _fsHost.parentNode) _fsHost.parentNode.removeChild(_fsHost); } catch (_e) {} _fsHost = null; };`,
    `_ipc.on("agy-studio:plugin-removed", _removeFs);`,
    `const _isRu = (() => { try { const l = _ipc.sendSync("agy-i18n:get-locale-sync"); if (l === "en") return false; if (l === "ru") return true; } catch (_e) {} try { return /^ru(?:[-_]|$)/i.test(String(navigator.language || "")); } catch (_e) { return false; } })();`,
    `const _mountFailsafe = () => {`,
    `  if (_disabled || _fsHost || globalThis.__RUDEX_STUDIO_MOUNTED__ || globalThis.__RUDEX_STUDIO_REMOVED__) return;`,
    `  const parent = document.body || document.documentElement;`,
    `  if (!parent || typeof document.createElement !== "function") return;`,
    `  const host = document.createElement("div");`,
    `  host.id = "rudex-failsafe-host";`,
    `  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483000;all:initial;";`,
    `  const root = typeof host.attachShadow === "function" ? host.attachShadow({ mode: "open" }) : host;`,
    `  const style = document.createElement("style");`,
    `  style.textContent = ".rx-fs{position:fixed;right:16px;bottom:16px;z-index:2147483000;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;background:#171a23;color:#eef1f7;border:1px solid rgba(217,119,87,.55);box-shadow:0 10px 28px rgba(0,0,0,.45);font:600 12px/1.35 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;}.rx-fs.has-upd{border-color:rgba(52,211,153,.65);}.rx-fs button{appearance:none;border:1px solid #30374a;background:#232838;color:#eef1f7;border-radius:8px;padding:5px 9px;font:600 11.5px/1.2 inherit;cursor:pointer;}.rx-fs button.pri{background:#d97757;border-color:#d97757;color:#111;}.rx-fs button.x{border:none;background:transparent;color:#9aa3b5;padding:2px 5px;font-size:14px;}";`,
    `  const box = document.createElement("div");`,
    `  box.className = "rx-fs";`,
    `  const lbl = document.createElement("span");`,
    `  lbl.textContent = _isRu ? "Rudex · Режим восстановления UI" : "Rudex · UI Recovery Mode";`,
    `  const btnUpd = document.createElement("button");`,
    `  btnUpd.className = "pri";`,
    `  btnUpd.style.display = "none";`,
    `  const btnRec = document.createElement("button");`,
    `  btnRec.textContent = _isRu ? "Центр обновлений" : "Update Center";`,
    `  btnRec.addEventListener("click", () => { try { _ipc.invoke("agy-studio:open-recovery-ui"); } catch (_e) {} });`,
    `  const btnX = document.createElement("button");`,
    `  btnX.className = "x";`,
    `  btnX.textContent = "\\u00d7";`,
    `  btnX.addEventListener("click", _removeFs);`,
    `  box.appendChild(lbl); box.appendChild(btnUpd); box.appendChild(btnRec); box.appendChild(btnX);`,
    `  root.appendChild(style); root.appendChild(box);`,
    `  parent.appendChild(host);`,
    `  _fsHost = host;`,
    `  try {`,
    `    Promise.resolve(_ipc.invoke("agy-studio:check-updates", { manual: false })).then((res) => {`,
    `      if (!_fsHost || !res || !res.available || !res.remote || !res.remote.version) return;`,
    `      const v = String(res.remote.version).replace(/^v/i, "");`,
    `      box.className = "rx-fs has-upd";`,
    `      lbl.textContent = _isRu ? ("Rudex · Доступна v" + v) : ("Rudex · v" + v + " available");`,
    `      btnUpd.textContent = _isRu ? "Обновить" : "Update";`,
    `      btnUpd.style.display = "";`,
    `      btnUpd.onclick = () => { btnUpd.disabled = true; btnUpd.textContent = _isRu ? "Обновление…" : "Updating…"; try { _ipc.invoke("agy-studio:install-update"); } catch (_e) {} };`,
    `    }).catch(() => {});`,
    `  } catch (_e) {}`,
    `};`,
    `const _scheduleFs = () => {`,
    `  if (typeof setTimeout !== "function") return;`,
    `  if (globalThis.__RUDEX_PRELOAD_ERROR__) { setTimeout(_mountFailsafe, 1200); return; }`,
    `  setTimeout(() => {`,
    `    if (_disabled || globalThis.__RUDEX_STUDIO_MOUNTED__ || globalThis.__RUDEX_STUDIO_REMOVED__) return;`,
    `    const txt = document.body ? String(document.body.textContent || "").trim() : "";`,
    `    if (globalThis.__RUDEX_PRELOAD_ERROR__ || txt.length > 80) _mountFailsafe();`,
    `  }, 15000);`,
    `};`,
    `if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", _scheduleFs, { once: true }); else _scheduleFs();`,
    `} catch (_fsErr) {}`,
    `})();`,
    "// === RUDEX_I18N_END ===",
  ].join("\n\n");

  // Validate syntax at build time
  new vm.Script(snippet, { filename: "rudex-preload-bundle.js" });
  return snippet;
}

function copyI18nDataFiles(distDir, resourcesDir = RESOURCES_SRC_DIR, scriptsDir = SCRIPTS_SRC_DIR) {
  const dataDir = path.join(distDir, "i18nData");
  fs.mkdirSync(dataDir, { recursive: true });
  const copyReq = (srcDir, name) => {
    const src = path.join(srcDir, name);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing required Rudex i18nData file: ${name} (expected at ${src})`);
    }
    fs.copyFileSync(src, path.join(dataDir, name));
  };
  copyReq(resourcesDir, "dictionary-ru.json");
  copyReq(resourcesDir, "dynamic-rules-ru.js");
  copyReq(scriptsDir, "zip-builder.js");
  copyReq(scriptsDir, "updater-core.js");
  copyReq(scriptsDir, "thinking-translator.js");
  copyReq(scriptsDir, "agy-workshop.js");
  copyReq(scriptsDir, "perf-cache-engine.js");
}

function hasSystemNode(platformArg) {
  const plat = platformArg || process.platform;
  try {
    if (plat === "linux") {
      if (process.platform === "linux") {
        for (const cand of ["/usr/bin/node", "/bin/node"]) {
          if (!fs.existsSync(cand)) continue;
          try {
            const vr = spawnSync(cand, ["-v"], { encoding: "utf8", timeout: 1500 });
            const vm = vr && vr.status === 0 && vr.stdout ? String(vr.stdout).trim().match(/^v?(\d+)/) : null;
            if (vm && parseInt(vm[1], 10) >= 18) return true;
          } catch (_ve) {}
        }
        return false;
      }
    }
    const cmd = process.platform === "win32" ? "where.exe" : "which";
    const res = spawnSync(cmd, ["node"], { stdio: "ignore", timeout: 3000, windowsHide: true });
    return res.status === 0;
  } catch (_e) {
    return false;
  }
}

function isCurrentNodeMajorAtLeast(minMajor) {
  try {
    const raw = process.versions && typeof process.versions.node === "string" ? process.versions.node : "";
    const maj = parseInt(raw.split(".")[0], 10);
    return Number.isFinite(maj) && maj >= minMajor;
  } catch (_e) {
    return false;
  }
}

const RETRYABLE_FS_CODES = new Set(["EPERM", "EBUSY", "EACCES", "ENOTEMPTY"]);

function sleepSync(ms) {
  const delay = Math.max(10, Math.min(2000, Math.round(Number(ms) || 50)));
  try {
    const buf = new Int32Array(new SharedArrayBuffer(4));
    Atomics.wait(buf, 0, 0, delay);
    return;
  } catch (_e) {}
  const end = Date.now() + delay;
  while (Date.now() < end) {}
}

function ensureDirSafe(dirPath) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      if (fs.existsSync(dirPath)) {
        const st = fs.statSync(dirPath);
        if (st.isDirectory()) return;
      }
    } catch (_e) {}
    try {
      fs.mkdirSync(dirPath, { recursive: true });
      return;
    } catch (err) {
      if (err && err.code === "EEXIST") {
        try {
          if (fs.statSync(dirPath).isDirectory()) return;
        } catch (_e2) {}
      }
      if (!err || !RETRYABLE_FS_CODES.has(err.code) || attempt === 7) {
        if (err && RETRYABLE_FS_CODES.has(err.code) && process.platform === "win32") {
          err.message =
            `${err.message} (Windows NTFS lock / DELETE_PENDING on "${dirPath}". ` +
            `Close Antigravity and any Explorer or terminal windows opened inside plugins\\rudex, then re-run the installer.)`;
        } else if (err && (err.code === "EACCES" || err.code === "EROFS") && process.platform !== "win32") {
          err.message =
            `${err.message} (Insufficient permissions or read-only filesystem on "${dirPath}". ` +
            `Run install.sh with sudo support or extract AppImage and set ANTIGRAVITY_RESOURCES_DIR.)`;
        }
        throw err;
      }
      sleepSync(120 * (attempt + 1));
    }
  }
}

function copyFileSafe(srcPath, destPath) {
  ensureDirSafe(path.dirname(destPath));
  let lastErr = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      fs.copyFileSync(srcPath, destPath);
      return;
    } catch (err) {
      lastErr = err;
      if (!err || !RETRYABLE_FS_CODES.has(err.code)) throw err;
      try {
        if (fs.existsSync(destPath)) {
          let origMode = null;
          let changedMode = false;
          try {
            const st = fs.statSync(destPath);
            origMode = st.mode & 0o777;
            const writableMode = (origMode | 0o200) & 0o777;
            if (writableMode !== origMode) {
              fs.chmodSync(destPath, writableMode);
              changedMode = true;
            }
          } catch (_c) {
            try {
              fs.chmodSync(destPath, 0o644);
              changedMode = true;
            } catch (_c2) {}
          }
          try {
            const srcBuf = fs.readFileSync(srcPath);
            try {
              const dstBuf = fs.readFileSync(destPath);
              if (Buffer.compare(srcBuf, dstBuf) === 0) return;
            } catch (_r) {}
            fs.writeFileSync(destPath, srcBuf);
            return;
          } finally {
            if (changedMode && origMode !== null) {
              try { fs.chmodSync(destPath, origMode); } catch (_rc) {}
            }
          }
        }
      } catch (_w) {
        // On Windows NTFS, a running .exe (e.g. active rudex-pc.exe MCP daemon) cannot be overwritten,
        // whereas renaming the running .exe out of the way and writing the new binary succeeds immediately!
        if (process.platform === "win32" && /\.exe$|\.dll$/i.test(destPath)) {
          try {
            const oldBin = `${destPath}.old-${process.pid}-${Date.now()}`;
            fs.renameSync(destPath, oldBin);
            fs.copyFileSync(srcPath, destPath);
            try { fs.unlinkSync(oldBin); } catch (_u) {}
            return;
          } catch (_rn) {}
        }
      }
      if (attempt < 5) sleepSync(100 * (attempt + 1));
    }
  }
  throw lastErr;
}

function copyDirRecursiveSync(src, dest, opts = {}) {
  const filterPlugin = Boolean(opts && opts.filterPlugin);
  ensureDirSafe(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    if (filterPlugin && shouldSkipPluginSyncEntry(srcPath, entry.name, entry.isDirectory())) {
      continue;
    }
    const destPath = path.join(dest, entry.name);
    // Refresh the instructions in place without exposing any disabled Rudex skill.
    const disabledSet = opts.disabledSkills instanceof Set ? opts.disabledSkills : null;
    const isDisabledSkill = (opts.disabledSkill && destPath === opts.disabledSkill) || (disabledSet && disabledSet.has(destPath));
    if (isDisabledSkill && entry.isFile()) {
      copyFileSafe(srcPath, destPath + ".disabled");
      continue;
    }
    if (entry.isDirectory()) {
      copyDirRecursiveSync(srcPath, destPath, opts);
    } else if (entry.isSymbolicLink()) {
      try {
        const link = fs.readlinkSync(srcPath);
        if (fs.existsSync(destPath)) fs.rmSync(destPath, { force: true });
        fs.symlinkSync(link, destPath);
      } catch (_e) {
        copyFileSafe(srcPath, destPath);
      }
    } else {
      copyFileSafe(srcPath, destPath);
    }
  }
}

function pruneObsoleteEntries(destDir, srcDir, opts = {}) {
  const filterPlugin = Boolean(opts && opts.filterPlugin);
  try {
    if (!fs.existsSync(destDir)) return;
    const entries = fs.readdirSync(destDir, { withFileTypes: true });
    for (let i = 0; i < entries.length; i += 1) {
      const ent = entries[i];
      const destChild = path.join(destDir, ent.name);
      const disabledSet = opts.disabledSkills instanceof Set ? opts.disabledSkills : null;
      if ((opts.disabledSkill && destChild === opts.disabledSkill + ".disabled") || (disabledSet && disabledSet.has(destChild.replace(/\.disabled$/i, "")) && /\.disabled$/i.test(destChild))) continue;
      const srcChild = srcDir ? path.join(srcDir, ent.name) : "";
      const skipped = filterPlugin && srcChild && shouldSkipPluginSyncEntry(srcChild, ent.name, ent.isDirectory());
      if (ent.isDirectory()) {
        if (!srcChild || skipped || !fs.existsSync(srcChild)) {
          try { fs.rmSync(destChild, { recursive: true, force: true }); } catch (_e) {}
        } else {
          pruneObsoleteEntries(destChild, srcChild, opts);
        }
      } else if (!srcChild || skipped || !fs.existsSync(srcChild)) {
        try { fs.unlinkSync(destChild); } catch (_e) {}
      }
    }
  } catch (_e) {}
}

function verifyJsFilesSyntax(files, opts = {}) {
  const seen = new Set();
  const verifiedPreloadSnippet = opts && typeof opts.verifiedPreloadSnippet === "string" ? opts.verifiedPreloadSnippet : "";
  for (const file of files) {
    if (!file) continue;
    const key = path.resolve(file);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!fs.existsSync(file)) throw new Error(`Missing output file for syntax check: ${file}`);
    let code = fs.readFileSync(file, "utf8");
    if (verifiedPreloadSnippet && path.basename(file) === "preload.js") {
      const idx = code.indexOf(verifiedPreloadSnippet);
      if (idx !== -1) {
        code = code.slice(0, idx) + "/* RUDEX_VERIFIED_SNIPPET */" + code.slice(idx + verifiedPreloadSnippet.length);
      }
    }
    const clean = code.replace(/^\uFEFF/, "").replace(/^#!.*\r?\n/, "");
    // Match Node/Electron CommonJS wrapSafe semantics so duplicate top-level let/const declarations are caught reliably
    const wrapped = `(function (exports, require, module, __filename, __dirname) {\n${clean}\n});`;
    new vm.Script(wrapped, { filename: path.basename(file) });
  }
}

/**
 * Build workspace-independent absolute hook command for `~/.gemini/config/plugins/rudex/hooks.json`.
 * Ensures hooks resolve `rudex-hook.js` reliably from ANY workspace `cwd` (e.g. any external project directory) across Windows, macOS & Linux.
 */
function appendPreToolUseEventArg(commandStr) {
  const cmd = String(commandStr || "").trim();
  if (!cmd || /--event=PreToolUse\b/i.test(cmd)) return cmd;
  if (/^\s*node\s+-e\s/i.test(cmd)) return `${cmd} -- --event=PreToolUse`;
  return `${cmd} --event=PreToolUse`;
}

function sanitizeMatcherToolToken(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length > 64) return "";
  if (/^[a-zA-Z0-9_-]+$/.test(s)) return s;
  if (/^[a-zA-Z0-9_-]+\.\*$/.test(s)) return s;
  return "";
}

function resolveDeployedHookCommand(targetDir, opts = {}) {
  const platform = (opts && opts.platform) || process.platform;
  const useHookRunner =
    opts && typeof opts.useHookRunner === "boolean"
      ? opts.useHookRunner
      : platform === "darwin" || !hasSystemNode(platform);
  const scriptsDir = path.join(targetDir, "skills", "rudex", "scripts");
  if (platform === "win32") {
    const winRoot = String(targetDir).replace(/\//g, "\\");
    const winScripts = String(scriptsDir).replace(/\//g, "\\");
    const hasCmdMeta = /[&|<>^"%!;,=()']/.test(winRoot);
    const hasSpace = /\s/.test(winRoot);
    if (useHookRunner) {
      if (!hasSpace && !hasCmdMeta) {
        return `call ${winScripts}\\hook-runner.cmd`;
      }
      if (!hasCmdMeta) {
        // Quote-free `cd /d` handles spaces under BOTH Go/libuv EscapeArg (`cmd /c <arg>`) and verbatim `cmd /d /s /c`!
        return `cd /d ${winRoot} && call skills\\rudex\\scripts\\hook-runner.cmd`;
      }
      if (/[\r\n"]/.test(winScripts)) {
        throw new Error("Unsafe character (quote or newline) in Windows hook path");
      }
      return `call "${winScripts}\\hook-runner.cmd"`;
    }
    if (!hasSpace && !hasCmdMeta) {
      return `node ${winScripts}\\rudex-hook.js`;
    }
    if (!hasCmdMeta) {
      return `cd /d ${winRoot} && node skills\\rudex\\scripts\\rudex-hook.js`;
    }
    const hookB64 = Buffer.from(`${winScripts}\\rudex-hook.js`, "utf8").toString("base64");
    return `node -e require(Buffer.from('${hookB64}','base64').toString())/*rudex-hook.js*/`;
  }
  const posixJoin = (...segs) => segs.join("/").replace(/\\/g, "/").replace(/\/+/g, "/");
  const posixScriptsDir = posixJoin(String(targetDir).replace(/\\/g, "/"), "skills", "rudex", "scripts");
  if (useHookRunner) {
    return `sh ${posixShellQuote(posixJoin(posixScriptsDir, "hook-runner.sh"))}`;
  }
  return `node ${posixShellQuote(posixJoin(posixScriptsDir, "rudex-hook.js"))}`;
}

const INSTALL_PRE_TOOL_USE_WITH_SHELL_MATCHER = "search_web|read_url_content|web_search|read_file|view_file|view_file_outline|view_code_item|grep_search|find_by_name|list_dir|list_resources|read_resource|invoke_subagent|send_message|swarm|post_message|read_board|swarm_wait|browser_.*|call_mcp_tool|run_command|write_file|edit_file|delete_file|move_file|notebook_edit|send_command_input|command_status|replace_file_content|multi_replace_file_content|write_to_file|schedule|manage_task|run_workflow|ask_question|mcp_.*";
const INSTALL_PRE_TOOL_USE_LIVE_EDIT_BLOCKING_TOKENS = ["swarm_wait", "invoke_subagent", "swarm", "run_workflow"];
const INSTALL_PRE_TOOL_USE_READONLY_TOKENS = [
  "write_file",
  "edit_file",
  "delete_file",
  "move_file",
  "notebook_edit",
  "run_command",
  "send_command_input",
  "run_workflow",
  "call_mcp_tool",
  "replace_file_content",
  "multi_replace_file_content",
  "write_to_file",
  "schedule",
  "manage_task",
  "post_message",
  "swarm",
  "mcp_.*",
];
const INSTALL_PRE_TOOL_USE_CAUTIOUS_TOKENS = ["run_command", "send_command_input", "delete_file", "move_file", "call_mcp_tool", "mcp_.*"];
const INSTALL_PRE_TOOL_USE_WEB_SEARCH_OFF_TOKENS = ["search_web", "read_url_content", "web_search"];
const INSTALL_PRE_TOOL_USE_BROWSER_OFF_TOKENS = ["invoke_subagent", "browser_.*", "call_mcp_tool", "mcp_.*"];
const INSTALL_PRE_TOOL_USE_SUBAGENTS_OFF_TOKENS = ["invoke_subagent", "swarm", "run_workflow", "call_mcp_tool", "mcp_rudex[-_]codex_.*"];
const INSTALL_PRE_TOOL_USE_MCP_POLICY_TOKENS = ["call_mcp_tool", "mcp_.*"];

/**
 * Build minimal union PreToolUse matcher from active runtime gates (kept aligned with i18n-main.js).
 * Excludes pure UI cosmetics (update_focus, update_steps).
 */
function buildDynamicPreToolUseMatcher(gates) {
  if (!gates || typeof gates !== "object") return "";
  const tokens = [];
  const seen = new Set();
  const add = (tok) => {
    if (tok && !seen.has(tok)) {
      seen.add(tok);
      tokens.push(tok);
    }
  };
  const addAll = (list) => {
    for (let i = 0; i < list.length; i += 1) add(list[i]);
  };
  if (gates.urgentLiveEdit) {
    addAll(INSTALL_PRE_TOOL_USE_WITH_SHELL_MATCHER.split("|"));
  } else {
    if (gates.liveEditBlocking) addAll(INSTALL_PRE_TOOL_USE_LIVE_EDIT_BLOCKING_TOKENS);
    if (gates.readonly) addAll(INSTALL_PRE_TOOL_USE_READONLY_TOKENS);
    if (gates.cautious) addAll(INSTALL_PRE_TOOL_USE_CAUTIOUS_TOKENS);
    if (gates.webSearchOff) addAll(INSTALL_PRE_TOOL_USE_WEB_SEARCH_OFF_TOKENS);
    if (gates.browserOff) addAll(INSTALL_PRE_TOOL_USE_BROWSER_OFF_TOKENS);
    if (gates.subagentsOff) addAll(INSTALL_PRE_TOOL_USE_SUBAGENTS_OFF_TOKENS);
    if (gates.mcpPolicy) addAll(INSTALL_PRE_TOOL_USE_MCP_POLICY_TOKENS);
    if (gates.webSearchFreshness) addAll(["search_web", "web_search"]);
  }
  if (Array.isArray(gates.disabledTools)) {
    for (let i = 0; i < gates.disabledTools.length; i += 1) {
      const raw = String(gates.disabledTools[i] || "").trim();
      if (!raw) continue;
      if (/^mcp:/i.test(raw)) {
        addAll(INSTALL_PRE_TOOL_USE_MCP_POLICY_TOKENS);
        continue;
      }
      if (raw === "browser") {
        addAll(INSTALL_PRE_TOOL_USE_BROWSER_OFF_TOKENS);
        continue;
      }
      const tok = sanitizeMatcherToolToken(raw);
      if (tok) add(tok);
    }
  }
  return tokens.join("|");
}

/**
 * Build cross-platform `mcp_config.json` payload for Rudex MCP servers
 * (`rudex_pc` for PC Control, `rudex_ssh` for Multi-VPS SSH Fleet, and `rudex_phone` for ADB Phone Control).
 */
function buildPluginMcpConfig(targetDir, opts = {}) {
  const platform = (opts && opts.platform) || process.platform;
  const skipExists = Boolean(opts && opts.skipExistsCheck);
  const pcEnabled = opts && typeof opts.pcEnabled === "boolean" ? opts.pcEnabled : true;
  const sshEnabled = Boolean(opts && opts.sshEnabled === true);
  // Default enabled when rudex-phone.js exists on disk; when skipExistsCheck:true and omitted, stay off for legacy unit tests.
  const phoneEnabled = opts && typeof opts.phoneEnabled === "boolean" ? opts.phoneEnabled : !skipExists;
  const codexEnabled = opts.codexEnabled === true;
  if (!pcEnabled && !sshEnabled && !phoneEnabled && !codexEnabled) return null;
  const posixJoin = (...segs) => segs.join("/").replace(/\\/g, "/").replace(/\/+/g, "/");
  const servers = {};

  if (pcEnabled) {
    if (platform === "win32") {
      const pcBinPath = path.join(targetDir, "skills", "rudex", "pc-engine", "bin", "rudex-pc.exe").replace(/\//g, "\\");
      if (skipExists || fs.existsSync(pcBinPath)) {
        servers.pc = { command: pcBinPath, args: ["--mcp"] };
      }
    } else {
      const pcEnginePosix = posixJoin(String(targetDir).replace(/\\/g, "/"), "skills", "rudex", "pc-engine");
      const pcUnixRunnerPath = posixJoin(pcEnginePosix, "pc-runner.sh");
      const pcUnixJsPath = posixJoin(pcEnginePosix, "rudex-pc-unix.js");
      const runnerFsPath = path.join(targetDir, "skills", "rudex", "pc-engine", "pc-runner.sh");
      const jsFsPath = path.join(targetDir, "skills", "rudex", "pc-engine", "rudex-pc-unix.js");
      if ((skipExists || fs.existsSync(runnerFsPath)) && (skipExists || fs.existsSync(jsFsPath))) {
        servers.pc = { command: "/bin/sh", args: [pcUnixRunnerPath, "--mcp"] };
      } else if (skipExists || fs.existsSync(jsFsPath)) {
        servers.pc = { command: "node", args: [pcUnixJsPath, "--mcp"] };
      }
    }
  }

  let cachedWinMcpNode = undefined;
  const getWinMcpNode = () => {
    if (cachedWinMcpNode !== undefined) return cachedWinMcpNode;
    cachedWinMcpNode = "";
    if (!skipExists && process.platform === "win32") {
      const env = process.env;
      const userProfile = env.USERPROFILE || env.HOME || "";
      const localApp = env.LOCALAPPDATA || "";
      const cands = [
        process.execPath && /node\.exe$/i.test(process.execPath) && isCurrentNodeMajorAtLeast(18) ? process.execPath : "",
        env.NVM_SYMLINK ? path.join(env.NVM_SYMLINK, "node.exe") : "",
        env.VOLTA_HOME ? path.join(env.VOLTA_HOME, "bin", "node.exe") : "",
        env.ProgramFiles ? path.join(env.ProgramFiles, "nodejs", "node.exe") : "",
        localApp ? path.join(localApp, "Programs", "nodejs", "node.exe") : "",
        localApp ? path.join(localApp, "Volta", "bin", "node.exe") : "",
        userProfile ? path.join(userProfile, ".volta", "bin", "node.exe") : "",
        userProfile ? path.join(userProfile, "scoop", "apps", "nodejs", "current", "node.exe") : "",
        userProfile ? path.join(userProfile, "scoop", "apps", "nodejs-lts", "current", "node.exe") : "",
        userProfile ? path.join(userProfile, "scoop", "shims", "node.exe") : "",
      ];
      for (const c of cands) {
        if (!c || !fs.existsSync(c)) continue;
        if (c === process.execPath) {
          cachedWinMcpNode = c;
          break;
        }
        try {
          const r = spawnSync(c, ["-v"], { encoding: "utf8", timeout: 1500, windowsHide: true });
          const m = r && r.status === 0 && r.stdout ? String(r.stdout).trim().match(/^v?(\d+)/) : null;
          if (m && parseInt(m[1], 10) >= 18) {
            cachedWinMcpNode = c;
            break;
          }
        } catch (_e) {}
      }
    }
    return cachedWinMcpNode;
  };

  if (sshEnabled) {
    if (platform === "win32") {
      const sshJsWin = path.join(targetDir, "skills", "rudex", "ssh-engine", "rudex-ssh.js").replace(/\//g, "\\");
      const sshCmdWin = path.join(targetDir, "skills", "rudex", "ssh-engine", "ssh-runner.cmd").replace(/\//g, "\\");
      if (skipExists || fs.existsSync(sshJsWin)) {
        const winNode = getWinMcpNode();
        if (winNode) {
          servers.ssh = { command: winNode.replace(/\//g, "\\"), args: [sshJsWin, "--mcp"] };
        } else if (skipExists || fs.existsSync(sshCmdWin)) {
          servers.ssh = { command: sshCmdWin, args: ["--mcp"] };
        } else {
          servers.ssh = { command: "node", args: [sshJsWin, "--mcp"] };
        }
      }
    } else {
      const sshEnginePosix = posixJoin(String(targetDir).replace(/\\/g, "/"), "skills", "rudex", "ssh-engine");
      const sshRunnerPosix = posixJoin(sshEnginePosix, "ssh-runner.sh");
      const sshJsPosix = posixJoin(sshEnginePosix, "rudex-ssh.js");
      const sshRunnerFs = path.join(targetDir, "skills", "rudex", "ssh-engine", "ssh-runner.sh");
      const sshJsFs = path.join(targetDir, "skills", "rudex", "ssh-engine", "rudex-ssh.js");
      if ((skipExists || fs.existsSync(sshRunnerFs)) && (skipExists || fs.existsSync(sshJsFs))) {
        servers.ssh = { command: "/bin/sh", args: [sshRunnerPosix, "--mcp"] };
      } else if (skipExists || fs.existsSync(sshJsFs)) {
        servers.ssh = { command: "node", args: [sshJsPosix, "--mcp"] };
      }
    }
  }

  if (phoneEnabled) {
    if (platform === "win32") {
      const phoneJsWin = path.join(targetDir, "skills", "rudex", "phone-engine", "rudex-phone.js").replace(/\//g, "\\");
      const phoneCmdWin = path.join(targetDir, "skills", "rudex", "phone-engine", "phone-runner.cmd").replace(/\//g, "\\");
      if (skipExists || fs.existsSync(phoneJsWin)) {
        const winNode = getWinMcpNode();
        if (winNode) {
          servers.phone = { command: winNode.replace(/\//g, "\\"), args: [phoneJsWin, "--mcp"] };
        } else if (skipExists || fs.existsSync(phoneCmdWin)) {
          servers.phone = { command: phoneCmdWin, args: ["--mcp"] };
        } else {
          servers.phone = { command: "node", args: [phoneJsWin, "--mcp"] };
        }
      }
    } else {
      const phoneEnginePosix = posixJoin(String(targetDir).replace(/\\/g, "/"), "skills", "rudex", "phone-engine");
      const phoneRunnerPosix = posixJoin(phoneEnginePosix, "phone-runner.sh");
      const phoneJsPosix = posixJoin(phoneEnginePosix, "rudex-phone.js");
      const phoneRunnerFs = path.join(targetDir, "skills", "rudex", "phone-engine", "phone-runner.sh");
      const phoneJsFs = path.join(targetDir, "skills", "rudex", "phone-engine", "rudex-phone.js");
      if ((skipExists || fs.existsSync(phoneRunnerFs)) && (skipExists || fs.existsSync(phoneJsFs))) {
        servers.phone = { command: "/bin/sh", args: [phoneRunnerPosix, "--mcp"] };
      } else if (skipExists || fs.existsSync(phoneJsFs)) {
        servers.phone = { command: "node", args: [phoneJsPosix, "--mcp"] };
      }
    }
  }

  let cachedPosixMcpNode = undefined;
  const getPosixMcpNode = () => {
    if (cachedPosixMcpNode !== undefined) return cachedPosixMcpNode;
    cachedPosixMcpNode = "";
    if (!skipExists && process.platform !== "win32") {
      const env = process.env;
      const home = env.HOME || os.homedir();
      const cands = [
        process.execPath && /(?:^|\/)node$/i.test(process.execPath) && !(process.versions && process.versions.electron) && isCurrentNodeMajorAtLeast(18) ? process.execPath : "",
        "/opt/homebrew/bin/node",
        "/usr/local/bin/node",
        "/opt/local/bin/node",
        "/home/linuxbrew/.linuxbrew/bin/node",
        "/usr/bin/node",
        env.VOLTA_HOME ? path.join(env.VOLTA_HOME, "bin", "node") : "",
        path.join(home, ".volta", "bin", "node"),
        path.join(home, ".local", "share", "mise", "shims", "node"),
        path.join(home, ".mise", "shims", "node"),
        path.join(env.ASDF_DATA_DIR || path.join(home, ".asdf"), "shims", "node"),
        path.join(home, ".local", "share", "fnm", "aliases", "default", "bin", "node"),
        path.join(home, "Library", "Application Support", "fnm", "aliases", "default", "bin", "node"),
        path.join(home, ".fnm", "aliases", "default", "bin", "node"),
        path.join(home, ".local", "bin", "node"),
      ];
      try {
        const nvmDir = path.join(env.NVM_DIR || path.join(home, ".nvm"), "versions", "node");
        if (fs.existsSync(nvmDir)) {
          const vers = fs.readdirSync(nvmDir)
            .map((d) => ({ d, m: /^v?(\d+)\.(\d+)\.(\d+)/.exec(d) }))
            .filter((x) => x.m && parseInt(x.m[1], 10) >= 18)
            .sort((a, b) => (parseInt(b.m[1], 10) - parseInt(a.m[1], 10)) || (parseInt(b.m[2], 10) - parseInt(a.m[2], 10)) || (parseInt(b.m[3], 10) - parseInt(a.m[3], 10)));
          for (const v of vers) cands.push(path.join(nvmDir, v.d, "bin", "node"));
        }
      } catch (_nvmErr) {}
      for (const c of cands) {
        if (!c) continue;
        try {
          fs.accessSync(c, fs.constants.X_OK);
          if (c === process.execPath) {
            cachedPosixMcpNode = c;
            break;
          }
          const r = spawnSync(c, ["-v"], { encoding: "utf8", timeout: 1500 });
          const m = r && r.status === 0 && r.stdout ? String(r.stdout).trim().match(/^v?(\d+)/) : null;
          if (m && parseInt(m[1], 10) >= 18) {
            cachedPosixMcpNode = c;
            break;
          }
        } catch (_e) {}
      }
    }
    return cachedPosixMcpNode;
  };

  if (codexEnabled && opts.settingsPath) {
    const entryFs = path.join(targetDir, "skills", "rudex-codex", "scripts", "bridge.js");
    const entry = platform === "win32"
      ? entryFs.replace(/\//g, "\\")
      : posixJoin(String(targetDir).replace(/\\/g, "/"), "skills", "rudex-codex", "scripts", "bridge.js");
    const settingsArg = platform === "win32"
      ? String(opts.settingsPath).replace(/\//g, "\\")
      : String(opts.settingsPath).replace(/\\/g, "/");
    if (skipExists || fs.existsSync(entryFs)) {
      servers.codex = {
        command: platform === "win32" ? (getWinMcpNode() || "node") : (getPosixMcpNode() || "node"),
        args: [entry, "mcp", settingsArg],
      };
    }
  }
  return Object.keys(servers).length > 0 ? { mcpServers: servers } : null;
}

/**
 * Sync `product.json` file checksums when patching an Antigravity / Code-OSS build that carries integrity hashes,
 * preventing "[Warning] Corrupt installation" console banners while remaining a fast no-op when `product.json` is absent.
 */
function syncProductJsonChecksums(appRootDir) {
  if (!appRootDir || !fs.existsSync(appRootDir)) return 0;
  const resolvedRoot = path.resolve(appRootDir);
  const candidates = [
    path.join(resolvedRoot, "product.json"),
    path.join(resolvedRoot, "resources", "app", "product.json"),
  ];
  let updatedCount = 0;
  for (const prodPath of candidates) {
    if (!fs.existsSync(prodPath)) continue;
    let rawText = "";
    let prodObj = null;
    try {
      rawText = fs.readFileSync(prodPath, "utf8");
      prodObj = JSON.parse(rawText);
    } catch (_e) {
      continue;
    }
    if (!prodObj || typeof prodObj !== "object" || !prodObj.checksums || typeof prodObj.checksums !== "object") {
      continue;
    }
    const prodDir = path.dirname(prodPath);
    let dirty = false;
    for (const [relKey, oldDigest] of Object.entries(prodObj.checksums)) {
      if (!relKey || typeof oldDigest !== "string" || !oldDigest) continue;
      const cleanRel = String(relKey).replace(/^\/+/, "");
      const targetCandidates = [
        path.resolve(prodDir, cleanRel),
        path.resolve(prodDir, "out", cleanRel),
        path.resolve(prodDir, "dist", cleanRel),
      ];
      let targetFile = "";
      for (const cand of targetCandidates) {
        if ((cand === resolvedRoot || cand.startsWith(resolvedRoot + path.sep)) && fs.existsSync(cand)) {
          try {
            if (fs.statSync(cand).isFile()) {
              targetFile = cand;
              break;
            }
          } catch (_stErr) {}
        }
      }
      if (!targetFile) continue;
      try {
        const hashBuf = crypto.createHash("sha256").update(fs.readFileSync(targetFile)).digest();
        let nextDigest = "";
        if (/^[0-9a-f]{64}$/i.test(oldDigest)) {
          nextDigest = hashBuf.toString("hex");
          if (oldDigest === oldDigest.toUpperCase()) nextDigest = nextDigest.toUpperCase();
        } else if (oldDigest.endsWith("=")) {
          nextDigest = hashBuf.toString("base64");
        } else {
          nextDigest = hashBuf.toString("base64").replace(/=+$/, "");
        }
        if (nextDigest && nextDigest !== oldDigest) {
          prodObj.checksums[relKey] = nextDigest;
          dirty = true;
          updatedCount += 1;
        }
      } catch (_hErr) {}
    }
    if (dirty) {
      const indentMatch = /^\{\r?\n(\s+)"/.exec(rawText);
      const indent = indentMatch ? indentMatch[1] : "\t";
      fs.writeFileSync(prodPath, JSON.stringify(prodObj, null, indent) + "\n", "utf8");
    }
  }
  return updatedCount;
}

/**
 * Sync Rudex plugin files to ~/.gemini/config/plugins/rudex and migrate/remove legacy antigravity-ru plugin.
 * Copies in-place without deleting target directories first to avoid Windows 10 NTFS DELETE_PENDING (EPERM) locks.
 */
function syncPluginToGlobalConfig(repoRoot = PLUGIN_ROOT, syncOpts = {}) {
  const effPlatform = (syncOpts && syncOpts.platform) || process.platform;
  const envAgyCfgDir = typeof process.env.RUDEX_AGY_CONFIG_DIR === "string" ? process.env.RUDEX_AGY_CONFIG_DIR.trim() : "";
  const pluginsBase = (syncOpts && syncOpts.pluginsBase)
    ? path.resolve(syncOpts.pluginsBase)
    : (envAgyCfgDir ? path.join(path.resolve(envAgyCfgDir), "plugins") : path.join(os.homedir(), ".gemini", "config", "plugins"));
  const effUserDataDir = (syncOpts && syncOpts.userDataDir)
    ? path.resolve(syncOpts.userDataDir)
    : getUserDataDir();
  const targetDir = path.join(pluginsBase, "rudex");
  const legacyDir = path.join(pluginsBase, "antigravity-ru");
  const resolvedRepo = path.resolve(repoRoot);
  const resolvedTarget = path.resolve(targetDir);
  const isSameDir = (effPlatform === "win32" || effPlatform === "darwin")
    ? resolvedRepo.toLowerCase() === resolvedTarget.toLowerCase()
    : resolvedRepo === resolvedTarget;

  if (!isSameDir) {
    const targetRulePath = path.join(targetDir, "rules", "AGENTS.md");
    const legacyRulePath = path.join(legacyDir, "rules", "AGENTS.md");
    let preservedRuleContent = null;
    if (fs.existsSync(targetRulePath)) {
      preservedRuleContent = fs.readFileSync(targetRulePath, "utf8");
    } else if (fs.existsSync(legacyRulePath)) {
      preservedRuleContent = fs.readFileSync(legacyRulePath, "utf8");
    }

    ensureDirSafe(targetDir);

    copyFileSafe(path.join(repoRoot, "plugin.json"), path.join(targetDir, "plugin.json"));
    for (const docFile of ["README.md", "LICENSE", "uninstall.sh"]) {
      const docSrc = path.join(repoRoot, docFile);
      if (fs.existsSync(docSrc)) {
        copyFileSafe(docSrc, path.join(targetDir, docFile));
      }
    }

    const assetsSrc = path.join(repoRoot, "assets");
    if (fs.existsSync(assetsSrc)) {
      const assetsDest = path.join(targetDir, "assets");
      copyDirRecursiveSync(assetsSrc, assetsDest, { filterPlugin: true });
      pruneObsoleteEntries(assetsDest, assetsSrc, { filterPlugin: true });
    }

    const agentsSrc = path.join(repoRoot, "agents");
    const agentsDest = path.join(targetDir, "agents");
    if (fs.existsSync(agentsSrc)) {
      copyDirRecursiveSync(agentsSrc, agentsDest, { filterPlugin: true });
      pruneObsoleteEntries(agentsDest, agentsSrc, { filterPlugin: true });
    } else if (fs.existsSync(agentsDest)) {
      // Remove obsolete subagents (e.g. legacy rudex-pc-pilot.md) so Antigravity never advertises removed subagents
      try { fs.rmSync(agentsDest, { recursive: true, force: true }); } catch (_e) {}
    }

    const skillsSrcDir = path.join(repoRoot, "skills");
    const targetSkillsDir = path.join(targetDir, "skills");
    const disabledSkills = new Set();
    for (const skName of ["rudex", "rudex-pc", "rudex-ssh", "rudex-phone", "rudex-codex", "rudex-edit"]) {
      const sk = path.join(targetSkillsDir, skName, "SKILL.md");
      if (!fs.existsSync(sk) && fs.existsSync(sk + ".disabled")) {
        if (!fs.lstatSync(sk + ".disabled").isFile()) throw new Error(`Invalid disabled skill file: ${skName}`);
        disabledSkills.add(sk);
      }
    }
    const syncSkills = { filterPlugin: true, disabledSkills };
    copyDirRecursiveSync(skillsSrcDir, targetSkillsDir, syncSkills);
    // Prune obsolete files/subdirs after in-place update without removing active directories first
    pruneObsoleteEntries(targetSkillsDir, skillsSrcDir, syncSkills);

    if (preservedRuleContent !== null) {
      ensureDirSafe(path.dirname(targetRulePath));
      fs.writeFileSync(targetRulePath, preservedRuleContent, "utf8");
    }
  }

  if (process.platform !== "win32") {
    const execFiles = [
      path.join(targetDir, "uninstall.sh"),
      path.join(targetDir, "skills", "rudex", "scripts", "hook-runner.sh"),
      path.join(targetDir, "skills", "rudex", "scripts", "install.js"),
      path.join(targetDir, "skills", "rudex", "scripts", "uninstall.js"),
      path.join(targetDir, "skills", "rudex", "scripts", "rudex-hook.js"),
      path.join(targetDir, "skills", "rudex", "pc-engine", "pc-runner.sh"),
      path.join(targetDir, "skills", "rudex", "pc-engine", "rudex-pc-unix.js"),
      path.join(targetDir, "skills", "rudex-pc", "scripts", "rudex-motion.js"),
      path.join(targetDir, "skills", "rudex-edit", "scripts", "rudex-edit-cli.js"),
      path.join(targetDir, "skills", "rudex-edit", "scripts", "nb3-layers.js"),
      path.join(targetDir, "skills", "rudex-edit", "scripts", "prepare-s8.js"),
      path.join(targetDir, "skills", "rudex", "ssh-engine", "ssh-runner.sh"),
      path.join(targetDir, "skills", "rudex", "ssh-engine", "rudex-ssh.js"),
      path.join(targetDir, "skills", "rudex", "phone-engine", "phone-runner.sh"),
      path.join(targetDir, "skills", "rudex", "phone-engine", "rudex-phone.js"),
      path.join(targetDir, "skills", "rudex", "scripts", "chrome-devtools-launcher.mjs"),
    ];
    for (const ef of execFiles) {
      try {
        if (fs.existsSync(ef)) fs.chmodSync(ef, 0o755);
      } catch (_e) {}
    }
  }

  // Sync hooks.json with workspace-independent ABSOLUTE paths so hooks ALWAYS resolve rudex-hook.js
  // regardless of the active workspace cwd (e.g. any external project directory) across Windows, macOS & Linux.
  const deployedHookCmd = resolveDeployedHookCommand(targetDir, {
    platform: effPlatform,
    useHookRunner: syncOpts && typeof syncOpts.useHookRunner === "boolean" ? syncOpts.useHookRunner : undefined,
  });
  const deployedPreToolUseCmd = appendPreToolUseEventArg(deployedHookCmd);
  const hooksObj = JSON.parse(fs.readFileSync(path.join(repoRoot, "hooks.json"), "utf8"));
  try {
    const userDataDir = effUserDataDir;
    const toolPolicyFlag = path.join(userDataDir, "agy_studio_tool_policy.flag");
    const stPath = path.join(userDataDir, "agy_studio_settings.json");
    let parsedSt = null;
    if (fs.existsSync(stPath)) {
      try { parsedSt = JSON.parse(fs.readFileSync(stPath, "utf8")); } catch (_se) {}
    }
    const wantUrgent = (() => {
      if (parsedSt && parsedSt.liveEditInline && parsedSt.liveEditInline.urgentIntercept === true) return true;
      try {
        const leFlag = path.join(userDataDir, "studio_live_edits", "pending.flag");
        const leQueue = path.join(userDataDir, "studio_live_edits", "queue");
        if (fs.existsSync(leFlag) && fs.existsSync(leQueue)) {
          for (const fn of fs.readdirSync(leQueue)) {
            if (!fn.endsWith(".json") || fn.includes(".tmp-")) continue;
            try {
              const it = JSON.parse(fs.readFileSync(path.join(leQueue, fn), "utf8"));
              if (it && it.urgent === true && (!it.status || it.status === "pending")) return true;
            } catch (_qe) {}
          }
        }
      } catch (_le) {}
      return false;
    })();
    const wantLiveEditBlocking = !wantUrgent && (() => {
      if (parsedSt && parsedSt.liveEditInline && parsedSt.liveEditInline.enabled !== false) return true;
      try {
        const leFlag = path.join(userDataDir, "studio_live_edits", "pending.flag");
        const leQueue = path.join(userDataDir, "studio_live_edits", "queue");
        if (fs.existsSync(leFlag) && fs.existsSync(leQueue)) {
          return fs.readdirSync(leQueue).some((fn) => fn.endsWith(".json") && !fn.includes(".tmp-"));
        }
      } catch (_le) {}
      return false;
    })();
    const wantPcDisabledGate = (() => {
      try {
        const pcCfgPath = path.join(userDataDir, "rudex_pc_config.json");
        if (fs.existsSync(pcCfgPath)) {
          const parsedPc = JSON.parse(fs.readFileSync(pcCfgPath, "utf8"));
          if (parsedPc && typeof parsedPc.enabled === "boolean") {
            return parsedPc.enabled === false;
          }
        }
      } catch (_pce) {}
      return Boolean(parsedSt && parsedSt.pcControl && parsedSt.pcControl.enabled === false);
    })();
    const wantPhoneDisabledGate = (() => {
      try {
        const phoneCfgPath = path.join(userDataDir, "rudex_phone_config.json");
        if (fs.existsSync(phoneCfgPath)) {
          const parsedPhone = JSON.parse(fs.readFileSync(phoneCfgPath, "utf8"));
          if (parsedPhone && typeof parsedPhone.enabled === "boolean") {
            return parsedPhone.enabled === false;
          }
        }
      } catch (_pe) {}
      return Boolean(parsedSt && parsedSt.phoneControl && parsedSt.phoneControl.enabled === false);
    })();
    // allowHostShell:false is enforced natively inside rudex-pc.exe & rudex-pc-unix.js,
    // so the default setting alone must NOT arm agy_studio_tool_policy.flag or a global PreToolUse matcher.
    const wantChromeProtect = Boolean(parsedSt && parsedSt.optimization && parsedSt.optimization.protectPersonalChrome === true);
    const wantSmartCheck = Boolean(parsedSt && parsedSt.optimization && parsedSt.optimization.smartSelfCheck === true);
    const wantCreativePaint = Boolean(parsedSt && parsedSt.optimization && parsedSt.optimization.creativePaintMode === true);
    const wantFreshSearch = Boolean(parsedSt && parsedSt.optimization && parsedSt.optimization.webSearchFreshness === true);
    const smartCheckFlag = path.join(userDataDir, "agy_studio_smart_check.flag");
    const creativePaintFlag = path.join(userDataDir, "agy_studio_creative_paint.flag");
    const extraDisabledTools = new Set();
    const wantMcpGate = Boolean(wantChromeProtect || wantPcDisabledGate || wantPhoneDisabledGate);
    let needPolicy = wantMcpGate;
    let needReadonly = false;
    let needCautious = false;
    let needWebSearchOff = false;
    let needBrowserOff = false;
    let needSubagentsOff = false;
    const inspectActiveProfile = (ap) => {
      if (!ap || !ap.enabled) return;
      const effBrowser = (ap.browser && ap.browser !== "auto" ? ap.browser : ap.browserUi) || "auto";
      if (
        ap.readOnly === true ||
        ap.safetyMode === "readonly" ||
        ap.safetyMode === "cautious" ||
        ap.subagents === "off" ||
        ap.webSearch === "off" ||
        effBrowser === "off" ||
        (Array.isArray(ap.disabledTools) && ap.disabledTools.length > 0)
      ) {
        needPolicy = true;
      }
      if (ap.readOnly === true || ap.safetyMode === "readonly") needReadonly = true;
      else if (ap.safetyMode === "cautious") needCautious = true;
      if (ap.webSearch === "off") needWebSearchOff = true;
      if (effBrowser === "off") needBrowserOff = true;
      if (ap.subagents === "off") needSubagentsOff = true;
      if (Array.isArray(ap.disabledTools)) {
        for (const rawTool of ap.disabledTools) {
          const raw = String(rawTool || "").trim();
          if (!raw) continue;
          if (/^mcp:/i.test(raw)) {
            extraDisabledTools.add(raw);
            continue;
          }
          const tok = sanitizeMatcherToolToken(raw);
          if (tok) extraDisabledTools.add(tok);
        }
      }
    };
    if (parsedSt && parsedSt.agentProfileDefault && parsedSt.agentProfileDefault.applyToNewChats) {
      inspectActiveProfile(parsedSt.agentProfileDefault);
    }
    try {
      const chatsPath = path.join(userDataDir, "agy_studio_chats.json");
      if (fs.existsSync(chatsPath)) {
        const chObj = JSON.parse(fs.readFileSync(chatsPath, "utf8"));
        if (chObj && chObj.pendingNewChatAgentProfile) {
          inspectActiveProfile(chObj.pendingNewChatAgentProfile.profile);
        }
        const chMap = (chObj && chObj.chats) || {};
        const nowMs = Date.now();
        for (const [ck, c] of Object.entries(chMap)) {
          const ap = c && c.agentProfile;
          const isActive = Boolean(chObj && chObj.lastActiveChatKey && chObj.lastActiveChatKey === ck);
          if (ap && ap.enabled && (isActive || !c.updatedAt || nowMs - Number(c.updatedAt) < 8 * 60 * 60 * 1000)) {
            inspectActiveProfile(ap);
          }
        }
      }
    } catch (_ce) {}
    try {
      if (wantSmartCheck) {
        fs.mkdirSync(userDataDir, { recursive: true });
        fs.writeFileSync(smartCheckFlag, "1\n", "utf8");
      } else if (fs.existsSync(smartCheckFlag)) {
        fs.unlinkSync(smartCheckFlag);
      }
      if (wantCreativePaint) {
        fs.mkdirSync(userDataDir, { recursive: true });
        fs.writeFileSync(creativePaintFlag, "1\n", "utf8");
      } else if (fs.existsSync(creativePaintFlag)) {
        fs.unlinkSync(creativePaintFlag);
      }
      const policyFlagContent = needReadonly ? "1\nreadonly\n" : (needCautious ? "1\ncautious\n" : "1\n");
      if (needPolicy) {
        fs.mkdirSync(userDataDir, { recursive: true });
        let curPolicyFlag = "";
        try { curPolicyFlag = fs.readFileSync(toolPolicyFlag, "utf8"); } catch (_rf) {}
        if (curPolicyFlag !== policyFlagContent) {
          writeFileAtomicUtf8(toolPolicyFlag, policyFlagContent);
        }
      } else if (fs.existsSync(toolPolicyFlag)) {
        fs.unlinkSync(toolPolicyFlag);
      }
    } catch (_sf) {}
    const desiredMatcher = buildDynamicPreToolUseMatcher({
      urgentLiveEdit: wantUrgent,
      liveEditBlocking: wantLiveEditBlocking,
      readonly: needReadonly,
      cautious: needCautious,
      webSearchOff: needWebSearchOff,
      browserOff: needBrowserOff,
      subagentsOff: needSubagentsOff,
      mcpPolicy: wantMcpGate,
      webSearchFreshness: wantFreshSearch,
      disabledTools: Array.from(extraDisabledTools),
    });
    if (desiredMatcher && hooksObj && hooksObj["rudex-studio"]) {
      hooksObj["rudex-studio"].PreToolUse = [
        {
          matcher: desiredMatcher,
          hooks: [
            {
              type: "command",
              command: deployedPreToolUseCmd,
              timeout: 5,
            },
          ],
        },
      ];
    } else if (hooksObj && hooksObj["rudex-studio"]) {
      delete hooksObj["rudex-studio"].PreToolUse;
    }
  } catch (_e) {}
  if (hooksObj && typeof hooksObj === "object") {
    const rewriteHookCmd = (entry, isPreToolUse) => {
      if (entry && typeof entry.command === "string" && /rudex-hook\.js\b|hook-runner\.(?:cmd|sh)\b/.test(entry.command)) {
        entry.command = isPreToolUse ? deployedPreToolUseCmd : deployedHookCmd;
      }
    };
    for (const group of Object.values(hooksObj)) {
      if (!group || typeof group !== "object") continue;
      for (const [eventName, hookList] of Object.entries(group)) {
        if (!Array.isArray(hookList)) continue;
        const isPre = eventName === "PreToolUse";
        for (const item of hookList) {
          rewriteHookCmd(item, isPre);
          if (item && Array.isArray(item.hooks)) {
            for (const sub of item.hooks) rewriteHookCmd(sub, isPre);
          }
        }
      }
    }
  }
  writeFileAtomicUtf8(path.join(targetDir, "hooks.json"), JSON.stringify(hooksObj, null, 2) + "\n");

  // Strict opt-in MCP config: fresh installs start with all bridges disabled (0 MCP servers)
  // until the user explicitly enables them in Rudex Studio -> Agent (preserving existing enabled: true configs).
  // Passing syncOpts.uiOnly === true forces all MCP bridges off and updates persisted toggle files.
  const targetMcpPath = path.join(targetDir, "mcp_config.json");
  const forceUiOnly = Boolean(syncOpts && syncOpts.uiOnly === true);
  let pcEnabled = false;
  let sshEnabled = false;
  let phoneEnabled = false;
  let videoEditEnabled = false;
  let codexEnabled = false;
  try {
    const userDataDir = effUserDataDir;
    const pcCfgRaw = path.join(userDataDir, "rudex_pc_config.json");
    const sshCfgRaw = path.join(userDataDir, "rudex_ssh_config.json");
    const phoneCfgRaw = path.join(userDataDir, "rudex_phone_config.json");
    const stRaw = path.join(userDataDir, "agy_studio_settings.json");
    let parsedStCache = null;
    const getSt = () => {
      if (parsedStCache !== null) return parsedStCache;
      if (fs.existsSync(stRaw)) {
        try { parsedStCache = JSON.parse(fs.readFileSync(stRaw, "utf8")); } catch (_e) { parsedStCache = {}; }
      } else {
        parsedStCache = {};
      }
      return parsedStCache;
    };
    const readEnabledFlag = (cfgPath) => {
      if (!fs.existsSync(cfgPath)) return null;
      try {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
        if (parsed && typeof parsed.enabled === "boolean") return parsed.enabled;
      } catch (_e) {}
      return null;
    };
    if (forceUiOnly) {
      const disableBridgeCfg = (cfgPath) => {
        if (!fs.existsSync(cfgPath)) return;
        try {
          const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.enabled !== false) {
            parsed.enabled = false;
            writeFileAtomicUtf8(cfgPath, JSON.stringify(parsed, null, 2) + "\n");
          }
        } catch (_e) {}
      };
      disableBridgeCfg(pcCfgRaw);
      disableBridgeCfg(sshCfgRaw);
      disableBridgeCfg(phoneCfgRaw);
      if (fs.existsSync(stRaw)) {
        try {
          const stObj = getSt();
          let changed = false;
          if (stObj.codexLink === true) { stObj.codexLink = false; changed = true; }
          for (const key of ["pcControl", "phoneControl", "sshFleet", "videoEdit"]) {
            if (stObj[key] && typeof stObj[key] === "object" && stObj[key].enabled === true) {
              stObj[key] = Object.assign({}, stObj[key], { enabled: false });
              changed = true;
            }
          }
          if (changed) writeFileAtomicUtf8(stRaw, JSON.stringify(stObj, null, 2) + "\n");
        } catch (_e) {}
      }
    } else {
      const pcFlag = readEnabledFlag(pcCfgRaw);
      if (pcFlag !== null) {
        pcEnabled = pcFlag;
      } else {
        const parsedSt = getSt();
        if (parsedSt && parsedSt.pcControl && parsedSt.pcControl.enabled === true) pcEnabled = true;
      }
      const sshFlag = readEnabledFlag(sshCfgRaw);
      if (sshFlag !== null) {
        sshEnabled = sshFlag;
      } else {
        const parsedSt = getSt();
        if (parsedSt && parsedSt.sshFleet && parsedSt.sshFleet.enabled === true) sshEnabled = true;
      }
      const phoneFlag = readEnabledFlag(phoneCfgRaw);
      if (phoneFlag !== null) {
        phoneEnabled = phoneFlag;
      } else {
        const parsedSt = getSt();
        if (parsedSt && parsedSt.phoneControl && parsedSt.phoneControl.enabled === true) phoneEnabled = true;
      }
      const parsedStForVe = getSt();
      codexEnabled = parsedStForVe.codexLink === true;
      if (parsedStForVe && parsedStForVe.videoEdit && parsedStForVe.videoEdit.enabled === true) {
        videoEditEnabled = true;
      }
    }
  } catch (_e) {}

  // Strict opt-in skill activation for skills/rudex-edit (0 idle tokens when disabled via SKILL.md.disabled)
  try {
    const editSkillDir = path.join(targetDir, "skills", "rudex-edit");
    if (fs.existsSync(editSkillDir)) {
      const activeMd = path.join(editSkillDir, "SKILL.md");
      const disabledMd = path.join(editSkillDir, "SKILL.md.disabled");
      if (videoEditEnabled) {
        if (!fs.existsSync(activeMd) && fs.existsSync(disabledMd)) {
          fs.renameSync(disabledMd, activeMd);
        } else if (fs.existsSync(activeMd) && fs.existsSync(disabledMd)) {
          try { fs.unlinkSync(disabledMd); } catch (_u) {}
        }
      } else {
        if (fs.existsSync(activeMd)) {
          if (fs.existsSync(disabledMd)) {
            try { fs.unlinkSync(disabledMd); } catch (_u) {}
          }
          fs.renameSync(activeMd, disabledMd);
        }
      }
    }
  } catch (_ve) {}

  // Codex belongs to this plugin. Never edit the user's global MCP registry.
  const linkDir = path.join(targetDir, "skills", "rudex-codex");
  if (fs.existsSync(linkDir) && !fs.lstatSync(linkDir).isSymbolicLink()) {
    const active = path.join(linkDir, "SKILL.md");
    const hidden = active + ".disabled";
    if (fs.existsSync(active) && fs.existsSync(hidden)) fs.unlinkSync(hidden);
    if (!codexEnabled && fs.existsSync(active)) fs.renameSync(active, hidden);
    if (codexEnabled && fs.existsSync(hidden)) fs.renameSync(hidden, active);
    codexEnabled = codexEnabled && fs.existsSync(active);
  } else codexEnabled = false;
  const mcpObj = buildPluginMcpConfig(targetDir, { platform: effPlatform, pcEnabled, sshEnabled, phoneEnabled,
    codexEnabled, settingsPath: path.join(effUserDataDir, "agy_studio_settings.json") });
  if (mcpObj) {
    writeFileAtomicUtf8(targetMcpPath, JSON.stringify(mcpObj, null, 2) + "\n");
  } else if (fs.existsSync(targetMcpPath)) {
    try { fs.unlinkSync(targetMcpPath); } catch (_e) {}
  }

  // Always strip legacy always-on RUDEX_PC_START..END block from rules/AGENTS.md (Progressive Disclosure via skills/rudex-pc/SKILL.md)
  try {
    const pcRulePath = path.join(targetDir, "rules", "AGENTS.md");
    const legacyPcRulePath = path.join(targetDir, "rules", "rudex-pc.md");
    if (fs.existsSync(legacyPcRulePath)) {
      try { fs.unlinkSync(legacyPcRulePath); } catch (_e) {}
    }
    if (fs.existsSync(pcRulePath)) {
      const existingRuleText = fs.readFileSync(pcRulePath, "utf8");
      let cleaned = String(existingRuleText || "")
        .replace(/<!-- RUDEX_PC_START -->[\s\S]*?<!-- RUDEX_PC_END -->/g, "")
        .replace(/<!-- RUDEX_PERSONA_START -->[\s\S]*?<!-- RUDEX_PERSONA_END -->/g, "")
        .trim();
      if (/^#\s*Rudex PC Engine\b/m.test(cleaned)) {
        cleaned = "";
      }
      if (cleaned) {
        fs.writeFileSync(pcRulePath, `${cleaned}\n`, "utf8");
      } else {
        try { fs.unlinkSync(pcRulePath); } catch (_e) {}
        try {
          const rulesDirPath = path.dirname(pcRulePath);
          if (fs.existsSync(rulesDirPath) && fs.readdirSync(rulesDirPath).length === 0) {
            fs.rmdirSync(rulesDirPath);
          }
        } catch (_re) {}
      }
    }
    if (!syncOpts || !syncOpts.skipProcessCleanup) {
      // Remove obsolete legacy winpilot MCP cache dir if present
      const legacyWinpilotCache = path.join(os.homedir(), ".gemini", "antigravity", "mcp", "winpilot_winpilot-desktop");
      if (fs.existsSync(legacyWinpilotCache)) {
        try { fs.rmSync(legacyWinpilotCache, { recursive: true, force: true }); } catch (_e) {}
      }
      // Stop any lingering legacy Sherpa-ONNX daemon from earlier Rudex versions
      if (process.platform === "win32") {
        try { spawnSync("taskkill", ["/F", "/IM", "sherpa-onnx-online-websocket-server.exe"], { stdio: "ignore", windowsHide: true, timeout: 3000 }); } catch (_e) {}
      } else {
        try { spawnSync("pkill", ["-f", "[s]herpa-onnx-online-websocket-server"], { stdio: "ignore", timeout: 3000 }); } catch (_e) {}
      }
    }
  } catch (_e) {}

  // Migrate and remove legacy antigravity-ru plugin so hooks never double-fire
  if (fs.existsSync(legacyDir) && path.resolve(legacyDir) !== path.resolve(targetDir)) {
    try {
      fs.rmSync(legacyDir, { recursive: true, force: true });
      console.log(`LEGACY_PLUGIN_REMOVED=${legacyDir}`);
    } catch (err) {
      console.warn(`Warning: failed to remove legacy plugin dir ${legacyDir}:`, err.message);
    }
  }

  // Write install commit metadata inside ~/.gemini/config/plugins/rudex/.rudex-install-meta.json
  const installMode = syncOpts && typeof syncOpts.mode === "string" && syncOpts.mode.trim()
    ? syncOpts.mode.trim()
    : "full";
  if (installMode === "full") {
    clearUninstallTombstones(targetDir, effUserDataDir);
  }
  try {
    let pkgVer = "6.8.0";
    try {
      const repoPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "plugin.json"), "utf8"));
      if (repoPkg && typeof repoPkg.version === "string" && repoPkg.version.trim()) {
        pkgVer = repoPkg.version.trim();
      }
    } catch (_e) {}
    const commitMeta = resolveSourceCommitMeta(repoRoot);
    let recordedAppVersion =
      syncOpts && typeof syncOpts.appVersion === "string" ? syncOpts.appVersion.trim() : "";
    let recordedElectronVersion =
      syncOpts && typeof syncOpts.electronVersion === "string" ? syncOpts.electronVersion.trim() : "";
    let recordedAsarSize = Number(syncOpts && syncOpts.asarSize) || 0;
    let recordedAsarMtimeMs = Number(syncOpts && syncOpts.asarMtimeMs) || 0;
    let recordedAsarSha256 =
      syncOpts && typeof syncOpts.asarSha256 === "string" ? syncOpts.asarSha256.trim() : "";
    if ((!recordedAppVersion || !recordedElectronVersion) && !(syncOpts && syncOpts.skipDetect === true)) {
      try {
        const det = detectAntigravity({ platform: effPlatform, skipPathLookup: true });
        if (!recordedAppVersion && det && det.appVersion && det.appVersion !== "unknown") {
          recordedAppVersion = String(det.appVersion).trim();
        }
        if (!recordedElectronVersion && det && det.electronVersion) {
          recordedElectronVersion = String(det.electronVersion).trim();
        }
        if (!recordedAsarSize && det && det.asarPath && fs.existsSync(det.asarPath)) {
          try {
            const ast = fs.statSync(det.asarPath);
            recordedAsarSize = ast.size || 0;
            recordedAsarMtimeMs = Math.floor(ast.mtimeMs || 0);
            if (!recordedAsarSha256 && recordedAsarSize > 0 && recordedAsarSize <= 32 * 1024 * 1024) {
              recordedAsarSha256 = hashFileSha256(det.asarPath);
            }
          } catch (_ae) {}
        }
      } catch (_de) {}
    }
    writeFileAtomicUtf8(
      path.join(targetDir, ".rudex-install-meta.json"),
      JSON.stringify(
        {
          version: pkgVer,
          mode: installMode,
          appVersion: recordedAppVersion || "",
          electronVersion: recordedElectronVersion || "",
          asarSize: recordedAsarSize || 0,
          asarMtimeMs: recordedAsarMtimeMs || 0,
          asarSha256: recordedAsarSha256 || "",
          commitSha: commitMeta.commitSha || "",
          commitShort: commitMeta.commitShort || "",
          commitDate: commitMeta.commitDate || "",
          installedAt: new Date().toISOString(),
        },
        null,
        2
      ) + "\n"
    );
  } catch (_e) {}

  console.log(`PLUGIN_SYNCED=${targetDir}`);
  return targetDir;
}

/**
 * Deploy staging directory into resources/app, falling back to recursive overwrite if directory swap hits Windows lock.
 */
function deployStagedApp(stagingDir, appDir) {
  const backupOldDir = `${appDir}.rudex-prev-${Date.now()}`;
  let swapped = false;
  if (fs.existsSync(appDir)) {
    try {
      fs.renameSync(appDir, backupOldDir);
      fs.renameSync(stagingDir, appDir);
      swapped = true;
    } catch (_e) {
      if (fs.existsSync(backupOldDir) && !fs.existsSync(appDir)) {
        try { fs.renameSync(backupOldDir, appDir); } catch (_e2) {}
      }
    }
  } else {
    try {
      fs.renameSync(stagingDir, appDir);
      swapped = true;
    } catch (_e) {}
  }

  if (swapped) {
    if (fs.existsSync(backupOldDir)) {
      try { fs.rmSync(backupOldDir, { recursive: true, force: true }); } catch (_e) {}
    }
    return;
  }

  copyDirRecursiveSync(stagingDir, appDir);
  pruneObsoleteEntries(appDir, stagingDir);
  try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch (_e) {}
}

const SENSITIVE_INSTALL_JSON_BASENAMES = new Set([
  "agy_studio_settings.json",
  "agy_studio_update_state.json",
  "rudex_repatch_state.json",
  "rudex_pc_config.json",
  "rudex_ssh_config.json",
  "rudex_ssh_chat_targets.json",
  "rudex_phone_config.json",
]);

function writeFileAtomicUtf8(filePath, content, opts = {}) {
  const dir = path.dirname(filePath);
  ensureDirSafe(dir);
  const base = path.basename(String(filePath || "")).toLowerCase();
  const effMode = process.platform === "win32"
    ? undefined
    : (typeof opts.mode === "number" ? opts.mode : (SENSITIVE_INSTALL_JSON_BASENAMES.has(base) ? 0o600 : undefined));
  const writeOpts = typeof effMode === "number" ? { encoding: "utf8", mode: effMode } : "utf8";
  const tmpPath = `${filePath}.rudex-tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  try {
    fs.writeFileSync(tmpPath, content, writeOpts);
    try {
      fs.renameSync(tmpPath, filePath);
    } catch (_rnErr) {
      fs.writeFileSync(filePath, content, writeOpts);
      try { fs.unlinkSync(tmpPath); } catch (_u) {}
    }
    if (typeof effMode === "number") {
      try { fs.chmodSync(filePath, effMode); } catch (_ch) {}
    }
  } catch (err) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_u) {}
    throw err;
  }
}

function isPidAlive(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === "EPERM");
  }
}

function acquireInstallLock(lockDir, opts = {}) {
  const lockPath = path.join(lockDir, ".rudex-install.lock");
  const staleMs = Number.isFinite(opts.staleMs) ? opts.staleMs : 5 * 60 * 1000;
  const waitMs = Number.isFinite(opts.waitMs) ? opts.waitMs : 10000;
  const deadline = Date.now() + Math.max(0, waitMs);
  const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const payload = JSON.stringify({ pid: process.pid, startedAt: Date.now(), token }) + "\n";

  while (true) {
    try {
      fs.writeFileSync(lockPath, payload, { encoding: "utf8", mode: 0o600, flag: "wx" });
      return { lockPath, token, pid: process.pid };
    } catch (err) {
      if (!err || err.code !== "EEXIST") throw err;
      let existingPid = 0;
      let startedAt = 0;
      let existingRaw = "";
      let isStale = false;
      try {
        const st = fs.statSync(lockPath);
        startedAt = st.mtimeMs || 0;
        const raw = fs.readFileSync(lockPath, "utf8").trim();
        existingRaw = raw;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Number.isInteger(parsed.pid)) existingPid = parsed.pid;
          if (parsed && Number.isFinite(parsed.startedAt)) startedAt = parsed.startedAt;
        }
      } catch (_re) {
        if (!fs.existsSync(lockPath)) continue;
      }
      const ageMs = Date.now() - startedAt;
      if ((existingPid > 0 && existingPid !== process.pid && !isPidAlive(existingPid)) || ageMs >= staleMs) {
        isStale = true;
      }
      if (isStale) {
        const stalePath = `${lockPath}.stale-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
        try {
          fs.renameSync(lockPath, stalePath);
          let movedRaw = "";
          try { movedRaw = fs.readFileSync(stalePath, "utf8").trim(); } catch (_mr) {}
          if (existingRaw && movedRaw && movedRaw !== existingRaw) {
            try {
              if (!fs.existsSync(lockPath)) fs.renameSync(stalePath, lockPath);
            } catch (_rb) {}
          } else {
            try { fs.unlinkSync(stalePath); } catch (_ue) {}
          }
        } catch (_rn) {}
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `Another Rudex install operation is already in progress (PID ${existingPid || "unknown"}, lock: ${lockPath}).`
        );
      }
      sleepSync(200);
    }
  }
}

function releaseInstallLock(handle) {
  if (!handle || !handle.lockPath) return;
  try {
    if (!fs.existsSync(handle.lockPath)) return;
    const raw = fs.readFileSync(handle.lockPath, "utf8").trim();
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.token && handle.token && parsed.token !== handle.token) {
        return;
      }
    }
    fs.unlinkSync(handle.lockPath);
  } catch (_e) {}
}

function clearUninstallTombstones(pluginDir, userDataDir) {
  const targets = [];
  if (pluginDir) targets.push(path.join(pluginDir, ".rudex-uninstalled"));
  if (userDataDir) targets.push(path.join(userDataDir, "rudex_uninstalled.flag"));
  for (const p of targets) {
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch (_e) {}
  }
}

function scanBinaryForElectronAsarFuses(filePath) {
  const res = { found: false, embeddedAsarIntegrityFuse: false, onlyLoadAppFromAsar: false };
  if (!filePath || !fs.existsSync(filePath)) return res;
  let fd = null;
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size < 40 || st.size > 512 * 1024 * 1024) return res;
    const sentinel = Buffer.from("dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX", "ascii");
    const chunkSize = 1024 * 1024;
    const overlap = 128;
    const buf = Buffer.allocUnsafe(chunkSize + overlap);
    fd = fs.openSync(filePath, "r");
    let pos = 0;
    let carry = 0;
    while (pos < st.size) {
      const toRead = Math.min(chunkSize, st.size - pos);
      const n = fs.readSync(fd, buf, carry, toRead, pos);
      if (n <= 0) break;
      const validLen = carry + n;
      let searchFrom = 0;
      while (searchFrom < validLen) {
        const idx = buf.indexOf(sentinel, searchFrom);
        if (idx === -1 || idx >= validLen) break;
        const headerStart = idx + sentinel.length;
        if (headerStart + 2 <= validLen) {
          const fuseVer = buf[headerStart];
          const wireLen = buf[headerStart + 1];
          if (fuseVer === 1 && wireLen >= 6 && wireLen <= 64 && headerStart + 2 + wireLen <= validLen) {
            let validWire = true;
            for (let i = 0; i < wireLen; i += 1) {
              const b = buf[headerStart + 2 + i];
              if (b !== 0x30 && b !== 0x31 && b !== 0x72) {
                validWire = false;
                break;
              }
            }
            if (validWire) {
              res.found = true;
              // Electron FuseV1Options: 4 = EnableEmbeddedAsarIntegrityValidation, 5 = OnlyLoadAppFromAsar
              res.embeddedAsarIntegrityFuse = buf[headerStart + 2 + 4] === 0x31;
              res.onlyLoadAppFromAsar = buf[headerStart + 2 + 5] === 0x31;
              return res;
            }
          }
        }
        searchFrom = idx + 1;
      }
      pos += n;
      if (validLen > overlap) {
        buf.copy(buf, 0, validLen - overlap, validLen);
        carry = overlap;
      } else {
        carry = validLen;
      }
    }
  } catch (_e) {
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_c) {}
    }
  }
  return res;
}

function inspectMacOsAsarIntegrity(info, opts = {}) {
  const effPlatform = (opts && opts.platform) || process.platform;
  if (effPlatform !== "darwin" || !info || !info.resourcesDir) {
    return {
      checked: false,
      hasAsarIntegrity: false,
      embeddedAsarIntegrityFuse: false,
      onlyLoadAppFromAsar: false,
      plistPath: "",
      fuseSourcePath: "",
      bundlePath: "",
    };
  }
  const rootDir = info.rootDir || path.dirname(info.resourcesDir);
  const bundlePath = info.appBundlePath || path.dirname(rootDir);
  const plistPath = path.join(rootDir, "Info.plist");
  let hasAsarIntegrity = false;
  let embeddedAsarIntegrityFuse = false;
  let onlyLoadAppFromAsar = false;
  let fuseSourcePath = "";

  try {
    if (fs.existsSync(plistPath)) {
      const rawBuf = fs.readFileSync(plistPath);
      const isBinaryPlist = rawBuf.length >= 8 && rawBuf.subarray(0, 8).toString("ascii") === "bplist00";
      if (isBinaryPlist) {
        const latin1 = rawBuf.toString("latin1");
        if (latin1.includes("ElectronAsarIntegrity")) hasAsarIntegrity = true;
      } else {
        const text = rawBuf.toString("utf8");
        if (/<key>\s*ElectronAsarIntegrity\s*<\/key>/i.test(text)) hasAsarIntegrity = true;
        if (/<key>\s*OnlyLoadAppFromAsar\s*<\/key>\s*<true\s*\/>/i.test(text)) onlyLoadAppFromAsar = true;
      }
    }
  } catch (_pe) {}

  if (!opts.skipBinaryFuseScan) {
    const candBins = [
      path.join(rootDir, "Frameworks", "Electron Framework.framework", "Versions", "A", "Electron Framework"),
      path.join(rootDir, "Frameworks", "Electron Framework.framework", "Electron Framework"),
      info.exePath || "",
    ];
    const seen = new Set();
    for (const cand of candBins) {
      if (!cand || !fs.existsSync(cand)) continue;
      let real = cand;
      try { real = fs.realpathSync(cand); } catch (_re) {}
      if (seen.has(real)) continue;
      seen.add(real);
      const scanned = scanBinaryForElectronAsarFuses(real);
      if (scanned.found) {
        fuseSourcePath = real;
        if (scanned.embeddedAsarIntegrityFuse) embeddedAsarIntegrityFuse = true;
        if (scanned.onlyLoadAppFromAsar) onlyLoadAppFromAsar = true;
        break;
      }
    }
  }

  return {
    checked: true,
    hasAsarIntegrity,
    embeddedAsarIntegrityFuse,
    onlyLoadAppFromAsar,
    plistPath,
    fuseSourcePath,
    bundlePath,
  };
}

function copyFileAtomicSafe(srcPath, destPath) {
  const expectedSize = fs.statSync(srcPath).size;
  const tmpPath = `${destPath}.rudex-tmp-${process.pid}-${Date.now()}`;
  try {
    copyFileSafe(srcPath, tmpPath);
    if (fs.statSync(tmpPath).size !== expectedSize) {
      throw new Error(`Truncated atomic backup copy: ${destPath}`);
    }
    try {
      fs.renameSync(tmpPath, destPath);
    } catch (_rnErr) {
      copyFileSafe(tmpPath, destPath);
      if (fs.statSync(destPath).size !== expectedSize) {
        throw new Error(`Truncated fallback backup copy: ${destPath}`);
      }
      try { fs.unlinkSync(tmpPath); } catch (_u) {}
    }
  } catch (err) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_u) {}
    throw err;
  }
}

function getFileSizeOrZero(filePath) {
  if (!filePath) return 0;
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
  } catch (_e) {
    return 0;
  }
}

function retireLiveAsar(info, sourceAsarHash = "") {
  if (!info || !info.asarPath || !fs.existsSync(info.asarPath)) {
    const existingBackup = info && info.backups && info.backups[0] ? info.backups[0].path : "";
    return {
      cleanAsarPath: existingBackup,
      backupAsarSize: getFileSizeOrZero(existingBackup),
      backupAsarName: existingBackup ? path.basename(existingBackup) : "",
      asarLocked: false,
      retired: false,
    };
  }
  const verLabel = info.appVersion || "unknown";
  const newBackupPath = path.join(info.resourcesDir, `app.asar.orig-${verLabel}`);
  let asarLocked = false;
  if (!fs.existsSync(newBackupPath)) {
    try {
      fs.renameSync(info.asarPath, newBackupPath);
    } catch (err) {
      if (err && (err.code === "EBUSY" || err.code === "EPERM")) {
        try {
          copyFileAtomicSafe(info.asarPath, newBackupPath);
        } catch (cpErr) {
          if (cpErr && (cpErr.code === "EBUSY" || cpErr.code === "EPERM")) {
            console.warn(
              `[Rudex] Warning: unable to copy stock backup "${path.basename(newBackupPath)}" while app.asar is locked (${cpErr.code}). Close Antigravity and re-run installer if activation cannot finish automatically.`
            );
            return { cleanAsarPath: "", backupAsarSize: 0, backupAsarName: "", asarLocked: true, retired: false };
          }
          throw cpErr;
        }
        asarLocked = true;
      } else {
        throw err;
      }
    }
    return {
      cleanAsarPath: newBackupPath,
      backupAsarSize: getFileSizeOrZero(newBackupPath),
      backupAsarName: path.basename(newBackupPath),
      asarLocked,
      retired: !asarLocked,
    };
  }

  // Existing app.asar.orig-<ver> present: NEVER overwrite a valid original backup with a potentially patched file,
  // and NEVER unlink live app.asar if refreshing an empty/corrupted backup fails with EBUSY/EPERM.
  const existingSize = getFileSizeOrZero(newBackupPath);
  const liveSize = getFileSizeOrZero(info.asarPath);
  const liveHasAsarHdr = hasValidAsarHeader(info.asarPath);
  const backupIsValid = existingSize > 0 && (!liveHasAsarHdr || hasValidAsarHeader(newBackupPath));
  let activeBackupPath = newBackupPath;

  if (!backupIsValid) {
    try {
      copyFileAtomicSafe(info.asarPath, newBackupPath);
    } catch (err) {
      if (err && (err.code === "EBUSY" || err.code === "EPERM")) {
        return {
          cleanAsarPath: newBackupPath,
          backupAsarSize: existingSize,
          backupAsarName: path.basename(newBackupPath),
          asarLocked: true,
          retired: false,
        };
      }
      throw err;
    }
  } else {
    let effectiveLiveHash = sourceAsarHash || "";
    if (!effectiveLiveHash && liveSize > 0) {
      try { effectiveLiveHash = hashFileSha256(info.asarPath); } catch (_he) {}
    }
    let hashDiffers = false;
    if (effectiveLiveHash) {
      try {
        hashDiffers = hashFileSha256(newBackupPath) !== effectiveLiveHash;
      } catch (_he) {
        hashDiffers = liveSize !== existingSize;
      }
    } else if (liveSize !== existingSize) {
      hashDiffers = true;
    }

    if (liveSize > 0 && (liveSize !== existingSize || hashDiffers)) {
      // Distinct same-version live app.asar (e.g. hotfix or third-party patch, even with identical byte size):
      // keep the original app.asar.orig-<ver> untouched AND archive this live copy under a short SHA-256 suffix
      // so neither copy is lost and uninstall.js always finds a hash-verified backup.
      const hash8 = (effectiveLiveHash || crypto.createHash("sha256").update(`${verLabel}:${liveSize}`).digest("hex")).slice(0, 8);
      const altBackupPath = path.join(info.resourcesDir, `app.asar.orig-${verLabel}-${hash8}`);
      let altValid =
        getFileSizeOrZero(altBackupPath) === liveSize &&
        (!liveHasAsarHdr || hasValidAsarHeader(altBackupPath));
      if (altValid && effectiveLiveHash) {
        try { altValid = hashFileSha256(altBackupPath) === effectiveLiveHash; } catch (_ahe) { altValid = false; }
      }
      if (!altValid) {
        try {
          copyFileAtomicSafe(info.asarPath, altBackupPath);
        } catch (altErr) {
          if (altErr && (altErr.code === "EBUSY" || altErr.code === "EPERM")) {
            return {
              cleanAsarPath: newBackupPath,
              backupAsarSize: existingSize,
              backupAsarName: path.basename(newBackupPath),
              asarLocked: true,
              retired: false,
            };
          }
          throw altErr;
        }
      }
      activeBackupPath = altBackupPath;
      console.warn(
        `[Rudex] Preserving existing valid backup "${path.basename(newBackupPath)}" (${existingSize} B) and saving distinct live app.asar (${liveSize} B) as "${path.basename(altBackupPath)}".`
      );
    } else if (hashDiffers) {
      console.warn(
        `[Rudex] Preserving existing valid backup "${path.basename(newBackupPath)}" (refusing to overwrite with differing live app.asar).`
      );
    }
  }

  try {
    fs.unlinkSync(info.asarPath);
  } catch (err) {
    if (err && (err.code === "EBUSY" || err.code === "EPERM")) {
      asarLocked = true;
    } else {
      throw err;
    }
  }
  return {
    cleanAsarPath: activeBackupPath,
    backupAsarSize: getFileSizeOrZero(activeBackupPath),
    backupAsarName: path.basename(activeBackupPath),
    asarLocked,
    retired: !asarLocked,
  };
}

/**
 * Compute SHA-256 hex digest of a file (chunked to keep memory bounded on large app.asar files).
 */
const _fileSha256Cache = new Map();
function hashFileSha256(filePath) {
  const resolved = path.resolve(filePath);
  let st = null;
  try {
    st = fs.statSync(resolved);
    const hit = _fileSha256Cache.get(resolved);
    if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs && hit.ctimeMs === st.ctimeMs) {
      return hit.hash;
    }
  } catch (_se) {}
  const hash = crypto.createHash("sha256");
  const fd = fs.openSync(resolved, "r");
  try {
    const buf = Buffer.allocUnsafe(256 * 1024);
    while (true) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (n <= 0) break;
      hash.update(n === buf.length ? buf : buf.subarray(0, n));
    }
    const digest = hash.digest("hex");
    if (st) {
      if (_fileSha256Cache.size > 32) _fileSha256Cache.clear();
      _fileSha256Cache.set(resolved, { size: st.size, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, hash: digest });
    }
    return digest;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Preserve third-party DePatch AG2 SSH Host patches (dist/remote/bootstrapScript.js & sshConnection.js
 * plus their clean .depatchbak backups) across Rudex updates on the same Antigravity build, so updating
 * Rudex never silently wipes DePatch's unpacked SSH Host patches or triggers Update Guard races.
 * Strictly verifies that the underlying stock file is byte-identical (via .depatchbak match or matching
 * sourceAsarHash) and passes CJS syntax validation so an Antigravity version upgrade never carries stale JS.
 */
function preserveDePatchRemoteFiles(existingAppDir, stagingDir, sourceAsarHash = "") {
  const preserved = [];
  if (!existingAppDir || !stagingDir) return preserved;
  let existingDirSt = null;
  try {
    existingDirSt = fs.lstatSync(existingAppDir);
  } catch (_e) {
    return preserved;
  }
  if (!existingDirSt || existingDirSt.isSymbolicLink() || !existingDirSt.isDirectory()) {
    return preserved;
  }

  let prevSourceAsarHash = "";
  try {
    const prevMetaPath = path.join(existingAppDir, PATCH_META_FILENAME);
    if (fs.existsSync(prevMetaPath)) {
      const prevMeta = JSON.parse(fs.readFileSync(prevMetaPath, "utf8"));
      if (prevMeta && typeof prevMeta.sourceAsarHash === "string" && /^[a-f0-9]{64}$/i.test(prevMeta.sourceAsarHash.trim())) {
        prevSourceAsarHash = prevMeta.sourceAsarHash.trim().toLowerCase();
      }
    }
  } catch (_me) {}
  const curHash = typeof sourceAsarHash === "string" && /^[a-f0-9]{64}$/i.test(sourceAsarHash.trim())
    ? sourceAsarHash.trim().toLowerCase()
    : "";
  const sameSourceAsarHash = Boolean(curHash && prevSourceAsarHash && curHash === prevSourceAsarHash);

  const MAX_REMOTE_JS_BYTES = 10 * 1024 * 1024;
  const targets = [
    {
      rel: path.join("dist", "remote", "bootstrapScript.js"),
      markerRe: /# DEPATCH_AG2_(?:REMOTE|BIN|ATTACH|FAST|LOG)_V\d+/,
    },
    {
      rel: path.join("dist", "remote", "sshConnection.js"),
      markerRe: /\/\*DEPATCH_AG2_(?:SSH_(?:RELAY|STDIN|LOG)_V\d+|REV\d+)\*\//,
    },
  ];

  const readRegularFileBuf = (fp) => {
    try {
      const st = fs.lstatSync(fp);
      if (!st.isFile() || st.isSymbolicLink() || st.size <= 0 || st.size > MAX_REMOTE_JS_BYTES) return null;
      return fs.readFileSync(fp);
    } catch (_e) {
      return null;
    }
  };

  for (const item of targets) {
    const stagedPath = path.join(stagingDir, item.rel);
    const existingPath = path.join(existingAppDir, item.rel);
    const stagedBuf = readRegularFileBuf(stagedPath);
    const existingBuf = readRegularFileBuf(existingPath);
    if (!stagedBuf || !existingBuf) continue;
    if (Buffer.compare(existingBuf, stagedBuf) === 0) continue;

    const existingText = existingBuf.toString("utf8");
    if (!item.markerRe.test(existingText)) continue;

    const existingBakPath = `${existingPath}.depatchbak`;
    const bakBuf = readRegularFileBuf(existingBakPath);
    const bakExists = Boolean(bakBuf);
    const bakMatchesStaged = Boolean(bakBuf && Buffer.compare(bakBuf, stagedBuf) === 0);
    const stockUnchanged = bakExists ? bakMatchesStaged : sameSourceAsarHash;
    if (!stockUnchanged) continue;

    // Validate CJS syntax before copying so a corrupted file can never break Rudex staging
    try {
      const clean = existingText.replace(/^\uFEFF/, "").replace(/^#!.*\r?\n/, "");
      new vm.Script(`(function (exports, require, module, __filename, __dirname) {\n${clean}\n});`, {
        filename: path.basename(item.rel),
      });
    } catch (_synErr) {
      continue;
    }

    fs.writeFileSync(stagedPath, existingBuf);
    if (bakExists && bakMatchesStaged) {
      try {
        fs.writeFileSync(`${stagedPath}.depatchbak`, bakBuf);
      } catch (_be) {}
    }
    preserved.push(item.rel.replace(/\\/g, "/"));
  }
  return preserved;
}

/**
 * Prepare unpatched clean source ASAR and build patched app in a staging directory.
 * Always detects content changes (via SHA-256) so third-party patches (e.g. region unblockers)
 * applied to app.asar — even same-byte-length in-place patches — are faithfully preserved.
 */
function buildPatchedStaging(info, preloadSnippet, pluginMeta, stagingDir, opts = {}) {
  const dryRun = Boolean(opts && opts.dryRun);
  const hasLiveAsar = Boolean(info.asarPath && fs.existsSync(info.asarPath));
  let cleanAsarPath = info.backups[0] ? info.backups[0].path : "";
  let asarLocked = false;
  let sourceAsarHash = "";
  let sourceAsarSize = 0;
  let sourceAsarMtimeMs = 0;
  let sourceAsarMtimeSec = 0;
  let sourceAsarSig = "";

  // Determine source ASAR to unpack WITHOUT moving/unlinking live app.asar yet:
  // If patching or syntax verification fails (e.g. an older legacy Antigravity 1.x shell without dist/main.js),
  // live app.asar stays 100% untouched on disk so Antigravity can never be left unbootable!
  let unpackSourcePath = cleanAsarPath;
  if (hasLiveAsar) {
    try {
      const st = fs.statSync(info.asarPath);
      sourceAsarSize = st.size || 0;
      sourceAsarMtimeMs = Math.floor(st.mtimeMs || 0);
      sourceAsarMtimeSec = Math.floor(sourceAsarMtimeMs / 1000);
      sourceAsarHash = hashFileSha256(info.asarPath);
      sourceAsarSig = `${info.appVersion || "unknown"}:${sourceAsarSize}:${sourceAsarMtimeSec}`;
    } catch (_e) {}
    if (!unpackSourcePath || !fs.existsSync(unpackSourcePath)) {
      unpackSourcePath = info.asarPath;
    } else if (sourceAsarHash) {
      try {
        if (hashFileSha256(unpackSourcePath) !== sourceAsarHash) {
          unpackSourcePath = info.asarPath;
        }
      } catch (_e) {
        unpackSourcePath = info.asarPath;
      }
    }
  }

  if (!unpackSourcePath || !fs.existsSync(unpackSourcePath)) {
    throw new Error("Neither app.asar nor app.asar.orig-* backup found in Antigravity resources.");
  }

  if (!sourceAsarHash && !dryRun) {
    try {
      const st = fs.statSync(unpackSourcePath);
      sourceAsarSize = st.size || 0;
      sourceAsarMtimeSec = Math.floor((st.mtimeMs || 0) / 1000);
      sourceAsarHash = hashFileSha256(unpackSourcePath);
    } catch (_e) {}
  }

  if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.mkdirSync(stagingDir, { recursive: true });

  const unpackedCount = unpackAsar(unpackSourcePath, stagingDir);
  const stampVersion = info.appVersion || "custom";
  const patchResult = patchElectronShell(stagingDir, preloadSnippet, { stampVersion });

  const distDir = path.join(stagingDir, "dist");
  // Optional idempotent defensive guard for stock Antigravity 2.39.0 crash when entry.view.webContents is undefined during tab/app close
  const wcvPath = path.join(distDir, "wcvBrowserRegistry.js");
  if (fs.existsSync(wcvPath)) {
    const wcvOrig = fs.readFileSync(wcvPath, "utf8");
    const wcvGuardRe = /(isTabEffectivelyAudible\(entry\)\s*\{\r?\n(?:[ \t]*\/\/[^\r\n]*\r?\n)?[ \t]*)const wc = entry\.view\.webContents;(\r?\n[ \t]*)return Boolean\(!wc\.isDestroyed\(\)\s*&&/;
    if (!wcvOrig.includes("const wc = entry && entry.view && entry.view.webContents;")) {
      const wcvUpdated = wcvOrig.replace(
        wcvGuardRe,
        '$1const wc = entry && entry.view && entry.view.webContents;$2return Boolean(wc && (typeof wc.isDestroyed !== "function" || !wc.isDestroyed()) &&'
      );
      if (wcvUpdated !== wcvOrig) {
        fs.writeFileSync(wcvPath, wcvUpdated, "utf8");
        if (patchResult && Array.isArray(patchResult.patchedFiles) && !patchResult.patchedFiles.includes("wcvBrowserRegistry.js")) {
          patchResult.patchedFiles.push("wcvBrowserRegistry.js");
        }
      }
    }
  }
  copyI18nDataFiles(distDir, RESOURCES_SRC_DIR, SCRIPTS_SRC_DIR);
  const preservedDePatchFiles = preserveDePatchRemoteFiles(info && info.appDir ? info.appDir : "", stagingDir, sourceAsarHash);
  syncProductJsonChecksums(stagingDir);

  const syntaxTargets = [
    path.join(distDir, "main.js"),
    path.join(distDir, "i18nMain.js"),
    path.join(distDir, "preload.js"),
    path.join(distDir, "i18nData", "dynamic-rules-ru.js"),
    path.join(distDir, "i18nData", "zip-builder.js"),
    path.join(distDir, "i18nData", "updater-core.js"),
    path.join(distDir, "i18nData", "thinking-translator.js"),
    path.join(distDir, "i18nData", "agy-workshop.js"),
    path.join(distDir, "i18nData", "perf-cache-engine.js"),
  ];
  for (const rel of preservedDePatchFiles) {
    if (typeof rel === "string" && rel.endsWith(".js")) {
      syntaxTargets.push(path.join(stagingDir, rel));
    }
  }
  for (const rel of (patchResult && Array.isArray(patchResult.patchedFiles) ? patchResult.patchedFiles : [])) {
    if (typeof rel === "string" && rel.endsWith(".js")) {
      syntaxTargets.push(path.join(distDir, rel));
    }
  }
  verifyJsFilesSyntax(syntaxTargets, { verifiedPreloadSnippet: preloadSnippet });

  // Stage & syntax verification succeeded! Retire live app.asar now unless caller defers until after deployStagedApp.
  const deferAsarRetire = Boolean(opts && opts.deferAsarRetire);
  if (!dryRun && !deferAsarRetire && hasLiveAsar) {
    const retiredRes = retireLiveAsar(info, sourceAsarHash);
    cleanAsarPath = retiredRes.cleanAsarPath;
    asarLocked = retiredRes.asarLocked;
  } else if (!cleanAsarPath) {
    cleanAsarPath = unpackSourcePath;
  }

  return {
    unpackedCount,
    patchResult,
    preservedDePatchFiles,
    cleanAsarPath,
    stampVersion,
    asarLocked,
    sourceAsarHash,
    sourceAsarSize,
    sourceAsarMtimeMs,
    sourceAsarMtimeSec,
    sourceAsarSig,
  };
}

function runDryRun() {
  const info = detectAntigravity();
  if (!info.found) {
    console.error("STATUS=ERROR");
    console.error("Antigravity installation not detected.");
    process.exit(1);
  }
  const pluginMeta = readPluginMeta();
  const preloadSnippet = buildPreloadSnippet(RESOURCES_SRC_DIR, pluginMeta);
  const tmpDryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-dryrun-"));
  try {
    try { fs.chmodSync(tmpDryRoot, 0o700); } catch (_ce) {}
    const tmpStage = path.join(tmpDryRoot, "stage");
    const { unpackedCount, patchResult, cleanAsarPath } = buildPatchedStaging(info, preloadSnippet, pluginMeta, tmpStage, { dryRun: true });
    console.log(`Dry-run source ASAR: ${cleanAsarPath}`);
    console.log(`Unpacked files: ${unpackedCount}, Patched files: ${patchResult.patchedFiles.length}, Warnings: ${patchResult.warnings.length}`);
    for (const w of patchResult.warnings) {
      console.warn(`WARNING (optional): ${w}`);
    }
    console.log("Syntax verification (vm.Script) PASSED.");
    console.log(patchResult.warnings.length > 0 ? "Dry-run PASSED (with optional warnings)." : "Dry-run PASSED.");
  } finally {
    try { fs.rmSync(tmpDryRoot, { recursive: true, force: true }); } catch (_e) {}
  }
}

function writeApplyRestartCmd(info, opts = {}) {
  if (process.platform !== "win32" || !info.exePath) return "";
  const outPath = opts.outPath || path.join(os.homedir(), "Desktop", "Rudex-Apply-Restart.cmd");
  const removeAsar = Boolean(opts.removeAsar);
  // Use `ping -n` instead of cmd `timeout` so detached stdio:"ignore" runs never abort early on Windows
  const safeExe = escapeWinBatchSetValue(info.exePath);
  const safeRes = escapeWinBatchSetValue(info.resourcesDir);
  const lines = [
    "@echo off",
    "chcp 65001 >nul",
    `set "AGY_EXE=${safeExe}"`,
    `set "RES_DIR=${safeRes}"`,
    "setlocal EnableDelayedExpansion",
    "echo Restarting Antigravity to apply Rudex...",
    "taskkill /IM Antigravity.exe >nul 2>&1",
    "ping -n 3 127.0.0.1 >nul",
    "taskkill /F /IM Antigravity.exe >nul 2>&1",
    "for /L %%I in (1,1,10) do (",
    '  tasklist /FI "IMAGENAME eq Antigravity.exe" 2>nul | find /I "Antigravity.exe" >nul',
    "  if errorlevel 1 goto after_exit",
    "  ping -n 2 127.0.0.1 >nul",
    ")",
    ":after_exit",
  ];
  if (removeAsar && info.resourcesDir) {
    lines.push(
      'if exist "!RES_DIR!\\app.asar.orig-*" if exist "!RES_DIR!\\app" if exist "!RES_DIR!\\app\\rudex-patch-meta.json" (',
      "  for /L %%R in (1,1,6) do (",
      '    if not exist "!RES_DIR!\\app.asar" goto launch_app',
      '    del /F /Q "!RES_DIR!\\app.asar" >nul 2>&1',
      '    if exist "!RES_DIR!\\app.asar" ping -n 2 127.0.0.1 >nul',
      "  )",
      ")"
    );
  }
  lines.push(
    ":launch_app",
    'set "ELECTRON_RUN_AS_NODE="',
    'set "ELECTRON_NO_ASAR="',
    'start "" "!AGY_EXE!"',
    "endlocal",
    'del "%~f0" >nul 2>&1',
    ""
  );
  const script = lines.join("\r\n");
  try {
    fs.writeFileSync(outPath, script, "utf8");
    return outPath;
  } catch (_e) {
    return "";
  }
}

const RESUME_CHAT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function writeResumeChatRequest(conversationId, opts = {}) {
  const id = String(conversationId || "").trim().toLowerCase();
  if (!RESUME_CHAT_UUID_RE.test(id)) return "";
  const userDataDir = opts.userDataDir || getUserDataDir();
  if (!userDataDir) return "";
  let route = typeof opts.route === "string"
    ? opts.route.replace(/[\r\n\0\u0001-\u001f\u007f]/g, "").replace(/([?&#](?:token|bootstrap|bootstrapToken)=[^&#]*)/gi, "").trim()
    : "";
  if (!route.startsWith("/") || route.startsWith("//") || !route.toLowerCase().includes(id)) {
    route = "";
    try {
      const chatsPath = path.join(userDataDir, "agy_studio_chats.json");
      if (fs.existsSync(chatsPath)) {
        const parsed = JSON.parse(fs.readFileSync(chatsPath, "utf8"));
        const saved = parsed && parsed.chats && parsed.chats[id] && typeof parsed.chats[id].lastRoute === "string"
          ? parsed.chats[id].lastRoute.trim()
          : "";
        if (saved.startsWith("/") && !saved.startsWith("//") && saved.toLowerCase().includes(id)) {
          route = saved.slice(0, 512);
        }
      }
    } catch (_e) {}
  }
  const now = Date.now();
  const ttlMs = Math.max(15000, Math.min(300000, Number(opts.ttlMs) || 120000));
  const outPath = path.join(userDataDir, "rudex_resume_chat.json");
  fs.mkdirSync(userDataDir, { recursive: true });
  const payload = JSON.stringify({ conversationId: id, route, createdAt: now, expiresAt: now + ttlMs });
  const tmpPath = `${outPath}.tmp-${process.pid}-${now}`;
  fs.writeFileSync(tmpPath, payload, process.platform === "win32" ? { encoding: "utf8" } : { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, outPath);
  return outPath;
}

function escapeJScriptString(val) {
  return String(val || "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/[^\x20-\x7E]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

function hasUninstallTombstone(opts = {}) {
  try {
    const tombs = resolveWatcherTombstonePaths(path.join(SCRIPTS_SRC_DIR, "install.js"), opts);
    if (tombs.pluginTomb && fs.existsSync(tombs.pluginTomb)) return true;
    if (tombs.udTomb && fs.existsSync(tombs.udTomb)) return true;
  } catch (_e) {}
  return false;
}

function spawnRecoveryHelperDetached(extraArgs, info) {
  if (process.env.RUDEX_SKIP_RECOVERY_NOTIFY === "1" || process.env.NODE_TEST_CONTEXT) return false;
  try {
    const recoveryJs = path.join(SCRIPTS_SRC_DIR, "rudex-recovery.js");
    if (!fs.existsSync(recoveryJs)) return false;
    const userDataDir = getUserDataDir();
    const childEnv = Object.assign({}, process.env, {
      ELECTRON_RUN_AS_NODE: "1",
      ELECTRON_NO_ASAR: "1",
      AGY_STUDIO_USER_DATA: userDataDir,
      RUDEX_PLUGIN_DIR: PLUGIN_ROOT,
    });
    if (info && info.resourcesDir) childEnv.ANTIGRAVITY_RESOURCES_DIR = info.resourcesDir;
    const argsList = [recoveryJs].concat(Array.isArray(extraArgs) ? extraArgs : []);
    if (process.platform === "win32") {
      try {
        const updaterCore = require("./updater-core.js");
        if (updaterCore && typeof updaterCore.spawnSilentWindowsCommand === "function") {
          const ok = updaterCore.spawnSilentWindowsCommand(process.execPath, argsList, {
            env: childEnv,
            envPatch: {
              ELECTRON_RUN_AS_NODE: "1",
              ELECTRON_NO_ASAR: "1",
              AGY_STUDIO_USER_DATA: userDataDir,
              RUDEX_PLUGIN_DIR: PLUGIN_ROOT,
              ANTIGRAVITY_RESOURCES_DIR: (info && info.resourcesDir) || "",
            },
          });
          if (ok) return true;
        }
      } catch (_wErr) {}
    }
    const child = spawn(process.execPath, argsList, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: childEnv,
    });
    if (child && typeof child.on === "function") child.on("error", () => {});
    if (child && typeof child.unref === "function") child.unref();
    return true;
  } catch (_e) {
    return false;
  }
}

/**
 * Spawns a detached, delayed Antigravity restart helper (explicit CLI `--relaunch` only).
 * Always waits `delaySec` (2..30, default 5) so the caller can finish printing/flushing output first.
 */
function scheduleDetachedRelaunch(opts = {}) {
  const platform = opts.platform || process.platform;
  const parsedDelay = Number(opts.delaySec);
  const delaySec = Number.isFinite(parsedDelay) ? Math.max(2, Math.min(30, Math.round(parsedDelay))) : 5;
  const info = opts.info || detectAntigravity();
  const exePath = String(opts.exePath || (info && info.exePath) || "").trim();
  const appBundlePath = String(opts.appBundlePath || (info && info.appBundlePath) || "").trim();
  let activatorPath = String(opts.activatorPath || "").trim();
  // Auto-arm atomic staged-patch activation on explicit --relaunch ONLY when staged patch metadata strictly matches live app.asar
  const hasStagedPatchPending = Boolean(
    info &&
    info.found &&
    info.asarPath &&
    info.appDir &&
    fs.existsSync(info.asarPath) &&
    Array.isArray(info.backups) &&
    info.backups.length > 0 &&
    !hasUninstallTombstone(opts.userDataDir ? { userDataDir: opts.userDataDir } : {}) &&
    (() => {
      try {
        const metaPath = path.join(info.appDir, PATCH_META_FILENAME);
        if (!fs.existsSync(metaPath)) return false;
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf8").replace(/^\uFEFF/, ""));
        if (!meta || typeof meta !== "object") return false;
        if (info.appVersion && meta.appVersion && String(meta.appVersion).trim() !== String(info.appVersion).trim()) {
          return false;
        }
        if (meta.sourceAsarSize > 0) {
          const ast = fs.statSync(info.asarPath);
          if (ast.size !== meta.sourceAsarSize) return false;
          if (meta.sourceAsarMtimeSec > 0 && Math.abs(Math.floor(ast.mtimeMs / 1000) - meta.sourceAsarMtimeSec) > 2) {
            return false;
          }
        } else if (meta.sourceAsarSig && typeof info.appVersion === "string" && !String(meta.sourceAsarSig).startsWith(`${info.appVersion}:`)) {
          return false;
        }
        return true;
      } catch (_me) {
        return false;
      }
    })()
  );
  if (!activatorPath && platform === "win32" && hasStagedPatchPending) {
    try {
      activatorPath = writeApplyRestartCmd(info, {
        outPath: path.join(os.tmpdir(), `rudex-activate-${Date.now()}.cmd`),
        removeAsar: true,
      }) || "";
    } catch (_actErr) {}
  }
  const rawResume = String(opts.resumeChat || "").trim();
  const resumeId = rawResume.toLowerCase() === "auto"
    ? String((opts.env || process.env).ANTIGRAVITY_CONVERSATION_ID || "").trim().toLowerCase()
    : rawResume.toLowerCase();
  let resumePath = "";
  if (resumeId && RESUME_CHAT_UUID_RE.test(resumeId)) {
    try { resumePath = writeResumeChatRequest(resumeId, { userDataDir: opts.userDataDir, route: opts.route }); } catch (_e) {}
  }
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  if (platform === "win32") {
    if (!activatorPath && !exePath) return { ok: false, error: "EXE_NOT_FOUND" };
    const wscriptExe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "wscript.exe");
    const scriptPath = path.join(os.tmpdir(), `rudex-restart-${suffix}.js`);
    const lines = [
      "var fso = new ActiveXObject('Scripting.FileSystemObject');",
      "var sh = new ActiveXObject('WScript.Shell');",
      `var delayMs = ${delaySec * 1000};`,
      `var agyExe = "${escapeJScriptString(exePath)}";`,
      `var actCmd = "${escapeJScriptString(activatorPath)}";`,
      "function countAgy() { try { var wmi = GetObject('winmgmts:{impersonationLevel=impersonate}!\\\\\\\\.\\\\root\\\\cimv2'); return wmi.ExecQuery(\"SELECT ProcessId FROM Win32_Process WHERE Name = 'Antigravity.exe' AND NOT CommandLine LIKE '%sidecar_sdk%' AND NOT CommandLine LIKE '%--import=%' AND NOT CommandLine LIKE '%install.js%' AND (CommandLine LIKE '%--type=renderer%' OR CommandLine LIKE '%--type=gpu-process%' OR CommandLine LIKE '%--app-path=%' OR NOT CommandLine LIKE '%--type=%')\").Count; } catch (e) { return 0; } }",
      "try {",
      "  WScript.Sleep(delayMs);",
      "  if (actCmd && fso.FileExists(actCmd)) {",
      "    sh.Run('cmd.exe /d /s /c \"\"' + actCmd + '\"\"', 0, false);",
      "  } else {",
      "    try { sh.Run('taskkill /IM Antigravity.exe', 0, true); } catch (e) {}",
      "    for (var w = 0; w < 8; w++) { if (countAgy() === 0) break; WScript.Sleep(500); }",
      "    if (countAgy() > 0) { try { sh.Run('taskkill /F /IM Antigravity.exe', 0, true); } catch (e) {} }",
      "    for (var i = 0; i < 15; i++) { if (countAgy() === 0) break; WScript.Sleep(600); }",
      "    WScript.Sleep(500);",
      "    if (agyExe && fso.FileExists(agyExe)) { try { sh.Environment('Process').Remove('ELECTRON_RUN_AS_NODE'); } catch (e1) { try { sh.Environment('Process')('ELECTRON_RUN_AS_NODE') = ''; } catch (e1b) {} } try { sh.Environment('Process').Remove('ELECTRON_NO_ASAR'); } catch (e2) { try { sh.Environment('Process')('ELECTRON_NO_ASAR') = ''; } catch (e2b) {} } sh.Run('\"' + agyExe + '\"', 1, false); }",
      "  }",
      "} catch (e) {} finally { try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {} }",
      "",
    ];
    fs.writeFileSync(scriptPath, lines.join("\r\n"), "ascii");
    const cmdLine = `"${wscriptExe}" //B //Nologo //E:JScript "${scriptPath}"`;
    let launched = false;
    let pid = 0;
    try {
      const psEsc = cmdLine.replace(/'/g, "''");
      const r = spawnSync(
        "powershell",
        ["-NoProfile", "-NonInteractive", "-Command", `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '${psEsc}' }; if ($r.ReturnValue -eq 0) { Write-Output $r.ProcessId } else { exit 1 }`],
        { encoding: "utf8", windowsHide: true, timeout: 4000 }
      );
      if (r && r.status === 0) {
        launched = true;
        pid = Number(String(r.stdout || "").trim()) || 0;
      }
    } catch (_e) {}
    if (!launched) {
      const cleanEnv = Object.assign({}, process.env);
      delete cleanEnv.ELECTRON_RUN_AS_NODE;
      delete cleanEnv.ELECTRON_NO_ASAR;
      const child = spawn(wscriptExe, ["//B", "//Nologo", "//E:JScript", scriptPath], { detached: true, stdio: "ignore", windowsHide: true, env: cleanEnv });
      if (child && typeof child.on === "function") child.on("error", () => {});
      pid = child && child.pid ? child.pid : 0;
      if (child && typeof child.unref === "function") child.unref();
    }
    return { ok: true, delaySec, pid, scriptPath, resumeChat: resumePath ? resumeId : "" };
  }
  const posixRetireAsar = hasStagedPatchPending && info && info.asarPath
    ? `if [ -d ${posixShellQuote(info.appDir)} ] && [ -f ${posixShellQuote(info.asarPath)} ]; then rm -f ${posixShellQuote(info.asarPath)} >/dev/null 2>&1 || true; fi; `
    : "";
  const shCmd = platform === "darwin"
    ? `sleep ${delaySec}; osascript -e 'if application "Antigravity" is running then tell application "Antigravity" to quit' >/dev/null 2>&1 || true; osascript -e 'if application "Google Antigravity" is running then tell application "Google Antigravity" to quit' >/dev/null 2>&1 || true; i=0; while [ "$i" -lt 20 ] && { pgrep -x Antigravity >/dev/null 2>&1 || pgrep -x "Google Antigravity" >/dev/null 2>&1 || pgrep -x "Google Antigravi" >/dev/null 2>&1; }; do sleep 0.5; i=$((i+1)); done; pkill -KILL -x Antigravity >/dev/null 2>&1 || true; pkill -KILL -x "Google Antigravity" >/dev/null 2>&1 || true; pkill -KILL -x "Google Antigravi" >/dev/null 2>&1 || true; sleep 0.5; ${posixRetireAsar}open -a ${posixShellQuote(appBundlePath || "Antigravity")} >/dev/null 2>&1 || true`
    : (exePath
      ? `sleep ${delaySec}; pkill -TERM -x antigravity >/dev/null 2>&1 || true; pkill -TERM -x Antigravity >/dev/null 2>&1 || true; i=0; while [ "$i" -lt 16 ] && { pgrep -x antigravity >/dev/null 2>&1 || pgrep -x Antigravity >/dev/null 2>&1; }; do sleep 0.5; i=$((i+1)); done; pkill -KILL -x antigravity >/dev/null 2>&1 || true; pkill -KILL -x Antigravity >/dev/null 2>&1 || true; sleep 0.5; ${posixRetireAsar}env -u ELECTRON_RUN_AS_NODE -u ELECTRON_NO_ASAR nohup ${posixShellQuote(exePath)} >/dev/null 2>&1 &`
      : "");
  if (!shCmd) return { ok: false, error: "EXE_NOT_FOUND" };
  const cleanPosixEnv = Object.assign({}, process.env);
  delete cleanPosixEnv.ELECTRON_RUN_AS_NODE;
  delete cleanPosixEnv.ELECTRON_NO_ASAR;
  const child = spawn("/bin/sh", ["-c", shCmd], { detached: true, stdio: "ignore", env: cleanPosixEnv });
  if (child && typeof child.on === "function") child.on("error", () => {});
  const pid = child && child.pid ? child.pid : 0;
  if (child && typeof child.unref === "function") child.unref();
  return { ok: true, delaySec, pid, resumeChat: resumePath ? resumeId : "" };
}

/**
 * Passive Windows exit watcher: NEVER kills Antigravity.exe.
 * Waits until Antigravity exits cleanly on its own, then removes the unlocked stale app.asar.
 * Uses `ping -n` (never cmd timeout) so it works reliably when spawned with stdio:"ignore".
 */
function resolveWatcherTombstonePaths(installJs, opts = {}) {
  let pluginDir = opts && opts.pluginDir ? path.resolve(opts.pluginDir) : "";
  if (!pluginDir && installJs) {
    const norm = path.resolve(installJs);
    const tail = `${path.sep}skills${path.sep}rudex${path.sep}scripts${path.sep}install.js`;
    if (norm.toLowerCase().endsWith(tail.toLowerCase())) {
      pluginDir = norm.slice(0, norm.length - tail.length);
    }
  }
  if (!pluginDir) {
    pluginDir = path.join(os.homedir(), ".gemini", "config", "plugins", "rudex");
  }
  const udDir = opts && opts.userDataDir ? path.resolve(opts.userDataDir) : getUserDataDir();
  return {
    pluginTomb: path.join(pluginDir, ".rudex-uninstalled"),
    udTomb: udDir ? path.join(udDir, "rudex_uninstalled.flag") : "",
  };
}

/**
 * Invisible WSH JScript passive exit watcher (runs under wscript.exe WINDOWS_GUI subsystem).
 * - NEVER opens a console, cmd.exe, PowerShell, or Windows Terminal window.
 * - NEVER kills Antigravity.exe, NEVER calls WScript.Quit inside try/finally (guarantees lock cleanup).
 * - Counts UI/main Antigravity.exe processes including `Antigravity.exe --updated` while ignoring sidecars.
 * - No !exists(metaPath) abort during wait loop; checks staged app dir + backup only right before deleting app.asar.
 * - If app.asar changes after staging, waits for installer exit + >=3s stability and silently re-layers Rudex.
 */
function resolvePrivateWindowsWatcherDir(opts = {}) {
  const candidates = [];
  if (opts && opts.watcherDir) candidates.push(path.resolve(opts.watcherDir));
  const ud = (opts && opts.userDataDir) || getUserDataDir(process.env, "win32");
  if (ud) candidates.push(path.join(path.resolve(ud), "rudex-watchers"));
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const st = fs.lstatSync(dir);
      if (st.isDirectory() && !st.isSymbolicLink()) return dir;
    } catch (_e) {}
  }
  return fs.mkdtempSync(path.join(os.tmpdir(), "rudex-act-"));
}

function writeOnExitActivateWsh(info, opts = {}) {
  if (process.platform !== "win32" || !info || !info.resourcesDir) return "";
  const privDir = (!opts.outPath || !opts.lockPath) ? resolvePrivateWindowsWatcherDir(opts) : "";
  const uniqTok = (!opts.outPath || !opts.lockPath) ? `${process.pid}-${crypto.randomBytes(6).toString("hex")}` : "";
  const hasExplicitOut = Boolean(opts.outPath);
  const outPath = opts.outPath || path.join(privDir, `rudex-on-exit-activate-${uniqTok}.js`);
  const lockPath = opts.lockPath || path.join(privDir, `rudex-on-exit-activate-${uniqTok}.lock`);
  const installJs = opts.installJs || path.join(os.homedir(), ".gemini", "config", "plugins", "rudex", "skills", "rudex", "scripts", "install.js");
  const tombs = resolveWatcherTombstonePaths(installJs, opts);
  const pluginDir = opts.pluginDir ? path.resolve(opts.pluginDir) : path.dirname(tombs.pluginTomb || path.join(os.homedir(), ".gemini", "config", "plugins", "rudex", ".rudex-uninstalled"));
  const udDir = opts.userDataDir ? path.resolve(opts.userDataDir) : (tombs.udTomb ? path.dirname(tombs.udTomb) : "");
  const logPath = udDir ? path.join(udDir, "logs", "rudex-repatch.log") : "";
  const exePath = (info && info.exePath) || "";
  const expectedSize = Number(opts.expectedAsarSize) || 0;
  const expectedMtimeSec = Number(opts.expectedAsarMtimeSec) || 0;
  const lines = [
    "var fso = new ActiveXObject('Scripting.FileSystemObject');",
    "var sh = new ActiveXObject('WScript.Shell');",
    `var resDir = ${wshEscapeJsString(info.resourcesDir)};`,
    `var lockFile = ${wshEscapeJsString(lockPath)};`,
    `var installJs = ${wshEscapeJsString(installJs)};`,
    `var pluginDir = ${wshEscapeJsString(pluginDir)};`,
    `var udDir = ${wshEscapeJsString(udDir)};`,
    `var logFile = ${wshEscapeJsString(logPath)};`,
    `var agyExe = ${wshEscapeJsString(exePath)};`,
    `var pluginTomb = ${wshEscapeJsString(tombs.pluginTomb)};`,
    `var udTomb = ${wshEscapeJsString(tombs.udTomb)};`,
    `var expectedSize = ${expectedSize};`,
    `var expectedMtimeSec = ${expectedMtimeSec};`,
    "var asarPath = resDir + '\\\\app.asar';",
    "var appDir = resDir + '\\\\app';",
    "function logLine(msg) {",
    "  try {",
    "    if (!logFile) return;",
    "    var ld = fso.GetParentFolderName(logFile);",
    "    if (ld && !fso.FolderExists(ld)) fso.CreateFolder(ld);",
    "    if (fso.FileExists(logFile) && fso.GetFile(logFile).Size > 65536) {",
    "      try { fso.DeleteFile(logFile, true); } catch (e0) {}",
    "    }",
    "    var ts = fso.OpenTextFile(logFile, 8, true);",
    "    ts.WriteLine('[' + new Date().toUTCString() + '] wsh-on-exit: ' + msg);",
    "    ts.Close();",
    "  } catch (e) {}",
    "}",
    "function hasTombstone() {",
    "  try { if (pluginTomb && fso.FileExists(pluginTomb)) return true; } catch (e) {}",
    "  try { if (udTomb && fso.FileExists(udTomb)) return true; } catch (e) {}",
    "  return false;",
    "}",
    "function countProcs(query) {",
    "  try {",
    "    var wmi = GetObject('winmgmts:{impersonationLevel=impersonate}!\\\\\\\\.\\\\root\\\\cimv2');",
    "    var res = wmi.ExecQuery(query);",
    "    return res.Count;",
    "  } catch (e) { return -1; }",
    "}",
    "function isInstallerRunning() {",
    "  return countProcs(\"SELECT ProcessId FROM Win32_Process WHERE Name LIKE 'Antigravity-%' OR CommandLine LIKE '%antigravity-updater%'\") > 0;",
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
    "function fileStamp(p) {",
    "  try {",
    "    if (!fso.FileExists(p)) return '';",
    "    var f = fso.GetFile(p);",
    "    return String(f.Size) + ':' + String(Math.floor(new Date(f.DateLastModified).getTime() / 1000));",
    "  } catch (e) { return ''; }",
    "}",
    "function runHiddenInstall() {",
    "  if (hasTombstone() || !fso.FileExists(installJs)) return;",
    "  var env = sh.Environment('Process');",
    "  env('ELECTRON_RUN_AS_NODE') = '1';",
    "  env('ELECTRON_NO_ASAR') = '1';",
    "  env('ANTIGRAVITY_RESOURCES_DIR') = resDir;",
    "  if (udDir) env('AGY_STUDIO_USER_DATA') = udDir;",
    "  if (pluginDir) env('RUDEX_PLUGIN_DIR') = pluginDir;",
    "  if (logFile) env('RUDEX_REPATCH_LOG') = logFile;",
    "  var runner = (agyExe && fso.FileExists(agyExe)) ? ('\"' + agyExe + '\"') : 'node';",
    "  var rc = -1;",
    "  try { rc = sh.Run(runner + ' \"' + installJs + '\" --no-sync-plugin', 0, true); } catch (er) { logLine('run error: ' + er.message); }",
    "  logLine('re-layer install.js rc=' + rc);",
    "}",
    "function refreshExpectedFromLock() {",
    "  try {",
    "    if (!lockFile || !fso.FileExists(lockFile)) return;",
    "    var ts = fso.OpenTextFile(lockFile, 1, false);",
    "    var raw = ts.AtEndOfStream ? '' : String(ts.ReadAll()).replace(/[\\r\\n\\s]+/g, '');",
    "    ts.Close();",
    "    var bar = raw.indexOf('|');",
    "    if (bar < 0) return;",
    "    var parts = raw.slice(bar + 1).split(':');",
    "    if (parts.length >= 2) {",
    "      var ns = parseInt(parts[0], 10);",
    "      var nm = parseInt(parts[1], 10);",
    "      if (!isNaN(ns) && ns >= 0) expectedSize = ns;",
    "      if (!isNaN(nm) && nm >= 0) expectedMtimeSec = nm;",
    "    }",
    "  } catch (e) {}",
    "}",
    "function countUiProcs() {",
    "  return countProcs(\"SELECT ProcessId FROM Win32_Process WHERE Name = 'Antigravity.exe' AND NOT CommandLine LIKE '%sidecar_sdk%' AND NOT CommandLine LIKE '%--import=%' AND NOT CommandLine LIKE '%install.js%' AND (CommandLine LIKE '%--type=renderer%' OR CommandLine LIKE '%--type=gpu-process%' OR CommandLine LIKE '%--app-path=%' OR NOT CommandLine LIKE '%--type=%')\");",
    "}",
    "var isDup = false;",
    "try {",
    "  var dup = countProcs(\"SELECT ProcessId FROM Win32_Process WHERE Name = 'wscript.exe' AND CommandLine LIKE '%rudex-on-exit-activate%' AND CommandLine LIKE '%.js%'\");",
    "  if (dup > 1) {",
    "    isDup = true;",
    "  } else {",
    "    for (var i = 0; i < 21600; i++) {",
    "      if (hasTombstone() || !fso.FileExists(asarPath)) break;",
    "      var running = countUiProcs();",
    "      if (running === 0 && !isInstallerRunning()) {",
    "        WScript.Sleep(350);",
    "        if (countUiProcs() !== 0 || isInstallerRunning()) continue;",
    "        if (hasTombstone() || !fso.FileExists(asarPath)) break;",
    "        refreshExpectedFromLock();",
    "        var curChanged = false;",
    "        if (expectedSize > 0) {",
    "          try {",
    "            var af = fso.GetFile(asarPath);",
    "            var curM = Math.floor(new Date(af.DateLastModified).getTime() / 1000);",
    "            if (af.Size !== expectedSize || (expectedMtimeSec > 0 && curM !== expectedMtimeSec)) curChanged = true;",
    "          } catch (e) {}",
    "        }",
    "        if (curChanged) {",
    "          if (!hasTombstone() && fso.FileExists(lockFile)) {",
    "            var s1 = fileStamp(asarPath);",
    "            WScript.Sleep(1500);",
    "            var s2 = fileStamp(asarPath);",
    "            WScript.Sleep(1500);",
    "            var s3 = fileStamp(asarPath);",
    "            if (!hasTombstone() && s1 && s1 === s2 && s2 === s3 && !isInstallerRunning() && countUiProcs() === 0 && fso.FileExists(lockFile)) {",
    "              logLine('app.asar changed after staging (' + s1 + '), re-layering');",
    "              runHiddenInstall();",
    "            }",
    "          }",
    "        } else if (!hasTombstone() && fso.FileExists(lockFile) && fso.FolderExists(appDir) && hasOrigBackup(resDir)) {",
    "          for (var r = 0; r < 10; r++) {",
    "            if (hasTombstone() || !fso.FileExists(asarPath)) break;",
    "            try { fso.DeleteFile(asarPath, true); } catch (e) {}",
    "            if (fso.FileExists(asarPath)) WScript.Sleep(300);",
    "          }",
    "          logLine('retired app.asar on exit remaining=' + fso.FileExists(asarPath));",
    "        }",
    "        break;",
    "      }",
    "      WScript.Sleep(500);",
    "    }",
    "  }",
    "} catch (e) {",
    "  logLine('fatal: ' + e.message);",
    "} finally {",
    "  if (!isDup) {",
    "    try { if (fso.FileExists(lockFile)) fso.DeleteFile(lockFile, true); } catch (e1) {}",
    "  }",
    "  try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {}",
    "}",
    "",
  ];
  try {
    if (hasExplicitOut) {
      try {
        const lst = fs.lstatSync(outPath);
        if (lst.isSymbolicLink()) return "";
        fs.unlinkSync(outPath);
      } catch (_le) {}
    }
    fs.writeFileSync(outPath, lines.join("\r\n"), { encoding: "ascii", flag: "wx" });
    return outPath;
  } catch (_e) {
    return "";
  }
}

function isRootOwnedSafePath(targetPath) {
  if (!targetPath || process.platform === "win32") return false;
  try {
    let cur = path.resolve(targetPath);
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const st = fs.lstatSync(cur);
      if (st.isSymbolicLink()) return false;
      if (st.uid !== 0) return false;
      if ((st.mode & 0o022) !== 0) return false;
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
    return true;
  } catch (_e) {
    return false;
  }
}

function resolvePrivatePosixWatcherDir(opts = {}) {
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  if (opts.watcherDir) {
    fs.mkdirSync(opts.watcherDir, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(opts.watcherDir, 0o700); } catch (_c) {}
    return opts.watcherDir;
  }
  if (!isRoot) {
    try {
      const candidate = path.join(getUserDataDir(), "rudex-watchers");
      fs.mkdirSync(candidate, { recursive: true, mode: 0o700 });
      try { fs.chmodSync(candidate, 0o700); } catch (_c) {}
      const st = fs.lstatSync(candidate);
      if (st.isDirectory() && !st.isSymbolicLink()) {
        if (typeof process.getuid !== "function" || st.uid === process.getuid()) {
          return candidate;
        }
      }
    } catch (_e) {}
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), isRoot ? "rudex-act-root-" : "rudex-act-"));
  try { fs.chmodSync(tmpDir, 0o700); } catch (_c) {}
  return tmpDir;
}

function writeOnExitActivatePosix(info, opts = {}) {
  if (!info || !info.resourcesDir) return "";
  const installJs = opts.installJs || path.join(os.homedir(), ".gemini", "config", "plugins", "rudex", "skills", "rudex", "scripts", "install.js");
  const isExeFile = Boolean(
    info.exePath &&
    (() => {
      try { return fs.statSync(info.exePath).isFile(); } catch (_e) { return false; }
    })()
  );
  const runnerBin = isExeFile ? info.exePath : process.execPath;

  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  if (isRoot && (!isRootOwnedSafePath(installJs) || !isRootOwnedSafePath(runnerBin))) {
    console.warn(
      "[Rudex] Refusing to create deferred root on-exit activator because target script/runtime is not strictly root-owned and non-writable by group/other. Close Antigravity and re-run the installer."
    );
    return "";
  }

  let outPath = opts.outPath || "";
  let lockPath = opts.lockPath || "";
  if (!outPath || !lockPath) {
    try {
      const privDir = resolvePrivatePosixWatcherDir(opts);
      const token = crypto.randomBytes(6).toString("hex");
      if (!outPath) outPath = path.join(privDir, `rudex-on-exit-activate-${token}.sh`);
      if (!lockPath) lockPath = path.join(privDir, "rudex-on-exit-activate.lock");
    } catch (_dirErr) {
      return "";
    }
  }
  const expectedSize = Number(opts.expectedAsarSize) || 0;
  const expectedMtimeSec = Number(opts.expectedAsarMtimeSec) || 0;
  const tombs = resolveWatcherTombstonePaths(installJs, opts);
  const udDir = opts.userDataDir ? path.resolve(opts.userDataDir) : (tombs.udTomb ? path.dirname(tombs.udTomb) : "");
  const logPath = udDir ? path.join(udDir, "logs", "rudex-repatch.log") : "";
  const q = posixShellQuote;
  const lines = [
    "#!/bin/sh",
    `RES_DIR=${q(info.resourcesDir)}`,
    `ASAR_PATH=${q(info.asarPath)}`,
    `APP_DIR=${q(info.appDir)}`,
    `LOCK_FILE=${q(lockPath)}`,
    `INSTALL_JS=${q(installJs)}`,
    `UD_DIR=${q(udDir)}`,
    `LOG_FILE=${q(logPath)}`,
    `RUNNER_BIN=${q(runnerBin)}`,
    `PLUGIN_DIR=${q(opts.pluginDir || process.env.RUDEX_PLUGIN_DIR || "")}`,
    `AGY_CFG_DIR=${q(opts.agyConfigDir || process.env.RUDEX_AGY_CONFIG_DIR || "")}`,
    `PLUGIN_TOMB=${q(tombs.pluginTomb)}`,
    `UD_TOMB=${q(tombs.udTomb)}`,
    `EXPECTED_SIZE=${expectedSize}`,
    `EXPECTED_MTIME=${expectedMtimeSec}`,
    `SELF_PATH=${q(outPath)}`,
    "cleanup() {",
    '  rm -f "$LOCK_FILE" "$SELF_PATH" 2>/dev/null || true',
    "}",
    "trap cleanup EXIT INT TERM",
    "has_tombstone() {",
    '  [ -n "$PLUGIN_TOMB" ] && [ -f "$PLUGIN_TOMB" ] && return 0',
    '  [ -n "$UD_TOMB" ] && [ -f "$UD_TOMB" ] && return 0',
    "  return 1",
    "}",
    "is_running() {",
    '  pgrep -x "Antigravity" >/dev/null 2>&1 || pgrep -x "antigravity" >/dev/null 2>&1 || pgrep -x "Google Antigravity" >/dev/null 2>&1 || pgrep -x "Google Antigravi" >/dev/null 2>&1 || pgrep -f "[/]Contents/MacOS/Google Antigravity" >/dev/null 2>&1',
    "}",
    "file_size() {",
    '  wc -c < "$1" 2>/dev/null | tr -d " \\t\\r\\n"',
    "}",
    "file_mtime() {",
    '  stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null || echo 0',
    "}",
    "has_orig_backup() {",
    '  for _bf in "$RES_DIR"/app.asar.orig-*; do',
    '    [ -s "$_bf" ] && return 0',
    "  done",
    "  return 1",
    "}",
    "i=0",
    "while [ $i -lt 7200 ]; do",
    "  has_tombstone && break",
    '  [ ! -f "$ASAR_PATH" ] && break',
    "  if ! is_running; then",
    "    sleep 1",
    "    is_running && continue",
    "    has_tombstone && break",
    '    [ ! -f "$ASAR_PATH" ] && break',
    '    [ ! -f "$LOCK_FILE" ] && break',
    "    CUR_CHANGED=0",
    '    if [ "$EXPECTED_SIZE" -gt 0 ] 2>/dev/null; then',
    '      CUR_SIZE="$(file_size "$ASAR_PATH")"',
    '      CUR_MTIME="$(file_mtime "$ASAR_PATH")"',
    '      if [ "$CUR_SIZE" != "$EXPECTED_SIZE" ] || { [ "$EXPECTED_MTIME" -gt 0 ] 2>/dev/null && [ "$CUR_MTIME" != "$EXPECTED_MTIME" ]; }; then',
    "        CUR_CHANGED=1",
    "      fi",
    "    fi",
    '    if [ "$CUR_CHANGED" -eq 1 ]; then',
    '      S1="$(file_size "$ASAR_PATH"):$(file_mtime "$ASAR_PATH")"',
    "      sleep 3",
    '      S2="$(file_size "$ASAR_PATH"):$(file_mtime "$ASAR_PATH")"',
    '      if ! has_tombstone && [ -n "$S1" ] && [ "$S1" = "$S2" ] && ! is_running && [ -f "$LOCK_FILE" ] && [ -f "$INSTALL_JS" ]; then',
    '        if [ -n "$LOG_FILE" ]; then',
    '          mkdir -p "$(dirname -- "$LOG_FILE")" 2>/dev/null || true',
    '          ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 ANTIGRAVITY_RESOURCES_DIR="$RES_DIR" AGY_STUDIO_USER_DATA="$UD_DIR" RUDEX_PLUGIN_DIR="$PLUGIN_DIR" RUDEX_AGY_CONFIG_DIR="$AGY_CFG_DIR" RUDEX_REPATCH_LOG="$LOG_FILE" "$RUNNER_BIN" "$INSTALL_JS" --no-sync-plugin >>"$LOG_FILE" 2>&1 || true',
    "        else",
    '          ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 ANTIGRAVITY_RESOURCES_DIR="$RES_DIR" AGY_STUDIO_USER_DATA="$UD_DIR" RUDEX_PLUGIN_DIR="$PLUGIN_DIR" RUDEX_AGY_CONFIG_DIR="$AGY_CFG_DIR" "$RUNNER_BIN" "$INSTALL_JS" --no-sync-plugin >/dev/null 2>&1 || true',
    "        fi",
    "      fi",
    '    elif ! has_tombstone && [ -f "$LOCK_FILE" ] && has_orig_backup && [ -d "$APP_DIR" ]; then',
    '      rm -f "$ASAR_PATH" 2>/dev/null || true',
    "    fi",
    "    break",
    "  fi",
    "  sleep 1",
    "  i=$((i + 1))",
    "done",
    "",
  ];
  try {
    fs.writeFileSync(outPath, lines.join("\n"), { encoding: "utf8", mode: 0o700, flag: "wx" });
    try { fs.chmodSync(outPath, 0o700); } catch (_c) {}
    return outPath;
  } catch (_e) {
    return "";
  }
}

function spawnOnExitActivatorIfNeeded(info, extraOpts = {}) {
  if (!info || !info.resourcesDir) return false;
  if (process.platform !== "win32") {
    const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
    const installJs = extraOpts.installJs || path.join(os.homedir(), ".gemini", "config", "plugins", "rudex", "skills", "rudex", "scripts", "install.js");
    if (isRoot && !isRootOwnedSafePath(installJs)) {
      console.warn(
        "[Rudex] Skipping deferred root on-exit activator (install.js is user-writable). Close Antigravity and re-run install.sh."
      );
      return false;
    }
    try {
      const privDir = resolvePrivatePosixWatcherDir(extraOpts);
      const lockPath = path.join(privDir, "rudex-on-exit-activate.lock");
      try {
        const st = fs.lstatSync(lockPath);
        if (!st.isSymbolicLink() && Date.now() - st.mtimeMs < 90 * 60 * 1000) {
          return true;
        }
        try { fs.unlinkSync(lockPath); } catch (_ul) {}
      } catch (_le) {}
      try {
        for (const ent of fs.readdirSync(privDir)) {
          if (!/^rudex-on-exit-activate-[0-9a-f]+\.lock$/i.test(ent)) continue;
          const existingLock = path.join(privDir, ent);
          const existingSh = existingLock.replace(/\.lock$/i, ".sh");
          try {
            const st = fs.lstatSync(existingLock);
            if (!st.isSymbolicLink() && fs.existsSync(existingSh) && Date.now() - st.mtimeMs < 90 * 60 * 1000) {
              return true;
            }
          } catch (_le) {}
        }
      } catch (_re) {}
      const token = crypto.randomBytes(6).toString("hex");
      const shTarget = path.join(privDir, `rudex-on-exit-activate-${token}.sh`);
      fs.writeFileSync(lockPath, String(Date.now()), { encoding: "utf8", mode: 0o600, flag: "wx" });
      const shPath = writeOnExitActivatePosix(info, {
        outPath: shTarget,
        lockPath,
        installJs,
        userDataDir: extraOpts.userDataDir || getUserDataDir(),
        pluginDir: extraOpts.pluginDir || process.env.RUDEX_PLUGIN_DIR || "",
        agyConfigDir: extraOpts.agyConfigDir || process.env.RUDEX_AGY_CONFIG_DIR || "",
        expectedAsarSize: extraOpts.expectedAsarSize || 0,
        expectedAsarMtimeSec: extraOpts.expectedAsarMtimeSec || 0,
      });
      if (!shPath || !fs.existsSync(shPath)) {
        try { fs.unlinkSync(lockPath); } catch (_ul) {}
        return false;
      }
      const child = spawn("/bin/sh", [shPath], { detached: true, stdio: "ignore" });
      if (child && typeof child.on === "function") child.on("error", () => {});
      if (child && typeof child.unref === "function") child.unref();
      return true;
    } catch (_e) {
      return false;
    }
  }
  const expectedStamp = `${Number(extraOpts.expectedAsarSize) || 0}:${Number(extraOpts.expectedAsarMtimeSec) || 0}`;
  let privWinDir = "";
  try {
    privWinDir = resolvePrivateWindowsWatcherDir(extraOpts);
  } catch (_de) {
    return false;
  }
  const sharedLockPath = path.join(privWinDir, "rudex-on-exit-activate.lock");
  const stampPayload = `${Date.now()}|${expectedStamp}`;
  const writeLockNoSymlink = (lp, content) => {
    try {
      const lst = fs.lstatSync(lp);
      if (lst.isSymbolicLink()) return false;
    } catch (_ne) {}
    writeFileAtomicUtf8(lp, content, { mode: 0o600 });
    return true;
  };
  let hadFreshLock = false;
  let hasLiveScript = false;
  try {
    const ents = fs.readdirSync(privWinDir);
    // Prune orphaned watcher/toast scripts older than 2 hours so rudex-watchers/ stays tidy
    const nowPrune = Date.now();
    for (const ent of ents) {
      if (!/^rudex-(?:on-exit-activate|recovery-toast)-[0-9a-z-]+\.js$/i.test(ent)) continue;
      try {
        const fp = path.join(privWinDir, ent);
        const st = fs.lstatSync(fp);
        if (!st.isSymbolicLink() && nowPrune - (st.mtimeMs || 0) > 2 * 60 * 60 * 1000) {
          fs.unlinkSync(fp);
        }
      } catch (_pr) {}
    }
    const freshEnts = fs.readdirSync(privWinDir);
    hasLiveScript = freshEnts.some((e) => /^rudex-on-exit-activate(?:-[0-9a-z-]+)?\.js$/i.test(e));
    for (const ent of freshEnts) {
      if (!/^rudex-on-exit-activate(?:-[0-9a-z-]+)?\.lock$/i.test(ent)) continue;
      const existingLock = path.join(privWinDir, ent);
      const isShared = existingLock.toLowerCase() === sharedLockPath.toLowerCase();
      const existingWsh = isShared ? "" : existingLock.replace(/\.lock$/i, ".js");
      try {
        const st = fs.lstatSync(existingLock);
        if (st.isSymbolicLink()) continue;
        const fresh = Date.now() - st.mtimeMs < 90 * 60 * 1000 && (isShared ? hasLiveScript : fs.existsSync(existingWsh));
        if (!fresh) continue;
        hadFreshLock = true;
        const lockText = fs.readFileSync(existingLock, "utf8").trim();
        const sameStamp = !expectedStamp || expectedStamp === "0:0" || lockText.endsWith(`|${expectedStamp}`);
        if (sameStamp) {
          return true;
        }
        // Refresh the active watcher's lockfile stamp in place so a live wscript.exe reads the new stamp
        if (expectedStamp && expectedStamp !== "0:0") {
          try { writeLockNoSymlink(existingLock, stampPayload); } catch (_wu) {}
        }
      } catch (_le) {}
    }
  } catch (_e) {}

  const winTok = `${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
  const wshTarget = path.join(privWinDir, `rudex-on-exit-activate-${winTok}.js`);
  const lockPath = sharedLockPath;
  let createdSharedLock = false;
  try {
    let sharedExists = false;
    try {
      const sl = fs.lstatSync(lockPath);
      if (sl.isSymbolicLink()) return false;
      sharedExists = true;
    } catch (_se) {}
    if (!sharedExists) {
      fs.writeFileSync(lockPath, stampPayload, { encoding: "utf8", mode: 0o600, flag: "wx" });
      createdSharedLock = true;
    } else if (!writeLockNoSymlink(lockPath, stampPayload)) {
      return false;
    }
    if (resolveWscriptExe()) {
      const wshPath = writeOnExitActivateWsh(info, {
        outPath: wshTarget,
        lockPath,
        userDataDir: extraOpts.userDataDir,
        expectedAsarSize: extraOpts.expectedAsarSize || 0,
        expectedAsarMtimeSec: extraOpts.expectedAsarMtimeSec || 0,
      });
      if (wshPath && fs.existsSync(wshPath) && spawnSilentWindowsWsh(wshPath)) {
        return true;
      }
    }
    try { fs.unlinkSync(wshTarget); } catch (_uw) {}
    if (createdSharedLock && !hadFreshLock) {
      try { fs.unlinkSync(lockPath); } catch (_u) {}
    }
    return false;
  } catch (_e) {
    try { fs.unlinkSync(wshTarget); } catch (_uw) {}
    if (createdSharedLock && !hadFreshLock) {
      try { fs.unlinkSync(lockPath); } catch (_u) {}
    }
    return false;
  }
}

function pruneInstallTempFiles(userDataDir, opts = {}) {
  if (!userDataDir || !fs.existsSync(userDataDir)) {
    return { removedFiles: 0, freedBytes: 0, preservedRecentExpired: 0 };
  }
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  const expiredMaxAgeMs = Number.isFinite(opts.expiredMaxAgeMs) ? opts.expiredMaxAgeMs : 24 * 60 * 60 * 1000;
  const tmpMaxAgeMs = Number.isFinite(opts.tmpMaxAgeMs) ? opts.tmpMaxAgeMs : 5 * 60 * 1000;
  let removedFiles = 0;
  let freedBytes = 0;
  let preservedRecentExpired = 0;

  // 1) Prune studio_live_edits/expired ONLY for items >= 24h old so recent (<24h) expired Live Edits remain recoverable
  const expiredDir = path.join(userDataDir, "studio_live_edits", "expired");
  if (fs.existsSync(expiredDir)) {
    try {
      for (const ent of fs.readdirSync(expiredDir, { withFileTypes: true })) {
        const full = path.join(expiredDir, ent.name);
        try {
          const st = fs.lstatSync(full);
          if (now - st.mtimeMs < expiredMaxAgeMs) {
            preservedRecentExpired += 1;
            continue;
          }
          if (st.isDirectory()) {
            fs.rmSync(full, { recursive: true, force: true });
          } else {
            freedBytes += st.size;
            fs.unlinkSync(full);
          }
          removedFiles += 1;
        } catch (_e) {}
      }
    } catch (_e) {}
  }

  // 2) Prune orphaned *.tmp-* / *.rudex-tmp-* atomic write temp files older than tmpMaxAgeMs (default 5 minutes)
  try {
    for (const ent of fs.readdirSync(userDataDir, { withFileTypes: true })) {
      if (!ent.isFile() || (!ent.name.includes(".tmp-") && !ent.name.includes(".rudex-tmp-"))) continue;
      const full = path.join(userDataDir, ent.name);
      try {
        const st = fs.statSync(full);
        if (now - st.mtimeMs >= tmpMaxAgeMs) {
          freedBytes += st.size;
          fs.unlinkSync(full);
          removedFiles += 1;
        }
      } catch (_e) {}
    }
  } catch (_e) {}

  return { removedFiles, freedBytes, preservedRecentExpired };
}

function syncPerfFlagAndLightMaintenance(options = {}) {
  // Never create root-owned files inside user home when invoked via `sudo` on macOS/Linux
  if (!options.userDataDir && process.platform !== "win32" && typeof process.getuid === "function" && process.getuid() === 0 && process.env.SUDO_UID) {
    return;
  }
  try {
    const userDataDir = options.userDataDir || getUserDataDir();
    fs.mkdirSync(userDataDir, { recursive: true });
    // Always remove deprecated experimental perf-agent SessionStart flag so normal chats stay clean
    const perfFlagPath = path.join(userDataDir, "agy_studio_perf_agent.flag");
    if (fs.existsSync(perfFlagPath)) {
      try { fs.unlinkSync(perfFlagPath); } catch (_e) {}
    }
    // Safe light maintenance on install: prune >=24h expired live edits & stale *.tmp-* files (preserve <24h expired items!)
    pruneInstallTempFiles(userDataDir, options);
    // One-time V4 voice pipeline migration: reset legacy V1-V3 voice pipeline/opt-in defaults
    // to stock native Antigravity speech-to-text (aligned with voiceSchemaV4 in i18n-main.js).
    const settingsPath = path.join(userDataDir, "agy_studio_settings.json");
    if (fs.existsSync(settingsPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
        if (parsed && typeof parsed === "object" && parsed.optimization && typeof parsed.optimization === "object") {
          const opt = parsed.optimization;
          if (!opt.voiceSchemaV3 || !opt.voiceSchemaV4) {
            const isLegacyV1 = !opt.voiceSchemaV2 && opt.voiceInputMode === "voice_message";
            const isLegacyV2 = opt.voiceSchemaV2 === true && !opt.voiceSchemaV3;
            const isLegacyV4 = (opt.voiceSchemaV2 === true || opt.voiceSchemaV3 === true) && opt.voiceSchemaV4 !== true;
            if (isLegacyV1 || isLegacyV2) {
              opt.voiceInputMode = "native";
              opt.voiceExplicitLang = false;
              opt.voiceDspFilter = false;
              opt.voiceDisableWinIsolation = false;
              opt.voiceAutoGain = false;
              opt.voiceVerbatimMode = false;
              opt.voiceFastFinalize = false;
            }
            if (isLegacyV1 || isLegacyV2 || isLegacyV4) {
              opt.voiceLangPreset = "auto";
              opt.voiceNativeBadge = false;
              opt.voiceExplicitLang = false;
            }
            opt.voiceSchemaV2 = true;
            opt.voiceSchemaV3 = true;
            opt.voiceSchemaV4 = true;
            writeFileAtomicUtf8(settingsPath, JSON.stringify(parsed, null, 2) + "\n", { mode: 0o600 });
          }
        }
      } catch (_v4Err) {}
    }
  } catch (_e) {}
}

function appendRepatchLog(userDataDir, line) {
  try {
    const customLog = process.env && typeof process.env.RUDEX_REPATCH_LOG === "string" ? process.env.RUDEX_REPATCH_LOG.trim() : "";
    const logPath = customLog || (userDataDir ? path.join(userDataDir, "logs", "rudex-repatch.log") : "");
    if (!logPath) return "";
    ensureDirSafe(path.dirname(logPath));
    const entry = `[${new Date().toISOString()}] install.js: ${String(line || "").trim()}\n`;
    const MAX_BYTES = 64 * 1024;
    if (fs.existsSync(logPath)) {
      const st = fs.statSync(logPath);
      if (st.size > MAX_BYTES - 1024) {
        const buf = fs.readFileSync(logPath);
        const keepFrom = Math.max(0, buf.length - (MAX_BYTES - 4096));
        const nl = buf.indexOf(0x0a, keepFrom);
        const tail = buf.subarray(nl >= 0 ? nl + 1 : keepFrom);
        fs.writeFileSync(logPath, Buffer.concat([tail, Buffer.from(entry, "utf8")]));
        return logPath;
      }
    }
    fs.appendFileSync(logPath, entry, "utf8");
    return logPath;
  } catch (_e) {
    return "";
  }
}

function parsePosixPsEtimeSec(raw) {
  const s = String(raw || "").trim();
  if (!s) return NaN;
  let days = 0;
  let rest = s;
  const dashIdx = rest.indexOf("-");
  if (dashIdx !== -1) {
    days = parseInt(rest.slice(0, dashIdx), 10);
    if (!Number.isFinite(days) || days < 0) return NaN;
    rest = rest.slice(dashIdx + 1);
  }
  const parts = rest.split(":").map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN;
  if (parts.length === 2) return days * 86400 + parts[0] * 60 + parts[1];
  if (parts.length === 3) return days * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
}

function getRunningAntigravityUiAgeSec(platform = process.platform) {
  try {
    if (platform === "win32") {
      const psCmd = [
        "$now = Get-Date;",
        "$procs = Get-CimInstance Win32_Process -Filter \"Name = 'Antigravity.exe'\" -ErrorAction Stop | Where-Object {",
        "  $cl = [string]$_.CommandLine;",
        "  $cl -notmatch 'sidecar_sdk|--import=|install\\.js|rudex-recovery\\.js|--type=utility|--type=crashpad-handler' -and",
        "  ($cl -match '--type=renderer|--type=gpu-process|--app-path=' -or $cl -notmatch '--type=')",
        "};",
        "$ages = @($procs | Where-Object { $_.CreationDate } | ForEach-Object { [int][Math]::Max(0, ($now - $_.CreationDate).TotalSeconds) });",
        "if ($ages.Count -eq 0) { Write-Output '0:-1:-1' } else { Write-Output ($ages.Count.ToString() + ':' + (($ages | Measure-Object -Maximum).Maximum) + ':' + (($ages | Measure-Object -Minimum).Minimum)) }",
      ].join(" ");
      const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", psCmd], {
        encoding: "utf8",
        windowsHide: true,
        timeout: 4500,
      });
      if (!r || r.status !== 0) return { ok: false, count: -1, oldestAgeSec: Infinity, newestAgeSec: Infinity };
      const m = /^(\d+):(-?\d+):(-?\d+)$/.exec(String(r.stdout || "").trim().split(/\r?\n/).pop() || "");
      if (!m) return { ok: false, count: -1, oldestAgeSec: Infinity, newestAgeSec: Infinity };
      return {
        ok: true,
        count: Number(m[1]),
        oldestAgeSec: Number(m[2]) >= 0 ? Number(m[2]) : Infinity,
        newestAgeSec: Number(m[3]) >= 0 ? Number(m[3]) : Infinity,
      };
    }
    const r = spawnSync("ps", ["-eo", "etime=,args="], { encoding: "utf8", timeout: 3000 });
    if (!r || r.status !== 0) return { ok: false, count: -1, oldestAgeSec: Infinity, newestAgeSec: Infinity };
    const ages = [];
    for (const ln of String(r.stdout || "").split(/\r?\n/)) {
      const m = /^\s*([0-9:-]+)\s+(.+)$/.exec(ln);
      if (!m) continue;
      const argsStr = m[2] || "";
      const isAgy = /(?:^|\/)(?:google )?antigravi(?:ty)?(?:\s|$)/i.test(argsStr) ||
        /\/Contents\/MacOS\/(?:Google )?Antigravity\b/i.test(argsStr);
      if (!isAgy) continue;
      if (/sidecar_sdk|--import=|install\.js|rudex-recovery\.js|language_server|--type=utility|--type=crashpad/i.test(argsStr)) continue;
      const sec = parsePosixPsEtimeSec(m[1]);
      if (Number.isFinite(sec)) ages.push(sec);
    }
    if (ages.length === 0) return { ok: true, count: 0, oldestAgeSec: Infinity, newestAgeSec: Infinity };
    return {
      ok: true,
      count: ages.length,
      oldestAgeSec: Math.max(...ages),
      newestAgeSec: Math.min(...ages),
    };
  } catch (_e) {
    return { ok: false, count: -1, oldestAgeSec: Infinity, newestAgeSec: Infinity };
  }
}

function evaluatePostUpdateHandoverEligibility(opts = {}) {
  const env = opts.env || process.env;
  const now = Number.isFinite(opts.now) ? opts.now : Date.now();
  if (!opts.postUpdateHandover) return { eligible: false, reason: "flag_not_set" };
  if (env && env.RUDEX_DISABLE_POST_UPDATE_HANDOVER === "1") return { eligible: false, reason: "disabled_by_env" };
  if (env && env.NODE_TEST_CONTEXT && !opts.allowInTest) return { eligible: false, reason: "test_context" };
  if (opts.autoHandoverSetting === false) return { eligible: false, reason: "disabled_by_setting" };
  if (opts.hasTombstone) return { eligible: false, reason: "tombstone_present" };
  if (!opts.hasPatchedMeta || !opts.hasOrigBackup || !opts.hasLaunchTarget) {
    return { eligible: false, reason: "incomplete_staged_patch" };
  }
  const currentSig = String(opts.currentSig || "").trim();
  if (opts.prevState && currentSig && opts.prevState.handoverAttemptedSig === currentSig) {
    return { eligible: false, reason: "already_attempted_for_sig" };
  }
  const startedAt = Number(opts.startedAt) || 0;
  const maxWindowMs = Number.isFinite(opts.maxWindowMs) ? opts.maxWindowMs : 5 * 60 * 1000;
  if (!startedAt || now - startedAt < -5000 || now - startedAt > maxWindowMs) {
    return { eligible: false, reason: "outside_update_window" };
  }
  const procInfo = opts.uiProcInfo || { ok: false, count: -1, oldestAgeSec: Infinity };
  if (!procInfo.ok) return { eligible: false, reason: "proc_probe_failed" };
  if (procInfo.count <= 0) return { eligible: false, reason: "no_ui_running" };
  const maxUiAgeSec = Number.isFinite(opts.maxUiAgeSec) ? opts.maxUiAgeSec : 90;
  if (!Number.isFinite(procInfo.oldestAgeSec) || procInfo.oldestAgeSec > maxUiAgeSec) {
    return { eligible: false, reason: "ui_session_too_old" };
  }
  return { eligible: true, reason: "fresh_post_update_boot" };
}

function recordRepatchState(userDataDir, patchObj) {
  try {
    if (!userDataDir) return;
    ensureDirSafe(userDataDir);
    const statePath = path.join(userDataDir, "rudex_repatch_state.json");
    let prev = null;
    try {
      if (fs.existsSync(statePath)) prev = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch (_pe) {}
    const sig = String(patchObj.sig || (process.env && process.env.RUDEX_REPATCH_SIG) || (prev && prev.sig) || "");
    const sigMs = String(patchObj.sigMs || (process.env && process.env.RUDEX_REPATCH_SIG_MS) || (prev && prev.sigMs) || "");
    const sameSig = Boolean(prev && sig && (prev.sig === sig || (sigMs && prev.sigMs === sigMs)));
    let attempts = typeof patchObj.attempts === "number" ? patchObj.attempts : (sameSig ? Number(prev.attempts) || 0 : 0);
    if (patchObj.status === "failed") {
      attempts = sameSig ? Math.max(1, Number(prev.attempts) || 0) : 1;
    }
    const nextObj = {
      sig,
      sigMs,
      appVersion: String(patchObj.appVersion || (prev && prev.appVersion) || ""),
      status: String(patchObj.status || "failed"),
      attempts,
      lastAt: Date.now(),
      error: String(patchObj.error || "").slice(0, 300),
    };
    const stagedNotifiedSig = typeof patchObj.stagedNotifiedSig === "string"
      ? patchObj.stagedNotifiedSig
      : (sameSig && prev && typeof prev.stagedNotifiedSig === "string" ? prev.stagedNotifiedSig : "");
    if (stagedNotifiedSig) nextObj.stagedNotifiedSig = stagedNotifiedSig;
    const handoverAttemptedSig = typeof patchObj.handoverAttemptedSig === "string"
      ? patchObj.handoverAttemptedSig
      : (sameSig && prev && typeof prev.handoverAttemptedSig === "string" ? prev.handoverAttemptedSig : "");
    if (handoverAttemptedSig) nextObj.handoverAttemptedSig = handoverAttemptedSig;
    writeFileAtomicUtf8(statePath, JSON.stringify(nextObj, null, 2) + "\n");
  } catch (_e) {}
}

function updatePluginInstallMetaFingerprint(pluginDir, fields) {
  try {
    if (!pluginDir || !fs.existsSync(pluginDir)) return false;
    const metaPath = path.join(pluginDir, ".rudex-install-meta.json");
    let cur = {};
    try {
      if (fs.existsSync(metaPath)) cur = JSON.parse(fs.readFileSync(metaPath, "utf8")) || {};
    } catch (_pe) {}
    const next = Object.assign(
      {
        version: cur.version || "",
        mode: cur.mode || "full",
        appVersion: "",
        electronVersion: "",
        asarSize: 0,
        asarMtimeMs: 0,
        asarSha256: "",
        commitSha: cur.commitSha || "",
        commitShort: cur.commitShort || "",
        commitDate: cur.commitDate || "",
      },
      cur,
      fields || {},
      { installedAt: new Date().toISOString() }
    );
    writeFileAtomicUtf8(metaPath, JSON.stringify(next, null, 2) + "\n");
    return true;
  } catch (_e) {
    return false;
  }
}

function detectReadOnlyLinuxBundle(resourcesDir, effPlatform) {
  if (effPlatform !== "linux" || !resourcesDir) return "";
  const norm = String(resourcesDir).replace(/\\/g, "/");
  if (/^\/tmp\/\.mount_|(?:^|\/)\.mount_[^/]+(?:\/|$)/i.test(norm)) return "AppImage ephemeral FUSE mount (.mount_*)";
  if (/^\/(?:var\/lib\/snapd\/)?snap\//i.test(norm)) return "Snap read-only squashfs package";
  if (/\/flatpak\/app\//i.test(norm)) {
    try { fs.accessSync(resourcesDir, fs.constants.W_OK); } catch (_e) { return "Flatpak read-only package"; }
  }
  return "";
}

function isMacBundleAdHocSigned(bundlePath) {
  if (process.platform !== "darwin" || !bundlePath || !fs.existsSync(bundlePath)) return false;
  try {
    const r = spawnSync("codesign", ["-dv", "--verbose=2", bundlePath], { encoding: "utf8", timeout: 8000 });
    const text = `${String(r && r.stdout || "")}\n${String(r && r.stderr || "")}`;
    return /Signature=adhoc/i.test(text);
  } catch (_e) {
    return false;
  }
}

function runInstall(options = {}) {
  const effPlatform = options.platform || process.platform;
  const effEnv = options.env || process.env;
  const isSudoRoot = process.platform !== "win32" && typeof process.getuid === "function" && process.getuid() === 0 && Boolean(process.env.SUDO_UID);
  const effUserDataDir = getUserDataDir(effEnv, effPlatform);
  const info = (options.env || options.platform || options.skipPathLookup)
    ? detectAntigravity({ env: options.env, platform: effPlatform, skipPathLookup: Boolean(options.skipPathLookup) })
    : detectAntigravity();
  if (!info.found) {
    console.error("STATUS=ERROR");
    console.error("Antigravity installation directory not found.");
    process.exit(1);
  }

  let preSig = "";
  let preSigMs = "";
  try {
    if (info.asarPath && fs.existsSync(info.asarPath)) {
      const ast = fs.statSync(info.asarPath);
      const ms = Math.floor(ast.mtimeMs || 0);
      preSig = `${info.appVersion || "unknown"}:${ast.size || 0}:${Math.floor(ms / 1000)}`;
      preSigMs = `${info.appVersion || "unknown"}:${ast.size || 0}:${ms}`;
    }
  } catch (_ps) {}
  const saveState = (status, error, extra) => {
    if (isSudoRoot || options.recordRepatchState === false) return;
    recordRepatchState(effUserDataDir, Object.assign({
      sig: preSig,
      sigMs: preSigMs,
      appVersion: info.appVersion || "",
      status,
      error: error || "",
    }, extra || {}));
    appendRepatchLog(effUserDataDir, `status=${status} appVersion=${info.appVersion || "unknown"} sig=${preSig}${error ? ` err=${error}` : ""}`);
  };

  // macOS preflight: inspect Info.plist ElectronAsarIntegrity & Electron fuses before mutating app.asar
  let macBundlePathForResign = "";
  let macWasAdHocSigned = false;
  if (effPlatform === "darwin") {
    const macCheck = inspectMacOsAsarIntegrity(info, { platform: effPlatform });
    macBundlePathForResign = macCheck.bundlePath || info.appBundlePath || "";
    if (macBundlePathForResign && process.platform === "darwin") {
      macWasAdHocSigned = isMacBundleAdHocSigned(macBundlePathForResign);
    }
    const resignCmd = `codesign --force --deep --sign - ${posixShellQuote(macBundlePathForResign || "/Applications/Antigravity.app")}`;
    if (macCheck.hasAsarIntegrity || macCheck.embeddedAsarIntegrityFuse) {
      console.warn(
        `[Rudex][macOS] Warning: ElectronAsarIntegrity detected` +
        (macCheck.embeddedAsarIntegrityFuse ? " (EnableEmbeddedAsarIntegrityValidation fuse active)" : " in Info.plist") +
        `. Modifying or retiring app.asar invalidates the macOS app bundle code signature (Gatekeeper/TCC/Keychain).`
      );
      if (!macWasAdHocSigned) {
        console.warn(`[Rudex][macOS] If macOS refuses to launch after patching, re-sign ad-hoc with: ${resignCmd}`);
      }
    }
    if (macCheck.onlyLoadAppFromAsar) {
      if (!options.force) {
        const fuseErr = new Error(
          `macOS Antigravity bundle enables OnlyLoadAppFromAsar (Electron will refuse to boot from unpacked resources/app). ` +
          `Aborting fail-safe without modifying app.asar. Install skills/hooks/MCP with --plugin-only, or re-run with --force and re-sign via: ${resignCmd}`
        );
        fuseErr.code = "RUDEX_DARWIN_ASAR_FUSE";
        saveState("unsupported", fuseErr.code);
        throw fuseErr;
      }
      console.warn(`[Rudex][macOS] Warning: OnlyLoadAppFromAsar detected -- continuing because --force was passed. Re-sign afterward with: ${resignCmd}`);
    }
  }

  // Linux upfront read-only bundle detection (AppImage / Snap / read-only Flatpak)
  const roBundleReason = detectReadOnlyLinuxBundle(info.resourcesDir, effPlatform);
  if (roBundleReason) {
    const roErr = new Error(
      `Read-only Antigravity package detected (${roBundleReason}): "${info.resourcesDir}". ` +
      `Extract the AppImage and set ANTIGRAVITY_RESOURCES_DIR, or install with --plugin-only.`
    );
    roErr.code = "RUDEX_RO_FS";
    saveState("unsupported", roBundleReason);
    throw roErr;
  }

  // Verify resourcesDir write access BEFORE syncing plugin metadata so failed EACCES installs
  // on Linux/macOS never poison ~/.gemini/config/plugins/rudex/.rudex-install-meta.json.
  try {
    fs.accessSync(info.resourcesDir, fs.constants.W_OK);
  } catch (err) {
    const code = (err && err.code) || "EACCES";
    saveState(code === "EROFS" ? "unsupported" : "eacces", code);
    if (effPlatform !== "win32") {
      throw new Error(
        `No write permission to "${info.resourcesDir}" (${code}). ` +
        `Run with sudo (e.g. sudo node "${__filename}" --no-sync-plugin or ./install.sh from the repository) or set ANTIGRAVITY_RESOURCES_DIR for extracted AppImage.`
      );
    }
    throw err;
  }

  const lockHandle = acquireInstallLock(info.resourcesDir, {
    waitMs: typeof options.lockWaitMs === "number" ? options.lockWaitMs : 10000,
    staleMs: typeof options.lockStaleMs === "number" ? options.lockStaleMs : 5 * 60 * 1000,
  });

  const effHomeDir = (options.env && (effPlatform === "win32" ? (options.env.USERPROFILE || options.env.HOME) : (options.env.HOME || options.env.USERPROFILE))) || os.homedir();
  const envCfgDir = effEnv && typeof effEnv.RUDEX_AGY_CONFIG_DIR === "string" ? effEnv.RUDEX_AGY_CONFIG_DIR.trim() : "";
  const envPlugDir = effEnv && typeof effEnv.RUDEX_PLUGIN_DIR === "string" ? effEnv.RUDEX_PLUGIN_DIR.trim() : "";
  const defaultPluginDir = envPlugDir
    ? path.resolve(envPlugDir)
    : (envCfgDir ? path.join(path.resolve(envCfgDir), "plugins", "rudex") : path.join(effHomeDir, ".gemini", "config", "plugins", "rudex"));

  const pluginMeta = readPluginMeta();
  const stagingDir = path.join(info.resourcesDir, `.rudex-staging-${process.pid}-${Date.now()}`);

  let retiredBackupPath = "";
  let retiredLiveAsar = false;
  try {
    const allowClearTombstone = options.clearTombstone === true && !options.onExitActivate;
    if (options.syncPlugin === false && !allowClearTombstone) {
      const pluginTomb = path.join(defaultPluginDir, ".rudex-uninstalled");
      const udTomb = effUserDataDir ? path.join(effUserDataDir, "rudex_uninstalled.flag") : "";
      if (fs.existsSync(pluginTomb) || (udTomb && fs.existsSync(udTomb))) {
        console.log("STATUS=SKIPPED_UNINSTALLED");
        return { status: "SKIPPED_UNINSTALLED", exePath: info.exePath || "", appBundlePath: info.appBundlePath || "", activatorPath: "" };
      }
    }
    const preloadSnippet = buildPreloadSnippet(RESOURCES_SRC_DIR, pluginMeta);
    let staged;
    try {
      staged = buildPatchedStaging(info, preloadSnippet, pluginMeta, stagingDir, { deferAsarRetire: true });
    } catch (stageErr) {
      if (stageErr && stageErr.code === "RUDEX_LEGACY_SHELL") {
        console.warn(`[Rudex] Legacy Antigravity shell layout detected (${info.appVersion || "old"}): keeping stock app.asar untouched and installing Rudex skills/hooks/MCP plugin safely.`);
        if (options.syncPlugin !== false) {
          syncPluginToGlobalConfig(PLUGIN_ROOT, { appVersion: info.appVersion || "", uiOnly: options.uiOnly === true });
        }
        syncPerfFlagAndLightMaintenance();
        if (info.exePath) {
          console.log(`AGY_EXE=${info.exePath}`);
        }
        console.log("STATUS=PLUGIN_ONLY_LEGACY_SHELL");
        return;
      }
      throw stageErr;
    }
    const {
      unpackedCount,
      patchResult,
      stampVersion,
      sourceAsarHash,
      sourceAsarSize,
      sourceAsarMtimeMs,
      sourceAsarMtimeSec,
      sourceAsarSig,
    } = staged;
    const metaPayload = {
      name: "rudex",
      displayName: pluginMeta.displayName,
      version: pluginMeta.version,
      commitSha: pluginMeta.commitSha || "",
      commitShort: pluginMeta.commitShort || "",
      commitDate: pluginMeta.commitDate || "",
      managedByPlugin: true,
      appVersion: info.appVersion,
      electronVersion: info.electronVersion || "",
      shellVersion: info.shellVersion,
      stampVersion,
      sourceAsarHash: sourceAsarHash || "",
      sourceAsarSize: sourceAsarSize || 0,
      sourceAsarMtimeMs: sourceAsarMtimeMs || 0,
      backupAsarSize: staged.cleanAsarPath ? getFileSizeOrZero(staged.cleanAsarPath) : (sourceAsarSize || 0),
      backupAsarName: staged.cleanAsarPath ? path.basename(staged.cleanAsarPath) : "",
      sourceAsarMtimeSec: sourceAsarMtimeSec || 0,
      sourceAsarSig: sourceAsarSig || "",
      patchedAt: new Date().toISOString(),
      unpackedCount,
      patchedFiles: patchResult.patchedFiles,
      warnings: patchResult.warnings,
    };
    fs.writeFileSync(path.join(stagingDir, PATCH_META_FILENAME), JSON.stringify(metaPayload, null, 2), "utf8");

    const stagedSyntaxTargets = [
      path.join(stagingDir, "dist", "main.js"),
      path.join(stagingDir, "dist", "i18nMain.js"),
      path.join(stagingDir, "dist", "preload.js"),
    ];
    for (const rel of (patchResult && Array.isArray(patchResult.patchedFiles) ? patchResult.patchedFiles : [])) {
      if (typeof rel === "string" && rel.endsWith(".js")) {
        stagedSyntaxTargets.push(path.join(stagingDir, "dist", rel));
      }
    }
    verifyJsFilesSyntax(stagedSyntaxTargets);

    deployStagedApp(stagingDir, info.appDir);

    // Clean up legacy meta and stale removed/outdated directories ONLY after syntax check and deploy succeed
    const staleLegacyMeta = path.join(info.appDir, LEGACY_META_FILENAME);
    if (fs.existsSync(staleLegacyMeta)) {
      try { fs.unlinkSync(staleLegacyMeta); } catch (_e) {}
    }
    try {
      for (const entryName of fs.readdirSync(info.resourcesDir)) {
        if (/^app\.(rudex|ru)-(removed|outdated|prev)-/.test(entryName)) {
          fs.rmSync(path.join(info.resourcesDir, entryName), { recursive: true, force: true });
        }
      }
    } catch (_e) {}

    // Retire live app.asar ONLY AFTER resources/app is deployed and syntax-verified!
    const retireRes = retireLiveAsar(info, sourceAsarHash);
    const asarLocked = retireRes.asarLocked;
    retiredBackupPath = retireRes.cleanAsarPath;
    retiredLiveAsar = retireRes.retired;

    // Persist exact backupAsarSize / backupAsarName after retireLiveAsar so uninstall.js never hits size mismatch
    try {
      const resolvedBackupSize = retireRes.backupAsarSize || getFileSizeOrZero(retiredBackupPath);
      const resolvedBackupName = retireRes.backupAsarName || (retiredBackupPath ? path.basename(retiredBackupPath) : "");
      if (metaPayload.backupAsarSize !== resolvedBackupSize || metaPayload.backupAsarName !== resolvedBackupName) {
        metaPayload.backupAsarSize = resolvedBackupSize;
        metaPayload.backupAsarName = resolvedBackupName;
        writeFileAtomicUtf8(path.join(info.appDir, PATCH_META_FILENAME), JSON.stringify(metaPayload, null, 2));
      }
    } catch (_bmErr) {}

    // On macOS, re-sign ad-hoc ONLY if the bundle was ALREADY ad-hoc signed before patching.
    if (effPlatform === "darwin" && process.platform === "darwin" && macWasAdHocSigned && macBundlePathForResign && retiredLiveAsar) {
      try {
        const rs = spawnSync("codesign", ["--force", "--deep", "--sign", "-", macBundlePathForResign], { encoding: "utf8", timeout: 30000 });
        if (rs && rs.status === 0) {
          console.log(`[Rudex][macOS] Re-signed ad-hoc bundle: ${macBundlePathForResign}`);
        } else {
          console.warn(`[Rudex][macOS] Ad-hoc re-sign returned status=${rs && rs.status}; run manually: codesign --force --deep --sign - ${posixShellQuote(macBundlePathForResign)}`);
        }
      } catch (_csErr) {}
    }

    // Clear uninstall tombstones and sync plugin ONLY on explicit full install
    // (NEVER clear tombstones when --no-sync-plugin is passed by background auto-repatch!).
    const fpFields = {
      version: pluginMeta.version || "",
      appVersion: info.appVersion || "",
      electronVersion: info.electronVersion || "",
      asarSize: sourceAsarSize || 0,
      asarMtimeMs: sourceAsarMtimeMs || 0,
      asarSha256: sourceAsarHash || "",
    };
    if (options.syncPlugin !== false) {
      clearUninstallTombstones(defaultPluginDir, effUserDataDir);
      syncPluginToGlobalConfig(PLUGIN_ROOT, Object.assign({ mode: "full", uiOnly: options.uiOnly === true }, fpFields));
    } else {
      if (allowClearTombstone) {
        clearUninstallTombstones(defaultPluginDir, effUserDataDir);
      }
      if (!isSudoRoot) {
        // ALWAYS refresh canonical appVersion & ASAR fingerprint even on --no-sync-plugin auto-repatch (without touching tombstones unless --clear-tombstone was passed explicitly).
        updatePluginInstallMetaFingerprint(defaultPluginDir, fpFields);
      }
    }

    // Remove deprecated perf-agent flag and run light temp/voice-schema maintenance
    syncPerfFlagAndLightMaintenance(options.env || options.platform ? { userDataDir: effUserDataDir } : undefined);

    // One-time v6 migration: upgrade stock v5 bottom-right HUD default to native inline-header integration
    // Never write root-owned files into user home when invoked via sudo on macOS/Linux
    if (!isSudoRoot) try {
      const userDataDir = effUserDataDir;
      const settingsPath = path.join(userDataDir, "agy_studio_settings.json");
      if (fs.existsSync(settingsPath)) {
        const parsed = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
        if (parsed && typeof parsed === "object" && !parsed._v6NativeHeaderMigrated) {
          if (parsed.dockPosition === "bottom-right" && parsed.layoutMode !== "floating") {
            parsed.dockPosition = "inline-header";
            parsed.viewMode = "mini";
            parsed.pinned = true;
          }
          parsed._v6NativeHeaderMigrated = true;
          writeFileAtomicUtf8(settingsPath, JSON.stringify(parsed, null, 2), { mode: 0o600 });
        }
      }
    } catch (_migErr) {}

    // Remove obsolete app.asar.orig-* backups from older Antigravity versions once current backup & patched app are verified
    if (info.appVersion && info.appVersion !== "unknown") {
      const keepBackupName = `app.asar.orig-${info.appVersion}`;
      const keepBackupPath = path.join(info.resourcesDir, keepBackupName);
      const keepNames = new Set([keepBackupName]);
      if (retiredBackupPath) {
        const activeName = path.basename(retiredBackupPath);
        if (activeName === keepBackupName || activeName.startsWith(`${keepBackupName}-`)) {
          keepNames.add(activeName);
        }
      }
      try {
        if (fs.existsSync(keepBackupPath) && fs.statSync(keepBackupPath).size > 0) {
          for (const entryName of fs.readdirSync(info.resourcesDir)) {
            if (/^app\.asar\.orig-.+$/.test(entryName) && !keepNames.has(entryName)) {
              try { fs.unlinkSync(path.join(info.resourcesDir, entryName)); } catch (_e) {}
            }
          }
        }
      } catch (_e) {}
    }

    console.log(`Syntax verification (vm.Script) PASSED.`);
    console.log(`Patched ${patchResult.patchedFiles.length} files (${info.appDir}) [warnings=${patchResult.warnings.length}]`);
    if (info.exePath) {
      console.log(`AGY_EXE=${info.exePath}`);
    }
    const resolvedSig = sourceAsarSig || preSig || "";
    const wantPostUpdateHandover = Boolean(
      options.postUpdateHandover || (effEnv && effEnv.RUDEX_POST_UPDATE_HANDOVER === "1")
    );
    const postUpdateStartedAt = Number(
      options.postUpdateStartedAt || (effEnv && effEnv.RUDEX_POST_UPDATE_STARTED_AT) || 0
    );
    const readHandoverContext = () => {
      let prevState = null;
      let autoHandoverSetting = true;
      try {
        const sp = path.join(effUserDataDir, "rudex_repatch_state.json");
        if (fs.existsSync(sp)) prevState = JSON.parse(fs.readFileSync(sp, "utf8"));
      } catch (_psErr) {}
      try {
        const stp = path.join(effUserDataDir, "agy_studio_settings.json");
        if (fs.existsSync(stp)) {
          const parsed = JSON.parse(fs.readFileSync(stp, "utf8"));
          if (parsed && parsed.autoHandoverAfterUpdate === false) autoHandoverSetting = false;
        }
      } catch (_stErr) {}
      const hasBackup = Boolean(
        (retiredBackupPath && fs.existsSync(retiredBackupPath)) ||
        findBackups(info.resourcesDir).length > 0
      );
      return {
        prevState,
        autoHandoverSetting,
        hasTombstone: hasUninstallTombstone({ userDataDir: effUserDataDir }),
        hasPatchedMeta: fs.existsSync(path.join(info.appDir, PATCH_META_FILENAME)),
        hasOrigBackup: hasBackup,
        hasLaunchTarget: Boolean(info.exePath || (effPlatform === "darwin" && info.appBundlePath)),
      };
    };

    if (asarLocked) {
      let activatorCmdPath = "";
      let handoverScheduled = false;
      if (wantPostUpdateHandover && !options.relaunch) {
        const hCtx = readHandoverContext();
        const uiProcInfo = getRunningAntigravityUiAgeSec(effPlatform);
        const hEval = evaluatePostUpdateHandoverEligibility({
          postUpdateHandover: true,
          env: effEnv,
          autoHandoverSetting: hCtx.autoHandoverSetting,
          hasTombstone: hCtx.hasTombstone,
          hasPatchedMeta: hCtx.hasPatchedMeta,
          hasOrigBackup: hCtx.hasOrigBackup,
          hasLaunchTarget: hCtx.hasLaunchTarget,
          prevState: hCtx.prevState,
          currentSig: resolvedSig,
          startedAt: postUpdateStartedAt,
          uiProcInfo,
        });
        appendRepatchLog(
          effUserDataDir,
          `post-update handover check: eligible=${hEval.eligible} reason=${hEval.reason} uiCount=${uiProcInfo.count} oldestAgeSec=${uiProcInfo.oldestAgeSec}`
        );
        if (hEval.eligible) {
          const handoverCmdPath = writeApplyRestartCmd(info, {
            outPath: path.join(os.tmpdir(), `rudex-activate-${Date.now()}.cmd`),
            removeAsar: true,
          }) || "";
          if (handoverCmdPath) {
            activatorCmdPath = handoverCmdPath;
            saveState("handover", "", {
              sig: resolvedSig,
              handoverAttemptedSig: resolvedSig,
              attempts: 0,
            });
            const rel = scheduleDetachedRelaunch({
              delaySec: 2,
              info,
              platform: effPlatform,
              env: effEnv,
              userDataDir: effUserDataDir,
              exePath: info.exePath || "",
              appBundlePath: info.appBundlePath || "",
              activatorPath: handoverCmdPath,
            });
            if (rel && rel.ok) {
              handoverScheduled = true;
              console.log(`POST_UPDATE_HANDOVER=SCHEDULED DELAY=${rel.delaySec}`);
              // Keep passive on-exit watcher armed as belt-and-suspenders fallback (exits cleanly in 500ms once app.asar is retired)
              if (options.onExitActivate) {
                spawnOnExitActivatorIfNeeded(info, { expectedAsarSize: sourceAsarSize, expectedAsarMtimeSec: sourceAsarMtimeSec });
              }
              spawnRecoveryHelperDetached([
                "--notify-handover",
                "--app-version", String(info.appVersion || ""),
                "--sig", String(resolvedSig),
              ], info);
            } else {
              appendRepatchLog(effUserDataDir, `post-update handover schedule failed: ${(rel && rel.error) || "unknown"}`);
            }
          }
        }
      }
      if (!handoverScheduled && options.onExitActivate) {
        if (spawnOnExitActivatorIfNeeded(info, { expectedAsarSize: sourceAsarSize, expectedAsarMtimeSec: sourceAsarMtimeSec })) {
          console.log("ON_EXIT_ACTIVATOR=ARMED");
        }
        spawnRecoveryHelperDetached([
          "--notify-staged",
          "--app-version", String(info.appVersion || ""),
          "--sig", String(resolvedSig),
        ], info);
      }
      if (!activatorCmdPath && (!options.onExitActivate || options.writeRestartCmd || options.relaunch)) {
        const activatorOutPath = options.writeRestartCmd
          ? path.join(os.homedir(), "Desktop", "Rudex-Apply-Restart.cmd")
          : path.join(os.tmpdir(), `rudex-activate-${Date.now()}.cmd`);
        const cmdPath = writeApplyRestartCmd(info, { outPath: activatorOutPath, removeAsar: true });
        if (cmdPath) {
          activatorCmdPath = cmdPath;
          console.log(`ACTIVATOR_PATH=${cmdPath}`);
          if (options.writeRestartCmd) console.log(`RESTART_CMD=${cmdPath}`);
        }
      }
      console.log("STATUS=LOCKED_NEEDS_ACTIVATOR");
      if (!handoverScheduled) {
        saveState("staged", "", { sig: resolvedSig, attempts: 0 });
      }
      return { status: "LOCKED_NEEDS_ACTIVATOR", handoverScheduled, exePath: info.exePath || "", appBundlePath: info.appBundlePath || "", activatorPath: activatorCmdPath };
    } else {
      let handoverScheduled = false;
      if (effPlatform !== "win32" && retiredLiveAsar && options.onExitActivate && !options.relaunch) {
        const uiProcInfo = getRunningAntigravityUiAgeSec(effPlatform);
        if (wantPostUpdateHandover) {
          const hCtx = readHandoverContext();
          const hEval = evaluatePostUpdateHandoverEligibility({
            postUpdateHandover: true,
            env: effEnv,
            autoHandoverSetting: hCtx.autoHandoverSetting,
            hasTombstone: hCtx.hasTombstone,
            hasPatchedMeta: hCtx.hasPatchedMeta,
            hasOrigBackup: hCtx.hasOrigBackup,
            hasLaunchTarget: hCtx.hasLaunchTarget,
            prevState: hCtx.prevState,
            currentSig: resolvedSig,
            startedAt: postUpdateStartedAt,
            uiProcInfo,
          });
          appendRepatchLog(
            effUserDataDir,
            `post-update posix handover check: eligible=${hEval.eligible} reason=${hEval.reason} uiCount=${uiProcInfo.count} oldestAgeSec=${uiProcInfo.oldestAgeSec}`
          );
          if (hEval.eligible) {
            saveState("handover", "", {
              sig: resolvedSig,
              handoverAttemptedSig: resolvedSig,
              attempts: 0,
            });
            const rel = scheduleDetachedRelaunch({
              delaySec: 2,
              info,
              platform: effPlatform,
              env: effEnv,
              userDataDir: effUserDataDir,
              exePath: info.exePath || "",
              appBundlePath: info.appBundlePath || "",
            });
            if (rel && rel.ok) {
              handoverScheduled = true;
              console.log(`POST_UPDATE_HANDOVER=SCHEDULED DELAY=${rel.delaySec}`);
              spawnRecoveryHelperDetached([
                "--notify-handover",
                "--app-version", String(info.appVersion || ""),
                "--sig", String(resolvedSig),
              ], info);
            }
          }
        }
        if (!handoverScheduled && uiProcInfo.count > 0) {
          spawnRecoveryHelperDetached([
            "--notify-staged",
            "--app-version", String(info.appVersion || ""),
            "--sig", String(resolvedSig),
          ], info);
        }
      }
      if (options.writeRestartCmd) {
        const cmdPath = writeApplyRestartCmd(info, { removeAsar: false });
        if (cmdPath) console.log(`RESTART_CMD=${cmdPath}`);
      }
      console.log("STATUS=ACTIVATED");
      if (!handoverScheduled) {
        saveState("ok", "", { sig: resolvedSig, attempts: 0 });
      }
      return { status: "ACTIVATED", handoverScheduled, exePath: info.exePath || "", appBundlePath: info.appBundlePath || "", activatorPath: "" };
    }
  } catch (installErr) {
    if (retiredLiveAsar && retiredBackupPath && fs.existsSync(retiredBackupPath) && info.asarPath && !fs.existsSync(info.asarPath)) {
      try { copyFileAtomicSafe(retiredBackupPath, info.asarPath); } catch (_rbErr) {}
    }
    const errCode = installErr && installErr.code ? String(installErr.code) : "";
    const errMsg = installErr && installErr.message ? String(installErr.message) : String(installErr || "install_failed");
    if (errCode === "EACCES" || errCode === "EPERM") saveState("eacces", errMsg);
    else if (errCode === "EROFS" || errCode === "RUDEX_RO_FS" || errCode === "RUDEX_DARWIN_ASAR_FUSE") saveState("unsupported", errMsg);
    else saveState("failed", errMsg);
    if (options.onExitActivate) {
      spawnRecoveryHelperDetached([
        "--notify-broken",
        "--app-version", String((info && info.appVersion) || ""),
        "--sig", String(preSig || ""),
      ], info);
    }
    throw installErr;
  } finally {
    if (fs.existsSync(stagingDir)) {
      try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch (_e) {}
    }
    releaseInstallLock(lockHandle);
  }
}

function runStatus() {
  const info = detectAntigravity();
  const pluginsBase = path.join(os.homedir(), ".gemini", "config", "plugins");
  const rudexPlugin = path.join(pluginsBase, "rudex");
  const legacyPlugin = path.join(pluginsBase, "antigravity-ru");
  const userDataDir = getUserDataDir();
  const metaPath = info.found ? path.join(info.appDir, PATCH_META_FILENAME) : "";
  let meta = null;
  if (metaPath && fs.existsSync(metaPath)) {
    try { meta = JSON.parse(fs.readFileSync(metaPath, "utf8")); } catch (_e) {}
  }

  let locale = (() => {
    try {
      return /^ru(?:[-_.]|$)/i.test(String(Intl.DateTimeFormat().resolvedOptions().locale || "")) ? "auto (ru)" : "auto (en)";
    } catch (_e) {
      return "auto (en)";
    }
  })();
  const localePath = path.join(userDataDir, "agy_locale.json");
  if (fs.existsSync(localePath)) {
    try {
      const savedLoc = JSON.parse(fs.readFileSync(localePath, "utf8")).locale;
      if (savedLoc === "ru" || savedLoc === "en") locale = savedLoc;
    } catch (_e) {}
  }

  console.log("=== Rudex Status ===");
  console.log(`App detected: ${info.found ? "YES" : "NO"}`);
  if (info.found) {
    console.log(`Resources dir: ${info.resourcesDir}`);
    console.log(`App version: ${info.appVersion} (shell: ${info.shellVersion})`);
    console.log(`Patched app dir: ${fs.existsSync(info.appDir) ? "PRESENT" : "NONE"}`);
    console.log(`Rudex patch meta: ${meta ? `v${meta.version} @ ${meta.patchedAt} (${meta.appVersion})` : "NOT_PATCHED"}`);
    console.log(`Original ASAR backups: ${info.backups.map((b) => b.name).join(", ") || "NONE"}`);
  }
  console.log(`Rudex plugin: ${fs.existsSync(path.join(rudexPlugin, "plugin.json")) ? rudexPlugin : "NOT_INSTALLED"}`);
  console.log(`Legacy antigravity-ru plugin: ${fs.existsSync(legacyPlugin) ? `STILL_PRESENT (${legacyPlugin})` : "CLEAN"}`);
  console.log(`User data dir: ${userDataDir}`);
  console.log(`Active locale: ${locale}`);
}

function printResourcesInfo() {
  const info = detectAntigravity();
  console.log(`FOUND=${info.found ? "YES" : "NO"}`);
  if (info.resourcesDir) console.log(`RESOURCES_DIR=${info.resourcesDir}`);
  if (info.exePath) console.log(`AGY_EXE=${info.exePath}`);
  if (info.appBundlePath) console.log(`APP_BUNDLE=${info.appBundlePath}`);
  if (info.appVersion) console.log(`APP_VERSION=${info.appVersion}`);
}

function isAntigravityProcessRunning(platform = process.platform) {
  try {
    if (platform === "win32") {
      const r = spawnSync("tasklist", ["/FI", "IMAGENAME eq Antigravity.exe", "/NH"], {
        encoding: "utf8",
        windowsHide: true,
        timeout: 3000,
      });
      return Boolean(r && r.status === 0 && /Antigravity\.exe/i.test(String(r.stdout || "")));
    }
    const names = platform === "darwin"
      ? ["Antigravity", "Google Antigravity", "Google Antigravi"]
      : ["antigravity", "Antigravity"];
    for (const nm of names) {
      const r = spawnSync("pgrep", ["-x", nm], { stdio: "ignore", timeout: 2000 });
      if (r && r.status === 0) return true;
    }
    if (platform === "darwin") {
      const r = spawnSync("pgrep", ["-f", "/Contents/MacOS/Google Antigravity"], { stdio: "ignore", timeout: 2000 });
      if (r && r.status === 0) return true;
    }
  } catch (_e) {}
  return false;
}

function runDiagnostics(cleanNow) {
  const perfMod = require("./perf-cache-engine.js");
  const userDataDir = getUserDataDir();
  const geminiDir = path.join(os.homedir(), ".gemini", "antigravity");
  let opt = {};
  try {
    const sp = path.join(userDataDir, "agy_studio_settings.json");
    if (fs.existsSync(sp)) {
      const parsed = JSON.parse(fs.readFileSync(sp, "utf8"));
      if (parsed && parsed.optimization) opt = parsed.optimization;
    }
  } catch (_e) {}
  if (cleanNow) {
    const appRunning = isAntigravityProcessRunning();
    const cleaned = perfMod.cleanSafeCaches({
      userDataDir,
      includeChromium: true,
      includePartitions: true,
      includeRudexTemp: true,
      appRunning,
    });
    const pruned = perfMod.pruneStaleAppStorage({ userDataDir, geminiDir, dryRun: false });
    console.log(`CACHE_CLEANED_MB=${(cleaned.freedBytes / (1024 * 1024)).toFixed(2)}`);
    console.log(`CACHE_FILES_REMOVED=${cleaned.removedFiles}`);
    console.log(`STORAGE_PRUNED_KEYS=${pruned.removedKeys}`);
    console.log(`STORAGE_FREED_KB=${(pruned.freedBytes / 1024).toFixed(1)}`);
  }
  const diag = perfMod.inspectCacheDiagnostics({ userDataDir, geminiDir, optimization: opt });
  console.log("=== Rudex Performance & Cache Diagnostics ===");
  console.log(`LS CPU Threads: ${diag.lsTuning.maxProcs} / ${diag.lsTuning.cpuCount} (fileWatchMaxDirs=${diag.lsTuning.fileWatchMaxDirs}, workspaces=${diag.lsTuning.maxTrackedWorkspaces}, GOMEMLIMIT=${diag.lsTuning.goMemLimit || "default"})`);
  console.log(`Prompt Cache Hit Rate: ${diag.promptCache.cacheHitRatePct}% (${diag.promptCache.turnsSampled} turns across ${diag.promptCache.chatsSampled} chats)`);
  console.log(`Chromium Cache: ${(diag.buckets.chromiumCache.bytes / (1024 * 1024)).toFixed(1)} MB (${diag.buckets.chromiumCache.files} files)`);
  console.log(`Partitions Cache: ${(diag.buckets.partitionsCache.bytes / (1024 * 1024)).toFixed(1)} MB (${diag.buckets.partitionsCache.files} files)`);
  console.log(`Rudex Temp: ${(diag.buckets.rudexTemp.bytes / (1024 * 1024)).toFixed(2)} MB (${diag.buckets.rudexTemp.files} files)`);
  console.log(`app_storage.json: ${(diag.appStorage.bytes / 1024).toFixed(1)} KB (${diag.appStorage.staleLayoutKeys.length} stale layout keys)`);
  console.log("STATUS=DIAGNOSTICS_OK");
}

function readCliOptValue(argv, flagName) {
  const prefix = `${flagName}=`;
  for (let i = 0; i < argv.length; i++) {
    const tok = String(argv[i] || "");
    if (tok.startsWith(prefix)) return tok.slice(prefix.length);
    if (tok === flagName && i + 1 < argv.length && !String(argv[i + 1]).startsWith("--")) {
      return String(argv[i + 1]);
    }
  }
  return "";
}

function main() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const wantRelaunch = args.has("--relaunch");
  const relaunchOpts = {
    delaySec: readCliOptValue(argv, "--delay") || 5,
    resumeChat: readCliOptValue(argv, "--resume-chat") || (args.has("--resume-chat") ? "auto" : ""),
  };
  let installResult = null;
  if (args.has("--print-resources")) {
    printResourcesInfo();
    return;
  } else if (args.has("--dry-run")) {
    runDryRun();
    return;
  } else if (args.has("--status") || args.has("--check")) {
    runStatus();
    return;
  } else if (args.has("--diagnostics") || args.has("--clean-cache")) {
    runDiagnostics(args.has("--clean-cache"));
    return;
  } else if (args.has("--check-update")) {
    const recovery = require("./rudex-recovery.js");
    return recovery.checkOobUpdate({ bypassCache: true }).then((res) => {
      console.log(JSON.stringify(res, null, 2));
      if (!res.ok) process.exitCode = 1;
    });
  } else if (args.has("--recovery-ui")) {
    const recovery = require("./rudex-recovery.js");
    return recovery.startRecoveryServer({ openBrowser: !args.has("--no-open") }).then((srv) => {
      console.log(`RECOVERY_UI_URL=${srv.url}`);
    });
  } else if (args.has("--self-update")) {
    const recovery = require("./rudex-recovery.js");
    return recovery.applySelfUpdate({
      relaunch: wantRelaunch,
      delaySec: relaunchOpts.delaySec,
      resumeChat: relaunchOpts.resumeChat,
    }).then((res) => {
      if (!res || !res.ok) {
        console.error(`STATUS=SELF_UPDATE_ERROR ${(res && res.error) || "FAILED"}`);
        process.exit(1);
      }
      console.log(`SELF_UPDATED_VERSION=${res.version}`);
      console.log(`STATUS=${res.status}`);
      if (res.relaunch && res.relaunch.ok) {
        console.log(`RESTART_SCHEDULED=1 DELAY=${res.relaunch.delaySec}${res.relaunch.pid ? ` PID=${res.relaunch.pid}` : ""}${res.relaunch.resumeChat ? ` RESUME_CHAT=${res.relaunch.resumeChat}` : ""}`);
      }
    });
  } else if (args.has("--plugin-only")) {
    const pluginMode = args.has("--mode=full") ? "full" : "plugin-only";
    syncPluginToGlobalConfig(PLUGIN_ROOT, { mode: pluginMode, uiOnly: args.has("--ui-only") });
    syncPerfFlagAndLightMaintenance();
    console.log("STATUS=PLUGIN_ONLY");
  } else if (!wantRelaunch || args.has("--install")) {
    const onExitActivate = args.has("--on-exit-activate");
    const postUpdateHandover = args.has("--post-update-handover") || process.env.RUDEX_POST_UPDATE_HANDOVER === "1";
    installResult = runInstall({
      syncPlugin: !args.has("--no-sync-plugin"),
      clearTombstone: args.has("--clear-tombstone") && !onExitActivate,
      onExitActivate,
      postUpdateHandover,
      writeRestartCmd: args.has("--write-restart-cmd"),
      relaunch: wantRelaunch,
      force: args.has("--force") || args.has("-f"),
      uiOnly: args.has("--ui-only"),
    });
  }
  if (wantRelaunch && !(installResult && installResult.status === "SKIPPED_UNINSTALLED")) {
    const rel = scheduleDetachedRelaunch(Object.assign({}, relaunchOpts, installResult ? {
      exePath: installResult.exePath,
      appBundlePath: installResult.appBundlePath,
      activatorPath: installResult.activatorPath,
    } : {}));
    if (!rel.ok) {
      console.error(`RESTART_ERROR=${rel.error || "FAILED"}`);
      process.exit(1);
    }
    console.log(`RESTART_SCHEDULED=1 DELAY=${rel.delaySec}${rel.pid ? ` PID=${rel.pid}` : ""}${rel.resumeChat ? ` RESUME_CHAT=${rel.resumeChat}` : ""}`);
  }
}

if (require.main === module) {
  try {
    const maybePromise = main();
    if (maybePromise && typeof maybePromise.then === "function") {
      maybePromise.catch((err) => {
        console.error("STATUS=ERROR");
        console.error(err && err.stack ? err.stack : err);
        process.exit(1);
      });
    }
  } catch (err) {
    console.error("STATUS=ERROR");
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  }
}

module.exports = {
  detectAntigravity,
  getUserDataDir,
  compareSemver,
  findBackups,
  unpackAsar,
  hasValidAsarHeader,
  readVersionFromAsar,
  acquireInstallLock,
  releaseInstallLock,
  isRootOwnedSafePath,
  isAntigravityProcessRunning,
  stripCjsPrologueEpilogue,
  buildPreloadSnippet,
  syncPluginToGlobalConfig,
  resolveDeployedHookCommand,
  appendPreToolUseEventArg,
  buildDynamicPreToolUseMatcher,
  buildPluginMcpConfig,
  syncProductJsonChecksums,
  preserveDePatchRemoteFiles,
  readPluginMeta,
  hashFileSha256,
  posixShellQuote,
  retireLiveAsar,
  inspectMacOsAsarIntegrity,
  clearUninstallTombstones,
  updatePluginInstallMetaFingerprint,
  recordRepatchState,
  parsePosixPsEtimeSec,
  getRunningAntigravityUiAgeSec,
  evaluatePostUpdateHandoverEligibility,
  writeApplyRestartCmd,
  writeResumeChatRequest,
  scheduleDetachedRelaunch,
  writeOnExitActivateWsh,
  writeOnExitActivatePosix,
  pruneInstallTempFiles,
  buildPatchedStaging,
  runInstall,
  syncPerfFlagAndLightMaintenance,
};
