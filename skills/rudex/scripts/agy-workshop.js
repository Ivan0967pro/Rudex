"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const SAFE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,60}$/i;
const SAFE_RULE_FILE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const WIN_RESERVED_DEVICE_RE = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;
const UNSAFE_META_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isWindowsReservedDeviceName(fileName) {
  const base = path.basename(String(fileName || "").trim());
  const firstSeg = base.split(".")[0].trim();
  return WIN_RESERVED_DEVICE_RE.test(firstSeg);
}

const CYR_TO_LATIN = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

let cachedSystemFonts = null;
let cachedSystemFontsAt = 0;

function getGlobalConfigDir() {
  if (process.env.RUDEX_AGY_CONFIG_DIR && process.env.RUDEX_AGY_CONFIG_DIR.trim()) {
    return path.resolve(process.env.RUDEX_AGY_CONFIG_DIR.trim());
  }
  return path.join(os.homedir(), ".gemini", "config");
}

function readTextSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return "";
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "";
  }
}

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    const cleaned = raw.replace(/^\uFEFF/, "").trim();
    return cleaned ? JSON.parse(cleaned) : null;
  } catch {
    return null;
  }
}

function isSymlinkPath(targetPath) {
  if (!targetPath || typeof targetPath !== "string") return false;
  try {
    return fs.lstatSync(targetPath).isSymbolicLink();
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return false;
    return true;
  }
}

function renameFileAtomicSafe(srcPath, destPath) {
  const srcDir = path.dirname(srcPath);
  const destDir = path.dirname(destPath);
  const maxAttempts = 4;
  const spinBuf = typeof SharedArrayBuffer === "function" ? new Int32Array(new SharedArrayBuffer(4)) : null;
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (isSymlinkPath(srcPath) || isSymlinkPath(destPath) || isSymlinkPath(srcDir) || isSymlinkPath(destDir)) {
      const err = new Error("PATH_NOT_ALLOWED");
      err.code = "SYMLINK_NOT_ALLOWED";
      throw err;
    }
    try {
      fs.renameSync(srcPath, destPath);
      return;
    } catch (renErr) {
      lastErr = renErr;
      const code = renErr && renErr.code ? String(renErr.code) : "";
      if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") break;
      if (attempt < maxAttempts - 1 && spinBuf) {
        try { Atomics.wait(spinBuf, 0, 0, Math.min(24, 8 * (attempt + 1))); } catch {}
      }
    }
  }
  throw lastErr || new Error("ATOMIC_RENAME_FAILED");
}

function writeFileAtomic(filePath, content, options = {}) {
  if (isSymlinkPath(filePath)) {
    const err = new Error("PATH_NOT_ALLOWED");
    err.code = "SYMLINK_NOT_ALLOWED";
    throw err;
  }
  const dir = path.dirname(filePath);
  if (isSymlinkPath(dir)) {
    const err = new Error("PATH_NOT_ALLOWED");
    err.code = "SYMLINK_NOT_ALLOWED";
    throw err;
  }
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
  let renamed = false;
  const hasMode = options && Number.isInteger(options.mode);
  const writeOpts = hasMode ? { encoding: "utf8", flag: "wx", mode: options.mode } : { encoding: "utf8", flag: "wx" };
  try {
    fs.writeFileSync(tmpPath, content, writeOpts);
    if (hasMode && process.platform !== "win32") {
      try { fs.chmodSync(tmpPath, options.mode); } catch {}
    }
    renameFileAtomicSafe(tmpPath, filePath);
    if (hasMode && process.platform !== "win32") {
      try { fs.chmodSync(filePath, options.mode); } catch {}
    }
    renamed = true;
  } finally {
    if (!renamed) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    }
  }
}

const SENSITIVE_DEFAULT_DOTDIRS = new Set([".ssh", ".gnupg", ".aws", ".kube"]);

function resolveRealOrParent(targetPath) {
  if (!targetPath || typeof targetPath !== "string") return "";
  let resolved;
  try {
    resolved = path.resolve(targetPath);
  } catch {
    return "";
  }
  const parsed = path.parse(resolved);
  const root = parsed.root;
  if (!root) return "";
  const rest = resolved.slice(root.length);
  const parts = rest ? rest.split(/[\\/]+/).filter(Boolean) : [];
  let cur = root;
  for (let i = 0; i < parts.length; i += 1) {
    const next = path.join(cur, parts[i]);
    let st;
    try {
      st = fs.lstatSync(next);
    } catch (err) {
      if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
        try {
          const realBase = fs.realpathSync(cur);
          return path.join(realBase, ...parts.slice(i));
        } catch {
          return "";
        }
      }
      return "";
    }
    if (st.isSymbolicLink()) {
      try {
        cur = fs.realpathSync(next);
      } catch {
        // Dangling intermediate symlink, symlink loop, or access error — fail closed
        return "";
      }
    } else {
      cur = next;
    }
  }
  try {
    return fs.realpathSync(cur);
  } catch {
    return "";
  }
}

function isUncPath(p) {
  return typeof p === "string" && /^(?:\\\\|\/\/)/.test(p.trim());
}

function isSafeWorkspaceRoot(workspacePath, allowedWorkspaces) {
  if (!workspacePath || typeof workspacePath !== "string") return false;
  const trimmed = workspacePath.trim();
  if (!trimmed || isUncPath(trimmed)) return false;
  const resolved = resolveRealOrParent(trimmed);
  if (!resolved || isUncPath(resolved)) return false;
  const parsedRoot = path.parse(resolved).root;
  const caseInsensitiveFs = process.platform === "win32" || process.platform === "darwin";
  const norm = caseInsensitiveFs ? resolved.toLowerCase() : resolved;
  const normRoot = caseInsensitiveFs ? parsedRoot.toLowerCase() : parsedRoot;
  if (!norm || norm === normRoot) return false;
  const homeResolved = resolveRealOrParent(os.homedir()) || path.resolve(os.homedir());
  const homeNorm = caseInsensitiveFs ? homeResolved.toLowerCase() : homeResolved;
  if (norm === homeNorm) return false;
  if (process.platform === "win32") {
    const rawWinDirs = [
      process.env.WINDIR || process.env.SystemRoot || "C:\\Windows",
      process.env.ProgramFiles || "C:\\Program Files",
      process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
    ];
    for (const rawSysDir of rawWinDirs) {
      if (!rawSysDir) continue;
      for (const candidate of [path.resolve(rawSysDir), resolveRealOrParent(rawSysDir)]) {
        const sysDir = candidate.toLowerCase();
        if (sysDir && (norm === sysDir || norm.startsWith(sysDir + path.sep))) return false;
      }
    }
  } else {
    const rawPosixDirs = ["/etc", "/usr", "/bin", "/sbin", "/lib", "/lib64", "/System", "/Library", "/proc", "/sys", "/dev"];
    if (process.platform === "darwin") {
      rawPosixDirs.push("/private/etc", "/private/var");
    }
    const darwinUserTmpNorm = process.platform === "darwin"
      ? resolveRealOrParent(os.tmpdir()).toLowerCase().replace(/\/+$/, "")
      : "";
    const insideDarwinUserTmp = Boolean(
      darwinUserTmpNorm &&
      darwinUserTmpNorm.startsWith("/private/var/folders/") &&
      norm.startsWith(darwinUserTmpNorm + "/")
    );
    for (const rawSysDir of rawPosixDirs) {
      for (const candidate of [rawSysDir, resolveRealOrParent(rawSysDir)]) {
        const sysDir = (caseInsensitiveFs ? candidate.toLowerCase() : candidate).replace(/\/+$/, "");
        if (!sysDir) continue;
        if (insideDarwinUserTmp && (sysDir === "/var" || sysDir === "/private/var")) continue;
        if (norm === sysDir || norm.startsWith(sysDir + "/")) return false;
      }
    }
  }
  if (Array.isArray(allowedWorkspaces)) {
    return allowedWorkspaces.length > 0 && isPathInside(resolved, allowedWorkspaces);
  }
  const relSegments = norm.slice(normRoot.length).split(/[\\/]+/).filter(Boolean);
  if (relSegments.some((seg) => SENSITIVE_DEFAULT_DOTDIRS.has(seg.toLowerCase()))) {
    return false;
  }
  return true;
}

function isPathInside(candidatePath, allowedRoots) {
  if (!candidatePath || typeof candidatePath !== "string" || isUncPath(candidatePath)) return false;
  const resolved = resolveRealOrParent(candidatePath);
  if (!resolved || isUncPath(resolved)) return false;
  const caseInsensitiveFs = process.platform === "win32" || process.platform === "darwin";
  const normCand = caseInsensitiveFs ? resolved.toLowerCase() : resolved;
  for (let i = 0; i < allowedRoots.length; i += 1) {
    const root = allowedRoots[i];
    if (!root) continue;
    const r = resolveRealOrParent(root);
    if (!r) continue;
    const normRoot = caseInsensitiveFs ? r.toLowerCase() : r;
    const prefix = normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep;
    if (normCand === normRoot || normCand.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

function getAllowedRoots(workspacePath, allowedWorkspaces) {
  const roots = [getGlobalConfigDir()];
  if (workspacePath && typeof workspacePath === "string" && workspacePath.trim()) {
    if (isSafeWorkspaceRoot(workspacePath, allowedWorkspaces)) {
      const wp = path.resolve(workspacePath.trim());
      if (fs.existsSync(wp)) {
        roots.push(wp);
      }
    }
  }
  return roots;
}

const ALLOWED_ROOT_RULE_NAMES = new Set(["agents.md", "agents.md.disabled", "gemini.md", "gemini.md.disabled"]);
const WORKSPACE_AGENT_DIRS = [".agents", ".agent", "_agents", "_agent"];

function isAllowedRuleLocation(candidatePath, workspacePath, allowedWorkspaces) {
  if (!candidatePath || typeof candidatePath !== "string" || isUncPath(candidatePath)) return false;
  const resolved = resolveRealOrParent(candidatePath);
  if (!resolved) return false;
  const caseInsensitiveFs = process.platform === "win32" || process.platform === "darwin";
  const norm = (p) => {
    const r = resolveRealOrParent(p);
    return r ? (caseInsensitiveFs ? r.toLowerCase() : r) : "";
  };
  const candDir = norm(path.dirname(resolved));
  if (!candDir) return false;
  const baseLow = path.basename(resolved).toLowerCase();
  if (!/\.md(?:\.disabled)?$/i.test(baseLow)) return false;

  const globalDir = getGlobalConfigDir();
  if (candDir === norm(globalDir) && ALLOWED_ROOT_RULE_NAMES.has(baseLow)) return true;
  if (candDir === norm(path.join(globalDir, "rules"))) return true;

  if (workspacePath && typeof workspacePath === "string" && workspacePath.trim() && isSafeWorkspaceRoot(workspacePath, allowedWorkspaces)) {
    const wp = path.resolve(workspacePath.trim());
    if (fs.existsSync(wp)) {
      if (candDir === norm(wp) && ALLOWED_ROOT_RULE_NAMES.has(baseLow)) return true;
      for (const ad of WORKSPACE_AGENT_DIRS) {
        if (candDir === norm(path.join(wp, ad, "rules"))) return true;
      }
    }
  }
  return false;
}

function isSamePathFs(a, b) {
  if (a === b) return true;
  if (process.platform === "win32" || process.platform === "darwin") {
    return String(a || "").toLowerCase() === String(b || "").toLowerCase();
  }
  return false;
}

function resolveWorkspaceAgentsDir(workspacePath, allowedWorkspaces) {
  if (!workspacePath || typeof workspacePath !== "string" || !workspacePath.trim()) return "";
  if (!isSafeWorkspaceRoot(workspacePath, allowedWorkspaces)) return "";
  const wp = path.resolve(workspacePath.trim());
  if (!fs.existsSync(wp)) return "";
  for (const cand of WORKSPACE_AGENT_DIRS) {
    const full = path.join(wp, cand);
    if (fs.existsSync(full)) return full;
  }
  return path.join(wp, ".agents");
}

function parseYamlScalar(rawVal) {
  const val = String(rawVal || "").trim();
  if (val.length >= 2 && val.startsWith('"') && val.endsWith('"')) {
    try {
      return JSON.parse(val);
    } catch {
      return val.slice(1, -1);
    }
  }
  if (val.length >= 2 && val.startsWith("'") && val.endsWith("'")) {
    return val.slice(1, -1).replace(/''/g, "'");
  }
  return val;
}

function parseYamlInlineArray(rawVal) {
  const trimmed = String(rawVal || "").trim();
  if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) return null;
  const inner = trimmed.slice(1, -1).trim();
  if (!inner) return [];
  const items = [];
  let cur = "";
  let quote = "";
  let depth = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote) {
      cur += ch;
      if (quote === '"' && ch === "\\" && i + 1 < inner.length) {
        cur += inner[i + 1];
        i += 1;
      } else if (quote === "'" && ch === "'" && inner[i + 1] === "'") {
        cur += inner[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = "";
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === "[" || ch === "{") {
      depth += 1;
      cur += ch;
    } else if (ch === "]" || ch === "}") {
      depth -= 1;
      if (depth < 0) return null;
      cur += ch;
    } else if (ch === "," && depth === 0) {
      const part = cur.trim();
      if (part) items.push(parseYamlScalar(part));
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (quote || depth !== 0) return null;
  const tail = cur.trim();
  if (tail) items.push(parseYamlScalar(tail));
  return items;
}

function formatYamlScalar(value, forInlineArray) {
  const s = String(value == null ? "" : value).replace(/\r?\n/g, " ").trim();
  if (!s) return '""';
  const needsQuote = forInlineArray
    ? (/[:#"'{}[\],&*!?|<>=%@`\s]/.test(s) || /^(?:true|false|null|~)$/i.test(s))
    : (/[:#"'{}[\],&*!?|<>=%@`]/.test(s) || s.length > 80);
  return needsQuote ? JSON.stringify(s) : s;
}

function parseMarkdownFrontmatter(raw) {
  const text = String(raw || "").replace(/^\uFEFF/, "");
  const m = /^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)([\s\S]*)$/.exec(text);
  if (!m) {
    return { meta: {}, body: text };
  }
  const meta = {};
  const fmBody = typeof m[1] === "string" ? m[1] : "";
  if (!fmBody) {
    return { meta, body: m[2] || "" };
  }
  const lines = fmBody.split(/\r?\n/);
  let curKey = "";
  let blockStyle = "";
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*#/.test(line)) continue;
    const kv = /^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (kv) {
      const nextKey = kv[1].trim();
      if (UNSAFE_META_KEYS.has(nextKey)) {
        curKey = "";
        blockStyle = "";
        continue;
      }
      curKey = nextKey;
      blockStyle = "";
      const val = kv[2].trim();
      if (val === ">" || val === ">-") {
        blockStyle = "folded";
        meta[curKey] = "";
      } else if (val === "|" || val === "|-") {
        blockStyle = "literal";
        meta[curKey] = "";
      } else if (val.length >= 2 && ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))) {
        meta[curKey] = parseYamlScalar(val);
      } else if (val.startsWith("[") && val.endsWith("]")) {
        const parsedArr = parseYamlInlineArray(val);
        meta[curKey] = parsedArr !== null ? parsedArr : val;
      } else {
        meta[curKey] = val;
      }
    } else if (curKey && (blockStyle === "array" || (blockStyle === "" && meta[curKey] === "")) && /^\s*-\s*(.*)$/.test(line)) {
      const lm = /^\s*-\s*(.*)$/.exec(line);
      if (!Array.isArray(meta[curKey])) meta[curKey] = [];
      blockStyle = "array";
      const itemRaw = lm[1].trim();
      if (itemRaw) meta[curKey].push(parseYamlScalar(itemRaw));
    } else if (curKey && /^\s+/.test(line) && !Array.isArray(meta[curKey])) {
      const joiner = blockStyle === "literal" ? "\n" : " ";
      meta[curKey] = (meta[curKey] ? meta[curKey] + joiner : "") + line.trim();
    } else if (curKey && blockStyle === "literal" && line === "" && typeof meta[curKey] === "string" && meta[curKey]) {
      meta[curKey] += "\n";
    }
  }
  return { meta, body: m[2] || "" };
}

function buildMarkdownWithFrontmatter(metaObj, body) {
  const entries = Object.entries(metaObj || {}).filter(([k, v]) => {
    if (!k || UNSAFE_META_KEYS.has(k)) return false;
    if (v === undefined || v === null) return false;
    if (Array.isArray(v)) return true;
    return String(v).trim() !== "";
  });
  if (entries.length === 0) return String(body || "");
  const fmLines = ["---"];
  for (const [k, v] of entries) {
    if (Array.isArray(v)) {
      const cleanItems = v.filter((it) => it !== undefined && it !== null);
      if (cleanItems.length === 0) {
        fmLines.push(`${k}: []`);
      } else {
        const hasNewline = cleanItems.some((it) => /\r?\n/.test(String(it)));
        const inline = `[${cleanItems.map((it) => formatYamlScalar(it, true)).join(", ")}]`;
        if (!hasNewline && inline.length <= 80) {
          fmLines.push(`${k}: ${inline}`);
        } else {
          fmLines.push(`${k}:`);
          for (const it of cleanItems) {
            fmLines.push(`  - ${formatYamlScalar(it, false)}`);
          }
        }
      }
      continue;
    }
    const rawStr = String(v);
    if (/\r?\n/.test(rawStr)) {
      fmLines.push(`${k}: |`);
      const subLines = rawStr.replace(/\r\n/g, "\n").split("\n");
      for (const sl of subLines) {
        fmLines.push(sl ? `  ${sl}` : "");
      }
      continue;
    }
    fmLines.push(`${k}: ${formatYamlScalar(rawStr, false)}`);
  }
  fmLines.push("---", "");
  return fmLines.join("\n") + String(body || "").replace(/^\r?\n+/, "");
}

function isSafeReadableWorkshopFile(filePath, allowedRoots) {
  if (!filePath || typeof filePath !== "string") return false;
  if (isUncPath(filePath) || isSymlinkPath(filePath)) return false;
  if (Array.isArray(allowedRoots) && allowedRoots.length > 0 && !isPathInside(filePath, allowedRoots)) {
    return false;
  }
  return true;
}

function scanRulesInDir(dirPath, scope, priority, out, allowedRoots = null) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  if (!isSafeReadableWorkshopFile(dirPath, allowedRoots)) return;
  let entries = [];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const name = ent.name;
    const isEnabledMd = /\.md$/i.test(name);
    const isDisabledMd = /\.md\.disabled$/i.test(name);
    if (!isEnabledMd && !isDisabledMd) continue;
    const full = path.join(dirPath, name);
    if (!isSafeReadableWorkshopFile(full, allowedRoots)) continue;
    const raw = readTextSafe(full);
    const { meta, body } = parseMarkdownFrontmatter(raw);
    out.push({
      id: `${scope}:${full}`,
      scope,
      priority,
      fileName: name.replace(/\.disabled$/i, ""),
      name: meta.name || name.replace(/\.md(?:\.disabled)?$/i, ""),
      description: meta.description || "",
      trigger: meta.trigger || "always_on",
      enabled: isEnabledMd,
      path: full,
      content: raw,
      body,
    });
  }
}

function scanSkillsInDir(skillsRoot, scope, pluginName, out, allowedRoots = null) {
  if (!skillsRoot || !fs.existsSync(skillsRoot)) return;
  if (!isSafeReadableWorkshopFile(skillsRoot, allowedRoots)) return;
  let entries = [];
  try {
    entries = fs.readdirSync(skillsRoot, { withFileTypes: true });
  } catch {
    return;
  }
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const skillDir = path.join(skillsRoot, ent.name);
    if (!isSafeReadableWorkshopFile(skillDir, allowedRoots)) continue;
    const skillMd = path.join(skillDir, "SKILL.md");
    const disabledMd = path.join(skillDir, "SKILL.md.disabled");
    const enabled = fs.existsSync(skillMd);
    const actualPath = enabled ? skillMd : (fs.existsSync(disabledMd) ? disabledMd : "");
    if (!actualPath || !isSafeReadableWorkshopFile(actualPath, allowedRoots)) continue;
    const raw = readTextSafe(actualPath);
    const { meta, body } = parseMarkdownFrontmatter(raw);
    out.push({
      id: `${scope}:${pluginName || "local"}:${ent.name}`,
      slug: ent.name,
      name: meta.name || ent.name,
      description: meta.description || "",
      scope,
      plugin: pluginName || "",
      enabled,
      dir: skillDir,
      path: actualPath,
      body,
      content: raw,
    });
  }
}

function readMcpServersFromFile(filePath, scope, out, pluginName = "", allowedRoots = null) {
  if (!isSafeReadableWorkshopFile(filePath, allowedRoots)) return;
  const data = readJsonSafe(filePath);
  if (!data || typeof data !== "object" || Array.isArray(data)) return;
  if (data.mcpServers !== undefined && (!data.mcpServers || typeof data.mcpServers !== "object" || Array.isArray(data.mcpServers))) {
    return;
  }
  const map = data.mcpServers && typeof data.mcpServers === "object" ? data.mcpServers : data;
  for (const [name, cfg] of Object.entries(map)) {
    if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) continue;
    if (!cfg.command && !cfg.url && !cfg.serverUrl && !cfg.httpUrl) continue;
    out.push({
      id: pluginName ? `${scope}:${pluginName}:${name}` : `${scope}:${name}`,
      name,
      scope,
      plugin: pluginName || "",
      path: filePath,
      command: typeof cfg.command === "string" ? cfg.command : "",
      args: Array.isArray(cfg.args) ? cfg.args.map(String) : [],
      url: typeof cfg.url === "string" ? cfg.url : (typeof cfg.serverUrl === "string" ? cfg.serverUrl : (typeof cfg.httpUrl === "string" ? cfg.httpUrl : "")),
      envKeys: cfg.env && typeof cfg.env === "object" && !Array.isArray(cfg.env) ? Object.keys(cfg.env) : [],
      disabled: Boolean(cfg.disabled),
    });
  }
}

function listCustomizations(options = {}, securityOpts = {}) {
  const globalDir = getGlobalConfigDir();
  const allowedWorkspaces = Array.isArray(securityOpts && securityOpts.allowedWorkspaces) ? securityOpts.allowedWorkspaces : null;
  const rawWs = typeof options.workspacePath === "string" ? options.workspacePath.trim() : "";
  const workspacePath = rawWs && isSafeWorkspaceRoot(rawWs, allowedWorkspaces)
    ? path.resolve(rawWs)
    : "";
  const wsAgentsDir = resolveWorkspaceAgentsDir(workspacePath, allowedWorkspaces);

  const rules = [];
  const skills = [];
  const mcpServers = [];
  const plugins = [];
  const hooks = [];

  const globalRoots = [globalDir];
  const wsRoots = workspacePath ? [workspacePath] : [];

  // 1. Rules
  if (workspacePath && fs.existsSync(workspacePath)) {
    for (const rootFile of ["AGENTS.md", "GEMINI.md"]) {
      const enabledFp = path.join(workspacePath, rootFile);
      const disabledFp = `${enabledFp}.disabled`;
      const isEnabled = fs.existsSync(enabledFp);
      const fp = isEnabled ? enabledFp : (fs.existsSync(disabledFp) ? disabledFp : "");
      if (fp && isSafeReadableWorkshopFile(fp, wsRoots)) {
        const raw = readTextSafe(fp);
        const { meta, body } = parseMarkdownFrontmatter(raw);
        rules.push({
          id: `workspace:${fp}`,
          scope: "workspace",
          priority: 1,
          fileName: rootFile,
          name: rootFile,
          description: meta.description || "Корневое правило проекта",
          trigger: meta.trigger || "always_on",
          enabled: isEnabled,
          path: fp,
          content: raw,
          body,
        });
      }
    }
    if (wsAgentsDir) {
      scanRulesInDir(path.join(wsAgentsDir, "rules"), "workspace", 1, rules, wsRoots);
    }
  }
  scanRulesInDir(path.join(globalDir, "rules"), "global", 2, rules, globalRoots);
  for (const gRoot of ["AGENTS.md", "GEMINI.md"]) {
    const enabledFp = path.join(globalDir, gRoot);
    const disabledFp = `${enabledFp}.disabled`;
    const isEnabled = fs.existsSync(enabledFp);
    const fp = isEnabled ? enabledFp : (fs.existsSync(disabledFp) ? disabledFp : "");
    if (fp && isSafeReadableWorkshopFile(fp, globalRoots)) {
      const raw = readTextSafe(fp);
      const { meta, body } = parseMarkdownFrontmatter(raw);
      rules.push({
        id: `global:${fp}`,
        scope: "global",
        priority: 2,
        fileName: gRoot,
        name: `${gRoot} (Глобально)`,
        description: meta.description || "Глобальное корневое правило",
        trigger: meta.trigger || "always_on",
        enabled: isEnabled,
        path: fp,
        content: raw,
        body,
      });
    }
  }

  // 2. Skills (workspace, global, and plugins)
  if (wsAgentsDir) {
    scanSkillsInDir(path.join(wsAgentsDir, "skills"), "workspace", "", skills, wsRoots);
  }
  scanSkillsInDir(path.join(globalDir, "skills"), "global", "", skills, globalRoots);

  // 3. Plugins & plugin hooks/skills
  const pluginsDir = path.join(globalDir, "plugins");
  if (fs.existsSync(pluginsDir) && isSafeReadableWorkshopFile(pluginsDir, globalRoots)) {
    let pEntries = [];
    try { pEntries = fs.readdirSync(pluginsDir, { withFileTypes: true }); } catch {}
    for (const ent of pEntries) {
      if (!ent.isDirectory()) continue;
      const pDir = path.join(pluginsDir, ent.name);
      if (!isSafeReadableWorkshopFile(pDir, globalRoots)) continue;
      const pRoots = [pDir];
      const pJsonPath = path.join(pDir, "plugin.json");
      const pHooksPath = path.join(pDir, "hooks.json");
      const pMcpPath = path.join(pDir, "mcp_config.json");
      const pJson = isSafeReadableWorkshopFile(pJsonPath, pRoots) ? readJsonSafe(pJsonPath) : null;
      const pName = (pJson && (pJson.displayName || pJson.name)) || ent.name;
      const hasSafeHooks = fs.existsSync(pHooksPath) && isSafeReadableWorkshopFile(pHooksPath, pRoots);
      plugins.push({
        id: ent.name,
        name: pName,
        version: (pJson && pJson.version) || "",
        description: (pJson && pJson.description) || "",
        dir: pDir,
        hasHooks: hasSafeHooks,
      });
      scanSkillsInDir(path.join(pDir, "skills"), "plugin", pName, skills, pRoots);
      readMcpServersFromFile(pMcpPath, "plugin", mcpServers, pName, pRoots);
      const pHooks = hasSafeHooks ? readJsonSafe(pHooksPath) : null;
      if (pHooks && typeof pHooks === "object" && !Array.isArray(pHooks)) {
        for (const [hName, hCfg] of Object.entries(pHooks)) {
          if (!hCfg || typeof hCfg !== "object") continue;
          if (Array.isArray(hCfg)) {
            hooks.push({
              id: `plugin:${ent.name}:${hName}`,
              name: hName,
              scope: "plugin",
              source: pName,
              path: pHooksPath,
              enabled: pHooks.enabled !== false,
              events: [hName],
            });
            continue;
          }
          const events = Object.keys(hCfg).filter((k) => k !== "enabled");
          hooks.push({
            id: `plugin:${ent.name}:${hName}`,
            name: hName,
            scope: "plugin",
            source: pName,
            path: pHooksPath,
            enabled: hCfg.enabled !== false,
            events,
          });
        }
      }
    }
  }

  // 4. Hooks (global & workspace)
  const hookLocations = [
    { scope: "global", file: path.join(globalDir, "hooks.json"), roots: globalRoots },
  ];
  if (wsAgentsDir) {
    hookLocations.push({ scope: "workspace", file: path.join(wsAgentsDir, "hooks.json"), roots: wsRoots });
  }
  for (const loc of hookLocations) {
    if (!isSafeReadableWorkshopFile(loc.file, loc.roots)) continue;
    const hData = readJsonSafe(loc.file);
    if (!hData || typeof hData !== "object" || Array.isArray(hData)) continue;
    for (const [hName, hCfg] of Object.entries(hData)) {
      if (!hCfg || typeof hCfg !== "object") continue;
      if (Array.isArray(hCfg)) {
        hooks.push({
          id: `${loc.scope}:${hName}`,
          name: hName,
          scope: loc.scope,
          source: loc.scope,
          path: loc.file,
          enabled: hData.enabled !== false,
          events: [hName],
        });
        continue;
      }
      const events = Object.keys(hCfg).filter((k) => k !== "enabled");
      hooks.push({
        id: `${loc.scope}:${hName}`,
        name: hName,
        scope: loc.scope,
        source: loc.scope,
        path: loc.file,
        enabled: hCfg.enabled !== false,
        events,
      });
    }
  }

  // 5. MCP servers
  if (wsAgentsDir) {
    readMcpServersFromFile(path.join(wsAgentsDir, "mcp_config.json"), "workspace", mcpServers, "", wsRoots);
  }
  readMcpServersFromFile(path.join(globalDir, "mcp_config.json"), "global", mcpServers, "", globalRoots);

  return {
    ok: true,
    globalDir,
    workspacePath,
    wsAgentsDir,
    rules,
    skills,
    mcpServers,
    plugins,
    hooks,
  };
}

function saveRule(payload = {}, securityOpts = {}) {
  const scope = payload.scope === "workspace" ? "workspace" : "global";
  const allowedWorkspaces = Array.isArray(securityOpts && securityOpts.allowedWorkspaces) ? securityOpts.allowedWorkspaces : null;
  const workspacePath = typeof payload.workspacePath === "string" ? payload.workspacePath.trim() : "";
  const allowedRoots = getAllowedRoots(workspacePath, allowedWorkspaces);
  let targetPath = typeof payload.path === "string" && payload.path.trim() ? path.resolve(payload.path.trim()) : "";

  if (!targetPath) {
    const rawFile = typeof payload.fileName === "string" ? payload.fileName.trim() : "custom-rule.md";
    const rawStem = /\.md$/i.test(rawFile) ? rawFile.replace(/\.md$/i, "") : rawFile;
    let translit = "";
    for (let i = 0; i < rawStem.length; i += 1) {
      const ch = rawStem[i];
      const low = ch.toLowerCase();
      translit += Object.prototype.hasOwnProperty.call(CYR_TO_LATIN, low) ? CYR_TO_LATIN[low] : ch;
    }
    let cleanStem = translit
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^[._-]+|[._-]+$/g, "")
      .replace(/\.{2,}/g, ".")
      .slice(0, 77)
      .replace(/[._-]+$/g, "");
    if (!cleanStem || !/[a-zA-Z0-9]/.test(cleanStem)) {
      cleanStem = `rule-${Date.now()}`;
    }
    const cleanFile = `${cleanStem}.md`;
    if (!SAFE_RULE_FILE_RE.test(cleanFile) || cleanFile.startsWith(".") || isWindowsReservedDeviceName(cleanFile)) {
      return { ok: false, error: "INVALID_FILENAME" };
    }
    if (scope === "workspace") {
      const wsAgents = resolveWorkspaceAgentsDir(workspacePath, allowedWorkspaces);
      if (!wsAgents) return { ok: false, error: "NO_WORKSPACE" };
      targetPath = path.join(wsAgents, "rules", cleanFile);
    } else {
      targetPath = path.join(getGlobalConfigDir(), "rules", cleanFile);
    }
  }

  if (isUncPath(payload.path) || !isPathInside(targetPath, allowedRoots)) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }
  if (!/\.md(?:\.disabled)?$/i.test(path.basename(targetPath))) {
    return { ok: false, error: "INVALID_RULE_FILE" };
  }
  if (isWindowsReservedDeviceName(path.basename(targetPath))) {
    return { ok: false, error: "INVALID_FILENAME" };
  }
  if (!isAllowedRuleLocation(targetPath, workspacePath, allowedWorkspaces)) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }

  const enabled = payload.enabled !== false;
  const baseNoDisabled = targetPath.replace(/\.disabled$/i, "");
  const finalPath = enabled ? baseNoDisabled : `${baseNoDisabled}.disabled`;

  if (!isPathInside(finalPath, allowedRoots) || !isAllowedRuleLocation(finalPath, workspacePath, allowedWorkspaces)) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }
  if (isSymlinkPath(targetPath) || isSymlinkPath(finalPath)) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }

  const isRulesSubdir = path.basename(path.dirname(finalPath)).toLowerCase() === "rules";
  const normalizeRuleTrigger = (rawTrig) => {
    const t = typeof rawTrig === "string" ? rawTrig.trim() : "";
    return t || "always_on";
  };

  try {
    if (typeof payload.content === "string") {
      let outContent = payload.content;
      if (isRulesSubdir) {
        const parsed = parseMarkdownFrontmatter(outContent);
        if (!parsed.meta || !String(parsed.meta.trigger || "").trim()) {
          const nextMeta = Object.assign({ trigger: "always_on" }, parsed.meta || {});
          outContent = buildMarkdownWithFrontmatter(nextMeta, parsed.body);
        }
      }
      writeFileAtomic(finalPath, outContent);
    } else if (typeof payload.body === "string") {
      const existingRaw = fs.existsSync(targetPath) ? readTextSafe(targetPath) : (fs.existsSync(finalPath) ? readTextSafe(finalPath) : "");
      const prevMeta = existingRaw ? parseMarkdownFrontmatter(existingRaw).meta : {};
      const meta = Object.assign({}, prevMeta);
      if (Object.prototype.hasOwnProperty.call(payload, "description")) {
        if (payload.description) meta.description = String(payload.description).slice(0, 200);
        else delete meta.description;
      }
      if (Object.prototype.hasOwnProperty.call(payload, "trigger")) {
        if (isRulesSubdir) {
          meta.trigger = normalizeRuleTrigger(payload.trigger).slice(0, 40);
        } else if (payload.trigger && payload.trigger !== "always_on") {
          meta.trigger = String(payload.trigger).slice(0, 40);
        } else {
          delete meta.trigger;
        }
      } else if (isRulesSubdir && !String(meta.trigger || "").trim()) {
        meta.trigger = "always_on";
      }
      writeFileAtomic(finalPath, buildMarkdownWithFrontmatter(meta, payload.body));
    } else if (fs.existsSync(targetPath) && !isSamePathFs(targetPath, finalPath)) {
      if (enabled && isRulesSubdir) {
        const rawExisting = readTextSafe(targetPath);
        const parsed = parseMarkdownFrontmatter(rawExisting);
        if (!parsed.meta || !String(parsed.meta.trigger || "").trim()) {
          const nextMeta = Object.assign({ trigger: "always_on" }, parsed.meta || {});
          writeFileAtomic(finalPath, buildMarkdownWithFrontmatter(nextMeta, parsed.body));
        } else {
          renameFileAtomicSafe(targetPath, finalPath);
        }
      } else {
        renameFileAtomicSafe(targetPath, finalPath);
      }
    }
  } catch (err) {
    return {
      ok: false,
      error: err && err.code === "SYMLINK_NOT_ALLOWED" ? "PATH_NOT_ALLOWED" : (err && err.message ? err.message : "WRITE_FAILED"),
    };
  }

  if (!isSamePathFs(targetPath, finalPath) && fs.existsSync(targetPath)) {
    try { fs.unlinkSync(targetPath); } catch {}
  }

  return { ok: true, path: finalPath, enabled };
}

function slugifySkillName(input) {
  const lowered = String(input || "").toLowerCase();
  let out = "";
  for (let i = 0; i < lowered.length; i += 1) {
    const ch = lowered[i];
    out += Object.prototype.hasOwnProperty.call(CYR_TO_LATIN, ch) ? CYR_TO_LATIN[ch] : ch;
  }
  return out.replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}

function parseShellArgs(argsText) {
  const src = String(argsText || "").trim();
  if (!src) return [];
  const out = [];
  let cur = "";
  let quote = "";
  let hasToken = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quote) {
      if (ch === "\\" && quote === '"' && i + 1 < src.length && (src[i + 1] === '"' || src[i + 1] === "\\")) {
        cur += src[i + 1];
        i += 1;
      } else if (ch === quote) {
        quote = "";
      } else {
        cur += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        out.push(cur);
        cur = "";
        hasToken = false;
      }
    } else {
      cur += ch;
      hasToken = true;
    }
  }
  if (hasToken) out.push(cur);
  return out;
}

function deleteRule(payload = {}, securityOpts = {}) {
  const allowedWorkspaces = Array.isArray(securityOpts && securityOpts.allowedWorkspaces) ? securityOpts.allowedWorkspaces : null;
  const workspacePath = typeof payload.workspacePath === "string" ? payload.workspacePath.trim() : "";
  const rawPath = typeof payload.path === "string" ? payload.path.trim() : "";
  const filePath = rawPath && !isUncPath(rawPath) ? path.resolve(rawPath) : "";
  if (!filePath || !isPathInside(filePath, getAllowedRoots(workspacePath, allowedWorkspaces))) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }
  if (!/\.md(?:\.disabled)?$/i.test(path.basename(filePath))) {
    return { ok: false, error: "INVALID_RULE_FILE" };
  }
  if (!isAllowedRuleLocation(filePath, workspacePath, allowedWorkspaces)) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }
  try {
    if (isSymlinkPath(filePath)) {
      return { ok: false, error: "PATH_NOT_ALLOWED" };
    }
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : "DELETE_FAILED" };
  }
}

function saveSkill(payload = {}, securityOpts = {}) {
  const scope = payload.scope === "workspace" ? "workspace" : "global";
  const allowedWorkspaces = Array.isArray(securityOpts && securityOpts.allowedWorkspaces) ? securityOpts.allowedWorkspaces : null;
  const workspacePath = typeof payload.workspacePath === "string" ? payload.workspacePath.trim() : "";
  const rawSlug = typeof payload.slug === "string" && payload.slug.trim()
    ? slugifySkillName(payload.slug.trim())
    : slugifySkillName(payload.name || "custom-skill");
  const slug = rawSlug.slice(0, 56);
  if (!slug || !SAFE_SLUG_RE.test(slug) || isWindowsReservedDeviceName(slug)) {
    return { ok: false, error: "INVALID_SKILL_SLUG" };
  }
  let baseDir = "";
  if (scope === "workspace") {
    const wsAgents = resolveWorkspaceAgentsDir(workspacePath, allowedWorkspaces);
    if (!wsAgents) return { ok: false, error: "NO_WORKSPACE" };
    baseDir = path.join(wsAgents, "skills", slug);
  } else {
    baseDir = path.join(getGlobalConfigDir(), "skills", slug);
  }
  if (!isPathInside(baseDir, getAllowedRoots(workspacePath, allowedWorkspaces))) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }

  const name = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim().slice(0, 80) : slug;
  const description = typeof payload.description === "string" ? payload.description.trim().slice(0, 400) : "";
  const body = typeof payload.body === "string" ? payload.body : "";
  const enabled = payload.enabled !== false;
  const targetPath = path.join(baseDir, enabled ? "SKILL.md" : "SKILL.md.disabled");
  const otherPath = path.join(baseDir, enabled ? "SKILL.md.disabled" : "SKILL.md");

  if (isSymlinkPath(path.dirname(baseDir)) || isSymlinkPath(baseDir) || isSymlinkPath(targetPath) || isSymlinkPath(otherPath)) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }

  const content = typeof payload.content === "string" && payload.content.trim()
    ? payload.content
    : buildMarkdownWithFrontmatter({ name, description }, body || `# ${name}\n\nОпишите инструкцию для агента...\n`);

  try {
    writeFileAtomic(targetPath, content);
  } catch (err) {
    return {
      ok: false,
      error: err && err.code === "SYMLINK_NOT_ALLOWED" ? "PATH_NOT_ALLOWED" : (err && err.message ? err.message : "WRITE_FAILED"),
    };
  }
  if (fs.existsSync(otherPath) && !isSymlinkPath(otherPath)) {
    try { fs.unlinkSync(otherPath); } catch {}
  }
  return { ok: true, slug, path: targetPath, dir: baseDir, enabled };
}

function resolveMcpConfigPath(scope, workspacePath, allowedWorkspaces) {
  if (scope === "workspace") {
    const wsAgents = resolveWorkspaceAgentsDir(workspacePath, allowedWorkspaces);
    if (!wsAgents) return "";
    return path.join(wsAgents, "mcp_config.json");
  }
  return path.join(getGlobalConfigDir(), "mcp_config.json");
}

function readMcpConfigStrict(cfgPath) {
  if (isSymlinkPath(cfgPath)) return { ok: false, error: "PATH_NOT_ALLOWED" };
  if (!fs.existsSync(cfgPath)) return { ok: true, exists: false, data: null };
  let raw = "";
  try {
    raw = fs.readFileSync(cfgPath, "utf8");
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : "READ_FAILED" };
  }
  if (!raw.trim()) return { ok: true, exists: true, data: {} };
  try {
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "MALFORMED_MCP_CONFIG" };
    }
    return { ok: true, exists: true, data: parsed };
  } catch {
    return { ok: false, error: "MALFORMED_MCP_CONFIG" };
  }
}

function saveMcpServer(payload = {}, securityOpts = {}) {
  if (payload.scope === "plugin") {
    return { ok: false, error: "PLUGIN_MCP_READONLY" };
  }
  const scope = payload.scope === "workspace" ? "workspace" : "global";
  const allowedWorkspaces = Array.isArray(securityOpts && securityOpts.allowedWorkspaces) ? securityOpts.allowedWorkspaces : null;
  const workspacePath = typeof payload.workspacePath === "string" ? payload.workspacePath.trim() : "";
  const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 80) : "";
  const RESERVED_MCP_KEYS = new Set(["mcpServers", "__proto__", "constructor", "prototype"]);
  if (!name || RESERVED_MCP_KEYS.has(name) || /[^a-zA-Z0-9._-]/.test(name)) {
    return { ok: false, error: "INVALID_MCP_NAME" };
  }
  const cfgPath = resolveMcpConfigPath(scope, workspacePath, allowedWorkspaces);
  if (!cfgPath || isSymlinkPath(cfgPath) || !isPathInside(cfgPath, getAllowedRoots(workspacePath, allowedWorkspaces))) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }
  const readRes = readMcpConfigStrict(cfgPath);
  if (!readRes.ok) {
    return { ok: false, error: readRes.error };
  }
  const rootObj = readRes.data && typeof readRes.data === "object" ? readRes.data : {};
  if (
    Object.prototype.hasOwnProperty.call(rootObj, "mcpServers") &&
    rootObj.mcpServers !== undefined &&
    (!rootObj.mcpServers || typeof rootObj.mcpServers !== "object" || Array.isArray(rootObj.mcpServers))
  ) {
    return { ok: false, error: "MALFORMED_MCP_CONFIG" };
  }
  const isFlatMap =
    !rootObj.mcpServers &&
    Object.values(rootObj).some((v) => v && typeof v === "object" && !Array.isArray(v) && (v.command || v.url || v.serverUrl || v.httpUrl));
  const targetMap = isFlatMap ? rootObj : (rootObj.mcpServers || (rootObj.mcpServers = {}));

  const prev = targetMap[name] && typeof targetMap[name] === "object" && !Array.isArray(targetMap[name])
    ? Object.assign({}, targetMap[name])
    : {};
  const next = Object.assign({}, prev);

  if (typeof payload.command === "string") {
    if (payload.command.trim()) next.command = payload.command.trim();
    else delete next.command;
  }
  if (Array.isArray(payload.args)) {
    next.args = payload.args
      .filter((a) => typeof a === "string" || typeof a === "number" || typeof a === "boolean")
      .map((a) => (typeof a === "string" ? a : String(a)));
  } else if (typeof payload.argsText === "string") {
    const parsedArgs = parseShellArgs(payload.argsText);
    if (parsedArgs.length > 0) next.args = parsedArgs;
    else delete next.args;
  }
  if (typeof payload.url === "string") {
    if (payload.url.trim()) {
      next.url = payload.url.trim();
      delete next.serverUrl;
      delete next.httpUrl;
    } else {
      delete next.url;
      delete next.serverUrl;
      delete next.httpUrl;
    }
  }
  if (payload.env && typeof payload.env === "object" && !Array.isArray(payload.env)) {
    const cleanEnv = {};
    for (const [k, v] of Object.entries(payload.env)) {
      const key = k ? String(k).trim() : "";
      if (key && !UNSAFE_META_KEYS.has(key)) {
        cleanEnv[key] = v == null ? "" : String(v);
      }
    }
    if (Object.keys(cleanEnv).length > 0) next.env = cleanEnv;
    else delete next.env;
  }
  if (typeof payload.disabled === "boolean") {
    if (payload.disabled) next.disabled = true;
    else delete next.disabled;
  }

  if (!next.command && !next.url && !next.serverUrl && !next.httpUrl) {
    return { ok: false, error: "MCP_MISSING_COMMAND_OR_URL" };
  }

  targetMap[name] = next;
  try {
    writeFileAtomic(cfgPath, JSON.stringify(rootObj, null, 2) + "\n", { mode: 0o600 });
  } catch (err) {
    return {
      ok: false,
      error: err && err.code === "SYMLINK_NOT_ALLOWED" ? "PATH_NOT_ALLOWED" : (err && err.message ? err.message : "WRITE_FAILED"),
    };
  }
  return { ok: true, name, path: cfgPath, server: next };
}

function deleteMcpServer(payload = {}, securityOpts = {}) {
  if (payload.scope === "plugin") {
    return { ok: false, error: "PLUGIN_MCP_READONLY" };
  }
  const scope = payload.scope === "workspace" ? "workspace" : "global";
  const allowedWorkspaces = Array.isArray(securityOpts && securityOpts.allowedWorkspaces) ? securityOpts.allowedWorkspaces : null;
  const workspacePath = typeof payload.workspacePath === "string" ? payload.workspacePath.trim() : "";
  const name = typeof payload.name === "string" ? payload.name.trim() : "";
  const cfgPath = resolveMcpConfigPath(scope, workspacePath, allowedWorkspaces);
  const RESERVED_MCP_KEYS = new Set(["mcpServers", "__proto__", "constructor", "prototype"]);
  if (!name || RESERVED_MCP_KEYS.has(name) || !cfgPath || isSymlinkPath(cfgPath) || !isPathInside(cfgPath, getAllowedRoots(workspacePath, allowedWorkspaces))) {
    return { ok: false, error: "PATH_NOT_ALLOWED" };
  }
  const readRes = readMcpConfigStrict(cfgPath);
  if (!readRes.ok) return { ok: false, error: readRes.error };
  const existing = readRes.data;
  if (
    existing &&
    Object.prototype.hasOwnProperty.call(existing, "mcpServers") &&
    existing.mcpServers !== undefined &&
    (!existing.mcpServers || typeof existing.mcpServers !== "object" || Array.isArray(existing.mcpServers))
  ) {
    return { ok: false, error: "MALFORMED_MCP_CONFIG" };
  }
  try {
    if (existing && existing.mcpServers && typeof existing.mcpServers === "object" && !Array.isArray(existing.mcpServers)) {
      if (Object.prototype.hasOwnProperty.call(existing.mcpServers, name)) {
        delete existing.mcpServers[name];
        writeFileAtomic(cfgPath, JSON.stringify(existing, null, 2) + "\n", { mode: 0o600 });
      }
    } else if (existing && Object.prototype.hasOwnProperty.call(existing, name)) {
      const entry = existing[name];
      if (entry && typeof entry === "object" && !Array.isArray(entry) && (entry.command || entry.url || entry.serverUrl || entry.httpUrl)) {
        delete existing[name];
        writeFileAtomic(cfgPath, JSON.stringify(existing, null, 2) + "\n", { mode: 0o600 });
      }
    }
  } catch (err) {
    return {
      ok: false,
      error: err && err.code === "SYMLINK_NOT_ALLOWED" ? "PATH_NOT_ALLOWED" : (err && err.message ? err.message : "WRITE_FAILED"),
    };
  }
  return { ok: true };
}

function listSystemFonts() {
  const now = Date.now();
  if (cachedSystemFonts && now - cachedSystemFontsAt < 5 * 60 * 1000) {
    return cachedSystemFonts;
  }
  const found = new Set([
    "Segoe UI",
    "Segoe UI Variable",
    "Arial",
    "Calibri",
    "Cambria",
    "Candara",
    "Consolas",
    "Cascadia Code",
    "Cascadia Mono",
    "Georgia",
    "Verdana",
    "Tahoma",
    "Trebuchet MS",
    "JetBrains Mono",
    "Fira Code",
    "Inter",
    "Roboto",
    "Ubuntu",
    "SF Pro Display",
    "SF Mono",
  ]);
  if (process.platform === "win32") {
    const regKeys = [
      "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts",
      "HKCU\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts",
    ];
    for (let k = 0; k < regKeys.length; k += 1) {
      try {
        const out = execFileSync(
          "reg.exe",
          ["query", regKeys[k]],
          { encoding: "utf8", timeout: 2500, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }
        );
        const lines = String(out || "").split(/\r?\n/);
        for (let i = 0; i < lines.length; i += 1) {
          const m = /^\s+(.+?)\s+(?:\([^)]+\)\s+)?REG_SZ\s+/i.exec(lines[i]);
          if (!m) continue;
          let name = m[1].replace(/\s*\((?:TrueType|OpenType|All res)\)\s*$/i, "").trim();
          name = name.replace(/\s+(?:Bold|Italic|Regular|Light|Medium|SemiBold|Black|Thin|Condensed|Oblique)(?:\s+(?:Italic|Oblique))?$/i, "").trim();
          if (name && name.length >= 2 && name.length <= 56 && !name.startsWith("@")) {
            found.add(name);
          }
        }
      } catch {}
    }
  } else if (process.platform === "darwin") {
    const macFontDirs = [
      "/System/Library/Fonts",
      "/System/Library/Fonts/Supplemental",
      "/Library/Fonts",
      path.join(os.homedir(), "Library", "Fonts"),
    ];
    for (const fd of macFontDirs) {
      try {
        if (!fs.existsSync(fd)) continue;
        for (const f of fs.readdirSync(fd)) {
          if (!/\.(?:ttf|otf|ttc|dfont)$/i.test(f)) continue;
          let name = f.replace(/\.(?:ttf|otf|ttc|dfont)$/i, "").replace(/[-_]+/g, " ").trim();
          name = name.replace(/\s+(?:Bold|Italic|Regular|Light|Medium|SemiBold|ExtraBold|Black|Thin|Condensed|Oblique)(?:\s+(?:Italic|Oblique))?$/i, "").trim();
          if (name && name.length >= 2 && name.length <= 56 && !name.startsWith(".")) {
            found.add(name);
          }
        }
      } catch {}
    }
  } else {
    try {
      const out = execFileSync("fc-list", [":", "family"], { encoding: "utf8", timeout: 2500, maxBuffer: 2 * 1024 * 1024 });
      const lines = String(out || "").split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const parts = lines[i].split(",");
        for (let j = 0; j < parts.length; j += 1) {
          const name = parts[j].trim();
          if (name && name.length >= 2 && name.length <= 56) {
            found.add(name);
          }
        }
      }
    } catch {}
  }
  cachedSystemFonts = Array.from(found).sort((a, b) => a.localeCompare(b));
  cachedSystemFontsAt = now;
  return cachedSystemFonts;
}

module.exports = {
  getGlobalConfigDir,
  listCustomizations,
  saveRule,
  deleteRule,
  saveSkill,
  saveMcpServer,
  deleteMcpServer,
  listSystemFonts,
  parseMarkdownFrontmatter,
  buildMarkdownWithFrontmatter,
};
