#!/usr/bin/env node
/**
 * Rudex Smart Launcher for `chrome-devtools-mcp` (Windows · macOS · Linux)
 *
 * Eliminates the ~900ms `cmd.exe /c npx -y chrome-devtools-mcp@latest` wrapper tax
 * (1,069 ms -> ~177 ms cold MCP `initialize`, ~6.0x faster) and removes offline/VPN
 * npm registry lookup failures by resolving the highest valid cached version in
 * npm's `_npx` cache (<0.2 ms) and loading it directly in-process via dynamic `import()`.
 *
 * If the npm cache is empty/cleared (or `--force-npx` / `RUDEX_CHROME_DEVTOOLS_FORCE_NPX=1`),
 * it locates `npx` across PATH, sibling of `process.execPath` (`npx-cli.js` direct on Windows
 * to avoid `cmd.exe` grandchild orphan leaks), Homebrew, Volta, mise, asdf, fnm, and nvm —
 * surviving GUI-launched Electron minimal PATHs (e.g. macOS `launchd`) — and forwards all
 * CLI arguments, stdio streams, signals (SIGINT/SIGTERM), and exit codes.
 *
 * Zero external dependencies. Safe for Node >= 18 and `ELECTRON_RUN_AS_NODE=1`.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import cp from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

// Placed after static ESM imports (which hoist in ES modules) before any fs calls.
if (typeof process === "object") {
  process.noAsar = true;
}

const PKG_NAME = "chrome-devtools-mcp";
const FALLBACK_ENTRYPOINTS = [
  "out/Default/gen/src/bin/chrome-devtools-mcp.js",
  "build/src/index.js",
  "build/src/bin/chrome-devtools-mcp.js",
  "dist/index.js",
];

/**
 * Parse a SemVer string into comparable numeric tuple + prerelease flag.
 * Stable releases rank higher than prereleases of the same major.minor.patch.
 */
export function parseSemver(raw) {
  const s = String(raw || "").trim().replace(/^v/i, "");
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(s);
  if (!m) return { major: 0, minor: 0, patch: 0, prerelease: "", valid: false };
  return {
    major: parseInt(m[1], 10) || 0,
    minor: parseInt(m[2], 10) || 0,
    patch: parseInt(m[3], 10) || 0,
    prerelease: m[4] || "",
    valid: true,
  };
}

function comparePrerelease(a, b) {
  const partsA = a.split(".");
  const partsB = b.split(".");
  const len = Math.min(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const ia = partsA[i];
    const ib = partsB[i];
    if (ia === ib) continue;
    const numA = /^\d+$/.test(ia);
    const numB = /^\d+$/.test(ib);
    if (numA && numB) {
      const ba = BigInt(ia);
      const bb = BigInt(ib);
      if (ba !== bb) return ba < bb ? -1 : 1;
      // Preserve strict weak ordering when leading zeros make values equal (e.g. `01` vs `1`)
      continue;
    }
    // SemVer 2.0.0 §11.4.3: numeric identifiers always have lower precedence than non-numeric
    if (numA !== numB) return numA ? -1 : 1;
    return ia < ib ? -1 : 1;
  }
  return partsA.length - partsB.length;
}

export function compareSemver(a, b) {
  const pa = typeof a === "string" ? parseSemver(a) : a;
  const pb = typeof b === "string" ? parseSemver(b) : b;
  if (pa.valid !== pb.valid) return pa.valid ? 1 : -1;
  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;
  if (!pa.prerelease && pb.prerelease) return 1;
  if (pa.prerelease && !pb.prerelease) return -1;
  if (pa.prerelease === pb.prerelease) return 0;
  return comparePrerelease(pa.prerelease, pb.prerelease);
}

/**
 * Return candidate npm `_npx` cache directories across Windows, macOS, and Linux.
 */
export function getNpxCacheRoots(env = process.env, platform = process.platform, homeDir = os.homedir()) {
  if (env.RUDEX_CHROME_DEVTOOLS_CACHE_DIR) {
    const delim = platform === "win32" ? ";" : ":";
    return env.RUDEX_CHROME_DEVTOOLS_CACHE_DIR.split(delim).filter(Boolean);
  }
  const roots = [];
  const push = (p) => { if (p && !roots.includes(p)) roots.push(p); };
  if (env.npm_config_cache) push(path.join(env.npm_config_cache, "_npx"));
  if (env.NPM_CONFIG_CACHE) push(path.join(env.NPM_CONFIG_CACHE, "_npx"));
  if (platform === "win32") {
    const localApp = env.LOCALAPPDATA || path.join(homeDir, "AppData", "Local");
    const appData = env.APPDATA || path.join(homeDir, "AppData", "Roaming");
    push(path.join(localApp, "npm-cache", "_npx"));
    push(path.join(appData, "npm-cache", "_npx"));
  } else if (platform === "darwin") {
    push(path.join(homeDir, ".npm", "_npx"));
    push(path.join(homeDir, "Library", "Caches", "npm", "_npx"));
    if (env.XDG_CACHE_HOME) push(path.join(env.XDG_CACHE_HOME, "npm", "_npx"));
  } else {
    push(path.join(homeDir, ".npm", "_npx"));
    const xdgCache = env.XDG_CACHE_HOME || path.join(homeDir, ".cache");
    push(path.join(xdgCache, "npm", "_npx"));
  }
  return roots;
}

/**
 * Return candidate global `node_modules/chrome-devtools-mcp` package directories.
 * Skipped when `RUDEX_CHROME_DEVTOOLS_CACHE_DIR` explicitly overrides cache discovery.
 */
export function getGlobalPkgDirs(env = process.env, platform = process.platform, homeDir = os.homedir(), execPath = process.execPath) {
  if (env.RUDEX_CHROME_DEVTOOLS_CACHE_DIR) return [];
  const dirs = [];
  const push = (p) => { if (p && !dirs.includes(p)) dirs.push(p); };
  const prefix = env.npm_config_prefix || env.NPM_CONFIG_PREFIX;
  if (prefix) {
    push(platform === "win32"
      ? path.join(prefix, "node_modules", PKG_NAME)
      : path.join(prefix, "lib", "node_modules", PKG_NAME));
  }
  if (execPath) {
    const binDir = path.dirname(execPath);
    push(platform === "win32"
      ? path.join(binDir, "node_modules", PKG_NAME)
      : path.resolve(binDir, "..", "lib", "node_modules", PKG_NAME));
  }
  if (platform === "win32") {
    const appData = env.APPDATA || path.join(homeDir, "AppData", "Roaming");
    push(path.join(appData, "npm", "node_modules", PKG_NAME));
  } else if (platform === "darwin") {
    push(`/opt/homebrew/lib/node_modules/${PKG_NAME}`);
    push(`/usr/local/lib/node_modules/${PKG_NAME}`);
  } else {
    push(`/usr/local/lib/node_modules/${PKG_NAME}`);
    push(`/usr/lib/node_modules/${PKG_NAME}`);
    push(path.join(homeDir, ".local", "lib", "node_modules", PKG_NAME));
  }
  return dirs;
}

/**
 * Resolve the executable JS entrypoint inside a `chrome-devtools-mcp` package dir.
 * Enforces `realpath` containment inside `pkgDir` (case-insensitive on win32;
 * `realpathSync` canonicalizes case on macOS APFS/HFS+ and preserves case on Linux).
 */
export function resolvePackageBin(pkgDir) {
  const pkgJsonPath = path.join(pkgDir, "package.json");
  let pkg = null;
  try {
    if (!fs.existsSync(pkgJsonPath)) return null;
    pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
  } catch {
    return null;
  }
  if (!pkg || pkg.name !== PKG_NAME) return null;

  const relCandidates = [];
  if (typeof pkg.bin === "string" && pkg.bin.trim()) {
    relCandidates.push(pkg.bin.trim());
  } else if (pkg.bin && typeof pkg.bin === "object") {
    const primary = typeof pkg.bin[PKG_NAME] === "string" ? pkg.bin[PKG_NAME].trim() : "";
    if (primary) relCandidates.push(primary);
  }
  for (const fb of FALLBACK_ENTRYPOINTS) {
    if (!relCandidates.includes(fb)) relCandidates.push(fb);
  }
  if (pkg.bin && typeof pkg.bin === "object") {
    for (const [k, v] of Object.entries(pkg.bin)) {
      // Never pick the standalone non-MCP `chrome-devtools` CLI binary as the MCP server
      if (k === PKG_NAME || k === "chrome-devtools") continue;
      if (typeof v === "string" && v.trim() && !relCandidates.includes(v.trim())) {
        relCandidates.push(v.trim());
      }
    }
  }

  let realRoot;
  try {
    realRoot = fs.realpathSync(pkgDir);
  } catch {
    return null;
  }
  const normRoot = process.platform === "win32" ? realRoot.toLowerCase() : realRoot;
  const rootPrefix = normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep;

  for (const rel of relCandidates) {
    if (path.isAbsolute(rel)) continue;
    const candidate = path.resolve(pkgDir, rel);
    try {
      if (!fs.existsSync(candidate)) continue;
      const st = fs.statSync(candidate);
      if (!st.isFile()) continue;
      const realCand = fs.realpathSync(candidate);
      const normCand = process.platform === "win32" ? realCand.toLowerCase() : realCand;
      if (!normCand.startsWith(rootPrefix)) continue;
      return {
        bin: realCand,
        version: typeof pkg.version === "string" ? pkg.version : "0.0.0",
        type: pkg.type === "module" ? "module" : "commonjs",
        mtimeMs: st.mtimeMs || 0,
        pkgDir: realRoot,
      };
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Scan candidate cache roots (+ global `node_modules` unless `opts.roots` is explicitly pinned)
 * and pick the highest valid SemVer `chrome-devtools-mcp` binary (breaking ties by newest mtime).
 */
export function findCachedChromeDevtoolsCandidates(opts = {}) {
  const customRoots = Array.isArray(opts.roots);
  const roots = customRoots ? opts.roots : getNpxCacheRoots(opts.env, opts.platform, opts.homeDir);
  const candidates = [];

  for (const root of roots) {
    let entries;
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      // Allow symlinks inside `_npx` (e.g. NixOS/containerized caches)
      if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
      const pkgDir = path.join(root, ent.name, "node_modules", PKG_NAME);
      const resolved = resolvePackageBin(pkgDir);
      if (resolved) candidates.push(resolved);
    }
  }

  const includeGlobal = opts.includeGlobal !== undefined ? Boolean(opts.includeGlobal) : !customRoots;
  if (includeGlobal) {
    for (const pkgDir of getGlobalPkgDirs(opts.env, opts.platform, opts.homeDir, opts.execPath)) {
      const resolved = resolvePackageBin(pkgDir);
      if (resolved) candidates.push(resolved);
    }
  }

  if (Array.isArray(opts.extraPkgDirs)) {
    for (const pkgDir of opts.extraPkgDirs) {
      const resolved = resolvePackageBin(pkgDir);
      if (resolved) candidates.push(resolved);
    }
  }

  candidates.sort((a, b) => {
    const vc = compareSemver(b.version, a.version);
    if (vc !== 0) return vc;
    return (b.mtimeMs || 0) - (a.mtimeMs || 0);
  });

  return candidates;
}

export function findCachedChromeDevtoolsBin(opts = {}) {
  const candidates = findCachedChromeDevtoolsCandidates(opts);
  return candidates.length > 0 ? candidates[0] : null;
}

function isExecutableFile(p, isWin) {
  try {
    const st = fs.statSync(p);
    if (!st.isFile()) return false;
    if (!isWin) fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findHighestVersionedNpx(baseDir, relSubpath, isWin) {
  let entries;
  try {
    entries = fs.readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return null;
  }
  const found = [];
  for (const ent of entries) {
    if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
    const sv = parseSemver(ent.name);
    if (!sv.valid || sv.major < 18) continue;
    const cand = path.join(baseDir, ent.name, ...relSubpath);
    if (isExecutableFile(cand, isWin)) found.push({ cand, version: ent.name });
  }
  found.sort((a, b) => compareSemver(b.version, a.version));
  return found.length > 0 ? found[0].cand : null;
}

function readEnvPathEntries(env, isWin) {
  if (!env || typeof env !== "object") return [];
  const delim = isWin ? ";" : ":";
  const rawVals = [];
  if (isWin) {
    // Plain JS objects (unlike Node's process.env proxy) can hold `path`, `PaTh`, or duplicate `PATH`+`Path` keys.
    for (const k of Object.keys(env)) {
      if (k.toLowerCase() === "path" && env[k] != null && String(env[k]).length > 0) {
        rawVals.push(String(env[k]));
      }
    }
  } else if (env.PATH != null && String(env.PATH).length > 0) {
    rawVals.push(String(env.PATH));
  }
  const entries = [];
  const seen = new Set();
  for (const val of rawVals) {
    for (const part of val.split(delim)) {
      const unquoted = part.trim().replace(/^"|"$/g, "");
      if (!unquoted) continue;
      const key = isWin ? unquoted.toLowerCase() : unquoted;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push(unquoted);
    }
  }
  return entries;
}

/**
 * Locate `npx` reliably even under GUI minimal PATHs (macOS `launchd`, Linux desktop).
 * On Windows, prefers invoking `npx-cli.js` directly via `node.exe` when alongside a standard
 * Node installation to eliminate `cmd.exe` wrapper overhead and grandchild signal-orphan leaks.
 */
export function findNpxBinary(opts = {}) {
  const env = opts.env || process.env;
  const platform = opts.platform || process.platform;
  const homeDir = opts.homeDir || os.homedir();
  const execPath = opts.execPath || process.execPath;
  const isWin = platform === "win32";

  if (opts.npxCommand) {
    return { command: opts.npxCommand, prefixArgs: [], binDir: path.dirname(opts.npxCommand), kind: "explicit" };
  }

  const tryUpgradeWinNpxCli = (npxDir) => {
    if (!isWin) return null;
    const nodeExe = path.join(npxDir, "node.exe");
    const npxCli = path.join(npxDir, "node_modules", "npm", "bin", "npx-cli.js");
    if (fs.existsSync(npxCli)) {
      const runtime = fs.existsSync(nodeExe) ? nodeExe : execPath;
      if (runtime && fs.existsSync(runtime)) {
        return { command: runtime, prefixArgs: [npxCli], binDir: npxDir, kind: "node_npx_cli" };
      }
    }
    return null;
  };

  // 1. Respect PATH entries first (case-insensitive / multi-key merge on Windows plain env objects)
  const pathNames = isWin ? ["npx.cmd", "npx.exe"] : ["npx"];
  for (const dir of readEnvPathEntries(env, isWin)) {
    for (const nm of pathNames) {
      const cand = path.join(dir, nm);
      if (isExecutableFile(cand, isWin)) {
        const directCli = tryUpgradeWinNpxCli(dir);
        if (directCli) return directCli;
        return { command: cand, prefixArgs: [], binDir: dir, kind: "path" };
      }
    }
  }

  // 2. Sibling right next to running `node` executable (`process.execPath`)
  if (execPath) {
    const selfDir = path.dirname(execPath);
    const directCli = tryUpgradeWinNpxCli(selfDir);
    if (directCli) return directCli;
    for (const nm of pathNames) {
      const sib = path.join(selfDir, nm);
      if (isExecutableFile(sib, isWin)) {
        return { command: sib, prefixArgs: [], binDir: selfDir, kind: "sibling" };
      }
    }
  }

  // 3. Standard GUI-hidden locations (Homebrew, Volta, mise, asdf, fnm, nvm, Windows installers)
  if (isWin) {
    const pf = env.ProgramFiles || "C:\\Program Files";
    const localApp = env.LOCALAPPDATA || path.join(homeDir, "AppData", "Local");
    const winDirs = [
      path.join(pf, "nodejs"),
      path.join(localApp, "Programs", "nodejs"),
      env.NVM_SYMLINK || "",
      env.VOLTA_HOME ? path.join(env.VOLTA_HOME, "bin") : path.join(localApp, "Volta", "bin"),
      env.VOLTA_HOME || "",
      path.join(homeDir, "scoop", "shims"),
    ].filter(Boolean);
    for (const dir of winDirs) {
      const directCli = tryUpgradeWinNpxCli(dir);
      if (directCli) return directCli;
      for (const nm of pathNames) {
        const cand = path.join(dir, nm);
        if (isExecutableFile(cand, true)) {
          return { command: cand, prefixArgs: [], binDir: dir, kind: "known_dir" };
        }
      }
    }
  } else {
    const posixCandidates = [
      "/opt/homebrew/bin/npx",
      "/usr/local/bin/npx",
      "/opt/local/bin/npx",
      "/home/linuxbrew/.linuxbrew/bin/npx",
      "/usr/bin/npx",
      env.VOLTA_HOME ? path.join(env.VOLTA_HOME, "bin", "npx") : "",
      path.join(homeDir, ".volta", "bin", "npx"),
      path.join(homeDir, ".local", "share", "mise", "shims", "npx"),
      path.join(homeDir, ".mise", "shims", "npx"),
      path.join(env.ASDF_DATA_DIR || path.join(homeDir, ".asdf"), "shims", "npx"),
      path.join(homeDir, ".local", "share", "fnm", "aliases", "default", "bin", "npx"),
      path.join(homeDir, "Library", "Application Support", "fnm", "aliases", "default", "bin", "npx"),
      path.join(homeDir, ".fnm", "aliases", "default", "bin", "npx"),
      path.join(homeDir, ".local", "bin", "npx"),
    ].filter(Boolean);
    for (const cand of posixCandidates) {
      if (isExecutableFile(cand, false)) {
        return { command: cand, prefixArgs: [], binDir: path.dirname(cand), kind: "known_dir" };
      }
    }
    const nvmRoot = env.NVM_DIR || path.join(homeDir, ".nvm");
    const nvmNpx = findHighestVersionedNpx(path.join(nvmRoot, "versions", "node"), ["bin", "npx"], false);
    if (nvmNpx) return { command: nvmNpx, prefixArgs: [], binDir: path.dirname(nvmNpx), kind: "nvm" };
    const fnmNpx =
      findHighestVersionedNpx(path.join(homeDir, ".local", "share", "fnm", "node-versions"), ["installation", "bin", "npx"], false) ||
      findHighestVersionedNpx(path.join(homeDir, "Library", "Application Support", "fnm", "node-versions"), ["installation", "bin", "npx"], false) ||
      findHighestVersionedNpx(path.join(homeDir, ".fnm", "node-versions"), ["installation", "bin", "npx"], false);
    if (fnmNpx) return { command: fnmNpx, prefixArgs: [], binDir: path.dirname(fnmNpx), kind: "fnm" };
    const miseNpx = findHighestVersionedNpx(path.join(homeDir, ".local", "share", "mise", "installs", "node"), ["bin", "npx"], false);
    if (miseNpx) return { command: miseNpx, prefixArgs: [], binDir: path.dirname(miseNpx), kind: "mise" };
    const asdfNpx = findHighestVersionedNpx(path.join(env.ASDF_DATA_DIR || path.join(homeDir, ".asdf"), "installs", "nodejs"), ["bin", "npx"], false);
    if (asdfNpx) return { command: asdfNpx, prefixArgs: [], binDir: path.dirname(asdfNpx), kind: "asdf" };
  }

  return { command: "npx", prefixArgs: [], binDir: null, kind: "bare" };
}

const WIN_CMD_UNSAFE_ARG_RE = /[\r\n\0&|<>^%!"]/;

function quoteWindowsCmdToken(token, forceQuote = false) {
  const s = String(token == null ? "" : token);
  if (WIN_CMD_UNSAFE_ARG_RE.test(s)) {
    throw new Error("Refused unsafe Windows cmd.exe metacharacter in launcher argument");
  }
  if (!forceQuote && s.length > 0 && !/[\s(),;=]/.test(s)) {
    return s;
  }
  // Double trailing backslashes so the closing quote stays literal for argv parsers.
  return `"${s.replace(/(\\+)$/, "$1$1")}"`;
}

/**
 * Spawn `npx -y chrome-devtools-mcp@latest <args>` forwarding stdio, signals, and exit code.
 */
export function spawnNpxFallback(args, opts = {}) {
  const platform = opts.platform || process.platform;
  const isWin = platform === "win32";
  const baseEnv = opts.env || process.env;
  const resolved = findNpxBinary(opts);
  const baseNpxArgs = [...resolved.prefixArgs, "-y", `${PKG_NAME}@latest`, ...args];

  let spawnBin;
  let spawnArgs;
  let verbatimArgs = false;
  if (isWin && (resolved.command === "npx" || /\.(?:cmd|bat)$/i.test(resolved.command))) {
    // Node 20.12+/22+ rejects direct spawn of .cmd/.bat with EINVAL; /d disables AutoRun stdout pollution.
    // Validate and quote verbatim with /d /s /c so cmd.exe strips only the outermost quotes without metacharacter execution.
    const quotedParts = [
      quoteWindowsCmdToken(resolved.command, true),
      ...baseNpxArgs.map((a) => quoteWindowsCmdToken(a, false)),
    ];
    spawnBin = "cmd.exe";
    spawnArgs = ["/d", "/s", "/c", `"${quotedParts.join(" ")}"`];
    verbatimArgs = true;
  } else {
    spawnBin = resolved.command;
    spawnArgs = baseNpxArgs;
  }

  // Prepend resolved bin dir to child PATH so `#!/usr/bin/env node` inside `npx` works under GUI launchd.
  // On Windows, merge & deduplicate all case variants (`PATH`, `Path`, `path`, `PaTh`) unconditionally.
  const childEnv = Object.assign({}, baseEnv);
  const execPath = opts.execPath || process.execPath;
  if (
    isWin &&
    resolved.kind === "node_npx_cli" &&
    execPath &&
    resolved.command.toLowerCase() === execPath.toLowerCase() &&
    (Boolean(process.versions && process.versions.electron) || !/(?:^|[\\/])node\.exe$/i.test(resolved.command))
  ) {
    for (const k of Object.keys(childEnv)) {
      if (k.toLowerCase() === "electron_run_as_node" && k !== "ELECTRON_RUN_AS_NODE") {
        delete childEnv[k];
      }
    }
    childEnv.ELECTRON_RUN_AS_NODE = "1";
    if (!childEnv.ELECTRON_NO_ASAR) childEnv.ELECTRON_NO_ASAR = "1";
  }
  const delim = isWin ? ";" : ":";
  const mergedPath = readEnvPathEntries(childEnv, isWin);
  const wantPrepend = Boolean(resolved.binDir && resolved.binDir !== ".");
  if (wantPrepend) {
    const normTarget = isWin ? resolved.binDir.toLowerCase() : resolved.binDir;
    const already = mergedPath.some((p) => (isWin ? p.toLowerCase() : p) === normTarget);
    if (!already) mergedPath.unshift(resolved.binDir);
  }
  if (isWin) {
    const pathKeys = Object.keys(childEnv).filter((k) => k.toLowerCase() === "path");
    if (wantPrepend || pathKeys.length > 1) {
      const targetKey = pathKeys.includes("PATH") ? "PATH" : (pathKeys[0] || "PATH");
      for (const k of pathKeys) {
        if (k !== targetKey) delete childEnv[k];
      }
      childEnv[targetKey] = mergedPath.join(delim);
    }
  } else if (wantPrepend) {
    childEnv.PATH = mergedPath.join(delim);
  }

  const spawnOptions = {
    stdio: opts.stdio || "inherit",
    windowsHide: true,
    env: childEnv,
  };
  if (verbatimArgs) {
    spawnOptions.windowsVerbatimArguments = true;
  }
  const child = cp.spawn(spawnBin, spawnArgs, spawnOptions);

  const isWinCmdWrapper = isWin && verbatimArgs;
  const forwardSig = (sig) => {
    try {
      if (!child.pid || child.killed) return;
      if (isWinCmdWrapper) {
        const sysRoot = childEnv.SystemRoot || process.env.SystemRoot || "C:\\Windows";
        const taskkill = path.join(sysRoot, "System32", "taskkill.exe");
        const tk = cp.spawn(taskkill, ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore", windowsHide: true });
        tk.on("error", () => {
          try { child.kill(sig); } catch {}
        });
        if (tk.unref) tk.unref();
        return;
      }
      child.kill(sig);
    } catch {}
  };
  const onInt = () => forwardSig("SIGINT");
  const onTerm = () => forwardSig("SIGTERM");
  process.on("SIGINT", onInt);
  process.on("SIGTERM", onTerm);

  return new Promise((resolve, reject) => {
    child.once("error", (err) => {
      process.removeListener("SIGINT", onInt);
      process.removeListener("SIGTERM", onTerm);
      reject(err);
    });
    child.once("exit", (code, signal) => {
      process.removeListener("SIGINT", onInt);
      process.removeListener("SIGTERM", onTerm);
      if (signal) {
        const sigCode = (os.constants && os.constants.signals && os.constants.signals[signal]) || 1;
        resolve(128 + sigCode);
      } else {
        resolve(typeof code === "number" ? code : 0);
      }
    });
  });
}

export async function launchChromeDevtools(argv = process.argv.slice(2), opts = {}) {
  const t0 = performance.now();
  const env = opts.env || process.env;
  const forceNpx = env.RUDEX_CHROME_DEVTOOLS_FORCE_NPX === "1" || argv[0] === "--force-npx";
  const cleanArgs = argv[0] === "--force-npx" ? argv.slice(1) : argv;
  const candidates = forceNpx ? [] : findCachedChromeDevtoolsCandidates(opts);
  const cached = candidates.length > 0 ? candidates[0] : null;
  const lookupMs = +(performance.now() - t0).toFixed(3);

  if (cleanArgs[0] === "--launcher-info") {
    const info = {
      ok: true,
      mode: cached ? "cached" : "npx_fallback",
      lookupMs,
      selected: cached ? { version: cached.version, type: cached.type, bin: cached.bin } : null,
      roots: Array.isArray(opts.roots) ? opts.roots : getNpxCacheRoots(opts.env, opts.platform, opts.homeDir),
      npxFallback: findNpxBinary(opts),
    };
    process.stdout.write(JSON.stringify(info) + "\n");
    return 0;
  }

  if (candidates.length > 0) {
    const origArgv = process.argv;
    const triedBins = new Set();
    for (const cand of candidates) {
      if (!cand || !cand.bin || triedBins.has(cand.bin)) continue;
      triedBins.add(cand.bin);
      // Load directly in-process (zero extra Node process spawn!)
      process.argv = [origArgv[0], cand.bin, ...cleanArgs];
      try {
        await import(pathToFileURL(cand.bin).href);
        return null; // Imported MCP server owns the event loop lifecycle
      } catch (err) {
        process.stderr.write(`[chrome-devtools-launcher] Failed to load cached ${cand.bin}: ${err && err.message ? err.message : String(err)}\n`);
      }
    }
    process.argv = origArgv;
  }

  return await spawnNpxFallback(cleanArgs, opts);
}

export function isMainModule(metaUrl = import.meta.url, argv1 = process.argv[1], platform = process.platform) {
  try {
    if (!argv1) return false;
    const norm = (p) => {
      let resolved;
      try { resolved = fs.realpathSync(p); } catch { resolved = path.resolve(p); }
      return platform === "win32" ? resolved.toLowerCase() : resolved;
    };
    return norm(fileURLToPath(metaUrl)) === norm(argv1);
  } catch {
    return false;
  }
}

if (isMainModule()) {
  launchChromeDevtools(process.argv.slice(2)).then((code) => {
    if (typeof code === "number") process.exit(code);
  }).catch((err) => {
    process.stderr.write(`[chrome-devtools-launcher] ${err && err.message ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
