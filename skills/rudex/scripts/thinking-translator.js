"use strict";

const http = require("http");
const https = require("https");
const { URL } = require("url");

const CLIENTS5_URL = "https://clients5.google.com/translate_a/t";
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const DEFAULT_TOKEN_PREFIX = "RUDX";
const ALT_TOKEN_PREFIXES = ["QVKW", "ZXJQ", "WKVQ", "JQXW", "VZQW", "KQWJ"];
const SAFE_PREFIX_ALPHABET = "BDFGJLNQSVWZ";
const HOMOGLYPH_MAP = {
  A: "[A\\u0410]",
  B: "[B\\u0412]",
  C: "[C\\u0421]",
  D: "[D\\u0414]",
  E: "[E\\u0415]",
  H: "[H\\u041D]",
  K: "[K\\u041A]",
  M: "[M\\u041C]",
  O: "[O\\u041E]",
  P: "[P\\u0420]",
  R: "[R\\u0420]",
  T: "[T\\u0422]",
  U: "[U\\u0423]",
  X: "[X\\u0425]",
  Y: "[Y\\u0423]",
};
const SHARED_HTTP_AGENT = new http.Agent({ keepAlive: true, maxSockets: 4 });
const SHARED_HTTPS_AGENT = new https.Agent({ keepAlive: true, maxSockets: 4 });

function escapeRegex(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isHighSurrogate(code) {
  return code >= 0xD800 && code <= 0xDBFF;
}

function isLowSurrogate(code) {
  return code >= 0xDC00 && code <= 0xDFFF;
}

function toWellFormedSafe(str) {
  const s = String(str || "");
  if (typeof s.toWellFormed === "function") return s.toWellFormed();
  let out = "";
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (isHighSurrogate(c)) {
      if (i + 1 < s.length && isLowSurrogate(s.charCodeAt(i + 1))) {
        out += s[i] + s[i + 1];
        i += 1;
      } else {
        out += "\uFFFD";
      }
    } else if (isLowSurrogate(c)) {
      out += "\uFFFD";
    } else {
      out += s[i];
    }
  }
  return out;
}

function buildPrefixHomoglyphPattern(prefix) {
  const up = String(prefix || DEFAULT_TOKEN_PREFIX).toUpperCase();
  let pat = "";
  for (let i = 0; i < up.length; i += 1) {
    const ch = up[i];
    pat += HOMOGLYPH_MAP[ch] || escapeRegex(ch);
  }
  return pat;
}

const DEFAULT_PREFIX_PRESENT_RE = new RegExp(buildPrefixHomoglyphPattern(DEFAULT_TOKEN_PREFIX), "i");
const DEFAULT_RESTORE_RE = new RegExp(
  `(?<![A-Za-z0-9\\u0400-\\u04FF])${buildPrefixHomoglyphPattern(DEFAULT_TOKEN_PREFIX)}\\s*(\\d+)\\s*[Z\\u0417](?![A-Za-z0-9\\u0400-\\u04FF])`,
  "gi"
);

function pickPlaceholderPrefix(text) {
  const s = String(text || "");
  if (!DEFAULT_PREFIX_PRESENT_RE.test(s)) return DEFAULT_TOKEN_PREFIX;
  for (let i = 0; i < ALT_TOKEN_PREFIXES.length; i += 1) {
    const cand = ALT_TOKEN_PREFIXES[i];
    const re = new RegExp(buildPrefixHomoglyphPattern(cand), "i");
    if (!re.test(s)) return cand;
  }
  const base = SAFE_PREFIX_ALPHABET.length;
  for (let n = 0; n < s.length + 64; n += 1) {
    let x = n;
    let suffix = "";
    do {
      suffix = SAFE_PREFIX_ALPHABET[x % base] + suffix;
      x = Math.floor(x / base) - 1;
    } while (x >= 0);
    const cand = `QVK${suffix}`;
    if (!s.toUpperCase().includes(cand) && !new RegExp(buildPrefixHomoglyphPattern(cand), "i").test(s)) {
      return cand;
    }
  }
  return `QVKZ${s.length}`;
}

function isLoopbackUrl(urlStr) {
  const s = String(urlStr || "").trim();
  if (!s || s.length > 300) return "";
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    const host = String(parsed.hostname || "").toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "[::1]") {
      return "";
    }
    return parsed.toString();
  } catch (_e) {
    return "";
  }
}

const FENCED_CODE_PART = "```(?:[\\s\\S]*?```|[\\s\\S]*$)";
const PEM_SECRET_PART =
  "-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----(?:[\\s\\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----|(?:\\s+[A-Za-z0-9+/=]{16,})+)";
const INLINE_CODE_PART = "`[^`\\n]{1,6000}`";
const URL_PART = "https?:\\/\\/[^\\s<>\\)\\]]+";
const INLINE_SECRET_PARTS = [
  "(?<![A-Za-z0-9])[Bb]earer\\s+[A-Za-z0-9._~+\\/=-]{12,}(?![A-Za-z0-9._~+\\/=-])",
  "(?<![A-Za-z0-9])[Aa]uthorization:\\s*[Bb]asic\\s+[A-Za-z0-9+\\/=]{8,}(?![A-Za-z0-9+\\/=])",
  "(?<![A-Za-z0-9])[Bb]asic\\s+(?=[A-Za-z0-9+\\/=]*[A-Z0-9+\\/=])[A-Za-z0-9+\\/=]{12,}(?![A-Za-z0-9+\\/=])",
  "(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{6,}\\.[A-Za-z0-9_-]{2,}\\.[A-Za-z0-9_-]{6,}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Za-z0-9])",
  "(?<![A-Za-z0-9_-])sk-[A-Za-z0-9_-]{20,}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{12,}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])xox[baprs]-[A-Za-z0-9-]{4,}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])npm_[A-Za-z0-9]{16,}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])hf_[A-Za-z0-9]{16,}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])glpat-[A-Za-z0-9_-]{16,}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])pypi-[A-Za-z0-9_-]{16,}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9_-])SG\\.[A-Za-z0-9_-]{12,}\\.[A-Za-z0-9_-]{16,}(?![A-Za-z0-9_-])",
  "(?<![0-9])\\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])",
  "(?<![A-Za-z0-9+.-])(?:[Pp]ostgres(?:ql)?|POSTGRES(?:QL)?|[Mm]ysql|MYSQL|[Mm]ariadb|MARIADB|[Mm]ongodb(?:\\+srv)?|MONGODB(?:\\+SRV)?|[Rr]ediss?|REDISS?|[Aa]mqps?|AMQPS?):\\/\\/[^:\\s\\/@]*:[^@\\s\\/]+@[^\\s<>\\)\\]\"']+",
  "(?<![A-Za-z0-9_])(?:[Pp]assword|PASSWORD|[Pp]asswd|PASSWD|[Aa]pi_?[Kk]ey|API_?KEY|[Aa]ccess_?[Tt]oken|ACCESS_?TOKEN|[Aa]uth_?[Tt]oken|AUTH_?TOKEN|[Rr]efresh_?[Tt]oken|REFRESH_?TOKEN|[Cc]lient_?[Ss]ecret|CLIENT_?SECRET|[Ss]ecret|SECRET|[Tt]oken|TOKEN)\\s*[:=]\\s*(?:\"[^\"\\n]{1,256}\"|'[^'\\n]{1,256}'|[^\\s\"'`,;\\)\\]}]{4,})",
];
const PATH_AND_IDENT_PARTS = [
  "[A-Za-z]:\\\\[^\\s\"'<>|\\)\\],;]+",
  "\\\\\\\\[^\\\\\\s]+\\\\[^\\s\"'<>|\\)\\],;]+",
  "(?:^|(?<=[\\s(\\[\"']))(?:\\.{0,2}\\/|~\\/)?(?:[a-zA-Z0-9._-]+\\/){1,}[a-zA-Z0-9._-]+",
  "(?:^|(?<=[\\s(\\[\"']))--[a-zA-Z0-9][a-zA-Z0-9_-]*",
  "\\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\\b",
  "\\b[a-z]+(?:_[a-z0-9]+)+\\b",
  "\\b(?:[a-z]+|[A-Z][a-z0-9]+)[A-Z][A-Za-z0-9]*\\b",
];

const SECRET_REDACT_RE = new RegExp([PEM_SECRET_PART, ...INLINE_SECRET_PARTS].join("|"), "g");
const TOKEN_PROTECT_RE = new RegExp(
  [FENCED_CODE_PART, INLINE_CODE_PART, URL_PART, ...PATH_AND_IDENT_PARTS].join("|"),
  "g"
);
const TOKEN_AND_SECRET_PROTECT_RE = new RegExp(
  [FENCED_CODE_PART, PEM_SECRET_PART, INLINE_CODE_PART, URL_PART, ...INLINE_SECRET_PARTS, ...PATH_AND_IDENT_PARTS].join("|"),
  "g"
);

function needsRussianTranslation(text) {
  const s = String(text || "").trim();
  if (s.length < 3 || s.length > 6000) return false;
  if (/^https?:\/\/\S+$/i.test(s)) return false;
  if (
    /^[A-Za-z]:\\[^\s]+$/i.test(s) ||
    /^\\\\[^\\\s]+\\[^\s]+$/.test(s) ||
    /^~\/[^\s]+$/.test(s) ||
    /^\/[a-zA-Z0-9._-]+(?:\/[a-zA-Z0-9._-]+)*$/.test(s)
  ) {
    return false;
  }
  if (!/\s/.test(s) && /[\\/_=()[\]{}<>`]/.test(s)) return false;

  // Strip code blocks, inline code, URLs, paths, flags, identifiers, and secrets before ratio check
  const prose = s.replace(TOKEN_AND_SECRET_PROTECT_RE, " ");
  const latinMatches = prose.match(/[A-Za-z]/g);
  const latinCount = latinMatches ? latinMatches.length : 0;
  if (latinCount < 3) return false;

  const cyrMatches = prose.match(/[\u0410-\u042f\u0430-\u044f\u0401\u0451]/g);
  const cyrCount = cyrMatches ? cyrMatches.length : 0;
  return cyrCount / (latinCount + cyrCount) < 0.35;
}

function protectInlineTokens(text, opts = {}) {
  const raw = String(text || "");
  const redactSecrets = opts.redactSecrets !== false;
  const prefix = pickPlaceholderPrefix(raw);
  const re = redactSecrets ? TOKEN_AND_SECRET_PROTECT_RE : TOKEN_PROTECT_RE;
  const tokens = [];
  const masked = raw.replace(re, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `${prefix}${idx}Z`;
  });
  Object.defineProperty(tokens, "_prefix", {
    value: prefix,
    enumerable: false,
    configurable: true,
  });
  return { masked, tokens, prefix };
}

function restoreInlineTokens(translated, tokens, prefix) {
  const list = Array.isArray(tokens) ? tokens : [];
  if (list.length === 0) return String(translated || "");
  const activePrefix =
    typeof prefix === "string" && prefix
      ? prefix
      : (typeof list._prefix === "string" && list._prefix ? list._prefix : DEFAULT_TOKEN_PREFIX);
  const restoreRe =
    activePrefix === DEFAULT_TOKEN_PREFIX
      ? DEFAULT_RESTORE_RE
      : new RegExp(
          `(?<![A-Za-z0-9\\u0400-\\u04FF])${buildPrefixHomoglyphPattern(activePrefix)}\\s*(\\d+)\\s*[Z\\u0417](?![A-Za-z0-9\\u0400-\\u04FF])`,
          "gi"
        );
  return String(translated || "").replace(restoreRe, (full, idxStr) => {
    const idx = parseInt(idxStr, 10);
    return Number.isInteger(idx) && idx >= 0 && idx < list.length ? list[idx] : full;
  });
}

function clampSplitEnd(str, pos, rawEnd, prefix) {
  let end = Math.min(str.length, rawEnd);
  if (end <= pos) end = Math.min(str.length, pos + 1);
  // Never slice between a UTF-16 high surrogate (0xD800..0xDBFF) and low surrogate (0xDC00..0xDFFF)
  if (end < str.length && isHighSurrogate(str.charCodeAt(end - 1)) && isLowSurrogate(str.charCodeAt(end))) {
    if (end - 1 > pos) {
      end -= 1;
    } else if (end + 1 <= str.length) {
      end += 1;
    }
  }
  // Avoid cutting through a placeholder token (e.g. RUDX12Z or dynamic prefix)
  if (end < str.length) {
    const activePrefix = typeof prefix === "string" && prefix ? prefix : DEFAULT_TOKEN_PREFIX;
    const pad = activePrefix.length + 14;
    const winStart = Math.max(pos, end - pad);
    const winEnd = Math.min(str.length, end + pad);
    const slice = str.slice(winStart, winEnd);
    const tokRe = new RegExp(`${escapeRegex(activePrefix)}\\d+Z`, "g");
    let tm;
    while ((tm = tokRe.exec(slice)) !== null) {
      const absStart = winStart + tm.index;
      const absEnd = absStart + tm[0].length;
      if (absStart < end && end < absEnd) {
        if (absStart > pos) {
          end = absStart;
        } else if (absEnd <= str.length) {
          end = absEnd;
        }
        break;
      }
    }
  }
  return end;
}

function splitLongPieceSegments(piece, maxLen, prefix) {
  if (piece.length <= maxLen) return [{ text: piece, sepAfter: "" }];
  const out = [];
  let sentences;
  try {
    sentences = piece.split(/(?<=[.!?])\s+/);
  } catch (_e) {
    sentences = [piece];
  }
  let cur = "";
  for (let i = 0; i < sentences.length; i += 1) {
    const sent = sentences[i];
    if (!sent) continue;
    const hasNextSent = i < sentences.length - 1;
    if (sent.length > maxLen) {
      if (cur) {
        out.push({ text: cur, sepAfter: " " });
        cur = "";
      }
      let pos = 0;
      while (pos < sent.length) {
        let rawEnd = Math.min(sent.length, pos + maxLen);
        let splitOnSpace = false;
        if (rawEnd < sent.length) {
          const sp = sent.lastIndexOf(" ", rawEnd);
          if (sp > pos + Math.floor(maxLen * 0.4)) {
            rawEnd = sp + 1;
            splitOnSpace = true;
          }
        }
        const end = clampSplitEnd(sent, pos, rawEnd, prefix);
        if (end <= pos) break;
        const rawSlice = sent.slice(pos, end);
        const sl = splitOnSpace ? rawSlice.trim() : rawSlice;
        const isLastInSent = end >= sent.length;
        if (sl) {
          out.push({
            text: sl,
            sepAfter: isLastInSent ? (hasNextSent ? " " : "") : (splitOnSpace ? " " : ""),
          });
        }
        pos = end;
      }
      continue;
    }
    if (!cur) {
      cur = sent;
    } else if (cur.length + 1 + sent.length <= maxLen) {
      cur += " " + sent;
    } else {
      out.push({ text: cur, sepAfter: " " });
      cur = sent;
    }
  }
  if (cur) out.push({ text: cur, sepAfter: "" });
  if (out.length > 0) out[out.length - 1].sepAfter = "";
  return out.length > 0 ? out : [{ text: piece, sepAfter: "" }];
}

function splitLongPiece(piece, maxLen, prefix) {
  return splitLongPieceSegments(piece, maxLen, prefix).map((seg) => seg.text);
}

function splitForTranslation(text, maxLen = 1200, prefix) {
  const s = String(text || "");
  if (s.length <= maxLen) return [s];
  const lines = s.split(/\n/);
  const chunks = [];
  let cur = "";
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.length > maxLen) {
      if (cur) {
        chunks.push(cur);
        cur = "";
      }
      const subPieces = splitLongPiece(line, maxLen, prefix);
      for (let k = 0; k < subPieces.length; k += 1) {
        chunks.push(subPieces[k]);
      }
      continue;
    }
    if (!cur) {
      cur = line;
    } else if (cur.length + 1 + line.length <= maxLen) {
      cur += "\n" + line;
    } else {
      chunks.push(cur);
      cur = line;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.length > 0 ? chunks : [s];
}

function splitToEncodedLimit(text, maxEncodedLen = 1800, prefix) {
  const safeText = toWellFormedSafe(text);
  if (encodeURIComponent(safeText).length <= maxEncodedLen) {
    return [{ text: safeText, sepAfter: "" }];
  }
  const stack = [{ text: safeText, sepAfter: "" }];
  const out = [];
  const MAX_ITERATIONS = 512;
  let iter = 0;
  while (stack.length > 0 && iter < MAX_ITERATIONS) {
    iter += 1;
    const item = stack.pop();
    const s = item.text;
    if (!s) continue;
    const encLen = encodeURIComponent(s).length;
    const isSingleCodePoint =
      s.length <= 1 || (s.length === 2 && isHighSurrogate(s.charCodeAt(0)) && isLowSurrogate(s.charCodeAt(1)));
    if (encLen <= maxEncodedLen || isSingleCodePoint) {
      out.push(item);
      continue;
    }
    const proportional = Math.max(1, Math.floor((s.length * (maxEncodedLen * 0.85)) / encLen));
    const half = Math.max(1, Math.floor(s.length / 2));
    let rawTarget = Math.min(s.length - 1, Math.min(proportional, half) < 1 ? half : proportional);
    if (rawTarget >= s.length) rawTarget = half;

    let sep = "";
    let leftEnd = rawTarget;
    let rightStart = rawTarget;
    const minSearch = Math.floor(rawTarget * 0.4);
    const nl = s.lastIndexOf("\n", rawTarget);
    if (nl > minSearch) {
      sep = "\n";
      leftEnd = nl;
      rightStart = nl + 1;
    } else {
      const sp = s.lastIndexOf(" ", rawTarget);
      if (sp > minSearch) {
        sep = " ";
        leftEnd = sp;
        rightStart = sp + 1;
      } else {
        const clamped = clampSplitEnd(s, 0, rawTarget, prefix);
        leftEnd = clamped;
        rightStart = clamped;
      }
    }

    if (leftEnd <= 0 || rightStart >= s.length) {
      // Fallback straight half respecting UTF-16 surrogate boundaries only
      let mid = Math.max(1, Math.floor(s.length / 2));
      if (mid < s.length && isHighSurrogate(s.charCodeAt(mid - 1)) && isLowSurrogate(s.charCodeAt(mid))) {
        mid = mid - 1 > 0 ? mid - 1 : mid + 1;
      }
      if (mid <= 0 || mid >= s.length) {
        out.push(item);
        continue;
      }
      sep = "";
      leftEnd = mid;
      rightStart = mid;
    }

    const left = s.slice(0, leftEnd);
    const right = s.slice(rightStart);
    if (right) stack.push({ text: right, sepAfter: item.sepAfter });
    if (left) stack.push({ text: left, sepAfter: right ? sep : item.sepAfter });
  }
  while (stack.length > 0) {
    out.push(stack.pop());
  }
  return out.length > 0 ? out : [{ text: safeText, sepAfter: "" }];
}

function getElectronNetFetch() {
  if (!process || !process.versions || !process.versions.electron) return null;
  if (process.type && process.type !== "browser") return null;
  try {
    const electron = require("electron");
    if (electron && electron.app && typeof electron.app.isReady === "function" && !electron.app.isReady()) {
      return null;
    }
    if (electron && electron.net && typeof electron.net.fetch === "function") {
      return electron.net.fetch.bind(electron.net);
    }
  } catch (_e) {}
  return null;
}

async function readFetchTextLimited(res, maxBytes) {
  if (res && res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        const val = step.value;
        if (val) {
          const buf = Buffer.from(val.buffer, val.byteOffset, val.byteLength);
          total += buf.length;
          if (total > maxBytes) {
            try { await reader.cancel(); } catch (_e) {}
            throw new Error("Translation response exceeded 2MB");
          }
          chunks.push(buf);
        }
      }
    } finally {
      try { reader.releaseLock(); } catch (_e) {}
    }
    return Buffer.concat(chunks).toString("utf8");
  }
  const ab = await res.arrayBuffer();
  if (ab.byteLength > maxBytes) {
    throw new Error("Translation response exceeded 2MB");
  }
  return Buffer.from(ab).toString("utf8");
}

async function fetchJsonViaElectronNet(netFetch, urlStr, initOpts, timeoutMs, errLabel) {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => {
    if (controller) controller.abort();
  }, timeoutMs);
  try {
    const expectedUrl = new URL(urlStr);
    const res = await netFetch(urlStr, Object.assign({}, initOpts, controller ? { signal: controller.signal } : {}));
    if (res && typeof res.url === "string" && res.url) {
      const finalUrl = new URL(res.url);
      if (finalUrl.protocol !== "http:" && finalUrl.protocol !== "https:") {
        throw new Error(`Unsafe redirect protocol: ${finalUrl.protocol}`);
      }
      if (expectedUrl.protocol === "https:" && finalUrl.protocol !== "https:") {
        throw new Error(`Unsafe redirect downgrade: ${finalUrl.protocol}`);
      }
      if (
        finalUrl.hostname.toLowerCase() !== expectedUrl.hostname.toLowerCase() ||
        finalUrl.port !== expectedUrl.port
      ) {
        throw new Error(`Cross-host redirect rejected: ${finalUrl.host}`);
      }
    }
    const status = res.status || 0;
    const body = await readFetchTextLimited(res, MAX_RESPONSE_BYTES);
    if (status < 200 || status >= 300) {
      throw new Error(`HTTP ${status}`);
    }
    try {
      return JSON.parse(body);
    } catch (err) {
      throw new Error(`Invalid JSON from ${errLabel}: ${err && err.message ? err.message : err}`);
    }
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error(`${errLabel === "local translator" ? "Local translation" : "Translation request"} timeout after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function httpJsonGet(urlStr, timeoutMs = 8000) {
  const netFetch = getElectronNetFetch();
  if (netFetch) {
    try {
      const parsed = new URL(urlStr);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return fetchJsonViaElectronNet(
          netFetch,
          parsed.toString(),
          {
            method: "GET",
            redirect: "error",
            headers: {
              "User-Agent": "Mozilla/5.0",
              Accept: "application/json, text/plain, */*",
            },
          },
          timeoutMs,
          "translation endpoint"
        );
      }
    } catch (_e) {
      return Promise.reject(new Error(`Invalid URL: ${urlStr}`));
    }
  }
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
      parsed = new URL(urlStr);
    } catch (_e) {
      done(new Error(`Invalid URL: ${urlStr}`));
      return;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      done(new Error(`Unsupported URL protocol: ${parsed.protocol}`));
      return;
    }
    const isHttp = parsed.protocol === "http:";
    const client = isHttp ? http : https;
    const req = client.request(
      parsed,
      {
        method: "GET",
        agent: isHttp ? SHARED_HTTP_AGENT : SHARED_HTTPS_AGENT,
        headers: {
          "User-Agent": "Mozilla/5.0",
          Accept: "application/json, text/plain, */*",
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        const chunks = [];
        let total = 0;
        res.on("data", (chunk) => {
          total += chunk.length;
          if (total > MAX_RESPONSE_BYTES) {
            req.destroy();
            res.destroy();
            done(new Error("Translation response exceeded 2MB"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          if (status < 200 || status >= 300) {
            done(new Error(`HTTP ${status}`));
            return;
          }
          try {
            done(null, JSON.parse(body));
          } catch (err) {
            done(new Error(`Invalid JSON from translation endpoint: ${err && err.message ? err.message : err}`));
          }
        });
        res.on("aborted", () => done(new Error("Translation response aborted")));
        res.on("error", (err) => done(err));
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Translation request timeout after ${timeoutMs}ms`));
    });
    req.on("error", (err) => done(err));
    req.end();
  });
}

async function translateChunkClients5Single(chunk, opts = {}) {
  const base = opts.clients5Url || CLIENTS5_URL;
  const sep = base.includes("?") ? "&" : "?";
  const safeChunk = toWellFormedSafe(chunk);
  const urlStr = `${base}${sep}client=dict-chrome-ex&sl=auto&tl=ru&q=${encodeURIComponent(safeChunk)}`;
  const data = await httpJsonGet(urlStr, opts.timeoutMs || 8000);
  if (Array.isArray(data)) {
    if (typeof data[0] === "string") {
      return data[0];
    }
    if (Array.isArray(data[0]) && typeof data[0][0] === "string") {
      return data.map((row) => (Array.isArray(row) && typeof row[0] === "string" ? row[0] : "")).join("");
    }
  }
  throw new Error("Unexpected clients5 response format");
}

async function translateChunkClients5(chunk, opts = {}) {
  const MAX_ENCODED_LEN = 1800;
  const segments = splitToEncodedLimit(chunk, MAX_ENCODED_LEN, opts.placeholderPrefix);
  if (segments.length === 1) {
    return translateChunkClients5Single(segments[0].text, opts);
  }
  let out = "";
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    out += await translateChunkClients5Single(seg.text, opts);
    if (seg.sepAfter) out += seg.sepAfter;
  }
  return out;
}

function httpJsonPost(urlStr, payloadObj, timeoutMs = 8000) {
  const netFetch = getElectronNetFetch();
  if (netFetch) {
    try {
      const parsed = new URL(urlStr);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return fetchJsonViaElectronNet(
          netFetch,
          parsed.toString(),
          {
            method: "POST",
            redirect: "error",
            body: JSON.stringify(payloadObj || {}),
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json, text/plain, */*",
            },
          },
          timeoutMs,
          "local translator"
        );
      }
    } catch (_e) {
      return Promise.reject(new Error(`Invalid URL: ${urlStr}`));
    }
  }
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
      parsed = new URL(urlStr);
    } catch (_e) {
      done(new Error(`Invalid URL: ${urlStr}`));
      return;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      done(new Error(`Unsupported URL protocol: ${parsed.protocol}`));
      return;
    }
    const bodyBuf = Buffer.from(JSON.stringify(payloadObj || {}), "utf8");
    const isHttp = parsed.protocol === "http:";
    const client = isHttp ? http : https;
    const req = client.request(
      parsed,
      {
        method: "POST",
        agent: isHttp ? SHARED_HTTP_AGENT : SHARED_HTTPS_AGENT,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": bodyBuf.length,
          Accept: "application/json, text/plain, */*",
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        const chunks = [];
        let total = 0;
        res.on("data", (chunk) => {
          total += chunk.length;
          if (total > MAX_RESPONSE_BYTES) {
            req.destroy();
            res.destroy();
            done(new Error("Translation response exceeded 2MB"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          if (status < 200 || status >= 300) {
            done(new Error(`HTTP ${status}`));
            return;
          }
          try {
            done(null, JSON.parse(body));
          } catch (err) {
            done(new Error(`Invalid JSON from local translator: ${err && err.message ? err.message : err}`));
          }
        });
        res.on("aborted", () => done(new Error("Translation response aborted")));
        res.on("error", (err) => done(err));
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Local translation timeout after ${timeoutMs}ms`));
    });
    req.on("error", (err) => done(err));
    req.write(bodyBuf);
    req.end();
  });
}

async function translateChunkLocal(chunk, opts = {}) {
  const safeUrl = isLoopbackUrl(opts.localUrl);
  if (!safeUrl) {
    throw new Error("Local translator URL must target localhost or 127.0.0.1");
  }
  const data = await httpJsonPost(
    safeUrl,
    { q: chunk, source: "en", target: "ru", format: "text" },
    opts.timeoutMs || 8000
  );
  if (data && typeof data.translatedText === "string") return data.translatedText;
  if (data && typeof data.translation === "string") return data.translation;
  if (Array.isArray(data) && typeof data[0] === "string") return data[0];
  throw new Error("Unexpected local translator response format");
}

function createThinkingTranslator(opts = {}) {
  const maxCacheSize = typeof opts.maxCacheSize === "number" && opts.maxCacheSize > 0 ? opts.maxCacheSize : 1000;
  const cooldownMs = typeof opts.cooldownMs === "number" && opts.cooldownMs >= 0 ? opts.cooldownMs : 15000;
  const offlineFailureThreshold =
    typeof opts.offlineFailureThreshold === "number" && opts.offlineFailureThreshold >= 1
      ? opts.offlineFailureThreshold
      : 2;
  const offlineCooldownMs =
    typeof opts.offlineCooldownMs === "number" && opts.offlineCooldownMs >= 0 ? opts.offlineCooldownMs : 10000;
  const offlineMaxCooldownMs = 60000;
  const cache = new Map();
  const inflight = new Map();
  const recentErrors = new Map();
  let rateLimitedUntil = 0;
  let offlineUntil = 0;
  let consecutiveNetFailures = 0;

  const OFFLINE_ERROR_RE =
    /timeout|abort|ENOTFOUND|ECONNREFUSED|ECONNRESET|ENETUNREACH|EHOSTUNREACH|EAI_AGAIN|ETIMEDOUT|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_|ERR_NETWORK|socket hang up|HTTP\s+5\d\d\b/i;

  function setCached(key, val) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, val);
    while (cache.size > maxCacheSize) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }
  }

  function formatCompactDurRu(dur) {
    return String(dur || "")
      .trim()
      .replace(/<1m(?![a-z])/gi, "<1 мин")
      .replace(/(\d+)\s*d(?![a-z])/gi, "$1 д")
      .replace(/(\d+)\s*h(?![a-z])/gi, "$1 ч")
      .replace(/(\d+)\s*m(?![a-z])/gi, "$1 мин")
      .replace(/(\d+)\s*s(?![a-z])/gi, "$1 с")
      .replace(/(\d+\s*(?:д|ч|мин|с))(?=\d)/g, "$1 ");
  }

  function translateDeterministicCompactingRu(raw) {
    const mPad = /^(\s*)([\s\S]*?)(\s*)$/.exec(String(raw || ""));
    if (!mPad || !mPad[2]) return null;
    const core = mPad[2];
    let hit = /^Compacting\s*·\s*([0-9d hms<>]+)$/i.exec(core);
    if (hit) return `${mPad[1]}Сжатие · ${formatCompactDurRu(hit[1])}${mPad[3]}`;
    hit = /^Compacting\s*\(([0-9d hms<>]+)\)(…|\.\.\.)?$/i.exec(core);
    if (hit) return `${mPad[1]}Сжатие (${formatCompactDurRu(hit[1])})${hit[2] || ""}${mPad[3]}`;
    hit = /^Compacting\s+for\s+([0-9d hms<>]+)$/i.exec(core);
    if (hit) return `${mPad[1]}Сжатие · ${formatCompactDurRu(hit[1])}${mPad[3]}`;
    hit = /^Compacting(?:\s+(?:the\s+)?(conversation|chat|context|history))?(…|\.\.\.)?$/i.exec(core);
    if (hit) {
      const s = hit[1] ? hit[1].toLowerCase() : "";
      const tail = s === "context" ? " контекста"
        : (s === "history" ? " истории"
          : (s === "conversation" || s === "chat" ? " чата" : ""));
      return `${mPad[1]}Сжатие${tail}${hit[2] || ""}${mPad[3]}`;
    }
    return null;
  }

  function normalizeCompactingTermRu(text) {
    return String(text || "")
      .replace(
        /^(\s*)(?:Уплотнение|Компактинг)(\s*(?:·\s*[0-9дчминсd hms<>]+|\([0-9дчминсd hms<>]+\)(?:…|\.\.\.)?|[.…]*)\s*)$/gm,
        "$1Сжатие$2"
      )
      .replace(
        /(^|[\s(«"—–-])([Уу]плотнени|[Кк]омпактинг)(ем|ии|ом|[еяюау])?(\s+(?:контекста|чата|истории|беседы|диалога|разговора))(?=$|[\s.,;:!?)"»'—–-])/g,
        (_, lead, stem, end, tail) => {
          const isCap = stem[0] === "У" || stem[0] === "К";
          const isComp = stem[0] === "К" || stem[0] === "к";
          const suf = end || "";
          const form = isComp
            ? (suf === "а" ? "жатия" : suf === "у" ? "жатию" : suf === "ом" ? "жатием" : suf === "е" ? "жатии" : "жатие")
            : (suf === "я" ? "жатия" : suf === "ю" ? "жатию" : suf === "ем" ? "жатием" : suf === "ии" ? "жатии" : "жатие");
          return `${lead}${isCap ? "С" : "с"}${form}${tail}`;
        }
      );
  }

  async function translateOne(rawText) {
    const orig = String(rawText || "");
    const det = translateDeterministicCompactingRu(orig);
    if (det !== null) {
      return { orig, translated: det, ok: true, cached: true };
    }
    if (!needsRussianTranslation(orig)) {
      return { orig, translated: orig, ok: true, skipped: true };
    }
    if (cache.has(orig)) {
      const cached = cache.get(orig);
      setCached(orig, cached);
      return { orig, translated: cached, ok: true, cached: true };
    }

    const nowMs = Date.now();
    if (rateLimitedUntil > nowMs) {
      return { orig, translated: orig, ok: false, error: "RATE_LIMITED_COOLDOWN" };
    }
    if (offlineUntil > nowMs) {
      return { orig, translated: orig, ok: false, error: "OFFLINE_COOLDOWN" };
    }
    const errAt = recentErrors.get(orig);
    if (errAt && nowMs - errAt < cooldownMs) {
      return { orig, translated: orig, ok: false, error: "COOLDOWN" };
    }

    if (inflight.has(orig)) {
      return inflight.get(orig);
    }

    const promise = (async () => {
      try {
        const useLocalOnly = Boolean(opts.localUrl && String(opts.localUrl).trim());
        const { masked, tokens, prefix } = protectInlineTokens(orig, {
          redactSecrets: !useLocalOnly,
        });
        const chunkOpts = Object.assign({}, opts, { placeholderPrefix: prefix });
        // Group short lines together (joined by \n), while sub-splitting very long lines preserving exact separators
        const rawLines = masked.split(/\n/);
        const units = [];
        let acc = "";
        for (let li = 0; li < rawLines.length; li += 1) {
          const ln = rawLines[li];
          if (ln.length > 1200) {
            if (acc) {
              units.push([{ text: acc, sepAfter: "" }]);
              acc = "";
            }
            units.push(splitLongPieceSegments(ln, 1200, prefix));
          } else if (!acc) {
            acc = ln;
          } else if (acc.length + 1 + ln.length <= 1200) {
            acc += "\n" + ln;
          } else {
            units.push([{ text: acc, sepAfter: "" }]);
            acc = ln;
          }
        }
        if (acc) units.push([{ text: acc, sepAfter: "" }]);

        const outUnits = [];
        for (let u = 0; u < units.length; u += 1) {
          const segs = units[u];
          let unitOut = "";
          for (let i = 0; i < segs.length; i += 1) {
            const seg = segs[i];
            const translatedPiece = useLocalOnly
              ? await translateChunkLocal(seg.text, chunkOpts)
              : await translateChunkClients5(seg.text, chunkOpts);
            unitOut += translatedPiece;
            if (seg.sepAfter) unitOut += seg.sepAfter;
          }
          outUnits.push(unitOut);
        }
        const joined = outUnits.join("\n");
        const restored = normalizeCompactingTermRu(restoreInlineTokens(joined, tokens, prefix));
        consecutiveNetFailures = 0;
        offlineUntil = 0;
        recentErrors.delete(orig);
        setCached(orig, restored);
        return { orig, translated: restored, ok: true };
      } catch (err) {
        const errMsg = err && err.message ? String(err.message) : "TRANSLATE_FAILED";
        if (/HTTP\s+(?:429|503)\b/.test(errMsg)) {
          rateLimitedUntil = Date.now() + Math.max(30000, cooldownMs);
        } else if (OFFLINE_ERROR_RE.test(errMsg)) {
          consecutiveNetFailures += 1;
          if (consecutiveNetFailures >= offlineFailureThreshold && offlineCooldownMs > 0) {
            const backoff = Math.min(
              offlineMaxCooldownMs,
              offlineCooldownMs * Math.pow(2, Math.min(6, consecutiveNetFailures - offlineFailureThreshold))
            );
            offlineUntil = Date.now() + backoff;
          }
        }
        if (recentErrors.has(orig)) recentErrors.delete(orig);
        recentErrors.set(orig, Date.now());
        while (recentErrors.size > 500) {
          const oldestErrKey = recentErrors.keys().next().value;
          recentErrors.delete(oldestErrKey);
        }
        return {
          orig,
          translated: orig,
          ok: false,
          error: errMsg,
        };
      } finally {
        inflight.delete(orig);
      }
    })();

    inflight.set(orig, promise);
    return promise;
  }

  async function translateBatch(texts) {
    const arr = Array.isArray(texts) ? texts : [];
    const unique = [];
    const seen = new Set();
    for (let i = 0; i < arr.length && unique.length < 12; i += 1) {
      if (typeof arr[i] !== "string") continue;
      if (!arr[i] || arr[i].length > 6000 || seen.has(arr[i])) continue;
      seen.add(arr[i]);
      unique.push(arr[i]);
    }

    const results = new Array(unique.length);
    const translations = {};
    let nextIdx = 0;
    const workers = Math.min(4, unique.length);

    const runWorker = async () => {
      while (nextIdx < unique.length) {
        const idx = nextIdx;
        nextIdx += 1;
        const r = await translateOne(unique[idx]);
        results[idx] = r;
        if (r && r.ok && !r.skipped && typeof r.translated === "string") {
          translations[r.orig] = r.translated;
        }
      }
    };

    const runners = [];
    for (let w = 0; w < workers; w += 1) runners.push(runWorker());
    await Promise.all(runners);

    return { translations, results };
  }

  return {
    translateOne,
    translateBatch,
    cache,
  };
}

module.exports = {
  CLIENTS5_URL,
  SECRET_REDACT_RE,
  isLoopbackUrl,
  needsRussianTranslation,
  pickPlaceholderPrefix,
  protectInlineTokens,
  restoreInlineTokens,
  splitForTranslation,
  splitToEncodedLimit,
  httpJsonGet,
  httpJsonPost,
  translateChunkClients5,
  translateChunkLocal,
  createThinkingTranslator,
};
