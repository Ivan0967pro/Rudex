#!/usr/bin/env node
"use strict";

// Prevent Electron's virtual ASAR fs wrapper from intercepting paths when run via ELECTRON_RUN_AS_NODE=1
process.noAsar = true;

/**
 * Rudex PC Engine v6.3 — Cross-Platform Background-First MCP Server (macOS & Linux)
 * Zero external npm dependencies (pure Node.js built-ins: fs, path, os, zlib, child_process).
 * Implements the exact 4 MCP tools matching Windows rudex-pc.exe:
 *   - desktop_run
 *   - desktop_observe
 *   - desktop_windows
 *   - desktop_paint
 * Always background-first (zero mouse hijack) with zero intrusive HUD overlays.
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const zlib = require("zlib");
const crypto = require("crypto");
const cp = require("child_process");

const SERVER_NAME = "rudex-pc";
const SERVER_VERSION = "6.3.0";

const APP_ALIASES = {
  minecraft: ["prism launcher", "prismlauncher", "modrinth", "multimc", "curseforge", "lunar client", "badlion", "minecraft launcher", "minecraft"],
  prism: ["prism launcher", "prismlauncher"],
  chrome: ["google chrome", "google-chrome", "chromium", "chrome"],
  browser: ["google chrome", "google-chrome", "firefox", "brave", "safari", "arc", "edge"],
  telegram: ["telegram desktop", "telegram", "ayugram"],
  ayugram: ["ayugram desktop", "ayugram", "telegram"],
  discord: ["discord", "vesktop", "webcord"],
  steam: ["steam"],
  spotify: ["spotify"],
  vscode: ["visual studio code", "code"],
  antigravity: ["antigravity", "google antigravity"],
  obsidian: ["obsidian"],
  notion: ["notion"],
  slack: ["slack"],
  zoom: ["zoom"],
  vlc: ["vlc", "vlc media player"],
  teams: ["microsoft teams", "teams", "teams-for-linux"],
  whatsapp: ["whatsapp", "whatsapp desktop"],
  scrcpy: ["scrcpy"],
  paint: ["preview", "gimp", "krita", "pinta", "kolourpaint"],
  terminal: ["terminal", "iterm", "warp", "alacritty", "kitty", "konsole", "gnome-terminal", "wezterm"],
  finder: ["finder", "nautilus", "dolphin", "thunar", "files"],
};

function parseTimeoutMs(raw, defMs, minMs, maxMs) {
  if (raw === undefined || raw === null) return defMs;
  const s = String(raw).trim().replace(/ms$/i, "").trim();
  if (!s) return defMs;
  const n = Number(s);
  if (!Number.isFinite(n)) return defMs;
  return Math.max(minMs, Math.min(maxMs, Math.round(n)));
}

function fmtCliclickPt(x, y) {
  const rx = Math.round(Number(x) || 0);
  const ry = Math.round(Number(y) || 0);
  return `${rx < 0 ? `=${rx}` : rx},${ry < 0 ? `=${ry}` : ry}`;
}

function fmtImCropGeom(w, h, x, y) {
  const rw = Math.max(1, Math.round(Number(w) || 0));
  const rh = Math.max(1, Math.round(Number(h) || 0));
  const rx = Math.round(Number(x) || 0);
  const ry = Math.round(Number(y) || 0);
  return `${rw}x${rh}${rx >= 0 ? `+${rx}` : rx}${ry >= 0 ? `+${ry}` : ry}`;
}

function splitHotkeyTokens(comboRaw) {
  const raw = String(comboRaw || "").trim();
  if (!raw) return [];
  const parts = [];
  let cur = "";
  let prevWasDelimPlus = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "+") {
      if (cur) {
        parts.push(cur);
        cur = "";
        prevWasDelimPlus = true;
      } else if (i === raw.length - 1 || prevWasDelimPlus || parts.length === 0) {
        parts.push("+");
        prevWasDelimPlus = false;
      } else {
        prevWasDelimPlus = true;
      }
    } else if (/\s/.test(ch)) {
      if (cur) {
        parts.push(cur);
        cur = "";
      }
    } else {
      cur += ch;
      prevWasDelimPlus = false;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

const X11_KEYSYM_MAP = {
  enter: "Return", return: "Return", esc: "Escape", escape: "Escape",
  tab: "Tab", space: "space", backspace: "BackSpace", bs: "BackSpace",
  delete: "Delete", del: "Delete", insert: "Insert", ins: "Insert",
  up: "Up", down: "Down", left: "Left", right: "Right",
  home: "Home", end: "End", pageup: "Prior", pgup: "Prior",
  pagedown: "Next", pgdn: "Next", plus: "plus", "+": "plus",
  minus: "minus", "-": "minus", comma: "comma", ",": "comma",
  f1: "F1", f2: "F2", f3: "F3", f4: "F4", f5: "F5", f6: "F6",
  f7: "F7", f8: "F8", f9: "F9", f10: "F10", f11: "F11", f12: "F12",
};

function normalizeX11Hotkey(comboRaw) {
  const parts = splitHotkeyTokens(comboRaw);
  if (parts.length === 0) return "";
  const mods = [];
  let mainKey = "";
  for (let i = 0; i < parts.length; i += 1) {
    const tok = parts[i].length > 1 && parts[i].endsWith(",") ? parts[i].slice(0, -1) : parts[i];
    const low = tok.toLowerCase();
    if (low === "ctrl" || low === "control") mods.push("ctrl");
    else if (low === "alt" || low === "option" || low === "opt") mods.push("alt");
    else if (low === "shift") mods.push("shift");
    else if (low === "super" || low === "meta" || low === "win" || low === "cmd" || low === "command") mods.push("super");
    else if (Object.prototype.hasOwnProperty.call(X11_KEYSYM_MAP, low)) mainKey = X11_KEYSYM_MAP[low];
    else if (mods.length > 0 && /^[A-Z]$/.test(tok)) mainKey = low;
    else mainKey = tok;
  }
  if (!mainKey) return mods.join("+");
  return mods.length > 0 ? `${mods.join("+")}+${mainKey}` : mainKey;
}

const YDOTOOL_EVDEV_MAP = {
  esc: 1, escape: 1, "1": 2, "2": 3, "3": 4, "4": 5, "5": 6, "6": 7, "7": 8, "8": 9, "9": 10, "0": 11,
  minus: 12, "-": 12, "=": 13, backspace: 14, bs: 14, tab: 15,
  q: 16, w: 17, e: 18, r: 19, t: 20, y: 21, u: 22, i: 23, o: 24, p: 25, "[": 26, "]": 27,
  enter: 28, return: 28,
  a: 30, s: 31, d: 32, f: 33, g: 34, h: 35, j: 36, k: 37, l: 38, ";": 39, "'": 40, "`": 41, "\\": 43,
  z: 44, x: 45, c: 46, v: 47, b: 48, n: 49, m: 50, comma: 51, ",": 51, ".": 52, "/": 53,
  space: 57,
  f1: 59, f2: 60, f3: 61, f4: 62, f5: 63, f6: 64, f7: 65, f8: 66, f9: 67, f10: 68, f11: 87, f12: 88,
  home: 102, up: 103, pageup: 104, pgup: 104, left: 105, right: 106, end: 107, down: 108,
  pagedown: 109, pgdn: 109, insert: 110, ins: 110, delete: 111, del: 111,
};

function buildYdotoolHotkeyArgs(comboRaw) {
  const parts = splitHotkeyTokens(comboRaw);
  if (parts.length === 0) return null;
  const modCodes = [];
  let mainCode = null;
  for (let i = 0; i < parts.length; i += 1) {
    const tok = parts[i].length > 1 && parts[i].endsWith(",") ? parts[i].slice(0, -1) : parts[i];
    const low = tok.toLowerCase();
    if (low === "ctrl" || low === "control") modCodes.push(29);
    else if (low === "shift") modCodes.push(42);
    else if (low === "alt" || low === "option" || low === "opt") modCodes.push(56);
    else if (low === "super" || low === "meta" || low === "win" || low === "cmd" || low === "command") modCodes.push(125);
    else if (Object.prototype.hasOwnProperty.call(YDOTOOL_EVDEV_MAP, low)) mainCode = YDOTOOL_EVDEV_MAP[low];
    else return null;
  }
  if (mainCode === null) return null;
  const seq = ["key"];
  for (let i = 0; i < modCodes.length; i += 1) seq.push(`${modCodes[i]}:1`);
  seq.push(`${mainCode}:1`, `${mainCode}:0`);
  for (let i = modCodes.length - 1; i >= 0; i -= 1) seq.push(`${modCodes[i]}:0`);
  return seq;
}

function augmentUnixPath(pathStr, platform, homeDir, existsFn) {
  const checkExists = typeof existsFn === "function" ? existsFn : fs.existsSync;
  const sep = ":";
  const parts = String(pathStr || "").split(sep).filter(Boolean);
  const has = new Set(parts);
  const prepend = platform === "darwin" ? ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin"] : [];
  const append = platform === "darwin"
    ? [path.posix.join(String(homeDir || ""), ".local/bin")]
    : ["/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin", path.posix.join(String(homeDir || ""), ".local/bin")];
  const out = [];
  for (let i = 0; i < prepend.length; i += 1) {
    const dir = prepend[i];
    if (dir && !has.has(dir)) {
      try { if (checkExists(dir)) { out.push(dir); has.add(dir); } } catch (_e) {}
    }
  }
  for (let i = 0; i < parts.length; i += 1) out.push(parts[i]);
  for (let i = 0; i < append.length; i += 1) {
    const dir = append[i];
    if (dir && !has.has(dir)) {
      try { if (checkExists(dir)) { out.push(dir); has.add(dir); } } catch (_e) {}
    }
  }
  return out.join(sep);
}

function probeJpegSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let off = 2;
  while (off + 4 < buf.length) {
    while (off < buf.length && buf[off] === 0xff) off += 1;
    if (off >= buf.length) break;
    const marker = buf[off++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (off + 1 >= buf.length) break;
    const segLen = buf.readUInt16BE(off);
    if (segLen < 2) break;
    if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && off + 6 < buf.length) {
      const h = buf.readUInt16BE(off + 3);
      const w = buf.readUInt16BE(off + 5);
      if (w > 0 && h > 0) return { width: w, height: h };
      break;
    }
    off += segLen;
  }
  return null;
}

function sanitizeStr(v, maxLen) {
  const s = typeof v === "string" ? v.trim() : "";
  return maxLen && s.length > maxLen ? s.slice(0, maxLen) : s;
}

function escapeAppleScript(str) {
  return String(str || "")
    .replace(/\0/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t");
}

function isWaylandSession(envObj) {
  const env = envObj || process.env;
  if (!env) return false;
  return Boolean(env.WAYLAND_DISPLAY) || String(env.XDG_SESSION_TYPE || "").toLowerCase() === "wayland";
}

function normalizeX11Id(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s) return null;
  if (/^0x[0-9a-f]+$/i.test(s)) {
    const num = parseInt(s, 16);
    if (!Number.isSafeInteger(num) || num < 0) return null;
    return { num, hex: "0x" + num.toString(16), dec: String(num) };
  }
  if (/^\d+$/.test(s)) {
    const num = parseInt(s, 10);
    if (!Number.isSafeInteger(num) || num < 0) return null;
    return { num, hex: "0x" + num.toString(16), dec: String(num) };
  }
  return null;
}

function validateGotoUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim().replace(/^["']+|["']+$/g, "").trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) {
    return { ok: false, error: "goto requires a valid http://, https://, or about:blank URL." };
  }
  if (/^about:blank$/i.test(trimmed)) {
    return { ok: true, url: "about:blank" };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_e) {
    return { ok: false, error: `Refused invalid URL in goto: '${trimmed}'. Only http:, https:, and about:blank are allowed.` };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: `Refused disallowed URI scheme '${parsed.protocol}' in goto. Only http:, https:, and about:blank are allowed.` };
  }
  return { ok: true, url: parsed.href };
}

function tokenizeExecArgs(rawStr) {
  const s = String(rawStr || "").trim();
  if (!s) return [];
  const tokens = [];
  let cur = "";
  let quote = "";
  let hasTok = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quote === "'") {
      if (ch === "'") quote = "";
      else cur += ch;
      hasTok = true;
      continue;
    }
    if (quote === '"') {
      if (ch === "\\" && i + 1 < s.length) {
        const nxt = s[i + 1];
        if (nxt === '"' || nxt === "\\" || nxt === "$" || nxt === "`") {
          cur += nxt;
          i += 1;
          hasTok = true;
          continue;
        }
      }
      if (ch === '"') quote = "";
      else cur += ch;
      hasTok = true;
      continue;
    }
    if (ch === "\\" && i + 1 < s.length) {
      cur += s[i + 1];
      i += 1;
      hasTok = true;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      hasTok = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasTok) {
        tokens.push(cur);
        cur = "";
        hasTok = false;
      }
      continue;
    }
    cur += ch;
    hasTok = true;
  }
  if (hasTok) tokens.push(cur);
  return tokens;
}

function escapeWaylandTitleRegex(raw) {
  return String(raw || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const stripOuterQuotesGlobal = (v) => String(v || "").trim().replace(/^["']+|["']+$/g, "").trim();

const BLOCKED_UNIX_INTERP_RE = /^(?:sh|r?bash|zsh|dash|ash|ksh\d*|mksh|pdksh|csh|tcsh|fish|osascript|python(?:\d+(?:\.\d+)*)?|pythonw(?:\d+(?:\.\d+)*)?|pypy(?:\d+(?:\.\d+)*)?|perl(?:\d+(?:\.\d+)*)?|ruby(?:\d+(?:\.\d+)*)?|irb(?:\d+(?:\.\d+)*)?|php(?:\d+(?:\.\d+)*)?|node(?:js)?(?:\d+(?:\.\d+)*)?|deno|bun|env|pwsh|powershell|cmd|wscript|cscript|mshta|awk|gawk|mawk|nawk|sed|gsed|lua(?:\d+(?:\.\d+)*)?|tclsh(?:\d+(?:\.\d+)*)?|wish(?:\d+(?:\.\d+)*)?|timeout|nice|ionice|nohup|setsid|stdbuf|chrt|taskset|busybox|xargs|script|expect|doas|sudo|pkexec|su|screen|tmux|find|gdb|lldb|strace|ltrace|eval|exec|gnome-terminal(?:-server)?|konsole|xterm|alacritty|kitty|wezterm(?:-gui)?|xfce4-terminal|mate-terminal|tilix|terminator|urxvt|rxvt(?:-unicode)?|foot|st|ghostty|terminal|iterm|iterm2|warp|hyper|xdg-open|gio|open|flatpak|flatpak-spawn|bwrap|systemd-run|script\s+editor|automator|shortcuts|ssh|ssh-keygen|scp|sftp|rsync|socat|nc|ncat|openssl|cp|mv|rm|chmod|chown|ln|dd|tee|truncate|mkfifo|git|curl|wget|npm|npx|java|dotnet|make|tar|docker|podman|flock|unshare|nsenter|watch|time|vi|vim|nvim|emacs|cc|(?:gcc|clang)(?:-\d+(?:\.\d+)*)?|ld-linux[^/\\]*\.so[^/\\]*|ld\.so[^/\\]*|ld-musl[^/\\]*\.so[^/\\]*)(?:\.exe|\.app)?$/i;
const DANGEROUS_UNIX_LAUNCHER_FLAG_RE = /^(?:--?|[\/])(?:gpu-launcher|renderer-cmd-prefix|utility-cmd-prefix|browser-subprocess-path|no-sandbox|remote-debugging-port|remote-debugging-pipe|load-extension|ppapi-plugin-launcher|nacl-loader-cmd-prefix|ms-enable-electron-run-as-node|inspect|inspect-brk|inspect-port|user-data-dir|disable-web-security|js-flags)(?:=|$)/i;
const BLOCKED_UNIX_SCRIPT_RE = /\.(?:sh|bash|zsh|ksh|csh|tcsh|fish|py|pyw|pl|pm|rb|js|mjs|cjs|ts|php|lua|tcl|command|scpt|applescript|bat|cmd|ps1|vbs|hta)$/i;
const DANGEROUS_DESKTOP_ENV_RE = /^(?:LD_PRELOAD|LD_LIBRARY_PATH|LD_AUDIT|DYLD_INSERT_LIBRARIES|DYLD_LIBRARY_PATH|DYLD_FRAMEWORK_PATH|NODE_OPTIONS|ELECTRON_RUN_AS_NODE|PYTHONSTARTUP|PYTHONPATH|PYTHONHOME|PERL5OPT|PERL5LIB|RUBYOPT|RUBYLIB|BASH_ENV|ENV|ZDOTDIR|GIT_SSH_COMMAND|GLIBC_TUNABLES|GTK_MODULES|QT_PLUGIN_PATH|IFS|PATH|GCONV_PATH|HOSTALIASES|SHELLOPTS|PS4)$/i;
const UNSAFE_IM_CODER_RE = /^(?:ephemeral|url|https?|ftp|file|msl|mvg|label|caption|txt|text|pango|inline|data|fd|clip|clipboard|pattern|plasma|gradient|radial-gradient|xc|canvas|null|info|histogram|json|sparse-color|show|win|x|vid|tile|stegano|mpr|mpc|pipe):/i;

function resolvePathCandidates(cmdName, envOverride) {
  const envSrc = envOverride && typeof envOverride === "object" ? envOverride : process.env;
  const rawPath = String((envSrc && (envSrc.PATH || envSrc.Path)) || "");
  if (!rawPath) return [];
  const delim = rawPath.includes(";") && !rawPath.includes(":") ? ";" : ":";
  const out = [];
  const seen = new Set();
  for (const part of rawPath.split(delim)) {
    const dir = stripOuterQuotesGlobal(part);
    if (!dir || seen.has(dir)) continue;
    seen.add(dir);
    out.push(path.join(dir, cmdName));
  }
  return out;
}

function findDangerousUnixLauncherFlag(argsList) {
  if (!Array.isArray(argsList)) return "";
  for (let i = 0; i < argsList.length; i += 1) {
    const tok = stripOuterQuotesGlobal(argsList[i]);
    if (tok && DANGEROUS_UNIX_LAUNCHER_FLAG_RE.test(tok)) return tok.split("=")[0];
  }
  return "";
}

function isBlockedUnixInterp(binPath, fsOverride, envOverride) {
  const clean = stripOuterQuotesGlobal(binPath).replace(/[\\/]+$/, "");
  if (!clean) return false;
  const checkBase = (candidate) => {
    const b = path.basename(String(candidate || "").replace(/[\\/]+$/, "")).toLowerCase();
    return Boolean(b) && BLOCKED_UNIX_INTERP_RE.test(b);
  };
  if (checkBase(clean)) return true;
  const fsImpl = fsOverride || fs;
  try {
    if (fsImpl && typeof fsImpl.realpathSync === "function") {
      const hasSep = clean.includes("/") || clean.includes("\\");
      if (hasSep || (typeof fsImpl.existsSync === "function" && fsImpl.existsSync(clean))) {
        const real = fsImpl.realpathSync(clean);
        if (real && checkBase(real)) return true;
      }
      if (!hasSep) {
        const pathCands = resolvePathCandidates(clean, envOverride);
        for (let i = 0; i < pathCands.length; i += 1) {
          const cand = pathCands[i];
          try {
            if (typeof fsImpl.statSync === "function") {
              if (!fsImpl.statSync(cand).isFile()) continue;
            } else if (typeof fsImpl.existsSync === "function" && !fsImpl.existsSync(cand)) {
              continue;
            }
            const real = fsImpl.realpathSync(cand);
            if (real && checkBase(real)) return true;
          } catch (_e2) {}
        }
      }
    }
  } catch (_e) {}
  return false;
}

function isBlockedUnixScript(fileOrUrl, fsOverride, envOverride) {
  let p = stripOuterQuotesGlobal(fileOrUrl);
  if (!p) return false;
  if (/^file:\/\//i.test(p)) {
    p = p.replace(/^file:\/\//i, "");
    p = p.replace(/[?#].*$/, "");
    try { p = decodeURIComponent(p); } catch (_e) {}
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) {
    return false;
  } else {
    p = p.replace(/[?#].*$/, "");
  }
  if (BLOCKED_UNIX_SCRIPT_RE.test(p.replace(/\.+$/, ""))) return true;
  const fsImpl = fsOverride || fs;
  try {
    if (fsImpl && typeof fsImpl.realpathSync === "function") {
      const hasSep = p.includes("/") || p.includes("\\");
      if (hasSep || (typeof fsImpl.existsSync === "function" && fsImpl.existsSync(p))) {
        const real = fsImpl.realpathSync(p);
        if (real && BLOCKED_UNIX_SCRIPT_RE.test(String(real).replace(/\.+$/, ""))) return true;
      }
      if (!hasSep) {
        const pathCands = resolvePathCandidates(p, envOverride);
        for (let i = 0; i < pathCands.length; i += 1) {
          const cand = pathCands[i];
          try {
            if (typeof fsImpl.statSync === "function") {
              if (!fsImpl.statSync(cand).isFile()) continue;
            } else if (typeof fsImpl.existsSync === "function" && !fsImpl.existsSync(cand)) {
              continue;
            }
            const real = fsImpl.realpathSync(cand);
            if (real && BLOCKED_UNIX_SCRIPT_RE.test(String(real).replace(/\.+$/, ""))) return true;
          } catch (_e2) {}
        }
      }
    }
  } catch (_e) {}
  return false;
}

function isUnsafeImageMagickPath(p) {
  const s = String(p || "").trim();
  if (!s || s.includes("\0") || s.startsWith("@") || s.startsWith("-")) return true;
  if (/^[a-zA-Z]:[\\/]/.test(s)) return false;
  if (UNSAFE_IM_CODER_RE.test(s)) return true;
  const colonIdx = s.indexOf(":");
  const slashIdx = Math.min(
    s.indexOf("/") < 0 ? Infinity : s.indexOf("/"),
    s.indexOf("\\") < 0 ? Infinity : s.indexOf("\\")
  );
  if (colonIdx > 0 && colonIdx < slashIdx) return true;
  return false;
}

function getUserDataDir(platform, envObj, homeDir) {
  const env = envObj || process.env;
  const home = homeDir || os.homedir();
  const custom = env && (env.AGY_STUDIO_USER_DATA || env.RUDEX_USER_DATA_DIR)
    ? String(env.AGY_STUDIO_USER_DATA || env.RUDEX_USER_DATA_DIR).trim()
    : "";
  if (custom) return custom;
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "Antigravity");
  if (platform === "win32") return path.join(env.APPDATA || path.join(home, "AppData", "Roaming"), "Antigravity");
  return path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "Antigravity");
}

function readPcConfig(platform, envObj, homeDir, fsMod) {
  const f = fsMod || fs;
  const cfgPath = path.join(getUserDataDir(platform, envObj, homeDir), "rudex_pc_config.json");
  const def = { enabled: true, backgroundMode: true, hudEnabled: false, allowHostShell: false };
  try {
    if (!f.existsSync(cfgPath)) return def;
    const parsed = JSON.parse(f.readFileSync(cfgPath, "utf8"));
    return {
      enabled: parsed && parsed.enabled !== false,
      backgroundMode: true,
      hudEnabled: false,
      allowHostShell: Boolean(parsed && parsed.allowHostShell === true),
    };
  } catch (_e) {
    return def;
  }
}

/**
 * Parse a Linux freedesktop .desktop entry file.
 */
function parseDesktopEntry(content, filePath) {
  const lines = String(content || "").split(/\r?\n/);
  let inDesktopEntry = false;
  let name = "";
  let nameRu = "";
  let genericName = "";
  let execCmd = "";
  let comment = "";
  let type = "";
  let noDisplay = false;
  let hidden = false;
  let categories = "";

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("#")) continue;
    if (raw.startsWith("[")) {
      inDesktopEntry = raw === "[Desktop Entry]";
      continue;
    }
    if (!inDesktopEntry) continue;
    const eq = raw.indexOf("=");
    if (eq <= 0) continue;
    const key = raw.slice(0, eq).trim();
    const val = raw.slice(eq + 1).trim();
    if (key === "Name" && !name) name = val;
    else if (key === "Name[ru]" && !nameRu) nameRu = val;
    else if (key === "GenericName" && !genericName) genericName = val;
    else if (key === "Exec" && !execCmd) execCmd = val;
    else if (key === "Comment" && !comment) comment = val;
    else if (key === "Type") type = val;
    else if (key === "NoDisplay") noDisplay = val.toLowerCase() === "true";
    else if (key === "Hidden") hidden = val.toLowerCase() === "true";
    else if (key === "Categories") categories = val;
  }

  if (!name && nameRu) name = nameRu;
  if (!name || !execCmd || noDisplay || hidden || (type && type !== "Application")) {
    return null;
  }

  const PCT_SENTINEL = "\u0001PCT\u0001";
  const rawTokens = tokenizeExecArgs(execCmd);
  const execTokens = [];
  for (let ti = 0; ti < rawTokens.length; ti += 1) {
    const t = rawTokens[ti].replace(/%%/g, PCT_SENTINEL);
    if (/^%[fFuUdDnNickvm]$/.test(t)) continue;
    const stripped = t.replace(/%[fFuUdDnNickvm]/g, "").replace(/\u0001PCT\u0001/g, "%");
    if (stripped || rawTokens[ti] === "") execTokens.push(stripped);
  }
  const quoteDesktopTok = (t) => (/[\s"'\\]/.test(t) ? `"${t.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : t);
  const cleanedExec = execTokens.map(quoteDesktopTok).join(" ").trim();
  if (!cleanedExec) return null;

  return {
    name,
    nameRu: nameRu || undefined,
    genericName,
    exec: cleanedExec,
    execTokens,
    comment,
    categories,
    source: "desktop",
    path: filePath || "",
  };
}

/**
 * Parse a Steam appmanifest_*.acf file to discover installed Steam games cross-platform.
 */
function parseSteamAcf(content, filePath) {
  const text = String(content || "");
  const idM = /"appid"\s+"(\d+)"/i.exec(text);
  const nameM = /"name"\s+"([^"]+)"/i.exec(text);
  if (!idM || !nameM) return null;
  const appId = idM[1];
  const name = nameM[1].trim();
  if (!name || /^steamworks\s+common|^proton\b|^steam\s+linux\s+runtime/i.test(name)) return null;
  return {
    name,
    appId,
    launchUri: `steam://rungameid/${appId}`,
    source: "steam",
    path: filePath || "",
  };
}

function expandSearchQueries(rawQuery) {
  const q = sanitizeStr(rawQuery, 120).toLowerCase();
  if (!q) return [];
  const terms = [q];
  for (const [alias, list] of Object.entries(APP_ALIASES)) {
    if (q === alias || q.includes(alias)) {
      for (const item of list) {
        if (!terms.includes(item)) terms.push(item);
      }
    }
  }
  return terms;
}

function scoreAppMatch(candidateName, rawQuery, expandedTerms) {
  const nameLow = String(candidateName || "").toLowerCase();
  const q = String(rawQuery || "").toLowerCase().trim();
  if (!nameLow || !q) return 0;
  if (nameLow === q) return 100;
  if (nameLow.startsWith(q)) return 88;
  if (nameLow.includes(q)) return 76;
  for (let i = 0; i < expandedTerms.length; i += 1) {
    const t = expandedTerms[i];
    if (nameLow === t) return 92 - Math.min(20, i);
    if (nameLow.startsWith(t)) return 80 - Math.min(20, i);
    if (nameLow.includes(t)) return 68 - Math.min(20, i);
  }
  const tokens = q.split(/\s+/).filter((x) => x.length >= 2);
  if (tokens.length > 1 && tokens.every((tok) => nameLow.includes(tok))) return 64;
  return 0;
}

/**
 * Discover installed applications & Steam games on macOS or Linux.
 */
const _discoverAppsCatalogCache = new Map();
const DISCOVER_APPS_CACHE_TTL_MS = 60000;

function discoverApps(query, opts) {
  const o = opts && typeof opts === "object" ? opts : {};
  const platform = o.platform || process.platform;
  const home = o.homedir || os.homedir();
  const f = o.fs || fs;
  const limit = Math.max(1, Math.min(50, Number(o.limit) || 12));
  const rawQuery = sanitizeStr(query, 120);
  const terms = expandSearchQueries(rawQuery);
  const found = [];
  const seen = new Set();

  const pushApp = (item) => {
    const key = `${String(item.name || "").toLowerCase()}|${String(item.path || item.exec || item.launchUri || "").toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    let score = rawQuery ? scoreAppMatch(item.name, rawQuery, terms) : 50;
    if (rawQuery && item.nameRu) {
      const ruScore = scoreAppMatch(item.nameRu, rawQuery, terms);
      if (ruScore > score) score = ruScore;
    }
    if (rawQuery && score <= 0) return;
    found.push(Object.assign({}, item, { score }));
  };

  // Cache raw installed-app catalog for 60s when using real system filesystem (avoids re-parsing hundreds of .desktop/.app files)
  const canCacheCatalog = !o.fs && !o.appDirs && !o.steamDirs && !o.desktopDirs && o.bypassCache !== true;
  const catalogKey = canCacheCatalog ? `${platform}|${home}` : "";
  const nowMs = Date.now();
  if (canCacheCatalog) {
    const cached = _discoverAppsCatalogCache.get(catalogKey);
    if (cached && (nowMs - cached.at) < DISCOVER_APPS_CACHE_TTL_MS) {
      for (let i = 0; i < cached.items.length; i += 1) pushApp(cached.items[i]);
      found.sort((a, b) => (b.score || 0) - (a.score || 0) || String(a.name || "").localeCompare(String(b.name || "")));
      return found.slice(0, limit);
    }
  }
  const rawCatalog = canCacheCatalog ? [] : null;
  const recordAndPush = (item) => {
    if (rawCatalog) rawCatalog.push(item);
    pushApp(item);
  };

  if (platform === "darwin") {
    const appDirs = Array.isArray(o.appDirs)
      ? o.appDirs
      : ["/Applications", path.join(home, "Applications"), "/System/Applications", "/System/Applications/Utilities"];
    for (const dir of appDirs) {
      try {
        if (!f.existsSync(dir)) continue;
        const entries = f.readdirSync(dir);
        for (const ent of entries) {
          if (!ent.endsWith(".app")) continue;
          const appName = ent.slice(0, -4);
          recordAndPush({
            name: appName,
            path: path.join(dir, ent),
            source: "macos-app",
          });
        }
      } catch (_e) {}
    }
    const steamDirs = Array.isArray(o.steamDirs)
      ? o.steamDirs
      : [path.join(home, "Library", "Application Support", "Steam", "steamapps")];
    for (const sdir of steamDirs) {
      try {
        if (!f.existsSync(sdir)) continue;
        const entries = f.readdirSync(sdir);
        for (const ent of entries) {
          if (!/^appmanifest_\d+\.acf$/i.test(ent)) continue;
          const fp = path.join(sdir, ent);
          const game = parseSteamAcf(f.readFileSync(fp, "utf8"), fp);
          if (game) recordAndPush(game);
        }
      } catch (_e) {}
    }
  } else {
    const desktopDirs = Array.isArray(o.desktopDirs)
      ? o.desktopDirs
      : [
          path.join(home, ".local", "share", "applications"),
          "/usr/share/applications",
          "/usr/local/share/applications",
          "/var/lib/flatpak/exports/share/applications",
          path.join(home, ".local", "share", "flatpak", "exports", "share", "applications"),
          "/var/lib/snapd/desktop/applications",
        ];
    const scanDesktopDir = (dir, depth) => {
      try {
        if (!f.existsSync(dir)) return;
        const entries = f.readdirSync(dir);
        for (const ent of entries) {
          const fp = path.join(dir, ent);
          if (ent.endsWith(".desktop")) {
            try {
              const parsed = parseDesktopEntry(f.readFileSync(fp, "utf8"), fp);
              if (parsed) recordAndPush(parsed);
            } catch (_e2) {}
          } else if (depth < 1 && typeof f.statSync === "function") {
            try {
              if (f.statSync(fp).isDirectory()) scanDesktopDir(fp, depth + 1);
            } catch (_e3) {}
          }
        }
      } catch (_e) {}
    };
    for (const dir of desktopDirs) {
      scanDesktopDir(dir, 0);
    }
    const steamDirs = Array.isArray(o.steamDirs)
      ? o.steamDirs
      : [
          path.join(home, ".local", "share", "Steam", "steamapps"),
          path.join(home, ".steam", "steam", "steamapps"),
          path.join(home, ".var", "app", "com.valvesoftware.Steam", ".local", "share", "Steam", "steamapps"),
        ];
    for (const sdir of steamDirs) {
      try {
        if (!f.existsSync(sdir)) continue;
        const entries = f.readdirSync(sdir);
        for (const ent of entries) {
          if (!/^appmanifest_\d+\.acf$/i.test(ent)) continue;
          const fp = path.join(sdir, ent);
          const game = parseSteamAcf(f.readFileSync(fp, "utf8"), fp);
          if (game) recordAndPush(game);
        }
      } catch (_e) {}
    }
  }

  if (canCacheCatalog && rawCatalog) {
    _discoverAppsCatalogCache.set(catalogKey, { at: nowMs, items: rawCatalog });
  }

  found.sort((a, b) => (b.score - a.score) || String(a.name).localeCompare(String(b.name)));
  return found.slice(0, limit);
}

/**
 * Parse semicolon-separated desktop_run DSL into structured steps.
 */
function parseDslScript(scriptStr) {
  const raw = String(scriptStr || "").trim();
  if (!raw) return [];
  const parts = [];
  let buf = "";
  let quote = "";
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (escaped) {
      buf += ch;
      escaped = false;
      continue;
    }
    if (ch === "\\" && quote) {
      buf += ch;
      escaped = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (!quote) quote = ch;
      else if (quote === ch) quote = "";
      buf += ch;
    } else if ((ch === ";" || ch === "\n") && !quote) {
      if (buf.trim()) parts.push(buf.trim());
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());

  return parts.map((line) => {
    const tokens = [];
    let tok = "";
    let q = "";
    let esc = false;
    let hasTok = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (esc) {
        tok += ch === "n" ? "\n" : (ch === "t" ? "\t" : ch);
        esc = false;
        hasTok = true;
        continue;
      }
      if (ch === "\\" && q) {
        esc = true;
        continue;
      }
      if (ch === '"' || ch === "'") {
        if (!q) { q = ch; hasTok = true; continue; }
        if (q === ch) { q = ""; hasTok = true; continue; }
      }
      if (/\s/.test(ch) && !q) {
        if (hasTok) { tokens.push(tok); tok = ""; hasTok = false; }
      } else {
        tok += ch;
        hasTok = true;
      }
    }
    if (hasTok) tokens.push(tok);
    return { op: String(tokens[0] || "").toLowerCase(), args: tokens.slice(1), raw: line };
  }).filter((s) => s.op);
}

// === Pure-Node Off-Screen PNG Rasterizer (Zero External Dependencies) ===

const NAMED_COLORS = {
  white: [255, 255, 255, 255],
  black: [0, 0, 0, 255],
  red: [239, 68, 68, 255],
  green: [34, 197, 94, 255],
  blue: [59, 130, 246, 255],
  yellow: [250, 204, 21, 255],
  orange: [249, 115, 22, 255],
  purple: [168, 85, 247, 255],
  pink: [236, 72, 153, 255],
  cyan: [6, 182, 212, 255],
  gray: [148, 163, 184, 255],
  grey: [148, 163, 184, 255],
  brown: [146, 64, 14, 255],
  gold: [245, 158, 11, 255],
  sky: [56, 189, 248, 255],
  navy: [30, 58, 138, 255],
  transparent: [0, 0, 0, 0],
};

function normalizeColor(c, fallback) {
  if (Array.isArray(c) && c.length >= 3) {
    let a = 255;
    if (c.length >= 4 && c[3] !== undefined && c[3] !== null) {
      const na = Number(c[3]);
      if (Number.isFinite(na)) a = Math.max(0, Math.min(255, Math.round(na)));
    }
    return [
      Math.max(0, Math.min(255, Math.round(Number(c[0]) || 0))),
      Math.max(0, Math.min(255, Math.round(Number(c[1]) || 0))),
      Math.max(0, Math.min(255, Math.round(Number(c[2]) || 0))),
      a,
    ];
  }
  const s = String(c || "").trim().toLowerCase();
  if (!s) return fallback || [255, 255, 255, 255];
  if (NAMED_COLORS[s]) return NAMED_COLORS[s].slice();
  const h8 = /^#([0-9a-f]{8})$/i.exec(s);
  if (h8) {
    return [
      parseInt(h8[1].slice(2, 4), 16),
      parseInt(h8[1].slice(4, 6), 16),
      parseInt(h8[1].slice(6, 8), 16),
      parseInt(h8[1].slice(0, 2), 16),
    ];
  }
  const h6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (h6) {
    return [
      parseInt(h6[1].slice(0, 2), 16),
      parseInt(h6[1].slice(2, 4), 16),
      parseInt(h6[1].slice(4, 6), 16),
      255,
    ];
  }
  const h3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (h3) {
    return [
      parseInt(h3[1][0] + h3[1][0], 16),
      parseInt(h3[1][1] + h3[1][1], 16),
      parseInt(h3[1][2] + h3[1][2], 16),
      255,
    ];
  }
  return fallback || [255, 255, 255, 255];
}

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32Update(buf, init) {
  let c = init >>> 0;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return c >>> 0;
}

function crc32(buf) {
  return (crc32Update(buf, 0xffffffff) ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  const crc = (crc32Update(data, crc32Update(typeBuf, 0xffffffff)) ^ 0xffffffff) >>> 0;
  crcBuf.writeUInt32BE(crc, 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0; // filter None
    rgba.copy(raw, rowOff + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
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

function decodePngToRgba(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) throw new Error("Invalid PNG buffer");
  if (buf[0] !== 137 || buf[1] !== 80 || buf[2] !== 78 || buf[3] !== 71) throw new Error("Not a PNG file");
  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  const idatParts = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd > buf.length) break;
    if (type === "IHDR" && len >= 13) {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
      interlace = buf[dataStart + 12];
    } else if (type === "IDAT") {
      idatParts.push(buf.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    off = dataEnd + 4;
  }
  if (!width || !height || bitDepth !== 8) throw new Error(`Unsupported PNG format (${width}x${height}, depth=${bitDepth}, type=${colorType})`);
  if (width > 8192 || height > 8192 || width * height > 33554432) {
    throw new Error(`PNG dimensions exceed safety limit (${width}x${height})`);
  }
  if (interlace !== 0) {
    throw new Error(`Unsupported interlaced PNG (interlace=${interlace})`);
  }
  const bpp = colorType === 6 ? 4 : (colorType === 2 ? 3 : (colorType === 4 ? 2 : (colorType === 0 ? 1 : 0)));
  if (!bpp) throw new Error(`Unsupported PNG colorType=${colorType}`);
  const stride = width * bpp;
  const expectedLen = (stride + 1) * height;
  const inflated = zlib.inflateSync(Buffer.concat(idatParts), { maxOutputLength: expectedLen + 1024 });
  if (inflated.length < expectedLen) {
    throw new Error(`Truncated PNG image data (${inflated.length} < ${expectedLen})`);
  }
  const recon = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowIn = y * (stride + 1);
    const filter = inflated[rowIn];
    const rowOut = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const rawByte = inflated[rowIn + 1 + x];
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const b = y > 0 ? recon[rowOut - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? recon[rowOut - stride + x - bpp] : 0;
      let val = rawByte;
      if (filter === 1) val = (rawByte + a) & 0xff;
      else if (filter === 2) val = (rawByte + b) & 0xff;
      else if (filter === 3) val = (rawByte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (rawByte + paethPredictor(a, b, c)) & 0xff;
      recon[rowOut + x] = val;
    }
  }
  const expectedRgbaBytes = width * height * 4;
  if (colorType === 6) {
    return { width, height, rgba: recon.length === expectedRgbaBytes ? recon : recon.subarray(0, expectedRgbaBytes) };
  }
  const rgba = Buffer.alloc(expectedRgbaBytes);
  for (let i = 0; i < width * height; i += 1) {
    const di = i * 4;
    if (colorType === 2) {
      const si = i * 3;
      rgba[di] = recon[si];
      rgba[di + 1] = recon[si + 1];
      rgba[di + 2] = recon[si + 2];
      rgba[di + 3] = 255;
    } else if (colorType === 4) {
      const si = i * 2;
      rgba[di] = recon[si];
      rgba[di + 1] = recon[si];
      rgba[di + 2] = recon[si];
      rgba[di + 3] = recon[si + 1];
    } else {
      const v = recon[i];
      rgba[di] = v;
      rgba[di + 1] = v;
      rgba[di + 2] = v;
      rgba[di + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function smoothStep01Js(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function compositeRgbaLayerJs(baseRgba, bw, bh, overRgba, ow, oh, cfg) {
  const o = cfg && typeof cfg === "object" ? cfg : {};
  const blend = String(o.blend_mode || o.blend || "normal").trim().toLowerCase();
  const opacity = Math.max(0, Math.min(100, o.opacity !== undefined ? Number(o.opacity) : 100)) / 100;
  if (opacity <= 0.0001) return;

  const dstX = Math.round(Number(o.x) || 0);
  const dstY = Math.round(Number(o.y) || 0);
  const dstW = Math.max(1, Math.round(Number(o.width) || bw));
  const dstH = Math.max(1, Math.round(Number(o.height) || bh));

  let hasRegion = false;
  let rx = 0;
  let ry = 0;
  let rw = bw;
  let rh = bh;
  if (Array.isArray(o.region) && o.region.length >= 4) {
    const v0 = Number(o.region[0]);
    const v1 = Number(o.region[1]);
    const v2 = Number(o.region[2]);
    const v3 = Number(o.region[3]);
    if (Number.isFinite(v0) && Number.isFinite(v1) && Number.isFinite(v2) && Number.isFinite(v3) && v2 > 0 && v3 > 0) {
      const norm = v0 >= 0 && v1 >= 0 && v0 <= 1.05 && v1 <= 1.05 && v2 <= 1.05 && v3 <= 1.05;
      rx = norm ? v0 * bw : v0;
      ry = norm ? v1 * bh : v1;
      rw = norm ? v2 * bw : v2;
      rh = norm ? v3 * bh : v3;
      if (rw > 1 && rh > 1) hasRegion = true;
    }
  }

  const feather = Math.max(0, o.feather !== undefined ? Number(o.feather) : (hasRegion ? 18 : 0));
  const maskShape = String(o.mask_shape || "rounded").trim().toLowerCase();
  const rcx = rx + rw * 0.5;
  const rcy = ry + rh * 0.5;
  const halfW = Math.max(1, rw * 0.5);
  const halfH = Math.max(1, rh * 0.5);
  const cornerR = Math.min(Math.min(halfW, halfH) * 0.38, Math.max(10, feather * 1.4));

  const yMin = hasRegion ? Math.max(0, Math.floor(ry - feather - 2)) : Math.max(0, dstY);
  const yMax = hasRegion ? Math.min(bh - 1, Math.ceil(ry + rh + feather + 2)) : Math.min(bh - 1, dstY + dstH - 1);
  const xMin = hasRegion ? Math.max(0, Math.floor(rx - feather - 2)) : Math.max(0, dstX);
  const xMax = hasRegion ? Math.min(bw - 1, Math.ceil(rx + rw + feather + 2)) : Math.min(bw - 1, dstX + dstW - 1);

  for (let y = yMin; y <= yMax; y += 1) {
    const ly = y - dstY;
    if (ly < 0 || ly >= dstH) continue;
    const syF = ((ly + 0.5) * oh) / dstH - 0.5;
    const sy0 = Math.max(0, Math.min(oh - 1, Math.floor(syF)));
    const sy1 = Math.max(0, Math.min(oh - 1, sy0 + 1));
    const fy = Math.max(0, Math.min(1, syF - sy0));

    for (let x = xMin; x <= xMax; x += 1) {
      const lx = x - dstX;
      if (lx < 0 || lx >= dstW) continue;
      let mask = 1;
      if (hasRegion) {
        if (maskShape === "ellipse" || maskShape === "oval" || maskShape === "circle") {
          const dx = (x + 0.5 - rcx) / halfW;
          const dy = (y + 0.5 - rcy) / halfH;
          const dist = Math.hypot(dx, dy);
          const normF = feather > 0 ? (feather / Math.max(1, Math.min(halfW, halfH))) : 0;
          mask = normF <= 0.0001 ? (dist <= 1 ? 1 : 0) : smoothStep01Js((1 - dist) / normF);
        } else if (maskShape === "rect" || maskShape === "box") {
          const dIn = Math.min(Math.min(x - rx, (rx + rw) - x), Math.min(y - ry, (ry + rh) - y));
          mask = feather <= 0.0001 ? (dIn >= 0 ? 1 : 0) : smoothStep01Js(dIn / feather);
        } else {
          const qx = Math.abs(x + 0.5 - rcx) - (halfW - cornerR);
          const qy = Math.abs(y + 0.5 - rcy) - (halfH - cornerR);
          const outD = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
          const inD = Math.min(Math.max(qx, qy), 0);
          const sdf = outD + inD - cornerR;
          mask = feather <= 0.0001 ? (sdf <= 0 ? 1 : 0) : smoothStep01Js((-sdf) / feather);
        }
        if (mask <= 0.0001) continue;
      }

      const sxF = ((lx + 0.5) * ow) / dstW - 0.5;
      const sx0 = Math.max(0, Math.min(ow - 1, Math.floor(sxF)));
      const sx1 = Math.max(0, Math.min(ow - 1, sx0 + 1));
      const fx = Math.max(0, Math.min(1, sxF - sx0));

      const i00 = (sy0 * ow + sx0) * 4;
      const i10 = (sy0 * ow + sx1) * 4;
      const i01 = (sy1 * ow + sx0) * 4;
      const i11 = (sy1 * ow + sx1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const orr = overRgba[i00] * w00 + overRgba[i10] * w10 + overRgba[i01] * w01 + overRgba[i11] * w11;
      const og = overRgba[i00 + 1] * w00 + overRgba[i10 + 1] * w10 + overRgba[i01 + 1] * w01 + overRgba[i11 + 1] * w11;
      const ob = overRgba[i00 + 2] * w00 + overRgba[i10 + 2] * w10 + overRgba[i01 + 2] * w01 + overRgba[i11 + 2] * w11;
      const oaRaw = overRgba[i00 + 3] * w00 + overRgba[i10 + 3] * w10 + overRgba[i01 + 3] * w01 + overRgba[i11 + 3] * w11;
      const oa = (oaRaw / 255) * opacity * mask;
      if (oa <= 0.0001) continue;

      const bo = (y * bw + x) * 4;
      const br = baseRgba[bo];
      const bg = baseRgba[bo + 1];
      const bb = baseRgba[bo + 2];

      let rr = orr;
      let rg = og;
      let rb = ob;
      if (blend === "multiply" || blend === "mul") {
        rr = (br * orr) / 255;
        rg = (bg * og) / 255;
        rb = (bb * ob) / 255;
      } else if (blend === "darken" || blend === "min") {
        rr = Math.min(br, orr);
        rg = Math.min(bg, og);
        rb = Math.min(bb, ob);
      } else if (blend === "screen" || blend === "lighten") {
        rr = 255 - ((255 - br) * (255 - orr)) / 255;
        rg = 255 - ((255 - bg) * (255 - og)) / 255;
        rb = 255 - ((255 - bb) * (255 - ob)) / 255;
      }

      const inv = 1 - oa;
      baseRgba[bo] = Math.max(0, Math.min(255, Math.round(br * inv + rr * oa)));
      baseRgba[bo + 1] = Math.max(0, Math.min(255, Math.round(bg * inv + rg * oa)));
      baseRgba[bo + 2] = Math.max(0, Math.min(255, Math.round(bb * inv + rb * oa)));
      baseRgba[bo + 3] = 255;
    }
  }
}

function subdivideCatmullRomJs(rawPts, closed, tension) {
  const clean = [];
  for (let i = 0; i < (rawPts || []).length; i += 1) {
    const p = Array.isArray(rawPts[i]) ? [Number(rawPts[i][0]) || 0, Number(rawPts[i][1]) || 0] : [Number(rawPts[i] && rawPts[i].x) || 0, Number(rawPts[i] && rawPts[i].y) || 0];
    if (clean.length === 0 || Math.hypot(p[0] - clean[clean.length - 1][0], p[1] - clean[clean.length - 1][1]) >= 0.25) {
      clean.push(p);
    }
  }
  if (clean.length <= 2) return clean;
  const out = [];
  const n = clean.length;
  const segCount = closed ? n : n - 1;
  const tau = Math.max(0.1, Math.min(1, Number(tension) || 0.48));
  for (let i = 0; i < segCount; i += 1) {
    const p0 = closed ? clean[(i - 1 + n) % n] : clean[Math.max(0, i - 1)];
    const p1 = clean[i];
    const p2 = clean[(i + 1) % n];
    const p3 = closed ? clean[(i + 2) % n] : clean[Math.min(n - 1, i + 2)];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.min(32, Math.ceil(segLen / 3)));
    const sMax = i === segCount - 1 && !closed ? steps : steps - 1;
    for (let s = 0; s <= sMax; s += 1) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const m1x = tau * (p2[0] - p0[0]);
      const m1y = tau * (p2[1] - p0[1]);
      const m2x = tau * (p3[0] - p1[0]);
      const m2y = tau * (p3[1] - p1[1]);
      out.push([
        (2 * t3 - 3 * t2 + 1) * p1[0] + (t3 - 2 * t2 + t) * m1x + (-2 * t3 + 3 * t2) * p2[0] + (t3 - t2) * m2x,
        (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1y + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2y,
      ]);
    }
  }
  return out;
}

function parseSvgPathSubpathsJs(dStr) {
  const subpaths = [];
  if (typeof dStr !== "string" || !dStr.trim()) return subpaths;
  const tokens = dStr.match(/[a-zA-Z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
  if (!tokens || tokens.length === 0) return subpaths;
  let idx = 0;
  let cmd = "M";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lcx = 0;
  let lcy = 0;
  let prevCmd = "";
  let cur = null;
  const ensureSub = () => {
    if (!cur) {
      cur = { points: [[cx, cy]], closed: false };
      subpaths.push(cur);
    }
  };
  const sampleCubic = (x0, y0, x1, y1, x2, y2, x3, y3) => {
    const steps = Math.max(6, Math.min(28, Math.ceil((Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2)) / 4)));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const mt = 1 - t;
      cur.points.push([
        mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
        mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
      ]);
    }
  };
  while (idx < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[idx])) cmd = tokens[idx++];
    if (cmd === "Z" || cmd === "z") {
      if (cur) cur.closed = true;
      cx = sx;
      cy = sy;
      cur = null;
      prevCmd = cmd;
      continue;
    }
    const rel = cmd >= "a" && cmd <= "z";
    const up = cmd.toUpperCase();
    if (up === "M") {
      if (idx + 1 >= tokens.length) break;
      cx = Number(tokens[idx++]) + (rel ? cx : 0);
      cy = Number(tokens[idx++]) + (rel ? cy : 0);
      sx = cx;
      sy = cy;
      cur = { points: [[cx, cy]], closed: false };
      subpaths.push(cur);
      prevCmd = cmd;
      cmd = rel ? "l" : "L";
    } else if (up === "L") {
      if (idx + 1 >= tokens.length) break;
      cx = Number(tokens[idx++]) + (rel ? cx : 0);
      cy = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      cur.points.push([cx, cy]);
      prevCmd = cmd;
    } else if (up === "H") {
      if (idx >= tokens.length) break;
      cx = Number(tokens[idx++]) + (rel ? cx : 0);
      ensureSub();
      cur.points.push([cx, cy]);
      prevCmd = cmd;
    } else if (up === "V") {
      if (idx >= tokens.length) break;
      cy = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      cur.points.push([cx, cy]);
      prevCmd = cmd;
    } else if (up === "C") {
      if (idx + 5 >= tokens.length) break;
      const x1 = Number(tokens[idx++]) + (rel ? cx : 0);
      const y1 = Number(tokens[idx++]) + (rel ? cy : 0);
      const x2 = Number(tokens[idx++]) + (rel ? cx : 0);
      const y2 = Number(tokens[idx++]) + (rel ? cy : 0);
      const x = Number(tokens[idx++]) + (rel ? cx : 0);
      const y = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      sampleCubic(cx, cy, x1, y1, x2, y2, x, y);
      lcx = x2;
      lcy = y2;
      cx = x;
      cy = y;
      prevCmd = cmd;
    } else if (up === "S") {
      if (idx + 3 >= tokens.length) break;
      const pu = prevCmd.toUpperCase();
      const x1 = pu === "C" || pu === "S" ? 2 * cx - lcx : cx;
      const y1 = pu === "C" || pu === "S" ? 2 * cy - lcy : cy;
      const x2 = Number(tokens[idx++]) + (rel ? cx : 0);
      const y2 = Number(tokens[idx++]) + (rel ? cy : 0);
      const x = Number(tokens[idx++]) + (rel ? cx : 0);
      const y = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      sampleCubic(cx, cy, x1, y1, x2, y2, x, y);
      lcx = x2;
      lcy = y2;
      cx = x;
      cy = y;
      prevCmd = cmd;
    } else if (up === "Q" || up === "T") {
      let qx = cx;
      let qy = cy;
      if (up === "Q") {
        if (idx + 3 >= tokens.length) break;
        qx = Number(tokens[idx++]) + (rel ? cx : 0);
        qy = Number(tokens[idx++]) + (rel ? cy : 0);
      } else {
        if (idx + 1 >= tokens.length) break;
        const pu = prevCmd.toUpperCase();
        qx = pu === "Q" || pu === "T" ? 2 * cx - lcx : cx;
        qy = pu === "Q" || pu === "T" ? 2 * cy - lcy : cy;
      }
      const x = Number(tokens[idx++]) + (rel ? cx : 0);
      const y = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      sampleCubic(cx, cy, cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), x, y);
      lcx = qx;
      lcy = qy;
      cx = x;
      cy = y;
      prevCmd = cmd;
    } else if (up === "A") {
      if (idx + 6 >= tokens.length) break;
      let rx = Math.abs(Number(tokens[idx++])) || 0;
      let ry = Math.abs(Number(tokens[idx++])) || 0;
      const xRotDeg = Number(tokens[idx++]) || 0;
      const largeArc = Number(tokens[idx++]) ? 1 : 0;
      const sweep = Number(tokens[idx++]) ? 1 : 0;
      const x = Number(tokens[idx++]) + (rel ? cx : 0);
      const y = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      const addPoint = (px, py) => cur.points.push([px, py]);
      if (rx < 1e-4 || ry < 1e-4 || (Math.abs(x - cx) < 1e-4 && Math.abs(y - cy) < 1e-4)) {
        addPoint(x, y);
      } else {
        const phi = (xRotDeg * Math.PI) / 180;
        const cosP = Math.cos(phi);
        const sinP = Math.sin(phi);
        const dx2 = (cx - x) / 2;
        const dy2 = (cy - y) / 2;
        const x1p = cosP * dx2 + sinP * dy2;
        const y1p = -sinP * dx2 + cosP * dy2;
        let rx2 = rx * rx;
        let ry2 = ry * ry;
        const x1p2 = x1p * x1p;
        const y1p2 = y1p * y1p;
        const lam = x1p2 / rx2 + y1p2 / ry2;
        if (lam > 1) {
          const s = Math.sqrt(lam);
          rx *= s;
          ry *= s;
          rx2 = rx * rx;
          ry2 = ry * ry;
        }
        const num = Math.max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2);
        const den = rx2 * y1p2 + ry2 * x1p2;
        const coef = (largeArc === sweep ? -1 : 1) * (den > 1e-9 ? Math.sqrt(num / den) : 0);
        const cxp = coef * ((rx * y1p) / ry);
        const cyp = coef * (-(ry * x1p) / rx);
        const ccx = cosP * cxp - sinP * cyp + (cx + x) / 2;
        const ccy = sinP * cxp + cosP * cyp + (cy + y) / 2;
        const ang = (ux, uy, vx, vy) => {
          const dot = ux * vx + uy * vy;
          const len = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
          const v = Math.acos(Math.max(-1, Math.min(1, dot / len)));
          return ux * vy - uy * vx < 0 ? -v : v;
        };
        const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
        let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
        if (!sweep && dt > 0) dt -= 2 * Math.PI;
        else if (sweep && dt < 0) dt += 2 * Math.PI;
        const segs = Math.max(4, Math.ceil((Math.abs(dt) / (Math.PI / 2)) * 8));
        for (let si = 1; si <= segs; si += 1) {
          const a = t1 + (dt * si) / segs;
          const ex = rx * Math.cos(a);
          const ey = ry * Math.sin(a);
          addPoint(ccx + cosP * ex - sinP * ey, ccy + sinP * ex + cosP * ey);
        }
      }
      cx = x;
      cy = y;
      lcx = cx;
      lcy = cy;
      prevCmd = cmd;
    } else {
      idx += 1;
    }
  }
  return subpaths;
}

function renderPureNodePng(widthRaw, heightRaw, commands, defaultBg, finishMode, baseImage) {
  const hasBase = Boolean(baseImage && baseImage.rgba && baseImage.width > 0 && baseImage.height > 0);
  const width = hasBase ? baseImage.width : Math.max(16, Math.min(2560, Math.round(Number(widthRaw) || 800)));
  const height = hasBase ? baseImage.height : Math.max(16, Math.min(2560, Math.round(Number(heightRaw) || 600)));
  const rgba = hasBase ? Buffer.from(baseImage.rgba) : Buffer.alloc(width * height * 4);
  const isHandDrawn = /^(?:hand_drawn|sketchbook|warm|organic)$/i.test(String(finishMode || ""));
  const bg = normalizeColor(defaultBg || (isHandDrawn ? "#faf6ef" : "#ffffff"), [255, 255, 255, 255]);

  const fillBg = (col) => {
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = col[0];
      rgba[i + 1] = col[1];
      rgba[i + 2] = col[2];
      rgba[i + 3] = col[3];
    }
  };
  if (!hasBase) {
    fillBg(bg);
    if (isHandDrawn) {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const hv = ((y * 374761393 + x * 668265263) ^ ((y * 374761393) >>> 13)) | 0;
          const delta = (((hv >>> 24) & 7) - 3);
          const idx = (y * width + x) * 4;
          rgba[idx] = Math.max(0, Math.min(255, rgba[idx] + delta));
          rgba[idx + 1] = Math.max(0, Math.min(255, rgba[idx + 1] + delta));
          rgba[idx + 2] = Math.max(0, Math.min(255, rgba[idx + 2] + delta - 1));
        }
      }
    }
  }

  const blendPixel = (x, y, col, alphaScale) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const idx = (iy * width + ix) * 4;
    const sa = (col[3] / 255) * (alphaScale !== undefined ? alphaScale : 1);
    if (sa <= 0) return;
    if (sa >= 0.999) {
      rgba[idx] = col[0];
      rgba[idx + 1] = col[1];
      rgba[idx + 2] = col[2];
      rgba[idx + 3] = 255;
      return;
    }
    const inv = 1 - sa;
    rgba[idx] = Math.round(col[0] * sa + rgba[idx] * inv);
    rgba[idx + 1] = Math.round(col[1] * sa + rgba[idx + 1] * inv);
    rgba[idx + 2] = Math.round(col[2] * sa + rgba[idx + 2] * inv);
    rgba[idx + 3] = 255;
  };

  const drawDisk = (cx, cy, r, col) => {
    const rad = Math.max(0.5, Number(r) || 1);
    const x0 = Math.max(0, Math.floor(cx - rad - 1));
    const x1 = Math.min(width - 1, Math.ceil(cx + rad + 1));
    const y0 = Math.max(0, Math.floor(cy - rad - 1));
    const y1 = Math.min(height - 1, Math.ceil(cy + rad + 1));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= rad - 0.5) blendPixel(x, y, col, 1);
        else if (d < rad + 0.5) blendPixel(x, y, col, rad + 0.5 - d);
      }
    }
  };

  const drawLine = (x1, y1, x2, y2, col, thickness) => {
    const steps = Math.min(8192, Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 1.5)));
    const rad = Math.max(0.6, (Number(thickness) || 2) / 2);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      drawDisk(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, rad, col);
    }
  };

  const drawRect = (x, y, w, h, col, filled, strokeW) => {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(width - 1, Math.round(x + w));
    const y1 = Math.min(height - 1, Math.round(y + h));
    if (filled) {
      for (let py = y0; py <= y1; py += 1) {
        for (let px = x0; px <= x1; px += 1) blendPixel(px, py, col, 1);
      }
    } else {
      const sw = Math.max(1, Number(strokeW) || 2);
      drawLine(x0, y0, x1, y0, col, sw);
      drawLine(x1, y0, x1, y1, col, sw);
      drawLine(x1, y1, x0, y1, col, sw);
      drawLine(x0, y1, x0, y0, col, sw);
    }
  };

  const fillPolygon = (pts, col) => {
    if (!Array.isArray(pts) || pts.length < 3) return;
    let minY = height;
    let maxY = 0;
    for (const p of pts) {
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(height - 1, Math.ceil(maxY));
    for (let y = y0; y <= y1; y += 1) {
      const nodes = [];
      let j = pts.length - 1;
      for (let i = 0; i < pts.length; i += 1) {
        const yi = pts[i][1];
        const yj = pts[j][1];
        if ((yi < y && yj >= y) || (yj < y && yi >= y)) {
          nodes.push(pts[i][0] + ((y - yi) / (yj - yi)) * (pts[j][0] - pts[i][0]));
        }
        j = i;
      }
      nodes.sort((a, b) => a - b);
      for (let k = 0; k + 1 < nodes.length; k += 2) {
        const sx = Math.max(0, Math.floor(nodes[k]));
        const ex = Math.min(width - 1, Math.ceil(nodes[k + 1]));
        for (let x = sx; x <= ex; x += 1) blendPixel(x, y, col, 1);
      }
    }
  };

  const floodFill = (sxRaw, syRaw, col) => {
    const sx = Math.round(sxRaw);
    const sy = Math.round(syRaw);
    if (sx < 0 || sx >= width || sy < 0 || sy >= height) return;
    const startIdx = (sy * width + sx) * 4;
    const tr = rgba[startIdx];
    const tg = rgba[startIdx + 1];
    const tb = rgba[startIdx + 2];
    if (Math.abs(tr - col[0]) <= 4 && Math.abs(tg - col[1]) <= 4 && Math.abs(tb - col[2]) <= 4) return;
    const visited = new Uint8Array(width * height);
    const stack = [sx, sy];
    const matchesTarget = (px, py) => {
      const pIdx = py * width + px;
      if (visited[pIdx]) return false;
      const off = pIdx * 4;
      return Math.abs(rgba[off] - tr) <= 18 && Math.abs(rgba[off + 1] - tg) <= 18 && Math.abs(rgba[off + 2] - tb) <= 18;
    };
    while (stack.length > 0) {
      const cy = stack.pop();
      const cx = stack.pop();
      let lx = cx;
      while (lx >= 0 && matchesTarget(lx, cy)) lx -= 1;
      lx += 1;
      let rx = cx;
      while (rx < width && matchesTarget(rx, cy)) rx += 1;
      rx -= 1;
      let spanAbove = false;
      let spanBelow = false;
      for (let x = lx; x <= rx; x += 1) {
        const pIdx = cy * width + x;
        visited[pIdx] = 1;
        blendPixel(x, cy, col, 1);
        if (cy > 0) {
          const mUp = matchesTarget(x, cy - 1);
          if (!spanAbove && mUp) { stack.push(x, cy - 1); spanAbove = true; }
          else if (spanAbove && !mUp) { spanAbove = false; }
        }
        if (cy + 1 < height) {
          const mDn = matchesTarget(x, cy + 1);
          if (!spanBelow && mDn) { stack.push(x, cy + 1); spanBelow = true; }
          else if (spanBelow && !mDn) { spanBelow = false; }
        }
      }
    }
  };

  const cmds = Array.isArray(commands) ? commands : [];
  for (let i = 0; i < cmds.length; i += 1) {
    const cmd = cmds[i];
    if (!cmd || typeof cmd !== "object") continue;
    const type = String(cmd.type || cmd.op || cmd.tool || "").toLowerCase();
    let rawColor = cmd.color || cmd.hex || cmd.fill || cmd.stroke || "#111827";
    let col;
    if (Array.isArray(cmd.rgb) && cmd.rgb.length >= 3) {
      col = [
        Math.max(0, Math.min(255, Math.round(Number(cmd.rgb[0]) || 0))),
        Math.max(0, Math.min(255, Math.round(Number(cmd.rgb[1]) || 0))),
        Math.max(0, Math.min(255, Math.round(Number(cmd.rgb[2]) || 0))),
        255,
      ];
    } else {
      col = normalizeColor(rawColor, [17, 24, 39, 255]).slice();
    }
    if (cmd.opacity !== undefined) {
      const opVal = Number(cmd.opacity);
      if (Number.isFinite(opVal)) {
        const frac = opVal > 1 ? Math.max(0, Math.min(1, opVal / 100)) : Math.max(0, Math.min(1, opVal));
        col[3] = Math.round(col[3] * frac);
      }
    }
    const rawSw = cmd.stroke_width ?? cmd.thickness ?? cmd.line_width ?? (typeof cmd.stroke === "number" ? cmd.stroke : undefined) ?? cmd.size;
    const parsedSw = rawSw !== undefined ? Number(rawSw) : NaN;
    const sw = Number.isFinite(parsedSw) && parsedSw > 0 ? parsedSw : 2;

    const drawTaperedPoly = (pts, strokeCol, maxW, tStart, tEnd) => {
      if (!pts || pts.length === 0) return;
      if (pts.length === 1) {
        drawDisk(pts[0][0], pts[0][1], Math.max(0.5, maxW / 2), strokeCol);
        return;
      }
      const dists = [0];
      for (let k = 1; k < pts.length; k += 1) {
        dists.push(dists[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      }
      const tot = dists[dists.length - 1] || 1;
      for (let k = 0; k + 1 < pts.length; k += 1) {
        const segLen = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
        const steps = Math.min(8192, Math.max(1, Math.ceil(segLen * 1.6)));
        for (let s = 0; s <= steps; s += 1) {
          const u = s / steps;
          const t = (dists[k] + segLen * u) / tot;
          let ws = 1;
          if (tStart > 0 && t < tStart) ws = Math.min(ws, 0.14 + 0.86 * Math.sin((t / tStart) * Math.PI * 0.5));
          if (tEnd > 0 && t > 1 - tEnd) ws = Math.min(ws, 0.08 + 0.92 * Math.sin(Math.max(0, (1 - t) / tEnd) * Math.PI * 0.5));
          drawDisk(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u, Math.max(0.35, (maxW * 0.5) * ws), strokeCol);
        }
      }
    };

    const stampSoftOval = (cx, cy, rx, ry, angDeg, sCol) => {
      const rad = (-angDeg * Math.PI) / 180;
      const ca = Math.cos(rad);
      const sa = Math.sin(rad);
      const bound = Math.ceil(Math.max(rx, ry)) + 2;
      const x0 = Math.max(0, Math.floor(cx - bound));
      const x1 = Math.min(width - 1, Math.ceil(cx + bound));
      const y0 = Math.max(0, Math.floor(cy - bound));
      const y1 = Math.min(height - 1, Math.ceil(cy + bound));
      for (let py = y0; py <= y1; py += 1) {
        for (let px = x0; px <= x1; px += 1) {
          const dx = px - cx;
          const dy = py - cy;
          const lx = (dx * ca - dy * sa) / Math.max(1, rx);
          const ly = (dx * sa + dy * ca) / Math.max(1, ry);
          const d2 = lx * lx + ly * ly;
          if (d2 < 1) {
            const falloff = (1 - d2) * (1 - d2);
            blendPixel(px, py, sCol, falloff);
          }
        }
      }
    };

    const maybeFlipPts = (pts) => {
      if (!cmd.flip_x) return pts;
      const mx = cmd.mirror_x !== undefined ? Number(cmd.mirror_x) : width / 2;
      return pts.map((p) => [2 * mx - p[0], p[1]]);
    };

    const fillColorOpt = typeof cmd.fill === "string" && cmd.fill.trim() && cmd.fill !== "none"
      ? (() => {
          const fc = normalizeColor(cmd.fill, col).slice();
          fc[3] = col[3];
          return fc;
        })()
      : null;
    const strokeColorOpt = typeof cmd.stroke === "string" && cmd.stroke.trim() && cmd.stroke !== "none"
      ? (() => {
          const sc = normalizeColor(cmd.stroke, col).slice();
          sc[3] = col[3];
          return sc;
        })()
      : null;
    const defaultShapeFilled = cmd.filled !== undefined
      ? Boolean(cmd.filled)
      : (cmd.fill === false ? false : (Boolean(fillColorOpt) || !strokeColorOpt));
    const wantTaper = Boolean(cmd.taper || type === "ink" || type === "pen" || type === "calligraphy" || type === "taper");
    const tStart = cmd.taper_start !== undefined ? Number(cmd.taper_start) : (wantTaper ? 0.22 : 0);
    const tEnd = cmd.taper_end !== undefined ? Number(cmd.taper_end) : (wantTaper ? 0.38 : 0);

    if (type === "background" || type === "clear") {
      fillBg(normalizeColor(cmd.color || "#ffffff", [255, 255, 255, 255]));
    } else if (type === "fill" || type === "flood_fill" || type === "bucket") {
      floodFill(Number(cmd.x) || 0, Number(cmd.y) || 0, col);
    } else if (type === "airbrush" || type === "blush" || type === "soft_brush" || type === "glow") {
      const defR = Math.max(4, Number(cmd.r ?? cmd.radius) || (sw >= 8 ? sw : 28));
      const rx = Math.max(2, Number(cmd.rx) || defR);
      const ry = Math.max(2, Number(cmd.ry) || (type === "blush" ? defR * 0.52 : defR));
      const ang = Number(cmd.angle) || 0;
      const abCol = col.slice();
      if (cmd.opacity === undefined) abCol[3] = 95;
      const pts = Array.isArray(cmd.points) && cmd.points.length > 0 ? subdivideCatmullRomJs(cmd.points, false, 0.45) : null;
      if (!pts) {
        stampSoftOval(Number(cmd.cx ?? cmd.x) || width / 2, Number(cmd.cy ?? cmd.y) || height / 2, rx, ry, ang, abCol);
      } else {
        const step = Math.max(2.5, Math.min(rx, ry) * 0.4);
        const sweepCol = [abCol[0], abCol[1], abCol[2], Math.max(4, Math.round(abCol[3] * 0.45))];
        let acc = step;
        for (let p = 0; p < pts.length; p += 1) {
          if (p > 0) acc += Math.hypot(pts[p][0] - pts[p - 1][0], pts[p][1] - pts[p - 1][1]);
          if (acc >= step || p === pts.length - 1) {
            stampSoftOval(pts[p][0], pts[p][1], rx, ry, ang, sweepCol);
            acc = 0;
          }
        }
      }
    } else if (type === "hatch") {
      const hcx = Number(cmd.cx ?? cmd.x) || width / 2;
      const hcy = Number(cmd.cy ?? cmd.y) || height / 2;
      const hrx = Math.min(4096, Math.max(4, Number(cmd.rx) || (Number(cmd.w) || 46) / 2));
      const hry = Math.min(4096, Math.max(4, Number(cmd.ry) || (Number(cmd.h) || 24) / 2));
      const ang = ((Number(cmd.angle) || -28) * Math.PI) / 180;
      const spacing = Math.max(2.5, Number(cmd.spacing) || 6.5);
      const diag = Math.hypot(hrx, hry);
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const nx = -dy;
      const ny = dx;
      const sStep = Math.max(1.5, (2 * diag) / 4096);
      let hatchLines = 0;
      for (let off = -diag; off <= diag && hatchLines < 2000; off += spacing, hatchLines += 1) {
        const mx = hcx + nx * off;
        const my = hcy + ny * off;
        const clipped = [];
        for (let s = -diag; s <= diag; s += sStep) {
          const px = mx + dx * s;
          const py = my + dy * s;
          if (((px - hcx) * (px - hcx)) / (hrx * hrx) + ((py - hcy) * (py - hcy)) / (hry * hry) <= 1) {
            clipped.push([px, py]);
          }
        }
        if (clipped.length >= 2) drawTaperedPoly([clipped[0], clipped[clipped.length - 1]], col, Number(cmd.size) || 1.8, 0.35, 0.35);
      }
    } else if (type === "svg_path" || type === "path") {
      const subs = parseSvgPathSubpathsJs(String(cmd.d || cmd.path || ""));
      const tx = Number(cmd.tx ?? cmd.dx) || 0;
      const ty = Number(cmd.ty ?? cmd.dy) || 0;
      const scX = Number(cmd.scale_x ?? cmd.scale) || 1;
      const scY = Number(cmd.scale_y ?? cmd.scale) || 1;
      for (const sp of subs) {
        let pts = sp.points.map((p) => [p[0] * scX + tx, p[1] * scY + ty]);
        pts = maybeFlipPts(pts);
        if ((fillColorOpt || cmd.filled) && pts.length >= 3) fillPolygon(pts, fillColorOpt || col);
        const doStroke = !fillColorOpt || Boolean(strokeColorOpt || cmd.color);
        if (doStroke && pts.length >= 2) {
          const sCol = strokeColorOpt || col;
          const strokePts = sp.closed ? pts.concat([pts[0]]) : pts;
          if (wantTaper) drawTaperedPoly(strokePts, sCol, sw, sp.closed ? 0 : tStart, sp.closed ? 0 : tEnd);
          else {
            for (let p = 0; p + 1 < strokePts.length; p += 1) {
              drawLine(strokePts[p][0], strokePts[p][1], strokePts[p + 1][0], strokePts[p + 1][1], sCol, sw);
            }
          }
        }
      }
    } else if (type === "ink" || type === "pen" || type === "calligraphy" || type === "taper" || type === "curve" || type === "spline" || type === "bezier" || type === "shape" || type === "closed_curve") {
      const isClosed = Boolean(cmd.closed || type === "shape" || type === "closed_curve");
      let pts = subdivideCatmullRomJs(cmd.points || [], isClosed, cmd.tension);
      pts = maybeFlipPts(pts);
      if ((fillColorOpt || (isClosed && cmd.filled !== false && !strokeColorOpt)) && pts.length >= 3) {
        fillPolygon(pts, fillColorOpt || col);
      }
      const doStroke = !fillColorOpt || Boolean(strokeColorOpt || cmd.color);
      if (doStroke && pts.length >= 1) {
        const sCol = strokeColorOpt || col;
        const strokePts = isClosed && pts.length >= 2 ? pts.concat([pts[0]]) : pts;
        if (wantTaper) drawTaperedPoly(strokePts, sCol, sw, isClosed ? 0 : tStart, isClosed ? 0 : tEnd);
        else {
          for (let p = 0; p + 1 < strokePts.length; p += 1) {
            drawLine(strokePts[p][0], strokePts[p][1], strokePts[p + 1][0], strokePts[p + 1][1], sCol, sw);
          }
        }
      }
    } else if (type === "arc") {
      const cx = Number(cmd.cx ?? cmd.x) || 0;
      const cy = Number(cmd.cy ?? cmd.y) || 0;
      const rx = Math.min(4096, Math.max(1, Number(cmd.rx ?? cmd.r ?? cmd.radius) || 30));
      const ry = Math.min(4096, Math.max(1, Number(cmd.ry ?? cmd.r ?? cmd.radius) || 30));
      const a0 = ((Number(cmd.start_angle) || 0) * Math.PI) / 180;
      const swp = ((Number(cmd.sweep_angle) || 180) * Math.PI) / 180;
      const steps = Math.min(4096, Math.max(12, Math.ceil(Math.max(rx, ry) * Math.abs(swp))));
      const pts = [];
      for (let s = 0; s <= steps; s += 1) {
        const a = a0 + (swp * s) / steps;
        pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
      }
      drawTaperedPoly(maybeFlipPts(pts), strokeColorOpt || col, sw, tStart, tEnd);
    } else if (type === "heart") {
      const cx = Number(cmd.cx ?? cmd.x) || width / 2;
      const cy = Number(cmd.cy ?? cmd.y) || height / 2;
      const r = Math.max(2, Number(cmd.r ?? cmd.size) || 16);
      const pts = [];
      for (let s = 0; s <= 40; s += 1) {
        const t = (s / 40) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        pts.push([cx + (hx / 16) * r, cy + (hy / 16) * r]);
      }
      if (defaultShapeFilled) fillPolygon(pts, fillColorOpt || col);
      if (!defaultShapeFilled || strokeColorOpt) {
        const sCol = strokeColorOpt || col;
        for (let p = 0; p + 1 < pts.length; p += 1) {
          drawLine(pts[p][0], pts[p][1], pts[p + 1][0], pts[p + 1][1], sCol, sw);
        }
      }
    } else if (type === "gradient") {
      const top = normalizeColor(cmd.from || cmd.top || "#0f172a", [15, 23, 42, 255]);
      const bot = normalizeColor(cmd.to || cmd.bottom || "#1e293b", [30, 41, 59, 255]);
      for (let y = 0; y < height; y += 1) {
        const t = height > 1 ? y / (height - 1) : 0;
        const c = [
          Math.round(top[0] + (bot[0] - top[0]) * t),
          Math.round(top[1] + (bot[1] - top[1]) * t),
          Math.round(top[2] + (bot[2] - top[2]) * t),
          255,
        ];
        for (let x = 0; x < width; x += 1) blendPixel(x, y, c, 1);
      }
    } else if (type === "rect" || type === "box") {
      const rx = Number(cmd.x) || 0;
      const ry = Number(cmd.y) || 0;
      const rw = Number(cmd.w ?? cmd.width) || 50;
      const rh = Number(cmd.h ?? cmd.height) || 50;
      if (defaultShapeFilled) {
        drawRect(rx, ry, rw, rh, fillColorOpt || col, true, sw);
      }
      if (!defaultShapeFilled || strokeColorOpt) {
        drawRect(rx, ry, rw, rh, strokeColorOpt || col, false, sw);
      }
    } else if (type === "circle" || type === "dot") {
      const cx = Number(cmd.cx ?? cmd.x) || 0;
      const cy = Number(cmd.cy ?? cmd.y) || 0;
      const r = Math.min(4096, Math.max(0.5, Number(cmd.r ?? cmd.radius) || 20));
      if (defaultShapeFilled) {
        drawDisk(cx, cy, r, fillColorOpt || col);
      }
      if (!defaultShapeFilled || strokeColorOpt) {
        const sCol = strokeColorOpt || col;
        const segs = Math.min(2048, Math.max(24, Math.round(r * 2)));
        for (let s = 0; s < segs; s += 1) {
          const a0 = (s / segs) * Math.PI * 2;
          const a1 = ((s + 1) / segs) * Math.PI * 2;
          drawLine(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, sCol, sw);
        }
      }
    } else if (type === "ellipse") {
      const cx = Number(cmd.cx ?? cmd.x) || 0;
      const cy = Number(cmd.cy ?? cmd.y) || 0;
      const rx = Math.min(4096, Math.max(1, Number(cmd.rx ?? cmd.r) || 40));
      const ry = Math.min(4096, Math.max(1, Number(cmd.ry ?? cmd.r) || 25));
      const ang = (-(Number(cmd.angle) || 0) * Math.PI) / 180;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const bound = Math.ceil(Math.max(rx, ry)) + 2;
      const doFill = defaultShapeFilled;
      if (doFill) {
        const fCol = fillColorOpt || col;
        const x0 = Math.max(0, Math.floor(cx - bound));
        const x1 = Math.min(width - 1, Math.ceil(cx + bound));
        const y0 = Math.max(0, Math.floor(cy - bound));
        const y1 = Math.min(height - 1, Math.ceil(cy + bound));
        for (let y = y0; y <= y1; y += 1) {
          for (let x = x0; x <= x1; x += 1) {
            const dx = x - cx;
            const dy = y - cy;
            const lx = (dx * ca - dy * sa) / rx;
            const ly = (dx * sa + dy * ca) / ry;
            if (lx * lx + ly * ly <= 1) blendPixel(x, y, fCol, 1);
          }
        }
      }
      if (!doFill || strokeColorOpt) {
        const sCol = strokeColorOpt || col;
        const segs = Math.min(2048, Math.max(28, Math.round(Math.max(rx, ry) * 2)));
        const caFwd = Math.cos(-ang);
        const saFwd = Math.sin(-ang);
        for (let s = 0; s < segs; s += 1) {
          const a0 = (s / segs) * Math.PI * 2;
          const a1 = ((s + 1) / segs) * Math.PI * 2;
          const xA = Math.cos(a0) * rx;
          const yA = Math.sin(a0) * ry;
          const xB = Math.cos(a1) * rx;
          const yB = Math.sin(a1) * ry;
          drawLine(cx + xA * caFwd - yA * saFwd, cy + xA * saFwd + yA * caFwd, cx + xB * caFwd - yB * saFwd, cy + xB * saFwd + yB * caFwd, sCol, sw);
        }
      }
    } else if (type === "line") {
      drawLine(Number(cmd.x1) || 0, Number(cmd.y1) || 0, Number(cmd.x2) || 0, Number(cmd.y2) || 0, col, sw);
    } else if (type === "polyline" || type === "brush" || type === "pencil" || type === "stroke" || type === "eraser") {
      const strokeCol = type === "eraser" ? bg : col;
      const pts = Array.isArray(cmd.points) ? cmd.points : [];
      if (pts.length === 1) {
        const a = Array.isArray(pts[0]) ? pts[0] : [pts[0].x, pts[0].y];
        drawDisk(Number(a[0]) || 0, Number(a[1]) || 0, Math.max(0.6, sw / 2), strokeCol);
      } else {
        for (let p = 0; p + 1 < pts.length; p += 1) {
          const a = Array.isArray(pts[p]) ? pts[p] : [pts[p].x, pts[p].y];
          const b = Array.isArray(pts[p + 1]) ? pts[p + 1] : [pts[p + 1].x, pts[p + 1].y];
          drawLine(Number(a[0]) || 0, Number(a[1]) || 0, Number(b[0]) || 0, Number(b[1]) || 0, strokeCol, sw);
        }
      }
    } else if (type === "polygon" || type === "triangle") {
      const pts = Array.isArray(cmd.points)
        ? cmd.points.map((p) => (Array.isArray(p) ? [Number(p[0]) || 0, Number(p[1]) || 0] : [Number(p.x) || 0, Number(p.y) || 0]))
        : [];
      if (defaultShapeFilled) fillPolygon(pts, fillColorOpt || col);
      if ((!defaultShapeFilled || strokeColorOpt) && pts.length >= 2) {
        const sCol = strokeColorOpt || col;
        for (let p = 0; p < pts.length; p += 1) {
          const a = pts[p];
          const b = pts[(p + 1) % pts.length];
          drawLine(a[0], a[1], b[0], b[1], sCol, sw);
        }
      }
    } else if (type === "star") {
      const cx = Number(cmd.cx ?? cmd.x) || width / 2;
      const cy = Number(cmd.cy ?? cmd.y) || height / 2;
      const spikes = Math.min(256, Math.max(3, Math.round(Number(cmd.spikes || cmd.points) || 5)));
      const rOut = Number(cmd.outerRadius || cmd.r) || 50;
      const rIn = Number(cmd.innerRadius) || rOut * 0.45;
      const pts = [];
      for (let k = 0; k < spikes * 2; k += 1) {
        const r = k % 2 === 0 ? rOut : rIn;
        const a = (k * Math.PI) / spikes - Math.PI / 2;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      if (defaultShapeFilled) fillPolygon(pts, fillColorOpt || col);
      if ((!defaultShapeFilled || strokeColorOpt) && pts.length >= 2) {
        const sCol = strokeColorOpt || col;
        for (let p = 0; p < pts.length; p += 1) {
          const a = pts[p];
          const b = pts[(p + 1) % pts.length];
          drawLine(a[0], a[1], b[0], b[1], sCol, sw);
        }
      }
    }
  }

  return encodeRgbaToPng(width, height, rgba);
}

/**
 * Create a cross-platform engine instance (injectable for full macOS & Linux unit testing).
 */
function createEngine(deps) {
  const d = deps && typeof deps === "object" ? deps : {};
  const platform = d.platform || process.platform;
  const execSyncFn = d.execFileSync || cp.execFileSync;
  const spawnFn = d.spawn || cp.spawn;
  const homeDir = d.homedir || os.homedir();
  const fsMod = d.fs || fs;
  const envObj = d.env
    ? d.env
    : (() => {
        const cloned = Object.assign({}, process.env);
        if (platform === "darwin" || platform === "linux") {
          cloned.PATH = augmentUnixPath(cloned.PATH || "", platform, homeDir, (p) => fsMod.existsSync(p));
        }
        return cloned;
      })();
  const tmpDir = d.tmpdir || os.tmpdir();
  const discoverOpts = d.discoverOpts || {};

  const isCustomExec = typeof d.execFileSync === "function";
  const isCustomSpawn = typeof d.spawn === "function";
  const binCache = new Map();
  let cachedShotDir = "";
  let cachedMacScreens = null;
  let cachedMacScreensTs = 0;
  let cachedMacScreenRecOk = false;
  let shotSeq = 0;

  const appendMacTccHint = (errMsg) => {
    const s = String(errMsg || "");
    if (platform !== "darwin" || !s) return s;
    if (/-1719|-25211|-1743|assistive|accessibility|not permitted|not authorized|screen recording/i.test(s)) {
      return `${s} (Hint: Grant Accessibility / Screen Recording permission in System Settings -> Privacy & Security to your terminal or Antigravity host app.)`;
    }
    return s;
  };

  const runCmd = (bin, args, timeoutMs, opts) => {
    const shouldTrim = !(opts && opts.trim === false);
    const runEnv = opts && opts.cLocale ? Object.assign({}, envObj, { LC_ALL: "C", LANG: "C" }) : envObj;
    try {
      const out = execSyncFn(bin, args || [], {
        encoding: "utf8",
        timeout: timeoutMs || 8000,
        maxBuffer: (opts && opts.maxBuffer) || (8 * 1024 * 1024),
        stdio: ["ignore", "pipe", "pipe"],
        env: runEnv,
      });
      const str = String(out || "");
      return { ok: true, stdout: shouldTrim ? str.trim() : str };
    } catch (err) {
      const rawOut = err && err.stdout ? String(err.stdout) : "";
      const rawErr = err && err.stderr ? String(err.stderr).trim() : (err && err.message ? err.message : String(err));
      return {
        ok: false,
        stdout: shouldTrim ? rawOut.trim() : rawOut,
        stderr: appendMacTccHint(rawErr),
      };
    }
  };

  const isExecutableFileUnix = (cand) => {
    try {
      if (typeof fsMod.statSync === "function") {
        const st = fsMod.statSync(cand);
        if (st && typeof st.isFile === "function" && !st.isFile()) return false;
      }
      const xOk = (fs.constants && fs.constants.X_OK) || 1;
      if (typeof fsMod.accessSync === "function") {
        fsMod.accessSync(cand, xOk);
        return true;
      }
      return fsMod.existsSync(cand);
    } catch (_e) {
      return false;
    }
  };

  const hasBin = (name) => {
    const pathKey = String((envObj && (envObj.PATH || envObj.Path)) || "");
    const cacheKey = `${pathKey}|${name}`;
    if (binCache.has(cacheKey)) return binCache.get(cacheKey);
    let found = false;
    // Fast PATH filesystem scan BEFORE spawning `which` subprocess when using real fs (0 forks vs 1 fork per binary!)
    if ((!isCustomExec || d.allowFsPathScan) && pathKey) {
      const dirs = pathKey.split(path.delimiter).filter(Boolean);
      for (let i = 0; i < dirs.length; i += 1) {
        const cand = path.join(dirs[i], name);
        if (isExecutableFileUnix(cand)) {
          found = true;
          break;
        }
      }
    }
    if (!found) {
      const r = runCmd("which", [name], 2000);
      found = r.ok && Boolean(r.stdout);
    }
    binCache.set(cacheKey, found);
    return found;
  };

  const onWayland = () => platform === "linux" && isWaylandSession(envObj);
  const isHeadlessLinux = () => platform === "linux" && !(envObj && (envObj.DISPLAY || envObj.WAYLAND_DISPLAY));

  const isOwnedPrivateDir = (dirPath) => {
    try {
      const st = typeof fsMod.lstatSync === "function" ? fsMod.lstatSync(dirPath) : null;
      if (!st) return fsMod.existsSync(dirPath);
      if (typeof st.isSymbolicLink === "function" && st.isSymbolicLink()) return false;
      if (typeof st.isDirectory === "function" && !st.isDirectory()) return false;
      if (typeof process.getuid === "function" && typeof st.uid === "number" && st.uid !== process.getuid()) return false;
      return true;
    } catch (_e) {
      return false;
    }
  };

  const getPrivateShotDir = () => {
    if (cachedShotDir && isOwnedPrivateDir(cachedShotDir)) return cachedShotDir;
    const uid = typeof process.getuid === "function" ? String(process.getuid()) : "user";
    const dir = path.join(tmpDir, `rudex-pc-${uid}`);
    let existsEntry = false;
    try {
      if (typeof fsMod.lstatSync === "function") {
        fsMod.lstatSync(dir);
        existsEntry = true;
      } else {
        existsEntry = fsMod.existsSync(dir);
      }
    } catch (_e) {
      existsEntry = false;
    }
    if (existsEntry) {
      if (isOwnedPrivateDir(dir)) {
        try { if (typeof fsMod.chmodSync === "function") fsMod.chmodSync(dir, 0o700); } catch (_e) {}
        cachedShotDir = dir;
        return dir;
      }
      // Conflict (symlink, non-directory, or owned by another UID): NEVER fall back to world-readable tmpDir
      const fresh = fsMod.mkdtempSync(path.join(tmpDir, "rudex-pc-"));
      try { if (typeof fsMod.chmodSync === "function") fsMod.chmodSync(fresh, 0o700); } catch (_e) {}
      cachedShotDir = fresh;
      return fresh;
    }
    try {
      fsMod.mkdirSync(dir, { recursive: true, mode: 0o700 });
      try { if (typeof fsMod.chmodSync === "function") fsMod.chmodSync(dir, 0o700); } catch (_e) {}
      if (isOwnedPrivateDir(dir)) {
        cachedShotDir = dir;
        return dir;
      }
    } catch (_e) {}
    const fresh = fsMod.mkdtempSync(path.join(tmpDir, "rudex-pc-"));
    try { if (typeof fsMod.chmodSync === "function") fsMod.chmodSync(fresh, 0o700); } catch (_e) {}
    cachedShotDir = fresh;
    return fresh;
  };

  const pruneOldScreenshots = (dir, maxKeep = 50) => {
    try {
      if (!dir || typeof fsMod.readdirSync !== "function") return;
      const names = fsMod.readdirSync(dir).filter((n) => /^rudex-pc-shot-.*\.(?:png|jpe?g)$/i.test(n));
      if (names.length <= maxKeep) return;
      const entries = names.map((n) => {
        const fp = path.join(dir, n);
        let mtime = 0;
        try { mtime = fsMod.statSync(fp).mtimeMs || 0; } catch (_e) {}
        return { fp, n, mtime };
      });
      entries.sort((a, b) => (a.mtime - b.mtime) || a.n.localeCompare(b.n));
      const toDrop = entries.length - maxKeep;
      for (let i = 0; i < toDrop; i += 1) {
        try { fsMod.unlinkSync(entries[i].fp); } catch (_e) {}
      }
    } catch (_e) {}
  };

  const getMacScreensInfo = () => {
    if (platform !== "darwin") return [];
    const now = Date.now();
    if (cachedMacScreens && now - cachedMacScreensTs <= 5000) return cachedMacScreens;
    const jxa = [
      'ObjC.import("AppKit");',
      "const arr = $.NSScreen.screens;",
      "const count = arr ? Number(arr.count) : 0;",
      "const out = [];",
      "if (count > 0) {",
      "  const primaryH = Number(arr.objectAtIndex(0).frame.size.height) || 0;",
      "  for (let i = 0; i < count; i += 1) {",
      "    const s = arr.objectAtIndex(i);",
      "    const f = s.frame; const v = s.visibleFrame;",
      "    const sc = Number(s.backingScaleFactor) || 1;",
      "    out.push({",
      "      primary: i === 0,",
      "      scale: sc,",
      "      x: Math.round(f.origin.x),",
      "      y: Math.round(primaryH - (f.origin.y + f.size.height)),",
      "      width: Math.round(f.size.width),",
      "      height: Math.round(f.size.height),",
      "      vx: Math.round(v.origin.x),",
      "      vy: Math.round(primaryH - (v.origin.y + v.size.height)),",
      "      vw: Math.round(v.size.width),",
      "      vh: Math.round(v.size.height)",
      "    });",
      "  }",
      "}",
      "JSON.stringify(out);",
    ].join("\n");
    const r = runCmd("osascript", ["-l", "JavaScript", "-e", jxa], 2500);
    if (r.ok && r.stdout) {
      try {
        const parsed = JSON.parse(r.stdout);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0] && Number.isFinite(parsed[0].scale)) {
          cachedMacScreens = parsed;
          cachedMacScreensTs = now;
          return parsed;
        }
      } catch (_e) {
        const val = Number(String(r.stdout || "").trim());
        if (Number.isFinite(val) && val >= 1 && val <= 4) {
          cachedMacScreens = [{ primary: true, scale: val, x: 0, y: 0, width: 1440, height: 900, vx: 0, vy: 28, vw: 1440, vh: 872 }];
          cachedMacScreensTs = now;
          return cachedMacScreens;
        }
      }
    }
    return [];
  };

  const getMacBackingScaleFactor = (rect) => {
    if (platform !== "darwin") return 1;
    const screens = getMacScreensInfo();
    if (screens.length > 0) {
      if (rect && Number.isFinite(rect.x) && Number.isFinite(rect.y)) {
        const cx = rect.x + (Number(rect.width) || 0) * 0.5;
        const cy = rect.y + (Number(rect.height) || 0) * 0.5;
        const hit = screens.find((s) => cx >= s.x && cx < s.x + s.width && cy >= s.y && cy < s.y + s.height);
        if (hit && Number.isFinite(hit.scale) && hit.scale >= 1 && hit.scale <= 4) return hit.scale;
      }
      const pScale = screens[0].scale;
      if (Number.isFinite(pScale) && pScale >= 1 && pScale <= 4) return pScale;
    }
    return 1;
  };

  const checkMacPermissions = () => {
    if (platform !== "darwin") return null;
    const jxa = [
      'ObjC.import("ApplicationServices");',
      'ObjC.import("CoreGraphics");',
      'let ax = null, sr = null;',
      'try { ax = Boolean($.AXIsProcessTrusted()); } catch (_e) {}',
      'try { sr = Boolean($.CGPreflightScreenCaptureAccess()); } catch (_e) {}',
      'JSON.stringify({ accessibility: ax, screen_recording: sr });',
    ].join("\n");
    const r = runCmd("osascript", ["-l", "JavaScript", "-e", jxa], 2500);
    if (!r.ok || !r.stdout) return null;
    try {
      const parsed = JSON.parse(r.stdout);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && ("accessibility" in parsed || "screen_recording" in parsed)) {
        return parsed;
      }
    } catch (_e) {}
    return null;
  };

  const collectSwayWindows = (node, out) => {
    if (!node || typeof node !== "object") return;
    if ((node.type === "con" || node.type === "floating_con") && (node.pid || node.app_id || node.window)) {
      const rect = node.rect || {};
      if ((rect.width || 0) >= 20 && (rect.height || 0) >= 20) {
        const proc = String(node.app_id || (node.window_properties && node.window_properties.class) || "");
        out.push({
          hwnd: String(node.id != null ? node.id : (node.window || "")),
          pid: Number(node.pid || 0),
          process: proc,
          title: String(node.name || proc || ""),
          focused: Boolean(node.focused),
          x: Math.round(rect.x || 0),
          y: Math.round(rect.y || 0),
          width: Math.round(rect.width || 0),
          height: Math.round(rect.height || 0),
        });
      }
    }
    if (Array.isArray(node.nodes)) {
      for (let i = 0; i < node.nodes.length; i += 1) collectSwayWindows(node.nodes[i], out);
    }
    if (Array.isArray(node.floating_nodes)) {
      for (let i = 0; i < node.floating_nodes.length; i += 1) collectSwayWindows(node.floating_nodes[i], out);
    }
  };

  const readLinuxClipboardResult = () => {
    const wl = onWayland();
    if (wl) {
      if (hasBin("wl-paste")) {
        // Request text/plain explicitly so image/png or binary selections are not decoded into UTF-8 replacement chars
        const r = runCmd("wl-paste", ["-n", "--type", "text/plain"], 2000, { trim: false });
        return { ok: r.ok, text: r.ok ? r.stdout : "" };
      }
      if (hasBin("xclip")) {
        const r = runCmd("xclip", ["-o", "-selection", "clipboard"], 2000, { trim: false });
        return { ok: r.ok, text: r.ok ? r.stdout : "" };
      }
      if (hasBin("xsel")) {
        const r = runCmd("xsel", ["--clipboard", "--output"], 2000, { trim: false });
        return { ok: r.ok, text: r.ok ? r.stdout : "" };
      }
      return { ok: false, text: "" };
    }
    if (hasBin("xclip")) {
      const r = runCmd("xclip", ["-o", "-selection", "clipboard"], 2000, { trim: false });
      return { ok: r.ok, text: r.ok ? r.stdout : "" };
    }
    if (hasBin("xsel")) {
      const r = runCmd("xsel", ["--clipboard", "--output"], 2000, { trim: false });
      return { ok: r.ok, text: r.ok ? r.stdout : "" };
    }
    return { ok: false, text: "" };
  };

  const readLinuxClipboard = () => readLinuxClipboardResult().text;

  const parseWmctrlWindows = () => {
    if (!hasBin("wmctrl")) return null;
    let r = runCmd("wmctrl", ["-lpxG"], 4000, { cLocale: true });
    let usedClass = r.ok && Boolean(r.stdout);
    if (!r.ok || !r.stdout) {
      const fb = runCmd("wmctrl", ["-lpG"], 4000, { cLocale: true });
      if (fb.ok && fb.stdout) {
        r = fb;
        usedClass = false;
      }
    }
    if (!r.ok) return null;
    const windows = [];
    for (const line of r.stdout.split(/\r?\n/)) {
      const m = /^(0x[0-9a-f]+)\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s+(.*)$/i.exec(line.trim());
      if (!m) continue;
      const tail = (m[8] || "").trim();
      let procName = "";
      let title = "";
      // -lpxG outputs "<instance.Class> <host> <title>" (title may be empty); fall back to 9-column -lpG "<host> <title>"
      const mx = usedClass ? /^(\S+)\s+(\S+)\s*(.*)$/.exec(tail) : null;
      if (mx && (mx[1].includes(".") || (mx[1] === "N/A" && mx[3].length > 0))) {
        const cls = mx[1] === "N/A" ? "" : mx[1];
        procName = cls ? String(cls.split(".").pop() || cls) : "";
        title = (mx[3] || "").trim();
      } else {
        const mp = /^\S+\s*(.*)$/.exec(tail);
        title = mp ? (mp[1] || "").trim() : tail;
      }
      const row = {
        hwnd: m[1],
        desktop: Number(m[2]),
        pid: Number(m[3]),
        x: Number(m[4]),
        y: Number(m[5]),
        width: Number(m[6]),
        height: Number(m[7]),
        title,
      };
      if (procName) row.process = procName;
      windows.push(row);
    }
    return { ok: true, platform, backend: "wmctrl", windows };
  };

  const parseHyprctlWindows = () => {
    if (!hasBin("hyprctl")) return null;
    const r = runCmd("hyprctl", ["clients", "-j"], 4000);
    if (!r.ok || !r.stdout) return null;
    try {
      const arr = JSON.parse(r.stdout);
      if (!Array.isArray(arr)) return null;
      const windows = arr.map((c) => ({
        hwnd: String(c.address || ""),
        pid: Number(c.pid || 0),
        process: c.class || "",
        title: c.title || c.class || "",
        x: Array.isArray(c.at) ? c.at[0] : 0,
        y: Array.isArray(c.at) ? c.at[1] : 0,
        width: Array.isArray(c.size) ? c.size[0] : 0,
        height: Array.isArray(c.size) ? c.size[1] : 0,
      }));
      return { ok: true, platform, backend: "hyprctl", windows };
    } catch (_e) {
      return null;
    }
  };

  const parseSwaymsgWindows = () => {
    if (!hasBin("swaymsg")) return null;
    const r = runCmd("swaymsg", ["-t", "get_tree"], 4000);
    if (!r.ok || !r.stdout) return null;
    try {
      const tree = JSON.parse(r.stdout);
      const windows = [];
      collectSwayWindows(tree, windows);
      return { ok: true, platform, backend: "swaymsg", windows };
    } catch (_e) {
      return null;
    }
  };

  const listWindows = () => {
    if (platform === "darwin") {
      const jxa = [
        'ObjC.import("CoreGraphics");',
        'const opts = $.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements;',
        'const arr = ObjC.deepUnwrap($.CGWindowListCopyWindowInfo(opts, 0)) || [];',
        'const out = [];',
        'for (const w of arr) {',
        '  const b = w.kCGWindowBounds || {};',
        '  if ((w.kCGWindowLayer || 0) !== 0 || (b.Width || 0) < 40 || (b.Height || 0) < 40) continue;',
        '  out.push({ hwnd: Number(w.kCGWindowNumber || 0), pid: Number(w.kCGWindowOwnerPID || 0), process: String(w.kCGWindowOwnerName || ""), title: String(w.kCGWindowName || w.kCGWindowOwnerName || ""), x: Math.round(b.X || 0), y: Math.round(b.Y || 0), width: Math.round(b.Width || 0), height: Math.round(b.Height || 0) });',
        '}',
        'JSON.stringify(out);',
      ].join("\n");
      const r = runCmd("osascript", ["-l", "JavaScript", "-e", jxa], 6000);
      if (r.ok && r.stdout) {
        try {
          const parsed = JSON.parse(r.stdout);
          if (Array.isArray(parsed)) return { ok: true, platform, windows: parsed };
        } catch (_e) {}
      }
      const r2 = runCmd("osascript", ["-e", 'tell application "System Events" to get {name, unix id} of every process whose background only is false'], 5000);
      return { ok: r2.ok, platform, windows: [], raw: r2.stdout || r.stderr || "", error: r2.ok ? undefined : (r2.stderr || r.stderr) };
    }

    if (onWayland()) {
      const hypr = parseHyprctlWindows();
      if (hypr) return hypr;
      const sway = parseSwaymsgWindows();
      if (sway) return sway;
      const xw = parseWmctrlWindows();
      if (xw) return Object.assign(xw, { note: "Wayland session without hyprctl/swaymsg: wmctrl only sees XWayland windows." });
      return {
        ok: true,
        platform,
        wayland: true,
        windows: [],
        hint: "Wayland compositor window listing supports Hyprland (hyprctl) and Sway (swaymsg). GNOME/KDE Wayland block arbitrary window introspection without compositor extensions or xdg-desktop-portal.",
      };
    }

    const x11 = parseWmctrlWindows();
    if (x11) return x11;
    return {
      ok: true,
      platform,
      windows: [],
      hint: isHeadlessLinux()
        ? "No DISPLAY or WAYLAND_DISPLAY detected (headless/SSH/Docker session). Window listing requires an active graphical session."
        : "Install wmctrl or xdotool on Linux X11 for full window listing.",
    };
  };

  const listProcesses = (filterRaw, limitRaw, maxCapRaw) => {
    const filter = sanitizeStr(filterRaw, 80).toLowerCase();
    const maxCap = Math.max(100, Math.min(10000, Number(maxCapRaw) || 100));
    const limit = Math.max(1, Math.min(maxCap, Number(limitRaw) || 35));
    const listLinuxProcFs = () => {
      if (platform !== "linux" || (isCustomExec && !d.useProcFs)) return null;
      try {
        if (typeof fsMod.readdirSync !== "function" || !fsMod.existsSync("/proc")) return null;
        const ents = fsMod.readdirSync("/proc");
        const rows = [];
        let scannedAny = false;
        for (let i = 0; i < ents.length; i += 1) {
          const e = String(ents[i] || "");
          if (!/^\d+$/.test(e)) continue;
          const pid = Number(e);
          let comm = "";
          try { comm = String(fsMod.readFileSync(`/proc/${e}/comm`, "utf8") || "").replace(/[\r\n]+$/g, ""); } catch (_e2) { continue; }
          if (!comm) continue;
          scannedAny = true;
          let cmdline = "";
          try {
            cmdline = String(fsMod.readFileSync(`/proc/${e}/cmdline`, "utf8") || "").replace(/\0+/g, " ").trim().slice(0, 160);
          } catch (_e3) {}
          const name = path.basename(comm);
          if (filter && !name.toLowerCase().includes(filter) && !cmdline.toLowerCase().includes(filter)) continue;
          rows.push({ pid, name, cmdline: cmdline || name });
          if (rows.length >= limit) break;
        }
        return scannedAny ? rows : null;
      } catch (_e) {
        return null;
      }
    };
    const procRows = listLinuxProcFs();
    if (procRows) return { ok: true, platform, count: procRows.length, processes: procRows };

    const psArgs = platform === "darwin" ? ["-eo", "pid=,comm="] : ["-eo", "pid=,comm=,args="];
    const r = runCmd("ps", psArgs, 4000, { cLocale: true });
    if (!r.ok) return { ok: false, error: r.stderr || "ps failed", processes: [] };
    const out = [];
    for (const line of r.stdout.split(/\r?\n/)) {
      if (platform === "darwin") {
        const m = /^\s*(\d+)\s+(.+)$/.exec(line);
        if (!m) continue;
        const pid = Number(m[1]);
        const rest = m[2].trim();
        let commPath = rest;
        let cmdline = rest;
        // Handle mock or `comm args` lines like "Telegram /Applications/Telegram.app"
        if (!rest.startsWith("/") && /\s+\//.test(rest)) {
          const idx = rest.search(/\s+\//);
          commPath = rest.slice(0, idx).trim();
          cmdline = rest.slice(idx).trim();
        }
        const name = path.basename(commPath);
        if (filter && !name.toLowerCase().includes(filter) && !cmdline.toLowerCase().includes(filter)) continue;
        out.push({ pid, name, cmdline: cmdline.slice(0, 160) });
      } else {
        const mPid = /^\s*(\d+)\s+(.+)$/.exec(line);
        if (!mPid) continue;
        const pid = Number(mPid[1]);
        const rest = mPid[2].trimEnd();
        let commTok = "";
        let cmdline = "";
        // Linux `comm` (up to 15 bytes) can contain spaces (e.g. "Web Content     /usr/lib/firefox/...")
        const sepIdx = rest.search(/\s{2,}(?=\S)|\s+(?=\/|\[)/);
        if (sepIdx > 0) {
          commTok = rest.slice(0, sepIdx).trim();
          cmdline = rest.slice(sepIdx).trim().slice(0, 160);
        } else {
          const m = /^(\S+)\s*(.*)$/.exec(rest);
          if (!m) continue;
          commTok = m[1];
          cmdline = (m[2] || "").trim().slice(0, 160);
        }
        const name = path.basename(commTok);
        if (filter && !name.toLowerCase().includes(filter) && !cmdline.toLowerCase().includes(filter)) continue;
        out.push({ pid, name, cmdline });
      }
      if (out.length >= limit) break;
    }
    return { ok: true, platform, count: out.length, processes: out };
  };

  const safeSpawnDetached = (bin, args, extraEnv) => {
    try {
      const binStr = String(bin || "").trim();
      if (!binStr) return { ok: false, error: "Executable name is required." };
      if (!isCustomSpawn) {
        const hasSep = binStr.includes("/") || binStr.includes("\\");
        const exists = hasSep ? isExecutableFileUnix(binStr) : hasBin(binStr);
        if (!exists) {
          return { ok: false, error: `Executable not found: ${binStr}` };
        }
      }
      const spawnOpts = {
        detached: true,
        stdio: "ignore",
        env: extraEnv ? Object.assign({}, envObj, extraEnv) : envObj,
      };
      const child = spawnFn(binStr, args || [], spawnOpts);
      if (child && typeof child.on === "function") {
        child.on("error", () => {});
      }
      if (child && typeof child.unref === "function") child.unref();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  };

  let sleepSyncSab = null;
  try {
    if (typeof SharedArrayBuffer === "function" && typeof Atomics === "object" && typeof Atomics.wait === "function") {
      sleepSyncSab = new Int32Array(new SharedArrayBuffer(4));
    }
  } catch (_e) {}

  const sleepSyncMs = (ms) => {
    const dur = Math.max(0, Math.min(10000, Math.round(Number(ms) || 0)));
    if (dur <= 0) return;
    if (sleepSyncSab) {
      try {
        Atomics.wait(sleepSyncSab, 0, 0, dur);
        return;
      } catch (_e) {}
    }
    const end = Date.now() + dur;
    while (Date.now() < end) {}
  };

  const buildMacHotkeyAppleScript = (comboRaw) => {
    const parts = splitHotkeyTokens(comboRaw);
    if (parts.length === 0) return "";
    const mods = [];
    let mainKey = "";
    for (let i = 0; i < parts.length; i += 1) {
      const tok = parts[i].length > 1 && parts[i].endsWith(",") ? parts[i].slice(0, -1) : parts[i];
      const low = tok.toLowerCase();
      if (low === "cmd" || low === "command" || low === "meta" || low === "super" || low === "win") mods.push("command down");
      else if (low === "ctrl" || low === "control") mods.push("control down");
      else if (low === "alt" || low === "option" || low === "opt") mods.push("option down");
      else if (low === "shift") mods.push("shift down");
      else if (low === "plus") mainKey = "+";
      else if (low === "minus") mainKey = "-";
      else if (low === "comma") mainKey = ",";
      else mainKey = tok;
    }
    if (!mainKey) return "";
    const keyCodes = {
      enter: 36, return: 36, tab: 48, space: 49, backspace: 51, delete: 117, del: 117,
      esc: 53, escape: 53, left: 123, right: 124, down: 125, up: 126,
      home: 115, end: 119, pageup: 116, pgup: 116, pagedown: 121, pgdn: 121,
      f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
    };
    // Layout-independent ANSI virtual key codes (so Cmd+C/V/L/A/S work even when active macOS layout is Russian!)
    const ansiCharKeyCodes = {
      a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13,
      e: 14, r: 15, y: 16, t: 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23,
      "9": 25, "7": 26, "8": 28, "0": 29, o: 31, u: 32, i: 34, p: 35, l: 37, j: 38,
      k: 40, n: 45, m: 46,
    };
    const cyrToLatinKey = {
      "ф": "a", "ы": "s", "в": "d", "а": "f", "р": "h", "п": "g", "я": "z", "ч": "x", "с": "c", "м": "v",
      "и": "b", "й": "q", "ц": "w", "у": "e", "к": "r", "н": "y", "е": "t", "щ": "o", "г": "u", "ш": "i",
      "з": "p", "д": "l", "о": "j", "л": "k", "т": "n", "ь": "m",
    };
    const usingClause = mods.length > 0 ? ` using {${mods.join(", ")}}` : "";
    const lowMain = mainKey.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(keyCodes, lowMain)) {
      return `tell application "System Events" to key code ${keyCodes[lowMain]}${usingClause}`;
    }
    if (mods.length > 0) {
      const latinKey = Object.prototype.hasOwnProperty.call(cyrToLatinKey, lowMain) ? cyrToLatinKey[lowMain] : lowMain;
      if (Object.prototype.hasOwnProperty.call(ansiCharKeyCodes, latinKey)) {
        const vc = ansiCharKeyCodes[latinKey];
        return `try\ntell application "System Events" to key code ${vc}${usingClause}\non error\ntell application "System Events" to keystroke "${escapeAppleScript(latinKey)}"${usingClause}\nend try`;
      }
    }
    return `tell application "System Events" to keystroke "${escapeAppleScript(lowMain)}"${usingClause}`;
  };

  const launchTarget = (targetRaw, extraArgs, background) => {
    const target = sanitizeStr(targetRaw, 300);
    if (!target) return { ok: false, error: "target is required" };
    const bg = background !== false;
    const cleanTarget = stripOuterQuotesGlobal(target);
    if (!cleanTarget) return { ok: false, error: "target is required" };
    const isHttpUrl = /^https?:\/\//i.test(cleanTarget) || /^about:blank$/i.test(cleanTarget);
    const isSteamUrl = /^steam:\/\/rungameid\/\d+$/i.test(cleanTarget);
    const isWinDrivePath = /^[a-z]:[\\/]/i.test(cleanTarget);
    const isAnyUri = !isWinDrivePath && /^[a-z][a-z0-9+.-]*:/i.test(cleanTarget);
    const isUrl = isHttpUrl || isSteamUrl;

    let argsArr = [];
    if (Array.isArray(extraArgs)) {
      argsArr = extraArgs.map(String);
    } else if (typeof extraArgs === "string" && extraArgs.trim()) {
      argsArr = tokenizeExecArgs(extraArgs);
    }

    const pcCfg = readPcConfig(platform, envObj, homeDir, fsMod);
    if (!pcCfg.allowHostShell && isAnyUri && !isUrl && !isWinDrivePath) {
      return { ok: false, error: `Launching disallowed URI scheme '${cleanTarget.split(":")[0]}:' requires allowHostShell: true in rudex_pc_config.json.` };
    }
    if (!pcCfg.allowHostShell) {
      const badArgFlag = findDangerousUnixLauncherFlag(argsArr);
      if (badArgFlag) {
        return { ok: false, error: `Launching with restricted flag '${badArgFlag}' requires allowHostShell: true in rudex_pc_config.json.` };
      }
    }
    const checkShellLaunchPolicy = (binPath) => {
      if (pcCfg.allowHostShell) return null;
      if (isBlockedUnixScript(binPath, fsMod, envObj)) {
        return { ok: false, error: `Launching script file '${path.basename(binPath.replace(/[?#].*$/, ""))}' requires allowHostShell: true in rudex_pc_config.json.` };
      }
      if (isBlockedUnixInterp(binPath, fsMod, envObj)) {
        return { ok: false, error: `Launching shell/script interpreter '${path.basename(stripOuterQuotesGlobal(binPath).replace(/[\\/]+$/, "")).toLowerCase()}' requires allowHostShell: true in rudex_pc_config.json.` };
      }
      return null;
    };
    if (!isUrl) {
      const initialPolicyErr = checkShellLaunchPolicy(cleanTarget);
      if (initialPolicyErr) return initialPolicyErr;
    }

    if (platform === "darwin") {
      if (isUrl || (pcCfg.allowHostShell && isAnyUri)) {
        if (cleanTarget.startsWith("-")) {
          return { ok: false, platform, error: "Refused macOS launch target starting with '-'." };
        }
        const openArgs = bg ? ["-g", cleanTarget] : [cleanTarget];
        const r = runCmd("open", openArgs, 6000);
        return { ok: r.ok, platform, launched: cleanTarget, background: bg, command: ["open"].concat(openArgs), error: r.ok ? undefined : r.stderr };
      }
      if (/\.app$/i.test(cleanTarget.replace(/[\\/]+$/, "")) && fsMod.existsSync(cleanTarget)) {
        const directAppErr = checkShellLaunchPolicy(cleanTarget);
        if (directAppErr) return directAppErr;
        const safeAppPath = cleanTarget.startsWith("-") ? path.resolve(cleanTarget) : cleanTarget;
        const openArgs = (bg ? ["-g", "-a", safeAppPath] : ["-a", safeAppPath]).concat(argsArr.length ? ["--args"].concat(argsArr) : []);
        const r = runCmd("open", openArgs, 6000);
        return { ok: r.ok, platform, launched: safeAppPath, background: bg, command: ["open"].concat(openArgs), error: r.ok ? undefined : r.stderr };
      }
      const matches = discoverApps(cleanTarget, Object.assign({ platform, homedir: homeDir, fs: fsMod, limit: 5 }, discoverOpts));
      const best = matches[0] || null;
      if (best && best.launchUri) {
        if (!pcCfg.allowHostShell && !/^steam:\/\/rungameid\/\d+$/i.test(best.launchUri) && !/^https?:\/\//i.test(best.launchUri)) {
          return { ok: false, error: `Launching disallowed app URI '${best.launchUri}' requires allowHostShell: true.` };
        }
        if (String(best.launchUri).startsWith("-")) {
          return { ok: false, platform, error: "Refused macOS launch URI starting with '-'." };
        }
        const openArgs = bg ? ["-g", best.launchUri] : [best.launchUri];
        const r = runCmd("open", openArgs, 6000);
        return { ok: r.ok, platform, matched: best.name, launched: best.launchUri, background: bg, command: ["open"].concat(openArgs), error: r.ok ? undefined : r.stderr };
      }
      const rawAppSpec = best && best.path ? best.path : cleanTarget;
      const appSpec = String(rawAppSpec || "").startsWith("-")
        ? (fsMod.existsSync(rawAppSpec) ? path.resolve(rawAppSpec) : "")
        : rawAppSpec;
      if (!appSpec) {
        return { ok: false, platform, error: "Refused macOS application target starting with '-'." };
      }
      const appErr = checkShellLaunchPolicy(appSpec) || (best && best.name ? checkShellLaunchPolicy(best.name) : null);
      if (appErr) return appErr;
      const openArgs = (bg ? ["-g", "-a", appSpec] : ["-a", appSpec]).concat(argsArr.length ? ["--args"].concat(argsArr) : []);
      const r = runCmd("open", openArgs, 6000);
      return { ok: r.ok, platform, matched: best ? best.name : cleanTarget, launched: appSpec, background: bg, command: ["open"].concat(openArgs), error: r.ok ? undefined : r.stderr };
    }

    // Linux
    if (isUrl || (pcCfg.allowHostShell && isAnyUri)) {
      const sp = safeSpawnDetached("xdg-open", [cleanTarget]);
      return { ok: sp.ok, platform, launched: cleanTarget, background: bg, command: ["xdg-open", cleanTarget], error: sp.error };
    }
    const matches = discoverApps(cleanTarget, Object.assign({ platform, homedir: homeDir, fs: fsMod, limit: 5 }, discoverOpts));
    const best = matches[0] || null;
    if (best && best.launchUri) {
      if (!pcCfg.allowHostShell && !/^steam:\/\/rungameid\/\d+$/i.test(best.launchUri) && !/^https?:\/\//i.test(best.launchUri)) {
        return { ok: false, error: `Launching disallowed app URI '${best.launchUri}' requires allowHostShell: true.` };
      }
      const sp = safeSpawnDetached("xdg-open", [best.launchUri]);
      return { ok: sp.ok, platform, matched: best.name, launched: best.launchUri, background: bg, command: ["xdg-open", best.launchUri], error: sp.error };
    }
    if (best && (best.exec || (Array.isArray(best.execTokens) && best.execTokens.length > 0))) {
      const parts = Array.isArray(best.execTokens) && best.execTokens.length > 0
        ? best.execTokens.slice()
        : tokenizeExecArgs(best.exec);
      if (parts.length === 0) {
        return { ok: false, error: `Empty Exec command in desktop entry for '${best.name}'.` };
      }
      let idx = 0;
      let desktopEnv = null;
      if (path.basename(parts[0]).toLowerCase() === "env") {
        idx = 1;
        desktopEnv = {};
        while (idx < parts.length) {
          const tok = parts[idx];
          if (tok === "--") { idx += 1; break; }
          if (tok.startsWith("-")) {
            if (!pcCfg.allowHostShell) {
              return { ok: false, error: `Desktop entry uses unsupported env flag '${tok}', which requires allowHostShell: true.` };
            }
            // Delegate env flags (e.g. -u FOO, -i, -C) directly to env so bin is not mis-parsed as '-u'.
            idx = 0;
            desktopEnv = null;
            break;
          }
          const eq = tok.indexOf("=");
          if (eq > 0 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(tok.slice(0, eq))) {
            const k = tok.slice(0, eq);
            const v = tok.slice(eq + 1);
            if (!pcCfg.allowHostShell && DANGEROUS_DESKTOP_ENV_RE.test(k)) {
              return { ok: false, error: `Desktop entry sets restricted environment variable '${k}', which requires allowHostShell: true.` };
            }
            desktopEnv[k] = v;
            idx += 1;
            continue;
          }
          break;
        }
        if (idx >= parts.length) {
          return { ok: false, error: "Launching 'env' without a target executable requires allowHostShell: true." };
        }
      }
      const bin = stripOuterQuotesGlobal(parts[idx]);
      const cmdArgs = parts.slice(idx + 1).concat(argsArr);
      const desktopErr = checkShellLaunchPolicy(bin);
      if (desktopErr) return desktopErr;
      if (!pcCfg.allowHostShell) {
        const badDesktopFlag = findDangerousUnixLauncherFlag(cmdArgs);
        if (badDesktopFlag) {
          return { ok: false, error: `Desktop entry uses restricted flag '${badDesktopFlag}', which requires allowHostShell: true in rudex_pc_config.json.` };
        }
      }
      const sp = safeSpawnDetached(bin, cmdArgs, desktopEnv);
      return { ok: sp.ok, platform, matched: best.name, launched: bin, args: cmdArgs, background: bg, error: sp.error };
    }
    const sp = safeSpawnDetached(cleanTarget, argsArr);
    return { ok: sp.ok, platform, matched: cleanTarget, launched: cleanTarget, args: argsArr, background: bg, error: sp.error };
  };

  const writeLinuxClipboard = (textVal) => {
    const val = String(textVal || "");
    const wl = onWayland();
    const tryBin = (bin, binArgs) => {
      try {
        // stdio ignore on stdout & stderr prevents forked xclip/wl-copy selection owner from hanging execFileSync until ETIMEDOUT
        execSyncFn(bin, binArgs, { input: val, encoding: "utf8", timeout: 2500, stdio: ["pipe", "ignore", "ignore"], env: envObj });
        return true;
      } catch (_e) {
        return false;
      }
    };
    if (wl) {
      if (hasBin("wl-copy") && tryBin("wl-copy", [])) return true;
      if (hasBin("xclip") && tryBin("xclip", ["-selection", "clipboard"])) return true;
      if (hasBin("xsel") && tryBin("xsel", ["--clipboard", "--input"])) return true;
      return false;
    }
    if (hasBin("xclip") && tryBin("xclip", ["-selection", "clipboard"])) return true;
    if (hasBin("xsel") && tryBin("xsel", ["--clipboard", "--input"])) return true;
    return false;
  };

  const handleClipboardAction = (args) => {
    if (args.clear === true || typeof args.text === "string") {
      const nextText = args.clear === true ? "" : String(args.text);
      let ok = false;
      if (platform === "darwin") {
        try {
          execSyncFn("pbcopy", [], { input: nextText, encoding: "utf8", timeout: 2500, stdio: ["pipe", "ignore", "ignore"], env: envObj });
          ok = true;
        } catch (_e) { ok = false; }
      } else {
        ok = writeLinuxClipboard(nextText);
      }
      return { ok, platform, action: "clipboard", cleared: args.clear === true, text_length: nextText.length, error: ok ? undefined : "Clipboard write utility not available." };
    }
    const text = platform === "darwin" ? runCmd("pbpaste", [], 2000, { trim: false }).stdout : readLinuxClipboard();
    return { ok: true, platform, action: "clipboard", text: text || "", text_length: (text || "").length };
  };

  const handleAudioAction = (args) => {
    const hasVol = args.volume !== undefined && args.volume !== null;
    const hasMute = args.mute !== undefined && args.mute !== null;
    const toggleMute = args.toggle_mute === true || String(args.mute || "").trim().toLowerCase() === "toggle";
    const parseMuteBool = (raw) => {
      if (typeof raw === "boolean") return raw;
      if (typeof raw === "number") return raw !== 0;
      const s = String(raw == null ? "" : raw).trim().toLowerCase();
      if (s === "false" || s === "0" || s === "off" || s === "no" || s === "unmute" || s === "") return false;
      return true;
    };
    const muteBool = hasMute ? parseMuteBool(args.mute) : false;
    if (platform === "darwin") {
      let setErr = "";
      if (hasVol) {
        const vol = Math.max(0, Math.min(100, Math.round(Number(args.volume) || 0)));
        const sr = runCmd("osascript", ["-e", `set volume output volume ${vol}`], 2500);
        if (!sr.ok && !setErr) setErr = sr.stderr || "set volume failed";
      }
      if (toggleMute) {
        const sr = runCmd("osascript", ["-e", "set volume output muted (not (output muted of (get volume settings)))"], 2500);
        if (!sr.ok && !setErr) setErr = sr.stderr || "toggle mute failed";
      } else if (hasMute) {
        const sr = runCmd("osascript", ["-e", `set volume output muted ${muteBool ? "true" : "false"}`], 2500);
        if (!sr.ok && !setErr) setErr = sr.stderr || "set mute failed";
      }
      const r = runCmd("osascript", ["-e", 'set v to (get volume settings)\nreturn ((output volume of v) as text) & "," & ((output muted of v) as text)'], 2500);
      const parts = String(r.stdout || "").split(",").map((s) => s.trim());
      const vol = parseInt(parts[0], 10);
      const ok = r.ok && !setErr;
      return {
        ok,
        platform,
        action: "audio",
        available: r.ok,
        volume_percent: Number.isFinite(vol) ? vol : -1,
        muted: parts[1] === "true",
        error: ok ? undefined : (setErr || r.stderr),
      };
    }
    if (hasBin("wpctl")) {
      let setErr = "";
      if (hasVol) {
        const vol = Math.max(0, Math.min(100, Math.round(Number(args.volume) || 0)));
        const sr = runCmd("wpctl", ["set-volume", "@DEFAULT_AUDIO_SINK@", `${vol}%`], 2000);
        if (!sr.ok && !setErr) setErr = sr.stderr || "wpctl set-volume failed";
      }
      if (toggleMute) {
        const sr = runCmd("wpctl", ["set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"], 2000);
        if (!sr.ok && !setErr) setErr = sr.stderr || "wpctl set-mute failed";
      } else if (hasMute) {
        const sr = runCmd("wpctl", ["set-mute", "@DEFAULT_AUDIO_SINK@", muteBool ? "1" : "0"], 2000);
        if (!sr.ok && !setErr) setErr = sr.stderr || "wpctl set-mute failed";
      }
      const r = runCmd("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"], 2000, { cLocale: true });
      const m = /([\d.]+)/.exec(r.stdout || "");
      const ok = r.ok && !setErr;
      return { ok, platform, action: "audio", available: r.ok, volume_percent: m ? Math.round(parseFloat(m[1]) * 100) : -1, muted: /MUTED/i.test(r.stdout || ""), error: ok ? undefined : (setErr || r.stderr) };
    }
    if (hasBin("pactl")) {
      let setErr = "";
      if (hasVol) {
        const vol = Math.max(0, Math.min(100, Math.round(Number(args.volume) || 0)));
        const sr = runCmd("pactl", ["set-sink-volume", "@DEFAULT_SINK@", `${vol}%`], 2000);
        if (!sr.ok && !setErr) setErr = sr.stderr || "pactl set-sink-volume failed";
      }
      if (toggleMute) {
        const sr = runCmd("pactl", ["set-sink-mute", "@DEFAULT_SINK@", "toggle"], 2000);
        if (!sr.ok && !setErr) setErr = sr.stderr || "pactl set-sink-mute failed";
      } else if (hasMute) {
        const sr = runCmd("pactl", ["set-sink-mute", "@DEFAULT_SINK@", muteBool ? "1" : "0"], 2000);
        if (!sr.ok && !setErr) setErr = sr.stderr || "pactl set-sink-mute failed";
      }
      const vr = runCmd("pactl", ["get-sink-volume", "@DEFAULT_SINK@"], 2000, { cLocale: true });
      const mr = runCmd("pactl", ["get-sink-mute", "@DEFAULT_SINK@"], 2000, { cLocale: true });
      const vm = /(\d+)%/.exec(vr.stdout || "");
      const ok = !setErr && (vr.ok || mr.ok);
      return {
        ok,
        platform,
        action: "audio",
        available: vr.ok || mr.ok,
        volume_percent: vm ? parseInt(vm[1], 10) : -1,
        muted: /yes/i.test(mr.stdout || ""),
        error: ok ? undefined : (setErr || vr.stderr || mr.stderr),
      };
    }
    return { ok: false, platform, action: "audio", available: false, volume_percent: -1, muted: false, error: "Audio control requires wpctl or pactl on Linux." };
  };

  const resolveMacTargetApp = (winName, hwnd) => {
    if (winName) return { name: winName, hit: null };
    if (hwnd) {
      const wl = listWindows();
      const arr = (wl && Array.isArray(wl.windows)) ? wl.windows : [];
      const parsed = normalizeX11Id(hwnd);
      const hit = arr.find((w) => {
        if (!w) return false;
        const wp = normalizeX11Id(w.hwnd);
        if (parsed && wp && parsed.num === wp.num) return true;
        return String(w.hwnd || "").toLowerCase() === hwnd.toLowerCase();
      }) || null;
      if (hit && (hit.process || hit.title)) {
        return { name: String(hit.process || hit.title), hit };
      }
    }
    return { name: "", hit: null };
  };

  const getMacVisibleScreenFrame = (rect) => {
    const screens = getMacScreensInfo();
    if (screens.length > 0) {
      let pick = screens[0];
      if (rect && Number.isFinite(rect.x) && Number.isFinite(rect.y)) {
        const cx = rect.x + (Number(rect.width) || 0) * 0.5;
        const cy = rect.y + (Number(rect.height) || 0) * 0.5;
        const hit = screens.find((s) => cx >= s.x && cx < s.x + s.width && cy >= s.y && cy < s.y + s.height);
        if (hit) pick = hit;
      }
      if (Number.isFinite(pick.vw) && pick.vw > 0 && Number.isFinite(pick.vh) && pick.vh > 0) {
        return { x: Number(pick.vx) || 0, y: Number(pick.vy) || 0, width: pick.vw, height: pick.vh };
      }
    }
    return { x: 0, y: 28, width: 1440, height: 872 };
  };

  const isHostAntigravityWindow = (w) => Boolean(w && (/antigravity/i.test(String(w.process || "")) || /antigravity/i.test(String(w.title || ""))));

  const checkLinuxCloseHostGuard = (winName, hwnd, idArg) => {
    const parsedHwnd = hwnd ? normalizeX11Id(hwnd) : null;
    const useIdFlag = Boolean(parsedHwnd);
    const lowQueries = [winName, hwnd, idArg]
      .map((v) => String(v || "").trim().toLowerCase())
      .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);
    for (let i = 0; i < lowQueries.length; i += 1) {
      const q = lowQueries[i];
      if (/antigravity/i.test(q)) {
        return "Refused to close host Antigravity IDE window from an active turn.";
      }
    }
    let winsArr = [];
    try {
      const listed = listWindows();
      winsArr = (listed && Array.isArray(listed.windows)) ? listed.windows : [];
      for (let wi = 0; wi < winsArr.length; wi += 1) {
        const w = winsArr[wi];
        if (!isHostAntigravityWindow(w)) continue;
        const wHwndStr = String(w.hwnd || "").trim();
        const wParsed = normalizeX11Id(wHwndStr);
        if (useIdFlag) {
          if ((parsedHwnd && wParsed && parsedHwnd.num === wParsed.num) || wHwndStr.toLowerCase() === idArg.toLowerCase()) {
            return "Refused to close host Antigravity IDE window from an active turn.";
          }
        } else {
          const wTitleLow = String(w.title || "").toLowerCase();
          const wProcLow = String(w.process || "").toLowerCase();
          for (let qi = 0; qi < lowQueries.length; qi += 1) {
            const q = lowQueries[qi];
            if (wTitleLow.includes(q) || wProcLow.includes(q)) {
              return "Refused to close host Antigravity IDE window from an active turn.";
            }
          }
        }
      }
    } catch (_e) {}
    // Substring safety: wmctrl -c / title queries match substrings of "Antigravity" (e.g. "anti", "an") even if listWindows omitted it
    if (!useIdFlag) {
      for (let qi = 0; qi < lowQueries.length; qi += 1) {
        const q = lowQueries[qi];
        if (q.length >= 1 && "antigravity".includes(q)) {
          return "Refused to close host Antigravity IDE window from an active turn.";
        }
        if (q.length < 3) {
          const safeMatches = winsArr.filter((w) => {
            if (!w || isHostAntigravityWindow(w)) return false;
            const wt = String(w.title || "").toLowerCase();
            const wp = String(w.process || "").toLowerCase();
            return wt.includes(q) || wp.includes(q);
          });
          if (safeMatches.length !== 1) {
            return `Refused ambiguous short window query '${q}' for close action without explicit hwnd.`;
          }
        }
      }
      if (hwnd) {
        return `Invalid hwnd '${hwnd}' for close action (expected numeric or 0x hex window ID, not a title substring).`;
      }
    }
    return null;
  };

  const handleWindows = (args) => {
    const action = sanitizeStr(args.action || "list", 40).toLowerCase();
    if (action === "list") return listWindows();
    if (action === "clipboard") return handleClipboardAction(args);
    if (action === "audio") return handleAudioAction(args);
    if (action === "find_app") {
      const target = sanitizeStr(args.target || args.window || "", 120);
      const items = discoverApps(target, Object.assign({ platform, homedir: homeDir, fs: fsMod, limit: Number(args.limit) || 10 }, discoverOpts));
      return { ok: true, platform, query: target, count: items.length, apps: items, matches: items };
    }
    if (action === "launch") {
      return launchTarget(args.target || args.window || "", args.args, args.background !== false);
    }
    if (action === "processes") {
      return listProcesses(args.target || args.window || "", args.limit, 100);
    }
    if (action === "kill_process") {
      const protectedRe = /^(?:antigravity|rudex-pc|language_server|launchd|windowserver|loginwindow|dock|finder|systemd|init|dbus-daemon|xorg|xwayland|wayland|gnome-shell|mutter|kwin|kwin_wayland|kwin_x11|hyprland|sway|sshd|pipewire)$/i;
      const getAncestorPidSet = () => {
        const protectedPids = new Set();
        if (Number.isInteger(process.pid) && process.pid > 0) protectedPids.add(process.pid);
        if (Number.isInteger(process.ppid) && process.ppid > 0) protectedPids.add(process.ppid);
        // Single `ps -eo pid=,ppid=` snapshot avoids up to 32 serial `ps` forks
        const allPs = runCmd("ps", ["-eo", "pid=,ppid="], 1500);
        if (allPs.ok && allPs.stdout) {
          const ppidMap = new Map();
          const lines = String(allPs.stdout).split(/\r?\n/);
          for (let i = 0; i < lines.length; i += 1) {
            const m = /^\s*(\d+)\s+(\d+)\s*$/.exec(lines[i]);
            if (m) ppidMap.set(parseInt(m[1], 10), parseInt(m[2], 10));
          }
          if (ppidMap.size > 0) {
            let cur = process.ppid;
            for (let depth = 0; depth < 32 && Number.isInteger(cur) && cur > 1; depth += 1) {
              const next = ppidMap.get(cur);
              if (!Number.isInteger(next) || next <= 1 || protectedPids.has(next)) break;
              protectedPids.add(next);
              cur = next;
            }
            return protectedPids;
          }
        }
        let cur = process.ppid;
        for (let depth = 0; depth < 32 && Number.isInteger(cur) && cur > 1; depth += 1) {
          const pr = runCmd("ps", ["-p", String(cur), "-o", "ppid="], 1500);
          if (!pr.ok) break;
          const next = parseInt(String(pr.stdout || "").trim(), 10);
          if (!Number.isInteger(next) || next <= 1 || protectedPids.has(next)) break;
          protectedPids.add(next);
          cur = next;
        }
        return protectedPids;
      };
      const normalizeProcBase = (raw) => path.basename(String(raw || "").trim().replace(/[\\/]+$/, "")).toLowerCase().replace(/\.(?:exe|app)$/i, "");
      const pid = Number(args.pid || 0);
      const targetName = sanitizeStr(args.target || args.window || "", 120);
      if (pid > 0) {
        const ancestorPids = getAncestorPidSet();
        if (!Number.isInteger(pid) || pid <= 1 || ancestorPids.has(pid)) {
          return { ok: false, error: "Refused to terminate protected/invalid PID." };
        }
        const psCheck = runCmd("ps", ["-p", String(pid), "-o", "comm="], 2000);
        const rawComm = psCheck.ok ? String(psCheck.stdout || "").trim() : "";
        if (!psCheck.ok || !rawComm) {
          try {
            process.kill(pid, 0);
          } catch (probeErr) {
            if (probeErr && probeErr.code === "ESRCH") {
              return { ok: false, error: "NOT_FOUND", detail: `Process ${pid} does not exist.` };
            }
          }
          return {
            ok: false,
            error: "PROCESS_LOOKUP_FAILED",
            detail: `Refused to terminate PID ${pid}: unable to verify process name via ps (fail-closed).`,
          };
        }
        const procName = path.basename(rawComm);
        const procBase = normalizeProcBase(procName);
        if (!procBase || protectedRe.test(procBase) || /antigravity|language_server|rudex-pc/i.test(procName)) {
          return { ok: false, error: `Refused to terminate protected host/system process: ${procName || pid}` };
        }
        try {
          process.kill(pid, "SIGTERM");
          return { ok: true, platform, killedPid: pid, killed: 1 };
        } catch (err) {
          if (err && err.code === "ESRCH") {
            return { ok: false, error: "NOT_FOUND", detail: `Process ${pid} does not exist.` };
          }
          return { ok: false, error: err && err.message ? err.message : String(err) };
        }
      }
      if (targetName) {
        const targetBase = normalizeProcBase(targetName);
        if (!targetBase) {
          return { ok: false, error: "Refused to terminate protected/invalid process name." };
        }
        if (protectedRe.test(targetBase) || /antigravity|language_server|rudex-pc/i.test(targetName)) {
          return { ok: false, error: `Refused to terminate protected host/system process: ${targetName}` };
        }
        const ancestorPids = getAncestorPidSet();
        const listRes = listProcesses("", 5000, 5000);
        const killedPids = [];
        for (const p of (listRes.processes || [])) {
          if (!p || p.pid <= 1 || ancestorPids.has(p.pid)) continue;
          const pBase = normalizeProcBase(p.name);
          if (!pBase || pBase !== targetBase) continue;
          if (protectedRe.test(pBase) || /antigravity|language_server|rudex-pc/i.test(String(p.name || ""))) continue;
          try { process.kill(p.pid, "SIGTERM"); killedPids.push(p.pid); } catch (_e) {}
        }
        return { ok: killedPids.length > 0, platform, target: targetName, killedPids, killed: killedPids.length, error: killedPids.length > 0 ? undefined : `No matching terminable process found: ${targetName}` };
      }
      return { ok: false, error: "Refused to terminate protected/invalid PID." };
    }

    const winName = sanitizeStr(args.window || args.target || "", 160);
    const hwnd = sanitizeStr(args.hwnd != null ? String(args.hwnd) : "", 40);

    if (platform === "darwin") {
      const resolved = resolveMacTargetApp(winName, hwnd);
      if (!resolved.name) {
        return { ok: false, platform, action, error: "window or resolvable hwnd is required on macOS." };
      }
      const appName = escapeAppleScript(resolved.name);
      const macWinTitle = resolved.hit && resolved.hit.title && resolved.hit.title !== resolved.name
        ? escapeAppleScript(String(resolved.hit.title))
        : "";
      const withMacTargetWin = (bodyExpr) => {
        if (!macWinTitle) return `tell application "System Events" to tell process "${appName}" to ${bodyExpr("window 1")}`;
        return [
          `tell application "System Events" to tell process "${appName}"`,
          "  set tw to missing value",
          `  try`,
          `    set tw to first window whose name is "${macWinTitle}"`,
          "  end try",
          "  if tw is missing value then set tw to window 1",
          `  ${bodyExpr("tw")}`,
          "end tell",
        ].join("\n");
      };
      if (action === "focus") {
        const r = runCmd("osascript", ["-e", `tell application "${appName}" to activate`], 5000);
        if (r.ok && macWinTitle) {
          runCmd("osascript", ["-e", withMacTargetWin((w) => `perform action "AXRaise" of ${w}`)], 2500);
        }
        return { ok: r.ok, platform, action, window: resolved.name, error: r.ok ? undefined : r.stderr };
      }
      if (action === "restore") {
        runCmd("osascript", ["-e", withMacTargetWin((w) => `set value of attribute "AXMinimized" of ${w} to false`)], 3000);
        const r = runCmd("osascript", ["-e", `tell application "${appName}" to activate`], 5000);
        return { ok: r.ok, platform, action, window: resolved.name, error: r.ok ? undefined : r.stderr };
      }
      if (action === "minimize") {
        const r = runCmd("osascript", ["-e", withMacTargetWin((w) => `set value of attribute "AXMinimized" of ${w} to true`)], 5000);
        return { ok: r.ok, platform, action, window: resolved.name, error: r.ok ? undefined : r.stderr };
      }
      if (action === "close") {
        if (/antigravity/i.test(resolved.name) || /antigravity/i.test(winName) || isHostAntigravityWindow(resolved.hit)) {
          return { ok: false, platform, action, window: resolved.name, error: "Refused to close host Antigravity IDE window from an active turn." };
        }
        let r = runCmd("osascript", ["-e", withMacTargetWin((w) => `click (first button of ${w} whose subrole is "AXCloseButton")`)], 5000);
        if (!r.ok) {
          r = runCmd("osascript", ["-e", `tell application "${appName}" to close front window`], 5000);
        }
        return { ok: r.ok, platform, action, window: resolved.name, error: r.ok ? undefined : r.stderr };
      }
      if (action === "maximize") {
        const scr = getMacVisibleScreenFrame(resolved.hit);
        const script = withMacTargetWin((w) => `set {position, size} of ${w} to {{${scr.x}, ${scr.y}}, {${scr.width}, ${scr.height}}}`);
        const r = runCmd("osascript", ["-e", script], 5000);
        return { ok: r.ok, platform, action, window: resolved.name, bounds: scr, error: r.ok ? undefined : r.stderr };
      }
      if (action === "move") {
        const xNum = args.x !== undefined && args.x !== null && args.x !== "" ? Number(args.x) : NaN;
        const yNum = args.y !== undefined && args.y !== null && args.y !== "" ? Number(args.y) : NaN;
        const wNum = args.width !== undefined && args.width !== null && args.width !== "" ? Number(args.width) : NaN;
        const hNum = args.height !== undefined && args.height !== null && args.height !== "" ? Number(args.height) : NaN;
        const hasPos = Number.isFinite(xNum) || Number.isFinite(yNum);
        const hasSize = Number.isFinite(wNum) && wNum > 0 && Number.isFinite(hNum) && hNum > 0;
        const x = Number.isFinite(xNum) ? Math.round(xNum) : 0;
        const y = Number.isFinite(yNum) ? Math.round(yNum) : 0;
        let script;
        if (hasSize && hasPos) {
          script = withMacTargetWin((w) => `set {position, size} of ${w} to {{${x}, ${y}}, {${Math.round(wNum)}, ${Math.round(hNum)}}}`);
        } else if (hasSize) {
          script = withMacTargetWin((w) => `set size of ${w} to {${Math.round(wNum)}, ${Math.round(hNum)}}`);
        } else {
          script = withMacTargetWin((w) => `set position of ${w} to {${x}, ${y}}`);
        }
        const r = runCmd("osascript", ["-e", script], 5000);
        return { ok: r.ok, platform, action, window: resolved.name, error: r.ok ? undefined : r.stderr };
      }
      return { ok: false, error: `Unsupported window action on darwin: ${action}` };
    }

    // Linux (Wayland hyprctl/swaymsg -> X11 wmctrl/xdotool)
    const idArg = hwnd || winName;
    if (!idArg) return { ok: false, error: "window or hwnd is required" };
    if (idArg.startsWith("-")) {
      return { ok: false, platform, action, error: "Window target must not start with '-'." };
    }
    const parsedHwnd = hwnd ? normalizeX11Id(hwnd) : null;
    const useIdFlag = Boolean(parsedHwnd);
    const wmctrlId = parsedHwnd ? parsedHwnd.hex : idArg;
    const xdotoolId = parsedHwnd ? parsedHwnd.dec : idArg;

    if (action === "close") {
      const guardErr = checkLinuxCloseHostGuard(winName, hwnd, idArg);
      if (guardErr) {
        return { ok: false, platform, action, target: idArg, error: guardErr };
      }
    }

    if (onWayland()) {
      if (hasBin("hyprctl")) {
        const hyprParsed = parsedHwnd || (/^0x[0-9a-f]+$/i.test(idArg) ? normalizeX11Id(idArg) : null);
        let resolvedHyprAddr = hyprParsed ? hyprParsed.hex : "";
        // Hyprland `dispatch` uses ',' as an argument delimiter — resolve title containing ',' to exact address:0x...
        if (!resolvedHyprAddr && idArg.includes(",")) {
          const hl = parseHyprctlWindows();
          const hArr = (hl && Array.isArray(hl.windows)) ? hl.windows : [];
          const qLow = idArg.toLowerCase();
          const hit = hArr.find((w) => String(w.title || "").toLowerCase() === qLow)
            || hArr.find((w) => String(w.title || "").toLowerCase().includes(qLow));
          if (hit && /^0x[0-9a-f]+$/i.test(String(hit.hwnd || ""))) {
            resolvedHyprAddr = String(hit.hwnd);
          } else {
            return {
              ok: false,
              platform,
              backend: "hyprctl",
              action,
              target: idArg,
              error: `No Hyprland window found matching title containing comma: '${idArg}' (refusing ambiguous dispatch with raw ','; pass exact hwnd address).`,
            };
          }
        }
        const safeHyprTitle = escapeWaylandTitleRegex(idArg.replace(/[\r\n\0]/g, ""));
        const sel = resolvedHyprAddr ? `address:${resolvedHyprAddr}` : `title:${safeHyprTitle}`;
        if (action === "focus" || action === "restore") {
          const r = runCmd("hyprctl", ["dispatch", "focuswindow", sel], 4000);
          return { ok: r.ok, platform, backend: "hyprctl", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
        if (action === "close") {
          const r = runCmd("hyprctl", ["dispatch", "closewindow", sel], 4000);
          return { ok: r.ok, platform, backend: "hyprctl", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
        if (action === "maximize") {
          const fr = runCmd("hyprctl", ["dispatch", "focuswindow", sel], 3000);
          if (!fr.ok) {
            return { ok: false, platform, backend: "hyprctl", action, target: idArg, error: fr.stderr || `Failed to focus Hyprland window '${idArg}' before maximize.` };
          }
          const r = runCmd("hyprctl", ["dispatch", "fullscreen", "1"], 4000);
          return { ok: r.ok, platform, backend: "hyprctl", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
        if (action === "minimize") {
          const r = runCmd("hyprctl", ["dispatch", "movetoworkspacesilent", `special:minimized,${sel}`], 4000);
          return { ok: r.ok, platform, backend: "hyprctl", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
        if (action === "move") {
          const x = Number.isFinite(Number(args.x)) ? Math.round(Number(args.x)) : 0;
          const y = Number.isFinite(Number(args.y)) ? Math.round(Number(args.y)) : 0;
          const r = runCmd("hyprctl", ["dispatch", "movewindowpixel", `exact ${x} ${y},${sel}`], 4000);
          if (r.ok && Number.isFinite(Number(args.width)) && Number(args.width) > 0 && Number.isFinite(Number(args.height)) && Number(args.height) > 0) {
            runCmd("hyprctl", ["dispatch", "resizewindowpixel", `exact ${Math.round(Number(args.width))} ${Math.round(Number(args.height))},${sel}`], 4000);
          }
          return { ok: r.ok, platform, backend: "hyprctl", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
      }
      if (hasBin("swaymsg")) {
        const swayParsed = parsedHwnd || (/^\d+$/.test(idArg) ? normalizeX11Id(idArg) : null);
        const safeTitle = escapeWaylandTitleRegex(idArg.replace(/[\r\n\0]/g, "")).replace(/"/g, '\\"');
        const crit = swayParsed ? `[con_id=${swayParsed.num}]` : `[title="${safeTitle}"]`;
        if (action === "focus" || action === "restore") {
          const r = runCmd("swaymsg", [`${crit} focus`], 4000);
          return { ok: r.ok, platform, backend: "swaymsg", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
        if (action === "close") {
          const r = runCmd("swaymsg", [`${crit} kill`], 4000);
          return { ok: r.ok, platform, backend: "swaymsg", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
        if (action === "maximize") {
          const r = runCmd("swaymsg", [`${crit} fullscreen enable`], 4000);
          return { ok: r.ok, platform, backend: "swaymsg", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
        if (action === "minimize") {
          const r = runCmd("swaymsg", [`${crit} move scratchpad`], 4000);
          return { ok: r.ok, platform, backend: "swaymsg", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
        if (action === "move") {
          const x = Number.isFinite(Number(args.x)) ? Math.round(Number(args.x)) : 0;
          const y = Number.isFinite(Number(args.y)) ? Math.round(Number(args.y)) : 0;
          const r = runCmd("swaymsg", [`${crit} move position ${x} ${y}`], 4000);
          if (r.ok && Number.isFinite(Number(args.width)) && Number(args.width) > 0 && Number.isFinite(Number(args.height)) && Number(args.height) > 0) {
            runCmd("swaymsg", [`${crit} resize set ${Math.round(Number(args.width))} ${Math.round(Number(args.height))}`], 4000);
          }
          return { ok: r.ok, platform, backend: "swaymsg", action, target: idArg, error: r.ok ? undefined : r.stderr };
        }
      }
      if (!hasBin("wmctrl")) {
        return {
          ok: false,
          platform,
          wayland: true,
          action,
          target: idArg,
          error: `Window action '${action}' is unsupported on this Wayland compositor (Hyprland hyprctl / Sway swaymsg not found). GNOME and KDE Plasma Wayland restrict window control outside compositor extensions or xdg-desktop-portal.`,
        };
      }
    }

    const flag = useIdFlag ? "-i" : "";
    if (action === "focus" || action === "restore") {
      const a = useIdFlag ? ["-i", "-a", wmctrlId] : ["-a", wmctrlId];
      const r = runCmd("wmctrl", a, 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    if (action === "close") {
      const a = useIdFlag ? ["-i", "-c", wmctrlId] : ["-c", wmctrlId];
      const r = runCmd("wmctrl", a, 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    if (action === "minimize") {
      const safeX11Name = `^${escapeWaylandTitleRegex(idArg.replace(/[\r\n\0]/g, ""))}$`;
      const r = hasBin("xdotool")
        ? runCmd("xdotool", useIdFlag ? ["windowminimize", "--", xdotoolId] : ["search", "--limit", "1", "--name", "--", safeX11Name, "windowminimize"], 4000)
        : runCmd("wmctrl", (flag ? [flag] : []).concat(["-r", wmctrlId, "-b", "add,hidden"]), 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    if (action === "maximize") {
      const a = (flag ? [flag] : []).concat(["-r", wmctrlId, "-b", "add,maximized_vert,maximized_horz"]);
      const r = runCmd("wmctrl", a, 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    if (action === "move") {
      const x = Number.isFinite(Number(args.x)) ? Math.round(Number(args.x)) : 0;
      const y = Number.isFinite(Number(args.y)) ? Math.round(Number(args.y)) : 0;
      const w = Number.isFinite(Number(args.width)) && Number(args.width) > 0 ? Math.round(Number(args.width)) : -1;
      const h = Number.isFinite(Number(args.height)) && Number(args.height) > 0 ? Math.round(Number(args.height)) : -1;
      const g = `0,${x},${y},${w},${h}`;
      const a = (flag ? [flag] : []).concat(["-r", wmctrlId, "-e", g]);
      const r = runCmd("wmctrl", a, 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    return { ok: false, error: `Unsupported window action: ${action}` };
  };

  // Fast bounded state caches for short @eN refs, perceptual 64-bit dHash, and last capture geometry
  const MAX_CACHE_KEYS = 32;
  const normalizeWinCacheKey = (k) => {
    const s = String(k == null ? "" : k).trim();
    if (!s) return "";
    if (/^(?:0x[0-9a-f]+|\d+)$/i.test(s)) {
      try { return `0x${BigInt(s).toString(16).toLowerCase()}`; } catch { return s.toLowerCase(); }
    }
    return s;
  };
  const makeWinKeyMap = () => {
    const inner = new Map();
    return {
      get: (k) => inner.get(normalizeWinCacheKey(k)),
      set: (k, v) => { inner.set(normalizeWinCacheKey(k), v); return inner; },
      has: (k) => inner.has(normalizeWinCacheKey(k)),
      delete: (k) => inner.delete(normalizeWinCacheKey(k)),
      clear: () => inner.clear(),
      get size() { return inner.size; },
      keys: () => inner.keys(),
      entries: () => inner.entries(),
    };
  };
  const refsByKey = makeWinKeyMap();
  const lastHashByKey = makeWinKeyMap();
  const lastCapByKey = makeWinKeyMap();
  let lastObservedKey = "__default__";

  const setBounded = (map, k, v) => {
    if (map.has(k)) map.delete(k);
    map.set(k, v);
    while (map.size > MAX_CACHE_KEYS) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
  };

  const computeRgbaDHashHex = (rgba, w, h) => {
    if (!rgba || w <= 0 || h <= 0) return "0000000000000000";
    let hi = 0;
    let lo = 0;
    let bit = 0;
    const sampleLum = (gx, gy) => {
      const sx = Math.min(w - 1, Math.floor(((gx + 0.5) * w) / 9));
      const sy = Math.min(h - 1, Math.floor(((gy + 0.5) * h) / 8));
      const off = (sy * w + sx) * 4;
      return (rgba[off] * 77 + rgba[off + 1] * 150 + rgba[off + 2] * 29) >> 8;
    };
    for (let y = 0; y < 8; y += 1) {
      let prev = sampleLum(0, y);
      for (let x = 1; x < 9; x += 1) {
        const cur = sampleLum(x, y);
        if (cur > prev) {
          if (bit < 32) lo = (lo | (1 << bit)) >>> 0;
          else hi = (hi | (1 << (bit - 32))) >>> 0;
        }
        prev = cur;
        bit += 1;
      }
    }
    return hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");
  };

  const dHashHamming = (aHex, bHex) => {
    const a = String(aHex || "").trim().replace(/^0x/i, "");
    const b = String(bHex || "").trim().replace(/^0x/i, "");
    if (!/^[0-9a-f]{1,16}$/i.test(a) || !/^[0-9a-f]{1,16}$/i.test(b)) return 64;
    const pa = a.padStart(16, "0");
    const pb = b.padStart(16, "0");
    const pop32 = (n) => {
      let x = n >>> 0;
      let c = 0;
      while (x) { x &= x - 1; c += 1; }
      return c;
    };
    const dHi = (parseInt(pa.slice(0, 8), 16) ^ parseInt(pb.slice(0, 8), 16)) >>> 0;
    const dLo = (parseInt(pa.slice(8, 16), 16) ^ parseInt(pb.slice(8, 16), 16)) >>> 0;
    return pop32(dHi) + pop32(dLo);
  };

  const probePngFileHashAndSize = (filePath, skipHash = false, reuseBytes = null) => {
    try {
      if (skipHash && typeof fsMod.openSync === "function" && typeof fsMod.readSync === "function" && typeof fsMod.closeSync === "function") {
        const fd = fsMod.openSync(filePath, "r");
        try {
          const head = Buffer.alloc(24);
          const n = fsMod.readSync(fd, head, 0, 24, 0);
          if (n >= 24 && head[0] === 137 && head[1] === 80 && head[2] === 78 && head[3] === 71) {
            return { width: head.readUInt32BE(16), height: head.readUInt32BE(20), frame_hash: "" };
          }
        } finally {
          try { fsMod.closeSync(fd); } catch (_e) {}
        }
      }
      const raw = fsMod.readFileSync(filePath);
      if (reuseBytes) reuseBytes.raw = raw;
      if (raw.length >= 24 && raw[0] === 137 && raw[1] === 80 && raw[2] === 78 && raw[3] === 71) {
        const w = raw.readUInt32BE(16);
        const h = raw.readUInt32BE(20);
        if (skipHash) return { width: w, height: h, frame_hash: "" };
        try {
          const dec = decodePngToRgba(raw);
          return { width: dec.width, height: dec.height, frame_hash: computeRgbaDHashHex(dec.rgba, dec.width, dec.height) };
        } catch (_e) {
          const fallbackHex = crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16);
          return { width: w, height: h, frame_hash: fallbackHex };
        }
      }
      const jSz = probeJpegSize(raw);
      const hex = skipHash ? "" : crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16);
      return { width: jSz ? jSz.width : 0, height: jSz ? jSz.height : 0, frame_hash: hex };
    } catch (_e) {
      return { width: 0, height: 0, frame_hash: "" };
    }
  };

  const normalizeRefKey = (raw) => String(raw || "").trim().replace(/^[@[#]+/, "").replace(/\]+$/, "").trim().toLowerCase();
  const isExplicitRefTok = (raw) => /^@(?:e?\d+)$/i.test(String(raw || "").trim()) || /^e\d+$/i.test(String(raw || "").trim());

  const resolveUnixRef = (winKey, rawRef) => {
    const k = normalizeRefKey(rawRef);
    if (!k) return null;
    const alt = /^e\d+$/.test(k) ? k.slice(1) : (/^\d+$/.test(k) ? `e${k}` : null);
    const tryList = (key) => {
      if (!key) return null;
      const entry = refsByKey.get(key);
      if (!entry) return null;
      return entry.byRef.get(k) || (alt ? entry.byRef.get(alt) : null) || null;
    };
    const explicitKey = String(winKey || "").trim();
    if (explicitKey) {
      return tryList(explicitKey);
    }
    return tryList(lastObservedKey);
  };

  const fuzzyScoreUnix = (qLow, cLow) => {
    if (!qLow || !cLow) return 0;
    if (cLow === qLow) return 100;
    if (cLow.startsWith(qLow)) return 92;
    if (cLow.includes(qLow)) return 82;
    if (qLow.includes(cLow) && cLow.length >= 3) return 72;
    const qToks = qLow.split(/[\s_\-/.:]+/).filter((t) => t.length >= 2);
    const hits = qToks.filter((t) => cLow.includes(t)).length;
    const tokScore = qToks.length ? Math.floor((hits * 68) / qToks.length) : 0;
    const a = qLow.slice(0, 48);
    const b = cLow.slice(0, 48);
    const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i += 1) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= b.length; j += 1) {
        const tmp = dp[j];
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
        prev = tmp;
      }
    }
    const maxLen = Math.max(a.length, b.length) || 1;
    const levScore = Math.max(0, Math.round((1 - dp[b.length] / maxLen) * 65));
    return Math.max(tokScore, levScore);
  };

  const findFuzzySuggestionsUnix = (winKey, query, topN = 3) => {
    const explicitKey = String(winKey || "").trim();
    const entry = explicitKey ? refsByKey.get(explicitKey) : refsByKey.get(lastObservedKey);
    const items = entry && Array.isArray(entry.items) ? entry.items : [];
    const qLow = String(query || "").trim().toLowerCase().replace(/^@/, "");
    const scored = [];
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      const lbl = String(it.name || it.title || it.process || "").toLowerCase();
      let s = qLow ? fuzzyScoreUnix(qLow, lbl) : 50;
      if (qLow && String(it.ref || "").toLowerCase() === qLow) s = 99;
      if (s > 0) scored.push({ s, it });
    }
    scored.sort((x, y) => y.s - x.s);
    return scored.slice(0, topN).map(({ s, it }) => ({
      ref: it.ref,
      name: it.name || it.title || "",
      role: it.role || "window",
      rect: [it.x || 0, it.y || 0, it.width || 0, it.height || 0],
      score: s,
    }));
  };

  const parseZoomRect = (zr) => {
    if (Array.isArray(zr) && zr.length >= 4) {
      const [x, y, w, h] = zr.map(Number);
      if ([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0) return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) };
    } else if (zr && typeof zr === "object") {
      const x = Number(zr.x);
      const y = Number(zr.y);
      const w = Number(zr.w ?? zr.width);
      const h = Number(zr.h ?? zr.height);
      if ([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0) return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) };
    }
    return null;
  };

  const translateCoordUnix = (rawX, rawY, coordSpace, winKey, winRect, hasBoundWindow) => {
    const cs = String(coordSpace || "screen").trim().toLowerCase();
    const bound = Boolean(hasBoundWindow);
    const nx = Number(rawX);
    const ny = Number(rawY);
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) return { error: "INVALID_COORDINATES", detail: "Expected two finite pixel coordinates." };
    if (cs === "norm1000" || cs === "normalized" || cs === "norm") {
      const cap = bound ? lastCapByKey.get(winKey) : (lastCapByKey.get(winKey) || lastCapByKey.get(lastObservedKey));
      if (bound && !(winRect && winRect.width > 0 && winRect.height > 0) && !(cap && cap.origW > 0 && cap.origH > 0)) {
        return {
          error: "NO_WINDOW_CAPTURE",
          detail: `No window bounds or prior screenshot exists for bound window '${winKey}' with coord_space:'${cs}'. Capture that window first via desktop_observe({ view: 'screenshot' }).`,
        };
      }
      const ox = winRect ? (winRect.x || 0) : (cap ? (cap.x || 0) : 0);
      const oy = winRect ? (winRect.y || 0) : (cap ? (cap.y || 0) : 0);
      const w = (winRect && winRect.width > 0) ? winRect.width : ((cap && cap.origW > 0) ? cap.origW : 1920);
      const h = (winRect && winRect.height > 0) ? winRect.height : ((cap && cap.origH > 0) ? cap.origH : 1080);
      return {
        x: Math.round(ox) + Math.min(w - 1, Math.round(Math.max(0, nx) / 1000 * w)),
        y: Math.round(oy) + Math.min(h - 1, Math.round(Math.max(0, ny) / 1000 * h)),
      };
    }
    if (cs === "image") {
      const cap = bound ? lastCapByKey.get(winKey) : (lastCapByKey.get(winKey) || lastCapByKey.get(lastObservedKey));
      if (cap && cap.outW > 0 && cap.outH > 0) {
        if (nx < 0 || ny < 0 || nx >= cap.outW || ny >= cap.outH) {
          return { error: "OUTSIDE_IMAGE", detail: "Point is outside the last screenshot. Refresh the image or check coordinates." };
        }
        return {
          x: Math.round(cap.x || 0) + Math.max(0, Math.min(cap.origW - 1, Math.round((nx * cap.origW) / cap.outW))),
          y: Math.round(cap.y || 0) + Math.max(0, Math.min(cap.origH - 1, Math.round((ny * cap.origH) / cap.outH))),
        };
      }
      if (bound) {
        return {
          error: "NO_WINDOW_CAPTURE",
          detail: `No prior screenshot/crop exists for bound window '${winKey}' with coord_space:'image'. Capture that window first via desktop_observe({ view: 'screenshot' }).`,
        };
      }
      return { x: Math.round(nx), y: Math.round(ny) };
    }
    if (cs === "window") {
      if (winRect) {
        return { x: Math.round((winRect.x || 0) + nx), y: Math.round((winRect.y || 0) + ny) };
      }
      if (bound) {
        const cap = lastCapByKey.get(winKey);
        if (cap) {
          return { x: Math.round((cap.x || 0) + nx), y: Math.round((cap.y || 0) + ny) };
        }
        return {
          error: "NO_WINDOW_CAPTURE",
          detail: `No window bounds or prior screenshot exists for bound window '${winKey}' with coord_space:'window'. Capture that window first via desktop_observe({ view: 'screenshot' }).`,
        };
      }
    }
    return { x: Math.round(nx), y: Math.round(ny) };
  };

  const resolveWindowMatch = (targetWin, hwnd) => {
    const wl = listWindows();
    const arr = (wl && Array.isArray(wl.windows)) ? wl.windows : [];
    const parsedHwnd = hwnd ? normalizeX11Id(hwnd) : null;
    if (hwnd) {
      const hit = arr.find((w) => {
        if (!w) return false;
        const wp = normalizeX11Id(w.hwnd);
        if (parsedHwnd && wp && parsedHwnd.num === wp.num) return true;
        return String(w.hwnd || "").toLowerCase() === hwnd.toLowerCase();
      });
      if (hit) return { hit, total: arr.length };
    }
    if (targetWin) {
      const low = targetWin.toLowerCase();
      const exact = arr.find((w) => String(w.title || "").toLowerCase() === low || String(w.process || "").toLowerCase() === low);
      if (exact) return { hit: exact, total: arr.length };
      const sub = arr.find((w) => String(w.title || "").toLowerCase().includes(low) || String(w.process || "").toLowerCase().includes(low));
      if (sub) return { hit: sub, total: arr.length };
    }
    return { hit: null, total: arr.length };
  };

  const getLinuxMemAvailableMb = () => {
    if (platform !== "linux") return null;
    try {
      const raw = fsMod.readFileSync("/proc/meminfo", "utf8");
      const m = /^MemAvailable:\s+(\d+)\s+kB/m.exec(raw);
      if (m) return Math.round(parseInt(m[1], 10) / 1024);
    } catch (_e) {}
    return null;
  };

  const handleObserve = (args, hashOnly = false) => {
    const zoom = parseZoomRect(args.zoom_rect);
    const rawView = zoom ? "crop" : sanitizeStr(args.view === undefined || args.view === null ? "uia" : String(args.view), 30).toLowerCase();
    const view = rawView || "uia";
    const VALID_OBSERVE_VIEWS = ["uia", "ocr", "screenshot", "crop", "context", "snapshot", "clipboard", "audio", "system"];
    if (!VALID_OBSERVE_VIEWS.includes(view)) {
      return {
        ok: false,
        platform,
        error: "INVALID_ARGS",
        detail: `Unknown desktop_observe view '${view}'. Valid views: ${VALID_OBSERVE_VIEWS.join(", ")}.`,
      };
    }
    const targetWin = sanitizeStr(args.window || "", 120);
    const hwnd = sanitizeStr(args.hwnd != null ? String(args.hwnd) : "", 40);
    const format = sanitizeStr(args.format || "compact", 20).toLowerCase();
    const cacheKey = hwnd || targetWin.toLowerCase() || "__default__";

    if (view === "context") {
      let clipboard = "";
      let activeWindow = "";
      if (platform === "darwin") {
        clipboard = runCmd("pbpaste", [], 2000, { trim: false }).stdout.slice(0, 2000);
        activeWindow = runCmd("osascript", ["-e", 'tell application "System Events" to get name of first process whose frontmost is true'], 3000).stdout;
      } else {
        clipboard = readLinuxClipboard().slice(0, 2000);
        if (onWayland()) {
          if (hasBin("hyprctl")) {
            const hr = runCmd("hyprctl", ["activewindow", "-j"], 2000);
            if (hr.ok && hr.stdout) {
              try {
                const aw = JSON.parse(hr.stdout);
                activeWindow = String((aw && (aw.title || aw.class)) || "");
              } catch (_e) {}
            }
          }
          if (!activeWindow && hasBin("swaymsg")) {
            const sw = parseSwaymsgWindows();
            const foc = sw && Array.isArray(sw.windows) ? sw.windows.find((w) => w.focused) : null;
            if (foc) activeWindow = foc.title || foc.process || "";
          }
        } else if (hasBin("xdotool")) {
          activeWindow = runCmd("xdotool", ["getactivewindow", "getwindowname"], 2000).stdout;
        }
      }
      return { ok: true, platform, activeWindow, clipboard };
    }

    if (view === "screenshot" || view === "crop") {
      const cropX = zoom ? zoom.x : Number(args.x || 0);
      const cropY = zoom ? zoom.y : Number(args.y || 0);
      const cropW = zoom ? zoom.width : Number(args.width || 0);
      const cropH = zoom ? zoom.height : Number(args.height || 0);
      const isCrop = view === "crop" && cropW > 0 && cropH > 0;
      const annotatedRequested = Boolean(args.annotated || args.som);
      const onlyIfChanged = Boolean(args.only_if_changed);
      const sinceHash = sanitizeStr(args.since_hash || "", 32) || lastHashByKey.get(cacheKey) || "";
      const maxWidthRaw = Number(args.max_width);
      const maxWidth = Number.isFinite(maxWidthRaw) && maxWidthRaw > 0 ? Math.max(64, Math.min(8192, Math.round(maxWidthRaw))) : 0;
      const qualityRaw = Number(args.quality);
      const quality = Number.isFinite(qualityRaw) && qualityRaw > 0 ? Math.max(20, Math.min(100, Math.round(qualityRaw))) : 0;
      const rawSavePath = args.save_path !== undefined && args.save_path !== null && String(args.save_path).trim() !== ""
        ? args.save_path
        : args.path;
      let explicitSavePath = "";
      if (rawSavePath !== undefined && rawSavePath !== null && String(rawSavePath).trim() !== "") {
        const checkedSave = validatePaintOutputPath(rawSavePath);
        if (!checkedSave.ok) {
          return { ok: false, platform, view, error: "INVALID_ARGS", detail: checkedSave.error };
        }
        explicitSavePath = checkedSave.path;
      }
      const inline = args.inline !== undefined ? Boolean(args.inline) : true;
      const saveToDisk = Boolean(explicitSavePath) || (args.save_to_disk !== undefined ? Boolean(args.save_to_disk) : !inline);

      let winHit = null;
      if (!isCrop && (targetWin || hwnd)) {
        const looked = resolveWindowMatch(targetWin, hwnd);
        winHit = looked.hit;
        if (targetWin && !winHit) {
          return { ok: false, platform, view, error: `Window not found for screenshot: ${targetWin}` };
        }
      }

      const shotDir = getPrivateShotDir();
      shotSeq += 1;
      const outFile = path.join(shotDir, `rudex-pc-shot-${Date.now()}-${process.pid}-${shotSeq}.png`);
      let r = { ok: false, stderr: "No screenshot backend available." };
      let macTccMissing = false;

      if (platform === "darwin") {
        if (!cachedMacScreenRecOk) {
          const perms = checkMacPermissions();
          if (perms && perms.screen_recording === true) cachedMacScreenRecOk = true;
          else if (perms && perms.screen_recording === false) macTccMissing = true;
        }
        const capArgs = ["-x", "-t", "png"];
        const macWinId = winHit && winHit.hwnd ? String(winHit.hwnd) : (hwnd && /^\d+$/.test(hwnd) ? hwnd : "");
        if (isCrop) capArgs.push("-R", `${Math.round(cropX)},${Math.round(cropY)},${Math.round(cropW)},${Math.round(cropH)}`);
        else if (macWinId && /^\d+$/.test(macWinId)) capArgs.push("-o", "-l", macWinId);
        capArgs.push(outFile);
        r = runCmd("screencapture", capArgs, 8000);
      } else if (onWayland()) {
        // Wayland: try grim (wlroots) -> spectacle (KDE) -> gnome-screenshot (GNOME) -> portal note
        const geomStr = isCrop
          ? `${Math.round(cropX)},${Math.round(cropY)} ${Math.round(cropW)}x${Math.round(cropH)}`
          : (winHit && winHit.width > 0 && winHit.height > 0 ? `${Math.round(winHit.x)},${Math.round(winHit.y)} ${Math.round(winHit.width)}x${Math.round(winHit.height)}` : "");
        if (hasBin("grim")) {
          const capArgs = geomStr ? ["-g", geomStr, outFile] : [outFile];
          r = runCmd("grim", capArgs, 8000);
        }
        if (!r.ok && !isCrop && hasBin("spectacle")) {
          r = runCmd("spectacle", ["-b", "-n", "-o", outFile], 8000);
        }
        if (!r.ok && !isCrop && hasBin("gnome-screenshot")) {
          r = runCmd("gnome-screenshot", ["-f", outFile], 8000);
        }
        if (!r.ok) {
          const baseErr = r.stderr ? `${r.stderr} ` : "";
          r = {
            ok: false,
            stderr: `${baseErr}Wayland screenshot failed. On wlroots (Hyprland/Sway) install 'grim'; on KDE Plasma install 'spectacle'; on GNOME <46 install 'gnome-screenshot' (GNOME 46+ removed it — use xdg-desktop-portal org.freedesktop.portal.Screenshot via gdbus).`,
          };
        }
      } else {
        // X11: NEVER select grim!
        if (hasBin("import")) {
          if (isUnsafeImageMagickPath(outFile)) {
            return { ok: false, platform, view, error: "Unsafe screenshot output path rejected for ImageMagick." };
          }
          const winTargetRaw = winHit && winHit.hwnd ? String(winHit.hwnd) : (hwnd || "root");
          const parsedWin = winTargetRaw !== "root" ? normalizeX11Id(winTargetRaw) : null;
          const imWin = winTargetRaw === "root" ? "root" : (parsedWin ? parsedWin.hex : "");
          if (!imWin) {
            return { ok: false, platform, view, error: `Invalid X11 window ID for screenshot: ${winTargetRaw}` };
          }
          const capArgs = isCrop
            ? ["-window", "root", "-crop", fmtImCropGeom(cropW, cropH, cropX, cropY), "+repage", "--", outFile]
            : ["-window", imWin, "--", outFile];
          r = runCmd("import", capArgs, 8000);
        } else if (hasBin("maim")) {
          const winTargetRaw = winHit && winHit.hwnd ? String(winHit.hwnd) : (hwnd || "");
          const parsedWin = winTargetRaw ? normalizeX11Id(winTargetRaw) : null;
          const capArgs = isCrop
            ? ["-u", "-g", fmtImCropGeom(cropW, cropH, cropX, cropY), outFile]
            : (parsedWin ? ["-u", "-i", parsedWin.dec, outFile] : ["-u", outFile]);
          r = runCmd("maim", capArgs, 8000);
        } else if (hasBin("scrot")) {
          const capArgs = isCrop
            ? ["-a", `${Math.round(cropX)},${Math.round(cropY)},${Math.round(cropW)},${Math.round(cropH)}`, "--", outFile]
            : (winHit && winHit.width > 0 && winHit.height > 0
                ? ["-a", `${Math.round(winHit.x)},${Math.round(winHit.y)},${Math.round(winHit.width)},${Math.round(winHit.height)}`, "--", outFile]
                : ["--", outFile]);
          r = runCmd("scrot", capArgs, 8000);
        } else {
          r = {
            ok: false,
            stderr: isHeadlessLinux()
              ? "No DISPLAY or WAYLAND_DISPLAY detected (headless session). Cannot capture screenshot."
              : "Install ImageMagick ('import'), 'maim', or 'scrot' on Linux X11 for screenshots.",
          };
        }
      }

      const exists = r.ok && fsMod.existsSync(outFile);
      let finalFile = outFile;
      let mimeType = "image/png";
      let inlineB64 = "";
      let frameHash = "";
      let outW = isCrop ? Math.round(cropW) : 0;
      let outH = isCrop ? Math.round(cropH) : 0;
      const originX = isCrop ? Math.round(cropX) : (winHit ? Math.round(winHit.x || 0) : 0);
      const originY = isCrop ? Math.round(cropY) : (winHit ? Math.round(winHit.y || 0) : 0);
      const targetRect = isCrop
        ? { x: originX, y: originY, width: Math.round(cropW), height: Math.round(cropH) }
        : (winHit ? { x: originX, y: originY, width: Math.round(winHit.width || 0), height: Math.round(winHit.height || 0) } : null);
      let scale = 1;
      let origW = outW;
      let origH = outH;

      if (exists) {
        const image = {};
        const probed = probePngFileHashAndSize(outFile, Boolean(args._skipHash), inline || explicitSavePath ? image : null);
        frameHash = probed.frame_hash;
        // Internal waits need a hash, never a new coordinate transform or a saved shot.
        if (hashOnly) {
          try { fsMod.unlinkSync(outFile); } catch (_e) {}
          if (frameHash) setBounded(lastHashByKey, cacheKey, frameHash);
          return { ok: Boolean(frameHash), platform, view, frame_hash: frameHash || undefined };
        }
        if (probed.width > 0) outW = probed.width;
        if (probed.height > 0) outH = probed.height;
        if (platform === "darwin") {
          if (winHit && winHit.width > 0 && outW > 0) {
            const ratio = outW / winHit.width;
            scale = Number.isFinite(ratio) && ratio >= 0.5 && ratio <= 4 ? Number(ratio.toFixed(2)) : getMacBackingScaleFactor(targetRect);
            origW = Math.round(winHit.width);
            origH = winHit.height > 0 ? Math.round(winHit.height) : Math.round(outH / scale);
          } else if (isCrop && cropW > 0 && outW > 0) {
            const ratio = outW / cropW;
            scale = Number.isFinite(ratio) && ratio >= 0.5 && ratio <= 4 ? Number(ratio.toFixed(2)) : getMacBackingScaleFactor(targetRect);
            origW = Math.round(cropW);
            origH = Math.round(cropH);
          } else {
            scale = getMacBackingScaleFactor(targetRect);
            origW = outW > 0 ? Math.round(outW / scale) : 0;
            origH = outH > 0 ? Math.round(outH / scale) : 0;
          }
        } else {
          origW = winHit && winHit.width > 0 && !isCrop ? Math.round(winHit.width) : (isCrop ? Math.round(cropW) : outW);
          origH = winHit && winHit.height > 0 && !isCrop ? Math.round(winHit.height) : (isCrop ? Math.round(cropH) : outH);
          scale = origW > 0 && outW > 0 ? Number((outW / origW).toFixed(2)) : 1;
        }
        if (onlyIfChanged && sinceHash && frameHash && dHashHamming(sinceHash, frameHash) <= 2) {
          try { fsMod.unlinkSync(outFile); } catch (_e) {}
          return { ok: true, changed: false, frame_hash: frameHash, platform, view };
        }
        // Optional resize / JPEG transcode when max_width or quality is explicitly requested
        if (platform === "darwin" && maxWidth > 0 && outW === 0) {
          const sr = runCmd("sips", ["-g", "pixelWidth", "-g", "pixelHeight", outFile], 2500);
          if (sr.ok && sr.stdout) {
            const mw = /pixelWidth:\s*(\d+)/i.exec(sr.stdout);
            const mh = /pixelHeight:\s*(\d+)/i.exec(sr.stdout);
            if (mw && Number(mw[1]) > 0) outW = Number(mw[1]);
            if (mh && Number(mh[1]) > 0) outH = Number(mh[1]);
            if (outW > 0 && origW === 0) origW = Math.round(outW / (scale || 1));
            if (outH > 0 && origH === 0) origH = Math.round(outH / (scale || 1));
          }
        }
        // Never upscale small images via sips --resampleWidth (only resize when outW > maxWidth)
        const needResize = maxWidth > 0 && outW > maxWidth;
        const wantJpeg = quality > 0;
        if (needResize || wantJpeg) {
          const convExt = wantJpeg ? ".jpg" : ".png";
          const convFile = outFile.replace(/\.png$/i, `-opt${convExt}`);
          const qVal = wantJpeg ? quality : 78;
          let convOk = false;
          let swapped = false;
          try {
            if (platform === "darwin") {
              const sipsArgs = [];
              if (needResize) sipsArgs.push("--resampleWidth", String(maxWidth));
              if (wantJpeg) sipsArgs.push("-s", "format", "jpeg", "-s", "formatOptions", String(qVal));
              sipsArgs.push(outFile, "--out", convFile);
              convOk = runCmd("sips", sipsArgs, 8000).ok && fsMod.existsSync(convFile);
            } else {
              if (hasBin("ffmpeg")) {
                const ffArgs = ["-y", "-v", "error", "-i", outFile];
                if (needResize) ffArgs.push("-vf", `scale='min(iw,${maxWidth})':-2`);
                if (wantJpeg) {
                  const qscale = Math.max(2, Math.min(31, Math.round(31 - ((qVal - 20) / 80) * 29)));
                  ffArgs.push("-q:v", String(qscale));
                }
                ffArgs.push(convFile);
                convOk = runCmd("ffmpeg", ffArgs, 8000).ok && fsMod.existsSync(convFile);
              }
              const imShotBin = !convOk ? (hasBin("magick") ? "magick" : (hasBin("convert") ? "convert" : "")) : "";
              if (!convOk && imShotBin && !isUnsafeImageMagickPath(outFile) && !isUnsafeImageMagickPath(convFile)) {
                try { if (fsMod.existsSync(convFile)) fsMod.unlinkSync(convFile); } catch (_cu) {}
                const imArgs = [path.resolve(String(outFile))];
                if (needResize) imArgs.push("-resize", `${maxWidth}x>`);
                if (wantJpeg) imArgs.push("-quality", String(qVal));
                imArgs.push(path.resolve(String(convFile)));
                convOk = runCmd(imShotBin, imArgs, 8000).ok && fsMod.existsSync(convFile);
              }
            }
            if (convOk) {
              const cBuf = fsMod.readFileSync(convFile);
              if (cBuf.length > 0) {
                const jSz = wantJpeg ? probeJpegSize(cBuf) : null;
                if (jSz) { outW = jSz.width; outH = jSz.height; }
                else if (cBuf.length >= 24 && cBuf[0] === 137 && cBuf[1] === 80 && cBuf[2] === 78 && cBuf[3] === 71) {
                  outW = cBuf.readUInt32BE(16);
                  outH = cBuf.readUInt32BE(20);
                } else if (needResize && outW > maxWidth && outH > 0) {
                  outH = Math.max(1, Math.round((outH * maxWidth) / outW));
                  outW = maxWidth;
                }
                if (origW > 0 && outW > 0) scale = Number((outW / origW).toFixed(4));
                mimeType = wantJpeg ? "image/jpeg" : "image/png";
                try { fsMod.unlinkSync(outFile); } catch (_e) {}
                image.raw = cBuf;
                finalFile = convFile;
                swapped = true;
              }
            }
          } catch (_e) {
          } finally {
            if (!swapped) {
              try { if (fsMod.existsSync(convFile)) fsMod.unlinkSync(convFile); } catch (_e2) {}
            }
          }
        }
        if (frameHash) setBounded(lastHashByKey, cacheKey, frameHash);
        if (outW > 0 && outH > 0 && origW > 0 && origH > 0) {
          const capMeta = { x: originX, y: originY, origW, origH, outW, outH, scale };
          setBounded(lastCapByKey, cacheKey, capMeta);
          if (winHit && winHit.hwnd) setBounded(lastCapByKey, String(winHit.hwnd), capMeta);
        }
        if (explicitSavePath && path.resolve(explicitSavePath) !== path.resolve(finalFile)) {
          try {
            if (typeof fsMod.lstatSync === "function" && fsMod.existsSync(explicitSavePath) && fsMod.lstatSync(explicitSavePath).isSymbolicLink()) {
              try { fsMod.unlinkSync(finalFile); } catch (_u) {}
              return { ok: false, platform, view, error: "INVALID_ARGS", detail: "Refused to overwrite symbolic link at save_path/path." };
            }
            fsMod.mkdirSync(path.dirname(explicitSavePath), { recursive: true });
            const shotBytes = image.raw || fsMod.readFileSync(finalFile);
            fsMod.writeFileSync(explicitSavePath, shotBytes);
            try { fsMod.unlinkSync(finalFile); } catch (_u) {}
            finalFile = explicitSavePath;
          } catch (saveErr) {
            try { fsMod.unlinkSync(finalFile); } catch (_u) {}
            return { ok: false, platform, view, error: `Failed to save screenshot to requested path: ${saveErr && saveErr.message ? saveErr.message : String(saveErr)}` };
          }
        }
        if (inline) {
          try {
            const rawImg = image.raw || fsMod.readFileSync(finalFile);
            inlineB64 = rawImg.toString("base64");
            if (!saveToDisk) {
              try { fsMod.unlinkSync(finalFile); } catch (_e) {}
              finalFile = "";
            }
          } catch (_e) {}
        }
        if (saveToDisk) pruneOldScreenshots(shotDir, 50);
      }
      const warnings = [];
      if (annotatedRequested) warnings.push("SoM badge overlay (annotated/som) is currently Windows-only; returned unannotated screenshot.");
      if (macTccMissing) warnings.push("macOS Screen Recording permission (TCC) is not granted — screencapture may contain only desktop wallpaper. Grant access in System Settings -> Privacy & Security -> Screen Recording.");
      const outObj = {
        ok: exists,
        changed: true,
        platform,
        view,
        annotated: false,
        annotated_requested: annotatedRequested || undefined,
        tcc_missing: macTccMissing ? ["screen_recording"] : undefined,
        warning: warnings.length > 0 ? warnings.join(" ") : undefined,
        frame_hash: frameHash || undefined,
        origin: [originX, originY],
        size: outW > 0 && outH > 0 ? [outW, outH] : undefined,
        orig_size: origW > 0 && origH > 0 ? [origW, origH] : undefined,
        out_size: outW > 0 && outH > 0 ? [outW, outH] : undefined,
        scale,
        coord_scale: outW > 0 && origW > 0 ? Number((origW / outW).toFixed(4)) : 1,
        zoom_rect: zoom ? [zoom.x, zoom.y, zoom.width, zoom.height] : undefined,
        path: exists ? finalFile : undefined,
        image_path: exists ? finalFile : undefined,
        error: r.ok ? (exists ? undefined : `Screenshot file was not created: ${outFile}`) : r.stderr,
      };
      if (inline && inlineB64) {
        outObj._inline_image_base64 = inlineB64;
        outObj._inline_image_mime = mimeType;
      }
      return outObj;
    }

    const runTesseractWithFallback = (imgPath, langRaw, extraArgs) => {
      const wantRu = String(langRaw || "eng").toLowerCase().startsWith("ru");
      const reqLang = wantRu ? "rus+eng" : "eng";
      const baseArgs = [imgPath, "stdout", "-l", reqLang].concat(extraArgs || []);
      let r = runCmd("tesseract", baseArgs, 10000);
      if (!r.ok && wantRu && /failed loading language|error opening data file|traineddata|\brus\b/i.test(String(r.stderr || ""))) {
        const fb = runCmd("tesseract", [imgPath, "stdout", "-l", "eng"].concat(extraArgs || []), 10000);
        if (fb.ok) {
          return {
            ok: true,
            stdout: fb.stdout,
            lang: "eng",
            fallback_lang: "eng",
            warning: "tesseract Russian traineddata ('rus') not installed; fell back to 'eng'. Install tesseract-lang / tesseract-ocr-rus for Cyrillic OCR.",
          };
        }
      }
      return { ok: r.ok, stdout: r.stdout, stderr: r.stderr, lang: reqLang };
    };

    if (view === "ocr") {
      const hasRegion = Number(args.width) > 0 && Number(args.height) > 0;
      const shot = handleObserve(Object.assign({}, args, {
        view: hasRegion ? "crop" : "screenshot",
        only_if_changed: false,
        inline: false,
        save_to_disk: true,
        max_width: 0,
        quality: 0,
        path: undefined,
        save_path: undefined,
        _skipHash: true,
      }));
      if (!shot.ok || !shot.image_path) return shot;
      if (hasBin("tesseract")) {
        const tr = runTesseractWithFallback(shot.image_path, args.lang, []);
        const warns = [shot.warning, tr.warning].filter(Boolean);
        return {
          ok: tr.ok,
          platform,
          view: "ocr",
          lang: tr.lang,
          fallback_lang: tr.fallback_lang || undefined,
          tcc_missing: shot.tcc_missing || undefined,
          warning: warns.length ? warns.join(" ") : undefined,
          path: shot.image_path,
          image_path: shot.image_path,
          text: tr.stdout,
          error: tr.ok ? undefined : tr.stderr,
        };
      }
      return {
        ok: true,
        platform,
        view: "ocr",
        tcc_missing: shot.tcc_missing || undefined,
        warning: shot.warning || undefined,
        path: shot.image_path,
        image_path: shot.image_path,
        text: "",
        hint: "Install tesseract for CLI OCR, or inspect image_path directly.",
      };
    }

    if (view === "clipboard") {
      const text = platform === "darwin"
        ? runCmd("pbpaste", [], 2000, { trim: false }).stdout
        : readLinuxClipboard();
      return { ok: true, platform, view: "clipboard", text: text || "", text_length: (text || "").length };
    }

    if (view === "audio") {
      const res = handleAudioAction({});
      if (platform !== "darwin" && !res.available) {
        return { ok: true, platform, view: "audio", available: false, volume_percent: -1, muted: false };
      }
      return {
        ok: res.ok,
        platform,
        view: "audio",
        available: Boolean(res.available),
        volume_percent: Number.isFinite(res.volume_percent) ? res.volume_percent : -1,
        muted: Boolean(res.muted),
        error: res.ok ? undefined : res.error,
      };
    }

    if (view === "system") {
      const totalMb = Math.round(os.totalmem() / (1024 * 1024));
      const procAvail = getLinuxMemAvailableMb();
      const availMb = procAvail !== null ? procAvail : Math.round(os.freemem() / (1024 * 1024));
      const perms = platform === "darwin" ? checkMacPermissions() : null;
      return {
        ok: true,
        platform,
        view: "system",
        wayland: platform === "linux" ? onWayland() : undefined,
        os: `${os.type()} ${os.release()}`,
        machine: os.hostname(),
        cpu_cores: (os.cpus() || []).length || 1,
        memory_total_mb: totalMb,
        memory_avail_mb: availMb,
        memory_load_pct: totalMb > 0 ? Math.round(((totalMb - availMb) * 100) / totalMb) : 0,
        permissions: perms || undefined,
        monitors: [],
      };
    }

    if (view === "snapshot") {
      const wins = listWindows();
      const ctx = handleObserve({ view: "context" });
      return { ok: true, platform, activeWindow: ctx.activeWindow, windows: wins.windows || [] };
    }

    // Default "uia" view: macOS JXA Accessibility traversal or Linux window list with sequential @eN short refs
    if (platform === "darwin" && (targetWin || hwnd)) {
      const resolved = resolveMacTargetApp(targetWin, hwnd);
      const appQuery = resolved.name || targetWin;
      const targetWinTitle = resolved.hit && resolved.hit.title && resolved.hit.title !== appQuery
        ? String(resolved.hit.title)
        : (targetWin && resolved.name && targetWin.toLowerCase() !== resolved.name.toLowerCase() ? targetWin : "");
      const maxEl = Math.max(1, Math.min(500, Math.round(Number(args.max_elements) || 150)));
      const maxDepth = Math.max(1, Math.min(16, Math.round(Number(args.max_depth) || 8)));
      const interactiveOnly = String(args.mode || "").toLowerCase() === "interactive_only" ? "1" : "0";
      const filterStr = sanitizeStr(args.filter || "", 120);
      const jxa = [
        "function run(argv) {",
        '  var target = String(argv[0] || "").trim();',
        '  var maxEl = Math.max(1, Math.min(500, parseInt(argv[1] || "150", 10) || 150));',
        '  var maxDepth = Math.max(1, Math.min(16, parseInt(argv[2] || "8", 10) || 8));',
        '  var interactiveOnly = argv[3] === "1";',
        '  var filterLow = String(argv[4] || "").trim().toLowerCase();',
        '  var winTitleLow = String(argv[5] || "").trim().toLowerCase();',
        '  var se = Application("System Events");',
        "  var procs = se.processes();",
        "  var tLow = target.toLowerCase();",
        "  var proc = null;",
        "  for (var i = 0; i < procs.length; i += 1) {",
        '    var pn = "";',
        '    try { pn = String(procs[i].name() || ""); } catch (_e) {}',
        "    if (pn.toLowerCase() === tLow) { proc = procs[i]; break; }",
        "    if (!proc && pn.toLowerCase().indexOf(tLow) >= 0) proc = procs[i];",
        "  }",
        '  if (!proc) return JSON.stringify({ error: "Process not found: " + target, items: [] });',
        "  var wins = [];",
        '  try { wins = proc.windows(); } catch (e) { return JSON.stringify({ error: "Accessibility error (-1719): " + String(e), items: [] }); }',
        '  if (!wins || wins.length === 0) return JSON.stringify({ items: [], window_count: 0 });',
        "  var rootWin = wins[0];",
        "  if (winTitleLow && wins.length > 1) {",
        "    var subWin = null;",
        "    for (var wi = 0; wi < wins.length; wi += 1) {",
        '      var wt = "";',
        '      try { wt = String(wins[wi].title() || wins[wi].name() || "").toLowerCase(); } catch (_e) {}',
        "      if (wt === winTitleLow) { rootWin = wins[wi]; subWin = null; break; }",
        "      if (!subWin && wt.indexOf(winTitleLow) >= 0) subWin = wins[wi];",
        "    }",
        "    if (subWin) rootWin = subWin;",
        "  }",
        "  var isMin = false;",
        '  try { isMin = Boolean(rootWin.attributes.byName("AXMinimized").value()); } catch (_e) {}',
        "  var interRe = /button|textfield|textarea|checkbox|radiobutton|popupbutton|combobox|menuitem|tab|link|slider|incrementor|outline|row|cell|toolbar|searchfield|switch/i;",
        "  var out = [];",
        "  var pushEl = function (el) {",
        "    if (out.length >= maxEl) return;",
        '    var role = "", subrole = "", name = "", value = "", pos = [0, 0], sz = [0, 0], isPassword = false;',
        '    try { role = String(el.role() || ""); } catch (_e) { return; }',
        '    try { subrole = String(el.subrole() || ""); } catch (_e) {}',
        '    try { name = String(el.title() || el.description() || el.name() || ""); } catch (_e) {}',
        '    isPassword = role === "AXSecureTextField" || /secure/i.test(role) || /secure/i.test(subrole);',
        '    if (isPassword) { value = "[REDACTED]"; } else { try { var v = el.value(); if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") value = String(v).slice(0, 120); } catch (_e) {} }',
        "    try { pos = el.position() || [0, 0]; } catch (_e) {}",
        "    try { sz = el.size() || [0, 0]; } catch (_e) {}",
        '    var shortRole = role.replace(/^AX/i, "").toLowerCase() || "control";',
        "    if (interactiveOnly && !interRe.test(shortRole)) return;",
        "    if (filterLow && name.toLowerCase().indexOf(filterLow) < 0 && shortRole.indexOf(filterLow) < 0 && value.toLowerCase().indexOf(filterLow) < 0) return;",
        "    var w = Math.round(Number(sz[0]) || 0);",
        "    var h = Math.round(Number(sz[1]) || 0);",
        "    if (w <= 0 && h <= 0 && !name) return;",
        "    out.push({ role: shortRole, axRole: role, name: name.slice(0, 160), value: value || undefined, isPassword: isPassword || undefined, x: Math.round(Number(pos[0]) || 0), y: Math.round(Number(pos[1]) || 0), width: w, height: h });",
        "  };",
        "  var queue = [{ el: rootWin, depth: 0 }];",
        "  var visited = 0;",
        "  var visitCap = Math.min(2500, maxEl * 12);",
        "  while (queue.length > 0 && out.length < maxEl && visited < visitCap) {",
        "    var cur = queue.shift();",
        "    visited += 1;",
        "    if (cur.depth > 0) pushEl(cur.el);",
        "    if (cur.depth >= maxDepth) continue;",
        "    var children = [];",
        "    try { children = cur.el.uiElements() || []; } catch (_e) {}",
        "    for (var ci = 0; ci < children.length && queue.length + visited < visitCap; ci += 1) {",
        "      queue.push({ el: children[ci], depth: cur.depth + 1 });",
        "    }",
        "  }",
        "  if (out.length === 0) {",
        "    var all = [];",
        "    try { all = rootWin.entireContents() || []; } catch (_e) {}",
        "    var lim = Math.min(all.length, maxEl * 4, 1200);",
        "    for (var ai = 0; ai < lim && out.length < maxEl; ai += 1) pushEl(all[ai]);",
        "  }",
        "  if (out.length === 0) return JSON.stringify({ items: [], window_count: wins.length, is_minimized: isMin });",
        "  return JSON.stringify(out);",
        "}",
      ].join("\n");
      const r = runCmd("osascript", ["-l", "JavaScript", "-e", jxa, "--", appQuery, String(maxEl), String(maxDepth), interactiveOnly, filterStr, targetWinTitle], 8000);
      const items = [];
      const byRef = new Map();
      let jxaErr = "";
      let isMinimized = false;
      let winCount = null;
      const rawStr = String(r.stdout || "").trim();
      if (rawStr) {
        try {
          const parsed = JSON.parse(rawStr);
          const arr = Array.isArray(parsed)
            ? parsed
            : (parsed && Array.isArray(parsed.items) ? parsed.items : null);
          if (parsed && !Array.isArray(parsed)) {
            if (parsed.error) jxaErr = appendMacTccHint(String(parsed.error));
            if (parsed.is_minimized === true) isMinimized = true;
            if (typeof parsed.window_count === "number") winCount = parsed.window_count;
          }
          if (arr) {
            arr.forEach((el, idx) => {
              if (!el || typeof el !== "object") return;
              const ref = `e${idx + 1}`;
              const x = Math.round(Number(el.x || 0));
              const y = Math.round(Number(el.y || 0));
              const w = Math.round(Number(el.width || 0));
              const h = Math.round(Number(el.height || 0));
              const role = String(el.role || "control").replace(/^AX/i, "").toLowerCase();
              const name = String(el.name || el.title || "");
              const value = el.value !== undefined && el.value !== null ? String(el.value) : undefined;
              const rec = { ref, id: String(idx + 1), role, name, value, x, y, width: w, height: h, cx: Math.round(x + w / 2), cy: Math.round(y + h / 2) };
              items.push(rec);
              byRef.set(ref, rec);
              byRef.set(String(idx + 1), rec);
            });
          }
        } catch (_e) {}
      }
      setBounded(refsByKey, cacheKey, { items, byRef });
      lastObservedKey = cacheKey;
      const dsl = format === "compact"
        ? items.map((it) => {
            const nm = it.name.replace(/["\\\r\n]+/g, " ").trim().slice(0, 48);
            return nm ? `${it.ref} ${it.role} ${nm} ${it.cx},${it.cy}` : `${it.ref} ${it.role} ${it.cx},${it.cy}`;
          }).join("\n")
        : items.map((it) => `${it.ref} [${it.role}] "${it.name}" (${it.cx},${it.cy} ${it.width}x${it.height})`).join("\n");
      const ok = r.ok && !jxaErr;
      let emptyHint;
      if (ok && items.length === 0) {
        if (isMinimized) {
          emptyHint = "Window appears minimized (AXMinimized=true); call desktop_windows({ action: 'restore', window }) before observing.";
        } else if (winCount === 0) {
          emptyHint = "Process has 0 visible Accessibility windows (may be hidden, minimized to Dock, or missing Accessibility permission in System Settings -> Privacy & Security).";
        } else {
          emptyHint = "Accessibility tree returned 0 elements (GPU/Canvas/game or missing Accessibility TCC permission). Fallback to view: 'screenshot' or view: 'ocr'.";
        }
      }
      return {
        ok,
        platform,
        view: "uia",
        format,
        window: appQuery,
        raw: format === "compact" ? undefined : r.stdout,
        dsl: dsl || undefined,
        ref_count: items.length,
        total_elements: items.length,
        is_minimized: ok && items.length === 0 ? isMinimized : undefined,
        window_rect: resolved.hit ? [resolved.hit.x || 0, resolved.hit.y || 0, resolved.hit.width || 0, resolved.hit.height || 0] : undefined,
        hint: emptyHint,
        error: ok ? undefined : (jxaErr || r.stderr),
      };
    }

    const wins = listWindows();
    const winArr = wins.windows || [];
    const items = [];
    const byRef = new Map();
    const taggedWins = winArr.map((w, idx) => {
      const ref = `e${idx + 1}`;
      const x = Number(w.x || 0);
      const y = Number(w.y || 0);
      const width = Number(w.width || 0);
      const height = Number(w.height || 0);
      const rec = { ref, id: String(idx + 1), role: "window", name: String(w.title || w.process || ""), process: String(w.process || ""), hwnd: w.hwnd, x, y, width, height, cx: Math.round(x + width / 2), cy: Math.round(y + height / 2) };
      items.push(rec);
      byRef.set(ref, rec);
      byRef.set(String(idx + 1), rec);
      return Object.assign({ ref }, w);
    });
    setBounded(refsByKey, cacheKey, { items, byRef });
    lastObservedKey = cacheKey;
    const dsl = format === "compact"
      ? items.map((it) => {
          const nm = it.name.replace(/["\\\r\n]+/g, " ").trim().slice(0, 48);
          return nm ? `${it.ref} Win ${nm} ${it.cx},${it.cy}` : `${it.ref} Win ${it.cx},${it.cy}`;
        }).join("\n")
      : items.map((it) => `${it.ref} [${it.role}] "${it.name}" (${it.cx},${it.cy} ${it.width}x${it.height})`).join("\n");
    return {
      ok: true,
      platform,
      view: "uia",
      format,
      degraded: platform === "linux" ? "windows_only" : undefined,
      hint: platform === "linux" ? "Linux UIA view lists top-level windows only (AT-SPI element tree traversal is not active; use view:'ocr' or view:'screenshot' for in-window UI)." : undefined,
      windows: format === "compact" ? undefined : taggedWins,
      dsl,
      ref_count: items.length,
    };
  };

  const resolveLinuxWindowId = (args, explicitWin) => {
    const expQ = sanitizeStr(explicitWin || "", 160);
    if (expQ) {
      if (/^(?:0x[0-9a-f]+|\d+)$/i.test(expQ)) return expQ;
      if (hasBin("xdotool")) {
        const sr = runCmd("xdotool", ["search", "--onlyvisible", "--name", "--", expQ], 3000);
        if (sr.ok && sr.stdout) {
          const firstLine = sr.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
          if (firstLine) return firstLine;
        }
      }
      return "";
    }
    const rawHwnd = args && args.hwnd != null ? String(args.hwnd).trim() : "";
    if (rawHwnd && /^(?:0x[0-9a-f]+|\d+)$/i.test(rawHwnd)) return rawHwnd;
    const query = sanitizeStr((args && args.window) || "", 160);
    if (!query || !hasBin("xdotool")) return "";
    const sr = runCmd("xdotool", ["search", "--onlyvisible", "--name", "--", query], 3000);
    if (sr.ok && sr.stdout) {
      const firstLine = sr.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (firstLine) return firstLine;
    }
    return "";
  };

  const buildWtypeHotkeyArgs = (comboRaw) => {
    const toks = splitHotkeyTokens(comboRaw);
    if (toks.length === 0) return null;
    const mods = [];
    let mainKey = "";
    for (let i = 0; i < toks.length; i += 1) {
      const rawTok = toks[i].trim();
      const tok = rawTok.length > 1 && rawTok.endsWith(",") ? rawTok.slice(0, -1) : rawTok;
      const low = tok.toLowerCase();
      if (low === "ctrl" || low === "control") mods.push("ctrl");
      else if (low === "alt" || low === "option" || low === "opt") mods.push("alt");
      else if (low === "shift") mods.push("shift");
      else if (low === "super" || low === "meta" || low === "win" || low === "cmd" || low === "command") mods.push("logo");
      else mainKey = tok;
    }
    if (!mainKey) return null;
    const lowMain = mainKey.toLowerCase();
    const mappedKey = Object.prototype.hasOwnProperty.call(X11_KEYSYM_MAP, lowMain)
      ? X11_KEYSYM_MAP[lowMain]
      : (mods.length > 0 && /^[A-Z]$/.test(mainKey) ? lowMain : mainKey);
    const out = [];
    for (const m of mods) out.push("-M", m);
    if (mappedKey.length === 1 && mods.length === 0) out.push("--", mappedKey);
    else out.push("-k", mappedKey);
    for (let i = mods.length - 1; i >= 0; i -= 1) out.push("-m", mods[i]);
    return out;
  };

  const runUnixPointerClick = (x, y, normClickOp, isWayland) => {
    if (platform === "darwin") {
      if (hasBin("cliclick")) {
        const pt = fmtCliclickPt(x, y);
        return runCmd("cliclick", [normClickOp === "double_click" ? `dc:${pt}` : (normClickOp === "right_click" ? `rc:${pt}` : `c:${pt}`)], 4000);
      }
      if (normClickOp === "click") {
        const sr = runCmd("osascript", ["-e", `tell application "System Events" to click at {${x}, ${y}}`], 4000);
        if (sr.ok) return sr;
      }
      return { ok: false, stderr: "Install cliclick (`brew install cliclick`) for coordinate clicks on macOS, or use chrome-devtools / Accessibility." };
    }
    if (isWayland) {
      if (hasBin("ydotool")) {
        const mv = runCmd("ydotool", ["mousemove", "--absolute", "-x", String(x), "-y", String(y)], 4000);
        if (!mv.ok) return mv;
        const code = normClickOp === "right_click" ? "0xC1" : "0xC0";
        const clickArgs = normClickOp === "double_click" ? ["click", "--repeat", "2", code] : ["click", code];
        return runCmd("ydotool", clickArgs, 4000);
      }
      return { ok: false, stderr: "Wayland coordinate click requires 'ydotool' (with ydotoold running). GNOME/KDE Wayland block synthetic pointer input outside xdg-desktop-portal RemoteDesktop." };
    }
    if (!hasBin("xdotool")) {
      return { ok: false, stderr: isHeadlessLinux() ? "No DISPLAY detected (headless session)." : "Install xdotool for coordinate clicks on Linux X11." };
    }
    const btn = normClickOp === "right_click" ? "3" : "1";
    const xArgs = ["mousemove", "--", String(x), String(y), "click"].concat(normClickOp === "double_click" ? ["--repeat", "2", btn] : [btn]);
    return runCmd("xdotool", xArgs, 4000);
  };

  const findOcrWordCenter = (imgPath, query, langRaw, cacheKey) => {
    const wantRu = String(langRaw || "eng").toLowerCase().startsWith("ru");
    const lang = wantRu ? "rus+eng" : "eng";
    let r = runCmd("tesseract", [imgPath, "stdout", "-l", lang, "tsv"], 10000);
    if (!r.ok && wantRu && /failed loading language|error opening data file|traineddata|\brus\b/i.test(String(r.stderr || ""))) {
      r = runCmd("tesseract", [imgPath, "stdout", "-l", "eng", "tsv"], 10000);
    }
    if (!r.ok) return { ok: false, error: r.stderr || "tesseract tsv failed" };
    const qLow = String(query || "").trim().toLowerCase();
    const qWords = qLow.split(/\s+/).filter(Boolean);
    if (qWords.length === 0) return { ok: false, error: "Empty OCR query" };
    const words = [];
    const lines = String(r.stdout || "").split(/\r?\n/);
    for (let li = 1; li < lines.length; li += 1) {
      const cols = lines[li].split("\t");
      if (cols.length < 12) continue;
      const txt = String(cols[11] || "").trim();
      if (!txt) continue;
      const left = Number(cols[6]);
      const top = Number(cols[7]);
      const w = Number(cols[8]);
      const h = Number(cols[9]);
      if (![left, top, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;
      words.push({ txt, low: txt.toLowerCase(), left, top, w, h });
    }
    let hitBox = null;
    if (qWords.length === 1) {
      const hit = words.find((wd) => wd.low === qLow) || words.find((wd) => wd.low.includes(qLow));
      if (hit) hitBox = { x: hit.left + hit.w / 2, y: hit.top + hit.h / 2, text: hit.txt };
    } else {
      for (let i = 0; i + qWords.length <= words.length; i += 1) {
        const slice = words.slice(i, i + qWords.length);
        const joined = slice.map((w) => w.low).join(" ");
        if (joined === qLow || joined.includes(qLow)) {
          const minX = Math.min(...slice.map((w) => w.left));
          const minY = Math.min(...slice.map((w) => w.top));
          const maxX = Math.max(...slice.map((w) => w.left + w.w));
          const maxY = Math.max(...slice.map((w) => w.top + w.h));
          hitBox = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, text: slice.map((w) => w.txt).join(" ") };
          break;
        }
      }
    }
    if (!hitBox) return { ok: false, error: `OCR text '${query}' not found on screen.` };
    const mapped = translateCoordUnix(hitBox.x, hitBox.y, "image", cacheKey, null, false);
    if (mapped.error) return { ok: false, error: mapped.detail || mapped.error };
    return { ok: true, x: mapped.x, y: mapped.y, text: hitBox.text };
  };

  const handleRun = (args) => {
    const steps = [];
    if (Array.isArray(args.actions) && args.actions.length > 0) {
      for (const a of args.actions) {
        if (!a || typeof a !== "object") continue;
        const op = String(a.op || a.type || a.action || "").toLowerCase();
        if (!op) continue;
        const stArgs = [];
        if (a.ref) stArgs.push(String(a.ref));
        else if (a.id) stArgs.push(`@${a.id}`);
        if (op === "type" || op === "keys") {
          stArgs.push(String(a.text ?? a.value ?? ""));
          if (a.enter) stArgs.push("enter");
        } else if (op === "click" || op === "double_click" || op === "dblclick" || op === "dclick" || op === "right_click" || op === "rclick" || op === "hover") {
          if (!a.ref && !a.id) stArgs.push(String(a.x ?? 0), String(a.y ?? 0));
        } else if (op === "hotkey" || op === "key") {
          const comboVal = a.keys ?? a.combo ?? a.key ?? a.text ?? a.value ?? "";
          if (Array.isArray(comboVal)) stArgs.push(comboVal.map(String).join("+"));
          else stArgs.push(String(comboVal));
        } else if (op === "volume" || op === "vol") {
          stArgs.push(String(a.volume ?? a.value ?? a.level ?? "50"));
        } else if (op === "mute") {
          if (a.toggle_mute === true) stArgs.push("toggle");
          else if (a.mute !== undefined && a.mute !== null) stArgs.push(String(a.mute));
          else stArgs.push("toggle");
        } else if (op === "media") {
          const mediaCmd = (a.op === "media" || a.type === "media") && a.action ? a.action : (a.sub ?? a.command ?? a.media ?? "play");
          stArgs.push(String(mediaCmd));
        } else if (op === "sleep") {
          stArgs.push(String(a.ms ?? a.timeout_ms ?? a.duration_ms ?? 150));
        } else if (op === "wait_settle") {
          stArgs.push(String(a.timeout_ms ?? a.ms ?? 1500));
        } else if (op === "wait") {
          const wq = a.window ?? a.target ?? a.query ?? "";
          if (wq) {
            stArgs.push(String(wq));
            if (a.timeout_ms != null || a.ms != null) stArgs.push(String(a.timeout_ms ?? a.ms));
          } else {
            stArgs.push(String(a.ms ?? a.timeout_ms ?? 150));
          }
        } else if (op === "expect_text" || op === "assert" || op === "assert_text" || op === "wait_text_gone" || op === "expect_window" || op === "wait_window" || op === "wait_win" || op === "expect_element" || op === "wait_ocr") {
          stArgs.push(String(a.expect ?? a.text ?? a.name ?? a.query ?? a.window ?? a.target ?? ""));
          if (a.timeout_ms != null || a.ms != null) stArgs.push(String(a.timeout_ms ?? a.ms));
        } else if (op === "click_name" || op === "click_ocr") {
          stArgs.push(String(a.name ?? a.text ?? a.query ?? a.target ?? ""));
        } else if (op === "scroll") {
          const delta = a.delta_y ?? a.delta ?? a.amount ?? -3;
          if (!a.ref && !a.id && a.x != null && a.y != null) {
            stArgs.push(String(a.x), String(a.y), String(delta));
            steps.push({ op, args: stArgs, coord_space: a.coord_space, explicit_xy_delta: true });
            continue;
          }
          stArgs.push(String(delta));
        } else if (op === "drag") {
          if (a.from_ref && a.to_ref) {
            stArgs.length = 0;
            stArgs.push(String(a.from_ref), String(a.to_ref));
          } else if ((a.ref || a.id) && (a.target_ref || a.to_ref)) {
            stArgs.push(String(a.target_ref || a.to_ref));
          } else {
            stArgs.push(String(a.x1 ?? a.x ?? 0), String(a.y1 ?? a.y ?? 0), String(a.x2 ?? 0), String(a.y2 ?? 0));
          }
        } else if (op === "wait_change") {
          stArgs.push(String(a.timeout_ms ?? a.ms ?? 3000));
        } else if (a.target || a.window || a.url) {
          stArgs.push(String(a.target || a.window || a.url));
        }
        steps.push({ op, args: stArgs, coord_space: a.coord_space });
      }
    }
    if (typeof args.script === "string" && args.script.trim()) {
      const parsedScript = parseDslScript(args.script);
      for (const s of parsedScript) steps.push(s);
    }
    if (steps.length === 0) return { ok: false, error: "Empty script" };

    const bg = args.background !== false;
    const defaultCoordSpace = sanitizeStr(args.coord_space || "screen", 20).toLowerCase();
    const isWayland = onWayland();
    let boundWinId = platform === "linux" ? resolveLinuxWindowId(args, "") : "";
    let boundWinName = sanitizeStr(args.window || "", 160);
    let boundHwndRaw = sanitizeStr(args && args.hwnd != null ? String(args.hwnd) : "", 40);
    const getActiveCacheKey = () => boundWinId || boundHwndRaw || boundWinName.toLowerCase() || lastObservedKey || "__default__";
    const getActiveRefsEntry = () => {
      const activeKey = getActiveCacheKey();
      const hasExplicit = Boolean(boundWinId || boundHwndRaw || boundWinName);
      return hasExplicit ? refsByKey.get(activeKey) : (refsByKey.get(activeKey) || refsByKey.get(lastObservedKey));
    };
    let cacheKey = getActiveCacheKey();
    const refreshCacheKey = () => { cacheKey = getActiveCacheKey(); return cacheKey; };
    const findBoundWinRect = () => {
      try {
        const wl = listWindows();
        const arr = (wl && Array.isArray(wl.windows)) ? wl.windows : [];
        if (boundWinId) {
          const parsedBound = normalizeX11Id(boundWinId);
          const hit = arr.find((w) => {
            if (!w) return false;
            const wp = normalizeX11Id(w.hwnd);
            if (parsedBound && wp && parsedBound.num === wp.num) return true;
            return String(w.hwnd || "").toLowerCase() === boundWinId.toLowerCase();
          });
          if (hit) return hit;
        }
        if (boundWinName) {
          const low = boundWinName.toLowerCase();
          const hit = arr.find((w) => String(w.title || "").toLowerCase().includes(low) || String(w.process || "").toLowerCase().includes(low));
          if (hit) return hit;
        }
      } catch (_e) {}
      return null;
    };
    if (!bg && (boundWinName || (args && args.hwnd))) {
      handleWindows({ action: "focus", window: boundWinName, hwnd: args.hwnd });
    }
    const hasBoundWindow = () => Boolean(boundWinId || boundHwndRaw || boundWinName);
    const results = [];
    const stopOnError = args.stop_on_error !== false;
    let aborted = false;
    const WINDOWS_ONLY_OPS = new Set(["toggle", "select", "scroll_into_view", "fill_dialog", "click_id"]);

    for (let i = 0; i < steps.length && (!stopOnError || !aborted); i += 1) {
      if (stopOnError && results.length > 0 && results[results.length - 1] && results[results.length - 1].ok === false) {
        aborted = true;
        break;
      }
      const st = steps[i];
      const stepCs = st.coord_space || defaultCoordSpace;
      if (WINDOWS_ONLY_OPS.has(st.op)) {
        results.push({
          step: i + 1,
          op: st.op,
          ok: false,
          windows_only: true,
          error: `DSL op '${st.op}' requires Windows UIA3 and is not supported on ${platform}.`,
        });
      } else if (st.op === "open" || st.op === "launch") {
        const target = st.args[0] || "";
        const extra = st.args.slice(1);
        const lres = launchTarget(target, extra, bg);
        if (lres.ok && target && !/^(?:https?|steam|about):/i.test(stripOuterQuotesGlobal(target))) {
          boundWinName = sanitizeStr(lres.matched || target, 160);
          boundHwndRaw = "";
          boundWinId = platform === "linux" ? resolveLinuxWindowId({}, boundWinName) : "";
          refreshCacheKey();
        }
        results.push(Object.assign({ step: i + 1, op: st.op }, lres));
      } else if (st.op === "goto" || st.op === "new_tab") {
        const check = validateGotoUrl(st.args.join(" "));
        if (!check.ok) {
          results.push({ step: i + 1, op: st.op, ok: false, error: check.error });
        } else {
          results.push(Object.assign({ step: i + 1, op: st.op }, launchTarget(check.url, [], bg)));
        }
      } else if (st.op === "switch" || st.op === "focus") {
        let wq = st.args.join(" ");
        let switchedHwnd = "";
        if (st.args.length === 1 && isExplicitRefTok(st.args[0])) {
          const hitRef = resolveUnixRef(cacheKey, st.args[0]);
          if (!hitRef) {
            results.push({ step: i + 1, op: st.op, ok: false, error: `Ref ${st.args[0]} not found in snapshot`, suggestions: findFuzzySuggestionsUnix(cacheKey, st.args[0], 3) });
            aborted = true;
            continue;
          }
          wq = hitRef.process || hitRef.name || String(hitRef.hwnd || "");
          if (hitRef.hwnd) switchedHwnd = String(hitRef.hwnd);
        }
        boundWinName = wq;
        boundHwndRaw = switchedHwnd;
        boundWinId = platform === "linux" ? (switchedHwnd || resolveLinuxWindowId({}, wq)) : "";
        refreshCacheKey();
        if (bg) {
          results.push({ step: i + 1, op: st.op, ok: true, background: true, background_bound: true, window: wq, windowId: boundWinId || undefined });
        } else {
          results.push(Object.assign({ step: i + 1, op: st.op }, handleWindows({ action: "focus", window: wq, hwnd: switchedHwnd || undefined })));
        }
      } else if (st.op === "read") {
        const tok = st.args[0] || "";
        const hitRef = resolveUnixRef(cacheKey, tok);
        if (!hitRef) {
          results.push({ step: i + 1, op: "read", ok: false, error: `Ref ${tok} not found in snapshot`, suggestions: findFuzzySuggestionsUnix(cacheKey, tok, 3) });
          aborted = true;
        } else {
          results.push({ step: i + 1, op: "read", ok: true, ref: hitRef.ref, text: hitRef.value || hitRef.name || "", name: hitRef.name || "", role: hitRef.role || "control" });
        }
      } else if (st.op === "type" || st.op === "keys") {
        let argOffset = 0;
        let hitRef = null;
        if (st.args.length >= 2 && isExplicitRefTok(st.args[0])) {
          hitRef = resolveUnixRef(cacheKey, st.args[0]);
          if (!hitRef) {
            results.push({ step: i + 1, op: st.op, ok: false, error: `Ref ${st.args[0]} not found in snapshot`, suggestions: findFuzzySuggestionsUnix(cacheKey, st.args[0], 3) });
            aborted = true;
            continue;
          }
          if (hitRef.hwnd && platform === "linux") { boundWinId = String(hitRef.hwnd); refreshCacheKey(); }
          argOffset = 1;
        }
        const text = st.args[argOffset] || "";
        const sendEnter = st.args.slice(argOffset + 1).some((x) => x.toLowerCase() === "enter");
        if (platform === "darwin") {
          if (bg) {
            results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: false, background: true, error: "Background mode refused global macOS System Events keystroke (AX background input unavailable without hijacking user's active app). Pass background: false for foreground typing." });
          } else {
            if (hitRef && Number.isFinite(hitRef.cx) && Number.isFinite(hitRef.cy) && (hitRef.width > 0 || hitRef.height > 0 || hitRef.cx > 0 || hitRef.cy > 0)) {
              const focusClick = runUnixPointerClick(hitRef.cx, hitRef.cy, "click", false);
              if (!focusClick.ok) {
                results.push({ step: i + 1, op: st.op, ref: hitRef.ref, ok: false, x: hitRef.cx, y: hitRef.cy, error: `Failed to focus ${hitRef.ref} before typing: ${focusClick.stderr}` });
                continue;
              }
              sleepSyncMs(40);
            }
            if (/[^\x20-\x7e]/.test(text)) {
              // Non-ASCII (e.g. Cyrillic) — paste via pbcopy + layout-independent Cmd+V (key code 9), preserve exact clipboard whitespace, wait before restore
              const prevClip = runCmd("pbpaste", [], 1500, { trim: false });
              try {
                execSyncFn("pbcopy", [], { input: text, encoding: "utf8", timeout: 2500, stdio: ["pipe", "ignore", "ignore"], env: envObj });
                const r = runCmd("osascript", ["-e", 'tell application "System Events" to key code 9 using {command down}' + (sendEnter ? '\ntell application "System Events" to key code 36' : "")], 5000);
                sleepSyncMs(120);
                results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: r.ok, method: "pbcopy+cmd-v", error: r.ok ? undefined : r.stderr });
              } catch (err) {
                results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: false, error: err && err.message ? err.message : String(err) });
              } finally {
                if (prevClip.ok) {
                  try { execSyncFn("pbcopy", [], { input: prevClip.stdout, encoding: "utf8", timeout: 1500, stdio: ["pipe", "ignore", "ignore"], env: envObj }); } catch (_e) {}
                }
              }
            } else {
              const r = runCmd("osascript", ["-e", `tell application "System Events" to keystroke "${escapeAppleScript(text)}"` + (sendEnter ? '\ntell application "System Events" to key code 36' : "")], 5000);
              results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: r.ok, error: r.ok ? undefined : r.stderr });
            }
          }
        } else {
          if (bg) {
            if (isWayland || !hasBin("xdotool") || !boundWinId) {
              results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: false, background: true, error: isWayland ? "Background targeted typing is unavailable on Wayland; pass background: false if foreground typing is acceptable." : "Background mode requires a target X11 window (pass window/hwnd or switch \"App\") with xdotool, or pass background: false." });
            } else {
              const r = runCmd("xdotool", ["type", "--window", boundWinId, "--clearmodifiers", "--", text], 5000);
              if (r.ok && sendEnter) runCmd("xdotool", ["key", "--window", boundWinId, "--", "Return"], 3000);
              results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: r.ok, background: true, windowId: boundWinId, error: r.ok ? undefined : r.stderr });
            }
          } else {
            if (hitRef && hitRef.role !== "window" && Number.isFinite(hitRef.cx) && Number.isFinite(hitRef.cy)) {
              const fc = runUnixPointerClick(hitRef.cx, hitRef.cy, "click", isWayland);
              if (!fc.ok) {
                results.push({ step: i + 1, op: st.op, ref: hitRef.ref, ok: false, error: `Failed to focus ${hitRef.ref} before typing: ${fc.stderr}` });
                continue;
              }
              sleepSyncMs(35);
            }
            if (isWayland) {
              if (hasBin("wtype")) {
                const r = runCmd("wtype", ["--", text], 5000);
                if (r.ok && sendEnter) runCmd("wtype", ["-k", "Return"], 3000);
                results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: r.ok, backend: "wtype", error: r.ok ? undefined : r.stderr });
              } else if (hasBin("ydotool")) {
                // ydotool type only handles US ASCII scancodes; paste non-ASCII (e.g. Cyrillic) via wl-copy + Ctrl+V
                if (/[^\x20-\x7e]/.test(text) && (hasBin("wl-copy") || hasBin("xclip") || hasBin("xsel"))) {
                  const prevClip = readLinuxClipboardResult();
                  let wrote = false;
                  let pasted = { ok: false, stderr: "Clipboard write failed" };
                  try {
                    wrote = writeLinuxClipboard(text);
                    if (wrote) {
                      pasted = runCmd("ydotool", ["key", "29:1", "47:1", "47:0", "29:0"], 4000);
                      // Allow async Wayland selection transfer to settle BEFORE pressing Return or restoring clipboard
                      sleepSyncMs(120);
                      if (pasted.ok && sendEnter) runCmd("ydotool", ["key", "28:1", "28:0"], 3000);
                    }
                  } finally {
                    if (wrote && prevClip.ok) {
                      try { writeLinuxClipboard(prevClip.text); } catch (_e) {}
                    }
                  }
                  results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: pasted.ok, backend: "ydotool", method: "clipboard+ctrl-v", error: pasted.ok ? undefined : pasted.stderr });
                } else {
                  const r = runCmd("ydotool", ["type", "--", text], 5000);
                  if (r.ok && sendEnter) runCmd("ydotool", ["key", "28:1", "28:0"], 3000);
                  results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: r.ok, backend: "ydotool", error: r.ok ? undefined : r.stderr });
                }
              } else {
                results.push({ step: i + 1, op: st.op, ok: false, error: "Wayland typing requires 'wtype' (wlroots/Hyprland/Sway) or 'ydotool' (with ydotoold). GNOME/KDE Wayland restrict synthetic input outside xdg-desktop-portal." });
              }
            } else {
              // X11: NEVER select wtype! Use layout-independent clipboard paste for non-ASCII (e.g. Cyrillic) when xclip/xsel exists.
              if (/[^\x20-\x7e]/.test(text) && (hasBin("xclip") || hasBin("xsel")) && hasBin("xdotool")) {
                const prevClip = readLinuxClipboardResult();
                let wrote = false;
                let pasted = { ok: false, stderr: "Clipboard write failed" };
                try {
                  wrote = writeLinuxClipboard(text);
                  if (wrote) {
                    pasted = runCmd("xdotool", ["key", "--clearmodifiers", "--", "ctrl+v"], 4000);
                    // Allow async X11 selection transfer to settle BEFORE pressing Return or restoring clipboard
                    sleepSyncMs(120);
                    if (pasted.ok && sendEnter) runCmd("xdotool", ["key", "--", "Return"], 3000);
                  }
                } finally {
                  if (wrote && prevClip.ok) {
                    try { writeLinuxClipboard(prevClip.text); } catch (_e) {}
                  }
                }
                results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: pasted.ok, backend: "xdotool", method: "clipboard+ctrl-v", error: pasted.ok ? undefined : pasted.stderr });
              } else {
                const r = runCmd("xdotool", ["type", "--clearmodifiers", "--", text], 5000);
                if (r.ok && sendEnter && hasBin("xdotool")) runCmd("xdotool", ["key", "--", "Return"], 3000);
                results.push({ step: i + 1, op: st.op, ref: hitRef ? hitRef.ref : undefined, ok: r.ok, backend: "xdotool", error: r.ok ? undefined : r.stderr });
              }
            }
          }
        }
      } else if (st.op === "hotkey" || st.op === "key") {
        const combo = st.args.join(" ");
        if (platform === "darwin") {
          if (bg) {
            results.push({ step: i + 1, op: st.op, ok: false, background: true, combo, error: "Background mode refused global macOS System Events hotkey (would hit user's active app). Pass background: false for foreground hotkeys." });
          } else {
            const script = buildMacHotkeyAppleScript(combo);
            const r = script
              ? runCmd("osascript", ["-e", script], 4000)
              : { ok: false, stderr: `Invalid hotkey: ${combo}` };
            results.push({ step: i + 1, op: st.op, ok: r.ok, combo, script, error: r.ok ? undefined : r.stderr });
          }
        } else {
          const normCombo = normalizeX11Hotkey(combo);
          if (bg) {
            if (isWayland || !hasBin("xdotool") || !boundWinId) {
              results.push({ step: i + 1, op: st.op, ok: false, background: true, combo, error: isWayland ? "Background targeted hotkey is unavailable on Wayland; pass background: false." : "Background mode requires a bound X11 window (pass window/hwnd or switch \"App\") with xdotool, or pass background: false." });
            } else {
              const r = normCombo ? runCmd("xdotool", ["key", "--window", boundWinId, "--", normCombo], 4000) : { ok: false, stderr: `Invalid hotkey: ${combo}` };
              results.push({ step: i + 1, op: st.op, ok: r.ok, background: true, windowId: boundWinId, combo, error: r.ok ? undefined : r.stderr });
            }
          } else if (isWayland) {
            if (hasBin("wtype")) {
              const wArgs = buildWtypeHotkeyArgs(combo);
              const r = wArgs ? runCmd("wtype", wArgs, 4000) : { ok: false, stderr: `Invalid hotkey: ${combo}` };
              results.push({ step: i + 1, op: st.op, ok: r.ok, backend: "wtype", combo, error: r.ok ? undefined : r.stderr });
            } else if (hasBin("ydotool")) {
              const yArgs = buildYdotoolHotkeyArgs(combo);
              const r = yArgs ? runCmd("ydotool", yArgs, 4000) : { ok: false, stderr: `Unsupported ydotool hotkey: ${combo}` };
              results.push({ step: i + 1, op: st.op, ok: r.ok, backend: "ydotool", combo, error: r.ok ? undefined : r.stderr });
            } else {
              results.push({ step: i + 1, op: st.op, ok: false, combo, error: "Wayland foreground hotkey requires 'wtype' (wlroots/Hyprland/Sway) or 'ydotool' (with ydotoold). GNOME/KDE Wayland restrict synthetic keyboard input outside xdg-desktop-portal." });
            }
          } else {
            const r = normCombo ? runCmd("xdotool", ["key", "--", normCombo], 4000) : { ok: false, stderr: `Invalid hotkey: ${combo}` };
            results.push({ step: i + 1, op: st.op, ok: r.ok, combo, error: r.ok ? undefined : r.stderr });
          }
        }
      } else if (st.op === "click" || st.op === "double_click" || st.op === "dblclick" || st.op === "dclick" || st.op === "right_click" || st.op === "rclick") {
        const normClickOp = (st.op === "dblclick" || st.op === "dclick") ? "double_click" : (st.op === "rclick" ? "right_click" : st.op);
        let x;
        let y;
        let usedRef;
        if (st.args.length >= 1 && isExplicitRefTok(st.args[0])) {
          const hitRef = resolveUnixRef(cacheKey, st.args[0]);
          if (!hitRef) {
            results.push({ step: i + 1, op: normClickOp, ok: false, error: `Ref ${st.args[0]} not found in snapshot`, suggestions: findFuzzySuggestionsUnix(cacheKey, st.args[0], 3) });
            aborted = true;
            continue;
          }
          x = hitRef.cx;
          y = hitRef.cy;
          usedRef = hitRef.ref;
        } else {
          const mapped = translateCoordUnix(st.args[0] || 0, st.args[1] || 0, stepCs, cacheKey, stepCs === "screen" ? null : findBoundWinRect(), hasBoundWindow());
          if (mapped.error) {
            results.push({ step: i + 1, op: normClickOp, ok: false, error: mapped.error, detail: mapped.detail });
            continue;
          }
          x = mapped.x;
          y = mapped.y;
        }
        if (bg) {
          results.push({
            step: i + 1,
            op: normClickOp,
            ref: usedRef,
            ok: false,
            background: true,
            x,
            y,
            error: platform === "darwin"
              ? "Background mode refused physical cursor click on macOS (cliclick moves mouse). Pass background: false for foreground clicks."
              : (isWayland
                  ? "Background targeted clicks are unavailable on Wayland; pass background: false."
                  : "Background coordinate clicks (x,y) are unsupported on Linux X11 xdotool without moving the physical mouse cursor. Pass background: false for foreground coordinate clicks."),
          });
        } else {
          const r = runUnixPointerClick(x, y, normClickOp, isWayland);
          results.push({ step: i + 1, op: normClickOp, ref: usedRef, ok: r.ok, x, y, error: r.ok ? undefined : r.stderr });
        }
      } else if (st.op === "hover") {
        let x;
        let y;
        let usedRef;
        if (st.args.length >= 1 && isExplicitRefTok(st.args[0])) {
          const hitRef = resolveUnixRef(cacheKey, st.args[0]);
          if (!hitRef) {
            results.push({ step: i + 1, op: "hover", ok: false, error: `Ref ${st.args[0]} not found in snapshot`, suggestions: findFuzzySuggestionsUnix(cacheKey, st.args[0], 3) });
            aborted = true;
            continue;
          }
          x = hitRef.cx; y = hitRef.cy; usedRef = hitRef.ref;
        } else {
          const mapped = translateCoordUnix(st.args[0] || 0, st.args[1] || 0, stepCs, cacheKey, stepCs === "screen" ? null : findBoundWinRect(), hasBoundWindow());
          if (mapped.error) {
            results.push({ step: i + 1, op: "hover", ok: false, error: mapped.error, detail: mapped.detail });
            continue;
          }
          x = mapped.x; y = mapped.y;
        }
        if (bg) {
          results.push({ step: i + 1, op: "hover", ref: usedRef, ok: false, background: true, x, y, error: `Background mode refused physical cursor move on ${platform}. Pass background: false for hover.` });
        } else if (platform === "darwin") {
          const r = hasBin("cliclick")
            ? runCmd("cliclick", [`m:${fmtCliclickPt(x, y)}`], 4000)
            : { ok: false, stderr: "Install cliclick (`brew install cliclick`) for hover on macOS." };
          results.push({ step: i + 1, op: "hover", ref: usedRef, ok: r.ok, x, y, error: r.ok ? undefined : r.stderr });
        } else if (isWayland) {
          const r = hasBin("ydotool")
            ? runCmd("ydotool", ["mousemove", "--absolute", "-x", String(x), "-y", String(y)], 4000)
            : { ok: false, stderr: "Wayland hover requires 'ydotool' (with ydotoold)." };
          results.push({ step: i + 1, op: "hover", ref: usedRef, ok: r.ok, x, y, error: r.ok ? undefined : r.stderr });
        } else {
          const r = runCmd("xdotool", ["mousemove", "--", String(x), String(y)], 4000);
          results.push({ step: i + 1, op: "hover", ref: usedRef, ok: r.ok, x, y, error: r.ok ? undefined : r.stderr });
        }
      } else if (st.op === "scroll") {
        let delta = -3;
        let sx = null;
        let sy = null;
        let usedRef;
        if (st.args.length >= 1 && isExplicitRefTok(st.args[0])) {
          const hitRef = resolveUnixRef(cacheKey, st.args[0]);
          if (!hitRef) {
            results.push({ step: i + 1, op: "scroll", ok: false, error: `Ref ${st.args[0]} not found in snapshot`, suggestions: findFuzzySuggestionsUnix(cacheKey, st.args[0], 3) });
            aborted = true;
            continue;
          }
          sx = hitRef.cx; sy = hitRef.cy; usedRef = hitRef.ref;
          const dVal = Number(st.args[1]);
          delta = Number.isFinite(dVal) ? Math.round(dVal) : -3;
        } else if (st.args.length >= 3) {
          const n1 = Number(st.args[0]);
          const n3 = Number(st.args[2]);
          const isLegacyDeltaFirst = !st.explicit_xy_delta && Number.isFinite(n1) && Number.isFinite(n3) && n1 !== 0 && Math.abs(n1) <= 60 && Math.abs(n3) > 60;
          if (!isLegacyDeltaFirst) {
            const mapped = translateCoordUnix(st.args[0], st.args[1], stepCs, cacheKey, stepCs === "screen" ? null : findBoundWinRect(), hasBoundWindow());
            if (mapped.error) {
              results.push({ step: i + 1, op: "scroll", ok: false, error: mapped.error, detail: mapped.detail });
              continue;
            }
            sx = mapped.x; sy = mapped.y;
            delta = Number.isFinite(n3) ? Math.round(n3) : -3;
          } else {
            delta = Math.round(n1);
            const mapped = translateCoordUnix(st.args[1], st.args[2], stepCs, cacheKey, stepCs === "screen" ? null : findBoundWinRect(), hasBoundWindow());
            if (mapped.error) {
              results.push({ step: i + 1, op: "scroll", ok: false, error: mapped.error, detail: mapped.detail });
              continue;
            }
            sx = mapped.x; sy = mapped.y;
          }
        } else {
          const dVal = Number(st.args[0]);
          delta = Number.isFinite(dVal) ? Math.round(dVal) : -3;
        }
        if (bg) {
          results.push({ step: i + 1, op: "scroll", ref: usedRef, ok: false, background: true, delta, error: `Background scroll is unsupported on ${platform}. Pass background: false for foreground scroll.` });
        } else if (platform === "darwin") {
          if (sx !== null && sy !== null && hasBin("cliclick")) runCmd("cliclick", [`m:${fmtCliclickPt(sx, sy)}`], 3000);
          const jxa = `ObjC.import("CoreGraphics"); const ev = $.CGEventCreateScrollWheelEvent($(), $.kCGScrollEventUnitLine, 1, ${delta}); $.CGEventPost($.kCGHIDEventTap, ev);`;
          const r = runCmd("osascript", ["-l", "JavaScript", "-e", jxa], 4000);
          results.push({ step: i + 1, op: "scroll", ref: usedRef, ok: r.ok, delta, error: r.ok ? undefined : r.stderr });
        } else if (isWayland) {
          if (hasBin("ydotool")) {
            if (sx !== null && sy !== null) runCmd("ydotool", ["mousemove", "--absolute", "-x", String(sx), "-y", String(sy)], 3000);
            const r = runCmd("ydotool", ["mousemove", "--wheel", "-x", "0", "-y", String(delta)], 4000);
            results.push({ step: i + 1, op: "scroll", ref: usedRef, ok: r.ok, delta, error: r.ok ? undefined : r.stderr });
          } else {
            results.push({ step: i + 1, op: "scroll", ok: false, delta, error: "Wayland scroll requires 'ydotool' (with ydotoold)." });
          }
        } else {
          const btn = delta >= 0 ? "4" : "5";
          const count = Math.max(1, Math.min(50, Math.abs(delta) || 1));
          const xArgs = sx !== null && sy !== null
            ? ["mousemove", "--", String(sx), String(sy), "click", "--repeat", String(count), btn]
            : ["click", "--repeat", String(count), btn];
          const r = runCmd("xdotool", xArgs, 4000);
          results.push({ step: i + 1, op: "scroll", ref: usedRef, ok: r.ok, delta, error: r.ok ? undefined : r.stderr });
        }
      } else if (st.op === "drag") {
        let x1; let y1; let x2; let y2;
        if (st.args.length >= 2 && isExplicitRefTok(st.args[0]) && isExplicitRefTok(st.args[1])) {
          const r1 = resolveUnixRef(cacheKey, st.args[0]);
          const r2 = resolveUnixRef(cacheKey, st.args[1]);
          if (!r1 || !r2) {
            const miss = !r1 ? st.args[0] : st.args[1];
            results.push({ step: i + 1, op: "drag", ok: false, error: `Ref ${miss} not found in snapshot`, suggestions: findFuzzySuggestionsUnix(cacheKey, miss, 3) });
            aborted = true;
            continue;
          }
          x1 = r1.cx; y1 = r1.cy; x2 = r2.cx; y2 = r2.cy;
        } else {
          const wr = stepCs === "screen" ? null : findBoundWinRect();
          const boundNow = hasBoundWindow();
          const p1 = translateCoordUnix(st.args[0] || 0, st.args[1] || 0, stepCs, cacheKey, wr, boundNow);
          const p2 = p1.error ? p1 : translateCoordUnix(st.args[2] || 0, st.args[3] || 0, stepCs, cacheKey, wr, boundNow);
          if (p2.error) {
            results.push({ step: i + 1, op: "drag", ok: false, error: p2.error, detail: p2.detail });
            continue;
          }
          x1 = p1.x; y1 = p1.y; x2 = p2.x; y2 = p2.y;
        }
        if (bg) {
          results.push({ step: i + 1, op: "drag", ok: false, background: true, error: `Background drag is unsupported on ${platform} (would move physical cursor). Pass background: false for foreground drag.` });
        } else if (platform === "darwin") {
          const r = hasBin("cliclick")
            ? runCmd("cliclick", [`dd:${fmtCliclickPt(x1, y1)}`, `du:${fmtCliclickPt(x2, y2)}`], 5000)
            : { ok: false, stderr: "Install cliclick (`brew install cliclick`) for drag on macOS." };
          results.push({ step: i + 1, op: "drag", ok: r.ok, from: [x1, y1], to: [x2, y2], error: r.ok ? undefined : r.stderr });
        } else if (isWayland) {
          if (hasBin("ydotool")) {
            let buttonDown = false;
            let dragRes = { ok: false, stderr: "ydotool drag failed" };
            try {
              const r1 = runCmd("ydotool", ["mousemove", "--absolute", "-x", String(x1), "-y", String(y1)], 3000);
              if (!r1.ok) {
                dragRes = r1;
              } else {
                const r2 = runCmd("ydotool", ["click", "0x40"], 2000);
                if (!r2.ok) {
                  dragRes = r2;
                } else {
                  buttonDown = true;
                  const r3 = runCmd("ydotool", ["mousemove", "--absolute", "-x", String(x2), "-y", String(y2)], 3000);
                  const r4 = runCmd("ydotool", ["click", "0x80"], 2000);
                  buttonDown = false;
                  dragRes = r3.ok ? r4 : r3;
                }
              }
            } finally {
              if (buttonDown) {
                try { runCmd("ydotool", ["click", "0x80"], 2000); } catch (_e) {}
              }
            }
            results.push({ step: i + 1, op: "drag", ok: dragRes.ok, from: [x1, y1], to: [x2, y2], error: dragRes.ok ? undefined : dragRes.stderr });
          } else {
            results.push({ step: i + 1, op: "drag", ok: false, error: "Wayland drag requires 'ydotool' (with ydotoold)." });
          }
        } else {
          const r = runCmd("xdotool", ["mousemove", "--", String(x1), String(y1), "mousedown", "1", "mousemove", "--", String(x2), String(y2), "mouseup", "1"], 5000);
          results.push({ step: i + 1, op: "drag", ok: r.ok, from: [x1, y1], to: [x2, y2], error: r.ok ? undefined : r.stderr });
        }
      } else if (st.op === "click_name") {
        const label = String(st.args.join(" ") || "").trim();
        if (!label) {
          results.push({ step: i + 1, op: "click_name", ok: false, error: "click_name requires a target label." });
          continue;
        }
        let entry = getActiveRefsEntry();
        if (!entry || !entry.items || entry.items.length === 0) {
          handleObserve({ view: "uia", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined });
          refreshCacheKey();
          entry = getActiveRefsEntry();
        }
        const items = entry && Array.isArray(entry.items) ? entry.items : [];
        const qLow = label.toLowerCase();
        const exact = items.find((it) => String(it.name || "").toLowerCase() === qLow)
          || items.find((it) => String(it.name || "").toLowerCase().includes(qLow));
        if (!exact) {
          results.push({ step: i + 1, op: "click_name", ok: false, query: label, error: `Element '${label}' not found in UI snapshot.`, suggestions: findFuzzySuggestionsUnix(cacheKey, label, 3) });
          aborted = true;
        } else if (bg) {
          results.push({ step: i + 1, op: "click_name", ref: exact.ref, ok: false, background: true, x: exact.cx, y: exact.cy, error: `Background click_name refused physical cursor click on ${platform}. Pass background: false.` });
        } else {
          const r = runUnixPointerClick(exact.cx, exact.cy, "click", isWayland);
          results.push({ step: i + 1, op: "click_name", ref: exact.ref, name: exact.name, ok: r.ok, x: exact.cx, y: exact.cy, error: r.ok ? undefined : r.stderr });
        }
      } else if (st.op === "expect_element") {
        const q = String(st.args[0] || "").trim();
        if (!q) {
          results.push({ step: i + 1, op: "expect_element", ok: false, expect: "", error: "expect_element requires a non-empty query." });
          aborted = true;
          continue;
        }
        const timeoutMs = Math.max(0, Math.min(30000, Number(st.args[1]) || 0));
        const deadline = Date.now() + timeoutMs;
        let hitEl = null;
        const qLow = q.toLowerCase();
        do {
          handleObserve({ view: "uia", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, format: "compact" });
          refreshCacheKey();
          const entry = getActiveRefsEntry();
          const items = entry && Array.isArray(entry.items) ? entry.items : [];
          hitEl = items.find((it) => String(it.name || "").toLowerCase().includes(qLow) || String(it.role || "").toLowerCase() === qLow) || null;
          if (hitEl || Date.now() >= deadline) break;
          sleepSyncMs(Math.min(120, Math.max(1, deadline - Date.now())));
        } while (Date.now() <= deadline);
        if (!hitEl) {
          results.push({ step: i + 1, op: "expect_element", ok: false, expect: q, error: `expect_element failed at step ${i + 1}: '${q}' not found`, suggestions: findFuzzySuggestionsUnix(cacheKey, q, 3) });
          aborted = true;
        } else {
          results.push({ step: i + 1, op: "expect_element", ok: true, expect: q, ref: hitEl.ref, name: hitEl.name, role: hitEl.role });
        }
      } else if (st.op === "wait_ocr") {
        const q = String(st.args[0] || "").trim();
        if (!q) {
          results.push({ step: i + 1, op: "wait_ocr", ok: false, expect: "", error: "wait_ocr requires a non-empty query." });
          aborted = true;
          continue;
        }
        const timeoutMs = parseTimeoutMs(st.args[1], 3000, 0, 30000);
        if (!hasBin("tesseract")) {
          results.push({ step: i + 1, op: "wait_ocr", ok: false, expect: q, error: "wait_ocr requires 'tesseract' to be installed." });
          aborted = true;
          continue;
        }
        const deadline = Date.now() + timeoutMs;
        let matched = false;
        const qLow = q.toLowerCase();
        do {
          const ocrRes = handleObserve({ view: "ocr", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, lang: args.lang });
          refreshCacheKey();
          if (ocrRes.image_path) { try { if (fsMod.existsSync(ocrRes.image_path)) fsMod.unlinkSync(ocrRes.image_path); } catch (_e) {} }
          if (ocrRes.ok && String(ocrRes.text || "").toLowerCase().includes(qLow)) {
            matched = true;
            break;
          }
          if (Date.now() >= deadline) break;
          sleepSyncMs(Math.min(200, Math.max(1, deadline - Date.now())));
        } while (Date.now() <= deadline);
        if (!matched) {
          results.push({ step: i + 1, op: "wait_ocr", ok: false, expect: q, error: `wait_ocr timed out after ${timeoutMs}ms: '${q}' not found` });
          aborted = true;
        } else {
          results.push({ step: i + 1, op: "wait_ocr", ok: true, expect: q });
        }
      } else if (st.op === "click_ocr") {
        const q = String(st.args.join(" ") || "").trim();
        if (!q) {
          results.push({ step: i + 1, op: "click_ocr", ok: false, query: "", error: "click_ocr requires a non-empty query." });
          continue;
        }
        if (!hasBin("tesseract")) {
          results.push({ step: i + 1, op: "click_ocr", ok: false, query: q, error: "click_ocr requires 'tesseract' to be installed." });
          continue;
        }
        if (bg) {
          results.push({ step: i + 1, op: "click_ocr", ok: false, background: true, query: q, error: `Background click_ocr refused physical cursor click on ${platform}. Pass background: false.` });
          continue;
        }
        const shot = handleObserve({ view: "screenshot", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, only_if_changed: false, inline: false, save_to_disk: true, _skipHash: true });
        refreshCacheKey();
        if (!shot.ok || !shot.image_path) {
          results.push({ step: i + 1, op: "click_ocr", ok: false, query: q, error: shot.error || "Screenshot failed for click_ocr." });
          continue;
        }
        try {
          const found = findOcrWordCenter(shot.image_path, q, args.lang, cacheKey);
          if (!found.ok) {
            results.push({ step: i + 1, op: "click_ocr", ok: false, query: q, error: found.error });
            aborted = true;
          } else {
            const cr = runUnixPointerClick(found.x, found.y, "click", isWayland);
            results.push({ step: i + 1, op: "click_ocr", ok: cr.ok, query: q, matched: found.text, x: found.x, y: found.y, error: cr.ok ? undefined : cr.stderr });
          }
        } finally {
          try { if (fsMod.existsSync(shot.image_path)) fsMod.unlinkSync(shot.image_path); } catch (_e) {}
        }
      } else if (st.op === "wait_change") {
        const timeoutMs = parseTimeoutMs(st.args[0], 3000, 0, 30000);
        const startTs = Date.now();
        let baseHash = lastHashByKey.get(cacheKey) || "";
        if (!baseHash) {
          const s0 = handleObserve({ view: "screenshot", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, only_if_changed: false, inline: false, save_to_disk: false }, true);
          refreshCacheKey();
          if (s0.ok && s0.frame_hash) {
            baseHash = s0.frame_hash;
          }
        }
        let changed = false;
        let curHash = baseHash;
        let pollIdx = 0;
        while (Date.now() - startTs < timeoutMs && baseHash) {
          const delay = pollIdx < 4 ? 40 : (pollIdx < 10 ? 80 : 120);
          pollIdx += 1;
          sleepSyncMs(Math.min(delay, Math.max(1, timeoutMs - (Date.now() - startTs))));
          const sn = handleObserve({ view: "screenshot", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, only_if_changed: false, inline: false, save_to_disk: false }, true);
          if (!sn.ok || !sn.frame_hash) break;
          if (sn.ok && sn.frame_hash && dHashHamming(baseHash, sn.frame_hash) > 2) {
            changed = true;
            curHash = sn.frame_hash;
            break;
          }
        }
        results.push({ step: i + 1, op: "wait_change", ok: true, changed, frame_hash: curHash || undefined, wait_ms: Date.now() - startTs });
      } else if (st.op === "wait_settle") {
        const timeoutMs = parseTimeoutMs(st.args[0], 1500, 0, 15000);
        const startTs = Date.now();
        let prevHash = "";
        let stableCount = 0;
        let settled = false;
        let canCapture = true;
        while (Date.now() - startTs <= timeoutMs) {
          const sn = handleObserve({ view: "screenshot", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, only_if_changed: false, inline: false, save_to_disk: false }, true);
          if (!sn.ok || !sn.frame_hash) {
            canCapture = false;
            break;
          }
          if (prevHash && dHashHamming(prevHash, sn.frame_hash) <= 2) {
            stableCount += 1;
            if (stableCount >= 2) { settled = true; break; }
          } else {
            stableCount = 0;
          }
          prevHash = sn.frame_hash;
          const rem = timeoutMs - (Date.now() - startTs);
          if (rem <= 0) break;
          sleepSyncMs(Math.min(120, rem));
        }
        if (!canCapture) {
          const fbWait = Math.max(0, Math.min(timeoutMs - (Date.now() - startTs), 150));
          sleepSyncMs(fbWait);
          results.push({ step: i + 1, op: "wait_settle", ok: true, settled: false, waitedMs: Date.now() - startTs, note: "Screenshot backend unavailable; waited fallback interval." });
        } else {
          results.push({ step: i + 1, op: "wait_settle", ok: true, settled, frame_hash: prevHash || undefined, waitedMs: Date.now() - startTs });
        }
      } else if (st.op === "expect_window") {
        const q = String(st.args[0] || "").trim();
        if (!q) {
          results.push({ step: i + 1, op: "expect_window", ok: false, expect: "", error: "expect_window requires a non-empty query." });
          aborted = true;
          continue;
        }
        const timeoutMs = Math.max(0, Math.min(30000, Number(st.args[1]) || 0));
        const deadline = Date.now() + timeoutMs;
        let hitWin = null;
        do {
          const wl = listWindows();
          const arr = (wl && Array.isArray(wl.windows)) ? wl.windows : [];
          hitWin = arr.find((w) => String(w.title || "").toLowerCase().includes(q.toLowerCase()) || String(w.process || "").toLowerCase().includes(q.toLowerCase())) || null;
          if (hitWin || Date.now() >= deadline) break;
          sleepSyncMs(Math.min(80, Math.max(1, deadline - Date.now())));
        } while (Date.now() <= deadline);
        if (!hitWin) {
          results.push({ step: i + 1, op: "expect_window", ok: false, expect: q, error: `expect_window failed at step ${i + 1}: '${q}' not found`, suggestions: findFuzzySuggestionsUnix(cacheKey, q, 3) });
          aborted = true;
        } else {
          results.push({ step: i + 1, op: "expect_window", ok: true, expect: q, window: hitWin.title || hitWin.process });
        }
      } else if (st.op === "expect_text" || st.op === "assert" || st.op === "assert_text") {
        const q = String(st.args[0] || "").trim();
        if (!q) {
          results.push({ step: i + 1, op: "expect_text", ok: false, expect: "", error: "expect_text requires a non-empty query." });
          aborted = true;
          continue;
        }
        const qLow = q.toLowerCase();
        const timeoutMs = Math.max(0, Math.min(30000, Number(st.args[1]) || 0));
        const deadline = Date.now() + timeoutMs;
        let matched = false;
        let source = "";
        do {
          // Live refresh UIA tree / window titles (never rely purely on stale cache)
          const obs = handleObserve({ view: "uia", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, format: "compact" });
          refreshCacheKey();
          const entry = getActiveRefsEntry();
          if (obs.ok && entry && Array.isArray(entry.items) && entry.items.some((it) => String(it.name || "").toLowerCase().includes(qLow) || String(it.value || "").toLowerCase().includes(qLow))) {
            matched = true;
            source = "uia";
          } else {
            const skipDupWinList = obs.degraded === "windows_only" && !boundWinName && !boundWinId && !boundHwndRaw;
            const wl = skipDupWinList ? null : listWindows();
            const arr = (wl && Array.isArray(wl.windows)) ? wl.windows : [];
            if (arr.some((w) => String(w.title || "").toLowerCase().includes(qLow))) {
              matched = true;
              source = "window_title";
            } else if (hasBin("tesseract")) {
              const ocrRes = handleObserve({ view: "ocr", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, lang: args.lang });
              refreshCacheKey();
              if (ocrRes.image_path) { try { if (fsMod.existsSync(ocrRes.image_path)) fsMod.unlinkSync(ocrRes.image_path); } catch (_e) {} }
              if (ocrRes.ok && String(ocrRes.text || "").toLowerCase().includes(qLow)) {
                matched = true;
                source = "ocr";
              }
            }
          }
          if (matched || Date.now() >= deadline) break;
          sleepSyncMs(Math.min(120, Math.max(1, deadline - Date.now())));
        } while (Date.now() <= deadline);
        if (!matched) {
          results.push({ step: i + 1, op: "expect_text", ok: false, expect: q, error: `expect_text failed at step ${i + 1}: '${q}' not found`, suggestions: findFuzzySuggestionsUnix(cacheKey, q, 3) });
          aborted = true;
        } else {
          results.push({ step: i + 1, op: "expect_text", ok: true, expect: q, source });
        }
      } else if (st.op === "wait_text_gone") {
        const q = String(st.args[0] || "").trim();
        if (!q) {
          results.push({ step: i + 1, op: "wait_text_gone", ok: false, query: "", error: "wait_text_gone requires a non-empty query." });
          aborted = true;
          continue;
        }
        const qLow = q.toLowerCase();
        const timeoutMs = parseTimeoutMs(st.args[1], 5000, 0, 30000);
        const startTs = Date.now();
        const deadline = startTs + timeoutMs;
        let isGone = false;
        let usedOcr = false;
        do {
          const obs = handleObserve({ view: "uia", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, format: "compact" });
          refreshCacheKey();
          const entry = getActiveRefsEntry();
          const itemsNow = (obs.ok && entry && Array.isArray(entry.items)) ? entry.items : [];
          let stillThere = itemsNow.some((it) => String(it.name || "").toLowerCase().includes(qLow) || String(it.value || "").toLowerCase().includes(qLow));
          if (!stillThere && !(obs.degraded === "windows_only" && !boundWinName && !boundWinId && !boundHwndRaw)) {
            const wl = listWindows();
            const arr = (wl && Array.isArray(wl.windows)) ? wl.windows : [];
            stillThere = arr.some((w) => String(w.title || "").toLowerCase().includes(qLow));
          }
          if (!stillThere && (itemsNow.length === 0 || obs.degraded === "windows_only") && hasBin("tesseract")) {
            usedOcr = true;
            const ocrRes = handleObserve({ view: "ocr", window: boundWinName, hwnd: boundWinId || boundHwndRaw || undefined, lang: args.lang });
            refreshCacheKey();
            if (ocrRes.image_path) { try { if (fsMod.existsSync(ocrRes.image_path)) fsMod.unlinkSync(ocrRes.image_path); } catch (_e) {} }
            if (ocrRes.ok && String(ocrRes.text || "").toLowerCase().includes(qLow)) stillThere = true;
          }
          if (!stillThere) { isGone = true; break; }
          if (Date.now() >= deadline) break;
          sleepSyncMs(Math.min(usedOcr ? 150 : 120, Math.max(1, deadline - Date.now())));
        } while (Date.now() <= deadline);
        if (!isGone) {
          results.push({ step: i + 1, op: "wait_text_gone", ok: false, query: q, gone: false, wait_ms: Date.now() - startTs, error: `wait_text_gone timed out at step ${i + 1}: '${q}' still present` });
          aborted = true;
        } else {
          results.push({ step: i + 1, op: "wait_text_gone", ok: true, query: q, gone: true, source: usedOcr ? "ocr" : "uia", wait_ms: Date.now() - startTs });
        }
      } else if (st.op === "media") {
        const sub = String(st.args[0] || "play").toLowerCase();
        if (platform === "darwin") {
          // Never auto-launch Apple Music: target already-running Spotify/Music, otherwise post NX_KEYTYPE system media key
          const keyMap = { play: "playpause", pause: "playpause", next: "next track", prev: "previous track" };
          const actionCmd = keyMap[sub] || "playpause";
          const runningScript = [
            'tell application "System Events"',
            '  set pNames to name of every process',
            'end tell',
            'if pNames contains "Spotify" then',
            `  tell application "Spotify" to ${actionCmd}`,
            '  return "Spotify"',
            'else if pNames contains "Music" then',
            `  tell application "Music" to ${actionCmd}`,
            '  return "Music"',
            'else',
            '  return "NONE"',
            'end if',
          ].join("\n");
          const r = runCmd("osascript", ["-e", runningScript], 3000);
          if (r.ok && r.stdout === "NONE") {
            const nxCode = sub === "next" ? 17 : (sub === "prev" ? 18 : 16);
            const jxaKey = [
              'ObjC.import("AppKit");',
              'ObjC.import("CoreGraphics");',
              `const code = ${nxCode};`,
              'const send = (down) => { const flags = down ? 0xa00 : 0xb00; const ev = $.NSEvent.otherEventWithTypeLocationModifierFlagsTimestampWindowNumberContextSubtypeData1Data2(14, $.NSMakePoint(0,0), flags, 0, 0, $(), 8, (code << 16) | (flags), -1); $.CGEventPost($.kCGHIDEventTap, ev.CGEvent); };',
              "send(true); send(false);",
            ].join("\n");
            const kr = runCmd("osascript", ["-l", "JavaScript", "-e", jxaKey], 3000);
            results.push({ step: i + 1, op: st.op, ok: kr.ok, media: sub, player: "system-media-key", error: kr.ok ? undefined : kr.stderr });
          } else {
            results.push({ step: i + 1, op: st.op, ok: r.ok, media: sub, player: r.stdout || undefined, error: r.ok ? undefined : r.stderr });
          }
        } else {
          const map = { play: "play-pause", pause: "play-pause", next: "next", prev: "previous" };
          const r = runCmd("playerctl", [map[sub] || "play-pause"], 3000);
          results.push({ step: i + 1, op: st.op, ok: r.ok, media: sub, error: r.ok ? undefined : r.stderr });
        }
      } else if (st.op === "volume" || st.op === "vol") {
        const rawVol = String(st.args[0] || "50").trim();
        const isDelta = rawVol.startsWith("+") || rawVol.startsWith("-");
        let targetVol = Number(rawVol);
        if (isDelta) {
          const cur = handleAudioAction({});
          const base = Number.isFinite(cur.volume_percent) && cur.volume_percent >= 0 ? cur.volume_percent : 50;
          targetVol = base + (Number(rawVol) || 0);
        }
        results.push(Object.assign({ step: i + 1, op: st.op }, handleAudioAction({ volume: Math.max(0, Math.min(100, Math.round(Number.isFinite(targetVol) ? targetVol : 50))) })));
      } else if (st.op === "mute") {
        const mMode = String(st.args[0] || "toggle").toLowerCase();
        const muteArg = mMode === "on" || mMode === "true" || mMode === "1" ? true : (mMode === "off" || mMode === "false" || mMode === "0" || mMode === "unmute" ? false : "toggle");
        results.push(Object.assign({ step: i + 1, op: st.op }, handleAudioAction(muteArg === "toggle" ? { toggle_mute: true } : { mute: muteArg })));
      } else if (st.op === "sleep" || st.op === "wait" || st.op === "wait_window" || st.op === "wait_win") {
        const firstArg = String(st.args[0] || "").trim();
        const isNumericWait = st.op === "sleep" || (st.op === "wait" && (!firstArg || /^-?\d+(?:ms)?$/i.test(firstArg)));
        if (isNumericWait) {
          const waitMs = parseTimeoutMs(firstArg, 150, 0, 10000);
          sleepSyncMs(waitMs);
          results.push({ step: i + 1, op: st.op, ok: true, waitedMs: waitMs });
        } else {
          if (!firstArg) {
            results.push({ step: i + 1, op: st.op, ok: false, query: "", error: `${st.op} requires a non-empty window query.` });
            aborted = true;
            continue;
          }
          const qLow = firstArg.toLowerCase();
          const timeoutMs = parseTimeoutMs(st.args[1], 4000, 0, 10000);
          const deadline = Date.now() + timeoutMs;
          let matchedWin = null;
          while (Date.now() <= deadline) {
            const wl = listWindows();
            const arr = (wl && Array.isArray(wl.windows)) ? wl.windows : [];
            matchedWin = arr.find((w) =>
              String(w.title || "").toLowerCase().includes(qLow) ||
              String(w.process || "").toLowerCase().includes(qLow)
            ) || null;
            if (matchedWin) break;
            if (Date.now() + 120 > deadline) break;
            sleepSyncMs(120);
          }
          results.push({
            step: i + 1,
            op: st.op,
            ok: Boolean(matchedWin),
            query: firstArg,
            window: matchedWin || undefined,
            error: matchedWin ? undefined : `Window did not appear within ${timeoutMs}ms: ${firstArg}`,
          });
        }
      } else {
        results.push({ step: i + 1, op: st.op, ok: false, error: `Unsupported DSL op on ${platform}: ${st.op}` });
      }
    }

    const out = {
      ok: results.every((r) => r.ok !== false),
      platform,
      background: bg,
      stepsExecuted: results.length,
      steps_completed: results.filter((r) => r && r.ok !== false).length,
      results,
    };
    const afterView = sanitizeStr(args.after || "", 30).toLowerCase();
    if (afterView && afterView !== "none") {
      if (afterView === "colors" || afterView === "scan") {
        out.after = { ok: false, unsupported: true, windows_only: true, view: afterView, error: `after='${afterView}' is Windows-only and not supported on ${platform}.` };
      } else if (afterView === "som" || afterView === "annotated") {
        out.after = handleObserve({ view: "screenshot", annotated: true, window: boundWinName || args.window, hwnd: boundWinId || boundHwndRaw || undefined });
      } else {
        const mappedView = afterView === "observe" || afterView === "diff" ? "uia" : afterView;
        out.after = handleObserve({ view: mappedView, window: boundWinName || args.window, hwnd: boundWinId || boundHwndRaw || undefined });
      }
    }
    return out;
  };

  const isAllowedPaintImagePath = (p) => /\.(?:png|jpe?g|bmp|gif|webp|tiff?|ico|svg|psd|kra|xcf|pdn|clip|avif|heic|heif|jxl)$/i.test(String(p || "").trim());
  const isBlockedPaintApp = (app) => {
    const clean = stripOuterQuotesGlobal(app);
    if (!clean) return false;
    return isBlockedUnixInterp(clean, fsMod) || isBlockedUnixScript(clean, fsMod);
  };

  const resolveNearestExistingRealpath = (targetPath) => {
    if (typeof fsMod.realpathSync !== "function") return path.resolve(targetPath);
    let cur = path.resolve(targetPath);
    const tail = [];
    while (true) {
      try {
        const real = fsMod.realpathSync(cur);
        return tail.length ? path.join(real, ...tail.reverse()) : real;
      } catch (_e) {
        const parent = path.dirname(cur);
        if (parent === cur) return path.resolve(targetPath);
        tail.push(path.basename(cur));
        cur = parent;
      }
    }
  };

  const isPathInsideRoot = (candidate, rootDir) => {
    const norm = (p) => {
      const r = path.resolve(p);
      return process.platform === "win32" ? r.toLowerCase() : r;
    };
    const cNorm = norm(candidate);
    const rNorm = norm(rootDir);
    if (cNorm === rNorm) return false; // must be a file INSIDE the root directory
    const rel = path.relative(rNorm, cNorm);
    return Boolean(rel) && !rel.startsWith("..") && !path.isAbsolute(rel);
  };

  const validatePaintOutputPath = (rawOutPath) => {
    const s = String(rawOutPath || "").trim();
    if (!s || s.includes("\0")) {
      return { ok: false, error: "Invalid output_path (empty or contains NUL byte)." };
    }
    if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(s)) {
      return { ok: false, error: "output_path must not contain '..' path traversal segments." };
    }
    if (!/\.(?:png|jpe?g)$/i.test(s)) {
      return { ok: false, error: "output_path must end with .png, .jpg, or .jpeg." };
    }
    const resolved = path.resolve(s);
    const realCand = resolveNearestExistingRealpath(resolved);
    const shotDir = getPrivateShotDir();
    const roots = [shotDir, tmpDir, os.tmpdir()]
      .filter(Boolean)
      .flatMap((r) => [path.resolve(r), resolveNearestExistingRealpath(r)]);
    const allowed = roots.some((root) => isPathInsideRoot(realCand, root) || isPathInsideRoot(resolved, root));
    const escapesViaSymlink = !roots.some((root) => isPathInsideRoot(realCand, root));
    if (!allowed || escapesViaSymlink) {
      return { ok: false, error: "output_path must reside inside the private screenshot directory or system temp directory (no traversal or symlink escape)." };
    }
    return { ok: true, path: realCand };
  };

  const validateCommandsFilePath = (rawCmdFile) => {
    const s = String(rawCmdFile || "").trim();
    if (!s || s.includes("\0")) {
      return { ok: false, error: "Invalid commands_file path." };
    }
    if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(s)) {
      return { ok: false, error: "commands_file must not contain '..' path traversal segments." };
    }
    if (!/\.json$/i.test(s)) {
      return { ok: false, error: "commands_file must have a .json extension." };
    }
    return { ok: true, path: path.resolve(s) };
  };

  const openImageInAppUnix = (filePath, shouldOpen, targetApp) => {
    if (!shouldOpen || !filePath) return { opened: false, app: "" };
    const cleanApp = stripOuterQuotesGlobal(sanitizeStr(targetApp || "", 120));
    const pcCfg = readPcConfig(platform, envObj, homeDir, fsMod);
    if (!pcCfg.allowHostShell) {
      if (!isAllowedPaintImagePath(filePath)) {
        return { opened: false, app: "", error: "desktop_paint only opens image files when allowHostShell is false." };
      }
      if (cleanApp && isBlockedPaintApp(cleanApp)) {
        return { opened: false, app: "", error: `Refused to open image with shell/script interpreter '${path.basename(cleanApp)}' while allowHostShell is false.` };
      }
    }
    const resolvedFile = path.resolve(String(filePath));
    if (platform === "darwin") {
      const appName = cleanApp && !/^(?:paint|mspaint|ms paint)$/i.test(cleanApp) ? cleanApp : "Preview";
      if (appName.startsWith("-")) {
        return { opened: false, app: "", error: "Refused macOS target_app starting with '-'." };
      }
      const r = runCmd("open", ["-g", "-a", appName, "--", resolvedFile], 5000);
      if (r.ok) return { opened: true, app: appName };
      if (appName !== "Preview") {
        const fb = runCmd("open", ["-g", "-a", "Preview", "--", resolvedFile], 5000);
        return { opened: fb.ok, app: fb.ok ? "Preview" : "" };
      }
      return { opened: false, app: "" };
    }
    if (cleanApp && !/^(?:paint|mspaint|ms paint)$/i.test(cleanApp) && hasBin(cleanApp)) {
      const sp = safeSpawnDetached(cleanApp, ["--", resolvedFile]);
      if (sp.ok) return { opened: true, app: cleanApp };
    }
    if (!resolvedFile.startsWith("/")) {
      return { opened: false, app: "", error: "Refused non-absolute image path for xdg-open." };
    }
    const sp = safeSpawnDetached("xdg-open", [resolvedFile]);
    return { opened: sp.ok, app: sp.ok ? "xdg-open" : "" };
  };

  const loadImageRgbaUnix = (imgPath) => {
    if (isUnsafeImageMagickPath(imgPath)) {
      throw new Error(`Refused unsafe image path / coder prefix: ${imgPath}`);
    }
    const MAX_IMAGE_BYTES = 64 * 1024 * 1024;
    const resolvedImg = path.resolve(String(imgPath));
    if (typeof fsMod.statSync === "function") {
      const st = fsMod.statSync(resolvedImg);
      if (st && typeof st.isFile === "function" && !st.isFile()) {
        throw new Error(`Refused non-regular image file: ${imgPath}`);
      }
      if (st && Number.isFinite(st.size) && st.size > MAX_IMAGE_BYTES) {
        throw new Error(`Image file exceeds 64 MiB limit (${st.size} bytes): ${imgPath}`);
      }
    }
    const raw = fsMod.readFileSync(resolvedImg);
    if (raw.length > MAX_IMAGE_BYTES) {
      throw new Error(`Image file exceeds 64 MiB limit (${raw.length} bytes): ${imgPath}`);
    }
    if (raw.length >= 8 && raw[0] === 137 && raw[1] === 80 && raw[2] === 78 && raw[3] === 71) {
      return decodePngToRgba(raw);
    }
    const privDir = getPrivateShotDir();
    const tmpPng = path.join(privDir, `rudex-conv-${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2, 8)}.png`);
    try {
      let ok = false;
      if (platform === "darwin") {
        ok = runCmd("sips", ["-s", "format", "png", resolvedImg, "--out", tmpPng], 8000).ok;
      } else {
        if (hasBin("python3")) {
          ok = runCmd("python3", ["-c", "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGBA').save(sys.argv[2])", resolvedImg, tmpPng], 8000).ok;
        }
        const imBin = !ok ? (hasBin("magick") ? "magick" : (hasBin("convert") ? "convert" : "")) : "";
        if (!ok && imBin && !isUnsafeImageMagickPath(resolvedImg) && !isUnsafeImageMagickPath(tmpPng)) {
          ok = runCmd(imBin, [resolvedImg, tmpPng], 8000).ok;
        }
        if (!ok && hasBin("ffmpeg")) {
          ok = runCmd("ffmpeg", ["-y", "-i", resolvedImg, tmpPng], 8000).ok;
        }
      }
      if (!ok || !fsMod.existsSync(tmpPng)) throw new Error(`Cannot decode non-PNG image on ${platform}: ${imgPath}`);
      return decodePngToRgba(fsMod.readFileSync(tmpPng));
    } finally {
      try { if (fsMod.existsSync(tmpPng)) fsMod.unlinkSync(tmpPng); } catch (_e) {}
    }
  };

  const resolvePaintWritePath = (rawOutPath, defaultFileName) => {
    if (rawOutPath !== undefined && rawOutPath !== null && String(rawOutPath).trim() !== "") {
      return validatePaintOutputPath(rawOutPath);
    }
    const defaultDir = getPrivateShotDir();
    return { ok: true, path: path.join(defaultDir, defaultFileName) };
  };

  const handlePaint = (args) => {
    const action = sanitizeStr(args.action || "paint", 30).toLowerCase();
    const targetApp = sanitizeStr(args.target_app || args.app || "", 120);
    if (action === "status") {
      return { ok: true, platform, mode: "background", zero_cursor_hijack: true, engine: "pure-node-png", backgroundOnly: true };
    }
    if (action === "clear" || action === "inspect" || action === "calibrate" || action === "setup") {
      const cw = Math.max(64, Math.min(2560, Number(args.width) || 1280));
      const ch = Math.max(64, Math.min(2560, Number(args.height) || 760));
      const resObj = {
        ok: true,
        platform,
        action,
        mode: "background",
        zero_cursor_hijack: true,
        cleared: action === "clear",
        canvas_rect: [0, 0, cw, ch],
      };
      if (action === "clear" && args.output_path) {
        const checkedOut = validatePaintOutputPath(args.output_path);
        if (!checkedOut.ok) return { ok: false, platform, action, error: checkedOut.error };
        const outPath = checkedOut.path;
        try { fsMod.mkdirSync(path.dirname(outPath), { recursive: true }); } catch (_e) {}
        const blankPng = renderPureNodePng(cw, ch, [], args.background_color || args.background || "#ffffff", "clean", null);
        fsMod.writeFileSync(outPath, blankPng);
        resObj.path = outPath;
        resObj.result_path = outPath;
        resObj.paint_file = outPath;
        resObj.bytes = blankPng.length;
      }
      return resObj;
    }
    if (action === "open") {
      const openTargetRaw = stripOuterQuotesGlobal(String(args.image_path || args.result_path || args.path || ""));
      if (!openTargetRaw) {
        return { ok: false, platform, action, error: `Image file not found: ${openTargetRaw}` };
      }
      const openTarget = path.resolve(openTargetRaw);
      if (!fsMod.existsSync(openTarget)) {
        return { ok: false, platform, action, error: `Image file not found: ${openTarget}` };
      }
      let realOpenTarget = openTarget;
      if (typeof fsMod.realpathSync === "function") {
        try {
          realOpenTarget = fsMod.realpathSync(openTarget);
        } catch (_e) {
          return { ok: false, platform, action, error: `Image file not found: ${openTarget}` };
        }
      }
      const pcCfg = readPcConfig(platform, envObj, homeDir, fsMod);
      if (!pcCfg.allowHostShell && (!isAllowedPaintImagePath(openTarget) || !isAllowedPaintImagePath(realOpenTarget))) {
        return { ok: false, platform, action, error: "desktop_paint action='open' only accepts image files when allowHostShell is false." };
      }
      const openRes = openImageInAppUnix(realOpenTarget, args.open_in_paint !== false, targetApp);
      if (openRes.error) {
        return { ok: false, platform, action, error: openRes.error };
      }
      return { ok: true, platform, mode: "background", zero_cursor_hijack: true, action, path: realOpenTarget, result_path: realOpenTarget, paint_file: realOpenTarget, opened_in_paint: openRes.opened, opened_in_background: openRes.opened, opened_app: openRes.app };
    }

    const hasVectorInputs = (Array.isArray(args.commands) && args.commands.length > 0)
      || Boolean(args.commands_file)
      || Boolean(typeof args.commands_json === "string" && args.commands_json.trim());
    // CIELAB stroke stylization (style/detail/palette_size) is Windows-only;
    // pass through image_path without vector commands to open (or composite if output_path is specified) with a clear note.
    if (action === "paint" && args.image_path && !args.base_image_path && !args.base_path && !(Array.isArray(args.layers) && args.layers.length > 0) && !hasVectorInputs) {
      const delegateAction = args.output_path ? "composite" : "open";
      const delegated = handlePaint(Object.assign({}, args, { action: delegateAction }));
      const outPaint = Object.assign({}, delegated, { action });
      if (outPaint.ok) {
        outPaint.note = `CIELAB stroke stylization (style/detail/palette_size) is Windows-only; ${delegateAction === "composite" ? "saved image_path via composite" : "opened image_path directly without stroke automation"}. Use action='draw' for vector commands.`;
      }
      return outPaint;
    }

    if (action === "composite" || action === "layer" || action === "merge" || ((action === "render" || action === "preview") && (args.image_path || args.base_image_path || Array.isArray(args.layers))) || (action === "paint" && (args.base_image_path || args.base_path || (Array.isArray(args.layers) && args.layers.length > 0)))) {
      const checkedOut = resolvePaintWritePath(args.output_path, `rudex-paint-${action}-${Date.now()}.png`);
      if (!checkedOut.ok) return { ok: false, platform, action, error: checkedOut.error };
      const basePath = String(args.base_image_path || args.base_path || "");
      const layerList = Array.isArray(args.layers) && args.layers.length > 0
        ? args.layers.filter((x) => x && typeof x === "object")
        : (args.image_path ? [args] : []);
      if (!basePath && layerList.length === 0) {
        return { ok: false, platform, action, error: "desktop_paint requires image_path, base_image_path, or layers." };
      }
      try {
        let baseImg = null;
        let firstLayerImg = null;
        if (basePath) {
          if (!fsMod.existsSync(basePath)) return { ok: false, platform, action, error: `base_image_path not found: ${basePath}` };
          baseImg = loadImageRgbaUnix(basePath);
        } else {
          const firstPath = String(layerList[0].image_path || layerList[0].overlay_path || layerList[0].path || "");
          if (!firstPath || !fsMod.existsSync(firstPath)) return { ok: false, platform, action, error: `image_path not found: ${firstPath}` };
          firstLayerImg = loadImageRgbaUnix(firstPath);
          const cw = Math.min(4096, Math.max(16, Math.round(Number(args.width) || firstLayerImg.width)));
          const ch = Math.min(4096, Math.max(16, Math.round(Number(args.height) || firstLayerImg.height)));
          const rgba = Buffer.alloc(cw * ch * 4);
          const bgCol = normalizeColor(args.background_color || "#ffffff", [255, 255, 255, 255]);
          for (let i = 0; i < cw * ch; i += 1) {
            rgba[i * 4] = bgCol[0];
            rgba[i * 4 + 1] = bgCol[1];
            rgba[i * 4 + 2] = bgCol[2];
            rgba[i * 4 + 3] = 255;
          }
          baseImg = { width: cw, height: ch, rgba };
        }
        let composited = 0;
        for (let i = 0; i < layerList.length; i += 1) {
          const lcfg = layerList[i];
          let over;
          if (i === 0 && firstLayerImg) {
            over = firstLayerImg;
            firstLayerImg = null;
          } else {
            const lp = String(lcfg.image_path || lcfg.overlay_path || lcfg.path || "");
            if (!lp || !fsMod.existsSync(lp)) return { ok: false, platform, action, error: `Layer image_path not found: ${lp}` };
            over = loadImageRgbaUnix(lp);
          }
          compositeRgbaLayerJs(baseImg.rgba, baseImg.width, baseImg.height, over.rgba, over.width, over.height, lcfg);
          composited += 1;
        }
        const pngBuf = encodeRgbaToPng(baseImg.width, baseImg.height, baseImg.rgba);
        const outPath = checkedOut.path;
        try { fsMod.mkdirSync(path.dirname(outPath), { recursive: true }); } catch (_e) {}
        fsMod.writeFileSync(outPath, pngBuf);
        if (!args.output_path && !args.out_dir) pruneOldScreenshots(getPrivateShotDir(), 50);
        const shouldOpen = action === "preview" ? false : (args.open_in_paint !== false);
        const openRes = openImageInAppUnix(outPath, shouldOpen, targetApp);
        if (openRes.error) {
          return { ok: false, platform, action, error: openRes.error };
        }
        return {
          ok: true,
          platform,
          mode: "background",
          zero_cursor_hijack: true,
          status: "completed",
          action,
          layers_composited: composited,
          composited_onto_base: Boolean(basePath),
          width: baseImg.width,
          height: baseImg.height,
          bytes: pngBuf.length,
          path: outPath,
          result_path: outPath,
          paint_file: outPath,
          image_path: outPath,
          opened_in_paint: openRes.opened,
          opened_in_background: openRes.opened,
          opened_app: openRes.app,
        };
      } catch (err) {
        return { ok: false, platform, action, error: err && err.message ? err.message : String(err) };
      }
    }
    let commands = Array.isArray(args.commands) ? args.commands : [];
    if ((!commands || commands.length === 0) && args.commands_file) {
      const cfCheck = validateCommandsFilePath(args.commands_file);
      if (!cfCheck.ok) return { ok: false, platform, action, error: cfCheck.error };
      const cmdFile = cfCheck.path;
      const normPath = (p) => (process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p));
      let readTarget = cmdFile;
      try {
        if (typeof fsMod.lstatSync === "function") {
          const lst = fsMod.lstatSync(cmdFile);
          if (lst && typeof lst.isSymbolicLink === "function" && lst.isSymbolicLink()) {
            return { ok: false, platform, action, error: "commands_file must not be a symbolic link." };
          }
          if (lst && typeof lst.isFile === "function" && !lst.isFile()) {
            return { ok: false, platform, action, error: "commands_file must be a regular file." };
          }
        } else if (!fsMod.existsSync(cmdFile)) {
          return { ok: false, platform, action, error: `commands_file not found: ${cmdFile}` };
        }
      } catch (statErr) {
        if (statErr && (statErr.code === "ENOENT" || statErr.code === "ENOTDIR")) {
          return { ok: false, platform, action, error: `commands_file not found: ${cmdFile}` };
        }
        return { ok: false, platform, action, error: "Unable to inspect commands_file." };
      }
      if (typeof fsMod.realpathSync === "function") {
        try {
          const realFile = fsMod.realpathSync(cmdFile);
          if (normPath(realFile) !== normPath(cmdFile)) {
            const baseRoots = [getPrivateShotDir(), tmpDir, os.tmpdir(), homeDir].filter(Boolean);
            const matchesCanonicalRootOnly = baseRoots.some((r) => {
              try {
                const resR = path.resolve(r);
                if (!isPathInsideRoot(cmdFile, resR)) return false;
                const realR = fsMod.realpathSync(resR);
                const rel = path.relative(resR, cmdFile);
                return normPath(path.join(realR, rel)) === normPath(realFile);
              } catch (_e) {
                return false;
              }
            });
            if (!matchesCanonicalRootOnly) {
              return { ok: false, platform, action, error: "commands_file path must not traverse symbolic links." };
            }
          }
          readTarget = realFile;
        } catch (_rpErr) {
          return { ok: false, platform, action, error: "Unable to resolve commands_file path." };
        }
      }
      const MAX_COMMANDS_FILE_BYTES = 16 * 1024 * 1024;
      let rawCmdText;
      try {
        if (typeof fsMod.statSync === "function") {
          const cfStat = fsMod.statSync(readTarget);
          if (cfStat && typeof cfStat.isFile === "function" && !cfStat.isFile()) {
            return { ok: false, platform, action, error: "commands_file must be a regular file." };
          }
          if (cfStat && Number.isFinite(cfStat.size) && cfStat.size > MAX_COMMANDS_FILE_BYTES) {
            return { ok: false, platform, action, error: `commands_file exceeds 16 MiB limit (${cfStat.size} bytes): ${cmdFile}` };
          }
        }
        rawCmdText = fsMod.readFileSync(readTarget, "utf8");
      } catch (_readErr) {
        return { ok: false, platform, action, error: "Unable to read commands_file." };
      }
      const rawCmdBytes = Buffer.byteLength(String(rawCmdText || ""), "utf8");
      if (rawCmdBytes > MAX_COMMANDS_FILE_BYTES) {
        return { ok: false, platform, action, error: `commands_file exceeds 16 MiB limit (${rawCmdBytes} bytes): ${cmdFile}` };
      }
      try {
        const parsed = JSON.parse(String(rawCmdText || "").replace(/^\uFEFF/, ""));
        commands = Array.isArray(parsed) ? parsed : (Array.isArray(parsed && parsed.commands) ? parsed.commands : []);
      } catch (_err) {
        return { ok: false, platform, action, error: "Invalid JSON in commands_file" };
      }
    }
    if ((!commands || commands.length === 0) && typeof args.commands_json === "string" && args.commands_json.trim()) {
      try {
        const parsed = JSON.parse(args.commands_json.replace(/^\uFEFF/, ""));
        commands = Array.isArray(parsed) ? parsed : (Array.isArray(parsed && parsed.commands) ? parsed.commands : []);
      } catch (err) {
        return { ok: false, platform, action, error: `Invalid JSON in commands_json: ${err && err.message ? err.message : String(err)}` };
      }
    }
    if (!commands || commands.length === 0) {
      return {
        ok: false,
        platform,
        action,
        error: `desktop_paint action='${action}' received 0 drawing commands. Write your JSON array of commands to a .json file with write_file and pass commands_file: '<path>' (or pass a non-empty commands array / commands_json string).`,
      };
    }
    const checkedOut = resolvePaintWritePath(args.output_path, `rudex-paint-${Date.now()}.png`);
    if (!checkedOut.ok) return { ok: false, platform, action, error: checkedOut.error };
    let baseImgForDraw = null;
    if (args.clear === false && args.image_path) {
      const baseDrawPath = String(args.image_path);
      if (!fsMod.existsSync(baseDrawPath)) {
        return { ok: false, platform, action, error: `image_path not found for clear=false draw: ${baseDrawPath}` };
      }
      try {
        baseImgForDraw = loadImageRgbaUnix(baseDrawPath);
      } catch (err) {
        return { ok: false, platform, action, error: err && err.message ? err.message : String(err) };
      }
    }
    const width = baseImgForDraw ? baseImgForDraw.width : Math.max(64, Math.min(2560, Number(args.width) || 1280));
    const height = baseImgForDraw ? baseImgForDraw.height : Math.max(64, Math.min(2560, Number(args.height) || 760));
    const pngBuf = renderPureNodePng(width, height, commands, args.background_color || args.background || "", args.finish || "clean", baseImgForDraw);

    const outPath = checkedOut.path;
    try { fsMod.mkdirSync(path.dirname(outPath), { recursive: true }); } catch (_e) {}
    fsMod.writeFileSync(outPath, pngBuf);
    if (!args.output_path && !args.out_dir) pruneOldScreenshots(getPrivateShotDir(), 50);

    const openRes = openImageInAppUnix(outPath, args.open_in_paint !== false, targetApp);
    if (openRes.error) {
      return { ok: false, platform, action, error: openRes.error };
    }
    return {
      ok: true,
      platform,
      mode: "background",
      zero_cursor_hijack: true,
      action,
      finish: args.finish || "clean",
      width,
      height,
      bytes: pngBuf.length,
      commandsRendered: commands.length,
      path: outPath,
      result_path: outPath,
      paint_file: outPath,
      image_path: outPath,
      opened_in_paint: openRes.opened,
      opened_in_background: openRes.opened,
      opened_app: openRes.app,
    };
  };

  const getToolsSchema = () => [
    {
      name: "desktop_run",
      description: "Execute a background-first desktop automation script (`script` DSL or JSON `actions`) with `@eN` short refs, `coord_space`, `wait_change`, `wait_settle`, `expect_text`/`expect_window`/`expect_element` assertions, and top-3 fuzzy recovery hints on macOS & Linux.",
      annotations: { title: "Run Desktop Actions", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        type: "object",
        properties: {
          script: { type: "string", description: "Semicolon-separated commands (e.g. 'open \"Prism Launcher\"', 'click @e1; wait_settle 2000; expect_window \"Firefox\"')." },
          actions: { type: "array", items: { type: "object" }, description: "Optional structured JSON action batch supporting ref ('e1'/'@e1') and coord_space." },
          window: { type: "string", description: "Optional window title/name to bind for targeted background actions on Linux X11." },
          hwnd: { type: "string", description: "Optional window ID to bind for targeted background actions." },
          coord_space: { type: "string", enum: ["screen", "window", "image", "norm1000"], description: "Coordinate space for raw x/y clicks (default screen)." },
          background: { type: "boolean", description: "Run in background without stealing mouse/focus (default true)." },
          stop_on_error: { type: "boolean", description: "Abort remaining batch steps after first step failure (default true)." },
          after: { type: "string", enum: ["none", "observe", "ocr", "som", "screenshot", "diff", "snapshot"], description: "Optional post-action observation view." },
          lang: { type: "string", description: "Optional OCR language for wait_ocr / click_ocr / expect_text (e.g. 'ru', 'eng')." },
        },
      },
    },
    {
      name: "desktop_observe",
      description: "Inspect desktop windows/Accessibility elements (macOS JXA AX tree / Linux window list with short `@eN` refs; `format` defaults to `'compact'`), clipboard context, or capture background screenshots (`inline` defaults to `true`) with 64-bit dHash `frame_hash` & `only_if_changed` on macOS & Linux.",
      annotations: { title: "Observe Desktop Window / OS", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        type: "object",
        properties: {
          view: { type: "string", enum: ["uia", "ocr", "screenshot", "crop", "context", "snapshot", "clipboard", "audio", "system"], description: "Observation mode (default 'uia')." },
          window: { type: "string", description: "Window title or process substring filter." },
          hwnd: { type: "string", description: "Target window handle or numeric ID." },
          format: { type: "string", enum: ["compact", "full"], description: "For uia: 'compact' (default) or verbose 'full'." },
          mode: { type: "string", enum: ["all", "interactive_only"], description: "For uia: include all elements or interactive only." },
          filter: { type: "string", description: "Substring filter on element name, role, or value." },
          fresh: { type: "boolean", description: "Reserved compatibility flag for live tree refresh." },
          max_elements: { type: "number", description: "Max accessibility elements to return (default 150)." },
          max_width: { type: "number", description: "For screenshot: optional max output width in px." },
          quality: { type: "number", description: "For screenshot: JPEG quality 20..100 (transcodes to JPEG when set)." },
          lang: { type: "string", description: "For ocr: recognition language (e.g. 'ru', 'eng')." },
          x: { type: "number", description: "Crop/OCR region X coordinate." },
          y: { type: "number", description: "Crop/OCR region Y coordinate." },
          width: { type: "number", description: "Crop/OCR region width in px." },
          height: { type: "number", description: "Crop/OCR region height in px." },
          zoom_rect: { type: "array", items: { type: "number" }, description: "Optional high-detail crop region [x, y, w, h]." },
          som: { type: "boolean", description: "Windows-only SoM overlay flag (no-op with warning on Unix)." },
          annotated: { type: "boolean", description: "Alias for som (Windows-only; returns warning on Unix)." },
          only_if_changed: { type: "boolean", description: "Skip image output when dHash Hamming distance <= 2." },
          since_hash: { type: "string", description: "Previous 16-hex dHash to compare with only_if_changed." },
          path: { type: "string", description: "For screenshot/crop: optional output path in temp dir (alias of save_path; implies save_to_disk: true)." },
          save_path: { type: "string", description: "For screenshot/crop: optional output path in temp dir (implies save_to_disk: true)." },
          inline: { type: "boolean", description: "For screenshot/crop: attach base64 image in tool response (default true; skips disk write unless save_to_disk: true or path set)." },
          save_to_disk: { type: "boolean", description: "For screenshot/crop: keep image file on disk (default: false when inline: true, true when inline: false)." },
        },
      },
    },
    {
      name: "desktop_windows",
      description: "Smart app & game launcher (macOS .app / Linux .desktop / Steam) and background window, process, clipboard, and audio manager.",
      annotations: { title: "Manage Desktop Windows & Apps", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["list", "find_app", "launch", "processes", "kill_process", "focus", "minimize", "maximize", "restore", "close", "move", "clipboard", "audio"], description: "Window/app management action (default 'list')." },
          target: { type: "string", description: "App name, bundle/path, URL, or process name." },
          window: { type: "string", description: "Window title or process substring." },
          hwnd: { type: "string", description: "Exact window handle or numeric ID." },
          pid: { type: "number", description: "Process ID for kill_process." },
          args: { type: "string", description: "Optional launch arguments (command-line string; runtime also accepts array of strings)." },
          limit: { type: "number", description: "Max items for find_app or processes." },
          x: { type: "number", description: "Target window X position (for move)." },
          y: { type: "number", description: "Target window Y position (for move)." },
          width: { type: "number", description: "Target window width in px (for move)." },
          height: { type: "number", description: "Target window height in px (for move)." },
          text: { type: "string", description: "Clipboard text to write (for clipboard)." },
          clear: { type: "boolean", description: "Clear clipboard contents (for clipboard)." },
          volume: { type: "number", description: "Master output volume 0..100 (for audio)." },
          mute: { type: "boolean", description: "Set master mute state (for audio)." },
          toggle_mute: { type: "boolean", description: "Toggle master mute state (for audio)." },
          background: { type: "boolean", description: "Keep focus on current window when supported (default true)." },
        },
      },
    },
    {
      name: "desktop_paint",
      description: "Desktop graphics editor & off-screen compositing helper (macOS/Linux): open an image quietly in Preview/target_app (open), composite layers/regions with feather & blend modes (composite), or render vector commands to PNG (draw). On Unix, `paint` with image_path opens/composites directly (CIELAB stroke stylization is Windows-only).",
      annotations: { title: "Desktop Paint & Layer Compositor", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["paint", "composite", "open", "draw", "preview", "status", "clear", "inspect", "setup"], description: "Paint/compositor action (default 'paint')." },
          width: { type: "number", description: "Canvas width in px (default 1280)." },
          height: { type: "number", description: "Canvas height in px (default 760)." },
          background_color: { type: "string", description: "Canvas fill hex color when clear is true." },
          background: { type: "string", description: "Alias for background_color hex fill string." },
          clear: { type: "boolean", description: "Clear canvas before draw (default true)." },
          finish: { type: "string", enum: ["clean", "hand_drawn", "painterly"], description: "Stroke texture finish ('painterly' is Windows-only)." },
          image_path: { type: "string", description: "Input or overlay image file path." },
          base_image_path: { type: "string", description: "Base image path for regional composite." },
          layers: { type: "array", items: { type: "object" }, description: "Layer descriptors for multi-layer composite." },
          region: { type: "array", items: { type: "number" }, description: "Composite edit box [x, y, w, h] in px or 0..1 fractions." },
          feather: { type: "number", description: "Soft edge feather radius in px." },
          mask_shape: { type: "string", enum: ["rounded", "ellipse", "rect"], description: "Composite region mask shape (default 'rounded')." },
          blend_mode: { type: "string", enum: ["normal", "multiply", "darken", "screen"], description: "Layer blend mode (default 'normal')." },
          opacity: { type: "number", description: "Layer/stroke opacity 1..100." },
          target_app: { type: "string", description: "Editor app name/binary to open result in." },
          output_path: { type: "string", description: "Output path in temp dir (always written as PNG bytes)." },
          open_in_paint: { type: "boolean", description: "Open finished PNG in editor (default true)." },
          commands_file: { type: "string", description: "Path to regular non-symlink .json file of draw commands (<= 16 MiB)." },
          commands_json: { type: "string", description: "Inline JSON string of draw commands." },
          commands: { type: "array", items: { type: "object" }, description: "Array of vector draw command objects." },
        },
      },
    },
  ];

  const executeTool = (name, argsObj) => {
    const cfg = readPcConfig(platform, envObj, homeDir, fsMod);
    if (!cfg.enabled) {
      return { ok: false, error: "Управление ПК (Rudex PC) отключено в настройках Rudex Studio → Агент → ПК и ADB." };
    }
    const a = argsObj && typeof argsObj === "object" ? argsObj : {};
    if (name === "desktop_windows") return handleWindows(a);
    if (name === "desktop_observe") return handleObserve(a);
    if (name === "desktop_run") return handleRun(a);
    if (name === "desktop_paint") return handlePaint(a);
    return { ok: false, error: `Unknown tool: ${name}` };
  };

  const handleMcpRequest = (msg) => {
    if (!msg || typeof msg !== "object") return null;
    const id = msg.id;
    const method = String(msg.method || "");
    if (msg.jsonrpc !== "2.0") {
      if (id === undefined) return null;
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32600, message: "Invalid Request: jsonrpc must be '2.0'" },
      };
    }
    if (id === undefined || (id === null && method.startsWith("notifications/"))) {
      return null;
    }
    if (method === "initialize") {
      const SUPPORTED_MCP_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];
      const reqVer = msg.params && typeof msg.params.protocolVersion === "string" ? msg.params.protocolVersion.trim() : "";
      const protocolVersion = SUPPORTED_MCP_VERSIONS.includes(reqVer) ? reqVer : "2025-06-18";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION, platform },
          instructions: `Rudex PC (${platform}, zero-hijack background-first). Supplement ONLY for desktop apps/games, OS state, desktop graphics editors, and live local GUI E2E verification — never replace native CLI/code/browser/image-generator/animation tools. Fast loop: observe() once (format defaults to 'compact') for @eN refs -> batch actions + wait_settle + expect_text/expect_window in ONE desktop_run -> use only_if_changed:true with frame_hash/since_hash (inline defaults to true on screenshot/crop) -> use zoom_rect/coord_space:'norm1000'|'image' only when visual precision is needed. Keep background:true by default.`,
        },
      };
    }
    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: getToolsSchema() } };
    }
    if (method === "tools/call") {
      const p = msg.params && typeof msg.params === "object" ? msg.params : {};
      const res = executeTool(String(p.name || ""), p.arguments || {});
      const content = [];
      const inlineImages = [];
      const stripInlineImages = (node, depth) => {
        if (!node || typeof node !== "object" || depth > 12) return node;
        if (Array.isArray(node)) return node.map((item) => stripInlineImages(item, depth + 1));
        const copy = {};
        if (typeof node._inline_image_base64 === "string" && node._inline_image_base64) {
          inlineImages.push({
            data: node._inline_image_base64,
            mimeType: String(node._inline_image_mime || "image/png"),
          });
        }
        for (const [k, v] of Object.entries(node)) {
          if (k === "_inline_image_base64" || k === "_inline_image_mime") continue;
          copy[k] = stripInlineImages(v, depth + 1);
        }
        return copy;
      };
      const textPayload = stripInlineImages(res, 0);
      content.push({ type: "text", text: JSON.stringify(textPayload) });
      for (const img of inlineImages) {
        content.push({ type: "image", data: img.data, mimeType: img.mimeType });
      }
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content,
          isError: res && res.ok === false,
        },
      };
    }
    if (id !== undefined) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
    }
    return null;
  };

  return {
    platform,
    discoverApps: (q, extra) => discoverApps(q, Object.assign({ platform, homedir: homeDir, fs: fsMod }, discoverOpts, extra)),
    executeTool,
    handleMcpRequest,
    getToolsSchema,
  };
}

function startStdioMcpServer() {
  const engine = createEngine();
  let stdoutClosed = false;

  if (process.stdout && typeof process.stdout.on === "function") {
    process.stdout.on("error", (err) => {
      stdoutClosed = true;
      if (err && (err.code === "EPIPE" || err.code === "EOF" || err.code === "ERR_STREAM_DESTROYED")) {
        process.exit(0);
      }
    });
    process.stdout.on("close", () => {
      stdoutClosed = true;
      process.exit(0);
    });
  }
  if (process.stdin && typeof process.stdin.on === "function") {
    process.stdin.on("error", (err) => {
      if (err && (err.code === "EPIPE" || err.code === "EOF" || err.code === "ERR_STREAM_DESTROYED")) {
        process.exit(0);
      }
    });
    process.stdin.on("close", () => {
      if (stdoutClosed) process.exit(0);
      else process.stdout.write("", () => process.exit(0));
    });
  }
  process.on("SIGTERM", () => process.exit(0));
  process.on("SIGINT", () => process.exit(0));
  process.on("SIGHUP", () => process.exit(0));
  process.on("SIGBREAK", () => process.exit(0));

  const writeResponse = (obj, useContentLengthFraming) => {
    if (stdoutClosed) return;
    const json = JSON.stringify(obj);
    try {
      if (useContentLengthFraming) {
        const len = Buffer.byteLength(json, "utf8");
        process.stdout.write(`Content-Length: ${len}\r\n\r\n${json}`);
      } else {
        process.stdout.write(`${json}\n`);
      }
    } catch (err) {
      stdoutClosed = true;
      if (err && (err.code === "EPIPE" || err.code === "ERR_STREAM_DESTROYED")) process.exit(0);
    }
  };


  const processPayload = (rawStr, writeMsg) => {
    const trimmed = String(rawStr || "").trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch (err) {
      writeMsg({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      return;
    }
    try {
      const reply = engine.handleMcpRequest(msg);
      if (reply) writeMsg(reply);
    } catch (err) {
      if (msg && typeof msg === "object" && Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined) {
        writeMsg({
          jsonrpc: "2.0",
          id: msg.id,
          error: { code: -32603, message: err && err.message ? err.message : "Internal error" },
        });
      }
    }
  };

  require("../scripts/mcp-stdio.js").attachStdio(processPayload, writeResponse, () => {
    if (stdoutClosed) process.exit(0);
    else process.stdout.write("", () => process.exit(0));
  });
}

if (require.main === module) {
  startStdioMcpServer();
}

module.exports = {
  SERVER_NAME,
  SERVER_VERSION,
  APP_ALIASES,
  escapeAppleScript,
  parseTimeoutMs,
  fmtCliclickPt,
  fmtImCropGeom,
  normalizeX11Hotkey,
  buildYdotoolHotkeyArgs,
  augmentUnixPath,
  isWaylandSession,
  normalizeX11Id,
  validateGotoUrl,
  tokenizeExecArgs,
  isBlockedUnixInterp,
  isBlockedUnixScript,
  isUnsafeImageMagickPath,
  parseDesktopEntry,
  parseSteamAcf,
  expandSearchQueries,
  scoreAppMatch,
  discoverApps,
  parseDslScript,
  normalizeColor,
  renderPureNodePng,
  readPcConfig,
  createEngine,
};
