#!/usr/bin/env node
"use strict";

// Prevent Electron's virtual ASAR fs wrapper from intercepting paths when run via ELECTRON_RUN_AS_NODE=1
process.noAsar = true;

/**
 * Rudex SSH Fleet Engine v1.0 — Zero-Dependency Cross-Platform Multi-VPS MCP Server
 * (Windows · macOS · Linux)
 *
 * Uses native OpenSSH (`ssh`) — zero npm deps, inherits `~/.ssh/config`, `Include`,
 * `ProxyJump`, `IdentityFile`, hardware keys, `ssh-agent`, and `known_hosts`.
 * Managed Rudex Ed25519 / imported keys are stored locally under `~/.ssh/rudex/` (0600 / user-only ACL);
 * passwords are never saved to disk (onboarding uses ephemeral one-time `SSH_ASKPASS` bootstrap).
 *
 * Performance:
 *   - Persistent keep-alive `ssh -T` worker pool per host (sub-25ms exec even on Windows!)
 *   - On macOS/Linux, also uses OpenSSH ControlMaster multiplexing with short 0700 socket path
 *   - Automatic graceful fallback to one-shot `ssh` for non-POSIX remotes (e.g. Windows SSH)
 *   - True concurrent execution across multiple VPS hosts (`hosts: ["ru", "fi", "de"]` / `"all"`)
 *   - Live mtime-based reload of `rudex_ssh_config.json` (attach/detach/RO changes take effect immediately)
 *
 * Exposes 4 lazy MCP tools (`ServerName: "rudex_ssh"`):
 *   - ssh_hosts
 *   - ssh_exec
 *   - ssh_file
 *   - ssh_transfer
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const cp = require("child_process");
const crypto = require("crypto");
const zlib = require("zlib");
const { StringDecoder } = require("string_decoder");

const SERVER_NAME = "rudex-ssh";
const SERVER_VERSION = "1.1.0";
const DEFAULT_MAX_OUTPUT_BYTES = 8500;
const HARD_MAX_OUTPUT_BYTES = 512 * 1024;
const DEFAULT_READ_LINES = 400;
const HARD_MAX_READ_LINES = 2000;
const DEFAULT_READ_BYTES = 64 * 1024;
const HARD_MAX_READ_BYTES = 512 * 1024;
const POOL_WRITE_MAX_BYTES = 512 * 1024;
const POOL_TRANSFER_MAX_BYTES = 256 * 1024;
const POOL_GZIP_WRITE_MIN_BYTES = 4096;
const POOL_GZIP_READ_MIN_BYTES = 8192;
const AUTO_COMPRESS_MIN_BYTES = 16 * 1024;
const MAX_BATCH_ITEMS = 32;
const DEFAULT_TRANSFER_MAX_BYTES = 50 * 1024 * 1024;
const HARD_TRANSFER_MAX_BYTES = 250 * 1024 * 1024;
const DEFAULT_COMMAND_TIMEOUT_MS = 30000;
const HARD_MAX_COMMAND_TIMEOUT_MS = 300000;
const DEFAULT_CONNECT_TIMEOUT_SEC = 8;
const MAX_WORKERS_PER_HOST = 2;
const DEFAULT_POOL_WAIT_GRACE_MS = 600;
const DEFAULT_POOL_OVERFLOW_WAIT_MS = 1200;
const MAX_AUTO_WARMUP_HOSTS = 4;
const WORKER_IDLE_TTL_MS = 10 * 60 * 1000;
const MAX_HISTORY_ENTRIES = 50;
const MAX_HOSTS = 32;

const INCOMPRESSIBLE_EXT_RE = /\.(?:gz|tgz|bz2|tbz2|xz|txz|zst|lz4|zip|7z|rar|br|jpg|jpeg|png|webp|gif|avif|heic|mp4|mkv|webm|mov|avi|mp3|ogg|opus|flac|aac|m4a|woff2|whl|jar|war|apk|ipa|pdf|deb|rpm|dmg|iso|sqlite|db)$/i;

function shouldAutoCompressPath(filePath, sizeBytes) {
  if (sizeBytes != null && sizeBytes < AUTO_COMPRESS_MIN_BYTES) return false;
  return !INCOMPRESSIBLE_EXT_RE.test(String(filePath || "").trim());
}

function canUseQuotedFastPath(script) {
  const s = String(script == null ? "" : script);
  if (s.length > 4096) return false;
  if (/[\x00-\x08\x0b-\x1f\x7f]/.test(s)) return false;
  if (s.includes("__RUDEX_")) return false;
  return true;
}

const POSIX_SHA256_EXPR = '(command -v sha256sum >/dev/null 2>&1 && sha256sum "$p" 2>/dev/null || (command -v shasum >/dev/null 2>&1 && shasum -a 256 "$p" 2>/dev/null) || (command -v sha256 >/dev/null 2>&1 && sha256 -q "$p" 2>/dev/null) || (command -v openssl >/dev/null 2>&1 && openssl dgst -sha256 -r "$p" 2>/dev/null)) | awk \'{print $1}\'';
const POSIX_B64_DEC_INIT = '_rx_bd="${_rx_b64:-}"; if [ -z "$_rx_bd" ]; then if [ "$(printf YQ== | base64 -d 2>/dev/null)" = "a" ]; then _rx_bd="-d"; else _rx_bd="-D"; fi; fi';
const POSIX_PRESERVE_MODE_TMP = 'if [ -f "$p" ]; then chmod --reference="$p" "$tmp" 2>/dev/null || { _m=$(stat -c %a "$p" 2>/dev/null || stat -f %Lp "$p" 2>/dev/null); [ -n "$_m" ] && chmod "$_m" "$tmp" 2>/dev/null; } || true; fi';

function buildOneShotShCommand(oneLineScript) {
  const s = String(oneLineScript || "").replace(/[\r\n]+/g, "; ").trim();
  // Single-line without backslashes works cleanly across sh/bash/zsh/dash/ash/ksh/csh/tcsh/fish.
  // Only wrap with base64 when a literal backslash is present (fish interprets '\' inside single quotes).
  if (!s.includes("\\")) {
    return `sh -c ${shellSingleQuote(s)}`;
  }
  const b64 = Buffer.from(s, "utf8").toString("base64");
  return `sh -c 'b=-d; [ "$(printf YQ== | base64 -d 2>/dev/null)" = a ] || b=-D; s=$(printf %s ${b64} | base64 $b); eval "$s"'`;
}

function isNonPosixHandshakeFailure(stderr, exitCode) {
  if (exitCode === 255 || exitCode === 0) return false;
  const s = String(stderr || "");
  if (!s) return false;
  if (/permission denied|publickey|host key|could not resolve|connection refused|timed out/i.test(s)) return false;
  return (
    /'sh'\s+is not recognized/i.test(s) ||
    /the term\s+'sh'\s+is not recognized/i.test(s) ||
    /CommandNotFoundException/i.test(s) ||
    /\bsh\b.*(?:is not recognized as an internal or external|не является внутренней|nicht gefunden|falsch geschrieben)/i.test(s) ||
    (exitCode === 127 && /\bsh\b.*not found/i.test(s))
  );
}

function killSpawnedTree(proc, opts = {}) {
  if (!proc) return;
  const plat = opts.platform || process.platform;
  const isReal = Boolean(opts.isRealSpawn);
  const sync = Boolean(opts.sync);
  const killFn = typeof opts.killFn === "function" ? opts.killFn : process.kill;
  const pid = typeof proc.pid === "number" && proc.pid > 0 ? proc.pid : 0;
  const alive = proc.exitCode === null && proc.signalCode === null;
  if ((isReal || typeof opts.killFn === "function") && pid) {
    if (plat === "win32") {
      if (isReal && alive) {
        try {
          if (sync) {
            cp.spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore", timeout: 1500 });
          } else {
            const tk = cp.spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
            tk.on("error", () => {});
            if (typeof tk.unref === "function") tk.unref();
          }
        } catch {}
      }
    } else {
      // Kill the entire POSIX process group so ProxyJump (-J) sub-ssh children are reaped
      const firstSig = sync ? "SIGKILL" : "SIGTERM";
      let groupKilled = false;
      try {
        killFn(-pid, firstSig);
        groupKilled = true;
      } catch {
        try { killFn(pid, firstSig); } catch {}
      }
      if (!sync && opts.escalateSigkill) {
        const delayMs = clampInt(opts.sigkillDelayMs, 50, 5000, 400);
        const kt = setTimeout(() => {
          if (groupKilled) {
            try { killFn(-pid, "SIGKILL"); return; } catch {}
          }
          try { killFn(pid, "SIGKILL"); } catch {}
        }, delayMs);
        if (kt && typeof kt.unref === "function") kt.unref();
      }
    }
  }
  try { proc.kill(sync ? "SIGKILL" : undefined); } catch {}
}

function utf8HeadEnd(buf, maxLen) {
  if (maxLen >= buf.length) return buf.length;
  if (maxLen <= 0) return 0;
  let end = maxLen;
  // If byte at `end` is a UTF-8 continuation byte (10xxxxxx), walk back to exclude the split codepoint
  if ((buf[end] & 0xC0) === 0x80) {
    while (end > 0 && (buf[end] & 0xC0) === 0x80) end -= 1;
  }
  return end;
}

function utf8TailStart(buf, maxLen) {
  if (maxLen >= buf.length) return 0;
  let start = Math.max(0, buf.length - maxLen);
  // Skip past any leading UTF-8 continuation bytes (10xxxxxx) of a split 2/3/4-byte codepoint
  while (start < buf.length && (buf[start] & 0xC0) === 0x80) start += 1;
  return start;
}

function safeUtf16Cut(str, cut) {
  if (cut <= 0) return 0;
  if (cut >= str.length) return str.length;
  const code = str.charCodeAt(cut - 1);
  // Do not slice between a UTF-16 high surrogate (0xD800..0xDBFF) and its trailing low surrogate
  if (code >= 0xD800 && code <= 0xDBFF) return cut - 1;
  return cut;
}

/**
 * Bounded, UTF-8-safe, linear-time stream capture with sentinel detection.
 * - Uses StringDecoder('utf8') so split multi-byte UTF-8 (e.g. Cyrillic, CJK, emoji) is never corrupted.
 * - Aligns truncation slices on UTF-8 codepoint boundaries & UTF-16 surrogate pairs (zero \uFFFD).
 * - Uses hysteresis tail trimming (amortized O(N)) and incremental indexOf sentinel scan.
 */
class BoundedStreamCapture {
  constructor(opts = {}) {
    this.maxBytes = Math.max(256, Number(opts.maxBytes) || DEFAULT_MAX_OUTPUT_BYTES * 2);
    this.headCap = Math.max(128, Math.floor(this.maxBytes * 0.65));
    this.tailCap = Math.max(128, this.maxBytes - this.headCap);
    this.tailTrimThreshold = Math.max(this.tailCap * 2, this.tailCap + 4096);
    this.sentinelPrefix = String(opts.sentinelPrefix || "");
    this.hasExitCode = Boolean(opts.hasExitCode);
    this.decoder = new StringDecoder("utf8");
    this.headChunks = [];
    this.headBytes = 0;
    this.tailChunks = [];
    this.tailBytes = 0;
    this.droppedBytes = 0;
    this.totalBytes = 0;
    this.pending = "";
    this.done = false;
    this.exitCode = 0;
    this.remainder = "";
  }

  _appendBody(str) {
    if (!str) return;
    const bLen = Buffer.byteLength(str, "utf8");
    this.totalBytes += bLen;
    if (this.headBytes < this.headCap && this.tailBytes === 0 && this.droppedBytes === 0) {
      if (this.headBytes + bLen <= this.headCap) {
        this.headChunks.push(str);
        this.headBytes += bLen;
        return;
      }
      const rem = this.headCap - this.headBytes;
      const buf = Buffer.from(str, "utf8");
      const headEnd = utf8HeadEnd(buf, rem);
      if (headEnd > 0) {
        this.headChunks.push(buf.subarray(0, headEnd).toString("utf8"));
        this.headBytes += headEnd;
      }
      if (headEnd < buf.length) {
        this._appendTail(buf.subarray(headEnd).toString("utf8"));
      }
      return;
    }
    this._appendTail(str);
  }

  _trimTail() {
    if (this.tailBytes <= this.tailCap) return;
    const joined = this.tailChunks.length === 1 ? this.tailChunks[0] : this.tailChunks.join("");
    const buf = Buffer.from(joined, "utf8");
    const keepStart = utf8TailStart(buf, this.tailCap);
    this.droppedBytes += keepStart;
    const kept = keepStart < buf.length ? buf.subarray(keepStart).toString("utf8") : "";
    this.tailChunks = kept ? [kept] : [];
    this.tailBytes = buf.length - keepStart;
  }

  _appendTail(str) {
    if (!str) return;
    this.tailChunks.push(str);
    this.tailBytes += Buffer.byteLength(str, "utf8");
    if (this.tailBytes > this.tailTrimThreshold) {
      this._trimTail();
    }
  }

  push(chunk) {
    if (this.done) return true;
    const text = typeof chunk === "string" ? chunk : this.decoder.write(chunk);
    if (!text) return false;
    this.pending += text;

    if (!this.sentinelPrefix) {
      const cut = safeUtf16Cut(this.pending, this.pending.length);
      if (cut > 0) {
        this._appendBody(this.pending.slice(0, cut));
        this.pending = this.pending.slice(cut);
      }
      return false;
    }

    let searchFrom = 0;
    while (searchFrom <= this.pending.length) {
      const idx = this.pending.indexOf(this.sentinelPrefix, searchFrom);
      if (idx < 0) {
        const holdLen = this.sentinelPrefix.length + 2;
        if (this.pending.length > holdLen) {
          const cut = safeUtf16Cut(this.pending, this.pending.length - holdLen);
          if (cut > 0) {
            this._appendBody(this.pending.slice(0, cut));
            this.pending = this.pending.slice(cut);
          }
        }
        return false;
      }
      const afterPref = idx + this.sentinelPrefix.length;
      const nl = this.pending.indexOf("\n", afterPref);
      if (nl < 0) {
        // Wait for newline completing sentinel line; commit everything safely before optional leading \n
        const safeCut = safeUtf16Cut(this.pending, Math.max(0, idx - 2));
        if (safeCut > 0) {
          this._appendBody(this.pending.slice(0, safeCut));
          this.pending = this.pending.slice(safeCut);
        }
        return false;
      }
      const lineTail = this.pending.slice(afterPref, nl);
      if (this.hasExitCode) {
        const m = /^:(-?\d+)\r?$/.exec(lineTail);
        if (!m) {
          searchFrom = afterPref;
          continue;
        }
        this.exitCode = parseInt(m[1], 10);
      } else if (!/^\r?$/.test(lineTail)) {
        searchFrom = afterPref;
        continue;
      }
      // Strip the single leading newline emitted right before our sentinel
      let bodyEnd = idx;
      if (bodyEnd > 0 && this.pending[bodyEnd - 1] === "\n") {
        bodyEnd -= 1;
      }
      if (bodyEnd > 0) {
        this._appendBody(this.pending.slice(0, bodyEnd));
      }
      this.remainder = this.pending.slice(nl + 1);
      this.pending = "";
      this.done = true;
      return true;
    }
    return false;
  }

  finish() {
    const tailDec = this.decoder.end();
    if (tailDec && !this.done) {
      this._appendBody(this.pending + tailDec);
      this.pending = "";
    } else if (this.pending && !this.done) {
      this._appendBody(this.pending);
      this.pending = "";
    }
    this._trimTail();
    const head = this.headChunks.join("");
    const tail = this.tailChunks.length === 1 ? this.tailChunks[0] : this.tailChunks.join("");
    if (this.droppedBytes === 0) {
      return {
        text: head + tail,
        truncated: false,
        totalBytes: this.totalBytes,
        exitCode: this.exitCode,
      };
    }
    return {
      text: `${head}\n... [truncated ${this.droppedBytes} bytes of ${this.totalBytes} total] ...\n${tail}`,
      truncated: true,
      totalBytes: this.totalBytes,
      exitCode: this.exitCode,
    };
  }
}

const DEFAULT_SSH_FLEET_CONFIG = {
  enabled: false,
  showComposerBar: false,
  defaultHost: "auto",
  autoInjectRoster: true,
  strictHostKeyChecking: "accept-new",
  blockDangerous: true,
  readOnlyAll: false,
  connectTimeoutSec: DEFAULT_CONNECT_TIMEOUT_SEC,
  commandTimeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
  persistentPool: true,
  autoWarmup: true,
  hosts: [],
};

const REGION_PRESETS = [
  { re: /(?:^|[-_.\s])(ru|rus|russia|msk|moscow|spb|novosib|kzn|ekb)(?:$|[-_.\s0-9])/i, badge: "RU", aliases: ["ru", "ру", "рф", "россия", "russia"] },
  { re: /(?:^|[-_.\s])(fi|fin|finland|hel|helsinki|finka)(?:$|[-_.\s0-9])/i, badge: "FI", aliases: ["fi", "финка", "финляндия", "finland", "hel"] },
  { re: /(?:^|[-_.\s])(de|ger|germany|fra|frankfurt|ber|berlin|nbg|fsn|hetzner)(?:$|[-_.\s0-9])/i, badge: "DE", aliases: ["de", "германия", "немецкий", "germany", "fra"] },
  { re: /(?:^|[-_.\s])(nl|nld|netherlands|ams|amsterdam|holland)(?:$|[-_.\s0-9])/i, badge: "NL", aliases: ["nl", "нидерланды", "голландия", "amsterdam", "ams"] },
  { re: /(?:^|[-_.\s])(us|usa|nyc|lax|sfo|ash|ashburn|dal|dallas|mia)(?:$|[-_.\s0-9])/i, badge: "US", aliases: ["us", "сша", "usa", "америка"] },
  { re: /(?:^|[-_.\s])(uk|gb|lon|london|britain)(?:$|[-_.\s0-9])/i, badge: "UK", aliases: ["uk", "лондон", "london", "gb"] },
  { re: /(?:^|[-_.\s])(fr|par|paris|france)(?:$|[-_.\s0-9])/i, badge: "FR", aliases: ["fr", "франция", "france", "paris"] },
  { re: /(?:^|[-_.\s])(pl|waw|warsaw|poland)(?:$|[-_.\s0-9])/i, badge: "PL", aliases: ["pl", "польша", "poland", "warsaw"] },
  { re: /(?:^|[-_.\s])(se|sto|stockholm|sweden)(?:$|[-_.\s0-9])/i, badge: "SE", aliases: ["se", "швеция", "sweden"] },
  { re: /(?:^|[-_.\s])(lv|lt|ee|riga|vilnius|tallinn)(?:$|[-_.\s0-9])/i, badge: "EU", aliases: ["eu", "европа", "прибалтика"] },
  { re: /(?:^|[-_.\s])(tr|ist|istanbul|turkey)(?:$|[-_.\s0-9])/i, badge: "TR", aliases: ["tr", "турция", "turkey"] },
  { re: /(?:^|[-_.\s])(kz|ala|almaty|astana|kazakhstan)(?:$|[-_.\s0-9])/i, badge: "KZ", aliases: ["kz", "казахстан", "kazakhstan"] },
  { re: /(?:^|[-_.\s])(sg|sin|singapore)(?:$|[-_.\s0-9])/i, badge: "SG", aliases: ["sg", "сингапур", "singapore"] },
  { re: /(?:^|[-_.\s])(jp|tok|tokyo|japan)(?:$|[-_.\s0-9])/i, badge: "JP", aliases: ["jp", "япония", "japan", "tokyo"] },
  { re: /(?:^|[-_.\s])(ch|zrh|zurich|swiss|switzerland)(?:$|[-_.\s0-9])/i, badge: "CH", aliases: ["ch", "швейцария", "swiss"] },
  { re: /(?:^|[-_.\s])(at|vie|vienna|austria)(?:$|[-_.\s0-9])/i, badge: "AT", aliases: ["at", "австрия", "vienna"] },
];

function clampInt(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanStr(v, maxLen) {
  const s = typeof v === "string" ? v.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").trim() : "";
  return maxLen && s.length > maxLen ? s.slice(0, maxLen) : s;
}

function cleanSingleLine(v, maxLen) {
  return cleanStr(typeof v === "string" ? v.replace(/[\r\n]+/g, " ") : "", maxLen);
}

/**
 * Validate OpenSSH token (host alias, hostname, user, or ProxyJump) to prevent option injection.
 */
function isSafeSshToken(raw, opts = {}) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s || s.length > 255) return false;
  if (s.startsWith("-")) return false;
  if (/[\x00-\x20\x7f"'`$;|&<>\\]/.test(s)) return false;
  if (opts.allowComma) {
    const parts = s.split(",");
    return parts.length > 0 && parts.length <= 4 && parts.every((p) => {
      const t = p.trim();
      return t.length > 0 && !t.startsWith("-") && /^[A-Za-z0-9._:@\[\]-]+$/.test(t);
    });
  }
  return /^[A-Za-z0-9._:@\[\]-]+$/.test(s);
}

function isSafeIdentityPath(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s) return true;
  if (s.length > 512) return false;
  if (s.startsWith("-")) return false;
  if (/[\x00-\x1f\x7f]/.test(s)) return false;
  return true;
}

function isSafeEnvKey(k) {
  return typeof k === "string" && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k);
}

function shellSingleQuote(str) {
  return `'${String(str == null ? "" : str).replace(/'/g, "'\"'\"'")}'`;
}

function shellQuoteRemotePath(p) {
  const s = String(p == null ? "" : p);
  if (s === "~") return '"${HOME:?HOME is not set}"';
  if (s.startsWith("~/")) return s.length === 2 ? '"${HOME:?HOME is not set}"/' : '"${HOME:?HOME is not set}"/' + shellSingleQuote(s.slice(2));
  return shellSingleQuote(s);
}

function expandTilde(filePath, homeDir) {
  const s = String(filePath || "").trim();
  const h = homeDir || os.homedir();
  if (s === "~") return h;
  if (s.startsWith("~/") || s.startsWith("~\\")) {
    return path.join(h, s.slice(2));
  }
  return s;
}

function slugifyHostId(raw, fallbackIdx) {
  const map = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
    и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
    с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
    ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  };
  const low = String(raw || "").trim().toLowerCase();
  let out = "";
  for (let i = 0; i < low.length; i += 1) {
    const ch = low[i];
    if (Object.prototype.hasOwnProperty.call(map, ch)) out += map[ch];
    else if (/[a-z0-9_-]/.test(ch)) out += ch;
    else out += "-";
  }
  out = out.replace(/-+/g, "-").replace(/^[-_]+|[-_]+$/g, "").slice(0, 32);
  if (!out || out === "auto" || out === "local" || out === "all") {
    return `vps-${Number(fallbackIdx || 1)}`;
  }
  return out;
}

function suggestHostMeta(aliasOrName) {
  const src = String(aliasOrName || "").trim();
  for (const p of REGION_PRESETS) {
    if (p.re.test(src)) {
      return {
        badge: p.badge,
        aliases: p.aliases.slice(),
      };
    }
  }
  if (/^(?:[^@]+@)?(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$/.test(src) || /^\[?[0-9a-fA-F:]+\]?$/.test(src)) {
    return { badge: "VPS", aliases: [] };
  }
  const letters = src.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
  return {
    badge: (letters && !/^\d+$/.test(letters)) ? letters : "VPS",
    aliases: [],
  };
}

function sanitizeAliases(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : (typeof raw === "string" ? raw.split(/[,;\n]+/) : []);
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const s = cleanSingleLine(item, 40).toLowerCase();
    if (!s || s === "auto" || s === "local" || s === "all" || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= 16) break;
  }
  return out;
}

function sanitizeSshHost(raw, idx = 1) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const sshHostRaw = cleanSingleLine(src.sshHost || src.host || "", 255);
  const hostNameRaw = cleanSingleLine(src.hostName || "", 255);
  const sshHost = isSafeSshToken(sshHostRaw) ? sshHostRaw : "";
  const hostName = isSafeSshToken(hostNameRaw) ? hostNameRaw : "";
  if (!sshHost && !hostName) return null;

  const userRaw = cleanSingleLine(src.user || "", 64);
  const user = userRaw && isSafeSshToken(userRaw) ? userRaw : "";
  const portNum = Number(src.port);
  const port = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : 0;
  const idFileRaw = cleanSingleLine(src.identityFile || "", 512);
  const identityFile = idFileRaw && isSafeIdentityPath(idFileRaw) ? idFileRaw : "";
  const jumpRaw = cleanSingleLine(src.proxyJump || "", 255);
  const proxyJump = jumpRaw && isSafeSshToken(jumpRaw, { allowComma: true }) ? jumpRaw : "";

  const baseId = cleanSingleLine(src.id || "", 40) || sshHost || hostName;
  const id = slugifyHostId(baseId, idx);
  const label = cleanSingleLine(src.label || "", 60) || sshHost || hostName || id.toUpperCase();
  const suggested = suggestHostMeta(`${id} ${label} ${sshHost}`);
  const badgeRaw = cleanSingleLine(src.badge || "", 6).toUpperCase().replace(/[^A-ZА-ЯЁ0-9_-]/g, "");
  const badge = (badgeRaw || suggested.badge || "VPS").slice(0, 4);
  const aliases = sanitizeAliases(src.aliases);
  const defaultCwd = cleanSingleLine(src.defaultCwd || "", 260);
  const role = cleanSingleLine(src.role || "", 180);

  return {
    id,
    label,
    badge,
    sshHost: sshHost || hostName,
    hostName,
    user,
    port,
    identityFile,
    proxyJump,
    aliases,
    defaultCwd,
    role,
    attached: src.attached !== false,
    readOnly: src.readOnly === true,
  };
}

function sanitizeSshFleetConfig(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const hosts = [];
  const usedIds = new Set();
  const rawHosts = Array.isArray(src.hosts) ? src.hosts : [];
  for (let i = 0; i < rawHosts.length && hosts.length < MAX_HOSTS; i += 1) {
    const h = sanitizeSshHost(rawHosts[i], i + 1);
    if (!h) continue;
    let uniqueId = h.id;
    let suffix = 2;
    while (usedIds.has(uniqueId)) {
      uniqueId = `${h.id.slice(0, 28)}-${suffix}`;
      suffix += 1;
    }
    h.id = uniqueId;
    usedIds.add(uniqueId);
    hosts.push(h);
  }
  const strictRaw = String(src.strictHostKeyChecking || "accept-new").trim().toLowerCase();
  const strictHostKeyChecking = strictRaw === "yes" ? "yes" : "accept-new";
  const defRaw = cleanSingleLine(src.defaultHost || "auto", 40).toLowerCase();
  const defaultHost = (defRaw === "auto" || defRaw === "local" || usedIds.has(defRaw)) ? defRaw : "auto";

  return {
    enabled: src.enabled === true,
    showComposerBar: src.showComposerBar === true,
    defaultHost,
    autoInjectRoster: src.autoInjectRoster !== false,
    strictHostKeyChecking,
    blockDangerous: src.blockDangerous !== false,
    readOnlyAll: src.readOnlyAll === true,
    connectTimeoutSec: clampInt(src.connectTimeoutSec, 2, 30, DEFAULT_CONNECT_TIMEOUT_SEC),
    commandTimeoutMs: clampInt(src.commandTimeoutMs, 1000, HARD_MAX_COMMAND_TIMEOUT_MS, DEFAULT_COMMAND_TIMEOUT_MS),
    persistentPool: src.persistentPool !== false,
    autoWarmup: src.autoWarmup !== false,
    hosts,
  };
}

function getDefaultUserDataDir(opts = {}) {
  const env = opts.env || process.env;
  const plat = opts.platform || process.platform;
  const home = opts.homeDir || os.homedir();
  if (env.AGY_STUDIO_USER_DATA && String(env.AGY_STUDIO_USER_DATA).trim()) {
    return path.resolve(String(env.AGY_STUDIO_USER_DATA).trim());
  }
  if (env.RUDEX_USER_DATA_DIR && String(env.RUDEX_USER_DATA_DIR).trim()) {
    return path.resolve(String(env.RUDEX_USER_DATA_DIR).trim());
  }
  if (plat === "win32") {
    const appData = env.APPDATA || path.join(home, "AppData", "Roaming");
    return path.join(appData, "Antigravity");
  }
  if (plat === "darwin") {
    return path.join(home, "Library", "Application Support", "Antigravity");
  }
  const xdg = env.XDG_CONFIG_HOME || path.join(home, ".config");
  return path.join(xdg, "Antigravity");
}

function detectSshBinary(opts = {}) {
  if (opts.sshBin) return String(opts.sshBin);
  const plat = opts.platform || process.platform;
  const fsMod = opts.fs || fs;
  if (plat === "win32") {
    const env = opts.env || process.env;
    const sysRoot = env.SystemRoot || "C:\\Windows";
    const progFiles = env.ProgramFiles || "C:\\Program Files";
    const progFiles86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const localApp = env.LOCALAPPDATA || "";
    const winCands = [
      path.win32.join(sysRoot, "System32", "OpenSSH", "ssh.exe"),
      path.win32.join(progFiles, "Git", "usr", "bin", "ssh.exe"),
      path.win32.join(progFiles86, "Git", "usr", "bin", "ssh.exe"),
      localApp ? path.win32.join(localApp, "Programs", "Git", "usr", "bin", "ssh.exe") : "",
    ];
    for (const cand of winCands) {
      if (!cand) continue;
      try {
        if (fsMod.existsSync(cand)) return cand;
      } catch {}
    }
    return "ssh.exe";
  }
  for (const cand of ["/usr/bin/ssh", "/usr/local/bin/ssh", "/opt/homebrew/bin/ssh", "/opt/local/bin/ssh", "/home/linuxbrew/.linuxbrew/bin/ssh"]) {
    try {
      if (fsMod.existsSync(cand)) return cand;
    } catch {}
  }
  return "ssh";
}

function detectSshKeygenBinary(opts = {}) {
  if (opts.sshKeygenBin) return String(opts.sshKeygenBin);
  const plat = opts.platform || process.platform;
  const fsMod = opts.fs || fs;
  const exeName = plat === "win32" ? "ssh-keygen.exe" : "ssh-keygen";
  const sshBin = detectSshBinary(opts);
  const cands = [];
  if (sshBin && (sshBin.includes("/") || sshBin.includes("\\"))) {
    cands.push(path.join(path.dirname(sshBin), exeName));
  }
  if (plat === "win32") {
    const env = opts.env || process.env;
    const sysRoot = env.SystemRoot || "C:\\Windows";
    const progFiles = env.ProgramFiles || "C:\\Program Files";
    const progFiles86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const localApp = env.LOCALAPPDATA || "";
    cands.push(
      path.join(sysRoot, "System32", "OpenSSH", "ssh-keygen.exe"),
      path.join(progFiles, "Git", "usr", "bin", "ssh-keygen.exe"),
      path.join(progFiles86, "Git", "usr", "bin", "ssh-keygen.exe"),
      localApp ? path.join(localApp, "Programs", "Git", "usr", "bin", "ssh-keygen.exe") : ""
    );
  } else {
    cands.push("/usr/bin/ssh-keygen", "/usr/local/bin/ssh-keygen", "/opt/homebrew/bin/ssh-keygen", "/opt/local/bin/ssh-keygen", "/home/linuxbrew/.linuxbrew/bin/ssh-keygen");
  }
  for (const cand of cands) {
    if (!cand) continue;
    try {
      if (fsMod.existsSync(cand)) return cand;
    } catch {}
  }
  return exeName;
}

function parseOpenSshVersion(versionStr) {
  const m = /OpenSSH(?:_for_Windows)?[_-](\d+)\.(\d+)/i.exec(String(versionStr || ""));
  if (!m) return null;
  const major = parseInt(m[1], 10);
  const minor = parseInt(m[2], 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return null;
  return {
    major,
    minor,
    supportsAskpassForce: major > 8 || (major === 8 && minor >= 4),
  };
}

function getSshClientInfo(opts = {}) {
  const sshBin = detectSshBinary(opts);
  const sshKeygenBin = detectSshKeygenBinary(opts);
  try {
    const r = cp.spawnSync(sshBin, ["-V"], {
      encoding: "utf8",
      timeout: 3000,
      windowsHide: true,
      shell: false,
    });
    const combined = `${r.stderr || ""}\n${r.stdout || ""}`.trim();
    const firstLine = combined.split(/\r?\n/)[0] || "";
    if (r.error) {
      return { ok: false, sshBin, sshKeygenBin, version: "", supportsAskpassForce: false, error: r.error.message || "SSH_NOT_FOUND" };
    }
    const parsedVer = parseOpenSshVersion(firstLine);
    return {
      ok: Boolean(firstLine) || r.status === 0,
      sshBin,
      sshKeygenBin,
      version: firstLine.slice(0, 120),
      supportsAskpassForce: parsedVer ? parsedVer.supportsAskpassForce : false,
      platform: opts.platform || process.platform,
    };
  } catch (err) {
    return { ok: false, sshBin, sshKeygenBin, version: "", supportsAskpassForce: false, error: err && err.message ? err.message : "SSH_CHECK_FAILED" };
  }
}

/**
 * Simple non-recursive glob matcher for OpenSSH `Include` directives (supports `*` and `?`).
 */
function matchSimpleGlob(pattern, name, platform) {
  const esc = String(pattern || "").replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${esc}$`, (platform || process.platform) === "win32" ? "i" : "").test(String(name || ""));
}

function resolveIncludePaths(patternToken, baseDir, sshDir, homeDir, fsMod, platform) {
  const unquoted = String(patternToken || "").replace(/^["']|["']$/g, "").trim();
  if (!unquoted || /[\x00\r\n]/.test(unquoted)) return [];
  const expanded = expandTilde(unquoted, homeDir);
  const fullPattern = path.isAbsolute(expanded) ? expanded : path.resolve(sshDir || baseDir, expanded);
  if (!/[*?]/.test(fullPattern)) {
    try {
      if (fsMod.existsSync(fullPattern) && fsMod.statSync(fullPattern).isFile()) return [fullPattern];
    } catch {}
    return [];
  }
  const dirPart = path.dirname(fullPattern);
  const filePart = path.basename(fullPattern);
  try {
    if (!fsMod.existsSync(dirPart)) return [];
    return fsMod.readdirSync(dirPart)
      .filter((n) => matchSimpleGlob(filePart, n, platform))
      .sort()
      .map((n) => path.join(dirPart, n))
      .filter((p) => {
        try { return fsMod.statSync(p).isFile(); } catch { return false; }
      });
  } catch {
    return [];
  }
}

function splitSshConfigLine(line) {
  const s = String(line || "").trim();
  if (!s || s.startsWith("#")) return null;
  // Strip inline comments outside quotes
  let cleaned = "";
  let quote = "";
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quote) {
      if (ch === quote) quote = "";
      cleaned += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      cleaned += ch;
    } else if (ch === "#") {
      break;
    } else {
      cleaned += ch;
    }
  }
  cleaned = cleaned.trim();
  if (!cleaned) return null;
  const m = /^([A-Za-z][A-Za-z0-9]*)(?:\s*=\s*|\s+)(.+)$/.exec(cleaned);
  if (!m) return null;
  return { key: m[1].toLowerCase(), value: m[2].trim() };
}

function tokenizeSshValues(val) {
  const tokens = [];
  let cur = "";
  let quote = "";
  for (let i = 0; i < val.length; i += 1) {
    const ch = val[i];
    if (quote) {
      if (ch === quote) quote = "";
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) { tokens.push(cur); cur = ""; }
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

/**
 * Safely parse `~/.ssh/config` (and `Include` files). NEVER reads private keys!
 */
function discoverSshConfigHosts(opts = {}) {
  const fsMod = opts.fs || fs;
  const homeDir = opts.homeDir || os.homedir();
  const sshDir = path.join(homeDir, ".ssh");
  const rootConfigPath = opts.sshConfigPath ? path.resolve(opts.sshConfigPath) : path.join(sshDir, "config");

  const visited = new Set();
  const hostsMap = new Map();
  const order = [];

  const ensureEntry = (alias, sourceFile) => {
    if (!hostsMap.has(alias)) {
      hostsMap.set(alias, {
        sshHost: alias,
        hostName: "",
        user: "",
        port: 0,
        identityFile: "",
        proxyJump: "",
        sourceFile,
      });
      order.push(alias);
    }
    return hostsMap.get(alias);
  };

  const parseFile = (filePath, depth) => {
    if (depth > 5) return;
    let resolved = filePath;
    try { resolved = fsMod.realpathSync(filePath); } catch {}
    if (visited.has(resolved)) return;
    visited.add(resolved);
    let raw = "";
    try {
      const st = fsMod.statSync(filePath);
      if (!st.isFile() || st.size > 1024 * 1024) return;
      raw = fsMod.readFileSync(filePath, "utf8");
    } catch {
      return;
    }
    let activeTargets = [];
    let inMatchBlock = false;
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const parsed = splitSshConfigLine(line);
      if (!parsed) continue;
      const { key, value } = parsed;
      if (key === "include") {
        const pats = tokenizeSshValues(value);
        for (const pat of pats) {
          const files = resolveIncludePaths(pat, path.dirname(filePath), sshDir, homeDir, fsMod, opts.platform);
          for (const incFile of files) {
            parseFile(incFile, depth + 1);
          }
        }
        continue;
      }
      if (key === "match") {
        inMatchBlock = true;
        activeTargets = [];
        continue;
      }
      if (key === "host") {
        inMatchBlock = false;
        const toks = tokenizeSshValues(value);
        activeTargets = [];
        for (const tok of toks) {
          if (!tok || tok.startsWith("!") || /[*?]/.test(tok)) continue;
          if (!isSafeSshToken(tok)) continue;
          activeTargets.push(ensureEntry(tok, filePath));
        }
        continue;
      }
      if (inMatchBlock || activeTargets.length === 0) continue;
      const firstTok = tokenizeSshValues(value)[0] || "";
      for (const entry of activeTargets) {
        if (key === "hostname" && !entry.hostName && isSafeSshToken(firstTok)) {
          entry.hostName = firstTok;
        } else if (key === "user" && !entry.user && isSafeSshToken(firstTok)) {
          entry.user = firstTok;
        } else if (key === "port" && !entry.port) {
          const p = parseInt(firstTok, 10);
          if (Number.isInteger(p) && p >= 1 && p <= 65535) entry.port = p;
        } else if (key === "identityfile" && !entry.identityFile && isSafeIdentityPath(firstTok)) {
          entry.identityFile = firstTok;
        } else if (key === "proxyjump" && !entry.proxyJump && isSafeSshToken(firstTok, { allowComma: true })) {
          entry.proxyJump = firstTok;
        }
      }
    }
  };

  if (fsMod.existsSync(rootConfigPath)) {
    parseFile(rootConfigPath, 0);
  }

  const hosts = order.map((alias, idx) => {
    const e = hostsMap.get(alias);
    const meta = suggestHostMeta(alias);
    return {
      sshHost: e.sshHost,
      hostName: e.hostName,
      user: e.user,
      port: e.port || 22,
      hasIdentityFile: Boolean(e.identityFile),
      identityFile: e.identityFile,
      proxyJump: e.proxyJump,
      suggestedId: slugifyHostId(alias, idx + 1),
      suggestedBadge: meta.badge,
      suggestedAliases: meta.aliases,
    };
  });

  return {
    ok: true,
    configPath: rootConfigPath,
    exists: fsMod.existsSync(rootConfigPath),
    count: hosts.length,
    hosts,
  };
}

/**
 * Redact common inline secret tokens in diagnostic error messages.
 */
function redactSecrets(text) {
  return String(text || "")
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]")
    .replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*$/g, "[REDACTED_PRIVATE_KEY]")
    .replace(/\b(Authorization\s*:\s*(?:Bearer|Basic)\s+)[^\s'"]+/gi, "$1[REDACTED]")
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]{12,}={0,2}/gi, "$1[REDACTED]")
    .replace(/\bRDXVPS1:[A-Za-z0-9+/=_-]+/g, "[REDACTED_TOKEN]")
    .replace(/([a-z][a-z0-9+.-]*:\/\/[^/\s:@'"]+:)(?:[^/\s@'"]+)@/gi, "$1[REDACTED]@")
    .replace(/\b(sshpass\s+-p\s*)(?:'[^']*'|"[^"]*"|\S+)/gi, "$1[REDACTED]")
    .replace(/\b(RUDEX_SSH_ASKPASS_SECRET\s*=\s*)[^\r\n]*/g, "$1[REDACTED]")
    .replace(/\b(SSHPASS\s*=\s*)(?:'[^']*'|"[^"]*"|[^\s\r\n]+)/g, "$1[REDACTED]")
    .replace(/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, "[REDACTED_TOKEN]")
    .replace(/\bglpat-[A-Za-z0-9_-]{16,}\b/g, "[REDACTED_TOKEN]")
    .replace(/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g, "[REDACTED_JWT]")
    .replace(/\b(ghp|gho|ghu|ghs|ghr|github_pat|sk|rk_live|rk_test|xoxb|xoxp|xapp|npm|hf|pypi|AIza)[_-]?[A-Za-z0-9_-]{16,}\b/g, "[REDACTED_TOKEN]")
    .replace(/((?:[A-Za-z0-9_-]*?)(?:password|passwd|passphrase|secret|token|api[_-]?key|private[_-]?key)(?:[_-][A-Za-z0-9_-]+)?)["']?\s*[:=]\s*(?:"(?:\\.|[^"\\\r\n])+"|'(?:\\.|[^'\\\r\n])+'|[^\s'",;}\]]{4,})/gi, "$1=[REDACTED]");
}

function scrubSecretLiteral(text, secret) {
  let out = String(text || "");
  const s = typeof secret === "string" ? secret : "";
  if (s && out.includes(s)) {
    out = out.split(s).join("[REDACTED]");
  }
  return redactSecrets(out);
}

function truncateSmart(str, maxBytes, knownTotalBytes) {
  const s = String(str == null ? "" : str);
  const buf = Buffer.from(s, "utf8");
  const totalBytes = Math.max(buf.length, Number(knownTotalBytes) || 0);
  if (buf.length <= maxBytes && totalBytes <= buf.length) {
    return { text: s, truncated: false, totalBytes: buf.length };
  }
  const headBudget = Math.max(128, Math.floor(maxBytes * 0.65));
  const tailBudget = Math.max(64, maxBytes - headBudget - 96);
  const headEnd = utf8HeadEnd(buf, headBudget);
  const tailStart = Math.max(headEnd, utf8TailStart(buf, tailBudget));
  const head = buf.subarray(0, headEnd).toString("utf8");
  const tail = buf.subarray(tailStart).toString("utf8");
  const keptBytes = headEnd + (buf.length - tailStart);
  const omitted = Math.max(0, totalBytes - keptBytes);
  return {
    text: `${head}\n... [truncated ${omitted} bytes of ${totalBytes} total] ...\n${tail}`,
    truncated: true,
    totalBytes,
  };
}

/**
 * Single-pass POSIX quote scanner: replaces closed single-quoted literals with `''`
 * and closed double-quoted literals containing no unescaped `$(` or backtick with `""`.
 * Unclosed quotes and double-quoted command substitutions are kept intact (fail-closed).
 */
function stripShellQuotes(raw) {
  const s = String(raw || "");
  const len = s.length;
  let out = "";
  let i = 0;
  while (i < len) {
    const ch = s[i];
    if (ch === "\\") {
      out += i + 1 < len ? s.slice(i, i + 2) : ch;
      i += i + 1 < len ? 2 : 1;
      continue;
    }
    if (ch === "$" && i + 1 < len && s[i + 1] === "'") {
      let j = i + 2;
      let closedAnsi = false;
      while (j < len) {
        if (s[j] === "\\") { j += 2; continue; }
        if (s[j] === "'") { closedAnsi = true; j += 1; break; }
        j += 1;
      }
      if (!closedAnsi) {
        out += s.slice(i);
        break;
      }
      out += "''";
      i = j;
      continue;
    }
    if (ch === "'") {
      const close = s.indexOf("'", i + 1);
      if (close < 0) {
        out += s.slice(i);
        break;
      }
      out += "''";
      i = close + 1;
      continue;
    }
    if (ch === '"') {
      const start = i;
      i += 1;
      let hasSubst = false;
      let closed = false;
      let substDepth = 0;
      let innerSingle = false;
      let innerDouble = false;
      let innerEsc = false;
      while (i < len) {
        const c = s[i];
        if (substDepth > 0) {
          if (innerEsc) { innerEsc = false; i += 1; continue; }
          if (!innerSingle && c === "\\") { innerEsc = true; i += 1; continue; }
          if (!innerDouble && c === "'") { innerSingle = !innerSingle; i += 1; continue; }
          if (!innerSingle && c === '"') { innerDouble = !innerDouble; i += 1; continue; }
          if (!innerSingle && !innerDouble) {
            if (c === "(") substDepth += 1;
            else if (c === ")") substDepth -= 1;
          }
          i += 1;
          continue;
        }
        if (c === "\\") {
          i += i + 1 < len ? 2 : 1;
          continue;
        }
        if (c === "`") {
          hasSubst = true;
          i += 1;
          continue;
        }
        if (c === "$" && i + 1 < len && s[i + 1] === "(") {
          hasSubst = true;
          substDepth = 1;
          i += 2;
          continue;
        }
        if (c === '"') {
          closed = true;
          i += 1;
          break;
        }
        i += 1;
      }
      out += (closed && !hasSubst) ? '""' : s.slice(start, i);
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Normalize shell newlines into `; ` and flatten horizontal whitespace so multiline commands
 * (`echo hi\nrm -rf /`, `echo hi\ntouch /tmp/x`) are matched at command boundaries.
 */
function normalizeShellForGuard(str) {
  return String(str || "")
    .replace(/\r?\n+/g, "; ")
    .replace(/[ \t]+/g, " ")
    .replace(/(?:^|(?<=[;&|({`\s]))(?:then|do|else|elif)\s+/g, "; ")
    .replace(/\$\(\s*/g, "; ")
    .replace(/[`({]\s*/g, "; ")
    .trim();
}

function splitShellSegments(raw) {
  const s = String(raw || "");
  const segments = [];
  let cur = "";
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  const substStack = [];
  const flush = () => {
    const t = cur.trim();
    if (t) segments.push(t);
    cur = "";
  };
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (escaped) {
      cur += ch;
      escaped = false;
      continue;
    }
    if (!inSingle && ch === "\\") {
      cur += ch;
      escaped = true;
      continue;
    }
    if (!inSingle && !inDouble && ch === "$" && s[i + 1] === "'") {
      cur += "$'";
      let j = i + 2;
      while (j < s.length) {
        if (s[j] === "\\" && j + 1 < s.length) { cur += s[j] + s[j + 1]; j += 2; continue; }
        cur += s[j];
        if (s[j] === "'") break;
        j += 1;
      }
      i = j;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = !inSingle;
      cur += ch;
      continue;
    }
    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      cur += ch;
      continue;
    }
    if (!inSingle && ch === "`") {
      flush();
      continue;
    }
    if (!inSingle && ch === "$" && s[i + 1] === "(") {
      flush();
      substStack.push(inDouble);
      inDouble = false;
      i += 1;
      continue;
    }
    if (!inSingle && !inDouble) {
      if (ch === ")" && substStack.length > 0) {
        flush();
        inDouble = substStack.pop();
        continue;
      }
      if (ch === ";" || ch === "&" || ch === "|" || ch === "\r" || ch === "\n" || ch === "(" || ch === ")" || ch === "{" || ch === "}") {
        flush();
        continue;
      }
    }
    cur += ch;
  }
  flush();
  return segments;
}

function tokenizeShellWords(segment) {
  const s = String(segment || "");
  const words = [];
  let cur = "";
  let hasToken = false;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (inSingle) {
      if (ch === "'") inSingle = false;
      else cur += ch;
      continue;
    }
    if (inDouble) {
      if (ch === '"') {
        inDouble = false;
      } else if (ch === "\\" && i + 1 < s.length && '"\\$`\n'.includes(s[i + 1])) {
        if (s[i + 1] !== "\n") cur += s[i + 1];
        i += 1;
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === "\\") {
      hasToken = true;
      if (i + 1 < s.length) {
        if (s[i + 1] !== "\n") cur += s[i + 1];
        i += 1;
      }
      continue;
    }
    if (ch === "$" && i + 1 < s.length && s[i + 1] === "'") {
      hasToken = true;
      let j = i + 2;
      while (j < s.length) {
        if (s[j] === "\\" && j + 1 < s.length) { cur += s[j + 1]; j += 2; continue; }
        if (s[j] === "'") { break; }
        cur += s[j];
        j += 1;
      }
      i = j;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      hasToken = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      hasToken = true;
      continue;
    }
    if (ch === " " || ch === "\t") {
      if (hasToken) {
        words.push(cur);
        cur = "";
        hasToken = false;
      }
      continue;
    }
    hasToken = true;
    cur += ch;
  }
  if (hasToken) words.push(cur);
  return words;
}

const SHELL_LEAD_KEYWORDS = new Set(["then", "do", "else", "elif", "if", "while", "until", "!", "in"]);
const SUDO_VALUE_FLAGS = new Set([
  "-u", "-g", "-h", "-p", "-r", "-t", "-T", "-C", "-D", "-R", "-U",
  "--user", "--group", "--host", "--prompt", "--role", "--type",
  "--command-timeout", "--close-from", "--chdir", "--chroot", "--other-user",
]);
const ENV_VALUE_FLAGS = new Set(["-u", "-C", "--unset", "--chdir", "--argv0"]);
const TIMEOUT_VALUE_FLAGS = new Set(["-k", "-s", "--kill-after", "--signal"]);
const XARGS_VALUE_FLAGS = new Set([
  "-a", "-d", "-E", "-e", "-I", "-i", "-L", "-l", "-n", "-P", "-s",
  "--arg-file", "--delimiter", "--eof", "--replace", "--max-lines", "--max-args", "--max-procs", "--max-chars",
]);
const NESTED_SHELL_BINS = new Set(["sh", "bash", "rbash", "zsh", "dash", "ash", "ksh", "mksh", "pdksh", "csh", "tcsh", "fish"]);
const isNestedShellBin = (b) => NESTED_SHELL_BINS.has(b) || /^ksh\d*$/.test(b);
const RO_SCRIPT_RUNTIME_RE = /^(?:pythonw?[0-9.]*|pypy[0-9.]*|perl[0-9.]*|ruby[0-9.]*|node(?:js)?[0-9.]*|php[0-9.]*|lua[0-9.]*|bun|deno)$/;
const RO_LOWER_V_VERSION_RE = /^(?:perl[0-9.]*|ruby[0-9.]*|node(?:js)?[0-9.]*|php[0-9.]*|lua[0-9.]*|bun|deno)$/;
const FIND_MUTATING_FLAGS = new Set(["-delete", "-exec", "-execdir", "-ok", "-okdir", "-fprint", "-fprint0", "-fprintf", "-fls"]);
const AWK_BINS = new Set(["awk", "gawk", "mawk", "nawk"]);
const RO_BLOCKED_ENV_KEYS = new Set([
  "PATH", "BASH_ENV", "ENV", "LD_PRELOAD", "LD_LIBRARY_PATH",
  "DYLD_INSERT_LIBRARIES", "DYLD_LIBRARY_PATH",
  "GIT_SSH_COMMAND", "GIT_SSH", "GIT_PAGER", "GIT_EDITOR",
  "GIT_CONFIG_PARAMETERS", "GIT_CONFIG_COUNT",
  "PAGER", "EDITOR", "VISUAL", "IFS", "CDPATH", "PROMPT_COMMAND",
  "SHELLOPTS", "BASHOPTS", "PYTHONSTARTUP", "PYTHONPATH",
  "NODE_OPTIONS", "PERL5OPT", "RUBYOPT",
]);
const RO_BLOCKED_WRAPPERS = new Set([
  "exec", "builtin", "source", ".", "su", "pkexec", "nsenter", "runuser", "chroot", "unshare", "flock", "strace",
]);
const SQL_CLIENT_BIN_RE = /^(?:psql|mysql|mariadb|sqlite3|clickhouse-client|mongosh|mongo|redis-cli|cqlsh|sqlcmd|isql|osql|duckdb|cockroach|impala-shell|beeline|sqlplus)(?:\d[\d.]*)?$/i;
const NON_SQL_TEXT_CMDS = new Set([
  "echo", "printf", "grep", "egrep", "fgrep", "rg", "ag", "ack",
  "sed", "gsed", "awk", "gawk", "mawk", "nawk", "cat", "head", "tail",
  "less", "more", "wc", "cut", "sort", "uniq", "tr", "diff", "comm", "ls", "find", "logger",
]);
const TOP_LEVEL_DANGER_DIRS = new Set([
  "/etc", "/var", "/usr", "/home", "/root", "/boot", "/opt", "/srv", "/lib", "/lib64", "/bin", "/sbin",
]);

function unwrapCommandWords(rawWords) {
  const list = rawWords.slice();
  const wrappers = [];
  const subShellCmds = [];
  const envKeys = [];
  let i = 0;
  for (let step = 0; step < 16 && i < list.length; step += 1) {
    while (i < list.length && SHELL_LEAD_KEYWORDS.has(list[i])) i += 1;
    while (i < list.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(list[i])) {
      envKeys.push(list[i].slice(0, list[i].indexOf("=")));
      i += 1;
    }
    if (i >= list.length) break;
    const word = list[i];
    const base = word.includes("/") ? path.posix.basename(word) : word;
    if (base === "exec") {
      let j = i + 1;
      while (j < list.length && list[j].startsWith("-")) {
        const fl = list[j];
        j += 1;
        if (fl === "--") break;
        if (fl === "-a" && j < list.length) j += 1;
      }
      wrappers.push("exec");
      i = j;
      continue;
    }
    if (base === "sudo" || base === "doas") {
      i += 1;
      let sawInteractive = false;
      while (i < list.length && list[i].startsWith("-")) {
        const fl = list[i];
        i += 1;
        if (fl === "--") break;
        if (fl === "--login" || fl === "--shell" || /^-[a-zA-Z]*[is][a-zA-Z]*$/.test(fl)) sawInteractive = true;
        if (SUDO_VALUE_FLAGS.has(fl) && i < list.length) i += 1;
      }
      if (sawInteractive) wrappers.push("sudo-shell");
      continue;
    }
    if (base === "command") {
      let j = i + 1;
      let lookupOnly = false;
      while (j < list.length && list[j].startsWith("-")) {
        const fl = list[j];
        j += 1;
        if (fl === "--") break;
        if (fl === "-v" || fl === "-V") lookupOnly = true;
      }
      if (lookupOnly) break;
      if (j < list.length) wrappers.push("command");
      i = j;
      continue;
    }
    if (base === "env") {
      let j = i + 1;
      while (j < list.length && list[j].startsWith("-")) {
        const fl = list[j];
        j += 1;
        if (fl === "--") break;
        if ((fl === "-S" || fl === "--split-string") && j < list.length) {
          const splitExtra = tokenizeShellWords(list[j]);
          list.splice(j, 1, ...splitExtra);
          continue;
        }
        if (fl.startsWith("--split-string=")) {
          const splitExtra = tokenizeShellWords(fl.slice("--split-string=".length));
          list.splice(j, 0, ...splitExtra);
          continue;
        }
        if (fl.startsWith("-S") && fl.length > 2) {
          const splitExtra = tokenizeShellWords(fl.slice(2));
          list.splice(j, 0, ...splitExtra);
          continue;
        }
        if (ENV_VALUE_FLAGS.has(fl) && j < list.length) j += 1;
      }
      while (j < list.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(list[j])) j += 1;
      if (j >= list.length) break;
      wrappers.push("env");
      i = j;
      continue;
    }
    if (base === "nohup" || base === "setsid" || base === "time") {
      i += 1;
      while (i < list.length && list[i].startsWith("-")) {
        const fl = list[i];
        i += 1;
        if (fl === "--") break;
      }
      if (base === "nohup" || base === "setsid") wrappers.push(base);
      continue;
    }
    if (base === "nice" || base === "ionice" || base === "stdbuf") {
      i += 1;
      while (i < list.length && list[i].startsWith("-")) {
        const fl = list[i];
        i += 1;
        if (fl === "--") break;
        if ((fl === "-n" || fl === "--adjustment" || fl === "-c" || fl === "-p" || fl === "-i" || fl === "-o" || fl === "-e") && i < list.length) {
          i += 1;
        }
      }
      continue;
    }
    if (base === "timeout") {
      let j = i + 1;
      let cleanOpts = true;
      while (j < list.length && list[j].startsWith("-")) {
        const fl = list[j];
        j += 1;
        if (fl === "--") break;
        if (TIMEOUT_VALUE_FLAGS.has(fl)) {
          if (j < list.length) j += 1;
          else { cleanOpts = false; break; }
          continue;
        }
        if (/^--(?:kill-after|signal)=/.test(fl) || /^-[ks].+$/.test(fl)) {
          continue;
        }
        if (fl === "--preserve-status" || fl === "--foreground" || fl === "-v" || fl === "--verbose") {
          continue;
        }
        cleanOpts = false;
      }
      const dur = j < list.length ? list[j] : "";
      if (!/^(?:(?:\d+(?:\.\d+)?|\.\d+)[smhd]?|inf(?:inity)?)$/i.test(dur)) cleanOpts = false;
      if (j < list.length) j += 1;
      if (j >= list.length) break;
      wrappers.push(cleanOpts ? "timeout-safe" : "timeout");
      i = j;
      continue;
    }
    if (base === "xargs") {
      let j = i + 1;
      while (j < list.length && list[j].startsWith("-")) {
        const fl = list[j];
        j += 1;
        if (fl === "--") break;
        if (XARGS_VALUE_FLAGS.has(fl) && j < list.length) j += 1;
      }
      wrappers.push("xargs");
      i = j;
      continue;
    }
    if (base === "builtin" && i + 1 < list.length) {
      wrappers.push("builtin");
      i += 1;
      continue;
    }
    if (base === "pkexec" && i + 1 < list.length) {
      let j = i + 1;
      while (j < list.length && list[j].startsWith("-")) {
        const fl = list[j]; j += 1;
        if (fl === "--") break;
        if (fl === "--user" && j < list.length) j += 1;
      }
      if (j < list.length) { wrappers.push("pkexec"); i = j; continue; }
    }
    if ((base === "su" || base === "runuser") && i + 1 < list.length) {
      let j = i + 1;
      let suCmd = "";
      while (j < list.length && list[j].startsWith("-")) {
        const fl = list[j]; j += 1;
        if (fl === "--" || fl === "-") break;
        if ((fl === "-c" || fl === "--command" || /^-[a-zA-Z]*c[a-zA-Z]*$/.test(fl)) && j < list.length) {
          suCmd = list[j]; j += 1; continue;
        }
        if (fl.startsWith("--command=")) { suCmd = fl.slice("--command=".length); continue; }
        if ((fl === "-s" || fl === "--shell" || fl === "-g" || fl === "-G" || fl === "-u" || fl === "--user") && j < list.length) j += 1;
      }
      wrappers.push(base);
      if (suCmd) { subShellCmds.push(suCmd); break; }
      if (j < list.length && /^(?:\d+|[a-z_][a-z0-9_.-]*)$/i.test(list[j]) && j + 1 < list.length) j += 1;
      if (j < list.length) { i = j; continue; }
      break;
    }
    if ((base === "nsenter" || base === "unshare") && i + 1 < list.length) {
      let j = i + 1;
      while (j < list.length && list[j].startsWith("-")) {
        const fl = list[j]; j += 1;
        if (fl === "--") break;
        if (!fl.includes("=") && /^-(?:t|m|u|i|n|p|C|U|r|w|S|G|R|f)$/.test(fl) && j < list.length && !list[j].startsWith("-") && (fl === "-t" || fl === "-S" || fl === "-G" || fl === "-r" || fl === "-w" || fl === "-R" || list[j].startsWith("/"))) j += 1;
      }
      if (j < list.length) { wrappers.push(base); i = j; continue; }
    }
    if (base === "chroot" && i + 1 < list.length) {
      let j = i + 1;
      while (j < list.length && list[j].startsWith("-")) { j += 1; }
      if (j + 1 < list.length) { wrappers.push("chroot"); i = j + 1; continue; }
    }
    if (base === "busybox" && i + 1 < list.length) {
      i += 1;
      continue;
    }
    if (isNestedShellBin(base)) {
      let j = i + 1;
      let hasCmdFlag = false;
      while (j < list.length && /^[-+]/.test(list[j]) && list[j].length > 1) {
        const fl = list[j];
        j += 1;
        if (fl === "--") break;
        if ((fl === "-o" || fl === "+o" || fl === "-O" || fl === "+O") && j < list.length) {
          j += 1;
          continue;
        }
        if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(fl)) {
          hasCmdFlag = true;
        }
      }
      if (hasCmdFlag && j < list.length) {
        subShellCmds.push(list[j]);
      }
      break;
    }
    if (base === "find") {
      for (let k = i + 1; k < list.length; k += 1) {
        if (list[k] === "-exec" || list[k] === "-execdir" || list[k] === "-ok" || list[k] === "-okdir") {
          const execTokens = [];
          for (let m = k + 1; m < list.length; m += 1) {
            if (list[m] === ";" || list[m] === "+") break;
            execTokens.push(list[m]);
          }
          if (execTokens.length > 0) subShellCmds.push(execTokens.join(" "));
        }
      }
      break;
    }
    break;
  }
  const cmd = i < list.length ? list[i] : "";
  const baseCmd = cmd ? (cmd.includes("/") ? path.posix.basename(cmd) : cmd) : "";
  const args = i < list.length ? list.slice(i + 1) : [];
  return { cmd, baseCmd, args, wrappers, subShellCmds, envKeys };
}

function normalizeDangerTarget(rawTarget) {
  const t = String(rawTarget || "").trim();
  if (!t) return "";
  const noWild = t.replace(/(?:\/+\*+)+\/*$/, (m) => (t.length === m.length ? "/" : ""));
  if (!noWild.startsWith("/")) return noWild;
  const norm = path.posix.normalize(noWild.replace(/\/+/g, "/")).replace(/\/+$/, "");
  return norm || "/";
}

function analyzeShellCommands(raw, depth = 0, out = []) {
  if (depth > 4) {
    out.depthExceeded = true;
    return out;
  }
  const segs = splitShellSegments(raw);
  for (const seg of segs) {
    const words = tokenizeShellWords(seg);
    if (words.length === 0) continue;
    const info = unwrapCommandWords(words);
    out.push(info);
    for (const sub of info.subShellCmds) {
      analyzeShellCommands(sub, depth + 1, out);
    }
  }
  return out;
}

/**
 * Check for unmistakably catastrophic or high-impact commands.
 */
function checkDangerousCommand(command) {
  const raw = String(command || "").trim();
  if (!raw) return { blocked: false, requiresConfirm: false, reason: "" };
  const flatRaw = raw.replace(/\r?\n+/g, "; ").replace(/[ \t]+/g, " ");
  if (/:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/.test(flatRaw)) {
    return { blocked: true, requiresConfirm: false, reason: "Fork bomb detected" };
  }
  const analyzed = analyzeShellCommands(raw);
  const rawBlockRedirRe = />\s*\/dev\/(?:sd|vd|xvd|hd|nvme|mmcblk|disk|dm-|mapper\/|md|loop|zvol\/)[a-z0-9._/-]*/i;
  if (rawBlockRedirRe.test(stripShellQuotes(raw))) {
    return { blocked: true, requiresConfirm: false, reason: "Raw block device redirect blocked" };
  }
  for (const info of analyzed) {
    for (const sub of info.subShellCmds) {
      if (rawBlockRedirRe.test(stripShellQuotes(sub))) {
        return { blocked: true, requiresConfirm: false, reason: "Raw block device redirect blocked" };
      }
    }
  }

  let confirmReason = analyzed.depthExceeded ? "Deeply nested shell command (>4 levels) requires confirmation" : "";
  const markConfirm = (reason) => { if (!confirmReason) confirmReason = reason; };

  for (const info of analyzed) {
    const baseLow = String(info.baseCmd || "").toLowerCase();
    if (!baseLow) continue;
    const args = info.args;

    if (baseLow === "rm") {
      let hasRF = false;
      let afterDash = false;
      const targets = [];
      for (const a of args) {
        if (!afterDash && a === "--") { afterDash = true; continue; }
        if (!afterDash && a.startsWith("-") && a.length > 1) {
          if (/^-[a-zA-Z]*[rRf]/.test(a) || a === "--recursive" || a === "--force") hasRF = true;
          continue;
        }
        targets.push(a);
      }
      if (hasRF) {
        for (const t of targets) {
          const nt = normalizeDangerTarget(t);
          if (nt === "/") {
            return { blocked: true, requiresConfirm: false, reason: "Catastrophic recursive delete on root '/'" };
          }
          if (TOP_LEVEL_DANGER_DIRS.has(nt)) {
            markConfirm("Recursive delete on top-level directory requires confirm_dangerous: true");
          }
        }
      }
      continue;
    }
    if (/^mkfs(?:\.[a-z0-9]+)?$/i.test(baseLow)) {
      return { blocked: true, requiresConfirm: false, reason: "Filesystem format (mkfs) blocked" };
    }
    if (baseLow === "wipefs") {
      return { blocked: true, requiresConfirm: false, reason: "Disk signature wipe (wipefs) blocked" };
    }
    if (baseLow === "dd" && args.some((a) => /^of=\/dev\/(?:sd|vd|xvd|hd|nvme|mmcblk|disk)/i.test(a))) {
      return { blocked: true, requiresConfirm: false, reason: "Raw block device overwrite (dd) blocked" };
    }
    if (baseLow === "chmod" || baseLow === "chown") {
      let hasRec = false;
      let hasRef = false;
      let afterDash = false;
      const pos = [];
      for (const a of args) {
        if (!afterDash && a === "--") { afterDash = true; continue; }
        if (!afterDash && a.startsWith("-") && a.length > 1) {
          if (/^-[a-zA-Z]*R/.test(a) || a === "--recursive") hasRec = true;
          if (a === "--reference" || a.startsWith("--reference=")) hasRef = true;
          continue;
        }
        pos.push(a);
      }
      if (hasRec) {
        const targets = hasRef ? pos : pos.slice(1);
        if (baseLow === "chmod" && !hasRef && /^0{3,4}$/.test(pos[0] || "") && targets.some((t) => normalizeDangerTarget(t) === "/")) {
          return { blocked: true, requiresConfirm: false, reason: "Catastrophic chmod 000 on '/'" };
        }
        if (baseLow === "chown" && targets.some((t) => normalizeDangerTarget(t) === "/")) {
          return { blocked: true, requiresConfirm: false, reason: "Catastrophic recursive chown on '/'" };
        }
      }
      continue;
    }

    if (baseLow === "reboot" || baseLow === "shutdown" || baseLow === "poweroff" || baseLow === "halt") {
      markConfirm("Server reboot/shutdown requires confirm_dangerous: true");
    } else if (baseLow === "init" || baseLow === "telinit") {
      const { sub } = extractSubcommandSkippingFlags(args, null);
      if (sub === "0" || sub === "6") markConfirm("System runlevel 0/6 requires confirm_dangerous: true");
    } else if (baseLow === "systemctl") {
      const { sub, rest } = extractSubcommandSkippingFlags(args, RO_SYSTEMCTL_VALUE_FLAGS);
      if (sub === "reboot" || sub === "poweroff" || sub === "halt" || sub === "kexec") {
        markConfirm("System reboot/poweroff requires confirm_dangerous: true");
      } else if (sub === "stop" || sub === "disable" || sub === "mask") {
        if (rest.some((u) => !u.startsWith("-") && /^(?:ssh|sshd)(?:\.service|\.socket)?$/i.test(u))) {
          markConfirm("Stopping/disabling SSH daemon may lock out server access");
        }
      }
    } else if (baseLow === "service") {
      const { sub: unit, rest } = extractSubcommandSkippingFlags(args, null);
      const { sub: act } = extractSubcommandSkippingFlags(rest, null);
      if (/^(?:ssh|sshd)$/i.test(unit) && /^(?:stop|disable|mask)$/i.test(act)) {
        markConfirm("Stopping/disabling SSH daemon may lock out server access");
      }
    } else if (baseLow === "iptables" || baseLow === "ip6tables") {
      for (let k = 0; k < args.length; k += 1) {
        const a = args[k];
        if (a === "--") break;
        if (/^-[a-zA-Z]*[FX]/.test(a) || a === "--flush" || a === "--delete-chain") {
          markConfirm("Flushing firewall rules may cut off connectivity");
          break;
        }
        if (a === "-P" || a === "--policy") {
          const target = String(args[k + 2] || "").toUpperCase();
          if (target === "DROP" || target === "REJECT") {
            markConfirm("Setting restrictive default firewall policy may cut off connectivity");
            break;
          }
          k += 2;
        }
      }
    } else if (baseLow === "nft") {
      const { sub, rest } = extractSubcommandSkippingFlags(args, new Set(["-f", "--file", "-I", "--includepath"]));
      if (sub.toLowerCase() === "flush" && String(rest[0] || "").toLowerCase() === "ruleset") {
        markConfirm("Flushing nftables ruleset may cut off connectivity");
      }
    } else if (baseLow === "ufw") {
      const { sub } = extractSubcommandSkippingFlags(args, null);
      if (sub.toLowerCase() === "reset" || sub.toLowerCase() === "disable") {
        markConfirm("Resetting/disabling UFW firewall requires confirm_dangerous: true");
      }
    } else if (baseLow === "docker" || baseLow === "podman") {
      const { sub, rest } = extractSubcommandSkippingFlags(args, RO_DOCKER_VALUE_FLAGS);
      if (sub === "system") {
        const inner = extractSubcommandSkippingFlags(rest, null);
        if (inner.sub === "prune" && inner.rest.some((a) => a === "--all" || a === "--volumes" || /^-[a-zA-Z]*a/.test(a))) {
          markConfirm("docker system prune -a/--volumes requires confirm_dangerous: true");
        }
      }
    } else if (!NON_SQL_TEXT_CMDS.has(baseLow) || analyzed.some((a) => SQL_CLIENT_BIN_RE.test(String(a.baseCmd || "")))) {
      const joined = [info.baseCmd].concat(args).join(" ");
      if (/\b(?:DROP\s+(?:DATABASE|SCHEMA)|TRUNCATE\s+TABLE)\b/i.test(joined)) {
        markConfirm("Destructive SQL (DROP DATABASE/SCHEMA or TRUNCATE) requires confirm_dangerous: true");
      }
    }
  }

  if (confirmReason) {
    return { blocked: false, requiresConfirm: true, reason: confirmReason };
  }
  return { blocked: false, requiresConfirm: false, reason: "" };
}

/**
 * Heuristic read-only guard enforced inside MCP whenever a host has `readOnly: true` or `readOnlyAll: true`.
 */
const RO_GIT_VALUE_FLAGS = new Set([
  "-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env", "--exec-path", "--list-cmds",
]);
const RO_GIT_DANGEROUS_CFG_RE = /^(?:core\.(?:pager|sshcommand|fsmonitor|editor|hookspath|askpass)|alias\.|credential\.helper|diff\.external)/i;
const RO_GIT_MUTATING_SUBS = new Set([
  "commit", "push", "pull", "fetch", "merge", "rebase", "reset", "checkout", "switch",
  "clean", "cherry-pick", "revert", "apply", "am", "add", "rm", "mv", "restore",
  "clone", "init", "gc", "prune", "update-ref", "filter-branch", "replace",
]);
const RO_SYSTEMCTL_VALUE_FLAGS = new Set([
  "-H", "--host", "-M", "--machine", "-t", "--type", "--state", "-p", "--property",
  "-n", "--lines", "-o", "--output", "--root", "--image", "-s", "--signal",
  "--kill-who", "--kill-whom", "--what", "--timestamp", "--preset-mode", "--check-inhibitors",
]);
const RO_SYSTEMCTL_MUTATING_SUBS = new Set([
  "start", "stop", "restart", "reload", "try-restart", "reload-or-restart", "try-reload-or-restart",
  "enable", "disable", "reenable", "preset", "preset-all", "mask", "unmask", "link", "revert",
  "add-wants", "add-requires", "daemon-reload", "daemon-reexec", "edit", "set-property",
  "set-default", "isolate", "reset-failed", "reboot", "poweroff", "halt", "kexec",
  "suspend", "hibernate", "hybrid-sleep", "kill", "clean", "freeze", "thaw",
  "import-environment", "unset-environment", "set-environment",
]);
const RO_DOCKER_VALUE_FLAGS = new Set([
  "-H", "--host", "-c", "--context", "--config", "-l", "--log-level",
  "--tlscacert", "--tlscert", "--tlskey", "--identity", "--url", "--connection",
  "--root", "--runroot", "--storage-driver", "--storage-opt", "--cgroup-manager",
  "--events-backend", "--hooks-dir", "--namespace", "--network-cmd-path", "--runtime",
]);
const RO_DOCKER_COMPOSE_VALUE_FLAGS = new Set([
  "-f", "--file", "-p", "--project-name", "--env-file", "--profile", "--project-directory", "--ansi", "--progress",
]);
const RO_DOCKER_MUTATING_SUBS = new Set([
  "run", "create", "rm", "rmi", "stop", "start", "restart", "kill", "pause", "unpause",
  "build", "buildx", "pull", "push", "exec", "attach", "cp", "rename", "update", "prune",
  "commit", "import", "load", "save", "tag", "login", "logout", "deploy",
]);
const RO_DOCKER_COMPOUND_MUTATING = {
  system: new Set(["prune", "reset", "renumber", "migrate"]),
  volume: new Set(["rm", "remove", "create", "prune", "import", "reload"]),
  network: new Set(["rm", "remove", "create", "prune", "connect", "disconnect", "reload"]),
  compose: new Set(["up", "down", "start", "stop", "restart", "rm", "pull", "push", "build", "create", "exec", "run", "kill", "pause", "unpause", "cp"]),
  container: new Set(["run", "create", "rm", "stop", "start", "restart", "kill", "pause", "unpause", "exec", "attach", "cp", "rename", "update", "prune", "commit"]),
  image: new Set(["rm", "remove", "rmi", "build", "pull", "push", "prune", "import", "load", "save", "tag"]),
  service: new Set(["create", "rm", "remove", "update", "scale", "rollback"]),
  stack: new Set(["deploy", "up", "rm", "remove", "down"]),
};

function extractSubcommandSkippingFlags(args, valueFlags) {
  let i = 0;
  while (i < args.length) {
    const a = args[i];
    if (a === "--") {
      i += 1;
      break;
    }
    if (a.startsWith("-") && a.length > 1) {
      if (a.includes("=")) {
        i += 1;
        continue;
      }
      if (valueFlags && valueFlags.has(a)) {
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }
    return { sub: a, rest: args.slice(i + 1) };
  }
  return i < args.length ? { sub: args[i], rest: args.slice(i + 1) } : { sub: "", rest: [] };
}

function hasSedWriteCommand(script) {
  const s = String(script || "");
  const len = s.length;
  let i = 0;
  while (i < len) {
    while (i < len && /[\s;{}]/.test(s[i])) i += 1;
    if (i >= len) break;
    if (s[i] === "#") {
      while (i < len && s[i] !== "\n") i += 1;
      continue;
    }
    // Skip optional sed address / address range (digits, $, /regex/, \XregexX, comma, !)
    let addrLoop = true;
    while (addrLoop && i < len) {
      addrLoop = false;
      while (i < len && (s[i] === " " || s[i] === "\t" || s[i] === "!")) i += 1;
      if (i < len && s[i] >= "0" && s[i] <= "9") {
        while (i < len && s[i] >= "0" && s[i] <= "9") i += 1;
        addrLoop = true;
      } else if (i < len && (s[i] === "$" || s[i] === "+" || s[i] === "~")) {
        i += 1;
        addrLoop = true;
      } else if (i < len && (s[i] === "/" || (s[i] === "\\" && i + 1 < len))) {
        const delim = s[i] === "\\" ? s[++i] : "/";
        i += 1;
        while (i < len) {
          if (s[i] === "\\") { i += 2; continue; }
          if (s[i] === delim) { i += 1; break; }
          i += 1;
        }
        while (i < len && (s[i] === "I" || s[i] === "i" || s[i] === "M" || s[i] === "m")) i += 1;
        addrLoop = true;
      }
      while (i < len && (s[i] === " " || s[i] === "\t")) i += 1;
      if (i < len && s[i] === ",") {
        i += 1;
        addrLoop = true;
      }
    }
    while (i < len && (s[i] === " " || s[i] === "\t" || s[i] === "!")) i += 1;
    if (i >= len) break;
    const cmd = s[i];
    if (cmd === "{" || cmd === "}" || cmd === ";") {
      i += 1;
      continue;
    }
    if (cmd === "w" || cmd === "W" || cmd === "e") return true;
    if ((cmd === "s" || cmd === "y") && i + 1 < len && !/\s/.test(s[i + 1])) {
      const delim = s[i + 1];
      i += 2;
      let parts = 0;
      while (i < len && parts < 2) {
        if (s[i] === "\\") { i += 2; continue; }
        if (s[i] === delim) { parts += 1; i += 1; continue; }
        i += 1;
      }
      while (i < len && s[i] !== ";" && s[i] !== "}" && s[i] !== "\n") {
        if (cmd === "s" && (s[i] === "w" || s[i] === "W" || s[i] === "e")) return true;
        i += 1;
      }
      continue;
    }
    // Advance to next sed command separator (a/i/c/r/R/b/t/l/p/d/etc.)
    if (cmd === "a" || cmd === "i" || cmd === "c") {
      while (i < len) {
        if (s[i] === "\\" && i + 1 < len && s[i + 1] === "\n") { i += 2; continue; }
        if (s[i] === "\n") { i += 1; break; }
        i += 1;
      }
      continue;
    }
    while (i < len && s[i] !== ";" && s[i] !== "}" && s[i] !== "\n") i += 1;
  }
  return false;
}

function hasAwkUnsafeAction(args) {
  const toks = Array.isArray(args) ? args : [];
  let prog = "";
  let afterDoubleDash = false;
  for (let ti = 0; ti < toks.length; ti += 1) {
    const tk = String(toks[ti] || "");
    if (!afterDoubleDash && tk === "--") { afterDoubleDash = true; continue; }
    if (!afterDoubleDash && tk.startsWith("-") && tk.length > 1) {
      if (tk === "-f" || tk === "--file" || tk === "-i" || tk === "--include" || tk === "-l" || tk === "--load" ||
          tk === "-E" || tk === "--exec" || /^(?:-[filE].+|--(?:file|include|load|exec)=)/.test(tk)) {
        return true;
      }
      if ((tk === "-v" || tk === "--assign" || tk === "-F" || tk === "--field-separator") && ti + 1 < toks.length) {
        ti += 1;
        continue;
      }
      continue;
    }
    prog = tk;
    break;
  }
  const s = prog;
  const len = s.length;
  let clean = "";
  let prevNonWs = "";
  const regexAllowedAfter = new Set(["", "(", "[", "{", ";", ",", "=", "!", "~", "?", ":", "&", "|", "\n"]);
  for (let i = 0; i < len; i += 1) {
    const ch = s[i];
    if (ch === '"') {
      clean += '""';
      prevNonWs = '"';
      i += 1;
      while (i < len) {
        if (s[i] === "\\") { i += 2; continue; }
        if (s[i] === '"') break;
        i += 1;
      }
      continue;
    }
    if (ch === "/" && regexAllowedAfter.has(prevNonWs)) {
      clean += "//";
      prevNonWs = "/";
      i += 1;
      let inClass = false;
      while (i < len) {
        if (s[i] === "\\") { i += 2; continue; }
        if (s[i] === "[") { inClass = true; i += 1; continue; }
        if (s[i] === "]") { inClass = false; i += 1; continue; }
        if (s[i] === "/" && !inClass) break;
        i += 1;
      }
      continue;
    }
    if (ch === "#") {
      while (i < len && s[i] !== "\n") i += 1;
      if (i < len) { clean += "\n"; prevNonWs = "\n"; }
      continue;
    }
    clean += ch;
    if (!/\s/.test(ch)) prevNonWs = ch;
  }
  if (/\|&/.test(clean) || /\bsystem\s*\(/.test(clean) || /\|\s*getline\b|\bgetline\b[^;\n}]*</.test(clean)) {
    return true;
  }
  const printRe = /\b(?:print|printf)\b/g;
  let pm;
  while ((pm = printRe.exec(clean)) !== null) {
    let depth = 0;
    for (let i = pm.index + pm[0].length; i < clean.length; i += 1) {
      const ch = clean[i];
      if (ch === "(") { depth += 1; continue; }
      if (ch === ")") { if (depth > 0) depth -= 1; continue; }
      if (depth === 0) {
        if (ch === ";" || ch === "}" || ch === "\n") break;
        if (ch === ">") {
          if (clean[i + 1] === "=") { i += 1; continue; }
          return true;
        }
        if (ch === "|") {
          if (clean[i + 1] === "|") { i += 1; continue; }
          return true;
        }
      }
    }
  }
  return false;
}

const RO_APT_VALUE_FLAGS = new Set(["-o", "-c", "-t", "--option", "--config-file", "--target-release", "--default-release", "-a", "--host-architecture"]);
const RO_APT_MUTATING_SUBS = new Set(["install", "reinstall", "remove", "purge", "upgrade", "full-upgrade", "dist-upgrade", "autoremove", "autopurge", "update", "clean", "autoclean", "build-dep", "mark", "satisfy", "edit-sources", "dselect-upgrade"]);
const RO_PKG_VALUE_FLAGS = new Set(["-c", "--config", "--enablerepo", "--disablerepo", "--releasever", "--installroot", "-p", "--root", "-R", "--repo", "-t", "--type"]);
const RO_PKG_MUTATING_SUBS = new Set(["install", "reinstall", "remove", "erase", "purge", "upgrade", "update", "dist-upgrade", "distro-sync", "autoremove", "downgrade", "add", "del", "fix", "clean", "groupinstall", "groupremove", "localinstall", "refresh", "dup", "up", "in", "rm", "uninstall", "link", "unlink", "tap", "untap", "revert", "enable", "disable", "set"]);
const RO_PIP_VALUE_FLAGS = new Set(["-c", "--constraint", "-e", "--editable", "-r", "--requirement", "-t", "--target", "--platform", "--python-version", "--implementation", "--abi", "--root", "--prefix", "--src", "-i", "--index-url", "--extra-index-url", "-f", "--find-links", "--cache-dir", "--log", "--proxy", "--retries", "--timeout", "--cert", "--client-cert", "--python", "-C", "--config-settings"]);
const RO_NODE_PKG_VALUE_FLAGS = new Set(["--prefix", "-C", "--cwd", "--dir", "--registry", "--userconfig", "--globalconfig", "--cache", "--loglevel", "-w", "--workspace"]);
const RO_NODE_PKG_MUTATING_SUBS = new Set(["install", "i", "ci", "uninstall", "remove", "rm", "un", "update", "up", "upgrade", "add", "link", "unlink", "publish", "unpublish", "deprecate", "set", "init", "create", "exec", "run", "run-script", "start", "stop", "restart", "rebuild", "prune", "dedupe"]);
const RO_SUPERVISOR_VALUE_FLAGS = new Set(["-c", "--configuration", "-s", "--serverurl", "-u", "--username", "-p", "--password", "-r", "--history-file"]);
const RO_PM2_VALUE_FLAGS = new Set(["-n", "--name", "--namespace", "-u", "--user", "--uid", "--gid"]);

function checkReadOnlyCommand(command) {
  const raw = String(command || "").trim();
  if (!raw) return { allowed: true, reason: "" };
  const unquoted = stripShellQuotes(raw);
  if (/(?:^|[^\\])(?:\\\\)*(?:\$\(|`)/.test(unquoted)) {
    return { allowed: false, reason: "Command substitution ($(...) or backticks) is blocked in Read-Only mode" };
  }
  const norm = normalizeShellForGuard(unquoted);

  // Allow safe fd redirects like 2>/dev/null, 2>&1, >/dev/null; anchor end so >/dev/null.txt is never stripped
  const withoutSafeRedir = unquoted
    .replace(/(?:^|\s)&?>>?\s*\/dev\/null(?=$|[\s;&|)])/g, " ")
    .replace(/(?:\b[0-2])?>>?\s*\/dev\/null(?=$|[\s;&|)])/g, "")
    .replace(/\b2>&1(?=$|[\s;&|)])/g, "")
    .replace(/\b1>&2(?=$|[\s;&|)])/g, "");
  if (/(?:^|[^\\])(?:\\\\)*\$'/.test(raw)) {
    return { allowed: false, reason: "ANSI-C ($'...') quoting is blocked in Read-Only mode" };
  }
  if (/(?:^|[^\\])(?:\\\\)*<</.test(unquoted)) {
    return { allowed: false, reason: "Shell heredoc/here-string (<<) is blocked in Read-Only mode" };
  }
  if (/(?:^|[^\\])(?:\\\\)*<>/.test(unquoted)) {
    return { allowed: false, reason: "Shell read-write redirection (<>) is blocked in Read-Only mode" };
  }
  // Allow numeric fd duplication like >&1 / >&2 / >&-, but block Bash >&/path file redirections!
  if (/(?:^|[^<])(?:&>>?|>>?)(?!&(?:[0-9]+|-)(?:$|[\s;&|)]))/.test(withoutSafeRedir)) {
    return { allowed: false, reason: "Shell output redirection is blocked in Read-Only mode" };
  }

  const analyzed = analyzeShellCommands(raw);
  for (const info of analyzed) {
    const blockedWrapper = info.wrappers.find((w) => w !== "timeout-safe");
    if (blockedWrapper) {
      return {
        allowed: false,
        reason: blockedWrapper === "sudo-shell"
          ? "Interactive sudo shell is blocked in Read-Only mode"
          : `Execution wrapper '${blockedWrapper}' is blocked in Read-Only mode`,
      };
    }
    if (Array.isArray(info.envKeys)) {
      const badEnv = info.envKeys.find((k) => RO_BLOCKED_ENV_KEYS.has(k));
      if (badEnv) {
        return { allowed: false, reason: `Environment variable '${badEnv}' is blocked in Read-Only mode` };
      }
    }
    const baseLow = String(info.baseCmd || "").toLowerCase();
    const isVersionOnly = info.args.length === 1 && (
      info.args[0] === "--version" ||
      info.args[0] === "-V" ||
      (info.args[0] === "-v" && RO_LOWER_V_VERSION_RE.test(baseLow))
    );
    if (RO_BLOCKED_WRAPPERS.has(baseLow)) {
      return { allowed: false, reason: `Execution wrapper/builtin '${info.baseCmd}' is blocked in Read-Only mode` };
    }
    if (baseLow === "timeout" && !isVersionOnly) {
      return { allowed: false, reason: "Execution wrapper 'timeout' without a valid duration and command is blocked in Read-Only mode" };
    }
    if (info.subShellCmds.length > 0 || (isNestedShellBin(baseLow) && !isVersionOnly)) {
      return { allowed: false, reason: "Nested shell execution blocked in Read-Only mode" };
    }
    if (info.baseCmd === "find" && info.args.some((a) => FIND_MUTATING_FLAGS.has(a))) {
      return { allowed: false, reason: "find -delete/-exec/-execdir/-ok flag blocked in Read-Only mode" };
    }
    if (AWK_BINS.has(info.baseCmd)) {
      if (hasAwkUnsafeAction(info.args)) {
        return { allowed: false, reason: "awk system()/getline pipe/redirection blocked in Read-Only mode" };
      }
    }
    if (baseLow === "tcpdump") {
      for (const a of info.args) {
        if (a === "--") break;
        if (/^-[a-zA-Z]*[wCWz]/.test(a)) {
          return { allowed: false, reason: "tcpdump file write/post-rotate flag (-w/-C/-W/-z) blocked in Read-Only mode" };
        }
      }
    } else if (baseLow === "git") {
      for (let k = 0; k < info.args.length; k += 1) {
        const a = info.args[k];
        if (a === "--") break;
        if (a === "--config-env" || a.startsWith("--config-env=")) {
          return { allowed: false, reason: "git --config-env override blocked in Read-Only mode" };
        }
        if (a === "-c" && k + 1 < info.args.length && RO_GIT_DANGEROUS_CFG_RE.test(info.args[k + 1])) {
          return { allowed: false, reason: "git -c command/hook override blocked in Read-Only mode" };
        }
        if (a.startsWith("-c") && a.length > 2 && RO_GIT_DANGEROUS_CFG_RE.test(a.slice(2))) {
          return { allowed: false, reason: "git -c command/hook override blocked in Read-Only mode" };
        }
      }
      const { sub, rest } = extractSubcommandSkippingFlags(info.args, RO_GIT_VALUE_FLAGS);
      if (RO_GIT_MUTATING_SUBS.has(sub)) {
        return { allowed: false, reason: "git write operation blocked in Read-Only mode" };
      }
      if (sub === "config") {
        const hasRead = rest.some((a) => /^(?:-l|--list|--get|--get-all|--get-regexp|--get-urlmatch)$/.test(a));
        const hasWrite = rest.some((a) => /^(?:-e|--edit|--unset|--unset-all|--add|--replace-all|--remove-section|--rename-section|--set|--set-all)$/.test(a));
        if (hasWrite || !hasRead) {
          return { allowed: false, reason: "git config write operation blocked in Read-Only mode" };
        }
      }
      if (sub === "stash" && (rest.length === 0 || /^(?:pop|drop|clear|apply|push|save|branch|store)$/.test(rest[0]))) {
        return { allowed: false, reason: "git write operation blocked in Read-Only mode" };
      }
      if (sub === "branch") {
        const brValFlags = new Set(["--sort", "--format", "--color", "--column", "--abbrev", "--contains", "--no-contains", "--merged", "--no-merged", "--points-at"]);
        const hasListFlag = rest.some((a) => /^-[a-zA-Z]*l/.test(a) || /^--(?:list|show-current|contains|no-contains|merged|no-merged|points-at)(?:=|$)/.test(a));
        const hasMutFlag = rest.some((a) => /^-[a-zA-Z]*[dDmMcCfut]/.test(a) || /^--(?:delete|move|copy|force|set-upstream-to|unset-upstream|edit-description|track)(?:=|$)/.test(a));
        const hasPos = Boolean(extractSubcommandSkippingFlags(rest, brValFlags).sub);
        if (hasMutFlag || (!hasListFlag && hasPos)) {
          return { allowed: false, reason: "git write operation blocked in Read-Only mode" };
        }
      }
      if (sub === "tag") {
        const tagValFlags = new Set(["--sort", "--format", "--color", "--column", "--contains", "--no-contains", "--merged", "--no-merged", "--points-at"]);
        const hasListOrVerify = rest.some((a) => /^-[a-zA-Z]*[lv]/.test(a) || /^--(?:list|verify|contains|no-contains|merged|no-merged|points-at)(?:=|$)/.test(a));
        const hasMutFlag = rest.some((a) => /^-[a-zA-Z]*[dfsaumF]/.test(a) || /^--(?:delete|force|sign|annotate|local-user|message|file)(?:=|$)/.test(a));
        const hasPos = Boolean(extractSubcommandSkippingFlags(rest, tagValFlags).sub);
        if (hasMutFlag || (!hasListOrVerify && hasPos)) {
          return { allowed: false, reason: "git write operation blocked in Read-Only mode" };
        }
      }
      if (sub === "remote") {
        const innerRemote = extractSubcommandSkippingFlags(rest, null);
        if (/^(?:add|rename|remove|rm|set-head|set-branches|set-url|prune|update)$/.test(innerRemote.sub)) {
          return { allowed: false, reason: "git write operation blocked in Read-Only mode" };
        }
      }
    } else if (baseLow === "systemctl") {
      const { sub } = extractSubcommandSkippingFlags(info.args, RO_SYSTEMCTL_VALUE_FLAGS);
      if (RO_SYSTEMCTL_MUTATING_SUBS.has(sub)) {
        return { allowed: false, reason: "systemctl state change blocked in Read-Only mode" };
      }
    } else if (baseLow === "service") {
      const { rest } = extractSubcommandSkippingFlags(info.args, null);
      const { sub: act } = extractSubcommandSkippingFlags(rest, null);
      if (/^(?:start|stop|restart|reload|force-reload|try-restart)$/.test(act)) {
        return { allowed: false, reason: "service state change blocked in Read-Only mode" };
      }
    } else if (baseLow === "supervisorctl") {
      const { sub } = extractSubcommandSkippingFlags(info.args, RO_SUPERVISOR_VALUE_FLAGS);
      if (/^(?:start|stop|restart|reload|reread|update|add|remove|clear|shutdown|signal)$/.test(sub)) {
        return { allowed: false, reason: "supervisorctl state change blocked in Read-Only mode" };
      }
    } else if (baseLow === "pm2") {
      const { sub } = extractSubcommandSkippingFlags(info.args, RO_PM2_VALUE_FLAGS);
      if (/^(?:start|stop|restart|reload|gracefulReload|delete|del|kill|save|flush|resurrect|reset|scale|update|install|uninstall|set|unset|startup|unstartup|deploy)$/.test(sub)) {
        return { allowed: false, reason: "pm2 state change blocked in Read-Only mode" };
      }
    } else if (baseLow === "apt" || baseLow === "apt-get") {
      const { sub } = extractSubcommandSkippingFlags(info.args, RO_APT_VALUE_FLAGS);
      if (RO_APT_MUTATING_SUBS.has(sub)) {
        return { allowed: false, reason: "Package manager mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "dpkg") {
      for (const a of info.args) {
        if (a === "--") break;
        if (/^-[a-zA-Z]*[irPABE]/.test(a) || /^--(?:install|unpack|record-avail|configure|triggers-only|remove|purge|update-avail|merge-avail|clear-avail|forget-old-unavail|set-selections|clear-selections|add-architecture|remove-architecture)(?:=|$)/.test(a)) {
          return { allowed: false, reason: "Package manager mutation blocked in Read-Only mode" };
        }
      }
    } else if (baseLow === "pacman") {
      for (const a of info.args) {
        if (a === "--") break;
        if (/^-[a-zA-Z]*[SRU]/.test(a) || /^--(?:sync|remove|upgrade)(?:=|$)/.test(a)) {
          return { allowed: false, reason: "Package manager mutation blocked in Read-Only mode" };
        }
      }
    } else if (baseLow === "yum" || baseLow === "dnf" || baseLow === "apk" || baseLow === "zypper" || baseLow === "brew" || baseLow === "snap") {
      const { sub } = extractSubcommandSkippingFlags(info.args, RO_PKG_VALUE_FLAGS);
      if (RO_PKG_MUTATING_SUBS.has(sub)) {
        return { allowed: false, reason: "Package manager mutation blocked in Read-Only mode" };
      }
    } else if (/^pip[0-9.]*$/.test(baseLow)) {
      const { sub, rest } = extractSubcommandSkippingFlags(info.args, RO_PIP_VALUE_FLAGS);
      if (sub === "install" || sub === "uninstall" || sub === "download" || sub === "wheel" || (sub === "cache" && !/^(?:dir|info|list)$/.test(rest[0] || ""))) {
        return { allowed: false, reason: "Runtime package mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "npm" || baseLow === "yarn" || baseLow === "pnpm") {
      const { sub, rest } = extractSubcommandSkippingFlags(info.args, RO_NODE_PKG_VALUE_FLAGS);
      if (RO_NODE_PKG_MUTATING_SUBS.has(sub) || (sub === "audit" && rest.includes("fix"))) {
        return { allowed: false, reason: "Runtime package mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "cargo") {
      const { sub } = extractSubcommandSkippingFlags(info.args, new Set(["--manifest-path", "--target-dir", "-C", "--color", "--config", "-Z"]));
      if (/^(?:install|uninstall|add|remove|rm|update|upgrade|publish|yank|clean|fix|init|new|run|build|test)$/.test(sub)) {
        return { allowed: false, reason: "Runtime package mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "go") {
      const { sub } = extractSubcommandSkippingFlags(info.args, new Set(["-C"]));
      if (/^(?:install|get|run|build|generate|clean|fmt|fix|work|test)$/.test(sub)) {
        return { allowed: false, reason: "Runtime package mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "docker-compose") {
      const { sub } = extractSubcommandSkippingFlags(info.args, RO_DOCKER_COMPOSE_VALUE_FLAGS);
      if (RO_DOCKER_COMPOUND_MUTATING.compose.has(sub)) {
        return { allowed: false, reason: "docker-compose mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "docker" || baseLow === "podman") {
      const { sub, rest } = extractSubcommandSkippingFlags(info.args, RO_DOCKER_VALUE_FLAGS);
      if (RO_DOCKER_MUTATING_SUBS.has(sub)) {
        return { allowed: false, reason: `${baseLow} mutation blocked in Read-Only mode` };
      }
      if (Object.prototype.hasOwnProperty.call(RO_DOCKER_COMPOUND_MUTATING, sub)) {
        const subFlags = sub === "compose" ? RO_DOCKER_COMPOSE_VALUE_FLAGS : null;
        const inner = extractSubcommandSkippingFlags(rest, subFlags);
        if (RO_DOCKER_COMPOUND_MUTATING[sub].has(inner.sub)) {
          return { allowed: false, reason: `${baseLow} mutation blocked in Read-Only mode` };
        }
      }
    } else if (baseLow === "iptables" || baseLow === "ip6tables") {
      let hasList = false;
      let safe = true;
      for (let k = 0; k < info.args.length; k += 1) {
        const a = info.args[k];
        if (a === "--") break;
        if (a === "-t" || a === "--table" || a === "-w" || a === "--wait" || a === "-W" || a === "--wait-interval") {
          if (a === "-t" || a === "--table") k += 1;
          else if (k + 1 < info.args.length && /^\d+$/.test(info.args[k + 1])) k += 1;
          continue;
        }
        if (/^--(?:table|wait|wait-interval)=/.test(a)) continue;
        if (a === "--list" || a === "--list-rules") { hasList = true; continue; }
        if (a === "--numeric" || a === "--verbose" || a === "--exact" || a === "--line-numbers" || a === "--version" || a === "-V") {
          if (a === "--version" || a === "-V") hasList = true;
          continue;
        }
        if (/^-[LSnvx46]+$/.test(a)) {
          if (a.includes("L") || a.includes("S")) hasList = true;
          continue;
        }
        if (a.startsWith("-")) { safe = false; break; }
      }
      if (!safe || !hasList) {
        return { allowed: false, reason: "Firewall mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "firewall-cmd") {
      let hasRead = false;
      let safe = info.args.length > 0;
      for (let k = 0; k < info.args.length; k += 1) {
        const a = info.args[k];
        if (a === "--zone") { k += 1; continue; }
        if (a.startsWith("--zone=") || a === "--permanent") continue;
        if (a === "--state" || a === "--version" || a === "-V" || /^--(?:get|list|query|info)-/.test(a)) {
          hasRead = true;
          continue;
        }
        safe = false;
        break;
      }
      if (!safe || !hasRead) {
        return { allowed: false, reason: "Firewall mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "ufw" || baseLow === "nft") {
      const { sub } = extractSubcommandSkippingFlags(info.args, baseLow === "nft" ? new Set(["-I", "--includepath"]) : null);
      const okSub = baseLow === "ufw"
        ? /^(?:status|show|version)$/.test(sub)
        : (sub === "list" && !info.args.some((a) => a === "-f" || a === "--file" || a === "-i" || a === "--interactive"));
      if (!okSub) {
        return { allowed: false, reason: "Firewall mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "crontab") {
      let hasList = false;
      let safe = true;
      for (let k = 0; k < info.args.length; k += 1) {
        const a = info.args[k];
        if (a === "-u" || a === "--user") {
          if (k + 1 >= info.args.length) { safe = false; break; }
          k += 1;
          continue;
        }
        if (a.startsWith("--user=")) continue;
        if (a === "-l") { hasList = true; continue; }
        safe = false;
        break;
      }
      if (!safe || !hasList) {
        return { allowed: false, reason: "crontab mutation blocked in Read-Only mode" };
      }
    } else if (baseLow === "gzip" || baseLow === "gunzip" || baseLow === "xz" || baseLow === "unxz" || baseLow === "bzip2" || baseLow === "bunzip2" || baseLow === "zstd" || baseLow === "unzstd") {
      let hasStdout = false;
      let hasDecomp = baseLow === "gunzip" || baseLow === "unxz" || baseLow === "bunzip2" || baseLow === "unzstd";
      let hasInspect = false;
      let hasUnsafe = false;
      for (const a of info.args) {
        if (a === "--") break;
        if (a === "--rm" || a === "-o" || a === "--output" || a.startsWith("--output=")) { hasUnsafe = true; break; }
        if (a === "--stdout" || a === "--to-stdout") { hasStdout = true; continue; }
        if (a === "--decompress" || a === "--uncompress") { hasDecomp = true; continue; }
        if (a === "--test" || a === "--list" || a === "--version" || a === "-V") { hasInspect = true; continue; }
        if (/^-[a-zA-Z0-9]+$/.test(a)) {
          if (baseLow === "zstd" && a.includes("o")) { hasUnsafe = true; break; }
          if (a.includes("c")) hasStdout = true;
          if (a.includes("d")) hasDecomp = true;
          if (a.includes("t") || a.includes("l")) hasInspect = true;
        }
      }
      const allowStream = baseLow === "gzip" ? hasStdout : (hasStdout && hasDecomp);
      if (hasUnsafe || (!hasInspect && !allowStream)) {
        return { allowed: false, reason: "Archive/transfer write blocked in Read-Only mode" };
      }
    } else if (baseLow === "curl") {
      for (let k = 0; k < info.args.length; k += 1) {
        const a = info.args[k];
        if (a === "--") break;
        if (a === "-o" || a === "--output") {
          const outTarget = info.args[++k];
          if (outTarget !== "/dev/null") {
            return { allowed: false, reason: "curl write/mutating option blocked in Read-Only mode" };
          }
          continue;
        }
        if (a.startsWith("--output=")) {
          if (a.slice("--output=".length) !== "/dev/null") {
            return { allowed: false, reason: "curl write/mutating option blocked in Read-Only mode" };
          }
          continue;
        }
        if (
          a === "-O" || a === "--remote-name" || a === "--remote-name-all" ||
          a === "-J" || a === "--remote-header-name" ||
          a === "-T" || a === "--upload-file" || a.startsWith("--upload-file=") ||
          a === "-d" || /^--data(?:-(?:raw|binary|urlencode|ascii))?(?:=|$)/.test(a) ||
          a === "--json" || a.startsWith("--json=") ||
          a === "-F" || /^--form(?:-string)?(?:=|$)/.test(a) ||
          a === "-c" || a === "--cookie-jar" || a.startsWith("--cookie-jar=") ||
          a === "-D" || a === "--dump-header" || a.startsWith("--dump-header=") ||
          a === "-K" || a === "--config" || a.startsWith("--config=") ||
          a === "-Q" || a === "--quote" || a.startsWith("--quote=") ||
          a === "--trace" || a.startsWith("--trace=") ||
          a === "--trace-ascii" || a.startsWith("--trace-ascii=") ||
          a === "--stderr" || a.startsWith("--stderr=") ||
          a === "--etag-save" || a.startsWith("--etag-save=") ||
          a === "--hsts" || a.startsWith("--hsts=") ||
          a === "--alt-svc" || a.startsWith("--alt-svc=")
        ) {
          return { allowed: false, reason: "curl write/mutating option blocked in Read-Only mode" };
        }
        if (a === "-X" || a === "--request") {
          const method = String(info.args[k + 1] || "").trim().toUpperCase();
          if (method !== "GET" && method !== "HEAD") {
            return { allowed: false, reason: "curl non-GET/HEAD request blocked in Read-Only mode" };
          }
          k += 1;
        } else if (a.startsWith("--request=")) {
          const method = a.slice("--request=".length).trim().toUpperCase();
          if (method !== "GET" && method !== "HEAD") {
            return { allowed: false, reason: "curl non-GET/HEAD request blocked in Read-Only mode" };
          }
        } else if (/^-[a-zA-Z]/.test(a)) {
          for (let ci = 1; ci < a.length; ci += 1) {
            const ch = a[ci];
            if (ch === "o") {
              const outTarget = ci + 1 < a.length ? a.slice(ci + 1) : info.args[++k];
              if (outTarget !== "/dev/null") {
                return { allowed: false, reason: "curl write/mutating option blocked in Read-Only mode" };
              }
              break;
            }
            if (ch === "X") {
              const method = String(ci + 1 < a.length ? a.slice(ci + 1) : (info.args[++k] || "")).trim().toUpperCase();
              if (method !== "GET" && method !== "HEAD") {
                return { allowed: false, reason: "curl non-GET/HEAD request blocked in Read-Only mode" };
              }
              break;
            }
            if ("OTdFcDJKQ".includes(ch)) {
              return { allowed: false, reason: "curl write/mutating option blocked in Read-Only mode" };
            }
            if ("HuwAebm".includes(ch)) break;
          }
        }
      }
    } else if (baseLow === "wget") {
      let stdoutOnly = false;
      let spider = false;
      for (let k = 0; k < info.args.length; k += 1) {
        const a = info.args[k];
        if (a === "--") break;
        if (a === "--spider") {
          spider = true;
          continue;
        }
        if (
          /^--(?:post|body)-/.test(a) ||
          a === "-P" || a === "--directory-prefix" || a.startsWith("--directory-prefix=") ||
          a === "-o" || a === "--output-file" || a.startsWith("--output-file=") ||
          a === "-a" || a === "--append-output" || a.startsWith("--append-output=") ||
          a === "--save-cookies" || a.startsWith("--save-cookies=") ||
          a === "--hsts-file" || a.startsWith("--hsts-file=") ||
          a === "--warc-file" || a.startsWith("--warc-file=") ||
          /^-[a-zA-Z]*[oa]/.test(a)
        ) {
          return { allowed: false, reason: "wget write/mutating option blocked in Read-Only mode" };
        }
        if (a === "--method") {
          const method = String(info.args[k + 1] || "").trim().toUpperCase();
          if (method !== "GET" && method !== "HEAD") {
            return { allowed: false, reason: "wget non-GET/HEAD request blocked in Read-Only mode" };
          }
          k += 1;
          continue;
        }
        if (a.startsWith("--method=")) {
          const method = a.slice("--method=".length).trim().toUpperCase();
          if (method !== "GET" && method !== "HEAD") {
            return { allowed: false, reason: "wget non-GET/HEAD request blocked in Read-Only mode" };
          }
          continue;
        }
        if (a === "-O" || a === "--output-document") {
          const outTarget = info.args[k + 1];
          if (outTarget !== "-") {
            return { allowed: false, reason: "wget file output blocked in Read-Only mode (use -O - for stdout)" };
          }
          stdoutOnly = true;
          k += 1;
          continue;
        }
        if (a.startsWith("--output-document=")) {
          if (a.slice("--output-document=".length) !== "-") {
            return { allowed: false, reason: "wget file output blocked in Read-Only mode (use -O - for stdout)" };
          }
          stdoutOnly = true;
          continue;
        }
        if (/^-[a-zA-Z]*O/.test(a)) {
          const oIdx = a.indexOf("O");
          const suffix = a.slice(oIdx + 1);
          const outTarget = suffix.length > 0 ? suffix : info.args[++k];
          if (outTarget !== "-") {
            return { allowed: false, reason: "wget file output blocked in Read-Only mode (use -O - for stdout)" };
          }
          stdoutOnly = true;
          continue;
        }
      }
      if (!stdoutOnly && !spider && info.args.some((a) => a && !a.startsWith("-"))) {
        return { allowed: false, reason: "wget writes files by default and is blocked in Read-Only mode (use -O - for stdout)" };
      }
    } else if (baseLow === "sed" || baseLow === "gsed") {
      const scripts = [];
      let sawExplicitScript = false;
      for (let k = 0; k < info.args.length; k += 1) {
        const a = info.args[k];
        if (a === "--") {
          if (!sawExplicitScript && k + 1 < info.args.length) scripts.push(info.args[k + 1]);
          break;
        }
        if (/^--in-place(?:=|$)/.test(a) || /^-[a-zA-Z]*i/.test(a)) {
          return { allowed: false, reason: "sed in-place edit blocked in Read-Only mode" };
        }
        if (a === "-f" || a === "--file" || a.startsWith("--file=") || /^-[a-zA-Z]*f/.test(a)) {
          return { allowed: false, reason: "sed script file blocked in Read-Only mode" };
        }
        if (a === "-e" || a === "--expression") {
          sawExplicitScript = true;
          if (k + 1 < info.args.length) scripts.push(info.args[++k]);
          continue;
        }
        if (a.startsWith("--expression=")) {
          sawExplicitScript = true;
          scripts.push(a.slice("--expression=".length));
          continue;
        }
        if (/^-[a-zA-Z]*e/.test(a)) {
          sawExplicitScript = true;
          const eIdx = a.indexOf("e");
          const suffix = a.slice(eIdx + 1);
          scripts.push(suffix.length > 0 ? suffix : (info.args[++k] || ""));
          continue;
        }
        if (!a.startsWith("-") && !sawExplicitScript) {
          sawExplicitScript = true;
          scripts.push(a);
        }
      }
      if (scripts.some((sc) => hasSedWriteCommand(sc))) {
        return { allowed: false, reason: "sed w/W/e write or execute command blocked in Read-Only mode" };
      }
    } else if (baseLow === "tar" || baseLow === "gtar" || baseLow === "bsdtar") {
      const firstArg = info.args[0] || "";
      const dashlessMutate = Boolean(firstArg && !firstArg.startsWith("-") && /^[a-zA-Z0-9]+$/.test(firstArg) && /[xcru]/.test(firstArg));
      const flaggedMutate = info.args.some((a) =>
        /^-[a-zA-Z]*[xcru]/.test(a) ||
        /^--(?:extract|get|create|append|update|delete|to-command|checkpoint-action)(?:=|$)/.test(a)
      );
      if (dashlessMutate || flaggedMutate) {
        return { allowed: false, reason: "Archive/transfer write blocked in Read-Only mode" };
      }
    } else if (RO_SCRIPT_RUNTIME_RE.test(baseLow)) {
      if (!isVersionOnly) {
        return { allowed: false, reason: "Interpreter execution blocked in Read-Only mode (only --version/-V is allowed; use read-only CLI tools or ssh_file)" };
      }
    }
  }
  const canonCommand = analyzed
    .filter((c) => c.baseCmd)
    .map((c) => [c.baseCmd].concat(c.args.map((a) => (/[\s;&|()<>]/.test(a) ? "''" : a))).join(" "))
    .join("; ");

  const mutatingPatterns = [
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:rm|rmdir|unlink|shred|mv|cp|install|mkdir|mkfifo|mknod|touch|truncate|ln|chmod|chown|chgrp|chattr|setfacl)\b/, msg: "Filesystem mutation command blocked in Read-Only mode" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?tee\b/, msg: "tee file write blocked in Read-Only mode" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:dd|mkfs|fdisk|parted|wipefs|mount|umount|swapon|swapoff)\b/, msg: "Disk/mount mutation blocked in Read-Only mode" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:kill|killall|pkill|reboot|shutdown|poweroff|halt|init|telinit)\b/, msg: "Process/power control blocked in Read-Only mode" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:useradd|userdel|usermod|groupadd|groupdel|passwd|chpasswd|visudo|adduser|deluser)\b/, msg: "Account mutation blocked in Read-Only mode" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:curl|wget)\b[^;&|]*\|\s*(?:sudo\s+)?(?:sh|r?bash|zsh|dash|ash|ksh\d*|mksh|pdksh|csh|tcsh|fish|pythonw?[0-9.]*|pypy[0-9.]*|perl[0-9.]*|node(?:js)?[0-9.]*|ruby[0-9.]*|php[0-9.]*|lua[0-9.]*|bun|deno)\b/, msg: "Piped remote script execution blocked in Read-Only mode" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:rsync|scp|sftp|(?:g|bsd)?tar\s+(?:(?:[^;&|]*\s)?-[a-zA-Z]*[xcru]|[a-zA-Z0-9]*[xcru][a-zA-Z0-9]*(?=\s|$)|(?:[^;&|]*\s)?--(?:extract|get|create|append|update|delete|to-command|checkpoint-action)(?==|\s|$))|unzip)\b/, msg: "Archive/transfer write blocked in Read-Only mode" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:pythonw?[0-9.]*|pypy[0-9.]*)(?!\s+(?:--version|-V)(?:\s*$|\s*[;&|]))(?:\s|$|[;&|])/, msg: "Interpreter execution blocked in Read-Only mode (only --version/-V is allowed; use read-only CLI tools or ssh_file)" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:perl[0-9.]*|ruby[0-9.]*|node(?:js)?[0-9.]*|php[0-9.]*|lua[0-9.]*|bun|deno)(?!\s+(?:--version|-V|-v)(?:\s*$|\s*[;&|]))(?:\s|$|[;&|])/, msg: "Interpreter execution blocked in Read-Only mode (only --version/-V is allowed; use read-only CLI tools or ssh_file)" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?(?:sh|r?bash|zsh|dash|ash|ksh\d*|mksh|pdksh|csh|tcsh|fish)(?!\s+(?:--version|-V)(?:\s*$|\s*[;&|]))(?:\s|$|[;&|])/, msg: "Nested shell execution blocked in Read-Only mode" },
    { re: /(?:^|[;&|]\s*)(?:sudo\s+)?eval\b/, msg: "eval blocked in Read-Only mode" },
  ];
  for (const r of mutatingPatterns) {
    if (r.re.test(norm) || (canonCommand && r.re.test(canonCommand))) {
      return { allowed: false, reason: r.msg };
    }
  }
  const hasSqlClientInPipe = analyzed.some((a) => SQL_CLIENT_BIN_RE.test(String(a.baseCmd || "")));
  for (const info of analyzed) {
    const baseLow = String(info.baseCmd || "").toLowerCase();
    if (!baseLow) continue;
    if ((baseLow === "export" || baseLow === "declare" || baseLow === "typeset") &&
        info.args.some((a) => { const m = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(String(a || "")); return m && RO_BLOCKED_ENV_KEYS.has(m[1]); })) {
      return { allowed: false, reason: "Sensitive environment variable assignment blocked in Read-Only mode" };
    }
    if (NON_SQL_TEXT_CMDS.has(baseLow) && !hasSqlClientInPipe) continue;
    const joined = [info.baseCmd].concat(info.args).join(" ");
    if (/\b(?:DROP|DELETE|UPDATE|INSERT|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|REPLACE)\s+(?:TABLE|DATABASE|SCHEMA|INDEX|USER|ROLE|INTO|FROM|VIEW|FUNCTION|TRIGGER)\b/i.test(joined) ||
        /\bUPDATE\s+[A-Za-z0-9_."`]+\s+SET\b/i.test(joined)) {
      return { allowed: false, reason: "Mutating SQL statement blocked in Read-Only mode" };
    }
  }
  return { allowed: true, reason: "" };
}

function isProtectedDeletePath(remotePath) {
  const raw = String(remotePath || "").trim();
  if (!raw) return true;
  const collapsed = raw.replace(/\/+/g, "/");
  const isAbs = collapsed.startsWith("/");
  if (!isAbs && collapsed.split("/").includes("..")) return true;
  if (collapsed === "~" || /^~\/+(?:\.\/+)*$/.test(collapsed)) return true;
  if (collapsed.startsWith("~/")) {
    const sub = path.posix.normalize(collapsed.slice(2)).replace(/\/+$/, "");
    if (!sub || sub === "." || sub === ".." || sub.startsWith("../")) return true;
  }
  const norm = path.posix.normalize(collapsed).replace(/\/+$/, "") || (isAbs ? "/" : ".");
  const blocked = new Set([
    "/", "/bin", "/boot", "/dev", "/etc", "/home", "/lib", "/lib64",
    "/media", "/mnt", "/opt", "/proc", "/root", "/run", "/sbin",
    "/srv", "/sys", "/tmp", "/usr", "/var", "~", ".", "..",
  ]);
  return blocked.has(norm);
}

/**
 * Pure Node.js unified diff builder (LCS for reasonable sizes, clean fallback for huge files).
 */
function buildUnifiedDiff(oldText, newText, labelA, labelB, contextLines = 3, maxDiffLines = 220) {
  const a = String(oldText == null ? "" : oldText).split("\n");
  const b = String(newText == null ? "" : newText).split("\n");
  if (oldText === newText) {
    return { identical: true, additions: 0, deletions: 0, diff: "" };
  }

  // Trim common prefix & suffix first to keep LCS fast even on large files
  let pre = 0;
  const minLen = Math.min(a.length, b.length);
  while (pre < minLen && a[pre] === b[pre]) pre += 1;
  let suf = 0;
  while (suf < (minLen - pre) && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf += 1;

  const midA = a.slice(pre, a.length - suf);
  const midB = b.slice(pre, b.length - suf);

  const ops = [];
  for (let i = 0; i < pre; i += 1) ops.push({ t: " ", l: a[i], ia: i + 1, ib: i + 1 });

  if (midA.length * midB.length <= 200000) {
    const m = midA.length;
    const n = midB.length;
    const dp = new Int32Array((m + 1) * (n + 1));
    const stride = n + 1;
    for (let i = m - 1; i >= 0; i -= 1) {
      for (let j = n - 1; j >= 0; j -= 1) {
        if (midA[i] === midB[j]) dp[i * stride + j] = dp[(i + 1) * stride + (j + 1)] + 1;
        else {
          const d1 = dp[(i + 1) * stride + j];
          const d2 = dp[i * stride + (j + 1)];
          dp[i * stride + j] = d1 >= d2 ? d1 : d2;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        ops.push({ t: " ", l: midA[i], ia: pre + i + 1, ib: pre + j + 1 });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
        ops.push({ t: "-", l: midA[i], ia: pre + i + 1, ib: pre + j + 1 });
        i += 1;
      } else {
        ops.push({ t: "+", l: midB[j], ia: pre + i + 1, ib: pre + j + 1 });
        j += 1;
      }
    }
    while (i < m) { ops.push({ t: "-", l: midA[i], ia: pre + i + 1, ib: pre + j + 1 }); i += 1; }
    while (j < n) { ops.push({ t: "+", l: midB[j], ia: pre + i + 1, ib: pre + j + 1 }); j += 1; }
  } else {
    for (let i = 0; i < midA.length; i += 1) ops.push({ t: "-", l: midA[i], ia: pre + i + 1, ib: pre + 1 });
    for (let j = 0; j < midB.length; j += 1) ops.push({ t: "+", l: midB[j], ia: pre + midA.length + 1, ib: pre + j + 1 });
  }

  for (let i = 0; i < suf; i += 1) {
    ops.push({ t: " ", l: a[a.length - suf + i], ia: a.length - suf + i + 1, ib: b.length - suf + i + 1 });
  }

  let additions = 0;
  let deletions = 0;
  const changedIndices = [];
  for (let idx = 0; idx < ops.length; idx += 1) {
    if (ops[idx].t === "+") { additions += 1; changedIndices.push(idx); }
    else if (ops[idx].t === "-") { deletions += 1; changedIndices.push(idx); }
  }

  const out = [`--- ${labelA}`, `+++ ${labelB}`];
  let h = 0;
  let truncated = false;
  while (h < changedIndices.length) {
    const start = Math.max(0, changedIndices[h] - contextLines);
    let end = Math.min(ops.length - 1, changedIndices[h] + contextLines);
    while (h + 1 < changedIndices.length && changedIndices[h + 1] - contextLines <= end + 1) {
      h += 1;
      end = Math.min(ops.length - 1, changedIndices[h] + contextLines);
    }
    const slice = ops.slice(start, end + 1);
    const startA = slice[0].ia;
    const startB = slice[0].ib;
    const countA = slice.filter((x) => x.t !== "+").length;
    const countB = slice.filter((x) => x.t !== "-").length;
    out.push(`@@ -${startA},${countA} +${startB},${countB} @@`);
    for (const op of slice) {
      if (out.length >= maxDiffLines) {
        truncated = true;
        break;
      }
      out.push(`${op.t}${op.l}`);
    }
    if (truncated) {
      out.push(`... [diff truncated at ${maxDiffLines} lines; +${additions} -${deletions} total] ...`);
      break;
    }
    h += 1;
  }

  return { identical: false, additions, deletions, truncated, diff: out.join("\n") };
}

/**
 * Deterministic exact text editor (mirrors native edit_file semantics).
 */
function applyExactEdits(content, args) {
  const src = String(content == null ? "" : content);
  const replaceAll = Boolean(args && args.replace_all === true);
  let pairs = [];
  if (Array.isArray(args && args.edits) && args.edits.length > 0) {
    for (let i = 0; i < args.edits.length; i += 1) {
      const e = args.edits[i];
      if (!e || typeof e !== "object" || typeof e.target !== "string" || typeof e.replacement !== "string") {
        return {
          ok: false,
          error: "INVALID_EDITS",
          message: `Edit #${i}: both 'target' and 'replacement' must be strings (pass "" explicitly to delete text)`,
        };
      }
    }
    pairs = args.edits.map((e, i) => ({
      index: i,
      target: e.target,
      replacement: e.replacement,
    }));
  } else if (typeof (args && args.target) === "string") {
    if (typeof args.replacement !== "string") {
      return {
        ok: false,
        error: "INVALID_EDITS",
        message: "'replacement' must be a string (pass \"\" explicitly to delete text)",
      };
    }
    pairs = [{
      index: 0,
      target: args.target,
      replacement: args.replacement,
    }];
  } else {
    return { ok: false, error: "INVALID_EDITS", message: "Provide either target+replacement or non-empty edits[]" };
  }

  // Locate every target against the original buffer so edits never overlap or cascade unexpectedly
  const ranges = [];
  const errors = [];
  for (const p of pairs) {
    if (!p.target) {
      errors.push(`Edit #${p.index}: target cannot be empty`);
      continue;
    }
    const hits = [];
    let pos = 0;
    while (pos <= src.length) {
      const idx = src.indexOf(p.target, pos);
      if (idx < 0) break;
      hits.push(idx);
      pos = idx + p.target.length;
    }
    if (hits.length === 0) {
      errors.push(`Edit #${p.index}: target not found`);
      continue;
    }
    if (!replaceAll && hits.length > 1) {
      errors.push(`Edit #${p.index}: target matched ${hits.length} times (include more surrounding lines or pass replace_all: true)`);
      continue;
    }
    for (const start of hits) {
      ranges.push({ start, end: start + p.target.length, replacement: p.replacement, index: p.index });
    }
  }
  if (errors.length > 0) {
    return { ok: false, error: "EDIT_FAILED", message: errors.join("; "), errors };
  }
  ranges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < ranges.length; i += 1) {
    if (ranges[i].start < ranges[i - 1].end) {
      return {
        ok: false,
        error: "OVERLAPPING_EDITS",
        message: `Edits #${ranges[i - 1].index} and #${ranges[i].index} overlap`,
      };
    }
  }
  let out = "";
  let cursor = 0;
  for (const r of ranges) {
    out += src.slice(cursor, r.start) + r.replacement;
    cursor = r.end;
  }
  out += src.slice(cursor);
  return { ok: true, content: out, replacements: ranges.length };
}

/**
 * Natural host resolver: matches id, sshHost, label, or alias (Unicode/Cyrillic case-insensitive).
 * NEVER silently guesses on ambiguous queries!
 */
function resolveHostQuery(hosts, query, opts = {}) {
  const onlyAttached = opts.onlyAttached !== false;
  const pool = (Array.isArray(hosts) ? hosts : []).filter((h) => h && (!onlyAttached || h.attached !== false));
  const q = cleanSingleLine(query || "", 120).toLowerCase();
  if (!q) {
    return { ok: false, error: "HOST_REQUIRED", message: "Host is required. Available attached hosts: " + pool.map((h) => `${h.id} (${h.label})`).join(", ") };
  }
  if (pool.length === 0) {
    return {
      ok: false,
      error: "NO_HOSTS_ATTACHED",
      message: "No VPS hosts are currently attached in Rudex Studio -> Агент -> Серверы (VPS).",
    };
  }

  const ambiguous = (matches) => ({
    ok: false,
    error: "AMBIGUOUS_HOST",
    message: `Ambiguous host '${query}': matches ${matches.map((h) => `${h.id} (${h.label})`).join(", ")}`,
    candidates: matches.map((h) => ({ id: h.id, label: h.label, badge: h.badge })),
  });

  const exactId = pool.find((h) => h.id.toLowerCase() === q);
  if (exactId) return { ok: true, host: exactId };

  const exactSsh = pool.filter((h) => h.sshHost.toLowerCase() === q);
  if (exactSsh.length === 1) return { ok: true, host: exactSsh[0] };
  if (exactSsh.length > 1) return ambiguous(exactSsh);

  const exactBadge = pool.filter((h) => h.badge.toLowerCase() === q);
  if (exactBadge.length === 1) return { ok: true, host: exactBadge[0] };
  if (exactBadge.length > 1) return ambiguous(exactBadge);

  const exactLabel = pool.filter((h) => h.label.toLowerCase() === q);
  if (exactLabel.length === 1) return { ok: true, host: exactLabel[0] };
  if (exactLabel.length > 1) return ambiguous(exactLabel);

  const exactAlias = pool.filter((h) => Array.isArray(h.aliases) && h.aliases.some((a) => String(a).toLowerCase() === q));
  if (exactAlias.length === 1) return { ok: true, host: exactAlias[0] };
  if (exactAlias.length > 1) return ambiguous(exactAlias);

  // Safe normalized match stripping only a leading `vps-` prefix against exact host fields
  // (never use loose substring/tail-prefix matching that maps e.g. 'dev' -> 'de' or 'prod2' -> 'prod').
  const stripVpsPrefix = (val) => String(val || "").toLowerCase().replace(/^vps[-_.\s]*/i, "");
  const norm = stripVpsPrefix(q);
  if (norm) {
    const normMatches = pool.filter((h) => {
      const fields = [h.id, h.sshHost, h.label, h.badge].concat(h.aliases || []).map((x) => String(x || "").toLowerCase());
      return fields.some((f) => f && (f === norm || stripVpsPrefix(f) === norm));
    });
    if (normMatches.length === 1) return { ok: true, host: normMatches[0] };
    if (normMatches.length > 1) return ambiguous(normMatches);
  }

  return {
    ok: false,
    error: "HOST_NOT_FOUND",
    message: `Host '${query}' not found among attached VPSes. Available: ${pool.map((h) => `${h.id} (${h.label})`).join(", ")}`,
    available: pool.map((h) => ({ id: h.id, label: h.label, badge: h.badge, aliases: h.aliases })),
  };
}

/**
 * Build OpenSSH argv array for a host (NEVER uses shell interpolation!).
 */
function buildSshBaseArgs(host, cfg, opts = {}) {
  const args = [
    "-T",
    "-o", "BatchMode=yes",
    "-o", `StrictHostKeyChecking=${cfg.strictHostKeyChecking === "yes" ? "yes" : "accept-new"}`,
    "-o", `ConnectTimeout=${clampInt(cfg.connectTimeoutSec, 2, 30, DEFAULT_CONNECT_TIMEOUT_SEC)}`,
    "-o", "ClearAllForwardings=yes",
    "-o", "GSSAPIAuthentication=no",
    "-o", "ServerAliveInterval=15",
    "-o", "ServerAliveCountMax=3",
    "-o", "LogLevel=ERROR",
  ];
  if (opts.controlPath && (opts.platform || process.platform) !== "win32") {
    args.push(
      "-o", "ControlMaster=auto",
      "-o", "ControlPersist=180",
      "-o", `ControlPath=${opts.controlPath}`
    );
  }
  if (host.port && Number.isInteger(host.port) && host.port >= 1 && host.port <= 65535) {
    args.push("-p", String(host.port));
  }
  if (host.identityFile) {
    args.push("-i", expandTilde(host.identityFile, opts.homeDir));
    args.push("-o", "IdentitiesOnly=yes");
  }
  if (host.proxyJump) {
    args.push("-J", host.proxyJump);
  }
  if (host.hostName && host.sshHost && host.hostName !== host.sshHost) {
    args.push("-o", `HostName=${host.hostName}`);
  }
  const targetBase = host.sshHost || host.hostName;
  const target = host.user && !targetBase.includes("@") ? `${host.user}@${targetBase}` : targetBase;
  args.push("--", target);
  return args;
}

function classifySshFailure(stderr, exitCode) {
  const s = String(stderr || "");
  if (/permission denied|publickey|no more authentication methods|hostbased/i.test(s)) {
    return "AUTH_FAILED: Configure SSH key authentication or ssh-agent (BatchMode forbids interactive password prompts).";
  }
  if (/host key verification failed|remote host identification has changed/i.test(s)) {
    return "HOST_KEY_FAILED: Verify host key in ~/.ssh/known_hosts (StrictHostKeyChecking rejected it).";
  }
  if (/could not resolve hostname|name or service not known|nodename nor servname|getaddrinfo/i.test(s)) {
    return "DNS_FAILED: Could not resolve hostname.";
  }
  if (/connection refused/i.test(s)) {
    return "CONNECTION_REFUSED: SSH port refused connection.";
  }
  if (/timed out|operation timed out|network is unreachable|no route to host/i.test(s)) {
    return "CONNECTION_TIMEOUT: Server unreachable or timed out.";
  }
  return `SSH exited with code ${exitCode}`;
}

/**
 * Persistent keep-alive `ssh -T -- sh -s` worker for a single host.
 * - Defines POSIX helper functions once during handshake (`_rx_rq`, `_rx_rb`, `_rx_rs`)
 *   and caches remote capability flags (`base64 -w 0`, `gzip`).
 * - Single-burst dual-stream framing (stdout sentinel + stderr sentinel): zero remote temp
 *   files (`mktemp`/`cat`/`rm`), single copy of payload, eliminates extra Nagle/delayed-ACK RTTs.
 * - Bounded UTF-8-safe linear-time capture (`BoundedStreamCapture`) prevents OOM, O(N^2) regex
 *   scans, and split multi-byte UTF-8 (Cyrillic) corruption.
 */
class PersistentSshWorker {
  constructor(host, cfg, opts) {
    this.host = host;
    this.cfg = cfg;
    this.opts = opts;
    this.proc = null;
    this.ready = false;
    this.posixSupported = true;
    this.busy = false;
    this.closed = false;
    this.meta = null;
    this.lastUsedAt = Date.now();
    this.hsBuf = "";
    this.hsDecoder = new StringDecoder("utf8");
    this.idleErrBuf = "";
    this.idleErrDecoder = new StringDecoder("utf8");
    this.currentTask = null;
  }

  hostSignature() {
    const h = this.host;
    return JSON.stringify([h.sshHost, h.hostName, h.user, h.port, h.identityFile, h.proxyJump, this.cfg.strictHostKeyChecking]);
  }

  close(optsClose = {}) {
    this.closed = true;
    this.ready = false;
    const p = this.proc;
    this.proc = null;
    if (this.currentTask) {
      const t = this.currentTask;
      this.currentTask = null;
      if (t.timer) clearTimeout(t.timer);
      const err = new Error("SSH worker closed");
      err.code = "SSH_DISCONNECTED";
      err.beforeWrite = Boolean(t.beforeWrite);
      t.reject(err);
    }
    if (p) {
      if (optsClose.forceTreeKill) {
        try { if (p.stdin && !p.stdin.destroyed) p.stdin.destroy(); } catch {}
        killSpawnedTree(p, {
          platform: (this.opts && this.opts.platform) || process.platform,
          isRealSpawn: Boolean(this.opts && this.opts.isRealSpawn),
          killFn: this.opts && this.opts.killFn,
          escalateSigkill: true,
          sync: Boolean(optsClose.sync),
          sigkillDelayMs: this.opts && this.opts.sigkillDelayMs,
        });
      } else {
        try { if (p.stdin && !p.stdin.destroyed) p.stdin.end("exit 0\n"); } catch {}
        try { p.kill(); } catch {}
      }
    }
  }

  async ensureConnected(timeoutMs) {
    if (this.ready && this.proc && !this.closed && this.proc.exitCode === null) return;
    if (this.closed) {
      const e = new Error("Worker already closed");
      e.code = "SSH_DISCONNECTED";
      e.beforeWrite = true;
      throw e;
    }

    const sshBin = this.opts.sshBin;
    const spawnFn = this.opts.spawnFn;
    const baseArgs = buildSshBaseArgs(this.host, this.cfg, this.opts);
    const args = baseArgs.concat(["sh -s"]);

    const effPlat = (this.opts && this.opts.platform) || process.platform;
    const proc = spawnFn(sshBin, args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      shell: false,
      detached: effPlat !== "win32",
    });
    this.proc = proc;
    this.hsBuf = "";
    this.hsDecoder = new StringDecoder("utf8");
    this.idleErrBuf = "";
    this.idleErrDecoder = new StringDecoder("utf8");

    const handleExit = (code, errMsg) => {
      const taskErrText = (this.currentTask && this.currentTask.errCap)
        ? this.currentTask.errCap.finish().text
        : "";
      const transportErrText = String(this.idleErrBuf || "");
      const stderrCopy = [taskErrText, transportErrText].filter(Boolean).join("\n");
      this.ready = false;
      this.proc = null;
      this.closed = true;
      if (this.currentTask) {
        const t = this.currentTask;
        this.currentTask = null;
        if (t.timer) clearTimeout(t.timer);
        const noPosixSh = t.mode === "handshake" && isNonPosixHandshakeFailure(stderrCopy, code);
        const err = new Error(errMsg || redactSecrets(stderrCopy.trim()) || classifySshFailure(stderrCopy, code));
        err.code = noPosixSh ? "NON_POSIX_FALLBACK" : "SSH_DISCONNECTED";
        if (noPosixSh) err.noPosixSh = true;
        err.exitCode = code;
        err.stderr = stderrCopy;
        err.transportStderr = t.mode === "handshake" ? stderrCopy : transportErrText;
        err.beforeWrite = Boolean(t.beforeWrite);
        t.reject(err);
      }
    };

    proc.on("error", (err) => handleExit(-1, err && err.message ? err.message : "SSH spawn failed"));
    proc.on("close", (code) => handleExit(code == null ? -1 : code, ""));
    if (proc.stdin) proc.stdin.on("error", () => {});

    proc.stdout.on("data", (chunk) => {
      const t = this.currentTask;
      if (!t) return;
      if (t.mode === "handshake") {
        this.hsBuf += typeof chunk === "string" ? chunk : this.hsDecoder.write(chunk);
        if (this.hsBuf.length > 65536) this.hsBuf = this.hsBuf.slice(-32768);
        this._drainHandshake();
        return;
      }
      if (t.mode === "exec" && t.outCap) {
        t.outCap.push(chunk);
        this._maybeResolveExec();
      }
    });
    proc.stderr.on("data", (chunk) => {
      const t = this.currentTask;
      if (t && t.mode === "exec" && t.errCap) {
        t.errCap.push(chunk);
        this._maybeResolveExec();
        return;
      }
      if (this.idleErrBuf.length < 64 * 1024) {
        this.idleErrBuf += typeof chunk === "string" ? chunk : this.idleErrDecoder.write(chunk);
      }
    });

    const token = crypto.randomBytes(16).toString("hex");
    const marker = `__RUDEX_HS_${token}__`;
    // Single-line handshake: detects base64 flag (-d / -D), GNU base64 -w 0, gzip,
    // and installs reusable zero-temp-file POSIX helper functions `_rx_rq`, `_rx_rb`, `_rx_rs`.
    const hsCmd = [
      `_rx_b64=""; if [ "$(printf YQ== | base64 -d 2>/dev/null)" = "a" ]; then _rx_b64="-d"; elif [ "$(printf YQ== | base64 -D 2>/dev/null)" = "a" ]; then _rx_b64="-D"; fi`,
      `_rx_b64w=0; if [ -n "$_rx_b64" ] && [ "$(printf a | base64 -w 0 2>/dev/null)" = "YQ==" ]; then _rx_b64w=1; fi`,
      `_rx_gz=0; if command -v gzip >/dev/null 2>&1; then _rx_gz=1; fi`,
      `_rx_nl=$(printf '\\nx'); _rx_nl=\${_rx_nl%x}`,
      `_rx_rq(){ _rx_t="$1"; _rx_c="$2"; shift 2; ( eval "$_rx_c$_rx_nl" ) </dev/null; _rx_rc=$?; unset _rx_c; printf '\\n__RUDEX_Z_%s__:%d\\n' "$_rx_t" "$_rx_rc"; printf '\\n__RUDEX_E_%s__\\n' "$_rx_t" >&2; }`,
      `_rx_rb(){ _rx_t="$1"; shift 1; _rx_s=$(base64 $_rx_b64); ( eval "$_rx_s$_rx_nl" ) </dev/null; _rx_rc=$?; unset _rx_s; printf '\\n__RUDEX_Z_%s__:%d\\n' "$_rx_t" "$_rx_rc"; printf '\\n__RUDEX_E_%s__\\n' "$_rx_t" >&2; }`,
      `_rx_rs(){ _rx_t="$1"; shift 1; _rx_f=$(umask 077; mktemp "\${TMPDIR:-/tmp}/.rx_s.XXXXXX" 2>/dev/null) || { (umask 077; set -C; : > "\${TMPDIR:-/tmp}/.rx_s.$$") 2>/dev/null && _rx_f="\${TMPDIR:-/tmp}/.rx_s.$$"; }; if [ -n "$_rx_f" ]; then if base64 $_rx_b64 > "$_rx_f"; then sh "$_rx_f" </dev/null; _rx_rc=$?; else _rx_rc=$?; fi; rm -f -- "$_rx_f"; else base64 $_rx_b64 | (exec 3<&0; sh /dev/fd/3 </dev/null); _rx_rc=$?; fi; printf '\\n__RUDEX_Z_%s__:%d\\n' "$_rx_t" "$_rx_rc"; printf '\\n__RUDEX_E_%s__\\n' "$_rx_t" >&2; }`,
      `printf '\\n${marker}:%s:%s:%s:%s:%s:%s:%s:%s\\n' "$(uname -s 2>/dev/null || echo unknown)" "$(uname -m 2>/dev/null || echo unknown)" "$(id -un 2>/dev/null || whoami 2>/dev/null || echo unknown)" "$(hostname 2>/dev/null || echo unknown)" "$_rx_b64" "$_rx_b64w" "$_rx_gz" "$$"`,
    ].join("; ") + "\n";

    const connectMs = Math.max(3000, Math.min(timeoutMs || 15000, (this.cfg.connectTimeoutSec + 4) * 1000));
    const hsOut = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.currentTask && this.currentTask.marker === marker) {
          this.currentTask = null;
          this.close();
          const err = new Error(`SSH handshake timed out after ${connectMs}ms`);
          err.code = "SSH_TIMEOUT";
          err.beforeWrite = true;
          reject(err);
        }
      }, connectMs);
      this.currentTask = { mode: "handshake", marker, resolve, reject, timer, beforeWrite: true };
      try {
        proc.stdin.write(hsCmd);
      } catch (err) {
        clearTimeout(timer);
        this.currentTask = null;
        this.close();
        err.beforeWrite = true;
        reject(err);
      }
    });

    const parts = String(hsOut || "").split(":");
    const b64Flag = parts[4] === "-d" || parts[4] === "-D" ? parts[4] : "";
    const parsedPid = parts[7] && /^\d+$/.test(parts[7]) ? parseInt(parts[7], 10) : 0;
    this.meta = {
      os: parts[0] || "unknown",
      arch: parts[1] || "unknown",
      user: parts[2] || "unknown",
      hostname: parts[3] || "unknown",
      hasBase64: Boolean(b64Flag),
      b64Flag,
      hasBase64W0: parts[5] === "1",
      hasGzip: parts[6] === "1",
      pid: parsedPid > 1 ? parsedPid : 0,
    };
    this.posixSupported = this.meta.hasBase64;
    if (!this.posixSupported) {
      this.close();
      const err = new Error("Remote shell lacks POSIX base64; falling back to one-shot ssh");
      err.code = "NON_POSIX_FALLBACK";
      err.beforeWrite = true;
      throw err;
    }
    this.hsBuf = "";
    this.idleErrBuf = "";
    this.ready = true;
    this.lastUsedAt = Date.now();
  }

  _drainHandshake() {
    const t = this.currentTask;
    if (!t || t.mode !== "handshake") return;
    const prefix = `${t.marker}:`;
    const idx = this.hsBuf.indexOf(prefix);
    if (idx < 0) return;
    const nl = this.hsBuf.indexOf("\n", idx + prefix.length);
    if (nl < 0) return;
    const val = this.hsBuf.slice(idx + prefix.length, nl).replace(/\r$/, "");
    this.hsBuf = this.hsBuf.slice(nl + 1);
    this.currentTask = null;
    if (t.timer) clearTimeout(t.timer);
    t.resolve(val);
  }

  _maybeResolveExec() {
    const t = this.currentTask;
    if (!t || t.mode !== "exec") return;
    if (!t.outCap.done || !t.errCap.done) return;
    this.currentTask = null;
    if (t.timer) clearTimeout(t.timer);
    const outRes = t.outCap.finish();
    const errRes = t.errCap.finish();
    const rc = Number.isFinite(outRes.exitCode) ? outRes.exitCode : 0;
    t.resolve({
      exitCode: rc,
      stdout: outRes.text,
      stderr: errRes.text,
      outOverflow: Boolean(outRes.truncated),
      errOverflow: Boolean(errRes.truncated),
      overflow: Boolean(outRes.truncated || errRes.truncated),
      totalOutBytes: outRes.totalBytes,
      totalErrBytes: errRes.totalBytes,
    });
  }

  async _dispatchFramed(tok, wirePayload, opts = {}) {
    const timeoutMs = clampInt(opts.timeoutMs, 500, HARD_MAX_COMMAND_TIMEOUT_MS, this.cfg.commandTimeoutMs);
    if (!this.proc || this.closed || this.proc.exitCode !== null || !this.proc.stdin || this.proc.stdin.destroyed || !this.proc.stdin.writable) {
      const err = new Error("SSH worker pipe closed before command write");
      err.code = "SSH_DISCONNECTED";
      err.beforeWrite = true;
      this.close();
      throw err;
    }
    const endMark = `__RUDEX_Z_${tok}__`;
    const errMark = `__RUDEX_E_${tok}__`;
    const maxOutBytes = clampInt(
      opts.maxOutBytes != null ? opts.maxOutBytes : (opts.maxBytes || DEFAULT_MAX_OUTPUT_BYTES),
      512,
      8 * 1024 * 1024,
      DEFAULT_MAX_OUTPUT_BYTES
    );
    const maxErrBytes = clampInt(opts.maxErrBytes, 1024, 256 * 1024, Math.min(maxOutBytes, 64 * 1024));
    const outCap = new BoundedStreamCapture({ maxBytes: maxOutBytes, sentinelPrefix: endMark, hasExitCode: true });
    const errCap = new BoundedStreamCapture({ maxBytes: maxErrBytes, sentinelPrefix: errMark, hasExitCode: false });
    this.idleErrBuf = "";

    const res = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.currentTask && this.currentTask.tok === tok) {
          const partialOut = outCap.finish();
          const partialErr = errCap.finish();
          const remotePid = this.meta && this.meta.pid ? this.meta.pid : 0;
          this.currentTask = null;
          this.close({ forceTreeKill: true });
          const err = new Error(`Command timed out after ${timeoutMs}ms`);
          err.code = "CMD_TIMEOUT";
          err.beforeWrite = false;
          err.partial = true;
          err.partialStdout = partialOut.text;
          err.partialStderr = partialErr.text;
          err.totalOutBytes = partialOut.totalBytes;
          err.remotePid = remotePid;
          reject(err);
        }
      }, timeoutMs);
      const task = { mode: "exec", tok, outCap, errCap, resolve, reject, timer, beforeWrite: true };
      this.currentTask = task;
      try {
        this.proc.stdin.write(wirePayload);
        task.beforeWrite = false;
      } catch (err) {
        clearTimeout(timer);
        this.currentTask = null;
        this.close();
        err.code = "SSH_DISCONNECTED";
        err.beforeWrite = true;
        reject(err);
      }
    });
    this.lastUsedAt = Date.now();
    return res;
  }

  async run(script, opts = {}) {
    const callerOwns = Boolean(opts._callerOwnsBusy);
    if (!callerOwns) {
      if (this.busy) throw new Error("Worker busy");
      this.busy = true;
    }
    const timeoutMs = clampInt(opts.timeoutMs, 500, HARD_MAX_COMMAND_TIMEOUT_MS, this.cfg.commandTimeoutMs);
    try {
      await this.ensureConnected(timeoutMs);
      const tok = crypto.randomBytes(16).toString("hex");
      const rawScript = String(script == null ? "" : script);
      let wirePayload = "";
      if (!opts.forceBase64 && canUseQuotedFastPath(rawScript)) {
        // Zero-base64, zero-temp-file single-burst fast path (1 RTT, ~0.2ms remote CPU)
        wirePayload = `_rx_rq ${tok} ${shellSingleQuote(rawScript)}\n`;
      } else {
        const b64 = Buffer.from(rawScript, "utf8").toString("base64");
        const b64Mark = `__RUDEX_B64_${tok}__`;
        const fn = rawScript.length > 65536 ? "_rx_rs" : "_rx_rb";
        wirePayload = `${fn} ${tok} <<'${b64Mark}'\n${b64}\n${b64Mark}\n`;
      }
      return await this._dispatchFramed(tok, wirePayload, opts);
    } finally {
      if (!callerOwns) this.busy = false;
    }
  }

  /**
   * Stream a single-base64 (optionally gzipped) atomic file write directly over the warm worker
   * without double-base64 encoding or spawning a new SSH connection.
   */
  async runRawSubshell(subshellBody, opts = {}) {
    const callerOwns = Boolean(opts._callerOwnsBusy);
    if (!callerOwns) {
      if (this.busy) throw new Error("Worker busy");
      this.busy = true;
    }
    const timeoutMs = clampInt(opts.timeoutMs, 500, HARD_MAX_COMMAND_TIMEOUT_MS, this.cfg.commandTimeoutMs);
    try {
      await this.ensureConnected(timeoutMs);
      const tok = crypto.randomBytes(16).toString("hex");
      const wirePayload = [
        "(",
        subshellBody,
        ")",
        "_rx_rc=$?",
        `printf '\\n__RUDEX_Z_${tok}__:%d\\n' "$_rx_rc"`,
        `printf '\\n__RUDEX_E_${tok}__\\n' >&2`,
      ].join("\n") + "\n";
      return await this._dispatchFramed(tok, wirePayload, opts);
    } finally {
      if (!callerOwns) this.busy = false;
    }
  }
}

function createSshEngine(opts = {}) {
  const fsMod = opts.fs || fs;
  const spawnFn = opts.spawnFn || cp.spawn;
  const platform = opts.platform || process.platform;
  const homeDir = opts.homeDir || os.homedir();
  const userDataDir = opts.userDataDir || getDefaultUserDataDir({ platform, homeDir, env: opts.env || process.env });
  const configPath = opts.configPath || path.join(userDataDir, "rudex_ssh_config.json");
  const sshConfigPath = opts.sshConfigPath || path.join(homeDir, ".ssh", "config");
  const sshBin = detectSshBinary({ sshBin: opts.sshBin, platform, fs: fsMod, env: opts.env || process.env });

  let cachedConfig = null;
  let cachedMtime = -1;
  let sessionDefaultHost = ""; // in-memory override from ssh_hosts(action:"use")
  let sessionHostSignature = "";
  let destroyed = false;
  const pendingHealth = new Map();
  const workersByHost = new Map(); // hostId -> PersistentSshWorker[]
  const detachedWorkers = new Set(); // busy workers retired on hostSignature change
  const activeProcs = new Set(); // active one-shot / streaming transfer child processes
  const trackChildProc = (proc) => {
    if (!proc) return proc;
    activeProcs.add(proc);
    const untrack = () => activeProcs.delete(proc);
    if (typeof proc.once === "function") {
      proc.once("close", untrack);
      proc.once("exit", untrack);
      proc.once("error", untrack);
    } else if (typeof proc.on === "function") {
      proc.on("close", untrack);
      proc.on("error", untrack);
    }
    return proc;
  };
  const waitQueuesByHost = new Map(); // hostId -> Array<waiter>
  const nonPosixHosts = new Set();
  const noPosixShHosts = new Set();
  const controlMastersByHost = new Map(); // hostId -> { controlPath, target }
  const history = [];
  let controlDir = "";
  const poolWaitGraceMs = clampInt(opts.poolWaitGraceMs, 0, 5000, DEFAULT_POOL_WAIT_GRACE_MS);
  const poolOverflowWaitMs = clampInt(opts.poolOverflowWaitMs, 0, 15000, DEFAULT_POOL_OVERFLOW_WAIT_MS);
  const maxWorkersPerHost = clampInt(opts.maxWorkersPerHost, 1, 8, MAX_WORKERS_PER_HOST);

  const ensureControlDir = () => {
    if (platform === "win32" || opts.disableControlMaster) return "";
    if (controlDir && fsMod.existsSync(controlDir)) return controlDir;
    const h = crypto.createHash("sha1").update(`${homeDir}:${process.getuid ? process.getuid() : 0}`).digest("hex").slice(0, 8);
    // OpenSSH appends a 16-char random suffix during atomic ControlMaster bind (`m-<12>.<16>` = 31 bytes).
    // macOS sockaddr_un.sun_path limit is 104 bytes (103 + NUL); enforce <= 100 bytes for safe headroom.
    const probeLeaf = "m-0123456789ab.0123456789abcdef";
    const baseTmp = opts.tmpDir || os.tmpdir();
    const candidates = [
      `${String(baseTmp).replace(/[\\/]+$/, "")}/rxssh-${h}`,
      `/tmp/rxssh-${h}`,
    ];
    const seen = new Set();
    for (const candidate of candidates) {
      if (!candidate || seen.has(candidate)) continue;
      seen.add(candidate);
      if (Buffer.byteLength(`${candidate}/${probeLeaf}`, "utf8") > 100) continue;
      try {
        fsMod.mkdirSync(candidate, { recursive: true, mode: 0o700 });
        if (typeof fsMod.lstatSync === "function") {
          const st = fsMod.lstatSync(candidate);
          if (st.isSymbolicLink() || !st.isDirectory()) continue;
          if (typeof process.getuid === "function" && typeof st.uid === "number" && st.uid !== process.getuid()) continue;
        }
        try { fsMod.chmodSync(candidate, 0o700); } catch {}
        controlDir = candidate;
        return controlDir;
      } catch {}
    }
    return "";
  };

  const getControlPathForHost = (host, cfg) => {
    const dir = ensureControlDir();
    if (!dir) return "";
    const strict = cfg && cfg.strictHostKeyChecking === "yes" ? "yes" : "accept-new";
    const slug = crypto.createHash("sha1")
      .update(`${host.sshHost}:${host.hostName}:${host.user}:${host.port}:${host.identityFile || ""}:${host.proxyJump}:${strict}`)
      .digest("hex")
      .slice(0, 12);
    const cpPath = `${dir}/m-${slug}`;
    const targetBase = host.sshHost || host.hostName || "";
    const target = host.user && targetBase && !targetBase.includes("@") ? `${host.user}@${targetBase}` : targetBase;
    if (host.id && target) {
      const prev = controlMastersByHost.get(host.id);
      if (prev && prev.controlPath && prev.controlPath !== cpPath) {
        exitControlMasterBestEffort(prev);
      }
      controlMastersByHost.set(host.id, { controlPath: cpPath, target });
    }
    return cpPath;
  };

  const cleanupStaleControlSocketIfNeeded = (hostId, stderrOrMsg) => {
    if (platform === "win32" || !hostId) return;
    if (!/control socket connect|mux_client_request_session|mux_client_hello_exchange/i.test(String(stderrOrMsg || ""))) return;
    const entry = controlMastersByHost.get(hostId);
    if (entry && entry.controlPath) {
      try { if (fsMod.existsSync(entry.controlPath)) fsMod.unlinkSync(entry.controlPath); } catch {}
    }
  };

  const exitControlMasterBestEffort = (entry, sync = false) => {
    if (platform === "win32" || !entry || !entry.controlPath || !entry.target) return;
    try {
      if (!fsMod.existsSync(entry.controlPath)) return;
      const cmArgs = [
        "-O", "exit",
        "-S", entry.controlPath,
        "-o", "BatchMode=yes",
        "-o", "ConnectTimeout=2",
        "-o", "LogLevel=ERROR",
        "--", entry.target,
      ];
      if (sync && spawnFn === cp.spawn) {
        cp.spawnSync(sshBin, cmArgs, { stdio: "ignore", windowsHide: true, shell: false, timeout: 1000 });
        return;
      }
      const p = spawnFn(sshBin, cmArgs, { stdio: "ignore", windowsHide: true, shell: false });
      if (p && typeof p.on === "function") p.on("error", () => {});
      if (p && typeof p.unref === "function") p.unref();
    } catch {}
  };

  const recordHistory = (entry) => {
    history.push(Object.assign({ ts: new Date().toISOString() }, entry));
    if (history.length > MAX_HISTORY_ENTRIES) {
      history.splice(0, history.length - MAX_HISTORY_ENTRIES);
    }
  };

  const loadConfig = (force = false) => {
    if (opts.staticConfig) {
      return sanitizeSshFleetConfig(opts.staticConfig);
    }
    try {
      if (!fsMod.existsSync(configPath)) {
        cachedConfig = sanitizeSshFleetConfig(DEFAULT_SSH_FLEET_CONFIG);
        cachedMtime = -1;
        return cachedConfig;
      }
      const st = fsMod.statSync(configPath);
      const mt = st.mtimeMs || 0;
      if (!force && cachedConfig && mt === cachedMtime) return cachedConfig;
      const raw = JSON.parse(fsMod.readFileSync(configPath, "utf8"));
      cachedConfig = sanitizeSshFleetConfig(raw);
      cachedMtime = mt;
      return cachedConfig;
    } catch {
      return cachedConfig || sanitizeSshFleetConfig(DEFAULT_SSH_FLEET_CONFIG);
    }
  };

  const flushWaiters = (hostId, reason) => {
    const q = waitQueuesByHost.get(hostId);
    if (!q || q.length === 0) return;
    waitQueuesByHost.delete(hostId);
    while (q.length > 0) {
      const w = q.shift();
      if (w.settled) continue;
      w.settled = true;
      if (w.timer) clearTimeout(w.timer);
      w.resolve(null);
    }
    void reason;
  };

  const disconnectHost = (hostId, disconnectOpts = {}) => {
    pendingHealth.clear();
    const closeOpts = disconnectOpts && disconnectOpts.forceTreeKill
      ? { forceTreeKill: true, sync: Boolean(disconnectOpts.sync) }
      : undefined;
    const syncCm = Boolean(disconnectOpts && disconnectOpts.sync);
    let closed = 0;
    if (!hostId || hostId === "all" || hostId === "*") {
      for (const hid of Array.from(waitQueuesByHost.keys())) flushWaiters(hid, "disconnect");
      for (const list of workersByHost.values()) {
        for (const w of list) { w.close(closeOpts); closed += 1; }
      }
      workersByHost.clear();
      for (const dw of Array.from(detachedWorkers)) {
        dw.close(closeOpts);
        closed += 1;
      }
      detachedWorkers.clear();
      for (const entry of controlMastersByHost.values()) exitControlMasterBestEffort(entry, syncCm);
      controlMastersByHost.clear();
      nonPosixHosts.clear();
      noPosixShHosts.clear();
      return closed;
    }
    flushWaiters(hostId, "disconnect");
    const list = workersByHost.get(hostId) || [];
    for (const w of list) { w.close(closeOpts); closed += 1; }
    workersByHost.delete(hostId);
    for (const dw of Array.from(detachedWorkers)) {
      if (dw.host && dw.host.id === hostId) {
        dw.close(closeOpts);
        detachedWorkers.delete(dw);
        closed += 1;
      }
    }
    const cmEntry = controlMastersByHost.get(hostId);
    if (cmEntry) {
      exitControlMasterBestEffort(cmEntry, syncCm);
      controlMastersByHost.delete(hostId);
    }
    nonPosixHosts.delete(hostId);
    noPosixShHosts.delete(hostId);
    return closed;
  };

  // Sweep idle persistent workers periodically (never keeps Node event loop alive)
  const idleTimer = setInterval(() => {
    const now = Date.now();
    for (const [hid, list] of workersByHost.entries()) {
      const keep = [];
      for (const w of list) {
        if (!w.busy && (w.closed || now - w.lastUsedAt > WORKER_IDLE_TTL_MS)) {
          w.close();
        } else {
          keep.push(w);
        }
      }
      if (keep.length > 0) workersByHost.set(hid, keep);
      else workersByHost.delete(hid);
    }
  }, 60000);
  if (idleTimer && typeof idleTimer.unref === "function") idleTimer.unref();

  const destroy = (destroyOpts = {}) => {
    destroyed = true;
    clearInterval(idleTimer);
    const sync = Boolean(destroyOpts && destroyOpts.sync);
    disconnectHost("all", { forceTreeKill: true, sync });
    for (const proc of Array.from(activeProcs)) {
      activeProcs.delete(proc);
      try { if (proc.stdin && !proc.stdin.destroyed) proc.stdin.destroy(); } catch {}
      killSpawnedTree(proc, {
        platform,
        isRealSpawn: spawnFn === cp.spawn,
        killFn: opts.killFn,
        escalateSigkill: true,
        sync,
        sigkillDelayMs: opts.sigkillDelayMs,
      });
    }
  };

  const runOneShotRaw = (host, cfg, remoteCmd, runOpts = {}) => {
    const timeoutMs = clampInt(runOpts.timeoutMs, 500, HARD_MAX_COMMAND_TIMEOUT_MS, cfg.commandTimeoutMs);
    const controlPath = runOpts.disableControlMaster ? "" : getControlPathForHost(host, cfg);
    const baseArgs = buildSshBaseArgs(host, cfg, { platform, homeDir, controlPath });
    const args = baseArgs.concat([remoteCmd]);
    const maxCap = runOpts.rawBuffer ? (runOpts.maxBytes || HARD_TRANSFER_MAX_BYTES) : Math.max(HARD_MAX_OUTPUT_BYTES * 2, (runOpts.maxBytes || DEFAULT_MAX_OUTPUT_BYTES) * 2);

    return new Promise((resolve, reject) => {
      const proc = trackChildProc(spawnFn(sshBin, args, {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
        shell: false,
        detached: platform !== "win32",
      }));
      const outChunks = [];
      const errChunks = [];
      let outLen = 0;
      let errLen = 0;
      let totalOutBytes = 0;
      let totalErrBytes = 0;
      let outOverflow = false;
      let errOverflow = false;
      let settled = false;

      if (proc.stdin) proc.stdin.on("error", () => {});

      const finish = (err, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve(val);
      };

      const timer = setTimeout(() => {
        const e = new Error(`Command timed out after ${timeoutMs}ms`);
        e.code = "CMD_TIMEOUT";
        e.partial = true;
        e.partialStdout = runOpts.rawBuffer ? "" : Buffer.concat(outChunks).toString("utf8");
        e.partialStderr = Buffer.concat(errChunks).toString("utf8");
        e.totalOutBytes = totalOutBytes;
        finish(e);
        killSpawnedTree(proc, {
          platform,
          isRealSpawn: spawnFn === cp.spawn,
          killFn: opts.killFn,
          escalateSigkill: true,
          sigkillDelayMs: opts.sigkillDelayMs,
        });
      }, timeoutMs);

      proc.stdout.on("data", (chunk) => {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalOutBytes += b.length;
        if (outLen < maxCap) {
          const take = Math.min(b.length, maxCap - outLen);
          outChunks.push(take === b.length ? b : b.subarray(0, take));
          outLen += take;
          if (take < b.length) outOverflow = true;
        } else {
          outOverflow = true;
        }
      });
      proc.stderr.on("data", (chunk) => {
        const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalErrBytes += b.length;
        if (errLen < 256 * 1024) {
          const take = Math.min(b.length, 256 * 1024 - errLen);
          errChunks.push(take === b.length ? b : b.subarray(0, take));
          errLen += take;
          if (take < b.length) errOverflow = true;
        } else {
          errOverflow = true;
        }
      });
      proc.on("error", (err) => finish(err));
      proc.on("close", (code) => {
        const outBuf = Buffer.concat(outChunks);
        const errText = Buffer.concat(errChunks).toString("utf8");
        finish(null, {
          exitCode: code == null ? -1 : code,
          stdout: runOpts.rawBuffer ? outBuf : outBuf.toString("utf8"),
          stderr: errText,
          outOverflow,
          errOverflow,
          overflow: outOverflow || errOverflow,
          totalOutBytes,
          totalErrBytes,
          transport: controlPath ? "controlmaster" : "oneshot",
        });
      });

      if (runOpts.stdinData !== undefined && runOpts.stdinData !== null) {
        try { proc.stdin.end(runOpts.stdinData); } catch {}
      } else {
        try { proc.stdin.end(); } catch {}
      }
    });
  };

  const hostSigOf = (host, cfg) => JSON.stringify([
    host.sshHost, host.hostName, host.user, host.port, host.identityFile, host.proxyJump, cfg.strictHostKeyChecking,
  ]);

  const pruneWorkersForHost = (host, cfg) => {
    const raw = (workersByHost.get(host.id) || []).filter((w) => !w.closed);
    const sig = hostSigOf(host, cfg);
    const valid = [];
    for (const w of raw) {
      if (w.hostSignature() !== sig) {
        if (!w.busy) {
          w.close();
        } else {
          w._detached = true;
          detachedWorkers.add(w);
        }
      } else {
        valid.push(w);
      }
    }
    if (valid.length > 0) workersByHost.set(host.id, valid);
    else workersByHost.delete(host.id);
    return valid;
  };

  const makeDestroyedError = () => {
    const e = new Error("SSH engine has been destroyed");
    e.code = "ENGINE_DESTROYED";
    e.beforeWrite = true;
    return e;
  };

  const spawnPooledWorker = (host, cfg) => {
    if (destroyed) throw makeDestroyedError();
    const worker = new PersistentSshWorker(host, cfg, {
      sshBin,
      spawnFn,
      isRealSpawn: spawnFn === cp.spawn,
      killFn: opts.killFn,
      sigkillDelayMs: opts.sigkillDelayMs,
      platform,
      homeDir,
      controlPath: getControlPathForHost(host, cfg),
    });
    worker.busy = true;
    const list = workersByHost.get(host.id) || [];
    list.push(worker);
    workersByHost.set(host.id, list);
    return worker;
  };

  const bestEffortCleanupRemotePid = (host, cfg, remotePid) => {
    if (destroyed || !Number.isInteger(remotePid) || remotePid <= 1) return;
    const idle = pruneWorkersForHost(host, cfg).find((w) => !w.busy && w.ready && !w.closed);
    if (!idle) return;
    idle.busy = true;
    const cleanupCmd = `pkill -TERM -P ${remotePid} 2>/dev/null || true; kill -TERM -- -${remotePid} ${remotePid} 2>/dev/null || kill -TERM ${remotePid} 2>/dev/null || true`;
    idle.run(cleanupCmd, { timeoutMs: 2500, _callerOwnsBusy: true, maxOutBytes: 2048 })
      .catch(() => {})
      .finally(() => releaseWorker(host.id, idle));
  };

  const releaseWorker = (hostId, worker) => {
    if (worker && (destroyed || worker._detached)) {
      detachedWorkers.delete(worker);
      worker.busy = false;
      worker.close();
    }
    const isTracked = Boolean(worker && (workersByHost.get(hostId) || []).includes(worker));
    const isReusable = Boolean(!destroyed && worker && !worker._detached && isTracked && !worker.closed && worker.ready && worker.proc && worker.proc.exitCode === null);
    if (!isReusable) {
      if (worker) {
        worker.busy = false;
        if (!worker.closed) worker.close();
      }
      const cur = (workersByHost.get(hostId) || []).filter((w) => !w.closed);
      if (cur.length > 0) workersByHost.set(hostId, cur);
      else workersByHost.delete(hostId);
      if (destroyed) return;
      // Wake next FIFO waiter so it can immediately spawn a replacement instead of stalling for grace timer
      const q = waitQueuesByHost.get(hostId);
      while (q && q.length > 0) {
        const waiter = q.shift();
        if (waiter.settled) continue;
        waiter.settled = true;
        if (waiter.timer) clearTimeout(waiter.timer);
        if (q.length === 0) waitQueuesByHost.delete(hostId);
        waiter.resolve(null);
        break;
      }
      return;
    }
    const q = waitQueuesByHost.get(hostId);
    while (q && q.length > 0) {
      const waiter = q.shift();
      if (waiter.settled) continue;
      if (waiter.sig && worker.hostSignature() !== waiter.sig) {
        waiter.settled = true;
        if (waiter.timer) clearTimeout(waiter.timer);
        waiter.resolve(null);
        continue;
      }
      waiter.settled = true;
      if (waiter.timer) clearTimeout(waiter.timer);
      if (q.length === 0) {
        waitQueuesByHost.delete(hostId);
      } else {
        // Queue made forward progress: refresh grace timers for remaining waiters
        // so rapid bursts keep reusing the warm worker instead of triggering spurious cold ssh spawns.
        for (const rem of q) {
          if (rem.settled || !rem.refresh) continue;
          rem.refresh();
        }
      }
      worker.busy = true;
      waiter.resolve(worker);
      return;
    }
    worker.busy = false;
  };

  /**
   * Acquire a persistent worker using a per-host FIFO wait queue:
   * - Returns an idle ready worker immediately (0ms wait).
   * - If 0 workers exist, spawns worker #1 immediately.
   * - If workers exist and all are busy: waits briefly (`poolWaitGraceMs`) before spawning worker #2,
   *   and waits (`poolOverflowWaitMs`) when at `maxWorkersPerHost` before spilling over to `oneshot`.
   */
  const acquireWorker = async (host, cfg, runOpts = {}) => {
    if (destroyed) return null;
    const list = pruneWorkersForHost(host, cfg);
    const idle = list.find((w) => !w.busy && w.ready);
    if (idle) {
      idle.busy = true;
      return idle;
    }
    if (list.length === 0) {
      return spawnPooledWorker(host, cfg);
    }
    const strictPool = runOpts.transport === "pool";
    const timeoutMs = clampInt(runOpts.timeoutMs, 500, HARD_MAX_COMMAND_TIMEOUT_MS, cfg.commandTimeoutMs);
    const waitMs = list.length < maxWorkersPerHost
      ? Math.min(poolWaitGraceMs, Math.max(0, timeoutMs - 200))
      : (strictPool ? Math.max(200, timeoutMs - 200) : Math.min(poolOverflowWaitMs, Math.max(0, timeoutMs - 300)));

    if (waitMs > 0) {
      const sig = hostSigOf(host, cfg);
      const deadlineAt = Date.now() + Math.max(waitMs, Math.min(timeoutMs - 300, waitMs * 3));
      const handed = await new Promise((resolve) => {
        const onExpire = () => {
          if (waiter.settled) return;
          waiter.settled = true;
          const q = waitQueuesByHost.get(host.id);
          if (q) {
            const idx = q.indexOf(waiter);
            if (idx >= 0) q.splice(idx, 1);
            if (q.length === 0) waitQueuesByHost.delete(host.id);
          }
          resolve(null);
        };
        const waiter = {
          sig,
          settled: false,
          timer: null,
          resolve,
          refresh() {
            if (this.settled) return;
            const left = deadlineAt - Date.now();
            if (left <= 0) return;
            if (this.timer) clearTimeout(this.timer);
            this.timer = setTimeout(onExpire, Math.min(waitMs, left));
          },
        };
        waiter.timer = setTimeout(onExpire, waitMs);
        let q = waitQueuesByHost.get(host.id);
        if (!q) { q = []; waitQueuesByHost.set(host.id, q); }
        q.push(waiter);
      });
      if (handed) {
        if (destroyed) {
          releaseWorker(host.id, handed);
          return null;
        }
        return handed;
      }
    }

    if (destroyed) return null;
    // Re-check after waiting (a worker may have exited or become idle)
    const after = pruneWorkersForHost(host, cfg);
    const idleAfter = after.find((w) => !w.busy && w.ready);
    if (idleAfter) {
      idleAfter.busy = true;
      return idleAfter;
    }
    if (after.length < maxWorkersPerHost) {
      return spawnPooledWorker(host, cfg);
    }
    return null; // Caller will fall back to oneshot (or fail if strict pool)
  };

  const isFatalSshError = (err) => {
    if (!err || err.code !== "SSH_DISCONNECTED") return false;
    const transportText = typeof err.transportStderr === "string"
      ? err.transportStderr
      : (err.beforeWrite ? String(err.stderr || err.message || "") : "");
    return Boolean(transportText && /auth|permission denied|host key|resolve|refused|timed out/i.test(transportText));
  };

  const execScriptOnHost = async (host, cfg, script, runOpts = {}) => {
    if (destroyed) throw makeDestroyedError();
    const mode = runOpts.transport || "auto";
    const wantPool = mode === "pool" || (mode === "auto" && cfg.persistentPool !== false && !nonPosixHosts.has(host.id));

    if (wantPool) {
      let worker = await acquireWorker(host, cfg, runOpts);
      if (destroyed) {
        if (worker) releaseWorker(host.id, worker);
        throw makeDestroyedError();
      }
      if (worker) {
        const workerOpts = {
          timeoutMs: runOpts.timeoutMs,
          maxBytes: runOpts.maxBytes,
          maxOutBytes: runOpts.maxOutBytes,
          maxErrBytes: runOpts.maxErrBytes,
          forceBase64: Boolean(runOpts.forceBase64),
          _callerOwnsBusy: true,
        };
        try {
          const r = await worker.run(script, workerOpts);
          releaseWorker(host.id, worker);
          return Object.assign(r, { transport: "pool" });
        } catch (err) {
          releaseWorker(host.id, worker);
          if (destroyed || (err && err.code === "ENGINE_DESTROYED")) {
            throw makeDestroyedError();
          }
          if (err && err.code === "NON_POSIX_FALLBACK") {
            nonPosixHosts.add(host.id);
            if (err.noPosixSh) noPosixShHosts.add(host.id);
            if (mode === "pool") throw err;
          } else if (err && err.code === "CMD_TIMEOUT") {
            if (err.remotePid) bestEffortCleanupRemotePid(host, cfg, err.remotePid);
            throw err;
          } else if (isFatalSshError(err)) {
            throw new Error(classifySshFailure(err.transportStderr || err.stderr || err.message, err.exitCode));
          } else if (err && err.code === "SSH_DISCONNECTED") {
            cleanupStaleControlSocketIfNeeded(host.id, err.stderr || err.message);
            // Smart reconnect: ONLY retry if payload was never sent OR command is provably idempotent/read-only.
            // Respawn a fresh pooled worker (not oneshot) so the very next call stays warm!
            const safeToRetry = Boolean(err.beforeWrite || runOpts.idempotent);
            if (!safeToRetry) {
              const e = new Error(`SSH connection dropped after command was transmitted (${err.message || "disconnected"}); not auto-retrying mutating command to avoid duplicate execution.`);
              e.code = "SSH_DISCONNECTED_INFLIGHT";
              throw e;
            }
            const fresh = spawnPooledWorker(host, cfg);
            try {
              const r2 = await fresh.run(script, workerOpts);
              releaseWorker(host.id, fresh);
              return Object.assign(r2, { transport: "pool", reconnected: true });
            } catch (err2) {
              releaseWorker(host.id, fresh);
              if (destroyed || (err2 && err2.code === "ENGINE_DESTROYED")) {
                throw makeDestroyedError();
              }
              if (err2 && err2.code === "NON_POSIX_FALLBACK") {
                nonPosixHosts.add(host.id);
                if (err2.noPosixSh) noPosixShHosts.add(host.id);
                if (mode === "pool") throw err2;
              } else if (err2 && err2.code === "CMD_TIMEOUT") {
                if (err2.remotePid) bestEffortCleanupRemotePid(host, cfg, err2.remotePid);
                throw err2;
              } else if (isFatalSshError(err2)) {
                throw new Error(classifySshFailure(err2.transportStderr || err2.stderr || err2.message, err2.exitCode));
              } else if (err2 && err2.code === "SSH_DISCONNECTED" && !err2.beforeWrite && !runOpts.idempotent) {
                const e = new Error(`SSH connection dropped after command was transmitted on retry (${err2.message || "disconnected"}); not auto-retrying mutating command to avoid duplicate execution.`);
                e.code = "SSH_DISCONNECTED_INFLIGHT";
                throw e;
              } else if (mode === "pool" || !runOpts.idempotent) {
                // Never fall through to a 3rd execution (oneshot) for non-idempotent commands!
                throw err2;
              }
            }
          } else if (mode === "pool" || (!err.beforeWrite && !runOpts.idempotent)) {
            throw err;
          }
          // Fall through once to one-shot ONLY on NON_POSIX_FALLBACK or idempotent/pre-write failure
        }
      } else if (mode === "pool") {
        const e = new Error(`All ${maxWorkersPerHost} persistent SSH workers for '${host.id}' are busy`);
        e.code = "POOL_BUSY";
        throw e;
      }
    }

    if (destroyed) throw makeDestroyedError();
    // One-shot fallback: pass raw command on non-POSIX (Windows OpenSSH without sh) or when rawCommand requested
    if (runOpts.rawCommand) {
      return runOneShotRaw(host, cfg, script, runOpts);
    }
    if (noPosixShHosts.has(host.id)) {
      if (typeof runOpts.rawFallbackCommand === "string" && runOpts.rawFallbackCommand) {
        const rRaw = await runOneShotRaw(host, cfg, runOpts.rawFallbackCommand, runOpts);
        if (rRaw.exitCode === 255 && rRaw.stderr) {
          throw new Error(classifySshFailure(rRaw.stderr, rRaw.exitCode));
        }
        return rRaw;
      }
      const detail = runOpts.nonPosixReason ? `: ${runOpts.nonPosixReason}` : ". Use ssh_exec with single commands instead";
      const npe = new Error(`Remote host '${host.id}' does not provide POSIX 'sh' (e.g. Windows OpenSSH)${detail}.`);
      npe.code = "NON_POSIX_REMOTE";
      throw npe;
    }
    const r = await runOneShotRaw(host, cfg, "sh -s", Object.assign({}, runOpts, { stdinData: `${script}\n` }));
    if (r.exitCode === 255 && r.stderr) {
      throw new Error(classifySshFailure(r.stderr, r.exitCode));
    }
    if (isNonPosixHandshakeFailure(r.stderr, r.exitCode)) {
      nonPosixHosts.add(host.id);
      noPosixShHosts.add(host.id);
      if (typeof runOpts.rawFallbackCommand === "string" && runOpts.rawFallbackCommand) {
        const rRaw = await runOneShotRaw(host, cfg, runOpts.rawFallbackCommand, runOpts);
        if (rRaw.exitCode === 255 && rRaw.stderr) {
          throw new Error(classifySshFailure(rRaw.stderr, rRaw.exitCode));
        }
        return rRaw;
      }
      const detail = runOpts.nonPosixReason ? `: ${runOpts.nonPosixReason}` : ". Use ssh_exec with single commands instead";
      const npe = new Error(`Remote host '${host.id}' does not provide POSIX 'sh' (e.g. Windows OpenSSH)${detail}.`);
      npe.code = "NON_POSIX_REMOTE";
      throw npe;
    }
    return r;
  };

  const warmupSingleHost = async (host, cfg, timeoutMs = 10000) => {
    const t0 = Date.now();
    if (destroyed) {
      return { ok: false, id: host.id, badge: host.badge, alreadyWarm: false, latencyMs: 0, error: "ENGINE_DESTROYED" };
    }
    if (cfg.persistentPool === false || nonPosixHosts.has(host.id)) {
      return { ok: true, id: host.id, badge: host.badge, alreadyWarm: false, skipped: true, latencyMs: 0 };
    }
    const existing = pruneWorkersForHost(host, cfg).find((w) => w.ready && !w.closed);
    if (existing) {
      return { ok: true, id: host.id, badge: host.badge, alreadyWarm: true, latencyMs: 0, meta: existing.meta || undefined };
    }
    const worker = await acquireWorker(host, cfg, { timeoutMs, transport: "pool" });
    if (!worker) {
      return { ok: false, id: host.id, badge: host.badge, alreadyWarm: false, latencyMs: Date.now() - t0, error: "POOL_BUSY" };
    }
    try {
      const wasReady = worker.ready;
      await worker.ensureConnected(timeoutMs);
      const meta = worker.meta;
      releaseWorker(host.id, worker);
      return { ok: true, id: host.id, badge: host.badge, alreadyWarm: wasReady, latencyMs: Date.now() - t0, meta: meta || undefined };
    } catch (err) {
      releaseWorker(host.id, worker);
      if (err && err.code === "NON_POSIX_FALLBACK") {
        nonPosixHosts.add(host.id);
        if (err.noPosixSh) noPosixShHosts.add(host.id);
      }
      return {
        ok: false,
        id: host.id,
        badge: host.badge,
        alreadyWarm: false,
        latencyMs: Date.now() - t0,
        error: redactSecrets(isFatalSshError(err) ? classifySshFailure(err.transportStderr || err.stderr || err.message, err.exitCode) : (err && err.message ? err.message : "WARMUP_FAILED")),
      };
    }
  };

  const triggerAutoWarmup = () => {
    if (opts.disableAutoWarmup || process.env.RUDEX_SSH_NO_AUTO_WARMUP === "1") return;
    const cfg = loadConfig();
    if (!cfg.enabled || cfg.persistentPool === false || cfg.autoWarmup === false) return;
    const attached = cfg.hosts.filter((h) => h.attached !== false);
    if (attached.length === 0 || attached.length > MAX_AUTO_WARMUP_HOSTS) return;
    const timeoutMs = Math.max(5000, (cfg.connectTimeoutSec + 3) * 1000);
    for (const h of attached) {
      warmupSingleHost(h, cfg, timeoutMs).catch(() => {});
    }
  };

  const wrapForShell = (rawCmd, shellMode) => {
    if (shellMode !== "bash") return String(rawCmd || "");
    const raw = String(rawCmd || "");
    const b64 = Buffer.from(raw, "utf8").toString("base64");
    const mark = `__RX_BASH_${crypto.randomBytes(6).toString("hex")}__`;
    if (Buffer.byteLength(raw, "utf8") <= 65536) {
      return [
        `if ! command -v bash >/dev/null 2>&1; then printf 'bash: not found on remote host\\n' >&2; exit 127; fi`,
        POSIX_B64_DEC_INIT,
        `_rx_bs=$(base64 "$_rx_bd" <<'${mark}'`,
        b64,
        mark,
        `) || exit $?`,
        `_rx_bnl=$(printf '\\nx'); _rx_bnl=\${_rx_bnl%x}`,
        `bash -c "$_rx_bs$_rx_bnl" </dev/null; _rx_brc=$?; unset _rx_bs; (exit "$_rx_brc")`,
      ].join("\n");
    }
    return [
      `if ! command -v bash >/dev/null 2>&1; then printf 'bash: not found on remote host\\n' >&2; exit 127; fi`,
      POSIX_B64_DEC_INIT,
      `{`,
      `  _rx_bf=$(umask 077; mktemp "\${TMPDIR:-/tmp}/.rx_b.XXXXXX" 2>/dev/null) || { (umask 077; set -C; : > "\${TMPDIR:-/tmp}/.rx_b.$$") 2>/dev/null && _rx_bf="\${TMPDIR:-/tmp}/.rx_b.$$"; }`,
      `  if [ -n "$_rx_bf" ]; then if base64 "$_rx_bd" > "$_rx_bf"; then bash "$_rx_bf" </dev/null; _rx_brc=$?; else _rx_brc=$?; fi; rm -f -- "$_rx_bf"; (exit "$_rx_brc"); else base64 "$_rx_bd" | (exec 3<&0; bash /dev/fd/3 </dev/null); fi`,
      `} <<'${mark}'`,
      b64,
      mark,
    ].join("\n");
  };

  const detectShellHint = (exitCode, stderr, shellMode) => {
    if (exitCode !== 0 && shellMode !== "bash" && /illegal option\s+-o\s+pipefail|invalid option.*pipefail|set:.*pipefail/i.test(String(stderr || ""))) {
      return "Remote worker defaults to POSIX /bin/sh (dash), which does not support 'set -o pipefail'. Re-run with shell: \"bash\" or use POSIX 'set -eu'.";
    }
    return undefined;
  };

  const buildUserCommandScript = (command, host, args = {}) => {
    const lines = [];
    if (args.env && typeof args.env === "object" && !Array.isArray(args.env)) {
      for (const [k, v] of Object.entries(args.env)) {
        if (!isSafeEnvKey(k)) {
          throw new Error(`Invalid environment variable name: '${k}'`);
        }
        lines.push(`export ${k}=${shellSingleQuote(String(v == null ? "" : v))}`);
      }
    }
    const cwd = cleanSingleLine(args.cwd || host.defaultCwd || "", 512);
    if (cwd) {
      if (cwd === "~") lines.push('cd "$HOME" || exit 1');
      else if (cwd.startsWith("~/")) lines.push(`cd "$HOME/"${shellSingleQuote(cwd.slice(2))} || exit 1`);
      else lines.push(`cd -- ${shellSingleQuote(cwd)} || exit 1`);
    }
    const shellMode = args.shell === "bash" ? "bash" : "sh";
    lines.push(command ? wrapForShell(command, shellMode) : "");
    return lines.join("\n");
  };

  const probeSingleHost = async (host, cfg, timeoutMs = 10000, detail = "full") => {
    const t0 = Date.now();
    // A live shell round-trip, without the inventory subprocesses or account details.
    // Keep the marker separate from arbitrary login banners and require a successful exit.
    const brief = detail === "brief";
    const marker = "__RUDEX_STATUS_OK__";
    const probeScript = brief ? `printf '%s\\n' '${marker}'` : [
      'os=$(. /etc/os-release 2>/dev/null && printf "%s" "${PRETTY_NAME:-$NAME}" || uname -sr 2>/dev/null || echo unknown)',
      'arch=$(uname -m 2>/dev/null || echo unknown)',
      'read hn </proc/sys/kernel/hostname 2>/dev/null || hn=$(hostname 2>/dev/null || echo unknown)',
      'usr=${USER:-$(id -un 2>/dev/null || whoami 2>/dev/null || echo unknown)}',
      'if read _l1 _l2 _l3 _ </proc/loadavg 2>/dev/null; then load="$_l1 $_l2 $_l3"; else load=$(uptime 2>/dev/null | sed -n \'s/.*load average[s]*: //p\' | tr -d \',\'); fi',
      'up=$(awk \'{printf "%dd %dh %dm", $1/86400, ($1%86400)/3600, ($1%3600)/60}\' /proc/uptime 2>/dev/null || uptime -p 2>/dev/null || uptime 2>/dev/null | sed -n \'s/.*up \\{1,\\}\\(.*\\), \\{1,\\}[0-9]\\{1,\\} user.*/\\1/p\' | sed \'s/[[:space:]]*$//\' || echo "")',
      'mem=""',
      '[ -r /proc/meminfo ] && mem=$(awk \'/^MemTotal:/{t=$2}/^MemAvailable:/{a=$2}END{if(t>0){u=int((t-a)/1024);tm=int(t/1024);printf "%d/%d MB (%.0f%%)",u,tm,(tm>0?u*100/tm:0)}}\' /proc/meminfo 2>/dev/null || true)',
      'if [ -z "$mem" ] && command -v free >/dev/null 2>&1; then mem=$(free -m 2>/dev/null | awk \'NR==2&&$2>0{printf "%s/%s MB (%.0f%%)", $3, $2, $3*100/$2}\'); fi',
      'if [ -z "$mem" ]; then _tb=$(sysctl -n hw.memsize 2>/dev/null || sysctl -n hw.physmem 2>/dev/null || true); [ -n "$_tb" ] && mem=$(awk -v b="$_tb" \'BEGIN{if(b>0) printf "%d MB total", int(b/1048576)}\'); fi',
      '_df=$(df -Ph / 2>/dev/null || df -h / 2>/dev/null || true)',
      'disk=$(printf \'%s\\n\' "$_df" | awk \'NR==2{printf "%s/%s (%s)", $3, $2, $5}\')',
      'printf "OS=%s\\nARCH=%s\\nHOST=%s\\nUSER=%s\\nLOAD=%s\\nUP=%s\\nMEM=%s\\nDISK=%s\\n" "$os" "$arch" "$hn" "$usr" "$load" "$up" "$mem" "$disk"',
    ].join("\n");
    try {
      const r = await execScriptOnHost(host, cfg, probeScript, { timeoutMs, idempotent: true });
      const latencyMs = Date.now() - t0;
      if (brief) {
        const ok = r.exitCode === 0 && String(r.stdout || "").split(/\r?\n/).includes(marker);
        return {
          ok, id: host.id, badge: host.badge, readOnly: Boolean(cfg.readOnlyAll || host.readOnly),
          latencyMs, transport: r.transport,
          error: ok ? "" : r.exitCode === 0 ? "NO_PROBE_REPLY" : `exit ${r.exitCode}`,
        };
      }
      const kv = {};
      for (const line of String(r.stdout || "").split(/\r?\n/)) {
        const eq = line.indexOf("=");
        if (eq > 0) kv[line.slice(0, eq)] = line.slice(eq + 1).trim();
      }
      return {
        ok: r.exitCode === 0,
        id: host.id,
        label: host.label,
        badge: host.badge,
        sshHost: host.sshHost,
        attached: host.attached,
        readOnly: Boolean(cfg.readOnlyAll || host.readOnly),
        latencyMs,
        transport: r.transport,
        os: kv.OS || "",
        arch: kv.ARCH || "",
        hostname: kv.HOST || "",
        user: kv.USER || "",
        load: kv.LOAD || "",
        uptime: kv.UP || "",
        memory: kv.MEM || "",
        disk: kv.DISK || "",
        error: r.exitCode === 0 ? "" : redactSecrets((r.stderr || "").trim() || `exit ${r.exitCode}`),
      };
    } catch (err) {
      return {
        ok: false,
        id: host.id,
        ...(!brief && { label: host.label, sshHost: host.sshHost, attached: host.attached }),
        badge: host.badge,
        readOnly: Boolean(cfg.readOnlyAll || host.readOnly),
        latencyMs: Date.now() - t0,
        error: redactSecrets(err && err.message ? err.message : "PROBE_FAILED"),
      };
    }
  };

  const resolveEffectiveHost = (cfg, requestedHost, optsResolve = {}) => {
    const attached = cfg.hosts.filter((h) => h.attached !== false);
    if (requestedHost != null && typeof requestedHost !== "string") {
      return { ok: false, error: "INVALID_ARGS", message: "Pass an explicit host name or omit 'host'." };
    }
    if (requestedHost && String(requestedHost).trim()) {
      return resolveHostQuery(cfg.hosts, requestedHost, optsResolve);
    }
    const def = sessionDefaultHost || cfg.defaultHost || "auto";
    if (def === "local") {
      return { ok: false, error: "HOST_REQUIRED", message: "Local work is selected. Use local tools or specify the intended remote 'host'." };
    }
    if (def && def !== "auto") {
      const found = attached.find((h) => h.id === def);
      if (found) {
        if (sessionHostSignature && hostSigOf(found, cfg) !== sessionHostSignature) {
          return { ok: false, error: "HOST_CHANGED", message: `Connection settings changed for '${def}'. Verify the target and pass 'host' explicitly or select it again.` };
        }
        return { ok: true, host: found };
      }
      // Another VPS becoming the only attached host does not make it the selected one.
      return {
        ok: false, error: "HOST_NOT_FOUND",
        message: `Selected host '${def}' is no longer attached. Pass an explicit 'host' or select another with ssh_hosts(action:'use').`,
        available: attached.map((h) => ({ id: h.id, label: h.label, badge: h.badge })),
      };
    }
    if (attached.length === 1) {
      return { ok: true, host: attached[0] };
    }
    return {
      ok: false,
      error: "HOST_REQUIRED",
      message: attached.length === 0
        ? "No VPS hosts are attached. Add servers in Rudex Studio -> Агент -> Серверы (VPS)."
        : `Multiple VPS hosts attached (${attached.map((h) => h.id).join(", ")}). Pass explicit 'host' (or 'hosts' array / 'all').`,
      available: attached.map((h) => ({ id: h.id, label: h.label, badge: h.badge, aliases: h.aliases })),
    };
  };

  // Only share simultaneous status requests. No TTL, no cached shell results.
  // Include all effective connection options to isolate reloads of the same host ID.
  const readHealth = async (host, cfg, timeoutMs, detail) => {
    const key = JSON.stringify([host, { ...cfg, hosts: undefined }, timeoutMs, detail]);
    let job = pendingHealth.get(key);
    if (!job) {
      job = probeSingleHost(host, cfg, timeoutMs, detail);
      pendingHealth.set(key, job);
    }
    try {
      return { ...await job };
    } finally {
      if (pendingHealth.get(key) === job) pendingHealth.delete(key);
    }
  };

  const handleSshHosts = async (args = {}) => {
    const cfg = loadConfig();
    const action = String(args.action || "list").trim().toLowerCase();

    if (action === "discover") {
      const disc = discoverSshConfigHosts({ fs: fsMod, homeDir, sshConfigPath });
      const attachedSet = new Set(cfg.hosts.map((h) => h.sshHost.toLowerCase()));
      return Object.assign(disc, {
        hosts: disc.hosts.map((h) => Object.assign({}, h, {
          alreadyConfigured: attachedSet.has(h.sshHost.toLowerCase()),
        })),
      });
    }

    if (action === "history") {
      const limit = clampInt(args.limit, 1, MAX_HISTORY_ENTRIES, 20);
      return { ok: true, count: history.length, entries: history.slice(-limit) };
    }

    if (action === "disconnect" || action === "use") {
      if (args.hosts != null || (args.host != null && typeof args.host !== "string")) {
        return { ok: false, error: "INVALID_ARGS", message: "This operation takes a single 'host'." };
      }
    }

    if (action === "disconnect") {
      let targetId = "all";
      if (args.host && String(args.host).toLowerCase() !== "all") {
        const res = resolveHostQuery(cfg.hosts, args.host, { onlyAttached: false });
        if (!res.ok) return res;
        targetId = res.host.id;
      }
      const closed = disconnectHost(targetId);
      return { ok: true, target: targetId, closedWorkers: closed };
    }

    if (action === "use") {
      const q = cleanSingleLine(args.host || "", 80).toLowerCase();
      if (!q || q === "auto" || q === "local") {
        sessionDefaultHost = q || "auto";
        sessionHostSignature = "";
        return { ok: true, activeDefault: sessionDefaultHost };
      }
      const res = resolveHostQuery(cfg.hosts, q, { onlyAttached: true });
      if (!res.ok) return res;
      sessionDefaultHost = res.host.id;
      sessionHostSignature = hostSigOf(res.host, cfg);
      return {
        ok: true,
        activeDefault: res.host.id,
        host: { id: res.host.id, label: res.host.label, badge: res.host.badge, defaultCwd: res.host.defaultCwd, readOnly: Boolean(cfg.readOnlyAll || res.host.readOnly) },
      };
    }

    const resolveHostsTargets = () => {
      if (args.host != null && (typeof args.host !== "string" || !args.host.trim())) {
        return { ok: false, error: "INVALID_ARGS", message: "Pass a non-empty 'host', or omit it to target the attached fleet." };
      }
      if (args.host && String(args.host).toLowerCase() !== "all") {
        const r = resolveHostQuery(cfg.hosts, args.host, { onlyAttached: !args.include_detached });
        return r.ok ? { ok: true, targets: [r.host] } : r;
      }
      if (args.hosts !== undefined && args.hosts !== null) {
        if (args.hosts === "all" || args.hosts === "*") {
          return { ok: true, targets: cfg.hosts.filter((h) => args.include_detached || h.attached !== false) };
        }
        if (!Array.isArray(args.hosts)) {
          return { ok: false, error: "INVALID_ARGS", message: "'hosts' must be an array of host names (or 'all'); use 'host' for a single host." };
        }
        if (args.hosts.length === 0) {
          return { ok: false, error: "INVALID_ARGS", message: "'hosts' array cannot be empty." };
        }
        const out = [];
        for (const q of args.hosts) {
          if (typeof q !== "string" || !q.trim()) {
            return { ok: false, error: "INVALID_ARGS", message: "Every entry in 'hosts' must be a non-empty string." };
          }
          const r = resolveHostQuery(cfg.hosts, q.trim(), { onlyAttached: !args.include_detached });
          if (!r.ok) return r;
          if (!out.some((t) => t.id === r.host.id)) out.push(r.host);
        }
        return { ok: true, targets: out };
      }
      return { ok: true, targets: cfg.hosts.filter((h) => args.include_detached || h.attached !== false) };
    };

    if (action === "warmup") {
      if (!cfg.enabled && !opts.allowWhenDisabled) {
        return { ok: false, error: "SSH_FLEET_DISABLED", message: "Rudex Multi-VPS (SSH Fleet) is disabled in Rudex Studio -> Агент -> Серверы (VPS)." };
      }
      const tr = resolveHostsTargets();
      if (!tr.ok) return tr;
      const targets = tr.targets;
      if (targets.length === 0) {
        return { ok: true, warmed: 0, skipped: 0, total: 0, results: [], summary: "No attached VPS hosts configured." };
      }
      const timeoutMs = clampInt(args.timeout_ms, 2000, 30000, Math.max(8000, (cfg.connectTimeoutSec + 3) * 1000));
      const results = await Promise.all(targets.map((h) => warmupSingleHost(h, cfg, timeoutMs)));
      const warmed = results.filter((r) => r.ok && !r.skipped).length;
      const skipped = results.filter((r) => r.skipped).length;
      const summary = results.map((r) => (
        r.ok
          ? `[${r.badge}] ${r.alreadyWarm ? "WARM" : (r.skipped ? "SKIP" : `READY ${r.latencyMs}ms`)}`
          : `[${r.badge}] FAIL ${r.latencyMs}ms · ${r.error}`
      )).join("\n");
      return { ok: results.every((r) => r.ok), warmed, skipped, total: results.length, results, summary };
    }

    if (action === "status" || action === "ping" || action === "probe") {
      if (!cfg.enabled && !opts.allowWhenDisabled) {
        return { ok: false, error: "SSH_FLEET_DISABLED", message: "Rudex Multi-VPS (SSH Fleet) is disabled in Rudex Studio -> Агент -> Серверы (VPS)." };
      }
      const detail = args.detail === undefined ? "full" : args.detail;
      if (detail !== "full" && detail !== "brief") {
        return { ok: false, error: "INVALID_ARGS", message: "Use detail 'brief' or 'full'." };
      }
      const tr = resolveHostsTargets();
      if (!tr.ok) return tr;
      const targets = tr.targets;
      if (targets.length === 0) {
        return { ok: true, enabled: cfg.enabled, online: 0, total: 0, results: [], summary: "No attached VPS hosts configured." };
      }
      const timeoutMs = clampInt(args.timeout_ms, 2000, 30000, Math.max(8000, (cfg.connectTimeoutSec + 3) * 1000));
      const results = await Promise.all(targets.map((h) => readHealth(h, cfg, timeoutMs, detail)));
      const online = results.filter((r) => r.ok).length;
      const summary = results.map((r) => {
        if (detail === "brief") return `[${r.badge}] ${r.id} ${r.ok ? "OK" : "FAIL"} ${r.latencyMs}ms${r.error ? " · " + r.error : ""}`;
        return r.ok
          ? `[${r.badge}] OK ${r.latencyMs}ms · ${r.os || r.hostname}${r.load ? ` · load ${r.load}` : ""}${r.memory ? ` · RAM ${r.memory}` : ""}${r.disk ? ` · Disk ${r.disk}` : ""}`
          : `[${r.badge}] FAIL ${r.latencyMs}ms · ${r.error}`;
      }).join("\n");
      return { ok: online === results.length, online, total: results.length, results, summary, ...(detail === "brief" && { detail }) };
    }

    if (action !== "list") {
      return {
        ok: false,
        error: "INVALID_ARGS",
        message: `Unknown ssh_hosts action '${action}'. Use: list, status, ping, probe, warmup, use, discover, history, disconnect.`,
      };
    }
    const includeDetached = Boolean(args.include_detached);
    const list = cfg.hosts
      .filter((h) => includeDetached || h.attached !== false)
      .map((h) => {
        const ws = (workersByHost.get(h.id) || []).filter((w) => !w.closed && w.ready);
        return {
          id: h.id,
          label: h.label,
          badge: h.badge,
          sshHost: h.sshHost,
          port: h.port || undefined,
          proxyJump: h.proxyJump || undefined,
          aliases: h.aliases,
          defaultCwd: h.defaultCwd,
          role: h.role,
          attached: h.attached,
          readOnly: Boolean(cfg.readOnlyAll || h.readOnly),
          connectedWorkers: ws.length,
        };
      });
    return {
      ok: true,
      enabled: cfg.enabled,
      readOnlyAll: cfg.readOnlyAll,
      blockDangerous: cfg.blockDangerous,
      activeDefault: sessionDefaultHost || cfg.defaultHost || "auto",
      attachedCount: cfg.hosts.filter((h) => h.attached !== false).length,
      totalCount: cfg.hosts.length,
      hosts: list,
    };
  };

  const handleSshExec = async (args = {}) => {
    const cfg = loadConfig();
    if (!cfg.enabled && !opts.allowWhenDisabled) {
      return { ok: false, error: "SSH_FLEET_DISABLED", message: "Rudex Multi-VPS (SSH Fleet) is disabled in Rudex Studio -> Агент -> Серверы (VPS)." };
    }

    // Batch mode A: heterogeneous multi-host `tasks: [{ id?, host, hosts?, command, cwd?, env?, shell?, delay_ms?, timeout_ms?, max_output_bytes?, confirm_dangerous? }]`
    if (Array.isArray(args.tasks) && args.tasks.length > 0) {
      if (args.tasks.length > MAX_BATCH_ITEMS) {
        return { ok: false, error: "TOO_MANY_TASKS", message: `Maximum ${MAX_BATCH_ITEMS} tasks per batch call.` };
      }
      const t0 = Date.now();
      const parentExplicitMax = args.max_output_bytes != null
        ? clampInt(args.max_output_bytes, 512, HARD_MAX_OUTPUT_BYTES, DEFAULT_MAX_OUTPUT_BYTES)
        : null;
      const autoPerTaskBytes = parentExplicitMax != null
        ? parentExplicitMax
        : Math.max(1024, Math.floor(7800 / args.tasks.length));
      const taskResults = await Promise.all(args.tasks.map(async (item, idx) => {
        const it = item && typeof item === "object" ? item : {};
        const delayMs = clampInt(it.delay_ms, 0, 60000, 0);
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
        const subHasExplicit = it.max_output_bytes !== undefined || parentExplicitMax !== null;
        const subArgs = {
          host: it.host !== undefined ? it.host : args.host,
          hosts: it.hosts,
          command: it.command,
          commands: it.commands,
          continue_on_error: it.continue_on_error !== undefined ? it.continue_on_error : args.continue_on_error,
          cwd: it.cwd !== undefined ? it.cwd : args.cwd,
          env: it.env !== undefined ? it.env : args.env,
          shell: it.shell !== undefined ? it.shell : args.shell,
          timeout_ms: it.timeout_ms !== undefined ? it.timeout_ms : args.timeout_ms,
          max_output_bytes: subHasExplicit ? (it.max_output_bytes !== undefined ? it.max_output_bytes : parentExplicitMax) : undefined,
          _autoBudgetBytes: subHasExplicit ? undefined : autoPerTaskBytes,
          confirm_dangerous: it.confirm_dangerous === true || args.confirm_dangerous === true,
          transport: it.transport || args.transport,
        };
        const r = await handleSshExec(subArgs);
        return Object.assign({ index: idx, id: it.id != null ? String(it.id) : undefined, delayMs: delayMs || undefined }, r);
      }));
      const succeeded = taskResults.filter((r) => r.ok).length;
      const durationMs = Date.now() - t0;
      const summary = taskResults.map((r) => {
        const tag = r.badge || r.host || (r.multiHost ? "MULTI" : "?");
        const label = r.id ? `#${r.index}(${r.id})` : `#${r.index}`;
        const first = String(r.stdout || r.summary || r.stderr || r.message || "").trim().split(/\r?\n/)[0] || "";
        const snip = first.length > 90 ? `${first.slice(0, 87)}...` : first;
        return `[${tag} ${label} ${r.ok ? "OK" : "ERR"}${r.durationMs != null ? ` ${r.durationMs}ms` : ""}]${snip ? ` ${snip}` : ""}`;
      }).join("\n");
      return {
        ok: succeeded === taskResults.length,
        batch: true,
        mode: "tasks",
        succeeded,
        total: taskResults.length,
        durationMs,
        summary,
        results: taskResults,
      };
    }

    const isCommandsBatch = Array.isArray(args.commands) && args.commands.length > 0;
    const command = typeof args.command === "string" ? args.command : "";
    if (!isCommandsBatch && !command.trim()) {
      return { ok: false, error: "COMMAND_REQUIRED", message: "Non-empty 'command', 'commands[]', or 'tasks[]' is required." };
    }
    const batchCommands = isCommandsBatch ? args.commands.map((c) => (typeof c === "string" ? c : "")) : null;
    if (batchCommands) {
      if (batchCommands.length > MAX_BATCH_ITEMS) {
        return { ok: false, error: "TOO_MANY_COMMANDS", message: `Maximum ${MAX_BATCH_ITEMS} commands per batch call.` };
      }
      if (batchCommands.some((c) => !c.trim())) {
        return { ok: false, error: "COMMAND_REQUIRED", message: "Every entry in 'commands[]' must be a non-empty string." };
      }
    }

    // Resolve single or multi-host targets
    let targets = [];
    const hasHostsArg = args.hosts !== undefined && args.hosts !== null;
    if (args.hosts === "all" || args.hosts === "*" || (!hasHostsArg && (args.host === "all" || args.host === "*"))) {
      targets = cfg.hosts.filter((h) => h.attached !== false);
      if (targets.length === 0) {
        return { ok: false, error: "NO_HOSTS_ATTACHED", message: "No VPS hosts are currently attached." };
      }
    } else if (hasHostsArg) {
      if (Array.isArray(args.hosts)) {
        if (args.hosts.length === 0) {
          return { ok: false, error: "INVALID_ARGS", message: "'hosts' array cannot be empty." };
        }
        for (const q of args.hosts) {
          if (typeof q !== "string" || !q.trim()) {
            return { ok: false, error: "INVALID_ARGS", message: "Every entry in 'hosts' must be a non-empty string." };
          }
          const r = resolveHostQuery(cfg.hosts, q.trim(), { onlyAttached: true });
          if (!r.ok) return r;
          if (!targets.some((t) => t.id === r.host.id)) targets.push(r.host);
        }
      } else if (typeof args.hosts === "string") {
        const parts = args.hosts.split(",").map((q) => q.trim()).filter(Boolean);
        if (parts.length === 0) {
          return { ok: false, error: "INVALID_ARGS", message: "'hosts' must contain at least one host name or 'all'." };
        }
        for (const q of parts) {
          const r = resolveHostQuery(cfg.hosts, q, { onlyAttached: true });
          if (!r.ok) return r;
          if (!targets.some((t) => t.id === r.host.id)) targets.push(r.host);
        }
      } else {
        return { ok: false, error: "INVALID_ARGS", message: "'hosts' must be an array of host names or 'all'." };
      }
    } else {
      const r = resolveEffectiveHost(cfg, args.host, { onlyAttached: true });
      if (!r.ok) return r;
      targets = [r.host];
    }

    // Safety guard: catastrophic / dangerous command check (checked across ALL commands in batch!)
    const allCmdsToCheck = batchCommands || [command];
    if (cfg.blockDangerous !== false) {
      for (let i = 0; i < allCmdsToCheck.length; i += 1) {
        const danger = checkDangerousCommand(allCmdsToCheck[i]);
        if (danger.blocked) {
          return { ok: false, error: "DANGEROUS_COMMAND_BLOCKED", message: batchCommands ? `Command #${i}: ${danger.reason}` : danger.reason };
        }
        if (danger.requiresConfirm && args.confirm_dangerous !== true) {
          return {
            ok: false,
            error: "CONFIRM_DANGEROUS_REQUIRED",
            message: `${batchCommands ? `Command #${i}: ` : ""}${danger.reason}. Ask the user for confirmation and re-run with confirm_dangerous: true if explicitly approved.`,
            targets: targets.map((t) => t.id),
          };
        }
      }
    }

    const hasExplicitMaxBytes = args.max_output_bytes != null;
    const baseAutoPool = args._autoBudgetBytes != null
      ? Math.max(512, Number(args._autoBudgetBytes) || DEFAULT_MAX_OUTPUT_BYTES)
      : (batchCommands || targets.length > 1 ? 8000 : DEFAULT_MAX_OUTPUT_BYTES);
    const defaultBudget = batchCommands
      ? Math.max(512, Math.floor(baseAutoPool / Math.max(1, targets.length * batchCommands.length)))
      : (targets.length > 1 ? Math.max(512, Math.floor(baseAutoPool / targets.length)) : baseAutoPool);
    const maxBytes = hasExplicitMaxBytes
      ? clampInt(args.max_output_bytes, 512, HARD_MAX_OUTPUT_BYTES, DEFAULT_MAX_OUTPUT_BYTES)
      : defaultBudget;
    const timeoutMs = clampInt(args.timeout_ms, 500, HARD_MAX_COMMAND_TIMEOUT_MS, cfg.commandTimeoutMs);
    const transportOpt = args.transport === "pool" || args.transport === "oneshot" ? args.transport : "auto";
    const shellMode = args.shell === "bash" ? "bash" : "sh";
    const continueOnError = args.continue_on_error !== false;
    const blockedRoEnvKey = (args.env && typeof args.env === "object" && !Array.isArray(args.env))
      ? Object.keys(args.env).find((k) => RO_BLOCKED_ENV_KEYS.has(k))
      : undefined;
    const allIdempotent = !blockedRoEnvKey && allCmdsToCheck.every((c) => checkReadOnlyCommand(c).allowed);

    const buildBatchCommandsScript = (cmds, host, btok) => {
      const prefix = buildUserCommandScript("", host, args).replace(/\n$/, "");
      const parts = [];
      if (prefix) parts.push(prefix);
      parts.push("_rb_nl=$(printf '\\nx'); _rb_nl=${_rb_nl%x}");
      parts.push(POSIX_B64_DEC_INIT);
      parts.push("_rb_stop=0");
      for (let i = 0; i < cmds.length; i += 1) {
        const rawC = cmds[i];
        const c = shellMode === "bash" ? wrapForShell(rawC, "bash") : rawC;
        const execLine = shellMode === "sh" && canUseQuotedFastPath(c)
          ? `( eval ${shellSingleQuote(`${c}\n`)} ) </dev/null`
          : `_rb_s=$(printf '%s' ${shellSingleQuote(Buffer.from(c, "utf8").toString("base64"))} | base64 "$_rx_bd"); ( eval "$_rb_s$_rb_nl" ) </dev/null; unset _rb_s`;
        const nextOutStart = i + 1 < cmds.length ? `__RXBS_${btok}_${i + 1}__\\n` : "";
        const nextErrStart = i + 1 < cmds.length ? `__RXES_${btok}_${i + 1}__\\n` : "";
        if (continueOnError) {
          parts.push(`${execLine}; _rb_rc=$?; printf '\\n__RXBO_${btok}_${i}__:%d\\n${nextOutStart}' "$_rb_rc"; printf '\\n__RXBE_${btok}_${i}__\\n${nextErrStart}' >&2`);
        } else {
          parts.push(`if [ "$_rb_stop" = "0" ]; then ${execLine}; _rb_rc=$?; [ "$_rb_rc" -ne 0 ] && _rb_stop=1; printf '\\n__RXBO_${btok}_${i}__:%d\\n${nextOutStart}' "$_rb_rc"; printf '\\n__RXBE_${btok}_${i}__\\n${nextErrStart}' >&2; fi`);
        }
      }
      return parts.join("\n");
    };

    const parseBatchOutputs = (cmds, rawOut, rawErr, btok, perCmdMaxBytes, streamOutOverflow) => {
      const outMap = new Map();
      const errMap = new Map();
      const truncBannerRe = /\n\.\.\. \[truncated \d+ bytes of \d+ total\] \.\.\.\n/;
      const outBanner = streamOutOverflow ? truncBannerRe.exec(rawOut) : null;
      const errBanner = truncBannerRe.exec(rawErr);
      let oCursor = 0;
      let eCursor = 0;
      for (let i = 0; i < cmds.length; i += 1) {
        const oMark = `__RXBO_${btok}_${i}__:`;
        const oi = rawOut.indexOf(oMark, oCursor);
        if (oi >= 0) {
          const nl = rawOut.indexOf("\n", oi + oMark.length);
          const rcEnd = nl >= 0 ? nl : rawOut.length;
          const rc = parseInt(rawOut.slice(oi + oMark.length, rcEnd).trim(), 10);
          let bodyStart = oCursor;
          let lostHead = false;
          if (i > 0) {
            const sMark = `__RXBS_${btok}_${i}__\n`;
            const si = rawOut.lastIndexOf(sMark, oi);
            if (si >= oCursor) {
              bodyStart = si + sMark.length;
            } else if (outBanner && outBanner.index >= oCursor && outBanner.index < oi) {
              // Start marker fell into the dropped middle of an overflowed batch stream — never merge prior cmd's head!
              bodyStart = outBanner.index + outBanner[0].length;
              lostHead = true;
            }
          }
          let body = rawOut.slice(bodyStart, oi);
          if (body.endsWith("\n")) body = body.slice(0, -1);
          outMap.set(i, { rc: Number.isFinite(rc) ? rc : 0, text: body, lostHead });
          oCursor = nl >= 0 ? nl + 1 : rawOut.length;
          if (i + 1 < cmds.length) {
            const nextS = `__RXBS_${btok}_${i + 1}__\n`;
            if (rawOut.startsWith(nextS, oCursor)) oCursor += nextS.length;
          }
        }
        const eMark = `__RXBE_${btok}_${i}__`;
        const ei = rawErr.indexOf(eMark, eCursor);
        if (ei >= 0) {
          const nl = rawErr.indexOf("\n", ei + eMark.length);
          let bodyStart = eCursor;
          if (i > 0) {
            const seMark = `__RXES_${btok}_${i}__\n`;
            const sei = rawErr.lastIndexOf(seMark, ei);
            if (sei >= eCursor) {
              bodyStart = sei + seMark.length;
            } else if (errBanner && errBanner.index >= eCursor && errBanner.index < ei) {
              bodyStart = errBanner.index + errBanner[0].length;
            }
          }
          let body = rawErr.slice(bodyStart, ei);
          if (body.endsWith("\n")) body = body.slice(0, -1);
          errMap.set(i, body);
          eCursor = nl >= 0 ? nl + 1 : rawErr.length;
          if (i + 1 < cmds.length) {
            const nextSE = `__RXES_${btok}_${i + 1}__\n`;
            if (rawErr.startsWith(nextSE, eCursor)) eCursor += nextSE.length;
          }
        }
      }
      const results = cmds.map((cmdStr, i) => {
        if (!outMap.has(i)) {
          if (streamOutOverflow) {
            return {
              index: i,
              command: cmdStr,
              ok: false,
              skipped: false,
              outputLostToOverflow: true,
              exitCode: -1,
              stdout: "",
              stderr: "",
              truncated: true,
              message: "Batch stdout exceeded stream capture cap before this command's sentinel; re-run individually or filter output.",
            };
          }
          return { index: i, command: cmdStr, ok: false, skipped: true, exitCode: -1, stdout: "", stderr: "", truncated: false };
        }
        const o = outMap.get(i);
        const ot = truncateSmart(o.text, perCmdMaxBytes);
        const et = truncateSmart(errMap.get(i) || "", Math.min(perCmdMaxBytes, 32 * 1024));
        const hint = detectShellHint(o.rc, et.text, shellMode);
        const outTrunc = Boolean(ot.truncated || o.lostHead);
        return {
          index: i,
          command: cmdStr,
          ok: o.rc === 0,
          exitCode: o.rc,
          stdout: o.lostHead ? `... [leading output dropped by batch stream overflow] ...\n${ot.text}` : ot.text,
          stderr: et.text,
          truncated: outTrunc || et.truncated,
          total_bytes: outTrunc ? ot.totalBytes : undefined,
          total_stderr_bytes: et.truncated ? et.totalBytes : undefined,
          hint,
        };
      });
      return { results, ranCount: outMap.size };
    };

    const runTarget = async (host) => {
      const t0 = Date.now();
      const effectiveRo = Boolean(cfg.readOnlyAll || host.readOnly);
      if (effectiveRo) {
        if (blockedRoEnvKey) {
          recordHistory({ tool: "ssh_exec", host: host.id, ok: false, blocked: "readonly", ms: 0 });
          return {
            ok: false,
            host: host.id,
            label: host.label,
            badge: host.badge,
            readOnly: true,
            error: "READ_ONLY_BLOCKED",
            message: `[${host.badge}] Environment variable '${blockedRoEnvKey}' is blocked in Read-Only mode. Disable Read-Only on this server in Rudex Studio to set it.`,
            exitCode: -1,
            stdout: "",
            stderr: "",
            durationMs: 0,
          };
        }
        for (let i = 0; i < allCmdsToCheck.length; i += 1) {
          const roCheck = checkReadOnlyCommand(allCmdsToCheck[i]);
          if (!roCheck.allowed) {
            recordHistory({ tool: "ssh_exec", host: host.id, ok: false, blocked: "readonly", ms: 0 });
            return {
              ok: false,
              host: host.id,
              label: host.label,
              badge: host.badge,
              readOnly: true,
              error: "READ_ONLY_BLOCKED",
              message: `[${host.badge}] ${batchCommands ? `Command #${i}: ` : ""}${roCheck.reason}. Disable Read-Only on this server in Rudex Studio to run mutating commands.`,
              exitCode: -1,
              stdout: "",
              stderr: "",
              durationMs: 0,
            };
          }
        }
      }

      if (batchCommands) {
        if (noPosixShHosts.has(host.id)) {
          return {
            ok: false,
            batch: true,
            mode: "commands",
            host: host.id,
            label: host.label,
            badge: host.badge,
            readOnly: effectiveRo,
            error: "NON_POSIX_REMOTE",
            message: `[${host.badge}] Remote host does not provide POSIX 'sh' (e.g. Windows OpenSSH). Batch 'commands[]' requires POSIX 'sh'; send single commands via ssh_exec instead.`,
            durationMs: 0,
          };
        }
        const btok = crypto.randomBytes(8).toString("hex");
        let bScript = "";
        try {
          bScript = buildBatchCommandsScript(batchCommands, host, btok);
        } catch (err) {
          return {
            ok: false,
            host: host.id,
            label: host.label,
            badge: host.badge,
            readOnly: effectiveRo,
            error: "INVALID_ARGS",
            message: err.message,
            durationMs: 0,
          };
        }
        try {
          // Generous raw capture cap so per-command truncation happens cleanly after splitting sentinels
          const totalCap = Math.min(8 * 1024 * 1024, Math.max(HARD_MAX_OUTPUT_BYTES * 2, (maxBytes + 256) * batchCommands.length));
          const errCap = Math.min(256 * 1024, Math.max(64 * 1024, batchCommands.length * 4096));
          const res = await execScriptOnHost(host, cfg, bScript, {
            timeoutMs,
            maxBytes: totalCap,
            maxOutBytes: totalCap,
            maxErrBytes: errCap,
            transport: transportOpt,
            idempotent: allIdempotent,
            forceBase64: !canUseQuotedFastPath(bScript),
          });
          const durationMs = Date.now() - t0;
          const isOutOverflow = Boolean(res.outOverflow);
          const parsedBatch = parseBatchOutputs(batchCommands, res.stdout, res.stderr, btok, maxBytes, isOutOverflow);
          const cmdResults = parsedBatch.results;
          const setupFailed = parsedBatch.ranCount === 0 && !isOutOverflow && (res.exitCode !== 0 || Boolean(String(res.stderr || "").trim()));
          const setupStderr = setupFailed ? truncateSmart(redactSecrets(res.stderr || ""), Math.min(maxBytes, 16 * 1024)).text : undefined;
          const setupMsg = setupFailed
            ? `[${host.badge}] Batch setup failed (exit ${res.exitCode}${setupStderr ? `: ${setupStderr.trim().split(/\r?\n/)[0]}` : ""})`
            : undefined;
          const succeeded = cmdResults.filter((r) => r.ok).length;
          const ok = !setupFailed && succeeded === cmdResults.length;
          const anyTrunc = Boolean(res.overflow) || cmdResults.some((c) => c.truncated);
          const truncHint = anyTrunc && !hasExplicitMaxBytes ? "Output trimmed below inline limit; pass max_output_bytes: 65536 for full output." : undefined;
          recordHistory({ tool: "ssh_exec:batch", host: host.id, ok, count: cmdResults.length, ms: durationMs, transport: res.transport });
          return {
            ok,
            batch: true,
            mode: "commands",
            host: host.id,
            label: host.label,
            badge: host.badge,
            readOnly: effectiveRo,
            exitCode: setupFailed ? res.exitCode : undefined,
            error: setupFailed ? "BATCH_SETUP_FAILED" : undefined,
            message: setupMsg,
            stderr: setupStderr,
            succeeded,
            total: cmdResults.length,
            durationMs,
            transport: res.transport,
            truncated: anyTrunc,
            hint: truncHint,
            commands: cmdResults,
          };
        } catch (err) {
          const durationMs = Date.now() - t0;
          const msg = redactSecrets(err && err.message ? err.message : "SSH_EXEC_ERROR");
          recordHistory({ tool: "ssh_exec:batch", host: host.id, ok: false, error: msg.slice(0, 80), ms: durationMs });
          const isTimeout = err && err.code === "CMD_TIMEOUT";
          const partialOut = err && typeof err.partialStdout === "string" && err.partialStdout ? redactSecrets(err.partialStdout) : undefined;
          const partialErr = err && typeof err.partialStderr === "string" && err.partialStderr ? redactSecrets(err.partialStderr) : undefined;
          return {
            ok: false,
            batch: true,
            mode: "commands",
            host: host.id,
            label: host.label,
            badge: host.badge,
            readOnly: effectiveRo,
            error: (err && err.code) || "SSH_EXEC_ERROR",
            message: `[${host.badge}] ${msg}`,
            partial: isTimeout || Boolean(partialOut || partialErr) || undefined,
            partialStdout: partialOut,
            partialStderr: partialErr,
            durationMs,
          };
        }
      }

      let script = "";
      try {
        script = buildUserCommandScript(command, host, args);
      } catch (err) {
        return {
          ok: false,
          host: host.id,
          label: host.label,
          badge: host.badge,
          readOnly: effectiveRo,
          error: "INVALID_ARGS",
          message: err.message,
          exitCode: -1,
          stdout: "",
          stderr: "",
          durationMs: 0,
        };
      }

      try {
        const hasExplicitCwd = Boolean(cleanSingleLine(args.cwd || host.defaultCwd || "", 512));
        const hasExplicitEnv = Boolean(args.env && typeof args.env === "object" && !Array.isArray(args.env) && Object.keys(args.env).length > 0);
        const allowRawFallback = shellMode !== "bash" && !hasExplicitCwd && !hasExplicitEnv;
        const nonPosixReason = shellMode === "bash"
          ? "shell: 'bash' requires POSIX sh/bash"
          : (hasExplicitCwd || hasExplicitEnv)
            ? "explicit 'cwd' or 'env' cannot be safely applied without POSIX 'sh' (inline them in the command using native remote syntax)"
            : "";
        if (noPosixShHosts.has(host.id) && !allowRawFallback) {
          return {
            ok: false,
            host: host.id,
            label: host.label,
            badge: host.badge,
            readOnly: effectiveRo,
            error: "NON_POSIX_REMOTE",
            message: `[${host.badge}] Remote host '${host.id}' does not provide POSIX 'sh' (e.g. Windows OpenSSH): ${nonPosixReason}.`,
            exitCode: -1,
            stdout: "",
            stderr: "",
            durationMs: 0,
          };
        }
        const useRawNow = noPosixShHosts.has(host.id) && allowRawFallback;
        const res = await execScriptOnHost(host, cfg, useRawNow ? command : script, {
          timeoutMs,
          maxBytes,
          transport: transportOpt,
          idempotent: allIdempotent,
          rawCommand: useRawNow,
          rawFallbackCommand: allowRawFallback ? command : undefined,
          nonPosixReason,
        });
        const durationMs = Date.now() - t0;
        const isOutOverflow = Boolean(res.outOverflow);
        const isErrOverflow = Boolean(res.errOverflow);
        const rawOutByteLen = Buffer.byteLength(String(res.stdout || ""), "utf8");
        const outT = (isOutOverflow && rawOutByteLen <= maxBytes + 256)
          ? { text: res.stdout, truncated: true, totalBytes: Math.max(res.totalOutBytes || 0, rawOutByteLen) }
          : truncateSmart(res.stdout, maxBytes, isOutOverflow ? res.totalOutBytes : undefined);
        const errBudget = Math.min(maxBytes, 32 * 1024);
        const rawErrByteLen = Buffer.byteLength(String(res.stderr || ""), "utf8");
        const errT = (isErrOverflow && rawErrByteLen <= errBudget + 256)
          ? { text: res.stderr, truncated: true, totalBytes: Math.max(res.totalErrBytes || 0, rawErrByteLen) }
          : truncateSmart(res.stderr, errBudget, isErrOverflow ? res.totalErrBytes : undefined);
        const outTrunc = Boolean(outT.truncated || isOutOverflow);
        const errTrunc = Boolean(errT.truncated || isErrOverflow);
        const isTrunc = outTrunc || errTrunc;
        const ok = res.exitCode === 0;
        const shellHint = detectShellHint(res.exitCode, errT.text, shellMode);
        const truncHint = isTrunc && !hasExplicitMaxBytes ? "Output trimmed below inline limit; pass max_output_bytes: 65536 for full output." : undefined;
        const hint = [shellHint, truncHint].filter(Boolean).join(" ") || undefined;
        recordHistory({ tool: "ssh_exec", host: host.id, ok, exitCode: res.exitCode, ms: durationMs, transport: res.transport });
        return {
          ok,
          host: host.id,
          label: host.label,
          badge: host.badge,
          readOnly: effectiveRo,
          exitCode: res.exitCode,
          stdout: outT.text,
          stderr: errT.text,
          truncated: isTrunc,
          total_bytes: outTrunc ? outT.totalBytes : undefined,
          totalOutBytes: outTrunc ? outT.totalBytes : undefined,
          total_stderr_bytes: errTrunc ? errT.totalBytes : undefined,
          hint,
          shell: shellMode === "bash" ? "bash" : undefined,
          durationMs,
          transport: res.transport,
          reconnected: res.reconnected || undefined,
        };
      } catch (err) {
        const durationMs = Date.now() - t0;
        const msg = redactSecrets(err && err.message ? err.message : "SSH_EXEC_ERROR");
        const isPartial = Boolean(err && err.partial);
        const partOut = isPartial && err.partialStdout ? truncateSmart(redactSecrets(err.partialStdout), maxBytes) : null;
        const partErrRaw = isPartial && err.partialStderr ? redactSecrets(String(err.partialStderr)) : "";
        const combinedErr = partErrRaw ? `${truncateSmart(partErrRaw, Math.min(maxBytes, 16 * 1024)).text}\n[${msg}]` : msg;
        recordHistory({ tool: "ssh_exec", host: host.id, ok: false, error: msg.slice(0, 80), ms: durationMs });
        return {
          ok: false,
          host: host.id,
          label: host.label,
          badge: host.badge,
          readOnly: effectiveRo,
          error: (err && err.code) || "SSH_EXEC_ERROR",
          message: `[${host.badge}] ${msg}`,
          exitCode: -1,
          stdout: partOut ? partOut.text : "",
          stderr: combinedErr,
          partial: isPartial || undefined,
          truncated: partOut ? partOut.truncated : undefined,
          total_bytes: isPartial && err.totalOutBytes ? err.totalOutBytes : undefined,
          durationMs,
        };
      }
    };

    // Execute across all requested hosts concurrently!
    const results = await Promise.all(targets.map(runTarget));
    if (results.length === 1 && !Array.isArray(args.hosts) && args.hosts !== "all" && args.hosts !== "*" && args.host !== "all" && args.host !== "*") {
      return results[0];
    }
    const succeeded = results.filter((r) => r.ok).length;
    const summary = results.map((r) => {
      if (r.batch && r.mode === "commands") {
        return `[${r.badge} ${r.ok ? "OK" : "ERR"} ${r.succeeded || 0}/${r.total || 0} cmds ${r.durationMs}ms]`;
      }
      const firstOut = String(r.stdout || r.stderr || r.message || "").trim().split(/\r?\n/)[0] || "";
      const snip = firstOut.length > 100 ? `${firstOut.slice(0, 97)}...` : firstOut;
      return `[${r.badge} ${r.ok ? "OK" : `ERR(${r.exitCode})`} ${r.durationMs}ms]${snip ? ` ${snip}` : ""}`;
    }).join("\n");
    return {
      ok: succeeded === results.length,
      multiHost: true,
      batch: batchCommands ? true : undefined,
      succeeded,
      total: results.length,
      summary,
      results,
    };
  };

  const splitLinesClean = (text) => {
    const s = String(text == null ? "" : text);
    if (!s) return [];
    const stripped = s.endsWith("\r\n") ? s.slice(0, -2) : (s.endsWith("\n") ? s.slice(0, -1) : s);
    return stripped.split(/\r?\n/);
  };

  /**
   * 1-pass remote file reader:
   * - Uses cached `$_rx_b64w` (`base64 -w 0`) to eliminate `tr`, and `$_rx_gz` (`gzip -c`) for files > 8 KiB.
   * - Computes SHA-256 locally in Node.js whenever the full file is returned (avoids remote `sha256sum` fork & 2nd disk read!).
   */
  const readRemoteFileBytes = async (host, cfg, remotePath, maxBytes, timeoutMs) => {
    const qPath = shellQuoteRemotePath(remotePath);
    const limitPlus = maxBytes + 1;
    const script = [
      `p=${qPath}`,
      'if [ ! -e "$p" ]; then printf "__RX_ERR__:ENOENT\\n"; exit 2; fi',
      'if [ -d "$p" ]; then printf "__RX_ERR__:EISDIR\\n"; exit 3; fi',
      'if [ ! -r "$p" ]; then printf "__RX_ERR__:EACCES\\n"; exit 4; fi',
      'sz=$(stat -c %s "$p" 2>/dev/null || stat -f %z "$p" 2>/dev/null || wc -c < "$p" 2>/dev/null | tr -d " \\t\\r\\n")',
      `if [ -n "$sz" ] && [ "$sz" -gt 0 ] && [ "$sz" -le ${maxBytes} ] 2>/dev/null; then`,
      `  if [ "\${_rx_gz:-0}" = "1" ] && [ "$sz" -gt ${POOL_GZIP_READ_MIN_BYTES} ]; then`,
      '    if [ "${_rx_b64w:-0}" = "1" ]; then _rd=$(gzip -c < "$p" | base64 -w 0); else _rd=$(gzip -c < "$p" | base64 | tr -d \'\\r\\n\'); fi',
      '    printf "__RX_META__:%s::gz\\n%s" "$sz" "$_rd"',
      '  else',
      '    if [ "${_rx_b64w:-0}" = "1" ]; then _rd=$(base64 -w 0 < "$p"); else _rd=$(base64 < "$p" | tr -d \'\\r\\n\'); fi',
      '    printf "__RX_META__:%s::raw\\n%s" "$sz" "$_rd"',
      '  fi',
      'else',
      '  sha=""',
      `  if [ -n "$sz" ] && [ "$sz" -gt ${maxBytes} ] && [ "$sz" -le 16777216 ] 2>/dev/null; then`,
      `    sha=$( ${POSIX_SHA256_EXPR} )`,
      '  fi',
      '  if [ "${_rx_gz:-0}" = "1" ] && [ -n "$sz" ] && [ "$sz" -gt 8192 ] 2>/dev/null; then',
      '    printf "__RX_META__:%s:%s:gz\\n" "$sz" "$sha"',
      `    if [ "\${_rx_b64w:-0}" = "1" ]; then head -c ${limitPlus} < "$p" | gzip -c | base64 -w 0; else head -c ${limitPlus} < "$p" | gzip -c | base64 | tr -d '\\r\\n'; fi`,
      '  else',
      '    printf "__RX_META__:%s:%s:raw\\n" "$sz" "$sha"',
      `    if [ "\${_rx_b64w:-0}" = "1" ]; then head -c ${limitPlus} < "$p" | base64 -w 0; else head -c ${limitPlus} < "$p" | base64 | tr -d '\\r\\n'; fi`,
      '  fi',
      'fi',
    ].join("\n");
    const maxOutBytes = Math.ceil(limitPlus * 1.45) + 8192;
    let r;
    try {
      r = await execScriptOnHost(host, cfg, script, {
        timeoutMs: timeoutMs || cfg.commandTimeoutMs,
        maxBytes: maxOutBytes,
        maxOutBytes,
        idempotent: true,
      });
    } catch (err) {
      return {
        ok: false,
        error: (err && err.code) || "READ_FAILED",
        message: redactSecrets(err && err.message ? err.message : "READ_FAILED"),
      };
    }
    const out = String(r.stdout || "");
    if (out.includes("__RX_ERR__:ENOENT")) return { ok: false, error: "ENOENT", message: `File not found: ${remotePath}` };
    if (out.includes("__RX_ERR__:EISDIR")) return { ok: false, error: "EISDIR", message: `Path is a directory: ${remotePath}` };
    if (out.includes("__RX_ERR__:EACCES")) return { ok: false, error: "EACCES", message: `Permission denied: ${remotePath}` };
    if (r.exitCode !== 0) return { ok: false, error: "READ_FAILED", message: redactSecrets(r.stderr || `exit ${r.exitCode}`) };
    const nl = out.indexOf("\n");
    const metaLine = nl >= 0 ? out.slice(0, nl) : out;
    const b64Part = nl >= 0 ? out.slice(nl + 1).replace(/\s+/g, "") : "";
    const mm = /^__RX_META__:(\d*):([a-fA-F0-9]*)(?::(gz|raw))?$/.exec(metaLine.trim());
    if (!mm) {
      return { ok: false, error: "READ_FAILED", message: redactSecrets(`Malformed metadata header reading ${remotePath}: ${metaLine.slice(0, 120)}`) };
    }
    const enc = mm[3] || "raw";
    let buf = Buffer.from(b64Part, "base64");
    if (enc === "gz" && buf.length > 0) {
      try {
        buf = zlib.gunzipSync(buf, { maxOutputLength: maxBytes + 1 });
      } catch (gzErr) {
        if (gzErr && gzErr.code === "ERR_BUFFER_TOO_LARGE") {
          return { ok: false, error: "TOO_LARGE", message: redactSecrets(`Decompressed gzip stream for ${remotePath} exceeds max_bytes ${maxBytes}`) };
        }
        return { ok: false, error: "READ_FAILED", message: redactSecrets(`Failed to decompress gzip stream for ${remotePath}: ${gzErr && gzErr.message ? gzErr.message : "corrupt gzip"}`) };
      }
    }
    const truncated = buf.length > maxBytes;
    const finalBuf = truncated ? buf.subarray(0, maxBytes) : buf;
    const parsedSz = mm && mm[1] ? parseInt(mm[1], 10) : NaN;
    const totalSize = Number.isFinite(parsedSz) && (parsedSz > 0 || finalBuf.length === 0) ? parsedSz : finalBuf.length;
    const sha256 = (mm && mm[2]) || (!truncated ? crypto.createHash("sha256").update(finalBuf).digest("hex") : "");
    return { ok: true, buffer: finalBuf, size: totalSize, sha256, truncated, compressed: enc === "gz", transport: r.transport };
  };

  /**
   * Server-side line-range reader (`sed -n "start,end+1p;end+1q"`): fixes reading lines past 64 KiB
   * and avoids transferring/scanning the rest of large logs or configs.
   */
  const readRemoteFileSlice = async (host, cfg, remotePath, startLine, endLine, maxBytes, timeoutMs) => {
    const qPath = shellQuoteRemotePath(remotePath);
    const limitPlus = maxBytes + 1;
    const probeEnd = endLine + 1;
    const script = [
      `p=${qPath}`,
      'if [ ! -e "$p" ]; then printf "__RX_ERR__:ENOENT\\n"; exit 2; fi',
      'if [ -d "$p" ]; then printf "__RX_ERR__:EISDIR\\n"; exit 3; fi',
      'if [ ! -r "$p" ]; then printf "__RX_ERR__:EACCES\\n"; exit 4; fi',
      'sz=$(stat -c %s "$p" 2>/dev/null || stat -f %z "$p" 2>/dev/null || wc -c < "$p" 2>/dev/null | tr -d " \\t\\r\\n")',
      'sha=""',
      `if [ -n "$sz" ] && [ "$sz" -le 1048576 ] 2>/dev/null; then sha=$( ${POSIX_SHA256_EXPR} ); fi`,
      'if [ "${_rx_gz:-0}" = "1" ] && [ -n "$sz" ] && [ "$sz" -gt 8192 ] 2>/dev/null; then',
      '  printf "__RX_SLICE__:%s:%s:gz\\n" "$sz" "$sha"',
      `  if [ "\${_rx_b64w:-0}" = "1" ]; then LC_ALL=C sed -n '${startLine},${probeEnd}p;${probeEnd}q' < "$p" | head -c ${limitPlus} | gzip -c | base64 -w 0; else LC_ALL=C sed -n '${startLine},${probeEnd}p;${probeEnd}q' < "$p" | head -c ${limitPlus} | gzip -c | base64 | tr -d '\\r\\n'; fi`,
      'else',
      '  printf "__RX_SLICE__:%s:%s:raw\\n" "$sz" "$sha"',
      `  if [ "\${_rx_b64w:-0}" = "1" ]; then LC_ALL=C sed -n '${startLine},${probeEnd}p;${probeEnd}q' < "$p" | head -c ${limitPlus} | base64 -w 0; else LC_ALL=C sed -n '${startLine},${probeEnd}p;${probeEnd}q' < "$p" | head -c ${limitPlus} | base64 | tr -d '\\r\\n'; fi`,
      'fi',
    ].join("\n");
    const maxOutBytes = Math.ceil(limitPlus * 1.45) + 8192;
    let r;
    try {
      r = await execScriptOnHost(host, cfg, script, {
        timeoutMs: timeoutMs || cfg.commandTimeoutMs,
        maxBytes: maxOutBytes,
        maxOutBytes,
        idempotent: true,
      });
    } catch (err) {
      return {
        ok: false,
        error: (err && err.code) || "READ_FAILED",
        message: redactSecrets(err && err.message ? err.message : "READ_FAILED"),
      };
    }
    const out = String(r.stdout || "");
    if (out.includes("__RX_ERR__:ENOENT")) return { ok: false, error: "ENOENT", message: `File not found: ${remotePath}` };
    if (out.includes("__RX_ERR__:EISDIR")) return { ok: false, error: "EISDIR", message: `Path is a directory: ${remotePath}` };
    if (out.includes("__RX_ERR__:EACCES")) return { ok: false, error: "EACCES", message: `Permission denied: ${remotePath}` };
    if (r.exitCode !== 0) return { ok: false, error: "READ_FAILED", message: redactSecrets(r.stderr || `exit ${r.exitCode}`) };
    const nl = out.indexOf("\n");
    const metaLine = nl >= 0 ? out.slice(0, nl) : out;
    const b64Part = nl >= 0 ? out.slice(nl + 1).replace(/\s+/g, "") : "";
    const mm = /^__RX_SLICE__:(\d*):([a-fA-F0-9]*)(?::(gz|raw))?$/.exec(metaLine.trim());
    if (!mm) {
      return { ok: false, error: "READ_FAILED", message: redactSecrets(`Malformed slice metadata header reading ${remotePath}: ${metaLine.slice(0, 120)}`) };
    }
    const enc = mm[3] || "raw";
    let buf = Buffer.from(b64Part, "base64");
    if (enc === "gz" && buf.length > 0) {
      try {
        buf = zlib.gunzipSync(buf, { maxOutputLength: maxBytes + 1 });
      } catch (gzErr) {
        if (gzErr && gzErr.code === "ERR_BUFFER_TOO_LARGE") {
          return { ok: false, error: "TOO_LARGE", message: redactSecrets(`Decompressed gzip slice for ${remotePath} exceeds max_bytes ${maxBytes}`) };
        }
        return { ok: false, error: "READ_FAILED", message: redactSecrets(`Failed to decompress gzip slice for ${remotePath}: ${gzErr && gzErr.message ? gzErr.message : "corrupt gzip"}`) };
      }
    }
    const rawByteTruncated = buf.length > maxBytes;
    const safeCut = rawByteTruncated ? utf8HeadEnd(buf, maxBytes) : buf.length;
    const finalBuf = rawByteTruncated ? buf.subarray(0, safeCut) : buf;
    const lines = splitLinesClean(finalBuf.toString("utf8"));
    const maxWanted = endLine - startLine + 1;
    const hasMoreLines = lines.length > maxWanted || rawByteTruncated;
    const slicedLines = lines.length > maxWanted ? lines.slice(0, maxWanted) : lines;
    // If all requested lines (1..maxWanted) finished cleanly before the byte cap and only the
    // extra probe line (endLine + 1) overflowed maxBytes, the requested slice itself is NOT truncated!
    const sliceByteTruncated = rawByteTruncated && lines.length <= maxWanted;
    const parsedSz = mm && mm[1] ? parseInt(mm[1], 10) : NaN;
    const totalSize = Number.isFinite(parsedSz) ? parsedSz : finalBuf.length;
    return {
      ok: true,
      lines: slicedLines,
      size: totalSize,
      sha256: (mm && mm[2]) || "",
      byteTruncated: sliceByteTruncated,
      hasMoreLines,
      truncated: sliceByteTruncated,
      compressed: enc === "gz",
      transport: r.transport,
    };
  };

  const writeRemoteFileBytes = async (host, cfg, remotePath, dataBuf, writeOpts = {}) => {
    if (destroyed) return { ok: false, error: "ENGINE_DESTROYED", message: "SSH engine has been destroyed" };
    const qPath = shellQuoteRemotePath(remotePath);
    const createDirs = writeOpts.createDirs !== false;
    const backup = Boolean(writeOpts.backup);
    const expectedSha = writeOpts.expectedSha ? String(writeOpts.expectedSha).toLowerCase() : "";
    const timeoutMs = writeOpts.timeoutMs || Math.max(cfg.commandTimeoutMs, 45000);
    const localSha = crypto.createHash("sha256").update(dataBuf).digest("hex");

    const buildAtomicSteps = (writeStmt, stepOpts = {}) => {
      const sl = Boolean(stepOpts.singleLine);
      const items = [
        `p=${qPath}`,
        'd=$(dirname -- "$p")',
        createDirs ? 'mkdir -p -- "$d" || exit 11' : 'if [ ! -d "$d" ]; then echo "__RX_ERR__:ENOTDIR"; exit 11; fi',
        expectedSha
          ? `if [ -e "$p" ]; then cur_sha=$( ${POSIX_SHA256_EXPR} ); if [ -n "$cur_sha" ] && [ "$cur_sha" != ${shellSingleQuote(expectedSha)} ]; then echo "__RX_ERR__:SHA_MISMATCH:\${cur_sha}"; exit 12; fi; fi`
          : "",
        'tmp=$(mktemp "${p}.rudex.tmp.XXXXXX" 2>/dev/null) || { (umask 077; set -C; : > "${p}.rudex.tmp.$$") 2>/dev/null && tmp="${p}.rudex.tmp.$$"; } || exit 12',
        writeStmt,
        `sha=$( ${POSIX_SHA256_EXPR.replace(/"\$p"/g, '"$tmp"')} | tr 'A-F' 'a-f' )`,
        `if [ -n "$sha" ] && [ "$sha" != ${shellSingleQuote(localSha)} ]; then rm -f "$tmp"; echo "__RX_ERR__:CHECKSUM_MISMATCH:\${sha}"; exit 15; fi`,
        'sz=$(stat -c %s "$tmp" 2>/dev/null || stat -f %z "$tmp" 2>/dev/null || wc -c < "$tmp" 2>/dev/null | awk \'{print $1}\')',
        backup
          ? 'if [ -f "$p" ]; then (umask 077; cp -p -- "$p" "${p}.rudex.bak" 2>/dev/null || cp -- "$p" "${p}.rudex.bak" 2>/dev/null) || true; chmod --reference="$p" -- "$tmp" 2>/dev/null || { _m=$(stat -c %a "$p" 2>/dev/null || stat -f %Lp "$p" 2>/dev/null || echo ""); [ -n "$_m" ] && chmod "$_m" -- "$tmp" 2>/dev/null || true; }; fi'
          : 'if [ -f "$p" ]; then chmod --reference="$p" -- "$tmp" 2>/dev/null || { _m=$(stat -c %a "$p" 2>/dev/null || stat -f %Lp "$p" 2>/dev/null || echo ""); [ -n "$_m" ] && chmod "$_m" -- "$tmp" 2>/dev/null || true; }; fi',
        'mv -f -- "$tmp" "$p" || { rm -f -- "$tmp"; exit 14; }',
        'echo "__RX_WROTE__:${sz}:${sha}"',
      ].filter(Boolean);
      return items.join(sl ? "; " : "\n");
    };

    const parseWriteResult = (r, transportName, usedGzip) => {
      const out = String(r.stdout || "");
      if (out.includes("__RX_ERR__:ENOTDIR")) {
        return { ok: false, error: "ENOTDIR", message: `Parent directory does not exist for: ${remotePath}` };
      }
      const cm = /__RX_ERR__:CHECKSUM_MISMATCH:([a-fA-F0-9]+)/.exec(out);
      if (cm) {
        return { ok: false, error: "CHECKSUM_MISMATCH", verified: false, sha256: localSha, remoteSha256: cm[1], message: `SHA-256 checksum mismatch before commit (expected ${localSha}, remote ${cm[1]})` };
      }
      const sm = /__RX_ERR__:SHA_MISMATCH:([a-fA-F0-9]+)/.exec(out);
      if (sm) {
        return { ok: false, error: "SHA_MISMATCH", message: `Remote file changed concurrently (expected ${expectedSha}, got ${sm[1]})` };
      }
      if (r.exitCode !== 0) {
        return { ok: false, error: "WRITE_FAILED", message: redactSecrets(r.stderr || classifySshFailure(r.stderr, r.exitCode)) };
      }
      const wm = /__RX_WROTE__:(\d*):([a-fA-F0-9]*)/.exec(out);
      return {
        ok: true,
        bytes: wm && wm[1] ? parseInt(wm[1], 10) : dataBuf.length,
        sha256: (wm && wm[2]) || localSha,
        verified: Boolean(wm && wm[2] && wm[2].toLowerCase() === localSha),
        backupPath: backup ? `${remotePath}.rudex.bak` : undefined,
        transport: transportName,
        compressed: usedGzip || undefined,
      };
    };

    // Fast path: payloads <= 512 KiB reuse the warm persistent pool worker (10-25x faster than spawning a new ssh!)
    // Uses optional gzip (> 4 KiB when saving >= 10%) and single-pass base64 heredoc (no double-base64).
    const canPoolWrite = dataBuf.length <= POOL_WRITE_MAX_BYTES && cfg.persistentPool !== false && !nonPosixHosts.has(host.id) && writeOpts.transport !== "oneshot";
    if (canPoolWrite) {
      const tryPoolOnce = async (worker) => {
        await worker.ensureConnected(timeoutMs);
        const b64Flag = (worker.meta && worker.meta.b64Flag) || "-d";
        let wireBuf = dataBuf;
        let usedGzip = false;
        if (dataBuf.length > POOL_GZIP_WRITE_MIN_BYTES && worker.meta && worker.meta.hasGzip) {
          const gz = zlib.gzipSync(dataBuf, { level: 6 });
          if (gz.length < dataBuf.length * 0.9) {
            wireBuf = gz;
            usedGzip = true;
          }
        }
        const wMark = `__RUDEX_W_${crypto.randomBytes(12).toString("hex")}__`;
        const b64 = wireBuf.toString("base64");
        const pipeStmt = usedGzip
          ? `base64 ${b64Flag} <<'${wMark}' | gzip -dc > "$tmp" || { rm -f "$tmp"; exit 13; }\n${b64}\n${wMark}`
          : (b64.length === 0
            ? `: > "$tmp" || { rm -f "$tmp"; exit 13; }`
            : `base64 ${b64Flag} <<'${wMark}' > "$tmp" || { rm -f "$tmp"; exit 13; }\n${b64}\n${wMark}`);
        const subBody = buildAtomicSteps(pipeStmt);
        const r = await worker.runRawSubshell(subBody, { timeoutMs, _callerOwnsBusy: true, maxOutBytes: 16384 });
        return parseWriteResult(r, "pool", usedGzip);
      };

      const worker = await acquireWorker(host, cfg, { timeoutMs });
      if (destroyed) {
        if (worker) releaseWorker(host.id, worker);
        return { ok: false, error: "ENGINE_DESTROYED", message: "SSH engine has been destroyed" };
      }
      if (worker) {
        try {
          const res = await tryPoolOnce(worker);
          releaseWorker(host.id, worker);
          return res;
        } catch (err) {
          releaseWorker(host.id, worker);
          if (destroyed || (err && err.code === "ENGINE_DESTROYED")) {
            return { ok: false, error: "ENGINE_DESTROYED", message: "SSH engine has been destroyed" };
          }
          if (err && err.code === "NON_POSIX_FALLBACK") {
            nonPosixHosts.add(host.id);
            if (err.noPosixSh) noPosixShHosts.add(host.id);
          } else if (err && err.code === "CMD_TIMEOUT") {
            if (err.remotePid) bestEffortCleanupRemotePid(host, cfg, err.remotePid);
            return { ok: false, error: "CMD_TIMEOUT", message: err.message };
          } else if (isFatalSshError(err)) {
            return { ok: false, error: "WRITE_FAILED", message: redactSecrets(classifySshFailure(err.transportStderr || err.stderr || err.message, err.exitCode)) };
          } else if (err && err.code === "SSH_DISCONNECTED") {
            if (!err.beforeWrite) {
              return {
                ok: false,
                error: "SSH_DISCONNECTED_INFLIGHT",
                message: redactSecrets(`SSH connection dropped after write payload was transmitted (${err.message || "disconnected"}); verify remote file before retrying.`),
              };
            }
            // Safe single retry on a fresh pooled worker (payload was never sent!)
            let fresh;
            try {
              fresh = spawnPooledWorker(host, cfg);
            } catch (se) {
              return { ok: false, error: (se && se.code) || "WRITE_FAILED", message: redactSecrets(se && se.message ? se.message : "WRITE_FAILED") };
            }
            try {
              const res2 = await tryPoolOnce(fresh);
              releaseWorker(host.id, fresh);
              return res2;
            } catch (err2) {
              releaseWorker(host.id, fresh);
              if (err2 && err2.code === "NON_POSIX_FALLBACK") {
                nonPosixHosts.add(host.id);
                if (err2.noPosixSh) noPosixShHosts.add(host.id);
              } else if (err2 && err2.code === "CMD_TIMEOUT") {
                if (err2.remotePid) bestEffortCleanupRemotePid(host, cfg, err2.remotePid);
                return { ok: false, error: "CMD_TIMEOUT", message: err2.message };
              } else if (isFatalSshError(err2)) {
                return { ok: false, error: "WRITE_FAILED", message: redactSecrets(classifySshFailure(err2.transportStderr || err2.stderr || err2.message, err2.exitCode)) };
              } else if (err2 && err2.code === "SSH_DISCONNECTED" && !err2.beforeWrite) {
                return {
                  ok: false,
                  error: "SSH_DISCONNECTED_INFLIGHT",
                  message: redactSecrets(`SSH connection dropped after write payload was transmitted on retry (${err2.message || "disconnected"}); verify remote file before retrying.`),
                };
              } else {
                return { ok: false, error: (err2 && err2.code) || "WRITE_FAILED", message: redactSecrets(err2 && err2.message ? err2.message : "WRITE_FAILED") };
              }
            }
          } else {
            return { ok: false, error: (err && err.code) || "WRITE_FAILED", message: redactSecrets(err && err.message ? err.message : "WRITE_FAILED") };
          }
        }
      }
    }

    if (destroyed) return { ok: false, error: "ENGINE_DESTROYED", message: "SSH engine has been destroyed" };
    if (noPosixShHosts.has(host.id)) {
      return {
        ok: false,
        error: "NON_POSIX_REMOTE",
        message: `[${host.badge}] Remote host does not provide POSIX 'sh' (e.g. Windows OpenSSH). ssh_file requires POSIX 'sh'.`,
      };
    }
    // Large payloads (> 512 KiB), non-POSIX remotes, or pool disabled: stream raw bytes via single-line one-shot ssh stdin
    const remoteScript = buildAtomicSteps('cat > "$tmp" || { rm -f "$tmp"; exit 13; }', { singleLine: true });
    try {
      const r = await runOneShotRaw(host, cfg, buildOneShotShCommand(remoteScript), {
        stdinData: dataBuf,
        timeoutMs,
      });
      return parseWriteResult(r, r.transport || "oneshot", false);
    } catch (err) {
      return {
        ok: false,
        error: (err && err.code) || "WRITE_FAILED",
        message: redactSecrets(err && err.message ? err.message : "WRITE_FAILED"),
      };
    }
  };

  const handleSshFile = async (args = {}) => {
    const cfg = loadConfig();
    if (!cfg.enabled && !opts.allowWhenDisabled) {
      return { ok: false, error: "SSH_FLEET_DISABLED", message: "Rudex Multi-VPS (SSH Fleet) is disabled in Rudex Studio -> Агент -> Серверы (VPS)." };
    }
    const action = String(args.action || "read").trim().toLowerCase();
    const remotePath = cleanSingleLine(args.path || "", 1024);
    if (!remotePath) {
      return { ok: false, error: "PATH_REQUIRED", message: "'path' is required." };
    }
    const timeoutMs = clampInt(args.timeout_ms, 1000, HARD_MAX_COMMAND_TIMEOUT_MS, cfg.commandTimeoutMs);
    const t0 = Date.now();

    if (action === "diff") {
      const sideA = String(args.host || "").trim().toLowerCase();
      const sideB = String(args.other_host || "").trim().toLowerCase();
      const pathB = cleanSingleLine(args.other_path || remotePath, 1024);
      if (!sideB) return { ok: false, error: "OTHER_HOST_REQUIRED", message: "'other_host' is required for diff (can be another VPS or 'local')." };
      const maxBytes = clampInt(args.max_bytes, 1024, HARD_MAX_READ_BYTES, 256 * 1024);

      const loadSide = async (hName, fPath) => {
        if (hName === "local") {
          const full = path.resolve(expandTilde(fPath, homeDir));
          try {
            if (!fsMod.existsSync(full)) return { ok: false, error: "ENOENT", message: `Local file not found: ${full}` };
            const st = fsMod.statSync(full);
            if (!st.isFile()) return { ok: false, error: "EISDIR", message: `Local path is not a regular file: ${full}` };
            if (st.size > maxBytes) return { ok: false, error: "TOO_LARGE", message: `Local file exceeds ${maxBytes} bytes (${st.size})` };
            return { ok: true, label: `local:${fPath}`, text: fsMod.readFileSync(full, "utf8") };
          } catch (fsErr) {
            const code = (fsErr && typeof fsErr.code === "string" && fsErr.code) || "READ_FAILED";
            return { ok: false, error: code, message: redactSecrets(fsErr && fsErr.message ? fsErr.message : `Failed to read local file: ${full}`) };
          }
        }
        const hr = resolveEffectiveHost(cfg, hName, { onlyAttached: true });
        if (!hr.ok) return hr;
        const rr = await readRemoteFileBytes(hr.host, cfg, fPath, maxBytes, timeoutMs);
        if (!rr.ok) return rr;
        if (rr.truncated) return { ok: false, error: "TOO_LARGE", message: `[${hr.host.badge}] File exceeds ${maxBytes} bytes (${rr.size})` };
        return { ok: true, label: `${hr.host.id}:${fPath}`, text: rr.buffer.toString("utf8"), host: hr.host };
      };

      const [aRes, bRes] = await Promise.all([loadSide(sideA, remotePath), loadSide(sideB, pathB)]);
      if (!aRes.ok) return aRes;
      if (!bRes.ok) return bRes;
      const d = buildUnifiedDiff(aRes.text, bRes.text, aRes.label, bRes.label, clampInt(args.context_lines, 0, 10, 3));
      recordHistory({ tool: "ssh_file:diff", host: `${sideA || "default"}<->${sideB}`, ok: true, ms: Date.now() - t0 });
      return Object.assign({ ok: true, left: aRes.label, right: bRes.label, durationMs: Date.now() - t0 }, d);
    }

    const hr = resolveEffectiveHost(cfg, args.host, { onlyAttached: true });
    if (!hr.ok) return hr;
    const host = hr.host;
    if (noPosixShHosts.has(host.id)) {
      return {
        ok: false,
        host: host.id,
        badge: host.badge,
        error: "NON_POSIX_REMOTE",
        message: `[${host.badge}] Remote host does not provide POSIX 'sh' (e.g. Windows OpenSSH). Use ssh_exec with single commands instead.`,
      };
    }
    const effectiveRo = Boolean(cfg.readOnlyAll || host.readOnly);

    const mutatingActions = new Set(["write", "edit", "delete", "mkdir"]);
    if (effectiveRo && mutatingActions.has(action)) {
      return {
        ok: false,
        host: host.id,
        badge: host.badge,
        readOnly: true,
        error: "READ_ONLY_BLOCKED",
        message: `[${host.badge}] ssh_file(${action}) is blocked because this server is in Read-Only mode.`,
      };
    }

    if (action === "read") {
      const maxBytes = clampInt(args.max_bytes, 1024, HARD_MAX_READ_BYTES, DEFAULT_READ_BYTES);
      const startLine = Math.max(1, clampInt(args.start_line, 1, 10000000, 1));
      const explicitEnd = args.end_line != null;
      const endLineReq = explicitEnd ? clampInt(args.end_line, startLine, startLine + HARD_MAX_READ_LINES - 1, startLine + DEFAULT_READ_LINES - 1) : (startLine + DEFAULT_READ_LINES - 1);
      if (startLine > 1) {
        const sr = await readRemoteFileSlice(host, cfg, remotePath, startLine, endLineReq, maxBytes, timeoutMs);
        if (!sr.ok) return Object.assign(sr, { host: host.id, badge: host.badge, durationMs: Date.now() - t0 });
        const sliced = sr.lines;
        const numbered = args.line_numbers === false
          ? sliced.join("\n")
          : sliced.map((l, i) => `${startLine + i}: ${l}`).join("\n");
        const hasMore = Boolean(sr.byteTruncated || sr.hasMoreLines);
        // Only mark truncated=true if the requested slice itself was cut short (byte limit or default line cap when end_line omitted)
        const truncated = Boolean(sr.byteTruncated || (!explicitEnd && sr.hasMoreLines));
        recordHistory({ tool: "ssh_file:read", host: host.id, ok: true, sliced: true, ms: Date.now() - t0 });
        return {
          ok: true,
          host: host.id,
          label: host.label,
          badge: host.badge,
          path: remotePath,
          size: sr.size,
          sha256: sr.sha256,
          startLine,
          endLine: sliced.length > 0 ? startLine + sliced.length - 1 : startLine - 1,
          totalLinesInRead: sliced.length,
          sliced: true,
          hasMore,
          truncated,
          compressed: sr.compressed || undefined,
          content: numbered,
          transport: sr.transport,
          durationMs: Date.now() - t0,
        };
      }
      const rr = await readRemoteFileBytes(host, cfg, remotePath, maxBytes, timeoutMs);
      if (!rr.ok) return Object.assign(rr, { host: host.id, badge: host.badge, durationMs: Date.now() - t0 });
      const textBuf = rr.truncated ? rr.buffer.subarray(0, utf8HeadEnd(rr.buffer, rr.buffer.length)) : rr.buffer;
      const text = textBuf.toString("utf8");
      const allLines = splitLinesClean(text);
      const sliceEnd = Math.min(allLines.length, endLineReq);
      const sliced = allLines.slice(0, sliceEnd);
      const numbered = args.line_numbers === false
        ? sliced.join("\n")
        : sliced.map((l, i) => `${1 + i}: ${l}`).join("\n");
      const hasMore = Boolean(rr.truncated || sliceEnd < allLines.length);
      // If caller asked for explicit end_line and received all requested lines without byte truncation in that slice, truncated is false!
      const gotFullExplicitSlice = explicitEnd && (!rr.truncated || allLines.length > endLineReq);
      const truncated = gotFullExplicitSlice ? false : hasMore;
      recordHistory({ tool: "ssh_file:read", host: host.id, ok: true, ms: Date.now() - t0 });
      return {
        ok: true,
        host: host.id,
        label: host.label,
        badge: host.badge,
        path: remotePath,
        size: rr.size,
        sha256: rr.sha256,
        startLine: 1,
        endLine: sliced.length,
        totalLinesInRead: allLines.length,
        hasMore,
        truncated,
        compressed: rr.compressed || undefined,
        content: numbered,
        transport: rr.transport,
        durationMs: Date.now() - t0,
      };
    }

    if (action === "write") {
      if (typeof args.content !== "string") {
        return { ok: false, error: "CONTENT_REQUIRED", message: "'content' string is required for write." };
      }
      const enc = args.encoding === "base64" ? "base64" : "utf8";
      const buf = Buffer.from(args.content, enc);
      if (buf.length > 5 * 1024 * 1024) {
        return { ok: false, error: "TOO_LARGE", message: "ssh_file write supports up to 5 MiB; use ssh_transfer for larger files." };
      }
      const wr = await writeRemoteFileBytes(host, cfg, remotePath, buf, {
        createDirs: args.create_dirs !== false,
        backup: Boolean(args.backup),
        expectedSha: args.expected_sha256 || "",
        timeoutMs,
      });
      recordHistory({ tool: "ssh_file:write", host: host.id, ok: wr.ok, ms: Date.now() - t0 });
      return Object.assign(wr, { host: host.id, label: host.label, badge: host.badge, path: remotePath, durationMs: Date.now() - t0 });
    }

    if (action === "edit") {
      const maxEditBytes = clampInt(args.max_bytes, 4096, 2 * 1024 * 1024, 1024 * 1024);
      const rr = await readRemoteFileBytes(host, cfg, remotePath, maxEditBytes, timeoutMs);
      if (!rr.ok) return Object.assign(rr, { host: host.id, badge: host.badge, path: remotePath, durationMs: Date.now() - t0 });
      if (rr.truncated) {
        return { ok: false, host: host.id, badge: host.badge, path: remotePath, error: "TOO_LARGE", message: `File exceeds edit limit (${maxEditBytes} bytes, actual ${rr.size}).`, durationMs: Date.now() - t0 };
      }
      if (args.expected_sha256 && rr.sha256 && String(args.expected_sha256).toLowerCase() !== rr.sha256.toLowerCase()) {
        return { ok: false, host: host.id, badge: host.badge, path: remotePath, error: "SHA_MISMATCH", message: `Expected SHA ${args.expected_sha256}, remote has ${rr.sha256}.`, durationMs: Date.now() - t0 };
      }
      const origText = rr.buffer.toString("utf8");
      const applied = applyExactEdits(origText, args);
      if (!applied.ok) {
        return Object.assign(applied, { host: host.id, badge: host.badge, path: remotePath, durationMs: Date.now() - t0 });
      }
      const newBuf = Buffer.from(applied.content, "utf8");
      const wr = await writeRemoteFileBytes(host, cfg, remotePath, newBuf, {
        createDirs: false,
        backup: Boolean(args.backup),
        expectedSha: rr.sha256,
        timeoutMs,
      });
      if (!wr.ok) return Object.assign(wr, { host: host.id, badge: host.badge, path: remotePath, durationMs: Date.now() - t0 });
      const d = buildUnifiedDiff(origText, applied.content, `a:${remotePath}`, `b:${remotePath}`, 2, 120);
      recordHistory({ tool: "ssh_file:edit", host: host.id, ok: true, ms: Date.now() - t0 });
      return {
        ok: true,
        host: host.id,
        label: host.label,
        badge: host.badge,
        path: remotePath,
        replacements: applied.replacements,
        bytes: wr.bytes,
        sha256: wr.sha256,
        additions: d.additions,
        deletions: d.deletions,
        diff: d.diff,
        backupPath: wr.backupPath,
        transport: wr.transport,
        durationMs: Date.now() - t0,
      };
    }

    const runFileScript = async (actionName, script, execOpts) => {
      try {
        return { ok: true, res: await execScriptOnHost(host, cfg, script, execOpts) };
      } catch (err) {
        const msg = redactSecrets(err && err.message ? err.message : "FILE_OP_FAILED");
        recordHistory({ tool: `ssh_file:${actionName}`, host: host.id, ok: false, error: msg.slice(0, 80), ms: Date.now() - t0 });
        return {
          ok: false,
          reply: {
            ok: false,
            host: host.id,
            badge: host.badge,
            path: remotePath,
            error: (err && err.code) || "FILE_OP_FAILED",
            message: msg,
            durationMs: Date.now() - t0,
          },
        };
      }
    };

    if (action === "list") {
      const maxEntries = clampInt(args.max_entries, 1, 500, 150);
      const qPath = shellQuoteRemotePath(remotePath);
      const script = [
        `p=${qPath}`,
        'if [ ! -e "$p" ]; then printf "__RX_ERR__:ENOENT\\n"; exit 2; fi',
        'if [ ! -d "$p" ]; then ls -ld -- "$p"; exit 0; fi',
        `ls -la -- "$p" | head -n ${maxEntries + 3}`,
      ].join("\n");
      const ex = await runFileScript("list", script, { timeoutMs, idempotent: true });
      if (!ex.ok) return ex.reply;
      const r = ex.res;
      if (String(r.stdout || "").includes("__RX_ERR__:ENOENT")) {
        return { ok: false, host: host.id, badge: host.badge, error: "ENOENT", message: `Path not found: ${remotePath}` };
      }
      recordHistory({ tool: "ssh_file:list", host: host.id, ok: r.exitCode === 0, ms: Date.now() - t0 });
      return {
        ok: r.exitCode === 0,
        host: host.id,
        label: host.label,
        badge: host.badge,
        path: remotePath,
        output: truncateSmart(r.stdout, DEFAULT_MAX_OUTPUT_BYTES).text,
        stderr: r.exitCode === 0 ? "" : redactSecrets(r.stderr),
        durationMs: Date.now() - t0,
      };
    }

    if (action === "stat") {
      const qPath = shellQuoteRemotePath(remotePath);
      const script = [
        `p=${qPath}`,
        'if [ ! -e "$p" ] && [ ! -L "$p" ]; then printf "EXISTS=0\\n"; exit 0; fi',
        't="other"; [ -f "$p" ] && t="file"; [ -d "$p" ] && t="dir"; [ -L "$p" ] && t="symlink"',
        '_st=$(stat -c \'%s %a %Y\' "$p" 2>/dev/null || stat -f \'%z %Lp %m\' "$p" 2>/dev/null || echo "")',
        'set -f; set -- $_st; set +f',
        'sz="${1:-0}"; mode="${2:-}"; mt="${3:-}"',
        'printf "EXISTS=1\\nTYPE=%s\\nSIZE=%s\\nMODE=%s\\nMTIME=%s\\n" "$t" "$sz" "$mode" "$mt"',
      ].join("\n");
      const ex = await runFileScript("stat", script, { timeoutMs, idempotent: true });
      if (!ex.ok) return ex.reply;
      const r = ex.res;
      const kv = {};
      for (const l of String(r.stdout || "").split(/\r?\n/)) {
        const eq = l.indexOf("=");
        if (eq > 0) kv[l.slice(0, eq)] = l.slice(eq + 1).trim();
      }
      return {
        ok: r.exitCode === 0,
        host: host.id,
        badge: host.badge,
        path: remotePath,
        exists: kv.EXISTS === "1",
        type: kv.TYPE || undefined,
        size: kv.SIZE ? parseInt(kv.SIZE, 10) : undefined,
        mode: kv.MODE || undefined,
        mtime: kv.MTIME ? parseInt(kv.MTIME, 10) : undefined,
        durationMs: Date.now() - t0,
      };
    }

    if (action === "grep") {
      const pattern = typeof args.pattern === "string" ? args.pattern : "";
      if (!pattern) return { ok: false, error: "PATTERN_REQUIRED", message: "'pattern' is required for grep." };
      const maxMatches = clampInt(args.max_matches, 1, 200, 50);
      const ic = args.ignore_case ? "-i" : "";
      const qPat = shellSingleQuote(pattern);
      const qPath = shellQuoteRemotePath(remotePath);
      const qGlobRaw = args.glob ? shellSingleQuote(String(args.glob)) : "";
      const qGlob = args.glob ? `--include=${qGlobRaw}` : "";
      const rgGlob = args.glob ? `-g ${qGlobRaw}` : "";
      const script = [
        `_gp=${qPath}`,
        `if [ ! -e "$_gp" ]; then printf "__RX_ERR__:ENOENT\\n"; exit 2; fi`,
        `if [ ! -r "$_gp" ]; then printf "__RX_ERR__:EACCES\\n"; exit 4; fi`,
        `if command -v rg >/dev/null 2>&1; then`,
        `  rg -n --no-heading --color=never ${ic} ${rgGlob} -m ${maxMatches} -- ${qPat} "$_gp" 2>/dev/null | head -n ${maxMatches}`,
        args.glob
          ? [
            `elif printf 'a\\n' | grep --include='*' 'a' >/dev/null 2>&1; then`,
            `  grep -rnE ${ic} ${qGlob} -- ${qPat} "$_gp" 2>/dev/null | head -n ${maxMatches}`,
            `else`,
            `  case "$_gp" in -*) _gp="./$_gp" ;; esac`,
            `  if [ -f "$_gp" ]; then`,
            `    find -H "$_gp" -prune -type f -name ${qGlobRaw} -exec grep -nE ${ic} -- ${qPat} {} + 2>/dev/null | head -n ${maxMatches}`,
            `  else`,
            `    find "$_gp" -type f -name ${qGlobRaw} -exec grep -nE ${ic} -- ${qPat} /dev/null {} + 2>/dev/null | head -n ${maxMatches}`,
            `  fi`,
          ].join("\n")
          : [
            `else`,
            `  grep -rnE ${ic} -- ${qPat} "$_gp" 2>/dev/null | head -n ${maxMatches}`,
            `fi`,
          ].join("\n"),
        ...(args.glob ? [`fi`] : []),
      ].join("\n");
      const ex = await runFileScript("grep", script, { timeoutMs, idempotent: true });
      if (!ex.ok) return ex.reply;
      const r = ex.res;
      const outGrep = String(r.stdout || "");
      if (outGrep.includes("__RX_ERR__:ENOENT")) {
        return { ok: false, error: "ENOENT", host: host.id, badge: host.badge, path: remotePath, message: `Path not found: ${remotePath}`, durationMs: Date.now() - t0 };
      }
      if (outGrep.includes("__RX_ERR__:EACCES")) {
        return { ok: false, error: "EACCES", host: host.id, badge: host.badge, path: remotePath, message: `Permission denied: ${remotePath}`, durationMs: Date.now() - t0 };
      }
      const lines = outGrep.split(/\r?\n/).filter(Boolean);
      recordHistory({ tool: "ssh_file:grep", host: host.id, ok: true, ms: Date.now() - t0 });
      return {
        ok: true,
        host: host.id,
        badge: host.badge,
        path: remotePath,
        pattern,
        matchCount: lines.length,
        matches: truncateSmart(lines.join("\n"), DEFAULT_MAX_OUTPUT_BYTES).text,
        durationMs: Date.now() - t0,
      };
    }

    if (action === "mkdir") {
      const ex = await runFileScript("mkdir", `mkdir -p -- ${shellQuoteRemotePath(remotePath)}`, { timeoutMs });
      if (!ex.ok) return ex.reply;
      const r = ex.res;
      recordHistory({ tool: "ssh_file:mkdir", host: host.id, ok: r.exitCode === 0, ms: Date.now() - t0 });
      return {
        ok: r.exitCode === 0,
        host: host.id,
        badge: host.badge,
        path: remotePath,
        stderr: r.exitCode === 0 ? "" : redactSecrets(r.stderr),
        durationMs: Date.now() - t0,
      };
    }

    if (action === "delete") {
      if (isProtectedDeletePath(remotePath)) {
        return { ok: false, host: host.id, badge: host.badge, error: "PROTECTED_PATH", message: `Refused to delete protected system path: ${remotePath}` };
      }
      const recursive = args.recursive === true;
      if (recursive && args.confirm_dangerous !== true) {
        return { ok: false, host: host.id, badge: host.badge, error: "CONFIRM_DANGEROUS_REQUIRED", message: "Recursive delete requires confirm_dangerous: true." };
      }
      const cmd = recursive ? `rm -rf -- ${shellQuoteRemotePath(remotePath)}` : `rm -f -- ${shellQuoteRemotePath(remotePath)}`;
      const ex = await runFileScript("delete", cmd, { timeoutMs });
      if (!ex.ok) return ex.reply;
      const r = ex.res;
      recordHistory({ tool: "ssh_file:delete", host: host.id, ok: r.exitCode === 0, ms: Date.now() - t0 });
      return {
        ok: r.exitCode === 0,
        host: host.id,
        badge: host.badge,
        path: remotePath,
        stderr: r.exitCode === 0 ? "" : redactSecrets(r.stderr),
        durationMs: Date.now() - t0,
      };
    }

    return { ok: false, error: "UNKNOWN_ACTION", message: `Unknown ssh_file action '${action}'. Use: read, write, edit, list, stat, grep, diff, mkdir, delete.` };
  };

  /**
   * Stream files: local <-> vps AND directly vps A <-> vps B through local Node.js with SHA-256 verification!
   */
  const handleSshTransfer = async (args = {}) => {
    const cfg = loadConfig();
    if (!cfg.enabled && !opts.allowWhenDisabled) {
      return { ok: false, error: "SSH_FLEET_DISABLED", message: "Rudex Multi-VPS (SSH Fleet) is disabled in Rudex Studio -> Агент -> Серверы (VPS)." };
    }
    const fromHostRaw = cleanSingleLine(args.from_host || "", 80);
    const toHostRaw = cleanSingleLine(args.to_host || "", 80);
    const fromPath = cleanSingleLine(args.from_path || "", 1024);
    const toPath = cleanSingleLine(args.to_path || "", 1024);
    if (!fromHostRaw || !toHostRaw || !fromPath || !toPath) {
      return { ok: false, error: "INVALID_ARGS", message: "from_host, from_path, to_host, and to_path are all required ('local' or a VPS host alias)." };
    }
    const isFromLocal = fromHostRaw.toLowerCase() === "local";
    const isToLocal = toHostRaw.toLowerCase() === "local";
    if (isFromLocal && isToLocal) {
      return { ok: false, error: "INVALID_ARGS", message: "At least one side must be a remote VPS host." };
    }

    const fromRes = isFromLocal ? { ok: true, host: null } : resolveHostQuery(cfg.hosts, fromHostRaw, { onlyAttached: true });
    if (!fromRes.ok) return fromRes;
    const toRes = isToLocal ? { ok: true, host: null } : resolveHostQuery(cfg.hosts, toHostRaw, { onlyAttached: true });
    if (!toRes.ok) return toRes;

    if ((toRes.host && (cfg.readOnlyAll || toRes.host.readOnly)) || (isToLocal && cfg.readOnlyAll)) {
      return {
        ok: false,
        error: "READ_ONLY_BLOCKED",
        message: toRes.host
          ? `[${toRes.host.badge}] Transfer destination is in Read-Only mode.`
          : "Local transfer destination is blocked while Read-Only mode (readOnlyAll) is active.",
      };
    }

    const maxBytes = clampInt(args.max_bytes, 1024, HARD_TRANSFER_MAX_BYTES, DEFAULT_TRANSFER_MAX_BYTES);
    const timeoutMs = clampInt(args.timeout_ms, 5000, HARD_MAX_COMMAND_TIMEOUT_MS, 120000);
    const rawCompress = typeof args.compress === "string" ? args.compress.trim().toLowerCase() : args.compress;
    const hostSupportsGzip = (h) => {
      if (!h) return true;
      const ws = workersByHost.get(h.id) || [];
      const readyW = ws.find((w) => w.meta);
      return readyW ? Boolean(readyW.meta.hasGzip) : true;
    };
    const resolveCompress = (filePath, sizeBytes, hostsInvolved) => {
      if (rawCompress === true) return true;
      if (rawCompress === false) return false;
      if (rawCompress === "auto") {
        if (hostsInvolved.some((h) => !hostSupportsGzip(h))) return false;
        return shouldAutoCompressPath(filePath, sizeBytes);
      }
      // Default (compress omitted): auto-compress when file size is known >= 16 KiB and compressible
      if (sizeBytes != null && sizeBytes >= AUTO_COMPRESS_MIN_BYTES) {
        if (hostsInvolved.some((h) => !hostSupportsGzip(h))) return false;
        return shouldAutoCompressPath(filePath, sizeBytes);
      }
      return false;
    };
    const t0 = Date.now();
    const poolLimit = Math.min(POOL_TRANSFER_MAX_BYTES, maxBytes);
    const hasReadyPoolWorker = (h) => {
      if (!h || args.stream === true || cfg.persistentPool === false || nonPosixHosts.has(h.id)) return false;
      const ws = workersByHost.get(h.id) || [];
      return ws.some((w) => w && w.ready && !w.closed && w.proc && w.proc.exitCode === null);
    };
    const tryReadSmallTransferViaPool = async (host, remotePath) => {
      const qPath = shellQuoteRemotePath(remotePath);
      const gzMode = rawCompress === false ? "never" : (rawCompress === true ? "always" : "auto");
      const script = [
        `p=${qPath}`,
        'if [ ! -e "$p" ]; then printf "__RX_ERR__:ENOENT\\n"; exit 2; fi',
        'if [ -d "$p" ]; then printf "__RX_ERR__:EISDIR\\n"; exit 3; fi',
        'if [ ! -f "$p" ]; then printf "__RX_BIG__:nonreg\\n"; exit 0; fi',
        'if [ ! -r "$p" ]; then printf "__RX_ERR__:EACCES\\n"; exit 4; fi',
        'sz=$(stat -c %s "$p" 2>/dev/null || stat -f %z "$p" 2>/dev/null || wc -c < "$p" 2>/dev/null | tr -d " \\t\\r\\n")',
        'case "$sz" in ""|*[!0-9]*) printf "__RX_BIG__:nan\\n"; exit 0;; esac',
        `if [ "$sz" -gt ${maxBytes} ]; then printf "__RX_ERR__:TOO_LARGE:%s\\n" "$sz"; exit 5; fi`,
        `if [ "$sz" -gt ${poolLimit} ]; then printf "__RX_BIG__:%s\\n" "$sz"; exit 0; fi`,
        'if [ "$sz" -eq 0 ]; then printf "__RX_SMALL__:0:raw\\n"; exit 0; fi',
        gzMode === "always"
          ? 'if [ "${_rx_gz:-0}" = "1" ]; then _ug=1; else _ug=0; fi'
          : (gzMode === "auto"
            ? `if [ "\${_rx_gz:-0}" = "1" ] && [ "$sz" -gt ${POOL_GZIP_READ_MIN_BYTES} ]; then _ug=1; else _ug=0; fi`
            : '_ug=0'),
        'if [ "$_ug" = "1" ]; then',
        '  if [ "${_rx_b64w:-0}" = "1" ]; then _rd=$(gzip -c < "$p" | base64 -w 0); else _rd=$(gzip -c < "$p" | base64 | tr -d \'\\r\\n\'); fi',
        '  printf "__RX_SMALL__:%s:gz\\n%s" "$sz" "$_rd"',
        'else',
        '  if [ "${_rx_b64w:-0}" = "1" ]; then _rd=$(base64 -w 0 < "$p"); else _rd=$(base64 < "$p" | tr -d \'\\r\\n\'); fi',
        '  printf "__RX_SMALL__:%s:raw\\n%s" "$sz" "$_rd"',
        'fi',
      ].join("\n");
      const maxOutBytes = Math.ceil(poolLimit * 1.45) + 4096;
      let r;
      try {
        r = await execScriptOnHost(host, cfg, script, { timeoutMs, maxBytes: maxOutBytes, maxOutBytes, idempotent: true });
      } catch {
        return { fallback: true };
      }
      const out = String(r.stdout || "");
      if (out.includes("__RX_BIG__:")) return { fallback: true };
      if (out.includes("__RX_ERR__:ENOENT")) return { ok: false, error: "ENOENT", message: `Remote file not found: ${remotePath}` };
      if (out.includes("__RX_ERR__:EISDIR")) return { ok: false, error: "EISDIR", message: `Remote path is a directory: ${remotePath}` };
      if (out.includes("__RX_ERR__:EACCES")) return { ok: false, error: "EACCES", message: `Permission denied: ${remotePath}` };
      if (out.includes("__RX_ERR__:TOO_LARGE:")) return { ok: false, error: "TOO_LARGE", message: `Remote file exceeds max_bytes ${maxBytes}` };
      if (r.exitCode !== 0 || r.outOverflow) return { fallback: true };
      const nl = out.indexOf("\n");
      const meta = (nl >= 0 ? out.slice(0, nl) : out).trim();
      const mm = /^__RX_SMALL__:(\d+):(gz|raw)$/.exec(meta);
      if (!mm) return { fallback: true };
      const expectedSz = parseInt(mm[1], 10);
      if (!Number.isFinite(expectedSz) || expectedSz < 0 || expectedSz > maxBytes) {
        return { ok: false, error: "TOO_LARGE", message: `Remote file exceeds max_bytes ${maxBytes}` };
      }
      const enc = mm[2];
      const b64 = nl >= 0 ? out.slice(nl + 1).replace(/\s+/g, "") : "";
      let buf = b64.length > 0 ? Buffer.from(b64, "base64") : Buffer.alloc(0);
      if (enc === "gz" && buf.length > 0) {
        try {
          buf = zlib.gunzipSync(buf, { maxOutputLength: expectedSz + 1 });
        } catch (gzErr) {
          if (gzErr && gzErr.code === "ERR_BUFFER_TOO_LARGE") {
            return { ok: false, error: "TOO_LARGE", message: redactSecrets(`Decompressed gzip payload for ${remotePath} exceeds max size ${expectedSz}`) };
          }
          return { fallback: true };
        }
      }
      if (buf.length !== expectedSz) return { fallback: true };
      return { ok: true, buffer: buf, bytes: buf.length, compressed: enc === "gz", transport: r.transport || "pool" };
    };

    // 1) local -> vps
    if (isFromLocal && toRes.host) {
      const fullLocal = path.resolve(expandTilde(fromPath, homeDir));
      let st;
      try {
        if (!fsMod.existsSync(fullLocal)) return { ok: false, error: "ENOENT", message: `Local file not found: ${fullLocal}` };
        st = fsMod.statSync(fullLocal);
      } catch (fsErr) {
        const code = (fsErr && typeof fsErr.code === "string" && fsErr.code) || "TRANSFER_FAILED";
        return { ok: false, error: code, message: redactSecrets(fsErr && fsErr.message ? fsErr.message : `Failed to access local file: ${fullLocal}`) };
      }
      if (!st.isFile()) return { ok: false, error: "EISDIR", message: `Local path is not a regular file: ${fullLocal}` };
      if (st.size > maxBytes) return { ok: false, error: "TOO_LARGE", message: `File size ${st.size} exceeds max_bytes ${maxBytes}` };
      if (st.size <= poolLimit && hasReadyPoolWorker(toRes.host)) {
        let localBuf;
        try {
          localBuf = fsMod.readFileSync(fullLocal);
        } catch (fsErr) {
          recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: false, ms: Date.now() - t0 });
          const code = (fsErr && typeof fsErr.code === "string" && fsErr.code) || "TRANSFER_FAILED";
          return { ok: false, error: code, message: redactSecrets(fsErr && fsErr.message ? fsErr.message : `Failed to read local file: ${fullLocal}`) };
        }
        const localSha = crypto.createHash("sha256").update(localBuf).digest("hex");
        const wr = await writeRemoteFileBytes(toRes.host, cfg, toPath, localBuf, { backup: Boolean(args.backup), timeoutMs });
        if (!wr.ok) {
          recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: false, bytes: localBuf.length, ms: Date.now() - t0 });
          return { ok: false, error: wr.error === "CMD_TIMEOUT" ? "CMD_TIMEOUT" : "TRANSFER_FAILED", message: wr.message || "TRANSFER_ERROR" };
        }
        if (wr.sha256 && String(wr.sha256).toLowerCase() !== localSha) {
          recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: false, bytes: localBuf.length, ms: Date.now() - t0 });
          return {
            ok: false,
            error: "CHECKSUM_MISMATCH",
            message: `SHA-256 checksum mismatch (expected ${localSha}, remote ${wr.sha256})`,
            direction: "local->vps",
            from: `local:${fullLocal}`,
            to: `${toRes.host.id}:${toPath}`,
            bytes: wr.bytes,
            sha256: localSha,
            remoteSha256: wr.sha256,
            verified: false,
            compressed: Boolean(wr.compressed),
            transport: wr.transport || "pool",
            durationMs: Date.now() - t0,
          };
        }
        recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: true, bytes: localBuf.length, ms: Date.now() - t0 });
        return {
          ok: true,
          direction: "local->vps",
          from: `local:${fullLocal}`,
          to: `${toRes.host.id}:${toPath}`,
          bytes: wr.bytes,
          sha256: localSha,
          remoteSha256: wr.sha256 || undefined,
          verified: Boolean(wr.verified),
          compressed: Boolean(wr.compressed),
          transport: wr.transport || "pool",
          durationMs: Date.now() - t0,
        };
      }
      const compress = resolveCompress(fullLocal, st.size, [toRes.host]);

      let expectedSha = "";
      try {
        expectedSha = await new Promise((resolve, reject) => {
          const preHash = crypto.createHash("sha256");
          const preRs = fsMod.createReadStream(fullLocal);
          preRs.on("error", reject);
          preRs.on("data", (c) => preHash.update(c));
          preRs.on("end", () => resolve(preHash.digest("hex")));
        });
      } catch (err) {
        recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: false, ms: Date.now() - t0 });
        return {
          ok: false,
          error: "TRANSFER_FAILED",
          message: redactSecrets(err && err.message ? err.message : "TRANSFER_ERROR"),
        };
      }

      const hash = crypto.createHash("sha256");
      const qTo = shellQuoteRemotePath(toPath);
      const posixShaTmpExpr = POSIX_SHA256_EXPR.replace(/"\$p"/g, '"$tmp"');
      const recvScript = [
        `p=${qTo}`,
        'mkdir -p -- "$(dirname -- "$p")" || exit 11',
        'umask 077',
        'tmp=$(mktemp "${p}.rudex.tmp.XXXXXX" 2>/dev/null) || { (umask 077; set -C; : > "${p}.rudex.tmp.$$") 2>/dev/null && tmp="${p}.rudex.tmp.$$"; } || exit 12',
        compress ? 'gzip -dc > "$tmp" || { rm -f -- "$tmp"; exit 13; }' : 'cat > "$tmp" || { rm -f -- "$tmp"; exit 13; }',
        `sha=$( ${posixShaTmpExpr} | tr 'A-F' 'a-f' )`,
        expectedSha ? `if [ -n "$sha" ] && [ "$sha" != ${shellSingleQuote(expectedSha)} ]; then rm -f -- "$tmp"; echo "__RX_ERR__:CHECKSUM_MISMATCH:\${sha}"; exit 15; fi` : "",
        'sz=$(wc -c < "$tmp" 2>/dev/null | awk \'{print $1}\')',
        args.backup ? '[ -f "$p" ] && cp -p -- "$p" "${p}.rudex.bak" 2>/dev/null || true' : "",
        POSIX_PRESERVE_MODE_TMP,
        'mv -f -- "$tmp" "$p" || { rm -f -- "$tmp"; exit 14; }',
        'echo "__RX_TX__:${sz}:${sha}"',
      ].filter(Boolean).join("; ");

      const baseArgs = buildSshBaseArgs(toRes.host, cfg, { platform, homeDir, controlPath: getControlPathForHost(toRes.host, cfg) });
      let res;
      try {
        res = await new Promise((resolve, reject) => {
          const proc = trackChildProc(spawnFn(sshBin, baseArgs.concat([buildOneShotShCommand(recvScript)]), { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false, detached: platform !== "win32" }));
          let out = "";
          let err = "";
          let bytes = 0;
          let settled = false;
          let rs = null;
          let gz = null;
          const cleanupStreams = () => {
            if (rs) { try { rs.destroy(); } catch {} }
            if (gz) { try { gz.destroy(); } catch {} }
          };
          const done = (e, v) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            cleanupStreams();
            if (e) reject(e);
            else resolve(v);
          };
          const timer = setTimeout(() => {
            const te = new Error(`Transfer timed out after ${timeoutMs}ms`);
            te.code = "CMD_TIMEOUT";
            done(te);
            killSpawnedTree(proc, { platform, isRealSpawn: spawnFn === cp.spawn, killFn: opts.killFn, escalateSigkill: true, sigkillDelayMs: opts.sigkillDelayMs });
          }, timeoutMs);
          if (proc.stdin) proc.stdin.on("error", () => {});
          proc.stdout.on("data", (c) => {
            out += c.toString("utf8");
            if (out.length > 65536) out = out.slice(-32768);
          });
          proc.stderr.on("data", (c) => { if (err.length < 65536) err += c.toString("utf8"); });
          proc.on("error", (e) => done(e));
          proc.on("close", (code) => done(null, { code, out, err, bytes }));
          rs = fsMod.createReadStream(fullLocal);
          rs.on("error", (e) => { if (settled) return; try { proc.kill(); } catch {} done(e); });
          rs.on("data", (c) => { if (settled) return; bytes += c.length; hash.update(c); });
          if (compress) {
            gz = zlib.createGzip({ level: 6 });
            gz.on("error", (e) => { if (settled) return; try { proc.kill(); } catch {} done(e); });
            rs.pipe(gz).pipe(proc.stdin);
          } else {
            rs.pipe(proc.stdin);
          }
        });
      } catch (err) {
        recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: false, ms: Date.now() - t0 });
        return {
          ok: false,
          error: (err && err.code === "CMD_TIMEOUT") ? "CMD_TIMEOUT" : "TRANSFER_FAILED",
          message: redactSecrets(err && err.message ? err.message : "TRANSFER_ERROR"),
        };
      }
      const localSha = hash.digest("hex");
      const mm = /__RX_ERR__:CHECKSUM_MISMATCH:([a-fA-F0-9]*)/.exec(res.out);
      if (mm) {
        const mismatchSha = mm[1] || "";
        recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: false, bytes: res.bytes, ms: Date.now() - t0 });
        return {
          ok: false,
          error: "CHECKSUM_MISMATCH",
          message: `SHA-256 checksum mismatch before commit (expected ${expectedSha || localSha}, remote ${mismatchSha || "unknown"})`,
          direction: "local->vps",
          from: `local:${fullLocal}`,
          to: `${toRes.host.id}:${toPath}`,
          bytes: res.bytes,
          sha256: localSha,
          remoteSha256: mismatchSha || undefined,
          verified: false,
          compressed: compress,
          durationMs: Date.now() - t0,
        };
      }
      const m = /__RX_TX__:(\d*):([a-fA-F0-9]*)/.exec(res.out);
      const ok = res.code === 0 && Boolean(m);
      const remoteSha = (m && m[2]) || "";
      if (!ok) {
        recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: false, bytes: res.bytes, ms: Date.now() - t0 });
        return { ok: false, error: "TRANSFER_FAILED", message: redactSecrets(res.err || classifySshFailure(res.err, res.code)) };
      }
      if (remoteSha && (remoteSha.toLowerCase() !== localSha || (expectedSha && remoteSha.toLowerCase() !== expectedSha))) {
        recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: false, bytes: res.bytes, ms: Date.now() - t0 });
        return {
          ok: false,
          error: "CHECKSUM_MISMATCH",
          message: `SHA-256 checksum mismatch (expected ${localSha}, remote ${remoteSha})`,
          direction: "local->vps",
          from: `local:${fullLocal}`,
          to: `${toRes.host.id}:${toPath}`,
          bytes: res.bytes,
          sha256: localSha,
          remoteSha256: remoteSha,
          verified: false,
          compressed: compress,
          durationMs: Date.now() - t0,
        };
      }
      recordHistory({ tool: "ssh_transfer", host: `local->${toRes.host.id}`, ok: true, bytes: res.bytes, ms: Date.now() - t0 });
      return {
        ok: true,
        direction: "local->vps",
        from: `local:${fullLocal}`,
        to: `${toRes.host.id}:${toPath}`,
        bytes: res.bytes,
        sha256: localSha,
        remoteSha256: remoteSha || undefined,
        verified: Boolean(remoteSha && remoteSha.toLowerCase() === localSha),
        compressed: compress,
        durationMs: Date.now() - t0,
      };
    }

    // 2) vps -> local
    if (fromRes.host && isToLocal) {
      const fullLocal = path.resolve(expandTilde(toPath, homeDir));
      const hasSymlinkDest = (targetPath) => {
        if (typeof fsMod.lstatSync !== "function") return false;
        const darwinSysLinks = process.platform === "darwin" ? new Set(["/tmp", "/var", "/etc"]) : null;
        const checkOne = (p, isParent) => {
          if (isParent && darwinSysLinks && darwinSysLinks.has(p)) return false;
          try {
            if (fsMod.lstatSync(p).isSymbolicLink()) return true;
          } catch (stErr) {
            if (stErr && (stErr.code === "ENOENT" || stErr.code === "ENOTDIR")) return false;
            return true;
          }
          return false;
        };
        return checkOne(targetPath, false) || checkOne(path.dirname(targetPath), true);
      };
      if (hasSymlinkDest(fullLocal)) {
        return { ok: false, error: "SYMLINK_NOT_ALLOWED", message: `Refusing to write transfer destination symlink: ${fullLocal}` };
      }
      try {
        fsMod.mkdirSync(path.dirname(fullLocal), { recursive: true });
      } catch (fsErr) {
        recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->local`, ok: false, ms: Date.now() - t0 });
        const code = (fsErr && typeof fsErr.code === "string" && fsErr.code) || "TRANSFER_FAILED";
        return { ok: false, error: code, message: redactSecrets(fsErr && fsErr.message ? fsErr.message : `Failed to prepare local directory for: ${fullLocal}`) };
      }
      const tmpLocal = `${fullLocal}.rudex.tmp.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString("hex")}`;
      if (hasReadyPoolWorker(fromRes.host)) {
        const pr = await tryReadSmallTransferViaPool(fromRes.host, fromPath);
        if (!pr.fallback) {
          if (!pr.ok) {
            recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->local`, ok: false, ms: Date.now() - t0 });
            return pr;
          }
          try {
            if (hasSymlinkDest(fullLocal)) {
              return { ok: false, error: "SYMLINK_NOT_ALLOWED", message: `Refusing to write transfer destination symlink: ${fullLocal}` };
            }
            fsMod.writeFileSync(tmpLocal, pr.buffer, { flag: "wx" });
            renameSyncWithRetry(fsMod, tmpLocal, fullLocal, () => {
              if (hasSymlinkDest(fullLocal)) {
                const sErr = new Error("SYMLINK_NOT_ALLOWED");
                sErr.code = "SYMLINK_NOT_ALLOWED";
                throw sErr;
              }
            });
          } catch (err) {
            try { if (fsMod.existsSync(tmpLocal)) fsMod.unlinkSync(tmpLocal); } catch {}
            if (err && err.code === "SYMLINK_NOT_ALLOWED") {
              return { ok: false, error: "SYMLINK_NOT_ALLOWED", message: `Refusing to write transfer destination symlink: ${fullLocal}` };
            }
            return { ok: false, error: "TRANSFER_FAILED", message: redactSecrets(err && err.message ? err.message : "TRANSFER_ERROR") };
          }
          const sha = crypto.createHash("sha256").update(pr.buffer).digest("hex");
          recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->local`, ok: true, bytes: pr.bytes, ms: Date.now() - t0 });
          return {
            ok: true,
            direction: "vps->local",
            from: `${fromRes.host.id}:${fromPath}`,
            to: `local:${fullLocal}`,
            bytes: pr.bytes,
            sha256: sha,
            verified: true,
            compressed: pr.compressed,
            transport: pr.transport,
            durationMs: Date.now() - t0,
          };
        }
      }
      const compress = resolveCompress(fromPath, null, [fromRes.host]);
      const qFrom = shellQuoteRemotePath(fromPath);
      const sendCmd = compress
        ? buildOneShotShCommand(`if [ ! -f ${qFrom} ]; then exit 2; fi; gzip -c -- ${qFrom}`)
        : buildOneShotShCommand(`if [ ! -f ${qFrom} ]; then exit 2; fi; cat -- ${qFrom}`);
      const baseArgs = buildSshBaseArgs(fromRes.host, cfg, { platform, homeDir, controlPath: getControlPathForHost(fromRes.host, cfg) });
      const hash = crypto.createHash("sha256");
      let bytes = 0;
      let tooLarge = false;
      let renamedLocal = false;
      try {
        const res = await new Promise((resolve, reject) => {
          const proc = trackChildProc(spawnFn(sshBin, baseArgs.concat([sendCmd]), { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, shell: false, detached: platform !== "win32" }));
          const ws = fsMod.createWriteStream(tmpLocal, { flags: "wx" });
          const gunzip = compress ? zlib.createGunzip() : null;
          const srcStream = gunzip ? proc.stdout.pipe(gunzip) : proc.stdout;
          let err = "";
          let procCode = null;
          let wsDone = false;
          let settled = false;
          const cleanupDown = (killProc) => {
            if (gunzip) { try { gunzip.destroy(); } catch {} }
            try { ws.destroy(); } catch {}
            if (killProc) {
              killSpawnedTree(proc, { platform, isRealSpawn: spawnFn === cp.spawn, killFn: opts.killFn, escalateSigkill: true, sigkillDelayMs: opts.sigkillDelayMs });
            }
          };
          const done = (e, v) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (e) reject(e);
            else resolve(v);
          };
          const timer = setTimeout(() => {
            const te = new Error(`Transfer timed out after ${timeoutMs}ms`);
            te.code = "CMD_TIMEOUT";
            cleanupDown(true);
            done(te);
          }, timeoutMs);
          proc.stderr.on("data", (c) => { if (err.length < 65536) err += c.toString("utf8"); });
          srcStream.on("error", (e) => { cleanupDown(true); done(e); });
          srcStream.on("data", (c) => {
            if (settled) return;
            bytes += c.length;
            if (bytes > maxBytes) {
              tooLarge = true;
              cleanupDown(true);
              return;
            }
            hash.update(c);
          });
          srcStream.pipe(ws);
          const maybeDone = () => {
            if (procCode !== null && wsDone) {
              done(null, { code: procCode, err });
            }
          };
          proc.on("error", (e) => { cleanupDown(false); done(e); });
          proc.on("close", (code) => { procCode = code == null ? -1 : code; maybeDone(); });
          ws.on("error", (e) => { cleanupDown(true); done(e); });
          ws.on("close", () => { wsDone = true; maybeDone(); });
        });
        if (tooLarge) {
          try { fsMod.unlinkSync(tmpLocal); } catch {}
          return { ok: false, error: "TOO_LARGE", message: `Remote file exceeds max_bytes ${maxBytes}` };
        }
        if (res.code !== 0) {
          try { fsMod.unlinkSync(tmpLocal); } catch {}
          const msg = res.code === 2 ? `Remote file not found: ${fromPath}` : redactSecrets(res.err || classifySshFailure(res.err, res.code));
          recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->local`, ok: false, ms: Date.now() - t0 });
          return { ok: false, error: res.code === 2 ? "ENOENT" : "TRANSFER_FAILED", message: msg };
        }
        renameSyncWithRetry(fsMod, tmpLocal, fullLocal, () => {
          if (hasSymlinkDest(fullLocal)) {
            const sErr = new Error("SYMLINK_NOT_ALLOWED");
            sErr.code = "SYMLINK_NOT_ALLOWED";
            throw sErr;
          }
        });
        renamedLocal = true;
        const sha = hash.digest("hex");
        recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->local`, ok: true, bytes, ms: Date.now() - t0 });
        return {
          ok: true,
          direction: "vps->local",
          from: `${fromRes.host.id}:${fromPath}`,
          to: `local:${fullLocal}`,
          bytes,
          sha256: sha,
          compressed: compress,
          durationMs: Date.now() - t0,
        };
      } catch (err) {
        if (err && err.code === "SYMLINK_NOT_ALLOWED") {
          return { ok: false, error: "SYMLINK_NOT_ALLOWED", message: `Refusing to write transfer destination symlink: ${fullLocal}` };
        }
        recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->local`, ok: false, ms: Date.now() - t0 });
        return {
          ok: false,
          error: (err && err.code === "CMD_TIMEOUT") ? "CMD_TIMEOUT" : "TRANSFER_FAILED",
          message: redactSecrets(err && err.message ? err.message : "TRANSFER_ERROR"),
        };
      } finally {
        if (!renamedLocal) {
          try { if (fsMod.existsSync(tmpLocal)) fsMod.unlinkSync(tmpLocal); } catch {}
        }
      }
    }

    // 3) vps A -> vps B (streamed directly through local Node.js memory chunks — works even if A and B cannot SSH to each other!)
    if (hasReadyPoolWorker(fromRes.host) && hasReadyPoolWorker(toRes.host)) {
      const pr = await tryReadSmallTransferViaPool(fromRes.host, fromPath);
      if (!pr.fallback) {
        if (!pr.ok) {
          recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, ms: Date.now() - t0 });
          return pr;
        }
        const localSha = crypto.createHash("sha256").update(pr.buffer).digest("hex");
        const wr = await writeRemoteFileBytes(toRes.host, cfg, toPath, pr.buffer, { backup: Boolean(args.backup), timeoutMs });
        if (!wr.ok) {
          recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, bytes: pr.bytes, ms: Date.now() - t0 });
          return { ok: false, error: wr.error === "CMD_TIMEOUT" ? "CMD_TIMEOUT" : "TRANSFER_FAILED", message: wr.message || "TRANSFER_ERROR" };
        }
        if (wr.sha256 && String(wr.sha256).toLowerCase() !== localSha) {
          recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, bytes: pr.bytes, ms: Date.now() - t0 });
          return {
            ok: false,
            error: "CHECKSUM_MISMATCH",
            message: `SHA-256 checksum mismatch (expected ${localSha}, remote ${wr.sha256})`,
            direction: "vps->vps",
            from: `${fromRes.host.id}:${fromPath}`,
            to: `${toRes.host.id}:${toPath}`,
            bytes: wr.bytes,
            sha256: localSha,
            remoteSha256: wr.sha256,
            verified: false,
            compressed: Boolean(pr.compressed || wr.compressed),
            transport: wr.transport || "pool",
            durationMs: Date.now() - t0,
          };
        }
        recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: true, bytes: pr.bytes, ms: Date.now() - t0 });
        return {
          ok: true,
          direction: "vps->vps",
          from: `${fromRes.host.id}:${fromPath}`,
          to: `${toRes.host.id}:${toPath}`,
          bytes: wr.bytes,
          sha256: localSha,
          remoteSha256: wr.sha256 || undefined,
          verified: Boolean(wr.verified),
          compressed: Boolean(pr.compressed || wr.compressed),
          transport: wr.transport || "pool",
          durationMs: Date.now() - t0,
        };
      }
    }
    const compress = resolveCompress(fromPath, null, [fromRes.host, toRes.host]);
    const qFrom = shellQuoteRemotePath(fromPath);
    const qTo = shellQuoteRemotePath(toPath);
    const posixShaTmpExpr = POSIX_SHA256_EXPR.replace(/"\$p"/g, '"$tmp"');
    const sendCmd = compress
      ? buildOneShotShCommand(`if [ ! -f ${qFrom} ]; then exit 2; fi; gzip -c -- ${qFrom}`)
      : buildOneShotShCommand(`if [ ! -f ${qFrom} ]; then exit 2; fi; cat -- ${qFrom}`);
    // Stage 1: write stream into a private temp file and compute SHA-256 without modifying destination `p`
    const recvScript = [
      `p=${qTo}`,
      'mkdir -p -- "$(dirname -- "$p")" || exit 11',
      'umask 077',
      'tmp=$(mktemp "${p}.rudex.tmp.XXXXXX" 2>/dev/null) || { (umask 077; set -C; : > "${p}.rudex.tmp.$$") 2>/dev/null && tmp="${p}.rudex.tmp.$$"; } || exit 12',
      compress ? 'gzip -dc > "$tmp" || { rm -f -- "$tmp"; exit 13; }' : 'cat > "$tmp" || { rm -f -- "$tmp"; exit 13; }',
      `sha=$( ${posixShaTmpExpr} | tr 'A-F' 'a-f' )`,
      'sz=$(wc -c < "$tmp" 2>/dev/null | awk \'{print $1}\')',
      'printf "__RX_STAGE__:%s:%s:%s" "$sz" "$sha" "$tmp"; echo',
    ].join("; ");

    const fromArgs = buildSshBaseArgs(fromRes.host, cfg, { platform, homeDir, controlPath: getControlPathForHost(fromRes.host, cfg) });
    const toArgs = buildSshBaseArgs(toRes.host, cfg, { platform, homeDir, controlPath: getControlPathForHost(toRes.host, cfg) });
    const hash = crypto.createHash("sha256");
    let wireBytes = 0;
    let rawStreamBytes = 0;
    let tooLarge = false;
    let gunzipVerifyOk = !compress;

    let txRes;
    try {
      txRes = await new Promise((resolve, reject) => {
        const pFrom = trackChildProc(spawnFn(sshBin, fromArgs.concat([sendCmd]), { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, shell: false, detached: platform !== "win32" }));
        const pTo = trackChildProc(spawnFn(sshBin, toArgs.concat([buildOneShotShCommand(recvScript)]), { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false, detached: platform !== "win32" }));
        const gzVerify = compress ? zlib.createGunzip() : null;
        let errFrom = "";
        let errTo = "";
        let outTo = "";
        let cFrom = null;
        let cTo = null;
        let gzDone = !compress;
        let settled = false;
        const done = (e, v) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (e) reject(e);
          else resolve(v);
        };
        const timer = setTimeout(() => {
          const te = new Error(`Cross-VPS transfer timed out after ${timeoutMs}ms`);
          te.code = "CMD_TIMEOUT";
          done(te);
          killSpawnedTree(pFrom, { platform, isRealSpawn: spawnFn === cp.spawn, killFn: opts.killFn, escalateSigkill: true, sigkillDelayMs: opts.sigkillDelayMs });
          killSpawnedTree(pTo, { platform, isRealSpawn: spawnFn === cp.spawn, killFn: opts.killFn, escalateSigkill: true, sigkillDelayMs: opts.sigkillDelayMs });
          if (gzVerify) { try { gzVerify.destroy(); } catch {} }
        }, timeoutMs);
        const maybeDone = () => {
          if (cFrom !== null && cTo !== null && gzDone) {
            done(null, { cFrom, cTo, errFrom, errTo, outTo });
          }
        };
        if (gzVerify) {
          gzVerify.on("data", (plain) => {
            if (settled) return;
            rawStreamBytes += plain.length;
            if (rawStreamBytes > maxBytes) {
              tooLarge = true;
              try { pFrom.kill(); } catch {}
              try { pTo.kill(); } catch {}
              try { gzVerify.destroy(); } catch {}
              return;
            }
            hash.update(plain);
          });
          gzVerify.on("end", () => {
            gunzipVerifyOk = true;
            gzDone = true;
            maybeDone();
          });
          gzVerify.on("error", () => {
            gunzipVerifyOk = false;
            gzDone = true;
            maybeDone();
          });
          gzVerify.on("close", () => {
            if (!gzDone) { gzDone = true; maybeDone(); }
          });
        }
        pFrom.stderr.on("data", (c) => { if (errFrom.length < 32768) errFrom += c.toString("utf8"); });
        pTo.stderr.on("data", (c) => { if (errTo.length < 32768) errTo += c.toString("utf8"); });
        const wireLimit = compress ? maxBytes + Math.max(4096, Math.ceil(maxBytes * 0.05)) : maxBytes;
        pTo.stdout.on("data", (c) => {
          outTo += c.toString("utf8");
          if (outTo.length > 65536) outTo = outTo.slice(-32768);
        });
        pFrom.stdout.on("data", (c) => {
          wireBytes += c.length;
          if (wireBytes > wireLimit) {
            tooLarge = true;
            try { pFrom.kill(); } catch {}
            try { pTo.kill(); } catch {}
            if (gzVerify) { try { gzVerify.destroy(); } catch {} }
            return;
          }
          if (gzVerify) {
            try { if (!settled && !gzVerify.destroyed && gzVerify.writable) gzVerify.write(c); } catch {}
          } else if (!settled) {
            rawStreamBytes += c.length;
            hash.update(c);
          }
        });
        pFrom.stdout.on("end", () => {
          if (gzVerify) {
            try {
              if (!gzVerify.destroyed && gzVerify.writable) gzVerify.end();
              else if (!gzDone) { gzDone = true; maybeDone(); }
            } catch {
              if (!gzDone) { gzDone = true; maybeDone(); }
            }
          }
        });
        if (pTo.stdin) pTo.stdin.on("error", () => {});
        pFrom.stdout.pipe(pTo.stdin);
        pFrom.on("error", (e) => { try { pTo.kill(); } catch {} if (gzVerify) { try { gzVerify.destroy(); } catch {} } done(e); });
        pTo.on("error", (e) => { try { pFrom.kill(); } catch {} if (gzVerify) { try { gzVerify.destroy(); } catch {} } done(e); });
        pFrom.on("close", (code) => {
          cFrom = code == null ? -1 : code;
          if (gzVerify && cFrom !== 0 && !gzDone) {
            gunzipVerifyOk = false;
            try { gzVerify.destroy(); } catch {}
            gzDone = true;
          }
          maybeDone();
        });
        pTo.on("close", (code) => { cTo = code == null ? -1 : code; maybeDone(); });
      });
    } catch (err) {
      recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, ms: Date.now() - t0 });
      return {
        ok: false,
        error: (err && err.code === "CMD_TIMEOUT") ? "CMD_TIMEOUT" : "TRANSFER_FAILED",
        message: redactSecrets(err && err.message ? err.message : "TRANSFER_ERROR"),
      };
    }

    const m = /__RX_STAGE__:(\d*):([a-fA-F0-9]*):([^\r\n]+)/.exec(txRes.outTo);
    const stagedTmp = (m && m[3] && m[3].includes(".rudex.tmp.")) ? m[3] : "";
    const remoteBytes = m && m[1] ? parseInt(m[1], 10) : (rawStreamBytes || wireBytes);
    const remoteSha = (m && m[2]) || "";
    const streamSha = gunzipVerifyOk ? hash.digest("hex") : "";
    const shaMismatch = Boolean(streamSha && remoteSha && remoteSha.toLowerCase() !== streamSha);
    const gunzipFailed = Boolean(compress && !gunzipVerifyOk);
    const cleanupStagedTmp = async () => {
      if (!stagedTmp) return;
      try {
        await runOneShotRaw(toRes.host, cfg, buildOneShotShCommand(`rm -f -- ${shellSingleQuote(stagedTmp)}`), { timeoutMs: Math.min(timeoutMs, 10000) });
      } catch {}
    };

    if (tooLarge) {
      await cleanupStagedTmp();
      recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, bytes: remoteBytes, ms: Date.now() - t0 });
      return { ok: false, error: "TOO_LARGE", message: `Transfer stream exceeded max_bytes ${maxBytes}` };
    }
    if (txRes.cFrom !== 0 || txRes.cTo !== 0 || !stagedTmp || gunzipFailed) {
      await cleanupStagedTmp();
      recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, bytes: remoteBytes, ms: Date.now() - t0 });
      const msg = txRes.cFrom === 2
        ? `[${fromRes.host.badge}] Remote source file not found: ${fromPath}`
        : gunzipFailed
          ? "Compressed transfer stream failed local gzip integrity check before commit"
          : redactSecrets(`${txRes.errFrom} ${txRes.errTo}`.trim() || `from=${txRes.cFrom}, to=${txRes.cTo}`);
      return { ok: false, error: txRes.cFrom === 2 ? "ENOENT" : "TRANSFER_FAILED", message: msg };
    }
    if (shaMismatch) {
      await cleanupStagedTmp();
      recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, bytes: remoteBytes, ms: Date.now() - t0 });
      return {
        ok: false,
        error: "CHECKSUM_MISMATCH",
        message: `SHA-256 checksum mismatch before commit (expected ${streamSha}, remote ${remoteSha})`,
        direction: "vps->vps",
        from: `${fromRes.host.id}:${fromPath}`,
        to: `${toRes.host.id}:${toPath}`,
        bytes: remoteBytes,
        wireBytes,
        sha256: streamSha,
        remoteSha256: remoteSha,
        verified: false,
        compressed: compress,
        durationMs: Date.now() - t0,
      };
    }

    // Stage 2: commit verified staged temp file into place (optional backup + preserve existing file mode)
    const commitScript = [
      `p=${qTo}`,
      `tmp=${shellSingleQuote(stagedTmp)}`,
      '[ -f "$tmp" ] || { echo "__RX_ERR__:NO_STAGE"; exit 14; }',
      args.backup ? 'if [ -f "$p" ]; then cp -p -- "$p" "${p}.rudex.bak" 2>/dev/null || cp -- "$p" "${p}.rudex.bak" 2>/dev/null || true; fi' : "",
      POSIX_PRESERVE_MODE_TMP,
      'mv -f -- "$tmp" "$p" || { rm -f -- "$tmp"; exit 14; }',
      'echo "__RX_COMMIT__:OK"',
    ].filter(Boolean).join("; ");
    let commitRes;
    try {
      commitRes = await runOneShotRaw(toRes.host, cfg, buildOneShotShCommand(commitScript), { timeoutMs: Math.min(timeoutMs, 30000) });
    } catch (err) {
      await cleanupStagedTmp();
      recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, bytes: remoteBytes, ms: Date.now() - t0 });
      return {
        ok: false,
        error: (err && err.code === "CMD_TIMEOUT") ? "CMD_TIMEOUT" : "TRANSFER_FAILED",
        message: redactSecrets(err && err.message ? err.message : "Failed to commit staged remote file"),
      };
    }
    if (commitRes.exitCode !== 0 || !String(commitRes.stdout || "").includes("__RX_COMMIT__:OK")) {
      await cleanupStagedTmp();
      recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: false, bytes: remoteBytes, ms: Date.now() - t0 });
      return {
        ok: false,
        error: "TRANSFER_FAILED",
        message: redactSecrets(commitRes.stderr || classifySshFailure(commitRes.stderr, commitRes.exitCode)),
      };
    }
    recordHistory({ tool: "ssh_transfer", host: `${fromRes.host.id}->${toRes.host.id}`, ok: true, bytes: remoteBytes, ms: Date.now() - t0 });
    return {
      ok: true,
      direction: "vps->vps",
      from: `${fromRes.host.id}:${fromPath}`,
      to: `${toRes.host.id}:${toPath}`,
      bytes: remoteBytes,
      wireBytes,
      sha256: remoteSha || streamSha || undefined,
      streamSha256: streamSha || undefined,
      verified: Boolean(gunzipVerifyOk && remoteSha && streamSha && remoteSha.toLowerCase() === streamSha),
      compressed: compress,
      compressionRatio: compress && remoteBytes > 0 ? Math.round((wireBytes / remoteBytes) * 1000) / 1000 : undefined,
      durationMs: Date.now() - t0,
    };
  };

  const getToolsSchema = () => [
    {
      name: "ssh_hosts",
      description: "List attached Multi-VPS hosts, ping/probe health in parallel (latency, OS, load, RAM, disk), pre-warm persistent SSH workers (`warmup`), switch default session host, discover hosts from ~/.ssh/config, view audit history, or disconnect idle workers.",
      annotations: { title: "Manage & Probe SSH Hosts", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["list", "status", "ping", "probe", "warmup", "use", "discover", "history", "disconnect"], description: "Operation (default: list)." },
          detail: { type: "string", enum: ["brief", "full"], default: "full", description: "For status/ping/probe, brief checks only live SSH shell response. Full includes host metrics." },
          host: { type: "string", description: "Host ID, alias, label, or nickname (e.g. 'prod', 'staging', 'eu', 'all', 'auto', 'local')." },
          hosts: { type: "array", items: { type: "string" }, description: "Optional array of hosts for status/ping." },
          include_detached: { type: "boolean", description: "Include saved but detached hosts." },
          timeout_ms: { type: "integer", description: "Probe timeout in ms (2000..30000)." },
          limit: { type: "integer", description: "Number of history entries (1..50)." },
        },
      },
    },
    {
      name: "ssh_exec",
      description: "Execute a shell command (`command`), a single-RTT batch of sequential commands (`commands: [...]`), or a parallel multi-host batch (`tasks: [{host, command, cwd?, timeout_ms?}]`) on attached VPS servers. Uses persistent pooled SSH sessions with zero escaping bugs, FIFO queueing, and natural host nicknames (e.g. 'prod', 'staging', 'eu'). Respects Read-Only locks and dangerous-command guards.",
      annotations: { title: "Execute Remote SSH Commands", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        type: "object",
        properties: {
          command: { type: "string", description: "Single shell command/script to run on target server(s)." },
          commands: {
            type: "array",
            items: { type: "string" },
            description: "Batch of sequential commands (1..32) packed into ONE SSH round-trip per target host with isolated exit codes and stdout/stderr.",
          },
          continue_on_error: { type: "boolean", description: "For commands[]: continue running remaining commands after a non-zero exit (default true)." },
          tasks: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string", description: "Optional short label for this task." },
                host: { type: "string", description: "Target host alias/ID." },
                hosts: { oneOf: [{ type: "array", items: { type: "string" } }, { type: "string" }] },
                command: { type: "string" },
                commands: { type: "array", items: { type: "string" } },
                continue_on_error: { type: "boolean" },
                cwd: { type: "string" },
                env: { type: "object", additionalProperties: { type: "string" } },
                shell: { type: "string", enum: ["sh", "bash"], description: "Shell interpreter (default: sh). Use 'bash' for pipefail/arrays/[[ ]]." },
                delay_ms: { type: "integer", description: "Optional stagger delay in ms (0..60000) before starting this task (e.g. start tcpdump at 0ms, probe at 800ms)." },
                timeout_ms: { type: "integer" },
                max_output_bytes: { type: "integer" },
                confirm_dangerous: { type: "boolean" },
              },
            },
            description: "Heterogeneous batch (1..32) of {host, command/commands, cwd?, shell?, delay_ms?, timeout_ms?} executed truly concurrently in ONE MCP call.",
          },
          host: { type: "string", description: "Single target host ID/alias/nickname (e.g. 'prod', 'staging', 'eu', or 'all')." },
          hosts: {
            oneOf: [
              { type: "array", items: { type: "string" } },
              { type: "string" },
            ],
            description: "Multiple target hosts executed in parallel (e.g. [\"prod\",\"staging\",\"eu\"] or \"all\").",
          },
          cwd: { type: "string", description: "Working directory override (defaults to host's defaultCwd)." },
          env: { type: "object", additionalProperties: { type: "string" }, description: "Optional environment variables (safe identifier keys)." },
          shell: { type: "string", enum: ["sh", "bash"], description: "Remote shell interpreter: 'sh' (default POSIX /bin/sh, fastest) or 'bash' (for 'set -o pipefail', arrays, [[ ]])." },
          timeout_ms: { type: "integer", description: "Timeout in ms (500..300000, default 30000). On timeout returns captured partial stdout/stderr with partial: true." },
          max_output_bytes: { type: "integer", description: "Max stdout bytes returned (512..524288; default ~8500 inline-safe budget, auto-divided across multi-host/batch calls; pass 65536 for full output)." },
          confirm_dangerous: { type: "boolean", description: "Set true ONLY after explicit user approval for high-impact commands (reboot, firewall flush, DROP DATABASE, etc.)." },
          transport: { type: "string", enum: ["auto", "pool", "oneshot"], description: "Transport mode (default: auto)." },
        },
      },
    },
    {
      name: "ssh_file",
      description: "Read, write, atomically edit (exact search-and-replace with unified diff), list, stat, grep, diff across two VPSes (or local vs VPS), mkdir, or delete files on attached VPS servers without shell quoting issues.",
      annotations: { title: "Manage Remote Files over SSH", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        type: "object",
        required: ["action", "path"],
        properties: {
          action: { type: "string", enum: ["read", "write", "edit", "list", "stat", "grep", "diff", "mkdir", "delete"], description: "Filesystem operation." },
          host: { type: "string", description: "Target VPS ID/alias/nickname (or 'local' for diff)." },
          path: { type: "string", description: "Remote file or directory path." },
          start_line: { type: "integer", description: "read: 1-based start line." },
          end_line: { type: "integer", description: "read: 1-based inclusive end line." },
          line_numbers: { type: "boolean", description: "read: include line numbers (default true)." },
          max_bytes: { type: "integer", description: "Max bytes to read/edit/diff." },
          content: { type: "string", description: "write: full content (UTF-8 or base64)." },
          encoding: { type: "string", enum: ["utf8", "base64"], description: "write: content encoding (default utf8)." },
          create_dirs: { type: "boolean", description: "write: auto-create parent directories (default true)." },
          backup: { type: "boolean", description: "write/edit: save <path>.rudex.bak before replacing." },
          target: { type: "string", description: "edit: exact text to replace." },
          replacement: { type: "string", description: "edit: replacement text." },
          edits: {
            type: "array",
            items: {
              type: "object",
              required: ["target", "replacement"],
              properties: { target: { type: "string" }, replacement: { type: "string" } },
            },
            description: "edit: multiple non-overlapping exact replacements.",
          },
          replace_all: { type: "boolean", description: "edit: replace all occurrences (default false)." },
          expected_sha256: { type: "string", description: "write/edit: optimistic concurrency check against remote SHA-256." },
          other_host: { type: "string", description: "diff: second VPS alias or 'local'." },
          other_path: { type: "string", description: "diff: second file path (defaults to path)." },
          context_lines: { type: "integer", description: "diff: unified diff context lines (0..10)." },
          pattern: { type: "string", description: "grep: regex search pattern." },
          glob: { type: "string", description: "grep: filename filter glob (e.g. '*.conf')." },
          ignore_case: { type: "boolean", description: "grep: case-insensitive search." },
          max_matches: { type: "integer", description: "grep: max lines returned (1..200)." },
          max_entries: { type: "integer", description: "list: max entries (1..500)." },
          recursive: { type: "boolean", description: "delete: recursive delete (requires confirm_dangerous: true)." },
          confirm_dangerous: { type: "boolean", description: "Confirm recursive delete after user approval." },
          timeout_ms: { type: "integer", description: "Operation timeout in ms." },
        },
      },
    },
    {
      name: "ssh_transfer",
      description: "Stream files between local <-> VPS or directly between two VPS servers (e.g. prod -> staging) through local Node.js with SHA-256 verification and optional gzip compression. Works even if VPS A and VPS B have no direct SSH access to each other.",
      annotations: { title: "Transfer Files over SSH", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
      inputSchema: {
        type: "object",
        required: ["from_host", "from_path", "to_host", "to_path"],
        properties: {
          from_host: { type: "string", description: "Source VPS ID/alias/nickname or 'local'." },
          from_path: { type: "string", description: "Source file path." },
          to_host: { type: "string", description: "Destination VPS ID/alias/nickname or 'local'." },
          to_path: { type: "string", description: "Destination file path." },
          compress: {
            oneOf: [
              { type: "boolean" },
              { type: "string", enum: ["auto"] },
            ],
            description: "Gzip-compress stream in transit: true, false (default), or 'auto' (skips small <16 KiB & already-compressed files). SHA-256 verified end-to-end including compressed vps->vps.",
          },
          backup: { type: "boolean", description: "Save <to_path>.rudex.bak on remote destination." },
          max_bytes: { type: "integer", description: "Max bytes allowed (default 50 MiB, hard cap 250 MiB)." },
          timeout_ms: { type: "integer", description: "Timeout in ms (default 120000)." },
        },
      },
    },
  ];

  const executeTool = async (name, args = {}) => {
    const a = args && typeof args === "object" ? args : {};
    if (name === "ssh_hosts") return handleSshHosts(a);
    if (name === "ssh_exec") return handleSshExec(a);
    if (name === "ssh_file") {
      try {
        return await handleSshFile(a);
      } catch (err) {
        if (err && err.code === "NON_POSIX_REMOTE") {
          return { ok: false, error: "NON_POSIX_REMOTE", message: redactSecrets(err.message || "Remote host lacks POSIX sh") };
        }
        throw err;
      }
    }
    if (name === "ssh_transfer") return handleSshTransfer(a);
    return { ok: false, error: "UNKNOWN_TOOL", message: `Unknown tool: ${name}` };
  };

  const SUPPORTED_MCP_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];
  const inFlightRequests = new Map();

  const handleMcpRequest = async (msg) => {
    if (!msg || typeof msg !== "object") {
      return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } };
    }
    const id = Object.prototype.hasOwnProperty.call(msg, "id") ? msg.id : undefined;
    const method = String(msg.method || "");
    if (method === "notifications/cancelled") {
      const cancelId = msg.params && Object.prototype.hasOwnProperty.call(msg.params, "requestId") ? msg.params.requestId : undefined;
      if (cancelId !== undefined && cancelId !== null) {
        const entry = inFlightRequests.get(cancelId);
        if (entry) entry.controller.abort();
      }
      return null;
    }
    if (method === "notifications/initialized" || (method.startsWith("notifications/") && id === undefined)) {
      return null;
    }
    if (method === "initialize") {
      const reqVer = msg.params && typeof msg.params.protocolVersion === "string" ? msg.params.protocolVersion.trim() : "";
      const protocolVersion = SUPPORTED_MCP_VERSIONS.includes(reqVer) ? reqVer : "2025-06-18";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
          instructions: "Rudex Multi-VPS SSH Fleet. Freely switch between attached VPS servers (by id, alias, or nickname) within one chat without asking. Antigravity runs sibling tool calls serially — use hosts:[...], commands:[...], or tasks:[{host,command,delay_ms?}] inside ONE ssh_exec call for true parallelism or single-RTT batching. Default remote shell is POSIX /bin/sh (dash); pass shell:'bash' for pipefail/arrays/[[ ]]. Default inline stdout cap is ~8500B (pass max_output_bytes:65536 for full logs). Always prefix answers with [HOST] badges. Never replace native local tools for local workspace files. Ask user confirmation before passing confirm_dangerous: true.",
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
      const entry = id !== undefined ? { controller: new AbortController() } : null;
      if (entry) inFlightRequests.set(id, entry);
      try {
        const res = await executeTool(String(p.name || ""), p.arguments || {});
        if (entry && entry.controller.signal.aborted) return null;
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(res) }],
            isError: Boolean(res && res.ok === false),
          },
        };
      } finally {
        if (entry && inFlightRequests.get(id) === entry) inFlightRequests.delete(id);
      }
    }
    if (id !== undefined) {
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
    }
    return null;
  };

  return {
    configPath,
    sshConfigPath,
    sshBin,
    loadConfig,
    disconnectHost,
    destroy,
    probeSingleHost,
    warmupSingleHost,
    triggerAutoWarmup,
    getToolsSchema,
    executeTool,
    handleMcpRequest,
  };
}

// =============================================================================
// VPS Onboarding Helpers (Password Key-Bootstrap · Guided Pairing · SSH Key)
// =============================================================================

const PAIRING_TOKEN_PREFIX = "RDXVPS1:";
const DEFAULT_RUDEX_KEY_NAME = "rudex_ed25519";
const MAX_IMPORTED_KEY_BYTES = 64 * 1024;
const MAX_PAIRING_TOKEN_CHARS = 4096;
const SUPPORTED_HOST_KEY_RE = /^(ssh-ed25519|ecdsa-sha2-nistp(?:256|384|521)|ssh-rsa)\s+([A-Za-z0-9+/]+={0,2})(?:\s+([^\r\n]*))?$/;

function normalizeAuthorizedPublicKey(publicKeyLine) {
  const clean = String(publicKeyLine || "").replace(/[\r\n\x00-\x1f\x7f]+/g, " ").trim();
  const m = SUPPORTED_HOST_KEY_RE.exec(clean);
  if (!m) return null;
  const type = m[1];
  const blob = m[2];
  if (blob.length < 32 || blob.length > 16384 || blob.length % 4 === 1) return null;
  const decoded = Buffer.from(blob, "base64");
  if (decoded.length < 16) return null;
  const rawComment = m[3] ? m[3].replace(/[^A-Za-z0-9._@ -]/g, "").trim().slice(0, 64) : "";
  return {
    type,
    blob,
    comment: rawComment,
    core: `${type} ${blob}`,
    line: rawComment ? `${type} ${blob} ${rawComment}` : `${type} ${blob}`,
  };
}

function computePublicKeyFingerprint(publicKeyLine) {
  const parsed = normalizeAuthorizedPublicKey(publicKeyLine);
  if (!parsed) return "";
  const blobBuf = Buffer.from(parsed.blob, "base64");
  const digest = crypto.createHash("sha256").update(blobBuf).digest("base64").replace(/=+$/, "");
  return `SHA256:${digest}`;
}

function sshWireString(val) {
  const buf = Buffer.isBuffer(val) ? val : Buffer.from(String(val), "utf8");
  const len = Buffer.allocUnsafe(4);
  len.writeUInt32BE(buf.length, 0);
  return Buffer.concat([len, buf]);
}

/**
 * Pure-Node fallback OpenSSH v1 Ed25519 keypair encoder (used only if `ssh-keygen` is unavailable).
 */
function encodeOpenSshEd25519Keypair(comment = "rudex-vps") {
  const safeComment = String(comment || "rudex-vps").replace(/[^A-Za-z0-9._@-]/g, "").slice(0, 64) || "rudex-vps";
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const spki = publicKey.export({ format: "der", type: "spki" });
  const pkcs8 = privateKey.export({ format: "der", type: "pkcs8" });
  const pub32 = spki.subarray(spki.length - 32);
  const seed32 = pkcs8.subarray(pkcs8.length - 32);
  const keyType = "ssh-ed25519";
  const pubBlob = Buffer.concat([sshWireString(keyType), sshWireString(pub32)]);
  const check = crypto.randomBytes(4);
  const privRaw = Buffer.concat([
    check,
    check,
    sshWireString(keyType),
    sshWireString(pub32),
    sshWireString(Buffer.concat([seed32, pub32])),
    sshWireString(safeComment),
  ]);
  const padLen = (8 - (privRaw.length % 8)) % 8;
  const pad = Buffer.allocUnsafe(padLen);
  for (let i = 0; i < padLen; i += 1) pad[i] = i + 1;
  const privPadded = Buffer.concat([privRaw, pad]);
  const numKeys = Buffer.allocUnsafe(4);
  numKeys.writeUInt32BE(1, 0);
  const wire = Buffer.concat([
    Buffer.from("openssh-key-v1\0", "ascii"),
    sshWireString("none"),
    sshWireString("none"),
    sshWireString(Buffer.alloc(0)),
    numKeys,
    sshWireString(pubBlob),
    sshWireString(privPadded),
  ]);
  const b64 = wire.toString("base64").replace(/.{1,70}/g, "$&\n").trimEnd();
  return {
    privateKeyPem: `-----BEGIN OPENSSH PRIVATE KEY-----\n${b64}\n-----END OPENSSH PRIVATE KEY-----\n`,
    publicKeyLine: `${keyType} ${pubBlob.toString("base64")} ${safeComment}`,
  };
}

function tightenKeyFilePermissions(filePath, opts = {}) {
  const plat = opts.platform || process.platform;
  const fsMod = opts.fs || fs;
  if (plat !== "win32") {
    try {
      fsMod.chmodSync(filePath, 0o600);
      return { ok: true, method: "chmod" };
    } catch (err) {
      return { ok: false, method: "chmod", error: err && err.message ? err.message : "CHMOD_FAILED" };
    }
  }
  if (opts.skipAcl || (opts.fs && opts.fs !== fs)) {
    return { ok: true, method: "skipped" };
  }
  const env = opts.env || process.env;
  const spawnSyncFn = opts.spawnSyncFn || cp.spawnSync;
  const sysRoot = env.SystemRoot || "C:\\Windows";
  const icacls = path.join(sysRoot, "System32", "icacls.exe");
  const whoami = path.join(sysRoot, "System32", "whoami.exe");
  const useSidCache = !opts.spawnSyncFn && (!opts.env || opts.env === process.env);
  let sid = useSidCache ? (tightenKeyFilePermissions._cachedSid || "") : "";
  if (!sid) {
    try {
      const wr = spawnSyncFn(whoami, ["/user", "/fo", "csv", "/nh"], {
        encoding: "utf8",
        timeout: 4000,
        windowsHide: true,
        shell: false,
      });
      const sm = !wr.error && wr.status === 0 ? /\b(S-1-\d+(?:-\d+)+)\b/.exec(String(wr.stdout || "")) : null;
      if (sm) {
        sid = sm[1];
        if (useSidCache) tightenKeyFilePermissions._cachedSid = sid;
      }
    } catch {}
  }
  let user = String(env.USERNAME || "").trim();
  if (!user) {
    try { user = os.userInfo().username; } catch {}
  }
  const domain = String(env.USERDOMAIN || "").trim();
  const candidates = [];
  if (sid) candidates.push(`*${sid}`);
  if (user) {
    if (domain) candidates.push(`${domain}\\${user}`);
    candidates.push(user);
  }
  if (candidates.length === 0) return { ok: false, method: "icacls", error: "USER_UNKNOWN" };
  let isDir = Boolean(opts.isDirectory);
  if (!isDir && typeof fsMod.statSync === "function") {
    try { isDir = fsMod.statSync(filePath).isDirectory(); } catch {}
  }
  const permSpec = isDir ? "(OI)(CI)(F)" : "(F)";
  let lastErr = "";
  for (const acct of candidates) {
    try {
      const r = spawnSyncFn(icacls, [filePath, "/inheritance:r", "/grant:r", `${acct}:${permSpec}`], {
        encoding: "utf8",
        timeout: 4000,
        windowsHide: true,
        shell: false,
      });
      if (!r.error && r.status === 0) {
        return { ok: true, method: "icacls" };
      }
      lastErr = String(r.stderr || r.stdout || (r.error && r.error.message) || `exit ${r.status}`).trim();
    } catch (err) {
      lastErr = err && err.message ? err.message : "ICACLS_FAILED";
    }
  }
  return { ok: false, method: "icacls", error: lastErr.slice(0, 160) };
}

function hasSymlinkPathOrParent(targetPath, fsMod) {
  if (!fsMod || typeof fsMod.lstatSync !== "function") return false;
  const darwinSysLinks = process.platform === "darwin" ? new Set(["/tmp", "/var", "/etc"]) : null;
  const checkOne = (p, isParent) => {
    if (isParent && darwinSysLinks && darwinSysLinks.has(p)) return false;
    try {
      if (fsMod.lstatSync(p).isSymbolicLink()) return true;
    } catch (stErr) {
      if (stErr && (stErr.code === "ENOENT" || stErr.code === "ENOTDIR")) return false;
      return true;
    }
    return false;
  };
  return checkOne(targetPath, false) || checkOne(path.dirname(targetPath), true);
}

function renameSyncWithRetry(fsMod, srcPath, destPath, beforeAttempt) {
  const maxAttempts = 4;
  const spinBuf = typeof SharedArrayBuffer === "function" ? new Int32Array(new SharedArrayBuffer(4)) : null;
  let lastErr = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (typeof beforeAttempt === "function") beforeAttempt();
    try {
      fsMod.renameSync(srcPath, destPath);
      return;
    } catch (renErr) {
      lastErr = renErr;
      const code = renErr && renErr.code ? String(renErr.code) : "";
      if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") throw renErr;
      if (attempt < maxAttempts - 1 && spinBuf) {
        try { Atomics.wait(spinBuf, 0, 0, Math.min(24, 8 * (attempt + 1))); } catch {}
      }
    }
  }
  throw lastErr || new Error("RENAME_FAILED");
}

function ensurePrivateDir(dirPath, fsMod, platform) {
  fsMod.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  if (platform !== "win32") {
    try { fsMod.chmodSync(dirPath, 0o700); } catch {}
  }
}

function sanitizeKeyFileName(raw) {
  const s = cleanSingleLine(raw || DEFAULT_RUDEX_KEY_NAME, 48);
  return /^[A-Za-z0-9._-]{1,48}$/.test(s) && s !== "." && s !== ".." ? s : DEFAULT_RUDEX_KEY_NAME;
}

/**
 * Reuse or generate Rudex's dedicated local Ed25519 keypair under `~/.ssh/rudex/`.
 * Private key bytes NEVER leave the local filesystem and are NEVER returned.
 */
function ensureRudexSshKeypair(opts = {}) {
  const fsMod = opts.fs || fs;
  const plat = opts.platform || process.platform;
  const homeDir = opts.homeDir || os.homedir();
  const sshDir = path.join(homeDir, ".ssh");
  const keysDir = opts.keysDir ? path.resolve(opts.keysDir) : path.join(sshDir, "rudex");
  const keyName = sanitizeKeyFileName(opts.keyName);
  const comment = cleanSingleLine(opts.comment || "rudex-vps", 48).replace(/[^A-Za-z0-9._@-]/g, "") || "rudex-vps";
  const privateKeyPath = path.join(keysDir, keyName);
  const publicKeyPath = `${privateKeyPath}.pub`;
  const identityFile = opts.keysDir ? privateKeyPath : `~/.ssh/rudex/${keyName}`;

  try {
    if (!opts.keysDir) ensurePrivateDir(sshDir, fsMod, plat);
    ensurePrivateDir(keysDir, fsMod, plat);
  } catch (err) {
    return { ok: false, error: "KEY_DIR_FAILED", message: redactSecrets(err && err.message ? err.message : "Failed to create SSH keys directory") };
  }

  if (!opts.forceRegenerate && fsMod.existsSync(privateKeyPath) && fsMod.existsSync(publicKeyPath)) {
    try {
      const pubNorm = normalizeAuthorizedPublicKey(fsMod.readFileSync(publicKeyPath, "utf8"));
      if (pubNorm) {
        const aclRes = tightenKeyFilePermissions(privateKeyPath, opts);
        if (!aclRes || !aclRes.ok) {
          return {
            ok: false,
            error: "KEY_ACL_FAILED",
            message: redactSecrets(`Failed to restrict existing private key file permissions: ${(aclRes && aclRes.error) || "ACL_FAILED"}`),
          };
        }
        return {
          ok: true,
          keyName,
          privateKeyPath,
          publicKeyPath,
          identityFile,
          publicKey: pubNorm.line,
          fingerprint: computePublicKeyFingerprint(pubNorm.line),
          created: false,
        };
      }
    } catch {}
  }

  if (opts.forceRegenerate) {
    try { if (fsMod.existsSync(privateKeyPath)) fsMod.unlinkSync(privateKeyPath); } catch {}
    try { if (fsMod.existsSync(publicKeyPath)) fsMod.unlinkSync(publicKeyPath); } catch {}
  }

  let generated = false;
  if (!opts.useNodeKeygenFallback && (!opts.fs || opts.fs === fs)) {
    const keygenBin = detectSshKeygenBinary(opts);
    const spawnSyncFn = opts.spawnSyncFn || cp.spawnSync;
    try {
      try { if (fsMod.existsSync(privateKeyPath)) fsMod.unlinkSync(privateKeyPath); } catch {}
      try { if (fsMod.existsSync(publicKeyPath)) fsMod.unlinkSync(publicKeyPath); } catch {}
      const r = spawnSyncFn(keygenBin, ["-q", "-t", "ed25519", "-a", "16", "-N", "", "-C", comment, "-f", privateKeyPath], {
        encoding: "utf8",
        timeout: 10000,
        windowsHide: true,
        shell: false,
      });
      if (!r.error && r.status === 0 && fsMod.existsSync(privateKeyPath) && fsMod.existsSync(publicKeyPath)) {
        generated = true;
      } else {
        for (const p of [privateKeyPath, publicKeyPath]) {
          try {
            if (typeof fsMod.lstatSync === "function" && fsMod.lstatSync(p).isSymbolicLink()) continue;
            if (fsMod.existsSync(p)) fsMod.unlinkSync(p);
          } catch {}
        }
      }
    } catch {}
  }

  if (!generated) {
    try {
      if (hasSymlinkPathOrParent(privateKeyPath, fsMod) || hasSymlinkPathOrParent(publicKeyPath, fsMod)) {
        return { ok: false, error: "SYMLINK_NOT_ALLOWED", message: "Refusing to write SSH keypair to symlink path" };
      }
      const pair = encodeOpenSshEd25519Keypair(comment);
      fsMod.writeFileSync(privateKeyPath, pair.privateKeyPem, { encoding: "utf8", mode: 0o600, flag: "wx" });
      fsMod.writeFileSync(publicKeyPath, `${pair.publicKeyLine}\n`, { encoding: "utf8", mode: 0o644, flag: "wx" });
      generated = true;
    } catch (err) {
      return { ok: false, error: "KEYGEN_FAILED", message: redactSecrets(err && err.message ? err.message : "Failed to generate Ed25519 SSH keypair") };
    }
  }

  const aclRes = tightenKeyFilePermissions(privateKeyPath, opts);
  if (!aclRes || !aclRes.ok) {
    try { if (fsMod.existsSync(privateKeyPath)) fsMod.unlinkSync(privateKeyPath); } catch {}
    return {
      ok: false,
      error: "KEY_ACL_FAILED",
      message: redactSecrets(`Failed to restrict private key file permissions: ${(aclRes && aclRes.error) || "ACL_FAILED"}`),
    };
  }
  if (plat !== "win32") {
    try { fsMod.chmodSync(publicKeyPath, 0o644); } catch {}
  }
  try {
    const pubNorm = normalizeAuthorizedPublicKey(fsMod.readFileSync(publicKeyPath, "utf8"));
    if (!pubNorm) {
      return { ok: false, error: "KEYGEN_INVALID_PUB", message: "Generated SSH public key file is malformed." };
    }
    return {
      ok: true,
      keyName,
      privateKeyPath,
      publicKeyPath,
      identityFile,
      publicKey: pubNorm.line,
      fingerprint: computePublicKeyFingerprint(pubNorm.line),
      created: true,
    };
  } catch (err) {
    return { ok: false, error: "KEYGEN_READ_FAILED", message: redactSecrets(err && err.message ? err.message : "Failed to read generated public key") };
  }
}

function splitHostAndOptionalPort(rawTarget) {
  let s = String(rawTarget || "").trim();
  let user = "";
  let port = 0;
  const atIdx = s.lastIndexOf("@");
  if (atIdx > 0) {
    user = s.slice(0, atIdx).trim();
    s = s.slice(atIdx + 1).trim();
  }
  const brPort = /^\[([0-9A-Fa-f:.%A-Za-z0-9_-]+)\](?::(\d{1,5}))?$/.exec(s);
  if (brPort) {
    s = brPort[1];
    port = brPort[2] ? parseInt(brPort[2], 10) : 0;
  } else {
    const firstColon = s.indexOf(":");
    const lastColon = s.lastIndexOf(":");
    // Single colon indicates host:port (multiple colons indicate a bare IPv6 address)
    if (firstColon > 0 && firstColon === lastColon) {
      const pStr = s.slice(lastColon + 1);
      if (/^\d{1,5}$/.test(pStr)) {
        port = parseInt(pStr, 10);
        s = s.slice(0, lastColon);
      } else {
        return null;
      }
    }
  }
  if (port !== 0 && (!Number.isInteger(port) || port < 1 || port > 65535)) return null;
  if (!s || !isSafeSshToken(s)) return null;
  if (user && !isSafeSshToken(user)) return null;
  return { host: s, user, port };
}

/**
 * Parse a pasted SSH command or endpoint (`ssh -p 2222 -i key user@host`, `ssh://user@host:22`,
 * `user@1.2.3.4:2222`, `[2001:db8::1]:2200`, or bare host/IP).
 */
function parseSshConnectionString(raw) {
  let s = cleanSingleLine(String(raw || ""), 1024);
  s = s.replace(/^[`"'<]+|[`"'>]+$/g, "").trim();
  s = s.replace(/^(?:\$|#|>|PS [^>]*>)\s+/, "").trim();
  if (!s) {
    return { ok: false, error: "INVALID_SSH_STRING", message: "Empty SSH address or command." };
  }

  const tokens = tokenizeSshValues(s);
  if (tokens.length === 0) {
    return { ok: false, error: "INVALID_SSH_STRING", message: "Could not parse SSH address or command." };
  }

  let idx = 0;
  const firstBase = path.basename(tokens[0]).toLowerCase();
  if (firstBase === "ssh" || firstBase === "ssh.exe") {
    idx = 1;
  }

  let user = "";
  let port = 0;
  let identityFile = "";
  let proxyJump = "";
  let targetRaw = "";
  const flagsWithArg = new Set([
    "-B", "-b", "-c", "-D", "-E", "-e", "-F", "-I", "-L", "-m", "-O", "-o", "-P", "-Q", "-R", "-S", "-W", "-w",
  ]);

  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (tok === "--") {
      idx += 1;
      if (idx < tokens.length && !targetRaw) targetRaw = tokens[idx];
      break;
    }
    if (tok === "-p" || tok === "-P") {
      const val = tokens[idx + 1] || "";
      if (!/^\d{1,5}$/.test(val)) return { ok: false, error: "INVALID_SSH_STRING", message: `Invalid SSH port: '${val}'.` };
      port = parseInt(val, 10);
      idx += 2;
      continue;
    }
    if (/^-p\d{1,5}$/i.test(tok)) {
      port = parseInt(tok.slice(2), 10);
      idx += 1;
      continue;
    }
    if (tok === "-l") {
      const val = tokens[idx + 1] || "";
      if (!isSafeSshToken(val)) return { ok: false, error: "INVALID_SSH_STRING", message: "Invalid SSH username after -l." };
      user = val.slice(0, 64);
      idx += 2;
      continue;
    }
    if (tok.startsWith("-l") && tok.length > 2) {
      const val = tok.slice(2);
      if (!isSafeSshToken(val)) return { ok: false, error: "INVALID_SSH_STRING", message: "Invalid SSH username after -l." };
      user = val.slice(0, 64);
      idx += 1;
      continue;
    }
    if (tok === "-i") {
      const val = tokens[idx + 1] || "";
      if (!val || !isSafeIdentityPath(val)) return { ok: false, error: "INVALID_SSH_STRING", message: "Invalid IdentityFile path after -i." };
      identityFile = val;
      idx += 2;
      continue;
    }
    if (tok.startsWith("-i") && tok.length > 2) {
      const val = tok.slice(2);
      if (!isSafeIdentityPath(val)) return { ok: false, error: "INVALID_SSH_STRING", message: "Invalid IdentityFile path after -i." };
      identityFile = val;
      idx += 1;
      continue;
    }
    if (tok === "-J") {
      const val = tokens[idx + 1] || "";
      if (!isSafeSshToken(val, { allowComma: true })) return { ok: false, error: "INVALID_SSH_STRING", message: "Invalid ProxyJump host after -J." };
      proxyJump = val;
      idx += 2;
      continue;
    }
    if (tok.startsWith("-J") && tok.length > 2) {
      const val = tok.slice(2);
      if (!isSafeSshToken(val, { allowComma: true })) return { ok: false, error: "INVALID_SSH_STRING", message: "Invalid ProxyJump host after -J." };
      proxyJump = val;
      idx += 1;
      continue;
    }
    if (flagsWithArg.has(tok)) {
      idx += 2;
      continue;
    }
    if (tok.startsWith("-")) {
      // Compact option with inline value (-oFoo=Bar) or combined boolean flags (-46ACNTtvqf)
      idx += 1;
      continue;
    }
    targetRaw = tok;
    break;
  }

  if (!targetRaw) {
    return { ok: false, error: "INVALID_SSH_STRING", message: "No target hostname or IP found in SSH command." };
  }
  if (/^ssh:\/\//i.test(targetRaw)) {
    targetRaw = targetRaw.replace(/^ssh:\/\//i, "").replace(/\/.*$/, "");
  }
  const split = splitHostAndOptionalPort(targetRaw);
  if (!split) {
    return { ok: false, error: "INVALID_SSH_STRING", message: "Invalid SSH target host, username, or port." };
  }
  const finalPort = port || split.port || 0;
  if (finalPort !== 0 && (!Number.isInteger(finalPort) || finalPort < 1 || finalPort > 65535)) {
    return { ok: false, error: "INVALID_SSH_STRING", message: `SSH port out of range: ${finalPort}.` };
  }
  const finalUser = (user || split.user || "").slice(0, 64);
  const sshHost = split.host;
  const meta = suggestHostMeta(sshHost);
  return {
    ok: true,
    sshHost,
    hostName: "",
    user: finalUser,
    port: finalPort,
    effectivePort: finalPort || 22,
    identityFile,
    proxyJump,
    suggestedId: slugifyHostId(sshHost, 1),
    suggestedBadge: meta.badge,
    suggestedAliases: meta.aliases,
  };
}

function detectEncryptedPrivateKey(normalizedPem) {
  const s = String(normalizedPem || "");
  if (/^-----BEGIN ENCRYPTED PRIVATE KEY-----/.test(s)) return true;
  if (/Proc-Type:\s*4,\s*ENCRYPTED/i.test(s) || /^DEK-Info:/mi.test(s)) return true;
  if (/^-----BEGIN OPENSSH PRIVATE KEY-----/.test(s)) {
    const body = s
      .replace(/^-----BEGIN OPENSSH PRIVATE KEY-----\n/, "")
      .replace(/\n-----END OPENSSH PRIVATE KEY-----\n?$/, "")
      .replace(/\s+/g, "");
    try {
      const buf = Buffer.from(body, "base64");
      const magic = "openssh-key-v1\0";
      if (buf.length >= magic.length + 4 && buf.subarray(0, magic.length).toString("ascii") === magic) {
        const len = buf.readUInt32BE(magic.length);
        if (len > 0 && magic.length + 4 + len <= buf.length) {
          const cipher = buf.subarray(magic.length + 4, magic.length + 4 + len).toString("ascii");
          return cipher !== "none";
        }
      }
    } catch {}
  }
  return false;
}

/**
 * Validate and save a pasted raw OpenSSH/PEM private key under `~/.ssh/rudex/` with restricted permissions.
 * Normalizes line endings, trailing newline, and accidentally flattened single-line base64 bodies.
 * NEVER echoes raw private key bytes in return payloads or error messages.
 */
function saveImportedPrivateKey(rawKeyText, opts = {}) {
  const fsMod = opts.fs || fs;
  const plat = opts.platform || process.platform;
  const homeDir = opts.homeDir || os.homedir();
  let text = typeof rawKeyText === "string" ? rawKeyText.replace(/^\uFEFF/, "").trim() : "";
  if (!text) {
    return { ok: false, error: "INVALID_PRIVATE_KEY", message: "Private key text is empty." };
  }
  if (Buffer.byteLength(text, "utf8") > MAX_IMPORTED_KEY_BYTES) {
    return { ok: false, error: "KEY_TOO_LARGE", message: "Private key exceeds 64 KiB limit." };
  }
  if (/^(?:ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp\d+|sk-ssh-ed25519|sk-ecdsa-sha2)\s+/i.test(text) || /-----BEGIN [A-Z0-9 ]*PUBLIC KEY-----/.test(text)) {
    return { ok: false, error: "PUBLIC_KEY_NOT_PRIVATE", message: "You pasted a public key. Paste the private key block (-----BEGIN OPENSSH PRIVATE KEY-----)." };
  }
  if (/^PuTTY-User-Key-File-/i.test(text)) {
    return { ok: false, error: "PPK_FORMAT_UNSUPPORTED", message: "PuTTY .ppk keys are not supported directly by OpenSSH. Export the key in OpenSSH format using PuTTYgen." };
  }

  text = text.replace(/\r\n?/g, "\n");
  const m = /^-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----\s*([\s\S]{32,}?)\s*-----END \1-----$/.exec(text);
  if (!m) {
    return { ok: false, error: "INVALID_PRIVATE_KEY", message: "Expected a PEM or OpenSSH private key block (-----BEGIN ... PRIVATE KEY----- ... -----END ... PRIVATE KEY-----)." };
  }
  const keyType = m[1].trim();
  let body = m[2].trim();
  if (body.includes("-----BEGIN ") || body.includes("-----END ")) {
    return { ok: false, error: "INVALID_PRIVATE_KEY", message: "Paste only a single private key block." };
  }
  // Re-wrap base64 body at 70 chars when clipboard copy collapsed newlines into spaces (preserve legacy PEM headers containing ':')
  if (!body.includes(":")) {
    const compact = body.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact) || compact.length < 32 || compact.length % 4 === 1) {
      return { ok: false, error: "INVALID_PRIVATE_KEY", message: "Private key body contains invalid base64 characters." };
    }
    body = compact.replace(/.{1,70}/g, "$&\n").trimEnd();
  }
  const normalizedPem = `-----BEGIN ${keyType}-----\n${body}\n-----END ${keyType}-----\n`;
  let encrypted = detectEncryptedPrivateKey(normalizedPem);

  const sshDir = path.join(homeDir, ".ssh");
  const keysDir = opts.keysDir ? path.resolve(opts.keysDir) : path.join(sshDir, "rudex");
  const slug = slugifyHostId(opts.hostHint || "imported", 1).slice(0, 20);
  const fileName = `key-${slug}-${crypto.randomBytes(4).toString("hex")}`;
  const privateKeyPath = path.join(keysDir, fileName);
  const identityFile = opts.keysDir ? privateKeyPath : `~/.ssh/rudex/${fileName}`;

  try {
    if (!opts.keysDir) ensurePrivateDir(sshDir, fsMod, plat);
    ensurePrivateDir(keysDir, fsMod, plat);
    fsMod.writeFileSync(privateKeyPath, normalizedPem, { encoding: "utf8", mode: 0o600, flag: "wx" });
  } catch (err) {
    return { ok: false, error: "KEY_WRITE_FAILED", message: redactSecrets(err && err.message ? err.message : "Failed to write private key file") };
  }
  const aclRes = tightenKeyFilePermissions(privateKeyPath, opts);
  if (!aclRes || !aclRes.ok) {
    try { if (fsMod.existsSync(privateKeyPath)) fsMod.unlinkSync(privateKeyPath); } catch {}
    return {
      ok: false,
      error: "KEY_ACL_FAILED",
      message: redactSecrets(`Failed to restrict private key file permissions: ${(aclRes && aclRes.error) || "ACL_FAILED"}`),
    };
  }

  let publicKey = "";
  let fingerprint = "";
  if (!encrypted && !opts.skipVerify && (!opts.fs || opts.fs === fs)) {
    const keygenBin = detectSshKeygenBinary(opts);
    const spawnSyncFn = opts.spawnSyncFn || cp.spawnSync;
    try {
      const r = spawnSyncFn(keygenBin, ["-y", "-P", "", "-f", privateKeyPath], {
        encoding: "utf8",
        timeout: 6000,
        windowsHide: true,
        shell: false,
      });
      if (!r.error && r.status === 0) {
        const pubNorm = normalizeAuthorizedPublicKey(r.stdout);
        if (pubNorm) {
          publicKey = pubNorm.core;
          fingerprint = computePublicKeyFingerprint(pubNorm.core);
        }
      } else if (!r.error && r.status !== 0) {
        const errOut = String(r.stderr || r.stdout || "");
        if (/incorrect passphrase|passphrase/i.test(errOut)) {
          encrypted = true;
        } else if (/invalid format|error in libcrypto|not a private key|load key/i.test(errOut)) {
          try { fsMod.unlinkSync(privateKeyPath); } catch {}
          return { ok: false, error: "INVALID_PRIVATE_KEY", message: "OpenSSH rejected the private key format. Verify that the full key was copied intact." };
        }
      }
    } catch {}
  }

  return {
    ok: true,
    privateKeyPath,
    identityFile,
    keyType,
    publicKey,
    fingerprint,
    encrypted,
    warning: encrypted
      ? "This private key is passphrase-protected. Load it into ssh-agent (`ssh-add`) so BatchMode connections work without interactive prompts."
      : undefined,
  };
}

function buildAuthorizedKeysInstallSnippet(publicKeyLine) {
  const pub = normalizeAuthorizedPublicKey(publicKeyLine);
  if (!pub) return "";
  return [
    "umask 077",
    'd="$HOME/.ssh"',
    'ak="$d/authorized_keys"',
    `k=${shellSingleQuote(pub.line)}`,
    `kt=${shellSingleQuote(pub.type)}`,
    `kb=${shellSingleQuote(pub.blob)}`,
    'mkdir -p "$d" && chmod 700 "$d" && touch "$ak" && chmod 600 "$ak" || exit 11',
    'if ! awk -v kt="$kt" -v kb="$kb" \'$1 == kt && $2 == kb { found = 1; exit } END { exit(found ? 0 : 1) }\' "$ak" 2>/dev/null; then [ -s "$ak" ] && [ "$(tail -c 1 "$ak" 2>/dev/null | wc -l | tr -d " ")" = "0" ] && printf "\\n" >> "$ak"; printf "%s\\n" "$k" >> "$ak" || exit 12; fi',
    'command -v restorecon >/dev/null 2>&1 && restorecon -RF "$d" 2>/dev/null || true',
  ].join("; ");
}

/**
 * Mode (b) step 1: ensure Rudex's local dedicated Ed25519 keypair exists and build a copyable
 * single-line POSIX command that authorizes ONLY the public key on the VPS and outputs `RDXVPS1:<b64url>`.
 */
function buildSshPairingCommand(opts = {}) {
  const kp = ensureRudexSshKeypair(opts);
  if (!kp.ok) return kp;
  const nonceRaw = cleanSingleLine(opts.nonce || "", 32).replace(/[^A-Za-z0-9_-]/g, "");
  const nonce = nonceRaw || crypto.randomBytes(4).toString("hex");
  const installPart = buildAuthorizedKeysInstallSnippet(kp.publicKey);
  if (!installPart) {
    return { ok: false, error: "KEYGEN_INVALID_PUB", message: "Public key could not be formatted for authorized_keys." };
  }
  const inner = [
    installPart,
    'cl() { printf "%s" "$1" | tr -cd "A-Za-z0-9._:/+ ()-"; }',
    'u=$(cl "$(id -un 2>/dev/null || whoami 2>/dev/null)")',
    'n=$(cl "$(hostname -f 2>/dev/null || hostname 2>/dev/null || uname -n 2>/dev/null)")',
    'p=""',
    '[ -n "${SSH_CONNECTION:-}" ] && p=$(set -- $SSH_CONNECTION; printf "%s" "$4")',
    'case "$p" in ""|*[!0-9]*) p=$(sshd -T 2>/dev/null | awk \'$1=="port"{print $2;exit}\') ;; esac',
    'case "$p" in ""|*[!0-9]*) p=$(grep -hiE "^[[:space:]]*Port[[:space:]]+[0-9]+" /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null | awk \'NR==1{print $2}\') ;; esac',
    'case "$p" in ""|*[!0-9]*) p=$(ss -tlnp 2>/dev/null | awk \'/sshd/{sub(/.*:/,"",$4);if($4~/^[0-9]+$/){print $4;exit}}\') ;; esac',
    'case "$p" in ""|*[!0-9]*) p=22 ;; esac',
    'h=""',
    'for u2 in https://api.ipify.org https://ifconfig.me/ip https://icanhazip.com; do if command -v curl >/dev/null 2>&1; then h=$(curl -4fsS --max-time 2 "$u2" 2>/dev/null | tr -d " \\t\\r\\n"); elif command -v wget >/dev/null 2>&1; then h=$(wget -qO- -T 2 "$u2" 2>/dev/null | tr -d " \\t\\r\\n"); else break; fi; case "$h" in *[!0-9a-fA-F.:]*|"") h="" ;; *) break ;; esac; done',
    '[ -z "$h" ] && [ -n "${SSH_CONNECTION:-}" ] && h=$(set -- $SSH_CONNECTION; printf "%s" "$3")',
    '[ -z "$h" ] && h=$(ip -4 route get 1.1.1.1 2>/dev/null | awk \'{for(i=1;i<=NF;i++)if($i=="src"){print $(i+1);exit}}\')',
    '[ -z "$h" ] && h=$(hostname -I 2>/dev/null | awk \'{print $1}\')',
    'h=$(cl "$h")',
    'o=$(cl "$(. /etc/os-release 2>/dev/null && printf "%s" "${PRETTY_NAME:-$NAME}" || uname -sr 2>/dev/null)")',
    'hk=""',
    'for f in /etc/ssh/ssh_host_ed25519_key.pub /etc/ssh/ssh_host_ecdsa_key.pub /etc/ssh/ssh_host_rsa_key.pub; do if [ -r "$f" ]; then hk=$(cl "$(awk \'{print $1" "$2;exit}\' "$f")"); [ -n "$hk" ] && break; fi; done',
    `j=$(printf '{"v":1,"u":"%s","h":"%s","p":%s,"n":"%s","o":"%s","hk":"%s","c":"%s"}' "$u" "$h" "$p" "$n" "$o" "$hk" "${nonce}")`,
    't=$(printf "%s" "$j" | (if command -v base64 >/dev/null 2>&1; then base64; elif command -v openssl >/dev/null 2>&1; then openssl base64 -A; else exit 13; fi) | tr -d "\\r\\n=" | tr "+/" "-_")',
    '[ -n "$t" ] || { printf "rudex-ssh: base64/openssl not found\\n" >&2; exit 13; }',
    `printf "\\n${PAIRING_TOKEN_PREFIX}%s\\n" "$t"`,
  ].join("; ");

  return {
    ok: true,
    prefix: PAIRING_TOKEN_PREFIX,
    nonce,
    command: `sh -c ${shellSingleQuote(inner)}`,
    identityFile: kp.identityFile,
    publicKeyPath: kp.publicKeyPath,
    publicKey: kp.publicKey,
    keyFingerprint: kp.fingerprint,
    keyCreated: kp.created,
  };
}

function extractPairingPayloadCandidates(rawText) {
  const cleaned = String(rawText || "")
    // Strip ANSI CSI and OSC escape sequences and zero-width characters
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\r\n?/g, "\n");
  const positions = [];
  let pos = 0;
  while (pos < cleaned.length) {
    const idx = cleaned.indexOf(PAIRING_TOKEN_PREFIX, pos);
    if (idx < 0) break;
    positions.push(idx);
    pos = idx + PAIRING_TOKEN_PREFIX.length;
  }
  const candidates = [];
  for (let i = positions.length - 1; i >= 0; i -= 1) {
    const slice = cleaned.slice(positions[i] + PAIRING_TOKEN_PREFIX.length, positions[i] + PAIRING_TOKEN_PREFIX.length + MAX_PAIRING_TOKEN_CHARS + 512);
    const lines = slice.split("\n");
    const firstRaw = (lines[0] || "").trim().replace(/^["'`<]+/, "");
    // Extract first line base64url segment (tolerating stray single spaces from soft wraps before EOL punctuation)
    const firstTrimPunct = firstRaw.replace(/["'`>.,;)]+$/, "").replace(/[ \t]+/g, "");
    let buf = "";
    if (/^[A-Za-z0-9+/_=-]+$/.test(firstTrimPunct)) {
      buf = firstTrimPunct;
    } else {
      const leadM = /^([A-Za-z0-9+/_=-]{8,})/.exec(firstRaw);
      if (leadM) buf = leadM[1];
    }
    if (!buf) continue;
    // Only append continuation lines when the first line contained pure token chars
    if (/^[A-Za-z0-9+/_=-]+$/.test(firstTrimPunct)) {
      for (let li = 1; li < lines.length && buf.length <= MAX_PAIRING_TOKEN_CHARS; li += 1) {
        const lineClean = lines[li].trim().replace(/^\\/, "").replace(/["'`>.,;)]+$/, "").replace(/[ \t]+/g, "");
        if (!lineClean) break;
        if (!/^[A-Za-z0-9+/_=-]+$/.test(lineClean)) break;
        // Stop before repeated marker or obvious prompt words containing non-base64 chars (already filtered above)
        buf += lineClean;
      }
    }
    if (buf.length >= 8 && buf.length <= MAX_PAIRING_TOKEN_CHARS) {
      candidates.push(buf);
    }
  }
  return candidates;
}

/**
 * Mode (b) step 2: parse and strictly validate a pasted `RDXVPS1:<base64url-json>` token,
 * tolerating ANSI escapes, line wraps, and surrounding copied terminal lines.
 */
function parseSshPairingToken(rawText, opts = {}) {
  const raw = String(rawText || "");
  if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(raw)) {
    return { ok: false, error: "WRONG_INPUT_PRIVATE_KEY", message: "That looks like a private key. Switch to the SSH Key tab or paste the RDXVPS1:... code printed on your VPS." };
  }
  const candidates = extractPairingPayloadCandidates(raw);
  if (candidates.length === 0) {
    return { ok: false, error: "TOKEN_NOT_FOUND", message: `No ${PAIRING_TOKEN_PREFIX} pairing token found. Run the generated command on your VPS and paste its output.` };
  }

  let lastDecodeErr = null;
  let obj = null;
  for (const cand of candidates) {
    const std = cand.replace(/-/g, "+").replace(/_/g, "/");
    if (std.length % 4 === 1) { lastDecodeErr = "Invalid base64url length."; continue; }
    const padded = std.length % 4 === 0 ? std : std + "=".repeat(4 - (std.length % 4));
    try {
      const jsonStr = Buffer.from(padded, "base64").toString("utf8");
      const parsed = JSON.parse(jsonStr);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        obj = parsed;
        break;
      }
      lastDecodeErr = "Pairing token payload must be a JSON object.";
    } catch {
      lastDecodeErr = "Pairing token is incomplete or corrupted (check that the entire RDXVPS1:... output was copied).";
    }
  }

  if (!obj) {
    return { ok: false, error: "TOKEN_DECODE_FAILED", message: lastDecodeErr || "Failed to decode pairing token." };
  }
  if (obj.v !== 1) {
    return { ok: false, error: "UNSUPPORTED_TOKEN_VERSION", message: `Unsupported pairing token version: ${String(obj.v)}.` };
  }

  const user = obj.u == null ? "" : String(obj.u).trim();
  if (user && (user.length > 64 || !isSafeSshToken(user))) {
    return { ok: false, error: "INVALID_TOKEN_FIELD", message: "Pairing token contains an unsafe username." };
  }
  const sshHostRaw = obj.h == null ? "" : String(obj.h).trim().replace(/^\[|\]$/g, "");
  if (sshHostRaw && (sshHostRaw.length > 255 || !isSafeSshToken(sshHostRaw))) {
    return { ok: false, error: "INVALID_TOKEN_FIELD", message: "Pairing token contains an unsafe host/IP." };
  }
  let port = 22;
  if (obj.p !== undefined && obj.p !== null && obj.p !== "" && obj.p !== 0) {
    const pNum = Number(obj.p);
    if (!Number.isInteger(pNum) || pNum < 1 || pNum > 65535) {
      return { ok: false, error: "INVALID_TOKEN_FIELD", message: "Pairing token contains an invalid SSH port." };
    }
    port = pNum;
  }
  const hostname = cleanSingleLine(obj.n == null ? "" : String(obj.n), 128);
  const osSummary = cleanSingleLine(obj.o == null ? "" : String(obj.o), 128);
  const nonce = cleanSingleLine(obj.c == null ? "" : String(obj.c), 64);
  if (nonce && !/^[A-Za-z0-9_-]{1,64}$/.test(nonce)) {
    return { ok: false, error: "INVALID_TOKEN_FIELD", message: "Pairing token contains an invalid session nonce." };
  }
  const expectedNonce = cleanSingleLine(opts.expectedNonce || "", 64);
  if (expectedNonce && nonce !== expectedNonce) {
    return { ok: false, error: "PAIRING_NONCE_MISMATCH", message: "Pairing token does not match the current generated command. Re-run the command above or clear the stale paste." };
  }

  let hostKey = "";
  let hostKeyFingerprint = "";
  if (obj.hk != null && String(obj.hk).trim()) {
    const hkNorm = normalizeAuthorizedPublicKey(String(obj.hk));
    if (!hkNorm) {
      return { ok: false, error: "INVALID_TOKEN_FIELD", message: "Pairing token contains a malformed SSH host key." };
    }
    hostKey = hkNorm.core;
    hostKeyFingerprint = computePublicKeyFingerprint(hkNorm.core);
  }
  if (obj.fp != null && String(obj.fp).trim()) {
    const fpRaw = String(obj.fp).trim().replace(/=+$/, "");
    if (!/^SHA256:[A-Za-z0-9+/]{42,44}$/.test(fpRaw)) {
      return { ok: false, error: "INVALID_TOKEN_FIELD", message: "Pairing token contains a malformed host key fingerprint." };
    }
    if (hostKeyFingerprint && hostKeyFingerprint !== fpRaw) {
      return { ok: false, error: "HOST_KEY_FINGERPRINT_MISMATCH", message: "Pairing token host key does not match its declared fingerprint." };
    }
    hostKeyFingerprint = fpRaw;
  }

  const labelSeed = hostname || sshHostRaw || "vps";
  const meta = suggestHostMeta(`${hostname} ${sshHostRaw}`);
  return {
    ok: true,
    version: 1,
    user,
    sshHost: sshHostRaw,
    port,
    hostname,
    os: osSummary,
    hostKey,
    hostKeyFingerprint,
    nonce,
    needsHost: !sshHostRaw,
    suggestedId: slugifyHostId(labelSeed, 1),
    suggestedLabel: cleanSingleLine(labelSeed, 60),
    suggestedBadge: meta.badge,
    suggestedAliases: meta.aliases,
  };
}

/**
 * Idempotently record a verified SSH host public key into `~/.ssh/known_hosts`.
 * Refuses to overwrite a conflicting existing key unless `opts.replaceMismatch === true`.
 */
function recordKnownHostEntry(host, port, hostKeyLine, opts = {}) {
  const fsMod = opts.fs || fs;
  const plat = opts.platform || process.platform;
  const homeDir = opts.homeDir || os.homedir();
  const bareHost = cleanSingleLine(host || "", 255).replace(/^\[|\]$/g, "");
  if (!bareHost || !isSafeSshToken(bareHost) || /[,*?!/\s@]/.test(bareHost)) {
    return { ok: false, error: "INVALID_HOST", message: "Invalid hostname for known_hosts entry." };
  }
  const pNum = port ? Number(port) : 22;
  if (!Number.isInteger(pNum) || pNum < 1 || pNum > 65535) {
    return { ok: false, error: "INVALID_PORT", message: "Invalid port for known_hosts entry." };
  }
  const hk = normalizeAuthorizedPublicKey(hostKeyLine);
  if (!hk) {
    return { ok: false, error: "INVALID_HOST_KEY", message: "Malformed SSH host public key." };
  }
  const hostPattern = pNum !== 22 ? `[${bareHost}]:${pNum}` : bareHost;
  const fingerprint = computePublicKeyFingerprint(hk.core);
  const sshDir = path.join(homeDir, ".ssh");
  const knownHostsPath = opts.knownHostsPath ? path.resolve(opts.knownHostsPath) : path.join(sshDir, "known_hosts");

  try {
    if (hasSymlinkPathOrParent(knownHostsPath, fsMod)) {
      return { ok: false, error: "SYMLINK_NOT_ALLOWED", message: `Refusing to write symlinked known_hosts path: ${knownHostsPath}` };
    }
    ensurePrivateDir(path.dirname(knownHostsPath), fsMod, plat);
    if (hasSymlinkPathOrParent(knownHostsPath, fsMod)) {
      return { ok: false, error: "SYMLINK_NOT_ALLOWED", message: `Refusing to write symlinked known_hosts path: ${knownHostsPath}` };
    }
    const existingRaw = fsMod.existsSync(knownHostsPath) ? fsMod.readFileSync(knownHostsPath, "utf8") : "";
    const lines = existingRaw ? existingRaw.replace(/\r\n?/g, "\n").split("\n") : [];
    if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();

    let status = "added";
    const nextLines = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("@")) {
        nextLines.push(line);
        continue;
      }
      const parts = trimmed.split(/\s+/);
      if (parts.length < 3) {
        nextLines.push(line);
        continue;
      }
      const hostList = parts[0].split(",");
      if (!hostList.includes(hostPattern) || parts[1] !== hk.type) {
        nextLines.push(line);
        continue;
      }
      if (parts[2] === hk.blob) {
        return { ok: true, status: "already_present", hostPattern, fingerprint, knownHostsPath };
      }
      if (!opts.replaceMismatch) {
        return {
          ok: false,
          error: "HOST_KEY_CONFLICT",
          hostPattern,
          existingFingerprint: computePublicKeyFingerprint(`${parts[1]} ${parts[2]}`),
          newFingerprint: fingerprint,
          knownHostsPath,
          message: `Existing known_hosts entry for ${hostPattern} (${hk.type}) has a different fingerprint.`,
        };
      }
      if (hostList.length > 1) {
        const remaining = hostList.filter((h) => h !== hostPattern).join(",");
        nextLines.push(`${remaining} ${parts.slice(1).join(" ")}`);
      }
      status = "replaced";
    }

    nextLines.push(`${hostPattern} ${hk.core}`);
    const tmpPath = `${knownHostsPath}.rudex.tmp.${process.pid}.${crypto.randomBytes(4).toString("hex")}`;
    let renamed = false;
    try {
      fsMod.writeFileSync(tmpPath, `${nextLines.join("\n")}\n`, { encoding: "utf8", mode: 0o600, flag: "wx" });
      renameSyncWithRetry(fsMod, tmpPath, knownHostsPath, () => {
        if (hasSymlinkPathOrParent(knownHostsPath, fsMod)) {
          const sErr = new Error("SYMLINK_NOT_ALLOWED");
          sErr.code = "SYMLINK_NOT_ALLOWED";
          throw sErr;
        }
      });
      renamed = true;
    } finally {
      if (!renamed) {
        try { if (fsMod.existsSync(tmpPath)) fsMod.unlinkSync(tmpPath); } catch {}
      }
    }
    if (plat !== "win32") {
      try { fsMod.chmodSync(knownHostsPath, 0o600); } catch {}
    }
    return { ok: true, status, hostPattern, fingerprint, knownHostsPath };
  } catch (err) {
    if (err && err.code === "SYMLINK_NOT_ALLOWED") {
      return { ok: false, error: "SYMLINK_NOT_ALLOWED", message: `Refusing to write symlinked known_hosts path: ${knownHostsPath}` };
    }
    return { ok: false, error: "KNOWN_HOSTS_WRITE_FAILED", message: redactSecrets(err && err.message ? err.message : "Failed to update known_hosts") };
  }
}

/**
 * Create a short-lived cross-platform `SSH_ASKPASS` script directory.
 * The secret stays strictly in the spawned child's `RUDEX_SSH_ASKPASS_SECRET` env var (never written to disk or argv).
 * Rejects host-key yes/no and passphrase prompts so login passwords are never misdirected.
 */
const WIN_ASKPASS_CS_SRC = [
  "using System;",
  "using System.IO;",
  "using System.Text;",
  "using System.Text.RegularExpressions;",
  "internal static class RudexAskPass {",
  "  private static int Main(string[] args) {",
  "    string p = (args != null && args.Length > 0 && args[0] != null) ? args[0] : \"\";",
  "    if (Regex.IsMatch(p, \"yes/no|fingerprint|authenticity|passphrase\", RegexOptions.IgnoreCase)) return 1;",
  "    string secret = Environment.GetEnvironmentVariable(\"RUDEX_SSH_ASKPASS_SECRET\") ?? \"\";",
  "    byte[] data = new UTF8Encoding(false).GetBytes(secret + \"\\n\");",
  "    using (Stream stdout = Console.OpenStandardOutput()) {",
  "      stdout.Write(data, 0, data.Length);",
  "      stdout.Flush();",
  "    }",
  "    return 0;",
  "  }",
  "}",
  "",
].join("\n");

let _cachedWinAskpassExeBuf = null;

function buildNativeWinAskpassExe(dir, baseEnv, opts) {
  const spawnSyncFn = opts.spawnSyncFn || cp.spawnSync;
  const allowCache = !opts.spawnSyncFn;
  const exePath = path.join(dir, "askpass.exe");
  if (allowCache && _cachedWinAskpassExeBuf) {
    fs.writeFileSync(exePath, _cachedWinAskpassExeBuf, { flag: "wx" });
    return exePath;
  }
  const sysRoot = baseEnv.SystemRoot || process.env.SystemRoot || "C:\\Windows";
  const cscCandidates = [
    path.join(sysRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"),
    path.join(sysRoot, "Microsoft.NET", "Framework", "v4.0.30319", "csc.exe"),
  ];
  const csc = cscCandidates.find((p) => {
    try { return fs.existsSync(p); } catch { return false; }
  });
  if (!csc) return "";
  const csPath = path.join(dir, "askpass.cs");
  try {
    fs.writeFileSync(csPath, WIN_ASKPASS_CS_SRC, { encoding: "utf8", flag: "wx" });
    const r = spawnSyncFn(csc, ["/nologo", "/optimize+", "/langversion:5", "/target:exe", `/out:${exePath}`, csPath], {
      windowsHide: true,
      timeout: 15000,
      shell: false,
    });
    if (r.error || r.status !== 0 || !fs.existsSync(exePath)) {
      try { if (fs.existsSync(exePath)) fs.unlinkSync(exePath); } catch {}
      return "";
    }
    if (allowCache) {
      _cachedWinAskpassExeBuf = fs.readFileSync(exePath);
    }
    return exePath;
  } catch {
    try { if (fs.existsSync(exePath)) fs.unlinkSync(exePath); } catch {}
    return "";
  } finally {
    try { if (fs.existsSync(csPath)) fs.unlinkSync(csPath); } catch {}
  }
}

function createAskpassContext(password, opts = {}) {
  const fsMod = opts.fs || fs;
  const plat = opts.platform || process.platform;
  const baseTmp = opts.tmpDir || os.tmpdir();
  const baseEnv = opts.env || process.env;
  const dir = fsMod.mkdtempSync(path.join(baseTmp, "rxap-"));
  const removeDirSafe = () => {
    try { fsMod.rmSync(dir, { recursive: true, force: true }); } catch {}
  };
  if (plat !== "win32") {
    try { fsMod.chmodSync(dir, 0o700); } catch {}
  } else {
    const aclRes = tightenKeyFilePermissions(dir, Object.assign({}, opts, { isDirectory: true }));
    if (!aclRes || !aclRes.ok) {
      removeDirSafe();
      throw new Error(`Failed to secure Windows askpass directory ACL: ${(aclRes && aclRes.error) || "ACL_FAILED"}`);
    }
  }

  let scriptPath = "";
  try {
    if (plat === "win32") {
      const isRealWinProduction = process.platform === "win32" && fsMod === fs && !opts.spawnSyncFn && !opts.spawnFn;
      if (process.platform === "win32" && fsMod === fs) {
        scriptPath = buildNativeWinAskpassExe(dir, baseEnv, opts);
      }
      if (!scriptPath) {
        if (isRealWinProduction) {
          throw new Error("Failed to compile native Windows SSH askpass helper via csc.exe; refusing batch fallback without prompt verification. Use RDXVPS1: pairing or import an SSH private key instead.");
        }
        // Never interpolate untrusted remote SSH prompt via %~1 / %1 / %* in cmd.exe batch files
        const nodeExec = String(opts.nodeExecPath || process.execPath || "node.exe");
        if (!nodeExec.trim() || /[\r\n\0&|<>^%!"]/.test(nodeExec)) {
          throw new Error("Unsafe character in Node executable path for askpass helper");
        }
        const jsPath = path.join(dir, "askpass.js");
        if (/[\r\n\0&|<>^%!"]/.test(jsPath)) {
          throw new Error("Unsafe character in temporary askpass script path");
        }
        scriptPath = path.join(dir, "askpass.cmd");
        const jsBody = [
          '"use strict";',
          'process.stdout.write(String(process.env.RUDEX_SSH_ASKPASS_SECRET || "") + "\\n");',
          "",
        ].join("\n");
        const cmdBody = [
          "@echo off",
          "setlocal DisableDelayedExpansion",
          'set "ELECTRON_RUN_AS_NODE=1"',
          'set "ELECTRON_NO_ASAR=1"',
          `"${nodeExec}" "${jsPath}"`,
          "",
        ].join("\r\n");
        fsMod.writeFileSync(jsPath, jsBody, { encoding: "utf8", flag: "wx" });
        fsMod.writeFileSync(scriptPath, cmdBody, { encoding: "utf8", flag: "wx" });
      }
    } else {
      scriptPath = path.join(dir, "askpass.sh");
      const shBody = [
        "#!/bin/sh",
        'case "${1:-}" in',
        "  *[Yy][Ee][Ss]/[Nn][Oo]*|*[Ff]ingerprint*|*[Aa]uthenticity*|*[Pp]assphrase*) exit 1 ;;",
        "esac",
        'printf "%s\\n" "$RUDEX_SSH_ASKPASS_SECRET"',
        "",
      ].join("\n");
      fsMod.writeFileSync(scriptPath, shBody, { encoding: "utf8", mode: 0o700 });
      try { fsMod.chmodSync(scriptPath, 0o700); } catch {}
    }
  } catch (err) {
    removeDirSafe();
    throw err;
  }

  const env = Object.assign({}, baseEnv, {
    SSH_ASKPASS: scriptPath,
    SSH_ASKPASS_REQUIRE: "force",
    DISPLAY: baseEnv.DISPLAY || "rudex:0",
    RUDEX_SSH_ASKPASS_SECRET: String(password == null ? "" : password),
  });
  delete env.SSH_AUTH_SOCK;

  const cleanup = () => {
    try { delete env.RUDEX_SSH_ASKPASS_SECRET; } catch {}
    try { fsMod.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 }); } catch {}
  };
  return { dir, scriptPath, env, cleanup };
}

function classifyPasswordAuthFailure(stderr, exitCode, opts = {}) {
  const s = scrubSecretLiteral(stderr, opts.password);
  if (/host key verification failed|remote host identification has changed/i.test(s)) {
    return { code: "HOST_KEY_FAILED", message: "Host key verification failed. Check ~/.ssh/known_hosts or switch StrictHostKeyChecking to accept-new." };
  }
  if (/could not resolve hostname|name or service not known|nodename nor servname|getaddrinfo/i.test(s)) {
    return { code: "DNS_FAILED", message: "Could not resolve hostname." };
  }
  if (/connection refused/i.test(s)) {
    return { code: "CONNECTION_REFUSED", message: "SSH port refused connection." };
  }
  if (/timed out|operation timed out|network is unreachable|no route to host/i.test(s)) {
    return { code: "CONNECTION_TIMEOUT", message: "Server unreachable or connection timed out." };
  }
  if (/can't open \/dev\/tty|no controlling tty|ssh_askpass: exec/i.test(s)) {
    return { code: "ASKPASS_UNSUPPORTED", message: "System OpenSSH could not invoke non-interactive password helper. Use the Guided SSH Pairing (RDXVPS1) tab instead." };
  }
  if (/permission denied|authentication failed|too many authentication failures|no more authentication methods/i.test(s)) {
    if (opts.platform === "win32" && opts.supportsAskpassForce === false) {
      return { code: "ASKPASS_UNSUPPORTED", message: "Windows OpenSSH < 8.4 does not support SSH_ASKPASS_REQUIRE=force. Update OpenSSH or use the Guided SSH Pairing (RDXVPS1) tab." };
    }
    return { code: "PASSWORD_AUTH_FAILED", message: "Authentication failed: check username/password, or verify PasswordAuthentication is enabled on the server (otherwise use Guided SSH Pairing)." };
  }
  return { code: "SSH_AUTH_ERROR", message: s.trim() || `SSH exited with code ${exitCode}` };
}

function mergeEndpointFromPayload(payload) {
  const p = payload && typeof payload === "object" ? payload : {};
  let parsedConn = null;
  const connRaw = typeof p.connectionString === "string" && p.connectionString.trim()
    ? p.connectionString.trim()
    : (typeof p.sshHost === "string" && /\s|^ssh:\/\//i.test(p.sshHost.trim()) ? p.sshHost.trim() : "");
  if (connRaw) {
    parsedConn = parseSshConnectionString(connRaw);
    if (!parsedConn.ok) return parsedConn;
  }
  let hostRaw = cleanSingleLine(p.sshHost !== undefined && !(/\s|^ssh:\/\//i.test(String(p.sshHost))) ? p.sshHost : (p.host || ""), 255);
  let inlineUser = "";
  let inlinePort = 0;
  if (hostRaw) {
    const sp = splitHostAndOptionalPort(hostRaw);
    if (sp) {
      hostRaw = sp.host;
      inlineUser = sp.user;
      inlinePort = sp.port;
    }
  }
  const sshHost = hostRaw || (parsedConn ? parsedConn.sshHost : "");
  const user = cleanSingleLine(p.user || "", 64) || inlineUser || (parsedConn ? parsedConn.user : "");
  const explicitPort = p.port !== undefined && p.port !== null && String(p.port).trim() !== "" ? Number(p.port) : 0;
  const port = explicitPort || inlinePort || (parsedConn ? parsedConn.port : 0);
  const identityFile = cleanSingleLine(p.identityFile || "", 512) || (parsedConn ? parsedConn.identityFile : "");
  const proxyJump = cleanSingleLine(p.proxyJump || "", 255) || (parsedConn ? parsedConn.proxyJump : "");
  if (!sshHost || !isSafeSshToken(sshHost)) {
    return { ok: false, error: "HOST_REQUIRED", message: "Enter a valid server IP address or hostname." };
  }
  if (user && !isSafeSshToken(user)) {
    return { ok: false, error: "INVALID_USER", message: "Username contains disallowed characters." };
  }
  if (port !== 0 && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    return { ok: false, error: "INVALID_PORT", message: "Port must be an integer between 1 and 65535." };
  }
  if (proxyJump && !isSafeSshToken(proxyJump, { allowComma: true })) {
    return { ok: false, error: "INVALID_PROXY_JUMP", message: "ProxyJump contains disallowed characters." };
  }
  if (identityFile && !isSafeIdentityPath(identityFile)) {
    return { ok: false, error: "INVALID_IDENTITY_FILE", message: "IdentityFile path is invalid." };
  }
  return { ok: true, sshHost, user, port, identityFile, proxyJump };
}

function buildSanitizedCandidateHost(p, endpoint, fallbackMeta = {}) {
  const sshHost = endpoint.sshHost;
  const meta = suggestHostMeta(`${p.id || ""} ${p.label || ""} ${fallbackMeta.hostname || ""} ${sshHost}`);
  const idSeed = cleanSingleLine(p.id || "", 40) || fallbackMeta.suggestedId || slugifyHostId(fallbackMeta.hostname || sshHost, 1);
  const labelSeed = cleanSingleLine(p.label || "", 60) || fallbackMeta.suggestedLabel || sshHost;
  const badgeSeed = cleanSingleLine(p.badge || "", 6) || fallbackMeta.suggestedBadge || meta.badge;
  const aliasesSeed = p.aliases !== undefined && p.aliases !== "" ? p.aliases : (fallbackMeta.suggestedAliases || meta.aliases);
  return sanitizeSshHost({
    id: idSeed,
    label: labelSeed,
    badge: badgeSeed,
    sshHost,
    hostName: "",
    user: endpoint.user || "",
    port: endpoint.port || 0,
    identityFile: endpoint.identityFile || "",
    proxyJump: endpoint.proxyJump || "",
    aliases: aliasesSeed,
    defaultCwd: p.defaultCwd || "",
    role: p.role || "",
    attached: p.attached !== false,
    readOnly: p.readOnly === true,
  }, 1);
}

async function probeCandidateHost(host, strictMode, timeoutMs, opts = {}) {
  const probeCfg = sanitizeSshFleetConfig({
    enabled: true,
    persistentPool: false,
    strictHostKeyChecking: strictMode === "yes" ? "yes" : "accept-new",
    connectTimeoutSec: clampInt(Math.ceil(timeoutMs / 1000) - 2, 2, 30, DEFAULT_CONNECT_TIMEOUT_SEC),
    commandTimeoutMs: timeoutMs,
    hosts: [host],
  });
  const eng = createSshEngine({
    staticConfig: probeCfg,
    allowWhenDisabled: true,
    disableControlMaster: true,
    disableAutoWarmup: true,
    fs: opts.fs,
    spawnFn: opts.spawnFn,
    sshBin: opts.sshBin,
    platform: opts.platform,
    homeDir: opts.homeDir,
    env: opts.env,
    killFn: opts.killFn,
  });
  try {
    return await eng.probeSingleHost(probeCfg.hosts[0], probeCfg, timeoutMs);
  } finally {
    eng.destroy();
  }
}

/**
 * Mode (a): Login + Password onboarding using native OpenSSH `SSH_ASKPASS` (zero `sshpass` dependency).
 * Defaults to `installKey: true`, which installs Rudex's dedicated local Ed25519 public key once and verifies
 * passwordless `BatchMode=yes` authentication. Plaintext passwords are NEVER written to disk or returned.
 */
async function bootstrapSshKeyWithPassword(payload, opts = {}) {
  const p = payload && typeof payload === "object" ? payload : {};
  const password = typeof p.password === "string" ? p.password : "";
  if (!password) {
    return { ok: false, error: "PASSWORD_REQUIRED", message: "Password is required." };
  }
  const ep = mergeEndpointFromPayload(p);
  if (!ep.ok) return ep;
  ep.user = ep.user || "root";

  const plat = opts.platform || process.platform;
  const sshBin = detectSshBinary(opts);
  const spawnFn = opts.spawnFn || cp.spawn;
  const installKey = p.installKey !== false;
  const verifyKeyAuth = p.verifyKeyAuth !== false;
  const strictMode = String(p.strictHostKeyChecking || "accept-new").trim().toLowerCase() === "yes" ? "yes" : "accept-new";
  const timeoutMs = clampInt(p.timeoutMs, 3000, 45000, 15000);
  const connectSec = clampInt(Math.ceil(timeoutMs / 1000) - 2, 3, 30, 10);

  let supportsAskpassForce = true;
  if (plat === "win32" && typeof opts.supportsAskpassForce === "boolean") {
    supportsAskpassForce = opts.supportsAskpassForce;
  } else if (plat === "win32" && spawnFn === cp.spawn) {
    const info = getSshClientInfo(opts);
    if (!info.ok) {
      return { ok: false, error: "SSH_NOT_FOUND", message: info.error || "OpenSSH client not found." };
    }
    supportsAskpassForce = info.supportsAskpassForce;
    if (!supportsAskpassForce) {
      return {
        ok: false,
        error: "ASKPASS_UNSUPPORTED",
        message: "Windows OpenSSH < 8.4 does not support SSH_ASKPASS_REQUIRE=force. Update OpenSSH or use the Guided SSH Pairing (RDXVPS1) tab.",
      };
    }
  }

  let keypair = null;
  if (installKey) {
    keypair = ensureRudexSshKeypair(Object.assign({}, opts, { keyName: p.keyName || opts.keyName }));
    if (!keypair.ok) return keypair;
  }

  const infoLines = 'printf "__RX_BOOT_OK__\\nOS=%s\\nHOST=%s\\nUSER=%s\\n" "$(. /etc/os-release 2>/dev/null && printf "%s" "${PRETTY_NAME:-$NAME}" || uname -sr 2>/dev/null || echo unknown)" "$(hostname 2>/dev/null || echo unknown)" "$(id -un 2>/dev/null || whoami 2>/dev/null || echo unknown)"';
  const remoteInner = installKey ? `${buildAuthorizedKeysInstallSnippet(keypair.publicKey)}; ${infoLines}` : infoLines;
  const target = `${ep.user}@${ep.sshHost}`;
  const args = [
    "-T",
    "-o", "BatchMode=no",
    "-o", "PubkeyAuthentication=no",
    "-o", "PreferredAuthentications=password,keyboard-interactive",
    "-o", "PasswordAuthentication=yes",
    "-o", "NumberOfPasswordPrompts=1",
    "-o", `StrictHostKeyChecking=${strictMode}`,
    "-o", `ConnectTimeout=${connectSec}`,
    "-o", "ClearAllForwardings=yes",
    "-o", "GSSAPIAuthentication=no",
    "-o", "ControlMaster=no",
    "-o", "ControlPath=none",
    "-o", "LogLevel=ERROR",
  ];
  if (ep.port) args.push("-p", String(ep.port));
  if (ep.proxyJump) args.push("-J", ep.proxyJump);
  args.push("--", target, buildOneShotShCommand(remoteInner));

  const askpass = createAskpassContext(password, opts);
  const t0 = Date.now();
  let childClosedPromise = null;
  let runRes;
  try {
    runRes = await new Promise((resolve, reject) => {
      const proc = spawnFn(sshBin, args, {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        shell: false,
        detached: plat !== "win32",
        env: askpass.env,
      });
      let resolveClosed;
      childClosedPromise = new Promise((r) => { resolveClosed = r; });
      let stdout = "";
      let stderr = "";
      let settled = false;
      const done = (err, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve(val);
      };
      const timer = setTimeout(() => {
        const te = new Error(`SSH password connection timed out after ${timeoutMs}ms`);
        te.code = "CONNECTION_TIMEOUT";
        killSpawnedTree(proc, { platform: plat, isRealSpawn: spawnFn === cp.spawn, killFn: opts.killFn, escalateSigkill: true });
        done(te);
      }, timeoutMs);
      proc.stdout.on("data", (c) => { if (stdout.length < 32768) stdout += c.toString("utf8"); });
      proc.stderr.on("data", (c) => { if (stderr.length < 32768) stderr += c.toString("utf8"); });
      proc.on("error", (err) => { resolveClosed(); done(err); });
      proc.on("close", (code) => { resolveClosed(); done(null, { exitCode: code == null ? -1 : code, stdout, stderr }); });
    });
  } catch (err) {
    return {
      ok: false,
      mode: installKey ? "key-bootstrap" : "password-verify",
      keyInstalled: false,
      error: (err && err.code) || "SSH_AUTH_ERROR",
      message: scrubSecretLiteral(err && err.message ? err.message : "SSH connection failed", password),
    };
  } finally {
    if (childClosedPromise && plat === "win32") {
      let waitTimer;
      await Promise.race([
        childClosedPromise,
        new Promise((r) => {
          waitTimer = setTimeout(r, 1500);
          if (waitTimer && typeof waitTimer.unref === "function") waitTimer.unref();
        }),
      ]);
      if (waitTimer) clearTimeout(waitTimer);
    }
    askpass.cleanup();
  }

  const latencyMs = Date.now() - t0;
  if (runRes.exitCode !== 0 || !runRes.stdout.includes("__RX_BOOT_OK__")) {
    if (installKey && (runRes.exitCode === 11 || runRes.exitCode === 12)) {
      return {
        ok: false,
        mode: "key-bootstrap",
        keyInstalled: false,
        error: "KEY_INSTALL_FAILED",
        message: scrubSecretLiteral(runRes.stderr.trim() || "Logged in with password, but failed to write ~/.ssh/authorized_keys (check permissions/disk space).", password),
      };
    }
    const fail = classifyPasswordAuthFailure(runRes.stderr, runRes.exitCode, { password, platform: plat, supportsAskpassForce });
    return { ok: false, mode: installKey ? "key-bootstrap" : "password-verify", keyInstalled: false, error: fail.code, message: fail.message };
  }

  const kv = {};
  for (const line of runRes.stdout.split(/\r?\n/)) {
    const eq = line.indexOf("=");
    if (eq > 0) kv[line.slice(0, eq)] = line.slice(eq + 1).trim();
  }
  const bootProbe = {
    ok: true,
    latencyMs,
    os: kv.OS || "",
    hostname: kv.HOST || "",
    user: kv.USER || ep.user,
  };
  const finalEndpoint = Object.assign({}, ep, {
    identityFile: installKey ? keypair.identityFile : ep.identityFile,
  });
  const host = buildSanitizedCandidateHost(p, finalEndpoint, {
    hostname: kv.HOST || "",
    suggestedLabel: kv.HOST || ep.sshHost,
  });
  if (!host) {
    return { ok: false, error: "HOST_REQUIRED", message: "Could not build valid SSH host configuration." };
  }

  if (!installKey) {
    return {
      ok: true,
      mode: "password-verify",
      keyInstalled: false,
      identityFile: host.identityFile,
      keyFingerprint: "",
      host,
      probe: Object.assign({ id: host.id, label: host.label, badge: host.badge, sshHost: host.sshHost }, bootProbe),
      warning: "Password verified and discarded (Rudex never saves plaintext passwords). Enable automatic SSH key install for autonomous BatchMode agent access.",
    };
  }

  let verifyProbe = Object.assign({ id: host.id, label: host.label, badge: host.badge, sshHost: host.sshHost }, bootProbe);
  if (verifyKeyAuth) {
    verifyProbe = await probeCandidateHost(host, strictMode, timeoutMs, opts);
    if (!verifyProbe.ok) {
      return {
        ok: false,
        mode: "key-bootstrap",
        keyInstalled: true,
        identityFile: keypair.identityFile,
        keyFingerprint: keypair.fingerprint,
        host,
        probe: verifyProbe,
        error: "PUBKEY_VERIFY_FAILED",
        message: `Public key was appended to ~/.ssh/authorized_keys, but key-based login failed (${scrubSecretLiteral(verifyProbe.error || "auth failed", password)}). Check PubkeyAuthentication and StrictModes permissions on the VPS.`,
      };
    }
  }

  return {
    ok: true,
    mode: "key-bootstrap",
    keyInstalled: true,
    identityFile: keypair.identityFile,
    keyFingerprint: keypair.fingerprint,
    host,
    probe: verifyProbe,
  };
}

/**
 * Mode (b) step 3: parse a pasted `RDXVPS1:...` token, record its verified host key into `~/.ssh/known_hosts`,
 * optionally probe key connectivity, and return a sanitized host entry ready to persist.
 */
async function completeSshPairing(payload, opts = {}) {
  const p = payload && typeof payload === "object" ? payload : {};
  const fsMod = opts.fs || fs;
  const homeDir = opts.homeDir || os.homedir();
  const parsed = parseSshPairingToken(p.token, { expectedNonce: p.expectedNonce });
  if (!parsed.ok) return parsed;

  const sshHostOverride = cleanSingleLine(p.sshHost || p.host || "", 255).replace(/^\[|\]$/g, "");
  const sshHost = sshHostOverride || parsed.sshHost;
  if (!sshHost || !isSafeSshToken(sshHost)) {
    return {
      ok: false,
      error: "HOST_REQUIRED",
      parsed,
      message: "Could not auto-detect server IP from the pairing token. Enter the VPS IP or hostname manually.",
    };
  }
  const user = cleanSingleLine(p.user || "", 64) || parsed.user;
  if (user && !isSafeSshToken(user)) {
    return { ok: false, error: "INVALID_USER", parsed, message: "Username contains disallowed characters." };
  }
  const explicitPort = p.port !== undefined && p.port !== null && String(p.port).trim() !== "" ? Number(p.port) : 0;
  const port = explicitPort || parsed.port || 22;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: false, error: "INVALID_PORT", parsed, message: "Port must be an integer between 1 and 65535." };
  }

  const keyName = sanitizeKeyFileName(p.keyName || opts.keyName);
  const keysDir = opts.keysDir ? path.resolve(opts.keysDir) : path.join(homeDir, ".ssh", "rudex");
  const defaultPrivPath = path.join(keysDir, keyName);
  const identityFile = cleanSingleLine(p.identityFile || "", 512) || (opts.keysDir ? defaultPrivPath : `~/.ssh/rudex/${keyName}`);
  if (!isSafeIdentityPath(identityFile)) {
    return { ok: false, error: "INVALID_IDENTITY_FILE", parsed, message: "IdentityFile path is invalid." };
  }
  const resolvedKey = expandTilde(identityFile, homeDir);
  if (!opts.skipFileCheck && !fsMod.existsSync(resolvedKey)) {
    return {
      ok: false,
      error: "PAIRING_KEY_MISSING",
      parsed,
      message: "Local Rudex pairing private key was not found. Generate a new pairing command and run it on the VPS.",
    };
  }

  let knownHost = null;
  if (parsed.hostKey && p.recordKnownHost !== false) {
    knownHost = recordKnownHostEntry(sshHost, port, parsed.hostKey, {
      homeDir,
      knownHostsPath: opts.knownHostsPath,
      replaceMismatch: p.replaceHostKeyMismatch === true,
      fs: fsMod,
      platform: opts.platform,
    });
    if (!knownHost.ok) {
      return Object.assign({}, knownHost, { parsed });
    }
  }

  const proxyJump = cleanSingleLine(p.proxyJump || "", 255);
  const host = buildSanitizedCandidateHost(p, {
    sshHost,
    user,
    port,
    identityFile,
    proxyJump: isSafeSshToken(proxyJump, { allowComma: true }) ? proxyJump : "",
  }, parsed);
  if (!host) {
    return { ok: false, error: "HOST_REQUIRED", parsed, message: "Could not build valid SSH host configuration." };
  }

  if (p.testConnection === false) {
    return { ok: true, host, parsed, knownHost };
  }
  const timeoutMs = clampInt(p.timeoutMs, 3000, 35000, 12000);
  const strictMode = p.strictHostKeyChecking || (knownHost && knownHost.ok ? "yes" : "accept-new");
  const probe = await probeCandidateHost(host, strictMode, timeoutMs, opts);
  if (!probe.ok) {
    return {
      ok: false,
      error: "PROBE_FAILED",
      message: redactSecrets(probe.error || "Failed to connect to paired VPS."),
      host,
      parsed,
      knownHost,
      probe,
    };
  }
  return { ok: true, host, parsed, knownHost, probe };
}

/**
 * Mode (c): Onboard a VPS using a pasted raw private key (saved securely to `~/.ssh/rudex/`)
 * or an existing `identityFile` path, plus optional `ssh user@host -p PORT` quick-paste parsing.
 */
async function onboardWithKey(payload, opts = {}) {
  const p = payload && typeof payload === "object" ? payload : {};
  const fsMod = opts.fs || fs;
  const homeDir = opts.homeDir || os.homedir();
  const ep = mergeEndpointFromPayload(p);
  if (!ep.ok) return ep;

  let importedKey = null;
  const hasRawKey = typeof p.privateKey === "string" && p.privateKey.trim().length > 0;
  if (hasRawKey) {
    importedKey = saveImportedPrivateKey(p.privateKey, Object.assign({}, opts, { hostHint: p.id || p.label || ep.sshHost }));
    if (!importedKey.ok) return importedKey;
    ep.identityFile = importedKey.identityFile;
  } else if (ep.identityFile && !opts.skipFileCheck) {
    const resolved = expandTilde(ep.identityFile, homeDir);
    if (!fsMod.existsSync(resolved)) {
      return { ok: false, error: "IDENTITY_FILE_NOT_FOUND", message: `SSH key file not found: ${ep.identityFile}` };
    }
  }

  const host = buildSanitizedCandidateHost(p, ep);
  if (!host) {
    if (importedKey) { try { fsMod.unlinkSync(importedKey.privateKeyPath); } catch {} }
    return { ok: false, error: "HOST_REQUIRED", message: "Could not build valid SSH host configuration." };
  }

  const importedSummary = importedKey
    ? { identityFile: importedKey.identityFile, fingerprint: importedKey.fingerprint, encrypted: importedKey.encrypted, warning: importedKey.warning }
    : undefined;

  if (p.testConnection === false) {
    return { ok: true, host, importedKey: importedSummary };
  }

  const timeoutMs = clampInt(p.timeoutMs, 3000, 35000, 12000);
  const strictMode = String(p.strictHostKeyChecking || "accept-new").trim().toLowerCase() === "yes" ? "yes" : "accept-new";
  const probe = await probeCandidateHost(host, strictMode, timeoutMs, opts);
  if (!probe.ok && p.saveEvenIfOffline !== true) {
    if (importedKey && p.cleanupKeyOnFailure !== false) {
      try { fsMod.unlinkSync(importedKey.privateKeyPath); } catch {}
    }
    return {
      ok: false,
      error: "PROBE_FAILED",
      message: redactSecrets(probe.error || "Failed to connect with the specified SSH key."),
      host,
      importedKey: importedSummary,
      probe,
    };
  }
  return { ok: true, host, importedKey: importedSummary, probe };
}

function startStdioMcpServer(opts = {}) {
  const engine = createSshEngine(opts);
  let inflight = 0;
  let stdinEnded = false;
  let stdoutClosed = false;
  let exiting = false;
  let warmupTimer = null;

  const isPipeCloseErr = (err) => Boolean(err && (err.code === "EPIPE" || err.code === "EOF" || err.code === "ERR_STREAM_DESTROYED"));
  const destroySyncOnce = () => {
    if (warmupTimer) { clearTimeout(warmupTimer); warmupTimer = null; }
    try { engine.destroy({ sync: true }); } catch {}
  };
  const shutdownClean = () => {
    if (exiting) return;
    exiting = true;
    destroySyncOnce();
    process.exit(0);
  };
  if (process.stdout && typeof process.stdout.on === "function") {
    process.stdout.on("error", (err) => {
      stdoutClosed = true;
      if (isPipeCloseErr(err)) shutdownClean();
    });
    process.stdout.on("close", () => {
      stdoutClosed = true;
      shutdownClean();
    });
  }
  if (process.stdin && typeof process.stdin.on === "function") {
    process.stdin.on("error", (err) => {
      stdinEnded = true;
      if (isPipeCloseErr(err)) shutdownClean();
    });
    process.stdin.on("close", () => {
      stdinEnded = true;
      maybeExit();
    });
  }

  const maybeExit = () => {
    if (exiting) return;
    if (stdoutClosed) {
      shutdownClean();
      return;
    }
    if (stdinEnded && inflight === 0) {
      exiting = true;
      destroySyncOnce();
      if (stdoutClosed) process.exit(0);
      else process.stdout.write("", () => process.exit(0));
    }
  };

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
      if (isPipeCloseErr(err)) shutdownClean();
    }
  };

  const processPayload = (rawStr, writeMsg) => {
    const trimmed = String(rawStr || "").trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch (err) {
      inflight += 1;
      Promise.resolve()
        .then(() => writeMsg({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }))
        .finally(() => { inflight -= 1; maybeExit(); });
      return;
    }
    inflight += 1;
    if (msg && msg.method === "notifications/initialized" && !warmupTimer && !stdinEnded) {
      warmupTimer = setTimeout(() => {
        warmupTimer = null;
        if (!stdinEnded) {
          try { engine.triggerAutoWarmup(); } catch {}
        }
      }, 25);
      if (warmupTimer && typeof warmupTimer.unref === "function") warmupTimer.unref();
    }
    Promise.resolve(engine.handleMcpRequest(msg))
      .then((reply) => { if (reply) writeMsg(reply); })
      .catch((err) => {
        if (msg && typeof msg === "object" && Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined) {
          writeMsg({ jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: redactSecrets(err && err.message ? err.message : "Internal error") } });
        }
      })
      .finally(() => {
        inflight -= 1;
        maybeExit();
      });
  };

  require("../scripts/mcp-stdio.js").attachStdio(processPayload, writeResponse, () => {
    stdinEnded = true;
    maybeExit();
  });

  const cleanSig = () => shutdownClean();
  process.on("SIGINT", cleanSig);
  process.on("SIGTERM", cleanSig);
  process.on("SIGHUP", cleanSig);
  process.on("SIGBREAK", cleanSig);
  process.on("exit", destroySyncOnce);
}

async function runDirectCli(argv) {
  const cmd = String(argv[0] || "status").trim().toLowerCase();
  const engine = createSshEngine({ allowWhenDisabled: true });
  try {
    if (cmd === "status") {
      const client = getSshClientInfo();
      const cfg = engine.loadConfig(true);
      const out = {
        ok: client.ok,
        server: SERVER_NAME,
        version: SERVER_VERSION,
        ssh: client,
        enabled: cfg.enabled,
        attachedCount: cfg.hosts.filter((h) => h.attached !== false).length,
        totalCount: cfg.hosts.length,
      };
      process.stdout.write(JSON.stringify(out) + "\n");
      return;
    }
    if (cmd === "discover") {
      const res = await engine.executeTool("ssh_hosts", { action: "discover" });
      process.stdout.write(JSON.stringify(res) + "\n");
      return;
    }
    if (cmd === "probe" || cmd === "ping") {
      const hostArg = argv[1] || "all";
      const res = await engine.executeTool("ssh_hosts", { action: "status", host: hostArg, include_detached: hostArg !== "all" });
      process.stdout.write(JSON.stringify(res) + "\n");
      return;
    }
    process.stdout.write(JSON.stringify({ ok: false, error: "UNKNOWN_DIRECT_CMD", cmd }) + "\n");
    process.exitCode = 1;
  } finally {
    engine.destroy();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const directIdx = args.indexOf("--direct");
  if (directIdx >= 0) {
    runDirectCli(args.slice(directIdx + 1)).catch((err) => {
      process.stdout.write(JSON.stringify({ ok: false, error: redactSecrets(err && err.message ? err.message : "CLI_ERROR") }) + "\n");
      process.exit(1);
    });
  } else {
    startStdioMcpServer();
  }
}

module.exports = {
  SERVER_NAME,
  SERVER_VERSION,
  DEFAULT_SSH_FLEET_CONFIG,
  REGION_PRESETS,
  PAIRING_TOKEN_PREFIX,
  isSafeSshToken,
  isSafeIdentityPath,
  isSafeEnvKey,
  shellSingleQuote,
  shellQuoteRemotePath,
  slugifyHostId,
  suggestHostMeta,
  sanitizeAliases,
  sanitizeSshHost,
  sanitizeSshFleetConfig,
  detectSshBinary,
  detectSshKeygenBinary,
  parseOpenSshVersion,
  getSshClientInfo,
  discoverSshConfigHosts,
  redactSecrets,
  scrubSecretLiteral,
  truncateSmart,
  checkDangerousCommand,
  checkReadOnlyCommand,
  isProtectedDeletePath,
  buildUnifiedDiff,
  applyExactEdits,
  resolveHostQuery,
  buildSshBaseArgs,
  classifySshFailure,
  canUseQuotedFastPath,
  shouldAutoCompressPath,
  buildOneShotShCommand,
  isNonPosixHandshakeFailure,
  killSpawnedTree,
  computePublicKeyFingerprint,
  tightenKeyFilePermissions,
  ensureRudexSshKeypair,
  parseSshConnectionString,
  saveImportedPrivateKey,
  buildSshPairingCommand,
  parseSshPairingToken,
  recordKnownHostEntry,
  createAskpassContext,
  classifyPasswordAuthFailure,
  bootstrapSshKeyWithPassword,
  completeSshPairing,
  onboardWithKey,
  encodeOpenSshEd25519Keypair,
  POSIX_SHA256_EXPR,
  POSIX_B64_DEC_INIT,
  BoundedStreamCapture,
  PersistentSshWorker,
  createSshEngine,
  startStdioMcpServer,
};
