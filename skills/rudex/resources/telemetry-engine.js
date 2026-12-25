"use strict";

/**
 * Rudex Pure Telemetry & Token Estimation Engine (browser-safe & Node-testable).
 * Zero Node.js imports so it runs directly inside Electron's sandboxed preload.js
 * as well as under Node unit tests.
 */

const TEL_CODE_PUNCT_CHARS = "{}[]()=<>:;,./\\|+-*&^%$#@!~`\"'?";
const TEL_CODE_PUNCT_TABLE = new Uint8Array(128);
for (let i = 0; i < TEL_CODE_PUNCT_CHARS.length; i += 1) {
  const code = TEL_CODE_PUNCT_CHARS.charCodeAt(i);
  if (code < 128) TEL_CODE_PUNCT_TABLE[code] = 1;
}

const TEL_SKIPPED_TAGS = new Set([
  "DETAILS",
  "BUTTON",
  "SVG",
  "STYLE",
  "SCRIPT",
  "NOSCRIPT",
]);

const TEL_THINKING_RE = /(?:Thought|Thinking|Думал[аи]?|Думает)[^0-9]{0,12}(?:(\d+)\s*(?:час(?:а|ов)?|hours?|hrs?|h(?![a-zа-яё])|ч(?![a-zа-яё]))(?:\s*(?:,|and|и)?\s*))?(?:(\d+)\s*(?:мин(?:ут[уы]?)?|minutes?|mins?|m(?![a-zа-яё])|м(?![a-zа-яё]))(?:\s*(?:,|and|и)?\s*))?(?:(\d+(?:[.,]\d+)?)\s*(?:сек(?:унд[уы]?)?|seconds?|secs?|s(?![a-zа-яё])|с(?![a-zа-яё])))?/i;
const TEL_THINKING_MS_RE = /(?:Thought|Thinking|Думал[аи]?|Думает)[^0-9]{0,12}(\d+(?:[.,]\d+)?)\s*(?:milliseconds?|msecs?|ms|миллисекунд[уы]?|мсек|мс)(?![a-zа-яё])/i;

// Non-decoding gap threshold (ms): pauses > 1.2s with zero token growth (tool execution,
// subagent wait, or next-step TTFT/thinking) close the current decode burst so wall-clock
// tool/thinking waits NEVER dilute pure token generation speed (TPS).
const TEL_BURST_GAP_MS = 1200;

/**
 * Calibrated single-pass O(n) BPE / SentencePiece token estimator across
 * Cyrillic (~2.65 letters/tok + word-merged spaces), ASCII/code (subword camelCase/snake_case
 * splits + collapsed indentation runs), digits, CJK, and UTF-16 astral symbols.
 */
function estimateTokensFloat(text) {
  if (!text || typeof text !== "string") return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;

  let cjkCount = 0;
  let cyrCount = 0;
  let astralCount = 0;
  let otherNonAscii = 0;
  let codePunctCount = 0;
  let digitCount = 0;
  let asciiWordCount = 0;
  let subwordSplits = 0;
  let newlineCount = 0;
  let spaceRun = 0;
  let spaceTokens = 0;
  // 0=other, 1=asciiLower, 2=asciiUpper, 3=digit, 4=underscore
  let prevClass = 0;

  for (let i = 0; i < trimmed.length; i += 1) {
    const c = trimmed.charCodeAt(i);
    if (c === 13) continue; // ignore \r in \r\n
    if (c === 32 || c === 9) {
      spaceRun += c === 9 ? 2 : 1;
      prevClass = 0;
      continue;
    }
    if (spaceRun > 0) {
      // Single spaces merge into leading ▁word tokens in SentencePiece/BPE ~85% of the time;
      // multi-space code indentation runs compress ~8 spaces per token.
      spaceTokens += spaceRun === 1 ? 0.15 : (0.45 + (spaceRun - 2) / 8.0);
      spaceRun = 0;
    }
    if (c === 10) {
      newlineCount += 1;
      prevClass = 0;
      continue;
    }

    if (c > 127) {
      prevClass = 0;
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < trimmed.length) {
        const low = trimmed.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          i += 1;
          astralCount += 1;
          continue;
        }
      }
      if (
        (c >= 0x3000 && c <= 0x9fff) ||
        (c >= 0xac00 && c <= 0xd7af) ||
        (c >= 0xf900 && c <= 0xfaff)
      ) {
        cjkCount += 1;
      } else if (c >= 0x0400 && c <= 0x04ff) {
        cyrCount += 1;
      } else {
        otherNonAscii += 1;
      }
    } else if (c >= 48 && c <= 57) {
      if (prevClass === 1 || prevClass === 2) subwordSplits += 1;
      digitCount += 1;
      prevClass = 3;
    } else if (c === 95) {
      // '_' in snake_case identifiers
      codePunctCount += 1;
      prevClass = 4;
    } else if (TEL_CODE_PUNCT_TABLE[c] === 1) {
      codePunctCount += 1;
      prevClass = 0;
    } else if (c >= 65 && c <= 90) {
      if (prevClass === 1 || prevClass === 3 || prevClass === 4) subwordSplits += 1;
      asciiWordCount += 1;
      prevClass = 2;
    } else if (c >= 97 && c <= 122) {
      if (prevClass === 3 || prevClass === 4) subwordSplits += 1;
      asciiWordCount += 1;
      prevClass = 1;
    } else {
      asciiWordCount += 1;
      prevClass = 0;
    }
  }

  if (spaceRun > 0) {
    spaceTokens += spaceRun === 1 ? 0.15 : (0.45 + (spaceRun - 2) / 8.0);
  }

  return (
    cjkCount / 1.5 +
    cyrCount / 2.65 +
    astralCount * 1.1 +
    otherNonAscii / 2.2 +
    codePunctCount / 2.4 +
    digitCount / 2.6 +
    asciiWordCount / 4.05 +
    subwordSplits * 0.12 +
    newlineCount * 0.35 +
    spaceTokens
  );
}

/**
 * Integer token estimate rounded from float estimate (>= 1 when non-empty).
 */
function estimateTokens(text) {
  const f = estimateTokensFloat(text);
  return f > 0 ? Math.max(1, Math.round(f)) : 0;
}

function telGetAttr(node, name) {
  if (!node || typeof node.getAttribute !== "function") return null;
  try {
    return node.getAttribute(name);
  } catch (_e) {
    return null;
  }
}

function telHasAttr(node, name) {
  if (!node) return false;
  if (typeof node.hasAttribute === "function") {
    try {
      return Boolean(node.hasAttribute(name));
    } catch (_e) {
      return false;
    }
  }
  return telGetAttr(node, name) !== null;
}

function telIsElementNode(node) {
  if (!node) return false;
  if (node.nodeType === 1) return true;
  return node.nodeType == null && typeof node.tagName === "string";
}

function telIsSkippedElement(node) {
  if (!telIsElementNode(node)) return false;
  const tag = String(node.tagName || "").toUpperCase();
  if (TEL_SKIPPED_TAGS.has(tag)) return true;
  const role = telGetAttr(node, "role");
  if (role && String(role).toLowerCase() === "button") return true;
  if (telHasAttr(node, "hidden") || node.hidden === true) return true;
  if (telGetAttr(node, "aria-hidden") === "true") return true;
  if (telGetAttr(node, "data-rudex-ignore") === "1") return true;
  if (telGetAttr(node, "data-agy-ru-ignore") === "1") return true;
  const tid = telGetAttr(node, "data-testid");
  if (tid) {
    const lowTid = String(tid).toLowerCase();
    if (lowTid.includes("thought") || lowTid.includes("thinking")) return true;
  }
  return false;
}

function telHasSkippedAncestor(node, stopAt) {
  let cur = node;
  while (cur && cur !== stopAt) {
    if (telIsElementNode(cur) && telIsSkippedElement(cur)) return true;
    cur = cur.parentNode;
  }
  return false;
}

function telHasMarkdownRootAncestor(node, stopAt) {
  let cur = node;
  while (cur && cur !== stopAt) {
    if (telIsElementNode(cur) && telHasAttr(cur, "data-markdown-root")) return true;
    cur = cur.parentNode;
  }
  return false;
}

function telCollectVisibleText(node, chunks) {
  if (!node) return;
  if (node.nodeType === 3) {
    const val = node.nodeValue;
    if (val) chunks.push(val);
    return;
  }
  if (telIsElementNode(node)) {
    if (telIsSkippedElement(node)) return;
    const children = node.childNodes;
    if (children && typeof children.length === "number") {
      for (let i = 0; i < children.length; i += 1) {
        telCollectVisibleText(children[i], chunks);
      }
    } else if (typeof node.textContent === "string") {
      chunks.push(node.textContent);
    }
    return;
  }
  if (node.nodeType === 11 && node.childNodes) {
    const children = node.childNodes;
    for (let i = 0; i < children.length; i += 1) {
      telCollectVisibleText(children[i], chunks);
    }
  }
}

/**
 * Layout-free visible response text extractor (never reads layout-triggering properties).
 */
function extractVisibleResponseText(el) {
  if (!el) return "";
  if (telIsSkippedElement(el)) return "";
  try {
    const mdRoots = typeof el.querySelectorAll === "function"
      ? el.querySelectorAll("[data-markdown-root]")
      : null;
    if (mdRoots && mdRoots.length > 0) {
      const parts = [];
      for (let i = 0; i < mdRoots.length; i += 1) {
        const md = mdRoots[i];
        if (!md || telHasSkippedAncestor(md, el) || telHasMarkdownRootAncestor(md.parentNode, el)) {
          continue;
        }
        const chunks = [];
        telCollectVisibleText(md, chunks);
        const txt = chunks.join("");
        if (txt) parts.push(txt);
      }
      return parts.join("\n");
    }
  } catch (_e) {
    // Fall back to direct subtree walk below
  }
  if (el.nodeType == null && !el.childNodes && typeof el.textContent === "string") {
    return el.textContent;
  }
  const chunks = [];
  telCollectVisibleText(el, chunks);
  return chunks.join("");
}

function telCollectThinkingBodyText(node, chunks) {
  if (!node) return;
  if (node.nodeType === 3) {
    const val = node.nodeValue;
    if (val) chunks.push(val);
    return;
  }
  if (telIsElementNode(node)) {
    const tag = String(node.tagName || "").toUpperCase();
    // Skip <summary> ("Thought for 2.4s") and non-content chrome inside <details>
    if (tag === "SUMMARY" || tag === "BUTTON" || tag === "SVG" || tag === "STYLE" || tag === "SCRIPT" || tag === "NOSCRIPT") {
      return;
    }
    if (telGetAttr(node, "data-rudex-ignore") === "1" || telGetAttr(node, "data-agy-ru-ignore") === "1") {
      return;
    }
    const children = node.childNodes;
    if (children && typeof children.length === "number") {
      for (let i = 0; i < children.length; i += 1) {
        telCollectThinkingBodyText(children[i], chunks);
      }
    } else if (typeof node.textContent === "string") {
      chunks.push(node.textContent);
    }
  }
}

/**
 * Layout-free thinking body extractor (reads expanded <details> / thought blocks outside markdown roots,
 * excluding <summary> duration labels).
 */
function extractThinkingText(el) {
  if (!el || typeof el.querySelectorAll !== "function") return "";
  try {
    const nodes = el.querySelectorAll('details, [data-testid*="thought"], [data-testid*="thinking"]');
    if (!nodes || nodes.length === 0) return "";
    const parts = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const n = nodes[i];
      if (!n || telHasMarkdownRootAncestor(n, el)) continue;
      // Avoid double-counting nested matching nodes
      let nested = false;
      let p = n.parentNode;
      while (p && p !== el) {
        if (telIsElementNode(p)) {
          const pTag = String(p.tagName || "").toUpperCase();
          const pTid = String(telGetAttr(p, "data-testid") || "").toLowerCase();
          if (pTag === "DETAILS" || pTid.includes("thought") || pTid.includes("thinking")) {
            nested = true;
            break;
          }
        }
        p = p.parentNode;
      }
      if (nested) continue;
      const chunks = [];
      telCollectThinkingBodyText(n, chunks);
      const txt = chunks.join("").trim();
      if (txt) parts.push(txt);
    }
    return parts.join("\n");
  } catch (_e) {
    return "";
  }
}

function telGetRawNodeText(node) {
  if (!node) return "";
  if (typeof node.textContent === "string") return node.textContent;
  if (node.nodeType === 3) return node.nodeValue || "";
  const children = node.childNodes;
  if (!children || typeof children.length !== "number") return "";
  let out = "";
  for (let i = 0; i < children.length; i += 1) {
    out += telGetRawNodeText(children[i]);
  }
  return out;
}

function telIsHiddenWithin(node, stopEl) {
  let cur = node;
  let hops = 0;
  while (cur && cur !== stopEl && hops < 32) {
    if (cur.nodeType === 1) {
      if (cur.hidden === true) return true;
      if (typeof cur.getAttribute === "function") {
        if (cur.getAttribute("hidden") !== null) return true;
        if (cur.getAttribute("aria-hidden") === "true") return true;
      }
      const st = cur.style;
      if (st && (st.display === "none" || st.visibility === "hidden")) return true;
    }
    cur = cur.parentElement || cur.parentNode;
    hops += 1;
  }
  return false;
}

/**
 * Extracts total reported thinking duration (seconds) across all unique visible summary/h6 chrome headers outside markdown roots.
 */
function extractThinkingSeconds(lastRespEl) {
  if (!lastRespEl || typeof lastRespEl.querySelectorAll !== "function") return 0;
  try {
    const nodes = lastRespEl.querySelectorAll('summary, h6, [data-testid="thinking-collapsible-trigger"], [data-testid*="thought-header"], [data-testid*="thinking-header"]');
    if (!nodes || nodes.length === 0) return 0;
    const seen = new Set();
    let sumSec = 0;
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (!node || seen.has(node) || telHasMarkdownRootAncestor(node, lastRespEl) || telIsHiddenWithin(node, lastRespEl)) continue;
      let ancestorCounted = false;
      let p = node.parentElement || node.parentNode;
      let hops = 0;
      while (p && p !== lastRespEl && hops < 16) {
        if (seen.has(p)) { ancestorCounted = true; break; }
        p = p.parentElement || p.parentNode;
        hops += 1;
      }
      if (ancestorCounted) continue;
      const txt = telGetRawNodeText(node);
      if (!txt) continue;
      const msMatch = TEL_THINKING_MS_RE.exec(txt);
      if (msMatch && msMatch[1]) {
        const msVal = parseFloat(msMatch[1].replace(",", "."));
        if (Number.isFinite(msVal) && msVal > 0) {
          seen.add(node);
          sumSec += Math.round(msVal) / 1000;
          continue;
        }
      }
      const m = TEL_THINKING_RE.exec(txt);
      if (m && (m[1] || m[2] || m[3])) {
        const hrs = m[1] ? parseInt(m[1], 10) : 0;
        const mins = m[2] ? parseInt(m[2], 10) : 0;
        const secs = m[3] ? parseFloat(m[3].replace(",", ".")) : 0;
        const totalSec = (Number.isFinite(hrs) ? hrs * 3600 : 0) + (Number.isFinite(mins) ? mins * 60 : 0) + (Number.isFinite(secs) ? secs : 0);
        if (Number.isFinite(totalSec) && totalSec > 0) {
          seen.add(node);
          sumSec += totalSec;
        }
      }
    }
    return sumSec > 0 ? Math.round(sumSec * 1000) / 1000 : 0;
  } catch (_e) {
    return 0;
  }
}

function telToNonNegInt(val) {
  return typeof val === "number" && Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
}

function telToNonNegFloat(val) {
  return typeof val === "number" && Number.isFinite(val) && val > 0
    ? Math.round(val * 100) / 100
    : 0;
}

function telIsBogusSpikeEntry(h) {
  if (!h) return false;
  if (h.avgTps >= 500 || h.peakTps >= 900) return true;
  if (h.durSec <= 0.3 && h.tokens <= 10 && h.avgTps >= 20) return true;
  return false;
}

/**
 * Creates a fresh runtime telemetry state object.
 */
function createEmptyTelemetry() {
  return {
    isGenerating: false,
    phase: "idle",
    currentTps: 0,
    lastActiveTps: 0,
    lastAvgTps: 0,
    peakTps: 0,
    lastDurSec: 0,
    lastDecodeSec: 0,
    lastThinkingSec: 0,
    respTokens: 0,
    chatTokens: 0,
    exactRespTokens: 0,
    exactVisibleTokens: 0,
    exactContextTokens: 0,
    exactCacheTokens: 0,
    contextLabel: "",
    modelName: "",
    samples: [],
    history: [],
    turnStartMs: 0,
    lastFinalizedTurnId: 0,
    firstGrowthAt: 0,
    lastGrowthAt: 0,
    preTokenAt: 0,
    lastIdleTickAt: 0,
    seedSliceMs: 0,
    activeStreamMs: 0,
    completedBurstsMs: 0,
    burstStartAt: 0,
    burstLastAt: 0,
    burstFirstDelta: 0,
    burstRestTokens: 0,
    burstTicks: 0,
    burstPreGapMs: 0,
    burstClosed: false,
    observedDecodeRate: 0,
    lastSparkAt: 0,
    turnStartFloatTok: 0,
    prevFloatTok: 0,
    prevRawFloatTok: 0,
    highWaterBubbleTok: 0,
    bankedTurnTokens: 0,
    collapseBankStack: [],
    lastCollapseBank: null,
    activeRespEl: null,
    prevRespCount: 0,
    prevUserCount: 0,
    firstUserNorm: "",
    unconfirmedGrowthTicks: 0,
    unconfirmedFirstTok: 0,
    growthTicks: 0,
    tpsWindow: [],
    wasGenerating: false,
    dirty: false,
  };
}

/**
 * Sanitizes a persisted telemetry record and strips bogus legacy hydration spikes.
 */
function sanitizeTelemetryRecord(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  let samples = Array.isArray(src.samples)
    ? src.samples
        .filter((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 900)
        .slice(-24)
        .map((n) => Math.round(n))
    : [];

  const history = Array.isArray(src.history)
    ? src.history
        .filter((h) => h && typeof h === "object")
        .map((h) => {
          const avgTps = telToNonNegInt(h.avgTps);
          const peakTps = telToNonNegInt(h.peakTps);
          const durSec = telToNonNegFloat(h.durSec);
          const item = {
            model: typeof h.model === "string" ? h.model.slice(0, 96) : "",
            tokens: telToNonNegInt(h.tokens),
            exactOutputTokens: telToNonNegInt(h.exactOutputTokens),
            exactVisibleTokens: telToNonNegInt(h.exactVisibleTokens),
            exact: Boolean(h.exact),
            durSec,
            decodeSec: telToNonNegFloat(h.decodeSec != null ? h.decodeSec : durSec),
            avgTps,
            peakTps,
            at: typeof h.at === "string" ? h.at.slice(0, 20) : "",
          };
          const tid = telToNonNegInt(h.turnId);
          if (tid > 0) item.turnId = tid;
          const fam = typeof h.finalizedAtMs === "number" && Number.isFinite(h.finalizedAtMs) && h.finalizedAtMs > 0
            ? Math.round(h.finalizedAtMs)
            : 0;
          if (fam > 0) item.finalizedAtMs = fam;
          return item;
        })
        .filter((h) => !telIsBogusSpikeEntry(h))
        .slice(0, 8)
        .map((h) => {
          h.peakTps = Math.max(h.peakTps, h.avgTps);
          return h;
        })
    : [];

  let lastAvgTps = telToNonNegInt(src.lastAvgTps);
  let peakTps = telToNonNegInt(src.peakTps);
  let lastDurSec = telToNonNegFloat(src.lastDurSec);
  const respTokens = telToNonNegInt(src.respTokens);

  const hasBogusMetric =
    lastAvgTps >= 500 ||
    peakTps >= 900 ||
    (lastDurSec > 0 && lastDurSec <= 0.3 && respTokens <= 10 && lastAvgTps >= 20);

  if (hasBogusMetric) {
    lastAvgTps = history[0] ? history[0].avgTps : 0;
    lastDurSec = history[0] ? history[0].durSec : 0;
    peakTps = history.reduce((mx, it) => Math.max(mx, it.peakTps || 0), 0);
    samples = samples.filter((n) => n < 500);
    if (samples.length === 0 && lastAvgTps > 0) {
      samples = [lastAvgTps];
    }
  }

  peakTps = Math.max(peakTps, lastAvgTps);
  const lastDecodeSec = hasBogusMetric
    ? telToNonNegFloat(history[0] && history[0].decodeSec != null ? history[0].decodeSec : lastDurSec)
    : telToNonNegFloat(src.lastDecodeSec != null ? src.lastDecodeSec : lastDurSec);

  return {
    lastAvgTps,
    peakTps,
    lastDurSec,
    lastDecodeSec,
    lastThinkingSec: telToNonNegFloat(src.lastThinkingSec),
    respTokens,
    chatTokens: telToNonNegInt(src.chatTokens),
    exactRespTokens: telToNonNegInt(src.exactRespTokens),
    exactVisibleTokens: telToNonNegInt(src.exactVisibleTokens),
    exactContextTokens: telToNonNegInt(src.exactContextTokens),
    exactCacheTokens: telToNonNegInt(src.exactCacheTokens),
    contextLabel: typeof src.contextLabel === "string" ? src.contextLabel.slice(0, 48) : "",
    modelName: typeof src.modelName === "string" ? src.modelName.slice(0, 96) : "",
    samples,
    history,
  };
}

function telNowHiRes() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function telFormatTimeAt(nowFn) {
  const ts = typeof nowFn === "function" ? nowFn() : Date.now();
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }).slice(0, 20);
  } catch (_e) {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
}

function telEnsureArrays(tel) {
  if (!Array.isArray(tel.samples)) tel.samples = [];
  if (!Array.isArray(tel.history)) tel.history = [];
  if (!Array.isArray(tel.tpsWindow)) tel.tpsWindow = [];
}

function telSyncMetadataFromSnap(tel, snap) {
  if (snap.modelName) tel.modelName = snap.modelName;
  if (snap.contextLabel) tel.contextLabel = snap.contextLabel;
  if (typeof snap.chatTokens === "number" && Number.isFinite(snap.chatTokens)) {
    tel.chatTokens = Math.max(0, Math.round(snap.chatTokens));
  }
  if (snap.firstUserNorm) tel.firstUserNorm = snap.firstUserNorm;
}

function telPushSparkSample(tel, val, hiNow) {
  const clean = typeof val === "number" && Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
  tel.samples.push(clean);
  if (tel.samples.length > 24) tel.samples.shift();
  tel.lastSparkAt = hiNow;
}

/**
 * Computes pure generation decode duration (ms) for the currently active burst,
 * excluding TTFT/thinking before the burst and inferring the opening chunk's decode
 * slice from the burst's own observed intra-burst decode rate `burstRestTokens / span`.
 */
function telComputeBurstDurationMs(tel) {
  const ticks = Number(tel.burstTicks) || 0;
  if (ticks <= 0) return 0;

  const firstTok = Math.max(0, Number(tel.burstFirstDelta) || 0);
  const restTok = Math.max(0, Number(tel.burstRestTokens) || 0);
  const preGap = Math.max(0, Number(tel.burstPreGapMs) || 0);

  if (ticks >= 2) {
    const spanMs = Math.max(0, (Number(tel.burstLastAt) || 0) - (Number(tel.burstStartAt) || 0));
    if (spanMs >= 150 && restTok >= 1.5) {
      const intraRate = Math.min(450, Math.max(4, restTok / (spanMs / 1000)));
      const estFirstMs = firstTok > 0
        ? Math.min(1200, Math.max(20, (firstTok / intraRate) * 1000))
        : 0;
      let firstSliceMs = estFirstMs;
      if (preGap > 0 && preGap < firstSliceMs) {
        const batchFloorMs = firstTok >= 8 ? Math.min(600, estFirstMs * 0.5) : 20;
        firstSliceMs = Math.max(20, batchFloorMs, preGap);
      }
      return spanMs + firstSliceMs;
    }
    const shortSeed = preGap > 0 && preGap <= 600 ? Math.max(80, preGap) : 160;
    return Math.max(180, spanMs + shortSeed);
  }

  // Single-tick burst (`ticks === 1`)
  const knownRate = Number(tel.observedDecodeRate) || 0;
  if (knownRate >= 4 && firstTok > 0) {
    const estMs = Math.min(2000, Math.max(60, (firstTok / knownRate) * 1000));
    const singleFloorMs = firstTok >= 8 ? Math.min(800, estMs * 0.5) : 60;
    return preGap > 0 && preGap < estMs ? Math.max(60, singleFloorMs, preGap) : estMs;
  }
  if (preGap > 0 && preGap <= 2000) {
    return Math.max(80, preGap);
  }
  return Math.min(800, Math.max(180, Number(tel.seedSliceMs) || 220));
}

/**
 * Closes and banks the active streaming burst before a tool-wait / thinking pause.
 */
function telCloseActiveBurst(tel) {
  const ticks = Number(tel.burstTicks) || 0;
  if (ticks <= 0 || tel.burstClosed) return;

  const burstMs = telComputeBurstDurationMs(tel);
  tel.completedBurstsMs = Math.max(0, Number(tel.completedBurstsMs) || 0) + burstMs;

  if (ticks >= 2) {
    const spanMs = Math.max(0, (Number(tel.burstLastAt) || 0) - (Number(tel.burstStartAt) || 0));
    const restTok = Math.max(0, Number(tel.burstRestTokens) || 0);
    if (spanMs >= 150 && restTok >= 1.5) {
      const rate = Math.min(450, Math.max(4, restTok / (spanMs / 1000)));
      tel.observedDecodeRate = tel.observedDecodeRate > 0
        ? tel.observedDecodeRate * 0.35 + rate * 0.65
        : rate;
    }
  }

  tel.burstStartAt = 0;
  tel.burstLastAt = 0;
  tel.burstFirstDelta = 0;
  tel.burstRestTokens = 0;
  tel.burstTicks = 0;
  tel.burstPreGapMs = 0;
  tel.burstClosed = true;
  tel.activeStreamMs = tel.completedBurstsMs;
  tel.seedSliceMs = 0;
}

function telTotalPureDecodeMs(tel) {
  const bankedMs = Math.max(0, Number(tel.completedBurstsMs) || 0);
  const activeMs = tel.burstClosed ? 0 : telComputeBurstDurationMs(tel);
  const sum = bankedMs + activeMs;
  if (sum > 0) return sum;
  return Math.max(0, (Number(tel.activeStreamMs) || 0) + (Number(tel.seedSliceMs) || 0));
}

function telResetTurnAccumulators(tel, baselineTok, hiNow) {
  tel.currentTps = 0;
  tel.lastActiveTps = 0;
  tel.tpsWindow = [];
  tel.phase = "idle";
  tel.isGenerating = false;
  tel.wasGenerating = false;
  tel.turnStartMs = 0;
  tel.firstGrowthAt = 0;
  tel.lastGrowthAt = 0;
  tel.seedSliceMs = 0;
  tel.activeStreamMs = 0;
  tel.completedBurstsMs = 0;
  tel.burstStartAt = 0;
  tel.burstLastAt = 0;
  tel.burstFirstDelta = 0;
  tel.burstRestTokens = 0;
  tel.burstTicks = 0;
  tel.burstPreGapMs = 0;
  tel.burstClosed = false;
  tel.observedDecodeRate = 0;
  tel.lastSparkAt = 0;
  tel.growthTicks = 0;
  tel.bankedTurnTokens = 0;
  tel.collapseBankStack = [];
  tel.lastCollapseBank = null;
  tel.unconfirmedGrowthTicks = 0;
  tel.unconfirmedFirstTok = 0;
  tel.activeRespEl = null;
  tel.preTokenAt = hiNow;
  tel.lastIdleTickAt = hiNow;
  tel.prevFloatTok = baselineTok;
  tel.prevRawFloatTok = baselineTok;
  tel.turnStartFloatTok = baselineTok;
  tel.highWaterBubbleTok = baselineTok;
}

/**
 * Stateful telemetry engine with WeakMap message-token cache, multi-burst pure-decode TPS
 * (excluding TTFT, thinking waits, and inter-step tool execution pauses), multi-bubble banking,
 * hydration/2-step guards, and exact transcript BPE reconciliation.
 */
function createTelemetryEngine(options = {}) {
  const opts = options && typeof options === "object" ? options : {};
  const userMsgCache = new WeakMap();
  const completedRespCache = new WeakMap();
  const COMPLETED_RECHECK_MS = typeof opts.completedRecheckMs === "number" && opts.completedRecheckMs >= 0
    ? opts.completedRecheckMs
    : 1500;
  let internalDomVersion = 0;

  function resolveDomVersion(explicitVersion) {
    if (explicitVersion !== undefined && explicitVersion !== null) return explicitVersion;
    if (typeof opts.getDomVersion === "function") {
      try {
        const v = opts.getDomVersion();
        if (v !== undefined && v !== null) return v;
      } catch {}
    }
    return undefined;
  }

  function isLiveBrowserNode(node) {
    return typeof Node === "function" && node instanceof Node;
  }

  function readCheapTextLen(node) {
    // O(1) length check for single-Text-node elements (avoids allocating concatenated subtree string)
    if (node.childNodes && node.childNodes.length === 1) {
      const fc = node.firstChild || node.childNodes[0];
      if (fc && fc.nodeType === 3 && typeof fc.length === "number") {
        return fc.length;
      }
    }
    return typeof node.textContent === "string" ? node.textContent.length : -1;
  }

  function readNodeVisSig(root) {
    if (!root || typeof root !== "object") return "";
    const parts = [];
    const stack = [root];
    let visited = 0;
    let totalElChildren = 0;
    while (stack.length > 0 && visited < 48) {
      const cur = stack.pop();
      if (!cur || cur.nodeType !== 1) continue;
      visited += 1;
      const h = cur.hidden === true || (typeof cur.getAttribute === "function" && cur.getAttribute("hidden") !== null) ? 1 : 0;
      const ah = typeof cur.getAttribute === "function" && cur.getAttribute("aria-hidden") === "true" ? 2 : 0;
      const st = cur.style;
      const dn = st && st.display === "none" ? 4 : 0;
      const vh = st && st.visibility === "hidden" ? 8 : 0;
      const openBit = String(cur.tagName || "").toUpperCase() === "DETAILS" && (cur.open === true || (typeof cur.hasAttribute === "function" && cur.hasAttribute("open"))) ? 16 : 0;
      const flags = h | ah | dn | vh | openBit;
      if (flags !== 0) parts.push(`${visited}:${flags}`);
      const cn = cur.childNodes;
      if (cn && cn.length > 0) {
        totalElChildren += cn.length;
        for (let i = cn.length - 1; i >= 0 && stack.length < 64; i -= 1) {
          if (cn[i] && cn[i].nodeType === 1) stack.push(cn[i]);
        }
      }
    }
    let tailSig = "";
    if (typeof root.querySelectorAll === "function") {
      try {
        const keyNodes = root.querySelectorAll("details, [data-markdown-root]");
        if (keyNodes && keyNodes.length > 0) {
          let openMask = 0;
          for (let k = 0; k < keyNodes.length && k < 24; k += 1) {
            const kn = keyNodes[k];
            if (!kn) continue;
            const isOpen = kn.open === true || (typeof kn.hasAttribute === "function" && kn.hasAttribute("open"));
            const isHid = kn.hidden === true || (kn.style && kn.style.display === "none");
            if (isOpen) openMask |= (1 << (k % 24));
            if (isHid) parts.push(`k${k}:h`);
          }
          tailSig = `|k${keyNodes.length}:${openMask}`;
        }
      } catch (_e) {}
    }
    return `${visited}:${totalElChildren}|${parts.join(",")}${tailSig}`;
  }

  function readCheapTextSnapshot(node) {
    if (!node || typeof node !== "object") return { rawLen: -1, textEdge: "" };
    if (node.childNodes && node.childNodes.length === 1) {
      const fc = node.firstChild || node.childNodes[0];
      if (fc && fc.nodeType === 3 && typeof fc.nodeValue === "string") {
        const s = fc.nodeValue;
        return {
          rawLen: s.length,
          textEdge: s.length <= 32 ? s : `${s.slice(0, 16)}\u0000${s.slice(-16)}`,
        };
      }
    }
    if (typeof node.textContent === "string") {
      const s = node.textContent;
      return {
        rawLen: s.length,
        textEdge: s.length <= 32 ? s : `${s.slice(0, 16)}\u0000${s.slice(-16)}`,
      };
    }
    return { rawLen: -1, textEdge: "" };
  }

  function readNodeShape(node) {
    const cn = node.childNodes;
    const childLen = cn && typeof cn.length === "number" ? cn.length : -1;
    const first = node.firstChild !== undefined ? node.firstChild : (cn && childLen > 0 ? cn[0] : null);
    const last = node.lastChild !== undefined ? node.lastChild : (cn && childLen > 0 ? cn[childLen - 1] : null);
    return { childLen, first, last, visSig: readNodeVisSig(node) };
  }

  function countSingleCachedNode(node, cache, domVer, nowMs, extractFn) {
    const cached = cache.get(node);
    const hasDomVer = domVer !== undefined;
    let shape = null;
    const getShape = () => (shape || (shape = readNodeShape(node)));
    if (cached !== undefined) {
      if (hasDomVer && cached.domVer === domVer && cached.internalVer === internalDomVersion) {
        return cached.tok;
      }
      if (cached.internalVer === internalDomVersion && isLiveBrowserNode(node) && COMPLETED_RECHECK_MS > 0) {
        const s = getShape();
        if (
          s.childLen === cached.childLen &&
          s.first === cached.first &&
          s.last === cached.last &&
          s.visSig === cached.visSig &&
          (nowMs - cached.checkedAt) < COMPLETED_RECHECK_MS
        ) {
          if (hasDomVer) cached.domVer = domVer;
          return cached.tok;
        }
      }
    }
    const { rawLen, textEdge } = readCheapTextSnapshot(node);
    const s = getShape();
    if (
      cached !== undefined &&
      rawLen >= 0 &&
      cached.len === rawLen &&
      cached.internalVer === internalDomVersion &&
      s.childLen === cached.childLen &&
      s.first === cached.first &&
      s.last === cached.last &&
      s.visSig === cached.visSig &&
      textEdge === cached.textEdge
    ) {
      cached.checkedAt = nowMs;
      if (hasDomVer) cached.domVer = domVer;
      return cached.tok;
    }
    const tok = estimateTokens(extractFn(node));
    cache.set(node, {
      len: rawLen,
      tok,
      domVer: hasDomVer ? domVer : undefined,
      internalVer: internalDomVersion,
      childLen: s.childLen,
      first: s.first,
      last: s.last,
      visSig: s.visSig,
      textEdge,
      checkedAt: nowMs,
    });
    return tok;
  }

  function countSingleUserMsg(u, domVer, nowMs) {
    if (!u || typeof u !== "object") return 0;
    return countSingleCachedNode(
      u,
      userMsgCache,
      domVer,
      nowMs,
      (el) => (telIsElementNode(el) ? extractVisibleResponseText(el) : (typeof el.textContent === "string" ? el.textContent : ""))
    );
  }

  function countSingleResponse(r, activeLast, precomputedLastRespTok, domVer, nowMs) {
    if (!r) return 0;
    if (r === activeLast) {
      if (typeof precomputedLastRespTok === "number" && Number.isFinite(precomputedLastRespTok) && precomputedLastRespTok >= 0) {
        return Math.round(precomputedLastRespTok);
      }
      return estimateTokens(extractVisibleResponseText(r));
    }
    if (typeof r === "object") {
      return countSingleCachedNode(r, completedRespCache, domVer, nowMs, extractVisibleResponseText);
    }
    return 0;
  }

  function invalidateMessageCache(node) {
    if (node && typeof node === "object") {
      userMsgCache.delete(node);
      completedRespCache.delete(node);
      return;
    }
    internalDomVersion += 1;
  }

  function countChatTokens(userMsgs, responses, lastResp, precomputedLastRespTok, domVersion) {
    const domVer = resolveDomVersion(domVersion);
    const nowMs = typeof opts.now === "function" ? opts.now() : Date.now();
    let total = 0;
    if (userMsgs && typeof userMsgs.length === "number") {
      for (let i = 0; i < userMsgs.length; i += 1) {
        total += countSingleUserMsg(userMsgs[i], domVer, nowMs);
      }
    }
    if (responses && typeof responses.length === "number") {
      const activeLast = lastResp === undefined && responses.length > 0
        ? responses[responses.length - 1]
        : lastResp;
      for (let i = 0; i < responses.length; i += 1) {
        total += countSingleResponse(responses[i], activeLast, precomputedLastRespTok, domVer, nowMs);
      }
    }
    return total;
  }

  function finalizeTurn(tel, effectiveTok, snap, hiNow, unknownModelLabel, trackHistory) {
    const banked = tel.bankedTurnTokens > 0 ? tel.bankedTurnTokens : 0;
    const totalGained = banked + Math.max(0, effectiveTok - (tel.turnStartFloatTok || 0));

    let entry = null;
    if (totalGained >= 2 && (tel.growthTicks >= 2 || totalGained >= 6)) {
      const singleTick = (tel.growthTicks || 0) <= 1;
      const pureDecodeMs = telTotalPureDecodeMs(tel);
      const rawSec = pureDecodeMs / 1000;
      const durSec = Math.max(singleTick ? 0.45 : 0.18, rawSec);
      const rawAvg = totalGained / durSec;
      const avgTps = Number.isFinite(rawAvg) && rawAvg > 0
        ? Math.min(480, Math.max(1, Math.round(rawAvg)))
        : 0;
      const isHydrationSpike = (singleTick && avgTps > 200) || avgTps <= 0;

      if (!isHydrationSpike) {
        const durRounded = Number(durSec.toFixed(2));
        const snapThinking =
          typeof snap.thinkingSec === "number" && Number.isFinite(snap.thinkingSec) && snap.thinkingSec > 0
            ? snap.thinkingSec
            : 0;
        const elapsedThinking =
          tel.firstGrowthAt > tel.turnStartMs && tel.turnStartMs > 0
            ? Number(((tel.firstGrowthAt - tel.turnStartMs) / 1000).toFixed(2))
            : 0;

        tel.lastAvgTps = avgTps;
        tel.lastDurSec = durRounded;
        tel.lastDecodeSec = durRounded;
        tel.lastThinkingSec = snapThinking || elapsedThinking;
        tel.peakTps = Math.max(tel.peakTps || 0, avgTps);
        if (tel.samples.length === 0 && avgTps > 0) {
          tel.samples.push(avgTps);
        }

        tel.lastFinalizedTurnId = (tel.lastFinalizedTurnId || 0) + 1;
        const finalizedAtMs = typeof opts.now === "function" ? opts.now() : Date.now();
        entry = {
          turnId: tel.lastFinalizedTurnId,
          finalizedAtMs,
          model: tel.modelName || snap.modelName || unknownModelLabel || "Unknown",
          tokens: Math.max(1, Math.round(totalGained)),
          exactOutputTokens: 0,
          exactVisibleTokens: 0,
          exact: false,
          durSec: durRounded,
          decodeSec: durRounded,
          avgTps,
          peakTps: tel.peakTps,
          at: typeof opts.formatTime === "function" ? opts.formatTime() : telFormatTimeAt(opts.now),
        };

        if (trackHistory !== false) {
          tel.history.unshift(entry);
          if (tel.history.length > 8) tel.history.length = 8;
        }
        tel.dirty = true;
      }
    }

    telResetTurnAccumulators(tel, effectiveTok, hiNow);
    return entry;
  }

  function updateStreamingMetrics(tel, effectiveTok, delta, idleSinceGrowth, hiNow, gapSinceLastGrowth) {
    const totalGained = (tel.bankedTurnTokens || 0) + Math.max(0, effectiveTok - (tel.turnStartFloatTok || 0));

    if (delta > 0) {
      tel.tpsWindow.push({ t: hiNow, tok: totalGained });
      let dropIdx = 0;
      while (dropIdx < tel.tpsWindow.length && hiNow - tel.tpsWindow[dropIdx].t > 1600) {
        dropIdx += 1;
      }
      if (dropIdx > 0) tel.tpsWindow.splice(0, dropIdx);

      const winLen = tel.tpsWindow.length;
      const spanMs = winLen >= 2 ? (tel.tpsWindow[winLen - 1].t - tel.tpsWindow[0].t) : 0;
      const pureDecodeSec = Math.max(0.25, telTotalPureDecodeMs(tel) / 1000);
      const cumTps = Math.min(350, Math.max(0, totalGained / pureDecodeSec));

      let instTps;
      if (spanMs >= 160) {
        const first = tel.tpsWindow[0];
        const last = tel.tpsWindow[winLen - 1];
        const windowTps = Math.min(400, Math.max(0, (last.tok - first.tok) / (spanMs / 1000)));
        instTps = windowTps * 0.72 + cumTps * 0.28;
      } else if (winLen === 1 && tel.observedDecodeRate > 0 && gapSinceLastGrowth > TEL_BURST_GAP_MS) {
        instTps = tel.observedDecodeRate * 0.65 + cumTps * 0.35;
      } else {
        instTps = Math.min(320, cumTps);
      }

      const prevTps = tel.currentTps > 0 ? tel.currentTps : 0;
      const rawSmoothed = prevTps > 0 ? prevTps * 0.35 + instTps * 0.65 : instTps;
      const smoothed = Number.isFinite(rawSmoothed) ? Math.round(rawSmoothed) : 0;
      tel.currentTps = Math.max(0, Math.min(450, smoothed));
      tel.lastActiveTps = tel.currentTps;

      if ((tel.growthTicks >= 2 && totalGained >= 4) || (tel.growthTicks === 1 && totalGained >= 6 && tel.currentTps <= 200)) {
        tel.peakTps = Math.max(tel.peakTps || 0, tel.currentTps);
      }
      if (!tel.lastSparkAt || hiNow - tel.lastSparkAt >= 350) {
        telPushSparkSample(tel, tel.currentTps, hiNow);
      }
      tel.dirty = true;
    } else if (tel.currentTps > 0 && idleSinceGrowth > 450) {
      const baseTps = tel.lastActiveTps > 0 ? tel.lastActiveTps : tel.currentTps;
      const decayed = Math.round(baseTps * Math.exp(-(idleSinceGrowth - 450) / 1200));
      tel.currentTps = Number.isFinite(decayed) && decayed >= 1 ? decayed : 0;
      if (tel.firstGrowthAt && (!tel.lastSparkAt || hiNow - tel.lastSparkAt >= 350)) {
        telPushSparkSample(tel, tel.currentTps, hiNow);
      }
    }

    tel.phase = tel.firstGrowthAt && idleSinceGrowth <= 1100 ? "streaming" : "thinking";
    tel.prevFloatTok = effectiveTok;
  }

  function commitSnapCounters(tel, snap, snapRespCount, snapUserCount, snapRespTokens, snapRawFloatTok) {
    tel.activeRespEl = snap.lastResp || null;
    tel.prevRespCount = snapRespCount;
    tel.prevUserCount = snapUserCount;
    tel.respTokens = snapRespTokens;
    if (typeof snapRawFloatTok === "number" && Number.isFinite(snapRawFloatTok)) {
      tel.prevRawFloatTok = snapRawFloatTok;
    }
  }

  function handleIdleGrowthGuard(tel, snap, effectiveTok, snapFloatTok, hiNow, hydrationIgnoreUntil, counts) {
    if (snap.isGenerating || tel.wasGenerating) {
      tel.unconfirmedGrowthTicks = 0;
      tel.unconfirmedFirstTok = 0;
      return false;
    }

    const rawDelta = effectiveTok - (tel.prevFloatTok || 0);
    if (rawDelta > 0) {
      const isHydrationDump =
        hiNow < hydrationIgnoreUntil ||
        (tel.prevRespCount === 0 && effectiveTok > 12) ||
        rawDelta > 50;
      if (isHydrationDump) {
        tel.prevFloatTok = effectiveTok;
        tel.highWaterBubbleTok = effectiveTok;
        tel.turnStartFloatTok = effectiveTok;
        tel.preTokenAt = hiNow;
        tel.lastIdleTickAt = hiNow;
        tel.unconfirmedGrowthTicks = 0;
        tel.unconfirmedFirstTok = 0;
        tel.phase = "idle";
        tel.isGenerating = false;
        tel.wasGenerating = false;
        commitSnapCounters(tel, snap, counts.resp, counts.user, counts.respTok, snapFloatTok);
        return true;
      }

      if ((tel.unconfirmedGrowthTicks || 0) === 0) {
        tel.unconfirmedGrowthTicks = 1;
        tel.unconfirmedFirstTok = effectiveTok;
        tel.prevFloatTok = effectiveTok;
        tel.preTokenAt = hiNow;
        tel.lastIdleTickAt = hiNow;
        tel.phase = "idle";
        tel.isGenerating = false;
        commitSnapCounters(tel, snap, counts.resp, counts.user, counts.respTok, snapFloatTok);
        return true;
      }

      if (effectiveTok <= (tel.unconfirmedFirstTok || 0)) {
        tel.unconfirmedGrowthTicks = 0;
        tel.unconfirmedFirstTok = 0;
        tel.turnStartFloatTok = effectiveTok;
        tel.prevFloatTok = effectiveTok;
        tel.phase = "idle";
        tel.isGenerating = false;
        commitSnapCounters(tel, snap, counts.resp, counts.user, counts.respTok, snapFloatTok);
        return true;
      }

      tel.unconfirmedGrowthTicks = 0;
      tel.unconfirmedFirstTok = 0;
      tel.turnStartFloatTok = tel.prevFloatTok;
      return false;
    }

    if ((tel.unconfirmedGrowthTicks || 0) > 0 && effectiveTok <= (tel.unconfirmedFirstTok || 0)) {
      tel.unconfirmedGrowthTicks = 0;
      tel.unconfirmedFirstTok = 0;
      tel.turnStartFloatTok = effectiveTok;
      tel.prevFloatTok = effectiveTok;
      tel.phase = "idle";
      tel.isGenerating = false;
      commitSnapCounters(tel, snap, counts.resp, counts.user, counts.respTok, snapFloatTok);
      return true;
    }

    tel.unconfirmedGrowthTicks = 0;
    tel.unconfirmedFirstTok = 0;
    return false;
  }

  function processTick(params) {
    const p = params && typeof params === "object" ? params : {};
    const tel = p.tel;
    if (!tel || typeof tel !== "object") {
      return { canceled: false, finalizedTurn: null, flushNeeded: false };
    }
    telEnsureArrays(tel);

    const snap = p.snap && typeof p.snap === "object" ? p.snap : {};
    const hiNow = typeof p.hiNow === "number" && Number.isFinite(p.hiNow) ? p.hiNow : telNowHiRes();
    const hydrationIgnoreUntil =
      typeof p.hydrationIgnoreUntil === "number" && Number.isFinite(p.hydrationIgnoreUntil)
        ? p.hydrationIgnoreUntil
        : 0;
    const lastCancelClickAt =
      typeof p.lastCancelClickAt === "number" && Number.isFinite(p.lastCancelClickAt)
        ? p.lastCancelClickAt
        : 0;
    const unknownModelLabel =
      typeof p.unknownModelLabel === "string" && p.unknownModelLabel ? p.unknownModelLabel : "Unknown";
    const trackHistory = p.trackHistory !== false;

    const snapFloatTok =
      typeof snap.respFloatTok === "number" && Number.isFinite(snap.respFloatTok) && snap.respFloatTok > 0
        ? snap.respFloatTok
        : 0;
    const snapRespCount =
      typeof snap.respCount === "number" && Number.isFinite(snap.respCount) ? Math.max(0, snap.respCount) : 0;
    const snapUserCount =
      typeof snap.userMsgCount === "number" && Number.isFinite(snap.userMsgCount) ? Math.max(0, snap.userMsgCount) : 0;
    const snapRespTokens =
      typeof snap.respTokens === "number" && Number.isFinite(snap.respTokens)
        ? Math.max(0, Math.round(snap.respTokens))
        : (snapFloatTok > 0 ? Math.max(1, Math.round(snapFloatTok)) : 0);
    const counts = { resp: snapRespCount, user: snapUserCount, respTok: snapRespTokens };

    telSyncMetadataFromSnap(tel, snap);

    // 1. Cancel detection: explicit cancel click, full DOM reset, or non-streaming rewind (never on virtualized DOM shrink mid-stream)
    const cancelClicked =
      (tel.wasGenerating || tel.isGenerating) &&
      lastCancelClickAt > 0 &&
      hiNow >= lastCancelClickAt &&
      hiNow - lastCancelClickAt < 2500;
    const domResetToEmpty = snapRespCount === 0 && (tel.prevRespCount || 0) > 0;
    const domShrankWithoutActiveSameBubble = Boolean(
      !snap.hasCancelBtn &&
      !snap.isGenerating &&
      (snapRespCount < (tel.prevRespCount || 0) || snapUserCount < (tel.prevUserCount || 0)) &&
      (!snap.lastResp || snap.lastResp !== tel.activeRespEl)
    );
    const wasCanceled = Boolean(cancelClicked || domResetToEmpty || domShrankWithoutActiveSameBubble);

    if (wasCanceled) {
      telResetTurnAccumulators(tel, snapFloatTok, hiNow);
      commitSnapCounters(tel, snap, snapRespCount, snapUserCount, snapRespTokens, snapFloatTok);
      return { canceled: true, finalizedTurn: null, flushNeeded: false };
    }

    // 2. New response bubble detection (turn boundary vs active multi-bubble tool-call turn)
    let pendingFinalizedTurn = null;
    const newRespAppeared = Boolean(
      snap.lastResp &&
      tel.activeRespEl &&
      snap.lastResp !== tel.activeRespEl &&
      (snapRespCount !== (tel.prevRespCount || 0) ||
        snapFloatTok + 2 < (tel.prevFloatTok || 0) ||
        Boolean(snap.isGenerating) ||
        Boolean(snap.hasCancelBtn))
    );

    if (newRespAppeared) {
      if (!tel.wasGenerating || (!snap.hasCancelBtn && !snap.isGenerating && telTotalPureDecodeMs(tel) > 0)) {
        if (tel.wasGenerating) {
          pendingFinalizedTurn = finalizeTurn(
            tel,
            tel.highWaterBubbleTok || 0,
            snap,
            hiNow,
            unknownModelLabel,
            trackHistory
          );
        }
        telResetTurnAccumulators(tel, 0, hiNow);
      } else {
        tel.bankedTurnTokens =
          (tel.bankedTurnTokens || 0) +
          Math.max(0, (tel.highWaterBubbleTok || 0) - (tel.turnStartFloatTok || 0));
        // If the new post-tool response bubble appeared empty (Step 2 thinking), close & bank Burst 1 immediately
        if (snapFloatTok === 0) {
          telCloseActiveBurst(tel);
          tel.lastIdleTickAt = hiNow;
        }
        tel.prevFloatTok = 0;
        tel.prevRawFloatTok = 0;
        tel.turnStartFloatTok = 0;
        tel.highWaterBubbleTok = 0;
        tel.collapseBankStack = [];
        tel.lastCollapseBank = null;
        tel.wasGenerating = true;
      }
      tel.activeRespEl = snap.lastResp;
    } else if (snap.lastResp) {
      tel.activeRespEl = snap.lastResp;
    }

    // 3. Segment-collapse rebase with bounded LIFO re-expand stack to avoid double-counting sequential collapse dips
    const MAX_COLLAPSE_BANK_STACK = 8;
    const collapseStack = Array.isArray(tel.collapseBankStack)
      ? tel.collapseBankStack
      : (tel.lastCollapseBank ? [tel.lastCollapseBank] : []);
    const prevRaw = typeof tel.prevRawFloatTok === "number" ? tel.prevRawFloatTok : (tel.prevFloatTok || 0);
    const findClosestCollapseIdx = (remDelta, curTok) => {
      let bestIdx = -1;
      let bestDiff = Infinity;
      for (let i = collapseStack.length - 1; i >= 0; i -= 1) {
        const entry = collapseStack[i];
        if (!entry) continue;
        const entryDrop = Math.max(0, (entry.preHigh || 0) - (entry.postLow || 0));
        const minJump = Math.max(4, entryDrop * 0.7);
        if (remDelta < minJump) continue;
        const matchesDelta = entryDrop > 0 && Math.abs(remDelta - entryDrop) <= Math.max(4, entryDrop * 0.3);
        const matchesRestore = curTok >= entry.preHigh - 4;
        if (!matchesDelta && !matchesRestore) continue;
        const diff = Math.abs(remDelta - entryDrop);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      return bestIdx;
    };
    let remJumpDelta = snapFloatTok - prevRaw;
    let matchIdx = (
      !newRespAppeared &&
      collapseStack.length > 0 &&
      (snap.isGenerating || snap.hasCancelBtn || tel.wasGenerating) &&
      remJumpDelta >= 4
    ) ? findClosestCollapseIdx(remJumpDelta, snapFloatTok) : -1;
    if (matchIdx !== -1) {
      while (matchIdx !== -1) {
        const entry = collapseStack.splice(matchIdx, 1)[0];
        const entryDrop = Math.max(0, (entry.preHigh || 0) - (entry.postLow || 0));
        tel.bankedTurnTokens = Math.max(0, (tel.bankedTurnTokens || 0) - entry.banked);
        tel.turnStartFloatTok = entry.turnStart <= snapFloatTok ? entry.turnStart : Math.min(tel.turnStartFloatTok || 0, snapFloatTok);
        tel.highWaterBubbleTok = Math.max(entry.preHigh, snapFloatTok);
        remJumpDelta = Math.max(0, remJumpDelta - entryDrop);
        if (remJumpDelta < 4 || collapseStack.length === 0) break;
        matchIdx = findClosestCollapseIdx(remJumpDelta, snapFloatTok);
      }
      tel.prevFloatTok = snapFloatTok;
      tel.collapseBankStack = collapseStack;
      tel.lastCollapseBank = collapseStack.length > 0 ? collapseStack[collapseStack.length - 1] : null;
    } else if (
      !newRespAppeared &&
      (snap.isGenerating || snap.hasCancelBtn || tel.wasGenerating) &&
      snapFloatTok + 4 < (tel.highWaterBubbleTok || 0) &&
      snapFloatTok < prevRaw - 4
    ) {
      const prevHigh = tel.highWaterBubbleTok || 0;
      const prevTurnStart = tel.turnStartFloatTok || 0;
      let deltaBanked = 0;
      if (tel.wasGenerating) {
        deltaBanked = Math.max(0, prevHigh - prevTurnStart);
        tel.bankedTurnTokens = (tel.bankedTurnTokens || 0) + deltaBanked;
      }
      if (deltaBanked > 0) {
        collapseStack.push({ preHigh: prevHigh, postLow: snapFloatTok, banked: deltaBanked, turnStart: prevTurnStart });
        while (collapseStack.length > MAX_COLLAPSE_BANK_STACK) {
          collapseStack.shift();
        }
      } else if (collapseStack.length > 0) {
        collapseStack[collapseStack.length - 1].postLow = Math.min(collapseStack[collapseStack.length - 1].postLow, snapFloatTok);
      }
      tel.collapseBankStack = collapseStack;
      tel.lastCollapseBank = collapseStack.length > 0 ? collapseStack[collapseStack.length - 1] : null;
      tel.highWaterBubbleTok = snapFloatTok;
      tel.turnStartFloatTok = snapFloatTok;
      tel.prevFloatTok = snapFloatTok;
    }

    const effectiveTok = Math.max(tel.highWaterBubbleTok || 0, snapFloatTok);
    tel.highWaterBubbleTok = effectiveTok;

    // 4. Hydration & unconfirmed 2-step growth guard when idle
    if (handleIdleGrowthGuard(tel, snap, effectiveTok, snapFloatTok, hiNow, hydrationIgnoreUntil, counts)) {
      return {
        canceled: false,
        finalizedTurn: pendingFinalizedTurn,
        flushNeeded: Boolean(pendingFinalizedTurn),
      };
    }

    // 5. Self-heal if caller promoted a brand-new chat on Turn 1 before delegating to processTick
    if (tel.wasGenerating && tel.firstGrowthAt > 0 && (tel.burstTicks || 0) === 0 && (tel.completedBurstsMs || 0) === 0 && !tel.burstClosed) {
      const priorGained = Math.max(0, (tel.prevFloatTok || 0) - (tel.turnStartFloatTok || 0));
      if (priorGained > 0) {
        tel.burstStartAt = tel.firstGrowthAt;
        tel.burstLastAt = tel.lastGrowthAt || tel.firstGrowthAt;
        tel.burstFirstDelta = priorGained;
        tel.burstRestTokens = 0;
        tel.burstTicks = 1;
      }
    }

    // 6. Active multi-burst pure-decode timing & rolling window TPS
    const sameActiveOrStreaming = Boolean(
      snap.isGenerating ||
      snap.hasCancelBtn ||
      (snap.lastResp && tel.activeRespEl && snap.lastResp === tel.activeRespEl)
    );
    const delta = sameActiveOrStreaming || snapUserCount <= (tel.prevUserCount || 0) + 1
      ? Math.max(0, effectiveTok - (tel.prevFloatTok || 0))
      : 0;

    if (!tel.wasGenerating && (snap.isGenerating || delta > 0)) {
      tel.turnStartMs = hiNow;
      tel.turnStartFloatTok = newRespAppeared ? 0 : (tel.prevFloatTok || 0);
      tel.bankedTurnTokens = 0;
      tel.completedBurstsMs = 0;
      tel.burstStartAt = 0;
      tel.burstLastAt = 0;
      tel.burstFirstDelta = 0;
      tel.burstRestTokens = 0;
      tel.burstTicks = 0;
      tel.burstPreGapMs = 0;
      tel.burstClosed = false;
      tel.observedDecodeRate = 0;
      tel.firstGrowthAt = 0;
      tel.lastGrowthAt = 0;
      tel.activeStreamMs = 0;
      tel.seedSliceMs = 0;
      tel.growthTicks = 0;
      tel.tpsWindow = [];
      tel.peakTps = 0;
      tel.currentTps = 0;
      tel.lastActiveTps = 0;
      tel.exactRespTokens = 0;
      tel.exactVisibleTokens = 0;
      tel.exactContextTokens = 0;
      tel.exactCacheTokens = 0;
      tel.lastSparkAt = 0;
      if (delta === 0) {
        tel.preTokenAt = hiNow;
        tel.lastIdleTickAt = hiNow;
      }
    }

    let gapSinceLastGrowth = 0;
    if (delta > 0) {
      gapSinceLastGrowth = tel.lastGrowthAt > 0 ? Math.max(0, hiNow - tel.lastGrowthAt) : 0;
      const needNewBurst = (tel.burstTicks || 0) <= 0 || Boolean(tel.burstClosed) || gapSinceLastGrowth > TEL_BURST_GAP_MS;

      if (needNewBurst) {
        if ((tel.burstTicks || 0) > 0 && !tel.burstClosed) {
          telCloseActiveBurst(tel);
        }
        const refIdle = tel.lastIdleTickAt > 0 ? tel.lastIdleTickAt : tel.preTokenAt;
        const rawPreGap = refIdle > 0 && hiNow >= refIdle ? hiNow - refIdle : 0;
        // Only trust pre-burst idle tick gap when <= 2s AND no prior growth happened >2s ago without an idle tick in between
        const validShortPreGap =
          rawPreGap > 0 &&
          rawPreGap <= 2000 &&
          (tel.lastGrowthAt <= 0 || refIdle >= tel.lastGrowthAt);
        tel.burstPreGapMs = validShortPreGap ? rawPreGap : 0;
        tel.burstStartAt = hiNow;
        tel.burstLastAt = hiNow;
        tel.burstFirstDelta = delta;
        tel.burstRestTokens = 0;
        tel.burstTicks = 1;
        tel.burstClosed = false;
        // Reset sliding window so a preceding tool-wait pause never drags down live TPS!
        tel.tpsWindow = [];
      } else {
        tel.burstLastAt = hiNow;
        tel.burstRestTokens = (tel.burstRestTokens || 0) + delta;
        tel.burstTicks = (tel.burstTicks || 0) + 1;
      }

      if (!tel.firstGrowthAt) {
        tel.firstGrowthAt = hiNow;
        tel.samples = [];
      }
      tel.lastGrowthAt = hiNow;
      tel.growthTicks = (tel.growthTicks || 0) + 1;
      tel.activeStreamMs = telTotalPureDecodeMs(tel);
      tel.seedSliceMs = 0;
    } else {
      tel.lastIdleTickAt = hiNow;
      if (!tel.firstGrowthAt) {
        tel.preTokenAt = hiNow;
      }
      if ((tel.burstTicks || 0) > 0 && !tel.burstClosed) {
        const curIdle = tel.lastGrowthAt > 0 ? hiNow - tel.lastGrowthAt : 0;
        if (curIdle > TEL_BURST_GAP_MS || snap.isThinking === true) {
          telCloseActiveBurst(tel);
        }
      }
    }

    const idleSinceGrowth = tel.lastGrowthAt > 0 ? hiNow - tel.lastGrowthAt : Infinity;
    const idleSinceTurnStart = tel.turnStartMs > 0 ? hiNow - tel.turnStartMs : 0;
    const graceMs = snap.hasCancelBtn ? 1500 : (snap.isGenerating ? 900 : 320);
    // Keep multi-step turns alive across tool execution waits (e.g. 10s-90s run_command / subagent)
    // while snap.isGenerating is true, even when Antigravity hides input-cancel-button in Queue mode!
    const stuckWithoutCancel =
      !snap.hasCancelBtn &&
      !snap.isThinking &&
      (tel.lastGrowthAt > 0 ? idleSinceGrowth > 180000 : idleSinceTurnStart > 180000);
    const effectiveGenerating = stuckWithoutCancel
      ? false
      : Boolean(snap.isGenerating || (tel.lastGrowthAt > 0 && idleSinceGrowth <= graceMs));

    let finalizedTurn = pendingFinalizedTurn;
    if (effectiveGenerating) {
      if (typeof snap.thinkingSec === "number" && Number.isFinite(snap.thinkingSec) && snap.thinkingSec > 0) {
        tel.lastThinkingSec = snap.thinkingSec;
      }
      updateStreamingMetrics(tel, effectiveTok, delta, idleSinceGrowth, hiNow, gapSinceLastGrowth);
    } else if (tel.wasGenerating) {
      finalizedTurn = finalizeTurn(
        tel,
        effectiveTok,
        snap,
        hiNow,
        unknownModelLabel,
        trackHistory
      );
    } else {
      tel.phase = "idle";
      tel.currentTps = 0;
      tel.prevFloatTok = effectiveTok;
      tel.turnStartFloatTok = effectiveTok;
    }

    tel.isGenerating = effectiveGenerating;
    tel.wasGenerating = effectiveGenerating;
    commitSnapCounters(tel, snap, snapRespCount, snapUserCount, snapRespTokens, snapFloatTok);

    return {
      canceled: false,
      finalizedTurn,
      flushNeeded: Boolean(finalizedTurn),
    };
  }

  function applyExactTranscriptMetrics(tel, exact) {
    if (!tel || typeof tel !== "object" || !exact || typeof exact !== "object") {
      return false;
    }
    const outTok = telToNonNegInt(
      exact.outputTokens != null ? exact.outputTokens : exact.exactRespTokens
    );
    const visOutTok = telToNonNegInt(
      exact.visibleOutputTokens != null ? exact.visibleOutputTokens : exact.exactVisibleTokens
    );
    const ctxTok = telToNonNegInt(
      exact.contextTokens != null
        ? exact.contextTokens
        : (exact.inputTokens != null ? exact.inputTokens : exact.exactContextTokens)
    );
    const cacheTok = telToNonNegInt(
      exact.cacheTokens != null
        ? exact.cacheTokens
        : (exact.cacheReadTokens != null ? exact.cacheReadTokens : exact.exactCacheTokens)
    );

    const rawTs =
      typeof exact.stepTimestampMs === "number"
        ? exact.stepTimestampMs
        : (typeof exact.ts === "number"
            ? exact.ts
            : (typeof exact.timestampMs === "number"
                ? exact.timestampMs
                : (typeof exact.atMs === "number"
                    ? exact.atMs
                    : (typeof exact.createdAtMs === "number" ? exact.createdAtMs : 0))));
    const stepId = exact.stepId != null && exact.stepId !== "" ? String(exact.stepId) : null;
    const nowMs =
      typeof exact.nowMs === "number" && Number.isFinite(exact.nowMs)
        ? exact.nowMs
        : (typeof opts.now === "function" ? opts.now() : Date.now());
    const ageStale =
      typeof exact.ageMs === "number" && Number.isFinite(exact.ageMs) && exact.ageMs > 120000;
    const tsStale = rawTs > 0 && Number.isFinite(rawTs) && nowMs - rawTs > 120000;
    const hasCtxOnly = ctxTok > 0 || cacheTok > 0;
    const canSyncContext = !tel.isGenerating && exact.recent !== false && exact.isRecent !== false;
    const isRecent = canSyncContext && !ageStale && !tsStale;
    if (!isRecent) return false;

    const reqTurnId = exact.turnId != null ? exact.turnId : (exact.turnToken != null ? exact.turnToken : null);
    const h0 = (Array.isArray(tel.history) && tel.history.length > 0 && tel.history[0]) ? tel.history[0] : null;
    const turnMismatch = reqTurnId != null && tel.lastFinalizedTurnId != null && reqTurnId !== tel.lastFinalizedTurnId;
    const h0TurnMatches = !h0
      ? !turnMismatch
      : (reqTurnId != null
          ? h0.turnId === reqTurnId
          : (h0.turnId !== undefined && tel.lastFinalizedTurnId != null && h0.turnId === tel.lastFinalizedTurnId));
    const h0TimeMatches = !(h0 && rawTs > 0 && h0.finalizedAtMs > 0 && rawTs < h0.finalizedAtMs - 15000);
    const duplicatePrevStep = Boolean(stepId !== null && tel.lastAppliedExactStepId && tel.lastAppliedExactStepId === stepId && h0 && h0.turnId !== tel.lastAppliedExactTurnId);

    // Always allow context-only sync (exactContextTokens / exactCacheTokens) even on restored chats without turnId
    if (hasCtxOnly) {
      tel.exactContextTokens = ctxTok;
      tel.exactCacheTokens = cacheTok;
      tel.dirty = true;
    }

    if (turnMismatch || !h0TurnMatches || !h0TimeMatches || duplicatePrevStep) {
      return hasCtxOnly;
    }

    tel.exactRespTokens = outTok;
    tel.exactVisibleTokens = visOutTok > 0 ? visOutTok : 0;
    if (!hasCtxOnly) {
      tel.exactContextTokens = ctxTok;
      tel.exactCacheTokens = cacheTok;
    }

    if (outTok > 0 && h0) {
      h0.exact = true;
      h0.exactOutputTokens = outTok;
      if (stepId !== null) {
        tel.lastAppliedExactStepId = stepId;
        tel.lastAppliedExactTurnId = h0.turnId;
      }
      if (visOutTok > 0) {
        h0.exactVisibleTokens = visOutTok;
        // Reconcile lastAvgTps against server-calibrated visible BPE token count when transcript has flushed the full turn
        const domTok = Number(h0.tokens) || 0;
        const decodeSec = Number(h0.decodeSec || h0.durSec) || 0;
        if (
          decodeSec >= 0.25 &&
          domTok >= 4 &&
          visOutTok >= domTok * 0.45 &&
          visOutTok <= domTok * 2.5
        ) {
          const exactAvg = Math.min(480, Math.max(1, Math.round(visOutTok / decodeSec)));
          h0.avgTps = exactAvg;
          tel.lastAvgTps = exactAvg;
          tel.peakTps = Math.max(tel.peakTps || 0, exactAvg);
          h0.peakTps = Math.max(h0.peakTps || 0, exactAvg);
        }
      }
    }

    tel.dirty = true;
    return true;
  }

  return {
    countChatTokens,
    invalidateMessageCache,
    processTick,
    applyExactTranscriptMetrics,
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    estimateTokensFloat,
    estimateTokens,
    extractVisibleResponseText,
    extractThinkingText,
    extractThinkingSeconds,
    createEmptyTelemetry,
    sanitizeTelemetryRecord,
    createTelemetryEngine,
  };
}
