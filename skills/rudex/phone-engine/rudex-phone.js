#!/usr/bin/env node
"use strict";

// Prevent Electron's virtual ASAR fs wrapper from intercepting paths when run via ELECTRON_RUN_AS_NODE=1
process.noAsar = true;

/**
 * Rudex Phone Control Engine v1.0 — Zero-Dependency Cross-Platform ADB MCP Server
 * (Windows · macOS · Linux)
 *
 * Eliminates ephemeral `run_command` Job Object ADB daemon restarts (~2.1s/call -> ~0.3ms)
 * by supervising a persistent ADB server and speaking the native ADB TCP smartsocket
 * protocol (`127.0.0.1:5037`) directly over Node.js sockets — zero npm dependencies.
 *
 * Performance & Architecture:
 *   - Auto-discovers installed `adb` binaries (PATH, SDK, scratch/platform-tools, emulators)
 *     and selects the highest official version (never kills an already-running daemon).
 *   - Pure Node TCP smartsocket client: `host:*`, `host:transport:<serial>`, `exec:`,
 *     `shell:`, and native `sync:` (`STAT`, `LIST`, `SEND`, `RECV`) with zero child spawn.
 *   - Persistent per-device sentinel-framed shell worker pool (`StringDecoder('utf8')`,
 *     bounded O(N) tail scan, FIFO wait queue, auto-reconnect, no Cyrillic chunk splits).
 *   - Fast in-memory `exec:screencap -p` -> downscaled JPEG + 64-bit dHash (`only_if_changed`):
 *       Tier 1 (Win): cached compiled C# .NET 4.x persistent worker (~24ms warm, 6.5KB exe)
 *       Tier 2 (Win): persistent PowerShell GDI+ pipe worker (~26ms warm)
 *       Tier 3 (Cross-platform): `sips` (macOS) / `ffmpeg` pipe + pure JS PNG dHash fallback
 *   - Compact `uiautomator dump --compressed /dev/tty` parser with explicit stderr/idle_timeout
 *     reporting and automatic screenshot fallback on animated/Compose/Flutter screens.
 *
 * Exposes 4 lazy MCP tools (`ServerName: "rudex_phone"`):
 *   - phone_devices
 *   - phone_observe
 *   - phone_run
 *   - phone_file
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const net = require("net");
const cp = require("child_process");
const crypto = require("crypto");
const zlib = require("zlib");
const { StringDecoder } = require("string_decoder");

const SERVER_NAME = "rudex-phone";
const SERVER_VERSION = "1.0.0";
const DEFAULT_ADB_HOST = "127.0.0.1";
const DEFAULT_ADB_PORT = 5037;
const DEFAULT_SHELL_TIMEOUT_MS = 30000;
const HARD_MAX_SHELL_TIMEOUT_MS = 180000;
const DEFAULT_MAX_OUTPUT_BYTES = 64 * 1024;
const HARD_MAX_OUTPUT_BYTES = 512 * 1024;
const DEFAULT_UIA_TIMEOUT_MS = 2500;
const HARD_MAX_UIA_TIMEOUT_MS = 20000;
const DEFAULT_MAX_NODES = 80;
const HARD_MAX_NODES = 300;
const DEFAULT_MAX_DIM = 1200;
const DEFAULT_JPEG_QUALITY = 75;
const DEFAULT_HAMMING_THRESHOLD = 2;
const DEFAULT_FILE_MAX_BYTES = 25 * 1024 * 1024;
const HARD_FILE_MAX_BYTES = 100 * 1024 * 1024;
const MAX_SCREENCAP_BYTES = 32 * 1024 * 1024;
const SYNC_CHUNK_SIZE = 64 * 1024;
const MAX_WORKERS_PER_DEVICE = 2;
const WORKER_IDLE_TTL_MS = 10 * 60 * 1000;
const IMG_WORKER_IDLE_TTL_MS = 5 * 60 * 1000;
const POOL_QUEUE_GRACE_MS = 200;
const UI_SNAPSHOT_TTL_MS = 60 * 1000;

const STEP_ACTION_ALIASES = {
  click: "tap",
  lpress: "long_press",
  text: "type",
  keyevent: "key",
  sleep: "wait",
  launch: "open",
  force_stop: "stop",
  uri: "deeplink",
  clip: "clipboard_set",
};

function normalizeStepAction(action) {
  const a = String(action == null ? "" : action).trim().toLowerCase();
  return STEP_ACTION_ALIASES[a] || a;
}

const DEFAULT_PHONE_CONFIG = {
  enabled: true,
  readOnly: false,
  autoInjectHint: true,
  blockDangerous: true,
  adbHost: DEFAULT_ADB_HOST,
  adbPort: DEFAULT_ADB_PORT,
  adbPath: "",
  defaultSerial: "auto",
  defaultMaxDim: DEFAULT_MAX_DIM,
  defaultQuality: DEFAULT_JPEG_QUALITY,
  uiaTimeoutMs: DEFAULT_UIA_TIMEOUT_MS,
  shellTimeoutMs: DEFAULT_SHELL_TIMEOUT_MS,
  persistentShell: true,
  keepDaemonAlive: true,
  allowRemoteAdbHost: false,
  imageBackend: "auto", // "auto" | "csharp" | "powershell" | "ffmpeg" | "sips" | "pillow" | "imagemagick" | "none"
};

const KEYCODE_ALIASES = {
  ENTER: "KEYCODE_ENTER",
  RETURN: "KEYCODE_ENTER",
  BACK: "KEYCODE_BACK",
  ESC: "KEYCODE_ESCAPE",
  ESCAPE: "KEYCODE_ESCAPE",
  HOME: "KEYCODE_HOME",
  RECENTS: "KEYCODE_APP_SWITCH",
  APP_SWITCH: "KEYCODE_APP_SWITCH",
  OVERVIEW: "KEYCODE_APP_SWITCH",
  MENU: "KEYCODE_MENU",
  TAB: "KEYCODE_TAB",
  SPACE: "KEYCODE_SPACE",
  DEL: "KEYCODE_DEL",
  BACKSPACE: "KEYCODE_DEL",
  DELETE: "KEYCODE_FORWARD_DEL",
  UP: "KEYCODE_DPAD_UP",
  DOWN: "KEYCODE_DPAD_DOWN",
  LEFT: "KEYCODE_DPAD_LEFT",
  RIGHT: "KEYCODE_DPAD_RIGHT",
  CENTER: "KEYCODE_DPAD_CENTER",
  OK: "KEYCODE_DPAD_CENTER",
  POWER: "KEYCODE_POWER",
  WAKE: "KEYCODE_WAKEUP",
  WAKEUP: "KEYCODE_WAKEUP",
  SLEEP: "KEYCODE_SLEEP",
  VOLUME_UP: "KEYCODE_VOLUME_UP",
  VOL_UP: "KEYCODE_VOLUME_UP",
  VOLUME_DOWN: "KEYCODE_VOLUME_DOWN",
  VOL_DOWN: "KEYCODE_VOLUME_DOWN",
  MUTE: "KEYCODE_VOLUME_MUTE",
  SEARCH: "KEYCODE_SEARCH",
  PASTE: "KEYCODE_PASTE",
  COPY: "KEYCODE_COPY",
  CUT: "KEYCODE_CUT",
  MEDIA_PLAY_PAUSE: "KEYCODE_MEDIA_PLAY_PAUSE",
  MEDIA_NEXT: "KEYCODE_MEDIA_NEXT",
  MEDIA_PREV: "KEYCODE_MEDIA_PREVIOUS",
  PAGE_UP: "KEYCODE_PAGE_UP",
  PAGE_DOWN: "KEYCODE_PAGE_DOWN",
};

const RAW_BLOCK_REDIRECT_RE = /(?:<>|>>?)\s*["']?\/dev\/block\//i;
const DANGEROUS_SHELL_PATTERNS = [
  { re: /\b(?:reboot|svc\s+power\s+(?:shutdown|reboot))\b/i, label: "power_or_bootloader_reboot" },
  { re: /(?:^|[\s;|&])(?:\/[^\s;|&]*\/)?wipe(?=$|[\s;|&])|\b(?:mkfs(?:\.[a-z0-9]+)?|mke2fs|newfs|recovery\s+--wipe_data|master_clear|factory_reset)\b/i, label: "wipe_or_format" },
  { re: /\bdd\s+[^\n]*\bof=\s*["']?\/dev\//i, label: "raw_block_device_write" },
  { re: RAW_BLOCK_REDIRECT_RE, label: "raw_block_device_write" },
  { re: /\b(?:cmd\s+package|pm)\s+(?:uninstall|clear)\b/i, label: "package_uninstall_or_clear" },
  { re: /\bsettings\s+delete\s+(?:global|secure|system)\b/i, label: "delete_android_setting" },
  { re: /\bsetprop\s+persist\.sys\.usb\.config\s+["']?(?:none|mtp)["']?(?=$|[\s;|&])/i, label: "disable_usb_debugging" },
  { re: /\b(?:settings\s+put\s+global\s+(?:adb_enabled|adb_wifi_enabled|development_settings_enabled)\s+["']?0["']?|stop\s+adbd)\b/i, label: "disable_adb" },
  { re: /\b(?:cmd\s+lock_settings|locksettings)\s+(?:clear|set-[a-z0-9-]+)\b/i, label: "modify_lockscreen" },
];

// =============================================================================
// Utilities, Sanitization & Redaction
// =============================================================================

function clampInt(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanStr(v, maxLen) {
  const s = typeof v === "string" ? v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").trim() : "";
  return maxLen && s.length > maxLen ? s.slice(0, maxLen) : s;
}

function shellSingleQuote(s) {
  return "'" + String(s == null ? "" : s).replace(/'/g, "'\"'\"'") + "'";
}

function isSafeAdbSerial(s) {
  if (typeof s !== "string") return false;
  const t = s.trim();
  if (!t || t.length > 128) return false;
  return /^[A-Za-z0-9._:\[\]-]+$/.test(t) && !t.startsWith("-");
}

function isSafeHostPort(s) {
  if (typeof s !== "string") return false;
  const t = s.trim();
  if (!t || t.length > 255) return false;
  return /^[A-Za-z0-9._:\[\]-]+(?::\d{1,5})?$/.test(t) && !t.startsWith("-");
}

function isSafePackageName(s) {
  if (typeof s !== "string") return false;
  const t = s.trim();
  return /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+(?:\/[A-Za-z0-9_.$]+)?$/.test(t);
}

function isSafeKeycode(s) {
  if (typeof s !== "string" && typeof s !== "number") return false;
  const t = String(s).trim();
  return /^(?:KEYCODE_[A-Z0-9_]+|\d{1,4})$/.test(t);
}

function redactSecrets(input) {
  const s = String(input == null ? "" : input);
  return s
    .replace(/(happ:\/\/(?:add|sub|crypt[0-9]*)\/)[^\s"'<>|]+/gi, "$1REDACTED")
    .replace(/(?<![a-z0-9+.-])((?:vless|vmess|trojan|ss|ssr|hysteria2?|tuic|wireguard|otpauth|clash|sing-box|amnezia):\/\/)[^\s"'<>|]+/gi, "$1REDACTED")
    .replace(/([a-z][a-z0-9+.-]*:\/\/)([^/\s"'<>|:@]+):([^/\s"'<>|@]+)@/gi, "$1REDACTED@")
    .replace(/([?&](?:access_token|token|api_key|secret|password|auth)=)[^&\s"'<>|#]+/gi, "$1REDACTED")
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, "$1REDACTED")
    .replace(/((?:Proxy-)?Authorization:\s*Basic\s+)[A-Za-z0-9._~+/=-]{4,}/gi, "$1REDACTED")
    .replace(/\b(Basic\s+)(?=[A-Za-z0-9+/=_-]{10,}(?:$|\s|["'<>|,;]))(?=[a-z0-9+/=_-]*[A-Z])(?=[A-Za-z0-9+/=_-]*(?:[a-z]|[0-9+/=]))[A-Za-z0-9+/=_-]{10,}/g, "$1REDACTED")
    .replace(/\b((?:Set-)?Cookie:\s*)[^\r\n]+/gi, "$1REDACTED")
    .replace(/\beyJ[A-Za-z0-9_-]{4,}\.eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g, "REDACTED")
    .replace(/(host:pair:)[^:\s]+(:)/gi, "$1REDACTED$2");
}

function redactDeep(value, depth = 0) {
  if (value == null || depth > 8) return value;
  if (typeof value === "string") return redactSecrets(value);
  if (Array.isArray(value)) return value.map((item) => redactDeep(item, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactDeep(v, depth + 1);
    }
    return out;
  }
  return value;
}

const BENIGN_TEXT_CMDS = new Set(["echo", "printf", "grep", "egrep", "fgrep", "rg", "logcat"]);
const SHELL_EXEC_CMDS = new Set(["sh", "ash", "bash", "dash", "mksh", "zsh", "su", "eval", "xargs", "source", "."]);
const CMD_WRAPPER_CMDS = new Set(["busybox", "toybox", "command", "env", "sudo", "nohup", "nice"]);

function splitShellSegments(cmd) {
  const segs = [];
  let cur = "";
  let quote = null;
  let escaped = false;
  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];
    if (escaped) { cur += ch; escaped = false; continue; }
    if (ch === "\\" && quote !== "'") { cur += ch; escaped = true; continue; }
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === "\"") { quote = ch; cur += ch; continue; }
    if (ch === ";" || ch === "\n" || ch === "\r" || ch === "|" || ch === "&" || ch === "(" || ch === ")" || ch === "{" || ch === "}") {
      const t = cur.trim();
      if (t) segs.push(t);
      cur = "";
      if ((ch === "|" || ch === "&") && cmd[i + 1] === ch) i += 1;
      continue;
    }
    cur += ch;
  }
  const t = cur.trim();
  if (t) segs.push(t);
  return segs;
}

function tokenizeShellWordsLoose(seg) {
  const words = [];
  let cur = "";
  let quote = null;
  let escaped = false;
  for (let i = 0; i < seg.length; i++) {
    const ch = seg[i];
    if (escaped) { cur += ch; escaped = false; continue; }
    if (ch === "\\" && quote !== "'") { escaped = true; continue; }
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === "'" || ch === "\"") { quote = ch; continue; }
    if (/\s/.test(ch)) {
      if (cur.length > 0) { words.push(cur); cur = ""; }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0) words.push(cur);
  return words;
}

function baseCmdName(word) {
  const w = String(word || "");
  const slash = w.lastIndexOf("/");
  return (slash >= 0 ? w.slice(slash + 1) : w).toLowerCase();
}

const PHONE_ENV_VALUE_FLAGS = new Set(["-u", "--unset", "-C", "--chdir"]);
function skipEnvAndWrappers(words) {
  let i = 0;
  while (i < words.length) {
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) { i += 1; continue; }
    const b = baseCmdName(words[i]);
    if (b === "env") {
      i += 1;
      while (i < words.length && words[i].startsWith("-")) {
        const fl = words[i];
        i += 1;
        if (fl === "--") break;
        if ((fl === "-S" || fl === "--split-string") && i < words.length) {
          const extra = tokenizeShellWordsLoose(words[i]);
          words.splice(i, 1, ...extra);
          continue;
        }
        if (fl.startsWith("--split-string=")) {
          const extra = tokenizeShellWordsLoose(fl.slice("--split-string=".length));
          words.splice(i, 0, ...extra);
          continue;
        }
        if (fl.startsWith("-S") && fl.length > 2) {
          const extra = tokenizeShellWordsLoose(fl.slice(2));
          words.splice(i, 0, ...extra);
          continue;
        }
        if (PHONE_ENV_VALUE_FLAGS.has(fl) && i < words.length) i += 1;
      }
      continue;
    }
    if (CMD_WRAPPER_CMDS.has(b)) {
      i += 1;
      const WRAPPER_VALUE_FLAGS = new Set(["-n", "-u", "-g", "-c", "-p", "-h", "-r", "-t", "-C", "-T", "--adjustment", "--user", "--group"]);
      while (i < words.length && words[i].startsWith("-")) {
        const fl = words[i];
        i += 1;
        if (fl === "--") break;
        if (WRAPPER_VALUE_FLAGS.has(fl) && i < words.length) i += 1;
      }
      continue;
    }
    if (b === "timeout") {
      i += 1;
      while (i < words.length && (words[i].startsWith("-") || /^\d+(?:\.\d+)?[smhd]?$/i.test(words[i]))) i += 1;
      continue;
    }
    break;
  }
  return i;
}

function isProtectedRmTarget(rawPath) {
  const p = String(rawPath || "").trim();
  if (!p.startsWith("/")) return false;
  const hasTraversal = /(?:^|\/)\.\.(?:\/|$)/.test(p);
  const norm = path.posix.normalize(p).replace(/^\/+/, "/");
  if (norm === "/" || norm === "/*") return true;
  if (/^\/data\/local\/tmp(?:\/|$)/.test(norm)) {
    if (norm === "/data/local/tmp" || norm === "/data/local/tmp/") return true;
    return hasTraversal && /[$*?[\]]/.test(p);
  }
  return /^\/(?:system|vendor|product|system_ext|odm|apex|data|sdcard|storage|proc|sys|dev|etc|mnt)(?:\/|\*|$)/i.test(norm);
}

function checkDangerousRmWords(words, startIdx) {
  if (baseCmdName(words[startIdx]) !== "rm") return null;
  let hasRecursive = false;
  let hasForce = false;
  let afterDoubleDash = false;
  const targets = [];
  for (let i = startIdx + 1; i < words.length; i++) {
    const w = words[i];
    if (!afterDoubleDash && w === "--") {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && w.startsWith("--")) {
      if (w === "--recursive") hasRecursive = true;
      else if (w === "--force") hasForce = true;
      continue;
    }
    if (!afterDoubleDash && w.startsWith("-") && w.length > 1) {
      if (/[rR]/.test(w)) hasRecursive = true;
      if (/f/.test(w)) hasForce = true;
      continue;
    }
    targets.push(w);
  }
  if (!hasRecursive && !hasForce) return null;
  if (targets.some((t) => isProtectedRmTarget(t))) {
    return hasRecursive ? "recursive_delete_root_or_system" : "force_delete_root_or_system";
  }
  return null;
}

function checkDangerousCommand(cmd, depth = 0) {
  const text = String(cmd == null ? "" : cmd);
  if (!text.trim()) return { dangerous: false, reason: null };
  if (RAW_BLOCK_REDIRECT_RE.test(text)) {
    return { dangerous: true, reason: "raw_block_device_write" };
  }
  const segs = splitShellSegments(text);
  const parsedSegs = segs.map((seg) => {
    const words = tokenizeShellWordsLoose(seg);
    const cmdIdx = skipEnvAndWrappers(words);
    const cmdName = baseCmdName(words[cmdIdx] || "");
    return { seg, words, cmdIdx, cmdName };
  });
  const hasShellSink = parsedSegs.some((s) => SHELL_EXEC_CMDS.has(s.cmdName));
  const hasSubst = /\$\(|`/.test(text);

  for (const s of parsedSegs) {
    if (depth < 4 && SHELL_EXEC_CMDS.has(s.cmdName)) {
      let cIdx = -1;
      for (let wi = s.cmdIdx + 1; wi < s.words.length; wi++) {
        const w = s.words[wi];
        if (w === "--") break;
        if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(w) || w === "--command") { cIdx = wi; break; }
      }
      if (cIdx >= 0 && cIdx + 1 < s.words.length) {
        const nested = checkDangerousCommand(s.words[cIdx + 1], depth + 1);
        if (nested.dangerous) return nested;
      }
      if (s.cmdName === "su" && cIdx < 0) {
        let si = s.cmdIdx + 1;
        while (si < s.words.length && s.words[si].startsWith("-")) si += 1;
        if (si < s.words.length && /^(?:\d+|[a-z_][a-z0-9_.-]*)$/i.test(s.words[si])) si += 1;
        if (si < s.words.length) {
          const nested = checkDangerousCommand(s.words.slice(si).join(" "), depth + 1);
          if (nested.dangerous) return nested;
        }
      }
      if (s.cmdName === "xargs") {
        let xi = s.cmdIdx + 1;
        while (xi < s.words.length && s.words[xi].startsWith("-")) {
          const xf = s.words[xi];
          xi += 1;
          if (xf === "--") break;
          if ((xf === "-I" || xf === "-n" || xf === "-L" || xf === "-P" || xf === "-d" || xf === "-E") && xi < s.words.length) xi += 1;
        }
        if (xi < s.words.length) {
          const nested = checkDangerousCommand(s.words.slice(xi).join(" "), depth + 1);
          if (nested.dangerous) return nested;
          if (baseCmdName(s.words[xi]) === "rm" && s.words.slice(xi + 1).some((f) => /^-[a-zA-Z]*r|^--recursive$/i.test(f))) {
            return { dangerous: true, reason: "recursive_rm_via_xargs" };
          }
        }
      }
      if (s.cmdName === "eval" && s.cmdIdx + 1 < s.words.length) {
        const nested = checkDangerousCommand(s.words.slice(s.cmdIdx + 1).join(" "), depth + 1);
        if (nested.dangerous) return nested;
      }
    }
    const unquotedSeg = s.words.join(" ");
    if (RAW_BLOCK_REDIRECT_RE.test(s.seg) || RAW_BLOCK_REDIRECT_RE.test(unquotedSeg)) {
      return { dangerous: true, reason: "raw_block_device_write" };
    }
    if (!hasShellSink && !hasSubst && BENIGN_TEXT_CMDS.has(s.cmdName)) continue;

    const rmReason = checkDangerousRmWords(s.words, s.cmdIdx);
    if (rmReason) return { dangerous: true, reason: rmReason };

    for (const p of DANGEROUS_SHELL_PATTERNS) {
      if (p.re.test(s.seg) || p.re.test(unquotedSeg)) {
        return { dangerous: true, reason: p.label };
      }
    }
  }

  if (hasShellSink || hasSubst) {
    for (const p of DANGEROUS_SHELL_PATTERNS) {
      if (p.re.test(text)) {
        return { dangerous: true, reason: p.label };
      }
    }
    const subRe = /\$\(([^)]+)\)|`([^`]+)`/g;
    let m;
    while (depth < 4 && (m = subRe.exec(text)) !== null) {
      const nested = checkDangerousCommand(m[1] || m[2] || "", depth + 1);
      if (nested.dangerous) return nested;
    }
    if (depth < 4 && hasShellSink) {
      for (const s of parsedSegs) {
        if (BENIGN_TEXT_CMDS.has(s.cmdName) && s.cmdIdx + 1 < s.words.length) {
          const nested = checkDangerousCommand(s.words.slice(s.cmdIdx + 1).join(" "), depth + 1);
          if (nested.dangerous) return nested;
        }
      }
    }
  }
  return { dangerous: false, reason: null };
}

function truncateSmart(str, maxBytes) {
  const buf = Buffer.from(String(str == null ? "" : str), "utf8");
  if (buf.length <= maxBytes) {
    return { text: buf.toString("utf8"), truncated: false, totalBytes: buf.length };
  }
  const headSize = Math.floor(maxBytes * 0.65);
  const tailSize = Math.max(0, maxBytes - headSize - 96);
  const decHead = new StringDecoder("utf8");
  const head = decHead.write(buf.subarray(0, headSize));
  const tailSlice = buf.subarray(buf.length - tailSize);
  // Skip UTF-8 continuation bytes at the start of tailSlice
  let tStart = 0;
  while (tStart < tailSlice.length && (tailSlice[tStart] & 0xc0) === 0x80) tStart++;
  const tail = tailSlice.subarray(tStart).toString("utf8");
  const headBytes = Buffer.byteLength(head, "utf8");
  const tailBytes = Buffer.byteLength(tail, "utf8");
  const omitted = Math.max(0, buf.length - headBytes - tailBytes);
  return {
    text: `${head}\n...[truncated ${omitted} bytes of ${buf.length}]...\n${tail}`,
    truncated: true,
    totalBytes: buf.length,
  };
}

function getDefaultUserDataDir(env = process.env) {
  const src = env && typeof env === "object" ? env : process.env;
  if (src.RUDEX_USER_DATA_DIR && String(src.RUDEX_USER_DATA_DIR).trim()) {
    return path.resolve(String(src.RUDEX_USER_DATA_DIR).trim());
  }
  if (src.AGY_STUDIO_USER_DATA && String(src.AGY_STUDIO_USER_DATA).trim()) {
    return path.resolve(String(src.AGY_STUDIO_USER_DATA).trim());
  }
  const home = os.homedir();
  if (process.platform === "win32") {
    return path.join(src.APPDATA || path.join(home, "AppData", "Roaming"), "Antigravity");
  }
  if (process.platform === "darwin") {
    return path.join(home, "Library", "Application Support", "Antigravity");
  }
  return path.join(src.XDG_CONFIG_HOME || path.join(home, ".config"), "Antigravity");
}

function isLoopbackHost(host) {
  const raw = String(host || "").trim().toLowerCase();
  if (!raw) return false;
  const unwrapped = raw.startsWith("[") && raw.endsWith("]") ? raw.slice(1, -1) : raw;
  if (unwrapped === "localhost" || unwrapped === "127.0.0.1" || unwrapped === "::1") return true;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(unwrapped);
  if (m) {
    return Number(m[1]) <= 255 && Number(m[2]) <= 255 && Number(m[3]) <= 255;
  }
  return false;
}

function parseAdbServerEnv(env = process.env) {
  const src = env && typeof env === "object" ? env : {};
  const sockRaw = typeof src.ADB_SERVER_SOCKET === "string" ? src.ADB_SERVER_SOCKET.trim() : "";
  if (sockRaw) {
    if (/^tcp:/i.test(sockRaw)) {
      const rest = sockRaw.slice(4).trim();
      let host;
      let portStr;
      const mV6 = /^\[([^\]]+)\]:(\d+)$/.exec(rest);
      const mHostPort = !mV6 ? /^([^:]+):(\d+)$/.exec(rest) : null;
      const mPortOnly = !mV6 && !mHostPort ? /^:?(\d+)$/.exec(rest) : null;
      if (mV6) {
        host = mV6[1].trim();
        portStr = mV6[2];
      } else if (mHostPort) {
        host = mHostPort[1].trim();
        portStr = mHostPort[2];
      } else if (mPortOnly) {
        host = DEFAULT_ADB_HOST;
        portStr = mPortOnly[1];
      }
      const port = portStr ? parseInt(portStr, 10) : NaN;
      if (host && /^[A-Za-z0-9.:_-]{1,128}$/.test(host) && Number.isInteger(port) && port >= 1 && port <= 65535) {
        return { host, port, source: "ADB_SERVER_SOCKET", unsupported: false, raw: sockRaw };
      }
      return { host: undefined, port: undefined, source: "ADB_SERVER_SOCKET", unsupported: true, raw: sockRaw };
    }
    return { host: undefined, port: undefined, source: "ADB_SERVER_SOCKET", unsupported: true, raw: sockRaw };
  }
  const portRaw = typeof src.ANDROID_ADB_SERVER_PORT === "string" ? src.ANDROID_ADB_SERVER_PORT.trim() : "";
  if (/^\d+$/.test(portRaw)) {
    const port = parseInt(portRaw, 10);
    if (port >= 1 && port <= 65535) {
      return { host: undefined, port, source: "ANDROID_ADB_SERVER_PORT", unsupported: false, raw: portRaw };
    }
  }
  return { host: undefined, port: undefined, source: null, unsupported: false, raw: null };
}

function findHostExecutable(names, extraDirs = []) {
  const isWin = process.platform === "win32";
  const list = Array.isArray(names) ? names : [names];
  const dirs = [];
  const pathEnv = String(process.env.PATH || "");
  for (const d of pathEnv.split(path.delimiter)) {
    if (d) dirs.push(d);
  }
  for (const d of extraDirs) {
    if (d) dirs.push(d);
  }
  const seen = new Set();
  for (const rawDir of dirs) {
    const dir = path.resolve(rawDir);
    const key = isWin ? dir.toLowerCase() : dir;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const name of list) {
      const candidates = isWin && !/\.(?:exe|cmd|bat)$/i.test(name) ? [`${name}.exe`, name] : [name];
      for (const file of candidates) {
        const full = path.join(dir, file);
        try {
          if (!fs.existsSync(full)) continue;
          const st = fs.statSync(full);
          if (!st.isFile()) continue;
          if (!isWin) fs.accessSync(full, fs.constants.X_OK);
          return full;
        } catch {}
      }
    }
  }
  return null;
}

function sanitizePhoneConfig(raw) {
  const cfg = Object.assign({}, DEFAULT_PHONE_CONFIG);
  if (!raw || typeof raw !== "object") return cfg;
  if (typeof raw.enabled === "boolean") cfg.enabled = raw.enabled;
  if (typeof raw.readOnly === "boolean") cfg.readOnly = raw.readOnly;
  if (typeof raw.autoInjectHint === "boolean") cfg.autoInjectHint = raw.autoInjectHint;
  if (typeof raw.blockDangerous === "boolean") cfg.blockDangerous = raw.blockDangerous;
  if (typeof raw.adbHost === "string") {
    const trimmedHost = raw.adbHost.trim().replace(/^\[([^\]]+)\]$/, "$1");
    if (/^[A-Za-z0-9.:_-]{1,128}$/.test(trimmedHost)) {
      cfg.adbHost = trimmedHost;
    }
  }
  if (raw.adbPort != null) cfg.adbPort = clampInt(raw.adbPort, 1, 65535, DEFAULT_ADB_PORT);
  if (typeof raw.adbPath === "string") cfg.adbPath = cleanStr(raw.adbPath, 512);
  if (typeof raw.defaultSerial === "string" && raw.defaultSerial.trim()) {
    // Keep an invalid configured target distinguishable from intentional "auto".
    cfg.defaultSerial = isSafeAdbSerial(raw.defaultSerial) ? raw.defaultSerial.trim() : null;
  }
  if (raw.defaultMaxDim != null) cfg.defaultMaxDim = clampInt(raw.defaultMaxDim, 240, 4096, DEFAULT_MAX_DIM);
  if (raw.defaultQuality != null) cfg.defaultQuality = clampInt(raw.defaultQuality, 30, 95, DEFAULT_JPEG_QUALITY);
  if (raw.uiaTimeoutMs != null) cfg.uiaTimeoutMs = clampInt(raw.uiaTimeoutMs, 500, HARD_MAX_UIA_TIMEOUT_MS, DEFAULT_UIA_TIMEOUT_MS);
  if (raw.shellTimeoutMs != null) cfg.shellTimeoutMs = clampInt(raw.shellTimeoutMs, 1000, HARD_MAX_SHELL_TIMEOUT_MS, DEFAULT_SHELL_TIMEOUT_MS);
  if (typeof raw.persistentShell === "boolean") cfg.persistentShell = raw.persistentShell;
  if (typeof raw.keepDaemonAlive === "boolean") cfg.keepDaemonAlive = raw.keepDaemonAlive;
  if (typeof raw.allowRemoteAdbHost === "boolean") cfg.allowRemoteAdbHost = raw.allowRemoteAdbHost;
  if (typeof raw.imageBackend === "string" && ["auto", "csharp", "powershell", "ffmpeg", "sips", "pillow", "imagemagick", "none"].includes(raw.imageBackend)) {
    cfg.imageBackend = raw.imageBackend;
  }
  return cfg;
}

// =============================================================================
// ADB Binary Auto-Discovery & Version Picker
// =============================================================================

function parseAdbVersionOutput(text) {
  const s = String(text || "");
  const mProto = /Android Debug Bridge version\s+([\d.]+)/i.exec(s);
  const mVer = /(?:^|\r?\n)\s*Version\s+(\d+)\.(\d+)\.(\d+)(?:-(\d+))?/i.exec(s);
  const mFallback = !mVer && mProto ? /^(\d+)\.(\d+)\.(\d+)/.exec(mProto[1]) : null;
  const pick = mVer || mFallback;
  const tuple = pick
    ? [parseInt(pick[1], 10) || 0, parseInt(pick[2], 10) || 0, parseInt(pick[3], 10) || 0, parseInt(pick[4] || "0", 10) || 0]
    : [0, 0, 0, 0];
  return {
    bridgeVersion: mProto ? mProto[1] : null,
    version: pick ? `${pick[1]}.${pick[2]}.${pick[3]}${pick[4] ? "-" + pick[4] : ""}` : "0.0.0",
    tuple,
  };
}

function compareVersionTuples(a, b) {
  for (let i = 0; i < 4; i++) {
    const da = (a && a[i]) || 0;
    const db = (b && b[i]) || 0;
    if (da !== db) return da - db;
  }
  return 0;
}

function classifyAdbSource(filePath) {
  const low = String(filePath || "").toLowerCase();
  if (/mumu|ldplayer|bluestacks|hd-adb|nox_adb|[\\/]nox[\\/]|memu|genymotion/.test(low)) {
    return { tier: "emulator", priority: 1 };
  }
  if (/platform-tools[\\/]platform-tools/.test(low)) {
    return { tier: "official_nested", priority: 2 };
  }
  return { tier: "official", priority: 3 };
}

function discoverAdbBinaries(opts = {}) {
  const isWin = process.platform === "win32";
  const exe = isWin ? "adb.exe" : "adb";
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
  const candidates = [];
  const push = (p, source) => {
    if (p && typeof p === "string") candidates.push({ path: path.resolve(p), source });
  };

  if (opts.explicitPath) push(opts.explicitPath, "config");
  if (process.env.RUDEX_ADB_PATH) push(process.env.RUDEX_ADB_PATH, "env:RUDEX_ADB_PATH");
  if (process.env.ADB_PATH) push(process.env.ADB_PATH, "env:ADB_PATH");

  // PATH entries
  const pathEnv = String(process.env.PATH || "");
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    push(path.join(dir, exe), "PATH");
  }

  // SDK env vars
  for (const envKey of ["ANDROID_HOME", "ANDROID_SDK_ROOT"]) {
    if (process.env[envKey]) {
      push(path.join(process.env[envKey], "platform-tools", exe), `env:${envKey}`);
    }
  }

  // Standard official platform-tools locations
  push(path.join(home, ".gemini", "antigravity", "scratch", "platform-tools", exe), "agy_scratch");
  push(path.join(home, ".gemini", "antigravity", "scratch", "platform-tools", "platform-tools", exe), "agy_scratch_nested");
  if (isWin) {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    push(path.join(localAppData, "Android", "Sdk", "platform-tools", exe), "android_sdk");
    push(path.join("C:\\", "platform-tools", exe), "system_platform_tools");
    push(path.join("C:\\", "Android", "platform-tools", exe), "system_android");
    push(path.join("C:\\", "scrcpy", exe), "scrcpy");
    push(path.join(pf, "scrcpy", exe), "scrcpy_pf");
    push(path.join(localAppData, "Programs", "scrcpy", exe), "scrcpy_local");
    push(path.join(home, "Downloads", "platform-tools", exe), "downloads_platform_tools");
    push(path.join("C:\\", "ProgramData", "chocolatey", "bin", exe), "chocolatey");
    push(path.join(home, "scoop", "shims", exe), "scoop");
    push(path.join(home, "scoop", "apps", "adb", "current", exe), "scoop_adb");
    push(path.join(localAppData, "Microsoft", "WinGet", "Links", exe), "winget");
    // Emulators (lower tier than official)
    push(path.join(pf, "Netease", "MuMuPlayer", "nx_main", exe), "mumu");
    push(path.join(pf, "Netease", "MuMuPlayerGlobal-12.0", "shell", exe), "mumu_global");
    push(path.join(pf, "Netease", "MuMuPlayer-12.0", "shell", exe), "mumu_12");
    push(path.join("C:\\", "LDPlayer", "LDPlayer9", exe), "ldplayer9");
    push(path.join("C:\\", "LDPlayer", "LDPlayer4.0", exe), "ldplayer4");
    push(path.join(pf, "LDPlayer", "LDPlayer9", exe), "ldplayer9_pf");
    push(path.join(pf, "BlueStacks_nxt", "HD-Adb.exe"), "bluestacks");
    push(path.join(pf86, "Nox", "bin", "nox_adb.exe"), "nox");
    push(path.join(pf, "Nox", "bin", "nox_adb.exe"), "nox_pf");
  } else if (process.platform === "darwin") {
    push(path.join(home, "Library", "Android", "sdk", "platform-tools", exe), "android_sdk");
    push("/opt/homebrew/bin/adb", "homebrew_arm");
    push("/usr/local/bin/adb", "homebrew_intel");
    push("/opt/local/bin/adb", "macports");
    push(path.join(home, "platform-tools", exe), "home_platform_tools");
    for (const [caskRoot, src] of [
      ["/opt/homebrew/Caskroom/android-platform-tools", "homebrew_cask_arm"],
      ["/usr/local/Caskroom/android-platform-tools", "homebrew_cask_intel"],
    ]) {
      try {
        for (const ent of fs.readdirSync(caskRoot, { withFileTypes: true })) {
          if (ent.isDirectory() || ent.isSymbolicLink()) {
            push(path.join(caskRoot, ent.name, "platform-tools", exe), src);
          }
        }
      } catch {}
    }
  } else {
    push(path.join(home, "Android", "Sdk", "platform-tools", exe), "android_sdk");
    push("/usr/lib/android-sdk/platform-tools/adb", "distro_android_sdk");
    push("/opt/android-sdk/platform-tools/adb", "opt_android_sdk");
    push("/usr/bin/adb", "usr_bin");
    push("/usr/local/bin/adb", "usr_local_bin");
    push("/snap/bin/adb", "snap_bin");
    push("/home/linuxbrew/.linuxbrew/bin/adb", "linuxbrew");
    push(path.join(home, ".var", "app", "com.google.AndroidStudio", "data", "Android", "Sdk", "platform-tools", exe), "flatpak_android_studio");
    push(path.join(home, "platform-tools", exe), "home_platform_tools");
    push(path.join(home, ".local", "bin", "adb"), "local_bin");
  }

  const seen = new Set();
  const found = [];
  for (const c of candidates) {
    let real = c.path;
    try {
      if (!fs.existsSync(c.path)) continue;
      const st = fs.statSync(c.path);
      if (!st.isFile()) continue;
      real = fs.realpathSync(c.path);
      if (!isWin) {
        fs.accessSync(real, fs.constants.X_OK);
      }
    } catch {
      continue;
    }
    const key = isWin ? real.toLowerCase() : real;
    if (seen.has(key)) continue;
    seen.add(key);

    let verInfo = { bridgeVersion: null, version: "0.0.0", tuple: [0, 0, 0, 0] };
    let usable = false;
    if (opts.skipVersionProbe) {
      usable = true;
    } else {
      try {
        const r = cp.spawnSync(real, ["version"], { encoding: "utf8", timeout: 2500, windowsHide: true });
        if (r.status === 0 && r.stdout) {
          verInfo = parseAdbVersionOutput(r.stdout);
          usable = true;
        }
      } catch {}
    }
    if (!usable) continue;
    const cls = classifyAdbSource(real);
    found.push({
      path: real,
      source: c.source,
      tier: cls.tier,
      priority: c.source === "config" || c.source.startsWith("env:RUDEX") ? 10 : cls.priority,
      version: verInfo.version,
      bridgeVersion: verInfo.bridgeVersion,
      tuple: verInfo.tuple,
    });
  }

  // Sort: explicit config > official vs emulator > highest version tuple
  found.sort((a, b) => {
    if (a.priority >= 10 || b.priority >= 10) return b.priority - a.priority;
    const isOffA = a.tier !== "emulator" ? 1 : 0;
    const isOffB = b.tier !== "emulator" ? 1 : 0;
    if (isOffA !== isOffB) return isOffB - isOffA;
    const vc = compareVersionTuples(b.tuple, a.tuple);
    if (vc !== 0) return vc;
    return b.priority - a.priority;
  });

  return found;
}

// =============================================================================
// Pure Node.js ADB TCP Smartsocket Protocol Client (127.0.0.1:5037)
// =============================================================================

class AdbProtocolError extends Error {
  constructor(message, code = "ADB_ERROR", detail = null) {
    super(redactSecrets(message));
    this.name = "AdbProtocolError";
    this.code = code;
    this.detail = detail;
  }
}

function encodeAdbPacket(cmd) {
  const payload = Buffer.from(String(cmd), "utf8");
  if (payload.length > 0xffff) {
    throw new AdbProtocolError(`ADB command too long (${payload.length} bytes > 65535)`, "ADB_CMD_TOO_LONG");
  }
  const hex = payload.length.toString(16).padStart(4, "0");
  return Buffer.concat([Buffer.from(hex, "ascii"), payload]);
}

/**
 * Byte-buffered incremental reader over a net.Socket so TCP packet boundaries
 * never break 4-byte headers, length prefixes, or sync DATA chunks.
 */
class SocketReader {
  constructor(socket, opts = {}) {
    this.socket = socket;
    this.chunks = [];
    this.buffered = 0;
    this.ended = false;
    this.error = null;
    this.waiter = null;
    this.highWaterBytes = clampInt(opts.highWaterBytes, 65536, 64 * 1024 * 1024, 4 * 1024 * 1024);
    this.maxBufferedBytes = clampInt(opts.maxBufferedBytes, 1024 * 1024, 128 * 1024 * 1024, 64 * 1024 * 1024);
    this._paused = false;

    this._onData = (d) => {
      if (!d || d.length === 0) return;
      this.chunks.push(d);
      this.buffered += d.length;
      if (this.buffered > this.maxBufferedBytes) {
        this.error = new AdbProtocolError(`ADB stream buffer limit exceeded (${this.buffered} > ${this.maxBufferedBytes})`, "ADB_OUTPUT_TOO_LARGE");
        this.ended = true;
        try { socket.destroy(); } catch {}
        this._flush();
        return;
      }
      if (!this._paused && this.buffered >= this.highWaterBytes && typeof socket.pause === "function") {
        this._paused = true;
        try { socket.pause(); } catch {}
      }
      this._flush();
    };
    this._onEnd = () => {
      this.ended = true;
      this._flush();
    };
    this._onClose = () => {
      this.ended = true;
      this._flush();
    };
    this._onError = (err) => {
      this.error = err || new Error("Socket error");
      this.ended = true;
      this._flush();
    };

    socket.on("data", this._onData);
    socket.on("end", this._onEnd);
    socket.on("close", this._onClose);
    socket.on("error", this._onError);
  }

  _maybeResume() {
    if (this._paused && !this.ended && this.buffered < (this.highWaterBytes >> 1) && typeof this.socket.resume === "function") {
      this._paused = false;
      try { this.socket.resume(); } catch {}
    }
  }

  _take(n) {
    if (n === 0) return Buffer.alloc(0);
    if (this.chunks.length === 1 && this.chunks[0].length === n) {
      const only = this.chunks[0];
      this.chunks = [];
      this.buffered = 0;
      this._maybeResume();
      return only;
    }
    const out = Buffer.allocUnsafe(n);
    let written = 0;
    while (written < n && this.chunks.length > 0) {
      const head = this.chunks[0];
      const need = n - written;
      if (head.length <= need) {
        head.copy(out, written);
        written += head.length;
        this.chunks.shift();
      } else {
        head.copy(out, written, 0, need);
        this.chunks[0] = head.subarray(need);
        written += need;
      }
    }
    this.buffered -= written;
    this._maybeResume();
    return out;
  }

  _flush() {
    const w = this.waiter;
    if (!w) return;
    if (w.mode === "exact") {
      if (this.buffered >= w.need) {
        this.waiter = null;
        if (w.timer) clearTimeout(w.timer);
        w.resolve(this._take(w.need));
      } else if (this.error) {
        this.waiter = null;
        if (w.timer) clearTimeout(w.timer);
        w.reject(new AdbProtocolError(`ADB socket error: ${this.error.message}`, "ADB_SOCKET_ERROR"));
      } else if (this.ended) {
        this.waiter = null;
        if (w.timer) clearTimeout(w.timer);
        w.reject(new AdbProtocolError(`Unexpected EOF from ADB (needed ${w.need} bytes, got ${this.buffered})`, "ADB_EOF"));
      }
    } else if (w.mode === "all") {
      if (this.buffered > w.maxBytes) {
        this.waiter = null;
        if (w.timer) clearTimeout(w.timer);
        try { this.socket.destroy(); } catch {}
        w.reject(new AdbProtocolError(`ADB stream exceeded ${w.maxBytes} bytes limit`, "ADB_STREAM_TOO_LARGE"));
      } else if (this.error) {
        this.waiter = null;
        if (w.timer) clearTimeout(w.timer);
        w.reject(new AdbProtocolError(`ADB socket error: ${this.error.message}`, "ADB_SOCKET_ERROR"));
      } else if (this.ended) {
        this.waiter = null;
        if (w.timer) clearTimeout(w.timer);
        w.resolve(this._take(this.buffered));
      }
    }
  }

  readExact(n, timeoutMs = 10000) {
    if (n === 0) return Promise.resolve(Buffer.alloc(0));
    if (this.waiter) return Promise.reject(new AdbProtocolError("Concurrent SocketReader read is not allowed", "ADB_PROTOCOL_STATE"));
    if (this.buffered >= n) return Promise.resolve(this._take(n));
    if (this.error) return Promise.reject(new AdbProtocolError(`ADB socket error: ${this.error.message}`, "ADB_SOCKET_ERROR"));
    if (this.ended) return Promise.reject(new AdbProtocolError(`Unexpected EOF from ADB (needed ${n}, got ${this.buffered})`, "ADB_EOF"));
    const effTimeoutMs = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
      ? Math.min(HARD_MAX_SHELL_TIMEOUT_MS, Math.round(Number(timeoutMs)))
      : 10000;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter && this.waiter.resolve === resolve) {
          this.waiter = null;
          try { this.socket.destroy(); } catch {}
          reject(new AdbProtocolError(`ADB readExact(${n}) timed out after ${effTimeoutMs}ms`, "ADB_TIMEOUT"));
        }
      }, effTimeoutMs);
      if (timer && timer.unref) timer.unref();
      this.waiter = { mode: "exact", need: n, resolve, reject, timer };
    });
  }

  readAll(maxBytes = MAX_SCREENCAP_BYTES, timeoutMs = 15000) {
    if (this.waiter) return Promise.reject(new AdbProtocolError("Concurrent SocketReader read is not allowed", "ADB_PROTOCOL_STATE"));
    if (this.buffered > maxBytes) {
      try { this.socket.destroy(); } catch {}
      return Promise.reject(new AdbProtocolError(`ADB stream exceeded ${maxBytes} bytes limit`, "ADB_STREAM_TOO_LARGE"));
    }
    if (this.error) return Promise.reject(new AdbProtocolError(`ADB socket error: ${this.error.message}`, "ADB_SOCKET_ERROR"));
    if (this.ended) return Promise.resolve(this._take(this.buffered));
    const effTimeoutMs = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
      ? Math.min(HARD_MAX_SHELL_TIMEOUT_MS, Math.round(Number(timeoutMs)))
      : 15000;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter && this.waiter.resolve === resolve) {
          this.waiter = null;
          try { this.socket.destroy(); } catch {}
          reject(new AdbProtocolError(`ADB stream timed out after ${effTimeoutMs}ms`, "ADB_TIMEOUT"));
        }
      }, effTimeoutMs);
      if (timer && timer.unref) timer.unref();
      this.waiter = { mode: "all", maxBytes, resolve, reject, timer };
    });
  }

  drainLeftover() {
    return this._take(this.buffered);
  }

  detach() {
    this.socket.removeListener("data", this._onData);
    this.socket.removeListener("end", this._onEnd);
    this.socket.removeListener("close", this._onClose);
    this.socket.removeListener("error", this._onError);
    if (this.waiter && this.waiter.timer) clearTimeout(this.waiter.timer);
    this.waiter = null;
  }
}

class AdbSmartClient {
  constructor(opts = {}) {
    this.host = opts.host || DEFAULT_ADB_HOST;
    this.port = opts.port || DEFAULT_ADB_PORT;
    this.connectTimeoutMs = opts.connectTimeoutMs || 3000;
  }

  connectSocket(timeoutMs = this.connectTimeoutMs) {
    return new Promise((resolve, reject) => {
      const sock = net.connect({ host: this.host, port: this.port });
      sock.setNoDelay(true);
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        sock.destroy();
        reject(new AdbProtocolError(`ADB server connect timeout (${this.host}:${this.port})`, "ADB_SERVER_DOWN"));
      }, timeoutMs);
      if (timer.unref) timer.unref();
      sock.once("connect", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(sock);
      });
      sock.once("error", (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        sock.destroy();
        const code = err && (err.code === "ECONNREFUSED" || err.code === "ENOENT") ? "ADB_SERVER_DOWN" : "ADB_CONNECT_ERROR";
        reject(new AdbProtocolError(`Cannot connect to ADB server ${this.host}:${this.port}: ${err.message}`, code));
      });
    });
  }

  async readStatus(reader, timeoutMs = 10000) {
    const tagBuf = await reader.readExact(4, timeoutMs);
    const tag = tagBuf.toString("ascii");
    if (tag === "OKAY") return;
    if (tag === "FAIL") {
      const lenHex = (await reader.readExact(4, timeoutMs)).toString("ascii");
      if (!/^[0-9a-fA-F]{4}$/.test(lenHex)) {
        throw new AdbProtocolError(`Malformed ADB FAIL length header: ${JSON.stringify(lenHex)}`, "ADB_MALFORMED_FRAME");
      }
      const msgLen = parseInt(lenHex, 16);
      const msg = msgLen > 0 ? (await reader.readExact(msgLen, timeoutMs)).toString("utf8") : "unknown error";
      const code = /not found|no devices/i.test(msg)
        ? "DEVICE_NOT_FOUND"
        : /offline/i.test(msg)
          ? "DEVICE_OFFLINE"
          : /unauthorized/i.test(msg)
            ? "DEVICE_UNAUTHORIZED"
            : "ADB_FAIL";
      throw new AdbProtocolError(msg, code);
    }
    throw new AdbProtocolError(`Malformed ADB status tag: ${JSON.stringify(tag)}`, "ADB_MALFORMED_FRAME");
  }

  async readLengthPrefixedString(reader, timeoutMs = 10000) {
    const lenHex = (await reader.readExact(4, timeoutMs)).toString("ascii");
    if (!/^[0-9a-fA-F]{4}$/.test(lenHex)) {
      throw new AdbProtocolError(`Malformed ADB 4-hex length: ${JSON.stringify(lenHex)}`, "ADB_MALFORMED_FRAME");
    }
    const len = parseInt(lenHex, 16);
    if (len === 0) return "";
    return (await reader.readExact(len, timeoutMs)).toString("utf8");
  }

  async sendCommand(sock, reader, cmd, timeoutMs = 10000) {
    sock.write(encodeAdbPacket(cmd));
    await this.readStatus(reader, timeoutMs);
  }

  async hostQuery(cmd, opts = {}) {
    const timeoutMs = opts.timeoutMs || 5000;
    const expectPayload = opts.expectPayload !== false;
    const sock = await this.connectSocket(Math.min(timeoutMs, this.connectTimeoutMs));
    const reader = new SocketReader(sock);
    try {
      await this.sendCommand(sock, reader, cmd, timeoutMs);
      if (!expectPayload) return "";
      if (opts.readUntilEof) {
        return (await reader.readAll(opts.maxBytes || 256 * 1024, timeoutMs)).toString("utf8");
      }
      return await this.readLengthPrefixedString(reader, timeoutMs);
    } finally {
      reader.detach();
      sock.destroy();
    }
  }

  async getVersion(timeoutMs = 500) {
    const hex = await this.hostQuery("host:version", { timeoutMs });
    const parsed = parseInt(hex, 16);
    return { hex, version: Number.isFinite(parsed) ? parsed : 0 };
  }

  async listDevices(timeoutMs = 3000) {
    const raw = await this.hostQuery("host:devices-l", { timeoutMs });
    return parseDevicesLong(raw);
  }

  async openDeviceService(serial, service, timeoutMs = 10000) {
    const sock = await this.connectSocket(Math.min(timeoutMs, this.connectTimeoutMs));
    const reader = new SocketReader(sock);
    try {
      const transportCmd = serial ? `host:transport:${serial}` : "host:transport-any";
      await this.sendCommand(sock, reader, transportCmd, timeoutMs);
      await this.sendCommand(sock, reader, service, timeoutMs);
      return { sock, reader };
    } catch (err) {
      reader.detach();
      sock.destroy();
      throw err;
    }
  }

  async execRaw(serial, service, opts = {}) {
    const timeoutMs = opts.timeoutMs || 15000;
    const maxBytes = opts.maxBytes || MAX_SCREENCAP_BYTES;
    const { sock, reader } = await this.openDeviceService(serial, service, timeoutMs);
    try {
      if (opts.stdinBuf && opts.stdinBuf.length > 0) {
        sock.write(opts.stdinBuf);
      }
      if (opts.halfClose) {
        sock.end();
      }
      return await reader.readAll(maxBytes, timeoutMs);
    } finally {
      reader.detach();
      sock.destroy();
    }
  }

  async shellOneshot(serial, command, opts = {}) {
    const timeoutMs = opts.timeoutMs != null ? clampInt(opts.timeoutMs, 1000, 120000, DEFAULT_SHELL_TIMEOUT_MS) : DEFAULT_SHELL_TIMEOUT_MS;
    const maxBytes = opts.maxBytes || DEFAULT_MAX_OUTPUT_BYTES;
    const t0 = performance.now();
    const token = `__RDXRC_${crypto.randomBytes(6).toString("hex")}__`;
    const wrapped = `( eval ${shellSingleQuote(String(command) + "\n")} ) </dev/null 2>&1; printf '\\n%s%s:%d\\n' '${token.slice(0, 8)}' '${token.slice(8)}' "$?"`;
    let rawBuf;
    try {
      rawBuf = await this.execRaw(serial, `exec:${wrapped}`, { timeoutMs, maxBytes: Math.max(maxBytes * 2, 1024 * 1024) });
    } catch (err) {
      if (err && err.code === "ADB_FAIL" && /unknown|closed|exec/i.test(err.message)) {
        rawBuf = await this.execRaw(serial, `shell:${wrapped}`, { timeoutMs, maxBytes: Math.max(maxBytes * 2, 1024 * 1024) });
      } else {
        throw err;
      }
    }
    const str = rawBuf.toString("utf8").replace(/\r\n/g, "\n");
    const markerRe = new RegExp(`(?:^|\\n)${token}:(\\d+)\\s*$`);
    const m = markerRe.exec(str);
    let exitCode = 0;
    let body = str;
    if (m) {
      exitCode = parseInt(m[1], 10);
      body = str.slice(0, m.index);
    }
    const safeBody = opts.redact === false ? body : redactSecrets(body);
    const tr = truncateSmart(safeBody, maxBytes);
    return {
      ok: exitCode === 0,
      exitCode,
      stdout: tr.text,
      truncated: tr.truncated,
      totalBytes: tr.totalBytes,
      durationMs: Math.round(performance.now() - t0),
      transport: "oneshot",
    };
  }

  // ---- Native ADB `sync:` protocol (zero `adb.exe` child spawn!) ----

  _encodeSyncPath(rawPath, label = "sync path") {
    const buf = Buffer.from(String(rawPath), "utf8");
    if (buf.length === 0 || buf.length > 1024) {
      throw new AdbProtocolError(`ADB ${label} must be 1..1024 UTF-8 bytes (got ${buf.length}).`, "INVALID_ARGS");
    }
    return buf;
  }

  _assertNotSymlinkTarget(targetPath, actionLabel = "write to") {
    const resolved = path.resolve(String(targetPath));
    const root = path.parse(resolved).root;
    const rel = root ? resolved.slice(root.length) : resolved;
    const parts = rel.split(/[\\/]+/).filter(Boolean);
    const darwinSysLinks = process.platform === "darwin" ? new Set(["/var", "/tmp", "/etc"]) : null;
    let cur = root;
    const candidates = [];
    for (const part of parts) {
      cur = cur ? path.join(cur, part) : part;
      if (darwinSysLinks && darwinSysLinks.has(cur) && cur !== resolved) continue;
      candidates.push(cur);
    }
    if (candidates.length === 0) candidates.push(resolved);
    for (const p of candidates) {
      try {
        if (fs.lstatSync(p).isSymbolicLink()) {
          throw new AdbProtocolError(`Refusing to ${actionLabel} symlink destination: ${targetPath}`, "SYMLINK_NOT_ALLOWED");
        }
      } catch (err) {
        if (err instanceof AdbProtocolError) throw err;
        if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) break;
        throw new AdbProtocolError(`Cannot inspect path '${targetPath}': ${err && err.message ? err.message : err}`, "SYMLINK_NOT_ALLOWED");
      }
    }
  }

  _syncHeader(id, arg) {
    const b = Buffer.allocUnsafe(8);
    b.write(id, 0, 4, "ascii");
    b.writeUInt32LE(arg >>> 0, 4);
    return b;
  }

  async _readSyncFail(reader, timeoutMs) {
    const len = (await reader.readExact(4, timeoutMs)).readUInt32LE(0);
    const msg = len > 0 && len <= 65536 ? (await reader.readExact(len, timeoutMs)).toString("utf8") : "sync error";
    throw new AdbProtocolError(msg, "ADB_SYNC_FAIL");
  }

  async syncStat(serial, remotePath, timeoutMs = 10000) {
    const effTimeoutMs = timeoutMs != null ? clampInt(timeoutMs, 1000, 120000, 10000) : 10000;
    const pathBuf = this._encodeSyncPath(remotePath, "sync STAT path");
    const { sock, reader } = await this.openDeviceService(serial, "sync:", effTimeoutMs);
    try {
      sock.write(Buffer.concat([this._syncHeader("STAT", pathBuf.length), pathBuf]));
      const tag = (await reader.readExact(4, effTimeoutMs)).toString("ascii");
      if (tag === "FAIL") await this._readSyncFail(reader, effTimeoutMs);
      if (tag !== "STAT") throw new AdbProtocolError(`Unexpected sync STAT tag: ${tag}`, "ADB_MALFORMED_FRAME");
      const meta = await reader.readExact(12, effTimeoutMs);
      const mode = meta.readUInt32LE(0);
      const size = meta.readUInt32LE(4);
      const mtime = meta.readUInt32LE(8);
      const exists = mode !== 0 || size !== 0 || mtime !== 0;
      const type = !exists ? "missing"
        : (mode & 0o170000) === 0o040000 ? "dir"
          : (mode & 0o170000) === 0o120000 ? "symlink"
            : (mode & 0o170000) === 0o100000 ? "file" : "other";
      sock.write(this._syncHeader("QUIT", 0));
      return {
        exists,
        path: remotePath,
        type,
        mode,
        modeOctal: exists ? "0" + (mode & 0o7777).toString(8) : null,
        size,
        mtime,
        mtimeIso: mtime ? new Date(mtime * 1000).toISOString() : null,
      };
    } finally {
      reader.detach();
      sock.destroy();
    }
  }

  async syncList(serial, remotePath, opts = {}) {
    const timeoutMs = opts.timeoutMs != null ? clampInt(opts.timeoutMs, 1000, 120000, 10000) : 10000;
    const maxEntries = clampInt(opts.maxEntries, 1, 2000, 200);
    const deadline = Date.now() + timeoutMs;
    const rem = () => {
      const left = deadline - Date.now();
      if (left <= 0) throw new AdbProtocolError(`ADB sync LIST timed out after ${timeoutMs}ms`, "ADB_TIMEOUT");
      return left;
    };
    const pathBuf = this._encodeSyncPath(remotePath, "sync LIST path");
    const { sock, reader } = await this.openDeviceService(serial, "sync:", rem());
    try {
      sock.write(Buffer.concat([this._syncHeader("LIST", pathBuf.length), pathBuf]));
      const entries = [];
      let truncated = false;
      while (true) {
        const tag = (await reader.readExact(4, rem())).toString("ascii");
        if (tag === "DONE") {
          // DONE is followed by 16 zero bytes in DENT format
          await reader.readExact(16, Math.min(1000, rem())).catch(() => {});
          break;
        }
        if (tag === "FAIL") await this._readSyncFail(reader, rem());
        if (tag !== "DENT") throw new AdbProtocolError(`Unexpected sync LIST tag: ${tag}`, "ADB_MALFORMED_FRAME");
        const meta = await reader.readExact(16, rem());
        const mode = meta.readUInt32LE(0);
        const size = meta.readUInt32LE(4);
        const mtime = meta.readUInt32LE(8);
        const nameLen = meta.readUInt32LE(12);
        if (nameLen > 65536) {
          throw new AdbProtocolError(`Invalid sync LIST name length: ${nameLen}`, "ADB_MALFORMED_FRAME");
        }
        const name = nameLen > 0 ? (await reader.readExact(nameLen, rem())).toString("utf8") : "";
        if (name === "." || name === "..") continue;
        if (entries.length < maxEntries) {
          const type = (mode & 0o170000) === 0o040000 ? "dir"
            : (mode & 0o170000) === 0o120000 ? "symlink" : "file";
          entries.push({ name, type, size, modeOctal: "0" + (mode & 0o7777).toString(8), mtime });
        } else {
          truncated = true;
          break;
        }
      }
      if (!truncated) sock.write(this._syncHeader("QUIT", 0));
      return { path: remotePath, count: entries.length, truncated, entries };
    } finally {
      reader.detach();
      sock.destroy();
    }
  }

  async syncPull(serial, remotePath, opts = {}) {
    const timeoutMs = opts.timeoutMs != null ? clampInt(opts.timeoutMs, 1000, 120000, 30000) : 30000;
    const maxBytes = clampInt(opts.maxBytes, 1024, HARD_FILE_MAX_BYTES, DEFAULT_FILE_MAX_BYTES);
    const pathBuf = this._encodeSyncPath(remotePath, "sync RECV path");
    if (opts.localPath) {
      this._assertNotSymlinkTarget(opts.localPath);
    }
    const deadline = Date.now() + timeoutMs;
    const remainingMs = () => {
      const rem = deadline - Date.now();
      if (rem <= 0) {
        throw new AdbProtocolError(`ADB sync pull timed out after ${timeoutMs}ms`, "ADB_TIMEOUT");
      }
      return rem;
    };
    const { sock, reader } = await this.openDeviceService(serial, "sync:", remainingMs());
    const hash = crypto.createHash("sha256");
    let fd = null;
    let tmpPath = null;
    const memChunks = opts.localPath ? null : [];
    let total = 0;
    const ensureTmpFd = () => {
      if (fd !== null || !opts.localPath) return;
      this._assertNotSymlinkTarget(opts.localPath);
      fs.mkdirSync(path.dirname(opts.localPath), { recursive: true });
      tmpPath = `${opts.localPath}.rdxtmp.${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
      fd = fs.openSync(tmpPath, "wx");
    };
    try {
      sock.write(Buffer.concat([this._syncHeader("RECV", pathBuf.length), pathBuf]));
      while (true) {
        const tag = (await reader.readExact(4, remainingMs())).toString("ascii");
        if (tag === "DONE") {
          await reader.readExact(4, remainingMs()).catch(() => {});
          ensureTmpFd(); // Handles empty 0-byte remote files cleanly
          break;
        }
        if (tag === "FAIL") await this._readSyncFail(reader, remainingMs());
        if (tag !== "DATA") throw new AdbProtocolError(`Unexpected sync RECV tag: ${tag}`, "ADB_MALFORMED_FRAME");
        const chunkLen = (await reader.readExact(4, remainingMs())).readUInt32LE(0);
        if (chunkLen > 4 * 1024 * 1024) {
          throw new AdbProtocolError(`Invalid sync DATA chunk length: ${chunkLen}`, "ADB_MALFORMED_FRAME");
        }
        total += chunkLen;
        if (total > maxBytes) {
          throw new AdbProtocolError(`Remote file exceeds max_bytes (${maxBytes})`, "FILE_TOO_LARGE");
        }
        const chunk = chunkLen > 0 ? await reader.readExact(chunkLen, remainingMs()) : Buffer.alloc(0);
        if (chunk.length > 0) {
          hash.update(chunk);
          if (opts.localPath) {
            ensureTmpFd();
            let written = 0;
            while (written < chunk.length) {
              const n = fs.writeSync(fd, chunk, written, chunk.length - written);
              if (n <= 0) {
                throw new AdbProtocolError(`Short write while pulling '${remotePath}' to '${opts.localPath}' (wrote ${written}/${chunk.length} bytes)`, "SHORT_WRITE");
              }
              written += n;
            }
          } else {
            memChunks.push(chunk);
          }
        }
      }
      if (fd !== null) {
        fs.closeSync(fd);
        fd = null;
        const maxAttempts = 4;
        const spinBuf = typeof SharedArrayBuffer === "function" ? new Int32Array(new SharedArrayBuffer(4)) : null;
        let renamed = false;
        let lastRenErr = null;
        for (let attempt = 0; attempt < maxAttempts && !renamed; attempt += 1) {
          this._assertNotSymlinkTarget(opts.localPath);
          try {
            fs.renameSync(tmpPath, opts.localPath);
            renamed = true;
          } catch (renErr) {
            lastRenErr = renErr;
            const code = renErr && renErr.code ? String(renErr.code) : "";
            if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") throw renErr;
            if (attempt < maxAttempts - 1 && spinBuf) {
              try { Atomics.wait(spinBuf, 0, 0, Math.min(24, 8 * (attempt + 1))); } catch {}
            }
          }
        }
        if (!renamed) throw lastRenErr || new Error("ADB sync pull rename failed");
        tmpPath = null;
      }
      sock.write(this._syncHeader("QUIT", 0));
      return {
        bytes: total,
        sha256: hash.digest("hex"),
        buffer: memChunks ? Buffer.concat(memChunks, total) : null,
      };
    } finally {
      if (fd !== null) {
        try { fs.closeSync(fd); } catch {}
      }
      if (tmpPath) {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
      reader.detach();
      sock.destroy();
    }
  }

  async syncPush(serial, remotePath, dataOrLocalPath, opts = {}) {
    const timeoutMs = opts.timeoutMs != null ? clampInt(opts.timeoutMs, 1000, 120000, 30000) : 30000;
    const maxBytes = clampInt(opts.maxBytes, 1024, HARD_FILE_MAX_BYTES, DEFAULT_FILE_MAX_BYTES);
    const mode = Number.isInteger(opts.mode) ? (opts.mode & 0o7777) : 0o644;
    const isBuf = Buffer.isBuffer(dataOrLocalPath);
    let mtime = Math.floor(Date.now() / 1000);
    let fileSize = 0;
    if (isBuf) {
      fileSize = dataOrLocalPath.length;
    } else {
      this._assertNotSymlinkTarget(dataOrLocalPath, "read from");
      const st = fs.statSync(dataOrLocalPath);
      if (!st.isFile()) throw new AdbProtocolError(`Not a regular file: ${dataOrLocalPath}`, "INVALID_LOCAL_FILE");
      fileSize = st.size;
      mtime = Math.floor(st.mtimeMs / 1000);
    }
    if (fileSize > maxBytes) {
      throw new AdbProtocolError(`Local file (${fileSize} bytes) exceeds max_bytes (${maxBytes})`, "FILE_TOO_LARGE");
    }

    const spec = this._encodeSyncPath(`${remotePath},${mode}`, "sync SEND spec");
    const deadline = Date.now() + timeoutMs;
    const remainingMs = () => {
      const rem = deadline - Date.now();
      if (rem <= 0) {
        throw new AdbProtocolError(`ADB sync push timed out after ${timeoutMs}ms`, "ADB_TIMEOUT");
      }
      return rem;
    };
    const { sock, reader } = await this.openDeviceService(serial, "sync:", remainingMs());
    const hash = crypto.createHash("sha256");
    let fd = null;
    try {
      const writeChunk = async (buf) => {
        if (sock.destroyed || !sock.writable) {
          throw new AdbProtocolError("ADB sync socket closed while writing", "ADB_EOF");
        }
        const rem = remainingMs();
        const ok = sock.write(buf);
        if (!ok) {
          await new Promise((res, rej) => {
            let settled = false;
            const cleanup = () => {
              sock.removeListener("drain", onDrain);
              sock.removeListener("error", onErr);
              sock.removeListener("close", onClose);
              if (timer) clearTimeout(timer);
            };
            const onErr = (e) => {
              if (settled) return;
              settled = true; cleanup();
              rej(new AdbProtocolError(`ADB sync write error: ${e && e.message ? e.message : e}`, "ADB_SOCKET_ERROR"));
            };
            const onClose = () => {
              if (settled) return;
              settled = true; cleanup();
              rej(new AdbProtocolError("ADB sync socket closed while backpressured", "ADB_EOF"));
            };
            const onDrain = () => {
              if (settled) return;
              settled = true; cleanup();
              res();
            };
            const timer = setTimeout(() => {
              if (settled) return;
              settled = true; cleanup();
              try { sock.destroy(); } catch {}
              rej(new AdbProtocolError(`ADB sync write timed out after ${timeoutMs}ms`, "ADB_TIMEOUT"));
            }, Math.max(1, rem));
            if (timer && timer.unref) timer.unref();
            sock.once("drain", onDrain);
            sock.once("error", onErr);
            sock.once("close", onClose);
          });
        }
      };

      await writeChunk(Buffer.concat([this._syncHeader("SEND", spec.length), spec]));
      let bytesSent = 0;
      if (isBuf) {
        for (let off = 0; off < dataOrLocalPath.length; off += SYNC_CHUNK_SIZE) {
          const slice = dataOrLocalPath.subarray(off, Math.min(off + SYNC_CHUNK_SIZE, dataOrLocalPath.length));
          hash.update(slice);
          await writeChunk(Buffer.concat([this._syncHeader("DATA", slice.length), slice]));
          bytesSent += slice.length;
        }
      } else {
        fd = fs.openSync(dataOrLocalPath, "r");
        const buf = Buffer.allocUnsafe(SYNC_CHUNK_SIZE);
        let pos = 0;
        while (pos < fileSize) {
          const n = fs.readSync(fd, buf, 0, Math.min(SYNC_CHUNK_SIZE, fileSize - pos), pos);
          if (n <= 0) break;
          const slice = buf.subarray(0, n);
          hash.update(slice);
          await writeChunk(Buffer.concat([this._syncHeader("DATA", n), slice]));
          pos += n;
        }
        bytesSent = pos;
      }
      await writeChunk(this._syncHeader("DONE", mtime));
      const tag = (await reader.readExact(4, remainingMs())).toString("ascii");
      if (tag === "FAIL") await this._readSyncFail(reader, remainingMs());
      if (tag !== "OKAY") throw new AdbProtocolError(`Unexpected sync SEND response tag: ${tag}`, "ADB_MALFORMED_FRAME");
      await reader.readExact(4, remainingMs()).catch(() => {});
      sock.write(this._syncHeader("QUIT", 0));
      return { bytes: bytesSent, sha256: hash.digest("hex"), modeOctal: "0" + mode.toString(8), mtime };
    } finally {
      if (fd !== null) {
        try { fs.closeSync(fd); } catch {}
      }
      reader.detach();
      sock.destroy();
    }
  }
}

function parseDevicesLong(raw) {
  const devices = [];
  for (const line of String(raw || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2) continue;
    const serial = parts[0];
    const state = parts[1];
    const props = {};
    for (let i = 2; i < parts.length; i++) {
      const eq = parts[i].indexOf(":");
      if (eq > 0) props[parts[i].slice(0, eq)] = parts[i].slice(eq + 1);
    }
    const isWifi = /^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(serial) || /^\[[0-9a-fA-F:%._-]+\]:\d+$/.test(serial) || /_adb-tls-connect\._tcp/i.test(serial);
    const isEmulator = /^emulator-\d+$/i.test(serial);
    devices.push({
      serial,
      state,
      online: state === "device",
      transport: isEmulator ? "emulator" : isWifi ? "wifi" : "usb",
      model: props.model || null,
      product: props.product || null,
      device: props.device || null,
      transportId: props.transport_id ? parseInt(props.transport_id, 10) : null,
      usb: props.usb || null,
    });
  }
  return devices;
}

// =============================================================================
// Persistent Sentinel-Framed ADB Shell Worker & Pool
// (StringDecoder('utf8') + bounded buffer + O(N) tail scanning + auto-reconnect)
// =============================================================================

class PersistentAdbShellWorker {
  constructor(client, serial, opts = {}) {
    this.client = client;
    this.serial = serial;
    this.idleTtlMs = opts.idleTtlMs || WORKER_IDLE_TTL_MS;
    this.sock = null;
    this.decoder = new StringDecoder("utf8");
    this.ready = false;
    this.closed = false;
    this.busy = false;
    this.current = null;
    this.idleTimer = null;
    this.commandCount = 0;
    this.lastUsedAt = Date.now();
    this.mode = null; // "exec" | "shell"
    this._pendingCr = false;
  }

  async connect(timeoutMs = 5000) {
    if (this.closed) throw new AdbProtocolError("Worker is closed", "WORKER_CLOSED");
    if (this.ready && this.sock && !this.sock.destroyed) return;

    let opened;
    try {
      opened = await this.client.openDeviceService(this.serial, "exec:sh -s", timeoutMs);
      this.mode = "exec";
    } catch (err) {
      if (err && (err.code === "ADB_FAIL" || err.code === "ADB_MALFORMED_FRAME")) {
        opened = await this.client.openDeviceService(this.serial, "shell:sh -s", timeoutMs);
        this.mode = "shell";
      } else {
        throw err;
      }
    }

    const { sock, reader } = opened;
    if (this.closed) {
      reader.detach();
      sock.destroy();
      throw new AdbProtocolError("Worker is closed", "WORKER_CLOSED");
    }
    const leftover = reader.drainLeftover();
    reader.detach();
    this.sock = sock;
    this.decoder = new StringDecoder("utf8");
    this._pendingCr = false;

    sock.on("data", (chunk) => this._onData(chunk));
    sock.on("error", (err) => this._failAndClose(new AdbProtocolError(`ADB shell disconnected: ${err.message}`, "ADB_DISCONNECTED")));
    sock.on("close", () => this._failAndClose(new AdbProtocolError("ADB shell stream closed", "ADB_DISCONNECTED")));

    if (leftover && leftover.length > 0) this._onData(leftover);

    // Quick readiness sentinel probe (split token in printf so PTY echo never falsely matches!)
    const readyTok = `__RDX_RDY_${crypto.randomBytes(6).toString("hex")}__`;
    const rA = readyTok.slice(0, 10);
    const rB = readyTok.slice(10);
    const prep = this.mode === "shell"
      ? `stty -echo 2>/dev/null; printf '\\n%s%s\\n' '${rA}' '${rB}'\n`
      : `printf '%s%s\\n' '${rA}' '${rB}'\n`;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._failAndClose(new AdbProtocolError(`ADB shell handshake timed out after ${timeoutMs}ms`, "ADB_TIMEOUT"));
        reject(new AdbProtocolError(`ADB shell handshake timed out after ${timeoutMs}ms`, "ADB_TIMEOUT"));
      }, timeoutMs);
      if (timer.unref) timer.unref();
      this.current = {
        handshake: true,
        marker: readyTok,
        tail: "",
        resolve: () => { clearTimeout(timer); resolve(); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      };
      sock.write(prep);
    });

    this.ready = true;
    this._armIdleTimer();
  }

  _armIdleTimer() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.idleTtlMs > 0 && !this.closed) {
      this.idleTimer = setTimeout(() => {
        if (!this.busy) this.destroy();
      }, this.idleTtlMs);
      if (this.idleTimer.unref) this.idleTimer.unref();
    }
  }

  _onData(chunk) {
    let str = this.decoder.write(chunk);
    if (!str) return;
    if (this.mode === "shell") {
      if (this._pendingCr) {
        str = "\r" + str;
        this._pendingCr = false;
      }
      if (str.endsWith("\r")) {
        this._pendingCr = true;
        str = str.slice(0, -1);
        if (!str) return;
      }
      str = str.replace(/\r\n/g, "\n");
    }
    const norm = str;
    const cur = this.current;
    if (!cur) return;

    if (cur.handshake) {
      cur.tail = (cur.tail + norm).slice(-256);
      if (cur.tail.includes(cur.marker + "\n")) {
        this.current = null;
        cur.resolve();
      }
      return;
    }

    // Bounded storage + O(N) incremental tail scan for sentinel `<marker>:<exitCode>\n`
    const chunkBytes = Buffer.byteLength(norm, "utf8");
    cur.totalBytes += chunkBytes;

    // Keep rolling search window spanning end of previous data + current chunk
    const markerWindowPrefix = cur.searchTail;
    const combined = markerWindowPrefix + norm;
    const mIdx = combined.indexOf(cur.marker + ":");
    if (mIdx >= 0) {
      const afterColon = combined.slice(mIdx + cur.marker.length + 1);
      const nlIdx = afterColon.indexOf("\n");
      if (nlIdx >= 0) {
        const rawRcStr = afterColon.slice(0, nlIdx);
        const rcStr = rawRcStr.trim();
        const exitCode = /^\d+$/.test(rcStr) ? parseInt(rcStr, 10) : 0;
        // Compute how many chars of `norm` belong before the marker
        const beforeInNorm = mIdx - markerWindowPrefix.length;
        if (beforeInNorm > 0) {
          this._appendBounded(cur, norm.slice(0, beforeInNorm));
        } else if (beforeInNorm < 0) {
          // Part of marker was already appended to tail/head — trim those exact chars
          this._trimTrailing(cur, -beforeInNorm);
        }
        // Adjust totalBytes to exclude the sentinel line + single synthetic leading newline
        const sentinelLen = Buffer.byteLength(`${cur.marker}:${rawRcStr}\n`, "utf8");
        cur.totalBytes = Math.max(0, cur.totalBytes - sentinelLen);
        if (this._stripOneTrailingNewline(cur)) {
          cur.totalBytes = Math.max(0, cur.totalBytes - 1);
        }
        this.current = null;
        this.busy = false;
        this.lastUsedAt = Date.now();
        this.commandCount += 1;
        this._armIdleTimer();
        cur.resolve(this._finalizeOutput(cur, exitCode));
        return;
      }
      // Marker started at very end without trailing newline yet — keep in searchTail and append norm
    }

    this._appendBounded(cur, norm);
    const keepLen = cur.marker.length + 16;
    cur.searchTail = combined.length > keepLen ? combined.slice(-keepLen) : combined;
  }

  _sliceUtf8Head(buf, maxBytes) {
    if (buf.length <= maxBytes) return buf.toString("utf8");
    const dec = new StringDecoder("utf8");
    return dec.write(buf.subarray(0, Math.max(0, maxBytes)));
  }

  _sliceUtf8Tail(buf, maxBytes) {
    if (buf.length <= maxBytes) return buf.toString("utf8");
    const slice = buf.subarray(buf.length - Math.max(0, maxBytes));
    let start = 0;
    while (start < slice.length && (slice[start] & 0xc0) === 0x80) start += 1;
    return slice.subarray(start).toString("utf8");
  }

  _ensureTailState(cur) {
    if (!Array.isArray(cur.tailChunks)) {
      cur.tailChunks = cur.tailBuf && cur.tailBuf.length > 0 ? [cur.tailBuf] : [];
      cur.tailBytes = cur.tailChunks.reduce((sum, b) => sum + b.length, 0);
    }
    if (typeof cur.droppedBytes !== "number") cur.droppedBytes = 0;
    if (typeof cur.inTail !== "boolean") cur.inTail = cur.tailBytes > 0 || cur.droppedBytes > 0 || Boolean(cur.truncated);
  }

  _compactTail(cur, keepBytes) {
    let excess = cur.tailBytes - keepBytes;
    if (excess <= 0) return;
    cur.droppedBytes += excess;
    cur.tailBytes = keepBytes;
    while (excess > 0 && cur.tailChunks.length > 0) {
      const first = cur.tailChunks[0];
      if (first.length <= excess) {
        cur.tailChunks.shift();
        excess -= first.length;
      } else {
        cur.tailChunks[0] = first.subarray(excess);
        excess = 0;
      }
    }
  }

  _appendBounded(cur, text) {
    if (!text) return;
    this._ensureTailState(cur);
    const textBuf = Buffer.from(text, "utf8");
    if (!cur.inTail) {
      if (cur.headBytes + textBuf.length <= cur.headCap) {
        cur.head += text;
        cur.headBytes += textBuf.length;
        return;
      }
      const remainBytes = Math.max(0, cur.headCap - cur.headBytes);
      if (remainBytes > 0) {
        const headPart = this._sliceUtf8Head(textBuf, remainBytes);
        const headPartBytes = Buffer.byteLength(headPart, "utf8");
        cur.head += headPart;
        cur.headBytes += headPartBytes;
        const tailPart = Buffer.from(textBuf.subarray(headPartBytes));
        if (tailPart.length > 0) {
          cur.tailChunks.push(tailPart);
          cur.tailBytes += tailPart.length;
        }
      } else {
        cur.tailChunks.push(textBuf);
        cur.tailBytes += textBuf.length;
      }
      cur.inTail = true;
    } else {
      cur.tailChunks.push(textBuf);
      cur.tailBytes += textBuf.length;
    }
    const minFullTail = Math.max(cur.tailCapBytes, cur.maxBytes - cur.headCap);
    const redactCap = typeof cur.redactCap === "number" ? cur.redactCap : 0;
    const ringKeep = Math.max(minFullTail + cur.marker.length + 64, redactCap);
    if (cur.tailBytes > ringKeep * 2) {
      this._compactTail(cur, ringKeep);
    }
    cur.truncated = cur.droppedBytes > 0;
  }

  _trimTrailing(cur, charCount) {
    if (charCount <= 0) return;
    this._ensureTailState(cur);
    let rem = charCount;
    // Sentinel chars are pure ASCII (1 byte = 1 UTF-16 code unit)
    while (rem > 0 && cur.tailChunks.length > 0) {
      const last = cur.tailChunks[cur.tailChunks.length - 1];
      if (last.length <= rem) {
        cur.tailChunks.pop();
        cur.tailBytes -= last.length;
        rem -= last.length;
      } else {
        cur.tailChunks[cur.tailChunks.length - 1] = last.subarray(0, last.length - rem);
        cur.tailBytes -= rem;
        rem = 0;
      }
    }
    if (rem > 0 && cur.droppedBytes === 0) {
      cur.head = cur.head.slice(0, Math.max(0, cur.head.length - rem));
      cur.headBytes = Buffer.byteLength(cur.head, "utf8");
    }
  }

  _stripOneTrailingNewline(cur) {
    this._ensureTailState(cur);
    while (cur.tailChunks.length > 0 && cur.tailChunks[cur.tailChunks.length - 1].length === 0) {
      cur.tailChunks.pop();
    }
    if (cur.tailChunks.length > 0) {
      const last = cur.tailChunks[cur.tailChunks.length - 1];
      if (last[last.length - 1] === 0x0a) {
        if (last.length === 1) cur.tailChunks.pop();
        else cur.tailChunks[cur.tailChunks.length - 1] = last.subarray(0, last.length - 1);
        cur.tailBytes = Math.max(0, cur.tailBytes - 1);
        return true;
      }
      return false;
    }
    if (cur.droppedBytes === 0 && cur.head.endsWith("\n")) {
      cur.head = cur.head.slice(0, -1);
      cur.headBytes = Math.max(0, cur.headBytes - 1);
      return true;
    }
    return false;
  }

  _finalizeOutput(cur, exitCode) {
    this._ensureTailState(cur);
    const tailBuf = cur.tailChunks.length === 0
      ? Buffer.alloc(0)
      : (cur.tailChunks.length === 1 ? cur.tailChunks[0] : Buffer.concat(cur.tailChunks, cur.tailBytes));
    const shouldRedact = cur.redact === true;
    const formatTruncated = (headBuf, tBuf, totalBytes, droppedBytes) => {
      const headStr = this._sliceUtf8Head(headBuf, cur.headCap);
      const headBytes = Buffer.byteLength(headStr, "utf8");
      const tailTrim = this._sliceUtf8Tail(tBuf, cur.tailCapBytes);
      const tailBytes = Buffer.byteLength(tailTrim, "utf8");
      const omitted = Math.max(droppedBytes, totalBytes - headBytes - tailBytes);
      const sep = `\n...[truncated ${omitted} bytes of ${totalBytes}]...\n`;
      const sepBytes = Buffer.byteLength(sep, "utf8");
      const availTail = Math.max(0, cur.maxBytes - headBytes - sepBytes);
      const finalTail = tailBytes > availTail ? this._sliceUtf8Tail(tBuf, availTail) : tailTrim;
      const finalOmitted = Math.max(0, droppedBytes, totalBytes - headBytes - Buffer.byteLength(finalTail, "utf8"));
      cur.droppedBytes = finalOmitted;
      cur.truncated = finalOmitted > 0;
      if (finalOmitted <= 0) return `${headStr}${finalTail}`;
      return `${headStr}\n...[truncated ${finalOmitted} bytes of ${totalBytes}]...\n${finalTail}`;
    };
    let stdout;
    if (cur.droppedBytes === 0) {
      const rawFull = tailBuf.length > 0 ? cur.head + tailBuf.toString("utf8") : cur.head;
      const full = shouldRedact ? redactSecrets(rawFull) : rawFull;
      const fullBuf = Buffer.from(full, "utf8");
      if (fullBuf.length <= cur.maxBytes) {
        cur.truncated = false;
        stdout = full;
      } else {
        stdout = formatTruncated(fullBuf, fullBuf, Math.max(cur.totalBytes, fullBuf.length), 0);
      }
    } else {
      const headBuf = Buffer.from(shouldRedact ? redactSecrets(cur.head) : cur.head, "utf8");
      const safeTailBuf = shouldRedact ? Buffer.from(redactSecrets(tailBuf.toString("utf8")), "utf8") : tailBuf;
      stdout = formatTruncated(headBuf, safeTailBuf, cur.totalBytes, cur.droppedBytes);
    }
    return {
      ok: exitCode === 0,
      exitCode,
      stdout,
      truncated: cur.truncated,
      totalBytes: cur.totalBytes,
      durationMs: Math.round(performance.now() - cur.t0),
      transport: "pool",
      workerMode: this.mode,
    };
  }

  _failAndClose(err) {
    this.ready = false;
    this.closed = true;
    this.busy = false;
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    const cur = this.current;
    this.current = null;
    if (cur && cur.reject) cur.reject(err);
    if (this.sock && !this.sock.destroyed) {
      try { this.sock.destroy(); } catch {}
    }
  }

  exec(command, opts = {}) {
    if (this.closed || !this.ready || !this.sock || this.sock.destroyed) {
      if (opts._callerOwnsBusy) this.busy = false;
      return Promise.reject(new AdbProtocolError("Shell worker not ready", "ADB_DISCONNECTED"));
    }
    if (this.busy && !opts._callerOwnsBusy) {
      return Promise.reject(new AdbProtocolError("Shell worker busy", "WORKER_BUSY"));
    }
    const cmdStr = String(command == null ? "" : command);
    if (cmdStr.includes("\0")) {
      if (opts._callerOwnsBusy) this.busy = false;
      return Promise.reject(new AdbProtocolError("ADB shell command must not contain NUL bytes", "INVALID_COMMAND"));
    }
    const timeoutMs = clampInt(opts.timeoutMs, 200, HARD_MAX_SHELL_TIMEOUT_MS, DEFAULT_SHELL_TIMEOUT_MS);
    const maxBytes = clampInt(opts.maxBytes, 512, HARD_MAX_OUTPUT_BYTES, DEFAULT_MAX_OUTPUT_BYTES);
    const marker = `__RDX_P_${crypto.randomBytes(6).toString("hex")}__`;
    const mA = marker.slice(0, 8);
    const mB = marker.slice(8);
    const t0 = performance.now();
    this.busy = true;
    this._pendingCr = false;
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const err = new AdbProtocolError(`ADB shell command timed out after ${timeoutMs}ms`, "ADB_TIMEOUT");
        this._failAndClose(err);
      }, timeoutMs);
      if (timer.unref) timer.unref();

      const headCap = Math.max(128, Math.floor((maxBytes - 72) * 0.65));
      const tailCapBytes = Math.max(64, maxBytes - headCap - 72);
      const shouldRedact = opts.redact !== false;
      const redactCap = shouldRedact ? Math.min(2 * 1024 * 1024, Math.max(maxBytes * 2, 65536)) : 0;
      this.current = {
        handshake: false,
        marker,
        t0,
        maxBytes,
        redact: shouldRedact,
        redactCap,
        head: "",
        headBytes: 0,
        headCap,
        tailChunks: [],
        tailBytes: 0,
        droppedBytes: 0,
        inTail: false,
        tailCapBytes,
        searchTail: "",
        truncated: false,
        totalBytes: 0,
        resolve: (res) => { clearTimeout(timer); resolve(res); },
        reject: (err) => { clearTimeout(timer); reject(err); },
      };

      // Eval inside subshell w/ </dev/null isolates trailing `# comments`, unclosed quotes,
      // unbalanced `)`, `cd`/`exit`/`set`, and prevents `cat`/`read` from consuming worker stdin.
      // Split sentinel across two printf args so PTY echo cannot falsely trigger completion.
      const payload = `( eval ${shellSingleQuote(cmdStr + "\n")} ) </dev/null 2>&1; printf '\\n%s%s:%d\\n' '${mA}' '${mB}' "$?"\n`;
      try {
        this.sock.write(payload, "utf8");
      } catch (err) {
        this._failAndClose(new AdbProtocolError(`Failed writing to ADB shell: ${err.message}`, "ADB_DISCONNECTED"));
      }
    });
  }

  destroy() {
    this._failAndClose(new AdbProtocolError("Shell worker destroyed", "WORKER_CLOSED"));
  }
}

// =============================================================================
// Compact UIAutomator XML Parser + Fast Perceptual 64-bit dHash
// =============================================================================

function decodeXmlEntities(str) {
  if (!str || !str.includes("&")) return str || "";
  return str.replace(/&(#x[0-9a-fA-F]+|#\d+|quot|apos|lt|gt|amp);/g, (_, ent) => {
    if (ent === "quot") return "\"";
    if (ent === "apos") return "'";
    if (ent === "lt") return "<";
    if (ent === "gt") return ">";
    if (ent === "amp") return "&";
    if (ent.startsWith("#x")) {
      const cpVal = parseInt(ent.slice(2), 16);
      return Number.isInteger(cpVal) && cpVal >= 0 && cpVal <= 0x10ffff ? String.fromCodePoint(cpVal) : "";
    }
    if (ent.startsWith("#")) {
      const cpVal = parseInt(ent.slice(1), 10);
      return Number.isInteger(cpVal) && cpVal >= 0 && cpVal <= 0x10ffff ? String.fromCodePoint(cpVal) : "";
    }
    return `&${ent};`;
  });
}

function shortClassName(cls) {
  if (!cls) return "view";
  const last = cls.slice(cls.lastIndexOf(".") + 1);
  const map = {
    Button: "btn",
    ImageButton: "ibtn",
    TextView: "txt",
    EditText: "input",
    ImageView: "img",
    CheckBox: "chk",
    Switch: "sw",
    ToggleButton: "tgl",
    RadioButton: "radio",
    RecyclerView: "list",
    ListView: "list",
    ScrollView: "scroll",
    HorizontalScrollView: "hscroll",
    ViewGroup: "grp",
    LinearLayout: "grp",
    FrameLayout: "grp",
    RelativeLayout: "grp",
    View: "view",
    WebView: "web",
    Tab: "tab",
    SeekBar: "slider",
    Spinner: "select",
  };
  return map[last] || last.toLowerCase();
}

function shortResourceId(rid) {
  if (!rid) return "";
  const idx = rid.indexOf(":id/");
  return idx >= 0 ? rid.slice(idx + 4) : rid.slice(rid.lastIndexOf("/") + 1);
}

function parseBounds(b) {
  const m = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(String(b || "").trim());
  if (!m) return null;
  const x1 = parseInt(m[1], 10);
  const y1 = parseInt(m[2], 10);
  const x2 = parseInt(m[3], 10);
  const y2 = parseInt(m[4], 10);
  const w = x2 - x1;
  const h = y2 - y1;
  if (w <= 0 || h <= 0) return null;
  return { x1, y1, x2, y2, w, h, cx: Math.round((x1 + x2) / 2), cy: Math.round((y1 + y2) / 2) };
}

function parseUiAutomatorXml(xmlText, opts = {}) {
  const maxNodes = clampInt(opts.maxNodes, 1, HARD_MAX_NODES, DEFAULT_MAX_NODES);
  const includeAll = Boolean(opts.includeAll);
  const filterLow = opts.filter ? String(opts.filter).trim().toLowerCase() : "";
  const str = String(xmlText || "");

  const startIdx = str.indexOf("<hierarchy");
  if (startIdx < 0) return { totalRawNodes: 0, nodes: [], truncated: false, hasHierarchy: false };
  const xml = str.slice(startIdx);

  const nodeRe = /<node\s+((?:"[^"]*"|'[^']*'|[^>"'])+?)\s*\/?>/g;
  const attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g;
  const seen = new Set();
  const nodes = [];
  let totalRawNodes = 0;
  let truncated = false;
  let m;

  while ((m = nodeRe.exec(xml)) !== null) {
    totalRawNodes += 1;
    const attrs = {};
    let am;
    attrRe.lastIndex = 0;
    while ((am = attrRe.exec(m[1])) !== null) {
      attrs[am[1]] = decodeXmlEntities(am[2]);
    }
    const bounds = parseBounds(attrs.bounds);
    if (!bounds) continue;

    const isPassword = attrs.password === "true";
    const text = isPassword ? "[REDACTED_PASSWORD]" : cleanStr(attrs.text || "", 140);
    const desc = cleanStr(attrs["content-desc"] || "", 140);
    const rid = shortResourceId(attrs["resource-id"] || "");
    const cls = shortClassName(attrs.class || "");
    const clickable = attrs.clickable === "true";
    const longClickable = attrs["long-clickable"] === "true";
    const scrollable = attrs.scrollable === "true";
    const checkable = attrs.checkable === "true";
    const checked = attrs.checked === "true";
    const focused = attrs.focused === "true";
    const enabled = attrs.enabled !== "false";
    const editable = cls === "input" || /EditText|AutoComplete/i.test(attrs.class || "");

    const isActionable = clickable || longClickable || editable || checkable || scrollable;
    const hasLabel = Boolean(text || desc);
    if (!includeAll && !isActionable && !hasLabel) continue;
    // Skip full-screen unlabelled wrappers unless scrollable/editable
    if (!includeAll && !hasLabel && !rid && !editable && !checkable && (bounds.w * bounds.h > 1500000) && !scrollable) {
      continue;
    }

    if (filterLow) {
      const hay = `${text} ${desc} ${rid} ${cls}`.toLowerCase();
      if (!hay.includes(filterLow)) continue;
    }

    // Deduplicate identical label + nearly identical center coords (Compose/RecyclerView double wrappers)
    const dedupKey = `${text}|${desc}|${rid}|${Math.round(bounds.cx / 4)}|${Math.round(bounds.cy / 4)}|${clickable ? 1 : 0}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    if (nodes.length >= maxNodes) {
      truncated = true;
      continue;
    }

    const flags = [];
    if (clickable) flags.push("click");
    if (editable) flags.push("edit");
    if (scrollable) flags.push("scroll");
    if (longClickable) flags.push("lclick");
    if (checkable) flags.push(checked ? "checked" : "uncheck");
    if (focused) flags.push("focus");
    if (!enabled) flags.push("disabled");

    const ref = `e${nodes.length + 1}`;
    nodes.push({
      ref,
      cls,
      text: text || undefined,
      desc: desc && desc !== text ? desc : undefined,
      id: rid || undefined,
      cx: bounds.cx,
      cy: bounds.cy,
      bounds: [bounds.x1, bounds.y1, bounds.x2, bounds.y2],
      flags,
    });
  }

  return { totalRawNodes, nodes, truncated, hasHierarchy: true };
}

function formatNodesCompact(nodes) {
  return nodes.map((n) => {
    const parts = [`${n.ref} [${n.cls}]`];
    if (n.text) parts.push(JSON.stringify(redactSecrets(n.text)));
    if (n.desc) parts.push(`desc=${JSON.stringify(redactSecrets(n.desc))}`);
    parts.push(`(${n.cx},${n.cy})`);
    if (n.id) parts.push(`#${n.id}`);
    if (n.flags && n.flags.length) parts.push(n.flags.join(","));
    return parts.join(" ");
  }).join("\n");
}

function classifyUiaFailure(rawOut, timedOut = false) {
  if (timedOut) {
    return { status: "idle_timeout", error: "uiautomator dump timed out waiting for idle accessibility state (often caused by live timers/animations or WebView/Compose)." };
  }
  const s = String(rawOut || "").trim();
  if (/could not get idle state/i.test(s)) {
    return { status: "idle_timeout", error: s.slice(0, 260) };
  }
  if (/SecurityException|permission denial|INJECT_EVENTS|not allowed/i.test(s)) {
    return { status: "permission_denied", error: s.slice(0, 260) };
  }
  if (/null root node/i.test(s)) {
    return { status: "empty", error: "ERROR: null root node returned by UiTestAutomationBridge (screen may be off, locked, or FLAG_SECURE)." };
  }
  if (/ERROR:|Exception|killed|Aborted|Segmentation fault/i.test(s)) {
    return { status: "error", error: s.slice(0, 260) };
  }
  return { status: "empty", error: s ? s.slice(0, 260) : "uiautomator returned empty output (no <hierarchy> XML)." };
}

function hammingDistanceHex64(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== 16 || b.length !== 16) return 64;
  if (!/^[0-9a-fA-F]{16}$/.test(a) || !/^[0-9a-fA-F]{16}$/.test(b)) return 64;
  const hi = (parseInt(a.slice(0, 8), 16) ^ parseInt(b.slice(0, 8), 16)) >>> 0;
  const lo = (parseInt(a.slice(8, 16), 16) ^ parseInt(b.slice(8, 16), 16)) >>> 0;
  const pop32 = (x) => {
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  };
  return pop32(hi) + pop32(lo);
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngDimensions(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width <= 0 || height <= 0 || width > 32768 || height > 32768) return null;
  return { width, height };
}

// Check PNG framing before offering a screenshot. Width and height can
// already be present in a truncated stream. Decoding stays in the image backend.
function extractValidPngBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 45) return null;
  const start = buf.subarray(0, 4096 + PNG_SIG.length - 1).indexOf(PNG_SIG);
  if (start < 0) return null;
  const image = buf.subarray(start);
  if (!readPngDimensions(image) || image.readUInt32BE(8) !== 13 || image.toString("latin1", 12, 16) !== "IHDR") return null;
  let dataBytes = 0;
  for (let offset = 33; offset + 12 <= image.length;) {
    const length = image.readUInt32BE(offset);
    const end = offset + length + 12;
    if (end > image.length) return null;
    const type = image.toString("latin1", offset + 4, offset + 8);
    if (type === "IHDR") return null;
    if (type === "IDAT") dataBytes += length;
    if (type === "IEND") {
      if (length || !dataBytes || image.readUInt32BE(end - 4) !== 0xae426082) return null;
      return { buf: image.subarray(0, end), trimmedBytes: start };
    }
    offset = end;
  }
  return null;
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

/**
 * Pure Node.js PNG 64-bit dHash (zero external processes; supports RGB, RGBA, Gray, Gray+A 8-bit).
 */
function computePngDHashWithKind(buf) {
  const dims = readPngDimensions(buf);
  if (!dims || dims.width <= 0 || dims.height <= 0) return { hash: null, perceptual: false };
  let pos = 8;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  const idatParts = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const ds = pos + 8;
    if (ds + len > buf.length) break;
    if (type === "IHDR" && len >= 13) {
      bitDepth = buf[ds + 8];
      colorType = buf[ds + 9];
      interlace = buf[ds + 12];
    } else if (type === "IDAT") {
      idatParts.push(buf.subarray(ds, ds + len));
    } else if (type === "IEND") {
      break;
    }
    pos = ds + len + 4;
  }
  if (bitDepth !== 8 || interlace !== 0 || ![0, 2, 4, 6].includes(colorType) || idatParts.length === 0) {
    // Fallback deterministic hash prefix for unsupported indexed/interlaced PNG (not perceptual dHash!)
    return { hash: crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16), perceptual: false };
  }
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : 1;
  const w = dims.width;
  const h = dims.height;
  if (w > 8192 || h > 8192 || w * h > 33554432) {
    return { hash: crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16), perceptual: false };
  }
  const stride = w * bpp;
  const maxInflatedBytes = h * (stride + 1) + 1024;
  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(idatParts), { maxOutputLength: maxInflatedBytes });
  } catch {
    return { hash: crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16), perceptual: false };
  }
  if (raw.length < h * (stride + 1)) return { hash: null, perceptual: false };

  const prev = new Uint8Array(stride);
  const curr = new Uint8Array(stride);
  const gridSum = new Float64Array(9 * 8);
  const gridCnt = new Uint32Array(9 * 8);
  const xStep = w >= 720 ? 4 : w >= 180 ? 2 : 1;
  let off = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[off++];
    if (f === 0) {
      curr.set(raw.subarray(off, off + stride));
    } else if (f === 1) {
      for (let i = 0; i < bpp; i++) curr[i] = raw[off + i];
      for (let i = bpp; i < stride; i++) curr[i] = (raw[off + i] + curr[i - bpp]) & 255;
    } else if (f === 2) {
      for (let i = 0; i < stride; i++) curr[i] = (raw[off + i] + prev[i]) & 255;
    } else if (f === 3) {
      for (let i = 0; i < bpp; i++) curr[i] = (raw[off + i] + (prev[i] >> 1)) & 255;
      for (let i = bpp; i < stride; i++) curr[i] = (raw[off + i] + ((curr[i - bpp] + prev[i]) >> 1)) & 255;
    } else if (f === 4) {
      for (let i = 0; i < bpp; i++) curr[i] = (raw[off + i] + paethPredictor(0, prev[i], 0)) & 255;
      for (let i = bpp; i < stride; i++) curr[i] = (raw[off + i] + paethPredictor(curr[i - bpp], prev[i], prev[i - bpp])) & 255;
    } else {
      return { hash: crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16), perceptual: false };
    }
    off += stride;
    const gy = Math.min(7, (y * 8 / h) | 0);
    const rowBase = gy * 9;
    for (let x = 0; x < w; x += xStep) {
      const gx = Math.min(8, (x * 9 / w) | 0);
      const px = x * bpp;
      const luma = bpp >= 3 ? (curr[px] * 77 + curr[px + 1] * 150 + curr[px + 2] * 29) >> 8 : curr[px];
      gridSum[rowBase + gx] += luma;
      gridCnt[rowBase + gx] += 1;
    }
    prev.set(curr);
  }
  let hi = 0;
  let lo = 0;
  let bit = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const l = gridSum[y * 9 + x] / (gridCnt[y * 9 + x] || 1);
      const r = gridSum[y * 9 + x + 1] / (gridCnt[y * 9 + x + 1] || 1);
      if (l > r) {
        if (bit < 32) hi = (hi | (1 << (31 - bit))) >>> 0;
        else lo = (lo | (1 << (63 - bit))) >>> 0;
      }
      bit += 1;
    }
  }
  return { hash: hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0"), perceptual: true };
}

function computePngDHashPureJs(buf) {
  return computePngDHashWithKind(buf).hash;
}

// =============================================================================
// High-Speed Zero-Dep Image Downscaler (PNG -> Scaled JPEG + 64-bit dHash)
// A/B Winner on 1220x2712 (539KB -> 64KB, -88.1%):
//   Tier 1: Persistent C# .NET 4.x GDI+ worker (24ms warm, 55ms spawn)
//   Tier 2: Persistent PowerShell GDI+ pipe worker (26ms warm)
//   Tier 3: macOS `sips` / cross-platform `ffmpeg` + pure JS dHash fallback
// =============================================================================

const CSHARP_IMG_WORKER_SRC = `
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

class RudexPhoneImgWorker {
  static bool ReadExact(Stream s, byte[] buf, int count) {
    int off = 0;
    while (off < count) {
      int r = s.Read(buf, off, count - off);
      if (r <= 0) return false;
      off += r;
    }
    return true;
  }
  static ImageCodecInfo GetJpegCodec() {
    ImageCodecInfo[] encs = ImageCodecInfo.GetImageEncoders();
    for (int i = 0; i < encs.Length; i++) {
      if (encs[i].MimeType == "image/jpeg") return encs[i];
    }
    return null;
  }
  static int Hamming(ulong a, ulong b) {
    ulong x = a ^ b;
    int c = 0;
    while (x != 0) { x &= (x - 1); c++; }
    return c;
  }
  static ulong ComputeDHash(Bitmap src) {
    using (Bitmap small = new Bitmap(9, 8, PixelFormat.Format24bppRgb)) {
      using (Graphics g = Graphics.FromImage(small)) {
        g.InterpolationMode = InterpolationMode.Bilinear;
        g.CompositingMode = CompositingMode.SourceCopy;
        g.DrawImage(src, 0, 0, 9, 8);
      }
      BitmapData bd = small.LockBits(new Rectangle(0, 0, 9, 8), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
      try {
        byte[] px = new byte[bd.Stride * 8];
        Marshal.Copy(bd.Scan0, px, 0, px.Length);
        ulong h = 0;
        for (int y = 0; y < 8; y++) {
          int row = y * bd.Stride;
          for (int x = 0; x < 8; x++) {
            int i1 = row + x * 3;
            int i2 = i1 + 3;
            int l1 = px[i1] * 29 + px[i1 + 1] * 150 + px[i1 + 2] * 77;
            int l2 = px[i2] * 29 + px[i2 + 1] * 150 + px[i2 + 2] * 77;
            h <<= 1;
            if (l1 > l2) h |= 1UL;
          }
        }
        return h;
      } finally {
        small.UnlockBits(bd);
      }
    }
  }
  static void Main() {
    ImageCodecInfo codec = GetJpegCodec();
    Stream stdin = Console.OpenStandardInput();
    Stream stdout = Console.OpenStandardOutput();
    // Header (24 bytes): [int len][int maxDim][int quality][int flags][ulong sinceHash]
    // flags: bit0 = hasSinceHash, bits 8..15 = hammingThreshold
    byte[] hdr = new byte[24];
    byte[] rh = new byte[32];
    Console.Error.WriteLine("READY");
    Console.Error.Flush();
    while (ReadExact(stdin, hdr, 24)) {
      int len = BitConverter.ToInt32(hdr, 0);
      int maxDim = BitConverter.ToInt32(hdr, 4);
      int qual = BitConverter.ToInt32(hdr, 8);
      int flags = BitConverter.ToInt32(hdr, 12);
      ulong sinceHash = BitConverter.ToUInt64(hdr, 16);
      if (len <= 0 || len > 33554432) break;
      if (maxDim < 1) maxDim = 1;
      if (qual < 20) qual = 20;
      if (qual > 100) qual = 100;
      byte[] inBuf = new byte[len];
      if (!ReadExact(stdin, inBuf, len)) break;
      using (MemoryStream msIn = new MemoryStream(inBuf, false))
      using (Image img = Image.FromStream(msIn, false, false)) {
        int ow = img.Width;
        int oh = img.Height;
        double sc = Math.Min(1.0, maxDim / (double)Math.Max(ow, oh));
        int nw = Math.Max(1, (int)Math.Round(ow * sc));
        int nh = Math.Max(1, (int)Math.Round(oh * sc));
        using (Bitmap bmp = new Bitmap(nw, nh, PixelFormat.Format24bppRgb)) {
          using (Graphics g = Graphics.FromImage(bmp)) {
            g.InterpolationMode = InterpolationMode.Bilinear;
            g.CompositingMode = CompositingMode.SourceCopy;
            g.CompositingQuality = CompositingQuality.HighSpeed;
            g.DrawImage(img, 0, 0, nw, nh);
          }
          ulong hash = ComputeDHash(bmp);
          bool hasSince = (flags & 1) != 0;
          int thresh = (flags >> 8) & 0xff;
          int dist = hasSince ? Hamming(hash, sinceHash) : 64;
          bool skipEncode = hasSince && dist <= thresh;
          if (skipEncode) {
            Array.Copy(BitConverter.GetBytes(0), 0, rh, 0, 4);
            Array.Copy(BitConverter.GetBytes(ow), 0, rh, 4, 4);
            Array.Copy(BitConverter.GetBytes(oh), 0, rh, 8, 4);
            Array.Copy(BitConverter.GetBytes(nw), 0, rh, 12, 4);
            Array.Copy(BitConverter.GetBytes(nh), 0, rh, 16, 4);
            Array.Copy(BitConverter.GetBytes(hash), 0, rh, 20, 8);
            Array.Copy(BitConverter.GetBytes(dist), 0, rh, 28, 4);
            stdout.Write(rh, 0, 32);
            stdout.Flush();
          } else {
            using (MemoryStream msOut = new MemoryStream(65536))
            using (EncoderParameters ep = new EncoderParameters(1)) {
              ep.Param[0] = new EncoderParameter(Encoder.Quality, (long)qual);
              bmp.Save(msOut, codec, ep);
              int jlen = (int)msOut.Length;
              Array.Copy(BitConverter.GetBytes(jlen), 0, rh, 0, 4);
              Array.Copy(BitConverter.GetBytes(ow), 0, rh, 4, 4);
              Array.Copy(BitConverter.GetBytes(oh), 0, rh, 8, 4);
              Array.Copy(BitConverter.GetBytes(nw), 0, rh, 12, 4);
              Array.Copy(BitConverter.GetBytes(nh), 0, rh, 16, 4);
              Array.Copy(BitConverter.GetBytes(hash), 0, rh, 20, 8);
              Array.Copy(BitConverter.GetBytes(dist), 0, rh, 28, 4);
              stdout.Write(rh, 0, 32);
              stdout.Write(msOut.GetBuffer(), 0, jlen);
              stdout.Flush();
            }
          }
        }
      }
    }
  }
}
`;

const PS_IMG_WORKER_SRC = `
Add-Type -AssemblyName System.Drawing
$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$stdin = [Console]::OpenStandardInput()
$stdout = [Console]::OpenStandardOutput()
$hdr = New-Object byte[] 24
$rh = New-Object byte[] 32
function ReadExact([System.IO.Stream]$s, [byte[]]$buf, [int]$cnt) {
  $off = 0
  while ($off -lt $cnt) {
    $r = $s.Read($buf, $off, $cnt - $off)
    if ($r -le 0) { return $false }
    $off += $r
  }
  return $true
}
[Console]::Error.WriteLine("READY")
while (ReadExact $stdin $hdr 24) {
  $len = [BitConverter]::ToInt32($hdr, 0)
  $maxDim = [BitConverter]::ToInt32($hdr, 4)
  $qual = [BitConverter]::ToInt32($hdr, 8)
  $flags = [BitConverter]::ToInt32($hdr, 12)
  $sinceHash = [BitConverter]::ToUInt64($hdr, 16)
  if ($len -le 0 -or $len -gt 33554432) { break }
  if ($maxDim -lt 1) { $maxDim = 1 }
  if ($qual -lt 20) { $qual = 20 }
  if ($qual -gt 100) { $qual = 100 }
  $inBuf = New-Object byte[] $len
  if (-not (ReadExact $stdin $inBuf $len)) { break }
  $msIn = New-Object System.IO.MemoryStream(,$inBuf)
  $img = [System.Drawing.Image]::FromStream($msIn, $false, $false)
  $ow = $img.Width; $oh = $img.Height
  $sc = [Math]::Min(1.0, $maxDim / [double][Math]::Max($ow, $oh))
  $nw = [Math]::Max(1, [int][Math]::Round($ow * $sc))
  $nh = [Math]::Max(1, [int][Math]::Round($oh * $sc))
  $bmp = New-Object System.Drawing.Bitmap($nw, $nh, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::Bilinear
  $g.DrawImage($img, 0, 0, $nw, $nh)
  $g.Dispose()
  $hb = New-Object System.Drawing.Bitmap(9, 8, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $hg = [System.Drawing.Graphics]::FromImage($hb)
  $hg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::Bilinear
  $hg.DrawImage($bmp, 0, 0, 9, 8)
  $hg.Dispose()
  [uint64]$hash = 0
  for ($y=0; $y -lt 8; $y++) {
    for ($x=0; $x -lt 8; $x++) {
      $c1 = $hb.GetPixel($x, $y); $c2 = $hb.GetPixel($x+1, $y)
      $l1 = $c1.R * 77 + $c1.G * 150 + $c1.B * 29
      $l2 = $c2.R * 77 + $c2.G * 150 + $c2.B * 29
      $hash = $hash -shl 1
      if ($l1 -gt $l2) { $hash = $hash -bor 1 }
    }
  }
  $hb.Dispose()
  $hasSince = (($flags -band 1) -ne 0)
  $thresh = ($flags -shr 8) -band 0xff
  $dist = 64
  if ($hasSince) {
    [uint64]$xor = $hash -bxor $sinceHash
    $dist = 0
    while ($xor -ne 0) {
      $xor = $xor -band ($xor - 1)
      $dist++
    }
  }
  $skipEncode = $hasSince -and ($dist -le $thresh)
  if ($skipEncode) {
    $bmp.Dispose(); $img.Dispose(); $msIn.Dispose()
    [BitConverter]::GetBytes([int]0).CopyTo($rh, 0)
    [BitConverter]::GetBytes([int]$ow).CopyTo($rh, 4)
    [BitConverter]::GetBytes([int]$oh).CopyTo($rh, 8)
    [BitConverter]::GetBytes([int]$nw).CopyTo($rh, 12)
    [BitConverter]::GetBytes([int]$nh).CopyTo($rh, 16)
    [BitConverter]::GetBytes([uint64]$hash).CopyTo($rh, 20)
    [BitConverter]::GetBytes([int]$dist).CopyTo($rh, 28)
    $stdout.Write($rh, 0, 32)
    $stdout.Flush()
  } else {
    $msOut = New-Object System.IO.MemoryStream
    $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$qual)
    $bmp.Save($msOut, $enc, $ep)
    $outBytes = $msOut.ToArray()
    $ep.Dispose(); $msOut.Dispose(); $bmp.Dispose(); $img.Dispose(); $msIn.Dispose()
    [BitConverter]::GetBytes([int]$outBytes.Length).CopyTo($rh, 0)
    [BitConverter]::GetBytes([int]$ow).CopyTo($rh, 4)
    [BitConverter]::GetBytes([int]$oh).CopyTo($rh, 8)
    [BitConverter]::GetBytes([int]$nw).CopyTo($rh, 12)
    [BitConverter]::GetBytes([int]$nh).CopyTo($rh, 16)
    [BitConverter]::GetBytes([uint64]$hash).CopyTo($rh, 20)
    [BitConverter]::GetBytes([int]$dist).CopyTo($rh, 28)
    $stdout.Write($rh, 0, 32)
    $stdout.Write($outBytes, 0, $outBytes.Length)
    $stdout.Flush()
  }
}
`;

class ImageDownscaler {
  constructor(opts = {}) {
    this.preferredBackend = opts.backend || "auto";
    this.child = null;
    this.activeBackend = null;
    this.rx = Buffer.alloc(0);
    this.queue = Promise.resolve();
    this.waiter = null;
    this.idleTimer = null;
    this.cacheDir = opts.cacheDir || (process.platform === "win32"
      ? path.join(process.env.LOCALAPPDATA || process.env.AGY_STUDIO_USER_DATA || path.join(os.homedir(), "AppData", "Local"), "Rudex", "phone-cache")
      : path.join(os.tmpdir(), "rudex-phone-cache"));
    this._securedCacheDir = null;
    this.csharpUnavailable = false;
    this.psUnavailable = false;
    this._binCachePath = null;
    this._binCache = new Map();
  }

  _findCachedExecutable(key, names, extraDirs) {
    const curPath = String(process.env.PATH || "");
    if (this._binCachePath !== curPath) {
      this._binCachePath = curPath;
      this._binCache.clear();
    }
    if (this._binCache.has(key)) return this._binCache.get(key);
    const resolved = findHostExecutable(names, extraDirs);
    this._binCache.set(key, resolved);
    return resolved;
  }

  _armIdle() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.destroy(), IMG_WORKER_IDLE_TTL_MS);
    if (this.idleTimer.unref) this.idleTimer.unref();
  }

  _isRegularNonSymlink(filePath) {
    try {
      const st = fs.lstatSync(filePath);
      return st.isFile() && !st.isSymbolicLink();
    } catch {
      return false;
    }
  }

  _secureWinPrivateCacheDir(dirPath) {
    if (!dirPath) return false;
    try {
      let exists = false;
      try {
        const st = fs.lstatSync(dirPath);
        if (st.isSymbolicLink() || !st.isDirectory()) return false;
        exists = true;
      } catch (err) {
        if (!err || err.code !== "ENOENT") return false;
      }
      if (!exists) {
        fs.mkdirSync(dirPath, { recursive: true });
      }
      const stAfter = fs.lstatSync(dirPath);
      if (stAfter.isSymbolicLink() || !stAfter.isDirectory()) return false;
      if (this._securedCacheDir === dirPath) return true;
      const sysRoot = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
      const icacls = path.join(sysRoot, "System32", "icacls.exe");
      const whoami = path.join(sysRoot, "System32", "whoami.exe");
      let sid = ImageDownscaler._cachedWinSid || "";
      if (!sid) {
        try {
          const wr = cp.spawnSync(whoami, ["/user", "/fo", "csv", "/nh"], {
            encoding: "utf8",
            timeout: 4000,
            windowsHide: true,
            shell: false,
          });
          const sm = !wr.error && wr.status === 0 ? /\b(S-1-\d+(?:-\d+)+)\b/.exec(String(wr.stdout || "")) : null;
          if (sm) {
            sid = sm[1];
            ImageDownscaler._cachedWinSid = sid;
          }
        } catch {}
      }
      const candidates = [];
      if (sid) candidates.push(`*${sid}`);
      let user = String(process.env.USERNAME || "").trim();
      if (!user) {
        try { user = os.userInfo().username; } catch {}
      }
      const domain = String(process.env.USERDOMAIN || "").trim();
      if (user) {
        if (domain) candidates.push(`${domain}\\${user}`);
        candidates.push(user);
      }
      for (const acct of candidates) {
        const r = cp.spawnSync(icacls, [dirPath, "/inheritance:r", "/grant:r", `${acct}:(OI)(CI)(F)`], {
          encoding: "utf8",
          timeout: 4000,
          windowsHide: true,
          shell: false,
        });
        if (!r.error && r.status === 0) {
          this._securedCacheDir = dirPath;
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  _verifyCompiledExeWithSidecar(exePath, shaPath) {
    try {
      if (!this._isRegularNonSymlink(exePath) || !this._isRegularNonSymlink(shaPath)) return false;
      const expected = fs.readFileSync(shaPath, "utf8").trim().toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(expected)) return false;
      const exeBuf = fs.readFileSync(exePath);
      if (exeBuf.length === 0) return false;
      const actual = crypto.createHash("sha256").update(exeBuf).digest("hex");
      return actual === expected;
    } catch {
      return false;
    }
  }

  _ensureNotSymlinkEntry(targetPath) {
    try {
      const st = fs.lstatSync(targetPath);
      return !st.isSymbolicLink() && st.isFile();
    } catch (err) {
      return Boolean(err && err.code === "ENOENT");
    }
  }

  _renameWithRetry(srcPath, destPath) {
    const maxAttempts = 4;
    const spinBuf = typeof SharedArrayBuffer === "function" ? new Int32Array(new SharedArrayBuffer(4)) : null;
    let lastErr = null;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (!this._ensureNotSymlinkEntry(destPath) || !this._isRegularNonSymlink(srcPath)) {
        throw new Error("Refusing symlinked image helper cache path");
      }
      try {
        fs.renameSync(srcPath, destPath);
        return;
      } catch (err) {
        lastErr = err;
        const code = err && err.code ? String(err.code) : "";
        if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") throw err;
        if (attempt < maxAttempts - 1 && spinBuf) {
          try { Atomics.wait(spinBuf, 0, 0, Math.min(24, 8 * (attempt + 1))); } catch {}
        }
      }
    }
    throw lastErr || new Error("Failed renaming compiled image helper");
  }

  _ensureCompiledCSharpHelper() {
    if (process.platform !== "win32" || this.csharpUnavailable) return null;
    const cscPaths = [
      path.join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"),
      path.join(process.env.WINDIR || "C:\\Windows", "Microsoft.NET", "Framework", "v4.0.30319", "csc.exe"),
    ];
    const csc = cscPaths.find((p) => fs.existsSync(p));
    if (!csc) {
      this.csharpUnavailable = true;
      return null;
    }
    if (!this._secureWinPrivateCacheDir(this.cacheDir)) {
      this.csharpUnavailable = true;
      return null;
    }
    const hash = crypto.createHash("sha256").update(CSHARP_IMG_WORKER_SRC).digest("hex").slice(0, 12);
    const exePath = path.join(this.cacheDir, `rudex-phone-img-${hash}.exe`);
    const shaPath = path.join(this.cacheDir, `rudex-phone-img-${hash}.exe.sha256`);
    if (this._verifyCompiledExeWithSidecar(exePath, shaPath)) {
      return exePath;
    }
    for (const stalePath of [exePath, shaPath]) {
      try {
        const st = fs.lstatSync(stalePath);
        if (st.isSymbolicLink() || !st.isFile()) {
          this.csharpUnavailable = true;
          return null;
        }
        fs.unlinkSync(stalePath);
      } catch (err) {
        if (err && err.code !== "ENOENT") {
          try { fs.unlinkSync(stalePath); } catch {}
        }
      }
    }
    const buildNonce = `${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
    const csPath = path.join(this.cacheDir, `rudex-phone-img-${hash}.${buildNonce}.cs`);
    const tmpExe = path.join(this.cacheDir, `rudex-phone-img-${hash}.${buildNonce}.tmp.exe`);
    const tmpSha = path.join(this.cacheDir, `rudex-phone-img-${hash}.${buildNonce}.tmp.sha256`);
    try {
      if (!this._ensureNotSymlinkEntry(csPath) || !this._ensureNotSymlinkEntry(tmpExe) || !this._ensureNotSymlinkEntry(tmpSha)) {
        this.csharpUnavailable = true;
        return null;
      }
      fs.writeFileSync(csPath, CSHARP_IMG_WORKER_SRC, { encoding: "utf8", flag: "wx" });
      const r = cp.spawnSync(csc, ["/nologo", "/optimize+", "/langversion:5", "/target:exe", "/r:System.Drawing.dll", `/out:${tmpExe}`, csPath], {
        windowsHide: true,
        timeout: 15000,
        shell: false,
      });
      if (r.status !== 0 || !this._isRegularNonSymlink(tmpExe)) {
        this.csharpUnavailable = true;
        return null;
      }
      const compiledBuf = fs.readFileSync(tmpExe);
      if (compiledBuf.length === 0) {
        this.csharpUnavailable = true;
        return null;
      }
      const compiledSha = crypto.createHash("sha256").update(compiledBuf).digest("hex");
      fs.writeFileSync(tmpSha, `${compiledSha}\n`, { encoding: "utf8", flag: "wx" });
      try {
        this._renameWithRetry(tmpExe, exePath);
        this._renameWithRetry(tmpSha, shaPath);
      } catch (renErr) {
        if (!this._verifyCompiledExeWithSidecar(exePath, shaPath)) {
          throw renErr;
        }
      }
      if (!this._verifyCompiledExeWithSidecar(exePath, shaPath)) {
        this.csharpUnavailable = true;
        return null;
      }
      return exePath;
    } catch {
      this.csharpUnavailable = true;
      return null;
    } finally {
      try { fs.unlinkSync(csPath); } catch {}
      try { fs.unlinkSync(tmpExe); } catch {}
      try { fs.unlinkSync(tmpSha); } catch {}
    }
  }

  async _spawnPipeWorker(kind, cmd, args, timeoutMs = 8000) {
    const child = cp.spawn(cmd, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    if (child.stdin) child.stdin.on("error", () => {});
    await new Promise((resolve, reject) => {
      let errBuf = "";
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        try { child.kill(); } catch {}
        reject(new Error(`${kind} image worker startup timed out`));
      }, timeoutMs);
      if (timer.unref) timer.unref();
      child.stderr.on("data", (d) => {
        if (done) return;
        errBuf += d.toString("utf8");
        if (errBuf.includes("READY")) {
          done = true;
          clearTimeout(timer);
          resolve();
        }
      });
      child.once("error", (e) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(e);
      });
      child.once("exit", (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error(`${kind} image worker exited (${code}): ${errBuf.slice(0, 200)}`));
      });
    });

    this.rx = Buffer.alloc(0);
    child.stdout.on("data", (d) => {
      if (this.child !== child) return;
      this.rx = Buffer.concat([this.rx, d]);
      if (this.waiter && this.rx.length >= 32) {
        const jlen = this.rx.readInt32LE(0);
        if (jlen < 0 || jlen > MAX_SCREENCAP_BYTES) {
          const w = this.waiter; this.waiter = null;
          this.destroy();
          w.reject(new Error("Invalid image worker packet length"));
          return;
        }
        if (this.rx.length >= 32 + jlen) {
          const pkt = this.rx.subarray(0, 32 + jlen);
          this.rx = this.rx.subarray(32 + jlen);
          const w = this.waiter; this.waiter = null;
          w.resolve(pkt);
        }
      }
    });
    child.once("exit", () => {
      if (this.child !== child) return;
      this.child = null;
      this.activeBackend = null;
      if (this.waiter) {
        const w = this.waiter; this.waiter = null;
        w.reject(new Error("Image worker exited mid-frame"));
      }
    });
    this.child = child;
    this.activeBackend = kind;
  }

  async _ensureWindowsWorker(backendPref = this.preferredBackend) {
    if (this.child && !this.child.killed && this.child.exitCode === null) {
      if (backendPref === "auto" || this.activeBackend === backendPref) return this.activeBackend;
      this.destroy();
    }
    if (backendPref === "auto" || backendPref === "csharp") {
      const exe = this._ensureCompiledCSharpHelper();
      if (exe) {
        try {
          await this._spawnPipeWorker("csharp", exe, [], 6000);
          return "csharp";
        } catch {
          this.csharpUnavailable = true;
        }
      }
    }
    if ((backendPref === "auto" || backendPref === "powershell") && !this.psUnavailable) {
      try {
        const sysRoot = process.env.SystemRoot || process.env.WINDIR || "C:\\Windows";
        const psExe = path.join(sysRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
        if (!fs.existsSync(psExe)) {
          throw new Error("Windows PowerShell executable not found under SystemRoot");
        }
        if (!this._secureWinPrivateCacheDir(this.cacheDir)) {
          throw new Error("Failed to secure private cache directory for PowerShell image worker");
        }
        const psSrcBuf = Buffer.from(PS_IMG_WORKER_SRC, "utf8");
        const psFullHash = crypto.createHash("sha256").update(psSrcBuf).digest("hex");
        const psHash = psFullHash.slice(0, 12);
        const psPath = path.join(this.cacheDir, `rudex-phone-img-${psHash}.ps1`);
        const isVerifiedPsFile = (target) => {
          try {
            const st = fs.lstatSync(target);
            if (!st.isFile() || st.isSymbolicLink() || st.size !== psSrcBuf.length) return false;
            const actual = crypto.createHash("sha256").update(fs.readFileSync(target)).digest("hex");
            return actual === psFullHash;
          } catch {
            return false;
          }
        };
        if (!isVerifiedPsFile(psPath)) {
          try {
            const st = fs.lstatSync(psPath);
            if (st.isSymbolicLink()) throw new Error("Refusing symlinked PowerShell worker cache path");
          } catch (stErr) {
            if (!stErr || stErr.code !== "ENOENT") throw stErr;
          }
          const tmpPs = `${psPath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
          try {
            fs.writeFileSync(tmpPs, psSrcBuf, { flag: "wx" });
            try {
              fs.renameSync(tmpPs, psPath);
            } catch (renErr) {
              try { if (fs.existsSync(tmpPs)) fs.unlinkSync(tmpPs); } catch {}
              if (!isVerifiedPsFile(psPath)) throw renErr;
            }
          } catch (writeErr) {
            try { if (fs.existsSync(tmpPs)) fs.unlinkSync(tmpPs); } catch {}
            throw writeErr;
          }
          if (!isVerifiedPsFile(psPath)) {
            throw new Error("PowerShell image worker hash verification failed");
          }
        }
        await this._spawnPipeWorker("powershell", psExe, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", psPath], 10000);
        return "powershell";
      } catch {
        this.psUnavailable = true;
      }
    }
    return null;
  }

  _sendToPipeWorker(pngBuf, maxDim, quality, onlyIfChanged, sinceHash, hammingThreshold) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter && this.waiter.resolve === resolve) {
          this.waiter = null;
          this.destroy();
          reject(new Error("Image worker frame timed out"));
        }
      }, 10000);
      if (timer.unref) timer.unref();
      this.waiter = {
        resolve: (pkt) => { clearTimeout(timer); resolve(pkt); },
        reject: (err) => { clearTimeout(timer); reject(err); },
      };
      const hdr = Buffer.alloc(24);
      hdr.writeInt32LE(pngBuf.length, 0);
      hdr.writeInt32LE(maxDim, 4);
      hdr.writeInt32LE(quality, 8);
      const validSince = onlyIfChanged && typeof sinceHash === "string" && /^[0-9a-fA-F]{16}$/.test(sinceHash);
      const flags = validSince ? (1 | ((clampInt(hammingThreshold, 0, 64, DEFAULT_HAMMING_THRESHOLD) & 0xff) << 8)) : 0;
      hdr.writeInt32LE(flags, 12);
      if (validSince) {
        hdr.writeBigUInt64LE(BigInt("0x" + sinceHash), 16);
      }
      this.child.stdin.write(hdr);
      this.child.stdin.write(pngBuf);
    });
  }

  processPng(pngBuf, opts = {}) {
    const task = this.queue.then(() => this._processPngImpl(pngBuf, opts));
    this.queue = task.catch(() => {});
    return task;
  }

  async _processPngImpl(pngBuf, opts = {}) {
    const t0 = performance.now();
    const maxDim = clampInt(opts.maxDim, 240, 4096, DEFAULT_MAX_DIM);
    const quality = clampInt(opts.quality, 30, 95, DEFAULT_JPEG_QUALITY);
    const onlyIfChanged = Boolean(opts.onlyIfChanged);
    const sinceHash = typeof opts.sinceHash === "string" ? opts.sinceHash.toLowerCase() : null;
    const hammingThreshold = clampInt(opts.hammingThreshold, 0, 64, DEFAULT_HAMMING_THRESHOLD);
    const backendPref = opts.backend || this.preferredBackend;

    // Tier 1 & 2: Windows persistent GDI+ pipe worker (C# or PowerShell)
    if (process.platform === "win32" && ["auto", "csharp", "powershell"].includes(backendPref)) {
      const kind = await this._ensureWindowsWorker(backendPref);
      if (kind) {
        try {
          const pkt = await this._sendToPipeWorker(pngBuf, maxDim, quality, onlyIfChanged, sinceHash, hammingThreshold);
          this._armIdle();
          const jlen = pkt.readInt32LE(0);
          const ow = pkt.readInt32LE(4);
          const oh = pkt.readInt32LE(8);
          const nw = pkt.readInt32LE(12);
          const nh = pkt.readInt32LE(16);
          const dhash64 = pkt.readBigUInt64LE(20).toString(16).padStart(16, "0");
          const dist = sinceHash ? hammingDistanceHex64(dhash64, sinceHash) : null;
          const changed = sinceHash ? dist > hammingThreshold : true;
          const skipped = onlyIfChanged && !changed;
          return {
            mimeType: "image/jpeg",
            ext: "jpg",
            backend: kind,
            physicalSize: [ow, oh],
            imageSize: [nw, nh],
            scale: +(nw / Math.max(1, ow)).toFixed(4),
            origBytes: pngBuf.length,
            bytes: skipped ? 0 : jlen,
            dhash64,
            hash_kind: "dhash64",
            hamming: dist,
            changed,
            encodeSkipped: jlen === 0 && skipped,
            data: skipped ? null : Buffer.from(pkt.subarray(32, 32 + jlen)),
            processMs: +(performance.now() - t0).toFixed(2),
          };
        } catch {
          this.destroy();
        }
      }
    }

    // Fallback: compute pure JS dHash first so `only_if_changed` can skip spawning ffmpeg/sips!
    const dims = readPngDimensions(pngBuf) || { width: 0, height: 0 };
    const dhashInfo = computePngDHashWithKind(pngBuf);
    const isPerceptualHash = Boolean(dhashInfo.hash && dhashInfo.perceptual);
    const dhash64 = dhashInfo.hash || crypto.createHash("sha256").update(pngBuf).digest("hex").slice(0, 16);
    const hashKind = isPerceptualHash ? "dhash64" : "sha256_fallback";
    const dist = (isPerceptualHash && sinceHash) ? hammingDistanceHex64(dhash64, sinceHash) : null;
    const changed = (isPerceptualHash && sinceHash) ? dist > hammingThreshold : true;
    const sc = dims.width && dims.height ? Math.min(1, maxDim / Math.max(dims.width, dims.height)) : 1;
    const nw = dims.width ? Math.max(1, Math.round(dims.width * sc)) : 0;
    const nh = dims.height ? Math.max(1, Math.round(dims.height * sc)) : 0;

    if (onlyIfChanged && !changed) {
      const isRawNone = backendPref === "none";
      return {
        mimeType: isRawNone ? "image/png" : "image/jpeg",
        ext: isRawNone ? "png" : "jpg",
        backend: "pure_js_dhash",
        physicalSize: [dims.width, dims.height],
        imageSize: isRawNone ? [dims.width, dims.height] : [nw, nh],
        scale: isRawNone ? 1 : +sc.toFixed(4),
        origBytes: pngBuf.length,
        bytes: 0,
        dhash64,
        hash_kind: hashKind,
        hamming: dist,
        changed: false,
        encodeSkipped: true,
        data: null,
        processMs: +(performance.now() - t0).toFixed(2),
      };
    }

    const makeJpegResult = (backend, data) => ({
      mimeType: "image/jpeg",
      ext: "jpg",
      backend,
      physicalSize: [dims.width, dims.height],
      imageSize: [nw, nh],
      scale: +sc.toFixed(4),
      origBytes: pngBuf.length,
      bytes: data.length,
      dhash64,
      hash_kind: hashKind,
      hamming: dist,
      changed,
      encodeSkipped: false,
      data,
      processMs: +(performance.now() - t0).toFixed(2),
    });

    // Tier 3a: macOS `sips` (private 0700 temp dir, random 0600 files; -z H W only when downscaling — never -Z which upscales!)
    if (process.platform === "darwin" && ["auto", "sips"].includes(backendPref)) {
      let tmpDir = null;
      try {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-sips-"));
        try { fs.chmodSync(tmpDir, 0o700); } catch {}
        const tok = crypto.randomBytes(6).toString("hex");
        const tmpIn = path.join(tmpDir, `${tok}.png`);
        const tmpOut = path.join(tmpDir, `${tok}.jpg`);
        fs.writeFileSync(tmpIn, pngBuf, { mode: 0o600 });
        const sipsBin = fs.existsSync("/usr/bin/sips") ? "/usr/bin/sips" : "sips";
        const sipsArgs = [];
        if (sc < 1 && nw > 0 && nh > 0) {
          sipsArgs.push("-z", String(nh), String(nw));
        }
        sipsArgs.push("-s", "format", "jpeg", "-s", "formatOptions", String(quality), tmpIn, "--out", tmpOut);
        const r = cp.spawnSync(sipsBin, sipsArgs, { timeout: 10000 });
        if (r.status === 0 && fs.existsSync(tmpOut)) {
          const jpg = fs.readFileSync(tmpOut);
          if (jpg.length > 2 && jpg[0] === 0xff && jpg[1] === 0xd8) {
            return makeJpegResult("sips", jpg);
          }
        }
      } catch {} finally {
        if (tmpDir) {
          try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        }
      }
    }

    const isWinHost = process.platform === "win32";
    const hostHome = os.homedir();
    const hostLocalAppData = process.env.LOCALAPPDATA || path.join(hostHome, "AppData", "Local");
    const posixExtraBins = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/snap/bin", "/home/linuxbrew/.linuxbrew/bin"];

    // Tier 3b: `ffmpeg` pipe
    if (["auto", "ffmpeg"].includes(backendPref) && nw > 0 && nh > 0) {
      try {
        const ffmpegBin = this._findCachedExecutable(
          "ffmpeg",
          ["ffmpeg"],
          isWinHost
            ? [path.join(hostLocalAppData, "Microsoft", "WinGet", "Links"), path.join(hostHome, "scoop", "shims"), "C:\\ProgramData\\chocolatey\\bin"]
            : posixExtraBins
        );
        if (ffmpegBin) {
          const qv = Math.max(2, Math.min(20, Math.round(31 - (quality / 100) * 28)));
          const r = cp.spawnSync(ffmpegBin, [
            "-hide_banner", "-loglevel", "error",
            "-f", "png_pipe", "-i", "pipe:0",
            "-vf", `scale=${nw}:${nh}`,
            "-q:v", String(qv),
            "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1",
          ], { input: pngBuf, windowsHide: true, timeout: 10000, maxBuffer: MAX_SCREENCAP_BYTES });
          if (r.status === 0 && r.stdout && r.stdout.length > 2 && r.stdout[0] === 0xff && r.stdout[1] === 0xd8) {
            return makeJpegResult("ffmpeg", r.stdout);
          }
        }
      } catch {}
    }

    // Tier 3c: Python Pillow (`python3` + `PIL`) pipe
    if (["auto", "pillow"].includes(backendPref) && nw > 0 && nh > 0) {
      try {
        const pyBin = this._findCachedExecutable("pillow", isWinHost ? ["python3", "python"] : ["python3"], isWinHost ? [] : posixExtraBins);
        if (pyBin) {
          const pyCode = [
            "import io, sys",
            "from PIL import Image",
            "w, h, q = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])",
            "im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGB')",
            "if im.size != (w, h): im = im.resize((w, h), getattr(Image, 'Resampling', Image).LANCZOS)",
            "out = io.BytesIO()",
            "im.save(out, format='JPEG', quality=q, optimize=True)",
            "sys.stdout.buffer.write(out.getvalue())",
          ].join("\n");
          const r = cp.spawnSync(pyBin, ["-c", pyCode, String(nw), String(nh), String(quality)], {
            input: pngBuf,
            windowsHide: true,
            timeout: 10000,
            maxBuffer: MAX_SCREENCAP_BYTES,
          });
          if (r.status === 0 && r.stdout && r.stdout.length > 2 && r.stdout[0] === 0xff && r.stdout[1] === 0xd8) {
            return makeJpegResult("pillow", r.stdout);
          }
        }
      } catch {}
    }

    // Tier 3d: ImageMagick pipe (`convert` strictly forbidden on win32 due to System32\convert.exe FAT->NTFS utility!)
    if (["auto", "imagemagick"].includes(backendPref) && nw > 0 && nh > 0) {
      try {
        const imBin = this._findCachedExecutable("imagemagick", isWinHost ? ["magick"] : ["magick", "convert"], isWinHost ? [] : posixExtraBins);
        if (imBin) {
          const r = cp.spawnSync(imBin, [
            "png:-",
            "-resize", `${nw}x${nh}!`,
            "-quality", String(quality),
            "jpeg:-",
          ], { input: pngBuf, windowsHide: true, timeout: 10000, maxBuffer: MAX_SCREENCAP_BYTES });
          if (r.status === 0 && r.stdout && r.stdout.length > 2 && r.stdout[0] === 0xff && r.stdout[1] === 0xd8) {
            return makeJpegResult("imagemagick", r.stdout);
          }
        }
      } catch {}
    }

    // Tier 4: Zero-dep raw PNG passthrough with pure-JS dHash
    const rawWarning = pngBuf.length > 1.5 * 1024 * 1024
      ? `Uncompressed raw PNG (${(pngBuf.length / (1024 * 1024)).toFixed(2)} MiB) returned because no image downscaler was available; install ffmpeg, python3-pil, or imagemagick for compact JPEG screenshots.`
      : undefined;
    return {
      mimeType: "image/png",
      ext: "png",
      backend: "raw_png",
      physicalSize: [dims.width, dims.height],
      imageSize: [dims.width, dims.height],
      scale: 1,
      origBytes: pngBuf.length,
      bytes: pngBuf.length,
      dhash64,
      hash_kind: hashKind,
      hamming: dist,
      changed,
      encodeSkipped: false,
      warning: rawWarning,
      data: pngBuf,
      processMs: +(performance.now() - t0).toFixed(2),
    };
  }

  destroy() {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.reject(new Error("Image worker destroyed"));
    }
    if (this.child) {
      try { this.child.stdin.end(); } catch {}
      try { this.child.kill(); } catch {}
      this.child = null;
      this.activeBackend = null;
    }
    this.rx = Buffer.alloc(0);
  }
}

// =============================================================================
// DSL Parser & Android Input Helpers
// =============================================================================

function tokenizeDslLine(line) {
  const tokens = [];
  let cur = "";
  let quote = null;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      cur += ch === "n" ? "\n" : ch === "t" ? "\t" : ch;
      escaped = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escaped = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === "\"" || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur.length > 0) { tokens.push(cur); cur = ""; }
      continue;
    }
    cur += ch;
  }
  if (quote !== null) {
    throw new AdbProtocolError(`Unclosed ${quote === "'" ? "single" : "double"} quote in phone_run DSL line.`, "INVALID_ARGS");
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

function splitDslStatements(script) {
  const stmts = [];
  let cur = "";
  let quote = null;
  let escaped = false;
  for (let i = 0; i < script.length; i++) {
    const ch = script[i];
    if (escaped) { cur += ch; escaped = false; continue; }
    if (ch === "\\" && quote !== "'") { cur += ch; escaped = true; continue; }
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "\"" || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === ";") {
      const lastWs = Math.max(cur.lastIndexOf(" "), cur.lastIndexOf("\t"));
      const tailTok = cur.slice(lastWs + 1);
      if (/^intent:\/\/[^\s"']*#Intent(?:;|$)/i.test(tailTok + ";") && !/;end$/i.test(tailTok)) {
        cur += ch;
        continue;
      }
    }
    if (ch === ";" || ch === "\n" || ch === "\r") {
      const t = cur.trim();
      if (t && !t.startsWith("#")) stmts.push(t);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (quote !== null) {
    throw new AdbProtocolError(`Unclosed ${quote === "'" ? "single" : "double"} quote in phone_run DSL script.`, "INVALID_ARGS");
  }
  const t = cur.trim();
  if (t && !t.startsWith("#")) stmts.push(t);
  return stmts;
}

function extractRawShellCommand(stmt) {
  const rest = stmt.replace(/^shell\b/i, "").trim();
  if (!rest) return "";
  const first = rest[0];
  if (first !== "\"" && first !== "'") return rest;
  let escaped = false;
  for (let i = 1; i < rest.length; i++) {
    const ch = rest[i];
    if (escaped) { escaped = false; continue; }
    if (ch === "\\" && first !== "'") { escaped = true; continue; }
    if (ch === first) {
      if (i === rest.length - 1) {
        if (first === "'") return rest.slice(1, -1);
        return rest.slice(1, -1).replace(/\\(.)/g, (_, c) => (c === "n" ? "\n" : c === "t" ? "\t" : c));
      }
      return rest;
    }
  }
  throw new AdbProtocolError(`Unclosed ${first === "'" ? "single" : "double"} quote in phone_run DSL shell command.`, "INVALID_ARGS");
}

function parsePhoneDsl(script) {
  const stmts = splitDslStatements(String(script || ""));
  const steps = [];
  for (const stmt of stmts) {
    if (/^shell(?:\s|$)/i.test(stmt)) {
      steps.push({ action: "shell", command: extractRawShellCommand(stmt) });
      continue;
    }
    const toks = tokenizeDslLine(stmt);
    if (toks.length === 0) continue;
    const verb = toks[0].toLowerCase();
    switch (verb) {
      case "tap":
      case "click":
        if (toks[1] && /^@?e\d+$/i.test(toks[1])) {
          steps.push({ action: "tap", ref: toks[1].replace(/^@/, "").toLowerCase() });
        } else if (toks.length >= 3) {
          steps.push({ action: "tap", x: Number(toks[1]), y: Number(toks[2]) });
        } else {
          throw new Error(`Invalid DSL '${stmt}': expected 'tap <x> <y>' or 'tap @eN'`);
        }
        break;
      case "long_press":
      case "lpress":
        if (toks[1] && /^@?e\d+$/i.test(toks[1])) {
          steps.push({ action: "long_press", ref: toks[1].replace(/^@/, "").toLowerCase(), duration_ms: toks[2] ? Number(toks[2]) : 650 });
        } else if (toks.length >= 3) {
          steps.push({ action: "long_press", x: Number(toks[1]), y: Number(toks[2]), duration_ms: toks[3] ? Number(toks[3]) : 650 });
        } else {
          throw new Error(`Invalid DSL '${stmt}': expected 'long_press <x> <y> [ms]' or 'long_press @eN [ms]'`);
        }
        break;
      case "tap_text":
        steps.push({ action: "tap_text", text: toks.slice(1).join(" ") });
        break;
      case "tap_desc":
        steps.push({ action: "tap_desc", desc: toks.slice(1).join(" ") });
        break;
      case "tap_id":
        steps.push({ action: "tap_id", id: toks[1] || "" });
        break;
      case "swipe":
        if (toks[1] && /^(left|right|up|down)$/i.test(toks[1])) {
          steps.push({ action: "swipe", direction: toks[1].toLowerCase(), duration_ms: toks[2] ? Number(toks[2]) : 260 });
        } else if (toks.length >= 5) {
          steps.push({ action: "swipe", x1: Number(toks[1]), y1: Number(toks[2]), x2: Number(toks[3]), y2: Number(toks[4]), duration_ms: toks[5] ? Number(toks[5]) : 260 });
        } else {
          throw new Error(`Invalid DSL '${stmt}': expected 'swipe <x1> <y1> <x2> <y2> [ms]' or 'swipe left|right|up|down [ms]'`);
        }
        break;
      case "type":
      case "text":
        steps.push({ action: "type", text: toks.slice(1).join(" ") });
        break;
      case "key":
      case "keyevent":
        steps.push({ action: "key", key: toks[1] || "" });
        break;
      case "wait":
      case "sleep":
        steps.push({ action: "wait", ms: toks[1] !== undefined ? Number(toks[1]) : 300 });
        break;
      case "back":
      case "home":
      case "recents":
      case "wake":
        steps.push({ action: verb });
        break;
      case "open":
      case "launch":
        steps.push({ action: "open", package: toks[1] || "" });
        break;
      case "stop":
      case "force_stop":
        steps.push({ action: "stop", package: toks[1] || "" });
        break;
      case "deeplink":
      case "uri":
        steps.push({ action: "deeplink", uri: toks[1] || "", package: toks[2] || undefined });
        break;
      case "clipboard_set":
      case "clip":
        steps.push({ action: "clipboard_set", text: toks.slice(1).join(" ") });
        break;
      case "shell":
        steps.push({ action: "shell", command: extractRawShellCommand(stmt) });
        break;
      case "observe":
        steps.push({ action: "observe", mode: toks[1] || "auto" });
        break;
      default:
        throw new Error(`Unknown phone_run DSL verb: '${verb}'. Semicolons separate DSL actions. For shell use steps with action and command.`);
    }
  }
  return steps;
}

function escapeAndroidInputTextAscii(text) {
  // Android `input text` interprets `%s` as space; literal `%` must NOT be backslash-escaped
  // because AOSP InputShellCommand only replaces `%s` and would type a literal backslash before `%`.
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === " ") out += "%s";
    else out += ch;
  }
  return shellSingleQuote(out);
}

function hasNonAscii(text) {
  return /[^\x20-\x7e]/.test(String(text || ""));
}

function resolveKeycode(raw) {
  const up = String(raw == null ? "" : raw).trim().toUpperCase();
  if (!up || up === "SELECT_ALL" || up === "KEYCODE_SELECT_ALL") return null;
  if (KEYCODE_ALIASES[up]) return KEYCODE_ALIASES[up];
  if (isSafeKeycode(up)) return up;
  if (/^[A-Z0-9_]+$/.test(up)) return `KEYCODE_${up}`;
  return null;
}

function scaleCoord(x, y, coordSpace, state, explicitImageSize) {
  const invalidRaw = (v) => v === null || v === undefined || typeof v === "boolean" || (typeof v === "string" && v.trim() === "");
  const nx = invalidRaw(x) ? NaN : Number(x);
  const ny = invalidRaw(y) ? NaN : Number(y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
    throw new Error(`Invalid coordinates (${x}, ${y})`);
  }
  const space = String(coordSpace || "physical").toLowerCase();
  if (space === "physical") {
    return { x: Math.round(nx), y: Math.round(ny) };
  }
  const phys = state && state.physicalSize;
  const goodSize = (s) => Array.isArray(s) && s.length === 2 && s.every(n => Number.isSafeInteger(n) && n > 0);
  if (!goodSize(phys)) {
    throw new Error(`Cannot convert coord_space="${space}" without known physical screen size — call phone_observe or phone_devices(info) first.`);
  }
  // Screen coordinates are zero-based. In particular 1000 means the final pixel.
  const pixel = (v, extent, pixels) => Math.min(pixels - 1, Math.max(0, Math.round(v / extent * pixels)));
  if (space === "norm1000") {
    if (nx < 0 || ny < 0 || nx > 1000 || ny > 1000) throw new Error("norm1000 coordinates must be within 0..1000");
    return { x: pixel(nx, 1000, phys[0]), y: pixel(ny, 1000, phys[1]) };
  }
  if (space === "image") {
    const img = explicitImageSize ?? state.imageSize;
    if (!goodSize(img)) throw new Error('Cannot convert coord_space="image" without known image_size. Call phone_observe or pass image_size:[w,h].');
    if (nx < 0 || ny < 0 || nx >= img[0] || ny >= img[1]) throw new Error('Point is outside image_size. Refresh phone_observe or check image coordinates.');
    return { x: pixel(nx, img[0], phys[0]), y: pixel(ny, img[1], phys[1]) };
  }
  throw new Error(`Unsupported coord_space: ${coordSpace}`);
}

function findMatchingUiNode(nodes, criterion) {
  if (!Array.isArray(nodes) || nodes.length === 0) return { match: null, suggestions: [] };
  const field = criterion.field; // "text" | "desc" | "id"
  const needle = String(criterion.value || "").trim().toLowerCase();
  if (!needle) return { match: null, suggestions: [] };

  const scored = [];
  for (const n of nodes) {
    const val = String(n[field] || "").trim().toLowerCase();
    const alt = field === "text" ? String(n.desc || "").trim().toLowerCase() : "";
    let score = 0;
    if (val === needle) score = 100;
    else if (alt && alt === needle) score = 95;
    else if (val.startsWith(needle)) score = 85;
    else if (val.includes(needle)) score = 70;
    else if (alt && alt.includes(needle)) score = 60;
    if (score > 0) {
      if (n.flags && n.flags.includes("click")) score += 5;
      scored.push({ node: n, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return {
    match: scored.length ? scored[0].node : null,
    suggestions: scored.slice(0, 3).map((s) => ({
      ref: s.node.ref,
      text: s.node.text || s.node.desc || s.node.id || "",
      cx: s.node.cx,
      cy: s.node.cy,
      score: s.score,
    })),
  };
}

// =============================================================================
// Core Phone Engine
// =============================================================================

function createPhoneEngine(opts = {}) {
  const hasExplicitConfigPath = Boolean(opts.configPath);
  const hasExplicitUserDataDir = Boolean(opts.userDataDir);
  const userDataDir = opts.userDataDir || (hasExplicitConfigPath ? path.dirname(opts.configPath) : getDefaultUserDataDir(opts.env || process.env));
  const configPath = opts.configPath || path.join(userDataDir, "rudex_phone_config.json");
  const settingsPath = path.join(userDataDir, "agy_studio_settings.json");
  const allowWhenDisabled = Boolean(opts.allowWhenDisabled);
  const autoStartDaemon = opts.autoStartDaemon !== false;
  const spawnFn = typeof opts.spawnFn === "function" ? opts.spawnFn : cp.spawn;
  const envAdb = parseAdbServerEnv(opts.env || process.env);
  const envDefaults = {};
  if (envAdb.host) envDefaults.adbHost = envAdb.host;
  if (envAdb.port) envDefaults.adbPort = envAdb.port;

  const effectiveOverrides = Object.assign({}, opts.configOverrides || {});
  if (opts.adbHost !== undefined && opts.adbHost !== null && String(opts.adbHost).trim() !== "") {
    effectiveOverrides.adbHost = String(opts.adbHost).trim().replace(/^\[([^\]]+)\]$/, "$1");
  }
  if (opts.adbPort !== undefined && opts.adbPort !== null && Number.isFinite(Number(opts.adbPort))) {
    effectiveOverrides.adbPort = Number(opts.adbPort);
  }
  if (typeof opts.imageBackend === "string" && opts.imageBackend.trim()) {
    effectiveOverrides.imageBackend = opts.imageBackend.trim();
  }

  let cachedCfg = sanitizePhoneConfig(Object.assign({}, envDefaults, opts.config || {}, effectiveOverrides));
  let cachedCfgSig = null;
  let cachedBinaries = null;
  let cachedBinariesAt = 0;
  let daemonStartedByUs = false;
  let startDaemonPromise = null;
  let destroyed = false;

  const client = new AdbSmartClient({
    host: cachedCfg.adbHost,
    port: cachedCfg.adbPort,
    connectTimeoutMs: opts.connectTimeoutMs || 3000,
  });

  const pools = new Map(); // serial -> { workers: [], waiters: [] }
  const deviceState = new Map(); // serial -> { physicalSize, imageSize, scale, dhash64, nodes, observedAt }
  const downscaler = new ImageDownscaler({
    backend: (opts.config && opts.config.imageBackend) || opts.imageBackend || cachedCfg.imageBackend || "auto",
    cacheDir: opts.imageCacheDir,
  });

  function _fileStatSig(filePath) {
    try {
      const st = fs.statSync(filePath);
      return `${st.mtimeMs}:${st.size}:${st.ino || 0}`;
    } catch (err) {
      return err && err.code === "ENOENT" ? "missing" : "err";
    }
  }

  function _applyLoadedConfig(nextCfg) {
    const endpointChanged = client.host !== nextCfg.adbHost || client.port !== nextCfg.adbPort;
    cachedCfg = nextCfg;
    client.host = cachedCfg.adbHost;
    client.port = cachedCfg.adbPort;
    downscaler.preferredBackend = cachedCfg.imageBackend;
    if (endpointChanged) {
      for (const key of Array.from(pools.keys())) _drainPool(key);
      // Serial numbers and UI coordinates are only meaningful on the old ADB server.
      deviceState.clear();
      daemonStartedByUs = false;
    }
  }

  function loadConfig(force = false) {
    if (!hasExplicitConfigPath && !hasExplicitUserDataDir && opts.config) {
      cachedCfgSig = null;
      return cachedCfg;
    }
    const cfgSig = _fileStatSig(configPath);
    const stSig = _fileStatSig(settingsPath);
    const combinedSig = `${cfgSig}|${stSig}`;
    if (!force && combinedSig === cachedCfgSig) return cachedCfg;

    if (cfgSig === "missing" && stSig === "missing") {
      cachedCfgSig = combinedSig;
      _applyLoadedConfig(sanitizePhoneConfig(Object.assign({}, envDefaults, opts.config || {}, effectiveOverrides)));
      return cachedCfg;
    }

    const settingsPhone = {};
    let settingsOk = stSig === "missing";
    if (!settingsOk && stSig !== "err") {
      try {
        const parsedSt = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
        const pc = parsedSt && typeof parsedSt === "object" && parsedSt.phoneControl && typeof parsedSt.phoneControl === "object"
          ? parsedSt.phoneControl
          : null;
        if (pc) {
          if (typeof pc.enabled === "boolean") settingsPhone.enabled = pc.enabled;
          if (typeof pc.readOnly === "boolean") settingsPhone.readOnly = pc.readOnly;
          if (typeof pc.autoInjectHint === "boolean") settingsPhone.autoInjectHint = pc.autoInjectHint;
        }
        settingsOk = true;
      } catch {}
    }

    let parsedCfg = {};
    let cfgOk = cfgSig === "missing";
    if (!cfgOk && cfgSig !== "err") {
      try {
        const raw = JSON.parse(fs.readFileSync(configPath, "utf8"));
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
          parsedCfg = raw;
          cfgOk = true;
        }
      } catch {}
    }

    if (cfgOk && settingsOk) {
      cachedCfgSig = combinedSig;
      _applyLoadedConfig(sanitizePhoneConfig(Object.assign({}, envDefaults, settingsPhone, parsedCfg, effectiveOverrides)));
    } else if (cachedCfgSig === null) {
      _applyLoadedConfig(sanitizePhoneConfig(Object.assign({}, envDefaults, opts.config || {}, settingsPhone, parsedCfg, effectiveOverrides)));
    }
    return cachedCfg;
  }

  function getBinaries(force = false) {
    if (Array.isArray(opts.binariesOverride)) return opts.binariesOverride;
    const now = Date.now();
    if (!force && cachedBinaries && now - cachedBinariesAt < 60000) return cachedBinaries;
    const cfg = loadConfig();
    cachedBinaries = discoverAdbBinaries({ explicitPath: cfg.adbPath || undefined });
    cachedBinariesAt = now;
    return cachedBinaries;
  }

  async function ensureAdbServer() {
    const cfg = loadConfig();
    if (!isLoopbackHost(client.host) && !cfg.allowRemoteAdbHost) {
      throw new AdbProtocolError(
        `Refusing to connect to non-loopback ADB server host '${client.host}' (set allowRemoteAdbHost: true in rudex_phone_config.json to allow remote ADB hosts).`,
        "REMOTE_ADB_HOST_BLOCKED"
      );
    }
    try {
      const ver = await client.getVersion(350);
      return { running: true, started: false, protocolVersion: ver.version, protocolHex: ver.hex };
    } catch (err) {
      if (err && (err.code === "ADB_SERVER_DOWN" || err.code === "ADB_TIMEOUT") && !isLoopbackHost(client.host)) {
        throw new AdbProtocolError(
          `Remote ADB server at ${client.host}:${client.port} is unreachable (refusing to spawn a local daemon for a remote host).`,
          "REMOTE_ADB_SERVER_DOWN"
        );
      }
      if (!autoStartDaemon || (err && err.code !== "ADB_SERVER_DOWN")) {
        throw err;
      }
    }
    if (destroyed) {
      throw new AdbProtocolError("Phone engine has been destroyed", "ENGINE_DESTROYED");
    }
    if (startDaemonPromise) {
      return await startDaemonPromise;
    }
    startDaemonPromise = (async () => {
      const bins = getBinaries();
      if (bins.length === 0) {
        throw new AdbProtocolError(
          "No adb binary found in PATH, Android SDK, ~/.gemini/antigravity/scratch/platform-tools, or emulator folders. Install Android platform-tools or set adbPath in rudex_phone_config.json.",
          "ADB_NOT_FOUND"
        );
      }
      const chosen = bins[0];
      const t0 = performance.now();
      let spawnErr = null;
      let exitedCode = null;
      // Spawn detached outside any short-lived command tree; keep server running across calls
      const child = spawnFn(chosen.path, ["-P", String(client.port), "start-server"], {
        detached: true,
        windowsHide: true,
        stdio: "ignore",
      });
      if (child && typeof child.once === "function") {
        child.once("error", (e) => { spawnErr = e; });
        child.once("exit", (code) => { exitedCode = code == null ? -1 : code; });
      }
      if (child && typeof child.unref === "function") {
        child.unref();
      }

      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 80));
        if (destroyed) {
          throw new AdbProtocolError("Phone engine has been destroyed", "ENGINE_DESTROYED");
        }
        if (spawnErr) {
          throw new AdbProtocolError(
            `Failed to spawn ADB binary ${chosen.path}: ${spawnErr.message}`,
            "ADB_START_FAILED"
          );
        }
        try {
          const ver = await client.getVersion(300);
          daemonStartedByUs = true;
          return {
            running: true,
            started: true,
            startupMs: Math.round(performance.now() - t0),
            protocolVersion: ver.version,
            protocolHex: ver.hex,
            adbBinary: chosen.path,
            adbVersion: chosen.version,
            adbTier: chosen.tier,
          };
        } catch {}
        if (exitedCode !== null && exitedCode !== 0) {
          throw new AdbProtocolError(
            `ADB start-server exited with code ${exitedCode} using ${chosen.path}`,
            "ADB_START_FAILED"
          );
        }
      }
      throw new AdbProtocolError(`ADB server failed to start on ${client.host}:${client.port} using ${chosen.path}`, "ADB_START_FAILED");
    })();
    try {
      return await startDaemonPromise;
    } finally {
      startDaemonPromise = null;
    }
  }

  async function resolveSerial(requestedSerial, listedDevices) {
    const cfg = loadConfig();
    if (requestedSerial != null && !isSafeAdbSerial(requestedSerial)) {
      throw new AdbProtocolError("Pass a valid 'serial' or omit it to use automatic selection.", "INVALID_SERIAL");
    }
    const req = requestedSerial == null ? "" : requestedSerial.trim();
    if (req && req !== "auto") {
      return req;
    }
    if (cfg.defaultSerial == null) {
      throw new AdbProtocolError("The configured default serial is invalid. Pass an explicit 'serial'.", "INVALID_SERIAL");
    }
    if (cfg.defaultSerial && cfg.defaultSerial !== "auto" && isSafeAdbSerial(cfg.defaultSerial)) {
      return cfg.defaultSerial;
    }
    const devs = listedDevices || await client.listDevices(3000);
    const online = devs.filter((d) => d.online);
    if (online.length === 1) return online[0].serial;
    if (online.length === 0) {
      if (devs.length > 0) {
        const summary = devs.map((d) => `${d.serial} (${d.state})`).join(", ");
        const hint = devs.some((d) => d.state === "unauthorized")
          ? " Accept the USB debugging RSA prompt on the phone screen."
          : " Reconnect cable or run phone_devices(action:'connect').";
        throw new AdbProtocolError(`No online ADB devices. Found: ${summary}.${hint}`, "NO_ONLINE_DEVICE", { devices: devs });
      }
      throw new AdbProtocolError("No ADB devices connected (USB or Wi-Fi). Connect a device or use phone_devices(action:'connect', address:'ip:port').", "NO_DEVICE");
    }
    throw new AdbProtocolError(
      `Multiple online ADB devices found (${online.map((d) => d.serial).join(", ")}). Pass 'serial' explicitly.`,
      "AMBIGUOUS_DEVICE",
      { candidates: online }
    );
  }

  function _getPool(serial) {
    let p = pools.get(serial);
    if (!p) {
      p = { workers: [], waiters: [] };
      pools.set(serial, p);
    }
    p.workers = p.workers.filter((w) => !w.closed);
    return p;
  }

  function _drainPool(serial) {
    const p = pools.get(serial);
    if (!p) return;
    for (const w of p.workers) {
      try { w.destroy(); } catch {}
    }
    while (p.waiters.length > 0) {
      const wt = p.waiters.shift();
      if (wt.timer) clearTimeout(wt.timer);
      wt.resolve(null);
    }
    pools.delete(serial);
  }

  function _releaseWorker(serial, worker) {
    const p = pools.get(serial);
    if (!p) {
      if (worker && !worker.closed) worker.busy = false;
      return;
    }
    if (worker.closed) {
      p.workers = p.workers.filter((w) => w !== worker);
      // Wake one pending waiter immediately so it can open a fresh worker instead of stalling!
      if (p.waiters.length > 0) {
        const next = p.waiters.shift();
        if (next.timer) clearTimeout(next.timer);
        next.resolve(null);
      }
      return;
    }
    if (destroyed) {
      worker.destroy();
      return;
    }
    if (p.waiters.length > 0 && !worker.busy) {
      const next = p.waiters.shift();
      if (next.timer) clearTimeout(next.timer);
      // Synchronously claim `busy = true` BEFORE resolving waiter's microtask so no caller steals it!
      worker.busy = true;
      next.resolve(worker);
      return;
    }
  }

  async function runShell(serial, command, opts = {}) {
    if (destroyed) {
      throw new AdbProtocolError("Phone engine has been destroyed", "ENGINE_DESTROYED");
    }
    const cfg = loadConfig();
    const usePool = cfg.persistentShell && opts.transport !== "oneshot";
    if (!usePool) {
      return await client.shellOneshot(serial, command, opts);
    }
    const p = _getPool(serial);
    let worker = p.workers.find((w) => w.ready && !w.busy && !w.closed);
    let ownsBusy = false;
    if (worker) {
      worker.busy = true;
      ownsBusy = true;
    }

    if (!worker && p.workers.length > 0) {
      // Brief FIFO grace wait before spawning a 2nd worker (matches rudex-ssh burst lesson!)
      worker = await new Promise((resolve) => {
        const waiter = {
          resolve,
          timer: setTimeout(() => {
            const idx = p.waiters.indexOf(waiter);
            if (idx >= 0) p.waiters.splice(idx, 1);
            resolve(null);
          }, p.workers.length >= MAX_WORKERS_PER_DEVICE ? Math.min(opts.timeoutMs || 5000, 10000) : POOL_QUEUE_GRACE_MS),
        };
        if (waiter.timer.unref) waiter.timer.unref();
        p.waiters.push(waiter);
      });
      if (destroyed) {
        if (worker) { try { worker.destroy(); } catch {} }
        throw new AdbProtocolError("Phone engine has been destroyed", "ENGINE_DESTROYED");
      }
      if (worker) {
        ownsBusy = true; // Handed off with worker.busy === true by _releaseWorker
      }
    }

    if (!worker) {
      const pNow = _getPool(serial);
      // Re-check for a worker that became idle right after our waiter returned null
      const idleNow = pNow.workers.find((w) => w.ready && !w.busy && !w.closed);
      if (idleNow) {
        worker = idleNow;
        worker.busy = true;
        ownsBusy = true;
      } else if (pNow.workers.length < MAX_WORKERS_PER_DEVICE) {
        worker = new PersistentAdbShellWorker(client, serial, { idleTtlMs: opts.idleTtlMs || WORKER_IDLE_TTL_MS });
        worker.busy = true;
        ownsBusy = true;
        pNow.workers.push(worker);
        try {
          await worker.connect(Math.min(opts.timeoutMs || 5000, 6000));
          if (destroyed) {
            worker.destroy();
            throw new AdbProtocolError("Phone engine has been destroyed", "ENGINE_DESTROYED");
          }
        } catch (err) {
          pNow.workers = pNow.workers.filter((w) => w !== worker);
          worker.destroy();
          if (pNow.waiters.length > 0) {
            const nxt = pNow.waiters.shift();
            if (nxt.timer) clearTimeout(nxt.timer);
            nxt.resolve(null);
          }
          if (err && (err.code === "DEVICE_NOT_FOUND" || err.code === "DEVICE_OFFLINE" || err.code === "DEVICE_UNAUTHORIZED")) {
            _drainPool(serial);
            deviceState.delete(serial);
            throw err;
          }
          if (destroyed || (err && (err.code === "ENGINE_DESTROYED" || err.code === "ADB_SERVER_DOWN"))) {
            throw err;
          }
          return await client.shellOneshot(serial, command, opts);
        }
      }
    }

    if (!worker) {
      if (destroyed) throw new AdbProtocolError("Phone engine has been destroyed", "ENGINE_DESTROYED");
      return await client.shellOneshot(serial, command, opts);
    }

    try {
      const res = await worker.exec(command, Object.assign({}, opts, { _callerOwnsBusy: ownsBusy }));
      _releaseWorker(serial, worker);
      return res;
    } catch (err) {
      if (!worker.closed) worker.busy = false;
      _releaseWorker(serial, worker);
      // Auto-reconnect once ONLY for explicitly idempotent/read-only commands on stale socket drop
      if (!destroyed && err && err.code === "ADB_DISCONNECTED" && opts.idempotent === true && !opts._retried) {
        return await runShell(serial, command, Object.assign({}, opts, { _retried: true }));
      }
      throw err;
    }
  }

  const UI_MUTATING_ACTIONS = new Set([
    "tap", "long_press", "tap_text", "tap_desc", "tap_id",
    "swipe", "back", "home", "recents", "wake",
    "open", "stop", "deeplink", "key", "type", "shell",
  ]);

  function getDeviceState(serial) {
    let st = deviceState.get(serial);
    if (!st) {
      st = { physicalSize: null, imageSize: null, scale: 1, dhash64: null, nodes: [], observedAt: 0, screenObservedAt: 0, sdk: undefined };
      deviceState.set(serial, st);
    }
    return st;
  }

  function invalidateUiSnapshot(serial) {
    const st = getDeviceState(serial);
    st.nodes = [];
    st.observedAt = 0;
  }

  function isUiSnapshotFresh(st) {
    return Array.isArray(st.nodes) && st.nodes.length > 0 && st.observedAt > 0 && (Date.now() - st.observedAt) <= UI_SNAPSHOT_TTL_MS;
  }

  async function ensureDeviceSdk(serial) {
    const st = getDeviceState(serial);
    if (Number.isInteger(st.sdk) && st.sdk > 0) {
      return st.sdk;
    }
    const r = await runShell(serial, "getprop ro.build.version.sdk 2>/dev/null", { timeoutMs: 3000, idempotent: true });
    const m = /^\s*(\d+)\s*$/.exec(String(r.stdout || ""));
    const sdk = m ? parseInt(m[1], 10) : NaN;
    if (Number.isInteger(sdk) && sdk > 0) {
      st.sdk = sdk;
      return sdk;
    }
    return null;
  }

  function releaseRuntimeResources() {
    for (const key of Array.from(pools.keys())) {
      _drainPool(key);
    }
    deviceState.clear();
    downscaler.destroy();
  }

  function assertEnabledAndWritable(mutating) {
    const cfg = loadConfig();
    if (!allowWhenDisabled && !cfg.enabled) {
      releaseRuntimeResources();
      throw new AdbProtocolError("Rudex Phone Control (ADB) is disabled in Rudex settings / rudex_phone_config.json.", "PHONE_DISABLED");
    }
    if (mutating && cfg.readOnly) {
      throw new AdbProtocolError("Action blocked: rudex_phone is currently in Read-Only mode.", "READ_ONLY_BLOCKED");
    }
    return cfg;
  }

  // ---- Tool Handlers ----

  async function handlePhoneDevices(args = {}) {
    const action = cleanStr(args.action || "list", 32).toLowerCase();
    const isMutating = ["connect", "disconnect", "pair", "tcpip"].includes(action);
    assertEnabledAndWritable(isMutating);

    if (action === "adb_binaries") {
      const bins = getBinaries(Boolean(args.refresh));
      return {
        ok: true,
        action,
        count: bins.length,
        selected: bins[0] ? { path: bins[0].path, version: bins[0].version, tier: bins[0].tier, source: bins[0].source } : null,
        binaries: bins.map((b) => ({ path: b.path, version: b.version, tier: b.tier, source: b.source })),
      };
    }

    const daemon = await ensureAdbServer();

    if (action === "list") {
      const t0 = performance.now();
      const devices = await client.listDevices(3000);
      return {
        ok: true,
        action,
        daemon,
        count: devices.length,
        onlineCount: devices.filter((d) => d.online).length,
        devices,
        elapsedMs: +(performance.now() - t0).toFixed(2),
      };
    }

    if (action === "mdns") {
      const t0 = performance.now();
      let raw = "";
      let supported = true;
      try {
        raw = await client.hostQuery("host:mdns:services", { timeoutMs: 2500 });
      } catch (err) {
        supported = false;
        raw = err.message;
      }
      const services = supported
        ? raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
          const p = line.split(/\t+|\s{2,}/);
          return { instance: p[0] || "", service: p[1] || "", address: p[2] || "" };
        })
        : [];
      return { ok: true, action, supported, count: services.length, services, note: supported ? undefined : redactSecrets(raw), elapsedMs: +(performance.now() - t0).toFixed(2) };
    }

    if (action === "warmup") {
      const t0 = performance.now();
      const devices = await client.listDevices(3000);
      // Only a call without a serial should warm all connected devices.
      const selected = args.serial == null ? null : await resolveSerial(args.serial, devices);
      const online = devices.filter((d) => d.online && (!selected || d.serial === selected));
      if (selected && !online.length) {
        const found = devices.find((d) => d.serial === selected);
        const code = !found ? "DEVICE_NOT_FOUND" : found.state === "unauthorized" ? "DEVICE_UNAUTHORIZED" : "DEVICE_OFFLINE";
        throw new AdbProtocolError(`Cannot warm device '${selected}' (${found ? found.state : "not found"}).`, code);
      }
      // Warm independent devices concurrently without an unbounded burst of shells.
      const warmed = new Array(online.length);
      let next = 0;
      const warmNext = async () => {
        while (!destroyed && next < online.length) {
          const index = next++;
          const d = online[index];
          try {
            const r = await runShell(d.serial, "echo ok", { timeoutMs: 3000, idempotent: true });
            warmed[index] = { serial: d.serial, ok: r.ok, transport: r.transport, ms: r.durationMs };
          } catch (err) {
            warmed[index] = { serial: d.serial, ok: false, error: redactSecrets(err.message) };
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, online.length) }, warmNext));
      if (destroyed) throw new AdbProtocolError("Phone engine has been destroyed", "ENGINE_DESTROYED");
      return {
        ok: warmed.every(r => r.ok), action, daemon, devices: selected ? online : devices, warmed,
        elapsedMs: +(performance.now() - t0).toFixed(2),
      };
    }

    if (action === "info") {
      const t0 = performance.now();
      const detail = args.detail === undefined ? "full" : args.detail;
      if (detail !== "full" && detail !== "brief") {
        throw new AdbProtocolError("Use detail 'brief' or 'full'.", "INVALID_ARGS");
      }
      const serial = await resolveSerial(args.serial);
      if (detail === "brief") {
        // Check the foreground component alone. A window title, an underlying activity
        // or a missing focus line is not evidence that the desired page is visible.
        const res = await runShell(serial, "dumpsys window 2>/dev/null | grep -m1 'mCurrentFocus='", {
          timeoutMs: 3000, maxBytes: 2048, idempotent: true,
        });
        const focus = res.ok && /mCurrentFocus=Window\{\S+\s+u\d+\s+([A-Za-z0-9_.$-]+\/[A-Za-z0-9_.$-]+)(?=[\s}])/.exec(res.stdout);
        const st = getDeviceState(serial);
        if (!focus || st.focusedActivity !== focus[1]) invalidateUiSnapshot(serial);
        st.focusedActivity = focus ? focus[1] : null;
        return {
          ok: Boolean(focus), action, detail, serial, focused_activity: st.focusedActivity,
          error_code: focus ? undefined : "FOCUS_UNAVAILABLE",
          transport: res.transport, elapsedMs: +(performance.now() - t0).toFixed(2),
        };
      }
      // Single batched shell command fetches model, OS, SDK, display, battery, IP, VPN, top activity!
      const probeCmd = [
        "echo MODEL=$(getprop ro.product.model)",
        "echo BRAND=$(getprop ro.product.manufacturer)",
        "echo DEVICE=$(getprop ro.product.device)",
        "echo PRODUCT=$(getprop ro.product.name)",
        "echo ANDROID=$(getprop ro.build.version.release)",
        "echo SDK=$(getprop ro.build.version.sdk)",
        "echo ABI=$(getprop ro.product.cpu.abi)",
        "echo WMSIZE=$(wm size 2>/dev/null | tr '\\n' '|')",
        "echo WMDENS=$(wm density 2>/dev/null | tr '\\n' '|')",
        "echo BAT=$(dumpsys battery 2>/dev/null | grep -E 'level:|status:|temperature:|powered:' | tr '\\n' '|')",
        "echo FOCUS=$(dumpsys window 2>/dev/null | grep -E 'mCurrentFocus|mFocusedApp' | head -n 2 | tr '\\n' '|')",
        "echo SCREEN=$(dumpsys power 2>/dev/null | grep -E 'mWakefulness=|Display Power: state=' | head -n 2 | tr '\\n' '|')",
        "echo IP=$(ip -o -4 addr show 2>/dev/null | while read -r _ ifc _ addr _; do [ -n \"$ifc\" ] && [ -n \"$addr\" ] && [ \"$ifc\" != \"lo\" ] && printf '%s:%s|' \"$ifc\" \"$addr\"; done)",
        "echo IME=$(settings get secure default_input_method 2>/dev/null)",
        "echo ROT=$(dumpsys input 2>/dev/null | grep -m1 'SurfaceOrientation:' || dumpsys display 2>/dev/null | grep -m1 'mCurrentOrientation=' || true)",
      ].join("; ");
      const res = await runShell(serial, probeCmd, { timeoutMs: 8000, idempotent: true });
      const kv = {};
      for (const line of res.stdout.split(/\r?\n/)) {
        const eq = line.indexOf("=");
        if (eq > 0) kv[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
      }
      const mSize = /(\d+)x(\d+)/.exec(kv.WMSIZE || "");
      const mOvSize = /Override size:\s*(\d+)x(\d+)/i.exec(kv.WMSIZE || "");
      let physicalSize = mOvSize
        ? [parseInt(mOvSize[1], 10), parseInt(mOvSize[2], 10)]
        : mSize
          ? [parseInt(mSize[1], 10), parseInt(mSize[2], 10)]
          : null;
      const rotMatch = /(?:SurfaceOrientation:\s*|mCurrentOrientation=)(\d)/i.exec(kv.ROT || "");
      const orientation = rotMatch ? parseInt(rotMatch[1], 10) : null;
      if (physicalSize && (orientation === 1 || orientation === 3) && physicalSize[0] < physicalSize[1]) {
        // Device is rotated into landscape (90°/270°): swap wm size portrait dims to match active display orientation.
        physicalSize = [physicalSize[1], physicalSize[0]];
      }
      const parsedSdk = kv.SDK ? parseInt(kv.SDK, 10) : NaN;
      const sdk = Number.isInteger(parsedSdk) && parsedSdk > 0 ? parsedSdk : null;
      const devSt = getDeviceState(serial);
      if (physicalSize) {
        const prevPhys = devSt.physicalSize;
        const sizeChanged = !Array.isArray(prevPhys) || prevPhys[0] !== physicalSize[0] || prevPhys[1] !== physicalSize[1];
        devSt.physicalSize = physicalSize;
        if (sizeChanged) {
          invalidateUiSnapshot(serial);
          devSt.imageSize = null;
          devSt.scale = null;
          devSt.dhash64 = null;
        }
      }
      if (sdk !== null) {
        devSt.sdk = sdk;
      }
      const mOvDens = /Override density:\s*(\d+)/i.exec(kv.WMDENS || "");
      const mDens = mOvDens || /(\d+)/.exec(kv.WMDENS || "");
      const mBatLvl = /level:\s*(\d+)/i.exec(kv.BAT || "");
      const mBatTemp = /temperature:\s*(\d+)/i.exec(kv.BAT || "");
      const mAct = /u\d+\s+([A-Za-z0-9_.$-]+\/[A-Za-z0-9_.$-]+)/.exec(kv.FOCUS || "");
      const interfaces = (kv.IP || "").split("|").map((x) => x.trim()).filter(Boolean);
      const hasVpn = interfaces.some((x) => /^tun\d+:/i.test(x));
      return {
        ok: true,
        action,
        serial,
        model: kv.MODEL || null,
        brand: kv.BRAND || null,
        device: kv.DEVICE || null,
        product: kv.PRODUCT || null,
        android: kv.ANDROID || null,
        sdk,
        abi: kv.ABI || null,
        physical_size: physicalSize,
        wm_size_raw: (kv.WMSIZE || "").replace(/\|$/, "") || null,
        density: mDens ? parseInt(mDens[1], 10) : null,
        battery: {
          level: mBatLvl ? parseInt(mBatLvl[1], 10) : null,
          temp_c: mBatTemp ? +(parseInt(mBatTemp[1], 10) / 10).toFixed(1) : null,
        },
        screen: (kv.SCREEN || "").replace(/\|$/, "").trim() || null,
        focused_activity: mAct ? mAct[1] : ((kv.FOCUS || "").replace(/\|$/, "").trim() || null),
        interfaces,
        vpn_active: hasVpn,
        ime: kv.IME || null,
        adb_keyboard_active: /adbkeyboard/i.test(kv.IME || ""),
        transport: res.transport,
        elapsedMs: +(performance.now() - t0).toFixed(2),
      };
    }

    if (action === "connect") {
      const addr = cleanStr(args.address || args.host || "", 255);
      if (!isSafeHostPort(addr)) throw new AdbProtocolError("Valid 'address' (e.g. '192.168.1.50:5555') is required.", "INVALID_ARGS");
      const target = /:\d{1,5}$/.test(addr) ? addr : `${addr}:5555`;
      const msg = await client.hostQuery(`host:connect:${target}`, { timeoutMs: 10000 });
      return { ok: /connected to|already connected/i.test(msg), action, address: target, message: redactSecrets(msg.trim()) };
    }

    if (action === "disconnect") {
      const requested = args.address ?? args.serial;
      if (requested != null && !isSafeHostPort(requested)) throw new AdbProtocolError("Invalid 'address' format.", "INVALID_ARGS");
      const addr = requested == null ? "" : requested.trim();
      const cmd = addr ? `host:disconnect:${addr}` : "host:disconnect:";
      const msg = await client.hostQuery(cmd, { timeoutMs: 5000 });
      if (addr) {
        _drainPool(addr);
        deviceState.delete(addr);
        if (!/:\d{1,5}$/.test(addr)) {
          _drainPool(`${addr}:5555`);
          deviceState.delete(`${addr}:5555`);
        }
      } else {
        for (const key of Array.from(pools.keys())) _drainPool(key);
        deviceState.clear();
      }
      return { ok: true, action, address: addr || "all", message: redactSecrets(msg.trim()) };
    }

    if (action === "pair") {
      const addr = cleanStr(args.address || "", 255);
      const code = cleanStr(args.code || "", 32);
      if (!isSafeHostPort(addr) || !/:\d{1,5}$/.test(addr)) {
        throw new AdbProtocolError("Valid 'address' with pairing port (e.g. '192.168.1.50:37123') is required.", "INVALID_ARGS");
      }
      if (!/^[A-Za-z0-9-]{4,32}$/.test(code)) {
        throw new AdbProtocolError("Valid pairing 'code' is required (e.g. 6-digit Wireless Debugging code).", "INVALID_ARGS");
      }
      const escCode = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const codeRe = new RegExp(`(?<![A-Za-z0-9])${escCode}(?![A-Za-z0-9])`, "g");
      const maskPair = (s) => redactSecrets(s).replace(codeRe, "REDACTED");
      try {
        const msg = await client.hostQuery(`host:pair:${code}:${addr}`, { timeoutMs: 15000 });
        return { ok: /successfully paired/i.test(msg), action, address: addr, message: maskPair(msg.trim()) };
      } catch (err) {
        if (err && typeof err.message === "string") err.message = maskPair(err.message);
        throw err;
      }
    }

    if (action === "tcpip") {
      const serial = await resolveSerial(args.serial);
      const port = clampInt(args.port, 1024, 65535, 5555);
      const raw = await client.execRaw(serial, `tcpip:${port}`, { timeoutMs: 8000, maxBytes: 16384 });
      const msg = raw.toString("utf8").trim();
      return { ok: !/error|fail/i.test(msg), action, serial, port, message: redactSecrets(msg) || `restarting in TCP mode port: ${port}` };
    }

    throw new AdbProtocolError(`Unknown phone_devices action: '${action}'`, "INVALID_ARGS");
  }

  async function captureUi(serial, opts = {}) {
    const cfg = loadConfig();
    const uiaTimeoutMs = clampInt(opts.uia_timeout_ms, 500, HARD_MAX_UIA_TIMEOUT_MS, cfg.uiaTimeoutMs);
    const t0 = performance.now();
    let rawOut = "";
    let timedOut = false;
    const parseOpts = {
      maxNodes: opts.max_nodes,
      includeAll: opts.include_all_nodes,
      filter: opts.filter,
    };
    const makeUiErr = (obj) => {
      invalidateUiSnapshot(serial);
      return { ...obj, nodes: [], totalRawNodes: 0, truncated: false, elapsedMs: +(performance.now() - t0).toFixed(2) };
    };
    const remTimeout = () => Math.max(Math.min(500, uiaTimeoutMs), Math.min(uiaTimeoutMs, uiaTimeoutMs - Math.round(performance.now() - t0)));
    const runDumpCmd = async (cmd) => {
      try {
        const res = await runShell(serial, cmd, { timeoutMs: remTimeout(), maxBytes: HARD_MAX_OUTPUT_BYTES, idempotent: true, redact: false });
        return { out: res.stdout, timedOut: false, err: null };
      } catch (err) {
        if (err && err.code === "ADB_TIMEOUT") return { out: "", timedOut: true, err: null };
        return { out: "", timedOut: false, err };
      }
    };

    const stDump = getDeviceState(serial);
    const wrapUiaTimeout = (uiaCmd) => {
      const sec = Math.max(2, Math.min(30, Math.ceil(remTimeout() / 1000)));
      return `(if command -v timeout >/dev/null 2>&1; then timeout ${sec} ${uiaCmd}; else ${uiaCmd}; fi)`;
    };
    // Skip /dev/tty on subsequent calls once this device's non-PTY shell returned ENXIO (cuts dump RTTs up to 2x!)
    const dumpOrder = stDump.ttyUnsupported ? ["stdout"] : ["tty", "stdout"];
    if (!cfg.readOnly) dumpOrder.push("tmpfile");

    let dumpMethod = dumpOrder[0];
    let parsed = { hasHierarchy: false, nodes: [], totalRawNodes: 0, truncated: false };
    for (let mi = 0; mi < dumpOrder.length; mi += 1) {
      const method = dumpOrder[mi];
      let cmd;
      if (method === "tty") {
        cmd = `${wrapUiaTimeout("uiautomator dump --compressed /dev/tty")} 2>&1`;
      } else if (method === "stdout") {
        cmd = `${wrapUiaTimeout("uiautomator dump --compressed /dev/stdout")} 2>&1`;
      } else {
        const tmpRemote = `/data/local/tmp/.rdx_ui_${crypto.randomBytes(6).toString("hex")}.xml`;
        cmd = `${wrapUiaTimeout(`uiautomator dump --compressed ${tmpRemote}`)} 2>&1 && cat ${tmpRemote}; rm -f ${tmpRemote}`;
      }
      const attempt = await runDumpCmd(cmd);
      if (attempt.err) return makeUiErr({ status: "error", error: attempt.err.message });
      if (attempt.timedOut) return makeUiErr(classifyUiaFailure(attempt.out || rawOut, true));
      const pCur = parseUiAutomatorXml(attempt.out, parseOpts);
      if (pCur.hasHierarchy) {
        rawOut = attempt.out;
        parsed = pCur;
        dumpMethod = method;
        stDump.uiaDumpMethod = method;
        break;
      }
      rawOut = attempt.out || rawOut;
      parsed = pCur;
      const cls = classifyUiaFailure(attempt.out, false);
      if (cls.status === "idle_timeout" || cls.status === "permission_denied") {
        break;
      }
      if (method === "tty") {
        if (/\/dev\/tty|ENXIO|No such device or address|not a tty/i.test(attempt.out || "")) {
          stDump.ttyUnsupported = true;
        } else {
          break;
        }
      }
    }
    if (!parsed.hasHierarchy) {
      invalidateUiSnapshot(serial);
      return makeUiErr(classifyUiaFailure(rawOut, false));
    }
    const filterLow = opts.filter ? String(opts.filter).trim().toLowerCase() : "";
    let fullParsed = parsed;
    let outNodes = parsed.nodes;
    let outTruncated = parsed.truncated;
    if (filterLow) {
      // Parse the full hierarchy with a high scan cap BEFORE applying filter & output maxNodes
      // so valid matches past the initial maxNodes prefix are never dropped as false "empty".
      const scanMax = Math.max(parseOpts.maxNodes || 120, 2500);
      fullParsed = parseUiAutomatorXml(rawOut, { ...parseOpts, filter: "", maxNodes: scanMax });
      const matched = fullParsed.nodes.filter((n) =>
        Object.values(n).some((v) => typeof v === "string" && v.toLowerCase().includes(filterLow))
      );
      const outCap = parseOpts.maxNodes || 120;
      outTruncated = matched.length > outCap || fullParsed.truncated;
      outNodes = matched.slice(0, outCap);
      if (fullParsed.nodes.length > 0) {
        const stFull = getDeviceState(serial);
        stFull.nodes = fullParsed.nodes;
        stFull.observedAt = Date.now();
        stFull.snapshotRev = (stFull.snapshotRev || 0) + 1;
      } else {
        // Screen genuinely returned 0 actionable nodes — invalidate stale snapshot even when filter was set!
        invalidateUiSnapshot(serial);
      }
    }
    if (outNodes.length === 0) {
      if (!filterLow || fullParsed.nodes.length === 0) invalidateUiSnapshot(serial);
      return {
        status: "empty",
        error: opts.filter
          ? `No UI nodes matched filter ${JSON.stringify(opts.filter)} (raw nodes: ${fullParsed.totalRawNodes}).`
          : `XML hierarchy contained ${fullParsed.totalRawNodes} raw node(s) but 0 actionable/labeled nodes (likely Compose/Flutter/WebView/game surface).`,
        nodes: [],
        totalRawNodes: fullParsed.totalRawNodes,
        truncated: false,
        dumpMethod,
        elapsedMs: +(performance.now() - t0).toFixed(2),
      };
    }

    if (!filterLow) {
      const st = getDeviceState(serial);
      st.nodes = parsed.nodes;
      st.observedAt = Date.now();
      st.snapshotRev = (st.snapshotRev || 0) + 1;
    }
    const stNow = getDeviceState(serial);
    return {
      status: "ok",
      error: null,
      nodes: outNodes,
      snapshotRev: stNow.snapshotRev || 0,
      totalRawNodes: fullParsed.totalRawNodes,
      truncated: outTruncated,
      dumpMethod,
      elapsedMs: +(performance.now() - t0).toFixed(2),
    };
  }

  async function captureScreen(serial, opts = {}) {
    const cfg = loadConfig();
    const st = getDeviceState(serial);
    const tCap0 = performance.now();
    const screenTimeoutMs = clampInt(opts.screen_timeout_ms, 1000, 30000, 12000);
    let rawBuf = Buffer.alloc(0);
    let execErr = null;
    try {
      rawBuf = await client.execRaw(serial, "exec:screencap -p", {
        timeoutMs: screenTimeoutMs,
        maxBytes: MAX_SCREENCAP_BYTES,
      });
    } catch (err) {
      execErr = err;
    }

    let extracted = extractValidPngBuffer(rawBuf);
    let captureMethod = extracted ? (extracted.trimmedBytes > 0 ? "exec_trimmed" : "exec") : null;

    // Fallback for Android TV / custom adbd builds where `exec:screencap -p` streams warnings or
    // truncates binary stdout while `screencap -p /data/local/tmp/...` + binary ADB sync pull succeeds.
    if (!extracted && !cfg.readOnly && typeof client.syncPull === "function") {
      const tmpRemote = `/data/local/tmp/.rudex_cap_${process.pid}_${crypto.randomBytes(4).toString("hex")}.png`;
      try {
        const capRes = await runShell(serial, `screencap -p ${tmpRemote}`, {
          timeoutMs: screenTimeoutMs,
          maxBytes: 4096,
          idempotent: true,
        });
        if (capRes && capRes.exitCode === 0) {
          const pulled = await client.syncPull(serial, tmpRemote, {
            maxBytes: MAX_SCREENCAP_BYTES,
            timeoutMs: screenTimeoutMs,
          });
          const fb = extractValidPngBuffer(pulled && pulled.buffer);
          if (fb) {
            extracted = fb;
            captureMethod = "file_pull";
          }
        }
      } catch {
        // Fall through to SCREENCAP_INVALID / original exec error below
      } finally {
        await runShell(serial, `rm -f ${tmpRemote}`, { timeoutMs: 4000, maxBytes: 1024, idempotent: true }).catch(() => {});
      }
    }

    const capMs = +(performance.now() - tCap0).toFixed(2);
    if (!extracted) {
      st.imageSize = null;
      st.dhash64 = null;
      st.screenObservedAt = 0;
      st.scale = null;
      if (execErr && execErr.code && execErr.code !== "ADB_FAIL" && execErr.code !== "ADB_CLOSED") {
        throw execErr;
      }
      throw new AdbProtocolError(
        `No usable screenshot. PNG stream missing or incomplete (${rawBuf.length} bytes). Check visible UI or app state before acting on coordinates.`,
        "SCREENCAP_INVALID"
      );
    }
    const pngBuf = extracted.buf;

    const sinceHash = opts.since_hash || st.dhash64 || null;
    const processed = await downscaler.processPng(pngBuf, {
      maxDim: opts.max_dim != null ? opts.max_dim : cfg.defaultMaxDim,
      quality: opts.quality != null ? opts.quality : cfg.defaultQuality,
      onlyIfChanged: Boolean(opts.only_if_changed),
      sinceHash,
      hammingThreshold: opts.hamming_threshold != null ? opts.hamming_threshold : DEFAULT_HAMMING_THRESHOLD,
      backend: opts.image_backend || opts.imageBackend || cfg.imageBackend,
    });

    const unchangedSkipped = Boolean(opts.only_if_changed) && processed.changed === false;
    if (!unchangedSkipped) {
      if (processed.physicalSize[0] > 0 && processed.physicalSize[1] > 0) {
        st.physicalSize = processed.physicalSize;
        if (processed.backend === "raw_png") {
          st.imageSize = processed.physicalSize.slice();
          st.scale = 1;
        } else if (Array.isArray(processed.imageSize) && processed.imageSize[0] > 0 && processed.imageSize[1] > 0) {
          st.imageSize = processed.imageSize;
          st.scale = processed.scale;
        }
      }
      st.dhash64 = processed.hash_kind === "dhash64" ? processed.dhash64 : null;
    }
    st.screenObservedAt = Date.now();

    let savedPath = null;
    if (opts.save_path && processed.data) {
      if (cfg.readOnly) {
        throw new AdbProtocolError("Writing screenshot to 'save_path' is blocked while readOnly mode is enabled.", "READ_ONLY_BLOCKED");
      }
      const resolved = path.resolve(String(opts.save_path));
      client._assertNotSymlinkTarget(resolved);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      const tmpSave = `${resolved}.rdxtmp.${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
      let renamed = false;
      try {
        fs.writeFileSync(tmpSave, processed.data, { flag: "wx" });
        client._assertNotSymlinkTarget(resolved);
        fs.renameSync(tmpSave, resolved);
        renamed = true;
      } finally {
        if (!renamed) {
          try { if (fs.existsSync(tmpSave)) fs.unlinkSync(tmpSave); } catch {}
        }
      }
      savedPath = resolved;
    }

    return {
      captureMs: capMs,
      capture_method: captureMethod,
      processMs: processed.processMs,
      mimeType: processed.mimeType,
      backend: processed.backend,
      physical_size: processed.physicalSize,
      image_size: unchangedSkipped && st.imageSize ? st.imageSize : processed.imageSize,
      scale: unchangedSkipped && st.scale != null ? st.scale : processed.scale,
      orig_png_bytes: processed.origBytes,
      bytes: processed.bytes,
      compression_ratio: processed.origBytes > 0 && processed.bytes > 0 ? +(processed.bytes / processed.origBytes).toFixed(3) : 0,
      dhash64: processed.dhash64,
      hamming: processed.hamming,
      changed: processed.changed,
      encode_skipped: processed.encodeSkipped,
      warning: processed.warning || undefined,
      saved_path: savedPath,
      data: processed.data,
    };
  }

  async function handlePhoneObserve(args = {}, batchSerial = null) {
    assertEnabledAndWritable(false);
    // A nested observation stays on the device selected at the start of phone_run.
    // Reuse only the live batch, never cache a daemon/device between tool calls.
    if (!batchSerial) await ensureAdbServer();
    const t0 = performance.now();
    const serial = batchSerial || await resolveSerial(args.serial);
    const mode = cleanStr(args.mode || "auto", 16).toLowerCase();
    if (!["auto", "ui", "screen", "both"].includes(mode)) {
      throw new AdbProtocolError(`Invalid observe mode '${mode}'. Use "auto" | "ui" | "screen" | "both".`, "INVALID_ARGS");
    }
    const format = args.format === undefined || args.format === null ? "compact" : cleanStr(args.format, 16).toLowerCase();
    if (!["compact", "json", "both"].includes(format)) {
      throw new AdbProtocolError(`Invalid observe format '${format}'. Use "compact" | "json" | "both".`, "INVALID_ARGS");
    }
    const wantInline = args.inline !== false;

    let ui = null;
    let screen = null;
    let screenError = null;
    let fallbackTriggered = false;

    if (mode === "both") {
      // Some TV surfaces expose usable nodes while producing invalid frames. Keep
      // those nodes, but don't treat a transport, permission or save error as partial.
      [ui, screen] = await Promise.all([
        captureUi(serial, args),
        captureScreen(serial, args).catch((err) => {
          if (err.code !== "SCREENCAP_INVALID" || args.save_path) throw err;
          screenError = err;
          return null;
        }),
      ]);
      if (screenError && (ui.status !== "ok" || !ui.nodes.length)) throw screenError;
    } else {
      if (mode === "ui" || mode === "auto") {
        ui = await captureUi(serial, args);
      }
      if (mode === "screen" || (mode === "auto" && (!ui || ui.status !== "ok"))) {
        if (mode === "auto" && ui && ui.status !== "ok") fallbackTriggered = true;
        screen = await captureScreen(serial, args);
      }
    }

    const st = getDeviceState(serial);
    const payload = {
      ok: true,
      serial,
      mode,
      ...(screenError && { partial: true, screen_error: screenError.code }),
      fallback_to_screen: fallbackTriggered || undefined,
      physical_size: (screen && screen.physical_size) || st.physicalSize || undefined,
      elapsedMs: +(performance.now() - t0).toFixed(2),
    };

    if (ui) {
      payload.uia_status = ui.status;
      payload.uia_ms = ui.elapsedMs;
      payload.node_count = ui.nodes.length;
      payload.raw_node_count = ui.totalRawNodes;
      if (ui.truncated) payload.nodes_truncated = true;
      if (ui.error) payload.uia_error = redactSecrets(ui.error);
      if (ui.status === "ok") {
        if (format === "compact" || format === "both") payload.ui_dsl = formatNodesCompact(ui.nodes);
        if (format === "json" || format === "both") {
          payload.nodes = ui.nodes.map((n) => ({
            ...n,
            text: n.text !== undefined ? redactSecrets(n.text) : undefined,
            desc: n.desc !== undefined ? redactSecrets(n.desc) : undefined,
          }));
        }
      }
    }

    let inlineImage = null;
    if (screen) {
      payload.screen = {
        mime_type: screen.mimeType,
        backend: screen.backend,
        capture_method: screen.capture_method || undefined,
        physical_size: screen.physical_size,
        image_size: screen.image_size,
        scale: screen.scale,
        orig_png_bytes: screen.orig_png_bytes,
        bytes: screen.bytes,
        compression_ratio: screen.compression_ratio,
        dhash64: screen.dhash64,
        hamming: screen.hamming,
        changed: screen.changed,
        encode_skipped: screen.encode_skipped || undefined,
        warning: screen.warning || undefined,
        saved_path: screen.saved_path || undefined,
        capture_ms: screen.captureMs,
        process_ms: screen.processMs,
      };
      if (wantInline && screen.data) {
        inlineImage = { type: "image", data: screen.data.toString("base64"), mimeType: screen.mimeType };
      }
    }

    // Describe what the caller can actually inspect. A UI timeout alone says
    // nothing about whether an image was requested, skipped, saved or attached.
    if (ui && ui.status !== "ok") {
      if (inlineImage) {
        payload.ocr_hint = "Inspect the attached image for the requested result. Use coord_space='image' for a visible target.";
      } else if (screen && screen.saved_path) {
        payload.ocr_hint = "Inspect screen.saved_path for the requested result.";
      } else if (screen && screen.changed === false && !screen.data) {
        payload.ocr_hint = "No new image attached. For a fresh frame use only_if_changed=false.";
      } else if (screen) {
        payload.ocr_hint = "Only image metadata returned. Use inline=true if a visual check is needed.";
      } else if (args.filter && ui.status === "empty") {
        payload.ocr_hint = "No match for this filter. Try a broader UI query. UI mode includes no screenshot.";
      } else {
        payload.ocr_hint = "No UI nodes or image here. Try mode='screen' if available. If capture also failed, check app state or ask what is visible. Avoid guessing taps.";
      }
    }

    if (inlineImage) {
      return { _mcpContent: [{ type: "text", text: JSON.stringify(payload) }, inlineImage], _data: payload };
    }
    return payload;
  }

  async function resolveUiStepCoord(serial, step) {
    const st = getDeviceState(serial);
    if (step.ref) {
      const targetRef = String(step.ref).replace(/^@/, "").toLowerCase();
      if (!Array.isArray(st.nodes) || st.nodes.length === 0) {
        throw new AdbProtocolError(`UI ref '@${targetRef}' not found in cached snapshot (0 nodes). Call phone_observe first.`, "REF_NOT_FOUND");
      }
      if (!st.observedAt || (Date.now() - st.observedAt) > UI_SNAPSHOT_TTL_MS) {
        const ageMs = st.observedAt ? Math.max(0, Date.now() - st.observedAt) : null;
        invalidateUiSnapshot(serial);
        throw new AdbProtocolError(
          `UI ref '@${targetRef}' is stale${ageMs !== null ? ` (${ageMs}ms old, TTL ${UI_SNAPSHOT_TTL_MS}ms)` : ""}. Call phone_observe again.`,
          "REF_STALE"
        );
      }
      const found = st.nodes.find((n) => n.ref === targetRef);
      if (!found) {
        throw new AdbProtocolError(`UI ref '@${targetRef}' not found in cached snapshot (${st.nodes.length} nodes). Call phone_observe first.`, "REF_NOT_FOUND");
      }
      return { x: found.cx, y: found.cy, matched: found.ref, label: found.text || found.desc || found.id || "" };
    }
    let capturedNow = false;
    if (!isUiSnapshotFresh(st)) {
      await captureUi(serial, {});
      capturedNow = true;
    }
    const field = step.action === "tap_text" ? "text" : step.action === "tap_desc" ? "desc" : "id";
    const value = step[field] || step.text || step.query || "";
    let foundRes = findMatchingUiNode(st.nodes || [], { field, value });
    if (!foundRes.match && !capturedNow) {
      await captureUi(serial, {});
      foundRes = findMatchingUiNode(st.nodes || [], { field, value });
    }
    if (!foundRes.match) {
      throw new AdbProtocolError(
        `No UI node matched ${step.action}(${JSON.stringify(value)}).`,
        "NODE_NOT_FOUND",
        { suggestions: redactDeep(foundRes.suggestions) }
      );
    }
    const match = foundRes.match;
    return { x: match.cx, y: match.cy, matched: match.ref, label: match.text || match.desc || match.id || "" };
  }

  function stepToFusableShell(step, coordSpace, st, explicitImgSize) {
    const a = String(step.action || "").toLowerCase();
    if (a === "tap" && !step.ref) {
      const pt = scaleCoord(step.x, step.y, coordSpace, st, explicitImgSize);
      return { cmd: `input tap ${pt.x} ${pt.y}`, meta: { action: "tap", x: pt.x, y: pt.y } };
    }
    if (a === "long_press" && !step.ref) {
      const pt = scaleCoord(step.x, step.y, coordSpace, st, explicitImgSize);
      const dur = clampInt(step.duration_ms, 150, 10000, 650);
      return { cmd: `input swipe ${pt.x} ${pt.y} ${pt.x} ${pt.y} ${dur}`, meta: { action: "long_press", x: pt.x, y: pt.y, duration_ms: dur } };
    }
    if (a === "swipe") {
      const dur = clampInt(step.duration_ms, 50, 5000, 260);
      if (step.direction) {
        const phys = st.physicalSize;
        if (!phys) throw new AdbProtocolError("Swipe direction requires known screen size — run phone_observe or phone_devices(info) first.", "NO_SCREEN_SIZE");
        const [w, h] = phys;
        const dirs = {
          left: [Math.round(w * 0.82), Math.round(h * 0.5), Math.round(w * 0.18), Math.round(h * 0.5)],
          right: [Math.round(w * 0.18), Math.round(h * 0.5), Math.round(w * 0.82), Math.round(h * 0.5)],
          up: [Math.round(w * 0.5), Math.round(h * 0.78), Math.round(w * 0.5), Math.round(h * 0.22)],
          down: [Math.round(w * 0.5), Math.round(h * 0.25), Math.round(w * 0.5), Math.round(h * 0.78)],
        };
        const d = dirs[String(step.direction).toLowerCase()];
        if (!d) throw new AdbProtocolError(`Invalid swipe direction: ${step.direction}`, "INVALID_ARGS");
        return { cmd: `input swipe ${d[0]} ${d[1]} ${d[2]} ${d[3]} ${dur}`, meta: { action: "swipe", direction: step.direction, coords: d, duration_ms: dur } };
      }
      const p1 = scaleCoord(step.x1, step.y1, coordSpace, st, explicitImgSize);
      const p2 = scaleCoord(step.x2, step.y2, coordSpace, st, explicitImgSize);
      return { cmd: `input swipe ${p1.x} ${p1.y} ${p2.x} ${p2.y} ${dur}`, meta: { action: "swipe", coords: [p1.x, p1.y, p2.x, p2.y], duration_ms: dur } };
    }
    if (a === "key") {
      const rawKey = String(step.key == null ? "" : step.key).trim().toUpperCase();
      if (rawKey === "SELECT_ALL" || rawKey === "KEYCODE_SELECT_ALL") return null;
      const kc = resolveKeycode(step.key);
      if (!kc) throw new AdbProtocolError(`Invalid keycode: ${step.key}`, "INVALID_ARGS");
      return { cmd: `input keyevent ${kc}`, meta: { action: "key", key: kc } };
    }
    if (a === "back") return { cmd: "input keyevent KEYCODE_BACK", meta: { action: "back" } };
    if (a === "home") return { cmd: "input keyevent KEYCODE_HOME", meta: { action: "home" } };
    if (a === "recents") return { cmd: "input keyevent KEYCODE_APP_SWITCH", meta: { action: "recents" } };
    if (a === "wake") return { cmd: "input keyevent KEYCODE_WAKEUP", meta: { action: "wake" } };
    if (a === "wait" || a === "sleep") {
      const ms = clampInt(step.ms != null ? step.ms : step.duration_ms, 0, 30000, 300);
      const sec = (ms / 1000).toFixed(3).replace(/\.?0+$/, "") || "0";
      return { cmd: ms > 0 ? `sleep ${sec}` : ":", meta: { action: "wait", ms } };
    }
    if (a === "type" && !hasNonAscii(step.text || "")) {
      const txt = String(step.text || "");
      return { cmd: txt ? `input text ${escapeAndroidInputTextAscii(txt)}` : ":", meta: { action: "type", length: txt.length, ascii: true } };
    }
    return null;
  }

  async function handlePhoneRun(args = {}) {
    const t0 = performance.now();
    let steps = [];
    if (Array.isArray(args.steps) && args.steps.length > 0) {
      for (const s of args.steps) {
        if (typeof s === "string") {
          const parsedSteps = parsePhoneDsl(s);
          if (parsedSteps.length === 0) {
            throw new AdbProtocolError("Each string entry in 'steps' must contain at least one DSL action.", "INVALID_ARGS");
          }
          steps.push(...parsedSteps);
        } else if (s && typeof s === "object" && !Array.isArray(s)) {
          const copy = Object.assign({}, s);
          if (typeof copy.action === "string") {
            copy.action = normalizeStepAction(copy.action);
          }
          steps.push(copy);
        } else {
          throw new AdbProtocolError("Each entry in 'steps' must be an action object or DSL command string.", "INVALID_ARGS");
        }
      }
    } else if (typeof args.script === "string" && args.script.trim()) {
      steps = parsePhoneDsl(args.script);
    } else {
      throw new AdbProtocolError("Provide either 'steps' (array) or 'script' (DSL string).", "INVALID_ARGS");
    }
    if (steps.length === 0 || steps.length > 64) {
      throw new AdbProtocolError(`Step count must be 1..64 (got ${steps.length}).`, "INVALID_ARGS");
    }

    const allReadOnly = steps.every((s) => ["observe", "wait", "sleep"].includes(String(s.action || "").toLowerCase()));
    const cfg = assertEnabledAndWritable(!allReadOnly);
    await ensureAdbServer();
    const serial = await resolveSerial(args.serial);
    const st = getDeviceState(serial);
    const coordSpace = cleanStr(args.coord_space || "physical", 16).toLowerCase();
    const explicitImgSize = Array.isArray(args.image_size) ? args.image_size : null;
    const stopOnError = args.stop_on_error !== false;
    const confirmDangerous = Boolean(args.confirm_dangerous);
    const timeoutMs = clampInt(args.timeout_ms, 500, HARD_MAX_SHELL_TIMEOUT_MS, cfg.shellTimeoutMs);

    // Pre-fetch physical size once if caller uses image/norm1000/directional swipe without prior observe
    const needsPhys = (coordSpace === "image" || coordSpace === "norm1000" || steps.some((s) => s.action === "swipe" && s.direction));
    if (needsPhys && !st.physicalSize) {
      const sz = await runShell(serial, "wm size 2>/dev/null", { timeoutMs: 3000, idempotent: true });
      const mOv = /Override size:\s*(\d+)x(\d+)/i.exec(sz.stdout);
      const mPh = /Physical size:\s*(\d+)x(\d+)/i.exec(sz.stdout);
      const m = mOv || mPh;
      if (m) st.physicalSize = [parseInt(m[1], 10), parseInt(m[2], 10)];
    }

    const results = [];
    let fusedBatches = 0;
    let inlineImage = null;
    let imageOwner = null;
    function clearBatchImage() {
      if (imageOwner && imageOwner.ocr_hint) {
        imageOwner.ocr_hint = "Earlier image omitted. Only the latest observation can include an image.";
      }
      imageOwner = null;
      inlineImage = null;
    }
    let failed = false;

    const MIUI_INJECT_HINT = "Android denied input injection (INJECT_EVENTS). On Xiaomi MIUI/HyperOS enable 'USB debugging (Security settings)' in Developer options and reconnect ADB.";
    const isInjectDenied = (out) => /INJECT_EVENTS|SecurityException/i.test(String(out || ""));

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const act = String(step.action || "").toLowerCase();

      // Fuse consecutive pure-shell input steps into 1 persistent shell round-trip!
      try {
        const firstFused = stepToFusableShell(step, coordSpace, st, explicitImgSize);
        if (firstFused) {
          const batch = [{ idx: i, ...firstFused }];
          while (i + 1 < steps.length) {
            let nxt;
            try {
              nxt = stepToFusableShell(steps[i + 1], coordSpace, st, explicitImgSize);
            } catch {
              break;
            }
            if (!nxt) break;
            i += 1;
            batch.push({ idx: i, ...nxt });
          }
          const joined = batch.map((b) => b.cmd).join(stopOnError ? " && " : "; ");
          const mutatesUi = batch.some((b) => UI_MUTATING_ACTIONS.has(b.meta.action));
          let r;
          try {
            r = await runShell(serial, joined, { timeoutMs });
          } finally {
            if (mutatesUi) invalidateUiSnapshot(serial);
          }
          const denied = isInjectDenied(r.stdout);
          const batchOk = r.ok && !denied;
          if (batch.length > 1) fusedBatches += 1;
          for (const b of batch) {
            results.push({ step: b.idx, ok: batchOk, ...b.meta, fused: batch.length > 1 ? batch.length : undefined });
          }
          if (!batchOk) {
            const last = results[results.length - 1];
            last.exitCode = r.exitCode;
            last.output = redactSecrets(r.stdout.trim()).slice(0, 300);
            if (denied) {
              last.error_code = "PERMISSION_DENIED";
              last.error = MIUI_INJECT_HINT;
            }
            if (stopOnError) { failed = true; break; }
          }
          continue;
        }

        if (act === "key") {
          const rawKey = String(step.key == null ? "" : step.key).trim().toUpperCase();
          if (rawKey !== "SELECT_ALL" && rawKey !== "KEYCODE_SELECT_ALL") {
            throw new AdbProtocolError(`Invalid keycode: ${step.key}`, "INVALID_ARGS");
          }
          const sdk = await ensureDeviceSdk(serial);
          if (sdk === null || sdk < 31) {
            throw new AdbProtocolError(
              `SELECT_ALL requires Android 12+ (API 31+) for 'input keycombination', detected API ${sdk === null ? "unknown" : sdk}. Use UI selection or long_press fallback instead.`,
              "UNSUPPORTED_ANDROID_API",
              { required_sdk: 31, detected_sdk: sdk }
            );
          }
          let r;
          try {
            r = await runShell(serial, "input keycombination 113 29", { timeoutMs });
          } finally {
            invalidateUiSnapshot(serial);
          }
          const denied = isInjectDenied(r.stdout);
          const ok = r.ok && !denied;
          const entry = { step: i, ok, action: "key", key: "SELECT_ALL", command: "input keycombination 113 29", sdk };
          if (denied) {
            entry.error_code = "PERMISSION_DENIED";
            entry.error = MIUI_INJECT_HINT;
            entry.output = redactSecrets(r.stdout.trim()).slice(0, 300);
          } else if (!ok) {
            entry.exitCode = r.exitCode;
            entry.output = redactSecrets(r.stdout.trim()).slice(0, 300);
          }
          results.push(entry);
          if (!ok && stopOnError) { failed = true; break; }
        } else if ((act === "tap" && step.ref) || act === "tap_text" || act === "tap_desc" || act === "tap_id") {
          const hit = await resolveUiStepCoord(serial, step);
          let r;
          try {
            r = await runShell(serial, `input tap ${hit.x} ${hit.y}`, { timeoutMs });
          } finally {
            invalidateUiSnapshot(serial);
          }
          const denied = isInjectDenied(r.stdout);
          const ok = r.ok && !denied;
          const entry = { step: i, ok, action: act, ref: hit.matched, label: redactSecrets(hit.label), x: hit.x, y: hit.y };
          if (denied) {
            entry.error_code = "PERMISSION_DENIED";
            entry.error = MIUI_INJECT_HINT;
            entry.output = redactSecrets(r.stdout.trim()).slice(0, 300);
          }
          results.push(entry);
          if (!ok && stopOnError) { failed = true; break; }
        } else if (act === "long_press" && step.ref) {
          const hit = await resolveUiStepCoord(serial, step);
          const dur = clampInt(step.duration_ms, 150, 10000, 650);
          let r;
          try {
            r = await runShell(serial, `input swipe ${hit.x} ${hit.y} ${hit.x} ${hit.y} ${dur}`, { timeoutMs });
          } finally {
            invalidateUiSnapshot(serial);
          }
          const denied = isInjectDenied(r.stdout);
          const ok = r.ok && !denied;
          const entry = { step: i, ok, action: act, ref: hit.matched, x: hit.x, y: hit.y, duration_ms: dur };
          if (denied) {
            entry.error_code = "PERMISSION_DENIED";
            entry.error = MIUI_INJECT_HINT;
            entry.output = redactSecrets(r.stdout.trim()).slice(0, 300);
          }
          results.push(entry);
          if (!ok && stopOnError) { failed = true; break; }
        } else if (act === "type") {
          // Non-ASCII / Cyrillic path! Android `input text` drops Unicode characters.
          const txt = String(step.text || "");
          const unicodeMode = cleanStr(step.unicode_mode || "auto", 20).toLowerCase();
          const b64 = Buffer.from(txt, "utf8").toString("base64");
          const stKb = getDeviceState(serial);
          let currentIme = null;
          let activeIsAdbKb = false;
          let pkgInstalled = false;
          if (stKb.adbKeyboardCache && (Date.now() - stKb.adbKeyboardCache.checkedAt) < 15000 && stKb.adbKeyboardCache.activeIsAdbKb) {
            currentIme = stKb.adbKeyboardCache.currentIme;
            activeIsAdbKb = stKb.adbKeyboardCache.activeIsAdbKb;
            pkgInstalled = stKb.adbKeyboardCache.pkgInstalled;
          } else {
            const imeCheck = await runShell(
              serial,
              "ime=$(settings get secure default_input_method 2>/dev/null); echo \"$ime\"; pm list packages com.android.adbkeyboard 2>/dev/null",
              { timeoutMs: 3000, idempotent: true }
            );
            const imeLines = imeCheck.stdout.split(/\r?\n/).map((l) => l.trim());
            currentIme = imeLines[0] || null;
            activeIsAdbKb = /adbkeyboard/i.test(currentIme || "");
            pkgInstalled = activeIsAdbKb || imeLines.slice(1).some((l) => /package:\s*com\.android\.adbkeyboard\b/i.test(l));
            stKb.adbKeyboardCache = { currentIme, activeIsAdbKb, pkgInstalled, checkedAt: Date.now() };
          }
          if (activeIsAdbKb && (unicodeMode === "auto" || unicodeMode === "adbkeyboard")) {
            const br = await runShell(serial, `am broadcast -a ADB_INPUT_B64 --es msg ${shellSingleQuote(b64)}`, { timeoutMs: 5000 });
            invalidateUiSnapshot(serial);
            results.push({ step: i, ok: br.ok, action: "type", unicode: true, method: "ADBKeyboard", length: txt.length });
            if (!br.ok && stopOnError) { failed = true; break; }
          } else if (pkgInstalled && !activeIsAdbKb && (unicodeMode === "auto" || unicodeMode === "adbkeyboard")) {
            results.push({
              step: i,
              ok: false,
              action: "type",
              unicode: true,
              error_code: "ADB_KEYBOARD_INACTIVE",
              error: "ADBKeyboard (`com.android.adbkeyboard`) is installed but not the active IME. Run `ime enable com.android.adbkeyboard/.AdbIME && ime set com.android.adbkeyboard/.AdbIME`, or use `clipboard_set` + `key PASTE`.",
              hint: "ime enable com.android.adbkeyboard/.AdbIME && ime set com.android.adbkeyboard/.AdbIME",
              adb_keyboard_installed: true,
              adb_keyboard_active: false,
              current_ime: currentIme,
            });
            if (stopOnError) { failed = true; break; }
          } else {
            results.push({
              step: i,
              ok: false,
              action: "type",
              unicode: true,
              error_code: "UNICODE_INPUT_UNSUPPORTED",
              error: "Android `input text` only supports ASCII (drops Cyrillic/Unicode). Install/enable ADBKeyboard (`com.android.adbkeyboard`), or use `clipboard_set` + `key PASTE` on Android 11+.",
              adb_keyboard_installed: pkgInstalled,
              adb_keyboard_active: activeIsAdbKb,
              current_ime: currentIme,
            });
            if (stopOnError) { failed = true; break; }
          }
        } else if (act === "clipboard_set") {
          const txt = String(step.text || "");
          const r = await runShell(serial, `cmd clipboard set text ${shellSingleQuote(txt)}`, { timeoutMs: 5000 });
          const ok = r.ok && !/unknown command|exception|error/i.test(r.stdout);
          results.push({
            step: i,
            ok,
            action: "clipboard_set",
            length: txt.length,
            note: ok ? undefined : `Clipboard command failed on this Android version/ROM: ${redactSecrets(r.stdout.trim()).slice(0, 180)}`,
          });
          if (!ok && stopOnError) { failed = true; break; }
        } else if (act === "open") {
          const pkg = cleanStr(step.package || "", 200);
          if (!isSafePackageName(pkg)) throw new AdbProtocolError(`Invalid Android package/component: ${pkg}`, "INVALID_ARGS");
          const isComponent = pkg.includes("/");
          const cmd = isComponent
            ? `am start -n ${shellSingleQuote(pkg)}`
            : `monkey -p ${shellSingleQuote(pkg)} -c android.intent.category.LAUNCHER 1`;
          let r;
          let category;
          try {
            r = await runShell(serial, cmd, { timeoutMs: 10000 });
            if (!isComponent && /No activities found to run/i.test(r.stdout)) {
              r = await runShell(
                serial,
                `monkey -p ${shellSingleQuote(pkg)} -c android.intent.category.LEANBACK_LAUNCHER 1`,
                { timeoutMs: 10000 }
              );
              category = "LEANBACK_LAUNCHER";
            }
          } finally {
            invalidateUiSnapshot(serial);
          }
          const ok = r.ok && !/Error:|No activities found to run/i.test(r.stdout);
          const entry = { step: i, ok, action: "open", package: pkg, output: redactSecrets(r.stdout.trim()).slice(0, 220) };
          if (category) entry.category = category;
          results.push(entry);
          if (!ok && stopOnError) { failed = true; break; }
        } else if (act === "stop") {
          const pkg = cleanStr(step.package || "", 200);
          if (!isSafePackageName(pkg) || pkg.includes("/")) throw new AdbProtocolError(`Invalid package name: ${pkg}`, "INVALID_ARGS");
          let r;
          try {
            r = await runShell(serial, `am force-stop ${shellSingleQuote(pkg)}`, { timeoutMs: 8000 });
          } finally {
            invalidateUiSnapshot(serial);
          }
          results.push({ step: i, ok: r.ok, action: "stop", package: pkg });
          if (!r.ok && stopOnError) { failed = true; break; }
        } else if (act === "deeplink") {
          const uri = String(step.uri || "").trim();
          const isExplicitComponentUri = uri.includes("/") && !uri.includes("://") && isSafePackageName(uri);
          if (!uri || (!isExplicitComponentUri && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(uri))) {
            throw new AdbProtocolError("Valid URI with scheme (e.g. https://... or happ://...) or explicit component (pkg/Activity) is required for deeplink.", "INVALID_ARGS");
          }
          const pkg = step.package ? cleanStr(step.package, 200) : "";
          if (pkg && !isSafePackageName(pkg)) throw new AdbProtocolError(`Invalid package: ${pkg}`, "INVALID_ARGS");
          const amCmd = isExplicitComponentUri
            ? `am start -n ${shellSingleQuote(uri)}`
            : `am start -a android.intent.action.VIEW${pkg ? ` ${pkg.includes("/") && !pkg.includes("://") ? "-n" : "-p"} ${shellSingleQuote(pkg)}` : ""} -d ${shellSingleQuote(uri)}`;
          let r;
          try {
            r = await runShell(serial, amCmd, { timeoutMs: 10000 });
          } finally {
            invalidateUiSnapshot(serial);
          }
          const rawOut = String(r.stdout || "");
          const deliveredToRunning = /Warning:\s*Activity not started,\s*(?:its current task has been brought to the front|intent has been delivered)/i.test(rawOut);
          const intentUnresolved =
            /unable to resolve Intent|Error:\s*Activity not started|Activity class \{[^}]+\} does not exist|(?:^|\r?\n)\s*Error:/i.test(rawOut) ||
            (!deliveredToRunning && /Activity not started/i.test(rawOut));
          const ok = r.ok && !intentUnresolved;
          results.push({
            step: i,
            ok,
            action: "deeplink",
            error_code: intentUnresolved ? "INTENT_UNRESOLVED" : (!r.ok ? "SHELL_ERROR" : undefined),
            delivered_to_running: (ok && deliveredToRunning) ? true : undefined,
            uri: redactSecrets(uri).slice(0, 200),
            package: pkg || undefined,
            output: redactSecrets(rawOut.trim()).slice(0, 240),
          });
          if (!ok && stopOnError) { failed = true; break; }
        } else if (act === "shell") {
          const cmd = String(step.command || "");
          if (!cmd.trim()) throw new AdbProtocolError("Empty shell command. Set steps[].command for action='shell'.", "INVALID_ARGS");
          if (cfg.blockDangerous && !confirmDangerous) {
            const chk = checkDangerousCommand(cmd);
            if (chk.dangerous) {
              throw new AdbProtocolError(
                `Dangerous Android shell command blocked (${chk.reason}). Pause this change, including equivalent actions. Ask the user before setting confirm_dangerous: true.`,
                "CONFIRM_DANGEROUS_REQUIRED"
              );
            }
          }
          const r = await runShell(serial, cmd, {
            timeoutMs: clampInt(step.timeout_ms, 200, HARD_MAX_SHELL_TIMEOUT_MS, timeoutMs),
            maxBytes: clampInt(step.max_output_bytes, 512, HARD_MAX_OUTPUT_BYTES, DEFAULT_MAX_OUTPUT_BYTES),
          });
          invalidateUiSnapshot(serial);
          results.push({
            step: i,
            ok: r.ok,
            action: "shell",
            exitCode: r.exitCode,
            stdout: redactSecrets(r.stdout),
            truncated: r.truncated || undefined,
            durationMs: r.durationMs,
            transport: r.transport,
          });
          if (!r.ok && stopOnError) { failed = true; break; }
        } else if (act === "observe") {
          clearBatchImage();
          const obs = await handlePhoneObserve({
            serial,
            mode: step.mode || "auto",
            inline: args.inline !== false,
            max_dim: args.max_dim,
            quality: args.quality,
            only_if_changed: step.only_if_changed,
            uia_timeout_ms: step.uia_timeout_ms ?? args.uia_timeout_ms,
          }, serial);
          if (obs && obs._mcpContent) {
            inlineImage = obs._mcpContent[1];
            imageOwner = obs._data;
            results.push({ step: i, ok: true, action: "observe", observe: obs._data });
          } else {
            results.push({ step: i, ok: true, action: "observe", observe: obs });
          }
        } else {
          const message = act ? `Unsupported phone_run action: '${act}'`
            : 'Missing steps[].action. Example: {"action":"observe","mode":"auto"}. Shell steps use action and command.';
          throw new AdbProtocolError(message, "INVALID_ARGS");
        }
      } catch (err) {
        results.push({
          step: i,
          ok: false,
          action: act,
          error_code: err.code || "STEP_ERROR",
          error: redactSecrets(err.message),
          detail: err.detail !== undefined ? redactDeep(err.detail) : undefined,
        });
        if (stopOnError) { failed = true; break; }
      }
    }

    let postObserveData = null;
    let postObserveError = null;
    const rawPostObserve = args.post_observe;
    const skipPostObserve =
      rawPostObserve === undefined ||
      rawPostObserve === null ||
      rawPostObserve === false ||
      (typeof rawPostObserve === "string" && (rawPostObserve.trim() === "" || rawPostObserve.trim().toLowerCase() === "false"));
    if (!skipPostObserve) {
      // A stale pre-action screenshot must never accompany a later UI-only result.
      clearBatchImage();
      try {
        let postMode;
        if (rawPostObserve === true) {
          postMode = "auto";
        } else if (typeof rawPostObserve === "string") {
          const normPost = rawPostObserve.trim().toLowerCase();
          postMode = normPost === "true" ? "auto" : normPost;
        } else {
          throw new AdbProtocolError('Invalid post_observe value. Use boolean or "auto" | "ui" | "screen" | "both".', "INVALID_ARGS");
        }
        const postWait = clampInt(args.post_wait_ms, 0, 10000, 250);
        if (postWait > 0) await new Promise((r) => setTimeout(r, postWait));
        const obs = await handlePhoneObserve({
          serial,
          mode: postMode,
          inline: args.inline !== false,
          max_dim: args.max_dim,
          quality: args.quality,
          only_if_changed: args.only_if_changed,
          uia_timeout_ms: args.uia_timeout_ms,
          save_path: args.save_path,
        }, serial);
        if (obs && obs._mcpContent) {
          inlineImage = obs._mcpContent[1];
          postObserveData = obs._data;
        } else {
          postObserveData = obs;
        }
      } catch (err) {
        postObserveError = {
          error: (err && err.code) || "POST_OBSERVE_ERROR",
          message: redactSecrets(err && err.message ? err.message : String(err)),
        };
      }
    }

    // Keep verification visible even if a host truncates long action results.
    // Preserve the existing separation of action status and observation status.
    const noView = postObserveData && !postObserveData.node_count && !inlineImage &&
      !(postObserveData.screen && postObserveData.screen.saved_path);
    const payload = {
      ok: !failed && results.every((r) => r.ok !== false),
      serial,
      post_observe_ok: skipPostObserve ? undefined : !postObserveError,
      post_observe_error: postObserveError || undefined,
      verification_hint: postObserveError
        ? "Observation failed. Actions may already have run. Check the requested result separately before repeating an action."
        : noView ? "No fresh UI nodes or image delivered. Check the outcome separately if needed." : undefined,
      coord_space: coordSpace,
      steps_requested: steps.length,
      steps_completed: results.length,
      fused_batches: fusedBatches || undefined,
      results,
      post_observe: postObserveData || undefined,
      elapsedMs: +(performance.now() - t0).toFixed(2),
    };

    if (inlineImage) {
      return { _mcpContent: [{ type: "text", text: JSON.stringify(payload) }, inlineImage], _data: payload };
    }
    return payload;
  }

  async function handlePhoneFile(args = {}) {
    const action = cleanStr(args.action || "stat", 16).toLowerCase();
    const isMutating = action === "push" || action === "rm" || (action === "pull" && Boolean(args.local_path));
    const cfg = assertEnabledAndWritable(isMutating);
    await ensureAdbServer();
    const t0 = performance.now();
    const serial = await resolveSerial(args.serial);
    const rawRemotePath = String(args.remote_path == null ? "" : args.remote_path);
    if (/[\x00\r\n]/.test(rawRemotePath)) {
      throw new AdbProtocolError("'remote_path' must not contain NUL or newline characters.", "INVALID_ARGS");
    }
    const remoteTrim = rawRemotePath.trim();
    if (!remoteTrim || !remoteTrim.startsWith("/")) {
      throw new AdbProtocolError("Absolute 'remote_path' starting with '/' is required.", "INVALID_ARGS");
    }
    const norm = path.posix.normalize(remoteTrim).replace(/^\/+/, "/");
    const remotePath = norm.length > 1 && norm.endsWith("/") ? norm.slice(0, -1) : norm;
    if (Buffer.byteLength(remotePath, "utf8") > 1024) {
      throw new AdbProtocolError("ADB 'remote_path' exceeds 1024-byte protocol limit.", "INVALID_ARGS");
    }

    const fileTimeoutMs = (def) => (args.timeout_ms != null ? clampInt(args.timeout_ms, 1000, 120000, def) : def);

    if (action === "stat") {
      const info = await client.syncStat(serial, remotePath, fileTimeoutMs(10000));
      return { ok: true, action, serial, transport: "sync", ...info, elapsedMs: +(performance.now() - t0).toFixed(2) };
    }

    if (action === "ls" || action === "list") {
      const res = await client.syncList(serial, remotePath, { timeoutMs: fileTimeoutMs(10000), maxEntries: args.max_entries });
      return { ok: true, action: "ls", serial, transport: "sync", ...res, elapsedMs: +(performance.now() - t0).toFixed(2) };
    }

    if (action === "pull") {
      const localPath = args.local_path ? path.resolve(String(args.local_path)) : null;
      if (localPath) client._assertNotSymlinkTarget(localPath);
      const maxBytes = localPath ? (args.max_bytes || DEFAULT_FILE_MAX_BYTES) : Math.min(args.max_bytes || 256 * 1024, 2 * 1024 * 1024);
      const r = await client.syncPull(serial, remotePath, { localPath, maxBytes, timeoutMs: fileTimeoutMs(30000) });
      const out = {
        ok: true,
        action,
        serial,
        transport: "sync",
        remote_path: remotePath,
        local_path: localPath || undefined,
        bytes: r.bytes,
        sha256: r.sha256,
        elapsedMs: +(performance.now() - t0).toFixed(2),
      };
      if (!localPath && r.buffer) {
        if (args.encoding === "utf8") out.content_utf8 = r.buffer.toString("utf8");
        else out.content_base64 = r.buffer.toString("base64");
      }
      return out;
    }

    if (action === "push") {
      let modeVal = 0o644;
      if (args.mode !== undefined && args.mode !== null) {
        if (typeof args.mode !== "string" || !/^[0-7]{3,4}$/.test(args.mode)) {
          return {
            ok: false,
            error: "INVALID_ARGS",
            error_code: "INVALID_ARGS",
            message: 'Invalid file mode: pass an octal string of 3-4 digits such as "0644" or "0755".',
          };
        }
        modeVal = parseInt(args.mode, 8);
      }
      let source;
      if (args.local_path) {
        source = path.resolve(String(args.local_path));
      } else if (typeof args.content_utf8 === "string") {
        source = Buffer.from(args.content_utf8, "utf8");
      } else if (typeof args.content_base64 === "string") {
        source = Buffer.from(args.content_base64, "base64");
      } else {
        throw new AdbProtocolError("Provide 'local_path', 'content_utf8', or 'content_base64' for push.", "INVALID_ARGS");
      }
      const r = await client.syncPush(serial, remotePath, source, {
        mode: modeVal,
        maxBytes: args.max_bytes || DEFAULT_FILE_MAX_BYTES,
        timeoutMs: fileTimeoutMs(30000),
      });
      return {
        ok: true,
        action,
        serial,
        transport: "sync",
        remote_path: remotePath,
        local_path: typeof source === "string" ? source : undefined,
        ...r,
        elapsedMs: +(performance.now() - t0).toFixed(2),
      };
    }

    if (action === "rm") {
      const protectedRe = /^\/(?:|system|vendor|product|system_ext|odm|apex|data|sdcard|storage|storage\/emulated(?:\/\d+)?|proc|sys|dev|etc|mnt)$/;
      if (protectedRe.test(remotePath) || remotePath === "/data/local/tmp") {
        throw new AdbProtocolError(
          `Refusing to remove unconditionally protected path '${remotePath}'.`,
          "PROTECTED_PATH_BLOCKED"
        );
      }
      const isUnderTmp = remotePath.startsWith("/data/local/tmp/") && remotePath.length > "/data/local/tmp/".length;
      if (args.recursive && cfg.blockDangerous && !args.confirm_dangerous && !isUnderTmp) {
        throw new AdbProtocolError(
          `Refusing to remove recursive path '${remotePath}' without confirm_dangerous: true.`,
          "CONFIRM_DANGEROUS_REQUIRED"
        );
      }
      const flag = args.recursive ? "-rf" : "-f";
      const r = await runShell(serial, `rm ${flag} ${shellSingleQuote(remotePath)}`, { timeoutMs: fileTimeoutMs(10000) });
      return { ok: r.ok, action, serial, remote_path: remotePath, exitCode: r.exitCode, output: redactSecrets(r.stdout.trim()) || undefined, elapsedMs: +(performance.now() - t0).toFixed(2) };
    }

    throw new AdbProtocolError(`Unknown phone_file action: '${action}'`, "INVALID_ARGS");
  }

  async function executeTool(name, args) {
    if (name !== "phone_devices" && name !== "phone_observe" && name !== "phone_run" && name !== "phone_file") {
      throw new AdbProtocolError(`Unknown tool: ${name}`, "UNKNOWN_TOOL");
    }
    assertEnabledAndWritable(false);
    switch (name) {
      case "phone_devices": return await handlePhoneDevices(args || {});
      case "phone_observe": return await handlePhoneObserve(args || {});
      case "phone_run": return await handlePhoneRun(args || {});
      case "phone_file": return await handlePhoneFile(args || {});
    }
  }

  function destroy() {
    destroyed = true;
    releaseRuntimeResources();
    if (!cachedCfg.keepDaemonAlive && daemonStartedByUs) {
      daemonStartedByUs = false;
      return client.hostQuery("host:kill", { timeoutMs: 400, expectPayload: false }).catch(() => {});
    }
    return undefined;
  }

  return {
    client,
    envAdb,
    pools,
    deviceState,
    downscaler,
    loadConfig,
    getBinaries,
    ensureAdbServer,
    resolveSerial,
    runShell,
    executeTool,
    destroy,
  };
}

// =============================================================================
// MCP Tool Schemas
// =============================================================================

function getToolsSchema() {
  return [
    {
      name: "phone_devices",
      description: "Manage Android phones, TV and emulators over ADB. Use list for targets, info with detail=brief for window focus, full for device status. Also supports Wi-Fi pairing and connections, mDNS, warmup and adb_binaries.",
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["list", "info", "connect", "disconnect", "pair", "tcpip", "warmup", "mdns", "adb_binaries"], default: "list" },
          detail: { type: "string", enum: ["brief", "full"], default: "full", description: "For info, brief checks only the focused activity. Full includes device and connection details." },
          serial: { type: "string", description: "ADB device serial. For warmup omit to warm all online devices, or pass one serial." },
          address: { type: "string", description: "Host:port for Wi-Fi ADB connect/disconnect/pair (e.g. '192.168.1.50:5555')." },
          code: { type: "string", description: "6-digit pairing code for Wireless Debugging pair action." },
          port: { type: "integer", description: "TCP port for tcpip action (default 5555)." },
          refresh: { type: "boolean", description: "Force re-scan of adb binaries." },
        },
        additionalProperties: false,
      },
      annotations: { title: "Manage Android ADB Devices", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "phone_observe",
      description: "Observe Android UI. auto tries nodes then a screenshot if unavailable. ui returns nodes. screen requests an image. both runs both and may return nodes with a partial screen_error. Inspect uia_status, node_count and image availability.",
      inputSchema: {
        type: "object",
        properties: {
          serial: { type: "string", description: "Target ADB device serial (optional if 1 online device)." },
          mode: { type: "string", enum: ["auto", "ui", "screen", "both"], default: "auto" },
          format: { type: "string", enum: ["compact", "json", "both"], default: "compact" },
          uia_timeout_ms: { type: "integer", default: 2500, description: "Fast timeout (ms) for uiautomator dump (500..20000)." },
          max_nodes: { type: "integer", default: 80, description: "Max deduplicated UI nodes to return (1..300)." },
          include_all_nodes: { type: "boolean", default: false },
          filter: { type: "string", description: "Case-insensitive substring filter over text/content-desc/resource-id." },
          max_dim: { type: "integer", default: 1200, description: "Max width/height for downscaled JPEG screenshot (240..4096)." },
          quality: { type: "integer", default: 75, description: "JPEG quality (30..95)." },
          only_if_changed: { type: "boolean", default: false, description: "Skip JPEG encode/return if 64-bit dHash Hamming distance <= hamming_threshold." },
          since_hash: { type: "string", description: "Optional 16-hex dHash64 to compare against (defaults to last observed frame)." },
          hamming_threshold: { type: "integer", default: 2 },
          inline: { type: "boolean", default: true, description: "Return inline MCP image content block." },
          save_path: { type: "string", description: "Optional local file path to save the screenshot." },
        },
        additionalProperties: false,
      },
      annotations: { title: "Observe Android UI & Screen", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    {
      name: "phone_run",
      description: "Execute batched Android actions in 1 call via `steps` array or compact `script` DSL (e.g. 'tap @e3; wait 300; type \"hello\"; key ENTER'). Fuses consecutive input commands into 1 persistent shell round-trip. Supports coord_space ('physical'|'image'|'norm1000') auto-scaling, deeplinks, shell, and post_observe.",
      inputSchema: {
        type: "object",
        properties: {
          serial: { type: "string" },
          script: { type: "string", description: "Semicolon/newline-separated DSL: tap, long_press, tap_text, tap_desc, tap_id, swipe, type, key, back, home, recents, wake, wait, open, stop, deeplink, clipboard_set, shell, observe." },
          steps: {
            type: "array",
            description: 'Each object uses action, e.g. {"action":"observe","mode":"auto"} or {"action":"shell","command":"date"}. Use steps for shell commands with semicolons.',
            items: {
              type: "object",
              properties: {
                action: { type: "string", description: "Action name, e.g. observe, key, open, wait, shell." },
                command: { type: "string", description: "Command for action=shell." },
              },
              additionalProperties: true,
            },
          },
          coord_space: { type: "string", enum: ["physical", "image", "norm1000"], default: "physical" },
          image_size: { type: "array", items: { type: "integer" }, minItems: 2, maxItems: 2, description: "Optional explicit [w, h] when coord_space='image'." },
          stop_on_error: { type: "boolean", default: true },
          post_observe: { description: "Check the result after actions. ok covers actions, post_observe_ok covers observation. Inspect returned nodes or image for the actual outcome.", oneOf: [{ type: "boolean" }, { type: "string", enum: ["auto", "ui", "screen", "both"] }] },
          post_wait_ms: { type: "integer", default: 250 },
          inline: { type: "boolean", default: true },
          max_dim: { type: "integer", default: 1200 },
          quality: { type: "integer", default: 75 },
          only_if_changed: { type: "boolean", default: false },
          uia_timeout_ms: { type: "integer", default: 2500 },
          save_path: { type: "string" },
          timeout_ms: { type: "integer", default: 30000 },
          confirm_dangerous: { type: "boolean", default: false },
        },
        additionalProperties: false,
      },
      annotations: { title: "Run Android UI & Shell Actions", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    {
      name: "phone_file",
      description: "Transfer and inspect files on an Android device over native ADB `sync:` TCP protocol (zero `adb.exe` spawn). Supports pull, push, stat, ls, and rm.",
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["stat", "ls", "pull", "push", "rm"], default: "stat" },
          serial: { type: "string" },
          remote_path: { type: "string", description: "Absolute path on Android device (e.g. '/data/local/tmp/file.txt')." },
          local_path: { type: "string", description: "Local host file path for push/pull." },
          content_utf8: { type: "string", description: "Inline UTF-8 text to push (no temp file needed)." },
          content_base64: { type: "string", description: "Inline base64 bytes to push." },
          encoding: { type: "string", enum: ["base64", "utf8"], default: "base64", description: "Encoding when pulling inline without local_path." },
          mode: { type: "string", pattern: "^[0-7]{3,4}$", description: "Octal POSIX file mode string for push (e.g. \"0644\", \"0755\"; default \"0644\")." },
          max_bytes: { type: "integer" },
          max_entries: { type: "integer", default: 200 },
          recursive: { type: "boolean", default: false },
          confirm_dangerous: { type: "boolean", default: false },
          timeout_ms: { type: "integer" },
        },
        required: ["remote_path"],
        additionalProperties: false,
      },
      annotations: { title: "Transfer & Manage Android Files", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
  ];
}

// =============================================================================
// Stdio JSON-RPC 2.0 MCP Server (NDJSON + Content-Length auto-detect)
// =============================================================================

function startStdioMcpServer(engineOpts = {}) {
  const engine = createPhoneEngine(engineOpts);
  const tools = getToolsSchema();
  let inFlight = 0;
  let stdinEnded = false;
  let exiting = false;

  function shutdownAndExit(code = 0) {
    if (exiting) return;
    exiting = true;
    const forceTimer = setTimeout(() => process.exit(code), 600);
    if (forceTimer.unref) forceTimer.unref();
    let pending;
    try {
      pending = engine.destroy();
    } catch {
      clearTimeout(forceTimer);
      process.exit(code);
      return;
    }
    Promise.resolve(pending).catch(() => {}).finally(() => {
      clearTimeout(forceTimer);
      process.exit(code);
    });
  }

  let stdoutClosed = false;
  const isPipeCloseErr = (err) => Boolean(err && (err.code === "EPIPE" || err.code === "EOF" || err.code === "ERR_STREAM_DESTROYED"));
  if (process.stdout && typeof process.stdout.on === "function") {
    process.stdout.on("error", (err) => {
      stdoutClosed = true;
      if (isPipeCloseErr(err)) shutdownAndExit(0);
    });
    process.stdout.on("close", () => {
      stdoutClosed = true;
      shutdownAndExit(0);
    });
  }
  if (process.stdin && typeof process.stdin.on === "function") {
    process.stdin.on("error", (err) => {
      stdinEnded = true;
      if (isPipeCloseErr(err)) shutdownAndExit(0);
    });
    process.stdin.on("close", () => {
      stdinEnded = true;
      maybeExit();
    });
  }

  function maybeExit() {
    if (stdoutClosed) {
      shutdownAndExit(0);
      return;
    }
    if (stdinEnded && inFlight === 0) {
      if (stdoutClosed) shutdownAndExit(0);
      else process.stdout.write("", () => shutdownAndExit(0));
    }
  }

  function writeResponse(obj, useContentLengthFraming) {
    if (stdoutClosed) return;
    const json = JSON.stringify(obj);
    try {
      if (useContentLengthFraming) {
        const len = Buffer.byteLength(json, "utf8");
        process.stdout.write(`Content-Length: ${len}\r\n\r\n${json}`, "utf8");
      } else {
        process.stdout.write(json + "\n", "utf8");
      }
    } catch (err) {
      stdoutClosed = true;
      if (isPipeCloseErr(err)) shutdownAndExit(0);
    }
  }

  function processPayload(rawText, writeMsg) {
    const text = String(rawText || "").trim();
    if (!text) return;
    let req;
    try {
      req = JSON.parse(text);
    } catch {
      writeMsg({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      return;
    }
    if (!req || typeof req !== "object" || Array.isArray(req)) {
      writeMsg({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } });
      return;
    }

    const hasId = Object.prototype.hasOwnProperty.call(req, "id") && req.id !== undefined;
    const method = req.method;

    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      return;
    }
    if (method === "initialize") {
      if (hasId) {
        const SUPPORTED_MCP_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];
        const reqProto = req.params && typeof req.params.protocolVersion === "string" ? req.params.protocolVersion.trim() : "";
        const protocolVersion = SUPPORTED_MCP_VERSIONS.includes(reqProto) ? reqProto : "2025-06-18";
        writeMsg({
          jsonrpc: "2.0",
          id: req.id,
          result: {
            protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
            instructions: "Persistent Android ADB smartsocket. Choose phone_observe, a direct app action or a short phone_run batch as appropriate. For UI tasks, check the requested outcome. If post_observe fails, check state before repeating an action. Use coord_space='image' for downscaled image coordinates.",
          },
        });
      }
      return;
    }
    if (method === "ping") {
      if (hasId) writeMsg({ jsonrpc: "2.0", id: req.id, result: {} });
      return;
    }
    if (method === "tools/list") {
      if (hasId) writeMsg({ jsonrpc: "2.0", id: req.id, result: { tools } });
      return;
    }
    if (method === "tools/call") {
      if (!hasId) return;
      const tName = req.params && req.params.name;
      const tArgs = (req.params && req.params.arguments) || {};
      inFlight += 1;
      engine.executeTool(tName, tArgs).then((res) => {
        if (res && Array.isArray(res._mcpContent)) {
          const isErr = Boolean(res._data && res._data.ok === false);
          writeMsg({ jsonrpc: "2.0", id: req.id, result: { content: res._mcpContent, isError: isErr } });
        } else {
          const isErr = Boolean(res && res.ok === false);
          writeMsg({ jsonrpc: "2.0", id: req.id, result: { content: [{ type: "text", text: JSON.stringify(res) }], isError: isErr } });
        }
      }).catch((err) => {
        const errObj = {
          ok: false,
          error_code: (err && err.code) || "TOOL_ERROR",
          error: redactSecrets(err && err.message ? err.message : String(err)),
          detail: (err && err.detail !== undefined) ? redactDeep(err.detail) : undefined,
        };
        writeMsg({ jsonrpc: "2.0", id: req.id, result: { content: [{ type: "text", text: JSON.stringify(errObj) }], isError: true } });
      }).finally(() => {
        inFlight -= 1;
        maybeExit();
      });
      return;
    }
    if (hasId) {
      writeMsg({ jsonrpc: "2.0", id: req.id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  }

  require("../scripts/mcp-stdio.js").attachStdio(processPayload, writeResponse, () => {
    stdinEnded = true;
    maybeExit();
  });

  const cleanSig = () => shutdownAndExit(0);
  process.on("SIGINT", cleanSig);
  process.on("SIGTERM", cleanSig);
  process.on("SIGHUP", cleanSig);
  process.on("SIGBREAK", cleanSig);
  process.on("exit", () => { try { engine.downscaler.destroy(); } catch {} });
}

async function runDirectCli(argv, defaults = {}) {
  const cmd = String(argv[0] || "status").trim().toLowerCase();
  const hostIdx = argv.indexOf("--adb-host");
  const adbHost = (hostIdx >= 0 && argv[hostIdx + 1] && !argv[hostIdx + 1].startsWith("-") ? argv[hostIdx + 1].trim() : undefined) || defaults.adbHost;
  const portIdx = argv.indexOf("--adb-port");
  const parsedPort = portIdx >= 0 && argv[portIdx + 1] ? parseInt(argv[portIdx + 1], 10) : undefined;
  const adbPort = Number.isFinite(parsedPort) ? parsedPort : defaults.adbPort;
  const noAuto = argv.includes("--no-autostart") || Boolean(defaults.noAutoStart);
  const engine = createPhoneEngine({ allowWhenDisabled: true, adbHost, adbPort, autoStartDaemon: !noAuto });
  try {
    if (cmd === "status" || cmd === "binaries") {
      const cfg = engine.loadConfig();
      const bins = engine.getBinaries(true);
      let serverStatus = { running: false };
      if (!isLoopbackHost(engine.client.host) && !cfg.allowRemoteAdbHost) {
        serverStatus = { running: false, blocked: true, error_code: "REMOTE_ADB_HOST_BLOCKED" };
      } else {
        try {
          const v = await engine.client.getVersion(300);
          serverStatus = { running: true, protocolVersion: v.version, protocolHex: v.hex };
        } catch {}
      }
      process.stdout.write(JSON.stringify({
        ok: bins.length > 0 || serverStatus.running,
        server: SERVER_NAME,
        version: SERVER_VERSION,
        adbHost: engine.client.host,
        adbPort: engine.client.port,
        adbServer: serverStatus,
        selectedAdb: bins[0] || null,
        binariesCount: bins.length,
        binaries: cmd === "binaries" ? bins : undefined,
      }) + "\n");
      return;
    }
    if (cmd === "devices" || cmd === "list") {
      const res = await engine.executeTool("phone_devices", { action: "list" });
      process.stdout.write(JSON.stringify(res) + "\n");
      return;
    }
    if (cmd === "info") {
      const res = await engine.executeTool("phone_devices", { action: "info", serial: argv[1] && !argv[1].startsWith("-") ? argv[1] : undefined });
      process.stdout.write(JSON.stringify(res) + "\n");
      return;
    }
    process.stdout.write(JSON.stringify({ ok: false, error: "UNKNOWN_DIRECT_CMD", cmd }) + "\n");
    process.exitCode = 1;
  } finally {
    await engine.destroy();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const hostFlag = args.indexOf("--adb-host");
  const adbHost = hostFlag >= 0 && args[hostFlag + 1] && !args[hostFlag + 1].startsWith("-") ? args[hostFlag + 1].trim() : undefined;
  const portFlag = args.indexOf("--adb-port");
  const parsedPort = portFlag >= 0 && args[portFlag + 1] ? parseInt(args[portFlag + 1], 10) : undefined;
  const adbPort = Number.isFinite(parsedPort) ? parsedPort : undefined;
  const noAutoStart = args.includes("--no-autostart");
  const directIdx = args.indexOf("--direct");
  if (directIdx >= 0) {
    runDirectCli(args.slice(directIdx + 1), { adbHost, adbPort, noAutoStart }).catch((err) => {
      process.stdout.write(JSON.stringify({ ok: false, error_code: err.code || "CLI_ERROR", error: redactSecrets(err.message || "CLI_ERROR") }) + "\n");
      process.exit(1);
    });
  } else {
    startStdioMcpServer({
      adbHost,
      adbPort,
      autoStartDaemon: !noAutoStart,
    });
  }
}

module.exports = {
  SERVER_NAME,
  SERVER_VERSION,
  DEFAULT_PHONE_CONFIG,
  KEYCODE_ALIASES,
  AdbProtocolError,
  SocketReader,
  AdbSmartClient,
  PersistentAdbShellWorker,
  ImageDownscaler,
  encodeAdbPacket,
  parseAdbVersionOutput,
  compareVersionTuples,
  classifyAdbSource,
  discoverAdbBinaries,
  isLoopbackHost,
  parseAdbServerEnv,
  findHostExecutable,
  parseDevicesLong,
  parseUiAutomatorXml,
  formatNodesCompact,
  classifyUiaFailure,
  hammingDistanceHex64,
  readPngDimensions,
  extractValidPngBuffer,
  computePngDHashPureJs,
  parsePhoneDsl,
  tokenizeDslLine,
  escapeAndroidInputTextAscii,
  hasNonAscii,
  resolveKeycode,
  scaleCoord,
  findMatchingUiNode,
  redactSecrets,
  checkDangerousCommand,
  truncateSmart,
  shellSingleQuote,
  isSafeAdbSerial,
  isSafeHostPort,
  isSafePackageName,
  isSafeKeycode,
  sanitizePhoneConfig,
  getToolsSchema,
  createPhoneEngine,
  startStdioMcpServer,
};
