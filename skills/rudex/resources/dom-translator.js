"use strict";

/**
 * Rudex DOM Localization & Custom Greeting Engine (React-safe, browser-only).
 * Zero Node.js imports so it can run directly inside Electron's sandboxed preload.js
 * as well as under simulated DOM unit tests in Node.
 */
const DEFAULT_GREETING_CONFIG = {
  enabled: false,
  mode: "time-of-day", // "time-of-day" | "custom" | "minimal"
  title: "",
  subtitle: "",
  displayName: "",
  placeholder: "",
};

function normalizeGreetingConfig(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const mode = src.mode === "custom" || src.mode === "minimal" ? src.mode : "time-of-day";
  return {
    enabled: Boolean(src.enabled),
    mode,
    title: typeof src.title === "string" ? src.title.slice(0, 160) : "",
    subtitle: typeof src.subtitle === "string" ? src.subtitle.slice(0, 180) : "",
    displayName: typeof src.displayName === "string" ? src.displayName.slice(0, 60) : "",
    placeholder: typeof src.placeholder === "string" ? src.placeholder.slice(0, 140) : "",
  };
}

function createDomTranslator(options) {
  const doc = options.document;
  const win = options.window || (doc && doc.defaultView) || {};
  const rawDict = options.dictionary || {};
  const applyDynamic = options.applyDynamicRules || (() => null);
  let currentLocale = options.initialLocale === "en" ? "en" : "ru";
  let greetingConfig = normalizeGreetingConfig(options.initialGreeting);
  let capturedUserName = "";

  function normalizePunct(str) {
    return String(str)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2026/g, "...")
      .replace(/\s+/g, " ")
      .trim();
  }

  // O(1) lookup maps: exact trimmed string, punctuation/whitespace-normalized, and safe lowercase fallback
  const exactMap = new Map();
  const punctMap = new Map();
  const lowerMap = new Map();
  for (const key in rawDict) {
    if (!Object.prototype.hasOwnProperty.call(rawDict, key)) continue;
    const val = rawDict[key];
    if (typeof val !== "string" || !val || val === "__KEEP__") continue;
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    exactMap.set(trimmedKey, val);
    const norm = normalizePunct(trimmedKey);
    if (!punctMap.has(norm)) {
      punctMap.set(norm, val);
    }
    if (trimmedKey.length >= 4) {
      const low = norm.toLowerCase();
      if (!lowerMap.has(low)) {
        lowerMap.set(low, val);
      }
    }
  }

  // Tracking maps for lossless live switching, split-text reconciliation, and loop prevention
  const textOriginals = new WeakMap();
  const textLastWritten = new WeakMap();
  const collapsedSplitNodes = new WeakSet();
  const emptyWrittenNodes = new WeakSet();
  let selfCollapsePrevVal = new WeakMap();
  const SELF_PREV_VAL_QUEUE_MAX = 16;
  const splitTranslatedParents = new WeakSet();
  const nodeWriteBurst = new WeakMap();
  const attrOriginals = new WeakMap();
  const attrLastWritten = new WeakMap();

  const NODE_BURST_WINDOW_MS = 1000;
  const NODE_BURST_MAX_WRITES = 12;
  const FLUSH_BURST_WINDOW_MS = 500;
  const FLUSH_BURST_MAX_COUNT = 60;
  const FLUSH_BURST_COOLDOWN_MS = 1000;
  const MAX_ANCESTOR_DEPTH = 128;

  let bypassBurstLimit = false;
  let destroyed = false;
  let isDestroying = false;
  let lifecycleGen = 0;

  let originalDocTitle = null;
  let lastWrittenDocTitle = null;

  const HARD_EXCLUDED_TAGS = new Set([
    "CODE",
    "PRE",
    "KBD",
    "MATH",
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "SVG",
    "TEXTAREA",
    "INPUT",
  ]);

  const HARD_EXCLUDED_TESTIDS = new Set([
    "code-gutter",
    "code-gutter-diff",
    "diff-gutter-strip",
    "diff-line-content",
    "code-line",
    "vcs-commit-message",
    "webview-download-filename",
    "webview-prompt-origin",
    "file-title-name",
    "branch-pill-label",
    "branch-repo-label",
    "ssh-host-label",
    "url-security-host",
    "voice-picker-name",
    "voice-settings-name",
    "plugin-detail-footer-author",
    "plugin-detail-footer-version",
    "automation-name",
    "coordinator-card-title",
    "coordinator-settings-name",
    "conversation-title",
    "chat-title",
    "conversation-item-title",
    "sidebar-conversation-title",
    "thread-title",
    "session-title",
    "workspace-name",
    "project-name",
  ]);

  const CONTENT_CONTAINER_TESTIDS = new Set([
    "user-message-content",
    "user-message-bubble",
    "agent-response",
  ]);

  const CHROME_INSIDE_CONTENT_TESTIDS = new Set([
    "user-message-actions",
    "markdown-table-menu",
    "markdown-table-copy-markdown",
    "markdown-table-width-toggle",
    "code-block-preview-button",
    "code-block-raw-button",
  ]);

  const TRANSLATABLE_ATTRS = ["placeholder", "data-placeholder", "title", "aria-label", "alt", "data-tooltip"];
  const COMPOSER_PLACEHOLDER_RE = /^Ask anything(?:\.\.\.|…|,\s*@ to mention(?:,\s*\/ for (?:actions|workflows))?)?$/i;

  // User-defined custom UI element label overrides (highest priority over dictionary, React-safe)
  let customLabels = [];
  let customLabelExactMap = new Map();
  let customLabelTestIdMap = new Map();
  let customLabelSelectors = [];

  function normalizeCustomLabels(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (let i = 0; i < raw.length && out.length < 120; i += 1) {
      const it = raw[i];
      if (!it || typeof it !== "object") continue;
      const matchType = it.matchType === "testid" || it.matchType === "selector" ? it.matchType : "exact";
      const match = typeof it.match === "string" ? it.match.trim().slice(0, 180) : "";
      const label = typeof it.label === "string" ? it.label.slice(0, 160) : "";
      if (!match || !label.trim()) continue;
      out.push({
        id: typeof it.id === "string" && it.id ? it.id.slice(0, 64) : "lbl-" + i,
        matchType,
        match,
        label,
        enabled: it.enabled !== false,
      });
    }
    return out;
  }

  function rebuildCustomLabelIndexes() {
    customLabelExactMap = new Map();
    customLabelTestIdMap = new Map();
    customLabelSelectors = [];
    for (let i = 0; i < customLabels.length; i += 1) {
      const rule = customLabels[i];
      if (!rule || rule.enabled === false) continue;
      if (rule.matchType === "testid") {
        customLabelTestIdMap.set(rule.match, rule.label);
      } else if (rule.matchType === "selector") {
        customLabelSelectors.push(rule);
      } else {
        const keyNorm = normalizePunct(rule.match).toLowerCase();
        if (keyNorm) customLabelExactMap.set(keyNorm, rule.label);
      }
    }
  }

  function getParentCrossingShadow(node) {
    if (!node) return null;
    const p = node.parentElement || node.parentNode;
    if (p && p.nodeType === 11 && p.host) return p.host;
    return p;
  }

  function isInsideProtectedChatContent(el) {
    let cur = el && el.nodeType === 1 ? el : getParentCrossingShadow(el);
    let depth = 0;
    while (cur && depth < MAX_ANCESTOR_DEPTH) {
      if (cur.nodeType === 11 && cur.host) {
        cur = cur.host;
        depth += 1;
        continue;
      }
      if (cur.nodeType !== 1) break;
      const tid = getAttrSafe(cur, "data-testid");
      if (tid && CHROME_INSIDE_CONTENT_TESTIDS.has(tid)) return false;
      if (isContentContainer(cur)) return true;
      cur = getParentCrossingShadow(cur);
      depth += 1;
    }
    return false;
  }

  function isSingleLabelSlotDescendant(ancestor, node) {
    if (!ancestor || !node) return false;
    if (ancestor === node) return true;
    let cur = node;
    while (cur && cur !== ancestor) {
      const p = cur.parentElement;
      if (!p) return false;
      const chs = p.childNodes;
      if (chs && chs.length > 1) {
        let textSlots = 0;
        for (let i = 0; i < chs.length; i += 1) {
          const c = chs[i];
          if (!c) continue;
          if (c.nodeType === 3) {
            if (String(c.nodeValue || "").trim()) textSlots += 1;
          } else if (c.nodeType === 1) {
            const tag = c.tagName ? c.tagName.toUpperCase() : "";
            if (tag === "SVG" || tag === "IMG" || tag === "PATH" || tag === "BR" || tag === "HR") continue;
            if (getAttrSafe(c, "aria-hidden") === "true") continue;
            if (String(c.textContent || "").trim()) textSlots += 1;
          }
          if (textSlots > 1) return false;
        }
      }
      cur = p;
    }
    return cur === ancestor;
  }

  function resolveCustomLabel(origCore, el, precomputedRu, opts) {
    if (customLabels.length === 0) return null;
    if (el && isInsideProtectedChatContent(el)) return null;
    const forAttr = Boolean(opts && opts.forAttr);
    if (!forAttr && el && customLabelTestIdMap.size > 0) {
      let cur = el;
      let d = 0;
      while (cur && cur.nodeType === 1 && d < 3) {
        const tid = getAttrSafe(cur, "data-testid");
        if (tid && customLabelTestIdMap.has(tid)) {
          if (isSingleLabelSlotDescendant(cur, el)) return customLabelTestIdMap.get(tid);
          break;
        }
        cur = cur.parentElement;
        d += 1;
      }
    }
    if (!forAttr && el && customLabelSelectors.length > 0 && typeof el.matches === "function") {
      for (let i = 0; i < customLabelSelectors.length; i += 1) {
        const r = customLabelSelectors[i];
        try {
          if (
            el.matches(r.match) ||
            (el.parentElement && typeof el.parentElement.matches === "function" && el.parentElement.matches(r.match) && isSingleLabelSlotDescendant(el.parentElement, el))
          ) {
            return r.label;
          }
        } catch (_e) {}
      }
    }
    if (origCore && customLabelExactMap.size > 0) {
      const normOrig = normalizePunct(origCore).toLowerCase();
      if (customLabelExactMap.has(normOrig)) return customLabelExactMap.get(normOrig);
      const ruVersion = precomputedRu !== undefined ? precomputedRu : translateTrimmed(origCore);
      if (ruVersion && ruVersion !== "__EMPTY__") {
        const normRu = normalizePunct(ruVersion).toLowerCase();
        if (customLabelExactMap.has(normRu)) return customLabelExactMap.get(normRu);
      }
    }
    return null;
  }

  if (Array.isArray(options.initialCustomLabels)) {
    customLabels = normalizeCustomLabels(options.initialCustomLabels);
    rebuildCustomLabelIndexes();
  }

  function getAttrSafe(el, name) {
    if (!el || typeof el.getAttribute !== "function") return null;
    return el.getAttribute(name);
  }

  function setAttrSafe(el, name, val) {
    if (!el || typeof el.setAttribute !== "function") return;
    if (getAttrSafe(el, name) !== val) el.setAttribute(name, val);
  }

  function removeAttrSafe(el, name) {
    if (!el || typeof el.removeAttribute !== "function") return;
    if (typeof el.hasAttribute !== "function" || el.hasAttribute(name)) {
      el.removeAttribute(name);
    }
  }

  function hasClassSafe(el, cls) {
    if (!el) return false;
    if (el.classList && typeof el.classList.contains === "function") {
      return el.classList.contains(cls);
    }
    const c = getAttrSafe(el, "class");
    return typeof c === "string" && c.split(/\s+/).includes(cls);
  }

  function isHardExcludedElement(el, skipInputTextareaTagCheck) {
    if (!el || el.nodeType !== 1) return false;
    if (
      el.id === "rudex-studio-host" ||
      el.id === "agy-ru-studio-host" ||
      getAttrSafe(el, "data-rudex-ignore") === "1" ||
      getAttrSafe(el, "data-agy-ru-ignore") === "1"
    ) {
      return true;
    }
    const tag = el.tagName ? el.tagName.toUpperCase() : "";
    if (!skipInputTextareaTagCheck && HARD_EXCLUDED_TAGS.has(tag)) {
      return true;
    }
    if (skipInputTextareaTagCheck && (tag === "CODE" || tag === "PRE" || tag === "KBD" || tag === "MATH" || tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT" || tag === "SVG")) {
      return true;
    }
    const ce = getAttrSafe(el, "contenteditable");
    if (
      !skipInputTextareaTagCheck &&
      ((typeof ce === "string" && ce.toLowerCase() !== "false") ||
        getAttrSafe(el, "data-lexical-editor") === "true" ||
        getAttrSafe(el, "role") === "textbox")
    ) {
      return true;
    }
    if (
      hasClassSafe(el, "xterm") ||
      hasClassSafe(el, "xterm-screen") ||
      hasClassSafe(el, "xterm-accessibility") ||
      hasClassSafe(el, "monaco-editor") ||
      hasClassSafe(el, "view-lines") ||
      hasClassSafe(el, "cm-editor") ||
      hasClassSafe(el, "katex") ||
      hasClassSafe(el, "mermaid")
    ) {
      return true;
    }
    const tid = getAttrSafe(el, "data-testid");
    if (tid && (HARD_EXCLUDED_TESTIDS.has(tid) || /(?:^|-)(?:csv|tsv|spreadsheet|file-viewer-content|file-content|raw-file|code-viewer|diff-viewer|html-preview|svg-preview)(?:$|-)/i.test(tid))) {
      return true;
    }
    return false;
  }

  function isSidecarLinkElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName ? el.tagName.toUpperCase() : "";
    if (tag !== "A") return false;
    const href = getAttrSafe(el, "href");
    return typeof href === "string" && /^sidecar:\/\//i.test(href.trim());
  }

  function isChromeInsideContent(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName ? el.tagName.toUpperCase() : "";
    if (tag === "BUTTON" || isSidecarLinkElement(el)) return true;
    const role = getAttrSafe(el, "role");
    if (role === "button" || role === "menuitem" || role === "tooltip") return true;
    const tid = getAttrSafe(el, "data-testid");
    if (tid && CHROME_INSIDE_CONTENT_TESTIDS.has(tid)) return true;
    return false;
  }

  function isContentContainer(el) {
    if (!el || el.nodeType !== 1) return false;
    if (hasClassSafe(el, "markdown-root") || getAttrSafe(el, "data-markdown-root") !== null) return true;
    const tid = getAttrSafe(el, "data-testid");
    if (tid && CONTENT_CONTAINER_TESTIDS.has(tid)) return true;
    return false;
  }

  function isExcludedForText(node) {
    let el = node.nodeType === 1 ? node : node.parentElement || node.parentNode;
    let sawInteractiveChrome = false;
    let depth = 0;
    while (el && depth < MAX_ANCESTOR_DEPTH) {
      if (el.nodeType === 11 && el.host) {
        el = el.host;
        depth += 1;
        continue;
      }
      if (el.nodeType !== 1) break;
      if (isHardExcludedElement(el, false)) {
        return true;
      }
      if (isChromeInsideContent(el)) {
        sawInteractiveChrome = true;
      }
      if (isContentContainer(el)) {
        if (!sawInteractiveChrome) {
          return true;
        }
      }
      el = el.parentElement || el.parentNode;
      depth += 1;
    }
    return false;
  }

  function isExcludedForAttributes(el) {
    if (!el || el.nodeType !== 1) return true;
    let cur = el;
    let sawInteractiveChrome = false;
    let first = true;
    let depth = 0;
    while (cur && depth < MAX_ANCESTOR_DEPTH) {
      if (cur.nodeType === 11 && cur.host) {
        cur = cur.host;
        first = false;
        depth += 1;
        continue;
      }
      if (cur.nodeType !== 1) break;
      if (isHardExcludedElement(cur, first)) {
        return true;
      }
      if (isChromeInsideContent(cur)) {
        sawInteractiveChrome = true;
      }
      if (isContentContainer(cur)) {
        if (!sawInteractiveChrome) {
          return true;
        }
      }
      first = false;
      cur = cur.parentElement || cur.parentNode;
      depth += 1;
    }
    return false;
  }

  function getTimeGreeting(locale, dateObj) {
    const h = (dateObj || new Date()).getHours();
    if (locale === "en") {
      if (h >= 5 && h < 12) return "Good morning";
      if (h >= 12 && h < 18) return "Good afternoon";
      if (h >= 18 && h < 23) return "Good evening";
      return "Good night";
    }
    if (h >= 5 && h < 12) return "Доброе утро";
    if (h >= 12 && h < 18) return "Добрый день";
    if (h >= 18 && h < 23) return "Добрый вечер";
    return "Доброй ночи";
  }

  function resolveGreetingTemplate(template, nameVal, locale, nowDate) {
    const d = nowDate || new Date();
    const locTag = locale === "en" ? "en-US" : "ru-RU";
    const timeStr = getTimeGreeting(locale, d);
    let dateStr = "";
    let weekdayStr = "";
    try {
      dateStr = d.toLocaleDateString(locTag, { day: "numeric", month: "long" });
      weekdayStr = d.toLocaleDateString(locTag, { weekday: "long" });
    } catch (_e) {
      dateStr = d.toISOString().slice(0, 10);
    }

    let out = String(template || "");
    const cleanName = String(nameVal || "").trim();
    if (cleanName) {
      out = out.replace(/\{name\}/gi, () => cleanName);
    } else {
      out = out
        .replace(/,\s*\{name\}/gi, "")
        .replace(/\s+\{name\}/gi, "")
        .replace(/\{name\}\s*,\s*/gi, "")
        .replace(/\{name\}/gi, "");
    }
    out = out
      .replace(/\{time\}/gi, () => timeStr)
      .replace(/\{date\}/gi, () => dateStr)
      .replace(/\{weekday\}/gi, () => weekdayStr)
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([,!?.])/g, "$1")
      .trim();
    return out;
  }

  function matchHeroGreeting(trimmed, parentEl) {
    const norm = normalizePunct(trimmed);
    let m;
    if ((m = /^Hey ([^,\n]+?), what should we build today\?$/i.exec(norm))) {
      const candidate = m[1].trim();
      const name = /^there$/i.test(candidate) ? "" : candidate;
      return { matched: true, name };
    }
    if (/^What should we build today\?$/i.test(norm)) {
      return { matched: true, name: "" };
    }
    if ((m = /^Welcome back,\s*([^.\n]+?)\.\s*Where should we pick up\?$/i.exec(norm))) {
      return { matched: true, name: m[1].trim() };
    }
    if (/^Welcome back\.\s*Where should we pick up\?$/i.test(norm)) {
      return { matched: true, name: "" };
    }
    if ((m = /^Good to see you,\s*([^.\n]+?)\.\s*What's next\?$/i.exec(norm))) {
      return { matched: true, name: m[1].trim() };
    }
    if (/^Good to see you\.\s*What's next\?$/i.test(norm)) {
      return { matched: true, name: "" };
    }
    if (parentEl && parentEl.tagName && /^(H1|H2|H3)$/i.test(parentEl.tagName)) {
      if ((m = /^(?:Hey|Hello),?\s+([^!?\n]{1,48})!$/i.exec(norm))) {
        const candidate = m[1].trim();
        if (!/^(?:there|world)$/i.test(candidate)) {
          return { matched: true, name: candidate };
        }
      }
    }
    return { matched: false, name: "" };
  }

  function ensureGreetingStyleNode(active) {
    if (!doc || typeof doc.getElementById !== "function") return;
    const existing = doc.getElementById("rudex-greeting-style");
    if (!active) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    if (existing) return;
    if (typeof doc.createElement !== "function") return;
    const style = doc.createElement("style");
    style.id = "rudex-greeting-style";
    style.setAttribute("data-rudex-ignore", "1");
    style.textContent = [
      '[data-rudex-greeting="1"][data-rudex-subtitle]::after {',
      "  content: attr(data-rudex-subtitle);",
      "  display: block;",
      "  font-size: 0.44em;",
      "  font-weight: 400;",
      "  opacity: 0.64;",
      "  margin-top: 6px;",
      "  letter-spacing: 0;",
      "  line-height: 1.4;",
      "}",
    ].join("\n");
    const target = doc.head || doc.documentElement || doc.body;
    if (target && typeof target.appendChild === "function") {
      target.appendChild(style);
    }
  }

  function clearAllGreetingAttrs() {
    ensureGreetingStyleNode(false);
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    try {
      const list = doc.querySelectorAll('[data-rudex-greeting="1"]');
      for (let i = 0; i < list.length; i += 1) {
        removeAttrSafe(list[i], "data-rudex-greeting");
        removeAttrSafe(list[i], "data-rudex-subtitle");
      }
    } catch (_e) {}
  }

  function resolveCustomGreetingForMatch(matchInfo) {
    if (matchInfo.name) {
      capturedUserName = matchInfo.name;
    }
    if (!greetingConfig.enabled) return null;
    const nameVal = greetingConfig.displayName.trim() || matchInfo.name || capturedUserName;
    const nowDate = new Date();
    let rawTitle = greetingConfig.title.trim();
    if (!rawTitle) {
      if (greetingConfig.mode === "minimal") {
        rawTitle = currentLocale === "en" ? "Ready." : "Готов к работе.";
      } else {
        rawTitle = nameVal ? "{time}, {name}" : "{time}";
      }
    }
    const titleText = resolveGreetingTemplate(rawTitle, nameVal, currentLocale, nowDate);
    const subRaw = greetingConfig.subtitle.trim();
    const subtitleText = subRaw ? resolveGreetingTemplate(subRaw, nameVal, currentLocale, nowDate) : "";
    return {
      titleText: titleText || rawTitle,
      subtitleText,
    };
  }

  function applyGreetingAttrs(parentEl, greetingRes) {
    if (!parentEl || parentEl.nodeType !== 1) return;
    if (greetingRes && greetingConfig.enabled) {
      setAttrSafe(parentEl, "data-rudex-greeting", "1");
      if (greetingRes.subtitleText) {
        ensureGreetingStyleNode(true);
        setAttrSafe(parentEl, "data-rudex-subtitle", greetingRes.subtitleText);
      } else {
        removeAttrSafe(parentEl, "data-rudex-subtitle");
      }
    } else if (getAttrSafe(parentEl, "data-rudex-greeting") === "1") {
      removeAttrSafe(parentEl, "data-rudex-greeting");
      removeAttrSafe(parentEl, "data-rudex-subtitle");
    }
  }

  function shouldSkipString(trimmed) {
    if (!trimmed || trimmed.length < 2) return true;
    if (
      !/[A-Za-z]{2,}/.test(trimmed) &&
      !/^\d+\s*(?:s|m|h|d|w|y)(?:\s+\d+\s*(?:s|m|h|d|w|y))*$/i.test(trimmed)
    ) {
      return true;
    }
    if (/^(?:https?:|wss?:|ws:|file:|mailto:|data:|blob:)/i.test(trimmed)) return true;
    if (/^[A-Za-z]:\\/.test(trimmed)) return true;
    if (/^\\\\[^\\\s]+\\/.test(trimmed)) return true;
    if (/^~[/\\]\S*$/.test(trimmed)) return true;
    if (/^\.\.?[/\\]\S+$/.test(trimmed)) return true;
    if (/^\/(?:Users|home|var|etc|tmp|usr|opt|mnt|Volumes|Applications|System|Library)(?:\/|$)/.test(trimmed)) return true;
    if (/^(?:[a-z0-9_.-]+\/){2,}[a-z0-9_.-]+$/i.test(trimmed)) return true;
    if (/^(?:src|lib|app|pkg|cmd|internal|packages|skills|scripts|resources|tests?|docs|assets|dist|build|public|components|pages|utils|hooks|api|server|client|config|node_modules)\/[a-z0-9_.-]+$/i.test(trimmed)) return true;
    if (/^\.[a-z0-9][a-z0-9_.-]*$/i.test(trimmed)) return true;
    if (/^[a-z0-9_.-]+\.(?:js|mjs|cjs|ts|tsx|jsx|css|scss|less|html|htm|json|md|py|go|rs|kt|swift|dart|wasm|pb|png|jpg|jpeg|webp|gif|svg|ico|woff|woff2|mp3|mp4|wav|webm|exe|dll|sh|bat|cmd|ps1|yml|yaml|toml|lock|ini|cfg|conf|map|cs|java|cpp|cc|c|h|hpp|rb|php|sql|xml|csv|txt|log|env|vue|svelte|proto|graphql|tf|tar|gz|7z|pdf|zip|docx|xlsx|pptx)$/i.test(trimmed)) return true;
    return false;
  }

  const negDynCache = new Set();
  const NEG_DYN_CACHE_LIMIT = 4000;
  const posDynCache = new Map();
  const POS_DYN_CACHE_LIMIT = 256;
  function applyDynamicCached(str) {
    // Allow up to 600 chars so long dynamic UI notices (macOS privacy / SSH hints) match too
    if (!str || str.length > 600) return null;
    if (posDynCache.has(str)) {
      const val = posDynCache.get(str);
      posDynCache.delete(str);
      posDynCache.set(str, val);
      return val;
    }
    if (negDynCache.has(str)) {
      // Refresh recency (LRU)
      negDynCache.delete(str);
      negDynCache.add(str);
      return null;
    }
    const hit = applyDynamic(str);
    if (hit) {
      if (posDynCache.size >= POS_DYN_CACHE_LIMIT) {
        const oldestPos = posDynCache.keys().next().value;
        posDynCache.delete(oldestPos);
      }
      posDynCache.set(str, hit);
      return hit;
    }
    if (negDynCache.size >= NEG_DYN_CACHE_LIMIT) {
      const oldest = negDynCache.values().next().value;
      negDynCache.delete(oldest);
    }
    negDynCache.add(str);
    return null;
  }

  function translateTrimmed(trimmed) {
    if (!trimmed || trimmed.length < 2) return null;
    const direct = exactMap.get(trimmed);
    if (direct !== undefined) return direct;
    if (shouldSkipString(trimmed)) return null;
    const norm = normalizePunct(trimmed);
    const fromPunct = punctMap.get(norm);
    if (fromPunct !== undefined) return fromPunct;
    const dynDirect = applyDynamicCached(trimmed);
    if (dynDirect) return dynDirect;
    if (norm !== trimmed) {
      const dynNorm = applyDynamicCached(norm);
      if (dynNorm) return dynNorm;
    }
    if (trimmed.length >= 4 && !/^[a-z][a-z0-9_-]*$/.test(trimmed)) {
      const fromLower = lowerMap.get(norm.toLowerCase());
      if (fromLower !== undefined) return fromLower;
    }
    return null;
  }

  function translatePreservingWhitespace(raw, precomputedCore) {
    if (typeof raw !== "string" || !raw) return null;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
    if (!m) return null;
    const lead = m[1];
    const core = m[2];
    const tail = m[3];
    if (!core) return null;
    const translated = precomputedCore !== undefined ? precomputedCore : translateTrimmed(core);
    if (translated === "__EMPTY__") {
      // Preserve separating whitespace when surrounding inline nodes exist (e.g. "An <code>error</code>")
      if (lead) return lead;
      if (tail) return " ";
      return "";
    }
    if (!translated || translated === core) return null;
    return lead + translated + tail;
  }

  function wrapWhitespace(raw, nextCore) {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
    if (!m) return nextCore;
    return m[1] + nextCore + m[3];
  }

  function canWriteNode(node) {
    if (bypassBurstLimit) return true;
    const now = Date.now();
    const rec = nodeWriteBurst.get(node);
    if (!rec || now - rec.start >= NODE_BURST_WINDOW_MS) {
      nodeWriteBurst.set(node, { start: now, count: 1 });
      return true;
    }
    if (rec.count >= NODE_BURST_MAX_WRITES) {
      return false;
    }
    rec.count += 1;
    return true;
  }

  function canWriteAllNodes(nodes, nextVals) {
    if (bypassBurstLimit) return true;
    const now = Date.now();
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      const prevVal = node.nodeValue || "";
      if (prevVal === nextVals[i]) continue;
      const rec = nodeWriteBurst.get(node);
      if (rec && now - rec.start < NODE_BURST_WINDOW_MS && rec.count >= NODE_BURST_MAX_WRITES) {
        return false;
      }
    }
    return true;
  }

  function applySplitTextValues(textNodes, firstVal, firstOpts) {
    const nextVals = new Array(textNodes.length);
    nextVals[0] = firstVal;
    for (let i = 1; i < textNodes.length; i += 1) nextVals[i] = "";
    if (!canWriteAllNodes(textNodes, nextVals)) return false;
    if (!applyTextNodeValue(textNodes[0], firstVal, firstOpts)) return false;
    for (let i = 1; i < textNodes.length; i += 1) {
      applyTextNodeValue(textNodes[i], "", { markCollapsed: true });
    }
    return true;
  }

  function getOriginalText(node) {
    const val = node.nodeValue || "";
    const last = textLastWritten.get(node);
    if (!textOriginals.has(node)) {
      collapsedSplitNodes.delete(node);
      emptyWrittenNodes.delete(node);
      selfCollapsePrevVal.delete(node);
      textOriginals.set(node, val);
      return val;
    }
    // Only preserve a non-empty cached original across "" when the translator explicitly
    // collapsed/emptied this node; otherwise React genuinely cleared the node to "".
    if (val === "" && !collapsedSplitNodes.has(node) && !emptyWrittenNodes.has(node)) {
      if (textOriginals.get(node) !== "") {
        textOriginals.set(node, "");
        textLastWritten.delete(node);
      }
      return "";
    }
    if ((last === undefined || val !== last) && val !== textOriginals.get(node)) {
      collapsedSplitNodes.delete(node);
      emptyWrittenNodes.delete(node);
      selfCollapsePrevVal.delete(node);
      textOriginals.set(node, val);
      return val;
    }
    return textOriginals.get(node);
  }

  function pushSelfCollapsePrevVal(node, prevVal) {
    if (!observer && subObservers.size === 0) return;
    if (node && node.isConnected === false) return;
    let q = selfCollapsePrevVal.get(node);
    if (!q) {
      q = [];
      selfCollapsePrevVal.set(node, q);
    }
    if (q.length >= SELF_PREV_VAL_QUEUE_MAX) {
      q.shift();
    }
    q.push(prevVal);
  }

  function consumeSelfCollapsePrevVal(node, oldValue) {
    if (typeof oldValue !== "string") return false;
    const q = selfCollapsePrevVal.get(node);
    if (!q || q.length === 0) return false;
    if (q[0] === oldValue) {
      q.shift();
      if (q.length === 0) selfCollapsePrevVal.delete(node);
      return true;
    }
    if (oldValue !== "") {
      const idx = q.indexOf(oldValue);
      if (idx > 0) {
        q.splice(0, idx + 1);
        if (q.length === 0) selfCollapsePrevVal.delete(node);
        return true;
      }
    }
    return false;
  }

  function applyTextNodeValue(node, nextVal, writeOpts) {
    const markCollapsed = Boolean(writeOpts && writeOpts.markCollapsed);
    const markEmpty = Boolean(writeOpts && writeOpts.markEmpty);
    const prevVal = node.nodeValue || "";
    if (prevVal !== nextVal) {
      if (!canWriteNode(node)) return false;
      const wasTrackedEmpty = collapsedSplitNodes.has(node) || emptyWrittenNodes.has(node);
      if (markCollapsed || markEmpty || wasTrackedEmpty) {
        pushSelfCollapsePrevVal(node, prevVal);
      }
      if (markCollapsed) collapsedSplitNodes.add(node);
      else collapsedSplitNodes.delete(node);
      if (markEmpty) emptyWrittenNodes.add(node);
      else emptyWrittenNodes.delete(node);
      textLastWritten.set(node, nextVal);
      node.nodeValue = nextVal;
      return true;
    }
    if (markCollapsed) collapsedSplitNodes.add(node);
    else collapsedSplitNodes.delete(node);
    if (markEmpty) emptyWrittenNodes.add(node);
    else emptyWrittenNodes.delete(node);
    textLastWritten.set(node, nextVal);
    return true;
  }

  function hasCollapsedTextChild(el) {
    if (!el || !el.childNodes) return false;
    for (let i = 0; i < el.childNodes.length; i += 1) {
      const ch = el.childNodes[i];
      if (!ch || ch.nodeType !== 3) continue;
      if (emptyWrittenNodes.has(ch)) continue;
      if (collapsedSplitNodes.has(ch)) return true;
      if ((ch.nodeValue || "") === "" && textLastWritten.get(ch) === "" && textOriginals.get(ch)) {
        return true;
      }
    }
    return false;
  }

  function restoreSplitParentNodes(el) {
    if (!el || !el.childNodes) return;
    for (let i = 0; i < el.childNodes.length; i += 1) {
      const ch = el.childNodes[i];
      if (!ch || ch.nodeType !== 3) continue;
      if (emptyWrittenNodes.has(ch)) continue;
      const orig = textOriginals.get(ch);
      const cur = ch.nodeValue || "";
      const last = textLastWritten.get(ch);
      const wasCollapsed = collapsedSplitNodes.has(ch);
      if (typeof orig === "string" && cur !== orig && (wasCollapsed || last === cur)) {
        applyTextNodeValue(ch, orig);
      } else {
        collapsedSplitNodes.delete(ch);
      }
    }
    splitTranslatedParents.delete(el);
  }

  function isInsideContextUsagePanel(node) {
    let cur = node && node.nodeType === 1 ? node : getParentCrossingShadow(node);
    let depth = 0;
    while (cur && depth < 8) {
      if (cur.nodeType === 1 && getAttrSafe(cur, "data-testid") === "context-usage-panel") {
        return true;
      }
      cur = getParentCrossingShadow(cur);
      depth += 1;
    }
    return false;
  }

  function tryTranslateSplitTextElement(el, ancestorVerified) {
    if (!el || el.nodeType !== 1) return false;
    if (!el.childNodes || el.childNodes.length < 2) {
      if (splitTranslatedParents.has(el) || hasCollapsedTextChild(el)) {
        restoreSplitParentNodes(el);
      }
      return false;
    }

    const textNodes = [];
    for (let i = 0; i < el.childNodes.length; i++) {
      const ch = el.childNodes[i];
      if (ch.nodeType !== 3) {
        if (splitTranslatedParents.has(el) || hasCollapsedTextChild(el)) {
          restoreSplitParentNodes(el);
        }
        return false;
      }
      textNodes.push(ch);
    }
    if (!ancestorVerified && isExcludedForText(el)) return false;

    const originals = textNodes.map((n) => getOriginalText(n));
    if (textNodes.length === 2 && /^<?\d+(?:[.,]\d+)?$/.test(originals[0].trim()) && /^%\s*(?:left|used)$/i.test(originals[1].trim())) {
      if (splitTranslatedParents.has(el) || hasCollapsedTextChild(el)) {
        restoreSplitParentNodes(el);
      }
      return false;
    }
    const joined = originals.join("");
    const core = joined.trim();
    const gMatch = core ? matchHeroGreeting(core, el) : { matched: false, name: "" };

    if (gMatch.matched) {
      const customRes = resolveCustomGreetingForMatch(gMatch);
      if (customRes && greetingConfig.enabled) {
        if (!applySplitTextValues(textNodes, wrapWhitespace(joined, customRes.titleText))) {
          return false;
        }
        applyGreetingAttrs(el, customRes);
        splitTranslatedParents.add(el);
        return true;
      }
      applyGreetingAttrs(el, null);
    }

    const preRu = core && customLabelExactMap.size > 0 ? translateTrimmed(core) : undefined;
    const customOverride = core ? resolveCustomLabel(core, el, preRu) : null;
    if (customOverride !== null) {
      if (!applySplitTextValues(textNodes, wrapWhitespace(joined, customOverride))) {
        return false;
      }
      splitTranslatedParents.add(el);
      return true;
    }

    if (currentLocale === "en") {
      if (!canWriteAllNodes(textNodes, originals)) return false;
      splitTranslatedParents.delete(el);
      for (let i = 0; i < textNodes.length; i++) {
        applyTextNodeValue(textNodes[i], originals[i]);
      }
      return true;
    }

    const rawTranslatedJoined = core ? (preRu !== undefined ? preRu : translateTrimmed(core)) : null;
    const translatedJoined = (core === "An" && rawTranslatedJoined === "__EMPTY__")
      ? null
      : translatePreservingWhitespace(joined, rawTranslatedJoined);
    if (translatedJoined === null) {
      // Restore sibling text nodes ONLY if this element was previously collapsed by split-text translation
      // (do not clobber sibling text nodes that were translated individually!)
      if (splitTranslatedParents.has(el) || hasCollapsedTextChild(el)) {
        splitTranslatedParents.delete(el);
        for (let i = 0; i < textNodes.length; i++) {
          const curVal = textNodes[i].nodeValue || "";
          if (collapsedSplitNodes.has(textNodes[i]) || (curVal !== originals[i] && textLastWritten.get(textNodes[i]) === curVal)) {
            applyTextNodeValue(textNodes[i], originals[i]);
          }
        }
      }
      return false;
    }

    if (!applySplitTextValues(textNodes, translatedJoined, { markEmpty: translatedJoined === "" })) {
      return false;
    }
    splitTranslatedParents.add(el);
    return true;
  }

  const BARE_ASK_ANYTHING_RE = /^Ask anything(?:\.\.\.|…)?$/i;
  const PILL_OVERLAY_STOP_TAGS = new Set(["BODY", "HTML", "MAIN", "SECTION", "ASIDE", "NAV"]);
  function isInsideFloatingComposerPill(el) {
    let cur = el;
    let sawPlaceholderOverlay = false;
    for (let depth = 0; cur && cur.nodeType === 1 && depth < 8; depth += 1) {
      if (getAttrSafe(cur, "data-testid") === "aux-pane-floating-composer" || hasClassSafe(cur, "agy-floating-composer-pill")) {
        return true;
      }
      if (depth <= 2) {
        const tag = cur.tagName ? cur.tagName.toUpperCase() : "";
        if (!PILL_OVERLAY_STOP_TAGS.has(tag)) {
          if (hasClassSafe(cur, "pointer-events-none") || getAttrSafe(cur, "aria-hidden") === "true" || getAttrSafe(cur, "data-placeholder") !== null) {
            sawPlaceholderOverlay = true;
          }
          if (sawPlaceholderOverlay && typeof cur.querySelector === "function") {
            try {
              if (cur.querySelector('[contenteditable="true"], textarea, input')) return true;
            } catch (_e) {}
          }
        }
      }
      cur = getParentCrossingShadow(cur);
    }
    return false;
  }

  function processTextNode(node, skipSplitCheck, ancestorVerified) {
    if (!node || node.nodeType !== 3) return;

    const parent = node.parentElement || node.parentNode;
    if (!skipSplitCheck && parent && parent.nodeType === 1 && parent.childNodes && parent.childNodes.length >= 2) {
      if (tryTranslateSplitTextElement(parent, ancestorVerified)) {
        return;
      }
    } else if (!skipSplitCheck && parent && parent.nodeType === 1 && splitTranslatedParents.has(parent)) {
      splitTranslatedParents.delete(parent);
    }

    if (!ancestorVerified && isExcludedForText(node)) return;
    const orig = getOriginalText(node);
    const wasCollapsed = collapsedSplitNodes.has(node);
    if (wasCollapsed) {
      collapsedSplitNodes.delete(node);
    }
    const core = orig.trim();
    const gMatch = core ? matchHeroGreeting(core, parent) : { matched: false, name: "" };

    if (gMatch.matched) {
      const customRes = resolveCustomGreetingForMatch(gMatch);
      if (customRes && greetingConfig.enabled) {
        applyGreetingAttrs(parent, customRes);
        applyTextNodeValue(node, wrapWhitespace(orig, customRes.titleText));
        return;
      }
      applyGreetingAttrs(parent, null);
    }

    const preRu = core && customLabelExactMap.size > 0 ? translateTrimmed(core) : undefined;
    const customOverride = core ? resolveCustomLabel(core, parent, preRu) : null;
    if (customOverride !== null) {
      applyTextNodeValue(node, wrapWhitespace(orig, customOverride));
      return;
    }

    const isFloatingAskPlaceholder = BARE_ASK_ANYTHING_RE.test(core) && isInsideFloatingComposerPill(parent);
    if (isFloatingAskPlaceholder && greetingConfig.enabled && greetingConfig.placeholder.trim()) {
      applyTextNodeValue(node, wrapWhitespace(orig, greetingConfig.placeholder.trim()));
      return;
    }

    if (currentLocale === "en") {
      applyTextNodeValue(node, orig);
      return;
    }
    if (core === "Free" && isInsideContextUsagePanel(parent)) {
      applyTextNodeValue(node, wrapWhitespace(orig, "Свободно"));
      return;
    }
    if (isFloatingAskPlaceholder) {
      const suffix = core.slice("Ask anything".length);
      applyTextNodeValue(node, wrapWhitespace(orig, "Спросите что угодно" + suffix));
      return;
    }
    const rawTranslated = preRu !== undefined ? preRu : translateTrimmed(core);
    // Avoid hiding standalone "An" / "An " (e.g. initials/author/badge with no sibling inline nodes)
    const isStandaloneAn = core === "An" && rawTranslated === "__EMPTY__" && (!parent || !parent.childNodes || parent.childNodes.length <= 1);
    const nextVal = isStandaloneAn ? null : translatePreservingWhitespace(orig, rawTranslated);
    if (nextVal !== null) {
      applyTextNodeValue(node, nextVal, { markEmpty: nextVal === "" });
    } else if (node.nodeValue !== orig) {
      applyTextNodeValue(node, orig);
    }
  }

  function processElementAttributes(el, ancestorVerified) {
    if (!el || el.nodeType !== 1) return;
    if (!ancestorVerified && isExcludedForAttributes(el)) return;

    let origMap = attrOriginals.get(el);
    let lastMap = attrLastWritten.get(el);

    for (let i = 0; i < TRANSLATABLE_ATTRS.length; i++) {
      const attr = TRANSLATABLE_ATTRS[i];
      const cur = getAttrSafe(el, attr);
      if (cur === null) {
        if (origMap) origMap.delete(attr);
        if (lastMap) lastMap.delete(attr);
        continue;
      }
      // Do not skip cur === "" when we saved a non-empty original (e.g. "__EMPTY__" attribute rollback on setLocale("en"))
      if (cur === "" && !(origMap && origMap.has(attr))) continue;

      if (!origMap) {
        origMap = new Map();
        attrOriginals.set(el, origMap);
      }
      if (!lastMap) {
        lastMap = new Map();
        attrLastWritten.set(el, lastMap);
      }

      const prevLast = lastMap.get(attr);
      if (!origMap.has(attr) || ((prevLast === undefined || cur !== prevLast) && cur !== origMap.get(attr))) {
        origMap.set(attr, cur);
      }
      const orig = origMap.get(attr);

      if (
        (attr === "placeholder" || attr === "data-placeholder") &&
        greetingConfig.enabled &&
        greetingConfig.placeholder.trim() &&
        COMPOSER_PLACEHOLDER_RE.test(orig.trim())
      ) {
        const nextPh = greetingConfig.placeholder.trim();
        if (cur !== nextPh && canWriteNode(el)) {
          lastMap.set(attr, nextPh);
          el.setAttribute(attr, nextPh);
        }
        continue;
      }

      const origTrim = orig.trim();
      const preRuAttr = origTrim && customLabelExactMap.size > 0 ? translateTrimmed(origTrim) : undefined;
      const attrCustom = resolveCustomLabel(origTrim, el, preRuAttr, { forAttr: true });
      if (attrCustom !== null) {
        if (cur !== attrCustom && canWriteNode(el)) {
          lastMap.set(attr, attrCustom);
          el.setAttribute(attr, attrCustom);
        }
        continue;
      }

      if (currentLocale === "en") {
        if (cur !== orig && canWriteNode(el)) {
          lastMap.set(attr, orig);
          el.setAttribute(attr, orig);
        }
      } else {
        const rawTranslatedAttr = origTrim ? (preRuAttr !== undefined ? preRuAttr : translateTrimmed(origTrim)) : null;
        // Preserve exact "__EMPTY__" attribute clearing/rollback (e.g. title="An" -> ""), while blocking whitespace-padded "An " -> " "
        let nextVal = (orig !== origTrim && origTrim === "An" && rawTranslatedAttr === "__EMPTY__")
          ? null
          : translatePreservingWhitespace(orig, rawTranslatedAttr);
        if (nextVal === null && (attr === "placeholder" || attr === "data-placeholder") && BARE_ASK_ANYTHING_RE.test(origTrim)) {
          nextVal = wrapWhitespace(orig, "Спросите что угодно" + origTrim.slice("Ask anything".length));
        }
        if (nextVal !== null) {
          if (cur !== nextVal && canWriteNode(el)) {
            lastMap.set(attr, nextVal);
            el.setAttribute(attr, nextVal);
          }
        } else if (cur !== orig && canWriteNode(el)) {
          lastMap.set(attr, orig);
          el.setAttribute(attr, orig);
        }
      }
    }
  }

  function processDocumentTitleFor(targetDoc, stateObj) {
    if (!targetDoc || typeof targetDoc.title !== "string") return;
    const cur = targetDoc.title;
    if (stateObj.orig === null || (cur !== stateObj.last && cur !== stateObj.orig)) {
      stateObj.orig = cur;
    }
    if (currentLocale === "en") {
      if (stateObj.orig !== null && cur !== stateObj.orig) {
        stateObj.last = stateObj.orig;
        targetDoc.title = stateObj.orig;
      }
      return;
    }
    const nextTitle = translatePreservingWhitespace(stateObj.orig);
    if (nextTitle !== null && cur !== nextTitle) {
      stateObj.last = nextTitle;
      targetDoc.title = nextTitle;
    }
  }

  const mainTitleState = { orig: originalDocTitle, last: lastWrittenDocTitle };
  const extraDocTitleStates = new WeakMap();

  function processDocumentTitle() {
    mainTitleState.orig = originalDocTitle;
    mainTitleState.last = lastWrittenDocTitle;
    processDocumentTitleFor(doc, mainTitleState);
    originalDocTitle = mainTitleState.orig;
    lastWrittenDocTitle = mainTitleState.last;
  }

  function processExtraDocumentTitle(extraDoc) {
    if (!extraDoc || extraDoc === doc || typeof extraDoc.title !== "string") return;
    let st = extraDocTitleStates.get(extraDoc);
    if (!st) {
      st = { orig: null, last: null };
      extraDocTitleStates.set(extraDoc, st);
    }
    processDocumentTitleFor(extraDoc, st);
  }

  // Extra roots (open ShadowRoots + same-origin iframe documents) for Swarm/sidecar panels
  const extraRoots = new Set();
  let observedExtraRoots = new WeakSet();
  let observedIframes = new WeakSet();
  const iframeLoadListeners = new Map();
  const subObservers = new Set();
  const subObserverEntries = new Map();
  let restoreAttachShadow = null;

  function detachExtraRoot(rootRef) {
    extraRoots.delete(rootRef);
    observedExtraRoots.delete(rootRef);
    const subMo = subObserverEntries.get(rootRef);
    if (subMo) {
      try { subMo.disconnect(); } catch (_e) {}
      subObservers.delete(subMo);
      subObserverEntries.delete(rootRef);
    }
  }

  function removeIframeListener(iframeEl, handler) {
    try {
      if (iframeEl && typeof iframeEl.removeEventListener === "function") {
        iframeEl.removeEventListener("load", handler);
      }
    } catch (_e) {}
    iframeLoadListeners.delete(iframeEl);
    observedIframes.delete(iframeEl);
  }

  function isExtraRootDetached(rootRef) {
    try {
      if (!rootRef) return true;
      if (rootRef.nodeType === 11 && rootRef.host && rootRef.host.isConnected === false) return true;
      if (rootRef.nodeType === 9 && rootRef.defaultView === null) return true;
    } catch (_e) {
      return true;
    }
    return false;
  }

  function pruneDetachedExtraRoots() {
    for (const rootRef of Array.from(extraRoots)) {
      if (isExtraRootDetached(rootRef)) {
        detachExtraRoot(rootRef);
      }
    }
    for (const [iframeEl, handler] of Array.from(iframeLoadListeners.entries())) {
      let detached = false;
      try {
        if (!iframeEl || iframeEl.isConnected === false) detached = true;
      } catch (_e) {
        detached = true;
      }
      if (detached) {
        removeIframeListener(iframeEl, handler);
      }
    }
  }

  function ensureExtraRootObserver(extraRoot, ownerDoc) {
    if (destroyed || isDestroying || !extraRoot || observedExtraRoots.has(extraRoot)) return;
    pruneDetachedExtraRoots();
    if (isExtraRootDetached(extraRoot)) return;
    const hostWin = (ownerDoc && ownerDoc.defaultView) || win;
    const MO =
      (hostWin && typeof hostWin.MutationObserver === "function" && hostWin.MutationObserver) ||
      (win && typeof win.MutationObserver === "function" && win.MutationObserver) ||
      (typeof MutationObserver === "function" ? MutationObserver : null);
    if (!MO) return;
    observedExtraRoots.add(extraRoot);
    let subMo = null;
    try {
      subMo = new MO((mutations) => handleMutations(mutations, ownerDoc || doc));
      const observeTarget = extraRoot.nodeType === 9 ? (extraRoot.documentElement || extraRoot.body || extraRoot) : extraRoot;
      if (observeTarget) {
        subMo.observe(observeTarget, {
          childList: true,
          subtree: true,
          characterData: true,
          characterDataOldValue: true,
          attributes: true,
          attributeFilter: TRANSLATABLE_ATTRS,
        });
        subObservers.add(subMo);
        subObserverEntries.set(extraRoot, subMo);
      } else {
        observedExtraRoots.delete(extraRoot);
      }
    } catch (_e) {
      observedExtraRoots.delete(extraRoot);
      if (subMo) {
        try { subMo.disconnect(); } catch (_de) {}
        subObservers.delete(subMo);
      }
      if (subObserverEntries.get(extraRoot) === subMo) {
        subObserverEntries.delete(extraRoot);
      }
    }
  }

  let activeVisitedRoots = null;

  function isSandboxedPreviewIframe(iframeEl) {
    if (!iframeEl || iframeEl.nodeType !== 1) return true;
    if (getAttrSafe(iframeEl, "sandbox") !== null || getAttrSafe(iframeEl, "srcdoc") !== null) return true;
    if (isHardExcludedElement(iframeEl, false) || isInsideProtectedChatContent(iframeEl)) return true;
    const tid = String(getAttrSafe(iframeEl, "data-testid") || "").toLowerCase();
    if (tid && /(?:preview|file-viewer|html|svg|artifact|sandbox)/.test(tid)) return true;
    return false;
  }

  function syncIframeDocument(iframeEl) {
    if (destroyed || !iframeEl || iframeEl.nodeType !== 1) return;
    if (isSandboxedPreviewIframe(iframeEl)) return;
    try {
      const idoc = iframeEl.contentDocument;
      if (!idoc || idoc === doc) return;
      const iroot = idoc.body || idoc.documentElement;
      if (!iroot) return;
      if (!isDestroying) extraRoots.add(idoc);
      if (activeVisitedRoots) {
        if (activeVisitedRoots.has(idoc)) return;
        activeVisitedRoots.add(idoc);
      }
      if (idoc.documentElement && typeof idoc.documentElement.setAttribute === "function") {
        idoc.documentElement.setAttribute("lang", currentLocale);
      }
      if (observer && !isDestroying) {
        ensureExtraRootObserver(idoc, idoc);
      }
      walkSubtree(iroot);
      processExtraDocumentTitle(idoc);
    } catch (_e) {
      // Cross-origin or sandboxed iframe — safely ignore
    }
  }

  function registerIframeElement(iframeEl) {
    if (destroyed || isDestroying || !iframeEl || iframeEl.nodeType !== 1) return;
    if (isSandboxedPreviewIframe(iframeEl)) return;
    if (iframeLoadListeners.size > 0) pruneDetachedExtraRoots();
    if (!iframeLoadListeners.has(iframeEl) && !observedIframes.has(iframeEl) && typeof iframeEl.addEventListener === "function") {
      observedIframes.add(iframeEl);
      const onLoad = () => {
        if (destroyed || isDestroying) return;
        syncIframeDocument(iframeEl);
      };
      iframeEl.addEventListener("load", onLoad);
      iframeLoadListeners.set(iframeEl, onLoad);
    }
    syncIframeDocument(iframeEl);
  }

  const CHROME_INSIDE_CONTENT_QUERY =
    'button, [role="button"], [role="menuitem"], [role="tooltip"], a[href^="sidecar://"], a[href^="SIDECAR://"], [data-testid="user-message-actions"], [data-testid="markdown-table-menu"], [data-testid="code-block-preview-button"], [data-testid="code-block-raw-button"]';

  function walkContentContainerChrome(containerEl) {
    const ElCtor = (win && typeof win.Element === "function" && win.Element) || (typeof Element === "function" ? Element : null);
    if (ElCtor && containerEl instanceof ElCtor && typeof containerEl.querySelectorAll === "function") {
      let chromeNodes = null;
      try {
        chromeNodes = containerEl.querySelectorAll(CHROME_INSIDE_CONTENT_QUERY);
      } catch (_qe) {
        chromeNodes = null;
      }
      if (chromeNodes) {
        if (chromeNodes.length === 0) return;
        const chromeSet = new Set();
        for (let ci = 0; ci < chromeNodes.length; ci += 1) {
          if (chromeNodes[ci]) chromeSet.add(chromeNodes[ci]);
        }
        for (let ci = 0; ci < chromeNodes.length; ci += 1) {
          const cn = chromeNodes[ci];
          if (!cn) continue;
          if (isHardExcludedElement(cn, false)) continue;
          let blocked = false;
          let p = cn.parentElement || cn.parentNode;
          while (p && p !== containerEl) {
            if (chromeSet.has(p) || (p.nodeType === 1 && isHardExcludedElement(p, false))) {
              blocked = true;
              break;
            }
            p = p.parentElement || p.parentNode;
          }
          if (!blocked) walkSubtree(cn, false);
        }
        return;
      }
    }
    const contentChildren = containerEl.childNodes;
    if (!contentChildren) return;
    for (let i = 0; i < contentChildren.length; i += 1) {
      walkSubtree(contentChildren[i], true);
    }
  }

  function walkSubtree(root, inContent, skipSplitCheck, ancestorVerified) {
    if (!root) return;
    const insideContent = Boolean(inContent);
    if (root.nodeType === 3) {
      if (insideContent) return;
      processTextNode(root, skipSplitCheck, Boolean(ancestorVerified));
      return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;

    let checkedSplit = false;
    let verifiedForChildren = Boolean(ancestorVerified);

    if (root.nodeType === 1) {
      // Never descend into excluded subtrees or their ShadowRoot (e.g. #rudex-studio-host, code/pre, monaco, xterm)
      if (isHardExcludedElement(root, false)) {
        if (insideContent) return;
        // Still allow placeholder/aria-label attributes on input/textarea/editable directly, without walking children
        const tag = root.tagName ? root.tagName.toUpperCase() : "";
        const ce = getAttrSafe(root, "contenteditable");
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          (typeof ce === "string" && ce.toLowerCase() !== "false") ||
          getAttrSafe(root, "role") === "textbox"
        ) {
          processElementAttributes(root, false);
        }
        return;
      }
      const isChrome = isChromeInsideContent(root);
      if (!isChrome && (insideContent || isContentContainer(root))) {
        walkContentContainerChrome(root);
        return;
      }
      // Verify ancestor chain ONCE at subtree root (after content-container check so buttons inside markdown are still translated!)
      if (!verifiedForChildren && !isChrome && isExcludedForText(root)) {
        return;
      }
      verifiedForChildren = true;
      processElementAttributes(root, true);
      const rTag = root.tagName ? root.tagName.toUpperCase() : "";
      if (rTag === "IFRAME") {
        if (!isDestroying) registerIframeElement(root);
        return;
      }
      if (root.shadowRoot) {
        if (!isDestroying) extraRoots.add(root.shadowRoot);
        if (observer && !isDestroying) {
          ensureExtraRootObserver(root.shadowRoot, root.ownerDocument || doc);
        }
        if (!activeVisitedRoots || !activeVisitedRoots.has(root.shadowRoot)) {
          if (activeVisitedRoots) activeVisitedRoots.add(root.shadowRoot);
          walkSubtree(root.shadowRoot, false, false, true);
        }
      }
      if (root.childNodes && root.childNodes.length >= 2) {
        checkedSplit = true;
        if (tryTranslateSplitTextElement(root, true)) {
          return;
        }
      }
    }

    const children = root.childNodes;
    if (!children) return;
    for (let i = 0; i < children.length; i++) {
      walkSubtree(children[i], false, checkedSplit, verifiedForChildren);
    }
  }

  // Mutation batching queue + burst circuit breaker
  const pendingNodes = new Set();
  const pendingAttrElements = new Set();
  let flushScheduled = false;
  let titleDirty = false;
  let lastCheckedDocTitle = null;
  let observer = null;
  let burstCooldownTimer = null;
  let flushDelayTimer = null;
  let burstCooldownUntil = 0;
  let flushBurstCount = 0;
  let flushBurstWindowStart = 0;

  function isDocDictating() {
    return Boolean(doc && doc.documentElement && getAttrSafe(doc.documentElement, "data-rudex-dictating") === "1");
  }

  // Single-pass ancestor classification: 0 = normal UI, 1 = fast-ignored subtree, 2 = markdown prose outside chrome
  function classifyMutationNode(node, stopOnProse, batchCache) {
    const startEl = node && node.nodeType === 1 ? node : getParentCrossingShadow(node);
    if (batchCache && startEl && batchCache.has(startEl)) {
      return batchCache.get(startEl);
    }
    const useFullScan = Boolean(batchCache) || !stopOnProse;
    let cur = startEl;
    let sawInteractiveChrome = false;
    let inMarkdownProse = false;
    let depth = 0;
    let result = 0;
    while (cur && depth < MAX_ANCESTOR_DEPTH) {
      if (cur.nodeType === 11 && cur.host) {
        cur = cur.host;
        depth += 1;
        continue;
      }
      if (cur.nodeType !== 1) break;
      if (batchCache && !sawInteractiveChrome && batchCache.has(cur)) {
        const hit = batchCache.get(cur);
        result = hit === 1 ? 1 : (inMarkdownProse ? 2 : hit);
        break;
      }
      if (isHardExcludedElement(cur, false)) {
        result = 1;
        break;
      }
      const cid = cur.id || "";
      if (cid === "rudex-voice-badge") {
        result = 1;
        break;
      }
      const tid = getAttrSafe(cur, "data-testid");
      if (tid === "live-transcript") {
        result = 1;
        break;
      }
      if (getAttrSafe(cur, "data-rudex-comp-mic-active") === "1") {
        result = 1;
        break;
      }
      const tag = cur.tagName ? cur.tagName.toUpperCase() : "";
      if (tag === "CANVAS") {
        result = 1;
        break;
      }
      if (!inMarkdownProse) {
        if (isChromeInsideContent(cur)) {
          sawInteractiveChrome = true;
        } else if (!sawInteractiveChrome && isContentContainer(cur)) {
          if (!useFullScan) {
            result = 2;
            break;
          }
          inMarkdownProse = true;
        }
      }
      cur = getParentCrossingShadow(cur);
      depth += 1;
    }
    if (result === 0 && inMarkdownProse) result = 2;
    if (batchCache && startEl) {
      batchCache.set(startEl, result);
    }
    return result;
  }

  function isInsideMarkdownProse(node) {
    return classifyMutationNode(node, true) === 2;
  }

  function isInsideFastIgnoredSubtree(node) {
    return classifyMutationNode(node, false) === 1;
  }

  const dirtyExtraDocs = new Set();

  function flushPending(expectedGen) {
    flushScheduled = false;
    if (destroyed || (expectedGen !== undefined && expectedGen !== lifecycleGen)) {
      pendingNodes.clear();
      pendingAttrElements.clear();
      dirtyExtraDocs.clear();
      titleDirty = false;
      return;
    }
    const now = Date.now();
    if (now < burstCooldownUntil) {
      scheduleCooldownFlush(burstCooldownUntil - now);
      return;
    }
    if (now - flushBurstWindowStart >= FLUSH_BURST_WINDOW_MS) {
      flushBurstWindowStart = now;
      flushBurstCount = 1;
    } else {
      flushBurstCount += 1;
      if (flushBurstCount > FLUSH_BURST_MAX_COUNT) {
        burstCooldownUntil = now + FLUSH_BURST_COOLDOWN_MS;
        flushBurstCount = 0;
        flushBurstWindowStart = burstCooldownUntil;
        scheduleCooldownFlush(FLUSH_BURST_COOLDOWN_MS);
        return;
      }
    }

    const nodes = Array.from(pendingNodes);
    const attrs = Array.from(pendingAttrElements);
    const extraTitleDocs = Array.from(dirtyExtraDocs);
    const shouldCheckTitle = titleDirty || (doc && typeof doc.title === "string" && doc.title !== lastCheckedDocTitle);
    titleDirty = false;
    dirtyExtraDocs.clear();
    pendingNodes.clear();
    pendingAttrElements.clear();

    for (let i = 0; i < attrs.length; i++) {
      if (destroyed) return;
      processElementAttributes(attrs[i]);
    }
    for (let i = 0; i < nodes.length; i++) {
      if (destroyed) return;
      walkSubtree(nodes[i]);
    }
    if (!destroyed && shouldCheckTitle) {
      processDocumentTitle();
      if (doc && typeof doc.title === "string") lastCheckedDocTitle = doc.title;
    }
    for (let i = 0; i < extraTitleDocs.length; i++) {
      if (destroyed) return;
      processExtraDocumentTitle(extraTitleDocs[i]);
    }
  }

  function scheduleCooldownFlush(delayMs) {
    if (destroyed || burstCooldownTimer) return;
    const setT = (win && typeof win.setTimeout === "function" && win.setTimeout.bind(win)) || (typeof setTimeout === "function" ? setTimeout : null);
    if (!setT) return;
    const gen = lifecycleGen;
    burstCooldownTimer = setT(() => {
      burstCooldownTimer = null;
      if (destroyed || gen !== lifecycleGen) return;
      if (pendingNodes.size > 0 || pendingAttrElements.size > 0 || dirtyExtraDocs.size > 0 || titleDirty) {
        flushPending(gen);
      }
    }, Math.max(16, delayMs));
  }

  function scheduleFlush() {
    if (destroyed || flushScheduled) return;
    const now = Date.now();
    if (now < burstCooldownUntil) {
      scheduleCooldownFlush(burstCooldownUntil - now);
      return;
    }
    flushScheduled = true;
    const gen = lifecycleGen;
    const inBurst = (now - flushBurstWindowStart) < FLUSH_BURST_WINDOW_MS && flushBurstCount >= 3;
    if (inBurst || isDocDictating()) {
      const setT = (win && typeof win.setTimeout === "function" && win.setTimeout.bind(win)) || (typeof setTimeout === "function" ? setTimeout : null);
      if (setT) {
        flushDelayTimer = setT(() => {
          flushDelayTimer = null;
          flushPending(gen);
        }, 40);
        return;
      }
      if (win && typeof win.requestAnimationFrame === "function") {
        win.requestAnimationFrame(() => flushPending(gen));
        return;
      }
    }
    if (typeof queueMicrotask === "function") {
      queueMicrotask(() => flushPending(gen));
    } else {
      Promise.resolve().then(() => flushPending(gen));
    }
  }

  function handleMutations(mutations, ownerDoc) {
    if (destroyed || !mutations) return;
    if (currentLocale === "en" && !greetingConfig.enabled && customLabels.length === 0) return;
    const batchClassCache = mutations.length > 1 ? new Map() : null;
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.type === "characterData") {
        const t = m.target;
        if (t && t.nodeType === 3) {
          const curVal = t.nodeValue || "";
          const lastVal = textLastWritten.get(t);
          if (curVal === "" && lastVal === "" && (collapsedSplitNodes.has(t) || emptyWrittenNodes.has(t))) {
            if (consumeSelfCollapsePrevVal(t, m.oldValue)) {
              continue;
            }
            // React/host explicitly cleared a previously collapsed/emptied text node to ""
            collapsedSplitNodes.delete(t);
            emptyWrittenNodes.delete(t);
            selfCollapsePrevVal.delete(t);
            textOriginals.set(t, "");
            textLastWritten.delete(t);
            if (classifyMutationNode(t, true, batchClassCache) === 0) {
              const p = t.parentElement || t.parentNode;
              if (p && p.nodeType === 1 && splitTranslatedParents.has(p)) {
                pendingNodes.add(p);
              } else {
                pendingNodes.add(t);
              }
            }
            continue;
          }
          if (lastVal === t.nodeValue) {
            consumeSelfCollapsePrevVal(t, m.oldValue);
            continue;
          }
          if (classifyMutationNode(t, true, batchClassCache) !== 0) continue;
          pendingNodes.add(t);
        }
      } else if (m.type === "attributes") {
        const el = m.target;
        if (el && el.nodeType === 1) {
          const lastMap = attrLastWritten.get(el);
          const attrName = m.attributeName;
          if (lastMap && attrName && lastMap.get(attrName) === getAttrSafe(el, attrName)) {
            continue;
          }
          if (el.id === "rudex-studio-host" || el.id === "agy-ru-studio-host") continue;
          if (isDocDictating() && doc && doc.activeElement === el && isHardExcludedElement(el, false)) continue;
          const attrParent = getParentCrossingShadow(el);
          if (attrParent && classifyMutationNode(attrParent, false, batchClassCache) === 1) continue;
          pendingAttrElements.add(el);
        }
      } else if (m.type === "childList") {
        if (m.target && m.target.nodeType === 1 && m.target.tagName === "TITLE") {
          if (ownerDoc && ownerDoc !== doc) {
            dirtyExtraDocs.add(ownerDoc);
          } else {
            titleDirty = true;
          }
          scheduleFlush();
          continue;
        }
        const targetClass = classifyMutationNode(m.target, false, batchClassCache);
        if (targetClass === 1) continue;
        const targetInMarkdown = targetClass === 2;
        const targetWasSplit = Boolean(m.target && m.target.nodeType === 1 && (splitTranslatedParents.has(m.target) || hasCollapsedTextChild(m.target)));
        let addedTextNode = false;
        let hadAddedNodes = false;
        if (m.addedNodes && m.addedNodes.length > 0) {
          hadAddedNodes = true;
          for (let j = 0; j < m.addedNodes.length; j++) {
            const an = m.addedNodes[j];
            if (!an) continue;
            if (targetInMarkdown) {
              if (an.nodeType === 3) continue;
              if (an.nodeType === 1) {
                const isChrome = isChromeInsideContent(an);
                if (!isChrome) {
                  const anTag = an.tagName ? an.tagName.toUpperCase() : "";
                  const isSimpleInlineMd = anTag === "SPAN" || anTag === "P" || anTag === "STRONG" || anTag === "EM" || anTag === "CODE" || anTag === "A" || anTag === "LI" || anTag === "B" || anTag === "I" || anTag === "BR" || anTag === "HR";
                  if (!isSimpleInlineMd && (an.childElementCount > 0 || (an.childElementCount === undefined && an.children && an.children.length > 0)) && typeof an.querySelectorAll === "function") {
                    const chromeNodes = an.querySelectorAll(CHROME_INSIDE_CONTENT_QUERY);
                    for (let ci = 0; chromeNodes && ci < chromeNodes.length; ci += 1) {
                      if (chromeNodes[ci]) pendingNodes.add(chromeNodes[ci]);
                    }
                  }
                  continue;
                }
              }
            }
            if (an.nodeType === 3) addedTextNode = true;
            pendingNodes.add(an);
          }
        }
        // Re-reconcile previously split-translated parents when siblings are removed (e.g. t0 unmounted)
        // OR when any sibling (including element nodes like <svg>/<span>) is added.
        if (m.removedNodes && m.removedNodes.length > 0 && targetWasSplit) {
          pendingNodes.add(m.target);
        } else if (hadAddedNodes && targetWasSplit) {
          pendingNodes.add(m.target);
        } else if (addedTextNode && !targetInMarkdown && m.target && m.target.nodeType === 1 && m.target.childNodes && m.target.childNodes.length >= 2 && m.target.childNodes.length <= 16) {
          pendingNodes.add(m.target);
        }
      }
    }
    if (pendingNodes.size > 0 || pendingAttrElements.size > 0 || dirtyExtraDocs.size > 0) {
      scheduleFlush();
    }
  }

  function installAttachShadowHook() {
    if (restoreAttachShadow) return;
    const ElProto = win && win.Element && win.Element.prototype;
    if (!ElProto || typeof ElProto.attachShadow !== "function") return;
    const origAttach = ElProto.attachShadow;
    if (origAttach.__rudexHooked) return;
    const wrappedAttach = function attachShadowWrapped(initOpts) {
      const sr = origAttach.apply(this, arguments);
      try {
        if (!destroyed && !isDestroying && sr && initOpts && initOpts.mode === "open" && this && classifyMutationNode(this, false) !== 1) {
          pruneDetachedExtraRoots();
          if (this.isConnected !== false && !isExtraRootDetached(sr)) {
            extraRoots.add(sr);
            ensureExtraRootObserver(sr, this.ownerDocument || doc);
            pendingNodes.add(sr);
            scheduleFlush();
          }
        }
      } catch (_e) {}
      return sr;
    };
    wrappedAttach.__rudexHooked = true;
    try {
      ElProto.attachShadow = wrappedAttach;
      restoreAttachShadow = () => {
        try {
          if (ElProto.attachShadow === wrappedAttach) {
            ElProto.attachShadow = origAttach;
          }
        } catch (_e) {}
      };
    } catch (_e) {}
  }

  function startObserver() {
    if (observer || (typeof win.MutationObserver !== "function" && typeof MutationObserver !== "function")) {
      return;
    }
    const MO = win.MutationObserver || MutationObserver;
    observer = new MO((mutations) => handleMutations(mutations, doc));

    const target = doc.documentElement || doc.body || doc;
    if (target) {
      observer.observe(target, {
        childList: true,
        subtree: true,
        characterData: true,
        characterDataOldValue: true,
        attributes: true,
        attributeFilter: TRANSLATABLE_ATTRS,
      });
    }
    installAttachShadowHook();
    for (const er of Array.from(extraRoots)) {
      const ownerD = er.nodeType === 9 ? er : (er.host && er.host.ownerDocument) || doc;
      ensureExtraRootObserver(er, ownerD);
    }
  }

  function translateDocument() {
    if (!doc || (destroyed && !isDestroying)) return;
    const prevBypass = bypassBurstLimit;
    bypassBurstLimit = true;
    const prevVisitedRoots = activeVisitedRoots;
    const visitedRoots = new Set();
    activeVisitedRoots = visitedRoots;
    try {
      if (!greetingConfig.enabled) {
        clearAllGreetingAttrs();
      }
      if (doc.documentElement && typeof doc.documentElement.setAttribute === "function") {
        doc.documentElement.setAttribute("lang", currentLocale);
      }
      const root = doc.body || doc.documentElement;
      if (root) {
        visitedRoots.add(root);
        walkSubtree(root);
      }
      processDocumentTitle();

      for (const er of Array.from(extraRoots)) {
        if (!er) {
          extraRoots.delete(er);
          continue;
        }
        if (visitedRoots.has(er)) continue;
        visitedRoots.add(er);
        if (er.nodeType === 11 && er.host) {
          if (er.host.isConnected === false || isHardExcludedElement(er.host, false)) {
            detachExtraRoot(er);
            continue;
          }
          walkSubtree(er);
        } else if (er.nodeType === 9) {
          try {
            if (er.defaultView === null) {
              detachExtraRoot(er);
              continue;
            }
            if (er.documentElement && typeof er.documentElement.setAttribute === "function") {
              er.documentElement.setAttribute("lang", currentLocale);
            }
            const subRoot = er.body || er.documentElement;
            if (subRoot && !visitedRoots.has(subRoot)) {
              visitedRoots.add(subRoot);
              walkSubtree(subRoot);
            }
            processExtraDocumentTitle(er);
          } catch (_e) {
            detachExtraRoot(er);
          }
        }
      }
      if (!isDestroying) pruneDetachedExtraRoots();
    } finally {
      activeVisitedRoots = prevVisitedRoots;
      bypassBurstLimit = prevBypass;
    }
  }

  function setLocale(nextLocale) {
    const normalized = nextLocale === "en" ? "en" : "ru";
    if (normalized === currentLocale) return;
    currentLocale = normalized;
    posDynCache.clear();
    negDynCache.clear();
    if (doc && doc.documentElement && typeof doc.documentElement.setAttribute === "function") {
      doc.documentElement.setAttribute("lang", currentLocale);
    }
    translateDocument();
  }

  function setGreetingConfig(nextCfg) {
    const nextNorm = normalizeGreetingConfig(nextCfg);
    try {
      if (JSON.stringify(nextNorm) === JSON.stringify(greetingConfig)) return;
    } catch (_e) {}
    greetingConfig = nextNorm;
    if (!greetingConfig.enabled || !greetingConfig.subtitle.trim()) {
      clearAllGreetingAttrs();
    }
    translateDocument();
  }

  function getGreetingConfig() {
    return Object.assign({}, greetingConfig);
  }

  function getCapturedUserName() {
    return capturedUserName;
  }

  function setCustomLabels(nextList) {
    const nextNorm = normalizeCustomLabels(nextList);
    try {
      if (JSON.stringify(nextNorm) === JSON.stringify(customLabels)) return;
    } catch (_e) {}
    customLabels = nextNorm;
    rebuildCustomLabelIndexes();
    translateDocument();
  }

  function getCustomLabels() {
    return customLabels.map((r) => Object.assign({}, r));
  }

  function getOriginalTextForElement(el) {
    if (!el || el.nodeType !== 1) return "";
    const parts = [];
    const walk = (n) => {
      if (!n) return;
      if (n.nodeType === 3) {
        const orig = textOriginals.has(n) ? textOriginals.get(n) : (n.nodeValue || "");
        if (orig && orig.trim()) parts.push(orig.trim());
        return;
      }
      if (n.nodeType === 1 && n.childNodes) {
        for (let i = 0; i < n.childNodes.length; i += 1) walk(n.childNodes[i]);
      }
    };
    walk(el);
    if (parts.length > 0) return parts.join(" ").trim();
    const attrMap = attrOriginals.get(el);
    if (attrMap) {
      for (const a of ["placeholder", "data-placeholder", "aria-label", "title"]) {
        if (attrMap.has(a)) return String(attrMap.get(a) || "").trim();
      }
    }
    return String(getAttrSafe(el, "placeholder") || getAttrSafe(el, "aria-label") || getAttrSafe(el, "title") || "").trim();
  }

  function getLocale() {
    return currentLocale;
  }

  function init() {
    destroyed = false;
    isDestroying = false;
    burstCooldownUntil = 0;
    flushBurstCount = 0;
    translateDocument();
    startObserver();
  }

  function start(nextLocale) {
    if (nextLocale === "ru" || nextLocale === "en") {
      currentLocale = nextLocale;
    }
    init();
  }

  function destroy(destroyOpts) {
    if (destroyed) return;
    destroyed = true;
    lifecycleGen += 1;
    flushScheduled = false;
    titleDirty = false;
    lastCheckedDocTitle = null;
    pendingNodes.clear();
    pendingAttrElements.clear();
    dirtyExtraDocs.clear();
    posDynCache.clear();
    negDynCache.clear();
    if (flushDelayTimer) {
      try {
        const clearT = (win && typeof win.clearTimeout === "function" && win.clearTimeout.bind(win)) || (typeof clearTimeout === "function" ? clearTimeout : null);
        if (clearT) clearT(flushDelayTimer);
      } catch (_e) {}
      flushDelayTimer = null;
    }
    if (burstCooldownTimer) {
      try {
        const clearT = (win && typeof win.clearTimeout === "function" && win.clearTimeout.bind(win)) || (typeof clearTimeout === "function" ? clearTimeout : null);
        if (clearT) clearT(burstCooldownTimer);
      } catch (_e) {}
      burstCooldownTimer = null;
    }
    if (observer) {
      try { observer.disconnect(); } catch (_e) {}
      observer = null;
    }
    for (const subMo of subObservers) {
      try {
        subMo.disconnect();
      } catch (_e) {}
    }
    subObservers.clear();
    subObserverEntries.clear();
    observedExtraRoots = new WeakSet();
    for (const [iframeEl, handler] of Array.from(iframeLoadListeners.entries())) {
      removeIframeListener(iframeEl, handler);
    }
    observedIframes = new WeakSet();
    selfCollapsePrevVal = new WeakMap();
    if (restoreAttachShadow) {
      restoreAttachShadow();
      restoreAttachShadow = null;
    }
    const shouldRestore = !(destroyOpts && destroyOpts.restore === false);
    if (shouldRestore && doc) {
      const prevLocale = currentLocale;
      const prevGreeting = greetingConfig;
      const prevCustomLabels = customLabels;
      isDestroying = true;
      try {
        currentLocale = "en";
        greetingConfig = normalizeGreetingConfig(DEFAULT_GREETING_CONFIG);
        customLabels = [];
        rebuildCustomLabelIndexes();
        translateDocument();
      } catch (_e) {
        // Best-effort teardown rollback
      } finally {
        isDestroying = false;
        currentLocale = prevLocale;
        greetingConfig = prevGreeting;
        customLabels = prevCustomLabels;
        rebuildCustomLabelIndexes();
      }
    }
    extraRoots.clear();
    clearAllGreetingAttrs();
  }

  return {
    init,
    start,
    destroy,
    setLocale,
    getLocale,
    setGreetingConfig,
    getGreetingConfig,
    setCustomLabels,
    getCustomLabels,
    getOriginalTextForElement,
    getCapturedUserName,
    resolveGreetingTemplate,
    getTimeGreeting,
    translateDocument,
    translatePreservingWhitespace,
    walkSubtree,
    processTextNode,
    processElementAttributes,
    isExcludedForText,
    isExcludedForAttributes,
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    createDomTranslator,
    DEFAULT_GREETING_CONFIG,
    normalizeGreetingConfig,
  };
}
