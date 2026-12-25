"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const { app, ipcMain, webContents, dialog, shell, protocol, session, BaseWindow, BrowserWindow, screen, clipboard, nativeImage, Notification } = require("electron");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { fileURLToPath, pathToFileURL } = require("url");
const { spawn, spawnSync, execFile, execFileSync } = require("child_process");

let cachedLocale = null;
let ipcRegistered = false;
let mediaProtocolRegistered = false;
let hubBundleInterceptorRegistered = false;
const hubBundleOriginByWcId = new Map();
const cancelledMainJsByWcId = new Map();
const watchedHubBundleWcIds = new Set();
let lastHotkeyAt = 0;
let lastPanelHotkeyAt = 0;
let lastLiveEditHotkeyAt = 0;
let lastActiveChatKey = "__new__";

let studioSettingsCache = null;
let studioSettingsMtimeMs = -1;
let studioChatsCache = null;
let studioChatsMtimeMs = -1;
let studioChatsCtimeMs = -1;
let studioChatsSize = -1;
let quotaStoreCache = null;
// Order IPC replies and broadcasts from this process, even within the same millisecond.
let quotaRevision = 0;
let quotaSummaryCache = { key: "", locale: "", at: 0, value: null };
let quotaSummaryLightCache = { key: "", locale: "", at: 0, storeRef: null, prevCachedRef: null, value: null };
function invalidateQuotaSummaryCache(clearValue) {
  quotaRevision += 1;
  if (clearValue) {
    quotaSummaryCache = { key: "", locale: "", at: 0, value: null };
    quotaSummaryLightCache = { key: "", locale: "", at: 0, storeRef: null, prevCachedRef: null, value: null };
  } else {
    quotaSummaryCache.at = 0;
    quotaSummaryLightCache.at = 0;
  }
}

let queueWatcher = null;
let deliveredWatcher = null;
let liveEditDebounceTimer = null;
let liveEditLastBroadcastSig = "";
let updateBootTimer = null;
let updateIntervalTimer = null;
let quotaMonitorTimer = null;
let quotaQuitHooked = false;
let quotaAlertsCache = null;
let lastOfflineQuotaTaskSig = "";
let updateCheckInflight = null;
let updateInstallInflight = null;
let postAppUpdateScheduled = false;
let pluginDirWatcher = null;
let pluginRemovalPollTimer = null;
let pluginRemovalDebounceTimer = null;
let pluginRemovedLive = false;
let pluginRemovalQuitHooked = false;
let osSummonPollTimer = null;
let lastOsSummonId = "";
let updateStatusState = {
  status: "idle",
  available: false,
  reason: "",
  updateKey: "",
  lastCheckedAt: 0,
  error: "",
  installed: null,
  remote: null,
};

const allowedLiveEditSourcePaths = new Set();
const activeNotifications = new Set();
const listeners = new Set();
let uiMaps = null;

const MAX_PERSONA_BODY_BYTES = 23000;
const MAX_STORED_CHATS = 120;
const FIVE_HOUR_MS = 5 * 60 * 60 * 1000;
const SEVEN_DAY_MS = 7 * 24 * 60 * 60 * 1000;
const LIVE_EDIT_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const LIVE_EDIT_FALLBACK_MAX_AGE_MS = 60 * 60 * 1000;
let liveEditSeqCounter = 0;
let liveEditMediaSeqCounter = 0;

const transcriptSummaryCache = new Map();
const transcriptPathToKey = new Map();
const MAX_TRANSCRIPT_CACHE = 512;
let transcriptDiskCachePath = "";
let transcriptDiskCacheLoaded = false;
let transcriptDiskCacheDirty = false;
let transcriptDiskFlushTimer = null;

function getTranscriptCachePath() {
  try {
    if (app && typeof app.getPath === "function") {
      const ud = app.getPath("userData");
      if (ud) return path.join(ud, "agy_studio_transcript_cache.json");
    }
  } catch {}
  return "";
}

function ensureTranscriptDiskCacheLoaded() {
  const cachePath = getTranscriptCachePath();
  if (transcriptDiskCacheLoaded && cachePath === transcriptDiskCachePath) return;
  if (cachePath !== transcriptDiskCachePath) {
    transcriptSummaryCache.clear();
    transcriptPathToKey.clear();
    transcriptDiskCachePath = cachePath;
    transcriptDiskCacheDirty = false;
    if (transcriptDiskFlushTimer) {
      try { clearTimeout(transcriptDiskFlushTimer); } catch {}
      transcriptDiskFlushTimer = null;
    }
  }
  transcriptDiskCacheLoaded = true;
  if (!cachePath) return;
  try {
    const st = fs.statSync(cachePath);
    if (!st || !st.isFile() || st.size < 2 || st.size > 8 * 1024 * 1024) return;
    const parsed = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    const entries = parsed && parsed.v === 1 && parsed.e && typeof parsed.e === "object" ? parsed.e : null;
    if (!entries) return;
    const keys = Object.keys(entries);
    const startIdx = keys.length > MAX_TRANSCRIPT_CACHE ? keys.length - MAX_TRANSCRIPT_CACHE : 0;
    for (let i = startIdx; i < keys.length; i += 1) {
      const lp = keys[i];
      const rec = entries[lp];
      if (!lp || !Array.isArray(rec) || rec.length < 5) continue;
      const mRound = Number(rec[0]);
      const sz = Number(rec[1]);
      if (!Number.isFinite(mRound) || !Number.isFinite(sz) || sz < 0) continue;
      const rawSteps = Array.isArray(rec[4]) ? rec[4] : [];
      const steps = new Array(rawSteps.length);
      let sLen = 0;
      for (let j = 0; j < rawSteps.length; j += 1) {
        const tuple = rawSteps[j];
        if (!Array.isArray(tuple) || tuple.length < 4) continue;
        steps[sLen++] = {
          ts: Number(tuple[0]) || 0,
          units: Number(tuple[1]) || 20,
          weight: Number(tuple[2]) || 1,
          family: tuple[3] === 1 ? "claudeGpt" : "gemini",
        };
      }
      steps.length = sLen;
      const ck = lp + ":" + mRound + ":" + sz;
      transcriptSummaryCache.set(ck, {
        steps,
        titleGuess: typeof rec[2] === "string" ? rec[2] : "",
        lastModel: typeof rec[3] === "string" ? rec[3] : "",
        mtimeMs: mRound,
      });
      transcriptPathToKey.set(lp, ck);
    }
  } catch {}
}

function scheduleTranscriptDiskCacheFlush() {
  if (!transcriptDiskCacheDirty || transcriptDiskFlushTimer) return;
  const targetPath = transcriptDiskCachePath || getTranscriptCachePath();
  if (!targetPath || !fs.promises || typeof fs.promises.writeFile !== "function") return;
  transcriptDiskFlushTimer = setTimeout(() => {
    transcriptDiskFlushTimer = null;
    if (!transcriptDiskCacheDirty) return;
    const curPath = transcriptDiskCachePath;
    if (!curPath || curPath !== targetPath) return;
    transcriptDiskCacheDirty = false;
    try {
      const out = {};
      for (const [lp, ck] of transcriptPathToKey.entries()) {
        const val = transcriptSummaryCache.get(ck);
        if (!val) continue;
        const lastColon = ck.lastIndexOf(":");
        const prevColon = lastColon > 0 ? ck.lastIndexOf(":", lastColon - 1) : -1;
        if (prevColon <= 0) continue;
        const mRound = Number(ck.slice(prevColon + 1, lastColon));
        const sz = Number(ck.slice(lastColon + 1));
        if (!Number.isFinite(mRound) || !Number.isFinite(sz)) continue;
        const compactSteps = val.steps.map((s) => [s.ts, s.units, s.weight, s.family === "claudeGpt" ? 1 : 0]);
        out[lp] = [mRound, sz, val.titleGuess || "", val.lastModel || "", compactSteps];
      }
      const payload = JSON.stringify({ v: 1, e: out });
      const tmpPath = `${curPath}.${process.pid}.${Date.now()}.tmp`;
      fs.promises.writeFile(tmpPath, payload, "utf8")
        .then(() => fs.promises.rename(tmpPath, curPath))
        .catch(() => { fs.promises.unlink(tmpPath).catch(() => {}); });
    } catch {}
  }, 1500);
  if (transcriptDiskFlushTimer && typeof transcriptDiskFlushTimer.unref === "function") {
    transcriptDiskFlushTimer.unref();
  }
}
const UUID_EXACT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_MINI_FIELDS = {
  status: true,
  lang: true,
  tps: true,
  respTokens: false,
  chatTokens: false,
  model: false,
  quota: false,
  quotaIcon: true,
  exportBtn: false,
  sparkline: true,
  persona: true,
  otherWins: true,
  medStats: true,
  medQuota: true,
  medModel: true,
};
const VALID_APPEARANCE_PRESETS = new Set([
  "native",
  "antigravity-dark",
  "antigravity-light",
  "mint-light",
  "clay-light",
  "sakura-light",
  "iris-light",
  "deep-ocean",
  "claude-code-dark",
  "claude-code-light",
  "claude-terminal",
  "codex-dark",
  "codex-light",
  "opencode-dark",
  "opencode-light",
  "liquid-glass",
  "obsidian-glass",
  "midnight-neon",
  "warm-contrast",
  "light-paper",
  "emerald-void",
  "crimson-noir",
  "tokyo-night",
  "sakura-dusk",
  "nordic-frost",
  "custom",
]);
const VALID_WALLPAPER_TYPES = new Set(["none", "gradient", "image", "video"]);
const VALID_GRADIENT_PRESETS = new Set(["antigravity", "claude-ember", "claude-parchment", "aurora", "cosmic", "sunset", "emerald", "cyber", "silk", "sakura", "ocean", "amber", "mist"]);
const VALID_GRADIENT_STYLES = new Set(["linear", "radial", "mesh"]);
const VALID_WALLPAPER_FITS = new Set(["cover", "contain", "fill"]);
const VALID_TINT_BLENDS = new Set(["normal", "multiply", "screen", "overlay", "soft-light"]);
const VALID_MESSAGE_STYLES = new Set(["glass", "solid", "minimal"]);
const VALID_BORDER_PRESETS = new Set(["airy", "crisp", "contrast"]);
const VALID_UI_STYLE_PARTS = new Set(["antigravity", "claude-code", "codex", "opencode"]);
const DEFAULT_UI_STYLE = {
  preset: "antigravity",
  composer: "antigravity",
  chat: "antigravity",
  modelSelector: "antigravity",
  composerRadius: 0,
  composerMaxWidth: 0,
  composerPadY: 0,
  composerShadow: "preset",
  userBubbleAlign: "preset",
  userBubbleMaxWidth: 0,
  chatGap: 0,
  agentAccentBar: "preset",
  modelBtnStyle: "preset",
  modelMenuDensity: "preset",
};
const VALID_UI_FONTS = new Set([
  "system", "custom", "chatgpt-sans", "opencode-mono",
  "claude-sans", "claude-serif", "claude-lora", "claude-mono-ui",
  "geist", "golos", "onest", "manrope", "plus-jakarta",
  "segoe", "inter", "rubik", "nunito", "ibm-plex", "georgia",
]);
const VALID_MONO_FONTS = new Set([
  "system", "custom", "opencode-mono", "claude-mono",
  "geist-mono", "fira", "ibm-plex-mono", "source-code-pro",
  "space-mono", "ubuntu-mono", "cascadia", "jetbrains", "consolas",
]);
const VALID_ANY_SLOT_FONTS = new Set(["inherit", "custom", ...VALID_UI_FONTS, ...VALID_MONO_FONTS]);
const SAFE_FONT_NAME_RE = /[^a-zA-Zа-яА-ЯёЁ0-9 _\-().]/g;
const VALID_DENSITIES = new Set(["compact", "comfortable", "spacious"]);
const VALID_STUDIO_THEMES = new Set(["obsidian", "frosted", "antigravity-light", "claude-dark", "claude-light", "minimal-mono", "aurora", "neon-cyber"]);
const VALID_STUDIO_LAYOUTS = new Set(["sidebar", "rail", "topbar", "floating-glass"]);
const VALID_STUDIO_ACCENT_MODES = new Set(["theme", "custom"]);
const VALID_STUDIO_FONT_MODES = new Set(["theme", "system", "mono"]);
const VALID_STUDIO_HEADER_STYLES = new Set(["solid", "translucent", "minimal"]);
const VALID_STUDIO_MOTIONS = new Set(["full", "reduced"]);
const VALID_WIDGET_THEMES = new Set(["glass", "claude", "island", "neon", "minimal", "solid"]);
const VALID_WIDGET_SCALES = new Set(["sm", "md", "lg"]);
const DEFAULT_STUDIO_UI = {
  windowTheme: "obsidian",
  windowLayout: "sidebar",
  widgetTheme: "glass",
  widgetScale: "md",
  widgetRadius: 999,
  widgetOpacity: 92,
  widgetFont: "inherit",
  widgetFontCustom: "",
  widgetFontSize: 12,
  studioOpacity: 96,
  studioBackdropDim: 38,
  studioRadius: 14,
  studioBlur: 18,
  studioDensity: "comfortable",
  studioSidebarWidth: 216,
  studioAccentMode: "theme",
  studioAccentColor: "",
  studioFontMode: "theme",
  studioHeaderStyle: "solid",
  studioMotion: "full",
  appScale: 100,
  studioScale: 100,
  widgetZoom: 100,
  pinnedResizeEnabled: true,
  widgetGearBehavior: "widget-settings", // "widget-settings" | "last-tab"
  closeAfterApply: false,
};
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SAFE_MEDIA_FILE_RE = /^[a-zA-Z0-9._-]{1,120}$/;
const STUDIO_MEDIA_MIMES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

const DEFAULT_GREETING = {
  enabled: false,
  mode: "time-of-day",
  title: "",
  subtitle: "",
  displayName: "",
  placeholder: "",
};

const VALID_COMPOSER_EFFECTS = new Set(["none", "snow", "autumn"]);
const VALID_AUTUMN_PALETTES = new Set(["classic", "amber", "crimson", "nordic"]);
const VALID_SNOW_PALETTES = new Set(["classic", "glacier", "aurora", "silver"]);
const VALID_SNOW_ENGINES = new Set(["rudex", "native"]);
const VALID_PILE_MODES = new Set(["none", "light", "heavy"]);
const VALID_OVERRIDE_SHADOWS = new Set(["", "none", "soft", "medium", "deep"]);
const DEFAULT_AUTUMN_LEAVES = {
  density: 58,
  wind: 42,
  fallHeight: 158,
  pile: true,
  pileMode: "light",
  pileAmount: 100,
  pileCursor: true,
  cursorRepel: true,
  cursorFade: false,
  cursorStrength: 100,
  cornerGlow: true,
  typingGust: true,
  pauseOnBlur: true,
  fpsMode: "auto",
  palette: "classic",
};
const DEFAULT_SNOW_CONFIG = {
  pile: true,
  pileMode: "heavy",
  pileAmount: 100,
  pileCursor: true,
  cursorRepel: true,
  cursorFade: false,
  cursorStrength: 100,
  density: 58,
  wind: 35,
  fallHeight: 158,
  cornerGlow: true,
  typingGust: true,
  pauseOnBlur: true,
  fpsMode: "auto",
  palette: "classic",
  engine: "rudex",
};
const DEFAULT_HIDDEN_ELEMENTS = {
  attachPlus: false,
  modelSelector: false,
  toolsButton: false,
  turboButton: false,
  contextIndicator: false,
  micButton: false,
  sendButton: false,
  composerTopBar: false,
  sidebarSearch: false,
  sidebarAutomations: false,
  sidebarPlugins: false,
};
const DEFAULT_CONTEXT_WINDOW = {
  barInstructionsColor: "",
  barChatColor: "",
  barTrackColor: "",
  ringColor: "",
  accentWarnColor: "",
  bgOpacity: 100,
  blur: 20,
  radius: 14,
  compact: false,
  showUsageSection: true,
};

const DEFAULT_APPEARANCE = {
  presetId: "native",
  uiPolish: true,
  composerEffect: "snow",
  seasonalSnow: true,
  hideSnowDismissBtn: false,
  autumnLeaves: Object.assign({}, DEFAULT_AUTUMN_LEAVES),
  snowConfig: Object.assign({}, DEFAULT_SNOW_CONFIG),
  hiddenElements: Object.assign({}, DEFAULT_HIDDEN_ELEMENTS),
  nativeContextIndicator: null,
  contextWindow: Object.assign({}, DEFAULT_CONTEXT_WINDOW),
  customAccent: false,
  accentColor: "#2f71e3",
  canvasBg: "#070708",
  cardBg: "#131317",
  customSidebarBg: false,
  sidebarBg: "#0d0d11",
  customBorderColor: false,
  borderColor: "#26262c",
  glassOpacity: 78,
  sidebarOpacity: 72,
  glassBlur: 12,
  messageCardOpacity: 74,
  messageStyle: "glass",
  borderPreset: "crisp",
  borderStrength: 50,
  highContrastText: true,
  overridesPaused: false,
  elementOverrides: [],
  radius: 12,
  corners: {
    mode: "linked",
    all: 12,
    messages: 12,
    composer: 12,
    buttons: 10,
    cards: 12,
    code: 10,
    sidebar: 10,
    overlays: 14,
    inputs: 10,
  },
  wallpaper: {
    type: "none",
    gradientPreset: "antigravity",
    gradStyle: "linear",
    gradColors: ["#15151a", "#0d0d11", "#070708"],
    gradAngle: 135,
    gradAnimated: true,
    gradSpeed: 18,
    mediaFile: "",
    mediaUrl: "",
    mediaMime: "",
    fit: "cover",
    posX: 50,
    posY: 50,
    offsetX: 0,
    offsetY: 0,
    dim: 45,
    blur: 0,
    opacity: 85,
    brightness: 100,
    contrast: 100,
    saturate: 100,
    hue: 0,
    scale: 100,
    rotate: 0,
    flipX: false,
    flipY: false,
    vignette: 0,
    tintEnabled: false,
    tintOpacity: 35,
    tintBlend: "normal",
    playbackRate: 1,
    pauseWhenHidden: true,
  },
  typography: {
    uiFont: "system",
    monoFont: "system",
    inputFont: "inherit",
    userMsgFont: "inherit",
    agentFont: "inherit",
    thinkingFont: "inherit",
    uiFontCustom: "",
    inputFontCustom: "",
    userMsgFontCustom: "",
    agentFontCustom: "",
    thinkingFontCustom: "",
    monoFontCustom: "",
    fontSize: 14,
    uiFontSize: 0,
    inputFontSize: 0,
    agentFontSize: 0,
    codeFontSize: 0,
    lineHeight: 1.55,
    chatMaxWidth: 0,
    density: "comfortable",
  },
  uiStyle: Object.assign({}, DEFAULT_UI_STYLE),
};

const RETRYABLE_RENAME_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);

function sleepSyncShort(ms) {
  const delay = Math.max(5, Math.min(500, Math.round(Number(ms) || 25)));
  try {
    const buf = new Int32Array(new SharedArrayBuffer(4));
    Atomics.wait(buf, 0, 0, delay);
    return;
  } catch {}
  const end = Date.now() + delay;
  while (Date.now() < end) {}
}

const SENSITIVE_USER_JSON_BASENAMES = new Set([
  "agy_studio_settings.json",
  "agy_studio_chats.json",
  "agy_studio_quota.json",
  "agy_studio_quota_alerts.json",
  "agy_studio_drafts.json",
  "composer_drafts.json",
  "agy_studio_input_history.json",
  "input_history.json",
  "rudex_pc_config.json",
  "rudex_ssh_config.json",
  "rudex_ssh_chat_targets.json",
  "rudex_phone_config.json",
  "studio_phone_anchors.json",
  "studio_ssh_anchors.json",
  "agy_studio_update_state.json",
  "rudex_repatch_state.json",
  "rudex_resume_chat.json",
  "mcp_config.json",
]);

const SAFE_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const SAFE_DATA_URL_NON_IMAGE_MIME_TYPES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/opus",
  "audio/wav",
  "audio/mpeg",
  "audio/mp4",
  "audio/aac",
  "audio/flac",
  "application/pdf",
  "text/plain",
  "application/json",
  "application/octet-stream",
]);

function sanitizeSafeImageMime(rawMime, fallback = "image/png") {
  const clean = typeof rawMime === "string" ? rawMime.split(";")[0].trim().toLowerCase() : "";
  if (clean === "image/jpg") return "image/jpeg";
  return SAFE_IMAGE_MIME_TYPES.has(clean) ? clean : fallback;
}

function sanitizeSafeDataUrlMime(rawMime, isImage) {
  if (isImage) return sanitizeSafeImageMime(rawMime, "image/png");
  const clean = typeof rawMime === "string" ? rawMime.split(";")[0].trim().toLowerCase() : "";
  if (clean.startsWith("image/")) return sanitizeSafeImageMime(clean, "image/png");
  return SAFE_DATA_URL_NON_IMAGE_MIME_TYPES.has(clean) ? clean : "application/octet-stream";
}

function resolveSensitiveFileMode(filePath, opts) {
  if (process.platform === "win32") return undefined;
  if (opts && typeof opts.mode === "number") return opts.mode;
  const base = filePath ? path.basename(String(filePath)).toLowerCase() : "";
  return SENSITIVE_USER_JSON_BASENAMES.has(base) ? 0o600 : undefined;
}

function writeFileAtomic(filePath, content, opts) {
  const dir = path.dirname(filePath);
  const isSym = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
  if (opts && opts.noMkdir === true) {
    if (!fs.existsSync(dir)) return false;
  } else {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (isSym(dir) || isSym(filePath)) {
    throw new Error(`Refusing atomic write through symlink: ${filePath}`);
  }
  const fileMode = resolveSensitiveFileMode(filePath, opts);
  const writeOpts = fileMode !== undefined
    ? { encoding: "utf8", mode: fileMode, flag: "wx" }
    : { encoding: "utf8", flag: "wx" };
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  try {
    fs.writeFileSync(tmpPath, content, writeOpts);
    if (fileMode !== undefined) {
      try { fs.chmodSync(tmpPath, fileMode); } catch {}
    }
    if (isSym(filePath)) {
      throw new Error(`Refusing atomic rename over symlink: ${filePath}`);
    }
    let renamed = false;
    let lastRenameErr = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        fs.renameSync(tmpPath, filePath);
        renamed = true;
        break;
      } catch (err) {
        lastRenameErr = err;
        const code = err && err.code ? String(err.code) : "";
        if (attempt < 3 && RETRYABLE_RENAME_CODES.has(code)) {
          sleepSyncShort(25 * (attempt + 1));
          continue;
        }
        break;
      }
    }
    if (!renamed) {
      throw lastRenameErr || new Error(`Atomic rename failed: ${filePath}`);
    }
  } catch (err) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
  if (fileMode !== undefined) {
    try { fs.chmodSync(filePath, fileMode); } catch {}
  }
  return true;
}

function writeJsonAtomic(filePath, obj, opts) {
  return writeFileAtomic(filePath, JSON.stringify(obj, null, 2) + "\n", opts);
}

function writeJsonAtomicIfChanged(filePath, obj, opts) {
  const serialized = JSON.stringify(obj, null, 2) + "\n";
  try {
    if (fs.existsSync(filePath) && fs.readFileSync(filePath, "utf8") === serialized) {
      return false;
    }
  } catch {}
  writeFileAtomic(filePath, serialized, opts);
  return true;
}

function truncateUtf8Bytes(str, maxBytes) {
  const s = String(str || "");
  if (Buffer.byteLength(s, "utf8") <= maxBytes) return s;
  let end = Math.min(s.length, maxBytes);
  while (end > 0 && Buffer.byteLength(s.slice(0, end), "utf8") > maxBytes) {
    end -= Math.max(1, Math.floor((Buffer.byteLength(s.slice(0, end), "utf8") - maxBytes) / 2));
  }
  while (end > 0 && Buffer.byteLength(s.slice(0, end), "utf8") > maxBytes) {
    end -= 1;
  }
  return s.slice(0, Math.max(0, end));
}

function clampNum(val, min, max, fallback) {
  if (val === null || val === undefined || val === "") return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeHexColor(val, fallback) {
  return typeof val === "string" && HEX_COLOR_RE.test(val.trim()) ? val.trim().toLowerCase() : fallback;
}

function sanitizeMediaUrl(val) {
  if (typeof val !== "string") return "";
  let s = val.trim();
  if (!s) return "";
  if (s.startsWith("rudex-media://local/")) {
    s = "agy-media://local/" + s.slice("rudex-media://local/".length);
  }
  if (!s.startsWith("agy-media://local/")) return "";
  if (s.length > 240) return "";
  if (/[\s"'<>()\\]/.test(s) || s.includes("..")) return "";
  const tail = s.slice("agy-media://local/".length);
  if (!tail || tail.includes("/") || tail.includes("\\")) return "";
  return s;
}

function sanitizeGreeting(raw) {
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

function sanitizeCustomFontName(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(SAFE_FONT_NAME_RE, "").trim().slice(0, 64);
}

function hasBalancedSelectorDelimiters(sel) {
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = "";
  for (let i = 0; i < sel.length; i += 1) {
    const ch = sel[i];
    if (ch === "\\" && i + 1 < sel.length) {
      i += 1;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")") {
      if (parenDepth === 0) return false;
      parenDepth -= 1;
    } else if (ch === "[") {
      bracketDepth += 1;
    } else if (ch === "]") {
      if (bracketDepth === 0) return false;
      bracketDepth -= 1;
    }
  }
  return !quote && parenDepth === 0 && bracketDepth === 0;
}

function sanitizeElementOverrides(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const hex3Re = /^#([0-9a-fA-F]{3})$/;
  const rgbFnRe = /^rgba?\(\s*(?:\d{1,3}%?(?:\s*,\s*|\s+)){2}\d{1,3}%?(?:\s*(?:,|\/)\s*(?:0?\.\d+|1(?:\.0+)?|0|\d{1,3}%))?\s*\)$/i;
  const hexOrRgba = (v) => {
    if (typeof v !== "string") return "";
    const s = v.trim();
    if (HEX_COLOR_RE.test(s)) return s.toLowerCase();
    const m3 = hex3Re.exec(s);
    if (m3) {
      const h = m3[1].toLowerCase();
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    }
    if (rgbFnRe.test(s)) return s;
    return "";
  };
  const decodeCssEscapesForCheck = (s) =>
    s.replace(/\\([0-9a-fA-F]{1,6})\s?|\\(.)/g, (_m, hex, ch) => {
      if (hex) {
        const cp = parseInt(hex, 16);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
      }
      return ch || "";
    });
  const dangerSelRe = /url\s*\(|expression\s*\(|@import|\\[0-9a-fA-F]{1,6}\s*(?:rl|xpression|mport)/i;
  const hasNum = (v) => v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v));
  for (let i = 0; i < raw.length && out.length < 80; i += 1) {
    const it = raw[i];
    if (!it || typeof it !== "object") continue;
    const selector = typeof it.selector === "string" ? it.selector.trim().slice(0, 1600) : "";
    // Keep CSS child combinator ">" while blocking "<", control chars, comments, trailing/control escapes, and dangerous directives (incl. escaped)
    if (
      !selector ||
      /[\r\n\f\0{}<;]|\/\*/.test(selector) ||
      /(?:^|[^\\])(?:\\\\)*\\(?:$|[\x00-\x1f\x7f])/.test(selector) ||
      dangerSelRe.test(selector) ||
      dangerSelRe.test(decodeCssEscapesForCheck(selector)) ||
      !hasBalancedSelectorDelimiters(selector)
    ) continue;
    const st = it.styles && typeof it.styles === "object" ? it.styles : {};
    const validScope = it.scope === "similar" || it.scope === "group" ? it.scope : "exact";
    const validAlign = st.align === "left" || st.align === "center" || st.align === "right" ? st.align : "";
    out.push({
      id: typeof it.id === "string" && it.id ? it.id.slice(0, 64) : "ov-" + i,
      name: typeof it.name === "string" ? it.name.trim().slice(0, 80) : selector.slice(0, 48),
      selector,
      zone: typeof it.zone === "string" ? it.zone.trim().slice(0, 48) : "",
      scope: validScope,
      enabled: it.enabled !== false,
      styles: {
        fontFamily: typeof st.fontFamily === "string" && VALID_ANY_SLOT_FONTS.has(st.fontFamily.trim()) ? st.fontFamily.trim() : "",
        fontFamilyCustom: sanitizeCustomFontName(st.fontFamilyCustom),
        fontSize: hasNum(st.fontSize) && Number(st.fontSize) > 0 ? Math.round(clampNum(st.fontSize, 8, 64, 0)) : 0,
        fontWeight: hasNum(st.fontWeight) && Number(st.fontWeight) > 0 ? Math.round(clampNum(st.fontWeight, 300, 900, 0)) : 0,
        lineHeight: hasNum(st.lineHeight) && Number(st.lineHeight) > 0 ? Math.round(clampNum(st.lineHeight, 1.0, 2.4, 0) * 100) / 100 : 0,
        color: hexOrRgba(st.color),
        bgColor: hexOrRgba(st.bgColor),
        bgOpacity: hasNum(st.bgOpacity) ? Math.round(clampNum(st.bgOpacity, 0, 100, 100)) : 100,
        opacity: hasNum(st.opacity) && Number(st.opacity) >= 0 ? Math.round(clampNum(st.opacity, 0, 100, -1)) : -1,
        borderColor: hexOrRgba(st.borderColor),
        borderWidth: hasNum(st.borderWidth) && Number(st.borderWidth) >= 0 ? Math.round(clampNum(st.borderWidth, 0, 8, -1)) : -1,
        borderRadius: hasNum(st.borderRadius) && Number(st.borderRadius) >= 0 ? Math.round(clampNum(st.borderRadius, 0, 64, -1)) : -1,
        padding: hasNum(st.padding) && Number(st.padding) >= 0 ? Math.round(clampNum(st.padding, 0, 64, -1)) : -1,
        paddingY: hasNum(st.paddingY) && Number(st.paddingY) >= 0 ? Math.round(clampNum(st.paddingY, 0, 64, -1)) : -1,
        paddingX: hasNum(st.paddingX) && Number(st.paddingX) >= 0 ? Math.round(clampNum(st.paddingX, 0, 64, -1)) : -1,
        offsetX: hasNum(st.offsetX) ? Math.round(clampNum(st.offsetX, -800, 800, 0)) : 0,
        offsetY: hasNum(st.offsetY) ? Math.round(clampNum(st.offsetY, -800, 800, 0)) : 0,
        align: validAlign,
        width: hasNum(st.width) && Number(st.width) > 0 ? Math.round(clampNum(st.width, 24, 1800, 0)) : 0,
        minHeight: hasNum(st.minHeight) && Number(st.minHeight) > 0 ? Math.round(clampNum(st.minHeight, 16, 800, 0)) : 0,
        hidden: Boolean(st.hidden),
        backdropBlur: hasNum(st.backdropBlur) && Number(st.backdropBlur) >= 0 ? Math.round(clampNum(st.backdropBlur, 0, 40, -1)) : -1,
        shadow: typeof st.shadow === "string" && VALID_OVERRIDE_SHADOWS.has(st.shadow) ? st.shadow : "",
        accentColor: hexOrRgba(st.accentColor),
        barColor: hexOrRgba(st.barColor),
        barSecondaryColor: hexOrRgba(st.barSecondaryColor),
        barTrackColor: hexOrRgba(st.barTrackColor),
        ringColor: hexOrRgba(st.ringColor),
        scale: hasNum(st.scale) && Number(st.scale) > 0 ? Math.round(clampNum(st.scale, 0.75, 1.35, 1) * 100) / 100 : 0,
      },
    });
  }
  return out;
}

function sanitizeCustomLabels(raw) {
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

function sanitizeUiStyle(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const basePreset = VALID_UI_STYLE_PARTS.has(src.preset) ? src.preset : "antigravity";
  const composer = VALID_UI_STYLE_PARTS.has(src.composer) ? src.composer : basePreset;
  const chat = VALID_UI_STYLE_PARTS.has(src.chat) ? src.chat : basePreset;
  const modelSelector = VALID_UI_STYLE_PARTS.has(src.modelSelector) ? src.modelSelector : basePreset;
  const preset = composer === chat && chat === modelSelector ? composer : "custom";
  const normOptRange = (val, min, max) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(clampNum(n, min, max, 0));
  };
  return {
    preset,
    composer,
    chat,
    modelSelector,
    composerRadius: normOptRange(src.composerRadius, 4, 32),
    composerMaxWidth: normOptRange(src.composerMaxWidth, 560, 1120),
    composerPadY: normOptRange(src.composerPadY, 6, 24),
    composerShadow: src.composerShadow === "none" || src.composerShadow === "soft" || src.composerShadow === "elevated" ? src.composerShadow : "preset",
    userBubbleAlign: src.userBubbleAlign === "right" || src.userBubbleAlign === "left" || src.userBubbleAlign === "full" ? src.userBubbleAlign : "preset",
    userBubbleMaxWidth: normOptRange(src.userBubbleMaxWidth, 45, 100),
    chatGap: normOptRange(src.chatGap, 4, 28),
    agentAccentBar: src.agentAccentBar === "on" || src.agentAccentBar === "off" ? src.agentAccentBar : "preset",
    modelBtnStyle:
      src.modelBtnStyle === "ghost" ||
      src.modelBtnStyle === "pill" ||
      src.modelBtnStyle === "bordered" ||
      src.modelBtnStyle === "mono"
        ? src.modelBtnStyle
        : "preset",
    modelMenuDensity: src.modelMenuDensity === "compact" || src.modelMenuDensity === "comfortable" ? src.modelMenuDensity : "preset",
  };
}

function sanitizeAppearance(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const presetId = VALID_APPEARANCE_PRESETS.has(src.presetId) ? src.presetId : "native";
  const wpSrc = src.wallpaper && typeof src.wallpaper === "object" ? src.wallpaper : {};
  const wpType = VALID_WALLPAPER_TYPES.has(wpSrc.type) ? wpSrc.type : "none";
  const gradientPreset = VALID_GRADIENT_PRESETS.has(wpSrc.gradientPreset) ? wpSrc.gradientPreset : "antigravity";
  const gradStyle = VALID_GRADIENT_STYLES.has(wpSrc.gradStyle) ? wpSrc.gradStyle : "linear";
  const rawGc = Array.isArray(wpSrc.gradColors) ? wpSrc.gradColors : DEFAULT_APPEARANCE.wallpaper.gradColors;
  const gradColors = [
    sanitizeHexColor(rawGc[0], "#15151a"),
    sanitizeHexColor(rawGc[1], "#0d0d11"),
    sanitizeHexColor(rawGc[2], "#070708"),
  ];
  const mediaUrl = sanitizeMediaUrl(wpSrc.mediaUrl);
  const mediaFile = mediaUrl && typeof wpSrc.mediaFile === "string" && SAFE_MEDIA_FILE_RE.test(wpSrc.mediaFile.trim())
    ? wpSrc.mediaFile.trim()
    : "";
  const tySrc = src.typography && typeof src.typography === "object" ? src.typography : {};
  const rawW = Math.round(clampNum(tySrc.chatMaxWidth, 0, 1200, 0));
  const chatMaxWidth = rawW > 0 && rawW < 680 ? 680 : rawW;
  const lineHeight = Math.round(clampNum(tySrc.lineHeight, 1.25, 1.9, 1.55) * 100) / 100;

  const rawRadius = Number.isFinite(Number(src.radius))
    ? Math.round(clampNum(src.radius, 0, 28, DEFAULT_APPEARANCE.radius))
    : DEFAULT_APPEARANCE.radius;
  const cSrc = src.corners && typeof src.corners === "object" ? src.corners : {};
  const cornerMode = cSrc.mode === "custom" ? "custom" : "linked";
  const allRadius = Number.isFinite(Number(cSrc.all))
    ? Math.round(clampNum(cSrc.all, 0, 28, rawRadius))
    : rawRadius;
  const effRadius = cornerMode === "linked" ? allRadius : rawRadius;
  const corners = {
    mode: cornerMode,
    all: allRadius,
    messages: Math.round(clampNum(cSrc.messages, 0, 28, allRadius)),
    composer: Math.round(clampNum(cSrc.composer, 0, 28, allRadius)),
    buttons: Math.round(clampNum(cSrc.buttons, 0, 28, cornerMode === "linked" ? allRadius : DEFAULT_APPEARANCE.corners.buttons)),
    cards: Math.round(clampNum(cSrc.cards, 0, 28, allRadius)),
    code: Math.round(clampNum(cSrc.code, 0, 24, cornerMode === "linked" ? Math.min(24, allRadius) : DEFAULT_APPEARANCE.corners.code)),
    sidebar: Math.round(clampNum(cSrc.sidebar, 0, 24, cornerMode === "linked" ? Math.min(24, allRadius) : DEFAULT_APPEARANCE.corners.sidebar)),
    overlays: Math.round(clampNum(cSrc.overlays, 0, 28, cornerMode === "linked" ? allRadius : DEFAULT_APPEARANCE.corners.overlays)),
    inputs: Math.round(clampNum(cSrc.inputs, 0, 24, cornerMode === "linked" ? Math.min(24, allRadius) : DEFAULT_APPEARANCE.corners.inputs)),
  };

  const wpFit = VALID_WALLPAPER_FITS.has(wpSrc.fit) ? wpSrc.fit : "cover";
  const tintBlend = VALID_TINT_BLENDS.has(wpSrc.tintBlend) ? wpSrc.tintBlend : "normal";
  const rawRate = Number(wpSrc.playbackRate);
  const playbackRate = Number.isFinite(rawRate) ? Math.round(clampNum(rawRate, 0.25, 2.0, 1) * 100) / 100 : 1;

  const composerEffect = VALID_COMPOSER_EFFECTS.has(src.composerEffect)
    ? src.composerEffect
    : (src.seasonalSnow === false ? "none" : "snow");
  const resolvePileMode = (obj, defMode) => {
    const raw = typeof obj.pileMode === "string" ? obj.pileMode.trim().toLowerCase() : "";
    if (obj.pile === false) return "none";
    return VALID_PILE_MODES.has(raw) ? raw : defMode;
  };
  const alSrc = src.autumnLeaves && typeof src.autumnLeaves === "object" && !Array.isArray(src.autumnLeaves) ? src.autumnLeaves : {};
  const alPal = typeof alSrc.palette === "string" ? alSrc.palette.trim().toLowerCase() : "";
  const normFpsMode = (v) => {
    const s = typeof v === "string" || typeof v === "number" ? String(v).trim().toLowerCase() : "";
    if (s === "30" || s === "60" || s === "120" || s === "auto") return s;
    if (["max","native","unlimited","144","240"].includes(s)) return "120";
    return "auto";
  };
  const alPileMode = resolvePileMode(alSrc, DEFAULT_AUTUMN_LEAVES.pileMode);
  const autumnLeaves = {
    density: Math.round(clampNum(alSrc.density, 15, 100, DEFAULT_AUTUMN_LEAVES.density)),
    wind: Math.round(clampNum(alSrc.wind, 0, 100, DEFAULT_AUTUMN_LEAVES.wind)),
    fallHeight: Math.round(clampNum(alSrc.fallHeight, 80, 360, DEFAULT_AUTUMN_LEAVES.fallHeight)),
    pile: alPileMode !== "none",
    pileMode: alPileMode,
    pileAmount: Math.round(clampNum(alSrc.pileAmount, 25, 250, DEFAULT_AUTUMN_LEAVES.pileAmount)),
    pileCursor: alSrc.pileCursor !== false,
    cursorRepel: alSrc.cursorRepel !== false,
    cursorFade: alSrc.cursorFade === true,
    cursorStrength: Math.round(clampNum(alSrc.cursorStrength, 10, 200, DEFAULT_AUTUMN_LEAVES.cursorStrength)),
    cornerGlow: alSrc.cornerGlow !== false,
    typingGust: alSrc.typingGust !== false,
    pauseOnBlur: alSrc.pauseOnBlur !== false,
    fpsMode: normFpsMode(alSrc.fpsMode),
    palette: VALID_AUTUMN_PALETTES.has(alPal) ? alPal : DEFAULT_AUTUMN_LEAVES.palette,
  };
  const snSrc = src.snowConfig && typeof src.snowConfig === "object" && !Array.isArray(src.snowConfig) ? src.snowConfig : {};
  const snPal = typeof snSrc.palette === "string" ? snSrc.palette.trim().toLowerCase() : "";
  const snPileMode = resolvePileMode(snSrc, DEFAULT_SNOW_CONFIG.pileMode);
  const snowConfig = {
    pile: snPileMode !== "none",
    pileMode: snPileMode,
    pileAmount: Math.round(clampNum(snSrc.pileAmount, 25, 250, DEFAULT_SNOW_CONFIG.pileAmount)),
    pileCursor: snSrc.pileCursor !== false,
    cursorRepel: snSrc.cursorRepel !== false,
    cursorFade: snSrc.cursorFade === true,
    cursorStrength: Math.round(clampNum(snSrc.cursorStrength, 10, 200, DEFAULT_SNOW_CONFIG.cursorStrength)),
    density: Math.round(clampNum(snSrc.density, 15, 100, DEFAULT_SNOW_CONFIG.density)),
    wind: Math.round(clampNum(snSrc.wind, 0, 100, DEFAULT_SNOW_CONFIG.wind)),
    fallHeight: Math.round(clampNum(snSrc.fallHeight, 80, 360, DEFAULT_SNOW_CONFIG.fallHeight)),
    cornerGlow: snSrc.cornerGlow !== false,
    typingGust: snSrc.typingGust !== false,
    pauseOnBlur: snSrc.pauseOnBlur !== false,
    fpsMode: normFpsMode(snSrc.fpsMode),
    palette: VALID_SNOW_PALETTES.has(snPal) ? snPal : DEFAULT_SNOW_CONFIG.palette,
    engine: VALID_SNOW_ENGINES.has(snSrc.engine) ? snSrc.engine : DEFAULT_SNOW_CONFIG.engine,
  };
  const heSrc = src.hiddenElements && typeof src.hiddenElements === "object" ? src.hiddenElements : {};
  const hiddenElements = {
    attachPlus: heSrc.attachPlus === true,
    modelSelector: heSrc.modelSelector === true,
    toolsButton: heSrc.toolsButton === true,
    turboButton: heSrc.turboButton === true,
    contextIndicator: heSrc.contextIndicator === true,
    micButton: heSrc.micButton === true,
    sendButton: heSrc.sendButton === true,
    composerTopBar: heSrc.composerTopBar === true,
    sidebarSearch: heSrc.sidebarSearch === true,
    sidebarAutomations: heSrc.sidebarAutomations === true,
    sidebarPlugins: heSrc.sidebarPlugins === true,
  };
  const nativeContextIndicator = typeof src.nativeContextIndicator === "boolean" ? src.nativeContextIndicator : null;
  const cwSrc = src.contextWindow && typeof src.contextWindow === "object" ? src.contextWindow : {};
  const contextWindow = {
    barInstructionsColor: sanitizeHexColor(cwSrc.barInstructionsColor, ""),
    barChatColor: sanitizeHexColor(cwSrc.barChatColor, ""),
    barTrackColor: sanitizeHexColor(cwSrc.barTrackColor, ""),
    ringColor: sanitizeHexColor(cwSrc.ringColor, ""),
    accentWarnColor: sanitizeHexColor(cwSrc.accentWarnColor, ""),
    bgOpacity: Math.round(clampNum(cwSrc.bgOpacity, 35, 100, DEFAULT_CONTEXT_WINDOW.bgOpacity)),
    blur: Math.round(clampNum(cwSrc.blur, 0, 40, DEFAULT_CONTEXT_WINDOW.blur)),
    radius: Math.round(clampNum(cwSrc.radius, 0, 28, DEFAULT_CONTEXT_WINDOW.radius)),
    compact: cwSrc.compact === true,
    showUsageSection: cwSrc.showUsageSection !== false,
  };

  return {
    presetId,
    uiPolish: src.uiPolish !== false,
    composerEffect,
    seasonalSnow: composerEffect === "snow",
    hideSnowDismissBtn: src.hideSnowDismissBtn === true,
    autumnLeaves,
    snowConfig,
    hiddenElements,
    nativeContextIndicator,
    contextWindow,
    customAccent: Boolean(src.customAccent),
    accentColor: sanitizeHexColor(src.accentColor, DEFAULT_APPEARANCE.accentColor),
    canvasBg: sanitizeHexColor(src.canvasBg, DEFAULT_APPEARANCE.canvasBg),
    cardBg: sanitizeHexColor(src.cardBg, DEFAULT_APPEARANCE.cardBg),
    customSidebarBg: Boolean(src.customSidebarBg),
    sidebarBg: sanitizeHexColor(src.sidebarBg, DEFAULT_APPEARANCE.sidebarBg),
    customBorderColor: Boolean(src.customBorderColor),
    borderColor: sanitizeHexColor(src.borderColor, DEFAULT_APPEARANCE.borderColor),
    glassOpacity: Math.round(clampNum(src.glassOpacity, 15, 100, DEFAULT_APPEARANCE.glassOpacity)),
    sidebarOpacity: Math.round(clampNum(src.sidebarOpacity, 15, 100, DEFAULT_APPEARANCE.sidebarOpacity)),
    glassBlur: Math.round(clampNum(src.glassBlur, 0, 36, DEFAULT_APPEARANCE.glassBlur)),
    messageCardOpacity: Math.round(clampNum(src.messageCardOpacity, 0, 96, DEFAULT_APPEARANCE.messageCardOpacity)),
    messageStyle: VALID_MESSAGE_STYLES.has(src.messageStyle) ? src.messageStyle : "glass",
    borderPreset: VALID_BORDER_PRESETS.has(src.borderPreset) ? src.borderPreset : "crisp",
    borderStrength: Math.round(clampNum(src.borderStrength, 0, 100, DEFAULT_APPEARANCE.borderStrength)),
    highContrastText: src.highContrastText !== false,
    overridesPaused: Boolean(src.overridesPaused),
    elementOverrides: sanitizeElementOverrides(src.elementOverrides),
    radius: effRadius,
    corners,
    wallpaper: {
      type: wpType,
      gradientPreset,
      gradStyle,
      gradColors,
      gradAngle: Math.round(clampNum(wpSrc.gradAngle, 0, 360, 135)),
      gradAnimated: wpSrc.gradAnimated !== false,
      gradSpeed: Math.round(clampNum(wpSrc.gradSpeed, 6, 40, 18)),
      mediaFile,
      mediaUrl,
      mediaMime: typeof wpSrc.mediaMime === "string" ? wpSrc.mediaMime.slice(0, 60) : "",
      fit: wpFit,
      posX: Math.round(clampNum(wpSrc.posX, 0, 100, 50)),
      posY: Math.round(clampNum(wpSrc.posY, 0, 100, 50)),
      offsetX: Math.round(clampNum(wpSrc.offsetX, -50, 50, 0)),
      offsetY: Math.round(clampNum(wpSrc.offsetY, -50, 50, 0)),
      dim: Math.round(clampNum(wpSrc.dim, 0, 85, 45)),
      blur: Math.round(clampNum(wpSrc.blur, 0, 24, 0)),
      opacity: Math.round(clampNum(wpSrc.opacity, 15, 100, 85)),
      brightness: Math.round(clampNum(wpSrc.brightness, 40, 160, 100)),
      contrast: Math.round(clampNum(wpSrc.contrast, 50, 160, 100)),
      saturate: Math.round(clampNum(wpSrc.saturate, 0, 200, 100)),
      hue: Math.round(clampNum(wpSrc.hue, -180, 180, 0)),
      scale: Math.round(clampNum(wpSrc.scale, 50, 250, 100)),
      rotate: Math.round(clampNum(wpSrc.rotate, -180, 180, 0)),
      flipX: Boolean(wpSrc.flipX),
      flipY: Boolean(wpSrc.flipY),
      vignette: Math.round(clampNum(wpSrc.vignette, 0, 90, 0)),
      tintEnabled: Boolean(wpSrc.tintEnabled),
      tintOpacity: Math.round(clampNum(wpSrc.tintOpacity, 0, 75, 35)),
      tintBlend,
      playbackRate,
      pauseWhenHidden: wpSrc.pauseWhenHidden !== false,
    },
    typography: {
      uiFont: VALID_UI_FONTS.has(tySrc.uiFont) ? tySrc.uiFont : "system",
      monoFont: VALID_MONO_FONTS.has(tySrc.monoFont) ? tySrc.monoFont : "system",
      inputFont: VALID_ANY_SLOT_FONTS.has(tySrc.inputFont) ? tySrc.inputFont : "inherit",
      userMsgFont: VALID_ANY_SLOT_FONTS.has(tySrc.userMsgFont) ? tySrc.userMsgFont : "inherit",
      agentFont: VALID_ANY_SLOT_FONTS.has(tySrc.agentFont) ? tySrc.agentFont : "inherit",
      thinkingFont: VALID_ANY_SLOT_FONTS.has(tySrc.thinkingFont) ? tySrc.thinkingFont : "inherit",
      uiFontCustom: sanitizeCustomFontName(tySrc.uiFontCustom),
      inputFontCustom: sanitizeCustomFontName(tySrc.inputFontCustom),
      userMsgFontCustom: sanitizeCustomFontName(tySrc.userMsgFontCustom),
      agentFontCustom: sanitizeCustomFontName(tySrc.agentFontCustom),
      thinkingFontCustom: sanitizeCustomFontName(tySrc.thinkingFontCustom),
      monoFontCustom: sanitizeCustomFontName(tySrc.monoFontCustom),
      fontSize: Math.round(clampNum(tySrc.fontSize, 12, 18, 14)),
      uiFontSize: Number(tySrc.uiFontSize) > 0 ? Math.round(clampNum(tySrc.uiFontSize, 11, 20, 0)) : 0,
      inputFontSize: Number(tySrc.inputFontSize) > 0 ? Math.round(clampNum(tySrc.inputFontSize, 12, 22, 0)) : 0,
      agentFontSize: Number(tySrc.agentFontSize) > 0 ? Math.round(clampNum(tySrc.agentFontSize, 12, 22, 0)) : 0,
      codeFontSize: Number(tySrc.codeFontSize) > 0 ? Math.round(clampNum(tySrc.codeFontSize, 11, 20, 0)) : 0,
      lineHeight,
      chatMaxWidth,
      density: VALID_DENSITIES.has(tySrc.density) ? tySrc.density : "comfortable",
    },
    uiStyle: sanitizeUiStyle(src.uiStyle),
  };
}

function sanitizeStudioUi(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawWrad = Number(src.widgetRadius);
  const widgetRadius = Number.isFinite(rawWrad) && rawWrad < 50 ? Math.round(clampNum(rawWrad, 4, 24, 999)) : 999;
  const legacyScale = VALID_WIDGET_SCALES.has(src.widgetScale) ? src.widgetScale : DEFAULT_STUDIO_UI.widgetScale;
  const hasExplicitZoom = src.widgetZoom !== undefined && src.widgetZoom !== null && Number.isFinite(Number(src.widgetZoom));
  const fallbackZoom = legacyScale === "sm" ? 85 : (legacyScale === "lg" ? 120 : 100);
  const widgetZoom = hasExplicitZoom ? Math.round(clampNum(src.widgetZoom, 70, 160, fallbackZoom)) : fallbackZoom;
  return {
    windowTheme: VALID_STUDIO_THEMES.has(src.windowTheme) ? src.windowTheme : DEFAULT_STUDIO_UI.windowTheme,
    windowLayout: VALID_STUDIO_LAYOUTS.has(src.windowLayout) ? src.windowLayout : DEFAULT_STUDIO_UI.windowLayout,
    widgetTheme: VALID_WIDGET_THEMES.has(src.widgetTheme) ? src.widgetTheme : DEFAULT_STUDIO_UI.widgetTheme,
    widgetScale: legacyScale,
    widgetRadius,
    widgetOpacity: Math.round(clampNum(src.widgetOpacity, 45, 100, DEFAULT_STUDIO_UI.widgetOpacity)),
    widgetFont: VALID_ANY_SLOT_FONTS.has(src.widgetFont) ? src.widgetFont : DEFAULT_STUDIO_UI.widgetFont,
    widgetFontCustom: sanitizeCustomFontName(src.widgetFontCustom),
    widgetFontSize: Math.round(clampNum(src.widgetFontSize, 10, 18, DEFAULT_STUDIO_UI.widgetFontSize)),
    studioOpacity: Math.round(clampNum(src.studioOpacity, 55, 100, DEFAULT_STUDIO_UI.studioOpacity)),
    studioBackdropDim: Math.round(clampNum(src.studioBackdropDim, 0, 70, DEFAULT_STUDIO_UI.studioBackdropDim)),
    studioRadius: Math.round(clampNum(src.studioRadius, 0, 28, DEFAULT_STUDIO_UI.studioRadius)),
    studioBlur: Math.round(clampNum(src.studioBlur, 0, 32, DEFAULT_STUDIO_UI.studioBlur)),
    studioDensity: VALID_DENSITIES.has(src.studioDensity) ? src.studioDensity : DEFAULT_STUDIO_UI.studioDensity,
    studioSidebarWidth: Math.round(clampNum(src.studioSidebarWidth, 180, 260, DEFAULT_STUDIO_UI.studioSidebarWidth)),
    studioAccentMode: VALID_STUDIO_ACCENT_MODES.has(src.studioAccentMode) ? src.studioAccentMode : DEFAULT_STUDIO_UI.studioAccentMode,
    studioAccentColor: typeof src.studioAccentColor === "string" && HEX_COLOR_RE.test(src.studioAccentColor.trim()) ? src.studioAccentColor.trim().toLowerCase() : "",
    studioFontMode: VALID_STUDIO_FONT_MODES.has(src.studioFontMode) ? src.studioFontMode : DEFAULT_STUDIO_UI.studioFontMode,
    studioHeaderStyle: VALID_STUDIO_HEADER_STYLES.has(src.studioHeaderStyle) ? src.studioHeaderStyle : DEFAULT_STUDIO_UI.studioHeaderStyle,
    studioMotion: VALID_STUDIO_MOTIONS.has(src.studioMotion) ? src.studioMotion : DEFAULT_STUDIO_UI.studioMotion,
    appScale: Math.round(clampNum(src.appScale, 70, 150, DEFAULT_STUDIO_UI.appScale)),
    studioScale: Math.round(clampNum(src.studioScale, 75, 140, DEFAULT_STUDIO_UI.studioScale)),
    widgetZoom,
    pinnedResizeEnabled: src.pinnedResizeEnabled !== false,
    widgetGearBehavior: src.widgetGearBehavior === "last-tab" ? "last-tab" : "widget-settings",
    closeAfterApply: Boolean(src.closeAfterApply),
  };
}

let zoomHookRegistered = false;

function getAllAppWindows() {
  const out = [];
  const seen = new Set();
  const addList = (list) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i += 1) {
      const w = list[i];
      if (!w || seen.has(w)) continue;
      if (typeof w.isDestroyed === "function" && w.isDestroyed()) continue;
      seen.add(w);
      out.push(w);
    }
  };
  try {
    if (BaseWindow && typeof BaseWindow.getAllWindows === "function") addList(BaseWindow.getAllWindows());
  } catch {}
  try {
    if (BrowserWindow && typeof BrowserWindow.getAllWindows === "function") addList(BrowserWindow.getAllWindows());
  } catch {}
  return out;
}

function ensureWindowVisibleOnScreen(win) {
  if (!win || typeof win.getBounds !== "function" || typeof win.setBounds !== "function") return;
  try {
    if (typeof win.isMinimized === "function" && win.isMinimized()) return;
    if (!screen || typeof screen.getAllDisplays !== "function") return;
    const displays = screen.getAllDisplays();
    if (!Array.isArray(displays) || displays.length === 0) return;
    const b = win.getBounds();
    if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y) || b.width <= 0 || b.height <= 0) return;
    const visible = displays.some((d) => {
      const wa = d && (d.workArea || d.bounds);
      if (!wa) return false;
      const ox = Math.min(b.x + b.width, wa.x + wa.width) - Math.max(b.x, wa.x);
      const oy = Math.min(b.y + b.height, wa.y + wa.height) - Math.max(b.y, wa.y);
      return ox >= 64 && oy >= 64;
    });
    if (!visible) {
      const primary = typeof screen.getPrimaryDisplay === "function" ? screen.getPrimaryDisplay() : displays[0];
      const wa = (primary && (primary.workArea || primary.bounds)) || { x: 0, y: 0, width: 1280, height: 800 };
      const nw = Math.min(Math.max(500, b.width), wa.width);
      const nh = Math.min(Math.max(400, b.height), wa.height);
      const nx = Math.round(wa.x + Math.max(0, (wa.width - nw) / 2));
      const ny = Math.round(wa.y + Math.max(0, (wa.height - nh) / 2));
      win.setBounds({ x: nx, y: ny, width: nw, height: nh });
    }
  } catch {}
}

function getHubZoomTargets() {
  const targets = [];
  const seen = new Set();
  const pushWc = (wc) => {
    if (!wc || typeof wc.setZoomFactor !== "function") return;
    if (typeof wc.isDestroyed === "function" && wc.isDestroyed()) return;
    if (seen.has(wc)) return;
    seen.add(wc);
    targets.push(wc);
  };
  try {
    const utils = require("./utils");
    if (utils && typeof utils.getHubWindows === "function" && typeof utils.getHubWebContents === "function") {
      for (const w of utils.getHubWindows()) {
        if (w && !w.__isWebviewPopupWindow) pushWc(utils.getHubWebContents(w));
      }
    }
  } catch {}
  if (targets.length === 0) {
    for (const w of getAllAppWindows()) {
      if (!w || w.__isWebviewPopupWindow) continue;
      if (w.webContents) pushWc(w.webContents);
    }
  }
  return targets;
}

function applyAppScaleToWindows(scalePct, targetWc) {
  const pct = Math.round(clampNum(scalePct, 70, 150, 100));
  const factor = pct / 100;
  const list = targetWc ? [targetWc] : getHubZoomTargets();
  for (const wc of list) {
    try {
      if (!wc || typeof wc.setZoomFactor !== "function") continue;
      if (typeof wc.isDestroyed === "function" && wc.isDestroyed()) continue;
      wc.setZoomFactor(factor);
    } catch {}
  }
}

const PRESET_CURTAIN_BG = {
  "antigravity-dark": "#101114",
  "antigravity-light": "#ffffff",
  "claude-code-dark": "#1f1e1d",
  "claude-code-light": "#f5f3ec",
  "codex-dark": "#0b0b0d",
  "codex-light": "#f9f9fb",
  "opencode-dark": "#0c0c0c",
  "opencode-light": "#f4f4f4",
  "tokyo-night": "#111829",
  "nordic-frost": "#eaf1f7",
  "warm-contrast": "#181410",
  "light-paper": "#f8f4eb",
  "emerald-void": "#081814",
  "mint-light": "#f4fbf7",
  "sakura-dusk": "#1e1222",
  "sakura-light": "#fff8fc",
  "midnight-neon": "#100e24",
  "iris-light": "#f8f7ff",
  "crimson-noir": "#1c0c12",
  "clay-light": "#fff7f5",
  "claude-terminal": "#141413",
  "deep-ocean": "#071821",
  "liquid-glass": "#081326",
  "obsidian-glass": "#101015",
};

const PRESET_TITLEBAR_CHROME = {
  native: { color: "#0d0d11", symbolColor: "#f1f1f4" },
  "antigravity-dark": { color: "#151619", symbolColor: "#f2f4f8" },
  "antigravity-light": { color: "#f1f4f8", symbolColor: "#20242c" },
  "claude-code-dark": { color: "#1a1918", symbolColor: "#faf9f5" },
  "claude-code-light": { color: "#ebe8de", symbolColor: "#1b1a18" },
  "codex-dark": { color: "#08080a", symbolColor: "#f4f4f5" },
  "codex-light": { color: "#ededf0", symbolColor: "#141417" },
  "opencode-dark": { color: "#080808", symbolColor: "#f0f0f0" },
  "opencode-light": { color: "#eaeaea", symbolColor: "#171717" },
  "tokyo-night": { color: "#171f33", symbolColor: "#e7edff" },
  "nordic-frost": { color: "#dfe9f3", symbolColor: "#15283d" },
  "warm-contrast": { color: "#201a15", symbolColor: "#fff5e7" },
  "light-paper": { color: "#efe9da", symbolColor: "#302820" },
  "emerald-void": { color: "#0e221c", symbolColor: "#e8fff6" },
  "mint-light": { color: "#e3f3eb", symbolColor: "#122e26" },
  "sakura-dusk": { color: "#28192d", symbolColor: "#fff1fb" },
  "sakura-light": { color: "#f7eaf3", symbolColor: "#3b2439" },
  "midnight-neon": { color: "#17152e", symbolColor: "#f3f1ff" },
  "iris-light": { color: "#edeafb", symbolColor: "#292144" },
  "crimson-noir": { color: "#261118", symbolColor: "#fff1f3" },
  "clay-light": { color: "#f7e9e5", symbolColor: "#391f24" },
  "claude-terminal": { color: "#0f0f0e", symbolColor: "#f0eee5" },
  "deep-ocean": { color: "#0d222e", symbolColor: "#e6fbff" },
  "liquid-glass": { color: "#0d1d32", symbolColor: "#f3f8ff" },
  "obsidian-glass": { color: "#16171f", symbolColor: "#f6f6fb" },
};

function isHostNativeDark() {
  try {
    const utils = require("./utils");
    if (utils && typeof utils.isLightTheme === "function") {
      return !utils.isLightTheme();
    }
  } catch {}
  try {
    const ud = app && typeof app.getPath === "function" ? app.getPath("userData") : "";
    const stPath = ud ? path.join(ud, "app_storage.json") : "";
    if (stPath && fs.existsSync(stPath)) {
      const stObj = JSON.parse(fs.readFileSync(stPath, "utf8"));
      const rawCol = stObj && typeof stObj.hubSurfaceBackgroundColor === "string" ? stObj.hubSurfaceBackgroundColor.trim() : "";
      if (/^#[0-9a-f]{6}$/i.test(rawCol)) {
        const clean = rawCol.slice(1);
        const yiq = ((parseInt(clean.slice(0, 2), 16) || 0) * 299 + (parseInt(clean.slice(2, 4), 16) || 0) * 587 + (parseInt(clean.slice(4, 6), 16) || 0) * 114) / 1000;
        return yiq <= 145;
      }
    }
  } catch {}
  try {
    const elec = require("electron");
    if (elec && elec.nativeTheme && typeof elec.nativeTheme.shouldUseDarkColors === "boolean") {
      return elec.nativeTheme.shouldUseDarkColors;
    }
  } catch {}
  return true;
}

function resolveTitleBarChromeForAppearance(appearanceCfg) {
  const appCfg = sanitizeAppearance(appearanceCfg);
  const wp = appCfg.wallpaper;
  const hasWallpaper = Boolean(
    wp && wp.type && wp.type !== "none" && (wp.type === "gradient" || Boolean(wp.mediaUrl || wp.mediaFile))
  );
  const isGlassPreset = appCfg.presetId === "liquid-glass" || appCfg.presetId === "obsidian-glass" || appCfg.presetId === "midnight-neon";
  const calcIsLightHex = (hex) => {
    const clean = String(hex || "").replace(/^#/, "");
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return (r * 299 + g * 587 + b * 114) / 1000 > 145;
  };
  let baseChrome;
  if (appCfg.presetId === "custom") {
    const bg = (appCfg.customSidebarBg && appCfg.sidebarBg) ? appCfg.sidebarBg : (appCfg.canvasBg || "#09090b");
    const isLight = calcIsLightHex(bg);
    baseChrome = { color: bg, symbolColor: isLight ? "#141418" : "#f1f2f6" };
  } else if (appCfg.presetId === "native" && !(appCfg.customSidebarBg && appCfg.sidebarBg)) {
    baseChrome = isHostNativeDark()
      ? { color: "#0d0d11", symbolColor: "#ececef" }
      : { color: "#f3f4f6", symbolColor: "#18181b" };
  } else {
    const presetChrome = PRESET_TITLEBAR_CHROME[appCfg.presetId] || PRESET_TITLEBAR_CHROME.native;
    if (appCfg.customSidebarBg && appCfg.sidebarBg) {
      const isLight = calcIsLightHex(appCfg.sidebarBg);
      baseChrome = { color: appCfg.sidebarBg, symbolColor: isLight ? "#141418" : "#f1f2f6" };
    } else {
      baseChrome = { color: presetChrome.color, symbolColor: presetChrome.symbolColor };
    }
  }
  // With wallpaper or optical glass themes the top bar is translucent over the backdrop,
  // so use transparent titleBarOverlay (#00000000) instead of an opaque dark box behind — □ ×.
  if (hasWallpaper || isGlassPreset) {
    return { color: "#00000000", symbolColor: baseChrome.symbolColor };
  }
  return baseChrome;
}

function applyThemeCurtainToWindows(appearanceCfg) {
  try {
    const appCfg = sanitizeAppearance(appearanceCfg);
    let utils = null;
    try { utils = require("./utils"); } catch {}
    let bgColor = "";
    if (appCfg.presetId === "custom") {
      bgColor = appCfg.canvasBg;
    } else if (appCfg.presetId && appCfg.presetId !== "native") {
      bgColor = PRESET_CURTAIN_BG[appCfg.presetId] || "";
    } else {
      // Returning from a light/dark Rudex theme back to native must respect Antigravity v2.43.0's
      // native surface color (`hubSurfaceBackgroundColor` from `/theme` presets or `#131313` / `#FAFAFA`),
      // rather than clobbering it with stale hardcoded `#0d0d11` / `#ffffff`.
      let hostNativeColor = "";
      try {
        if (utils && typeof utils.getHubCurtainColor === "function") {
          const resolved = String(utils.getHubCurtainColor() || "").trim();
          if (/^#[0-9a-f]{6}$/i.test(resolved)) hostNativeColor = resolved;
        }
      } catch {}
      if (!hostNativeColor) {
        try {
          const stPath = path.join(app.getPath("userData"), "app_storage.json");
          if (fs.existsSync(stPath)) {
            const stObj = JSON.parse(fs.readFileSync(stPath, "utf8"));
            const rawCol = stObj && typeof stObj.hubSurfaceBackgroundColor === "string"
              ? stObj.hubSurfaceBackgroundColor.trim()
              : "";
            if (/^#[0-9a-f]{6}$/i.test(rawCol)) hostNativeColor = rawCol;
          }
        } catch {}
      }
      bgColor = hostNativeColor || (isHostNativeDark() ? "#131313" : "#FAFAFA");
    }
    const chrome = resolveTitleBarChromeForAppearance(appCfg);
    let hasPageDrawnWindowControls = false;
    try {
      const cwc = require("./customWindowControls");
      if (cwc && typeof cwc.CUSTOM_WINDOW_CONTROLS_ARG === "string") hasPageDrawnWindowControls = true;
    } catch {}
    const wins = utils && typeof utils.getHubWindows === "function"
      ? utils.getHubWindows()
      : getAllAppWindows();
    for (const w of wins) {
      if (!w || w.__isWebviewPopupWindow || (typeof w.isDestroyed === "function" && w.isDestroyed())) continue;
      if (bgColor) {
        try {
          if (utils && typeof utils.setHubCurtainColor === "function") utils.setHubCurtainColor(w, bgColor);
        } catch {}
        try {
          if (typeof w.setBackgroundColor === "function") w.setBackgroundColor(bgColor);
        } catch {}
      }
      if (process.platform !== "darwin" && chrome && chrome.color && typeof w.setTitleBarOverlay === "function") {
        try {
          const hasCustomCtrls = Boolean(
            hasPageDrawnWindowControls ||
            (utils && typeof utils.hasCustomWindowControls === "function" && utils.hasCustomWindowControls(w))
          );
          if (!hasCustomCtrls) {
            w.setTitleBarOverlay({ color: chrome.color, symbolColor: chrome.symbolColor });
          }
        } catch {}
      }
    }
  } catch {}
}

function resolveWindowForWebContents(wc) {
  if (!wc) return null;
  try {
    const utils = require("./utils");
    if (utils && typeof utils.resolveHubWindowFromWebContents === "function") {
      const hubWin = utils.resolveHubWindowFromWebContents(wc);
      if (hubWin) return hubWin;
    }
    if (utils && typeof utils.getHubWindows === "function" && typeof utils.getHubWebContents === "function") {
      for (const w of utils.getHubWindows()) {
        if (w && utils.getHubWebContents(w) === wc) return w;
      }
    }
  } catch {}
  try {
    if (BrowserWindow && typeof BrowserWindow.fromWebContents === "function") {
      const bw = BrowserWindow.fromWebContents(wc);
      if (bw) return bw;
    }
  } catch {}
  try {
    if (BaseWindow && typeof BaseWindow.fromWebContents === "function") {
      const baseW = BaseWindow.fromWebContents(wc);
      if (baseW) return baseW;
    }
  } catch {}
  return null;
}

function sanitizeAppearanceProfiles(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (!item || typeof item !== "object") return null;
      const name = typeof item.name === "string" ? item.name.trim().slice(0, 48) : "";
      if (!name) return null;
      return {
        id: typeof item.id === "string" && item.id ? item.id.slice(0, 48) : "prof-" + idx,
        name,
        appearance: sanitizeAppearance(item.appearance),
        greeting: item.greeting && typeof item.greeting === "object" ? sanitizeGreeting(item.greeting) : null,
        createdAt: typeof item.createdAt === "number" && Number.isFinite(item.createdAt) ? Math.round(item.createdAt) : 0,
      };
    })
    .filter(Boolean)
    .slice(0, 12);
}

function getStudioSettingsPath() {
  return path.join(app.getPath("userData"), "agy_studio_settings.json");
}

function getStudioMediaDir() {
  return path.join(app.getPath("userData"), "studio_media");
}

function getThinkingRuFlagPath() {
  return path.join(app.getPath("userData"), "agy_studio_thinking_ru.flag");
}

function syncThinkingRuFlag(_enabled, _opts = {}) {
  // Agent thinking & work-log translation is strictly opt-in (default: false) and runs via thinking-translator.js
  // (sends text to https://clients5.google.com/translate_a/t or a user-configured local LibreTranslate URL; 0 Antigravity tokens/quota).
  // Clean up legacy hook flag & anchor store if present from older Rudex versions.
  const flagPath = getThinkingRuFlagPath();
  try {
    if (fs.existsSync(flagPath)) fs.unlinkSync(flagPath);
  } catch {}
  try {
    const anchorsPath = path.join(app.getPath("userData"), "studio_thinking_anchors.json");
    if (fs.existsSync(anchorsPath)) fs.unlinkSync(anchorsPath);
  } catch {}
}

function getAgyConfigDir() {
  const envDir = typeof process.env.RUDEX_AGY_CONFIG_DIR === "string" ? process.env.RUDEX_AGY_CONFIG_DIR.trim() : "";
  if (envDir) return path.resolve(envDir);
  return path.join(os.homedir(), ".gemini", "config");
}

function getPluginsBaseDir() {
  return path.join(getAgyConfigDir(), "plugins");
}

function getPluginPersonaRulePath() {
  return path.join(getPluginsBaseDir(), "rudex", "rules", "AGENTS.md");
}

function getLegacyPluginPersonaRulePath() {
  return path.join(getPluginsBaseDir(), "antigravity-ru", "rules", "AGENTS.md");
}

function getLegacyGlobalPersonaRulePath() {
  return path.join(os.homedir(), ".gemini", "config", "rules", "antigravity-ru-persona.md");
}

function isRudexPluginInstalled() {
  if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return false;
  try {
    const rudexDir = path.join(getPluginsBaseDir(), "rudex");
    if (fs.existsSync(path.join(rudexDir, ".rudex-uninstalled"))) return false;
    return fs.existsSync(path.join(rudexDir, "plugin.json"));
  } catch {
    return false;
  }
}

function isLegacyPluginInstalled() {
  try {
    return fs.existsSync(path.join(getPluginsBaseDir(), "antigravity-ru", "plugin.json"));
  } catch {
    return false;
  }
}

function getPersonaRulePath() {
  if (isRudexPluginInstalled()) return getPluginPersonaRulePath();
  if (isLegacyPluginInstalled()) return getLegacyPluginPersonaRulePath();
  return getLegacyGlobalPersonaRulePath();
}

const DEFAULT_LIMITS_WIDGET = {
  enabled: false,
  onlyLimitsMode: false,
  layout: "bars", // "pill" | "bars" | "card" | "inline-header"
  position: "top-right", // "top-right" | "top-left" | "bottom-right" | "bottom-left" | "sidebar-bottom" | "inline-header" | "floating"
  floatX: null,
  floatY: null,
  pinned: true,
  width: 0, // 0 = auto, or 180..420 px
  fontFamily: "inherit",
  fontFamilyCustom: "",
  fontSize: 12,
  bgColor: "",
  bgOpacity: 90,
  textColor: "",
  borderColor: "",
  borderRadius: 11,
  blur: 14,
  scale: 100,
  trafficLight: true,
  barColor: "",
  families: "both", // "active" | "both" | "gemini" | "claudeGpt"
  show5h: true,
  showWeekly: true,
  showFamilyIcon: true,
  showResetTimer: true,
  resetFormat: "short", // "full" | "short" | "compact"
  resetPosition: "header", // "header" | "inline" | "below"
  stylePreset: "auto", // "auto" | "glass" | "minimal" | "solid" | "island" | "neon"
  pinnedResizeEnabled: true,
  displayMode: "remaining", // "remaining" | "used"
};

const DEFAULT_KEYBINDINGS = {
  toggleStudio: "Ctrl+Alt+P",
  toggleZenUi: "Ctrl+Alt+H",
  toggleLocale: "Ctrl+Alt+L",
  togglePicker: "Ctrl+Alt+E",
  toggleLimitsWidget: "Ctrl+Alt+Q",
  toggleAgentPopover: "Ctrl+Alt+A",
  cycleAgentPreset: "Ctrl+Alt+Shift+A",
  cycleWallpaper: "Ctrl+Alt+W",
  toggleWallpaper: "Ctrl+Alt+Shift+W",
  cycleTheme: "Ctrl+Alt+T",
  toggleDarkLight: "Ctrl+Alt+D",
  openTabAgent: "",
  openTabPcControl: "",
  openTabSshFleet: "",
  openTabDesign: "",
  openTabLimits: "",
  openTabWorkshop: "",
  openAnnotator: "Ctrl+Alt+S",
  toggleDictation: "Ctrl+Alt+V",
  summonOsContext: "Ctrl+Alt+Space",
  summonOsVoice: "Ctrl+Alt+Shift+Space",
  emergencyResetOverrides: "Ctrl+Alt+Shift+R",
};

const DEFAULT_PC_CONTROL = {
  enabled: false,
  backgroundMode: true,
  zeroTurnTelemetry: false,
  allowHostShell: false,
  hudEnabled: false,
  cursorMode: "snappy",
  selfHealSynonyms: true,
  selfHealOcr: true,
  globalSummonEnabled: false,
};
const VALID_PC_CURSOR_MODES = new Set(["smart", "snappy", "human", "turbo"]);
const RUDEX_PC_RULE_START = "<!-- RUDEX_PC_START -->";
const RUDEX_PC_RULE_END = "<!-- RUDEX_PC_END -->";
const RUDEX_PERSONA_RULE_START = "<!-- RUDEX_PERSONA_START -->";
const RUDEX_PERSONA_RULE_END = "<!-- RUDEX_PERSONA_END -->";

function mergeAgentsRuleSection(existingText, startMarker, endMarker, newBody) {
  const src = typeof existingText === "string" ? existingText : "";
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const blockRe = new RegExp(esc(startMarker) + "[\\s\\S]*?" + esc(endMarker), "g");
  let stripped = src.replace(blockRe, "").trim();

  if (startMarker === RUDEX_PC_RULE_START) {
    if (!stripped.includes(RUDEX_PERSONA_RULE_START) && !stripped.includes("<user_persona>") && /^#\s*Rudex PC Engine\b/m.test(stripped)) {
      stripped = "";
    }
  } else if (startMarker === RUDEX_PERSONA_RULE_START) {
    if (stripped.includes(RUDEX_PC_RULE_START) && stripped.includes(RUDEX_PC_RULE_END)) {
      const m = /<!-- RUDEX_PC_START -->[\s\S]*?<!-- RUDEX_PC_END -->/.exec(stripped);
      stripped = m ? m[0].trim() : "";
    } else if (stripped.includes("<user_persona>") || stripped.includes("Стиль общения")) {
      stripped = "";
    }
  }

  const body = typeof newBody === "string" ? newBody.trim() : "";
  const wrapped = body ? `${startMarker}\n${body}\n${endMarker}` : "";
  const parts = startMarker === RUDEX_PC_RULE_START
    ? [wrapped, stripped].filter(Boolean)
    : [stripped, wrapped].filter(Boolean);
  return parts.length > 0 ? parts.join("\n\n") + "\n" : "";
}

function sanitizePcControl(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const cm = typeof src.cursorMode === "string" && VALID_PC_CURSOR_MODES.has(src.cursorMode) ? src.cursorMode : "snappy";
  return {
    enabled: src.enabled === true,
    backgroundMode: true,
    zeroTurnTelemetry: src.zeroTurnTelemetry === true,
    allowHostShell: src.allowHostShell === true,
    hudEnabled: false,
    cursorMode: cm,
    selfHealSynonyms: src.selfHealSynonyms !== false,
    selfHealOcr: src.selfHealOcr !== false,
    globalSummonEnabled: false,
  };
}

function buildPcControlRuleMarkdown() {
  // Progressive Disclosure: PC Control instructions live strictly in on-demand skills/rudex-pc/SKILL.md,
  // NEVER injected into always-on rules/AGENTS.md!
  return "";
}

function stopPcEngineDaemonQuietly() {
  if (process.platform !== "win32") return;
  try {
    const pluginRoot = path.join(getPluginsBaseDir(), "rudex");
    const pcBinPath = path.join(pluginRoot, "skills", "rudex", "pc-engine", "bin", "rudex-pc.exe");
    if (!fs.existsSync(pcBinPath)) return;
    const child = spawn(pcBinPath, ["--stop-daemon"], { stdio: "ignore", windowsHide: true, detached: true });
    if (child && typeof child.on === "function") child.on("error", () => {});
    if (child && typeof child.unref === "function") child.unref();
  } catch {}
}

function buildPcMcpServerEntry(pluginRoot, platformArg) {
  const plat = platformArg || process.platform;
  if (plat === "win32") {
    const pcBinPath = path.join(pluginRoot, "skills", "rudex", "pc-engine", "bin", "rudex-pc.exe");
    if (!fs.existsSync(pcBinPath)) return null;
    return { command: pcBinPath, args: ["--mcp"] };
  }
  const runnerSh = path.join(pluginRoot, "skills", "rudex", "pc-engine", "pc-runner.sh");
  const unixJs = path.join(pluginRoot, "skills", "rudex", "pc-engine", "rudex-pc-unix.js");
  if (fs.existsSync(runnerSh) && fs.existsSync(unixJs)) {
    return { command: "/bin/sh", args: [runnerSh, "--mcp"] };
  }
  if (fs.existsSync(unixJs)) {
    return { command: "node", args: [unixJs, "--mcp"] };
  }
  return null;
}

function syncPcControlRuntime(settingsArg, opts) {
  if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return false;
  try {
    const userDataDir = path.dirname(getStudioSettingsPath());
    const s = settingsArg || loadStudioSettings();
    const pc = sanitizePcControl(s && s.pcControl);
    writeJsonAtomicIfChanged(path.join(userDataDir, "rudex_pc_config.json"), pc);

    if (process.platform === "win32") {
      stopOsSummonWatcher();
      if (!pc.enabled) stopPcEngineDaemonQuietly();
    }

    if (isRudexPluginInstalled() && !globalThis.__RUDEX_DISABLED__ && !pluginRemovedLive) {
      const pluginRoot = path.join(getPluginsBaseDir(), "rudex");
      if (!fs.existsSync(pluginRoot)) return false;
      const rulesDir = path.join(pluginRoot, "rules");
      const pcRulePath = path.join(rulesDir, "AGENTS.md");
      const legacyPcRulePath = path.join(rulesDir, "rudex-pc.md");
      if (fs.existsSync(legacyPcRulePath)) {
        try { fs.unlinkSync(legacyPcRulePath); } catch {}
      }
      // Always strip any legacy always-on RUDEX_PC_START..END block from rules/AGENTS.md
      if (fs.existsSync(pcRulePath)) {
        const existing = fs.readFileSync(pcRulePath, "utf8");
        const merged = mergeAgentsRuleSection(existing, RUDEX_PC_RULE_START, RUDEX_PC_RULE_END, "");
        if (merged) writeFileAtomic(pcRulePath, merged, { noMkdir: true });
        else try { fs.unlinkSync(pcRulePath); } catch {}
      }

      // Dynamically manage mcp_config.json on Windows, macOS & Linux: write ONLY enabled Rudex MCP servers; delete when none are enabled!
      if (!(opts && opts.skipMcpSync === true)) {
        syncPluginMcpConfigFile(pluginRoot, pc, sanitizeSshFleet(s && s.sshFleet), s && s.phoneControl, s && s.codexLink);
      }
    }
    return true;
  } catch {
    return false;
  }
}

const DEFAULT_SSH_FLEET = {
  enabled: false,
  showComposerBar: false,
  defaultHost: "auto",
  autoInjectRoster: true,
  autoWarmup: true,
  strictHostKeyChecking: "accept-new",
  blockDangerous: true,
  readOnlyAll: false,
  connectTimeoutSec: 8,
  commandTimeoutMs: 30000,
  persistentPool: true,
  hosts: [],
};

let cachedRudexSshMod = null;
function loadRudexSshMod() {
  if (cachedRudexSshMod) return cachedRudexSshMod;
  const candidates = [
    path.join(__dirname, "..", "ssh-engine", "rudex-ssh.js"),
    path.join(getPluginsBaseDir(), "rudex", "skills", "rudex", "ssh-engine", "rudex-ssh.js"),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        cachedRudexSshMod = require(p);
        return cachedRudexSshMod;
      }
    } catch {}
  }
  return null;
}

function sanitizeSshFleet(raw) {
  const mod = loadRudexSshMod();
  if (mod && typeof mod.sanitizeSshFleetConfig === "function") {
    return mod.sanitizeSshFleetConfig(raw);
  }
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const strictRaw = String(src.strictHostKeyChecking || "accept-new").trim().toLowerCase();
  return {
    enabled: src.enabled === true,
    showComposerBar: src.showComposerBar === true,
    defaultHost: typeof src.defaultHost === "string" && src.defaultHost.trim() ? src.defaultHost.trim().toLowerCase().slice(0, 40) : "auto",
    autoInjectRoster: src.autoInjectRoster !== false,
    autoWarmup: src.autoWarmup !== false,
    strictHostKeyChecking: strictRaw === "yes" ? "yes" : "accept-new",
    blockDangerous: src.blockDangerous !== false,
    readOnlyAll: src.readOnlyAll === true,
    connectTimeoutSec: Math.round(clampNum(src.connectTimeoutSec, 2, 30, 8)),
    commandTimeoutMs: Math.round(clampNum(src.commandTimeoutMs, 1000, 300000, 30000)),
    persistentPool: src.persistentPool !== false,
    hosts: Array.isArray(src.hosts) ? src.hosts.slice(0, 32) : [],
  };
}

let cachedWinNodeExe;
function findExecutableInPathSync(names) {
  const extraDirs = arguments.length > 1 ? arguments[1] : null;
  const rawPath = process.env.PATH || process.env.Path || "";
  const dirs = rawPath ? String(rawPath).split(path.delimiter) : [];
  if (Array.isArray(extraDirs)) {
    for (let k = 0; k < extraDirs.length; k += 1) {
      if (extraDirs[k]) dirs.push(extraDirs[k]);
    }
  }
  const seen = new Set();
  for (let i = 0; i < dirs.length; i += 1) {
    const dir = String(dirs[i] || "").trim().replace(/^"+|"+$/g, "");
    if (!dir || seen.has(dir)) continue;
    seen.add(dir);
    for (let j = 0; j < names.length; j += 1) {
      const cand = path.join(dir, names[j]);
      try {
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
      } catch {}
    }
  }
  return "";
}

function isWinNodeExeMajorAtLeast18(exePath) {
  if (!exePath || !/\.exe$/i.test(exePath)) return false;
  try {
    if (!fs.existsSync(exePath)) return false;
    if (process.execPath && exePath.toLowerCase() === process.execPath.toLowerCase() && /node\.exe$/i.test(process.execPath)) {
      return parseInt(process.versions.node, 10) >= 18;
    }
    const vr = spawnSync(exePath, ["-v"], { encoding: "utf8", timeout: 1500, windowsHide: true });
    const m = vr && vr.status === 0 && vr.stdout ? String(vr.stdout).trim().match(/^v?(\d+)/) : null;
    return Boolean(m && parseInt(m[1], 10) >= 18);
  } catch {
    return false;
  }
}

function resolveWinNodeExeForMcp() {
  if (cachedWinNodeExe !== undefined) return cachedWinNodeExe;
  cachedWinNodeExe = "";
  if (process.platform !== "win32") return cachedWinNodeExe;
  const seen = new Set();
  const tryCand = (cand) => {
    if (!cand || typeof cand !== "string") return false;
    const key = cand.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    if (isWinNodeExeMajorAtLeast18(cand)) {
      cachedWinNodeExe = cand;
      return true;
    }
    return false;
  };
  if (process.execPath && /node\.exe$/i.test(process.execPath) && tryCand(process.execPath)) {
    return cachedWinNodeExe;
  }
  try {
    const existingMcpPath = path.join(getPluginsBaseDir(), "rudex", "mcp_config.json");
    if (fs.existsSync(existingMcpPath)) {
      const parsedMcp = JSON.parse(fs.readFileSync(existingMcpPath, "utf8").replace(/^\uFEFF/, ""));
      const srvs = parsedMcp && typeof parsedMcp === "object" && parsedMcp.mcpServers && typeof parsedMcp.mcpServers === "object"
        ? parsedMcp.mcpServers
        : null;
      if (srvs) {
        for (const srvKey of ["phone", "ssh"]) {
          const cmd = srvs[srvKey] && typeof srvs[srvKey].command === "string" ? srvs[srvKey].command.trim() : "";
          if (cmd && path.isAbsolute(cmd) && /(?:^|[\\/])node\.exe$/i.test(cmd) && fs.existsSync(cmd) && fs.statSync(cmd).isFile()) {
            cachedWinNodeExe = cmd;
            return cachedWinNodeExe;
          }
        }
      }
    }
  } catch {}
  if (tryCand(findExecutableInPathSync(["node.exe"]))) {
    return cachedWinNodeExe;
  }
  const userProfile = process.env.USERPROFILE || process.env.HOME || "";
  const localApp = process.env.LOCALAPPDATA || "";
  const cands = [
    process.env.NVM_SYMLINK ? path.join(process.env.NVM_SYMLINK, "node.exe") : "",
    process.env.VOLTA_HOME ? path.join(process.env.VOLTA_HOME, "bin", "node.exe") : "",
    process.env.ProgramFiles ? path.join(process.env.ProgramFiles, "nodejs", "node.exe") : "",
    localApp ? path.join(localApp, "Programs", "nodejs", "node.exe") : "",
    localApp ? path.join(localApp, "Volta", "bin", "node.exe") : "",
    userProfile ? path.join(userProfile, ".volta", "bin", "node.exe") : "",
    userProfile ? path.join(userProfile, "scoop", "apps", "nodejs", "current", "node.exe") : "",
    userProfile ? path.join(userProfile, "scoop", "apps", "nodejs-lts", "current", "node.exe") : "",
    userProfile ? path.join(userProfile, "scoop", "shims", "node.exe") : "",
  ];
  for (const c of cands) {
    if (tryCand(c)) return cachedWinNodeExe;
  }
  try {
    const wr = spawnSync("where.exe", ["node.exe"], { encoding: "utf8", timeout: 1500, windowsHide: true });
    if (wr && wr.status === 0 && wr.stdout) {
      for (const line of String(wr.stdout).split(/\r?\n/)) {
        if (tryCand(line.trim())) return cachedWinNodeExe;
      }
    }
  } catch {}
  return cachedWinNodeExe;
}

let cachedPosixNodeExe = undefined;
function resolvePosixNodeExeForMcp() {
  if (process.platform === "win32") return "";
  if (cachedPosixNodeExe !== undefined) return cachedPosixNodeExe;
  cachedPosixNodeExe = "";
  try {
    const home = os.homedir();
    const env = process.env || {};
    const cands = [];
    if (process.execPath && /(?:^|\/)node$/i.test(process.execPath) && !(process.versions && process.versions.electron)) {
      cands.push(process.execPath);
    }
    cands.push(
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
      path.join(home, ".local", "bin", "node")
    );
    const nvmDir = path.join(env.NVM_DIR || path.join(home, ".nvm"), "versions", "node");
    try {
      if (fs.existsSync(nvmDir)) {
        const vers = fs.readdirSync(nvmDir)
          .map((d) => ({ d, m: /^v?(\d+)\.(\d+)\.(\d+)/.exec(d) }))
          .filter((x) => x.m && parseInt(x.m[1], 10) >= 18)
          .sort((a, b) => (parseInt(b.m[1], 10) - parseInt(a.m[1], 10)) || (parseInt(b.m[2], 10) - parseInt(a.m[2], 10)) || (parseInt(b.m[3], 10) - parseInt(a.m[3], 10)));
        for (const v of vers) cands.push(path.join(nvmDir, v.d, "bin", "node"));
      }
    } catch {}
    for (const c of cands) {
      if (!c) continue;
      try {
        fs.accessSync(c, fs.constants.X_OK);
        const r = spawnSync(c, ["-v"], { encoding: "utf8", timeout: 1500 });
        const m = r && r.status === 0 && r.stdout ? String(r.stdout).trim().match(/^v?(\d+)/) : null;
        if (m && parseInt(m[1], 10) >= 18) {
          cachedPosixNodeExe = c;
          break;
        }
      } catch {}
    }
  } catch {}
  return cachedPosixNodeExe;
}

function buildSshMcpServerEntry(pluginRoot, platformArg) {
  const plat = platformArg || process.platform;
  const jsPath = path.join(pluginRoot, "skills", "rudex", "ssh-engine", "rudex-ssh.js");
  if (!fs.existsSync(jsPath)) return null;
  if (plat === "win32") {
    const nodeExe = resolveWinNodeExeForMcp();
    if (nodeExe) {
      return { command: nodeExe, args: [jsPath, "--mcp"] };
    }
    const runnerCmd = path.join(pluginRoot, "skills", "rudex", "ssh-engine", "ssh-runner.cmd");
    if (fs.existsSync(runnerCmd)) {
      return { command: runnerCmd, args: ["--mcp"] };
    }
    return { command: "node", args: [jsPath, "--mcp"] };
  }
  const runnerSh = path.join(pluginRoot, "skills", "rudex", "ssh-engine", "ssh-runner.sh");
  if (fs.existsSync(runnerSh)) {
    return { command: "/bin/sh", args: [runnerSh, "--mcp"] };
  }
  return { command: "node", args: [jsPath, "--mcp"] };
}

function buildPhoneMcpServerEntry(pluginRoot, platformArg) {
  const plat = platformArg || process.platform;
  const jsPath = path.join(pluginRoot, "skills", "rudex", "phone-engine", "rudex-phone.js");
  if (!fs.existsSync(jsPath)) return null;
  if (plat === "win32") {
    const nodeExe = resolveWinNodeExeForMcp();
    if (nodeExe) {
      return { command: nodeExe, args: [jsPath, "--mcp"] };
    }
    const runnerCmd = path.join(pluginRoot, "skills", "rudex", "phone-engine", "phone-runner.cmd");
    if (fs.existsSync(runnerCmd)) {
      return { command: runnerCmd, args: ["--mcp"] };
    }
    return { command: "node", args: [jsPath, "--mcp"] };
  }
  const runnerSh = path.join(pluginRoot, "skills", "rudex", "phone-engine", "phone-runner.sh");
  if (fs.existsSync(runnerSh)) {
    return { command: "/bin/sh", args: [runnerSh, "--mcp"] };
  }
  return { command: "node", args: [jsPath, "--mcp"] };
}

const DEFAULT_PHONE_CONTROL = {
  enabled: false,
  readOnly: false,
  autoInjectHint: true,
};

function sanitizePhoneControl(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    enabled: src.enabled === true,
    readOnly: src.readOnly === true,
    autoInjectHint: src.autoInjectHint !== false,
  };
}

const DEFAULT_VIDEO_EDIT = {
  enabled: false,
  enableNb3Layers: true,
};

function sanitizeVideoEdit(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    enabled: src.enabled === true,
    enableNb3Layers: src.enableNb3Layers !== false,
  };
}

function readPhoneControlConfigFromDisk() {
  try {
    const phoneCfgPath = path.join(path.dirname(getStudioSettingsPath()), "rudex_phone_config.json");
    if (fs.existsSync(phoneCfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(phoneCfgPath, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return null;
}

function isPhoneControlEnabledForMcp(phoneCfg) {
  if (phoneCfg && typeof phoneCfg === "object" && typeof phoneCfg.enabled === "boolean") {
    return phoneCfg.enabled;
  }
  const parsed = readPhoneControlConfigFromDisk();
  if (parsed && typeof parsed.enabled === "boolean") return parsed.enabled;
  return false;
}

function syncPluginMcpConfigFile(pluginRoot, pcCfg, sshCfg, phoneCfg, codexLink = false) {
  if (!pluginRoot || !fs.existsSync(pluginRoot) || !isRudexPluginInstalled()) return false;
  const mcpPath = path.join(pluginRoot, "mcp_config.json");
  const servers = {};
  if (pcCfg && pcCfg.enabled) {
    const pcEntry = buildPcMcpServerEntry(pluginRoot, process.platform);
    if (pcEntry) servers.pc = pcEntry;
  }
  if (sshCfg && sshCfg.enabled) {
    const sshEntry = buildSshMcpServerEntry(pluginRoot, process.platform);
    if (sshEntry) servers.ssh = sshEntry;
  }
  if (isPhoneControlEnabledForMcp(phoneCfg)) {
    const phoneEntry = buildPhoneMcpServerEntry(pluginRoot, process.platform);
    if (phoneEntry) servers.phone = phoneEntry;
  }
  const linkActive = syncOptionalSkill(pluginRoot, "rudex-codex", codexLink === true);
  if (codexLink === true && linkActive) {
    const entry = path.join(pluginRoot, "skills", "rudex-codex", "scripts", "bridge.js");
    if (fs.existsSync(entry)) {
      const nodeCmd = process.platform === "win32"
        ? (resolveWinNodeExeForMcp() || "node")
        : (resolvePosixNodeExeForMcp() || "node");
      servers.codex = { command: nodeCmd, args: [entry, "mcp", getStudioSettingsPath()] };
    }
  }
  if (Object.keys(servers).length > 0) {
    writeJsonAtomicIfChanged(mcpPath, { mcpServers: servers }, { noMkdir: true });
    return true;
  }
  if (fs.existsSync(mcpPath)) {
    try { fs.unlinkSync(mcpPath); } catch {}
  }
  return true;
}

function getSshChatTargetsPath() {
  return path.join(path.dirname(getStudioSettingsPath()), "rudex_ssh_chat_targets.json");
}

function loadSshChatTargetsStore() {
  try {
    const p = getSshChatTargetsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      if (parsed && typeof parsed === "object" && parsed.targets && typeof parsed.targets === "object" && !Array.isArray(parsed.targets)) {
        return { version: 1, targets: parsed.targets };
      }
    }
  } catch {}
  return { version: 1, targets: {} };
}

function setSshChatTarget(chatKey, targetVal, settingsArg) {
  const key = normalizeChatKey(chatKey || "__new__") || "__new__";
  const s = settingsArg || loadStudioSettings();
  const ssh = sanitizeSshFleet(s && s.sshFleet);
  const raw = typeof targetVal === "string" ? targetVal.trim().toLowerCase().slice(0, 40) : "auto";
  const validIds = new Set(ssh.hosts.filter((h) => h.attached !== false).map((h) => h.id));
  const cleanVal = (raw === "local" || raw === "off" || validIds.has(raw)) ? raw : "auto";
  const store = loadSshChatTargetsStore();
  if (cleanVal === "auto") {
    delete store.targets[key];
  } else {
    store.targets[key] = { target: cleanVal, updatedAt: Date.now() };
  }
  // Cap map size cleanly (keep newest 200 chats)
  const keys = Object.keys(store.targets);
  if (keys.length > 200) {
    keys.sort((a, b) => ((store.targets[a] && store.targets[a].updatedAt) || 0) - ((store.targets[b] && store.targets[b].updatedAt) || 0));
    for (let i = 0; i < keys.length - 200; i += 1) delete store.targets[keys[i]];
  }
  writeJsonAtomic(getSshChatTargetsPath(), store);
  return cleanVal;
}

function getSshChatTarget(chatKey) {
  const key = normalizeChatKey(chatKey || "__new__") || "__new__";
  const store = loadSshChatTargetsStore();
  const entry = store.targets[key];
  return (entry && typeof entry.target === "string" && entry.target) ? entry.target : "auto";
}

function syncSshFleetRuntime(settingsArg, opts) {
  if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return false;
  try {
    const userDataDir = path.dirname(getStudioSettingsPath());
    const s = settingsArg || loadStudioSettings();
    const ssh = sanitizeSshFleet(s && s.sshFleet);
    const cfgPath = path.join(userDataDir, "rudex_ssh_config.json");
    writeJsonAtomicIfChanged(cfgPath, ssh);
    const flagPath = path.join(userDataDir, "agy_studio_ssh_fleet.flag");
    const attachedCount = ssh.hosts.filter((h) => h.attached !== false).length;
    const anchorsPath = path.join(userDataDir, "studio_ssh_anchors.json");
    const hasPriorAnchors = fs.existsSync(anchorsPath);
    if ((ssh.enabled && attachedCount > 0 && ssh.autoInjectRoster !== false) || hasPriorAnchors) {
      if (ssh.enabled && attachedCount > 0 && ssh.autoInjectRoster !== false) {
        writeFileAtomic(flagPath, `1:${attachedCount}\n`);
      } else if (hasPriorAnchors) {
        // Keep flag briefly only if active chats need the one-shot OFF reset check
        try {
          const rawA = JSON.parse(fs.readFileSync(anchorsPath, "utf8"));
          const anyOn = Boolean(rawA && rawA.anchors && Object.values(rawA.anchors).some((a) => a && a.enabled === true));
          if (anyOn) writeFileAtomic(flagPath, "0:0\n");
          else if (fs.existsSync(flagPath)) fs.unlinkSync(flagPath);
        } catch {
          try { if (fs.existsSync(flagPath)) fs.unlinkSync(flagPath); } catch {}
        }
      }
    } else if (fs.existsSync(flagPath)) {
      try { fs.unlinkSync(flagPath); } catch {}
    }
    if (!(opts && opts.skipMcpSync === true) && isRudexPluginInstalled() && !globalThis.__RUDEX_DISABLED__ && !pluginRemovedLive) {
      const pluginRoot = path.join(getPluginsBaseDir(), "rudex");
      if (fs.existsSync(pluginRoot)) {
        syncPluginMcpConfigFile(pluginRoot, sanitizePcControl(s && s.pcControl), ssh, s && s.phoneControl, s && s.codexLink);
      }
    }
    return true;
  } catch {
    return false;
  }
}

function syncPhoneControlRuntime(settingsArg, opts) {
  try {
    const s = settingsArg || loadStudioSettings();
    const phone = sanitizePhoneControl(s && s.phoneControl);
    const userDataDir = path.dirname(getStudioSettingsPath());
    const cfgPath = path.join(userDataDir, "rudex_phone_config.json");
    const existing = readPhoneControlConfigFromDisk() || {};
    const nextCfg = Object.assign({}, existing, {
      enabled: phone.enabled,
      readOnly: phone.readOnly,
      autoInjectHint: phone.autoInjectHint,
    });
    writeJsonAtomicIfChanged(cfgPath, nextCfg);
    if (!(opts && opts.skipMcpSync === true) && isRudexPluginInstalled() && !globalThis.__RUDEX_DISABLED__ && !pluginRemovedLive) {
      const pluginRoot = path.join(getPluginsBaseDir(), "rudex");
      if (fs.existsSync(pluginRoot)) {
        syncPluginMcpConfigFile(pluginRoot, sanitizePcControl(s && s.pcControl), sanitizeSshFleet(s && s.sshFleet), phone, s && s.codexLink);
      }
    }
    return true;
  } catch {
    return false;
  }
}

function syncVideoEditRuntime(settingsArg, opts) {
  try {
    if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return false;
    const s = settingsArg || loadStudioSettings();
    const ve = sanitizeVideoEdit(s && s.videoEdit);
    const pluginRoot = (opts && opts.pluginRoot)
      ? path.resolve(opts.pluginRoot)
      : path.join(getPluginsBaseDir(), "rudex");
    return syncOptionalSkill(pluginRoot, "rudex-edit", ve.enabled);
  } catch { return false; }
}

function syncOptionalSkill(pluginRoot, name, enabled) {
  try {
    const editSkillDir = path.join(pluginRoot, "skills", name);
    if (!fs.existsSync(editSkillDir)) return false;
    try {
      const st = fs.lstatSync(editSkillDir);
      if (st.isSymbolicLink() || !st.isDirectory()) return false;
    } catch {
      return false;
    }
    const activeMd = path.join(editSkillDir, "SKILL.md");
    const disabledMd = path.join(editSkillDir, "SKILL.md.disabled");
    const safeRegularFile = (p) => {
      try {
        const st = fs.lstatSync(p);
        return !st.isSymbolicLink() && st.isFile();
      } catch {
        return false;
      }
    };
    const hasActive = safeRegularFile(activeMd);
    const hasDisabled = safeRegularFile(disabledMd);
    if (enabled) {
      if (!hasActive && hasDisabled) {
        fs.renameSync(disabledMd, activeMd);
      } else if (hasActive && hasDisabled) {
        try { fs.unlinkSync(disabledMd); } catch {}
      }
    } else {
      if (hasActive) {
        if (hasDisabled) {
          try { fs.unlinkSync(disabledMd); } catch {}
        }
        fs.renameSync(activeMd, disabledMd);
      }
    }
    return enabled ? safeRegularFile(activeMd) : !safeRegularFile(activeMd);
  } catch {
    return false;
  }
}

const rudexThreadId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
async function recentRudexChats() {
  const dir = path.join(os.homedir(), ".rudex", "codex", "dialogs");
  const chats = [];
  try {
    const files = await fs.promises.readdir(dir, {withFileTypes:true});
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith(".json") || !rudexThreadId.test(file.name.slice(0,-5))) continue;
      try {
        const f = path.join(dir, file.name);
        if ((await fs.promises.stat(f)).size > 4096) continue;
        const r = JSON.parse(await fs.promises.readFile(f,"utf8"));
        if (typeof r.thread !== "string" || !rudexThreadId.test(r.thread) || !Number.isFinite(r.updated) ||
            !Number.isSafeInteger(r.turns) || r.turns < 1 || typeof r.project !== "string") continue;
        chats.push({thread:r.thread,updated:r.updated,turns:r.turns,folder:path.basename(r.project).slice(0,80)});
      } catch {}
    }
  } catch {}
  return chats.sort((a,b) => b.updated-a.updated).slice(0,8);
}

async function openRudexChat(thread) {
  if (typeof thread !== "string" || !rudexThreadId.test(thread)) return false;
  const status = await getCodexLinkStatus();
  if (!status.enabled || !status.registered || !(status.last?.thread === thread || status.recent?.some(c=>c.thread===thread))) return false;
  try { await shell.openExternal("codex://threads/" + thread); return true; }
  catch { return false; }
}

async function getCodexLinkStatus(checkCli = false) {
  const root = path.join(getPluginsBaseDir(), "rudex");
  const entry = path.join(root, "skills", "rudex-codex", "scripts", "bridge.js");
  const result = { enabled: loadStudioSettings().codexLink === true, registered: false, cli: null };
  if (!isRudexPluginInstalled()) return result;
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, "mcp_config.json"), "utf8"));
    const server = cfg.mcpServers && cfg.mcpServers.codex;
    result.registered = !!(server && Array.isArray(server.args) && server.args[0] === entry &&
      server.args[1] === "mcp" && server.args[2] === getStudioSettingsPath() &&
      fs.existsSync(entry) && fs.existsSync(path.join(root, "skills", "rudex-codex", "SKILL.md")));
  } catch {}
  if (result.enabled && result.registered) {
    const recent = await recentRudexChats();
    if (recent.length) result.recent = recent;
    // Surface only model metadata and a constrained local link, never a
    // dialog capability, project path, prompt, or reply.
    try {
      const file = path.join(os.homedir(), ".rudex", "codex", "dialogs", "last.json");
      if (fs.statSync(file).size <= 2048) {
        const r = JSON.parse(fs.readFileSync(file, "utf8"));
        if (/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(r.thread) &&
            r.requestedModel === "gpt-6.3-astra" && ["medium","high"].includes(r.requestedEffort) &&
            ["turn_context","mismatch","unverified"].includes(r.verification) && Number.isFinite(r.updated)) {
          result.last = { thread:r.thread, requestedModel:r.requestedModel, requestedEffort:r.requestedEffort,
            observedModel:r.observedModel, observedEffort:r.observedEffort, verification:r.verification, updated:r.updated };
        }
      }
    } catch {}
  }
  if (checkCli && result.enabled && result.registered) {
    const nodeBin = process.platform === "win32"
      ? (resolveWinNodeExeForMcp() || "node")
      : (resolvePosixNodeExeForMcp() || "node");
    result.cli = await new Promise(resolve => {
      require("child_process").execFile(nodeBin, [entry, "doctor"],
        { timeout: 25000, windowsHide: true, maxBuffer: 32768 }, (err, stdout) => {
          if (err) return resolve(false);
          try { resolve(JSON.parse(stdout).exec === true); } catch { resolve(false); }
        });
    });
  }
  return result;
}

function getPhoneControlStatus(opts) {
  try {
    const s = (opts && opts.settings) || loadStudioSettings();
    const pc = sanitizePhoneControl(s && s.phoneControl);
    const pluginRoot = (opts && opts.pluginRoot)
      ? path.resolve(opts.pluginRoot)
      : path.join(getPluginsBaseDir(), "rudex");
    const engineCandidates = [
      path.join(pluginRoot, "skills", "rudex", "phone-engine", "rudex-phone.js"),
      path.join(__dirname, "..", "phone-engine", "rudex-phone.js"),
    ];
    const enginePath = engineCandidates.find((p) => fs.existsSync(p)) || "";
    const home = os.homedir();
    const adbExtraDirs = process.platform === "win32"
      ? [
          process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, "platform-tools") : "",
          process.env.ANDROID_SDK_ROOT ? path.join(process.env.ANDROID_SDK_ROOT, "platform-tools") : "",
          path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "Android", "Sdk", "platform-tools"),
        ]
      : [
          "/opt/homebrew/bin",
          "/usr/local/bin",
          "/usr/bin",
          path.join(home, ".local", "bin"),
          process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, "platform-tools") : "",
          process.env.ANDROID_SDK_ROOT ? path.join(process.env.ANDROID_SDK_ROOT, "platform-tools") : "",
          path.join(home, "Library", "Android", "sdk", "platform-tools"),
          path.join(home, "Android", "Sdk", "platform-tools"),
        ];
    const adbPath = findExecutableInPathSync(process.platform === "win32" ? ["adb.exe"] : ["adb"], adbExtraDirs) || "";
    const hasNode = process.platform === "win32" ? Boolean(resolveWinNodeExeForMcp() || process.execPath) : Boolean(resolvePosixNodeExeForMcp() || hasSystemNode() || process.execPath);
    return {
      ok: Boolean(enginePath && hasNode),
      enabled: pc.enabled,
      engineReady: Boolean(enginePath),
      hasAdb: Boolean(adbPath),
      adbPath,
      platform: process.platform,
      error: !enginePath ? "PHONE_ENGINE_MISSING" : (!adbPath ? "ADB_NOT_FOUND" : ""),
    };
  } catch (err) {
    return { ok: false, enabled: false, hasAdb: false, error: err && err.message ? err.message : "PHONE_STATUS_ERROR" };
  }
}

function getVideoEditStatus(opts) {
  try {
    const s = (opts && opts.settings) || loadStudioSettings();
    const ve = sanitizeVideoEdit(s && s.videoEdit);
    const pluginRoot = (opts && opts.pluginRoot)
      ? path.resolve(opts.pluginRoot)
      : path.join(getPluginsBaseDir(), "rudex");
    const editSkillDir = path.join(pluginRoot, "skills", "rudex-edit");
    const activeMd = path.join(editSkillDir, "SKILL.md");
    const disabledMd = path.join(editSkillDir, "SKILL.md.disabled");
    const cliPath = path.join(editSkillDir, "scripts", "rudex-edit-cli.js");
    const nb3Path = path.join(editSkillDir, "scripts", "nb3-layers.js");
    const posixExtraDirs = process.platform === "win32"
      ? []
      : ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin", "/home/linuxbrew/.linuxbrew/bin", path.join(os.homedir(), ".local", "bin")];
    const ffmpegPath = findExecutableInPathSync(process.platform === "win32" ? ["ffmpeg.exe"] : ["ffmpeg"], posixExtraDirs) || "";
    const ffprobePath = findExecutableInPathSync(process.platform === "win32" ? ["ffprobe.exe"] : ["ffprobe"], posixExtraDirs) || "";
    const hasNode = process.platform === "win32" ? hasSystemNode() : Boolean(resolvePosixNodeExeForMcp() || hasSystemNode());
    const hasGeminiApiKey = Boolean(typeof process.env.GEMINI_API_KEY === "string" && process.env.GEMINI_API_KEY.trim().length > 10);
    const skillDirExists = fs.existsSync(editSkillDir);
    const skillActive = fs.existsSync(activeMd);
    const skillDisabled = fs.existsSync(disabledMd);
    const cliReady = fs.existsSync(cliPath) && fs.existsSync(nb3Path);
    const templateReady = ["components/compositing/puppetPhysics.ts", "components/compositing/PuppetRig2D.tsx",
      "templates/s8-starter/src/Root.tsx", "templates/s8-starter/src/timeline.cjs",
      "templates/s8-starter/src/PuppetHeadbopScene.tsx", "scripts/prepare-s8.js",
      "templates/s8-starter/package.json","templates/s8-starter/draft.cjs"].every(name => fs.existsSync(path.join(editSkillDir,name)));
    return {
      ok: skillDirExists && cliReady,
      templateReady,
      environmentReady: Boolean(skillActive && cliReady && templateReady && hasNode && ffmpegPath && ffprobePath),
      enabled: ve.enabled,
      enableNb3Layers: ve.enableNb3Layers,
      skillDirExists,
      skillActive,
      skillDisabled,
      cliReady,
      hasNode,
      hasFfmpeg: Boolean(ffmpegPath),
      hasFfprobe: Boolean(ffprobePath),
      hasGeminiApiKey,
      error: !skillDirExists ? "VIDEO_EDIT_SKILL_MISSING" : (!cliReady ? "VIDEO_EDIT_CLI_MISSING" : ""),
    };
  } catch (err) {
    return { ok: false, enabled: false, error: err && err.message ? err.message : "VIDEO_EDIT_STATUS_ERROR" };
  }
}

const DEFAULT_OPTIMIZATION = {
  voiceSchemaV2: true,
  voiceSchemaV3: true,
  voiceSchemaV4: true,
  voiceEnabled: true,
  voiceInputMode: "native",
  voiceLangPreset: "auto",
  voiceCustomLangs: "",
  voiceExplicitLang: false,
  voiceChunkMs: 40,
  voiceDspFilter: false,
  voiceDisableWinIsolation: false,
  voiceAutoGain: false,
  voiceVerbatimMode: false,
  voiceFastFinalize: false,
  voicePauseHeavyUi: true,
  voiceTextCleanup: false,
  voiceShowBadge: false,
  voiceNativeBadge: false,
  webSearchFreshness: false,
  animMode: "native",
  animFixTransitionAll: false,
  animContainChat: false,
  animFreezeHidden: false,
  gpuAccel: false,
  lsTuningEnabled: false,
  lsMaxProcs: 0,
  lsFileWatchMaxDirs: 32768,
  lsMaxTrackedWorkspaces: 24,
  storageRamCache: false,
  chromiumCacheCapMb: 0,
  geminiFileCacheProtocol: false,
  smartSelfCheck: false,
  protectPersonalChrome: false,
  creativePaintMode: false,
};
const VALID_OPT_VOICE_MODES = new Set(["native", "dictation_stt", "voice_memo", "audio_clip"]);
const VALID_OPT_VOICE_PRESETS = new Set(["auto", "ru-en", "ru", "en-ru", "en", "uk-ru-en", "custom"]);
const VALID_OPT_ANIM_MODES = new Set(["smooth", "snappy", "reduced", "native"]);
const VALID_OPT_CHUNK_MS = new Set([40, 64, 80, 100]);
const OPT_BCP47_RE = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;

function sanitizeOptimization(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const isLegacyV1 = !src.voiceSchemaV2 && src.voiceInputMode === "voice_message";
  const isLegacyV2 = src.voiceSchemaV2 === true && src.voiceSchemaV3 !== true;
  const migrateVoice = isLegacyV1 || isLegacyV2;
  const customLangs = typeof src.voiceCustomLangs === "string"
    ? (() => {
        const seenLower = new Set();
        const deduped = [];
        for (const rawTok of src.voiceCustomLangs.split(/[,;\s]+/)) {
          const trimmed = rawTok.trim();
          if (!OPT_BCP47_RE.test(trimmed)) continue;
          const formatted = trimmed
            .split("-")
            .map((p, idx) => {
              const lo = p.toLowerCase();
              if (idx === 0) return lo;
              if (p.length === 4 && /^[a-zA-Z]{4}$/.test(p)) return lo[0].toUpperCase() + lo.slice(1);
              if (p.length === 2 && /^[a-zA-Z]{2}$/.test(p)) return lo.toUpperCase();
              return lo;
            })
            .join("-");
          const lk = formatted.toLowerCase();
          if (seenLower.has(lk)) continue;
          seenLower.add(lk);
          deduped.push(formatted);
          if (deduped.length >= 6) break;
        }
        return deduped.join(", ");
      })()
    : "";
  const isLegacyV4 = (src.voiceSchemaV2 === true || src.voiceSchemaV3 === true) && src.voiceSchemaV4 !== true;
  const resetVoiceOptIns = migrateVoice || isLegacyV4;
  const savedLangPreset = VALID_OPT_VOICE_PRESETS.has(src.voiceLangPreset) ? src.voiceLangPreset : DEFAULT_OPTIMIZATION.voiceLangPreset;
  const nextLangPreset = resetVoiceOptIns ? "auto" : savedLangPreset;
  const nextNativeBadge = resetVoiceOptIns ? false : src.voiceNativeBadge === true;
  return {
    voiceSchemaV2: true,
    voiceSchemaV3: true,
    voiceSchemaV4: true,
    voiceEnabled: true,
    voiceInputMode: "native",
    voiceLangPreset: nextLangPreset,
    voiceCustomLangs: customLangs,
    voiceExplicitLang: resetVoiceOptIns ? false : (src.voiceExplicitLang === true || nextLangPreset !== "auto"),
    voiceChunkMs: 40,
    voiceDspFilter: false,
    voiceDisableWinIsolation: false,
    voiceAutoGain: false,
    voiceVerbatimMode: resetVoiceOptIns ? false : src.voiceVerbatimMode === true,
    voiceFastFinalize: resetVoiceOptIns ? false : src.voiceFastFinalize === true,
    voicePauseHeavyUi: src.voicePauseHeavyUi !== false,
    voiceTextCleanup: resetVoiceOptIns ? false : src.voiceTextCleanup === true,
    voiceShowBadge: nextNativeBadge,
    voiceNativeBadge: nextNativeBadge,
    webSearchFreshness: src.webSearchFreshness === true,
    animMode: VALID_OPT_ANIM_MODES.has(src.animMode) ? src.animMode : DEFAULT_OPTIMIZATION.animMode,
    animFixTransitionAll: false,
    animContainChat: false,
    animFreezeHidden: src.animFreezeHidden === true,
    gpuAccel: false,
    lsTuningEnabled: false,
    lsMaxProcs: 0,
    lsFileWatchMaxDirs: 32768,
    lsMaxTrackedWorkspaces: 24,
    storageRamCache: false,
    chromiumCacheCapMb: 0,
    geminiFileCacheProtocol: false,
    smartSelfCheck: src.smartSelfCheck === true,
    protectPersonalChrome: src.protectPersonalChrome === true,
    creativePaintMode: src.creativePaintMode === true,
  };
}

let cachedPerfCacheMod = null;
function loadPerfCacheMod() {
  if (cachedPerfCacheMod) return cachedPerfCacheMod;
  const candidates = [
    path.join(__dirname, "i18nData", "perf-cache-engine.js"),
    path.join(__dirname, "perf-cache-engine.js"),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        cachedPerfCacheMod = require(p);
        return cachedPerfCacheMod;
      }
    } catch {}
  }
  return null;
}

function syncPerfAgentFlag() {
  try {
    globalThis.__RUDEX_STORAGE_CACHE__ = false;
    const flagPath = path.join(app.getPath("userData"), "agy_studio_perf_agent.flag");
    if (fs.existsSync(flagPath)) {
      try { fs.unlinkSync(flagPath); } catch {}
    }
  } catch {}
}

const VOICE_FLAG_STORAGE_KEY = "jetski.developer.customFlagOverrides";
const LOCAL_IMAGE_MIMES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".avif": "image/avif",
};
const LIVE_EDIT_AUDIO_MIMES = {
  ".webm": "audio/webm",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".aac": "audio/aac",
  ".flac": "audio/flac",
};

function inferLiveEditAudioMime(fileName, explicitMime) {
  const cleanMime = typeof explicitMime === "string" ? explicitMime.split(";")[0].trim().toLowerCase() : "";
  if (cleanMime.startsWith("audio/")) return cleanMime;
  const ext = path.extname(String(fileName || "")).toLowerCase();
  return LIVE_EDIT_AUDIO_MIMES[ext] || "audio/webm";
}

function extFromAudioMime(mime) {
  const m = String(mime || "").split(";")[0].trim().toLowerCase();
  if (m.includes("ogg") || m.includes("opus")) return ".ogg";
  if (m.includes("wav")) return ".wav";
  if (m.includes("mpeg") || m.includes("mp3")) return ".mp3";
  if (m.includes("mp4") || m.includes("m4a")) return ".m4a";
  if (m.includes("aac")) return ".aac";
  if (m.includes("flac")) return ".flac";
  return ".webm";
}

/**
 * Reconciles `jetski.developer.customFlagOverrides` inside Antigravity's `app_storage.json`
 * with the active Rudex voice mode while preserving every other developer flag override.
 * - "dictation_stt"          -> sets "enable-audio-transcription": true
 * - "voice_memo"/"audio_clip"-> sets "enable-audio-transcription": false
 * - "native" / cleanup       -> unconditionally deletes "enable-audio-transcription"
 */
function syncHostVoiceFlagOverride(voiceInputMode, options) {
  const opts = options && typeof options === "object" ? options : {};
  const mode = typeof voiceInputMode === "string" && voiceInputMode.trim() ? voiceInputMode.trim() : "native";
  const userDataDir = typeof opts.userDataDir === "string" && opts.userDataDir
    ? opts.userDataDir
    : (() => { try { return app.getPath("userData"); } catch { return ""; } })();
  const appStoragePath = userDataDir ? path.join(userDataDir, "app_storage.json") : "";

  const overrides = {};
  const parseOverridesInto = (rawVal) => {
    if (!rawVal) return;
    try {
      const parsed = typeof rawVal === "string" ? JSON.parse(rawVal) : rawVal;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        Object.assign(overrides, parsed);
      }
    } catch {}
  };

  if (typeof opts.existingSerialized === "string" && opts.existingSerialized.trim()) {
    parseOverridesInto(opts.existingSerialized);
  }

  let storageObj = null;
  let diskExists = false;
  if (appStoragePath) {
    try {
      diskExists = fs.existsSync(appStoragePath);
      if (diskExists) {
        const parsedStorage = JSON.parse(fs.readFileSync(appStoragePath, "utf8"));
        if (parsedStorage && typeof parsedStorage === "object" && !Array.isArray(parsedStorage)) {
          storageObj = parsedStorage;
          parseOverridesInto(storageObj[VOICE_FLAG_STORAGE_KEY]);
        }
      }
    } catch (err) {
      return {
        ok: false,
        error: "APP_STORAGE_READ_FAILED",
        detail: err && err.message ? err.message : String(err),
        mode,
        key: VOICE_FLAG_STORAGE_KEY,
      };
    }
  }

  // Strip obsolete Rudex marker properties so Antigravity sees clean Mendel flags only.
  delete overrides.__rudexVoiceStt;
  delete overrides.streamingAudioFeature;
  delete overrides["enable-dictation-rework"];

  if (mode === "dictation_stt") {
    overrides["enable-audio-transcription"] = true;
  } else if (mode === "voice_memo" || mode === "audio_clip") {
    overrides["enable-audio-transcription"] = false;
  } else {
    delete overrides["enable-audio-transcription"];
  }

  const nextKeys = Object.keys(overrides);
  const nextSerialized = nextKeys.length > 0 ? JSON.stringify(overrides) : "{}";
  let changed = false;

  if (storageObj && diskExists && opts.skipDiskWrite !== true) {
    const hadKey = Object.prototype.hasOwnProperty.call(storageObj, VOICE_FLAG_STORAGE_KEY);
    const prevVal = hadKey ? storageObj[VOICE_FLAG_STORAGE_KEY] : undefined;
    const shouldWrite = nextKeys.length > 0 ? prevVal !== nextSerialized : (hadKey && prevVal !== "{}");
    if (shouldWrite) {
      try {
        storageObj[VOICE_FLAG_STORAGE_KEY] = nextSerialized;
        writeJsonAtomic(appStoragePath, storageObj);
        changed = true;
      } catch (err) {
        return {
          ok: false,
          error: "APP_STORAGE_WRITE_FAILED",
          detail: err && err.message ? err.message : String(err),
          mode,
          serialized: nextSerialized,
          overrides,
          key: VOICE_FLAG_STORAGE_KEY,
        };
      }
    }
  }

  return {
    ok: true,
    mode,
    changed,
    serialized: nextSerialized,
    overrides,
    key: VOICE_FLAG_STORAGE_KEY,
  };
}

const HOST_LOCALE_STORAGE_KEY = "agy.locale";
const HOST_AUTO_LOCALE_BANNER_KEY = "agy.i18n.autoLocaleBannerDismissed";

function syncHostLocalePreference(locale, options) {
  const opts = options && typeof options === "object" ? options : {};
  const norm = locale === "en" ? "en" : "ru";
  const userDataDir = typeof opts.userDataDir === "string" && opts.userDataDir
    ? opts.userDataDir
    : (() => { try { return app.getPath("userData"); } catch { return ""; } })();
  const appStoragePath = userDataDir ? path.join(userDataDir, "app_storage.json") : "";
  if (!appStoragePath) return { ok: false, locale: norm, changed: false };
  try {
    if (!fs.existsSync(appStoragePath)) return { ok: true, locale: norm, changed: false };
    const obj = JSON.parse(fs.readFileSync(appStoragePath, "utf8"));
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, locale: norm, changed: false };
    const cur = typeof obj[HOST_LOCALE_STORAGE_KEY] === "string" ? obj[HOST_LOCALE_STORAGE_KEY].trim().toLowerCase() : "";
    const curIsRu = cur === "ru" || cur.startsWith("ru-") || cur.startsWith("ru_");
    const keepExplicitNonRu = norm === "en" && Boolean(cur) && cur !== "auto" && !curIsRu && opts.force !== true;
    const nextLoc = keepExplicitNonRu ? obj[HOST_LOCALE_STORAGE_KEY] : norm;
    const changed = obj[HOST_LOCALE_STORAGE_KEY] !== nextLoc || obj[HOST_AUTO_LOCALE_BANNER_KEY] !== "true";
    if (changed && opts.skipDiskWrite !== true) {
      obj[HOST_LOCALE_STORAGE_KEY] = nextLoc;
      obj[HOST_AUTO_LOCALE_BANNER_KEY] = "true";
      writeJsonAtomic(appStoragePath, obj);
    }
    return { ok: true, locale: nextLoc, changed };
  } catch (err) {
    return { ok: false, locale: norm, changed: false, error: err && err.message ? err.message : String(err) };
  }
}

function isUncNetworkPath(p) {
  if (typeof p !== "string") return false;
  return p.trim().replace(/\\/g, "/").startsWith("//");
}

function isPathWithinCanonicalDir(realTarget, realDir) {
  const isCaseInsensitive = process.platform === "win32" || process.platform === "darwin";
  const t = isCaseInsensitive ? realTarget.toLowerCase() : realTarget;
  const d = isCaseInsensitive ? realDir.toLowerCase() : realDir;
  const prefix = d.endsWith(path.sep) ? d : d + path.sep;
  return t === d || t.startsWith(prefix);
}

function resolveAllowedUserPath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath.trim() || isUncNetworkPath(rawPath)) return "";
  let realTarget = "";
  try {
    realTarget = fs.realpathSync(path.resolve(rawPath.trim()));
  } catch {
    return "";
  }
  const rawRoots = [];
  const pushRoot = (r) => {
    if (typeof r === "string" && r.trim() && !isUncNetworkPath(r)) rawRoots.push(r.trim());
  };
  try { pushRoot(app && typeof app.getPath === "function" ? app.getPath("userData") : ""); } catch {}
  try { pushRoot(path.dirname(getStudioSettingsPath())); } catch {}
  for (const key of ["downloads", "desktop", "documents"]) {
    let added = false;
    try {
      const p = app && typeof app.getPath === "function" ? app.getPath(key) : "";
      if (p) { pushRoot(p); added = true; }
    } catch {}
    if (!added) {
      pushRoot(path.join(os.homedir(), key.charAt(0).toUpperCase() + key.slice(1)));
    }
  }
  pushRoot(path.join(os.homedir(), ".gemini"));
  try {
    const wsRoots = collectKnownWorkspaceRoots();
    for (let i = 0; i < wsRoots.length; i += 1) pushRoot(wsRoots[i]);
  } catch {}
  for (let i = 0; i < rawRoots.length; i += 1) {
    try {
      const realRoot = fs.realpathSync(path.resolve(rawRoots[i]));
      if (isPathWithinCanonicalDir(realTarget, realRoot)) return realTarget;
    } catch {}
  }
  return "";
}

function resolveRealOrExistingParent(targetPath) {
  const abs = path.resolve(targetPath);
  try {
    return fs.realpathSync(abs);
  } catch {}
  const tail = [];
  let cur = abs;
  const seen = new Set();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const parent = path.dirname(cur);
    if (parent === cur) break;
    tail.push(path.basename(cur));
    cur = parent;
    try {
      const realAnc = fs.realpathSync(cur);
      let rebuilt = realAnc;
      for (let i = tail.length - 1; i >= 0; i -= 1) {
        rebuilt = path.join(rebuilt, tail[i]);
      }
      return rebuilt;
    } catch {}
  }
  return abs;
}

function isPathInsideRoot(rootDir, targetPath) {
  if (!rootDir || !targetPath) return false;
  let normRoot = resolveRealOrExistingParent(rootDir);
  let normTarget = resolveRealOrExistingParent(targetPath);
  if (process.platform === "win32" || process.platform === "darwin") {
    normRoot = normRoot.toLowerCase();
    normTarget = normTarget.toLowerCase();
  }
  if (normTarget === normRoot) return true;
  const prefix = normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep;
  return normTarget.startsWith(prefix);
}

let _workspaceRootsCache = null;
const WORKSPACE_ROOTS_TTL_MS = 30000;

function collectKnownWorkspaceRoots() {
  let cacheKey = "";
  try {
    cacheKey = `${process.env.RUDEX_WORKSPACE_PATH || ""}|${process.cwd()}|${app.getPath("userData")}|${getAgyConfigDir()}`;
  } catch {
    cacheKey = "";
  }
  const now = Date.now();
  if (_workspaceRootsCache && _workspaceRootsCache.key === cacheKey && (now - _workspaceRootsCache.at) < WORKSPACE_ROOTS_TTL_MS) {
    return _workspaceRootsCache.roots.slice();
  }
  const roots = [];
  const seen = new Set();
  const addRoot = (raw) => {
    if (typeof raw !== "string") return;
    let s = raw.trim();
    if (!s || isUncNetworkPath(s)) return;
    if (/^file:/i.test(s)) {
      try {
        const u = new URL(s);
        if (u.hostname && u.hostname.toLowerCase() !== "localhost") return;
        s = fileURLToPath(u);
      } catch {
        return;
      }
    }
    if (!s || isUncNetworkPath(s) || !path.isAbsolute(s)) return;
    try {
      const rp = path.resolve(s);
      const key = process.platform === "win32" || process.platform === "darwin" ? rp.toLowerCase() : rp;
      if (seen.has(key)) return;
      if (fs.existsSync(rp) && fs.statSync(rp).isDirectory()) {
        seen.add(key);
        roots.push(rp);
      }
    } catch {}
  };
  try {
    addRoot(process.env.RUDEX_WORKSPACE_PATH || "");
  } catch {}
  try {
    const userData = app.getPath("userData");
    for (const cand of ["storage.json", "state.json", "workspaces.json", "config.json"]) {
      const fp = path.join(userData, cand);
      if (!fs.existsSync(fp)) continue;
      try {
        const obj = JSON.parse(fs.readFileSync(fp, "utf8"));
        if (!obj || typeof obj !== "object") continue;
        addRoot(obj.lastWorkspacePath);
        addRoot(obj.workspacePath);
        if (Array.isArray(obj.recentWorkspaces)) {
          for (let i = 0; i < obj.recentWorkspaces.length && i < 64; i += 1) {
            const it = obj.recentWorkspaces[i];
            addRoot(typeof it === "string" ? it : (it && (it.path || it.folderUri || it.uri)));
          }
        }
      } catch {}
    }
  } catch {}
  try {
    const projDir = path.join(getAgyConfigDir(), "projects");
    if (fs.existsSync(projDir)) {
      const ents = fs.readdirSync(projDir);
      for (let i = 0; i < ents.length && i < 128; i += 1) {
        if (!ents[i].endsWith(".json")) continue;
        try {
          const pj = JSON.parse(fs.readFileSync(path.join(projDir, ents[i]), "utf8"));
          const resList = pj && pj.projectResources && Array.isArray(pj.projectResources.resources)
            ? pj.projectResources.resources
            : [];
          for (let j = 0; j < resList.length; j += 1) {
            const r = resList[j];
            if (!r || typeof r !== "object") continue;
            const folderObj = r.gitFolder || r.localFolder || r.folder || r.workspaceFolder;
            if (folderObj && typeof folderObj === "object") {
              addRoot(folderObj.folderUri || folderObj.uri || folderObj.path);
            }
          }
        } catch {}
      }
    }
  } catch {}
  try {
    const cwd = process.cwd();
    if (cwd && (fs.existsSync(path.join(cwd, ".agents")) || fs.existsSync(path.join(cwd, ".git")) || fs.existsSync(path.join(cwd, "AGENTS.md")))) {
      addRoot(cwd);
    }
  } catch {}
  if (cacheKey) {
    _workspaceRootsCache = { key: cacheKey, at: now, roots: roots.slice() };
  }
  return roots;
}

/**
 * Safely reads a full-resolution local image file (absolute path or file:// URI)
 * into a lossless base64 data URL for the Screenshot Pencil Annotator.
 */
function readLocalImageAsDataUrl(rawUriOrPath, options) {
  const opts = options && typeof options === "object" ? options : {};
  const maxBytes = typeof opts.maxBytes === "number" && opts.maxBytes > 0 ? opts.maxBytes : 20 * 1024 * 1024;
  try {
    let input = typeof rawUriOrPath === "string" ? rawUriOrPath.trim() : "";
    if (!input) return { ok: false, error: "EMPTY_PATH" };
    if (isUncNetworkPath(input)) {
      return { ok: false, error: "PATH_NOT_ALLOWED" };
    }
    let resolved = "";
    if (/^file:/i.test(input)) {
      try {
        const parsedUrl = new URL(input);
        const host = typeof parsedUrl.hostname === "string" ? parsedUrl.hostname.trim().toLowerCase() : "";
        // Reject remote SMB/UNC hosts in file://host/share URIs (allow empty host, localhost, or non-standard Windows file://C:/...)
        if (host && host !== "localhost" && !/^file:\/\/[a-zA-Z]:[\\/]/.test(input)) {
          return { ok: false, error: "PATH_NOT_ALLOWED" };
        }
        resolved = fileURLToPath(parsedUrl);
      } catch {
        // Handle occasional non-standard two-slash Windows URIs like file://C:/path/img.png
        if (/^file:\/\/[^/\\:]+[\\/]/i.test(input) && !/^file:\/\/localhost[\\/]/i.test(input)) {
          return { ok: false, error: "PATH_NOT_ALLOWED" };
        }
        const stripped = input.replace(/^file:\/+/i, "");
        const decoded = decodeURIComponent(stripped);
        resolved = /^[a-zA-Z]:[\\/]/.test(decoded) ? decoded : "/" + decoded;
      }
    } else if (input.startsWith("~/") || input.startsWith("~\\")) {
      resolved = path.join(os.homedir(), input.slice(2));
    } else {
      resolved = input;
    }
    if (!resolved || isUncNetworkPath(resolved)) {
      return { ok: false, error: "PATH_NOT_ALLOWED" };
    }
    if (!path.isAbsolute(resolved)) {
      return { ok: false, error: "RELATIVE_PATH_NOT_ALLOWED" };
    }
    const cleanPath = path.resolve(resolved);
    if (isUncNetworkPath(cleanPath)) {
      return { ok: false, error: "PATH_NOT_ALLOWED" };
    }
    const allowedRoots = [];
    try {
      const ud = app.getPath("userData");
      if (ud) allowedRoots.push(ud);
    } catch {}
    try {
      const td = os.tmpdir();
      if (td) allowedRoots.push(td);
    } catch {}
    try {
      const hd = os.homedir();
      if (hd) allowedRoots.push(hd);
    } catch {}
    for (const wr of collectKnownWorkspaceRoots()) allowedRoots.push(wr);
    if (!allowedRoots.some((root) => isPathInsideRoot(root, cleanPath))) {
      return { ok: false, error: "PATH_NOT_ALLOWED" };
    }
    const ext = path.extname(cleanPath).toLowerCase();
    const mimeType = LOCAL_IMAGE_MIMES[ext];
    if (!mimeType) {
      return { ok: false, error: "UNSUPPORTED_IMAGE_TYPE" };
    }
    if (!fs.existsSync(cleanPath)) {
      return { ok: false, error: "NOT_FOUND" };
    }
    let lst;
    try {
      lst = fs.lstatSync(cleanPath);
    } catch {
      return { ok: false, error: "NOT_FOUND" };
    }
    if (lst.isSymbolicLink()) {
      return { ok: false, error: "PATH_NOT_ALLOWED" };
    }
    const st = lst;
    if (!st.isFile() || st.size <= 0) {
      return { ok: false, error: "NOT_A_FILE" };
    }
    if (st.size > maxBytes) {
      return { ok: false, error: "FILE_TOO_LARGE", bytes: st.size };
    }
    const buf = fs.readFileSync(cleanPath);
    let width = 0;
    let height = 0;
    try {
      if (nativeImage && typeof nativeImage.createFromBuffer === "function") {
        const ni = nativeImage.createFromBuffer(buf);
        if (ni && typeof ni.getSize === "function" && !(typeof ni.isEmpty === "function" && ni.isEmpty())) {
          const sz = ni.getSize();
          if (sz) {
            width = Number(sz.width) || 0;
            height = Number(sz.height) || 0;
          }
        }
      }
    } catch {}
    return {
      ok: true,
      dataUrl: `data:${mimeType};base64,${buf.toString("base64")}`,
      mimeType,
      bytes: buf.length,
      fileName: path.basename(cleanPath),
      filePath: cleanPath,
      width,
      height,
    };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : "READ_LOCAL_IMAGE_FAILED" };
  }
}

const DEFAULT_LIVE_EDIT_INLINE = {
  enabled: true,
  sendKey: "enter", // "enter" | "ctrl+enter" | "button-only"
  urgentIntercept: false,
  showChatDock: true,
  dockPlacement: "inline", // "inline" | "above-left" | "above-right" | "compact-icon"
  dockOffsetY: 6,
  showImageEditBtn: true,
  showContextMeter: false,
  showInChat: true,
  showDeliveredBadge: true,
  showQueueStrip: false,
  chatBubbleStyle: "native",
  chatBubblePos: "after-user",
};

const DEFAULT_AGENT_PROFILE = {
  presetId: "default",
  presetLabel: "",
  enabled: false,
  applyToNewChats: false,
  subagents: "auto", // "off" | "auto" | "parallel"
  webSearch: "auto", // "off" | "auto" | "always"
  browser: "auto", // "off" | "auto" | "verify"
  planFirst: "auto", // "skip" | "auto" | "strict"
  autoVerify: false,
  deepMode: false,
  conciseness: "balanced", // "short" | "balanced" | "detailed"
  safetyMode: "normal", // "normal" | "cautious" | "readonly"
  pinnedSkills: [],
  disabledTools: [],
};

const DEFAULT_QUOTA_AUTOMATION = {
  notifyOnReset: true,
  notifyWhenClosed: false,
  notifySound: true,
  autoContinueEnabled: false,
  autoContinueScope: "all", // "all" | "selected" | "current"
  autoContinueChatKeys: [],
  autoContinueCurrentKey: "",
  autoContinuePrompt: "",
  autoContinueRetryFirst: true,
};
const VALID_AUTO_CONTINUE_SCOPES = new Set(["all", "selected", "current"]);

function sanitizeQuotaAutomation(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const scope = VALID_AUTO_CONTINUE_SCOPES.has(src.autoContinueScope) ? src.autoContinueScope : DEFAULT_QUOTA_AUTOMATION.autoContinueScope;
  const rawKeys = Array.isArray(src.autoContinueChatKeys) ? src.autoContinueChatKeys : [];
  const seen = new Set();
  const chatKeys = [];
  for (let i = 0; i < rawKeys.length && chatKeys.length < 40; i += 1) {
    const k = String(rawKeys[i] || "").trim().toLowerCase();
    if (!k || k === "__new__" || seen.has(k)) continue;
    seen.add(k);
    chatKeys.push(k);
  }
  const curKey = typeof src.autoContinueCurrentKey === "string" ? src.autoContinueCurrentKey.trim().toLowerCase().slice(0, 80) : "";
  return {
    notifyOnReset: src.notifyOnReset !== false,
    notifyWhenClosed: src.notifyWhenClosed === true,
    notifySound: src.notifySound !== false,
    autoContinueEnabled: Boolean(src.autoContinueEnabled),
    autoContinueScope: scope,
    autoContinueChatKeys: chatKeys,
    autoContinueCurrentKey: curKey === "__new__" ? "" : curKey,
    autoContinuePrompt: typeof src.autoContinuePrompt === "string" ? src.autoContinuePrompt.slice(0, 500) : "",
    autoContinueRetryFirst: src.autoContinueRetryFirst !== false,
  };
}

const VALID_LIMITS_LAYOUTS = new Set(["pill", "bars", "card", "inline-header"]);
const VALID_LIMITS_POSITIONS = new Set(["top-right", "top-center", "top-left", "bottom-right", "bottom-left", "inline-header", "floating"]);
const VALID_LIMITS_FAMILIES = new Set(["active", "both", "gemini", "claudeGpt"]);
const VALID_AGENT_SUBAGENTS = new Set(["off", "auto", "parallel"]);
const VALID_AGENT_WEB = new Set(["off", "auto", "always"]);
const VALID_AGENT_BROWSER = new Set(["off", "auto", "verify"]);
const VALID_AGENT_PLAN = new Set(["skip", "auto", "strict"]);
const VALID_AGENT_CONCISE = new Set(["short", "balanced", "detailed"]);
const VALID_AGENT_SAFETY = new Set(["normal", "cautious", "readonly"]);

function sanitizeLimitsWidget(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawW = Number(src.width);
  const width = Number.isFinite(rawW) && rawW >= 180 ? Math.round(clampNum(rawW, 180, 420, 0)) : 0;
  return {
    enabled: Boolean(src.enabled),
    onlyLimitsMode: Boolean(src.onlyLimitsMode),
    layout: VALID_LIMITS_LAYOUTS.has(src.layout) ? src.layout : DEFAULT_LIMITS_WIDGET.layout,
    position: VALID_LIMITS_POSITIONS.has(src.position) ? src.position : DEFAULT_LIMITS_WIDGET.position,
    floatX: typeof src.floatX === "number" && Number.isFinite(src.floatX) ? Math.round(src.floatX) : null,
    floatY: typeof src.floatY === "number" && Number.isFinite(src.floatY) ? Math.round(src.floatY) : null,
    pinned: src.pinned !== false,
    width,
    fontFamily: VALID_ANY_SLOT_FONTS.has(src.fontFamily) ? src.fontFamily : "inherit",
    fontFamilyCustom: sanitizeCustomFontName(src.fontFamilyCustom),
    fontSize: Math.round(clampNum(src.fontSize, 10, 22, DEFAULT_LIMITS_WIDGET.fontSize)),
    bgColor: sanitizeHexColor(src.bgColor, ""),
    bgOpacity: Math.round(clampNum(src.bgOpacity, 20, 100, DEFAULT_LIMITS_WIDGET.bgOpacity)),
    textColor: sanitizeHexColor(src.textColor, ""),
    borderColor: sanitizeHexColor(src.borderColor, ""),
    borderRadius: Math.round(clampNum(src.borderRadius, 0, 28, DEFAULT_LIMITS_WIDGET.borderRadius)),
    blur: Math.round(clampNum(src.blur, 0, 32, DEFAULT_LIMITS_WIDGET.blur)),
    scale: Math.round(clampNum(src.scale, 70, 160, DEFAULT_LIMITS_WIDGET.scale)),
    trafficLight: src.trafficLight !== false,
    barColor: sanitizeHexColor(src.barColor, ""),
    families: VALID_LIMITS_FAMILIES.has(src.families) ? src.families : DEFAULT_LIMITS_WIDGET.families,
    show5h: src.show5h !== false,
    showWeekly: src.showWeekly !== false,
    showFamilyIcon: src.showFamilyIcon !== false,
    showResetTimer: src.showResetTimer !== false,
    resetFormat: src.resetFormat === "full" || src.resetFormat === "compact" ? src.resetFormat : "short",
    resetPosition: src.resetPosition === "inline" || src.resetPosition === "below" ? src.resetPosition : "header",
    stylePreset: ["auto", "glass", "minimal", "solid", "island", "neon"].includes(src.stylePreset) ? src.stylePreset : "auto",
    pinnedResizeEnabled: src.pinnedResizeEnabled !== false,
    displayMode: src.displayMode === "used" ? "used" : "remaining",
  };
}

const SAFE_NAMED_KEYS_MAP = {
  space: "Space",
  spacebar: "Space",
  esc: "Escape",
  escape: "Escape",
  plus: "Plus",
  minus: "Minus",
  equal: "Equal",
  tab: "Tab",
  enter: "Enter",
  return: "Enter",
  backspace: "Backspace",
  delete: "Delete",
  del: "Delete",
  insert: "Insert",
  ins: "Insert",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  prior: "PageUp",
  pagedown: "PageDown",
  next: "PageDown",
  pause: "Pause",
  printscreen: "PrintScreen",
  scrolllock: "ScrollLock",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  bracketleft: "BracketLeft",
  bracketright: "BracketRight",
  semicolon: "Semicolon",
  quote: "Quote",
  comma: "Comma",
  period: "Period",
  slash: "Slash",
  backslash: "Backslash",
  backquote: "Backquote",
  numpadadd: "NumpadAdd",
  numpadsubtract: "NumpadSubtract",
  numpadmultiply: "NumpadMultiply",
  numpaddivide: "NumpadDivide",
  numpaddecimal: "NumpadDecimal",
  numpadenter: "NumpadEnter",
};
const SAFE_SINGLE_KEY_RE = /^[A-Za-z0-9\[\];',./\\`\-=]$/;

function normalizeKeybindingCombo(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return "";
  // Preserve literal "+" at the end (e.g. "Ctrl++" -> "Ctrl+Plus")
  const normalizedRaw = trimmed === "+" ? "Plus" : trimmed.replace(/\+\s*\+$/, "+Plus");
  const parts = normalizedRaw.split("+").map((p) => p.trim()).filter(Boolean);
  let ctrl = false;
  let alt = false;
  let shift = false;
  let mainKey = "";
  for (let i = 0; i < parts.length; i += 1) {
    const low = parts[i].toLowerCase();
    if (low === "ctrl" || low === "control" || low === "cmd" || low === "meta" || low === "cmdorctrl") ctrl = true;
    else if (low === "alt" || low === "option") alt = true;
    else if (low === "shift") shift = true;
    else if (Object.prototype.hasOwnProperty.call(SAFE_NAMED_KEYS_MAP, low)) mainKey = SAFE_NAMED_KEYS_MAP[low];
    else if (/^f(?:[1-9]|1\d|2[0-4])$/.test(low)) mainKey = "F" + low.slice(1);
    else if (/^numpad[0-9]$/.test(low)) mainKey = "Numpad" + low.slice(6);
    else if (parts[i].length === 1 && SAFE_SINGLE_KEY_RE.test(parts[i])) mainKey = parts[i].toUpperCase();
    else return "";
  }
  if (!mainKey) return "";
  const out = [];
  if (ctrl) out.push("Ctrl");
  if (alt) out.push("Alt");
  if (shift) out.push("Shift");
  out.push(mainKey.slice(0, 16));
  return out.join("+");
}

function sanitizeKeybindings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const key of Object.keys(DEFAULT_KEYBINDINGS)) {
    if (Object.prototype.hasOwnProperty.call(src, key)) {
      out[key] = normalizeKeybindingCombo(src[key]);
    } else {
      out[key] = DEFAULT_KEYBINDINGS[key];
    }
  }
  return out;
}

const VALID_DOCK_PLACEMENTS = new Set(["inline", "above-left", "above-right", "compact-icon"]);

function sanitizeLiveEditInline(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const sendKey =
    src.sendKey === "ctrl+enter" || src.sendKey === "button-only" ? src.sendKey : "enter";
  const dockPlacement = VALID_DOCK_PLACEMENTS.has(src.dockPlacement) ? src.dockPlacement : "inline";
  const dockOffsetY = Math.round(clampNum(src.dockOffsetY, 0, 32, DEFAULT_LIVE_EDIT_INLINE.dockOffsetY));
  const chatBubbleStyle = src.chatBubbleStyle === "accent" || src.chatBubbleStyle === "subtle" ? src.chatBubbleStyle : "native";
  const chatBubblePos = src.chatBubblePos === "after-agent" ? "after-agent" : "after-user";
  return {
    enabled: src.enabled !== false,
    sendKey,
    urgentIntercept: Boolean(src.urgentIntercept),
    showChatDock: src.showChatDock !== false,
    dockPlacement,
    dockOffsetY,
    showImageEditBtn: src.showImageEditBtn !== false,
    showContextMeter: Boolean(src.showContextMeter),
    showInChat: src.showInChat !== false,
    showDeliveredBadge: src.showDeliveredBadge !== false,
    showQueueStrip: Boolean(src.showQueueStrip),
    chatBubbleStyle,
    chatBubblePos,
  };
}

function sanitizeStringList(raw, maxItems, maxLen) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < raw.length && out.length < maxItems; i += 1) {
    const s = typeof raw[i] === "string" ? raw[i].trim().slice(0, maxLen) : "";
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

function sanitizeAgentProfile(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawSub = src.subagents === "always" ? "parallel" : src.subagents;
  const rawBrowser = src.browser && VALID_AGENT_BROWSER.has(src.browser)
    ? src.browser
    : (src.browserUi === "always" || src.browserUi === "on" ? "verify" : src.browserUi);
  const rawPlan = src.planFirst === true || src.planFirst === "on"
    ? "strict"
    : (src.planFirst === false || src.planFirst === "off" ? "skip" : src.planFirst);
  const rawSafety = src.readOnly === true ? "readonly" : src.safetyMode;
  const rawPresetId = typeof src.presetId === "string" && src.presetId.trim() ? src.presetId.trim().slice(0, 48) : "default";
  return {
    presetId: rawPresetId === "turbo" ? "all-tools" : rawPresetId,
    presetLabel: typeof src.presetLabel === "string" ? src.presetLabel.trim().slice(0, 64) : "",
    enabled: Boolean(src.enabled),
    applyToNewChats: Boolean(src.applyToNewChats),
    subagents: VALID_AGENT_SUBAGENTS.has(rawSub) ? rawSub : "auto",
    webSearch: VALID_AGENT_WEB.has(src.webSearch) ? src.webSearch : "auto",
    browser: VALID_AGENT_BROWSER.has(rawBrowser) ? rawBrowser : "auto",
    planFirst: VALID_AGENT_PLAN.has(rawPlan) ? rawPlan : "auto",
    autoVerify: Boolean(src.autoVerify),
    deepMode: Boolean(src.deepMode),
    conciseness: VALID_AGENT_CONCISE.has(src.conciseness) ? src.conciseness : "balanced",
    safetyMode: VALID_AGENT_SAFETY.has(rawSafety) ? rawSafety : "normal",
    pinnedSkills: sanitizeStringList(src.pinnedSkills, 20, 64),
    disabledTools: sanitizeStringList(src.disabledTools, 30, 80),
  };
}

function sanitizeCustomAgentPresets(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 20; i += 1) {
    const it = raw[i];
    if (!it || typeof it !== "object") continue;
    const name = typeof it.name === "string" ? it.name.trim().slice(0, 48) : "";
    if (!name) continue;
    out.push({
      id: typeof it.id === "string" && it.id ? it.id.slice(0, 48) : "ap-" + i,
      name,
      icon: typeof it.icon === "string" ? it.icon.trim().slice(0, 8) : "",
      profile: sanitizeAgentProfile(it.profile),
      personaText: typeof it.personaText === "string" ? truncateUtf8Bytes(it.personaText, MAX_PERSONA_BODY_BYTES) : "",
    });
  }
  return out;
}

function profileHasToolPolicy(prof) {
  if (!prof || !prof.enabled) return false;
  const effBrowser = (prof.browser && prof.browser !== "auto" ? prof.browser : prof.browserUi) || "auto";
  return (
    prof.readOnly === true ||
    prof.safetyMode === "readonly" ||
    prof.safetyMode === "cautious" ||
    prof.subagents === "off" ||
    prof.webSearch === "off" ||
    effBrowser === "off" ||
    (Array.isArray(prof.disabledTools) && prof.disabledTools.length > 0)
  );
}

function profileNeedsShellGate(prof) {
  if (!prof || typeof prof !== "object" || !prof.enabled) return false;
  return Boolean(
    prof.readOnly === true ||
    prof.safetyMode === "readonly" ||
    prof.safetyMode === "cautious" ||
    (Array.isArray(prof.disabledTools) && prof.disabledTools.some((t) => String(t || "").trim() === "run_command"))
  );
}

// Pure UI progress cosmetics (update_focus / update_steps) are never gated by PreToolUse.
const PRE_TOOL_USE_MATCHER = "search_web|read_url_content|web_search|read_file|view_file|view_file_outline|view_code_item|grep_search|find_by_name|list_dir|list_resources|read_resource|invoke_subagent|send_message|swarm|post_message|read_board|swarm_wait|browser_.*|call_mcp_tool|write_file|edit_file|delete_file|move_file|notebook_edit|send_command_input|command_status|replace_file_content|multi_replace_file_content|write_to_file|schedule|manage_task|run_workflow|ask_question|mcp_.*";
const PRE_TOOL_USE_WITH_SHELL_MATCHER = "search_web|read_url_content|web_search|read_file|view_file|view_file_outline|view_code_item|grep_search|find_by_name|list_dir|list_resources|read_resource|invoke_subagent|send_message|swarm|post_message|read_board|swarm_wait|browser_.*|call_mcp_tool|run_command|write_file|edit_file|delete_file|move_file|notebook_edit|send_command_input|command_status|replace_file_content|multi_replace_file_content|write_to_file|schedule|manage_task|run_workflow|ask_question|mcp_.*";
const SEARCH_FRESHNESS_MATCHER = "search_web|web_search";
const PRE_TOOL_USE_LIVE_EDIT_BLOCKING_TOKENS = ["swarm_wait", "invoke_subagent", "swarm", "run_workflow"];
const PRE_TOOL_USE_READONLY_TOKENS = [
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
const PRE_TOOL_USE_CAUTIOUS_TOKENS = ["run_command", "send_command_input", "delete_file", "move_file", "call_mcp_tool", "mcp_.*"];
const PRE_TOOL_USE_WEB_SEARCH_OFF_TOKENS = ["search_web", "read_url_content", "web_search"];
const PRE_TOOL_USE_BROWSER_OFF_TOKENS = ["invoke_subagent", "browser_.*", "call_mcp_tool", "mcp_.*"];
const PRE_TOOL_USE_SUBAGENTS_OFF_TOKENS = ["invoke_subagent", "swarm", "run_workflow", "call_mcp_tool", "mcp_rudex[-_]codex_.*"];
const PRE_TOOL_USE_MCP_POLICY_TOKENS = ["call_mcp_tool", "mcp_.*"];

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
    addAll(PRE_TOOL_USE_WITH_SHELL_MATCHER.split("|"));
  } else {
    if (gates.liveEditBlocking) addAll(PRE_TOOL_USE_LIVE_EDIT_BLOCKING_TOKENS);
    if (gates.readonly) addAll(PRE_TOOL_USE_READONLY_TOKENS);
    if (gates.cautious) addAll(PRE_TOOL_USE_CAUTIOUS_TOKENS);
    if (gates.webSearchOff) addAll(PRE_TOOL_USE_WEB_SEARCH_OFF_TOKENS);
    if (gates.browserOff) addAll(PRE_TOOL_USE_BROWSER_OFF_TOKENS);
    if (gates.subagentsOff) addAll(PRE_TOOL_USE_SUBAGENTS_OFF_TOKENS);
    if (gates.mcpPolicy) addAll(PRE_TOOL_USE_MCP_POLICY_TOKENS);
    if (gates.webSearchFreshness) addAll(SEARCH_FRESHNESS_MATCHER.split("|"));
  }
  if (Array.isArray(gates.disabledTools)) {
    for (let i = 0; i < gates.disabledTools.length; i += 1) {
      const raw = String(gates.disabledTools[i] || "").trim();
      if (!raw) continue;
      if (/^mcp:/i.test(raw)) {
        addAll(PRE_TOOL_USE_MCP_POLICY_TOKENS);
        continue;
      }
      if (raw === "browser") {
        addAll(PRE_TOOL_USE_BROWSER_OFF_TOKENS);
        continue;
      }
      const tok = sanitizeMatcherToolToken(raw);
      if (tok) add(tok);
    }
  }
  return tokens.join("|");
}

let cachedHasSystemNode = null;
function hasSystemNode() {
  if (cachedHasSystemNode !== null) return cachedHasSystemNode;
  try {
    if (process.platform === "win32") {
      cachedHasSystemNode = Boolean(resolveWinNodeExeForMcp());
      return cachedHasSystemNode;
    }
    if (process.platform === "linux") {
      // Match install.js: on Linux GUI (.desktop) launches PATH is minimal (/usr/bin:/bin), so nvm/fnm/volta/mise require hook-runner.sh.
      cachedHasSystemNode = fs.existsSync("/usr/bin/node") || fs.existsSync("/bin/node");
      return cachedHasSystemNode;
    }
    if (findExecutableInPathSync(["node"])) {
      cachedHasSystemNode = true;
      return cachedHasSystemNode;
    }
    const res = spawnSync("which", ["node"], { stdio: "ignore", timeout: 3000, windowsHide: true });
    cachedHasSystemNode = Boolean(res && res.status === 0);
  } catch {
    cachedHasSystemNode = false;
  }
  return cachedHasSystemNode;
}

function sanitizeMatcherToolToken(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length > 64) return "";
  if (/^[a-zA-Z0-9_-]+$/.test(s)) return s;
  if (/^[a-zA-Z0-9_-]+\.\*$/.test(s)) return s;
  return "";
}

function appendPreToolUseEventArg(cmd) {
  const s = String(cmd || "").trim();
  if (!s || s.includes("--event=PreToolUse")) return s;
  if (/^\s*node\s+-e\s/i.test(s)) return `${s} -- --event=PreToolUse`;
  return `${s} --event=PreToolUse`;
}

function escapeWinBatchValue(val) {
  return String(val || "").replace(/[\r\n"]/g, "").replace(/%/g, "%%");
}

function hasUrgentLiveEditGate(settingsArg, userDataDirArg) {
  try {
    const userDataDir = userDataDirArg || app.getPath("userData");
    const s = settingsArg || loadStudioSettings();
    if (s && s.liveEditInline && s.liveEditInline.urgentIntercept === true) return true;
    const leFlag = path.join(userDataDir, "studio_live_edits", "pending.flag");
    const leQueue = path.join(userDataDir, "studio_live_edits", "queue");
    if (fs.existsSync(leFlag) && fs.existsSync(leQueue)) {
      const files = fs.readdirSync(leQueue).filter((n) => n.endsWith(".json") && !n.includes(".tmp-"));
      for (let i = 0; i < files.length; i += 1) {
        try {
          const obj = JSON.parse(fs.readFileSync(path.join(leQueue, files[i]), "utf8"));
          if (obj && obj.urgent === true && (!obj.status || obj.status === "pending")) return true;
        } catch {}
      }
    }
  } catch {}
  return false;
}

function hasLiveEditInlineGate(settingsArg, userDataDirArg) {
  try {
    const userDataDir = userDataDirArg || app.getPath("userData");
    const s = settingsArg || loadStudioSettings();
    // Antigravity caches hooks.json at session start: keep PreToolUse armed whenever inline live edits are enabled
    // (or any pending live edit exists on disk). Idle calls exit on a single pending.flag existsSync check in rudex-hook.js.
    if (s && s.liveEditInline && s.liveEditInline.enabled !== false) return true;
    const leFlag = path.join(userDataDir, "studio_live_edits", "pending.flag");
    const leQueue = path.join(userDataDir, "studio_live_edits", "queue");
    if (fs.existsSync(leFlag) && fs.existsSync(leQueue)) {
      const files = fs.readdirSync(leQueue).filter((n) => n.endsWith(".json") && !n.includes(".tmp-"));
      if (files.length > 0) return true;
    }
  } catch {}
  return false;
}

function shouldEnablePreToolUseHook(settingsArg, userDataDirArg) {
  try {
    const userDataDir = userDataDirArg || app.getPath("userData");
    const policyFlag = path.join(userDataDir, "agy_studio_tool_policy.flag");
    if (fs.existsSync(policyFlag)) return true;
    if (hasUrgentLiveEditGate(settingsArg, userDataDir)) return true;
    if (hasLiveEditInlineGate(settingsArg, userDataDir)) return true;
  } catch {}
  return false;
}

function resolveAbsoluteHookCommandForDir(pluginDir, fallbackCmd) {
  const absHookJs = path.join(pluginDir, "skills", "rudex", "scripts", "rudex-hook.js");
  if (!fs.existsSync(absHookJs)) return fallbackCmd;
  const useHookRunner = process.platform === "darwin" || !hasSystemNode();
  if (process.platform === "win32") {
    const winRoot = String(pluginDir).replace(/\//g, "\\");
    const winScripts = path.join(pluginDir, "skills", "rudex", "scripts").replace(/\//g, "\\");
    const winHook = String(absHookJs).replace(/\//g, "\\");
    const hasCmdMeta = /[&|<>^"%!;,=()']/.test(winRoot);
    const hasSpace = /\s/.test(winRoot);
    if (useHookRunner) {
      const absCmd = path.join(pluginDir, "skills", "rudex", "scripts", "hook-runner.cmd");
      if (fs.existsSync(absCmd)) {
        if (!hasSpace && !hasCmdMeta) {
          return `call ${winScripts}\\hook-runner.cmd`;
        }
        if (!hasCmdMeta) {
          return `cd /d ${winRoot} && call skills\\rudex\\scripts\\hook-runner.cmd`;
        }
        return `call "${escapeWinBatchValue(winScripts)}\\hook-runner.cmd"`;
      }
    }
    if (!hasSpace && !hasCmdMeta) {
      return `node ${winHook}`;
    }
    if (!hasCmdMeta) {
      return `cd /d ${winRoot} && node skills\\rudex\\scripts\\rudex-hook.js`;
    }
    const hookB64 = Buffer.from(winHook, "utf8").toString("base64");
    return `node -e require(Buffer.from('${hookB64}','base64').toString())/*rudex-hook.js*/`;
  }
  if (useHookRunner) {
    const absSh = path.join(pluginDir, "skills", "rudex", "scripts", "hook-runner.sh");
    if (fs.existsSync(absSh)) {
      return `sh '${absSh.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`;
    }
  }
  return `node '${absHookJs.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`;
}

function isLegacyOrRelativeHookCmd(cmd, absHookJs) {
  if (typeof cmd !== "string") return false;
  const trimmed = cmd.trim();
  return (
    trimmed === "node ./skills/rudex/scripts/rudex-hook.js" ||
    trimmed === "node skills/rudex/scripts/rudex-hook.js" ||
    trimmed.includes("process.env.PLUGIN_ROOT") ||
    (absHookJs && trimmed === `node "${absHookJs}"`)
  );
}

function syncDynamicPreToolUseHook(active, customHooksPath, options) {
  if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return false;
  try {
    if (!customHooksPath && !isRudexPluginInstalled()) return false;
    const hooksPath = customHooksPath || path.join(getPluginsBaseDir(), "rudex", "hooks.json");
    if (!fs.existsSync(hooksPath)) return false;
    const parsed = JSON.parse(fs.readFileSync(hooksPath, "utf8"));
    if (!parsed || typeof parsed !== "object") return false;
    const group = parsed["rudex-studio"];
    if (!group || typeof group !== "object") return false;

    const pluginDir = path.dirname(hooksPath);
    const absHookJs = path.join(pluginDir, "skills", "rudex", "scripts", "rudex-hook.js");
    const hasBundledHookJs = fs.existsSync(absHookJs);
    let upgradedLegacyRelative = false;

    // Self-heal relative or double-quoted commands in deployed plugin hooks.json to a 100% quote-free
    // command safe under BOTH Go EscapeArg (`cmd /c`) and verbatim shells, while preserving custom commands in unit-test mocks.
    if (hasBundledHookJs) {
      const absCmd = resolveAbsoluteHookCommandForDir(pluginDir, "node skills/rudex/scripts/rudex-hook.js");
      const upgradeList = (list) => {
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i += 1) {
          const item = list[i];
          if (!item || typeof item !== "object") continue;
          if (isLegacyOrRelativeHookCmd(item.command, absHookJs) && item.command !== absCmd) {
            item.command = absCmd;
            upgradedLegacyRelative = true;
          }
          if (Array.isArray(item.hooks)) upgradeList(item.hooks);
        }
      };
      upgradeList(group.SessionStart);
      upgradeList(group.PreInvocation);
      upgradeList(group.Stop);
      upgradeList(group.PreToolUse);
    }

    let wantSearchFreshness = false;
    if (options && typeof options === "object" && typeof options.webSearchFreshness === "boolean") {
      wantSearchFreshness = options.webSearchFreshness;
    } else if (!customHooksPath) {
      try {
        const st = loadStudioSettings();
        if (st && st.optimization && st.optimization.webSearchFreshness === true) {
          wantSearchFreshness = true;
        }
      } catch {}
    }

    const wantPre = Boolean(active);
    const wantShellGate = Boolean(options && typeof options === "object" && options.includeRunCommand === true);
    const hasExplicitGates = Boolean(options && typeof options === "object" && options.gates && typeof options.gates === "object");
    let desiredMatcher = "";
    if (hasExplicitGates) {
      desiredMatcher = buildDynamicPreToolUseMatcher(
        Object.assign({}, options.gates, {
          webSearchFreshness: wantSearchFreshness,
          disabledTools: Array.isArray(options.gates.disabledTools)
            ? options.gates.disabledTools
            : (Array.isArray(options.disabledTools) ? options.disabledTools : []),
        })
      );
    } else {
      desiredMatcher = wantPre
        ? (wantShellGate ? PRE_TOOL_USE_WITH_SHELL_MATCHER : PRE_TOOL_USE_MATCHER)
        : (wantSearchFreshness ? SEARCH_FRESHNESS_MATCHER : "");
      if (wantPre && options && typeof options === "object" && Array.isArray(options.disabledTools) && options.disabledTools.length > 0) {
        const tokens = desiredMatcher.split("|");
        const tokenSet = new Set(tokens);
        for (let i = 0; i < options.disabledTools.length; i += 1) {
          const raw = String(options.disabledTools[i] || "").trim();
          if (!raw) continue;
          if (/^mcp:/i.test(raw)) {
            for (const mt of PRE_TOOL_USE_MCP_POLICY_TOKENS) {
              if (!tokenSet.has(mt)) {
                tokenSet.add(mt);
                tokens.push(mt);
              }
            }
            continue;
          }
          const tok = sanitizeMatcherToolToken(raw);
          if (!tok || (tok === "run_command" && !wantShellGate) || tokenSet.has(tok)) continue;
          tokenSet.add(tok);
          tokens.push(tok);
        }
        desiredMatcher = tokens.join("|");
      }
    }

    let desiredPreCmd = "";
    if (desiredMatcher) {
      const rawBaseCmd =
        (Array.isArray(group.SessionStart) && group.SessionStart[0] && typeof group.SessionStart[0].command === "string" && group.SessionStart[0].command) ||
        (Array.isArray(group.PreInvocation) && group.PreInvocation[0] && typeof group.PreInvocation[0].command === "string" && group.PreInvocation[0].command) ||
        "node skills/rudex/scripts/rudex-hook.js";
      const baseCmd = hasBundledHookJs && isLegacyOrRelativeHookCmd(rawBaseCmd, absHookJs)
        ? resolveAbsoluteHookCommandForDir(pluginDir, "node skills/rudex/scripts/rudex-hook.js")
        : (/^\s*call\s+"/i.test(rawBaseCmd) ? rawBaseCmd.trim() : rawBaseCmd.replace(/"/g, ""));
      desiredPreCmd = hasBundledHookJs ? appendPreToolUseEventArg(baseCmd) : baseCmd;
    }

    const curList = Array.isArray(group.PreToolUse) ? group.PreToolUse : [];
    const curMatcher = curList.length === 1 && curList[0] && typeof curList[0].matcher === "string"
      ? curList[0].matcher
      : (curList.length > 0 ? "__other__" : "");
    const curCmd = curList.length === 1 && curList[0] && Array.isArray(curList[0].hooks) && curList[0].hooks.length === 1 && curList[0].hooks[0] && typeof curList[0].hooks[0].command === "string"
      ? curList[0].hooks[0].command
      : "";
    if (curMatcher === desiredMatcher && (!desiredMatcher || curCmd === desiredPreCmd) && !upgradedLegacyRelative) return true;

    if (desiredMatcher) {
      group.PreToolUse = [
        {
          matcher: desiredMatcher,
          hooks: [
            {
              type: "command",
              command: desiredPreCmd,
              timeout: 5,
            },
          ],
        },
      ];
    } else {
      delete group.PreToolUse;
    }
    if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return false;
    if (!customHooksPath && !isRudexPluginInstalled()) return false;
    if (writeJsonAtomic(hooksPath, parsed, { noMkdir: true }) === false) return false;
    return true;
  } catch {
    return false;
  }
}

function syncAgentProfileFlags(settingsArg, chatsArg, storeArg) {
  if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return false;
  try {
    const userDataDir = app.getPath("userData");
    const agentFlag = path.join(userDataDir, "agy_studio_agent_profile.flag");
    const policyFlag = path.join(userDataDir, "agy_studio_tool_policy.flag");
    const smartCheckFlag = path.join(userDataDir, "agy_studio_smart_check.flag");
    const creativePaintFlag = path.join(userDataDir, "agy_studio_creative_paint.flag");
    const s = settingsArg || loadStudioSettings();
    const store = storeArg || loadStudioChatsStore();
    const chats = chatsArg || (store && store.chats) || {};
    const defProf = s && s.agentProfileDefault ? s.agentProfileDefault : null;
    const wantSmartCheck = Boolean(s && s.optimization && s.optimization.smartSelfCheck === true);
    const wantChromeProtect = Boolean(s && s.optimization && s.optimization.protectPersonalChrome === true);
    const wantCreativePaint = Boolean(s && s.optimization && s.optimization.creativePaintMode === true);
    let needAgent = Boolean(defProf && defProf.enabled && defProf.applyToNewChats);
    // allowHostShell:false is enforced natively inside rudex-pc.exe & rudex-pc-unix.js,
    // so the default setting alone must NOT arm agy_studio_tool_policy.flag or a global PreToolUse matcher.
    let pcDisabledByFile = false;
    let phoneDisabledByFile = false;
    let rawStForMcp = settingsArg || null;
    try {
      const pcCfgPath = path.join(userDataDir, "rudex_pc_config.json");
      if (fs.existsSync(pcCfgPath)) {
        const pcCfg = JSON.parse(fs.readFileSync(pcCfgPath, "utf8"));
        if (pcCfg && pcCfg.enabled === false) pcDisabledByFile = true;
      }
    } catch {}
    try {
      const phoneCfg = readPhoneControlConfigFromDisk();
      if (phoneCfg && phoneCfg.enabled === false) phoneDisabledByFile = true;
    } catch {}
    if (!rawStForMcp) {
      try {
        const stPath = getStudioSettingsPath();
        if (fs.existsSync(stPath)) rawStForMcp = JSON.parse(fs.readFileSync(stPath, "utf8"));
      } catch {}
    }
    const wantMcpPolicy = Boolean(
      pcDisabledByFile ||
      phoneDisabledByFile ||
      (rawStForMcp && rawStForMcp.pcControl && rawStForMcp.pcControl.enabled === false) ||
      (rawStForMcp && rawStForMcp.phoneControl && rawStForMcp.phoneControl.enabled === false) ||
      wantChromeProtect
    );
    let needPolicy = wantMcpPolicy;
    let needShellGate = false;
    let needReadonly = false;
    let needCautious = false;
    let needWebSearchOff = false;
    let needBrowserOff = false;
    let needSubagentsOff = false;
    const activeDisabledTools = new Set();
    const inspectProfileGates = (prof) => {
      if (!prof || !prof.enabled) return;
      if (profileHasToolPolicy(prof)) needPolicy = true;
      if (profileNeedsShellGate(prof)) needShellGate = true;
      if (prof.readOnly === true || prof.safetyMode === "readonly") needReadonly = true;
      else if (prof.safetyMode === "cautious") needCautious = true;
      if (prof.webSearch === "off") needWebSearchOff = true;
      const effBrowser = (prof.browser && prof.browser !== "auto" ? prof.browser : prof.browserUi) || "auto";
      if (effBrowser === "off") needBrowserOff = true;
      if (prof.subagents === "off") needSubagentsOff = true;
      if (Array.isArray(prof.disabledTools)) {
        for (let i = 0; i < prof.disabledTools.length; i += 1) {
          const raw = String(prof.disabledTools[i] || "").trim();
          if (!raw) continue;
          if (/^mcp:/i.test(raw)) {
            activeDisabledTools.add(raw);
            continue;
          }
          const tok = sanitizeMatcherToolToken(raw);
          if (tok) activeDisabledTools.add(tok);
        }
      }
    };
    if (defProf && defProf.applyToNewChats) inspectProfileGates(defProf);
    const pendingAp = store && store.pendingNewChatAgentProfile && store.pendingNewChatAgentProfile.profile
      ? store.pendingNewChatAgentProfile.profile
      : null;
    if (pendingAp && pendingAp.enabled) {
      needAgent = true;
      inspectProfileGates(pendingAp);
    }
    if (chats && typeof chats === "object") {
      const nowMs = Date.now();
      const activeKey = typeof (store && store.lastActiveChatKey) === "string"
        ? normalizeChatKey(store.lastActiveChatKey)
        : "";
      for (const k of Object.keys(chats)) {
        const c = chats[k];
        const ap = c && c.agentProfile ? c.agentProfile : null;
        if (ap && ap.enabled) {
          const updated = Number(c.updatedAt) || 0;
          const isCurrentActive = Boolean(activeKey && normalizeChatKey(k) === activeKey);
          if (isCurrentActive || !updated || nowMs - updated < 8 * 60 * 60 * 1000) {
            needAgent = true;
            inspectProfileGates(ap);
          }
        }
      }
    }
    // Keep agentFlag alive if any chat anchor is still marked enabled:true on disk so mid-chat OFF reset can fire once
    if (!needAgent) {
      try {
        const anchorsPath = path.join(userDataDir, "studio_agent_anchors.json");
        if (fs.existsSync(anchorsPath)) {
          const aObj = JSON.parse(fs.readFileSync(anchorsPath, "utf8"));
          const aMap = aObj && aObj.anchors && typeof aObj.anchors === "object" ? aObj.anchors : {};
          const nowA = Date.now();
          for (const ak of Object.keys(aMap)) {
            if (aMap[ak] && aMap[ak].enabled === true && nowA - (Number(aMap[ak].updatedAt) || 0) < 8 * 60 * 60 * 1000) {
              needAgent = true;
              break;
            }
          }
        }
      } catch {}
    }
    if (needAgent) writeFileAtomic(agentFlag, "1\n");
    else if (fs.existsSync(agentFlag)) try { fs.unlinkSync(agentFlag); } catch {}
    const policyFlagContent = needReadonly ? "1\nreadonly\n" : (needCautious ? "1\ncautious\n" : "1\n");
    if (needPolicy) writeFileAtomic(policyFlag, policyFlagContent);
    else if (fs.existsSync(policyFlag)) try { fs.unlinkSync(policyFlag); } catch {}
    if (wantSmartCheck) writeFileAtomic(smartCheckFlag, "1\n");
    else if (fs.existsSync(smartCheckFlag)) try { fs.unlinkSync(smartCheckFlag); } catch {}
    if (wantCreativePaint) writeFileAtomic(creativePaintFlag, "1\n");
    else if (fs.existsSync(creativePaintFlag)) try { fs.unlinkSync(creativePaintFlag); } catch {}
    const wantUrgentGate = hasUrgentLiveEditGate(s, userDataDir);
    const wantLiveEditBlocking = !wantUrgentGate && hasLiveEditInlineGate(s, userDataDir);
    const wantFreshSearch = Boolean(s && s.optimization && s.optimization.webSearchFreshness === true);
    const disabledList = Array.from(activeDisabledTools);
    syncDynamicPreToolUseHook(Boolean(needPolicy || wantUrgentGate || wantLiveEditBlocking), null, {
      webSearchFreshness: wantFreshSearch,
      includeRunCommand: needShellGate || wantUrgentGate,
      disabledTools: disabledList,
      gates: {
        urgentLiveEdit: wantUrgentGate,
        liveEditBlocking: wantLiveEditBlocking,
        readonly: needReadonly,
        cautious: needCautious,
        webSearchOff: needWebSearchOff,
        browserOff: needBrowserOff,
        subagentsOff: needSubagentsOff,
        mcpPolicy: wantMcpPolicy,
        webSearchFreshness: wantFreshSearch,
        disabledTools: disabledList,
      },
    });
  } catch {}
}

let cachedWorkshopMod = null;
function loadWorkshopMod() {
  if (cachedWorkshopMod) return cachedWorkshopMod;
  const candidates = [
    path.join(__dirname, "i18nData", "agy-workshop.js"),
    path.join(__dirname, "agy-workshop.js"),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        cachedWorkshopMod = require(p);
        return cachedWorkshopMod;
      }
    } catch {}
  }
  return null;
}

function sanitizeLocalTranslatorUrl(raw) {
  if (typeof raw !== "string") return "";
  const s = raw.trim();
  if (!s || s.length > 300) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (u.username || u.password) return "";
    const host = String(u.hostname || "").toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "[::1]") return "";
    return u.toString();
  } catch {
    return "";
  }
}

function sanitizeSettingsPresets(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (let i = 0; i < raw.length && out.length < 30; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const name = typeof item.name === "string" ? item.name.trim().slice(0, 60) : "";
    if (!name) continue;
    const idRaw = typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 64) : `sp-${i + 1}`;
    const id = seen.has(idRaw) ? `${idRaw}-${i}` : idRaw;
    seen.add(id);
    const snap = item.snapshot && typeof item.snapshot === "object" ? item.snapshot : {};
    const prev = item.preview && typeof item.preview === "object" ? item.preview : {};
    const rawDock = snap.dockPosition;
    const dockAlias = rawDock === "top" ? "top-right" : rawDock === "middle" ? "middle-right" : rawDock === "bottom" ? "bottom-right" : rawDock;
    const validDock = dockAlias === "bottom-right" || dockAlias === "top-right" || dockAlias === "top-center" || dockAlias === "top-left" || dockAlias === "middle-right" || dockAlias === "bottom-left" || dockAlias === "inline-header" || dockAlias === "hidden" ? dockAlias : "inline-header";
    const rawMini = snap.miniFields && typeof snap.miniFields === "object" ? snap.miniFields : {};
    out.push({
      id,
      name,
      createdAt: toNonNegInt(item.createdAt) || Date.now(),
      updatedAt: toNonNegInt(item.updatedAt) || Date.now(),
      preview: {
        bg: sanitizeHexColor(prev.bg, "#16171b"),
        accent: sanitizeHexColor(prev.accent, "#3b82f6"),
        presetId: typeof prev.presetId === "string" ? prev.presetId.slice(0, 40) : "native",
        uiStyle: typeof prev.uiStyle === "string" ? prev.uiStyle.slice(0, 32) : "antigravity",
        hasWallpaper: Boolean(prev.hasWallpaper),
        limitsOn: Boolean(prev.limitsOn),
        widgetTheme: typeof prev.widgetTheme === "string" ? prev.widgetTheme.slice(0, 24) : "glass",
      },
      snapshot: {
        locale: snap.locale === "en" ? "en" : (snap.locale === "ru" ? "ru" : ""),
        appearance: sanitizeAppearance(snap.appearance),
        greeting: sanitizeGreeting(snap.greeting),
        studioUi: sanitizeStudioUi(snap.studioUi),
        limitsWidget: sanitizeLimitsWidget(snap.limitsWidget),
        viewMode: snap.viewMode === "medium" ? "medium" : "mini",
        layoutMode: snap.layoutMode === "floating" ? "floating" : "docked",
        dockPosition: validDock,
        floatX: typeof snap.floatX === "number" && Number.isFinite(snap.floatX) ? Math.round(snap.floatX) : null,
        floatY: typeof snap.floatY === "number" && Number.isFinite(snap.floatY) ? Math.round(snap.floatY) : null,
        pinned: snap.pinned !== false,
        miniFields: {
          status: rawMini.status !== false,
          lang: rawMini.lang !== false,
          tps: rawMini.tps !== false,
          respTokens: Boolean(rawMini.respTokens),
          chatTokens: Boolean(rawMini.chatTokens),
          model: Boolean(rawMini.model),
          quota: Boolean(rawMini.quota),
          quotaIcon: rawMini.quotaIcon !== false,
          exportBtn: Boolean(rawMini.exportBtn),
          sparkline: rawMini.sparkline !== false,
          persona: rawMini.persona !== false,
          otherWins: rawMini.otherWins !== false,
          medStats: rawMini.medStats !== false,
          medQuota: rawMini.medQuota !== false,
          medModel: rawMini.medModel !== false,
        },
        thinkingInRussian: snap.thinkingInRussian === true,
        workLogInRussian: snap.workLogInRussian === true,
        thinkingTranslatorUrl: sanitizeLocalTranslatorUrl(snap.thinkingTranslatorUrl),
        personaStrictMode: snap.personaStrictMode !== false,
        composerDraftsEnabled: snap.composerDraftsEnabled !== false,
        inputHistoryEnabled: snap.inputHistoryEnabled !== false,
        liveEditInline: sanitizeLiveEditInline(snap.liveEditInline),
        optimization: sanitizeOptimization(snap.optimization),
        quotaAutomation: sanitizeQuotaAutomation(snap.quotaAutomation),
        keybindings: sanitizeKeybindings(snap.keybindings),
        ...(snap.pcControl !== undefined ? { pcControl: sanitizePcControl(snap.pcControl) } : {}),
        ...(snap.phoneControl !== undefined ? { phoneControl: sanitizePhoneControl(snap.phoneControl) } : {}),
        ...(snap.videoEdit !== undefined ? { videoEdit: sanitizeVideoEdit(snap.videoEdit) } : {}),
        customLabels: sanitizeCustomLabels(snap.customLabels),
      },
    });
  }
  return out;
}

function sanitizeStudioSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawDock = src.dockPosition;
  const dockAlias = rawDock === "top" ? "top-right" : rawDock === "middle" ? "middle-right" : rawDock === "bottom" ? "bottom-right" : rawDock;
  const validDock = dockAlias === "bottom-right" || dockAlias === "top-right" || dockAlias === "top-center" || dockAlias === "top-left" || dockAlias === "middle-right" || dockAlias === "bottom-left" || dockAlias === "inline-header" || dockAlias === "hidden" ? dockAlias : "inline-header";
  const rawView = src.viewMode === "large" ? "medium" : src.viewMode;
  const viewMode = rawView === "mini" || rawView === "medium" ? rawView : "mini";
  const layoutMode = src.layoutMode === "docked" || src.layoutMode === "floating" ? src.layoutMode : "docked";
  const floatX = typeof src.floatX === "number" && Number.isFinite(src.floatX) ? Math.round(src.floatX) : null;
  const floatY = typeof src.floatY === "number" && Number.isFinite(src.floatY) ? Math.round(src.floatY) : null;
  const rawMini = src.miniFields && typeof src.miniFields === "object" ? src.miniFields : {};
  const miniFields = {
    status: rawMini.status !== false,
    lang: rawMini.lang !== false,
    tps: rawMini.tps !== false,
    respTokens: Boolean(rawMini.respTokens),
    chatTokens: Boolean(rawMini.chatTokens),
    model: Boolean(rawMini.model),
    quota: Boolean(rawMini.quota),
    quotaIcon: rawMini.quotaIcon !== false,
    exportBtn: Boolean(rawMini.exportBtn),
    sparkline: rawMini.sparkline !== false,
    persona: rawMini.persona !== false,
    otherWins: rawMini.otherWins !== false,
    medStats: rawMini.medStats !== false,
    medQuota: rawMini.medQuota !== false,
    medModel: rawMini.medModel !== false,
  };
  const presets = Array.isArray(src.customPresets)
    ? src.customPresets
        .map((item, idx) => {
          if (!item || typeof item !== "object") return null;
          const rawTitle = typeof item.title === "string" ? item.title : (typeof item.name === "string" ? item.name : "");
          const rawBody = typeof item.body === "string" ? item.body : (typeof item.text === "string" ? item.text : "");
          const title = rawTitle.trim().slice(0, 60);
          const body = truncateUtf8Bytes(rawBody, MAX_PERSONA_BODY_BYTES);
          if (!title || !body.trim()) return null;
          return {
            id: typeof item.id === "string" && item.id ? item.id.slice(0, 64) : "custom-" + idx,
            title,
            body,
          };
        })
        .filter(Boolean)
        .slice(0, 20)
    : [];
  return {
    panelEnabled: src.panelEnabled !== false,
    pinned: src.pinned !== false,
    viewMode,
    layoutMode,
    dockPosition: validDock,
    floatX,
    floatY,
    miniFields,
    showMiniTps: miniFields.tps,
    trackHistory: src.trackHistory !== false,
    personaEnabled: Boolean(src.personaEnabled),
    personaActivePreset: typeof src.personaActivePreset === "string" && src.personaActivePreset ? src.personaActivePreset : "custom",
    personaText: typeof src.personaText === "string" ? truncateUtf8Bytes(src.personaText, MAX_PERSONA_BODY_BYTES) : "",
    personaStrictMode: src.personaStrictMode !== false,
    thinkingInRussian: src.thinkingInRussian === true,
    workLogInRussian: src.workLogInRussian === true,
    thinkingTranslatorUrl: sanitizeLocalTranslatorUrl(src.thinkingTranslatorUrl),
    composerDraftsEnabled: src.composerDraftsEnabled !== false,
    inputHistoryEnabled: src.inputHistoryEnabled !== false,
    autoCheckUpdates: src.autoCheckUpdates !== false,
    autoInstallUpdates: src.autoCheckUpdates !== false && src.autoInstallUpdates === true,
    quickStartDismissed: src.quickStartDismissed === true,
    customPresets: presets,
    appearance: sanitizeAppearance(src.appearance),
    appearanceProfiles: sanitizeAppearanceProfiles(src.appearanceProfiles),
    settingsPresets: sanitizeSettingsPresets(src.settingsPresets),
    activeSettingsPresetId: typeof src.activeSettingsPresetId === "string" ? src.activeSettingsPresetId.trim().slice(0, 64) : "",
    greeting: sanitizeGreeting(src.greeting),
    studioUi: sanitizeStudioUi(src.studioUi),
    customLabels: sanitizeCustomLabels(src.customLabels),
    limitsWidget: sanitizeLimitsWidget(src.limitsWidget),
    keybindings: sanitizeKeybindings(src.keybindings),
    zenMode: Boolean(src.zenMode),
    liveEditInline: sanitizeLiveEditInline(src.liveEditInline),
    agentProfileDefault: sanitizeAgentProfile(src.agentProfileDefault),
    customAgentPresets: sanitizeCustomAgentPresets(src.customAgentPresets),
    quotaAutomation: sanitizeQuotaAutomation(src.quotaAutomation),
    optimization: sanitizeOptimization(src.optimization),
    pcControl: sanitizePcControl(src.pcControl),
    phoneControl: sanitizePhoneControl(src.phoneControl),
    codexLink: src.codexLink === true,
    videoEdit: sanitizeVideoEdit(src.videoEdit),
    sshFleet: sanitizeSshFleet(src.sshFleet),
  };
}

function loadStudioSettings() {
  try {
    const p = getStudioSettingsPath();
    if (fs.existsSync(p)) {
      let mtime = -1;
      try { mtime = fs.statSync(p).mtimeMs || 0; } catch {}
      if (studioSettingsCache && mtime >= 0 && mtime === studioSettingsMtimeMs) {
        return studioSettingsCache;
      }
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      let seedObj = parsed;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.phoneControl === undefined) {
        const diskPhone = readPhoneControlConfigFromDisk();
        if (diskPhone) seedObj = Object.assign({}, parsed, { phoneControl: diskPhone });
      }
      studioSettingsCache = sanitizeStudioSettings(seedObj);
      studioSettingsMtimeMs = mtime;
      return studioSettingsCache;
    }
  } catch {
    if (studioSettingsCache) return studioSettingsCache;
  }
  const diskPhone = readPhoneControlConfigFromDisk();
  studioSettingsCache = sanitizeStudioSettings(diskPhone ? { phoneControl: diskPhone } : {});
  studioSettingsMtimeMs = -1;
  return studioSettingsCache;
}

function saveStudioSettings(patch) {
  const current = loadStudioSettings();
  const pObj = patch && typeof patch === "object" ? Object.assign({}, patch) : {};
  if (pObj.miniFields && typeof pObj.miniFields === "object") {
    pObj.miniFields = Object.assign({}, current.miniFields, pObj.miniFields);
  }
  if (pObj.greeting && typeof pObj.greeting === "object") {
    pObj.greeting = Object.assign({}, current.greeting || DEFAULT_GREETING, pObj.greeting);
  }
  if (pObj.studioUi && typeof pObj.studioUi === "object") {
    pObj.studioUi = Object.assign({}, current.studioUi || DEFAULT_STUDIO_UI, pObj.studioUi);
  }
  if (pObj.limitsWidget && typeof pObj.limitsWidget === "object") {
    pObj.limitsWidget = Object.assign({}, current.limitsWidget || DEFAULT_LIMITS_WIDGET, pObj.limitsWidget);
  }
  if (pObj.quotaAutomation && typeof pObj.quotaAutomation === "object") {
    pObj.quotaAutomation = Object.assign({}, current.quotaAutomation || DEFAULT_QUOTA_AUTOMATION, pObj.quotaAutomation);
  }
  if (pObj.optimization && typeof pObj.optimization === "object") {
    pObj.optimization = Object.assign({}, current.optimization || DEFAULT_OPTIMIZATION, pObj.optimization);
  }
  if (pObj.pcControl && typeof pObj.pcControl === "object") {
    pObj.pcControl = Object.assign({}, current.pcControl || DEFAULT_PC_CONTROL, pObj.pcControl);
  }
  if (pObj.phoneControl && typeof pObj.phoneControl === "object") {
    pObj.phoneControl = Object.assign({}, current.phoneControl || DEFAULT_PHONE_CONTROL, pObj.phoneControl);
  }
  if (pObj.videoEdit && typeof pObj.videoEdit === "object") {
    pObj.videoEdit = Object.assign({}, current.videoEdit || DEFAULT_VIDEO_EDIT, pObj.videoEdit);
  }
  if (pObj.sshFleet && typeof pObj.sshFleet === "object") {
    pObj.sshFleet = Object.assign({}, current.sshFleet || DEFAULT_SSH_FLEET, pObj.sshFleet);
  }
  if (pObj.keybindings && typeof pObj.keybindings === "object") {
    pObj.keybindings = Object.assign({}, current.keybindings || DEFAULT_KEYBINDINGS, pObj.keybindings);
  }
  if (pObj.liveEditInline && typeof pObj.liveEditInline === "object") {
    pObj.liveEditInline = Object.assign({}, current.liveEditInline || DEFAULT_LIVE_EDIT_INLINE, pObj.liveEditInline);
  }
  if (pObj.agentProfileDefault && typeof pObj.agentProfileDefault === "object") {
    pObj.agentProfileDefault = Object.assign({}, current.agentProfileDefault || DEFAULT_AGENT_PROFILE, pObj.agentProfileDefault);
  }
  if (pObj.appearance && typeof pObj.appearance === "object") {
    const curApp = current.appearance || DEFAULT_APPEARANCE;
    const patchUi = pObj.appearance.uiStyle;
    let mergedUiStyle = curApp.uiStyle || DEFAULT_APPEARANCE.uiStyle;
    if (patchUi && typeof patchUi === "object") {
      const switchingWholePreset =
        VALID_UI_STYLE_PARTS.has(patchUi.preset) &&
        !Object.prototype.hasOwnProperty.call(patchUi, "composer") &&
        !Object.prototype.hasOwnProperty.call(patchUi, "chat") &&
        !Object.prototype.hasOwnProperty.call(patchUi, "modelSelector");
      mergedUiStyle = switchingWholePreset
        ? Object.assign({}, curApp.uiStyle || DEFAULT_APPEARANCE.uiStyle, patchUi, {
            composer: patchUi.preset,
            chat: patchUi.preset,
            modelSelector: patchUi.preset,
          })
        : Object.assign({}, curApp.uiStyle || DEFAULT_APPEARANCE.uiStyle, patchUi);
    }
    const rawPatchApp = pObj.appearance;
    const hasPatchComposerEffect = VALID_COMPOSER_EFFECTS.has(rawPatchApp.composerEffect);
    const hasPatchSeasonalSnow = typeof rawPatchApp.seasonalSnow === "boolean";
    const resolvedComposerEffect = hasPatchComposerEffect
      ? rawPatchApp.composerEffect
      : (hasPatchSeasonalSnow
          ? (rawPatchApp.seasonalSnow ? "snow" : (curApp.composerEffect === "autumn" ? "autumn" : "none"))
          : (VALID_COMPOSER_EFFECTS.has(curApp.composerEffect) ? curApp.composerEffect : (curApp.seasonalSnow === false ? "none" : "snow")));
    const mergeSeasonalPatch = (curObj, rawSub, defObj) => {
      const base = curObj && typeof curObj === "object" ? curObj : defObj;
      const sub = rawSub && typeof rawSub === "object" && !Array.isArray(rawSub) ? rawSub : {};
      const out = Object.assign({}, base, sub);
      const hasPile = Object.prototype.hasOwnProperty.call(sub, "pile");
      const hasPm = Object.prototype.hasOwnProperty.call(sub, "pileMode");
      if (hasPm && !hasPile) {
        const pm = typeof sub.pileMode === "string" ? sub.pileMode.trim().toLowerCase() : "";
        if (VALID_PILE_MODES.has(pm)) {
          out.pileMode = pm;
          out.pile = pm !== "none";
        }
      } else if (hasPile && !hasPm) {
        out.pileMode = sub.pile === false
          ? "none"
          : (base.pileMode && base.pileMode !== "none" && VALID_PILE_MODES.has(base.pileMode) ? base.pileMode : defObj.pileMode);
      }
      return out;
    };
    pObj.appearance = Object.assign({}, curApp, rawPatchApp, {
      composerEffect: resolvedComposerEffect,
      seasonalSnow: resolvedComposerEffect === "snow",
      autumnLeaves: mergeSeasonalPatch(curApp.autumnLeaves, rawPatchApp.autumnLeaves, DEFAULT_AUTUMN_LEAVES),
      snowConfig: mergeSeasonalPatch(curApp.snowConfig, rawPatchApp.snowConfig, DEFAULT_SNOW_CONFIG),
      hiddenElements: Object.assign({}, curApp.hiddenElements || DEFAULT_HIDDEN_ELEMENTS, rawPatchApp.hiddenElements || {}),
      contextWindow: Object.assign({}, curApp.contextWindow || DEFAULT_CONTEXT_WINDOW, rawPatchApp.contextWindow || {}),
      corners: Object.assign({}, curApp.corners || DEFAULT_APPEARANCE.corners, rawPatchApp.corners || {}),
      wallpaper: Object.assign({}, curApp.wallpaper, rawPatchApp.wallpaper || {}),
      typography: Object.assign({}, curApp.typography, rawPatchApp.typography || {}),
      uiStyle: mergedUiStyle,
    });
  }
  const next = sanitizeStudioSettings(Object.assign({}, current, pObj));
  try {
    const sp = getStudioSettingsPath();
    writeJsonAtomic(sp, next);
    studioSettingsCache = next;
    try { studioSettingsMtimeMs = fs.statSync(sp).mtimeMs || Date.now(); } catch { studioSettingsMtimeMs = Date.now(); }
  } catch (err) {
    // Only durable settings may drive broadcasts, runtime flags or media cleanup.
    studioSettingsCache = current;
    studioSettingsMtimeMs = -1;
    console.warn("[Rudex] Failed to persist studio settings:", err && err.message ? err.message : err);
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(pObj, "thinkingTranslatorUrl")) {
    thinkingTranslatorInstance = null;
  }
  if (pObj.optimization) {
    syncPerfAgentFlag(next);
    const effVoiceMode = next.optimization && next.optimization.voiceEnabled === false
      ? "native"
      : (next.optimization && next.optimization.voiceInputMode);
    try { syncHostVoiceFlagOverride(effVoiceMode); } catch {}
  }
  if (pObj.pcControl) {
    syncPcControlRuntime(next);
  }
  if (pObj.phoneControl) {
    syncPhoneControlRuntime(next);
  }
  if (Object.prototype.hasOwnProperty.call(pObj, "codexLink")) {
    try {
      const root = path.join(getPluginsBaseDir(), "rudex");
      syncPluginMcpConfigFile(root, next.pcControl, next.sshFleet, next.phoneControl, next.codexLink);
    } catch { /* The status call reports a mismatched registration. */ }
  }
  if (pObj.videoEdit) {
    syncVideoEditRuntime(next);
  }
  if (pObj.sshFleet) {
    syncSshFleetRuntime(next);
  }
  if (pObj.agentProfileDefault || pObj.liveEditInline || pObj.optimization || pObj.pcControl || pObj.phoneControl) {
    syncAgentProfileFlags(next, loadStudioChats());
  }
  if (pObj.studioUi && Object.prototype.hasOwnProperty.call(pObj.studioUi, "appScale")) {
    applyAppScaleToWindows(next.studioUi.appScale);
  }
  if (pObj.appearance) {
    applyThemeCurtainToWindows(next.appearance);
  }
  if (pObj.appearance || pObj.appearanceProfiles || pObj.settingsPresets) {
    schedulePruneOrphanedMedia(next);
  }
  if (!next.autoInstallUpdates) stopIdleUpdate();
  else if (!current.autoInstallUpdates) {
    if (updateStatusState.status === "available" && updateStatusState.remote) {
      scheduleIdleUpdate(updateStatusState.remote);
    }
    runUpdateCheck({ force: false });
  }
  if (pObj.autoCheckUpdates === true && current.autoCheckUpdates === false) {
    if (Date.now() - (updateStatusState.lastCheckedAt || 0) > 30 * 60 * 1000) {
      try { runUpdateCheck({ force: false }); } catch {}
    }
  }
  return next;
}

let _pruneMediaTimer = null;
function schedulePruneOrphanedMedia(settings) {
  if (_pruneMediaTimer) {
    clearTimeout(_pruneMediaTimer);
    _pruneMediaTimer = null;
  }
  const runNow = () => {
    _pruneMediaTimer = null;
    try {
      const mediaDir = getStudioMediaDir();
      if (!fs.existsSync(mediaDir)) return;
      const activeFiles = new Set();
      const s = settings || loadStudioSettings();
      if (s.appearance && s.appearance.wallpaper && s.appearance.wallpaper.mediaFile) {
        activeFiles.add(s.appearance.wallpaper.mediaFile);
      }
      const profs = Array.isArray(s.appearanceProfiles) ? s.appearanceProfiles : [];
      for (let i = 0; i < profs.length; i += 1) {
        const mf = profs[i] && profs[i].appearance && profs[i].appearance.wallpaper && profs[i].appearance.wallpaper.mediaFile;
        if (mf) activeFiles.add(mf);
      }
      const sPresets = Array.isArray(s.settingsPresets) ? s.settingsPresets : [];
      for (let i = 0; i < sPresets.length; i += 1) {
        const mf = sPresets[i] && sPresets[i].snapshot && sPresets[i].snapshot.appearance && sPresets[i].snapshot.appearance.wallpaper && sPresets[i].snapshot.appearance.wallpaper.mediaFile;
        if (mf) activeFiles.add(mf);
      }
      const now = Date.now();
      // Preserve up to 20 newest unreferenced wallpapers so the Recent Wallpapers gallery isn't wiped on settings save
      const unreferenced = [];
      for (const ent of fs.readdirSync(mediaDir, { withFileTypes: true })) {
        if (!ent.isFile() || activeFiles.has(ent.name)) continue;
        const full = path.join(mediaDir, ent.name);
        try {
          const st = fs.statSync(full);
          unreferenced.push({ full, mtimeMs: st.mtimeMs || 0 });
        } catch {}
      }
      unreferenced.sort((a, b) => b.mtimeMs - a.mtimeMs);
      const MAX_RECENT_GALLERY = 20;
      for (let i = MAX_RECENT_GALLERY; i < unreferenced.length; i += 1) {
        if (now - unreferenced[i].mtimeMs > 120000) {
          try { fs.unlinkSync(unreferenced[i].full); } catch {}
        }
      }
    } catch {}
  };
  _pruneMediaTimer = setTimeout(runNow, 1500);
  if (_pruneMediaTimer && typeof _pruneMediaTimer.unref === "function") {
    _pruneMediaTimer.unref();
  }
}

function getStudioChatsPath() {
  return path.join(app.getPath("userData"), "agy_studio_chats.json");
}

function getPersonaActiveFlagPath() {
  return path.join(app.getPath("userData"), "agy_studio_persona_active.flag");
}

function getPersonaAnchorsPath() {
  return path.join(app.getPath("userData"), "studio_persona_anchors.json");
}

const FORBIDDEN_CHAT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
let knownProjectUuidsCache = { dir: "", at: 0, set: new Set() };

function isKnownProjectUuid(rawUuid) {
  if (typeof rawUuid !== "string" || !UUID_EXACT_RE.test(rawUuid)) return false;
  const low = rawUuid.toLowerCase();
  try {
    const projDir = path.join(getAgyConfigDir(), "projects");
    const now = Date.now();
    if (knownProjectUuidsCache.dir !== projDir || now - knownProjectUuidsCache.at > 3000) {
      const nextSet = new Set();
      if (fs.existsSync(projDir)) {
        const ents = fs.readdirSync(projDir);
        for (let i = 0; i < ents.length; i += 1) {
          const fn = ents[i];
          if (!fn.endsWith(".json")) continue;
          const base = fn.slice(0, -5).toLowerCase();
          if (UUID_EXACT_RE.test(base)) nextSet.add(base);
        }
      }
      knownProjectUuidsCache = { dir: projDir, at: now, set: nextSet };
    }
    return knownProjectUuidsCache.set.has(low);
  } catch {
    return false;
  }
}

function normalizeChatKey(raw) {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s || s === "__new__" || FORBIDDEN_CHAT_KEYS.has(s)) return "__new__";
  const clipped = s.slice(0, 160);
  if (FORBIDDEN_CHAT_KEYS.has(clipped)) return "__new__";
  if (UUID_EXACT_RE.test(clipped)) {
    const low = clipped.toLowerCase();
    if (isKnownProjectUuid(low)) return "__new__";
    return low;
  }
  return clipped;
}

function defaultChatTelemetry() {
  return {
    lastAvgTps: 0,
    peakTps: 0,
    lastDurSec: 0,
    lastThinkingSec: 0,
    respTokens: 0,
    chatTokens: 0,
    exactRespTokens: 0,
    exactContextTokens: 0,
    exactCacheTokens: 0,
    modelName: "",
    samples: [],
    history: [],
  };
}

function defaultFamilyQuota() {
  return {
    turns: 0,
    weightedTokens: 0,
    estFiveHourPct: 0,
    estWeeklyPct: 0,
    observedFiveHourPct: 0,
    observedWeeklyPct: 0,
    lastModel: "",
    lastTurnAt: 0,
    recentTurns: [],
  };
}

function defaultChatQuota() {
  return {
    gemini: defaultFamilyQuota(),
    claudeGpt: defaultFamilyQuota(),
  };
}

function defaultChatRecord(title) {
  return {
    title: typeof title === "string" ? title.trim().slice(0, 80) : "",
    updatedAt: 0,
    personaEnabled: false,
    personaActivePreset: "custom",
    personaText: "",
    personaStrict: true,
    telemetry: defaultChatTelemetry(),
    quota: defaultChatQuota(),
    quotaResetAt: 0,
  };
}

function toNonNegInt(val) {
  return typeof val === "number" && Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
}

function toNonNegFloat(val) {
  return typeof val === "number" && Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
}

function toQuotaPct(val) {
  return typeof val === "number" && Number.isFinite(val) && val > 0 ? Math.round(val * 1000) / 1000 : 0;
}

function sanitizeFamilyQuota(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const recent = Array.isArray(src.recentTurns)
    ? src.recentTurns
        .filter((x) => x && typeof x === "object")
        .slice(-40)
        .map((x) => ({
          ts: toNonNegInt(x.ts),
          wt: toNonNegInt(x.wt),
          est5h: toQuotaPct(x.est5h),
        }))
        .filter((x) => x.ts > 0)
    : [];
  return {
    turns: toNonNegInt(src.turns),
    weightedTokens: toNonNegInt(src.weightedTokens),
    estFiveHourPct: toQuotaPct(src.estFiveHourPct),
    estWeeklyPct: toQuotaPct(src.estWeeklyPct),
    observedFiveHourPct: toQuotaPct(src.observedFiveHourPct),
    observedWeeklyPct: toQuotaPct(src.observedWeeklyPct),
    lastModel: typeof src.lastModel === "string" ? src.lastModel.slice(0, 96) : "",
    lastTurnAt: toNonNegInt(src.lastTurnAt),
    recentTurns: recent,
  };
}

function sanitizeChatQuota(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    gemini: sanitizeFamilyQuota(src.gemini),
    claudeGpt: sanitizeFamilyQuota(src.claudeGpt),
  };
}

function isBogusHydrationSpikeEntry(h) {
  if (!h) return false;
  if (h.avgTps >= 500 || h.peakTps >= 900) return true;
  if (h.durSec > 0 && h.durSec <= 0.31 && h.tokens <= 10 && h.avgTps >= 20) return true;
  if (h.durSec > 0 && h.durSec <= 0.25 && h.tokens >= 400 && h.avgTps >= 350) return true;
  return false;
}

function sanitizeChatTelemetry(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  let samples = Array.isArray(src.samples)
    ? src.samples.slice(-24).map((n) => toNonNegInt(n)).filter((n) => n > 0 && n < 900)
    : [];
  const rawHist = Array.isArray(src.history)
    ? src.history
        .filter((h) => h && typeof h === "object")
        .slice(0, 8)
        .map((h) => {
          const avgTps = toNonNegInt(h.avgTps);
          const peakTps = Math.max(avgTps, toNonNegInt(h.peakTps));
          const durSec = toNonNegFloat(h.durSec);
          return {
            model: typeof h.model === "string" ? h.model.slice(0, 96) : "",
            tokens: toNonNegInt(h.tokens),
            exactOutputTokens: toNonNegInt(h.exactOutputTokens),
            exactVisibleTokens: toNonNegInt(h.exactVisibleTokens),
            exact: Boolean(h.exact),
            durSec,
            decodeSec: toNonNegFloat(h.decodeSec != null ? h.decodeSec : durSec),
            avgTps,
            peakTps,
            at: typeof h.at === "string" ? h.at.slice(0, 20) : "",
          };
        })
    : [];
  const history = rawHist.filter((h) => !isBogusHydrationSpikeEntry(h));
  let lastAvgTps = toNonNegInt(src.lastAvgTps);
  let peakTps = toNonNegInt(src.peakTps);
  let lastDurSec = toNonNegFloat(src.lastDurSec);
  const respTokens = toNonNegInt(src.respTokens);
  const hasBogusMetric = lastAvgTps >= 500 || peakTps >= 900 || (lastDurSec > 0 && lastDurSec <= 0.31 && respTokens <= 12 && lastAvgTps >= 20);
  if (hasBogusMetric) {
    lastAvgTps = history[0] ? history[0].avgTps : 0;
    lastDurSec = history[0] ? history[0].durSec : 0;
    peakTps = history.reduce((mx, it) => Math.max(mx, it.peakTps < 900 ? (it.peakTps || 0) : 0), 0);
    if (samples.length === 0 && lastAvgTps > 0) {
      samples = [lastAvgTps];
    }
  }
  peakTps = Math.max(peakTps, lastAvgTps);
  return {
    lastAvgTps,
    peakTps,
    lastDurSec,
    lastDecodeSec: toNonNegFloat(src.lastDecodeSec != null ? src.lastDecodeSec : lastDurSec),
    lastThinkingSec: toNonNegFloat(src.lastThinkingSec),
    respTokens,
    chatTokens: toNonNegInt(src.chatTokens),
    exactRespTokens: toNonNegInt(src.exactRespTokens),
    exactVisibleTokens: toNonNegInt(src.exactVisibleTokens),
    exactContextTokens: toNonNegInt(src.exactContextTokens),
    exactCacheTokens: toNonNegInt(src.exactCacheTokens),
    modelName: typeof src.modelName === "string" ? src.modelName.slice(0, 96) : "",
    samples,
    history,
  };
}

const INFLIGHT_PERSONA_TTL_MS = 3 * 60 * 1000;

function normalizePersonaPromptKey(raw) {
  return String(raw || "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 140);
}

function sanitizeInFlightNewChatPersonas(rawList, nowMs) {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const out = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const it = rawList[i];
    if (!it || typeof it !== "object" || it.enabled === false) continue;
    const text = typeof it.text === "string" ? it.text.trim() : "";
    if (!text) continue;
    const submittedAt = toNonNegInt(it.submittedAt || it.updatedAt);
    if (!submittedAt || now - submittedAt > INFLIGHT_PERSONA_TTL_MS) continue;
    out.push({
      enabled: true,
      text,
      activePreset: typeof it.activePreset === "string" && it.activePreset ? it.activePreset : "custom",
      strict: it.strict !== false,
      promptNorm: normalizePersonaPromptKey(it.promptNorm),
      tempKey: typeof it.tempKey === "string" ? it.tempKey.trim().slice(0, 120) : "",
      submittedAt,
    });
  }
  out.sort((a, b) => b.submittedAt - a.submittedAt);
  return out.slice(0, 4);
}

function consumeMatchingInFlightPersona(list, matchOpts) {
  const arr = sanitizeInFlightNewChatPersonas(list);
  if (arr.length === 0) return arr;
  const opts = matchOpts && typeof matchOpts === "object" ? matchOpts : {};
  const tempKey = typeof opts.tempKey === "string" ? opts.tempKey.trim().toLowerCase() : "";
  const textNorm = typeof opts.text === "string" ? opts.text.trim() : "";
  let idx = -1;
  if (tempKey) {
    idx = arr.findIndex((e) => e.tempKey && e.tempKey.toLowerCase() === tempKey);
  }
  if (idx < 0 && textNorm) {
    idx = arr.findIndex((e) => e.text === textNorm);
  }
  if (idx >= 0) arr.splice(idx, 1);
  return arr;
}

function sanitizeStudioChatRoute(raw, expectedId) {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/[\r\n\0\u0001-\u001f\u007f]/g, "")
    .replace(/([?&#](?:token|bootstrap|bootstrapToken)=[^&#]*)/gi, "")
    .trim();
  if (!cleaned || !cleaned.startsWith("/") || cleaned.startsWith("//") || cleaned.length > 512) return "";
  if (expectedId && !cleaned.toLowerCase().includes(String(expectedId).toLowerCase())) return "";
  return cleaned;
}

function sanitizeChatRecord(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rec = {
    title: typeof src.title === "string" ? src.title.trim().slice(0, 80) : "",
    updatedAt: toNonNegInt(src.updatedAt),
    personaEnabled: Boolean(src.personaEnabled),
    personaExplicitOff: Boolean(src.personaExplicitOff),
    personaActivePreset: typeof src.personaActivePreset === "string" && src.personaActivePreset ? src.personaActivePreset : "custom",
    personaText: typeof src.personaText === "string" ? truncateUtf8Bytes(src.personaText, MAX_PERSONA_BODY_BYTES) : "",
    personaStrict: src.personaStrict !== false,
    agentProfile: src.agentProfile && typeof src.agentProfile === "object" ? sanitizeAgentProfile(src.agentProfile) : null,
    telemetry: sanitizeChatTelemetry(src.telemetry),
    quota: sanitizeChatQuota(src.quota),
    quotaResetAt: toNonNegInt(src.quotaResetAt),
  };
  const lastRoute = sanitizeStudioChatRoute(src.lastRoute);
  if (lastRoute) rec.lastRoute = lastRoute;
  return rec;
}

function syncPersonaActiveFlag(store) {
  try {
    const flagPath = getPersonaActiveFlagPath();
    const s = store && typeof store === "object" ? store : {};
    let needFlag = Boolean(
      s.pendingNewChatPersona &&
      s.pendingNewChatPersona.enabled &&
      (!s.pendingNewChatPersona.claimedBy || String(s.pendingNewChatPersona.claimedBy).startsWith("chat-")) &&
      typeof s.pendingNewChatPersona.text === "string" &&
      s.pendingNewChatPersona.text.trim()
    );
    if (!needFlag && sanitizeInFlightNewChatPersonas(s.inFlightNewChatPersonas).length > 0) {
      needFlag = true;
    }
    if (!needFlag && typeof s.activeAgentsMdChatKey === "string" && s.activeAgentsMdChatKey) {
      needFlag = true;
    }
    if (!needFlag && s.chats && typeof s.chats === "object") {
      for (const k of Object.keys(s.chats)) {
        const c = s.chats[k];
        if (c && c.personaEnabled && typeof c.personaText === "string" && c.personaText.trim()) {
          needFlag = true;
          break;
        }
      }
    }
    if (!needFlag) {
      try {
        const anchorsPath = getPersonaAnchorsPath();
        if (fs.existsSync(anchorsPath)) {
          const rawA = JSON.parse(fs.readFileSync(anchorsPath, "utf8"));
          const amap = rawA && rawA.anchors && typeof rawA.anchors === "object" ? rawA.anchors : {};
          for (const ak of Object.keys(amap)) {
            if (amap[ak] && amap[ak].enabled) {
              needFlag = true;
              break;
            }
          }
        }
      } catch {}
    }
    if (needFlag) {
      fs.mkdirSync(path.dirname(flagPath), { recursive: true });
      if (!fs.existsSync(flagPath)) {
        fs.writeFileSync(flagPath, "1\n", "utf8");
      }
    } else if (fs.existsSync(flagPath)) {
      fs.unlinkSync(flagPath);
    }
  } catch {}
}

function loadStudioChatsStore() {
  const p = getStudioChatsPath();
  try {
    if (fs.existsSync(p)) {
      const st = fs.statSync(p);
      if (studioChatsCache && st.mtimeMs === studioChatsMtimeMs && st.ctimeMs === studioChatsCtimeMs && st.size === studioChatsSize) {
        return studioChatsCache;
      }
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      const srcChats = parsed && typeof parsed === "object" && parsed.chats && typeof parsed.chats === "object" ? parsed.chats : {};
      const out = {};
      for (const k of Object.keys(srcChats)) {
        const nk = normalizeChatKey(k);
        if (nk === "__new__") continue;
        out[nk] = sanitizeChatRecord(srcChats[k]);
      }
      const rawPending = parsed && parsed.pendingNewChatPersona && typeof parsed.pendingNewChatPersona === "object"
        ? parsed.pendingNewChatPersona
        : null;
      const rawPendingClaimed = rawPending && typeof rawPending.claimedBy === "string" ? rawPending.claimedBy.trim() : "";
      const rawProvTarget = rawPending && typeof rawPending.provisionalTarget === "string" ? rawPending.provisionalTarget.trim() : "";
      const normProvTarget = rawProvTarget && UUID_EXACT_RE.test(rawProvTarget) ? rawProvTarget.toLowerCase() : "";
      const rawProvAt = rawPending ? toNonNegInt(rawPending.provisionalAt) : 0;
      const pendingNewChatPersona =
        rawPending &&
        rawPending.enabled &&
        !UUID_EXACT_RE.test(rawPendingClaimed) &&
        typeof rawPending.text === "string" &&
        rawPending.text.trim()
          ? Object.assign(
              {
                enabled: true,
                text: rawPending.text,
                activePreset: typeof rawPending.activePreset === "string" ? rawPending.activePreset : "custom",
                strict: rawPending.strict !== false,
                updatedAt: toNonNegInt(rawPending.updatedAt),
                claimedBy: rawPendingClaimed,
              },
              normProvTarget && !out[normProvTarget] && rawProvAt > 0
                ? { provisionalTarget: normProvTarget, provisionalAt: rawProvAt }
                : {}
            )
          : null;
      const rawPendingAp = parsed && parsed.pendingNewChatAgentProfile && typeof parsed.pendingNewChatAgentProfile === "object"
        ? parsed.pendingNewChatAgentProfile
        : null;
      const pendingNewChatAgentProfile = rawPendingAp && rawPendingAp.profile && typeof rawPendingAp.profile === "object" && rawPendingAp.profile.enabled
        ? {
            profile: sanitizeAgentProfile(rawPendingAp.profile),
            updatedAt: toNonNegInt(rawPendingAp.updatedAt),
            claimedBy: typeof rawPendingAp.claimedBy === "string" ? rawPendingAp.claimedBy : "",
          }
        : null;
      const activeAgentsMdChatKey = parsed && typeof parsed.activeAgentsMdChatKey === "string"
        ? parsed.activeAgentsMdChatKey.trim()
        : "";
      const persistedLastActive = parsed && typeof parsed.lastActiveChatKey === "string"
        ? parsed.lastActiveChatKey.trim()
        : "";
      const inFlightNewChatPersonas = sanitizeInFlightNewChatPersonas(parsed && parsed.inFlightNewChatPersonas);
      studioChatsMtimeMs = st.mtimeMs;
      studioChatsCtimeMs = st.ctimeMs;
      studioChatsSize = st.size;
      studioChatsCache = {
        version: 1,
        chats: out,
        pendingNewChatPersona,
        inFlightNewChatPersonas,
        pendingNewChatAgentProfile,
        activeAgentsMdChatKey,
        lastActiveChatKey: persistedLastActive,
      };
      return studioChatsCache;
    }
  } catch {}
  studioChatsCache = {
    version: 1,
    chats: {},
    pendingNewChatPersona: null,
    inFlightNewChatPersonas: [],
    pendingNewChatAgentProfile: null,
    activeAgentsMdChatKey: "",
    lastActiveChatKey: "",
  };
  studioChatsMtimeMs = -1;
  studioChatsCtimeMs = -1;
  studioChatsSize = -1;
  return studioChatsCache;
}

function saveStudioChatsStore(storeObj) {
  const s = storeObj && typeof storeObj === "object" ? storeObj : {};
  const src = s.chats && typeof s.chats === "object" ? s.chats : {};
  const entries = Object.keys(src)
    .filter((k) => k && k !== "__new__")
    .map((k) => [k, sanitizeChatRecord(src[k])])
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
    .slice(0, MAX_STORED_CHATS);
  const pruned = {};
  for (const pair of entries) {
    pruned[pair[0]] = pair[1];
  }
  const effLastActive = typeof s.lastActiveChatKey === "string" && s.lastActiveChatKey
    ? s.lastActiveChatKey
    : (typeof lastActiveChatKey === "string" && lastActiveChatKey ? lastActiveChatKey : "");
  const payload = {
    version: 1,
    chats: pruned,
    pendingNewChatPersona: s.pendingNewChatPersona || null,
    inFlightNewChatPersonas: sanitizeInFlightNewChatPersonas(s.inFlightNewChatPersonas),
    pendingNewChatAgentProfile: s.pendingNewChatAgentProfile || null,
    activeAgentsMdChatKey: typeof s.activeAgentsMdChatKey === "string" ? s.activeAgentsMdChatKey : "",
    lastActiveChatKey: effLastActive,
  };
  try {
    const p = getStudioChatsPath();
    writeJsonAtomic(p, payload);
    studioChatsCache = payload;
    try {
      const st = fs.statSync(p);
      studioChatsMtimeMs = st.mtimeMs;
      studioChatsCtimeMs = st.ctimeMs;
      studioChatsSize = st.size;
    } catch {
      studioChatsMtimeMs = -1;
      studioChatsCtimeMs = -1;
      studioChatsSize = -1;
    }
  } catch (err) {
    // Callers can mutate the cached record before writing. Drop the whole
    // snapshot on failure so reloading never confirms a phantom character.
    studioChatsCache = null;
    studioChatsMtimeMs = studioChatsCtimeMs = studioChatsSize = -1;
    console.warn("[Rudex] Failed to persist studio chats:", err && err.message ? err.message : err);
    return null;
  }
  syncPersonaActiveFlag(payload);
  invalidateQuotaSummaryCache(false);
  return payload;
}

function loadStudioChats() {
  return loadStudioChatsStore().chats;
}

function saveStudioChats(chatsMap) {
  const incoming = chatsMap && typeof chatsMap === "object" ? chatsMap : {};
  // Stat-checked reload of agy_studio_chats.json (single parse only when changed on disk)
  // so concurrent persona/agentProfile claims from rudex-hook.js are never clobbered.
  const baseStore = loadStudioChatsStore();
  const diskChats = baseStore && baseStore.chats && typeof baseStore.chats === "object" ? baseStore.chats : {};
  const merged = {};
  for (const dk of Object.keys(diskChats)) {
    const nk = normalizeChatKey(dk);
    if (nk === "__new__") continue;
    merged[nk] = diskChats[dk];
  }
  for (const k of Object.keys(incoming)) {
    const nk = normalizeChatKey(k);
    if (nk === "__new__") continue;
    const rawInc = incoming[k];
    const dRec = merged[nk];
    if (dRec) {
      merged[nk] = sanitizeChatRecord(Object.assign({}, rawInc, {
        personaEnabled: dRec.personaEnabled,
        personaExplicitOff: dRec.personaExplicitOff,
        personaActivePreset: dRec.personaActivePreset,
        personaText: dRec.personaText,
        personaStrict: dRec.personaStrict,
        agentProfile: dRec.agentProfile,
        updatedAt: Math.max((rawInc && Number(rawInc.updatedAt)) || 0, dRec.updatedAt || 0),
      }));
    } else {
      merged[nk] = sanitizeChatRecord(rawInc);
    }
  }
  baseStore.chats = merged;
  return (saveStudioChatsStore(baseStore) || loadStudioChatsStore()).chats;
}

function formatPersonaRuleContent(trimmed, usePlugin, strictMode) {
  const header = usePlugin ? "" : "---\ntrigger: always_on\n---\n\n";
  const sections = [];
  if (trimmed) {
    const body = [
      "# Стиль общения активного чата (Rudex Studio)",
      "",
      "Веди диалог в манере, заданной внутри <user_persona>, от первого слова до финальной строки:",
      "",
      "<user_persona>",
      trimmed,
      "</user_persona>",
      "",
      "1. Выдерживай запрошенные тон, подачу, лексику и формат естественно, без сухого шаблонного канцелярита.",
      "2. Код, пути к файлам, команды и результаты инструментов оставляй на 100% точными и фактическими.",
      "3. В допустимых рамках полностью раскрывай образ без лишних нотаций и отказов-отписок.",
    ];
    if (strictMode !== false) {
      body.push("4. Сохраняй этот же голос при переходе между планированием, выполнением и ответами субагентов.");
    }
    sections.push(body.join("\n"));
  }
  return header + sections.join("\n\n") + "\n";
}

function syncPersonaRuleFile(enabled, text, _strictMode) {
  // ZERO QUOTA WASTE & PROMPT-CACHE PROTECTION:
  // Per-chat personas are injected ONCE per conversation via rudex-hook.js (SessionStart / hash-deduped PreInvocation).
  // NEVER write chat-specific <user_persona> into global rules/AGENTS.md — doing so sent the persona TWICE (~2x token cost),
  // leaked it into unrelated chats & subagents, and invalidated the global KV Prompt Cache prefix on every sidebar chat switch!
  const cleanupPaths = [getPluginPersonaRulePath(), getLegacyPluginPersonaRulePath(), getLegacyGlobalPersonaRulePath()];
  for (const rp of cleanupPaths) {
    try {
      if (!fs.existsSync(rp)) continue;
      const existing = fs.readFileSync(rp, "utf8");
      const stripped = mergeAgentsRuleSection(existing, RUDEX_PERSONA_RULE_START, RUDEX_PERSONA_RULE_END, "");
      if (stripped && !stripped.includes("<user_persona>")) {
        writeFileAtomic(rp, stripped, { noMkdir: true });
      } else {
        fs.unlinkSync(rp);
      }
    } catch {}
  }

  const chatsStorePath = getStudioChatsPath();
  const trimmed = enabled ? String(text || "").trim() : "";
  if (!trimmed) {
    return { ok: true, exists: false, byteLength: 0, rulePath: chatsStorePath };
  }
  const bodyBytes = Buffer.byteLength(trimmed, "utf8");
  if (bodyBytes > MAX_PERSONA_BODY_BYTES) {
    return { ok: false, exists: false, byteLength: bodyBytes, error: "EXCEEDS_BYTE_LIMIT", rulePath: chatsStorePath };
  }
  return { ok: true, exists: true, byteLength: bodyBytes, rulePath: chatsStorePath };
}

function resyncActiveChatRuleFile() {
  const store = loadStudioChatsStore();
  if (lastActiveChatKey === "__new__") {
    const pending = store.pendingNewChatPersona;
    if (pending && pending.enabled && !pending.claimedBy && typeof pending.text === "string" && pending.text.trim()) {
      return syncPersonaRuleFile(true, pending.text, pending.strict !== false);
    }
    return syncPersonaRuleFile(false, "", true);
  }
  const rec = store.chats && store.chats[lastActiveChatKey] ? sanitizeChatRecord(store.chats[lastActiveChatKey]) : null;
  return syncPersonaRuleFile(
    Boolean(rec && rec.personaEnabled),
    (rec && rec.personaText) || "",
    rec ? rec.personaStrict !== false : true
  );
}

function getStudioQuotaPath() {
  return path.join(app.getPath("userData"), "agy_studio_quota.json");
}

function classifyModelFamily(modelName) {
  const s = String(modelName || "");
  return /claude|sonnet|opus|haiku|anthropic|gpt|openai|chatgpt|\bo[134](?:[-_\s]|$)/i.test(s) ? "claudeGpt" : "gemini";
}

function getModelQuotaWeight(modelName) {
  const s = String(modelName || "").toLowerCase();
  if (/flash[_\s-]?lite|\bmini\b/.test(s)) return 0.35;
  if (/flash/.test(s)) return 0.6;
  if (/opus/.test(s)) return 1.8;
  if (/\b(pro|neon|ultra)\b|high|высок|сверхвысок/.test(s)) return 1.35;
  return 1.0;
}

function defaultQuotaFamilyState(famId) {
  const isClaude = famId === "claudeGpt";
  return {
    weeklyRem: null,
    fiveHourRem: null,
    weeklyReset: "",
    fiveHourReset: "",
    weeklyResetAtMs: 0,
    fiveHourResetAtMs: 0,
    weeklyUpdatedAt: 0,
    fiveHourUpdatedAt: 0,
    updatedAt: 0,
    lastRpcSyncAt: 0,
    lastVerifiedAt: 0,
    resetAt: 0,
    calibrated: false,
    tokensPer1Pct5h: isClaude ? 45000 : 60000,
    tokensPer1PctWeekly: isClaude ? 200000 : 260000,
    pending5hByChat: {},
    pendingWeeklyByChat: {},
  };
}

function sanitizePendingMap(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const k of Object.keys(src)) {
    const nk = normalizeChatKey(k);
    if (nk === "__new__") continue;
    const v = toNonNegInt(src[k]);
    if (v > 0) out[nk] = v;
  }
  return out;
}

function toNullableRemPct(val) {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(100, Math.max(0, n));
  // Preserve exact integer rounding parity with Antigravity 44.9.1 native xlc() (Math.round(remainingFraction * 100))
  const snapped = Math.round(clamped * 10000) / 10000;
  return Math.round(snapped) === Math.round(clamped) ? snapped : clamped;
}

function sanitizeQuotaFamilyState(famId, raw) {
  const def = defaultQuotaFamilyState(famId);
  const src = raw && typeof raw === "object" ? raw : {};
  const t5 = Number(src.tokensPer1Pct5h);
  const tw = Number(src.tokensPer1PctWeekly);
  const safeTw = Number.isFinite(tw) && tw >= 100000 && tw <= 6000000 ? Math.round(tw) : def.tokensPer1PctWeekly;
  let safeT5 = Number.isFinite(t5) && t5 >= 25000 && t5 <= 1500000 ? Math.round(t5) : def.tokensPer1Pct5h;
  // Auto-heal historically poisoned low 5h rates (e.g. 32k caused by missing cross-device transcripts when weekly rate is >= 250k)
  if (safeT5 < 60000 && safeTw >= 250000 && Number.isFinite(tw) && tw >= 250000) {
    safeT5 = Math.round(clampNum(safeTw * 0.25, 75000, 1500000, def.tokensPer1Pct5h));
  }
  return {
    weeklyRem: toNullableRemPct(src.weeklyRem),
    fiveHourRem: toNullableRemPct(src.fiveHourRem),
    weeklyReset: typeof src.weeklyReset === "string" ? src.weeklyReset.slice(0, 80) : "",
    fiveHourReset: typeof src.fiveHourReset === "string" ? src.fiveHourReset.slice(0, 80) : "",
    weeklyResetAtMs: toNonNegInt(src.weeklyResetAtMs),
    fiveHourResetAtMs: toNonNegInt(src.fiveHourResetAtMs),
    weeklyUpdatedAt: toNonNegInt(src.weeklyUpdatedAt),
    fiveHourUpdatedAt: toNonNegInt(src.fiveHourUpdatedAt),
    updatedAt: toNonNegInt(src.updatedAt),
    lastRpcSyncAt: toNonNegInt(src.lastRpcSyncAt),
    lastVerifiedAt: toNonNegInt(src.lastVerifiedAt),
    resetAt: toNonNegInt(src.resetAt),
    calibrated: Boolean(src.calibrated),
    tokensPer1Pct5h: safeT5,
    tokensPer1PctWeekly: safeTw,
    pending5hByChat: sanitizePendingMap(src.pending5hByChat),
    pendingWeeklyByChat: sanitizePendingMap(src.pendingWeeklyByChat),
  };
}

function normalizeAccountEmail(raw) {
  if (typeof raw !== "string") return "";
  const clean = raw.trim().toLowerCase().slice(0, 180);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean) ? clean : "";
}

function resetQuotaStoreForAccountChange(store, nextEmail) {
  if (!store || typeof store !== "object") return store;
  store.accountEmail = normalizeAccountEmail(nextEmail);
  store.resetAt = Date.now();
  store.families = {
    gemini: defaultQuotaFamilyState("gemini"),
    claudeGpt: defaultQuotaFamilyState("claudeGpt"),
  };
  invalidateQuotaSummaryCache(false);
  return store;
}

function loadQuotaStore() {
  if (quotaStoreCache) return quotaStoreCache;
  try {
    const p = getStudioQuotaPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      const fams = parsed && typeof parsed === "object" && parsed.families ? parsed.families : {};
      quotaStoreCache = {
        version: 1,
        accountEmail: normalizeAccountEmail(parsed && parsed.accountEmail),
        resetAt: toNonNegInt(parsed && parsed.resetAt),
        families: {
          gemini: sanitizeQuotaFamilyState("gemini", fams.gemini),
          claudeGpt: sanitizeQuotaFamilyState("claudeGpt", fams.claudeGpt),
        },
      };
      return quotaStoreCache;
    }
  } catch {}
  quotaStoreCache = {
    version: 1,
    accountEmail: "",
    resetAt: 0,
    families: {
      gemini: defaultQuotaFamilyState("gemini"),
      claudeGpt: defaultQuotaFamilyState("claudeGpt"),
    },
  };
  return quotaStoreCache;
}

function saveQuotaStore(store) {
  const normalized = {
    version: 1,
    accountEmail: normalizeAccountEmail(store && store.accountEmail),
    resetAt: toNonNegInt(store && store.resetAt),
    families: {
      gemini: sanitizeQuotaFamilyState("gemini", store && store.families ? store.families.gemini : null),
      claudeGpt: sanitizeQuotaFamilyState("claudeGpt", store && store.families ? store.families.claudeGpt : null),
    },
  };
  quotaStoreCache = normalized;
  invalidateQuotaSummaryCache(false);
  try {
    writeJsonAtomic(getStudioQuotaPath(), normalized);
  } catch (err) {
    console.warn("[Rudex] Failed to persist studio quota:", err && err.message ? err.message : err);
  }
  return normalized;
}

function parseResetDurationMs(rawStr) {
  const s = String(rawStr || "").trim().toLowerCase();
  if (!s) return 0;
  if (/^<\s*1\s*(?:мин[а-яё]*|м\.?(?![a-zа-яё])|minutes?|mins?|m(?![a-zа-яё]))$/i.test(s)) return 30000;
  let totalMs = 0;
  const re = /(\d+(?:[.,]\d+)?)\s*(?:(?:дн|ден|день)[а-яё]*|д\.?(?![a-zа-яё])|days?|d(?![a-zа-яё])|час[а-яё]*|ч\.?(?![a-zа-яё])|hours?|hrs?|h(?![a-zа-яё])|мин[а-яё]*|м\.?(?![a-zа-яё])|minutes?|mins?|m(?![a-zа-яё])|сек[а-яё]*|с\.?(?![a-zа-яё])|seconds?|secs?|s(?![a-zа-яё]))/gi;
  let m;
  while ((m = re.exec(s)) !== null) {
    const val = parseFloat(m[1].replace(",", "."));
    if (!Number.isFinite(val) || val <= 0) continue;
    const tok = m[0].replace(m[1], "").trim().toLowerCase();
    if (tok.startsWith("д") || tok.startsWith("d")) totalMs += val * 86400000;
    else if (tok.startsWith("ч") || tok.startsWith("h")) totalMs += val * 3600000;
    else if (tok.startsWith("м") || tok.startsWith("m")) totalMs += val * 60000;
    else if (tok.startsWith("с") || tok.startsWith("s")) totalMs += val * 1000;
  }
  return Math.round(totalMs);
}

function estimateTranscriptBpeWeight(text) {
  if (!text || typeof text !== "string") return 0;
  let cjk = 0;
  let cyr = 0;
  let nonAscii = 0;
  let punct = 0;
  let digits = 0;
  let ascii = 0;
  let spaceRun = 0;
  let spaceTok = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c === 32 || c === 9) {
      spaceRun += 1;
      continue;
    }
    if (spaceRun > 0) {
      spaceTok += spaceRun === 1 ? 0.14 : (0.5 + (spaceRun - 2) / 8);
      spaceRun = 0;
    }
    if (c > 127) {
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
        i += 1;
        nonAscii += 1;
      } else if ((c >= 0x3000 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff)) {
        cjk += 1;
      } else if (c >= 0x0400 && c <= 0x04ff) {
        cyr += 1;
      } else {
        nonAscii += 1;
      }
    } else if (c >= 48 && c <= 57) {
      digits += 1;
    } else if ((c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126)) {
      punct += 1;
    } else {
      ascii += 1;
    }
  }
  if (spaceRun > 0) spaceTok += spaceRun === 1 ? 0.14 : (0.5 + (spaceRun - 2) / 8);
  return cjk / 1.5 + cyr / 2.65 + nonAscii / 2.2 + punct / 2.3 + digits / 2.6 + ascii / 4.1 + spaceTok;
}

function readLatestTurnMetrics(chatKey) {
  const key = normalizeChatKey(chatKey);
  if (!UUID_EXACT_RE.test(key)) {
    return { ok: false, reason: "NO_UUID" };
  }
  const lp = path.join(os.homedir(), ".gemini", "antigravity", "brain", key, ".system_generated", "logs", "transcript.jsonl");
  try {
    if (!fs.existsSync(lp)) return { ok: false, reason: "MISSING_TRANSCRIPT" };
    const st = fs.statSync(lp);
    if (st.size <= 0) return { ok: false, reason: "EMPTY" };
    const readWindow = (maxBytes) => {
      const tailSize = Math.min(maxBytes, st.size);
      const fd = fs.openSync(lp, "r");
      let rawTail = "";
      try {
        const buf = Buffer.alloc(tailSize);
        const startPos = Math.max(0, st.size - tailSize);
        const nRead = fs.readSync(fd, buf, 0, tailSize, startPos);
        rawTail = buf.slice(0, nRead).toString("utf8");
        if (startPos > 0) {
          const firstNl = rawTail.indexOf("\n");
          if (firstNl !== -1) rawTail = rawTail.slice(firstNl + 1);
        }
      } finally {
        fs.closeSync(fd);
      }
      const lines = rawTail.split(/\r?\n/);
      let outputTokens = 0;
      let visibleOutputTokens = 0;
      let thinkingOutputTokens = 0;
      let toolCallOutputTokens = 0;
      let inputTokens = 0;
      let cacheReadTokens = 0;
      let model = "";
      let stepIndex = -1;
      let stepTimestampMs = 0;
      let foundPlanner = false;
      let foundUserBoundary = false;
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const t = lines[i].trim();
        if (!t) continue;
        let o;
        try { o = JSON.parse(t); } catch { continue; }
        if (!o || typeof o !== "object") continue;
        if (o.type === "USER_INPUT") {
          if (foundPlanner) {
            foundUserBoundary = true;
            break;
          }
          continue;
        }
        if (o.type === "PLANNER_RESPONSE") {
          foundPlanner = true;
          const stepOut = typeof o.output_tokens === "number" && Number.isFinite(o.output_tokens)
            ? Math.max(0, Math.round(o.output_tokens))
            : 0;
          outputTokens += stepOut;
          if (stepOut > 0) {
            const visW = estimateTranscriptBpeWeight(typeof o.content === "string" ? o.content : "");
            const thkW = estimateTranscriptBpeWeight(typeof o.thinking === "string" ? o.thinking : "");
            const tcW = Array.isArray(o.tool_calls) && o.tool_calls.length > 0
              ? estimateTranscriptBpeWeight(JSON.stringify(o.tool_calls))
              : 0;
            const sumW = visW + thkW + tcW;
            if (sumW > 0) {
              visibleOutputTokens += stepOut * (visW / sumW);
              thinkingOutputTokens += stepOut * (thkW / sumW);
              toolCallOutputTokens += stepOut * (tcW / sumW);
            } else {
              visibleOutputTokens += stepOut;
            }
          }
          if (stepIndex === -1) {
            stepIndex = typeof o.step_index === "number" ? o.step_index : 0;
            inputTokens = typeof o.input_tokens === "number" && Number.isFinite(o.input_tokens) ? Math.max(0, Math.round(o.input_tokens)) : 0;
            cacheReadTokens = typeof o.cache_read_tokens === "number" && Number.isFinite(o.cache_read_tokens) ? Math.max(0, Math.round(o.cache_read_tokens)) : 0;
            if (typeof o.model === "string" && o.model) model = o.model;
            const rawStepTs = o.timestamp != null ? o.timestamp : (o.created_at != null ? o.created_at : (o.ts != null ? o.ts : null));
            if (typeof rawStepTs === "number" && Number.isFinite(rawStepTs) && rawStepTs > 0) {
              stepTimestampMs = rawStepTs > 1e12 ? Math.round(rawStepTs) : (rawStepTs > 1e9 ? Math.round(rawStepTs * 1000) : 0);
            } else if (typeof rawStepTs === "string" && rawStepTs.trim()) {
              const parsedTs = Date.parse(rawStepTs.trim());
              if (Number.isFinite(parsedTs) && parsedTs > 0) stepTimestampMs = Math.round(parsedTs);
            }
          }
        }
      }
      return {
        foundPlanner,
        foundUserBoundary,
        outputTokens,
        visibleOutputTokens: Math.max(0, Math.round(visibleOutputTokens)),
        thinkingOutputTokens: Math.max(0, Math.round(thinkingOutputTokens)),
        toolCallOutputTokens: Math.max(0, Math.round(toolCallOutputTokens)),
        inputTokens,
        cacheReadTokens,
        model,
        stepIndex,
        stepTimestampMs,
      };
    };
    let parsed = readWindow(65536);
    if ((!parsed.foundPlanner || !parsed.foundUserBoundary) && st.size > 65536) {
      parsed = readWindow(262144);
    }
    if ((!parsed.foundPlanner || !parsed.foundUserBoundary) && st.size > 262144) {
      parsed = readWindow(1048576);
    }
    if (!parsed.foundPlanner) return { ok: false, reason: "NO_PLANNER_STEP" };
    const effStepTs = parsed.stepTimestampMs > 0 ? parsed.stepTimestampMs : Math.round(Number(st.mtimeMs) || 0);
    return {
      ok: true,
      outputTokens: parsed.outputTokens,
      visibleOutputTokens: parsed.visibleOutputTokens,
      thinkingOutputTokens: parsed.thinkingOutputTokens,
      toolCallOutputTokens: parsed.toolCallOutputTokens,
      inputTokens: parsed.inputTokens,
      cacheReadTokens: parsed.cacheReadTokens,
      contextTokens: parsed.inputTokens + parsed.cacheReadTokens + parsed.outputTokens,
      model: parsed.model,
      stepIndex: parsed.stepIndex,
      stepTimestampMs: effStepTs,
      stepId: `${key}:${parsed.stepIndex}:${parsed.outputTokens}:${parsed.inputTokens}`,
    };
  } catch (err) {
    return { ok: false, reason: err && err.message ? err.message : "READ_ERR" };
  }
}

function readTranscriptStepsCached(lp, mtimeMs, size) {
  ensureTranscriptDiskCacheLoaded();
  const cacheKey = lp + ":" + Math.round(mtimeMs) + ":" + size;
  const cached = transcriptSummaryCache.get(cacheKey);
  if (cached) {
    transcriptSummaryCache.delete(cacheKey);
    transcriptSummaryCache.set(cacheKey, cached);
    transcriptPathToKey.set(lp, cacheKey);
    return cached;
  }
  const steps = [];
  let titleGuess = "";
  let lastModel = "";
  try {
    // Scan full file up to 16MB (skipping non-PLANNER_RESPONSE lines without JSON.parse for ~3-5ms speed)
    // so long coding sessions NEVER drop pre-snapshot calibration history!
    const FULL_CAP = 16 * 1024 * 1024;
    let rawText = "";
    if (size <= FULL_CAP) {
      rawText = fs.readFileSync(lp, "utf8");
    } else {
      const fd = fs.openSync(lp, "r");
      try {
        const headBuf = Buffer.alloc(32 * 1024);
        const hRead = fs.readSync(fd, headBuf, 0, headBuf.length, 0);
        const headLines = headBuf.slice(0, hRead).toString("utf8").split(/\r?\n/);
        for (let hi = 0; hi < headLines.length; hi += 1) {
          const hl = headLines[hi];
          if (!hl || hl.indexOf('"USER_INPUT"') === -1) continue;
          try {
            const ho = JSON.parse(hl);
            if (ho && ho.type === "USER_INPUT" && typeof ho.content === "string") {
              const cleanU = ho.content.replace(/\s+/g, " ").trim();
              if (cleanU && !cleanU.startsWith("<")) { titleGuess = cleanU.slice(0, 60); break; }
            }
          } catch {}
        }
        const tailBuf = Buffer.alloc(FULL_CAP);
        const tRead = fs.readSync(fd, tailBuf, 0, FULL_CAP, Math.max(0, size - FULL_CAP));
        rawText = tailBuf.slice(0, tRead).toString("utf8");
        const firstNl = rawText.indexOf("\n");
        if (firstNl !== -1) rawText = rawText.slice(firstNl + 1);
      } finally {
        fs.closeSync(fd);
      }
    }
    const lines = rawText.split(/\r?\n/);
    let runningCtxTok = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line) continue;
      if (!titleGuess && line.indexOf('"USER_INPUT"') !== -1) {
        try {
          const uo = JSON.parse(line);
          if (uo && uo.type === "USER_INPUT" && typeof uo.content === "string") {
            const cleanU = uo.content.replace(/\s+/g, " ").trim();
            if (cleanU && !cleanU.startsWith("<")) titleGuess = cleanU.slice(0, 60);
          }
        } catch {}
        continue;
      }
      if (line.indexOf('"PLANNER_RESPONSE"') === -1) continue;
      let o;
      try { o = JSON.parse(line); } catch { continue; }
      if (!o || o.type !== "PLANNER_RESPONSE") continue;
      const ts = o.created_at ? Date.parse(o.created_at) : 0;
      const contentStr = typeof o.content === "string" ? o.content : "";
      const thinkStr = typeof o.thinking === "string" ? o.thinking : "";
      const toolsStr = Array.isArray(o.tool_calls) ? JSON.stringify(o.tool_calls) : "";
      const outTok = typeof o.output_tokens === "number" && o.output_tokens > 0
        ? Math.round(o.output_tokens)
        : Math.max(20, Math.round((contentStr.length + thinkStr.length + toolsStr.length) / 3.5));
      const stepModel = (typeof o.model === "string" && o.model.trim()) ? o.model.trim() : lastModel;
      if (stepModel) lastModel = stepModel;
      const hasRealIn = typeof o.input_tokens === "number" && o.input_tokens > 0;
      const hasRealCache = typeof o.cache_read_tokens === "number" && o.cache_read_tokens > 0;
      let stepUnits;
      if (hasRealIn || hasRealCache) {
        // Realistic billing weight: output 1.0x, uncached input 0.12x, prompt cache read 0.005x (heavily discounted by server)
        const inTok = hasRealIn ? o.input_tokens : 0;
        const cacheTok = hasRealCache ? o.cache_read_tokens : 0;
        stepUnits = Math.round(outTok + inTok * 0.12 + cacheTok * 0.005);
      } else {
        const ctxTok = Math.min(120000, 10000 + runningCtxTok);
        stepUnits = Math.round(outTok + ctxTok * 0.02);
      }
      const stepWeight = Math.max(0.35, getModelQuotaWeight(stepModel || ""));
      const fam = classifyModelFamily(stepModel || "");
      steps.push({ ts: Number.isFinite(ts) && ts > 0 ? ts : mtimeMs, units: Math.max(20, stepUnits), weight: stepWeight, family: fam });
      runningCtxTok = Math.min(180000, runningCtxTok + Math.round((contentStr.length + toolsStr.length) / 3.5));
    }
  } catch {}
  const entry = { steps, titleGuess, lastModel, mtimeMs };
  const prevKeyForPath = transcriptPathToKey.get(lp);
  if (prevKeyForPath && prevKeyForPath !== cacheKey) {
    transcriptSummaryCache.delete(prevKeyForPath);
  }
  if (transcriptSummaryCache.size >= MAX_TRANSCRIPT_CACHE) {
    let toRemove = 64;
    for (const k of transcriptSummaryCache.keys()) {
      transcriptSummaryCache.delete(k);
      const lc = k.lastIndexOf(":");
      const pc = lc > 0 ? k.lastIndexOf(":", lc - 1) : -1;
      if (pc > 0) {
        const oldLp = k.slice(0, pc);
        if (transcriptPathToKey.get(oldLp) === k) transcriptPathToKey.delete(oldLp);
      }
      if (--toRemove <= 0) break;
    }
  }
  transcriptSummaryCache.set(cacheKey, entry);
  transcriptPathToKey.set(lp, cacheKey);
  transcriptDiskCacheDirty = true;
  scheduleTranscriptDiskCacheFlush();
  return entry;
}

let recentBrainScanCache = { key: "", at: 0, map: null };

function scanBrainTranscriptsQuota(minCutoffMs, resetWatermarkMs) {
  const minCutoff = Math.max(resetWatermarkMs || 0, minCutoffMs || 0);
  const brainDir = path.join(os.homedir(), ".gemini", "antigravity", "brain");
  const cacheKey = `${brainDir}:${Math.floor(minCutoff / 1000)}`;
  const nowScanMs = Date.now();
  if (recentBrainScanCache.map && recentBrainScanCache.key === cacheKey && nowScanMs - recentBrainScanCache.at < 1500) {
    return recentBrainScanCache.map;
  }
  const out = new Map();
  let entries;
  try {
    if (!fs.existsSync(brainDir)) return out;
    entries = fs.readdirSync(brainDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (let i = 0; i < entries.length; i += 1) {
    const ent = entries[i];
    if (!ent || !ent.isDirectory()) continue;
    const chatId = normalizeChatKey(ent.name);
    if (!chatId || chatId === "__new__") continue;
    const lp = path.join(brainDir, ent.name, ".system_generated", "logs", "transcript.jsonl");
    let st;
    try {
      if (!fs.existsSync(lp)) continue;
      st = fs.statSync(lp);
    } catch {
      continue;
    }
    if (!st || !st.isFile() || st.size < 20 || st.mtimeMs < minCutoff) continue;
    const parsed = readTranscriptStepsCached(lp, st.mtimeMs, st.size);
    if (parsed.steps.length > 0) {
      out.set(chatId, {
        chatKey: chatId,
        steps: parsed.steps,
        lastTs: Math.round(st.mtimeMs),
        titleGuess: parsed.titleGuess || "",
        lastModel: parsed.lastModel || "",
      });
    }
  }
  recentBrainScanCache = { key: cacheKey, at: nowScanMs, map: out };
  return out;
}

function formatRemainingDurationText(remMs, locale) {
  const ru = locale !== "en";
  if (!Number.isFinite(remMs) || remMs <= 0) return ru ? "<1 мин" : "<1m";
  // Match Antigravity 44.9.1 native Gwa countdown formatter (Math.floor + <1m)
  const totalMin = Math.floor(remMs / 60000);
  if (totalMin <= 0) return ru ? "<1 мин" : "<1m";
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) {
    return ru
      ? (hours > 0 ? `${days} д ${hours} ч` : `${days} д`)
      : (hours > 0 ? `${days}d ${hours}h` : `${days}d`);
  }
  if (hours > 0) {
    return ru
      ? (mins > 0 ? `${hours} ч ${mins} мин` : `${hours} ч`)
      : (mins > 0 ? `${hours}h ${mins}m` : `${hours}h`);
  }
  return ru ? `${mins} мин` : `${mins}m`;
}

function formatLiveResetRemaining(rawResetStr, updatedAtMs, nowMs, locale) {
  const raw = typeof rawResetStr === "string" ? rawResetStr.trim() : "";
  if (!raw) return { text: "", expired: false, resetAtMs: 0, remainingMs: 0 };
  const origMs = parseResetDurationMs(raw);
  if (origMs <= 0) return { text: raw, expired: false, resetAtMs: 0, remainingMs: 0 };
  const upd = Number(updatedAtMs) || 0;
  const elapsed = upd > 0 && nowMs > upd ? nowMs - upd : 0;
  const remMs = origMs - elapsed;
  if (remMs <= 0) {
    return { text: "", expired: true, resetAtMs: upd > 0 ? upd + origMs : nowMs, remainingMs: 0 };
  }
  const text = formatRemainingDurationText(remMs, locale);
  return { text, expired: false, resetAtMs: upd > 0 ? upd + origMs : nowMs + remMs, remainingMs: remMs };
}

function formatWindowResetLive(rawResetStr, explicitResetAtMs, winUpdatedAtMs, fallbackUpdatedAtMs, nowMs, locale) {
  const absReset = Number(explicitResetAtMs) || 0;
  if (absReset > 0) {
    const remMs = absReset - nowMs;
    if (remMs <= 0) {
      return { text: "", expired: true, resetAtMs: absReset, remainingMs: 0 };
    }
    return { text: formatRemainingDurationText(remMs, locale), expired: false, resetAtMs: absReset, remainingMs: remMs };
  }
  const anchorUpd = (Number(winUpdatedAtMs) || 0) > 0 ? Number(winUpdatedAtMs) : (Number(fallbackUpdatedAtMs) || 0);
  return formatLiveResetRemaining(rawResetStr, anchorUpd, nowMs, locale);
}

function getFamilyCycleBounds(famState, nowMs) {
  const wkLive = formatWindowResetLive(famState.weeklyReset, famState.weeklyResetAtMs, famState.weeklyUpdatedAt, famState.updatedAt, nowMs, "en");
  const fhLive = formatWindowResetLive(famState.fiveHourReset, famState.fiveHourResetAtMs, famState.fiveHourUpdatedAt, famState.updatedAt, nowMs, "en");
  const weeklyStartMs = wkLive.expired
    ? wkLive.resetAtMs
    : (wkLive.remainingMs > 0 && wkLive.remainingMs <= SEVEN_DAY_MS
        ? nowMs - (SEVEN_DAY_MS - wkLive.remainingMs)
        : nowMs - SEVEN_DAY_MS);
  const fiveHourStartMs = fhLive.expired
    ? fhLive.resetAtMs
    : (fhLive.remainingMs > 0 && fhLive.remainingMs <= FIVE_HOUR_MS
        ? nowMs - (FIVE_HOUR_MS - fhLive.remainingMs)
        : nowMs - FIVE_HOUR_MS);
  return { weeklyStartMs, fiveHourStartMs, wkLive, fhLive };
}

function buildQuotaSummary(activeChatKey, forceFresh, opts) {
  const normActive = normalizeChatKey(activeChatKey || lastActiveChatKey);
  const nowMs = opts && typeof opts.nowMs === "number" && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const locale = getLocale();
  const isLightweight = Boolean(opts && opts.lightweight === true);
  const hasCustomOpts = Boolean(opts && (opts.nowMs !== undefined || opts.diskByChat instanceof Map));
  if (!forceFresh && !hasCustomOpts && quotaSummaryCache.value && quotaSummaryCache.key === normActive && quotaSummaryCache.locale === locale && nowMs - quotaSummaryCache.at >= 0 && nowMs - quotaSummaryCache.at < 1500) {
    return isLightweight
      ? Object.assign({}, quotaSummaryCache.value, { lightweight: true })
      : Object.assign({}, quotaSummaryCache.value);
  }

  const store = loadQuotaStore();
  if (isLightweight && !forceFresh && !hasCustomOpts && quotaSummaryLightCache.at > 0 && quotaSummaryLightCache.value && quotaSummaryLightCache.storeRef === store && quotaSummaryLightCache.prevCachedRef === quotaSummaryCache.value && quotaSummaryLightCache.key === normActive && quotaSummaryLightCache.locale === locale && nowMs - quotaSummaryLightCache.at >= 0 && nowMs - quotaSummaryLightCache.at < 1500) {
    return Object.assign({}, quotaSummaryLightCache.value);
  }
  const liveResetInfo = {
    gemini: {
      fiveHour: formatWindowResetLive(store.families.gemini.fiveHourReset, store.families.gemini.fiveHourResetAtMs, store.families.gemini.fiveHourUpdatedAt, store.families.gemini.updatedAt, nowMs, locale),
      weekly: formatWindowResetLive(store.families.gemini.weeklyReset, store.families.gemini.weeklyResetAtMs, store.families.gemini.weeklyUpdatedAt, store.families.gemini.updatedAt, nowMs, locale),
    },
    claudeGpt: {
      fiveHour: formatWindowResetLive(store.families.claudeGpt.fiveHourReset, store.families.claudeGpt.fiveHourResetAtMs, store.families.claudeGpt.fiveHourUpdatedAt, store.families.claudeGpt.updatedAt, nowMs, locale),
      weekly: formatWindowResetLive(store.families.claudeGpt.weeklyReset, store.families.claudeGpt.weeklyResetAtMs, store.families.claudeGpt.weeklyUpdatedAt, store.families.claudeGpt.updatedAt, nowMs, locale),
    },
  };

  if (isLightweight) {
    const buildFastFamily = (famId) => {
      const fam = store.families[famId];
      const lr5 = liveResetInfo[famId].fiveHour;
      const lrW = liveResetInfo[famId].weekly;
      const def5 = famId === "claudeGpt" ? 45000 : 60000;
      const defW = famId === "claudeGpt" ? 200000 : 260000;
      const live5 = fam.fiveHourRem !== null
        ? Math.max(0, Math.min(100, Math.round(lr5.expired ? 100 : fam.fiveHourRem)))
        : null;
      const liveW = fam.weeklyRem !== null
        ? Math.max(0, Math.min(100, Math.round(lrW.expired ? 100 : fam.weeklyRem)))
        : null;
      const rpcFresh = Boolean(fam.lastRpcSyncAt > 0 && nowMs - fam.lastRpcSyncAt < 30 * 60 * 1000);
      return {
        weeklyRem: liveW,
        fiveHourRem: live5,
        weeklyRawRem: fam.weeklyRem,
        fiveHourRawRem: fam.fiveHourRem,
        weeklyEstimated: false,
        fiveHourEstimated: false,
        liveRpcSynced: rpcFresh,
        lastVerifiedAt: fam.lastVerifiedAt,
        weeklyReset: lrW.text,
        fiveHourReset: lr5.text,
        fiveHourWindowResetDetected: Boolean(lr5.expired),
        weeklyWindowResetDetected: Boolean(lrW.expired),
        updatedAt: fam.updatedAt,
        liveUpdatedAt: nowMs,
        calibrated: Boolean(fam.calibrated),
        tokensPer1Pct5h: Math.round(clampNum(fam.tokensPer1Pct5h, 25000, 1500000, def5)),
        tokensPer1PctWeekly: Math.round(clampNum(fam.tokensPer1PctWeekly, 100000, 6000000, defW)),
      };
    };
    const prevCached = quotaSummaryCache.value;
    const lightResult = {
      quotaRevision,
      accountEmail: store.accountEmail || "",
      families: {
        gemini: buildFastFamily("gemini"),
        claudeGpt: buildFastFamily("claudeGpt"),
      },
      activeChat: prevCached && prevCached.activeChat && prevCached.activeChat.chatKey === normActive ? prevCached.activeChat : null,
      chats: prevCached && Array.isArray(prevCached.chats) ? prevCached.chats : [],
      lightweight: true,
    };
    if (!hasCustomOpts) {
      quotaSummaryLightCache = { key: normActive, locale, at: nowMs, storeRef: store, prevCachedRef: prevCached, value: lightResult };
      return Object.assign({}, lightResult);
    }
    return lightResult;
  }

  const chats = loadStudioChats();
  const resetWmByFam = {
    gemini: Math.max(store.resetAt || 0, store.families.gemini.resetAt || 0),
    claudeGpt: Math.max(store.resetAt || 0, store.families.claudeGpt.resetAt || 0),
  };
  const minResetWm = Math.min(resetWmByFam.gemini, resetWmByFam.claudeGpt);
  const bounds = {
    gemini: getFamilyCycleBounds(store.families.gemini, nowMs),
    claudeGpt: getFamilyCycleBounds(store.families.claudeGpt, nowMs),
  };
  const sinceSnapCutoff = {
    gemini: {
      fiveHour: liveResetInfo.gemini.fiveHour.expired ? liveResetInfo.gemini.fiveHour.resetAtMs : (store.families.gemini.updatedAt || 0),
      weekly: liveResetInfo.gemini.weekly.expired ? liveResetInfo.gemini.weekly.resetAtMs : (store.families.gemini.updatedAt || 0),
    },
    claudeGpt: {
      fiveHour: liveResetInfo.claudeGpt.fiveHour.expired ? liveResetInfo.claudeGpt.fiveHour.resetAtMs : (store.families.claudeGpt.updatedAt || 0),
      weekly: liveResetInfo.claudeGpt.weekly.expired ? liveResetInfo.claudeGpt.weekly.resetAtMs : (store.families.claudeGpt.updatedAt || 0),
    },
  };
  const minCutoffMs = Math.min(bounds.gemini.weeklyStartMs, bounds.claudeGpt.weeklyStartMs, bounds.gemini.fiveHourStartMs, bounds.claudeGpt.fiveHourStartMs);
  const diskByChat = opts && opts.diskByChat instanceof Map ? opts.diskByChat : scanBrainTranscriptsQuota(minCutoffMs, minResetWm);

  const allKeys = new Set(Object.keys(chats));
  for (const k of diskByChat.keys()) allKeys.add(k);

  const familyTotals = {
    gemini: { unitsWeekly: 0, units5h: 0, unitsWeeklyBeforeSnap: 0, units5hBeforeSnap: 0, unitsWeeklySinceSnap: 0, units5hSinceSnap: 0 },
    claudeGpt: { unitsWeekly: 0, units5h: 0, unitsWeeklyBeforeSnap: 0, units5hBeforeSnap: 0, unitsWeeklySinceSnap: 0, units5hSinceSnap: 0 },
  };
  const chatMeta = new Map();

  for (const key of allKeys) {
    if (!key || key === "__new__") continue;
    const rec = chats[key] ? sanitizeChatRecord(chats[key]) : defaultChatRecord("");
    const disk = diskByChat.get(key) || null;
    const modelName = (rec.telemetry && rec.telemetry.modelName) || (rec.quota.claudeGpt.lastModel) || (rec.quota.gemini.lastModel) || (disk && disk.lastModel) || "";
    const diskLastFam = disk && disk.steps.length > 0 ? disk.steps[disk.steps.length - 1].family : "";
    const hasCla = rec.quota.claudeGpt.turns > 0 || (modelName && classifyModelFamily(modelName) === "claudeGpt") || diskLastFam === "claudeGpt";
    const famWeight = Math.max(0.4, getModelQuotaWeight(modelName));

    const unitsWeeklyByFam = { gemini: 0, claudeGpt: 0 };
    const units5hByFam = { gemini: 0, claudeGpt: 0 };
    const turnsByFam = { gemini: 0, claudeGpt: 0 };
    const chatResetWmByFam = {
      gemini: Math.max(resetWmByFam.gemini, rec.quotaResetAt || 0),
      claudeGpt: Math.max(resetWmByFam.claudeGpt, rec.quotaResetAt || 0),
    };
    let lastStepTs = 0;

    if (disk) {
      const rawWByFam = { gemini: 0, claudeGpt: 0 };
      const raw5ByFam = { gemini: 0, claudeGpt: 0 };
      const rawWBeforeByFam = { gemini: 0, claudeGpt: 0 };
      const raw5BeforeByFam = { gemini: 0, claudeGpt: 0 };
      const rawWSinceByFam = { gemini: 0, claudeGpt: 0 };
      const raw5SinceByFam = { gemini: 0, claudeGpt: 0 };
      const stepsWByFam = { gemini: 0, claudeGpt: 0 };
      const steps5ByFam = { gemini: 0, claudeGpt: 0 };
      for (let i = 0; i < disk.steps.length; i += 1) {
        const stp = disk.steps[i];
        const fam = stp.family === "claudeGpt" ? "claudeGpt" : "gemini";
        if (stp.ts < chatResetWmByFam[fam]) continue;
        const famBounds = bounds[fam];
        const snapCut = sinceSnapCutoff[fam];
        const stpW = (typeof stp.weight === "number" && Number.isFinite(stp.weight) && stp.weight > 0) ? stp.weight : famWeight;
        const stpUnits = Math.round(stp.units * stpW);
        if (stp.ts >= famBounds.weeklyStartMs) {
          rawWByFam[fam] += stpUnits;
          stepsWByFam[fam] += 1;
          if (stp.ts > lastStepTs) lastStepTs = stp.ts;
          if (snapCut.weekly > 0) {
            if (stp.ts > snapCut.weekly) rawWSinceByFam[fam] += stpUnits;
            else rawWBeforeByFam[fam] += stpUnits;
          }
        }
        if (stp.ts >= famBounds.fiveHourStartMs) {
          raw5ByFam[fam] += stpUnits;
          steps5ByFam[fam] += 1;
          if (stp.ts > lastStepTs) lastStepTs = stp.ts;
          if (snapCut.fiveHour > 0) {
            if (stp.ts > snapCut.fiveHour) raw5SinceByFam[fam] += stpUnits;
            else raw5BeforeByFam[fam] += stpUnits;
          }
        }
      }
      for (const fam of ["gemini", "claudeGpt"]) {
        unitsWeeklyByFam[fam] = rawWByFam[fam];
        units5hByFam[fam] = raw5ByFam[fam];
        familyTotals[fam].unitsWeeklyBeforeSnap += rawWBeforeByFam[fam];
        familyTotals[fam].units5hBeforeSnap += raw5BeforeByFam[fam];
        familyTotals[fam].unitsWeeklySinceSnap += rawWSinceByFam[fam];
        familyTotals[fam].units5hSinceSnap += raw5SinceByFam[fam];
        const recTurnsValid = (rec.quota[fam].lastTurnAt || 0) >= chatResetWmByFam[fam] ? (rec.quota[fam].turns || 0) : 0;
        turnsByFam[fam] = Math.max(recTurnsValid, stepsWByFam[fam], steps5ByFam[fam]);
      }
    } else {
      for (const fam of ["gemini", "claudeGpt"]) {
        const fqFam = rec.quota[fam];
        const famBounds = bounds[fam];
        const famResetWm = chatResetWmByFam[fam];
        const recFresh = (fqFam.lastTurnAt || 0) >= famResetWm;
        unitsWeeklyByFam[fam] = recFresh && (fqFam.lastTurnAt || 0) >= famBounds.weeklyStartMs ? (fqFam.weightedTokens || 0) : 0;
        const recent = Array.isArray(fqFam.recentTurns) ? fqFam.recentTurns : [];
        for (let i = 0; i < recent.length; i += 1) {
          if (recent[i].ts >= famBounds.fiveHourStartMs && recent[i].ts >= famResetWm) {
            units5hByFam[fam] += recent[i].wt || 0;
          }
        }
        turnsByFam[fam] = recFresh ? (fqFam.turns || 0) : 0;
      }
    }

    for (const fam of ["gemini", "claudeGpt"]) {
      familyTotals[fam].unitsWeekly += unitsWeeklyByFam[fam];
      familyTotals[fam].units5h += units5hByFam[fam];
    }
    const turns = turnsByFam.gemini + turnsByFam.claudeGpt;
    const resolvedPrimaryFamily =
      unitsWeeklyByFam.claudeGpt > unitsWeeklyByFam.gemini ||
      units5hByFam.claudeGpt > units5hByFam.gemini ||
      (unitsWeeklyByFam.claudeGpt === unitsWeeklyByFam.gemini &&
        units5hByFam.claudeGpt === units5hByFam.gemini &&
        hasCla &&
        (rec.quota.claudeGpt.lastTurnAt >= rec.quota.gemini.lastTurnAt || diskLastFam === "claudeGpt"))
        ? "claudeGpt"
        : "gemini";
    chatMeta.set(key, { rec, disk, lastStepTs, chatResetWmByFam, modelName, primaryFamily: resolvedPrimaryFamily, unitsWeeklyByFam, units5hByFam, turnsByFam, turns });
  }

  const rates = {};
  for (const famId of ["gemini", "claudeGpt"]) {
    const fam = store.families[famId];
    const totW = familyTotals[famId].unitsWeekly;
    const tot5 = familyTotals[famId].units5h;
    const calW = familyTotals[famId].unitsWeeklyBeforeSnap;
    const cal5 = familyTotals[famId].units5hBeforeSnap;
    const effW = fam.weeklyRem !== null ? (liveResetInfo[famId].weekly.expired ? 100 : fam.weeklyRem) : null;
    const eff5 = fam.fiveHourRem !== null ? (liveResetInfo[famId].fiveHour.expired ? 100 : fam.fiveHourRem) : null;
    const usedW = effW !== null ? Math.max(0, 100 - effW) : null;
    const used5 = eff5 !== null ? Math.max(0, 100 - eff5) : null;
    const def5 = famId === "claudeGpt" ? 45000 : 60000;
    const defW = famId === "claudeGpt" ? 200000 : 260000;
    const priorW = Math.round(clampNum(fam.tokensPer1PctWeekly, 100000, 6000000, defW));
    const prior5 = Math.round(clampNum(fam.tokensPer1Pct5h, 25000, 1500000, def5));

    let impliedW = priorW;
    if (usedW !== null && usedW >= 1 && calW > 0) {
      const rawW = calW / usedW;
      if (rawW >= 90000) {
        const confW = Math.min(1, usedW / 12);
        impliedW = Math.round(clampNum(priorW * (1 - confW) + rawW * confW, 100000, 6000000, priorW));
      }
    }

    let implied5 = fam.calibrated
      ? prior5
      : Math.round(clampNum(Math.max(35000, impliedW * 0.24), 25000, 1500000, prior5));
    if (used5 !== null && used5 >= 1 && cal5 > 0) {
      const raw5 = cal5 / used5;
      if (raw5 >= 22000) {
        const conf5 = Math.min(1, used5 / 12);
        implied5 = Math.round(clampNum(prior5 * (1 - conf5) + raw5 * conf5, 25000, 1500000, prior5));
      }
    }

    rates[famId] = {
      usedWeeklyReal: usedW,
      used5hReal: used5,
      totW,
      tot5,
      unitsPer1PctWeekly: impliedW,
      unitsPer1Pct5h: implied5,
      calibrated: Boolean(fam.calibrated || (usedW !== null && totW > 0) || (used5 !== null && tot5 > 0)),
    };
  }

  const rows = [];
  let activeChatSummary = null;
  for (const [key, info] of chatMeta.entries()) {
    const { rec, disk, lastStepTs, chatResetWmByFam, modelName, primaryFamily, unitsWeeklyByFam, units5hByFam, turnsByFam, turns } = info;
    const computeFamStats = (famId) => {
      const rateInfo = rates[famId];
      const fq = rec.quota[famId];
      const famBounds = bounds[famId];
      const famResetWm = chatResetWmByFam[famId] || 0;
      const uW = unitsWeeklyByFam[famId] || 0;
      const u5 = units5hByFam[famId] || 0;
      const obsWeeklyValid = (fq.lastTurnAt || 0) >= famResetWm && (fq.lastTurnAt || 0) >= famBounds.weeklyStartMs;
      const obs5hValid = (fq.lastTurnAt || 0) >= famResetWm && (fq.lastTurnAt || 0) >= famBounds.fiveHourStartMs;
      let wPct = 0;
      if (rateInfo.usedWeeklyReal !== null && rateInfo.totW > 0 && uW > 0) {
        wPct = toQuotaPct(rateInfo.usedWeeklyReal * (uW / rateInfo.totW));
      } else if (uW > 0) {
        wPct = toQuotaPct(uW / Math.max(20000, rateInfo.unitsPer1PctWeekly));
      }
      if (obsWeeklyValid && fq.observedWeeklyPct > wPct) wPct = fq.observedWeeklyPct;
      if (rateInfo.usedWeeklyReal !== null) {
        wPct = toQuotaPct(Math.min(rateInfo.usedWeeklyReal, wPct));
      }

      let f5wPct = 0;
      if (rateInfo.used5hReal !== null && rateInfo.tot5 > 0 && u5 > 0) {
        f5wPct = toQuotaPct(rateInfo.used5hReal * (u5 / rateInfo.tot5));
      } else if (u5 > 0) {
        f5wPct = toQuotaPct(u5 / Math.max(8000, rateInfo.unitsPer1Pct5h));
      }
      let f5Pct = Math.max(f5wPct, obs5hValid ? (fq.observedFiveHourPct || 0) : 0);
      if (rateInfo.used5hReal !== null) {
        f5wPct = toQuotaPct(Math.min(rateInfo.used5hReal, f5wPct));
        f5Pct = toQuotaPct(Math.min(rateInfo.used5hReal, f5Pct));
      }
      return {
        fiveHourPct: toQuotaPct(f5Pct),
        fiveHourWindowPct: toQuotaPct(Math.min(100, f5wPct)),
        weeklyPct: toQuotaPct(Math.min(100, wPct)),
        turns: turnsByFam[famId] || 0,
      };
    };

    const gemStats = computeFamStats("gemini");
    const claStats = computeFamStats("claudeGpt");
    const primaryStats = primaryFamily === "claudeGpt" ? claStats : gemStats;
    const rateInfo = rates[primaryFamily];
    const famState = store.families[primaryFamily];
    const fq = rec.quota[primaryFamily];

    const weeklyPct = primaryStats.weeklyPct;
    const fiveHourWindowPct = primaryStats.fiveHourWindowPct;
    const fiveHourPct = primaryStats.fiveHourPct;
    const unitsWeeklyTotal = (unitsWeeklyByFam.gemini || 0) + (unitsWeeklyByFam.claudeGpt || 0);
    const units5hTotal = (units5hByFam.gemini || 0) + (units5hByFam.claudeGpt || 0);

    const hasActivity = turns > 0 || unitsWeeklyTotal > 0 || units5hTotal > 0 || gemStats.fiveHourPct > 0 || gemStats.weeklyPct > 0 || claStats.fiveHourPct > 0 || claStats.weeklyPct > 0;
    const displayTitle = rec.title || (disk && disk.titleGuess) || modelName || key.slice(0, 12);
    const updatedAt = Math.max(rec.updatedAt || 0, lastStepTs || (disk && disk.lastTs) || 0, fq.lastTurnAt || 0, rec.quota.gemini.lastTurnAt || 0, rec.quota.claudeGpt.lastTurnAt || 0);
    const item = {
      chatKey: key,
      title: displayTitle,
      modelName,
      primaryFamily,
      turns,
      weightedTokens: Math.max(unitsWeeklyTotal, (rec.quota.gemini.weightedTokens || 0) + (rec.quota.claudeGpt.weightedTokens || 0)),
      fiveHourPct,
      fiveHourWindowPct,
      weeklyPct,
      calibrated: rateInfo.calibrated || Boolean(famState.calibrated),
      updatedAt,
      gemini: { fiveHourPct: gemStats.fiveHourPct, weeklyPct: gemStats.weeklyPct, turns: gemStats.turns },
      claudeGpt: { fiveHourPct: claStats.fiveHourPct, weeklyPct: claStats.weeklyPct, turns: claStats.turns },
    };
    if (key === normActive) {
      activeChatSummary = item;
    }
    if (hasActivity || key === normActive) {
      rows.push(item);
    }
  }

  rows.sort((a, b) => {
    const scoreA = a.fiveHourWindowPct * 3 + a.weeklyPct + (a.chatKey === normActive ? 0.0001 : 0);
    const scoreB = b.fiveHourWindowPct * 3 + b.weeklyPct + (b.chatKey === normActive ? 0.0001 : 0);
    if (Math.abs(scoreB - scoreA) > 0.0005) return scoreB - scoreA;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });

  const buildFamilyDisplay = (famId) => {
    const fam = store.families[famId];
    const r = rates[famId];
    const lr5 = liveResetInfo[famId].fiveHour;
    const lrW = liveResetInfo[famId].weekly;

    // Strictly display REAL official Antigravity percentages — ZERO local guesses or synthetic decrements.
    // Only auto-reset to 100% when the official Antigravity countdown timer genuinely expires.
    const live5 = fam.fiveHourRem !== null
      ? Math.max(0, Math.min(100, Math.round(lr5.expired ? 100 : fam.fiveHourRem)))
      : null;
    const liveW = fam.weeklyRem !== null
      ? Math.max(0, Math.min(100, Math.round(lrW.expired ? 100 : fam.weeklyRem)))
      : null;
    const rpcFresh = Boolean(fam.lastRpcSyncAt > 0 && nowMs - fam.lastRpcSyncAt < 30 * 60 * 1000);
    return {
      weeklyRem: liveW,
      fiveHourRem: live5,
      weeklyRawRem: fam.weeklyRem,
      fiveHourRawRem: fam.fiveHourRem,
      weeklyEstimated: false,
      fiveHourEstimated: false,
      liveRpcSynced: rpcFresh,
      lastVerifiedAt: fam.lastVerifiedAt,
      weeklyReset: lrW.text,
      fiveHourReset: lr5.text,
      fiveHourWindowResetDetected: Boolean(lr5.expired),
      weeklyWindowResetDetected: Boolean(lrW.expired),
      updatedAt: fam.updatedAt,
      liveUpdatedAt: nowMs,
      calibrated: r.calibrated,
      tokensPer1Pct5h: r.unitsPer1Pct5h,
      tokensPer1PctWeekly: r.unitsPer1PctWeekly,
    };
  };

  const result = {
    quotaRevision,
    accountEmail: store.accountEmail || "",
    families: {
      gemini: buildFamilyDisplay("gemini"),
      claudeGpt: buildFamilyDisplay("claudeGpt"),
    },
    activeChat: activeChatSummary,
    chats: rows.slice(0, 40),
  };
  if (!opts || opts.cacheResult === true) {
    quotaSummaryCache = { key: normActive, locale, at: nowMs, value: result };
    quotaSummaryLightCache.at = 0;
    return Object.assign({}, result);
  }
  return result;
}

function applyQuotaDropForWindow(famId, dropPct, pendingMap, chats, activeChatKey, isWeekly) {
  let totalPending = 0;
  for (const k of Object.keys(pendingMap)) {
    totalPending += Number(pendingMap[k]) || 0;
  }
  const obsKey = isWeekly ? "observedWeeklyPct" : "observedFiveHourPct";
  if (totalPending > 0) {
    for (const k of Object.keys(pendingMap)) {
      const wt = Number(pendingMap[k]) || 0;
      if (wt <= 0) continue;
      if (!chats[k]) chats[k] = defaultChatRecord("");
      chats[k] = sanitizeChatRecord(chats[k]);
      const share = dropPct * (wt / totalPending);
      chats[k].quota[famId][obsKey] = toQuotaPct(chats[k].quota[famId][obsKey] + share);
    }
    return { distributed: true, totalPending };
  }
  if (activeChatKey && activeChatKey !== "__new__") {
    if (!chats[activeChatKey]) chats[activeChatKey] = defaultChatRecord("");
    chats[activeChatKey] = sanitizeChatRecord(chats[activeChatKey]);
    chats[activeChatKey].quota[famId][obsKey] = toQuotaPct(chats[activeChatKey].quota[famId][obsKey] + dropPct);
  }
  return { distributed: false, totalPending: 0 };
}

let patchMetaCache = { path: "", ino: -1, mtimeMs: -1, ctimeMs: -1, size: -1, value: null, missing: false };

function getPatchMeta() {
  for (const name of ["rudex-patch-meta.json", "ru-patch-meta.json"]) {
    try {
      const p = path.join(__dirname, "..", name);
      const st = fs.statSync(p);
      if (
        patchMetaCache.path === p &&
        !patchMetaCache.missing &&
        patchMetaCache.ino === st.ino &&
        patchMetaCache.mtimeMs === st.mtimeMs &&
        patchMetaCache.ctimeMs === st.ctimeMs &&
        patchMetaCache.size === st.size
      ) {
        return patchMetaCache.value && typeof patchMetaCache.value === "object"
          ? Object.assign({}, patchMetaCache.value)
          : patchMetaCache.value;
      }
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      patchMetaCache = { path: p, ino: st.ino, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, size: st.size, value: parsed, missing: false };
      return parsed && typeof parsed === "object" ? Object.assign({}, parsed) : parsed;
    } catch {}
  }
  patchMetaCache = { path: "", ino: -1, mtimeMs: -1, ctimeMs: -1, size: -1, value: null, missing: true };
  return null;
}

function getStudioState(activeChatKey, opts) {
  const settings = loadStudioSettings();
  const store = loadStudioChatsStore();
  const normKey = normalizeChatKey(activeChatKey || lastActiveChatKey);
  const lightweightQuota = Boolean(opts && opts.lightweightQuota === true);
  let personaFileExists = false;
  if (normKey === "__new__") {
    const p = store.pendingNewChatPersona;
    personaFileExists = Boolean(p && p.enabled && !p.claimedBy && typeof p.text === "string" && p.text.trim());
  } else if (store.chats && store.chats[normKey]) {
    const rec = store.chats[normKey];
    personaFileExists = Boolean(rec && rec.personaEnabled && typeof rec.personaText === "string" && rec.personaText.trim());
  }
  const hostCtxInd = getHostContextIndicatorState();
  const result = {
    locale: getLocale(),
    settings,
    appZoomSupported: true,
    nativeContextIndicatorHost: Boolean(hostCtxInd && hostCtxInd.enabled),
    nativeContextIndicatorSource: (hostCtxInd && hostCtxInd.source) || "default",
    personaFileExists,
    personaFilePath: getStudioChatsPath(),
    patchMeta: getPatchMeta(),
    quotaSummary: buildQuotaSummary(activeChatKey || lastActiveChatKey, false, lightweightQuota ? { lightweight: true } : undefined),
    quotaAlerts: getPublicQuotaAlerts(),
  };
  return result;
}

function resolveSafeMediaFile(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if ((parsed.protocol !== "agy-media:" && parsed.protocol !== "rudex-media:") || parsed.hostname !== "local") return null;
  let decoded = "";
  try {
    decoded = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  } catch {
    return null;
  }
  if (!decoded || decoded.includes("/") || decoded.includes("\\") || decoded.includes("..")) return null;
  if (!SAFE_MEDIA_FILE_RE.test(decoded)) return null;
  const ext = path.extname(decoded).toLowerCase();
  const mime = STUDIO_MEDIA_MIMES[ext];
  if (!mime) return null;
  const mediaDir = path.resolve(getStudioMediaDir());
  const fullPath = path.resolve(mediaDir, decoded);
  if (!fullPath.startsWith(mediaDir + path.sep)) return null;
  try {
    const lst = fs.lstatSync(fullPath);
    if (lst.isSymbolicLink() || !lst.isFile()) return null;
    const realDir = fs.realpathSync(mediaDir);
    const realFile = fs.realpathSync(fullPath);
    if (!isPathWithinCanonicalDir(realFile, realDir) || realFile === realDir) return null;
    const st = fs.statSync(realFile);
    if (!st.isFile()) return null;
    return { fileName: decoded, fullPath: realFile, mime, size: st.size };
  } catch {
    return null;
  }
}

function fileSliceToWebStream(fullPath, start, end) {
  const CHUNK_SIZE = 64 * 1024;
  let fh = null;
  let pos = Math.max(0, start);
  const limit = end;

  async function closeHandle() {
    if (fh) {
      const ref = fh;
      fh = null;
      try { await ref.close(); } catch {}
    }
  }

  return new ReadableStream({
    async start() {
      fh = await fs.promises.open(fullPath, "r");
    },
    async pull(controller) {
      try {
        if (!fh || pos > limit) {
          await closeHandle();
          controller.close();
          return;
        }
        const toRead = Math.min(CHUNK_SIZE, limit - pos + 1);
        const buf = Buffer.allocUnsafe(toRead);
        const res = await fh.read(buf, 0, toRead, pos);
        if (!res || res.bytesRead <= 0) {
          await closeHandle();
          controller.close();
          return;
        }
        pos += res.bytesRead;
        controller.enqueue(new Uint8Array(buf.buffer, buf.byteOffset, res.bytesRead));
        if (pos > limit) {
          await closeHandle();
          controller.close();
        }
      } catch (err) {
        await closeHandle();
        controller.error(err);
      }
    },
    async cancel() {
      await closeHandle();
    },
  });
}

function handleStudioMediaProtocolRequest(request) {
  const method = request && request.method ? String(request.method).toUpperCase() : "GET";
  if (method !== "GET" && method !== "HEAD") {
    return new Response(null, { status: 405 });
  }
  const resolved = resolveSafeMediaFile(request ? request.url : "");
  if (!resolved) {
    return new Response(null, { status: 404 });
  }
  const { fullPath, mime, size } = resolved;
  const baseHeaders = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-cache",
  };
  const rangeHeader = request.headers && typeof request.headers.get === "function" ? request.headers.get("range") : null;
  if (rangeHeader && size > 0) {
    const m = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader).trim());
    if (m) {
      if (!m[1] && !m[2]) {
        return new Response(null, { status: 416, headers: Object.assign({}, baseHeaders, { "Content-Range": "bytes */" + size }) });
      }
      let start = m[1] ? parseInt(m[1], 10) : 0;
      let end = m[2] ? parseInt(m[2], 10) : size - 1;
      if (!m[1] && m[2]) {
        const suffix = parseInt(m[2], 10);
        start = Math.max(0, size - suffix);
        end = size - 1;
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start >= size || start > end) {
        return new Response(null, { status: 416, headers: Object.assign({}, baseHeaders, { "Content-Range": "bytes */" + size }) });
      }
      end = Math.min(size - 1, end);
      const len = end - start + 1;
      const rangeHeaders = Object.assign({}, baseHeaders, {
        "Content-Range": "bytes " + start + "-" + end + "/" + size,
        "Content-Length": String(len),
      });
      return new Response(method === "HEAD" ? null : fileSliceToWebStream(fullPath, start, end), {
        status: 206,
        headers: rangeHeaders,
      });
    }
  }
  const fullHeaders = Object.assign({}, baseHeaders, { "Content-Length": String(size) });
  if (method === "HEAD") {
    return new Response(null, { status: 200, headers: fullHeaders });
  }
  if (size === 0) {
    return new Response(Buffer.alloc(0), { status: 200, headers: fullHeaders });
  }
  return new Response(fileSliceToWebStream(fullPath, 0, size - 1), {
    status: 200,
    headers: fullHeaders,
  });
}

function parseLoopbackHttpOrigin(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return "";
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    if (u.username || u.password) return "";
    const host = String(u.hostname || "").toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost") return "";
    return u.origin;
  } catch {
    return "";
  }
}

function clearCancelledMainJsEntry(wcId) {
  const prev = cancelledMainJsByWcId.get(wcId);
  if (prev && prev.timer) {
    try { clearTimeout(prev.timer); } catch {}
  }
  cancelledMainJsByWcId.delete(wcId);
}

function getKnownHostLsPort() {
  try {
    const ls = require("./languageServer");
    if (ls && typeof ls.getLsPort === "function") {
      const p = Number(ls.getLsPort());
      if (Number.isInteger(p) && p > 0 && p <= 65535) return String(p);
    }
  } catch {}
  return "";
}

function parseEligibleHubBundleOrigin(rawUrl) {
  const orig = parseLoopbackHttpOrigin(rawUrl);
  if (!orig) return "";
  try {
    const u = new URL(rawUrl);
    const lsPort = getKnownHostLsPort();
    if (lsPort && String(u.port || "") !== lsPort) return "";
    return orig;
  } catch {
    return "";
  }
}

function attachHubBundleNavTracker(wc, defSess) {
  if (!wc || typeof wc.id !== "number" || watchedHubBundleWcIds.has(wc.id)) return;
  try {
    if (wc.isDestroyed && wc.isDestroyed()) return;
    if (typeof wc.getType === "function" && wc.getType() === "webview") return;
    if (defSess && wc.session && wc.session !== defSess) return;
  } catch {
    return;
  }
  watchedHubBundleWcIds.add(wc.id);
  const wcId = wc.id;
  try {
    const curOrig = typeof wc.getURL === "function" ? parseEligibleHubBundleOrigin(wc.getURL()) : "";
    if (curOrig) hubBundleOriginByWcId.set(wcId, curOrig);
  } catch {}
  if (typeof wc.on === "function") {
    wc.on("did-start-navigation", (ev, urlArg, isInPlaceArg, isMainFrameArg) => {
      const navUrl = typeof urlArg === "string" && urlArg ? urlArg : (ev && typeof ev.url === "string" ? ev.url : "");
      const isMain = typeof isMainFrameArg === "boolean" ? isMainFrameArg : Boolean(ev && ev.isMainFrame);
      const isSameDoc = typeof isInPlaceArg === "boolean" ? isInPlaceArg : Boolean(ev && ev.isSameDocument);
      if (!isMain || isSameDoc) return;
      clearCancelledMainJsEntry(wcId);
      const orig = parseEligibleHubBundleOrigin(navUrl);
      if (orig) hubBundleOriginByWcId.set(wcId, orig);
      else hubBundleOriginByWcId.delete(wcId);
    });
  }
  if (typeof wc.once === "function") {
    wc.once("destroyed", () => {
      watchedHubBundleWcIds.delete(wcId);
      hubBundleOriginByWcId.delete(wcId);
      clearCancelledMainJsEntry(wcId);
    });
  }
}

function matchElectronUrlPattern(pattern, targetUrl) {
  if (typeof pattern !== "string" || typeof targetUrl !== "string") return false;
  if (pattern === "<all_urls>" || pattern === "*://*/*") return true;
  try {
    const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    return new RegExp(`^${esc}$`, "i").test(targetUrl);
  } catch {
    return true;
  }
}

function registerHubBundleInterceptor() {
  if (hubBundleInterceptorRegistered) return true;
  const defSess = session && session.defaultSession;
  if (!defSess || !defSess.webRequest || typeof defSess.webRequest.onBeforeRequest !== "function") {
    return false;
  }
  hubBundleInterceptorRegistered = true;
  const HUB_MAIN_JS_PATTERNS = [
    "https://127.0.0.1:*/main.js*",
    "http://127.0.0.1:*/main.js*",
    "https://localhost:*/main.js*",
    "http://localhost:*/main.js*",
  ];
  try {
    if (webContents && typeof webContents.getAllWebContents === "function") {
      for (const wc of webContents.getAllWebContents()) {
        attachHubBundleNavTracker(wc, defSess);
      }
    }
    if (app && typeof app.on === "function") {
      app.on("web-contents-created", (_ev, wc) => {
        attachHubBundleNavTracker(wc, defSess);
      });
    }
    const wr = defSess.webRequest;
    const rawOnBeforeReq = typeof wr.__rudexRawOnBeforeRequest === "function"
      ? wr.__rudexRawOnBeforeRequest
      : wr.onBeforeRequest.bind(wr);
    let hostEntry = wr.__rudexHostOnBeforeRequestEntry || null;

    const delegateToHostOrPass = (details, callback) => {
      const entry = hostEntry;
      if (entry && typeof entry.listener === "function") {
        const urls = entry.filter && Array.isArray(entry.filter.urls) ? entry.filter.urls : null;
        const types = entry.filter && Array.isArray(entry.filter.types) ? entry.filter.types : null;
        const urlOk = !urls || urls.length === 0 || (details && typeof details.url === "string" && urls.some((p) => matchElectronUrlPattern(p, details.url)));
        const typeOk = !types || types.length === 0 || (details && types.includes(details.resourceType));
        if (urlOk && typeOk) {
          try {
            return entry.listener(details, callback);
          } catch {}
        }
      }
      return callback({});
    };

    const dispatcher = (details, callback) => {
      try {
        if (globalThis.__RUDEX_DISABLED__ === true) return delegateToHostOrPass(details, callback);
        if (!details || details.resourceType !== "script") return delegateToHostOrPass(details, callback);
        const wcId = details.webContentsId;
        if (typeof wcId !== "number" || wcId <= 0) return delegateToHostOrPass(details, callback);
        if (details.frame && details.frame.parent) return delegateToHostOrPass(details, callback);
        const u = new URL(details.url);
        if (u.pathname !== "/main.js" || u.searchParams.has("rudex_raw")) return delegateToHostOrPass(details, callback);
        const verifiedOrigin = parseLoopbackHttpOrigin(u.origin);
        const expectedOrigin = hubBundleOriginByWcId.get(wcId);
        if (!verifiedOrigin || !expectedOrigin || expectedOrigin !== verifiedOrigin) return delegateToHostOrPass(details, callback);
        clearCancelledMainJsEntry(wcId);
        const rawFallback = new URL(details.url);
        rawFallback.searchParams.set("rudex_raw", "1");
        const fallbackUrl = rawFallback.toString();
        const timer = setTimeout(() => {
          const cur = cancelledMainJsByWcId.get(wcId);
          if (!cur || cur.url !== details.url) return;
          cancelledMainJsByWcId.delete(wcId);
          hubBundleOriginByWcId.delete(wcId);
          try {
            const wc = webContents && typeof webContents.fromId === "function" ? webContents.fromId(wcId) : null;
            if (wc && (!wc.isDestroyed || !wc.isDestroyed()) && typeof wc.executeJavaScript === "function") {
              const js = `(()=>{try{var r=document.getElementById("root");if(r&&r.childNodes&&r.childNodes.length>0)return;var orig=null;var list=document.querySelectorAll("script[src]");for(var i=0;i<list.length;i++){var sr=String(list[i].getAttribute("src")||"");if(sr.indexOf("main.js")!==-1&&sr.indexOf("rudex_raw")===-1){orig=list[i];break;}}var s=document.createElement("script");if(orig){var tp=orig.getAttribute("type");if(tp)s.type=tp;var nc=orig.nonce||orig.getAttribute("nonce");if(nc)s.setAttribute("nonce",nc);var co=orig.getAttribute("crossorigin");if(co!==null)s.setAttribute("crossorigin",co);}s.src=${JSON.stringify(fallbackUrl)};(document.body||document.head||document.documentElement).appendChild(s);}catch(_e){}})();`;
              Promise.resolve(wc.executeJavaScript(js, false)).catch(() => {});
            }
          } catch {}
        }, 2500);
        if (timer && typeof timer.unref === "function") timer.unref();
        cancelledMainJsByWcId.set(wcId, { url: details.url, at: Date.now(), timer });
        return callback({ cancel: true });
      } catch {
        return delegateToHostOrPass(details, callback);
      }
    };

    const reinstallDispatcher = () => {
      if (!hostEntry || typeof hostEntry.listener !== "function") {
        rawOnBeforeReq({ urls: HUB_MAIN_JS_PATTERNS.slice() }, dispatcher);
        return;
      }
      const hf = hostEntry.filter;
      if (!hf || !Array.isArray(hf.urls) || hf.urls.length === 0) {
        rawOnBeforeReq(dispatcher);
        return;
      }
      const mergedUrls = Array.from(new Set(HUB_MAIN_JS_PATTERNS.concat(hf.urls)));
      const mergedFilter = { urls: mergedUrls };
      if (Array.isArray(hf.types) && hf.types.length > 0) {
        mergedFilter.types = Array.from(new Set(hf.types.concat(["script"])));
      }
      rawOnBeforeReq(mergedFilter, dispatcher);
    };

    reinstallDispatcher();

    // Preserve any subsequent host webRequest.onBeforeRequest registration by chaining cleanly instead of clobbering
    if (!wr.__rudexOnBeforeRequestWrapped) {
      wr.__rudexRawOnBeforeRequest = rawOnBeforeReq;
      wr.__rudexOnBeforeRequestWrapped = true;
      wr.onBeforeRequest = function rudexChainedOnBeforeRequest(filterOrListener, maybeListener) {
        if (typeof filterOrListener === "function" || filterOrListener === null) {
          hostEntry = typeof filterOrListener === "function" ? { filter: null, listener: filterOrListener } : null;
        } else {
          hostEntry = typeof maybeListener === "function" ? { filter: filterOrListener || null, listener: maybeListener } : null;
        }
        wr.__rudexHostOnBeforeRequestEntry = hostEntry;
        reinstallDispatcher();
      };
    }
  } catch (err) {
    hubBundleInterceptorRegistered = false;
    console.warn("[Rudex] Failed to register Hub main.js interceptor:", err && err.message ? err.message : err);
    return false;
  }
  return true;
}

function registerStudioMediaProtocol() {
  if (mediaProtocolRegistered) return;
  if (!protocol || typeof protocol.handle !== "function") return;
  mediaProtocolRegistered = true;
  protocol.handle("agy-media", handleStudioMediaProtocolRequest);
  registerHubBundleInterceptor();
}

function getFocusedOrFirstWindow() {
  try {
    if (BaseWindow && typeof BaseWindow.getFocusedWindow === "function") {
      const fw = BaseWindow.getFocusedWindow();
      if (fw && !fw.isDestroyed()) return fw;
    }
    if (BrowserWindow && typeof BrowserWindow.getFocusedWindow === "function") {
      const fw = BrowserWindow.getFocusedWindow();
      if (fw && !fw.isDestroyed()) return fw;
    }
    const list = getAllAppWindows();
    if (list.length > 0) return list.find((w) => !w.__isWebviewPopupWindow) || list[0];
  } catch {}
  return undefined;
}

function loadZipBuilderModule() {
  const candidates = [
    path.join(__dirname, "i18nData", "zip-builder.js"),
    path.join(__dirname, "zip-builder.js"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return require(p);
    }
  }
  throw new Error("zip-builder.js module not found");
}

function loadUpdaterCore() {
  const candidates = [
    path.join(__dirname, "i18nData", "updater-core.js"),
    path.join(__dirname, "updater-core.js"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return require(p);
    }
  }
  throw new Error("updater-core.js module not found");
}

let thinkingTranslatorInstance = null;
let thinkingTranslatorUrlUsed = "";
function loadThinkingTranslator() {
  const localUrl = sanitizeLocalTranslatorUrl(loadStudioSettings().thinkingTranslatorUrl);
  if (thinkingTranslatorInstance && thinkingTranslatorUrlUsed === localUrl) return thinkingTranslatorInstance;
  const candidates = [
    path.join(__dirname, "i18nData", "thinking-translator.js"),
    path.join(__dirname, "thinking-translator.js"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const mod = require(p);
      thinkingTranslatorInstance = mod.createThinkingTranslator(localUrl ? { localUrl } : {});
      thinkingTranslatorUrlUsed = localUrl;
      return thinkingTranslatorInstance;
    }
  }
  throw new Error("thinking-translator.js module not found");
}

function getUpdateStateCachePath() {
  return path.join(app.getPath("userData"), "agy_studio_update_state.json");
}

function sanitizeWhatsNewItems(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length && out.length < 6; i += 1) {
    const it = raw[i];
    if (typeof it === "string") {
      const t = it.replace(/\s+/g, " ").trim().slice(0, 120);
      if (t) out.push({ title: t, desc: "" });
    } else if (it && typeof it === "object") {
      const title = typeof it.title === "string" ? it.title.replace(/\s+/g, " ").trim().slice(0, 120) : "";
      const desc = typeof it.desc === "string" ? it.desc.replace(/\s+/g, " ").trim().slice(0, 220) : "";
      if (title) out.push({ title, desc });
    }
  }
  return out;
}

function sanitizePendingWhatsNew(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const version = typeof raw.version === "string" ? raw.version.trim().replace(/^v/i, "").slice(0, 32) : "";
  if (!version) return null;
  const fromVersion = typeof raw.fromVersion === "string" ? raw.fromVersion.trim().replace(/^v/i, "").slice(0, 32) : "";
  const rawUrl = typeof raw.htmlUrl === "string" ? raw.htmlUrl.trim().slice(0, 240) : "";
  const htmlUrl = /^https:\/\/github\.com\/Ivan0967pro\/Rudex\/releases\//i.test(rawUrl) ? rawUrl : "";
  return {
    version,
    fromVersion,
    items: sanitizeWhatsNewItems(raw.items),
    htmlUrl,
  };
}

function resolvePostUpdateWhatsNew(installedVersion, cache, opts) {
  const ver = String(installedVersion || "").trim().replace(/^v/i, "");
  const c = cache && typeof cache === "object" ? cache : {};
  const o = opts && typeof opts === "object" ? opts : {};
  const defaultUrl = ver ? `https://github.com/Ivan0967pro/Rudex/releases/tag/v${encodeURIComponent(ver)}` : "https://github.com/Ivan0967pro/Rudex/releases/latest";
  if (!ver) return { show: false, version: "", fromVersion: "", items: [], htmlUrl: defaultUrl, seedFresh: false };

  const seen = String(c.seenWhatsNewVersion || "").trim().replace(/^v/i, "");
  if (seen && seen === ver) {
    return { show: false, version: ver, fromVersion: "", items: [], htmlUrl: defaultUrl, seedFresh: false };
  }

  const pend = sanitizePendingWhatsNew(c.pendingWhatsNew);
  if (pend && pend.version === ver) {
    const fv = pend.fromVersion && pend.fromVersion !== ver ? pend.fromVersion : "";
    return {
      show: true,
      version: ver,
      fromVersion: fv,
      items: pend.items,
      htmlUrl: pend.htmlUrl || defaultUrl,
      seedFresh: false,
    };
  }

  const justFrom = String(c.justUpdatedFrom || "").trim().replace(/^v/i, "");
  if (justFrom && compareSemverSafe(ver, justFrom) > 0) {
    return { show: true, version: ver, fromVersion: justFrom, items: [], htmlUrl: defaultUrl, seedFresh: false };
  }

  const lastKnown = String(c.lastKnownVersion || "").trim().replace(/^v/i, "");
  if (lastKnown) {
    if (compareSemverSafe(ver, lastKnown) > 0) {
      return { show: true, version: ver, fromVersion: lastKnown, items: [], htmlUrl: defaultUrl, seedFresh: false };
    }
    return { show: false, version: ver, fromVersion: "", items: [], htmlUrl: defaultUrl, seedFresh: false };
  }

  // Upgrade from Rudex <= v6.2.0 (before lastKnownVersion tracking existed)
  const remVer = c.lastKnownRemote && typeof c.lastKnownRemote.version === "string"
    ? c.lastKnownRemote.version.trim().replace(/^v/i, "")
    : "";
  if (remVer && compareSemverSafe(ver, remVer) > 0) {
    return { show: true, version: ver, fromVersion: remVer, items: [], htmlUrl: defaultUrl, seedFresh: false };
  }
  if (o.hasExistingSettings === true) {
    return { show: true, version: ver, fromVersion: "", items: [], htmlUrl: defaultUrl, seedFresh: false };
  }

  // Brand-new first install: don't show "Updated!" card on day one
  return { show: false, version: ver, fromVersion: "", items: [], htmlUrl: defaultUrl, seedFresh: true };
}

let whatsNewSyncedForVersion = "";

function loadUpdateCache() {
  try {
    const p = getUpdateStateCachePath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      if (parsed && typeof parsed === "object") {
        return {
          etag: typeof parsed.etag === "string" ? parsed.etag : "",
          lastCheckedAt: toNonNegInt(parsed.lastCheckedAt),
          rateLimitedUntil: toNonNegInt(parsed.rateLimitedUntil),
          dismissedKey: typeof parsed.dismissedKey === "string" ? parsed.dismissedKey : "",
          dismissedUntil: toNonNegInt(parsed.dismissedUntil),
          lastKnownRemote: parsed.lastKnownRemote && typeof parsed.lastKnownRemote === "object" ? parsed.lastKnownRemote : null,
          seenWhatsNewVersion: typeof parsed.seenWhatsNewVersion === "string" ? parsed.seenWhatsNewVersion.trim().replace(/^v/i, "").slice(0, 32) : "",
          lastKnownVersion: typeof parsed.lastKnownVersion === "string" ? parsed.lastKnownVersion.trim().replace(/^v/i, "").slice(0, 32) : "",
          justUpdatedFrom: typeof parsed.justUpdatedFrom === "string" ? parsed.justUpdatedFrom.trim().replace(/^v/i, "").slice(0, 32) : "",
          pendingWhatsNew: sanitizePendingWhatsNew(parsed.pendingWhatsNew),
        };
      }
    }
  } catch {}
  return {
    etag: "",
    lastCheckedAt: 0,
    rateLimitedUntil: 0,
    dismissedKey: "",
    dismissedUntil: 0,
    lastKnownRemote: null,
    seenWhatsNewVersion: "",
    lastKnownVersion: "",
    justUpdatedFrom: "",
    pendingWhatsNew: null,
  };
}

function saveUpdateCache(cache) {
  try {
    writeJsonAtomic(getUpdateStateCachePath(), cache);
  } catch (err) {
    console.warn("[Rudex] Failed to persist update cache:", err && err.message ? err.message : err);
  }
}

function getInstalledRudexMeta() {
  const patchMeta = getPatchMeta() || {};
  let installMeta = {};
  let pluginJson = {};
  const rudexDir = path.join(getPluginsBaseDir(), "rudex");
  try {
    const mp = path.join(rudexDir, ".rudex-install-meta.json");
    if (fs.existsSync(mp)) installMeta = JSON.parse(fs.readFileSync(mp, "utf8")) || {};
  } catch {}
  try {
    const pp = path.join(rudexDir, "plugin.json");
    if (fs.existsSync(pp)) pluginJson = JSON.parse(fs.readFileSync(pp, "utf8")) || {};
  } catch {}

  const version = String(patchMeta.version || installMeta.version || pluginJson.version || "6.8.0");
  const patchMatchesInstall = !patchMeta.version || !installMeta.version || patchMeta.version === installMeta.version;
  const commitSha = String(
    patchMeta.commitSha || (patchMatchesInstall ? installMeta.commitSha : "") || ""
  );
  const commitShort = String(
    patchMeta.commitShort || (patchMatchesInstall ? installMeta.commitShort : "") || (commitSha ? commitSha.slice(0, 7) : "")
  );
  const commitDate = String(patchMeta.commitDate || (patchMatchesInstall ? installMeta.commitDate : "") || "");
  const patchedAt = String(patchMeta.patchedAt || installMeta.installedAt || "");
  return { version, commitSha, commitShort, commitDate, patchedAt };
}

function seedUpdateStateFromCacheIfNeeded() {
  if (updateStatusState.installed && (updateStatusState.lastCheckedAt > 0 || updateStatusState.remote)) return;
  const installed = getInstalledRudexMeta();
  updateStatusState.installed = installed;
  const cache = loadUpdateCache();
  if (cache.lastKnownRemote && updateStatusState.status === "idle") {
    try {
      const updaterCore = loadUpdaterCore();
      const avail = updaterCore.evaluateUpdateAvailability(installed, cache.lastKnownRemote);
      updateStatusState.lastCheckedAt = cache.lastCheckedAt || 0;
      updateStatusState.remote = cache.lastKnownRemote;
      updateStatusState.updateKey = avail.updateKey || "";
      updateStatusState.reason = avail.reason || "";
      updateStatusState.available = Boolean(avail.available);
      updateStatusState.status = avail.available ? "available" : "up-to-date";
    } catch {}
  }
}

function getPublicUpdateState() {
  seedUpdateStateFromCacheIfNeeded();
  const freshInstalled = getInstalledRudexMeta();
  const prevInst = updateStatusState.installed || {};
  if (
    freshInstalled.version !== prevInst.version ||
    freshInstalled.commitSha !== prevInst.commitSha
  ) {
    updateStatusState.installed = freshInstalled;
    if (updateStatusState.remote) {
      try {
        const updaterCore = loadUpdaterCore();
        const avail = updaterCore.evaluateUpdateAvailability(freshInstalled, updateStatusState.remote);
        updateStatusState.updateKey = avail.updateKey || "";
        updateStatusState.reason = avail.reason || "";
        updateStatusState.available = Boolean(avail.available);
        if (!["checking", "downloading", "verifying", "extracting", "installing", "restarting", "pending-restart"].includes(updateStatusState.status)) {
          updateStatusState.status = avail.available ? "available" : "up-to-date";
        }
      } catch {}
    }
  }
  const cache = loadUpdateCache();
  const instObj = updateStatusState.installed || getInstalledRudexMeta();
  const instVer = String((instObj && instObj.version) || "").trim().replace(/^v/i, "");
  let hasExistingSettings = false;
  if (!cache.lastKnownVersion && !cache.seenWhatsNewVersion) {
    try {
      const sp = typeof getStudioSettingsPath === "function"
        ? getStudioSettingsPath()
        : path.join(app.getPath("userData"), "agy_studio_settings.json");
      hasExistingSettings = Boolean(sp && fs.existsSync(sp));
    } catch {}
  }
  const wn = resolvePostUpdateWhatsNew(instVer, cache, { hasExistingSettings });
  if (instVer && whatsNewSyncedForVersion !== instVer && !globalThis.__RUDEX_DISABLED__ && !pluginRemovedLive) {
    let cacheDirty = false;
    if (wn.seedFresh) {
      cache.lastKnownVersion = instVer;
      cache.seenWhatsNewVersion = instVer;
      cacheDirty = true;
    } else if (wn.show && cache.lastKnownVersion !== instVer) {
      if (wn.fromVersion && !cache.justUpdatedFrom) cache.justUpdatedFrom = wn.fromVersion;
      cache.lastKnownVersion = instVer;
      cacheDirty = true;
    } else if (!wn.show && !cache.lastKnownVersion) {
      cache.lastKnownVersion = instVer;
      cacheDirty = true;
    }
    whatsNewSyncedForVersion = instVer;
    if (cacheDirty) saveUpdateCache(cache);
  }
  const busy = ["downloading", "verifying", "extracting", "installing", "restarting"].includes(updateStatusState.status);
  const dismissed =
    !busy &&
    Boolean(cache.dismissedKey && cache.dismissedKey === updateStatusState.updateKey && Date.now() < (cache.dismissedUntil || 0));
  return {
    status: updateStatusState.status,
    available: Boolean(updateStatusState.available),
    automatic: updateStatusState.automatic === true,
    dismissed,
    reason: updateStatusState.reason || "",
    updateKey: updateStatusState.updateKey || "",
    lastCheckedAt: updateStatusState.lastCheckedAt || 0,
    error: updateStatusState.error || "",
    installed: instObj,
    remote: updateStatusState.remote || null,
    whatsNew: {
      show: !busy && updateStatusState.status !== "pending-restart" && Boolean(wn.show),
      version: wn.version,
      fromVersion: wn.fromVersion,
      items: wn.items,
      htmlUrl: wn.htmlUrl,
    },
  };
}

const LIVE_WINDOW_TELEMETRY_ACTIVE_TTL_MS = 15000;
const LIVE_WINDOW_TELEMETRY_IDLE_TTL_MS = 10 * 60 * 1000;
const LIVE_WINDOW_TELEMETRY_BROADCAST_MS = 140;
const VALID_WINDOW_TELEMETRY_STATUSES = new Set(["idle", "thinking", "streaming", "done", "error"]);
const liveWindowTelemetry = new Map();
const liveWindowTelemetryHooked = new Set();
let windowTelemetryBroadcastTimer = null;
let windowTelemetryExpiryTimer = null;

function isActiveWindowTelemetryStatus(status) {
  return status === "thinking" || status === "streaming";
}

function sanitizeWindowTelemetryPayload(winId, raw, nowMs) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rawStatus = typeof src.status === "string" ? src.status.trim().toLowerCase() : "idle";
  const mappedStatus = rawStatus === "generating" ? "streaming" : rawStatus;
  const status = VALID_WINDOW_TELEMETRY_STATUSES.has(mappedStatus) ? mappedStatus : "idle";
  const rawChatKey = typeof src.chatKey === "string" ? src.chatKey.trim().slice(0, 160) : "";
  const chatTitle = typeof src.chatTitle === "string" ? src.chatTitle.replace(/\s+/g, " ").trim().slice(0, 140) : "";
  const model = typeof src.model === "string" ? src.model.replace(/\s+/g, " ").trim().slice(0, 96) : "";
  const tpsNum = Number(src.tps);
  const tps = Number.isFinite(tpsNum) && tpsNum > 0 ? Math.round(Math.min(99999, tpsNum) * 10) / 10 : 0;
  const tokNum = Number(src.outputTokens);
  const outputTokens = Number.isFinite(tokNum) && tokNum > 0 ? Math.round(Math.min(100000000, tokNum)) : 0;
  const thinkNum = Number(src.thinkingSec);
  const thinkingSec = Number.isFinite(thinkNum) && thinkNum > 0 ? Math.round(Math.min(86400, thinkNum) * 10) / 10 : 0;
  return {
    winId,
    chatKey: rawChatKey || "__new__",
    chatTitle,
    status,
    tps,
    outputTokens,
    thinkingSec,
    model,
    updatedAt: typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now(),
  };
}

function listLiveWindowTelemetry(nowMs) {
  const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
  const hasFromId = Boolean(webContents && typeof webContents.fromId === "function");
  const out = [];
  for (const [id, entry] of liveWindowTelemetry.entries()) {
    if (!entry) {
      liveWindowTelemetry.delete(id);
      liveWindowTelemetryHooked.delete(id);
      continue;
    }
    if (hasFromId) {
      let alive = false;
      try {
        const wc = webContents.fromId(id);
        alive = Boolean(wc && (typeof wc.isDestroyed !== "function" || !wc.isDestroyed()));
      } catch {
        alive = false;
      }
      if (!alive) {
        liveWindowTelemetry.delete(id);
        liveWindowTelemetryHooked.delete(id);
        continue;
      }
    }
    const age = now - (Number(entry.updatedAt) || 0);
    if (isActiveWindowTelemetryStatus(entry.status) && age > LIVE_WINDOW_TELEMETRY_ACTIVE_TTL_MS) {
      liveWindowTelemetry.delete(id);
      continue;
    }
    if (age > LIVE_WINDOW_TELEMETRY_IDLE_TTL_MS) {
      liveWindowTelemetry.delete(id);
      continue;
    }
    out.push(Object.assign({}, entry));
  }
  out.sort((a, b) => {
    const aAct = isActiveWindowTelemetryStatus(a.status) ? 1 : 0;
    const bAct = isActiveWindowTelemetryStatus(b.status) ? 1 : 0;
    if (aAct !== bAct) return bAct - aAct;
    return a.winId - b.winId;
  });
  return out;
}

function isTrustedBroadcastWebContents(wc) {
  try {
    if (!wc || (typeof wc.isDestroyed === "function" && wc.isDestroyed()) || typeof wc.send !== "function") {
      return false;
    }
    if (typeof wc.getType === "function") {
      const sType = String(wc.getType() || "").toLowerCase();
      if (sType === "webview" || sType === "remote") return false;
    }
    const defSess = session && session.defaultSession;
    if (defSess && wc.session && wc.session !== defSess) return false;
    if (typeof wc.getURL === "function") {
      const u = String(wc.getURL() || "").trim();
      const wcId = typeof wc.id === "number" ? wc.id : undefined;
      if (u && !isTrustedStudioIpcOrigin(u, wcId)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isAllowUnverifiedBranchConfigured() {
  try {
    const s = loadStudioSettings();
    return Boolean(s && (s.allowUnverifiedBranch === true || s.updateChannel === "dev"));
  } catch {
    return false;
  }
}

function parseRetryAfterMs(retryAfter) {
  const DEFAULT_MS = 15 * 60 * 1000;
  const MIN_MS = 60 * 1000;
  const MAX_MS = 6 * 60 * 60 * 1000;
  if (typeof retryAfter === "number" && Number.isFinite(retryAfter) && retryAfter > 0) {
    const ms = retryAfter > 1e11 ? retryAfter - Date.now() : retryAfter * 1000;
    return Math.max(MIN_MS, Math.min(MAX_MS, Math.round(ms)));
  }
  if (typeof retryAfter === "string" && retryAfter.trim()) {
    const raw = retryAfter.trim();
    if (/^\d+$/.test(raw)) {
      return Math.max(MIN_MS, Math.min(MAX_MS, parseInt(raw, 10) * 1000));
    }
    const parsedTs = Date.parse(raw);
    if (Number.isFinite(parsedTs)) {
      return Math.max(MIN_MS, Math.min(MAX_MS, parsedTs - Date.now()));
    }
  }
  return DEFAULT_MS;
}

function broadcastWindowTelemetryNow(nowMs) {
  if (windowTelemetryBroadcastTimer) {
    clearTimeout(windowTelemetryBroadcastTimer);
    windowTelemetryBroadcastTimer = null;
  }
  const snapshot = listLiveWindowTelemetry(nowMs);
  try {
    const all = webContents && typeof webContents.getAllWebContents === "function" ? webContents.getAllWebContents() : [];
    for (const wc of all) {
      if (isTrustedBroadcastWebContents(wc)) {
        wc.send("agy-studio:windows-telemetry-changed", snapshot);
      }
    }
  } catch {}
  armWindowTelemetryExpiryTimer();
  return snapshot;
}

function scheduleBroadcastWindowTelemetry(immediate) {
  if (immediate) {
    broadcastWindowTelemetryNow();
    return;
  }
  if (windowTelemetryBroadcastTimer) return;
  windowTelemetryBroadcastTimer = setTimeout(() => {
    windowTelemetryBroadcastTimer = null;
    broadcastWindowTelemetryNow();
  }, LIVE_WINDOW_TELEMETRY_BROADCAST_MS);
  if (windowTelemetryBroadcastTimer && typeof windowTelemetryBroadcastTimer.unref === "function") {
    windowTelemetryBroadcastTimer.unref();
  }
}

function armWindowTelemetryExpiryTimer() {
  if (windowTelemetryExpiryTimer) {
    clearTimeout(windowTelemetryExpiryTimer);
    windowTelemetryExpiryTimer = null;
  }
  let soonestActiveExpiry = Infinity;
  const now = Date.now();
  for (const entry of liveWindowTelemetry.values()) {
    if (entry && isActiveWindowTelemetryStatus(entry.status)) {
      const due = (Number(entry.updatedAt) || now) + LIVE_WINDOW_TELEMETRY_ACTIVE_TTL_MS - now;
      if (due < soonestActiveExpiry) soonestActiveExpiry = due;
    }
  }
  if (!Number.isFinite(soonestActiveExpiry)) return;
  const delayMs = Math.max(250, Math.min(LIVE_WINDOW_TELEMETRY_ACTIVE_TTL_MS + 100, Math.ceil(soonestActiveExpiry) + 50));
  windowTelemetryExpiryTimer = setTimeout(() => {
    windowTelemetryExpiryTimer = null;
    const before = liveWindowTelemetry.size;
    const snap = listLiveWindowTelemetry(Date.now());
    if (snap.length !== before) {
      broadcastWindowTelemetryNow();
    } else {
      armWindowTelemetryExpiryTimer();
    }
  }, delayMs);
  if (windowTelemetryExpiryTimer && typeof windowTelemetryExpiryTimer.unref === "function") {
    windowTelemetryExpiryTimer.unref();
  }
}

function clearLiveWindowTelemetryRegistry() {
  if (windowTelemetryBroadcastTimer) {
    clearTimeout(windowTelemetryBroadcastTimer);
    windowTelemetryBroadcastTimer = null;
  }
  if (windowTelemetryExpiryTimer) {
    clearTimeout(windowTelemetryExpiryTimer);
    windowTelemetryExpiryTimer = null;
  }
  liveWindowTelemetry.clear();
  liveWindowTelemetryHooked.clear();
}

function broadcastQuotaSummary(summary) {
  if (!summary || typeof summary !== "object") return;
  try {
    for (const wc of webContents.getAllWebContents()) {
      if (isTrustedBroadcastWebContents(wc)) {
        wc.send("agy-studio:quota-updated", summary);
      }
    }
  } catch {}
}

function broadcastUpdateStatus() {
  const snapshot = getPublicUpdateState();
  try {
    for (const wc of webContents.getAllWebContents()) {
      if (isTrustedBroadcastWebContents(wc)) {
        wc.send("agy-studio:update-status", snapshot);
      }
    }
  } catch {}
}

let idleUpdateTimer = null;
let idleUpdateProbe = null;

function stopIdleUpdate() {
  clearTimeout(idleUpdateTimer);
  idleUpdateTimer = null;
  idleUpdateProbe?.finish(false);
}

function canUpdateWhileIdle(remote) {
  try {
    const { udTomb } = resolvePostUpdateTombstones();
    if (!isRudexPluginInstalled() || !udTomb || fs.existsSync(udTomb) ||
        !updateStatusState.available || updateStatusState.remote !== remote ||
        !fs.existsSync(path.join(getPluginsBaseDir(), "rudex", "skills", "rudex", "SKILL.md"))) return false;
    const cache = loadUpdateCache();
    if (cache.dismissedKey && cache.dismissedKey === updateStatusState.updateKey && cache.dismissedUntil > Date.now()) return false;
    if (listLiveWindowTelemetry().some(t => isActiveWindowTelemetryStatus(t.status))) return false;
    return loadUpdaterCore().isIdleRelease(loadStudioSettings(), getInstalledRudexMeta(), remote,
      require("electron").powerMonitor.getSystemIdleTime(), globalThis.__RUDEX_AGENT_ACTIVITY__);
  } catch { return false; }
}

// Require fresh replies from every hub. A new task, missing window, navigation
// or unanswered probe invalidates the entire round, including during download.
async function confirmUpdateIdle(remote) {
  if (idleUpdateProbe || !canUpdateWhileIdle(remote)) return false;
  const activity = globalThis.__RUDEX_AGENT_ACTIVITY__;
  const targets = getHubZoomTargets();
  const ready = wc => isTrustedBroadcastWebContents(wc) && !wc.isLoadingMainFrame?.();
  if (!targets.length || !targets.every(ready)) return false;
  const id = require("crypto").randomUUID();
  const waiting = new Set(targets);
  const ok = await new Promise(resolve => {
    const timeout = setTimeout(() => finish(false), 2500);
    function finish(value) {
      clearTimeout(timeout);
      idleUpdateProbe = null;
      resolve(value);
    }
    idleUpdateProbe = {
      finish,
      report(wc, report) {
        if (report?.id !== id || !waiting.delete(wc)) return;
        if (report.idle !== true) finish(false);
        else if (!waiting.size) finish(true);
      }
    };
    try { for (const wc of targets) wc.send("agy-studio:probe-idle", id); }
    catch { finish(false); }
  });
  const current = getHubZoomTargets();
  return ok && targets.length === current.length && current.every(wc => targets.includes(wc) && ready(wc)) &&
    activity === globalThis.__RUDEX_AGENT_ACTIVITY__ && canUpdateWhileIdle(remote);
}

function scheduleIdleUpdate(remote) {
  stopIdleUpdate();
  if (!isRudexPluginInstalled() || !loadStudioSettings().autoInstallUpdates ||
      remote !== updateStatusState.remote || updateStatusState.status !== "available" ||
      !loadUpdaterCore().isAutomaticRelease(getInstalledRudexMeta(), remote)) return;
  idleUpdateTimer = setTimeout(async () => {
    idleUpdateTimer = null;
    try {
      if (!updateInstallInflight && !updateCheckInflight && await confirmUpdateIdle(remote) &&
          !updateInstallInflight && !updateCheckInflight && canUpdateWhileIdle(remote)) {
        await installStudioUpdate(remote);
      }
      if (remote === updateStatusState.remote && updateStatusState.status === "available") scheduleIdleUpdate(remote);
    } catch { /* Retry only after the next release check. */ }
  }, 30000);
  idleUpdateTimer.unref?.();
}

function installStudioUpdate(autoRemote = null) {
  if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) {
    return { ok: false, error: "RUDEX_DISABLED" };
  }
  if (updateInstallInflight) return updateInstallInflight;
  if (updateStatusState.status === "pending-restart") return { ok: true, state: getPublicUpdateState() };
  const allowUnverifiedBranch = !autoRemote && isAllowUnverifiedBranchConfigured();
  updateInstallInflight = (async () => {
    try {
      const updaterCore = loadUpdaterCore();
      const remote = updateStatusState.remote || (loadUpdateCache().lastKnownRemote) || null;
      const prevInstVer = String(((getInstalledRudexMeta() || {}).version) || "").trim().replace(/^v/i, "");
      const res = await updaterCore.installUpdateFromZip({
        remote,
        onExitActivate: Boolean(autoRemote),
        beforeInstall: autoRemote ? () => confirmUpdateIdle(autoRemote) : undefined,
        archiveUrl: remote && remote.archiveUrl ? remote.archiveUrl : undefined,
        expectedSha256: remote && remote.sha256 ? remote.sha256 : "",
        requireChecksum: !allowUnverifiedBranch,
        allowUnverifiedBranch,
        resourcesDir: process.resourcesPath || path.resolve(__dirname, "..", ".."),
        onProgress: (stage) => {
          updateStatusState.automatic = Boolean(autoRemote);
          updateStatusState.status = stage;
          updateStatusState.error = "";
          broadcastUpdateStatus();
        },
      });
      if (res.status === "SKIPPED_UNINSTALLED" || globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) {
        return { ok: false, error: "RUDEX_DISABLED" };
      }
      const cache = loadUpdateCache();
      cache.dismissedKey = "";
      cache.dismissedUntil = 0;
      if (remote) cache.lastKnownRemote = remote;
      const targetVer = String((remote && remote.version) || (res && (res.installedVersion || res.version)) || "").trim().replace(/^v/i, "");
      if (prevInstVer) cache.justUpdatedFrom = prevInstVer;
      if (targetVer) {
        if (cache.seenWhatsNewVersion === targetVer) cache.seenWhatsNewVersion = "";
        cache.pendingWhatsNew = sanitizePendingWhatsNew({
          version: targetVer,
          fromVersion: prevInstVer && prevInstVer !== targetVer ? prevInstVer : "",
          items: remote && Array.isArray(remote.highlights) ? remote.highlights : [],
          htmlUrl: remote && typeof remote.htmlUrl === "string" ? remote.htmlUrl : "",
        });
      }
      saveUpdateCache(cache);

      // Background updates activate on the next normal launch. Never force-quit the user's application.
      if (autoRemote) {
        updateStatusState.status = "pending-restart";
        updateStatusState.available = false;
        updateStatusState.error = "";
        broadcastUpdateStatus();
        return { ok: true, state: getPublicUpdateState(), result: res };
      }
      updateStatusState.status = "restarting";
      updateStatusState.error = "";
      broadcastUpdateStatus();

      if (process.platform === "win32") {
        const exePath = res.exePath || process.execPath;
        const resDir = process.resourcesPath || path.resolve(__dirname, "..", "..");
        const needRemoveAsar = res.status === "LOCKED_NEEDS_ACTIVATOR";
        let launchedSilent = false;
        if (typeof updaterCore.writeUpdaterRestartWsh === "function" && typeof updaterCore.spawnSilentWindowsWsh === "function" && updaterCore.resolveWscriptExe && updaterCore.resolveWscriptExe()) {
          const wshPath = updaterCore.writeUpdaterRestartWsh(exePath, {
            removeAsar: needRemoveAsar,
            resourcesDir: resDir,
          });
          if (wshPath && fs.existsSync(wshPath)) {
            launchedSilent = updaterCore.spawnSilentWindowsWsh(wshPath);
          }
        }
        if (!launchedSilent) {
          let cmdPath = "";
          if (needRemoveAsar && res.activatorPath && fs.existsSync(res.activatorPath)) {
            cmdPath = res.activatorPath;
          } else {
            cmdPath = updaterCore.writeUpdaterRestartScript(exePath, {
              removeAsar: needRemoveAsar,
              resourcesDir: resDir,
            });
          }
          if (cmdPath && fs.existsSync(cmdPath)) {
            try {
              const child = spawn("cmd.exe", ["/d", "/s", "/c", `""${cmdPath}""`], {
                detached: true,
                stdio: "ignore",
                windowsHide: true,
                windowsVerbatimArguments: true,
              });
              if (child && typeof child.on === "function") child.on("error", () => {});
              if (child && typeof child.unref === "function") child.unref();
            } catch {}
          }
        }
        setTimeout(() => {
          try { app.quit(); } catch { try { app.exit(0); } catch {} }
        }, 350);
      } else {
        setTimeout(() => {
          try {
            app.relaunch();
            app.exit(0);
          } catch {}
        }, 350);
      }

      return { ok: true, state: getPublicUpdateState(), result: res };
    } catch (err) {
      if (err?.message === "RUDEX_UPDATE_DEFERRED") {
        updateStatusState.status = "available";
        updateStatusState.automatic = false;
        broadcastUpdateStatus();
        return { ok: false, deferred: true };
      }
      const msg = err && err.message ? err.message : "Failed to install update";
      updateStatusState.status = "error";
      updateStatusState.error = msg;
      updateStatusState.automatic = false;
      broadcastUpdateStatus();
      return { ok: false, error: msg, state: getPublicUpdateState() };
    } finally {
      updateInstallInflight = null;
    }
  })();
  return updateInstallInflight;
}

function runUpdateCheck(opts = {}) {
  if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive || updateStatusState.status === "pending-restart") {
    return Promise.resolve(getPublicUpdateState());
  }
  const force = Boolean(opts && opts.force);
  if (updateInstallInflight) return Promise.resolve(getPublicUpdateState());
  if (updateCheckInflight) return updateCheckInflight;

  const installed = getInstalledRudexMeta();
  updateStatusState.installed = installed;
  if (force) {
    updateStatusState.status = "checking";
    updateStatusState.error = "";
    broadcastUpdateStatus();
  }

  updateCheckInflight = (async () => {
    await Promise.resolve(); // Publish the in-flight promise before any early return.
    try {
      const updaterCore = loadUpdaterCore();
      const cache = loadUpdateCache();
      if (!force && cache.rateLimitedUntil > Date.now()) {
        return getPublicUpdateState();
      }
      const allowUnverified = isAllowUnverifiedBranchConfigured();
      const res = await updaterCore.checkRemoteRelease({
        prevEtag: cache.etag,
        prevRemote: cache.lastKnownRemote,
        bypassCache: force,
        requireChecksum: !allowUnverified,
        allowUnverifiedBranch: allowUnverified,
      });
      if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return;
      if (!res || !res.ok || !res.remote) {
        if (res && res.rateLimited) {
          const nowRl = Date.now();
          cache.lastCheckedAt = nowRl;
          cache.rateLimitedUntil = nowRl + parseRetryAfterMs(res.retryAfter);
          saveUpdateCache(cache);
        }
        const errMsg = (res && res.error) || "Update check failed";
        if (force) {
          updateStatusState.status = "error";
          updateStatusState.error = errMsg;
          broadcastUpdateStatus();
        }
        return getPublicUpdateState();
      }
      cache.rateLimitedUntil = 0;

      const avail = updaterCore.evaluateUpdateAvailability(installed, res.remote);
      const now = Date.now();
      // Never retain a stale sticky GitHub API ETag when falling back to Atom feed or non-304 response without ETag
      if (res.notModified) {
        cache.etag = res.etag || cache.etag || "";
      } else if (res.remote && res.remote.source === "atom") {
        cache.etag = "";
      } else {
        cache.etag = typeof res.etag === "string" ? res.etag : "";
      }
      cache.lastCheckedAt = now;
      cache.lastKnownRemote = res.remote;
      if (force && avail.available && !loadStudioSettings().autoInstallUpdates) {
        cache.dismissedKey = "";
        cache.dismissedUntil = 0;
      }
      saveUpdateCache(cache);

      updateStatusState = {
        status: avail.available ? "available" : "up-to-date",
        available: Boolean(avail.available),
        reason: avail.reason || "",
        updateKey: avail.updateKey || "",
        lastCheckedAt: now,
        error: "",
        installed,
        remote: res.remote,
      };
      scheduleIdleUpdate(res.remote);
      broadcastUpdateStatus();
      return getPublicUpdateState();
    } catch (err) {
      if (force) {
        updateStatusState.status = "error";
        updateStatusState.error = err && err.message ? err.message : "Update check failed";
        broadcastUpdateStatus();
      }
      return getPublicUpdateState();
    } finally {
      updateCheckInflight = null;
    }
  })();

  return updateCheckInflight;
}

function startPeriodicUpdateChecks() {
  if (updateBootTimer) {
    try { clearTimeout(updateBootTimer); } catch {}
    updateBootTimer = null;
  }
  if (updateIntervalTimer) {
    try { clearInterval(updateIntervalTimer); } catch {}
    updateIntervalTimer = null;
  }
  let intervalMs = 30 * 60 * 1000;
  try {
    const core = loadUpdaterCore();
    if (core && typeof core.DEFAULT_CHECK_INTERVAL_MS === "number") {
      intervalMs = core.DEFAULT_CHECK_INTERVAL_MS;
    }
  } catch {}

  updateBootTimer = setTimeout(() => {
    updateBootTimer = null;
    try {
      if (loadStudioSettings().autoCheckUpdates !== false) {
        runUpdateCheck({ force: false });
      }
    } catch {}
  }, 20000);
  if (updateBootTimer && typeof updateBootTimer.unref === "function") updateBootTimer.unref();

  updateIntervalTimer = setInterval(() => {
    try {
      if (loadStudioSettings().autoCheckUpdates !== false) {
        runUpdateCheck({ force: false });
      }
    } catch {}
  }, intervalMs);
  if (updateIntervalTimer && typeof updateIntervalTimer.unref === "function") updateIntervalTimer.unref();
}

function resolvePostUpdateTombstones(installJs, opts = {}) {
  let pluginDir = opts && opts.pluginDir ? path.resolve(opts.pluginDir) : "";
  if (!pluginDir && installJs) {
    const norm = path.resolve(installJs);
    const tail = `${path.sep}skills${path.sep}rudex${path.sep}scripts${path.sep}install.js`;
    if (norm.toLowerCase().endsWith(tail.toLowerCase())) {
      pluginDir = norm.slice(0, norm.length - tail.length);
    }
  }
  if (!pluginDir) {
    pluginDir = path.join(getPluginsBaseDir(), "rudex");
  }
  const udDir = (opts && opts.userDataDir)
    ? path.resolve(opts.userDataDir)
    : (() => { try { return app && typeof app.getPath === "function" ? app.getPath("userData") : ""; } catch { return ""; } })();
  return {
    pluginTomb: path.join(pluginDir, ".rudex-uninstalled"),
    udTomb: udDir ? path.join(udDir, "rudex_uninstalled.flag") : "",
  };
}

/**
 * Tier-2 invisible WSH JScript post-update watcher (runs under wscript.exe WINDOWS_GUI subsystem).
 * Zero console window, zero taskkill, zero !exists(metaPath) abort (NSIS wipes resources/ completely!).
 * Trusts only explicit uninstall tombstones + install.js + mode !== "plugin-only".
 * Waits for old IDE PID + NSIS installer exit + app.asar stability (>=3s), then stages via --on-exit-activate.
 */
function writePostAppUpdateWatcherWsh(opts = {}) {
  if (process.platform !== "win32") return "";
  const resDir = opts.resDir || process.resourcesPath || path.resolve(__dirname, "..", "..");
  const exePath = opts.exePath || process.execPath || "";
  const installJs = opts.installJs || path.join(getPluginsBaseDir(), "rudex", "skills", "rudex", "scripts", "install.js");
  if (!resDir || !exePath || !installJs) return "";
  const tombs = resolvePostUpdateTombstones(installJs, opts);
  const pluginDir = opts.pluginDir ? path.resolve(opts.pluginDir) : path.dirname(tombs.pluginTomb || path.join(getPluginsBaseDir(), "rudex", ".rudex-uninstalled"));
  const udDir = opts.userDataDir ? path.resolve(opts.userDataDir) : (tombs.udTomb ? path.dirname(tombs.udTomb) : "");
  const logPath = udDir ? path.join(udDir, "logs", "rudex-repatch.log") : "";
  const targetPid = Number(opts.pid) || process.pid || 0;
  const updateStartedAt = Number(opts.startedAt) || Date.now();
  let wshEsc = (s) => JSON.stringify(String(s || "")).replace(/[^\x20-\x7E]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  try {
    const uc = loadUpdaterCore();
    if (uc && typeof uc.wshEscapeJsString === "function") wshEsc = uc.wshEscapeJsString;
  } catch {}
  const privWinDir = (!opts.outPath || !opts.lockPath) ? resolvePrivateWindowsWatcherDir(opts) : "";
  const winTok = (!opts.outPath || !opts.lockPath) ? `${process.pid}-${crypto.randomBytes(6).toString("hex")}` : "";
  const hasExplicitOut = Boolean(opts.outPath);
  const outPath = opts.outPath || path.join(privWinDir, `rudex-post-app-update-${winTok}.js`);
  const lockPath = opts.lockPath || path.join(privWinDir, `rudex-post-app-update-${winTok}.lock`);
  const lines = [
    "var fso = new ActiveXObject('Scripting.FileSystemObject');",
    "var sh = new ActiveXObject('WScript.Shell');",
    `var targetPid = ${targetPid};`,
    `var resDir = ${wshEsc(resDir)};`,
    `var agyExe = ${wshEsc(exePath)};`,
    `var installJs = ${wshEsc(installJs)};`,
    `var pluginDir = ${wshEsc(pluginDir)};`,
    `var udDir = ${wshEsc(udDir)};`,
    `var logFile = ${wshEsc(logPath)};`,
    `var lockFile = ${wshEsc(lockPath)};`,
    `var pluginTomb = ${wshEsc(tombs.pluginTomb)};`,
    `var udTomb = ${wshEsc(tombs.udTomb)};`,
    "var asarPath = resDir + '\\\\app.asar';",
    "var installMetaPath = pluginDir + '\\\\.rudex-install-meta.json';",
    "function logLine(msg) {",
    "  try {",
    "    if (!logFile) return;",
    "    var ld = fso.GetParentFolderName(logFile);",
    "    if (ld && !fso.FolderExists(ld)) fso.CreateFolder(ld);",
    "    if (fso.FileExists(logFile) && fso.GetFile(logFile).Size > 65536) {",
    "      try { fso.DeleteFile(logFile, true); } catch (e0) {}",
    "    }",
    "    var ts = fso.OpenTextFile(logFile, 8, true);",
    "    ts.WriteLine('[' + new Date().toUTCString() + '] wsh-post-update: ' + msg);",
    "    ts.Close();",
    "  } catch (e) {}",
    "}",
    "function hasTombstone() {",
    "  try { if (pluginTomb && fso.FileExists(pluginTomb)) return true; } catch (e) {}",
    "  try { if (udTomb && fso.FileExists(udTomb)) return true; } catch (e) {}",
    "  return false;",
    "}",
    "function isPluginModeOnly() {",
    "  try {",
    "    if (!fso.FileExists(installMetaPath)) return false;",
    "    var f = fso.OpenTextFile(installMetaPath, 1, false);",
    "    var txt = f.ReadAll();",
    "    f.Close();",
    "    return /\"mode\"\\s*:\\s*\"plugin-only\"/i.test(txt);",
    "  } catch (e) { return false; }",
    "}",
    "function countProcs(q) {",
    "  try {",
    "    var wmi = GetObject('winmgmts:{impersonationLevel=impersonate}!\\\\\\\\.\\\\root\\\\cimv2');",
    "    return wmi.ExecQuery(q).Count;",
    "  } catch (e) { return -1; }",
    "}",
    "function isInstallerRunning() {",
    "  var c = countProcs(\"SELECT ProcessId FROM Win32_Process WHERE Name LIKE 'Antigravity-%' OR CommandLine LIKE '%antigravity-updater%'\");",
    "  return c > 0;",
    "}",
    "function fileStamp(p) {",
    "  try {",
    "    if (!fso.FileExists(p)) return '';",
    "    var f = fso.GetFile(p);",
    "    return String(f.Size) + ':' + String(Math.floor(new Date(f.DateLastModified).getTime() / 1000));",
    "  } catch (e) { return ''; }",
    "}",
    "var isDup = false;",
    "try {",
    "  var dup = countProcs(\"SELECT ProcessId FROM Win32_Process WHERE Name = 'wscript.exe' AND CommandLine LIKE '%rudex-post-app-update%' AND CommandLine LIKE '%.js%'\");",
    "  if (dup > 1) {",
    "    isDup = true;",
    "  } else if (dup < 0) {",
    "    logLine('WMI query unavailable on startup; aborting watcher cleanly');",
    "  } else {",
    "    if (targetPid > 0) {",
    "      var wmiFailStreak = 0;",
    "      for (var p = 0; p < 240; p++) {",
    "        if (hasTombstone() || !fso.FileExists(installJs)) break;",
    "        var pidCnt = countProcs('SELECT ProcessId FROM Win32_Process WHERE ProcessId = ' + targetPid);",
    "        if (pidCnt === 0) break;",
    "        if (pidCnt < 0) {",
    "          wmiFailStreak += 1;",
    "          if (wmiFailStreak >= 5) { logLine('WMI repeated failure waiting for target PID; exiting wait loop cleanly'); break; }",
    "        } else {",
    "          wmiFailStreak = 0;",
    "        }",
    "        WScript.Sleep(500);",
    "      }",
    "    }",
    "    var stableCount = 0;",
    "    var prevStamp = '';",
    "    for (var i = 0; i < 720; i++) {",
    "      WScript.Sleep(500);",
    "      if (hasTombstone() || !fso.FileExists(installJs) || isPluginModeOnly()) { stableCount = 0; break; }",
    "      if (isInstallerRunning()) { stableCount = 0; prevStamp = ''; continue; }",
    "      var cur = fileStamp(asarPath);",
    "      if (!cur) { stableCount = 0; prevStamp = ''; continue; }",
    "      if (cur === prevStamp) {",
    "        stableCount += 1;",
    "        if (stableCount >= 6) break;",
    "      } else {",
    "        prevStamp = cur;",
    "        stableCount = 0;",
    "      }",
    "    }",
    "    if (!hasTombstone() && !isPluginModeOnly() && stableCount >= 6 && fso.FileExists(asarPath) && fso.FileExists(installJs)) {",
    "      var env = sh.Environment('Process');",
    "      env('ELECTRON_RUN_AS_NODE') = '1';",
    "      env('ELECTRON_NO_ASAR') = '1';",
    "      env('ANTIGRAVITY_RESOURCES_DIR') = resDir;",
    "      env('RUDEX_POST_UPDATE_HANDOVER') = '1';",
    `      env('RUDEX_POST_UPDATE_STARTED_AT') = '${updateStartedAt}';`,
    "      if (udDir) env('AGY_STUDIO_USER_DATA') = udDir;",
    "      if (pluginDir) env('RUDEX_PLUGIN_DIR') = pluginDir;",
    "      if (logFile) env('RUDEX_REPATCH_LOG') = logFile;",
    "      var runner = (agyExe && fso.FileExists(agyExe)) ? ('\"' + agyExe + '\"') : 'node';",
    "      logLine('running install.js for stamp=' + prevStamp);",
    "      var rc = -1;",
    "      try { rc = sh.Run(runner + ' \"' + installJs + '\" --no-sync-plugin --on-exit-activate --post-update-handover', 0, true); } catch (er) { logLine('run error: ' + er.message); }",
    "      logLine('install.js finished rc=' + rc);",
    "    }",
    "  }",
    "} catch (e) {",
    "  logLine('fatal: ' + e.message);",
    "} finally {",
    "  if (!isDup) {",
    "    try { if (fso.FileExists(lockFile)) fso.DeleteFile(lockFile, true); } catch (e1) {}",
    "    try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {}",
    "  }",
    "}",
    "",
  ];
  try {
    if (hasExplicitOut) {
      try {
        const lst = fs.lstatSync(outPath);
        if (lst.isSymbolicLink()) return "";
        fs.unlinkSync(outPath);
      } catch {}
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
  } catch {
    return false;
  }
}

function resolvePrivateWindowsWatcherDir(opts = {}) {
  const candidates = [];
  if (opts && opts.watcherDir) candidates.push(path.resolve(opts.watcherDir));
  if (opts && opts.userDataDir) candidates.push(path.join(path.resolve(opts.userDataDir), "rudex-watchers"));
  try {
    const ud = app && typeof app.getPath === "function" ? app.getPath("userData") : "";
    if (ud) candidates.push(path.join(path.resolve(ud), "rudex-watchers"));
  } catch {}
  for (let i = 0; i < candidates.length; i += 1) {
    try {
      fs.mkdirSync(candidates[i], { recursive: true });
      const st = fs.lstatSync(candidates[i]);
      if (st.isDirectory() && !st.isSymbolicLink()) return candidates[i];
    } catch {}
  }
  return fs.mkdtempSync(path.join(os.tmpdir(), "rudex-post-upd-"));
}

function resolvePrivatePosixWatcherDir(opts = {}) {
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  const prefix = typeof opts.prefix === "string" && opts.prefix ? opts.prefix : "rudex-post-upd-";
  if (opts.watcherDir) {
    fs.mkdirSync(opts.watcherDir, { recursive: true, mode: 0o700 });
    try { fs.chmodSync(opts.watcherDir, 0o700); } catch {}
    const st = fs.lstatSync(opts.watcherDir);
    if (!st.isDirectory() || st.isSymbolicLink()) {
      throw new Error("UNSAFE_WATCHER_DIR");
    }
    if (typeof process.getuid === "function" && st.uid !== process.getuid()) {
      throw new Error("UNSAFE_WATCHER_DIR_OWNER");
    }
    return opts.watcherDir;
  }
  if (!isRoot) {
    try {
      const ud = app && typeof app.getPath === "function" ? app.getPath("userData") : "";
      if (ud) {
        const candidate = path.join(ud, "rudex-watchers");
        fs.mkdirSync(candidate, { recursive: true, mode: 0o700 });
        try { fs.chmodSync(candidate, 0o700); } catch {}
        const st = fs.lstatSync(candidate);
        if (st.isDirectory() && !st.isSymbolicLink()) {
          if (typeof process.getuid !== "function" || st.uid === process.getuid()) {
            return candidate;
          }
        }
      }
    } catch {}
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), isRoot ? `${prefix}root-` : prefix));
  try { fs.chmodSync(tmpDir, 0o700); } catch {}
  return tmpDir;
}

function writePostAppUpdateWatcherPosix(opts = {}) {
  const resDir = opts.resDir || process.resourcesPath || path.resolve(__dirname, "..", "..");
  const exePath = opts.exePath || process.execPath || "";
  const installJs = opts.installJs || path.join(getPluginsBaseDir(), "rudex", "skills", "rudex", "scripts", "install.js");
  if (!resDir || !exePath || !installJs) return "";
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  if (isRoot && (!isRootOwnedSafePath(installJs) || !isRootOwnedSafePath(exePath))) {
    console.warn(
      "[Rudex] Refusing to create deferred root post-update watcher because target script/runtime is not strictly root-owned and non-writable by group/other."
    );
    return "";
  }
  let q = (s) => "'" + String(s || "").replace(/'/g, "'\\''") + "'";
  try {
    const uc = loadUpdaterCore();
    if (uc && typeof uc.posixShellQuote === "function") q = uc.posixShellQuote;
  } catch {}
  const randTag = `${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
  let outPath = opts.outPath || "";
  let lockPath = opts.lockPath || "";
  if (!outPath || !lockPath) {
    try {
      const privDir = resolvePrivatePosixWatcherDir({ watcherDir: opts.watcherDir, prefix: "rudex-post-upd-" });
      if (!outPath) outPath = path.join(privDir, `rudex-post-app-update-${randTag}.sh`);
      if (!lockPath) lockPath = path.join(privDir, `rudex-post-app-update-${randTag}.lock`);
    } catch {
      return "";
    }
  }
  const targetPid = Number(opts.pid) || process.pid;
  const updateStartedAt = Number(opts.startedAt) || Date.now();
  const tombs = resolvePostUpdateTombstones(installJs, opts);
  const pluginDir = opts.pluginDir ? path.resolve(opts.pluginDir) : path.dirname(tombs.pluginTomb || path.join(getPluginsBaseDir(), "rudex", ".rudex-uninstalled"));
  const udDir = opts.userDataDir ? path.resolve(opts.userDataDir) : (tombs.udTomb ? path.dirname(tombs.udTomb) : "");
  const logPath = udDir ? path.join(udDir, "logs", "rudex-repatch.log") : "";
  const lines = [
    "#!/bin/sh",
    `TARGET_PID=${targetPid}`,
    `UPDATE_STARTED_AT=${updateStartedAt}`,
    `RES_DIR=${q(resDir)}`,
    `AGY_EXE=${q(exePath)}`,
    `INSTALL_JS=${q(installJs)}`,
    `PLUGIN_DIR=${q(pluginDir)}`,
    `UD_DIR=${q(udDir)}`,
    `LOG_FILE=${q(logPath)}`,
    `PLUGIN_TOMB=${q(tombs.pluginTomb)}`,
    `UD_TOMB=${q(tombs.udTomb)}`,
    `LOCK_FILE=${q(lockPath)}`,
    `SELF_PATH=${q(outPath)}`,
    'ASAR_PATH="$RES_DIR/app.asar"',
    'INSTALL_META="$PLUGIN_DIR/.rudex-install-meta.json"',
    "cleanup() {",
    '  rm -f "$LOCK_FILE" "$SELF_PATH" 2>/dev/null || true',
    "}",
    "trap cleanup EXIT INT TERM",
    "has_tombstone() {",
    '  [ -n "$PLUGIN_TOMB" ] && [ -f "$PLUGIN_TOMB" ] && return 0',
    '  [ -n "$UD_TOMB" ] && [ -f "$UD_TOMB" ] && return 0',
    "  return 1",
    "}",
    "is_plugin_only() {",
    '  [ -f "$INSTALL_META" ] && grep -Eq \'"mode"[[:space:]]*:[[:space:]]*"plugin-only"\' "$INSTALL_META" 2>/dev/null && return 0',
    "  return 1",
    "}",
    "file_stamp() {",
    '  [ ! -f "$1" ] && echo "" && return',
    '  sz="$(wc -c < "$1" 2>/dev/null | tr -d " \\t\\r\\n")"',
    '  mt="$(stat -c %Y "$1" 2>/dev/null || stat -f %m "$1" 2>/dev/null || echo 0)"',
    '  echo "${sz}:${mt}"',
    "}",
    "w_pid=0",
    'while kill -0 "$TARGET_PID" 2>/dev/null && [ $w_pid -lt 120 ]; do sleep 1; w_pid=$((w_pid + 1)); done',
    "stable=0",
    'prev=""',
    "i=0",
    "while [ $i -lt 360 ]; do",
    "  sleep 1",
    "  has_tombstone && exit 0",
    '  [ ! -f "$INSTALL_JS" ] && exit 0',
    "  is_plugin_only && exit 0",
    '  cur="$(file_stamp "$ASAR_PATH")"',
    '  if [ -z "$cur" ]; then',
    "    stable=0",
    '    prev=""',
    "    i=$((i + 1))",
    "    continue",
    "  fi",
    '  if [ "$cur" = "$prev" ]; then',
    "    stable=$((stable + 1))",
    '    [ "$stable" -ge 3 ] && break',
    "  else",
    '    prev="$cur"',
    "    stable=0",
    "  fi",
    "  i=$((i + 1))",
    "done",
    'if ! has_tombstone && ! is_plugin_only && [ "$stable" -ge 3 ] && [ -f "$ASAR_PATH" ] && [ -f "$INSTALL_JS" ]; then',
    '  RUNNER=""',
    '  if [ -x "$AGY_EXE" ]; then',
    '    RUNNER="$AGY_EXE"',
    '  elif [ "$(id -u)" -eq 0 ]; then',
    '    for cand in /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do',
    '      if [ -x "$cand" ]; then RUNNER="$cand"; break; fi',
    '    done',
    '  elif command -v node >/dev/null 2>&1; then',
    '    RUNNER="$(command -v node)"',
    '  else',
    '    for cand in /opt/homebrew/bin/node /usr/local/bin/node /opt/local/bin/node /home/linuxbrew/.linuxbrew/bin/node /usr/bin/node "$HOME/.volta/bin/node" "$HOME/.local/share/mise/shims/node" "$HOME/.mise/shims/node" "$HOME/.asdf/shims/node" "$HOME/.local/share/fnm/aliases/default/bin/node" "$HOME/Library/Application Support/fnm/aliases/default/bin/node" "$HOME/.fnm/aliases/default/bin/node" "$HOME/.local/bin/node"; do',
    '      if [ -x "$cand" ]; then RUNNER="$cand"; break; fi',
    '    done',
    '    if [ -z "$RUNNER" ]; then',
    '      best_maj=-1; best_min=-1; best_pat=-1; latest_nvm=""; fallback_nvm=""',
    '      for cand in "$HOME"/.nvm/versions/node/*/bin/node; do',
    '        if [ -x "$cand" ]; then',
    '          fallback_nvm="$cand"',
    '          ver="${cand#"$HOME"/.nvm/versions/node/}"',
    '          ver="${ver%%/bin/node}"',
    '          ver="${ver#v}"',
    '          old_ifs="$IFS"',
    '          IFS=.',
    '          set -f',
    '          set -- $ver',
    '          set +f',
    '          IFS="$old_ifs"',
    '          maj="${1:-}"; min="${2:-0}"; pat="${3:-0}"',
    '          pat="${pat%%-*}"',
    '          case "$maj:$min:$pat" in',
    '            ""|:*|*:*:|*[!0-9:]*) continue ;;',
    '          esac',
    '          if [ "$maj" -gt "$best_maj" ] || { [ "$maj" -eq "$best_maj" ] && [ "$min" -gt "$best_min" ]; } || { [ "$maj" -eq "$best_maj" ] && [ "$min" -eq "$best_min" ] && [ "$pat" -ge "$best_pat" ]; }; then',
    '            best_maj="$maj"; best_min="$min"; best_pat="$pat"; latest_nvm="$cand"',
    '          fi',
    '        fi',
    '      done',
    '      if [ -n "$latest_nvm" ]; then RUNNER="$latest_nvm"; else RUNNER="$fallback_nvm"; fi',
    '    fi',
    '  fi',
    '  if [ -n "$RUNNER" ]; then',
    '    if [ -n "$LOG_FILE" ]; then',
    '      mkdir -p "$(dirname -- "$LOG_FILE")" 2>/dev/null || true',
    '      ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 ANTIGRAVITY_RESOURCES_DIR="$RES_DIR" AGY_STUDIO_USER_DATA="$UD_DIR" RUDEX_PLUGIN_DIR="$PLUGIN_DIR" RUDEX_REPATCH_LOG="$LOG_FILE" RUDEX_POST_UPDATE_HANDOVER=1 RUDEX_POST_UPDATE_STARTED_AT="$UPDATE_STARTED_AT" "$RUNNER" "$INSTALL_JS" --no-sync-plugin --on-exit-activate --post-update-handover >>"$LOG_FILE" 2>&1 || true',
    '    else',
    '      ELECTRON_RUN_AS_NODE=1 ELECTRON_NO_ASAR=1 ANTIGRAVITY_RESOURCES_DIR="$RES_DIR" RUDEX_PLUGIN_DIR="$PLUGIN_DIR" RUDEX_POST_UPDATE_HANDOVER=1 RUDEX_POST_UPDATE_STARTED_AT="$UPDATE_STARTED_AT" "$RUNNER" "$INSTALL_JS" --no-sync-plugin --on-exit-activate --post-update-handover >/dev/null 2>&1 || true',
    '    fi',
    '  fi',
    "fi",
    "",
  ];
  try {
    if (opts.outPath) {
      fs.writeFileSync(outPath, lines.join("\n"), { encoding: "utf8", mode: 0o700 });
    } else {
      fs.writeFileSync(outPath, lines.join("\n"), { encoding: "utf8", mode: 0o700, flag: "wx" });
    }
    try { fs.chmodSync(outPath, 0o700); } catch {}
    return outPath;
  } catch (_e) {
    return "";
  }
}

function schedulePostAppUpdateRepatch() {
  if (postAppUpdateScheduled || globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) return false;
  const installJs = path.join(getPluginsBaseDir(), "rudex", "skills", "rudex", "scripts", "install.js");
  if (!fs.existsSync(installJs)) return false;
  const tombs = resolvePostUpdateTombstones(installJs);
  try {
    if ((tombs.pluginTomb && fs.existsSync(tombs.pluginTomb)) || (tombs.udTomb && fs.existsSync(tombs.udTomb))) {
      return false;
    }
  } catch {}

  const tryAcquireLockFile = (lp) => {
    try {
      const lst = fs.lstatSync(lp);
      if (lst.isSymbolicLink()) return "unsafe";
      if (Date.now() - lst.mtimeMs < 10 * 60 * 1000) return "held";
      try { fs.unlinkSync(lp); } catch {}
    } catch {}
    try {
      fs.writeFileSync(lp, String(Date.now()), { encoding: "utf8", mode: 0o600, flag: "wx" });
      return "acquired";
    } catch (err) {
      if (err && err.code === "EEXIST") return "held";
      return "error";
    }
  };

  if (process.platform !== "win32") {
    const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
    if (isRoot && (!isRootOwnedSafePath(installJs) || !isRootOwnedSafePath(process.execPath || ""))) {
      console.warn(
        "[Rudex] Refusing to schedule deferred root post-update watcher because target script/runtime is not strictly root-owned and non-writable by group/other."
      );
      return false;
    }
    let lockDir = "";
    try {
      lockDir = resolvePrivatePosixWatcherDir({ prefix: "rudex-post-upd-" });
    } catch {
      return false;
    }
    const lockPath = path.join(lockDir, "rudex-post-app-update.lock");
    const lockState = tryAcquireLockFile(lockPath);
    if (lockState === "held") {
      postAppUpdateScheduled = true;
      return true;
    }
    if (lockState !== "acquired") return false;
    let shPath = "";
    try {
      shPath = writePostAppUpdateWatcherPosix({ installJs, lockPath, watcherDir: lockDir, startedAt: Date.now() });
      if (!shPath || !fs.existsSync(shPath)) {
        try { fs.unlinkSync(lockPath); } catch {}
        return false;
      }
      const child = spawn("/bin/sh", [shPath], { detached: true, stdio: "ignore" });
      if (child && typeof child.on === "function") child.on("error", () => {});
      if (child && typeof child.unref === "function") child.unref();
      postAppUpdateScheduled = true;
      return true;
    } catch (_e) {
      try { fs.unlinkSync(lockPath); } catch {}
      try { if (shPath) fs.unlinkSync(shPath); } catch {}
      postAppUpdateScheduled = false;
      return false;
    }
  }

  let winLockDir = "";
  try {
    winLockDir = resolvePrivateWindowsWatcherDir();
  } catch {
    postAppUpdateScheduled = false;
    return false;
  }
  const lockPath = path.join(winLockDir, "rudex-post-app-update.lock");
  const winLockState = tryAcquireLockFile(lockPath);
  if (winLockState === "held") {
    postAppUpdateScheduled = true;
    return true;
  }
  if (winLockState !== "acquired") {
    postAppUpdateScheduled = false;
    return false;
  }

  let updaterCore = null;
  try { updaterCore = loadUpdaterCore(); } catch {}
  let wshPath = "";
  if (updaterCore && typeof updaterCore.resolveWscriptExe === "function" && updaterCore.resolveWscriptExe()) {
    const winTag = `${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
    const wshTarget = path.join(winLockDir, `rudex-post-app-update-${winTag}.js`);
    wshPath = writePostAppUpdateWatcherWsh({ installJs, outPath: wshTarget, lockPath, pid: process.pid, startedAt: Date.now() });
    if (wshPath && fs.existsSync(wshPath) && updaterCore.spawnSilentWindowsWsh(wshPath)) {
      postAppUpdateScheduled = true;
      return true;
    }
  }
  try { if (wshPath && fs.existsSync(wshPath)) fs.unlinkSync(wshPath); } catch {}
  try { fs.unlinkSync(lockPath); } catch {}
  postAppUpdateScheduled = false;
  return false;
}

// Resolve only an explicit sidebar selection. A draft opened in Studio can
// share a title with a saved conversation and must keep its own identity.
function resolveSidebarExportKey(payload, chats) {
  const raw = String(payload.chatKey || "").trim();
  const missing = { error: "EXPORT_CHAT_NOT_FOUND" };
  if (raw && raw !== "__new__") {
    const key = normalizeChatKey(raw);
    return UUID_EXACT_RE.test(key) ? { key } : missing;
  }
  const clean = v => String(v || "").trim().replace(/\s+/g, " ").toLowerCase();
  const label = clean(payload.title);
  const clipped = /(?:…|\.{3})$/.test(label);
  const needle = label.replace(/(?:…|\.{3})$/, "").trim();
  if (needle.length < 3) return missing;
  let key = "";
  for (const [cid, rec] of Object.entries(chats || {})) {
    if (!UUID_EXACT_RE.test(cid)) continue;
    const name = clean(rec && rec.title);
    if (!(clipped ? name.startsWith(needle) : name === needle)) continue;
    const id = normalizeChatKey(cid);
    if (!UUID_EXACT_RE.test(id)) continue;
    if (key && key !== id) return { error: "EXPORT_CHAT_AMBIGUOUS" };
    key = id;
  }
  return key ? { key } : missing;
}

function makeSafeExportFilename(title, chatKey) {
  const raw = (title || chatKey || "chat").trim();
  const clean = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 48);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = "" + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + "-" + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
  return "Rudex-" + (clean || "chat") + "-" + stamp + ".zip";
}

function broadcastStudioSettings(state) {
  try {
    for (const wc of webContents.getAllWebContents()) {
      if (isTrustedBroadcastWebContents(wc)) {
        wc.send("agy-studio:settings-changed", state);
      }
    }
  } catch {}
}

function focusAntigravityWindow(preferredWin, payload) {
  let win = preferredWin && typeof preferredWin.isDestroyed === "function" && !preferredWin.isDestroyed() ? preferredWin : null;
  if (!win) {
    try {
      const utils = require("./utils");
      if (utils && typeof utils.getLocalHubWindows === "function") {
        const localWins = utils.getLocalHubWindows();
        if (Array.isArray(localWins) && localWins.length > 0) {
          win = localWins.find((w) => w && !w.isDestroyed()) || null;
        }
      }
    } catch {}
  }
  if (!win) {
    const all = getAllAppWindows();
    win = all.find((w) => w && !w.__isWebviewPopupWindow) || all[0] || null;
  }
  if (!win) {
    try {
      const utils = require("./utils");
      const ls = require("./languageServer");
      if (utils && typeof utils.showOrCreateWindow === "function" && ls && typeof ls.getLsPort === "function") {
        utils.showOrCreateWindow(ls.getLsPort());
        return true;
      }
    } catch {}
    try { if (app && typeof app.emit === "function") app.emit("activate"); } catch {}
    return false;
  }
  try {
    if (typeof win.isMinimized === "function" && win.isMinimized()) win.restore();
    ensureWindowVisibleOnScreen(win);
    if (typeof win.show === "function") win.show();
    if (process.platform !== "win32" && app && typeof app.focus === "function") {
      app.focus({ steal: true });
    }
    if (typeof win.moveTop === "function") {
      try { win.moveTop(); } catch {}
    }
    if (typeof win.focus === "function") win.focus();
    let targetWc = win.webContents && !win.webContents.isDestroyed() ? win.webContents : null;
    if (!targetWc) {
      try {
        const utils = require("./utils");
        if (utils && typeof utils.getHubWebContents === "function") {
          const hwc = utils.getHubWebContents(win);
          if (hwc && !hwc.isDestroyed()) targetWc = hwc;
        }
      } catch {}
    }
    if (payload && targetWc) {
      targetWc.send("agy-studio:notification-clicked", payload);
    }
    return true;
  } catch {
    return false;
  }
}

function trackDesktopNotification(n, ttlMs = 15 * 60 * 1000) {
  if (!n || typeof n !== "object") return () => {};
  // Prevent V8 GC from collecting active Electron Notification instances before Windows Action Center delivers 'click'.
  while (activeNotifications.size >= 64) {
    const oldest = activeNotifications.values().next().value;
    if (!oldest) break;
    activeNotifications.delete(oldest);
  }
  activeNotifications.add(n);
  let released = false;
  let safetyRelease = null;
  const release = () => {
    if (released) return;
    released = true;
    activeNotifications.delete(n);
    if (safetyRelease) {
      clearTimeout(safetyRelease);
      safetyRelease = null;
    }
  };
  if (typeof n.on === "function") {
    n.on("close", release);
    n.on("failed", release);
  }
  const safeTtl = Math.max(30 * 1000, Math.min(60 * 60 * 1000, Number(ttlMs) || 15 * 60 * 1000));
  safetyRelease = setTimeout(release, safeTtl);
  if (safetyRelease && typeof safetyRelease.unref === "function") safetyRelease.unref();
  return release;
}

function showDesktopNotification(opts = {}) {
  const o = opts && typeof opts === "object" ? opts : {};
  try {
    if (!Notification || (typeof Notification.isSupported === "function" && !Notification.isSupported())) {
      return false;
    }
    const n = new Notification({
      title: String(o.title || "Antigravity"),
      body: String(o.body || ""),
      silent: Boolean(o.silent),
    });
    const releaseNotif = trackDesktopNotification(n);
    if (typeof n.on === "function") {
      n.on("click", () => {
        releaseNotif();
        focusAntigravityWindow(null, o.payload || { type: "generic" });
      });
    }
    if (typeof n.show === "function") n.show();
    return true;
  } catch {
    return false;
  }
}

function getQuotaAlertsPath() {
  return path.join(app.getPath("userData"), "agy_studio_quota_alerts.json");
}

function sanitizeQuotaAlertsStore(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const notifiedCycles = {};
  const rawNotif = src.notifiedCycles && typeof src.notifiedCycles === "object" ? src.notifiedCycles : {};
  const now = Date.now();
  for (const k of Object.keys(rawNotif)) {
    const ts = Number(rawNotif[k]) || 0;
    if (ts > 0 && now - ts < 14 * 24 * 60 * 60 * 1000) notifiedCycles[k] = ts;
  }
  const resumedCycles = {};
  const rawRes = src.resumedCycles && typeof src.resumedCycles === "object" ? src.resumedCycles : {};
  for (const k of Object.keys(rawRes)) {
    const ts = Number(rawRes[k]) || 0;
    if (ts > 0 && now - ts < 14 * 24 * 60 * 60 * 1000) resumedCycles[k] = ts;
  }
  const waitingChats = {};
  const rawWait = src.waitingChats && typeof src.waitingChats === "object" ? src.waitingChats : {};
  for (const k of Object.keys(rawWait)) {
    const nk = normalizeChatKey(k);
    if (nk === "__new__") continue;
    const item = rawWait[k];
    if (!item || typeof item !== "object") continue;
    const armedAt = toNonNegInt(item.armedAt) || now;
    if (now - armedAt > 7 * 24 * 60 * 60 * 1000) continue;
    waitingChats[nk] = {
      chatKey: nk,
      title: typeof item.title === "string" ? item.title.trim().slice(0, 80) : "",
      family: item.family === "gemini" ? "gemini" : (item.family === "claudeGpt" ? "claudeGpt" : "any"),
      modelName: typeof item.modelName === "string" ? item.modelName.trim().slice(0, 80) : "",
      reason: item.reason === "manual" ? "manual" : "limit-error",
      armedAt,
      targetResetAt: toNonNegInt(item.targetResetAt),
      resumedCycle: typeof item.resumedCycle === "string" ? item.resumedCycle.slice(0, 80) : "",
    };
  }
  return { version: 1, notifiedCycles, resumedCycles, waitingChats };
}

function loadQuotaAlertsStore() {
  if (quotaAlertsCache) return quotaAlertsCache;
  try {
    const p = getQuotaAlertsPath();
    if (fs.existsSync(p)) {
      quotaAlertsCache = sanitizeQuotaAlertsStore(JSON.parse(fs.readFileSync(p, "utf8")));
      return quotaAlertsCache;
    }
  } catch {}
  quotaAlertsCache = sanitizeQuotaAlertsStore({});
  return quotaAlertsCache;
}

function saveQuotaAlertsStore(store) {
  const next = sanitizeQuotaAlertsStore(store);
  quotaAlertsCache = next;
  try {
    writeJsonAtomic(getQuotaAlertsPath(), next);
  } catch {}
  return next;
}

function getPublicQuotaAlerts() {
  const st = loadQuotaAlertsStore();
  return {
    waitingChats: Object.assign({}, st.waitingChats),
  };
}

function formatFamilyDisplayName(famId, loc) {
  if (famId === "gemini") return "Gemini";
  if (famId === "claudeGpt") return "Claude / GPT";
  return loc === "en" ? "AI models" : "модели ИИ";
}

function formatLocalIsoDateTime(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function computeNextUpcomingQuotaReset(nowMs = Date.now()) {
  const store = loadQuotaStore();
  const alerts = loadQuotaAlertsStore();
  const loc = getLocale();
  const waitingList = Object.values(alerts.waitingChats || {});
  let best = null;
  for (const famId of ["gemini", "claudeGpt"]) {
    const fam = store.families[famId];
    if (!fam) continue;
    const hasWaiting = waitingList.some((w) => w && (w.family === famId || w.family === "any"));
    const windows = [
      { kind: "5h", raw: fam.fiveHourReset, rem: fam.fiveHourRem, resetAtMs: fam.fiveHourResetAtMs, updatedAt: fam.fiveHourUpdatedAt },
      { kind: "weekly", raw: fam.weeklyReset, rem: fam.weeklyRem, resetAtMs: fam.weeklyResetAtMs, updatedAt: fam.weeklyUpdatedAt },
    ];
    for (let i = 0; i < windows.length; i += 1) {
      const w = windows[i];
      if ((!w.raw && !w.resetAtMs) || (!w.resetAtMs && !w.updatedAt && !fam.updatedAt)) continue;
      if (!hasWaiting && (w.rem === null || w.rem >= 99.5)) continue;
      const lr = formatWindowResetLive(w.raw, w.resetAtMs, w.updatedAt, fam.updatedAt, nowMs, loc);
      if (lr && !lr.expired && lr.resetAtMs > nowMs + 15000 && lr.resetAtMs < nowMs + 7 * 24 * 60 * 60 * 1000) {
        const cycleKey = `${famId}:${w.kind}:${Math.round(lr.resetAtMs / 60000)}`;
        if (alerts.notifiedCycles[cycleKey]) continue;
        if (!best || lr.resetAtMs < best.resetAtMs) {
          best = { family: famId, window: w.kind, resetAtMs: lr.resetAtMs, cycleKey };
        }
      }
    }
  }
  return best;
}

/**
 * Pure-ASCII WSH JScript that displays a clickable native Windows Toast Notification
 * under Antigravity (electron.app.Antigravity) even when Antigravity is closed.
 * Clicking the notification launches Antigravity.exe cleanly with zero console flash.
 */
function buildOfflineQuotaNotifierWsh(opts = {}) {
  const o = opts && typeof opts === "object" ? opts : {};
  let wshEsc = (s) => JSON.stringify(String(s || "")).replace(/[^\x20-\x7E]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  try {
    const uc = loadUpdaterCore();
    if (uc && typeof uc.wshEscapeJsString === "function") wshEsc = uc.wshEscapeJsString;
  } catch {}
  const title = String(o.title || "Antigravity");
  const body = String(o.body || "");
  const exePath = String(o.exePath || process.execPath || "");
  const alertsPath = String(o.alertsPath || "");
  const cycleKey = String(o.cycleKey || "");
  const silent = Boolean(o.silent);
  const aumid = String(o.aumid || "electron.app.Antigravity");

  const psScript = [
    "$ErrorActionPreference = 'SilentlyContinue';",
    "$exe = $env:RUDEX_AGY_EXE;",
    "$tTitle = $env:RUDEX_TOAST_TITLE;",
    "$tBody = $env:RUDEX_TOAST_BODY;",
    "$tSilent = ($env:RUDEX_TOAST_SILENT -eq '1');",
    "$aumid = $env:RUDEX_TOAST_AUMID;",
    "$shown = $false;",
    "try {",
    "  $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime];",
    "  $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime];",
    "  $escT = [System.Security.SecurityElement]::Escape($tTitle);",
    "  $escB = [System.Security.SecurityElement]::Escape($tBody);",
    "  $audio = if ($tSilent) { '<audio silent=\"true\"/>' } else { '' };",
    "  $xmlStr = '<toast><visual><binding template=\"ToastGeneric\"><text>' + $escT + '</text><text>' + $escB + '</text></binding></visual>' + $audio + '</toast>';",
    "  $doc = New-Object Windows.Data.Xml.Dom.XmlDocument;",
    "  $doc.LoadXml($xmlStr);",
    "  $toast = New-Object Windows.UI.Notifications.ToastNotification $doc;",
    "  $clicked = [ref]$false;",
    "  $null = Register-ObjectEvent -InputObject $toast -EventName Activated -SourceIdentifier 'RudexToastClick' -Action { if ($env:RUDEX_AGY_EXE -and (Test-Path $env:RUDEX_AGY_EXE)) { Start-Process -FilePath $env:RUDEX_AGY_EXE } };",
    "  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($aumid).Show($toast);",
    "  $shown = $true;",
    "  Start-Sleep -Seconds 25;",
    "  Unregister-Event -SourceIdentifier 'RudexToastClick' -ErrorAction SilentlyContinue;",
    "} catch { $shown = $false }",
    "if (-not $shown) {",
    "  try {",
    "    Add-Type -AssemblyName System.Windows.Forms;",
    "    Add-Type -AssemblyName System.Drawing;",
    "    $ni = New-Object System.Windows.Forms.NotifyIcon;",
    "    $ni.Icon = if ($exe -and (Test-Path $exe)) { [System.Drawing.Icon]::ExtractAssociatedIcon($exe) } else { [System.Drawing.SystemIcons]::Information };",
    "    $ni.Visible = $true;",
    "    $ni.BalloonTipTitle = $tTitle;",
    "    $ni.BalloonTipText = $tBody;",
    "    $ni.add_BalloonTipClicked({ if ($exe -and (Test-Path $exe)) { Start-Process -FilePath $exe } });",
    "    $ni.ShowBalloonTip(15000);",
    "    for ($i = 0; $i -lt 180; $i++) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 100 }",
    "    $ni.Dispose();",
    "  } catch {}",
    "}",
  ].join(" ");

  return [
    "var fso = new ActiveXObject('Scripting.FileSystemObject');",
    "var sh = new ActiveXObject('WScript.Shell');",
    `var agyExe = ${wshEsc(exePath)};`,
    `var alertsPath = ${wshEsc(alertsPath)};`,
    `var cycleKey = ${wshEsc(cycleKey)};`,
    "function isAgyRunning() {",
    "  try {",
    "    var wmi = GetObject('winmgmts:{impersonationLevel=impersonate}!\\\\\\\\.\\\\root\\\\cimv2');",
    "    return wmi.ExecQuery(\"SELECT ProcessId FROM Win32_Process WHERE Name = 'Antigravity.exe' AND (CommandLine LIKE '%--type=renderer%' OR CommandLine LIKE '%--type=gpu-process%' OR CommandLine LIKE '%--app-path=%')\").Count > 0;",
    "  } catch (e) { return false; }",
    "}",
    "try {",
    "  if (isAgyRunning()) WScript.Quit(0);",
    "  if (alertsPath && cycleKey && fso.FileExists(alertsPath)) {",
    "    try {",
    "      var rf = fso.OpenTextFile(alertsPath, 1, false);",
    "      var txt = rf.ReadAll();",
    "      rf.Close();",
    "      if (txt.indexOf('\"' + cycleKey + '\"') !== -1) WScript.Quit(0);",
    "    } catch (e1) {}",
    "  }",
    "  var env = sh.Environment('Process');",
    "  env('RUDEX_AGY_EXE') = agyExe;",
    `  env('RUDEX_TOAST_TITLE') = ${wshEsc(title)};`,
    `  env('RUDEX_TOAST_BODY') = ${wshEsc(body)};`,
    `  env('RUDEX_TOAST_SILENT') = ${wshEsc(silent ? "1" : "0")};`,
    `  env('RUDEX_TOAST_AUMID') = ${wshEsc(aumid)};`,
    `  sh.Run('powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -STA -Command ' + ${wshEsc('"' + psScript.replace(/"/g, '\\"') + '"')}, 0, true);`,
    "} catch (e) {}",
    "",
  ].join("\r\n");
}

function buildOfflineQuotaNotifierPosix(opts = {}) {
  const o = opts && typeof opts === "object" ? opts : {};
  const title = String(o.title || "Лимиты Antigravity восстановлены");
  const body = String(o.body || "Квоты снова доступны на 100%.");
  const alertsPath = String(o.alertsPath || "");
  const cycleKey = String(o.cycleKey || "");
  const silent = Boolean(o.silent);
  const platform = o.platform || process.platform;
  let q = (s) => "'" + String(s || "").replace(/'/g, "'\\''") + "'";
  try {
    const uc = loadUpdaterCore();
    if (uc && typeof uc.posixShellQuote === "function") q = uc.posixShellQuote;
  } catch {}
  const plistPath = platform === "darwin" ? String(o.plistPath || "") : "";
  const lines = [
    "#!/bin/sh",
    `TITLE=${q(title)}`,
    `BODY=${q(body)}`,
    `ALERTS_PATH=${q(alertsPath)}`,
    `CYCLE_KEY=${q(cycleKey)}`,
  ];
  if (platform === "darwin" && plistPath) {
    lines.push(
      `PLIST_PATH=${q(plistPath)}`,
      "cleanup_plist() {",
      '  rm -f "$PLIST_PATH" >/dev/null 2>&1 || true',
      "  launchctl remove com.rudex.quota-notify >/dev/null 2>&1 || true",
      "}",
      "trap cleanup_plist EXIT"
    );
  }
  lines.push(
    platform === "darwin"
      ? 'if pgrep -x "Antigravity" >/dev/null 2>&1 || pgrep -x "Google Antigravity" >/dev/null 2>&1 || pgrep -x "Google Antigravi" >/dev/null 2>&1 || pgrep -f "/Contents/MacOS/Google Antigravity" >/dev/null 2>&1; then exit 0; fi'
      : 'if pgrep -x "antigravity" >/dev/null 2>&1 || pgrep -x "Antigravity" >/dev/null 2>&1; then exit 0; fi',
    'if [ -n "$ALERTS_PATH" ] && [ -n "$CYCLE_KEY" ] && [ -f "$ALERTS_PATH" ]; then',
    '  if grep -Fq "\\"$CYCLE_KEY\\"" "$ALERTS_PATH" 2>/dev/null; then exit 0; fi',
    "fi"
  );
  if (platform === "darwin") {
    const soundPart = silent ? "" : ' sound name "Glass"';
    lines.push(
      'osascript -e "on run argv" -e \'display notification (item 1 of argv) with title (item 2 of argv)' + soundPart + '\' -e "end run" -- "$BODY" "$TITLE" >/dev/null 2>&1 || true'
    );
  } else {
    lines.push(
      'if command -v notify-send >/dev/null 2>&1; then notify-send -a "Antigravity" -- "$TITLE" "$BODY" >/dev/null 2>&1 || true; fi'
    );
  }
  lines.push("");
  return lines.join("\n");
}

function syncWindowsOfflineQuotaTask(forceRemove = false) {
  if (globalThis.__RUDEX_DISABLED__ && !forceRemove) return false;
  if (process.platform !== "win32") {
    const settings = loadStudioSettings();
    const qa = sanitizeQuotaAutomation(settings.quotaAutomation);
    const nextReset = (!forceRemove && qa.notifyOnReset && qa.notifyWhenClosed)
      ? computeNextUpcomingQuotaReset(Date.now())
      : null;
    const sig = nextReset ? `${nextReset.cycleKey}:${qa.notifySound ? 1 : 0}:${getLocale()}` : "NONE";
    if (sig === lastOfflineQuotaTaskSig && !forceRemove) return true;
    lastOfflineQuotaTaskSig = sig;

    const userDataDir = app.getPath("userData");
    const notifyShPath = path.join(userDataDir, "rudex-quota-notify.sh");
    if (process.platform === "darwin") {
      const plistPath = path.join(os.homedir(), "Library", "LaunchAgents", "com.rudex.quota-notify.plist");
      if (!nextReset) {
        if (!forceRemove && !fs.existsSync(notifyShPath) && !fs.existsSync(plistPath)) {
          return true;
        }
        try { if (fs.existsSync(notifyShPath)) fs.unlinkSync(notifyShPath); } catch {}
        try {
          if (fs.existsSync(plistPath)) {
            const c = execFile("launchctl", ["unload", plistPath], { timeout: 2000 }, () => {
              try { if (fs.existsSync(plistPath)) fs.unlinkSync(plistPath); } catch {}
            });
            if (c && typeof c.unref === "function") c.unref();
          }
        } catch {
          try { if (fs.existsSync(plistPath)) fs.unlinkSync(plistPath); } catch {}
        }
        return true;
      }
      const loc = getLocale();
      const famLabel = formatFamilyDisplayName(nextReset.family, loc);
      const winLabel = nextReset.window === "weekly" ? (loc === "en" ? "Weekly" : "Неделя") : (loc === "en" ? "5h" : "5ч");
      const title = loc === "en" ? "Antigravity Limits Restored" : "Лимиты Antigravity восстановлены";
      const body = loc === "en"
        ? `${famLabel} (${winLabel}) limits are refreshed (100%).`
        : `${famLabel} (${winLabel}) снова доступны (100%).`;
      try {
        fs.writeFileSync(notifyShPath, buildOfflineQuotaNotifierPosix({
          title,
          body,
          alertsPath: getQuotaAlertsPath(),
          cycleKey: nextReset.cycleKey,
          silent: !qa.notifySound,
          platform: "darwin",
          plistPath,
        }), "utf8");
        try { fs.chmodSync(notifyShPath, 0o755); } catch {}
        const dt = new Date(nextReset.resetAtMs + 5000);
        const xmlEsc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const plistXml = [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
          '<plist version="1.0"><dict>',
          "  <key>Label</key><string>com.rudex.quota-notify</string>",
          `  <key>ProgramArguments</key><array><string>/bin/sh</string><string>${xmlEsc(notifyShPath)}</string></array>`,
          "  <key>StartCalendarInterval</key><dict>",
          `    <key>Month</key><integer>${dt.getMonth() + 1}</integer>`,
          `    <key>Day</key><integer>${dt.getDate()}</integer>`,
          `    <key>Hour</key><integer>${dt.getHours()}</integer>`,
          `    <key>Minute</key><integer>${dt.getMinutes()}</integer>`,
          "  </dict>",
          "</dict></plist>",
          "",
        ].join("\n");
        fs.mkdirSync(path.dirname(plistPath), { recursive: true });
        const writeAndLoadPlist = () => {
          try {
            fs.writeFileSync(plistPath, plistXml, "utf8");
            const lc = execFile("launchctl", ["load", plistPath], { timeout: 2000 }, () => {});
            if (lc && typeof lc.unref === "function") lc.unref();
          } catch {}
        };
        if (fs.existsSync(plistPath)) {
          try {
            const uc = execFile("launchctl", ["unload", plistPath], { timeout: 2000 }, writeAndLoadPlist);
            if (uc && typeof uc.unref === "function") uc.unref();
          } catch {
            writeAndLoadPlist();
          }
        } else {
          writeAndLoadPlist();
        }
        return true;
      } catch {
        return false;
      }
    }

    // Linux: schedule via systemd-run --user if available
    if (!nextReset) {
      if (!forceRemove && !fs.existsSync(notifyShPath)) {
        return true;
      }
      try { if (fs.existsSync(notifyShPath)) fs.unlinkSync(notifyShPath); } catch {}
      try {
        const sc = execFile("systemctl", ["--user", "stop", "rudex-quota-notify.timer", "rudex-quota-notify.service"], { timeout: 2000 }, () => {});
        if (sc && typeof sc.unref === "function") sc.unref();
      } catch {}
      return true;
    }
    const loc = getLocale();
    const famLabel = formatFamilyDisplayName(nextReset.family, loc);
    const winLabel = nextReset.window === "weekly" ? (loc === "en" ? "Weekly" : "Неделя") : (loc === "en" ? "5h" : "5ч");
    const title = loc === "en" ? "Antigravity Limits Restored" : "Лимиты Antigravity восстановлены";
    const body = loc === "en"
      ? `${famLabel} (${winLabel}) limits are refreshed (100%).`
      : `${famLabel} (${winLabel}) снова доступны (100%).`;
    try {
      fs.writeFileSync(notifyShPath, buildOfflineQuotaNotifierPosix({
        title,
        body,
        alertsPath: getQuotaAlertsPath(),
        cycleKey: nextReset.cycleKey,
        silent: !qa.notifySound,
        platform: "linux",
      }), "utf8");
      try { fs.chmodSync(notifyShPath, 0o755); } catch {}
      const delaySec = Math.max(10, Math.round((nextReset.resetAtMs + 5000 - Date.now()) / 1000));
      const startSystemdTimer = () => {
        try {
          const rc = execFile("systemd-run", ["--user", "--unit=rudex-quota-notify", `--on-active=${delaySec}s`, "/bin/sh", notifyShPath], { timeout: 2500 }, () => {});
          if (rc && typeof rc.unref === "function") rc.unref();
        } catch {}
      };
      try {
        const sc = execFile("systemctl", ["--user", "stop", "rudex-quota-notify.timer", "rudex-quota-notify.service"], { timeout: 1500 }, startSystemdTimer);
        if (sc && typeof sc.unref === "function") sc.unref();
      } catch {
        startSystemdTimer();
      }
      return true;
    } catch {
      return false;
    }
  }
  const settings = loadStudioSettings();
  const qa = sanitizeQuotaAutomation(settings.quotaAutomation);
  const nextReset = (!forceRemove && qa.notifyOnReset && qa.notifyWhenClosed)
    ? computeNextUpcomingQuotaReset(Date.now())
    : null;
  const sig = nextReset ? `${nextReset.cycleKey}:${qa.notifySound ? 1 : 0}:${getLocale()}` : "NONE";
  if (sig === lastOfflineQuotaTaskSig && !forceRemove) return true;
  lastOfflineQuotaTaskSig = sig;

  const userDataDir = app.getPath("userData");
  const notifyScriptPath = path.join(userDataDir, "rudex-quota-notify.js");
  // Strictly avoid spawning wscript.exe / Schedule.Service when opt-in notifyWhenClosed is OFF and no prior task exists
  if (!nextReset && !forceRemove && !fs.existsSync(notifyScriptPath)) {
    return true;
  }

  let updaterCore = null;
  try { updaterCore = loadUpdaterCore(); } catch {}
  if (!updaterCore || typeof updaterCore.resolveWscriptExe !== "function" || !updaterCore.resolveWscriptExe()) return false;
  const wscriptExe = updaterCore.resolveWscriptExe();
  const wshEsc = updaterCore.wshEscapeJsString;
  const regScriptPath = path.join(os.tmpdir(), `rudex-sync-task-${process.pid}-${Date.now()}.js`);

  if (!nextReset) {
    try { if (fs.existsSync(notifyScriptPath)) fs.unlinkSync(notifyScriptPath); } catch {}
    const delLines = [
      "var fso = new ActiveXObject('Scripting.FileSystemObject');",
      "try { var s = new ActiveXObject('Schedule.Service'); s.Connect(); s.GetFolder('\\\\').DeleteTask('RudexQuotaResetNotify', 0); } catch (e) {}",
      "try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {}",
      "",
    ];
    try {
      fs.writeFileSync(regScriptPath, delLines.join("\r\n"), "ascii");
      return updaterCore.spawnSilentWindowsWsh(regScriptPath);
    } catch {
      return false;
    }
  }

  const loc = getLocale();
  const famLabel = formatFamilyDisplayName(nextReset.family, loc);
  const winLabel = nextReset.window === "weekly" ? (loc === "en" ? "Weekly" : "Неделя") : (loc === "en" ? "5h" : "5ч");
  const title = loc === "en" ? "Antigravity Limits Restored" : "Лимиты Antigravity восстановлены";
  const body = loc === "en"
    ? `${famLabel} (${winLabel}) limits are refreshed (100%). Click to open Antigravity.`
    : `${famLabel} (${winLabel}) снова доступны (100%). Нажмите, чтобы открыть Antigravity.`;

  try {
    const wshBody = buildOfflineQuotaNotifierWsh({
      title,
      body,
      exePath: process.execPath || "",
      alertsPath: getQuotaAlertsPath(),
      cycleKey: nextReset.cycleKey,
      silent: !qa.notifySound,
    });
    fs.writeFileSync(notifyScriptPath, wshBody, "ascii");
    const boundaryIso = formatLocalIsoDateTime(nextReset.resetAtMs + 5000);
    const regLines = [
      "var fso = new ActiveXObject('Scripting.FileSystemObject');",
      "try {",
      "  var svc = new ActiveXObject('Schedule.Service');",
      "  svc.Connect();",
      "  var root = svc.GetFolder('\\\\');",
      "  var td = svc.NewTask(0);",
      "  td.RegistrationInfo.Description = 'Rudex offline quota reset notification for Antigravity';",
      "  td.Settings.Enabled = true;",
      "  td.Settings.StartWhenAvailable = true;",
      "  td.Settings.DisallowStartIfOnBatteries = false;",
      "  td.Settings.StopIfGoingOnBatteries = false;",
      "  var tr = td.Triggers.Create(1);",
      `  tr.StartBoundary = ${wshEsc(boundaryIso)};`,
      "  tr.Enabled = true;",
      "  var act = td.Actions.Create(0);",
      `  act.Path = ${wshEsc(wscriptExe)};`,
      `  act.Arguments = ${wshEsc('//B //Nologo //E:JScript "' + notifyScriptPath + '"')};`,
      "  root.RegisterTaskDefinition('RudexQuotaResetNotify', td, 6, null, null, 3);",
      "} catch (e) {}",
      "try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {}",
      "",
    ];
    fs.writeFileSync(regScriptPath, regLines.join("\r\n"), "ascii");
    return updaterCore.spawnSilentWindowsWsh(regScriptPath);
  } catch {
    return false;
  }
}

function broadcastQuotaRestored(payload) {
  try {
    for (const wc of webContents.getAllWebContents()) {
      if (isTrustedBroadcastWebContents(wc)) {
        wc.send("agy-studio:quota-restored", payload);
      }
    }
  } catch {}
}

function evaluateQuotaResetTransitions(nowMs = Date.now(), opts = {}) {
  const store = loadQuotaStore();
  const alerts = loadQuotaAlertsStore();
  const settings = loadStudioSettings();
  const qa = sanitizeQuotaAutomation(settings.quotaAutomation);
  const loc = getLocale();
  const triggered = [];
  let dirty = false;

  for (const famId of ["gemini", "claudeGpt"]) {
    const fam = store.families[famId];
    if (!fam || (!fam.updatedAt && !fam.fiveHourResetAtMs && !fam.weeklyResetAtMs && !fam.fiveHourUpdatedAt && !fam.weeklyUpdatedAt)) continue;
    const waitingForFam = Object.values(alerts.waitingChats || {}).some(
      (w) => w && (w.family === famId || w.family === "any")
    );
    const windows = [
      { kind: "5h", raw: fam.fiveHourReset, rem: fam.fiveHourRem, resetAtMs: fam.fiveHourResetAtMs, updatedAt: fam.fiveHourUpdatedAt },
      { kind: "weekly", raw: fam.weeklyReset, rem: fam.weeklyRem, resetAtMs: fam.weeklyResetAtMs, updatedAt: fam.weeklyUpdatedAt },
    ];
    for (let i = 0; i < windows.length; i += 1) {
      const w = windows[i];
      if (!w.raw && !w.resetAtMs) continue;
      if (!waitingForFam && (w.rem === null || w.rem >= 99.5)) continue;
      const lr = formatWindowResetLive(w.raw, w.resetAtMs, w.updatedAt, fam.updatedAt, nowMs, loc);
      if (!lr || !lr.expired || !lr.resetAtMs) continue;
      // Ignore very old resets (>6h ago) so reopening after days never replays ancient toasts
      if (nowMs - lr.resetAtMs > 6 * 60 * 60 * 1000) continue;
      const cycleKey = `${famId}:${w.kind}:${Math.round(lr.resetAtMs / 60000)}`;
      if (alerts.notifiedCycles[cycleKey]) continue;

      alerts.notifiedCycles[cycleKey] = nowMs;
      dirty = true;
      const ev = { family: famId, window: w.kind, resetAtMs: lr.resetAtMs, cycleKey };
      triggered.push(ev);

      if (qa.notifyOnReset && !opts.skipNotification) {
        const famLabel = formatFamilyDisplayName(famId, loc);
        const winLabel = w.kind === "weekly" ? (loc === "en" ? "Weekly" : "Неделя") : (loc === "en" ? "5h" : "5ч");
        showDesktopNotification({
          title: loc === "en" ? "Antigravity Limits Restored" : "Лимиты Antigravity восстановлены",
          body: loc === "en"
            ? `${famLabel} (${winLabel}) limits are back to 100%. Click to open Antigravity.`
            : `${famLabel} (${winLabel}) снова доступны на 100%. Нажмите, чтобы открыть Antigravity.`,
          silent: !qa.notifySound,
          payload: { type: "quota-reset", family: famId, window: w.kind, cycleKey },
        });
      }
      if (!opts.skipBroadcast) {
        broadcastQuotaRestored(Object.assign({}, ev, { waitingChats: Object.assign({}, alerts.waitingChats) }));
      }
    }
  }

  if (dirty) {
    saveQuotaAlertsStore(alerts);
    if (!opts.skipOfflineSync) syncWindowsOfflineQuotaTask(false);
  }
  return triggered;
}

function startQuotaAutomationMonitor() {
  if (quotaMonitorTimer) return;
  quotaMonitorTimer = setInterval(() => {
    try {
      evaluateQuotaResetTransitions(Date.now());
    } catch {}
  }, 20000);
  if (quotaMonitorTimer && typeof quotaMonitorTimer.unref === "function") quotaMonitorTimer.unref();
  if (!quotaQuitHooked && app && typeof app.on === "function") {
    quotaQuitHooked = true;
    app.on("will-quit", () => {
      stopIdleUpdate();
      try { syncWindowsOfflineQuotaTask(false); } catch {}
      try { stopPcEngineDaemonQuietly(); } catch {}
    });
  }
  setTimeout(() => {
    try {
      evaluateQuotaResetTransitions(Date.now());
      syncWindowsOfflineQuotaTask(false);
    } catch {}
  }, 6000).unref();
}

function resolveHotkeyTargetWebContents(contents) {
  try {
    if (contents && typeof contents.send === "function" && !(typeof contents.isDestroyed === "function" && contents.isDestroyed())) {
      const looksLikeRealWc = typeof contents.getURL === "function" || typeof contents.getType === "function";
      if (!looksLikeRealWc || isTrustedBroadcastWebContents(contents)) {
        return contents;
      }
    }
  } catch {}
  try {
    const utils = require("./utils");
    if (utils && typeof utils.getHubWebContents === "function") {
      const focused =
        (typeof utils.getFocusedHubWindow === "function" && utils.getFocusedHubWindow()) ||
        (BaseWindow && typeof BaseWindow.getFocusedWindow === "function" && BaseWindow.getFocusedWindow()) ||
        (BrowserWindow && typeof BrowserWindow.getFocusedWindow === "function" && BrowserWindow.getFocusedWindow()) ||
        null;
      if (focused && !(typeof focused.isDestroyed === "function" && focused.isDestroyed())) {
        const hubWc = utils.getHubWebContents(focused);
        if (hubWc && isTrustedBroadcastWebContents(hubWc)) return hubWc;
      }
      const localWins = typeof utils.getLocalHubWindows === "function" ? utils.getLocalHubWindows() : [];
      if (Array.isArray(localWins)) {
        for (let i = 0; i < localWins.length; i += 1) {
          const hubWc = utils.getHubWebContents(localWins[i]);
          if (hubWc && isTrustedBroadcastWebContents(hubWc)) return hubWc;
        }
      }
    }
  } catch {}
  try {
    if (webContents && typeof webContents.getAllWebContents === "function") {
      const all = webContents.getAllWebContents();
      for (let i = 0; i < all.length; i += 1) {
        if (isTrustedBroadcastWebContents(all[i])) return all[i];
      }
    }
  } catch {}
  return null;
}

function togglePanelFromHotkey(contents) {
  if (globalThis.__RUDEX_DISABLED__) return;
  const now = Date.now();
  if (now - lastPanelHotkeyAt < 180) return;
  lastPanelHotkeyAt = now;
  try {
    const target = resolveHotkeyTargetWebContents(contents);
    if (target && !target.isDestroyed()) {
      target.send("agy-studio:toggle-panel");
    }
  } catch {}
}

function toggleLiveEditFromHotkey(contents) {
  if (globalThis.__RUDEX_DISABLED__) return;
  const now = Date.now();
  if (now - lastLiveEditHotkeyAt < 180) return;
  lastLiveEditHotkeyAt = now;
  try {
    const target = resolveHotkeyTargetWebContents(contents);
    if (target && !target.isDestroyed()) {
      target.send("agy-studio:toggle-live-edit");
    }
  } catch {}
}

let lastCustomHotkeyAt = 0;
let isRecordingKeybinding = false;
let isRecordingKeybindingTimer = null;

function setRecordingKeybinding(active) {
  isRecordingKeybinding = Boolean(active);
  if (isRecordingKeybindingTimer) {
    clearTimeout(isRecordingKeybindingTimer);
    isRecordingKeybindingTimer = null;
  }
  if (isRecordingKeybinding) {
    isRecordingKeybindingTimer = setTimeout(() => {
      isRecordingKeybinding = false;
      isRecordingKeybindingTimer = null;
    }, 30000);
    if (typeof isRecordingKeybindingTimer.unref === "function") isRecordingKeybindingTimer.unref();
  }
  return isRecordingKeybinding;
}

const PUNCT_TO_CODE = {
  "[": "bracketleft",
  "]": "bracketright",
  ";": "semicolon",
  "'": "quote",
  ",": "comma",
  ".": "period",
  "/": "slash",
  "\\": "backslash",
  "`": "backquote",
  "-": "minus",
  "=": "equal",
};

function matchInputToCombo(input, comboStr, opts) {
  if (!input || !comboStr) return false;
  const normalizedCombo = String(comboStr).trim() === "+"
    ? "Plus"
    : String(comboStr).trim().replace(/\+\s*\+$/, "+Plus");
  const parts = normalizedCombo.split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  const platform = (opts && typeof opts.platform === "string" && opts.platform) || process.platform;
  const isMac = platform === "darwin";
  let wantCtrl = false;
  let wantMeta = false;
  let wantAlt = false;
  let wantShift = false;
  let wantKey = "";
  for (let i = 0; i < parts.length; i += 1) {
    const low = parts[i].toLowerCase();
    if (low === "ctrl" || low === "control") wantCtrl = true;
    else if (low === "cmd" || low === "meta") {
      if (isMac) wantMeta = true;
      else wantCtrl = true;
    } else if (low === "alt" || low === "option") wantAlt = true;
    else if (low === "shift") wantShift = true;
    else wantKey = parts[i].toLowerCase();
  }
  if (!wantKey) return false;
  const hasAlt = Boolean(input.alt);
  const hasShift = Boolean(input.shift);
  if (isMac) {
    if (Boolean(input.control) !== wantCtrl || Boolean(input.meta) !== wantMeta || hasAlt !== wantAlt || hasShift !== wantShift) return false;
  } else {
    const hasCtrl = Boolean(input.control || input.meta);
    if (hasCtrl !== wantCtrl || hasAlt !== wantAlt || hasShift !== wantShift) return false;
  }
  const inKey = typeof input.key === "string" ? input.key.toLowerCase() : "";
  const inCode = typeof input.code === "string" ? input.code.toLowerCase() : "";
  if (inKey === wantKey) return true;
  if (wantKey === "pageup" && (inKey === "pageup" || inKey === "prior" || inCode === "pageup")) return true;
  if (wantKey === "pagedown" && (inKey === "pagedown" || inKey === "next" || inCode === "pagedown")) return true;
  if (wantKey === "insert" && (inKey === "insert" || inKey === "ins" || inCode === "insert")) return true;
  if (wantKey === "delete" && (inKey === "delete" || inKey === "del" || inCode === "delete")) return true;
  if (wantKey === "space" && (inKey === " " || inCode === "space")) return true;
  if (wantKey === "plus" && (inKey === "+" || inCode === "numpadadd" || (inCode === "equal" && hasShift))) return true;
  if (wantKey === "minus" && (inKey === "-" || inCode === "minus" || inCode === "numpadsubtract")) return true;
  if (wantKey === "-" && (inCode === "minus" || inCode === "numpadsubtract")) return true;
  if (wantKey === "equal" && (inKey === "=" || inCode === "equal")) return true;
  if (Object.prototype.hasOwnProperty.call(PUNCT_TO_CODE, wantKey) && inCode === PUNCT_TO_CODE[wantKey]) return true;
  if (wantKey.length === 1 && inCode === "key" + wantKey) return true;
  if (/^\d$/.test(wantKey) && inCode === "digit" + wantKey) return true;
  if (inCode === wantKey) return true;
  return false;
}

function handleKeybindingEvent(contents, input) {
  if (globalThis.__RUDEX_DISABLED__ || isRecordingKeybinding) return false;
  if (!input || (input.type !== "keyDown" && input.type !== "rawKeyDown") || input.isAutoRepeat) return false;
  const settings = loadStudioSettings();
  const kb = settings && settings.keybindings ? settings.keybindings : DEFAULT_KEYBINDINGS;
  const globalSummonOn = Boolean(settings && settings.pcControl && settings.pcControl.globalSummonEnabled);
  for (const action of Object.keys(kb)) {
    if (!globalSummonOn && (action === "summonOsContext" || action === "summonOsVoice")) continue;
    const combo = kb[action];
    if (!combo) continue;
    if (!matchInputToCombo(input, combo)) continue;
    if (action === "toggleLocale") {
      const now = Date.now();
      if (now - lastCustomHotkeyAt < 160) return true;
      lastCustomHotkeyAt = now;
      toggleLocaleFromHotkey();
      return true;
    }
    const target = resolveHotkeyTargetWebContents(contents);
    if (!target) return false;
    const now = Date.now();
    if (now - lastCustomHotkeyAt < 160) return true;
    lastCustomHotkeyAt = now;
    if (action === "toggleStudio") {
      togglePanelFromHotkey(target);
      return true;
    }
    try {
      if (!target.isDestroyed()) {
        target.send("agy-studio:hotkey-action", { action });
      }
    } catch {}
    return true;
  }
  return false;
}

function getLiveEditsDir() {
  return path.join(app.getPath("userData"), "studio_live_edits");
}

function getLiveEditsQueueDir() {
  return path.join(getLiveEditsDir(), "queue");
}

function getLiveEditsDeliveredDir() {
  return path.join(getLiveEditsDir(), "delivered");
}

function getLiveEditsExpiredDir() {
  return path.join(getLiveEditsDir(), "expired");
}

function getLiveEditsFlagPath() {
  return path.join(getLiveEditsDir(), "pending.flag");
}

function getLiveEditsMediaDir() {
  return path.join(getLiveEditsDir(), "media");
}

function syncLiveEditsPendingFlag(hasPending) {
  const flagPath = getLiveEditsFlagPath();
  try {
    if (hasPending) {
      fs.mkdirSync(path.dirname(flagPath), { recursive: true });
      fs.writeFileSync(flagPath, String(Date.now()), "utf8");
    } else if (fs.existsSync(flagPath)) {
      fs.unlinkSync(flagPath);
    }
    syncAgentProfileFlags();
  } catch {}
}

function migrateLegacyLiveEditsInbox() {
  const legacyPath = path.join(getLiveEditsDir(), "inbox.json");
  if (!fs.existsSync(legacyPath)) return;
  try {
    const parsed = JSON.parse(fs.readFileSync(legacyPath, "utf8"));
    const items = parsed && Array.isArray(parsed.items) ? parsed.items : [];
    const now = Date.now();
    for (const it of items.slice(-40)) {
      if (!it || typeof it !== "object" || typeof it.id !== "string") continue;
      const safeId = it.id.replace(/[^a-zA-Z0-9._-]/g, "");
      if (!safeId) continue;
      const fileName = safeId + ".json";
      if (it.status === "pending" && now - (Number(it.createdAt) || 0) < LIVE_EDIT_MAX_AGE_MS) {
        writeJsonAtomic(path.join(getLiveEditsQueueDir(), fileName), it);
      } else {
        const dest = it.status === "expired" ? getLiveEditsExpiredDir() : getLiveEditsDeliveredDir();
        writeJsonAtomic(path.join(dest, fileName), Object.assign({}, it, { status: it.status === "pending" ? "expired" : (it.status || "delivered") }));
      }
    }
    fs.unlinkSync(legacyPath);
  } catch {}
}

function readLiveEditDir(dirPath) {
  const out = [];
  if (!fs.existsSync(dirPath)) return out;
  try {
    const files = fs.readdirSync(dirPath).filter((n) => n.endsWith(".json") && !n.includes(".tmp-") && !n.includes(".claim-"));
    for (const f of files) {
      try {
        const full = path.join(dirPath, f);
        const obj = JSON.parse(fs.readFileSync(full, "utf8"));
        if (obj && typeof obj === "object" && typeof obj.id === "string") {
          out.push({ fileName: f, fullPath: full, item: obj });
        }
      } catch {}
    }
  } catch {}
  return out;
}

function pruneUnreferencedLiveEditMedia(items) {
  if (hasInflightLiveEditQueueClaims(getLiveEditsQueueDir())) return;
  const mediaDir = getLiveEditsMediaDir();
  if (!fs.existsSync(mediaDir)) return;
  const used = new Set();
  for (const it of items) {
    const imgs = it && Array.isArray(it.images) ? it.images : [];
    for (const im of imgs) {
      if (typeof im === "string" && im) used.add(path.resolve(im).toLowerCase());
      else if (im && typeof im.path === "string" && im.path) used.add(path.resolve(im.path).toLowerCase());
    }
    const fls = it && Array.isArray(it.files) ? it.files : [];
    for (const fl of fls) {
      if (typeof fl === "string" && fl) used.add(path.resolve(fl).toLowerCase());
      else if (fl && typeof fl.path === "string" && fl.path) used.add(path.resolve(fl.path).toLowerCase());
    }
  }
  try {
    for (const ent of fs.readdirSync(mediaDir, { withFileTypes: true })) {
      if (!ent.isFile()) continue;
      const full = path.resolve(mediaDir, ent.name);
      if (!used.has(full.toLowerCase())) {
        try { fs.unlinkSync(full); } catch {}
      }
    }
  } catch {}
}

function hydrateLiveEditAudioPreviews(items) {
  const MAX_AUDIO_PREVIEW_BYTES = 5 * 1024 * 1024;
  let previewBudget = 12 * 1024 * 1024;
  return (Array.isArray(items) ? items : []).map((it) => {
    if (!it || !Array.isArray(it.files) || it.files.length === 0) return it;
    let changed = false;
    const nextFiles = it.files.map((fl) => {
      if (!fl || typeof fl !== "object" || fl.previewDataUrl) return fl;
      const mime = String(fl.mime || "").split(";")[0].trim().toLowerCase();
      const isAudio = mime.startsWith("audio/") || /\.(?:webm|ogg|opus|wav|mp3|m4a|mp4|aac|flac)$/i.test(String(fl.name || ""));
      if (!isAudio || !fl.path || typeof fl.path !== "string") return fl;
      try {
        if (!fs.existsSync(fl.path)) return fl;
        const st = fs.statSync(fl.path);
        if (!st.isFile() || st.size <= 0 || st.size > MAX_AUDIO_PREVIEW_BYTES || st.size > previewBudget) return fl;
        previewBudget -= st.size;
        const effMime = inferLiveEditAudioMime(fl.name || fl.path, mime);
        const b64 = fs.readFileSync(fl.path).toString("base64");
        changed = true;
        return Object.assign({}, fl, { previewDataUrl: `data:${effMime};base64,${b64}` });
      } catch {}
      return fl;
    });
    return changed ? Object.assign({}, it, { files: nextFiles }) : it;
  });
}

const LIVE_EDIT_PROMOTE_STALE_MS = 15000;

function isProcessAliveSafe(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  if (n === process.pid) return true;
  try {
    process.kill(n, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === "EPERM");
  }
}

function recoverStaleLiveEditPromotes(queueDir, nowMs = Date.now(), staleMs = LIVE_EDIT_PROMOTE_STALE_MS) {
  let recovered = 0;
  if (!queueDir || !fs.existsSync(queueDir)) return recovered;
  try {
    const names = fs.readdirSync(queueDir);
    for (let i = 0; i < names.length; i += 1) {
      const name = names[i];
      const m = /^(.+\.json)\.(?:promote|claim-expire|claim-cancel|claim-edit|tmp-edit)-(\d+)-[a-z0-9]+$/i.exec(name);
      if (!m) continue;
      const claimFull = path.join(queueDir, name);
      const baseFull = path.join(queueDir, m[1]);
      const ownerPid = Number(m[2]);
      const isCancelClaim = /\.json\.claim-cancel-/i.test(name);
      try {
        const st = fs.statSync(claimFull);
        const ageMs = nowMs - (st.mtimeMs || 0);
        const ownerDead = ownerPid > 0 && ownerPid !== process.pid && !isProcessAliveSafe(ownerPid);
        if (!ownerDead && ageMs < staleMs) continue;
        if (isCancelClaim || fs.existsSync(baseFull)) {
          fs.unlinkSync(claimFull);
        } else {
          fs.renameSync(claimFull, baseFull);
          recovered += 1;
        }
      } catch {}
    }
  } catch {}
  if (recovered > 0) {
    syncLiveEditsPendingFlag(true);
  }
  return recovered;
}

function hasInflightLiveEditQueueClaims(queueDir) {
  if (!queueDir || !fs.existsSync(queueDir)) return false;
  try {
    const names = fs.readdirSync(queueDir);
    for (let i = 0; i < names.length; i += 1) {
      if (/\.json\.(?:claim|claim-expire|claim-cancel|claim-edit|promote|tmp-edit)-\d+-[a-z0-9]+$/i.test(names[i])) return true;
    }
  } catch {}
  return false;
}

function loadAllLiveEdits() {
  migrateLegacyLiveEditsInbox();
  const queueDir = getLiveEditsQueueDir();
  const deliveredDir = getLiveEditsDeliveredDir();
  const expiredDir = getLiveEditsExpiredDir();
  const now = Date.now();
  recoverStaleLiveEditPromotes(queueDir, now);

  const queueEntries = readLiveEditDir(queueDir);
  const pendingItems = [];
  const expiredMoved = [];

  for (const ent of queueEntries) {
    const it = ent.item;
    const age = now - Math.max(Number(it.createdAt) || 0, Number(it.lastSubagentTouchAt) || 0);
    const isUnpromoted = !it.chatKey || it.chatKey === "__new__" || String(it.chatKey).startsWith("chat-");
    if (age > LIVE_EDIT_MAX_AGE_MS || (it.fallbackAny === true && isUnpromoted && age > LIVE_EDIT_FALLBACK_MAX_AGE_MS)) {
      const claimPath = `${ent.fullPath}.claim-expire-${process.pid}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        // Atomically claim before moving to expiredDir so rudex-hook.js cannot simultaneously deliver it
        fs.renameSync(ent.fullPath, claimPath);
      } catch {
        continue;
      }
      const nextIt = Object.assign({}, it, { status: "expired", expiredAt: now });
      try {
        writeJsonAtomic(path.join(expiredDir, ent.fileName), nextIt);
        try { fs.unlinkSync(claimPath); } catch {}
        expiredMoved.push(nextIt);
      } catch {
        try { if (fs.existsSync(claimPath) && !fs.existsSync(ent.fullPath)) fs.renameSync(claimPath, ent.fullPath); } catch {}
      }
    } else {
      pendingItems.push(Object.assign({}, it, { status: "pending" }));
    }
  }

  const deliveredEntries = readLiveEditDir(deliveredDir);
  const expiredEntries = readLiveEditDir(expiredDir);
  const archive = deliveredEntries.concat(expiredEntries);
  archive.sort((a, b) => (a.item.createdAt || 0) - (b.item.createdAt || 0));
  let prunedArchive = false;
  if (archive.length > 40) {
    const toRemove = archive.slice(0, archive.length - 40);
    for (const rem of toRemove) {
      try { fs.unlinkSync(rem.fullPath); prunedArchive = true; } catch {}
    }
  }
  const keptArchive = archive.slice(-40).map((e) => e.item);
  const removedIds = new Set(archive.length > 40 ? archive.slice(0, archive.length - 40).map((e) => e.item && e.item.id).filter(Boolean) : []);
  const all = pendingItems.concat(
    keptArchive,
    expiredMoved.filter((x) => x && !removedIds.has(x.id) && !keptArchive.some((k) => k.id === x.id))
  );
  all.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  if (prunedArchive) {
    pruneUnreferencedLiveEditMedia(all);
  }

  const hasAnyPendingOrClaimed = pendingItems.length > 0 || hasInflightLiveEditQueueClaims(queueDir);
  syncLiveEditsPendingFlag(hasAnyPendingOrClaimed);
  if (!hasAnyPendingOrClaimed) {
    stopLiveEditWatchers();
  }
  // Archive limits are independent from the queue. The cleanup pass must
  // always see every outstanding media reference, even in a very busy chat.
  return { items: all, hasPending: pendingItems.length > 0 };
}

function liveEditOwner(item) {
  // normalizeChatKey("") is "__new__". Empty delivery IDs are not owners!
  const delivered = typeof item.deliveredConversationId === "string" ? item.deliveredConversationId.trim() : "";
  return normalizeChatKey(delivered || item.chatKey || item.conversationId);
}

function recentLiveEdits(items, limit) {
  const all = Array.isArray(items) ? items : [];
  return all.filter((x, i) => x && (x.status === "pending" || i >= all.length - limit));
}

function filterLiveEditsForChat(items, chatKey) {
  const norm = normalizeChatKey(chatKey);
  const own = (Array.isArray(items) ? items : []).filter(x => x && liveEditOwner(x) === norm);
  return hydrateLiveEditAudioPreviews(recentLiveEdits(own, 20));
}

function liveEditView(items, key) {
  return { chatKey: key, items: filterLiveEditsForChat(items, key), allItems: recentLiveEdits(items, 30) };
}

function broadcastLiveEditsChanged(items) {
  const list = recentLiveEdits(items, 30);
  const sig = list.map((x) => `${x.id}:${x.chatKey || ""}:${x.status}:${x.urgent ? 1 : 0}:${x.superseded ? 1 : 0}:${(x.text || "").length}:${x.deliveredAt || 0}:${x.updatedAt || 0}`).join("|");
  if (sig === liveEditLastBroadcastSig) return;
  liveEditLastBroadcastSig = sig;
  const payload = { items: hydrateLiveEditAudioPreviews(list) };
  try {
    for (const wc of webContents.getAllWebContents()) {
      if (isTrustedBroadcastWebContents(wc)) {
        wc.send("agy-studio:live-edits-changed", payload);
      }
    }
  } catch {}
}

function stopLiveEditWatchers() {
  if (liveEditDebounceTimer) {
    clearTimeout(liveEditDebounceTimer);
    liveEditDebounceTimer = null;
  }
  if (queueWatcher) {
    try { queueWatcher.close(); } catch {}
    queueWatcher = null;
  }
  if (deliveredWatcher) {
    try { deliveredWatcher.close(); } catch {}
    deliveredWatcher = null;
  }
}

function ensureLiveEditWatcher() {
  const queueDir = getLiveEditsQueueDir();
  const deliveredDir = getLiveEditsDeliveredDir();
  fs.mkdirSync(queueDir, { recursive: true });
  fs.mkdirSync(deliveredDir, { recursive: true });

  const scheduleSync = () => {
    if (liveEditDebounceTimer) clearTimeout(liveEditDebounceTimer);
    liveEditDebounceTimer = setTimeout(() => {
      liveEditDebounceTimer = null;
      const { items } = loadAllLiveEdits();
      broadcastLiveEditsChanged(items);
    }, 150);
  };

  if (!queueWatcher) {
    try {
      queueWatcher = fs.watch(queueDir, () => scheduleSync());
      queueWatcher.on("error", () => {});
    } catch {}
  }
  if (!deliveredWatcher) {
    try {
      deliveredWatcher = fs.watch(deliveredDir, () => scheduleSync());
      deliveredWatcher.on("error", () => {});
    } catch {}
  }
}

function promotePendingLiveEditsChatKey(oldKeys, newUuid) {
  if (!UUID_EXACT_RE.test(newUuid)) return;
  const queueDir = getLiveEditsQueueDir();
  const entries = readLiveEditDir(queueDir);
  const oldSet = new Set(oldKeys.filter(Boolean).map((k) => normalizeChatKey(k)));
  let updated = false;
  let requeued = false;
  for (const ent of entries) {
    const it = ent.item;
    if (it.status !== "pending") continue;
    const xk = normalizeChatKey(it.chatKey);
    const isUnpromoted = !xk || xk === "__new__" || xk.startsWith("chat-");
    if (oldSet.has(xk) || (it.fallbackAny === true && isUnpromoted)) {
      const claimPath = `${ent.fullPath}.promote-${process.pid}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        // Atomically claim before rewriting so we never resurrect an item already claimed by rudex-hook.js
        fs.renameSync(ent.fullPath, claimPath);
      } catch {
        continue;
      }
      const nextIt = Object.assign({}, it, { chatKey: newUuid, fallbackAny: false });
      try {
        writeJsonAtomic(ent.fullPath, nextIt);
        try { fs.unlinkSync(claimPath); } catch {}
        updated = true;
      } catch {
        try {
          if (fs.existsSync(claimPath) && !fs.existsSync(ent.fullPath)) {
            fs.renameSync(claimPath, ent.fullPath);
          }
        } catch {}
        requeued = true;
      } finally {
        // Restore pending.flag so a concurrent hook pass that ignored *.promote-* cannot leave the queue frozen
        if (fs.existsSync(ent.fullPath) || fs.existsSync(claimPath)) {
          syncLiveEditsPendingFlag(true);
        }
      }
    }
  }
  if (updated || requeued) {
    const { items } = loadAllLiveEdits();
    broadcastLiveEditsChanged(items);
  }
}

function saveLiveEditImagePayload(imgObj, idx) {
  if (!imgObj || typeof imgObj !== "object") return null;
  const maxBytes = 20 * 1024 * 1024;
  const mediaDir = getLiveEditsMediaDir();
  fs.mkdirSync(mediaDir, { recursive: true });
  const extFromMime = (mime) => {
    const m = String(mime || "").toLowerCase();
    if (m.includes("jpeg") || m.includes("jpg")) return ".jpg";
    if (m.includes("webp")) return ".webp";
    if (m.includes("gif")) return ".gif";
    return ".png";
  };

  if (typeof imgObj.sourcePath === "string" && imgObj.sourcePath.trim()) {
    const src = path.resolve(imgObj.sourcePath.trim());
    if (!allowedLiveEditSourcePaths.has(src)) return null;
    if (!fs.existsSync(src)) return null;
    const ext = path.extname(src).toLowerCase();
    if (![".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) return null;
    const st = fs.statSync(src);
    if (!st.isFile() || st.size <= 0 || st.size > maxBytes) return null;
    const destName = `le-${Date.now()}-${++liveEditMediaSeqCounter}-${idx}${ext}`;
    const destPath = path.join(mediaDir, destName);
    fs.copyFileSync(src, destPath);
    return {
      name: typeof imgObj.name === "string" && imgObj.name ? imgObj.name.slice(0, 64) : path.basename(src),
      mime: STUDIO_MEDIA_MIMES[ext] || "image/png",
      path: destPath,
      sizeBytes: st.size,
    };
  }

  if (typeof imgObj.dataUrl === "string" && imgObj.dataUrl.startsWith("data:image/")) {
    const commaIdx = imgObj.dataUrl.indexOf(",");
    if (commaIdx <= 0) return null;
    const header = imgObj.dataUrl.slice(0, commaIdx);
    const b64 = imgObj.dataUrl.slice(commaIdx + 1);
    const mimeMatch = /^data:(image\/[a-z0-9+.-]+);base64$/i.exec(header);
    if (!mimeMatch) return null;
    const buf = Buffer.from(b64, "base64");
    if (!buf || buf.length === 0 || buf.length > maxBytes) return null;
    const mime = mimeMatch[1].toLowerCase();
    const ext = extFromMime(mime);
    const destName = `le-${Date.now()}-${++liveEditMediaSeqCounter}-${idx}${ext}`;
    const destPath = path.join(mediaDir, destName);
    fs.writeFileSync(destPath, buf);
    return {
      name: typeof imgObj.name === "string" && imgObj.name ? imgObj.name.slice(0, 64) : ("screenshot" + ext),
      mime,
      path: destPath,
      sizeBytes: buf.length,
    };
  }
  return null;
}

function saveLiveEditFilePayload(fileObj, idx) {
  if (!fileObj || typeof fileObj !== "object") return null;
  const maxBytes = 20 * 1024 * 1024;
  const mediaDir = getLiveEditsMediaDir();
  fs.mkdirSync(mediaDir, { recursive: true });
  const rawName = typeof fileObj.name === "string" && fileObj.name.trim() ? path.basename(fileObj.name.trim()) : `attachment-${idx + 1}.bin`;
  const cleanName = rawName.replace(/[^a-zA-Z0-9._\u0400-\u04FF-]/g, "_").replace(/^\.+/, "").slice(0, 72) || `attachment-${idx + 1}.bin`;

  if (typeof fileObj.path === "string" && fileObj.path.trim()) {
    try {
      const rawSrc = fileObj.path.trim();
      if (isUncNetworkPath(rawSrc) || !path.isAbsolute(rawSrc)) return null;
      const src = path.resolve(rawSrc);
      if (isUncNetworkPath(src)) return null;
      const managedDirs = [mediaDir, getComposerDraftsMediaDir(), getInputHistoryMediaDir()];
      const isAllowedSrc = allowedLiveEditSourcePaths.has(src) || managedDirs.some((d) => d && isPathInsideRoot(d, src));
      if (!isAllowedSrc || !fs.existsSync(src)) return null;
      const lst = fs.lstatSync(src);
      if (lst.isSymbolicLink() || !lst.isFile() || lst.size <= 0 || lst.size > maxBytes) return null;
      const st = lst;
      const mime = typeof fileObj.mime === "string" && fileObj.mime.trim()
        ? fileObj.mime.split(";")[0].trim().toLowerCase()
        : (/\.(?:webm|ogg|opus|wav|mp3|m4a|mp4|aac|flac)$/i.test(src) ? inferLiveEditAudioMime(src, "") : "application/octet-stream");
      let finalName = cleanName;
      if (mime.startsWith("audio/") && !/\.(?:webm|ogg|opus|wav|mp3|m4a|mp4|aac|flac)$/i.test(finalName)) {
        finalName = (finalName.replace(/\.[^.]+$/, "") || `voice-memo-${idx + 1}`) + extFromAudioMime(mime);
      }
      const destName = `le-file-${Date.now()}-${++liveEditMediaSeqCounter}-${idx}-${finalName}`;
      const destPath = path.join(mediaDir, destName);
      fs.copyFileSync(src, destPath);
      return {
        name: finalName,
        mime,
        path: destPath,
        sizeBytes: st.size,
      };
    } catch {
      return null;
    }
  }

  if (typeof fileObj.dataUrl === "string" && fileObj.dataUrl.startsWith("data:")) {
    const commaIdx = fileObj.dataUrl.indexOf(",");
    if (commaIdx <= 0) return null;
    const header = fileObj.dataUrl.slice(0, commaIdx);
    const b64 = fileObj.dataUrl.slice(commaIdx + 1);
    if (!/;base64$/i.test(header)) return null;
    const buf = Buffer.from(b64, "base64");
    if (!buf || buf.length === 0 || buf.length > maxBytes) return null;
    const mimeMatch = /^data:([^;,]+)/i.exec(header);
    const mime = mimeMatch
      ? mimeMatch[1].trim().toLowerCase()
      : (typeof fileObj.mime === "string" && fileObj.mime.trim() ? fileObj.mime.split(";")[0].trim().toLowerCase() : "application/octet-stream");
    let finalName = cleanName;
    if (mime.startsWith("audio/") && !/\.(?:webm|ogg|opus|wav|mp3|m4a|mp4|aac|flac)$/i.test(finalName)) {
      finalName = (finalName.replace(/\.[^.]+$/, "") || `voice-memo-${idx + 1}`) + extFromAudioMime(mime);
    }
    const destName = `le-file-${Date.now()}-${++liveEditMediaSeqCounter}-${idx}-${finalName}`;
    const destPath = path.join(mediaDir, destName);
    fs.writeFileSync(destPath, buf);
    return {
      name: finalName,
      mime,
      path: destPath,
      sizeBytes: buf.length,
    };
  }
  return null;
}

const MAX_COMPOSER_DRAFTS = 500;
const MAX_DRAFT_ATTACHMENTS = 8;
const MAX_INPUT_HISTORY_ITEMS = 20;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const DRAFT_TTL_MS = 0; // Permanent: saved drafts never expire by age until sent or manually cleared

function getComposerDraftsPath() {
  return path.join(app.getPath("userData"), "agy_studio_drafts.json");
}

function getComposerDraftsMediaDir() {
  return path.join(app.getPath("userData"), "studio_drafts_media");
}

function getInputHistoryPath() {
  return path.join(app.getPath("userData"), "agy_studio_input_history.json");
}

function getInputHistoryMediaDir() {
  return path.join(app.getPath("userData"), "studio_history_media");
}

function sanitizeAttachmentFileName(rawName, fallbackName) {
  const base = typeof rawName === "string" && rawName.trim() ? path.basename(rawName.trim()) : fallbackName;
  return base.replace(/[^a-zA-Z0-9._\u0400-\u04FF-]/g, "_").replace(/^\.+/, "").slice(0, 72) || fallbackName;
}

function saveAttachmentPayloadToDir(attObj, dirPath, prefix, idx, reuseDirs) {
  if (!attObj || typeof attObj !== "object") return null;
  fs.mkdirSync(dirPath, { recursive: true });
  const fallbackName = `attachment-${idx + 1}.bin`;
  const cleanName = sanitizeAttachmentFileName(attObj.name, fallbackName);

  // 1. Reuse existing file already persisted inside dirPath (or copy from an allowed sibling media dir)
  const existingName = typeof attObj.fileName === "string" ? path.basename(attObj.fileName.trim()) : "";
  if (existingName && existingName === attObj.fileName.trim()) {
    const ownPath = path.join(dirPath, existingName);
    if (fs.existsSync(ownPath)) {
      try {
        const st = fs.statSync(ownPath);
        if (st.isFile() && st.size > 0 && st.size <= MAX_ATTACHMENT_BYTES) {
          const rawMime = typeof attObj.mime === "string" && attObj.mime ? attObj.mime.trim().toLowerCase() : "application/octet-stream";
          const isImage = Boolean(attObj.isImage || rawMime.startsWith("image/"));
          const mime = sanitizeSafeDataUrlMime(rawMime, isImage);
          return {
            id: typeof attObj.id === "string" && attObj.id ? attObj.id : `att-${Date.now()}-${idx}`,
            name: cleanName,
            mime,
            isImage,
            fileName: existingName,
            sizeBytes: st.size,
          };
        }
      } catch {}
    }
    const copySources = Array.isArray(reuseDirs) ? reuseDirs : [];
    for (let s = 0; s < copySources.length; s += 1) {
      const srcPath = path.join(copySources[s], existingName);
      if (fs.existsSync(srcPath)) {
        try {
          const st = fs.statSync(srcPath);
          if (st.isFile() && st.size > 0 && st.size <= MAX_ATTACHMENT_BYTES) {
            const destName = `${prefix}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}-${cleanName}`;
            const destPath = path.join(dirPath, destName);
            fs.copyFileSync(srcPath, destPath);
            const rawMime = typeof attObj.mime === "string" && attObj.mime ? attObj.mime.trim().toLowerCase() : "application/octet-stream";
            const isImage = Boolean(attObj.isImage || rawMime.startsWith("image/"));
            const mime = sanitizeSafeDataUrlMime(rawMime, isImage);
            return {
              id: typeof attObj.id === "string" && attObj.id ? attObj.id : `att-${Date.now()}-${idx}`,
              name: cleanName,
              mime,
              isImage,
              fileName: destName,
              sizeBytes: st.size,
            };
          }
        } catch {}
      }
    }
  }

  // 2. Decode base64 data URL
  if (typeof attObj.dataUrl === "string" && attObj.dataUrl.startsWith("data:")) {
    const commaIdx = attObj.dataUrl.indexOf(",");
    if (commaIdx <= 0) return null;
    const header = attObj.dataUrl.slice(0, commaIdx);
    const b64 = attObj.dataUrl.slice(commaIdx + 1);
    if (!/;base64$/i.test(header)) return null;
    const maxB64Chars = Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4;
    if (!b64 || b64.length > maxB64Chars + Math.ceil(maxB64Chars / 32)) return null;
    const compactB64 = /\s/.test(b64) ? b64.replace(/\s+/g, "") : b64;
    if (!compactB64 || compactB64.length > maxB64Chars) return null;
    const padLen = compactB64.endsWith("==") ? 2 : (compactB64.endsWith("=") ? 1 : 0);
    const estBytes = Math.floor((compactB64.length * 3) / 4) - padLen;
    if (estBytes <= 0 || estBytes > MAX_ATTACHMENT_BYTES) return null;
    const buf = Buffer.from(compactB64, "base64");
    if (!buf || buf.length === 0 || buf.length > MAX_ATTACHMENT_BYTES) return null;
    const mimeMatch = /^data:([^;,]+)/i.exec(header);
    const rawMime = mimeMatch ? mimeMatch[1].trim().toLowerCase() : (typeof attObj.mime === "string" && attObj.mime ? attObj.mime.trim().toLowerCase() : "application/octet-stream");
    const isImage = Boolean(attObj.isImage || rawMime.startsWith("image/"));
    const mime = sanitizeSafeDataUrlMime(rawMime, isImage);
    let finalName = cleanName;
    if (isImage && !/\.(?:png|jpe?g|webp|gif|bmp)$/i.test(finalName)) {
      const ext = mime.includes("jpeg") || mime.includes("jpg") ? ".jpg" : mime.includes("webp") ? ".webp" : mime.includes("gif") ? ".gif" : ".png";
      finalName = (finalName.replace(/\.[^.]+$/, "") || "screenshot") + ext;
    }
    const destName = `${prefix}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}-${finalName}`;
    const destPath = path.join(dirPath, destName);
    fs.writeFileSync(destPath, buf);
    return {
      id: typeof attObj.id === "string" && attObj.id ? attObj.id : `att-${Date.now()}-${idx}`,
      name: finalName,
      mime,
      isImage,
      fileName: destName,
      sizeBytes: buf.length,
    };
  }
  return null;
}

let lastGoodComposerDraftsPath = "";
let lastGoodComposerDraftsMap = null;
let composerDraftMetaPath = "";
let composerDraftMetaByKey = new Map();
let composerDraftClearAllAt = 0;
const COMPOSER_DRAFT_SYNC_CLEAR_GUARD_MS = 2000;
const MAX_COMPOSER_DRAFT_META_KEYS = 512;

function hasMeaningfulDraftText(rawText) {
  return typeof rawText === "string" && rawText.replace(/[\u200B-\u200D\uFEFF]/g, "").trim().length > 0;
}

function ensureComposerDraftMetaScope(draftsPath) {
  if (composerDraftMetaPath !== draftsPath) {
    composerDraftMetaPath = draftsPath;
    composerDraftMetaByKey = new Map();
    composerDraftClearAllAt = 0;
  }
}

function setComposerDraftMeta(draftsPath, key, patch) {
  ensureComposerDraftMetaScope(draftsPath);
  const prev = composerDraftMetaByKey.get(key) || { clearedAt: 0, clearRev: null, lastRev: null, lastClientTs: 0 };
  const next = Object.assign({}, prev, patch);
  composerDraftMetaByKey.delete(key);
  composerDraftMetaByKey.set(key, next);
  if (composerDraftMetaByKey.size > MAX_COMPOSER_DRAFT_META_KEYS) {
    const oldest = composerDraftMetaByKey.keys().next().value;
    if (oldest !== undefined) composerDraftMetaByKey.delete(oldest);
  }
  return next;
}

function parseOptionalDraftSeq(val) {
  if (typeof val !== "number" || !Number.isFinite(val) || val < 0) return null;
  return val;
}

function deleteDraftKeyAndAliases(draftsMap, normKey) {
  if (!draftsMap || typeof draftsMap !== "object") return false;
  let removed = false;
  for (const k of Object.keys(draftsMap)) {
    if (k === normKey || normalizeChatKey(k) === normKey) {
      delete draftsMap[k];
      removed = true;
    }
  }
  return removed;
}

function pruneOrphanedFilesInDir(dirPath, keepSet, opts) {
  try {
    if (!fs.existsSync(dirPath)) return;
    const minAgeMs = opts && typeof opts.minAgeMs === "number" ? opts.minAgeMs : 0;
    const now = Date.now();
    const files = fs.readdirSync(dirPath);
    for (let i = 0; i < files.length; i += 1) {
      const f = files[i];
      if (!f || f.includes(".tmp-")) continue;
      if (!keepSet.has(f)) {
        const full = path.join(dirPath, f);
        if (minAgeMs > 0) {
          try {
            const st = fs.statSync(full);
            if (st && now - st.mtimeMs < minAgeMs) continue;
          } catch {}
        }
        try { fs.unlinkSync(full); } catch {}
      }
    }
  } catch {}
}

function loadComposerDraftsStore() {
  const p = getComposerDraftsPath();
  let exists = false;
  let raw = null;
  try {
    exists = fs.existsSync(p);
    if (!exists) {
      if (lastGoodComposerDraftsPath === p) lastGoodComposerDraftsMap = null;
      return { version: 1, drafts: {} };
    }
    raw = fs.readFileSync(p, "utf8");
  } catch {
    // Transient FS error (e.g. EBUSY / EPERM) — never discard on-disk drafts
    if (exists && lastGoodComposerDraftsPath === p && lastGoodComposerDraftsMap) {
      return { version: 1, drafts: Object.assign({}, lastGoodComposerDraftsMap), _fromFallback: true };
    }
    if (exists) {
      return { version: 1, drafts: {}, _readFailed: true };
    }
    return { version: 1, drafts: {} };
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.drafts && typeof parsed.drafts === "object" && !Array.isArray(parsed.drafts)) {
      const normalizedDrafts = {};
      for (const rawK of Object.keys(parsed.drafts)) {
        const val = parsed.drafts[rawK];
        if (!val || typeof val !== "object") continue;
        const nk = normalizeChatKey(rawK);
        const prev = normalizedDrafts[nk];
        if (!prev || (Number(val.updatedAt) || 0) >= (Number(prev.updatedAt) || 0)) {
          normalizedDrafts[nk] = nk === val.chatKey ? val : Object.assign({}, val, { chatKey: nk });
        }
      }
      lastGoodComposerDraftsPath = p;
      lastGoodComposerDraftsMap = Object.assign({}, normalizedDrafts);
      return { version: 1, drafts: normalizedDrafts };
    }
    // Structurally malformed JSON — quarantine just like SyntaxError
    const corruptPath = `${p}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(p, corruptPath);
      if (lastGoodComposerDraftsPath === p) lastGoodComposerDraftsMap = null;
      return { version: 1, drafts: {}, _recoveredFromCorrupt: true, corruptBackupPath: corruptPath };
    } catch {
      if (lastGoodComposerDraftsPath === p && lastGoodComposerDraftsMap) {
        return { version: 1, drafts: Object.assign({}, lastGoodComposerDraftsMap), _fromFallback: true };
      }
      return { version: 1, drafts: {}, _readFailed: true };
    }
  } catch (parseErr) {
    if (parseErr instanceof SyntaxError) {
      const corruptPath = `${p}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(p, corruptPath);
        if (lastGoodComposerDraftsPath === p) lastGoodComposerDraftsMap = null;
        return { version: 1, drafts: {}, _recoveredFromCorrupt: true, corruptBackupPath: corruptPath };
      } catch {
        if (lastGoodComposerDraftsPath === p && lastGoodComposerDraftsMap) {
          return { version: 1, drafts: Object.assign({}, lastGoodComposerDraftsMap), _fromFallback: true };
        }
        return { version: 1, drafts: {}, _readFailed: true };
      }
    }
    if (lastGoodComposerDraftsPath === p && lastGoodComposerDraftsMap) {
      return { version: 1, drafts: Object.assign({}, lastGoodComposerDraftsMap), _fromFallback: true };
    }
    return { version: 1, drafts: {}, _readFailed: true };
  }
}

function persistComposerDraftsStore(store) {
  if (store && store._readFailed) {
    return { ok: false, error: "DRAFT_STORE_READ_FAILED", version: 1, drafts: (store && store.drafts) || {} };
  }
  const now = Date.now();
  const entries = Object.entries(store.drafts || {}).filter(([, v]) => {
    if (!v || typeof v !== "object") return false;
    const hasTxt = hasMeaningfulDraftText(v.text);
    const hasAtt = Array.isArray(v.attachments) && v.attachments.length > 0;
    if (!hasTxt && !hasAtt) return false;
    if (DRAFT_TTL_MS > 0 && v.updatedAt && now - v.updatedAt > DRAFT_TTL_MS) return false;
    return true;
  });
  entries.sort((a, b) => (Number(b[1].updatedAt) || 0) - (Number(a[1].updatedAt) || 0));
  const kept = entries.slice(0, MAX_COMPOSER_DRAFTS);
  const nextDrafts = {};
  const keepFiles = new Set();
  for (let i = 0; i < kept.length; i += 1) {
    const [k, v] = kept[i];
    nextDrafts[k] = v;
    const atts = Array.isArray(v.attachments) ? v.attachments : [];
    for (let j = 0; j < atts.length; j += 1) {
      if (atts[j] && atts[j].fileName) keepFiles.add(atts[j].fileName);
    }
  }
  const out = { version: 1, drafts: nextDrafts };
  const p = getComposerDraftsPath();
  let writeOk = false;
  try {
    writeJsonAtomic(p, out);
    lastGoodComposerDraftsPath = p;
    lastGoodComposerDraftsMap = Object.assign({}, nextDrafts);
    writeOk = true;
  } catch {}
  if (writeOk && !store._readFailed) {
    pruneOrphanedFilesInDir(getComposerDraftsMediaDir(), keepFiles);
  }
  return Object.assign(out, { ok: writeOk, error: writeOk ? "" : "DRAFT_WRITE_FAILED" });
}

function saveComposerDraft(payload) {
  const p = payload && typeof payload === "object" ? payload : {};
  const key = normalizeChatKey(p.chatKey);
  const text = typeof p.text === "string" ? p.text.slice(0, 64000) : "";
  const rawAtts = Array.isArray(p.attachments) ? p.attachments.slice(0, MAX_DRAFT_ATTACHMENTS) : [];
  const isEmptyInput = !hasMeaningfulDraftText(text) && rawAtts.length === 0 && p.hasUnresolvedAttachments !== true;
  const settings = loadStudioSettings();
  // Even when drafts are disabled, allow explicit empty deletions so re-enabling never resurrects deleted text
  if (settings.composerDraftsEnabled === false && !isEmptyInput) {
    return { ok: true, disabled: true, draft: null };
  }
  const now = Date.now();
  const draftsPath = getComposerDraftsPath();
  ensureComposerDraftMetaScope(draftsPath);
  const reqRev = parseOptionalDraftSeq(p.rev !== undefined ? p.rev : p.seq);
  const reqClientTs = parseOptionalDraftSeq(p.clientTs);
  const isSyncFlush = p._fromSync === true;
  const keyMeta = composerDraftMetaByKey.get(key) || null;
  // Validate/load store BEFORE writing any attachment blobs to disk so failed reads never leak orphan media files
  const store = loadComposerDraftsStore();
  if (store && store._readFailed) {
    return { ok: false, error: "DRAFT_STORE_READ_FAILED", draft: null };
  }
  if (!isEmptyInput) {
    const staleByRev = reqRev !== null && keyMeta && (
      (keyMeta.lastRev !== null && reqRev < keyMeta.lastRev) ||
      (keyMeta.clearRev !== null && reqRev <= keyMeta.clearRev)
    );
    const staleByClientTs = reqClientTs !== null && (
      (keyMeta && keyMeta.clearedAt > 0 && reqClientTs <= keyMeta.clearedAt) ||
      (composerDraftClearAllAt > 0 && reqClientTs <= composerDraftClearAllAt)
    );
    const hasNewerExplicitStamp = Boolean(
      (reqClientTs !== null && (!keyMeta || reqClientTs > keyMeta.clearedAt) && reqClientTs > composerDraftClearAllAt) ||
      (reqRev !== null && (!keyMeta || keyMeta.clearRev === null || reqRev > keyMeta.clearRev))
    );
    const staleSyncAfterClear = isSyncFlush && !hasNewerExplicitStamp && (
      (keyMeta && keyMeta.clearedAt > 0 && (now - keyMeta.clearedAt) <= COMPOSER_DRAFT_SYNC_CLEAR_GUARD_MS) ||
      (composerDraftClearAllAt > 0 && (now - composerDraftClearAllAt) <= COMPOSER_DRAFT_SYNC_CLEAR_GUARD_MS)
    );
    if (staleByRev || staleByClientTs || staleSyncAfterClear) {
      return { ok: true, stale: true, draft: store.drafts[key] || null };
    }
  }
  const existingFilesBefore = new Set();
  for (const dVal of Object.values(store.drafts || {})) {
    const dAtts = dVal && Array.isArray(dVal.attachments) ? dVal.attachments : [];
    for (let j = 0; j < dAtts.length; j += 1) {
      if (dAtts[j] && dAtts[j].fileName) existingFilesBefore.add(dAtts[j].fileName);
    }
  }
  const mediaDir = getComposerDraftsMediaDir();
  const savedAtts = [];
  const newlyWrittenFiles = [];
  const seenSavedFileNames = new Set();
  const seenDataUrlSigs = new Set();
  for (let i = 0; i < rawAtts.length; i += 1) {
    const att = rawAtts[i];
    const du = att && typeof att.dataUrl === "string" ? att.dataUrl : "";
    const duSig = du ? `${att.name || ""}:${du}` : "";
    if (duSig) {
      if (seenDataUrlSigs.has(duSig)) continue;
      seenDataUrlSigs.add(duSig);
    }
    const saved = saveAttachmentPayloadToDir(att, mediaDir, "dr", i, []);
    if (saved && saved.fileName && !seenSavedFileNames.has(saved.fileName)) {
      seenSavedFileNames.add(saved.fileName);
      savedAtts.push(saved);
      if (!existingFilesBefore.has(saved.fileName)) {
        newlyWrittenFiles.push(saved.fileName);
      }
    }
  }
  if (p.hasUnresolvedAttachments === true) {
    const rawTotal = p.totalAttachments;
    const attLimit = typeof rawTotal === "number" && Number.isInteger(rawTotal) && rawTotal >= 0
      ? Math.min(MAX_DRAFT_ATTACHMENTS, rawTotal)
      : MAX_DRAFT_ATTACHMENTS;
    const prevDraft = store.drafts && store.drafts[key];
    const prevAtts = prevDraft && Array.isArray(prevDraft.attachments) ? prevDraft.attachments : [];
    for (let i = 0; i < prevAtts.length && savedAtts.length < attLimit; i += 1) {
      const pa = prevAtts[i];
      if (!pa || !pa.fileName || seenSavedFileNames.has(pa.fileName)) continue;
      if (fs.existsSync(path.join(mediaDir, path.basename(pa.fileName)))) {
        seenSavedFileNames.add(pa.fileName);
        savedAtts.push(pa);
      }
    }
  }
  if (!hasMeaningfulDraftText(text) && savedAtts.length === 0) {
    // A still-loading or failed attachment is not an explicit clear.
    if (!isEmptyInput) {
      return { ok: false, error: "DRAFT_ATTACHMENTS_UNAVAILABLE", draft: store.drafts[key] || null };
    }
    const hadAny = deleteDraftKeyAndAliases(store.drafts, key);
    if (hadAny) {
      const delRes = persistComposerDraftsStore(store);
      if (!delRes || delRes.ok === false) {
        return { ok: false, error: (delRes && delRes.error) || "DRAFT_DELETE_FAILED", draft: null };
      }
    }
    const effectiveClearTs = reqClientTs !== null ? Math.max(now, reqClientTs) : now;
    setComposerDraftMeta(draftsPath, key, {
      clearedAt: Math.max(keyMeta ? keyMeta.clearedAt : 0, effectiveClearTs),
      clearRev: reqRev !== null ? Math.max(keyMeta && keyMeta.clearRev !== null ? keyMeta.clearRev : -1, reqRev) : (keyMeta ? keyMeta.clearRev : null),
      lastRev: reqRev !== null ? Math.max(keyMeta && keyMeta.lastRev !== null ? keyMeta.lastRev : -1, reqRev) : (keyMeta ? keyMeta.lastRev : null),
    });
    return settings.composerDraftsEnabled === false
      ? { ok: true, disabled: true, draft: null }
      : { ok: true, draft: null };
  }
  const draft = {
    chatKey: key,
    title: typeof p.title === "string" ? p.title.trim().slice(0, 96) : "",
    text,
    attachments: savedAtts,
    updatedAt: now,
  };
  deleteDraftKeyAndAliases(store.drafts, key);
  store.drafts[key] = draft;
  const savedStore = persistComposerDraftsStore(store);
  if (!savedStore || savedStore.ok === false) {
    for (let ni = 0; ni < newlyWrittenFiles.length; ni += 1) {
      try { fs.unlinkSync(path.join(mediaDir, path.basename(newlyWrittenFiles[ni]))); } catch {}
    }
    return { ok: false, error: (savedStore && savedStore.error) || "DRAFT_WRITE_FAILED", draft };
  }
  setComposerDraftMeta(draftsPath, key, {
    clearedAt: 0,
    lastRev: reqRev !== null ? Math.max(keyMeta && keyMeta.lastRev !== null ? keyMeta.lastRev : -1, reqRev) : (keyMeta ? keyMeta.lastRev : null),
    lastClientTs: reqClientTs !== null ? Math.max(keyMeta ? keyMeta.lastClientTs : 0, reqClientTs) : now,
  });
  return { ok: true, draft };
}

function migrateComposerDraftKey(fromKey, toKey) {
  const fk = normalizeChatKey(fromKey);
  const tk = normalizeChatKey(toKey);
  if (!fk || !tk || fk === tk || fk === "__new__" || tk === "__new__") return false;
  const store = loadComposerDraftsStore();
  if (store && store._readFailed) return false;
  const srcDraft = store.drafts[fk];
  if (!srcDraft || typeof srcDraft !== "object") return false;
  const now = Date.now();
  const draftsPath = getComposerDraftsPath();
  ensureComposerDraftMetaScope(draftsPath);
  const toMeta = composerDraftMetaByKey.get(tk) || null;
  const srcUpdatedAt = Number(srcDraft.updatedAt) || 0;
  const srcHasContent = hasMeaningfulDraftText(srcDraft.text) || (Array.isArray(srcDraft.attachments) && srcDraft.attachments.length > 0);
  const srcExpired = DRAFT_TTL_MS > 0 && srcUpdatedAt > 0 && (now - srcUpdatedAt) > DRAFT_TTL_MS;
  const targetClearedAfterSrc = Boolean(
    (toMeta && toMeta.clearedAt > 0 && srcUpdatedAt <= toMeta.clearedAt) ||
    (composerDraftClearAllAt > 0 && srcUpdatedAt <= composerDraftClearAllAt)
  );
  const existingTo = store.drafts[tk];
  if (srcHasContent && !srcExpired && !targetClearedAfterSrc && (!existingTo || srcUpdatedAt > (Number(existingTo.updatedAt) || 0))) {
    store.drafts[tk] = Object.assign({}, srcDraft, { chatKey: tk });
  }
  deleteDraftKeyAndAliases(store.drafts, fk);
  const res = persistComposerDraftsStore(store);
  return Boolean(res && res.ok !== false);
}

function getComposerDraftWithData(chatKey) {
  const settings = loadStudioSettings();
  if (settings.composerDraftsEnabled === false) {
    return { ok: true, disabled: true, draft: null };
  }
  const key = normalizeChatKey(chatKey);
  const store = loadComposerDraftsStore();
  if (store && store._readFailed) {
    return { ok: false, error: "DRAFT_STORE_READ_FAILED", draft: null };
  }
  const raw = store.drafts[key];
  if (!raw || typeof raw !== "object") {
    return { ok: true, draft: null };
  }
  const rawUpdatedAt = Number(raw.updatedAt) || 0;
  if (DRAFT_TTL_MS > 0 && rawUpdatedAt > 0 && (Date.now() - rawUpdatedAt) > DRAFT_TTL_MS) {
    return { ok: true, draft: null };
  }
  const mediaDir = getComposerDraftsMediaDir();
  const attsWithData = [];
  const rawAtts = Array.isArray(raw.attachments) ? raw.attachments : [];
  for (let i = 0; i < rawAtts.length; i += 1) {
    const a = rawAtts[i];
    if (!a || !a.fileName) continue;
    const safeName = path.basename(String(a.fileName));
    const fullPath = path.join(mediaDir, safeName);
    if (!fs.existsSync(fullPath)) continue;
    try {
      const buf = fs.readFileSync(fullPath);
      if (!buf || buf.length === 0 || buf.length > MAX_ATTACHMENT_BYTES) continue;
      const rawMime = typeof a.mime === "string" && a.mime ? a.mime.trim().toLowerCase() : "application/octet-stream";
      const isImage = Boolean(a.isImage || rawMime.startsWith("image/"));
      const mime = sanitizeSafeDataUrlMime(rawMime, isImage);
      attsWithData.push({
        id: a.id || `att-${i}`,
        name: a.name || safeName,
        mime,
        isImage,
        fileName: safeName,
        sizeBytes: buf.length,
        dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
      });
    } catch {}
  }
  if (!hasMeaningfulDraftText(raw.text) && attsWithData.length === 0) {
    return { ok: true, draft: null };
  }
  return {
    ok: true,
    draft: {
      chatKey: key,
      title: raw.title || "",
      text: typeof raw.text === "string" ? raw.text : "",
      attachments: attsWithData,
      updatedAt: rawUpdatedAt,
    },
  };
}

function clearComposerDraft(payload) {
  const p = payload && typeof payload === "object" ? payload : {};
  const now = Date.now();
  const draftsPath = getComposerDraftsPath();
  ensureComposerDraftMetaScope(draftsPath);
  const reqRev = parseOptionalDraftSeq(p.rev !== undefined ? p.rev : p.seq);
  const reqClientTs = parseOptionalDraftSeq(p.clientTs);
  const effectiveClearTs = reqClientTs !== null ? Math.max(now, reqClientTs) : now;
  const store = loadComposerDraftsStore();
  if (store && store._readFailed) {
    return { ok: false, error: "DRAFT_STORE_READ_FAILED", draftCount: 0 };
  }
  if (p.all) {
    store.drafts = {};
    const res = persistComposerDraftsStore(store);
    if (!res || res.ok === false) {
      return { ok: false, error: (res && res.error) || "DRAFT_CLEAR_FAILED", draftCount: Object.keys(store.drafts || {}).length };
    }
    composerDraftClearAllAt = Math.max(composerDraftClearAllAt, effectiveClearTs);
    composerDraftMetaByKey.clear();
    return { ok: true, draftCount: 0 };
  }
  const key = normalizeChatKey(p.chatKey);
  const prevMeta = composerDraftMetaByKey.get(key) || null;
  if (reqRev !== null && prevMeta && prevMeta.lastRev !== null && reqRev < prevMeta.lastRev) {
    return { ok: true, stale: true, draftCount: Object.keys(store.drafts || {}).length };
  }
  if (deleteDraftKeyAndAliases(store.drafts, key)) {
    const res = persistComposerDraftsStore(store);
    if (!res || res.ok === false) {
      return { ok: false, error: (res && res.error) || "DRAFT_CLEAR_FAILED", draftCount: Object.keys(store.drafts || {}).length };
    }
  }
  setComposerDraftMeta(draftsPath, key, {
    clearedAt: Math.max(prevMeta ? prevMeta.clearedAt : 0, effectiveClearTs),
    clearRev: reqRev !== null ? Math.max(prevMeta && prevMeta.clearRev !== null ? prevMeta.clearRev : -1, reqRev) : (prevMeta ? prevMeta.clearRev : null),
    lastRev: reqRev !== null ? Math.max(prevMeta && prevMeta.lastRev !== null ? prevMeta.lastRev : -1, reqRev) : (prevMeta ? prevMeta.lastRev : null),
  });
  return { ok: true, draftCount: Object.keys(store.drafts || {}).length };
}

function loadInputHistoryStore() {
  const p = getInputHistoryPath();
  let exists = false;
  try {
    exists = fs.existsSync(p);
    if (exists) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.items)) {
        return { version: 1, items: parsed.items };
      }
      return { version: 1, items: [], _readFailed: true };
    }
  } catch {
    if (exists) {
      return { version: 1, items: [], _readFailed: true };
    }
  }
  return { version: 1, items: [] };
}

function persistInputHistoryStore(store) {
  if (store && store._readFailed) {
    return { ok: false, error: "HISTORY_STORE_READ_FAILED", version: 1, items: (store && store.items) || [] };
  }
  const items = Array.isArray(store.items) ? store.items.slice(0, MAX_INPUT_HISTORY_ITEMS) : [];
  const keepFiles = new Set();
  for (let i = 0; i < items.length; i += 1) {
    const atts = Array.isArray(items[i] && items[i].attachments) ? items[i].attachments : [];
    for (let j = 0; j < atts.length; j += 1) {
      if (atts[j] && atts[j].fileName) keepFiles.add(atts[j].fileName);
    }
  }
  const out = { version: 1, items };
  let writeOk = false;
  try {
    writeJsonAtomic(getInputHistoryPath(), out);
    writeOk = true;
  } catch {}
  if (writeOk && !store._readFailed) {
    pruneOrphanedFilesInDir(getInputHistoryMediaDir(), keepFiles);
  }
  return Object.assign(out, { ok: writeOk, error: writeOk ? "" : "HISTORY_WRITE_FAILED" });
}

function recordInputHistoryItem(payload) {
  const settings = loadStudioSettings();
  if (settings.inputHistoryEnabled === false) {
    return { ok: true, disabled: true };
  }
  const p = payload && typeof payload === "object" ? payload : {};
  const text = typeof p.text === "string" ? p.text.trim().slice(0, 32000) : "";
  const rawAtts = Array.isArray(p.attachments) ? p.attachments.slice(0, MAX_DRAFT_ATTACHMENTS) : [];
  const store = loadInputHistoryStore();
  const now = Date.now();

  if (store._readFailed) return { ok: false, error: "HISTORY_STORE_READ_FAILED" };
  // Only deduplicate the same capture within one chat. Filenames alone
  // cannot distinguish two screenshots or two edits of the same file.
  const key = normalizeChatKey(p.chatKey);
  const source = p.source === "live-edit" ? "live-edit" : "chat";
  const signatures = rawAtts.map(a => a && a.dataUrl && typeof a.dataUrl === "string"
    ? crypto.createHash("sha256").update(a.dataUrl).digest("hex") : "");
  const head = store.items[0];
  const age = head ? now - (Number(head.createdAt) || 0) : -1;
  if (head && head.chatKey === key && head.source === source && age >= 0 && age < 2500) {
    const sameText = String(head.text || "") === text;
    const headNames = (Array.isArray(head.attachments) ? head.attachments : []).map((a) => a.name).join("|");
    const newNames = rawAtts.map((a) => sanitizeAttachmentFileName(a && a.name, "")).join("|");
    const sameFiles = (head.attachments || []).length === rawAtts.length &&
      signatures.every((sig, i) => sig && head.attachments[i].captureHash === sig);
    if (sameText && headNames === newNames && sameFiles) {
      return { ok: true, deduplicated: true, item: head };
    }
  }

  const histDir = getInputHistoryMediaDir();
  const draftDir = getComposerDraftsMediaDir();
  const savedAtts = [];
  for (let i = 0; i < rawAtts.length; i += 1) {
    const saved = saveAttachmentPayloadToDir(rawAtts[i], histDir, "ih", i, [draftDir]);
    if (saved) savedAtts.push(signatures[i] ? { ...saved, captureHash: signatures[i] } : saved);
  }
  if (!text && savedAtts.length === 0) {
    return { ok: false, error: "EMPTY_HISTORY_ITEM" };
  }
  const entry = {
    id: `ih-${now}-${Math.random().toString(36).slice(2, 7)}`,
    chatKey: normalizeChatKey(p.chatKey),
    chatTitle: typeof p.title === "string" ? p.title.trim().slice(0, 96) : "",
    text,
    source: p.source === "live-edit" ? "live-edit" : "chat",
    attachments: savedAtts,
    createdAt: now,
  };
  store.items.unshift(entry);
  const savedHist = persistInputHistoryStore(store);
  if (!savedHist || savedHist.ok === false) {
    return { ok: false, error: (savedHist && savedHist.error) || "HISTORY_WRITE_FAILED", item: entry };
  }
  return { ok: true, item: entry, total: Math.min(store.items.length, MAX_INPUT_HISTORY_ITEMS) };
}

function buildThumbnailDataUrl(fullPath, mime) {
  try {
    if (nativeImage && typeof nativeImage.createFromPath === "function") {
      const img = nativeImage.createFromPath(fullPath);
      if (img && !(typeof img.isEmpty === "function" && img.isEmpty())) {
        const sz = typeof img.getSize === "function" ? img.getSize() : { width: 0, height: 0 };
        const resized = sz.width > 200 && typeof img.resize === "function" ? img.resize({ width: 200 }) : img;
        if (typeof resized.toDataURL === "function") return resized.toDataURL();
      }
    }
  } catch {}
  try {
    const st = fs.statSync(fullPath);
    if (st.size <= 160 * 1024) {
      const safeMime = sanitizeSafeImageMime(mime, "image/png");
      return `data:${safeMime};base64,${fs.readFileSync(fullPath).toString("base64")}`;
    }
  } catch {}
  return "";
}

function getInputHistoryForUi() {
  const settings = loadStudioSettings();
  const store = loadInputHistoryStore();
  const draftsStore = loadComposerDraftsStore();
  const histDir = getInputHistoryMediaDir();
  const items = (store.items || []).slice(0, MAX_INPUT_HISTORY_ITEMS).map((it) => {
    const atts = (Array.isArray(it.attachments) ? it.attachments : []).map((a) => {
      if (!a || !a.fileName) return null;
      const safeName = path.basename(String(a.fileName));
      const fullPath = path.join(histDir, safeName);
      const exists = fs.existsSync(fullPath);
      return {
        id: a.id || safeName,
        name: a.name || safeName,
        mime: a.mime || "application/octet-stream",
        isImage: Boolean(a.isImage || String(a.mime || "").startsWith("image/")),
        fileName: safeName,
        sizeBytes: Number(a.sizeBytes) || 0,
        exists,
        previewDataUrl: exists && (a.isImage || String(a.mime || "").startsWith("image/"))
          ? buildThumbnailDataUrl(fullPath, a.mime)
          : "",
      };
    }).filter(Boolean);
    return {
      id: it.id,
      chatKey: it.chatKey || "__new__",
      chatTitle: it.chatTitle || "",
      text: it.text || "",
      source: it.source || "chat",
      attachments: atts,
      createdAt: Number(it.createdAt) || 0,
    };
  });
  return {
    ok: true,
    enabled: settings.inputHistoryEnabled !== false,
    draftsEnabled: settings.composerDraftsEnabled !== false,
    draftCount: Object.keys(draftsStore.drafts || {}).length,
    items,
  };
}

function deleteInputHistoryItem(id) {
  const targetId = typeof id === "string" ? id.trim() : "";
  const store = loadInputHistoryStore();
  if (!targetId) return { ok: false };
  store.items = (store.items || []).filter((it) => it && it.id !== targetId);
  const saved = persistInputHistoryStore(store);
  return saved.ok ? getInputHistoryForUi() : { ok: false, error: saved.error };
}

function clearInputHistory() {
  const saved = persistInputHistoryStore({ version: 1, items: [] });
  return saved.ok ? getInputHistoryForUi() : { ok: false, error: saved.error };
}

function copyFileToWindowsClipboard(fullPath) {
  return new Promise((resolve) => {
    if (process.platform === "darwin") {
      try {
        const { execFile } = require("child_process");
        execFile(
          "osascript",
          ["-e", "on run argv\nset the clipboard to POSIX file (item 1 of argv)\nend run", "--", fullPath],
          { timeout: 3000 },
          (err) => {
            if (!err) {
              resolve({ ok: true, fileDrop: true });
              return;
            }
            try { if (clipboard && typeof clipboard.writeText === "function") clipboard.writeText(fullPath); } catch {}
            resolve({ ok: true, fallbackPath: true });
          }
        );
        return;
      } catch {}
    }
    if (process.platform !== "win32") {
      let wroteUri = false;
      try {
        if (clipboard && typeof clipboard.writeBuffer === "function") {
          clipboard.writeBuffer("text/uri-list", Buffer.from(pathToFileURL(fullPath).href + "\r\n", "utf8"));
          wroteUri = true;
        }
      } catch {}
      if (!wroteUri) {
        try { if (clipboard && typeof clipboard.writeText === "function") clipboard.writeText(fullPath); } catch {}
      }
      resolve({ ok: true, fileDrop: wroteUri, fallbackPath: !wroteUri });
      return;
    }
    try {
      const ps = spawn(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-WindowStyle",
          "Hidden",
          "-STA",
          "-Command",
          "Add-Type -AssemblyName System.Windows.Forms; $c = New-Object System.Collections.Specialized.StringCollection; [void]$c.Add($env:RUDEX_CLIP_FILE); [System.Windows.Forms.Clipboard]::SetFileDropList($c)",
        ],
        {
          env: Object.assign({}, process.env, { RUDEX_CLIP_FILE: fullPath }),
          windowsHide: true,
          stdio: "ignore",
        }
      );
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (!ok) {
          try { if (clipboard && typeof clipboard.writeText === "function") clipboard.writeText(fullPath); } catch {}
        }
        resolve({ ok: true, fileDrop: ok });
      };
      const timer = setTimeout(() => {
        try { ps.kill(); } catch {}
        done(false);
      }, 4000);
      ps.on("exit", (code) => done(code === 0));
      ps.on("error", () => done(false));
    } catch {
      try { if (clipboard && typeof clipboard.writeText === "function") clipboard.writeText(fullPath); } catch {}
      resolve({ ok: true, fileDrop: false });
    }
  });
}

function normalizeUiPunct(str) {
  return String(str)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

const UI_TRANSLATE_MAX_LEN = 600;
const UI_TRANSLATE_CACHE_MAX = 500;
const uiTranslateCache = new Map();

function ensureUiTranslatorData() {
  if (uiMaps) return uiMaps;
  const exactMap = new Map();
  const punctMap = new Map();
  const lowerMap = new Map();
  let applyDynamicRules = () => null;
  let loadFailed = false;
  try {
    const dictPath = path.join(__dirname, "i18nData", "dictionary-ru.json");
    const dynPath = path.join(__dirname, "i18nData", "dynamic-rules-ru.js");
    if (fs.existsSync(dictPath)) {
      const rawDict = JSON.parse(fs.readFileSync(dictPath, "utf8"));
      for (const key in rawDict) {
        if (!Object.prototype.hasOwnProperty.call(rawDict, key)) continue;
        const val = rawDict[key];
        if (typeof val !== "string" || !val || val === "__KEEP__") continue;
        const trimmed = key.trim();
        if (!trimmed) continue;
        exactMap.set(trimmed, val);
        const norm = normalizeUiPunct(trimmed);
        if (!punctMap.has(norm)) punctMap.set(norm, val);
        if (trimmed.length >= 4) {
          const low = norm.toLowerCase();
          if (!lowerMap.has(low)) lowerMap.set(low, val);
        }
      }
    }
    if (fs.existsSync(dynPath)) {
      const dynMod = require(dynPath);
      if (typeof dynMod.applyDynamicRules === "function") {
        applyDynamicRules = dynMod.applyDynamicRules;
      }
    }
  } catch (err) {
    loadFailed = true;
    console.warn("[Rudex] Failed to load UI translation data:", err && err.message ? err.message : err);
  }
  const built = { exactMap, punctMap, lowerMap, applyDynamicRules };
  // Never poison the cache with empty maps after a transient readFileSync/require failure
  if (!loadFailed) {
    uiMaps = built;
    uiTranslateCache.clear();
  }
  return built;
}

const UI_SKIP_URL_OR_PATH_RE = /^(?:https?:\/\/|wss?:\/\/|file:\/\/|[A-Za-z]:\\|\\\\|\/(?:Users|home|etc|var|usr|opt|tmp|System|Library|Applications)\b|~\/)/i;
const UI_SKIP_FILENAME_RE = /^[\w.-]+\.(?:js|jsx|mjs|cjs|ts|tsx|json|md|css|scss|less|html|htm|py|go|rs|java|kt|cs|cpp|c|h|hpp|rb|php|sh|cmd|bat|ps1|yaml|yml|toml|xml|svg|png|jpe?g|webp|gif|wasm|lock|log|env|sql)$/i;
const UI_SINGLE_LOWER_IDENT_RE = /^[a-z][a-z0-9_-]*$/;

function translateUiString(raw) {
  if (!isRu() || typeof raw !== "string" || !raw || raw.length > UI_TRANSLATE_MAX_LEN) return raw;
  if (uiMaps && uiTranslateCache.has(raw)) {
    const hit = uiTranslateCache.get(raw);
    uiTranslateCache.delete(raw);
    uiTranslateCache.set(raw, hit);
    return hit;
  }
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(raw);
  if (!m || !m[2]) return raw;
  const lead = m[1], core = m[2], tail = m[3];
  if (core.length > UI_TRANSLATE_MAX_LEN) return raw;
  if (UI_SKIP_URL_OR_PATH_RE.test(core) || UI_SKIP_FILENAME_RE.test(core)) return raw;
  const { exactMap, punctMap, lowerMap, applyDynamicRules } = ensureUiTranslatorData();
  let translated = exactMap.get(core);
  if (translated === undefined) {
    const norm = normalizeUiPunct(core);
    translated = punctMap.get(norm);
    if (translated === undefined) {
      translated = applyDynamicRules(core) || (norm !== core ? applyDynamicRules(norm) : null) || undefined;
    }
    if (translated === undefined && core.length >= 4 && !UI_SINGLE_LOWER_IDENT_RE.test(core)) {
      translated = lowerMap.get(norm.toLowerCase());
    }
  }
  const out = translated === "__EMPTY__"
    ? ""
    : ((!translated || translated === core) ? raw : (lead + translated + tail));
  if (uiMaps) {
    if (uiTranslateCache.size >= UI_TRANSLATE_CACHE_MAX) {
      const oldest = uiTranslateCache.keys().next().value;
      if (oldest !== undefined) uiTranslateCache.delete(oldest);
    }
    uiTranslateCache.set(raw, out);
  }
  return out;
}

function getStorePath() {
  return path.join(app.getPath("userData"), "agy_locale.json");
}

function detectDefaultLocale(options) {
  const opts = options && typeof options === "object" ? options : {};
  const candidates = [];
  if (typeof opts.systemLocale === "string" && opts.systemLocale.trim()) {
    candidates.push(opts.systemLocale.trim());
  } else {
    try {
      if (app && typeof app.getLocale === "function") {
        const al = app.getLocale();
        if (typeof al === "string" && al.trim()) candidates.push(al.trim());
      }
    } catch {}
    try {
      if (app && typeof app.getSystemLocale === "function") {
        const sl = app.getSystemLocale();
        if (typeof sl === "string" && sl.trim()) candidates.push(sl.trim());
      }
    } catch {}
    try {
      const intlLoc = Intl.DateTimeFormat().resolvedOptions().locale;
      if (typeof intlLoc === "string" && intlLoc.trim()) candidates.push(intlLoc.trim());
    } catch {}
    const envLoc = String(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || "").trim();
    if (envLoc && envLoc !== "C" && envLoc !== "POSIX") candidates.push(envLoc);
  }
  const primary = candidates[0] || "";
  return /^ru(?:[-_.]|$)/i.test(primary) ? "ru" : "en";
}

function getLocale() {
  if (globalThis.__RUDEX_DISABLED__) return "en";
  if (cachedLocale === "ru" || cachedLocale === "en") {
    return cachedLocale;
  }
  try {
    const raw = fs.readFileSync(getStorePath(), "utf8");
    const parsed = JSON.parse(raw);
    if (parsed && (parsed.locale === "ru" || parsed.locale === "en")) {
      cachedLocale = parsed.locale;
      return cachedLocale;
    }
  } catch {}
  cachedLocale = detectDefaultLocale();
  return cachedLocale;
}

function saveLocale(locale) {
  try {
    writeJsonAtomic(getStorePath(), { locale });
  } catch (err) {
    console.warn("[Rudex] Failed to persist locale:", err && err.message ? err.message : err);
  }
}

function setLocale(next) {
  const normalized = next === "en" ? "en" : "ru";
  const changed = normalized !== getLocale();
  cachedLocale = normalized;
  saveLocale(normalized);
  if (changed) {
    invalidateQuotaSummaryCache(false);
    let sentCount = 0;
    try {
      for (const wc of webContents.getAllWebContents()) {
        if (isTrustedBroadcastWebContents(wc)) {
          wc.send("agy-i18n:locale-changed", normalized);
          sentCount += 1;
        }
      }
    } catch {}
    if (sentCount === 0) {
      try { syncHostLocalePreference(normalized, { force: true }); } catch {}
    }
    for (const cb of listeners) {
      try {
        cb(normalized);
      } catch {}
    }
  }
  return normalized;
}

function toggleLocale() {
  return setLocale(getLocale() === "ru" ? "en" : "ru");
}

function toggleLocaleFromHotkey() {
  if (globalThis.__RUDEX_DISABLED__) return "en";
  const now = Date.now();
  if (now - lastHotkeyAt < 180) {
    return getLocale();
  }
  lastHotkeyAt = now;
  return toggleLocale();
}

function isRu() {
  if (globalThis.__RUDEX_DISABLED__) return false;
  return getLocale() !== "en";
}

function tr(ru, en) {
  return isRu() ? ru : en;
}

function ruPlural(n, one, few, many) {
  const num = Number(n);
  if (!Number.isFinite(num)) return many;
  if (!Number.isInteger(num)) return few;
  const abs = Math.abs(Math.trunc(num));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function onLocaleChange(cb) {
  if (typeof cb === "function") {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }
  return () => {};
}

function hasRudexPluginFiles(pluginsBaseDir) {
  try {
    const base = pluginsBaseDir || getPluginsBaseDir();
    const rudexDir = path.join(base, "rudex");
    if (fs.existsSync(path.join(rudexDir, ".rudex-uninstalled"))) return false;
    return fs.existsSync(path.join(rudexDir, "plugin.json")) &&
      (fs.existsSync(path.join(rudexDir, "skills", "rudex", "SKILL.md")) ||
       fs.existsSync(path.join(rudexDir, "skills", "rudex", "SKILL.md.disabled")));
  } catch {
    return false;
  }
}

function getUnwrappedFs() {
  try {
    return require("original-fs");
  } catch {
    return fs;
  }
}

function compareSemverSafe(a, b) {
  try {
    const uc = loadUpdaterCore();
    if (uc && typeof uc.compareSemver === "function") {
      return uc.compareSemver(a, b);
    }
  } catch {}
  const parse = (v) => {
    const stripped = String(v || "").trim().replace(/^v/i, "").split("+")[0];
    const m = /^(\d+(?:\.\d+)*)(?:-([0-9A-Za-z.-]+)|\.([A-Za-z][0-9A-Za-z.-]*)|([A-Za-z][0-9A-Za-z.-]*))?$/.exec(stripped);
    const core = m ? m[1] : stripped.split("-")[0];
    const preStr = m ? (m[2] || m[3] || m[4] || "") : (stripped.indexOf("-") !== -1 ? stripped.slice(stripped.indexOf("-") + 1) : "");
    const parts = core.split(".").map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) ? n : 0;
    });
    while (parts.length < 3) parts.push(0);
    const pre = preStr
      ? preStr
          .split(".")
          .filter(Boolean)
          .map((id) => (/^\d+$/.test(id) ? { num: true, v: parseInt(id, 10) } : { num: false, v: id }))
      : [];
    return { parts, pre };
  };
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.parts.length, pb.parts.length);
  for (let k = 0; k < len; k += 1) {
    const d = (pa.parts[k] || 0) - (pb.parts[k] || 0);
    if (d !== 0) return d;
  }
  if (pa.pre.length === 0 && pb.pre.length === 0) return 0;
  if (pa.pre.length === 0) return 1;
  if (pb.pre.length === 0) return -1;
  const plen = Math.max(pa.pre.length, pb.pre.length);
  for (let k = 0; k < plen; k += 1) {
    if (k >= pa.pre.length) return -1;
    if (k >= pb.pre.length) return 1;
    const ia = pa.pre[k];
    const ib = pb.pre[k];
    if (ia.num && ib.num) {
      if (ia.v !== ib.v) return ia.v - ib.v;
    } else if (ia.num !== ib.num) {
      return ia.num ? -1 : 1;
    } else if (ia.v !== ib.v) {
      return ia.v < ib.v ? -1 : 1;
    }
  }
  return 0;
}

function inspectAsarHeaderRaw(rawFs, filePath) {
  let fd = null;
  try {
    if (!filePath || !rawFs.existsSync(filePath)) return { validAsar: false, corruptAsar: false };
    const st = rawFs.statSync(filePath);
    if (!st.isFile() || st.size < 16) return { validAsar: false, corruptAsar: false };
    const readExact = (len, pos) => {
      const buf = Buffer.allocUnsafe(len);
      let off = 0;
      while (off < len) {
        const n = rawFs.readSync(fd, buf, off, len - off, pos + off);
        if (!n) break;
        off += n;
      }
      return off === len ? buf : buf.subarray(0, off);
    };
    fd = rawFs.openSync(filePath, "r");
    const pre = readExact(16, 0);
    if (pre.length < 16 || pre.readUInt32LE(0) !== 4) {
      return { validAsar: false, corruptAsar: false };
    }
    const headerSize = pre.readUInt32LE(4);
    const jsonSize = pre.readUInt32LE(12);
    if (!headerSize || !jsonSize || jsonSize > 64 * 1024 * 1024) {
      return { validAsar: false, corruptAsar: true };
    }
    if (st.size < 8 + headerSize || 16 + jsonSize > st.size) {
      return { validAsar: false, corruptAsar: true };
    }
    const hdrBuf = readExact(jsonSize, 16);
    if (hdrBuf.length !== jsonSize) {
      return { validAsar: false, corruptAsar: true };
    }
    const hdr = JSON.parse(hdrBuf.toString("utf8"));
    const ok = Boolean(hdr && typeof hdr === "object" && hdr.files && typeof hdr.files === "object");
    return { validAsar: ok, corruptAsar: !ok };
  } catch {
    return { validAsar: false, corruptAsar: false };
  } finally {
    if (fd !== null) {
      try { rawFs.closeSync(fd); } catch {}
    }
  }
}

function restoreStockAppAsarInBackground(resourcesDir) {
  const MAX_ASAR_HASH_BYTES = 256 * 1024 * 1024;
  const LOCK_STALE_MS = 5 * 60 * 1000;
  const rawFs = getUnwrappedFs();
  const resDir = resourcesDir || process.resourcesPath || path.resolve(__dirname, "..", "..");
  if (!resDir || !rawFs.existsSync(resDir)) return { restored: false, asarValid: false, backupCount: 0 };

  const lockPath = path.join(resDir, ".rudex-install.lock");
  const lockToken = `${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
  const isPidAliveRaw = (pid) => {
    if (!pid || pid <= 0 || typeof process.kill !== "function") return true;
    try {
      process.kill(pid, 0);
      return true;
    } catch (err) {
      return Boolean(err && err.code === "EPERM");
    }
  };
  let lockAcquired = false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      rawFs.writeFileSync(
        lockPath,
        JSON.stringify({ pid: process.pid, startedAt: Date.now(), token: lockToken }) + "\n",
        { encoding: "utf8", mode: 0o600, flag: "wx" }
      );
      lockAcquired = true;
      break;
    } catch (err) {
      if (!err || err.code !== "EEXIST") break;
      let existingPid = 0;
      let startedAt = 0;
      let existingRaw = "";
      try {
        const st = rawFs.statSync(lockPath);
        startedAt = st.mtimeMs || 0;
        existingRaw = rawFs.readFileSync(lockPath, "utf8").trim();
        if (existingRaw) {
          const parsed = JSON.parse(existingRaw);
          if (parsed && Number.isInteger(parsed.pid)) existingPid = parsed.pid;
          if (parsed && Number.isFinite(parsed.startedAt)) startedAt = parsed.startedAt;
        }
      } catch {
        if (!rawFs.existsSync(lockPath)) continue;
        break;
      }
      const isStale = (existingPid > 0 && existingPid !== process.pid && !isPidAliveRaw(existingPid))
        || (Date.now() - startedAt >= LOCK_STALE_MS);
      if (!isStale) break;
      const stalePath = `${lockPath}.stale-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      try {
        rawFs.renameSync(lockPath, stalePath);
        let movedRaw = "";
        try { movedRaw = rawFs.readFileSync(stalePath, "utf8").trim(); } catch {}
        if (existingRaw && movedRaw && movedRaw !== existingRaw) {
          try { if (!rawFs.existsSync(lockPath)) rawFs.renameSync(stalePath, lockPath); } catch {}
        } else {
          try { rawFs.unlinkSync(stalePath); } catch {}
        }
      } catch {}
    }
  }
  if (!lockAcquired) return { restored: false, asarValid: false, backupCount: 0 };

  const hashFileRawSha256 = (filePath) => {
    let fd = null;
    try {
      const st = rawFs.statSync(filePath);
      if (!st.isFile() || st.size <= 0 || st.size > MAX_ASAR_HASH_BYTES) return "";
      const hash = crypto.createHash("sha256");
      const buf = Buffer.allocUnsafe(256 * 1024);
      fd = rawFs.openSync(filePath, "r");
      while (true) {
        const n = rawFs.readSync(fd, buf, 0, buf.length, null);
        if (n <= 0) break;
        hash.update(n === buf.length ? buf : buf.subarray(0, n));
      }
      return hash.digest("hex").toLowerCase();
    } catch {
      return "";
    } finally {
      if (fd !== null) {
        try { rawFs.closeSync(fd); } catch {}
      }
    }
  };

  try {
  const asarPath = path.join(resDir, "app.asar");
  let expectedAsarSize = 0;
  let expectedBackupName = "";
  let expectedSourceHash = "";
  try {
    const metaPath = path.join(resDir, "app", "rudex-patch-meta.json");
    if (rawFs.existsSync(metaPath)) {
      const meta = JSON.parse(rawFs.readFileSync(metaPath, "utf8"));
      let curVer = "";
      try {
        const pkgPath = path.join(resDir, "app", "package.json");
        if (rawFs.existsSync(pkgPath)) {
          const pkg = JSON.parse(rawFs.readFileSync(pkgPath, "utf8"));
          if (pkg && typeof pkg.version === "string") curVer = pkg.version.trim();
        }
      } catch {}
      if (!curVer && app && typeof app.getVersion === "function") {
        try { curVer = String(app.getVersion() || "").trim(); } catch {}
      }
      if (meta && (!curVer || !meta.appVersion || curVer === meta.appVersion)) {
        const metaSize = (typeof meta.backupAsarSize === "number" && meta.backupAsarSize > 0)
          ? meta.backupAsarSize
          : ((typeof meta.sourceAsarSize === "number" && meta.sourceAsarSize > 0) ? meta.sourceAsarSize : 0);
        if (metaSize > 0) expectedAsarSize = metaSize;
        if (typeof meta.backupAsarName === "string" && /^app\.asar\.orig-[^\\/]+$/.test(meta.backupAsarName.trim())) {
          expectedBackupName = meta.backupAsarName.trim();
        }
        if (typeof meta.sourceAsarHash === "string" && /^[a-f0-9]{64}$/i.test(meta.sourceAsarHash.trim())) {
          expectedSourceHash = meta.sourceAsarHash.trim().toLowerCase();
        }
      }
    }
  } catch {}

  const backups = [];
  try {
    const entries = rawFs.readdirSync(resDir);
    for (let i = 0; i < entries.length; i += 1) {
      const m = /^app\.asar\.orig-(.+)$/.exec(entries[i]);
      if (!m) continue;
      const bp = path.join(resDir, entries[i]);
      try {
        const st = rawFs.statSync(bp);
        if (!st.isFile() || st.size <= 0) continue;
        const hdrInfo = inspectAsarHeaderRaw(rawFs, bp);
        if (hdrInfo.corruptAsar) continue;
        backups.push({ name: entries[i], version: m[1], path: bp, size: st.size, validAsar: hdrInfo.validAsar });
      } catch {}
    }
    backups.sort((x, y) => compareSemverSafe(y.version, x.version));
  } catch {}

  const realAsarBackups = backups.filter((b) => b.validAsar);
  const pool = realAsarBackups.length > 0 ? realAsarBackups : backups;
  const chosen = (expectedBackupName && pool.find((b) => b.name === expectedBackupName && (expectedAsarSize <= 0 || b.size === expectedAsarSize)))
    || (expectedAsarSize > 0 && pool.find((b) => b.size === expectedAsarSize))
    || pool[0]
    || null;
  const requireHeader = Boolean(chosen && chosen.validAsar);
  const hasValidAsar = (reqSize, reqHdr) => {
    try {
      if (!rawFs.existsSync(asarPath)) return false;
      const sz = rawFs.statSync(asarPath).size;
      if (sz <= 0) return false;
      if (reqSize > 0 && sz !== reqSize) return false;
      const hdr = inspectAsarHeaderRaw(rawFs, asarPath);
      if (hdr.corruptAsar) return false;
      if ((reqHdr || reqSize <= 0) && !hdr.validAsar) return false;
      return true;
    } catch {
      return false;
    }
  };

  let restored = false;
  let restoredSize = 0;
  if (!hasValidAsar(expectedAsarSize, requireHeader) && chosen) {
    if (expectedAsarSize <= 0 || chosen.size === expectedAsarSize) {
      const srcHashOk = !expectedSourceHash || chosen.size > MAX_ASAR_HASH_BYTES
        || hashFileRawSha256(chosen.path) === expectedSourceHash;
      if (srcHashOk) {
        const tmpAsar = path.join(resDir, `app.asar.rudex-restore-${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.tmp`);
        try {
          rawFs.copyFileSync(chosen.path, tmpAsar);
          const tmpSz = rawFs.statSync(tmpAsar).size;
          const tmpHdr = inspectAsarHeaderRaw(rawFs, tmpAsar);
          const sizeOk = tmpSz > 0 && tmpSz === chosen.size && (expectedAsarSize <= 0 || tmpSz === expectedAsarSize);
          const hdrOk = !tmpHdr.corruptAsar && (!chosen.validAsar || tmpHdr.validAsar);
          const tmpHashOk = !expectedSourceHash || tmpSz > MAX_ASAR_HASH_BYTES
            || hashFileRawSha256(tmpAsar) === expectedSourceHash;
          if (sizeOk && hdrOk && tmpHashOk) {
            rawFs.renameSync(tmpAsar, asarPath);
            restored = true;
            restoredSize = tmpSz;
          } else {
            try { rawFs.unlinkSync(tmpAsar); } catch {}
          }
        } catch {
          try { if (rawFs.existsSync(tmpAsar)) rawFs.unlinkSync(tmpAsar); } catch {}
        }
      }
    }
  }
  const finalExpectedSize = expectedAsarSize > 0 ? expectedAsarSize : restoredSize;
  return { restored, asarValid: hasValidAsar(finalExpectedSize, requireHeader), backupCount: backups.length };
  } finally {
    try {
      const rawLk = rawFs.readFileSync(lockPath, "utf8");
      if (rawLk && rawLk.includes(lockToken)) rawFs.unlinkSync(lockPath);
    } catch {}
  }
}

function scheduleRemovedAppCleanupOnQuit(resourcesDir, checkOpts = {}) {
  if (pluginRemovalQuitHooked || !app || typeof app.once !== "function") return;
  pluginRemovalQuitHooked = true;
  const resDir = resourcesDir || process.resourcesPath || path.resolve(__dirname, "..", "..");
  const pluginDir = checkOpts && typeof checkOpts.pluginDir === "string" ? checkOpts.pluginDir : "";
  const pluginManifestPath = pluginDir ? path.join(pluginDir, "plugin.json") : "";
  const tombstonePath = checkOpts && typeof checkOpts.tombstonePath === "string" ? checkOpts.tombstonePath : "";
  app.once("will-quit", () => {
    try {
      const rawFs = getUnwrappedFs();
      const appDir = path.join(resDir, "app");
      const asarPath = path.join(resDir, "app.asar");
      if (!rawFs.existsSync(appDir) || !rawFs.existsSync(asarPath)) return;
      let cleanupDir = os.tmpdir();
      try {
        const ud = app && typeof app.getPath === "function" ? app.getPath("userData") : "";
        if (ud) {
          fs.mkdirSync(ud, { recursive: true, mode: 0o700 });
          cleanupDir = ud;
        }
      } catch {}
      const scriptPath = path.join(cleanupDir, `rudex-live-cleanup-${process.pid}-${crypto.randomBytes(6).toString("hex")}.js`);
      const scriptSrc = [
        `"use strict";`,
        `process.noAsar = true;`,
        `const fs = require("fs");`,
        `const path = require("path");`,
        `const resDir = ${JSON.stringify(resDir)};`,
        `const appDir = path.join(resDir, "app");`,
        `const asarPath = path.join(resDir, "app.asar");`,
        `const pluginManifestPath = ${JSON.stringify(pluginManifestPath)};`,
        `const tombstonePath = ${JSON.stringify(tombstonePath)};`,
        `const parentPid = ${Number(process.pid) || 0};`,
        `let tries = 0;`,
        `const isAlive = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (err) { return Boolean(err && err.code === "EPERM"); } };`,
        `const hasValidAsarMagic = (p) => {`,
        `  let fd = null;`,
        `  try {`,
        `    fd = fs.openSync(p, "r");`,
        `    const st = fs.fstatSync(fd);`,
        `    if (!st.isFile() || st.size < 16) return false;`,
        `    const pre = Buffer.alloc(16);`,
        `    let off = 0;`,
        `    while (off < 16) { const n = fs.readSync(fd, pre, off, 16 - off, off); if (n <= 0) break; off += n; }`,
        `    if (off !== 16 || pre.readUInt32LE(0) !== 4) return false;`,
        `    const headerSize = pre.readUInt32LE(4);`,
        `    const jsonSize = pre.readUInt32LE(12);`,
        `    return headerSize > 0 && jsonSize > 0 && jsonSize <= 64 * 1024 * 1024 && st.size >= 8 + headerSize && 16 + jsonSize <= st.size;`,
        `  } catch { return false; } finally { if (fd !== null) { try { fs.closeSync(fd); } catch {} } }`,
        `};`,
        `const step = () => {`,
        `  tries += 1;`,
        `  if (isAlive(parentPid) && tries < 60) { setTimeout(step, 350); return; }`,
        `  try {`,
        `    const pluginReinstalled = Boolean(pluginManifestPath && fs.existsSync(pluginManifestPath));`,
        `    const tombstoneMissing = Boolean(tombstonePath && !fs.existsSync(tombstonePath));`,
        `    if (!pluginReinstalled && !tombstoneMissing && hasValidAsarMagic(asarPath) && fs.existsSync(appDir)) {`,
        `      fs.rmSync(appDir, { recursive: true, force: true });`,
        `      const entries = fs.readdirSync(resDir);`,
        `      for (let i = 0; i < entries.length; i += 1) {`,
        `        if (/^app\\.asar\\.orig-/.test(entries[i])) {`,
        `          try { fs.unlinkSync(path.join(resDir, entries[i])); } catch {}`,
        `        }`,
        `      }`,
        `    }`,
        `  } catch { if (tries < 65) { setTimeout(step, 500); return; } }`,
        `  try { fs.unlinkSync(__filename); } catch {}`,
        `  process.exit(0);`,
        `};`,
        `setTimeout(step, 400);`,
      ].join("\n");
      fs.writeFileSync(scriptPath, scriptSrc, { encoding: "utf8", mode: 0o700, flag: "wx" });
      const child = spawn(process.execPath, [scriptPath], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: Object.assign({}, process.env || {}, { ELECTRON_RUN_AS_NODE: "1", ELECTRON_NO_ASAR: "1" }),
      });
      if (child && typeof child.on === "function") child.on("error", () => {});
      if (child && typeof child.unref === "function") child.unref();
    } catch {}
  });
}

function rewriteChromeDevtoolsLauncherEntry(entry, platformArg) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const launcherRe = /(?:^|[\\/])chrome-devtools-launcher\.mjs$/i;
  const cmd = String(entry.command || "").trim();
  const args = Array.isArray(entry.args) ? entry.args.map((a) => String(a)) : [];
  let launcherArgIdx = -1;
  if (launcherRe.test(cmd)) {
    launcherArgIdx = -2;
  } else {
    launcherArgIdx = args.findIndex((a) => launcherRe.test(a.trim().replace(/^["']|["']$/g, "")));
  }
  if (launcherArgIdx === -1) return null;
  const rawTail = launcherArgIdx === -2 ? args : args.slice(launcherArgIdx + 1);
  const preservedFlags = rawTail.filter((a) => a !== "--force-npx" && a !== "--launcher-info");
  const effPlatform = platformArg || process.platform;
  const rewritten = Object.assign({}, entry);
  if (effPlatform === "win32") {
    rewritten.command = "cmd.exe";
    rewritten.args = ["/d", "/c", "npx", "-y", "chrome-devtools-mcp@latest", ...preservedFlags];
  } else {
    rewritten.command = "npx";
    rewritten.args = ["-y", "chrome-devtools-mcp@latest", ...preservedFlags];
  }
  return rewritten;
}

function stripRudexMcpEntriesFromFile(mcpJsonPath, opts) {
  try {
    if (!mcpJsonPath || !fs.existsSync(mcpJsonPath)) return false;
    const raw = fs.readFileSync(mcpJsonPath, "utf8").replace(/^\uFEFF/, "");
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
    const servers = obj.mcpServers;
    if (!servers || typeof servers !== "object" || Array.isArray(servers)) return false;
    const effPlatform = (opts && opts.platform) || process.platform;
    let dirty = false;
    for (const key of Object.keys(servers)) {
      const kLow = String(key).toLowerCase();
      const entry = servers[key];
      const rewrittenCdt = rewriteChromeDevtoolsLauncherEntry(entry, effPlatform);
      if (rewrittenCdt) {
        servers[key] = rewrittenCdt;
        dirty = true;
        continue;
      }
      const cmdStr = entry && typeof entry === "object"
        ? `${String(entry.command || "")} ${Array.isArray(entry.args) ? entry.args.join(" ") : ""}`.toLowerCase()
        : "";
      if (
        kLow === "rudex_pc" ||
        kLow === "rudex-pc" ||
        kLow === "rudex_ssh" ||
        kLow === "rudex-ssh" ||
        kLow === "rudex_phone" ||
        kLow === "rudex-phone" ||
        kLow === "rudex_codex" ||
        kLow === "rudex-codex" ||
        kLow === "winpilot" ||
        kLow === "winpilot_winpilot-desktop" ||
        /rudex-pc\.exe|rudex-pc-unix\.js|pc-engine[\\/]pc-runner\.sh|rudex-ssh\.js|ssh-engine[\\/]ssh-runner\.(?:sh|cmd)|rudex-phone\.js|phone-engine[\\/]phone-runner\.(?:sh|cmd)|rudex-codex[\\/]scripts[\\/]bridge\.js/.test(cmdStr)
      ) {
        delete servers[key];
        dirty = true;
      }
    }
    if (!dirty) return false;
    writeJsonAtomic(mcpJsonPath, obj, { noMkdir: true, mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

function handlePluginRemovedLive(opts = {}) {
  if (pluginRemovedLive && !opts.force) {
    return { ok: true, alreadyRemoved: true, restoredAsar: false, notifiedWebContents: 0 };
  }
  pluginRemovedLive = true;
  globalThis.__RUDEX_DISABLED__ = true;
  cachedLocale = "en";

  // 1. Stop all Rudex background timers, watchers, and local voice server immediately
  try { if (pluginDirWatcher && typeof pluginDirWatcher.close === "function") pluginDirWatcher.close(); } catch {}
  pluginDirWatcher = null;
  if (pluginRemovalPollTimer) { clearInterval(pluginRemovalPollTimer); pluginRemovalPollTimer = null; }
  if (pluginRemovalDebounceTimer) { clearTimeout(pluginRemovalDebounceTimer); pluginRemovalDebounceTimer = null; }
  stopIdleUpdate();
  if (updateBootTimer) { clearTimeout(updateBootTimer); updateBootTimer = null; }
  if (updateIntervalTimer) { clearInterval(updateIntervalTimer); updateIntervalTimer = null; }
  if (quotaMonitorTimer) { clearInterval(quotaMonitorTimer); quotaMonitorTimer = null; }
  if (liveEditDebounceTimer) { clearTimeout(liveEditDebounceTimer); liveEditDebounceTimer = null; }
  try { if (queueWatcher && typeof queueWatcher.close === "function") queueWatcher.close(); } catch {}
  queueWatcher = null;
  try { if (deliveredWatcher && typeof deliveredWatcher.close === "function") deliveredWatcher.close(); } catch {}
  deliveredWatcher = null;
  stopOsSummonWatcher();
  if (!opts.skipProcessKill) {
    try { stopPcEngineDaemonQuietly(); } catch {}
    // Stop rudex-pc.exe / rudex-pc-unix.js and lingering deferred watchers asynchronously (NEVER block UI or touch Antigravity.exe!)
    try {
      const spawnKillAsync = (cmd, args, timeoutMs) => {
        try {
          const child = spawn(cmd, args, { stdio: "ignore", windowsHide: true });
          if (child && typeof child.on === "function") child.on("error", () => {});
          if (child && typeof child.unref === "function") child.unref();
          if (child && timeoutMs > 0) {
            const timer = setTimeout(() => {
              try { if (child.exitCode === null && !child.killed) child.kill(); } catch {}
            }, timeoutMs);
            if (timer && typeof timer.unref === "function") timer.unref();
            if (typeof child.once === "function") child.once("exit", () => clearTimeout(timer));
          }
        } catch {}
      };
      if (process.platform === "win32") {
        spawnKillAsync("taskkill", ["/F", "/IM", "rudex-pc.exe"], 3000);
        spawnKillAsync(
          "powershell",
          [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "Get-CimInstance Win32_Process -Filter \"Name='wscript.exe' OR Name='cscript.exe' OR Name='node.exe'\" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'rudex-(on-exit-activate|post-app-update)|rudex-(ssh|phone)\\.js' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
          ],
          3000
        );
      } else {
        spawnKillAsync("pkill", ["-f", "[r]udex-pc-unix\\.js"], 3000);
        spawnKillAsync("pkill", ["-f", "[r]udex-ssh\\.js"], 3000);
        spawnKillAsync("pkill", ["-f", "[r]udex-phone\\.js"], 3000);
        spawnKillAsync("pkill", ["-f", "[r]udex-on-exit-activate"], 2500);
        spawnKillAsync("pkill", ["-f", "[r]udex-post-app-update"], 2500);
      }
    } catch {}
  }

  // 2. Remove stale Rudex runtime flags, watcher files, cached MCP/plugin data, OS scheduled quota tasks & write uninstall tombstone
  try {
    syncWindowsOfflineQuotaTask(true);
  } catch {}
  let quitCheckPluginDir = "";
  let quitCheckTombstonePath = "";
  try {
    const userDataDir = opts.userDataDir || (() => { try { return app.getPath("userData"); } catch { return ""; } })();
    const homeDir = opts.homeDir || ((!opts.pluginsBaseDir && !process.env.RUDEX_AGY_CONFIG_DIR) ? os.homedir() : "");
    const cfgDir = opts.pluginsBaseDir
      ? path.dirname(path.resolve(opts.pluginsBaseDir))
      : (!opts.homeDir ? getAgyConfigDir() : path.join(homeDir, ".gemini", "config"));
    const effPlatform = opts.platform || process.platform;
    const tmpDir = opts.tmpDir || os.tmpdir();
    const watcherPatterns = [
      /^rudex-post-app-update(?:-[^\\/]+)?\.(?:sh|lock|cmd|log|js|vbs)$/i,
      /^rudex-on-exit-activate(?:-[^\\/]+)?\.(?:sh|lock|cmd|log|js|vbs)$/i,
      /^rudex-activate-[^\\/]+\.cmd$/i,
      /^rudex-update-restart-[^\\/]+\.(?:cmd|js)$/i,
      /^rudex-restart-[^\\/]+\.js$/i,
      /^rudex-bg-[^\\/]+\.js$/i,
      /^rudex-recovery-toast-[^\\/]+\.js$/i,
    ];
    for (const wDir of [tmpDir, userDataDir, userDataDir ? path.join(userDataDir, "rudex-watchers") : ""]) {
      if (!wDir) continue;
      try {
        if (!fs.existsSync(wDir)) continue;
        for (const ent of fs.readdirSync(wDir, { withFileTypes: true })) {
          if (!ent.isFile() && !ent.isSymbolicLink()) continue;
          if (watcherPatterns.some((re) => re.test(ent.name))) {
            try { fs.unlinkSync(path.join(wDir, ent.name)); } catch {}
          }
        }
      } catch {}
    }
    const staleFlags = [
      userDataDir ? path.join(userDataDir, "agy_studio_persona_active.flag") : "",
      userDataDir ? path.join(userDataDir, "agy_studio_thinking_ru.flag") : "",
      userDataDir ? path.join(userDataDir, "agy_studio_agent_profile.flag") : "",
      userDataDir ? path.join(userDataDir, "agy_studio_tool_policy.flag") : "",
      userDataDir ? path.join(userDataDir, "agy_studio_smart_check.flag") : "",
      userDataDir ? path.join(userDataDir, "agy_studio_creative_paint.flag") : "",
      userDataDir ? path.join(userDataDir, "agy_studio_perf_agent.flag") : "",
      userDataDir ? path.join(userDataDir, "agy_studio_ssh_fleet.flag") : "",
      userDataDir ? path.join(userDataDir, "rudex_pc_config.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_ssh_config.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_phone_config.json") : "",
      userDataDir ? path.join(userDataDir, "studio_phone_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_ssh_chat_targets.json") : "",
      userDataDir ? path.join(userDataDir, "studio_ssh_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_os_summon.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_os_summon_agent.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_auto_repatch.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_repatch_state.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_oob_update_cache.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_recovery_notify_state.json") : "",
      userDataDir ? path.join(userDataDir, "rudex_resume_chat.json") : "",
      userDataDir ? path.join(userDataDir, "studio_os_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "studio_persona_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "studio_agent_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "studio_smart_check_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "studio_creative_paint_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "studio_deep_stop_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "studio_wait_stop_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "studio_thinking_anchors.json") : "",
      userDataDir ? path.join(userDataDir, "studio_live_edits", "pending.flag") : "",
      userDataDir ? path.join(userDataDir, "rudex-quota-notify.js") : "",
      userDataDir ? path.join(userDataDir, "rudex-quota-notify-payload.json") : "",
      userDataDir ? path.join(userDataDir, "rudex-quota-notify.sh") : "",
      cfgDir ? path.join(cfgDir, "rules", "antigravity-ru-persona.md") : "",
    ];
    for (let i = 0; i < staleFlags.length; i += 1) {
      const fp = staleFlags[i];
      if (!fp) continue;
      try { if (fs.existsSync(fp)) fs.unlinkSync(fp); } catch {}
    }
    const mcpFilesToClean = new Set();
    if (homeDir) {
      mcpFilesToClean.add(path.join(homeDir, ".gemini", "antigravity", "mcp_config.json"));
      for (const extraDir of [
        path.join(homeDir, ".gemini", "antigravity", "mcp", "rudex_pc"),
        path.join(homeDir, ".gemini", "antigravity", "mcp", "rudex_phone"),
        path.join(homeDir, ".gemini", "antigravity", "mcp", "rudex_codex"),
        path.join(homeDir, ".gemini", "antigravity", "mcp", "rudex_ssh"),
        path.join(homeDir, ".gemini", "antigravity", "mcp", "winpilot_winpilot-desktop"),
        path.join(homeDir, ".gemini", "antigravity", "plugin_data", "rudex"),
      ]) {
        try {
          if (fs.existsSync(extraDir)) fs.rmSync(extraDir, { recursive: true, force: true });
        } catch {}
      }
    }
    if (cfgDir) {
      mcpFilesToClean.add(path.join(cfgDir, "mcp_config.json"));
    }
    // On partial UI deletion (e.g. plugin.json deleted while hooks.json lingers), disarm lingering hook/MCP configs
    const partialDir = opts.pluginsBaseDir
      ? path.join(opts.pluginsBaseDir, "rudex")
      : (cfgDir ? path.join(cfgDir, "plugins", "rudex") : "");
    quitCheckPluginDir = partialDir;
    if (partialDir && fs.existsSync(partialDir)) {
      for (const rem of ["hooks.json", "mcp_config.json"]) {
        try {
          const rp = path.join(partialDir, rem);
          if (fs.existsSync(rp)) fs.unlinkSync(rp);
        } catch {}
      }
    }
    for (const mcpFile of mcpFilesToClean) {
      stripRudexMcpEntriesFromFile(mcpFile, { platform: effPlatform });
    }
    if (userDataDir) {
      try { syncHostVoiceFlagOverride("native", { userDataDir }); } catch {}
      try {
        if (fs.existsSync(userDataDir)) {
          const tombPath = path.join(userDataDir, "rudex_uninstalled.flag");
          fs.writeFileSync(
            tombPath,
            JSON.stringify({ uninstalledAt: new Date().toISOString(), reason: "plugin-removed-live" }) + "\n",
            "utf8"
          );
          quitCheckTombstonePath = tombPath;
        }
      } catch {}
    }
  } catch {}

  // 3. Reset window scale, native titlebar/curtain, native menus/tray, and broadcast live teardown to every renderer
  clearLiveWindowTelemetryRegistry();
  try { applyAppScaleToWindows(100); } catch {}
  try { applyThemeCurtainToWindows({ presetId: "native" }); } catch {}
  for (const cb of listeners) {
    try { cb("en"); } catch {}
  }
  let notifiedWebContents = 0;
  try {
    const all = webContents && typeof webContents.getAllWebContents === "function" ? webContents.getAllWebContents() : [];
    for (let i = 0; i < all.length; i += 1) {
      const wc = all[i];
      if (wc && !(typeof wc.isDestroyed === "function" && wc.isDestroyed())) {
        try {
          wc.send("agy-studio:plugin-removed", { live: true });
          notifiedWebContents += 1;
        } catch {}
      }
    }
  } catch {}

  // 4. Restore stock app.asar in background and arm clean resources/app cleanup on eventual exit
  let asarRes = { restored: false, asarValid: false, backupCount: 0 };
  if (!opts.skipAsarRestore) {
    asarRes = restoreStockAppAsarInBackground(opts.resourcesDir);
  }
  if (!opts.skipQuitHook && asarRes.asarValid) {
    scheduleRemovedAppCleanupOnQuit(opts.resourcesDir, {
      pluginDir: quitCheckPluginDir,
      tombstonePath: quitCheckTombstonePath,
    });
  }
  console.log("[Rudex] Plugin removed live — restored stock Antigravity UI without restart.");
  return {
    ok: true,
    alreadyRemoved: false,
    restoredAsar: asarRes.restored,
    asarValid: asarRes.asarValid,
    notifiedWebContents,
  };
}

function stopPluginRemovalWatcher() {
  try { if (pluginDirWatcher && typeof pluginDirWatcher.close === "function") pluginDirWatcher.close(); } catch {}
  pluginDirWatcher = null;
  if (pluginRemovalPollTimer) { clearInterval(pluginRemovalPollTimer); pluginRemovalPollTimer = null; }
  if (pluginRemovalDebounceTimer) { clearTimeout(pluginRemovalDebounceTimer); pluginRemovalDebounceTimer = null; }
}

function startPluginRemovalWatcher(opts = {}) {
  if (pluginDirWatcher || pluginRemovalPollTimer || globalThis.__RUDEX_DISABLED__) return;
  try {
    const meta = getPatchMeta();
    if (meta && meta.managedByPlugin === false) return;
  } catch {}
  const pluginsBase = opts.pluginsBaseDir || getPluginsBaseDir();
  if (!hasRudexPluginFiles(pluginsBase)) return;
  const watchedEnvCfg = typeof process.env.RUDEX_AGY_CONFIG_DIR === "string" ? process.env.RUDEX_AGY_CONFIG_DIR.trim() : "";
  const watchedUserDataDir = opts.userDataDir || (() => { try { return app.getPath("userData"); } catch { return ""; } })();
  const liveRemovalOpts = Object.assign({}, opts, {
    pluginsBaseDir: pluginsBase,
    userDataDir: watchedUserDataDir,
    homeDir: opts.homeDir || (watchedEnvCfg ? "" : os.homedir()),
  });

  const checkDeleted = () => {
    if (pluginRemovedLive || globalThis.__RUDEX_DISABLED__ || updateInstallInflight) return;
    const curEnvCfg = typeof process.env.RUDEX_AGY_CONFIG_DIR === "string" ? process.env.RUDEX_AGY_CONFIG_DIR.trim() : "";
    if (watchedEnvCfg && curEnvCfg !== watchedEnvCfg) {
      stopPluginRemovalWatcher();
      return;
    }
    if (hasRudexPluginFiles(pluginsBase)) return;
    if (pluginRemovalDebounceTimer) return;
    // 900ms debounce so atomic in-place plugin updates never false-trigger
    pluginRemovalDebounceTimer = setTimeout(() => {
      pluginRemovalDebounceTimer = null;
      if (pluginRemovedLive || globalThis.__RUDEX_DISABLED__ || updateInstallInflight) return;
      const curEnvNow = typeof process.env.RUDEX_AGY_CONFIG_DIR === "string" ? process.env.RUDEX_AGY_CONFIG_DIR.trim() : "";
      if (watchedEnvCfg && curEnvNow !== watchedEnvCfg) {
        stopPluginRemovalWatcher();
        return;
      }
      if (!hasRudexPluginFiles(pluginsBase)) {
        handlePluginRemovedLive(liveRemovalOpts);
      }
    }, typeof opts.debounceMs === "number" ? opts.debounceMs : 900);
    if (pluginRemovalDebounceTimer && typeof pluginRemovalDebounceTimer.unref === "function") {
      pluginRemovalDebounceTimer.unref();
    }
  };

  try {
    if (fs.existsSync(pluginsBase)) {
      pluginDirWatcher = fs.watch(pluginsBase, () => checkDeleted());
      if (pluginDirWatcher && typeof pluginDirWatcher.unref === "function") pluginDirWatcher.unref();
    }
  } catch {
    pluginDirWatcher = null;
  }

  // Ultra-lightweight safety poll (~0.02ms fs.existsSync) in case a subdir deletion doesn't emit a parent event
  pluginRemovalPollTimer = setInterval(checkDeleted, typeof opts.pollMs === "number" ? opts.pollMs : 3500);
  if (pluginRemovalPollTimer && typeof pluginRemovalPollTimer.unref === "function") {
    pluginRemovalPollTimer.unref();
  }
}

function consumePendingOsSummonFile() {
  try {
    const summonPath = path.join(path.dirname(getStudioSettingsPath()), "rudex_os_summon.json");
    if (!fs.existsSync(summonPath)) return null;
    const raw = fs.readFileSync(summonPath, "utf8");
    try { fs.unlinkSync(summonPath); } catch {}
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.id && parsed.id === lastOsSummonId) return null;
    if (parsed.id) lastOsSummonId = String(parsed.id);
    const age = Date.now() - (Number(parsed.createdAt) || 0);
    if (age > 120000) return null;

    focusAntigravityWindow(null, null);
    const all = webContents && typeof webContents.getAllWebContents === "function" ? webContents.getAllWebContents() : [];
    for (let i = 0; i < all.length; i += 1) {
      if (isTrustedBroadcastWebContents(all[i])) {
        try { all[i].send("agy-studio:os-summon", parsed); } catch {}
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function stopOsSummonWatcher() {
  if (osSummonPollTimer) {
    clearInterval(osSummonPollTimer);
    osSummonPollTimer = null;
  }
}

function resolveRudexPcExePath() {
  const candidates = [
    path.join(getPluginsBaseDir(), "rudex", "skills", "rudex", "pc-engine", "bin", "rudex-pc.exe"),
    path.join(__dirname, "..", "pc-engine", "bin", "rudex-pc.exe"),
  ];
  return candidates.find((p) => fs.existsSync(p)) || "";
}

function runRudexPcCli(args, timeoutMs = 4000) {
  if (process.platform !== "win32") return Promise.resolve({ ok: false, error: "WINDOWS_ONLY" });
  const exe = resolveRudexPcExePath();
  if (!exe) return Promise.resolve({ ok: false, error: "PC_ENGINE_BINARY_MISSING" });
  return new Promise((resolve) => {
    try {
      const child = spawn(exe, args, { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
      const MAX_CLI_BUFFER_BYTES = 2 * 1024 * 1024;
      let out = "";
      let outBytes = 0;
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      };
      if (child.stdout) {
        child.stdout.on("data", (d) => {
          if (settled || !d) return;
          const chunkLen = Buffer.isBuffer(d) ? d.length : Buffer.byteLength(String(d), "utf8");
          outBytes += chunkLen;
          if (outBytes > MAX_CLI_BUFFER_BYTES) {
            try { child.kill(); } catch {}
            finish({ ok: false, error: "OUTPUT_TOO_LARGE" });
            return;
          }
          out += String(d);
        });
      }
      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        finish({ ok: false, error: "TIMEOUT" });
      }, timeoutMs);
      child.on("close", () => {
        if (settled) return;
        const trimmed = out.trim();
        if (!trimmed) return finish({ ok: false, error: "EMPTY_OUTPUT" });
        try {
          finish(JSON.parse(trimmed));
        } catch {
          finish({ ok: true, raw: trimmed });
        }
      });
      child.on("error", (err) => {
        finish({ ok: false, error: err && err.message ? err.message : "SPAWN_ERROR" });
      });
    } catch (err) {
      resolve({ ok: false, error: err && err.message ? err.message : "EXEC_ERROR" });
    }
  });
}

function triggerWinPilotSummon(withVoice) {
  const args = ["context", "--summon", "true"];
  if (withVoice) args.push("--with-voice", "true");
  return runRudexPcCli(args, 4500).then((res) => {
    const consumed = consumePendingOsSummonFile();
    return { ok: Boolean(res && res.ok !== false), payload: consumed || res, error: res && res.error ? res.error : "" };
  });
}

const IMPORT_CONFIG_MAX_BYTES = 2 * 1024 * 1024;
const IMPORT_CONFIG_SECURITY_TOP_KEYS = [
  "pcControl",
  "phoneControl",
  "codexLink",
  "videoEdit",
  "sshFleet",
  "agentProfileDefault",
  "personaEnabled",
  "personaText",
  "customPresets",
  "customAgentPresets",
  "quotaAutomation",
  "thinkingInRussian",
  "workLogInRussian",
  "thinkingTranslatorUrl",
  "autoCheckUpdates",
  "autoInstallUpdates",
];
const IMPORT_CONFIG_SECURITY_OPT_KEYS = [
  "protectPersonalChrome",
  "creativePaintMode",
  "smartSelfCheck",
  "webSearchFreshness",
];
const IMPORT_CONFIG_SECURITY_LIVE_EDIT_KEYS = [
  "urgentIntercept",
];
const KNOWN_IMPORT_SETTINGS_KEYS = new Set([
  "locale",
  "panelEnabled",
  "pinned",
  "viewMode",
  "layoutMode",
  "dockPosition",
  "floatX",
  "floatY",
  "miniFields",
  "showMiniTps",
  "trackHistory",
  "personaEnabled",
  "personaActivePreset",
  "personaText",
  "personaStrictMode",
  "thinkingInRussian",
  "workLogInRussian",
  "thinkingTranslatorUrl",
  "composerDraftsEnabled",
  "inputHistoryEnabled",
  "autoCheckUpdates",
  "autoInstallUpdates",
  "quickStartDismissed",
  "customPresets",
  "appearance",
  "appearanceProfiles",
  "settingsPresets",
  "activeSettingsPresetId",
  "greeting",
  "studioUi",
  "customLabels",
  "limitsWidget",
  "keybindings",
  "zenMode",
  "liveEditInline",
  "agentProfileDefault",
  "customAgentPresets",
  "quotaAutomation",
  "optimization",
  "pcControl",
  "phoneControl",
  "codexLink",
  "videoEdit",
  "sshFleet",
]);
const UNSAFE_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function stripSecuritySensitiveImportFields(rawSettings, opts = {}) {
  const allowSecurityFields = Boolean(opts && opts.allowSecurityFields === true);
  const depth = Number(opts && opts._depth) || 0;
  const src = rawSettings && typeof rawSettings === "object" && !Array.isArray(rawSettings) ? rawSettings : {};
  const cleaned = {};
  for (const k of Object.keys(src)) {
    if (UNSAFE_PROTO_KEYS.has(k)) continue;
    cleaned[k] = src[k];
  }
  const strippedSecurityFields = [];
  const strippedSeen = new Set();
  const recordStripped = (fieldPath) => {
    if (!fieldPath || strippedSeen.has(fieldPath)) return;
    strippedSeen.add(fieldPath);
    strippedSecurityFields.push(fieldPath);
  };
  if (!allowSecurityFields) {
    for (let i = 0; i < IMPORT_CONFIG_SECURITY_TOP_KEYS.length; i += 1) {
      const k = IMPORT_CONFIG_SECURITY_TOP_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(cleaned, k)) {
        delete cleaned[k];
        recordStripped(k);
      }
    }
    if (cleaned.optimization && typeof cleaned.optimization === "object" && !Array.isArray(cleaned.optimization)) {
      const nextOpt = {};
      for (const ok of Object.keys(cleaned.optimization)) {
        if (UNSAFE_PROTO_KEYS.has(ok)) continue;
        if (IMPORT_CONFIG_SECURITY_OPT_KEYS.includes(ok)) {
          recordStripped(`optimization.${ok}`);
          continue;
        }
        nextOpt[ok] = cleaned.optimization[ok];
      }
      if (Object.keys(nextOpt).length > 0) {
        cleaned.optimization = nextOpt;
      } else {
        delete cleaned.optimization;
      }
    }
    if (cleaned.liveEditInline && typeof cleaned.liveEditInline === "object" && !Array.isArray(cleaned.liveEditInline)) {
      const nextLe = {};
      for (const lk of Object.keys(cleaned.liveEditInline)) {
        if (UNSAFE_PROTO_KEYS.has(lk)) continue;
        if (IMPORT_CONFIG_SECURITY_LIVE_EDIT_KEYS.includes(lk)) {
          recordStripped(`liveEditInline.${lk}`);
          continue;
        }
        nextLe[lk] = cleaned.liveEditInline[lk];
      }
      if (Object.keys(nextLe).length > 0) {
        cleaned.liveEditInline = nextLe;
      } else {
        delete cleaned.liveEditInline;
      }
    }
    if (Array.isArray(cleaned.settingsPresets)) {
      if (depth >= 4) {
        delete cleaned.settingsPresets;
        recordStripped("settingsPresets");
      } else {
        cleaned.settingsPresets = cleaned.settingsPresets.map((item) => {
          if (!item || typeof item !== "object" || Array.isArray(item)) return item;
          const nextItem = {};
          for (const pk of Object.keys(item)) {
            if (UNSAFE_PROTO_KEYS.has(pk)) continue;
            nextItem[pk] = item[pk];
          }
          if (nextItem.snapshot && typeof nextItem.snapshot === "object" && !Array.isArray(nextItem.snapshot)) {
            const snapFiltered = stripSecuritySensitiveImportFields(nextItem.snapshot, {
              allowSecurityFields: false,
              _depth: depth + 1,
            });
            nextItem.snapshot = snapFiltered.settings;
            for (let si = 0; si < snapFiltered.strippedSecurityFields.length; si += 1) {
              recordStripped(`settingsPresets[].snapshot.${snapFiltered.strippedSecurityFields[si]}`);
            }
          }
          return nextItem;
        });
      }
    }
  }
  return { settings: cleaned, strippedSecurityFields };
}

function isTrustedStudioIpcOrigin(rawUrl, senderWcId) {
  if (typeof rawUrl !== "string") return false;
  const s = rawUrl.trim();
  if (!s) return false;
  if (s === "about:blank") return false;
  try {
    const u = new URL(s);
    const proto = String(u.protocol || "").toLowerCase();
    if (proto === "vscode-file:" || proto === "app:" || proto === "antigravity:") {
      return true;
    }
    if (proto === "file:") {
      const appPathRaw = app && typeof app.getAppPath === "function" ? String(app.getAppPath() || "").trim() : "";
      if (!appPathRaw) return false;
      let fileFsPath = "";
      try {
        const { fileURLToPath } = require("url");
        fileFsPath = path.resolve(fileURLToPath(u));
      } catch {
        return false;
      }
      const appRoot = path.resolve(appPathRaw);
      let cmpFile = fileFsPath;
      let cmpRoot = appRoot;
      try { cmpRoot = fs.realpathSync(appRoot); } catch {}
      try { cmpFile = fs.realpathSync(fileFsPath); } catch {}
      if (process.platform === "win32") {
        cmpFile = cmpFile.toLowerCase();
        cmpRoot = cmpRoot.toLowerCase();
      }
      return cmpFile === cmpRoot || cmpFile.startsWith(cmpRoot + path.sep);
    }
    if (proto === "http:" || proto === "https:") {
      if (u.username || u.password) return false;
      const host = String(u.hostname || "").toLowerCase();
      const isLoopback = host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
      if (!isLoopback) return false;
      const lsPort = getKnownHostLsPort();
      const portMatchesLs = Boolean(lsPort && String(u.port || "") === lsPort);
      if (lsPort && !portMatchesLs) return false;
      const candOrigin = `${proto}//${u.host}`.toLowerCase();
      if (typeof senderWcId === "number") {
        if (hubBundleOriginByWcId.has(senderWcId)) {
          return String(hubBundleOriginByWcId.get(senderWcId) || "").toLowerCase() === candOrigin;
        }
        return portMatchesLs;
      }
      if (hubBundleOriginByWcId.size > 0) {
        for (const regOrig of hubBundleOriginByWcId.values()) {
          if (String(regOrig || "").toLowerCase() === candOrigin) return true;
        }
        return false;
      }
      return portMatchesLs;
    }
    return false;
  } catch {
    return false;
  }
}

function isTrustedStudioIpcEvent(event) {
  try {
    if (!event || typeof event !== "object") return false;
    const sender = event.sender;
    if (!sender || typeof sender !== "object") return false;
    if (typeof sender.isDestroyed === "function" && sender.isDestroyed()) return false;
    if (typeof sender.getType === "function") {
      const sType = String(sender.getType() || "").toLowerCase();
      if (sType === "webview" || sType === "remote") return false;
    }
    const defSess = session && session.defaultSession;
    if (defSess && sender.session && sender.session !== defSess) return false;
    const senderWcId = typeof sender.id === "number" ? sender.id : undefined;
    const frame = event.senderFrame;
    if (frame && typeof frame === "object") {
      if (sender.mainFrame && frame !== sender.mainFrame) return false;
      if (frame.parent) return false;
      const frameUrl = typeof frame.url === "string" ? frame.url.trim() : "";
      if (frameUrl) {
        if (frameUrl === "about:blank") {
          const senderUrl = typeof sender.getURL === "function" ? String(sender.getURL() || "").trim() : "";
          if (!senderUrl || senderUrl === "about:blank") return false;
          return isTrustedStudioIpcOrigin(senderUrl, senderWcId);
        }
        return isTrustedStudioIpcOrigin(frameUrl, senderWcId);
      }
    }
    const senderUrl = typeof sender.getURL === "function" ? String(sender.getURL() || "").trim() : "";
    if (!senderUrl || senderUrl === "about:blank") return false;
    return isTrustedStudioIpcOrigin(senderUrl, senderWcId);
  } catch {
    return false;
  }
}

function isAllowedStudioIpcEvent(event) {
  const isElectronRuntime = Boolean(process && process.versions && process.versions.electron);
  const isBareNodeTestEvent = !isElectronRuntime && (
    event === null ||
    event === undefined ||
    (typeof event === "object" && !("sender" in event) && !("senderFrame" in event))
  );
  return isBareNodeTestEvent || isTrustedStudioIpcEvent(event);
}

function handleTrustedStudioIpc(channel, fn) {
  return ipcMain.handle(channel, function trustedStudioIpcWrapper(event, ...args) {
    if (!isAllowedStudioIpcEvent(event)) {
      throw new Error(`UNTRUSTED_IPC_SENDER:${channel}`);
    }
    if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) {
      return { ok: false, error: "RUDEX_DISABLED" };
    }
    return fn(event, ...args);
  });
}

function registerI18nIpc() {
  if (ipcRegistered) return;
  ipcRegistered = true;
  if (globalThis.__RUDEX_DISABLED__) {
    ipcMain.on("agy-i18n:get-locale-sync", (event) => {
      event.returnValue = "__disabled__";
    });
    return;
  }
  if (!fs.existsSync(getStorePath())) {
    saveLocale(getLocale());
  }
  try {
    registerStudioMediaProtocol();
  } catch (err) {
    console.warn("[Rudex] Failed to register agy-media protocol:", err && err.message ? err.message : err);
  }
  console.log("[Rudex] Active localization loaded (locale=" + getLocale() + ", store=" + getStorePath() + ")");
  syncPersonaActiveFlag(loadStudioChatsStore());
  syncThinkingRuFlag(false, { boot: true });
  try {
    resyncActiveChatRuleFile();
  } catch {}
  const bootSettings = loadStudioSettings();
  // Silently strip removed legacy Tab-prediction keys from existing user settings files on boot
  try {
    const sp = getStudioSettingsPath();
    if (fs.existsSync(sp)) {
      const rawDisk = JSON.parse(fs.readFileSync(sp, "utf8"));
      if (
        rawDisk &&
        typeof rawDisk === "object" &&
        !Array.isArray(rawDisk) &&
        (Object.prototype.hasOwnProperty.call(rawDisk, "composerPredictionsEnabled") ||
          Object.prototype.hasOwnProperty.call(rawDisk, "predictionCloudEnabled"))
      ) {
        writeJsonAtomic(sp, bootSettings);
        try { studioSettingsMtimeMs = fs.statSync(sp).mtimeMs || Date.now(); } catch {}
      }
    }
  } catch {}
  syncPcControlRuntime(bootSettings, { skipMcpSync: true });
  syncPhoneControlRuntime(bootSettings, { skipMcpSync: true });
  syncVideoEditRuntime(bootSettings);
  syncSshFleetRuntime(bootSettings);
  syncAgentProfileFlags(bootSettings);
  const bootVoiceMode = bootSettings.optimization && bootSettings.optimization.voiceEnabled === false
    ? "native"
    : (bootSettings.optimization && bootSettings.optimization.voiceInputMode);
  try { syncHostVoiceFlagOverride(bootVoiceMode); } catch {}
  try { syncHostLocalePreference(getLocale()); } catch {}
  const needsCurtainForAppearance = (appCfg) => Boolean(
    appCfg && (
      (appCfg.presetId && appCfg.presetId !== "native") ||
      (appCfg.wallpaper && appCfg.wallpaper.type && appCfg.wallpaper.type !== "none") ||
      appCfg.customAccent ||
      appCfg.customSidebarBg ||
      (appCfg.uiStyle && appCfg.uiStyle.preset && appCfg.uiStyle.preset !== "antigravity")
    )
  );
  const bootAppScale = bootSettings.studioUi.appScale;
  if (needsCurtainForAppearance(bootSettings.appearance)) {
    applyThemeCurtainToWindows(bootSettings.appearance);
  }
  if (bootAppScale !== 100) {
    applyAppScaleToWindows(bootAppScale);
    setTimeout(() => {
      try {
        const cur = loadStudioSettings().studioUi.appScale;
        if (cur !== 100) applyAppScaleToWindows(cur);
      } catch {}
    }, 1200);
  }
  if (!zoomHookRegistered && app && typeof app.on === "function") {
    zoomHookRegistered = true;
    const hookedWebContents = new WeakSet();
    const attachHubScaleAndCurtain = (wc) => {
      try {
        if (!wc || hookedWebContents.has(wc)) return;
        hookedWebContents.add(wc);
        const applyCur = () => {
          try {
            if (globalThis.__RUDEX_DISABLED__ || (typeof wc.isDestroyed === "function" && wc.isDestroyed())) return;
            const ownerWin = resolveWindowForWebContents(wc);
            if (ownerWin && ownerWin.__isWebviewPopupWindow) return;
            const curS = loadStudioSettings();
            if (curS.studioUi.appScale !== 100) applyAppScaleToWindows(curS.studioUi.appScale, wc);
            if (needsCurtainForAppearance(curS.appearance)) {
              applyThemeCurtainToWindows(curS.appearance);
              setTimeout(() => {
                try {
                  if (globalThis.__RUDEX_DISABLED__) return;
                  const latestS = loadStudioSettings();
                  if (needsCurtainForAppearance(latestS.appearance)) {
                    applyThemeCurtainToWindows(latestS.appearance);
                  }
                } catch {}
              }, 1100);
            }
          } catch {}
        };
        // Apply immediately on window creation so the native window backing color & titleBarOverlay match before frame 0!
        applyCur();
        if (typeof wc.on === "function") {
          wc.on("dom-ready", applyCur);
          wc.on("did-finish-load", applyCur);
        }
      } catch {}
    };
    app.on("browser-window-created", (_ev, win) => {
      try {
        if (!win || win.__isWebviewPopupWindow || !win.webContents) return;
        attachHubScaleAndCurtain(win.webContents);
      } catch {}
    });
    // Antigravity v2.43.0+ uses BaseWindow + WebContentsView (hubWcv), which fires web-contents-created instead of browser-window-created
    app.on("web-contents-created", (_ev, wc) => {
      try {
        if (!wc || hookedWebContents.has(wc)) return;
        const sType = typeof wc.getType === "function" ? String(wc.getType() || "").toLowerCase() : "";
        if (sType === "webview" || sType === "remote") return;
        const maybeAttach = () => {
          try {
            if (globalThis.__RUDEX_DISABLED__ || (typeof wc.isDestroyed === "function" && wc.isDestroyed())) return;
            let isHub = false;
            try {
              const u = require("./utils");
              if (u && typeof u.isCatcherWebContents === "function" && u.isCatcherWebContents(wc)) return;
              if (u && typeof u.getHubWindows === "function" && typeof u.getHubWebContents === "function") {
                isHub = u.getHubWindows().some((w) => w && !w.__isWebviewPopupWindow && u.getHubWebContents(w) === wc);
              }
            } catch {}
            if (isHub) attachHubScaleAndCurtain(wc);
          } catch {}
        };
        if (typeof wc.once === "function") {
          wc.once("dom-ready", maybeAttach);
        }
      } catch {}
    });
  }
  const bootLe = loadAllLiveEdits();
  if (bootLe.hasPending) ensureLiveEditWatcher();
  startPeriodicUpdateChecks();
  startQuotaAutomationMonitor();
  startPluginRemovalWatcher();

  ipcMain.on("agy-i18n:get-locale-sync", (event) => {
    if (!isAllowedStudioIpcEvent(event)) {
      if (event) event.returnValue = "__disabled__";
      return;
    }
    event.returnValue = globalThis.__RUDEX_DISABLED__ ? "__disabled__" : getLocale();
  });
  ipcMain.on("agy-studio:register-hub-bundle-hook", (event, payload) => {
    try {
      if (globalThis.__RUDEX_DISABLED__ === true || pluginRemovedLive) {
        if (event) event.returnValue = false;
        return;
      }
      const s = event && event.sender;
      const frame = event && event.senderFrame;
      if (!s || (typeof s.isDestroyed === "function" && s.isDestroyed())) {
        event.returnValue = false;
        return;
      }
      const defSess = session && session.defaultSession;
      if (defSess && s.session && s.session !== defSess) {
        event.returnValue = false;
        return;
      }
      const sType = typeof s.getType === "function" ? String(s.getType() || "").toLowerCase() : "";
      if (sType === "webview" || sType === "remote" || (frame && s.mainFrame && frame !== s.mainFrame) || (frame && frame.parent)) {
        event.returnValue = false;
        return;
      }
      const rawFrameUrl = frame && typeof frame.url === "string" ? frame.url.trim() : "";
      const rawSenderUrl = typeof s.getURL === "function" ? String(s.getURL() || "").trim() : "";
      const effUrl = rawFrameUrl && rawFrameUrl !== "about:blank" ? rawFrameUrl : rawSenderUrl;
      const orig = effUrl ? parseEligibleHubBundleOrigin(effUrl) : "";
      if (!orig) {
        event.returnValue = false;
        return;
      }
      if (hubBundleOriginByWcId.size > 0 && !isTrustedStudioIpcOrigin(orig)) {
        event.returnValue = false;
        return;
      }
      if (payload && payload.origin) {
        const payloadOrig = parseLoopbackHttpOrigin(payload.origin);
        if (!payloadOrig || payloadOrig !== orig) {
          event.returnValue = false;
          return;
        }
      }
      const armed = registerHubBundleInterceptor();
      if (armed) {
        attachHubBundleNavTracker(s, defSess);
        hubBundleOriginByWcId.set(s.id, orig);
        event.returnValue = true;
        return;
      }
      event.returnValue = false;
    } catch {
      if (event) event.returnValue = false;
    }
  });
  ipcMain.on("agy-studio:consume-cancelled-main-js", (event) => {
    try {
      if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) {
        if (event) event.returnValue = "";
        return;
      }
      const isElectronRuntime = Boolean(process && process.versions && process.versions.electron);
      const isBareWcIdNodeTestEvent =
        !isElectronRuntime &&
        event &&
        typeof event === "object" &&
        !("senderFrame" in event) &&
        event.sender &&
        typeof event.sender === "object" &&
        typeof event.sender.id === "number" &&
        typeof event.sender.getURL !== "function" &&
        typeof event.sender.getType !== "function" &&
        typeof event.sender.isDestroyed !== "function" &&
        !("session" in event.sender) &&
        hubBundleOriginByWcId.has(event.sender.id);
      if (!isAllowedStudioIpcEvent(event) && !isBareWcIdNodeTestEvent) {
        if (event) event.returnValue = "";
        return;
      }
      const wcId = event && event.sender && event.sender.id;
      if (typeof wcId !== "number") {
        event.returnValue = "";
        return;
      }
      const entry = cancelledMainJsByWcId.get(wcId);
      clearCancelledMainJsEntry(wcId);
      if (entry && entry.url && Date.now() - entry.at < 30000) {
        event.returnValue = entry.url;
        return;
      }
      event.returnValue = "";
    } catch {
      if (event) event.returnValue = "";
    }
  });
  ipcMain.on("agy-studio:get-boot-state-sync", (event) => {
    try {
      if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) {
        if (event) event.returnValue = null;
        return;
      }
      if (!isAllowedStudioIpcEvent(event)) {
        if (event) event.returnValue = null;
        return;
      }
      const s = loadStudioSettings();
      const draftTexts = {};
      if (s.composerDraftsEnabled !== false) {
        try {
          const dStore = loadComposerDraftsStore();
          const entries = Object.entries((dStore && dStore.drafts) || {});
          for (let i = 0; i < entries.length && i < 120; i += 1) {
            const [k, v] = entries[i];
            if (k && v && typeof v.text === "string" && v.text.trim()) {
              draftTexts[k] = v.text;
            }
          }
        } catch (_de) {}
      }
      const hostCtxInd = getHostContextIndicatorState();
      event.returnValue = {
        appearance: s.appearance,
        greeting: s.greeting,
        customLabels: s.customLabels,
        studioUi: s.studioUi,
        optimization: s.optimization,
        zenMode: Boolean(s.zenMode),
        composerDraftsEnabled: s.composerDraftsEnabled !== false,
        quickStartDismissed: s.quickStartDismissed === true,
        nativeContextIndicatorHost: Boolean(hostCtxInd && hostCtxInd.enabled),
        nativeContextIndicatorSource: (hostCtxInd && hostCtxInd.source) || "default",
        draftTexts,
      };
    } catch (_e) {
      event.returnValue = null;
    }
  });
  handleTrustedStudioIpc("agy-i18n:get-locale", () => getLocale());
  handleTrustedStudioIpc("agy-i18n:set-locale", (_event, next) => setLocale(next));
  handleTrustedStudioIpc("agy-i18n:toggle-locale", () => toggleLocale());
  handleTrustedStudioIpc("agy-studio:get-state", (_event, payload) => {
    const key = payload && payload.chatKey ? normalizeChatKey(payload.chatKey) : lastActiveChatKey;
    const lwQuota = Boolean(payload && payload.lightweightQuota === true);
    return getStudioState(key, lwQuota ? { lightweightQuota: true } : undefined);
  });
  handleTrustedStudioIpc("agy-studio:save-settings", (_event, patch) => {
    if (!saveStudioSettings(patch)) return { ok: false, error: "SETTINGS_WRITE_FAILED" };
    if (patch && patch.quotaAutomation) {
      try { syncWindowsOfflineQuotaTask(false); } catch {}
    }
    if (patch && patch.limitsWidget) {
      invalidateQuotaSummaryCache(false);
    }
    const state = getStudioState(lastActiveChatKey);
    broadcastStudioSettings(state);
    if (patch && patch.limitsWidget && state && state.quotaSummary) {
      broadcastQuotaSummary(state.quotaSummary);
    }
    return state;
  });
  handleTrustedStudioIpc("agy-studio:sync-titlebar-overlay", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    if (p.appearance && typeof p.appearance === "object") {
      applyThemeCurtainToWindows(p.appearance);
      return { ok: true };
    }
    const curS = loadStudioSettings();
    if (curS && curS.appearance) applyThemeCurtainToWindows(curS.appearance);
    return { ok: true };
  });
  handleTrustedStudioIpc("agy-studio:consume-resume-chat", () => {
    try {
      const resumePath = path.join(app.getPath("userData"), "rudex_resume_chat.json");
      if (!fs.existsSync(resumePath)) return { ok: false, conversationId: "", route: "" };
      const raw = fs.readFileSync(resumePath, "utf8");
      try { fs.unlinkSync(resumePath); } catch {}
      const parsed = JSON.parse(raw);
      const id = parsed && typeof parsed.conversationId === "string" ? parsed.conversationId.trim().toLowerCase() : "";
      const now = Date.now();
      const exp = Number(parsed && parsed.expiresAt);
      if (!UUID_EXACT_RE.test(id) || !Number.isFinite(exp) || exp <= now || exp - now > 5 * 60 * 1000) {
        return { ok: false, conversationId: "", route: "" };
      }
      let route = sanitizeStudioChatRoute(parsed && parsed.route, id);
      if (!route) {
        try {
          const st = loadStudioChatsStore();
          const saved = st && st.chats && st.chats[id] ? st.chats[id].lastRoute : "";
          route = sanitizeStudioChatRoute(saved, id);
        } catch {}
      }
      return { ok: true, conversationId: id, route };
    } catch {
      return { ok: false, conversationId: "", route: "" };
    }
  });
  handleTrustedStudioIpc("agy-studio:activate-chat", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const skipQuota = Boolean(p.skipQuota === true);
    const lwQuota = Boolean(p.lightweightQuota === true);
    const key = normalizeChatKey(p.chatKey);
    lastActiveChatKey = key;
    const titleStr = typeof p.title === "string" ? p.title.trim().slice(0, 80) : "";
    const store = loadStudioChatsStore();
    const prevLastActiveChatKey = normalizeChatKey(store.lastActiveChatKey);
    if (key === "__new__") {
      // Every New Chat starts with Persona OFF unless the caller explicitly passes an enabled draftPersona
      // armed for THIS unsent New Chat (never resurrect a stale pendingNewChatPersona from disk!).
      // Mirror pendingNewChatAgentProfile: preserve an active unclaimed draft ONLY on omitted draftPersona (focus-sync while already in __new__).
      const dp = p.clearDraftPersona === true
        ? null
        : (p.draftPersona && typeof p.draftPersona === "object" ? p.draftPersona : null);
      const canKeepFocusPendingPersona = p.clearDraftPersona !== true && p.draftPersona === undefined && prevLastActiveChatKey === "__new__";
      const existingPendingPersona = canKeepFocusPendingPersona &&
        store.pendingNewChatPersona &&
        store.pendingNewChatPersona.enabled &&
        !store.pendingNewChatPersona.claimedBy &&
        typeof store.pendingNewChatPersona.text === "string" &&
        store.pendingNewChatPersona.text.trim()
        ? store.pendingNewChatPersona
        : null;
      const dpEnabled = Boolean(dp && dp.personaEnabled && typeof dp.personaText === "string" && dp.personaText.trim());
      const effPersonaEnabled = dpEnabled || Boolean(existingPendingPersona);
      const effPersonaText = dpEnabled ? dp.personaText : (existingPendingPersona ? existingPendingPersona.text : "");
      const effPersonaPreset = dpEnabled
        ? (typeof dp.personaActivePreset === "string" && dp.personaActivePreset ? dp.personaActivePreset : "custom")
        : (existingPendingPersona && typeof existingPendingPersona.activePreset === "string" && existingPendingPersona.activePreset ? existingPendingPersona.activePreset : "custom");
      const effPersonaStrict = dpEnabled
        ? dp.personaStrict !== false
        : (existingPendingPersona ? existingPendingPersona.strict !== false : loadStudioSettings().personaStrictMode !== false);
      const dap = p.clearDraftAgentProfile === true
        ? null
        : (p.draftAgentProfile && typeof p.draftAgentProfile === "object" ? sanitizeAgentProfile(p.draftAgentProfile) : null);
      const canKeepFocusPendingAp = p.clearDraftAgentProfile !== true && p.draftAgentProfile === undefined && store.lastActiveChatKey === "__new__";
      const existingPendingAp = canKeepFocusPendingAp && store.pendingNewChatAgentProfile && !store.pendingNewChatAgentProfile.claimedBy && store.pendingNewChatAgentProfile.profile
        ? sanitizeAgentProfile(store.pendingNewChatAgentProfile.profile)
        : null;
      const effNewAp = dap && dap.enabled ? dap : existingPendingAp;
      const rec = sanitizeChatRecord({
        personaEnabled: effPersonaEnabled,
        personaActivePreset: effPersonaPreset,
        personaText: effPersonaText,
        personaStrict: effPersonaStrict,
        agentProfile: effNewAp,
      });
      const prevPendingPersona = store.pendingNewChatPersona || null;
      const nextPendingPersona = rec.personaEnabled && rec.personaText.trim()
        ? {
            enabled: true,
            text: rec.personaText.trim(),
            activePreset: rec.personaActivePreset || "custom",
            strict: rec.personaStrict !== false,
            updatedAt: prevPendingPersona && prevPendingPersona.enabled && prevPendingPersona.text === rec.personaText.trim() && prevPendingPersona.activePreset === (rec.personaActivePreset || "custom") && (prevPendingPersona.strict !== false) === (rec.personaStrict !== false) && !prevPendingPersona.claimedBy
              ? (prevPendingPersona.updatedAt || Date.now())
              : Date.now(),
            claimedBy: "",
          }
        : null;
      const personaChanged = Boolean(prevPendingPersona) !== Boolean(nextPendingPersona) || (
        Boolean(prevPendingPersona && nextPendingPersona) && (
          prevPendingPersona.text !== nextPendingPersona.text ||
          prevPendingPersona.activePreset !== nextPendingPersona.activePreset ||
          (prevPendingPersona.strict !== false) !== (nextPendingPersona.strict !== false) ||
          String(prevPendingPersona.claimedBy || "") !== ""
        )
      );
      const prevPendingAp = store.pendingNewChatAgentProfile || null;
      const nextPendingAp = effNewAp && effNewAp.enabled
        ? {
            profile: effNewAp,
            updatedAt: prevPendingAp && !prevPendingAp.claimedBy && JSON.stringify(prevPendingAp.profile || null) === JSON.stringify(effNewAp)
              ? (prevPendingAp.updatedAt || Date.now())
              : Date.now(),
            claimedBy: "",
          }
        : null;
      const apChanged = Boolean(prevPendingAp) !== Boolean(nextPendingAp) || (
        Boolean(prevPendingAp && nextPendingAp) && (
          String(prevPendingAp.claimedBy || "") !== "" ||
          JSON.stringify(prevPendingAp.profile || null) !== JSON.stringify(nextPendingAp.profile || null)
        )
      );
      const nextActiveOwner = rec.personaEnabled && rec.personaText.trim() ? "__new__" : "";
      const newChanged = personaChanged || apChanged || store.activeAgentsMdChatKey !== nextActiveOwner || prevLastActiveChatKey !== "__new__";
      if (newChanged) {
        store.pendingNewChatPersona = nextPendingPersona;
        store.pendingNewChatAgentProfile = nextPendingAp;
        store.activeAgentsMdChatKey = nextActiveOwner;
        store.lastActiveChatKey = "__new__";
        saveStudioChatsStore(store);
        syncAgentProfileFlags(loadStudioSettings(), store.chats, store);
      } else if (effNewAp && effNewAp.enabled) {
        syncAgentProfileFlags(loadStudioSettings(), store.chats, store);
      }
      const syncRes = syncPersonaRuleFile(Boolean(rec.personaEnabled), rec.personaText || "", rec.personaStrict !== false);
      return {
        ok: true,
        chatKey: "__new__",
        chat: rec,
        personaFileExists: syncRes.exists,
        personaFilePath: syncRes.rulePath,
        quotaSummary: skipQuota ? undefined : buildQuotaSummary("__new__", false, lwQuota ? { lightweight: true } : undefined),
      };
    }
    const chats = store.chats;
    let changed = false;
    const migrateKey = normalizeChatKey(p.migrateFromKey);
    const isRealUuid = UUID_EXACT_RE.test(key);
    const isTempMigration = migrateKey !== "__new__" && migrateKey !== key && migrateKey.startsWith("chat-");
    const fb = p.fallbackPersona && typeof p.fallbackPersona === "object" ? p.fallbackPersona : null;
    if (isTempMigration) {
      try { migrateComposerDraftKey(migrateKey, key); } catch {}
    }
    if (p.promoteFromNew && typeof p.promoteFromNew === "object" && p.preserveNewDraft !== true) {
      // Clear consumed "__new__" draft synchronously on promotion so switching/cancelling cannot resurrect the just-sent prompt
      try { clearComposerDraft({ chatKey: "__new__" }); } catch {}
    }
    const canFillPersonaOnStub = (recObj) => Boolean(
      recObj &&
      !recObj.personaEnabled &&
      recObj.personaExplicitOff !== true &&
      !(typeof recObj.personaText === "string" && recObj.personaText.trim())
    );
    if (isTempMigration && chats[migrateKey]) {
      if (!chats[key]) {
        chats[key] = sanitizeChatRecord(Object.assign({}, chats[migrateKey], {
          title: titleStr || chats[migrateKey].title || "",
          updatedAt: Date.now(),
        }));
      } else {
        const srcTemp = sanitizeChatRecord(chats[migrateKey]);
        const patchObj = {
          title: titleStr || chats[key].title || srcTemp.title || "",
          updatedAt: Date.now(),
        };
        if (canFillPersonaOnStub(chats[key]) && srcTemp.personaEnabled && srcTemp.personaText.trim()) {
          patchObj.personaEnabled = true;
          patchObj.personaExplicitOff = false;
          patchObj.personaActivePreset = srcTemp.personaActivePreset || "custom";
          patchObj.personaText = srcTemp.personaText;
          patchObj.personaStrict = srcTemp.personaStrict !== false;
        }
        if (!chats[key].agentProfile && srcTemp.agentProfile) {
          patchObj.agentProfile = srcTemp.agentProfile;
        }
        chats[key] = sanitizeChatRecord(Object.assign({}, chats[key], patchObj));
      }
      delete chats[migrateKey];
      if (store.pendingNewChatPersona) {
        if (isRealUuid) {
          store.pendingNewChatPersona = null;
        } else if (!store.pendingNewChatPersona.claimedBy || store.pendingNewChatPersona.claimedBy === migrateKey) {
          store.pendingNewChatPersona = Object.assign({}, store.pendingNewChatPersona, { claimedBy: key });
        }
      }
      if (store.pendingNewChatAgentProfile) {
        const curApClaim = store.pendingNewChatAgentProfile.claimedBy;
        if (!curApClaim || curApClaim === migrateKey || curApClaim === key) {
          if (!chats[key].agentProfile && store.pendingNewChatAgentProfile.profile) {
            chats[key] = sanitizeChatRecord(Object.assign({}, chats[key], {
              agentProfile: store.pendingNewChatAgentProfile.profile,
            }));
          }
          store.pendingNewChatAgentProfile = Object.assign({}, store.pendingNewChatAgentProfile, {
            claimedBy: key,
            updatedAt: Date.now(),
          });
        }
      }
      changed = true;
    } else if (!chats[key] && p.promoteFromNew && typeof p.promoteFromNew === "object") {
      const promo = p.promoteFromNew;
      const pendingAp = store.pendingNewChatAgentProfile && store.pendingNewChatAgentProfile.profile && (!store.pendingNewChatAgentProfile.claimedBy || store.pendingNewChatAgentProfile.claimedBy === key)
        ? store.pendingNewChatAgentProfile.profile
        : null;
      chats[key] = sanitizeChatRecord(Object.assign({}, promo, {
        title: titleStr || (typeof promo.title === "string" ? promo.title : ""),
        agentProfile: promo.agentProfile || pendingAp || null,
        updatedAt: Date.now(),
      }));
      if (store.pendingNewChatPersona) {
        if (!isRealUuid && promo.personaEnabled && typeof promo.personaText === "string" && promo.personaText.trim()) {
          // Keep pendingNewChatPersona claimable by real UUID ONLY while key is still a temporary "chat-*" UI key
          store.pendingNewChatPersona = Object.assign({}, store.pendingNewChatPersona, {
            claimedBy: key,
            updatedAt: Date.now(),
          });
        } else {
          store.pendingNewChatPersona = null;
        }
      }
      if (store.pendingNewChatAgentProfile) {
        if (isRealUuid) {
          store.pendingNewChatAgentProfile = null;
        } else {
          store.pendingNewChatAgentProfile = Object.assign({}, store.pendingNewChatAgentProfile, { claimedBy: key });
        }
      }
      changed = true;
    } else if (chats[key] && p.promoteFromNew && typeof p.promoteFromNew === "object") {
      const promo = p.promoteFromNew;
      const patchObj = {};
      if (promo.agentProfile && !chats[key].agentProfile) {
        patchObj.agentProfile = promo.agentProfile;
      }
      if (canFillPersonaOnStub(chats[key]) && promo.personaEnabled && typeof promo.personaText === "string" && promo.personaText.trim()) {
        patchObj.personaEnabled = true;
        patchObj.personaExplicitOff = false;
        patchObj.personaActivePreset = typeof promo.personaActivePreset === "string" && promo.personaActivePreset ? promo.personaActivePreset : "custom";
        patchObj.personaText = promo.personaText;
        patchObj.personaStrict = promo.personaStrict !== false;
      }
      if (titleStr && !chats[key].title) {
        patchObj.title = titleStr;
      }
      if (Object.keys(patchObj).length > 0) {
        patchObj.updatedAt = Date.now();
        chats[key] = sanitizeChatRecord(Object.assign({}, chats[key], patchObj));
        changed = true;
      }
    } else if (isTempMigration && fb && fb.personaEnabled && typeof fb.personaText === "string" && fb.personaText.trim() && (!chats[key] || canFillPersonaOnStub(chats[key]))) {
      const baseRec = chats[key] ? sanitizeChatRecord(chats[key]) : {};
      chats[key] = sanitizeChatRecord(Object.assign({}, baseRec, {
        title: titleStr || baseRec.title || "",
        updatedAt: Date.now(),
        personaEnabled: true,
        personaExplicitOff: false,
        personaActivePreset: typeof fb.personaActivePreset === "string" ? fb.personaActivePreset : "custom",
        personaText: fb.personaText,
        personaStrict: fb.personaStrict !== false,
        agentProfile: baseRec.agentProfile || ((store.pendingNewChatAgentProfile && store.pendingNewChatAgentProfile.profile && (!store.pendingNewChatAgentProfile.claimedBy || store.pendingNewChatAgentProfile.claimedBy === migrateKey || store.pendingNewChatAgentProfile.claimedBy === key))
          ? store.pendingNewChatAgentProfile.profile
          : null),
      }));
      if (store.pendingNewChatAgentProfile && (!store.pendingNewChatAgentProfile.claimedBy || store.pendingNewChatAgentProfile.claimedBy === migrateKey)) {
        store.pendingNewChatAgentProfile = Object.assign({}, store.pendingNewChatAgentProfile, {
          claimedBy: key,
          updatedAt: Date.now(),
        });
      }
      changed = true;
    } else if (chats[key] && titleStr && !chats[key].title) {
      chats[key].title = titleStr;
      changed = true;
    }
    if (isRealUuid && chats[key]) {
      const routeStr = sanitizeStudioChatRoute(p.route, key);
      if (routeStr && chats[key].lastRoute !== routeStr) {
        chats[key].lastRoute = routeStr;
        changed = true;
      }
    }
    // Once bound to any real UUID (or switching away to an existing chat), never leave pendingNewChatPersona/AgentProfile behind to leak into the next New Chat.
    // Exception: transitioning directly from __new__ to a brand-new unrecorded UUID without promoteFromNew (e.g. renderer's isPromotion window lapsed before UUID resolved):
    // keep claimedBy="" with provisionalTarget=key for 30s so rudex-hook.js claims ONLY on true Turn 1 (stepNum <= 1, convId === lastActiveChatKey === key)
    // and NEVER injects into an unrecorded old sidebar chat (stepNum > 1)!
    if (store.pendingNewChatPersona) {
      const nowPendingMs = Date.now();
      const pendingAgeMs = Math.max(0, nowPendingMs - (Number(store.pendingNewChatPersona.updatedAt) || 0));
      const pendingClaimNorm = store.pendingNewChatPersona.claimedBy ? normalizeChatKey(store.pendingNewChatPersona.claimedBy) : "";
      const provTargetNorm = store.pendingNewChatPersona.provisionalTarget ? normalizeChatKey(store.pendingNewChatPersona.provisionalTarget) : "";
      const provAgeMs = store.pendingNewChatPersona.provisionalAt ? Math.max(0, nowPendingMs - Number(store.pendingNewChatPersona.provisionalAt)) : Infinity;
      const hasPendingText = Boolean(store.pendingNewChatPersona.enabled && typeof store.pendingNewChatPersona.text === "string" && store.pendingNewChatPersona.text.trim());
      if (isRealUuid && !chats[key] && !p.promoteFromNew && !isTempMigration && hasPendingText && !pendingClaimNorm && !provTargetNorm && prevLastActiveChatKey === "__new__" && pendingAgeMs < 10 * 60 * 1000) {
        store.pendingNewChatPersona = Object.assign({}, store.pendingNewChatPersona, {
          claimedBy: "",
          provisionalTarget: key,
          provisionalAt: nowPendingMs,
        });
        changed = true;
      } else if (isRealUuid && !chats[key] && !p.promoteFromNew && hasPendingText && !pendingClaimNorm && provTargetNorm === key && provAgeMs < 30 * 1000) {
        // Keep brief unclaimed Turn-1 handoff alive across focus ping until SessionStart/PreInvocation binds chats[key]
      } else if (isRealUuid || (!p.promoteFromNew && pendingClaimNorm !== key)) {
        store.pendingNewChatPersona = null;
        changed = true;
      }
    }
    if (store.pendingNewChatAgentProfile) {
      if (isRealUuid || (!p.promoteFromNew && store.pendingNewChatAgentProfile.claimedBy !== key)) {
        store.pendingNewChatAgentProfile = null;
        changed = true;
      }
    }
    if (isRealUuid && (p.promoteFromNew || isTempMigration) && chats[key] && chats[key].personaEnabled && chats[key].personaText.trim()) {
      const nextInFlight = consumeMatchingInFlightPersona(store.inFlightNewChatPersonas, {
        tempKey: isTempMigration ? migrateKey : "",
        text: chats[key].personaText,
      });
      if (nextInFlight.length !== (Array.isArray(store.inFlightNewChatPersonas) ? store.inFlightNewChatPersonas.length : 0)) {
        store.inFlightNewChatPersonas = nextInFlight;
        changed = true;
      }
    }
    if (isRealUuid && (p.promoteFromNew || (migrateKey && migrateKey !== "__new__"))) {
      promotePendingLiveEditsChatKey([p.promoteFromNew ? "__new__" : "", migrateKey], key);
    }
    const rec = chats[key] ? sanitizeChatRecord(chats[key]) : defaultChatRecord(titleStr);
    const nextOwner = rec.personaEnabled && rec.personaText.trim() ? key : "";
    if (store.activeAgentsMdChatKey !== nextOwner) {
      store.activeAgentsMdChatKey = nextOwner;
      changed = true;
    }
    if (store.lastActiveChatKey !== key) {
      store.lastActiveChatKey = key;
      changed = true;
    }
    if (changed) {
      saveStudioChatsStore(store);
    }
    if (changed || (rec && rec.agentProfile && rec.agentProfile.enabled)) {
      syncAgentProfileFlags(loadStudioSettings(), store.chats, store);
    }
    const syncRes = syncPersonaRuleFile(Boolean(rec.personaEnabled), rec.personaText || "", rec.personaStrict !== false);
    return {
      ok: true,
      chatKey: key,
      chat: rec,
      personaFileExists: syncRes.exists,
      personaFilePath: syncRes.rulePath,
      quotaSummary: skipQuota ? undefined : buildQuotaSummary(key, false, lwQuota ? { lightweight: true } : undefined),
    };
  });
  handleTrustedStudioIpc("agy-studio:save-persona", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey);
    lastActiveChatKey = key;
    const titleStr = typeof p.title === "string" ? p.title.trim().slice(0, 80) : "";
    const enabled = Boolean(p.personaEnabled);
    let text = typeof p.personaText === "string" ? p.personaText : "";
    const presetId = typeof p.personaActivePreset === "string" && p.personaActivePreset ? p.personaActivePreset : "custom";
    const curGlobal = loadStudioSettings();
    const strictMode = typeof p.strict === "boolean" ? p.strict : curGlobal.personaStrictMode !== false;
    if (enabled && !text.trim() && presetId !== "custom") {
      const presetPool = Array.isArray(p.customPresets) && p.customPresets.length > 0
        ? p.customPresets
        : (Array.isArray(curGlobal.customPresets) ? curGlobal.customPresets : []);
      const matchedPreset = presetPool.find((cp) => cp && cp.id === presetId && typeof cp.body === "string" && cp.body.trim());
      if (matchedPreset) {
        text = matchedPreset.body.trim();
      }
    }
    const settingsPatch = {};
    if (Array.isArray(p.customPresets)) {
      settingsPatch.customPresets = p.customPresets;
    }
    if (curGlobal.personaEnabled || (curGlobal.personaText && curGlobal.personaText.trim())) {
      settingsPatch.personaEnabled = false;
      settingsPatch.personaText = "";
    }
    const syncRes = syncPersonaRuleFile(enabled, text, strictMode);
    if (!syncRes.ok) {
      return { ok: false, error: syncRes.error || "SAVE_FAILED", byteLength: syncRes.byteLength, exists: syncRes.exists, rulePath: syncRes.rulePath, state: getStudioState(key) };
    }
    if (Object.keys(settingsPatch).length > 0 && !saveStudioSettings(settingsPatch)) {
      return { ok: false, error: "SETTINGS_WRITE_FAILED" };
    }
    const activeEnabled = enabled && syncRes.exists;
    // Bypass mtime cache so concurrent writes from rudex-hook.js are never clobbered
    studioChatsMtimeMs = -1;
    studioChatsCtimeMs = -1;
    studioChatsSize = -1;
    const store = loadStudioChatsStore();
    let chatRec = null;
    if (key !== "__new__") {
      const prev = store.chats[key] ? sanitizeChatRecord(store.chats[key]) : defaultChatRecord(titleStr);
      store.chats[key] = sanitizeChatRecord(Object.assign({}, prev, {
        title: titleStr || prev.title || "",
        updatedAt: Date.now(),
        personaEnabled: activeEnabled,
        personaExplicitOff: !enabled,
        personaActivePreset: presetId,
        personaText: text,
        personaStrict: strictMode,
      }));
      if (UUID_EXACT_RE.test(key) || !activeEnabled) {
        store.pendingNewChatPersona = null;
      } else if (key.startsWith("chat-") && activeEnabled && text.trim()) {
        store.pendingNewChatPersona = {
          enabled: true,
          text: text.trim(),
          activePreset: presetId,
          strict: strictMode,
          updatedAt: Date.now(),
          claimedBy: key,
        };
      }
      if (p.markSubmitted === true && activeEnabled && text.trim() && key.startsWith("chat-")) {
        const promptNorm = normalizePersonaPromptKey(p.promptText);
        const existing = sanitizeInFlightNewChatPersonas(store.inFlightNewChatPersonas)
          .filter((e) => !(e.tempKey === key && e.promptNorm === promptNorm));
        existing.unshift({
          enabled: true,
          text: text.trim(),
          activePreset: presetId,
          strict: strictMode,
          promptNorm,
          tempKey: key,
          submittedAt: Date.now(),
        });
        store.inFlightNewChatPersonas = existing.slice(0, 4);
      }
      chatRec = store.chats[key];
    } else {
      store.pendingNewChatPersona = activeEnabled && text.trim()
        ? {
            enabled: true,
            text: text.trim(),
            activePreset: presetId,
            strict: strictMode,
            updatedAt: Date.now(),
            claimedBy: "",
          }
        : null;
      if (p.markSubmitted === true && activeEnabled && text.trim()) {
        const promptNorm = normalizePersonaPromptKey(p.promptText);
        const nowSub = Date.now();
        const existing = sanitizeInFlightNewChatPersonas(store.inFlightNewChatPersonas, nowSub)
          .filter((e) => !(e.promptNorm === promptNorm && e.text === text.trim() && nowSub - e.submittedAt < 5000));
        existing.unshift({
          enabled: true,
          text: text.trim(),
          activePreset: presetId,
          strict: strictMode,
          promptNorm,
          tempKey: "",
          submittedAt: nowSub,
        });
        store.inFlightNewChatPersonas = existing.slice(0, 4);
      }
      chatRec = sanitizeChatRecord({
        personaEnabled: activeEnabled,
        personaExplicitOff: !activeEnabled,
        personaActivePreset: presetId,
        personaText: text,
        personaStrict: strictMode,
      });
    }
    store.activeAgentsMdChatKey = activeEnabled && text.trim() ? key : "";
    store.lastActiveChatKey = key;
    if (!saveStudioChatsStore(store)) return { ok: false, error: "CHAT_WRITE_FAILED" };
    const state = getStudioState(key);
    broadcastStudioSettings(state);
    return { ok: true, exists: syncRes.exists, byteLength: syncRes.byteLength, rulePath: syncRes.rulePath, chatKey: key, chat: chatRec, state };
  });
  handleTrustedStudioIpc("agy-studio:save-chat-telemetry", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey);
    if (key === "__new__") return { ok: true, skipped: true };
    const titleStr = typeof p.title === "string" ? p.title.trim().slice(0, 80) : "";
    const chats = loadStudioChats();
    const prev = chats[key] ? sanitizeChatRecord(chats[key]) : defaultChatRecord(titleStr);
    chats[key] = sanitizeChatRecord(Object.assign({}, prev, {
      title: titleStr || prev.title || "",
      updatedAt: Date.now(),
      telemetry: sanitizeChatTelemetry(p.telemetry),
    }));
    saveStudioChats(chats);
    return { ok: true, chatKey: key, chat: chats[key] };
  });
  handleTrustedStudioIpc("agy-studio:reset-chat-telemetry", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey);
    if (key !== "__new__") {
      const chats = loadStudioChats();
      if (chats[key]) {
        chats[key] = sanitizeChatRecord(Object.assign({}, chats[key], {
          updatedAt: Date.now(),
          telemetry: defaultChatTelemetry(),
        }));
        saveStudioChats(chats);
      }
    }
    return { ok: true, chatKey: key };
  });
  handleTrustedStudioIpc("agy-studio:get-turn-metrics", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const res = readLatestTurnMetrics(p.chatKey);
    if (res && res.ok) {
      try {
        broadcastQuotaSummary(buildQuotaSummary(p.chatKey || lastActiveChatKey, true));
      } catch {}
    }
    return res;
  });
  handleTrustedStudioIpc("agy-studio:pick-media", async (_event, payload) => {
    try {
      const p = payload && typeof payload === "object" ? payload : {};
      const kind = p.kind === "video" ? "video" : "image";
      const allowedExts = kind === "video" ? [".mp4", ".webm"] : [".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"];
      const maxBytes = kind === "video" ? 250 * 1024 * 1024 : 35 * 1024 * 1024;
      if (!dialog || typeof dialog.showOpenDialog !== "function") {
        return { ok: false, error: "DIALOG_UNAVAILABLE" };
      }
      const parentWin = getFocusedOrFirstWindow();
      const res = await dialog.showOpenDialog(parentWin, {
        title: kind === "video" ? tr("Выберите видео-обои (MP4 / WebM)", "Select video wallpaper (MP4 / WebM)") : tr("Выберите изображение для обоев", "Select wallpaper image"),
        properties: ["openFile"],
        filters: [
          kind === "video"
            ? { name: "Video (MP4, WebM)", extensions: ["mp4", "webm"] }
            : { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif", "avif"] },
        ],
      });
      if (!res || res.canceled || !Array.isArray(res.filePaths) || !res.filePaths[0]) {
        return { ok: false, canceled: true };
      }
      const srcPath = res.filePaths[0];
      const ext = path.extname(srcPath).toLowerCase();
      if (allowedExts.indexOf(ext) === -1) {
        return { ok: false, error: "UNSUPPORTED_FORMAT" };
      }
      let st;
      try {
        st = await fs.promises.stat(srcPath);
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : "STAT_FAILED" };
      }
      if (!st.isFile() || st.size <= 0 || st.size > maxBytes) {
        return { ok: false, error: "FILE_TOO_LARGE" };
      }
      const mediaDir = getStudioMediaDir();
      await fs.promises.mkdir(mediaDir, { recursive: true });
      const rawStem = path.basename(srcPath, ext).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^_+|_+$/g, "").slice(0, 36) || "media";
      const destName = kind + "-" + Date.now() + "-" + rawStem + ext;
      const destPath = path.join(mediaDir, destName);
      await fs.promises.copyFile(srcPath, destPath);
      return {
        ok: true,
        kind,
        fileName: destName,
        mediaUrl: "agy-media://local/" + encodeURIComponent(destName),
        mime: STUDIO_MEDIA_MIMES[ext] || "application/octet-stream",
        sizeBytes: st.size,
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "PICK_MEDIA_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:list-media", () => {
    const mediaDir = getStudioMediaDir();
    if (!fs.existsSync(mediaDir)) return { ok: true, items: [] };
    const items = [];
    try {
      for (const ent of fs.readdirSync(mediaDir, { withFileTypes: true })) {
        if (!ent.isFile() || !SAFE_MEDIA_FILE_RE.test(ent.name)) continue;
        const ext = path.extname(ent.name).toLowerCase();
        const mime = STUDIO_MEDIA_MIMES[ext];
        if (!mime) continue;
        const st = fs.statSync(path.join(mediaDir, ent.name));
        items.push({
          fileName: ent.name,
          ext,
          mediaUrl: "agy-media://local/" + encodeURIComponent(ent.name),
          mime,
          kind: mime.startsWith("video/") ? "video" : "image",
          sizeBytes: st.size,
          mtimeMs: Number.isFinite(st.mtimeMs) ? st.mtimeMs : 0,
        });
      }
      items.sort((a, b) => (b.mtimeMs - a.mtimeMs) || b.fileName.localeCompare(a.fileName));
    } catch {}
    return { ok: true, items };
  });
  handleTrustedStudioIpc("agy-studio:read-media", async (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const targetUrl = typeof p.mediaUrl === "string" && p.mediaUrl.trim()
      ? p.mediaUrl.trim()
      : (typeof p.fileName === "string" && p.fileName.trim() ? "agy-media://local/" + encodeURIComponent(p.fileName.trim()) : "");
    const resolved = resolveSafeMediaFile(targetUrl);
    if (!resolved) {
      return { ok: false, error: "MEDIA_NOT_FOUND" };
    }
    if (resolved.size > 64 * 1024 * 1024) {
      return { ok: false, fallbackToScheme: true, size: resolved.size };
    }
    try {
      const lst = await fs.promises.lstat(resolved.fullPath);
      if (lst.isSymbolicLink() || !lst.isFile()) {
        return { ok: false, error: "MEDIA_NOT_FOUND" };
      }
      const buf = await fs.promises.readFile(resolved.fullPath);
      return {
        ok: true,
        fileName: resolved.fileName,
        mime: resolved.mime,
        size: resolved.size,
        bytes: new Uint8Array(buf),
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "READ_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:delete-media", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const name = typeof p.fileName === "string" ? path.basename(p.fileName.trim()) : "";
    if (!name || !SAFE_MEDIA_FILE_RE.test(name)) {
      return { ok: false, error: "INVALID_FILENAME" };
    }
    const s = loadStudioSettings();
    const activeMediaFile = s && s.appearance && s.appearance.wallpaper ? s.appearance.wallpaper.mediaFile : "";
    if (activeMediaFile && activeMediaFile === name) {
      return { ok: true, keptForActive: true };
    }
    const profs = Array.isArray(s.appearanceProfiles) ? s.appearanceProfiles : [];
    const sPresets = Array.isArray(s.settingsPresets) ? s.settingsPresets : [];
    const usedInProfile =
      profs.some((pr) => pr && pr.appearance && pr.appearance.wallpaper && pr.appearance.wallpaper.mediaFile === name) ||
      sPresets.some((pr) => pr && pr.snapshot && pr.snapshot.appearance && pr.snapshot.appearance.wallpaper && pr.snapshot.appearance.wallpaper.mediaFile === name);
    if (usedInProfile) {
      return { ok: true, keptForProfile: true };
    }
    const mediaDir = path.resolve(getStudioMediaDir());
    const target = path.resolve(mediaDir, name);
    if (!target.startsWith(mediaDir + path.sep)) {
      return { ok: false, error: "INVALID_PATH" };
    }
    try {
      if (fs.existsSync(target)) fs.unlinkSync(target);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "DELETE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:export-chat-zip", async (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const sidebarExport = p.source === "sidebar";
    const chats = loadStudioChats();
    const resolved = sidebarExport ? resolveSidebarExportKey(p, chats) : { key: normalizeChatKey(p.chatKey) };
    if (resolved.error) return { ok: false, error: resolved.error };
    const key = resolved.key;
    // A title match cannot establish ownership of the current window's DOM.
    const allowDom = !sidebarExport || (UUID_EXACT_RE.test(p.chatKey) && key === normalizeChatKey(p.activeChatKey));
    const rec = key !== "__new__" && chats[key] ? sanitizeChatRecord(chats[key]) : defaultChatRecord(p.title || "");
    const titleStr = typeof p.title === "string" && p.title.trim() ? p.title.trim().slice(0, 80) : rec.title;
    const downloadsDir = app.getPath("downloads") || path.join(os.homedir(), "Downloads");
    const defaultName = makeSafeExportFilename(titleStr, key);
    let outPath = path.join(downloadsDir, defaultName);

    if (p.choosePath && (!dialog || typeof dialog.showSaveDialog !== "function")) {
      return { ok: false, error: "DIALOG_UNAVAILABLE" };
    }
    if (p.choosePath && dialog && typeof dialog.showSaveDialog === "function") {
      const parentWin = getFocusedOrFirstWindow();
      const saveRes = await dialog.showSaveDialog(parentWin, {
        title: tr("Сохранить контекст чата (ZIP)", "Export chat context (ZIP)"),
        defaultPath: outPath,
        filters: [{ name: "ZIP Archive", extensions: ["zip"] }],
      });
      if (!saveRes || saveRes.canceled || !saveRes.filePath) {
        return { ok: false, canceled: true };
      }
      outPath = saveRes.filePath.toLowerCase().endsWith(".zip") ? saveRes.filePath : saveRes.filePath + ".zip";
    }

    try {
      const zipBuilder = loadZipBuilderModule();
      const meta = getPatchMeta();
      const brainBaseDir = path.join(os.homedir(), ".gemini", "antigravity", "brain");
      const res = await zipBuilder.buildChatExportArchive({
        chatKey: key === "__new__" ? "" : key,
        title: titleStr,
        modelName: allowDom && typeof p.modelName === "string" ? p.modelName : "",
        brainBaseDir,
        requireMessages: sidebarExport,
        chatRecord: rec,
        quotaSummary: buildQuotaSummary(key),
        domMessages: allowDom && Array.isArray(p.domMessages) ? p.domMessages : [],
        includeAttachments: p.includeAttachments !== false,
        includeArtifacts: p.includeArtifacts !== false,
        includePersona: p.includePersona !== false,
        includeThinking: Boolean(p.includeThinking),
        includeFullLog: Boolean(p.includeFullLog),
        locale: getLocale(),
        pluginVersion: (meta && (meta.version || meta.pluginVersion)) || "6.8.0",
        outPath,
      });
      return res;
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "EXPORT_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:reveal-file", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const fp = typeof p.filePath === "string" ? p.filePath.trim() : "";
    if (!fp || isUncNetworkPath(fp) || !fp.toLowerCase().endsWith(".zip")) {
      return { ok: false, error: "FILE_NOT_FOUND" };
    }
    try {
      const absFp = path.resolve(fp);
      const lst = fs.lstatSync(absFp);
      if (lst.isSymbolicLink() || !lst.isFile()) {
        return { ok: false, error: "FILE_NOT_FOUND" };
      }
      const realFp = resolveAllowedUserPath(absFp);
      if (!realFp) {
        return { ok: false, error: "PATH_NOT_ALLOWED" };
      }
      if (shell && typeof shell.showItemInFolder === "function") {
        shell.showItemInFolder(realFp);
        return { ok: true };
      }
      return { ok: false, error: "SHELL_UNAVAILABLE" };
    } catch (err) {
      if (err && err.code === "ENOENT") return { ok: false, error: "FILE_NOT_FOUND" };
      return { ok: false, error: err && err.message ? err.message : "REVEAL_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:record-quota-turn", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey);
    lastActiveChatKey = key;
    if (key === "__new__") {
      return { ok: true, skipped: true, summary: buildQuotaSummary("__new__") };
    }
    const modelName = typeof p.modelName === "string" ? p.modelName.trim().slice(0, 96) : "";
    const titleStr = typeof p.title === "string" ? p.title.trim().slice(0, 80) : "";
    const outputTok = toNonNegInt(p.outputTokens);
    const contextTok = toNonNegInt(p.contextTokens);
    const famId = classifyModelFamily(modelName);
    const weight = getModelQuotaWeight(modelName);
    const wt = Math.max(100, Math.round((Math.max(20, outputTok) + 1500 + contextTok * 0.03) * weight));
    const now = Date.now();

    const store = loadQuotaStore();
    const famState = store.families[famId];
    const inc5h = wt / Math.max(25000, famState.tokensPer1Pct5h);
    const incWeek = wt / Math.max(100000, famState.tokensPer1PctWeekly);

    const chats = loadStudioChats();
    const prev = chats[key] ? sanitizeChatRecord(chats[key]) : defaultChatRecord(titleStr);
    const fq = Object.assign({}, prev.quota[famId]);
    fq.turns = (fq.turns || 0) + 1;
    fq.weightedTokens = (fq.weightedTokens || 0) + wt;
    fq.estFiveHourPct = toQuotaPct((fq.estFiveHourPct || 0) + inc5h);
    fq.estWeeklyPct = toQuotaPct((fq.estWeeklyPct || 0) + incWeek);
    if (modelName) fq.lastModel = modelName;
    fq.lastTurnAt = now;
    const recent = Array.isArray(fq.recentTurns)
      ? fq.recentTurns.filter((r) => r && now - r.ts <= FIVE_HOUR_MS)
      : [];
    recent.push({ ts: now, wt, est5h: toQuotaPct(inc5h) });
    fq.recentTurns = recent.slice(-40);

    prev.quota[famId] = fq;
    chats[key] = sanitizeChatRecord(Object.assign({}, prev, {
      title: titleStr || prev.title || "",
      updatedAt: now,
    }));
    saveStudioChats(chats);

    famState.pending5hByChat[key] = (famState.pending5hByChat[key] || 0) + wt;
    famState.pendingWeeklyByChat[key] = (famState.pendingWeeklyByChat[key] || 0) + wt;
    saveQuotaStore(store);

    const nextSummary = buildQuotaSummary(key, true);
    broadcastQuotaSummary(nextSummary);
    return { ok: true, chatKey: key, chatQuota: chats[key].quota, summary: nextSummary };
  });
  handleTrustedStudioIpc("agy-studio:account-changed", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const signedOut = Boolean(p.signedOut);
    const nextEmail = signedOut ? "" : normalizeAccountEmail(p.email || p.accountEmail);
    const store = loadQuotaStore();
    const prevEmail = store.accountEmail || "";
    const hadAnyQuota = Boolean(
      store.families.gemini.weeklyRem !== null ||
      store.families.gemini.fiveHourRem !== null ||
      store.families.claudeGpt.weeklyRem !== null ||
      store.families.claudeGpt.fiveHourRem !== null
    );
    const switched = signedOut
      ? Boolean(prevEmail || hadAnyQuota)
      : Boolean(nextEmail && prevEmail && nextEmail !== prevEmail);
    if (switched) {
      resetQuotaStoreForAccountChange(store, nextEmail);
      saveQuotaStore(store);
      try { syncWindowsOfflineQuotaTask(signedOut); } catch {}
      const nextSummary = buildQuotaSummary(lastActiveChatKey, true);
      broadcastQuotaSummary(nextSummary);
      return { ok: true, switched: true, accountEmail: store.accountEmail, summary: nextSummary };
    }
    if (nextEmail && !prevEmail) {
      store.accountEmail = nextEmail;
      saveQuotaStore(store);
      const nextSummary = buildQuotaSummary(lastActiveChatKey, true);
      broadcastQuotaSummary(nextSummary);
      return { ok: true, switched: false, accountEmail: store.accountEmail, summary: nextSummary };
    }
    return { ok: true, switched: false, accountEmail: store.accountEmail, summary: buildQuotaSummary(lastActiveChatKey, false, p.lightweightQuota === true ? { lightweight: true } : undefined) };
  });
  handleTrustedStudioIpc("agy-studio:sync-quota-snapshot", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const activeKey = normalizeChatKey(p.activeChatKey || lastActiveChatKey);
    const store = loadQuotaStore();
    const incomingEmail = normalizeAccountEmail(p.accountEmail);
    if (incomingEmail) {
      if (store.accountEmail && store.accountEmail !== incomingEmail) {
        resetQuotaStoreForAccountChange(store, incomingEmail);
      } else if (!store.accountEmail) {
        store.accountEmail = incomingEmail;
      }
    }
    const isAuthoritative = Boolean(p.isAuthoritative);
    const chats = loadStudioChats();
    let chatsDirty = false;
    const now = Date.now();
    const resetWmByFam = {
      gemini: Math.max(store.resetAt || 0, store.families.gemini.resetAt || 0),
      claudeGpt: Math.max(store.resetAt || 0, store.families.claudeGpt.resetAt || 0),
    };
    const minResetWm = Math.min(resetWmByFam.gemini, resetWmByFam.claudeGpt);

    // Measure same-scale local transcript.jsonl weighted units for both families (never DOM pending turns)
    const snapBounds = {};
    let minCutoffMs = now;
    const lwQuota = Boolean(p.lightweightQuota === true);
    let needDiskScan = false;
    let allFamiliesStableCalibrated = lwQuota;
    for (const famId of ["gemini", "claudeGpt"]) {
      const snapFam = p[famId];
      if (!snapFam || typeof snapFam !== "object") continue;
      needDiskScan = true;
      const famState = store.families[famId];
      if (allFamiliesStableCalibrated) {
        const next5hChk = toNullableRemPct(snapFam.fiveHourRem);
        const nextWkChk = toNullableRemPct(snapFam.weeklyRem);
        const same5 = next5hChk === null || famState.fiveHourRem === next5hChk;
        const sameW = nextWkChk === null || famState.weeklyRem === nextWkChk;
        if (!(famState.updatedAt > 0) || !same5 || !sameW) {
          allFamiliesStableCalibrated = false;
        }
      }
      const baseBounds = getFamilyCycleBounds(famState, now);
      let fiveHourStartMs = baseBounds.fiveHourStartMs;
      let weeklyStartMs = baseBounds.weeklyStartMs;
      if (typeof snapFam.fiveHourReset === "string" && snapFam.fiveHourReset.trim()) {
        const rem5Ms = parseResetDurationMs(snapFam.fiveHourReset.trim());
        fiveHourStartMs = rem5Ms > 0 && rem5Ms <= FIVE_HOUR_MS ? now - (FIVE_HOUR_MS - rem5Ms) : now - FIVE_HOUR_MS;
      }
      if (typeof snapFam.weeklyReset === "string" && snapFam.weeklyReset.trim()) {
        const remWkMs = parseResetDurationMs(snapFam.weeklyReset.trim());
        weeklyStartMs = remWkMs > 0 && remWkMs <= SEVEN_DAY_MS ? now - (SEVEN_DAY_MS - remWkMs) : now - SEVEN_DAY_MS;
      }
      snapBounds[famId] = { fiveHourStartMs, weeklyStartMs, prevUpdatedAt: famState.updatedAt || 0 };
      if (weeklyStartMs < minCutoffMs) minCutoffMs = weeklyStartMs;
      if (fiveHourStartMs < minCutoffMs) minCutoffMs = fiveHourStartMs;
    }

    const diskStats = {
      gemini: { in5h: 0, sincePrev5h: 0, inWk: 0, sincePrevWk: 0 },
      claudeGpt: { in5h: 0, sincePrev5h: 0, inWk: 0, sincePrevWk: 0 },
    };
    let scannedDiskByChat = null;
    if (needDiskScan && !allFamiliesStableCalibrated) {
      scannedDiskByChat = scanBrainTranscriptsQuota(minCutoffMs, minResetWm);
      for (const disk of scannedDiskByChat.values()) {
        const chatFallbackW = Math.max(0.4, getModelQuotaWeight(disk.lastModel || ""));
        for (let i = 0; i < disk.steps.length; i += 1) {
          const stp = disk.steps[i];
          const fam = stp.family === "claudeGpt" ? "claudeGpt" : "gemini";
          if (stp.ts < resetWmByFam[fam] || stp.ts > now) continue;
          const fb = snapBounds[fam];
          if (!fb) continue;
          const stpW = (typeof stp.weight === "number" && Number.isFinite(stp.weight) && stp.weight > 0) ? stp.weight : chatFallbackW;
          const u = Math.round(stp.units * stpW);
          if (stp.ts >= fb.weeklyStartMs) {
            diskStats[fam].inWk += u;
            if (fb.prevUpdatedAt > 0 && stp.ts > fb.prevUpdatedAt) diskStats[fam].sincePrevWk += u;
          }
          if (stp.ts >= fb.fiveHourStartMs) {
            diskStats[fam].in5h += u;
            if (fb.prevUpdatedAt > 0 && stp.ts > fb.prevUpdatedAt) diskStats[fam].sincePrev5h += u;
          }
        }
      }
    }

    let anyFamUpdated = false;
    for (const famId of ["gemini", "claudeGpt"]) {
      const snapFam = p[famId];
      if (!snapFam || typeof snapFam !== "object") continue;
      const famState = store.families[famId];
      const rawNext5h = toNullableRemPct(snapFam.fiveHourRem);
      const rawNextWeek = toNullableRemPct(snapFam.weeklyRem);
      const ds = diskStats[famId];
      const famAuthoritative = Boolean(isAuthoritative || snapFam.isAuthoritative);
      const isSingleBucketSnap = (rawNext5h === null) !== (rawNextWeek === null);
      const isNonAuthRpc = p.source === "official-rpc" && !famAuthoritative && (p.isAuthoritative === false || isSingleBucketSnap);

      const explicit5hResetAt = toNonNegInt(snapFam.fiveHourResetAtMs);
      const raw5hResetStr = typeof snapFam.fiveHourReset === "string" && snapFam.fiveHourReset.trim()
        ? snapFam.fiveHourReset.trim().slice(0, 80)
        : "";
      const parsed5Ms = raw5hResetStr ? parseResetDurationMs(raw5hResetStr) : 0;
      const incoming5hResetAt = explicit5hResetAt > now - 60000 ? explicit5hResetAt : (parsed5Ms > 0 ? now + parsed5Ms : 0);

      const explicitWkResetAt = toNonNegInt(snapFam.weeklyResetAtMs);
      const rawWkResetStr = typeof snapFam.weeklyReset === "string" && snapFam.weeklyReset.trim()
        ? snapFam.weeklyReset.trim().slice(0, 80)
        : "";
      const parsedWMs = rawWkResetStr ? parseResetDurationMs(rawWkResetStr) : 0;
      const incomingWkResetAt = explicitWkResetAt > now - 60000 ? explicitWkResetAt : (parsedWMs > 0 ? now + parsedWMs : 0);

      // Guard against stale GetUserStatus (FetchAvailableModelsResponse cache) overwriting a fresher
      // RetrieveUserQuotaSummary snapshot upward (e.g. 71% -> 72% while real quota is 69%) within the same cycle.
      const prev5hLive = formatWindowResetLive(famState.fiveHourReset, famState.fiveHourResetAtMs, famState.fiveHourUpdatedAt, famState.updatedAt, now, "en");
      const prev5hResetAtEff = prev5hLive.resetAtMs || famState.fiveHourResetAtMs || 0;
      const prev5hExpired = Boolean(prev5hLive.expired);
      const next5hNewCycle = incoming5hResetAt > 0 && prev5hResetAtEff > 0 && incoming5hResetAt > prev5hResetAtEff + 15 * 60 * 1000;
      const next5hFullRefill = !prev5hResetAtEff && now - famState.lastVerifiedAt >= FIVE_HOUR_MS &&
        rawNext5h !== null && rawNext5h >= 99 && famState.fiveHourRem !== null && famState.fiveHourRem <= 80;
      const rejectStale5h = Boolean(
        isNonAuthRpc &&
        rawNext5h !== null &&
        famState.fiveHourRem !== null &&
        rawNext5h > famState.fiveHourRem + 0.05 &&
        !prev5hExpired &&
        !next5hNewCycle &&
        !next5hFullRefill
      );

      const prevWkLive = formatWindowResetLive(famState.weeklyReset, famState.weeklyResetAtMs, famState.weeklyUpdatedAt, famState.updatedAt, now, "en");
      const prevWkResetAtEff = prevWkLive.resetAtMs || famState.weeklyResetAtMs || 0;
      const prevWkExpired = Boolean(prevWkLive.expired);
      const nextWkNewCycle = incomingWkResetAt > 0 && prevWkResetAtEff > 0 && incomingWkResetAt > prevWkResetAtEff + 60 * 60 * 1000;
      const nextWkFullRefill = !prevWkResetAtEff && now - famState.lastVerifiedAt >= SEVEN_DAY_MS &&
        rawNextWeek !== null && rawNextWeek >= 99 && famState.weeklyRem !== null && famState.weeklyRem <= 80;
      const rejectStaleWeek = Boolean(
        isNonAuthRpc &&
        rawNextWeek !== null &&
        famState.weeklyRem !== null &&
        rawNextWeek > famState.weeklyRem + 0.05 &&
        !prevWkExpired &&
        !nextWkNewCycle &&
        !nextWkFullRefill
      );

      const next5h = rejectStale5h ? null : rawNext5h;
      const nextWeek = rejectStaleWeek ? null : rawNextWeek;
      if (next5h === null && nextWeek === null) {
        continue;
      }
      anyFamUpdated = true;

      if (next5h !== null) {
        let deltaCal5 = false;
        if (famState.fiveHourRem !== null && next5h < famState.fiveHourRem) {
          const drop5h = Math.round((famState.fiveHourRem - next5h) * 100) / 100;
          applyQuotaDropForWindow(famId, drop5h, famState.pending5hByChat, chats, activeKey, false);
          if (drop5h >= 3 && ds.sincePrev5h >= 60000) {
            const obs5 = ds.sincePrev5h / drop5h;
            if (obs5 >= 65000) {
              famState.tokensPer1Pct5h = Math.round(clampNum(famState.tokensPer1Pct5h * 0.75 + obs5 * 0.25, 65000, 1500000, famState.tokensPer1Pct5h));
              famState.calibrated = true;
              deltaCal5 = true;
            }
          }
          famState.pending5hByChat = {};
          chatsDirty = true;
        } else if (famState.fiveHourRem !== null && next5h > famState.fiveHourRem + 1) {
          famState.pending5hByChat = {};
          for (const k of Object.keys(chats)) {
            if (chats[k] && chats[k].quota && chats[k].quota[famId] && chats[k].quota[famId].observedFiveHourPct > 0) {
              chats[k].quota[famId].observedFiveHourPct = 0;
              chatsDirty = true;
            }
          }
        } else {
          famState.pending5hByChat = {};
        }
        // Full-window calibration only adjusts upward (never downward below 85% of prior, because other devices/IDEs/subagents omit local transcripts!)
        if ((100 - next5h) >= 5 && ds.in5h >= 150000) {
          const win5 = ds.in5h / (100 - next5h);
          if (win5 >= Math.max(75000, famState.tokensPer1Pct5h * 0.85)) {
            const wOld = deltaCal5 ? 0.8 : 0.65;
            famState.tokensPer1Pct5h = Math.round(clampNum(famState.tokensPer1Pct5h * wOld + win5 * (1 - wOld), 65000, 1500000, famState.tokensPer1Pct5h));
            famState.calibrated = true;
          }
        }
        famState.fiveHourRem = next5h;
      } else if (!rejectStale5h && nextWeek !== null && (famAuthoritative || p.source !== "official-rpc")) {
        // Full QuotaSummary RPC or Usage settings page explicitly omitted 5h bucket: clear stale 5h value so it never shows fake 100%,
        // while partial GetUserStatus (clientModelConfigs, source="official-rpc", isAuthoritative=false) NEVER wipes sibling 5h bucket!
        famState.fiveHourRem = null;
        famState.fiveHourReset = "";
        famState.fiveHourResetAtMs = 0;
        famState.fiveHourUpdatedAt = now;
        famState.pending5hByChat = {};
      }

      if (nextWeek !== null) {
        let deltaCalW = false;
        if (famState.weeklyRem !== null && nextWeek < famState.weeklyRem) {
          const dropWeek = Math.round((famState.weeklyRem - nextWeek) * 100) / 100;
          applyQuotaDropForWindow(famId, dropWeek, famState.pendingWeeklyByChat, chats, activeKey, true);
          if (dropWeek >= 2 && ds.sincePrevWk >= 80000) {
            const obsW = ds.sincePrevWk / dropWeek;
            if (obsW >= 180000) {
              famState.tokensPer1PctWeekly = Math.round(clampNum(famState.tokensPer1PctWeekly * 0.75 + obsW * 0.25, 180000, 6000000, famState.tokensPer1PctWeekly));
              famState.calibrated = true;
              deltaCalW = true;
            }
          }
          famState.pendingWeeklyByChat = {};
          chatsDirty = true;
        } else if (famState.weeklyRem !== null && nextWeek > famState.weeklyRem + 1) {
          famState.pendingWeeklyByChat = {};
          for (const k of Object.keys(chats)) {
            if (chats[k] && chats[k].quota && chats[k].quota[famId] && chats[k].quota[famId].observedWeeklyPct > 0) {
              chats[k].quota[famId].observedWeeklyPct = 0;
              chatsDirty = true;
            }
          }
        } else {
          famState.pendingWeeklyByChat = {};
        }
        if ((100 - nextWeek) >= 5 && ds.inWk >= 350000) {
          const winW = ds.inWk / (100 - nextWeek);
          if (winW >= Math.max(200000, famState.tokensPer1PctWeekly * 0.85)) {
            const wOldW = deltaCalW ? 0.8 : 0.65;
            famState.tokensPer1PctWeekly = Math.round(clampNum(famState.tokensPer1PctWeekly * wOldW + winW * (1 - wOldW), 180000, 6000000, famState.tokensPer1PctWeekly));
            famState.calibrated = true;
          }
        }
        famState.weeklyRem = nextWeek;
      } else if (!rejectStaleWeek && next5h !== null && famAuthoritative) {
        famState.weeklyRem = null;
        famState.weeklyReset = "";
        famState.weeklyResetAtMs = 0;
        famState.weeklyUpdatedAt = now;
        famState.pendingWeeklyByChat = {};
      }

      // Preserve legacy anchor timestamp for untouched window before advancing famState.updatedAt
      if (famState.updatedAt > 0) {
        if (!famState.fiveHourUpdatedAt && famState.fiveHourReset) famState.fiveHourUpdatedAt = famState.updatedAt;
        if (!famState.weeklyUpdatedAt && famState.weeklyReset) famState.weeklyUpdatedAt = famState.updatedAt;
      }
      if (!rejectStale5h) {
        if (raw5hResetStr) {
          famState.fiveHourReset = raw5hResetStr;
          famState.fiveHourUpdatedAt = now;
          famState.fiveHourResetAtMs = incoming5hResetAt;
        } else if (explicit5hResetAt > now) {
          famState.fiveHourResetAtMs = explicit5hResetAt;
          famState.fiveHourUpdatedAt = now;
        } else if (next5h === 100 || (next5h !== null && prev5hLive.expired)) {
          famState.fiveHourReset = "";
          famState.fiveHourResetAtMs = 0;
          famState.fiveHourUpdatedAt = now;
        }
      }
      if (!rejectStaleWeek) {
        if (rawWkResetStr) {
          famState.weeklyReset = rawWkResetStr;
          famState.weeklyUpdatedAt = now;
          famState.weeklyResetAtMs = incomingWkResetAt;
        } else if (explicitWkResetAt > now) {
          famState.weeklyResetAtMs = explicitWkResetAt;
          famState.weeklyUpdatedAt = now;
        } else if (nextWeek === 100 || (nextWeek !== null && prevWkLive.expired)) {
          famState.weeklyReset = "";
          famState.weeklyResetAtMs = 0;
          famState.weeklyUpdatedAt = now;
        }
      }
      if (p.source === "official-rpc") {
        famState.lastRpcSyncAt = now;
        // Passive status, DOM text and local recomputations cannot certify a QuotaSummary.
        if (famAuthoritative) famState.lastVerifiedAt = now;
      }
      famState.updatedAt = now;
    }

    if (chatsDirty) saveStudioChats(chats);
    if (anyFamUpdated || incomingEmail) {
      saveQuotaStore(store);
      invalidateQuotaSummaryCache(false);
      try { syncWindowsOfflineQuotaTask(false); } catch {}
    }
    const nextSummary = lwQuota
      ? buildQuotaSummary(activeKey, false, { lightweight: true })
      : buildQuotaSummary(activeKey, true, scannedDiskByChat ? { diskByChat: scannedDiskByChat, cacheResult: true } : undefined);
    if (anyFamUpdated || incomingEmail) broadcastQuotaSummary(nextSummary);
    return { ok: true, summary: nextSummary };
  });
  handleTrustedStudioIpc("agy-studio:test-quota-notification", () => {
    const loc = getLocale();
    const qa = sanitizeQuotaAutomation(loadStudioSettings().quotaAutomation);
    const ok = showDesktopNotification({
      title: loc === "en" ? "Antigravity Limits Restored" : "Лимиты Antigravity восстановлены",
      body: loc === "en"
        ? "Test notification: clicking opens and focuses Antigravity."
        : "Тестовое уведомление: нажатие открывает и разворачивает Antigravity.",
      silent: !qa.notifySound,
      payload: { type: "quota-reset-test" },
    });
    return { ok };
  });
  handleTrustedStudioIpc("agy-studio:arm-auto-continue", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey || lastActiveChatKey);
    if (key === "__new__") return { ok: false, error: "NO_ACTIVE_CHAT" };
    const alerts = loadQuotaAlertsStore();
    const fam = p.family === "gemini" ? "gemini" : (p.family === "claudeGpt" ? "claudeGpt" : "any");
    let targetResetAt = toNonNegInt(p.targetResetAt);
    if (!targetResetAt) {
      const nextUp = computeNextUpcomingQuotaReset(Date.now());
      if (nextUp && (fam === "any" || nextUp.family === fam)) targetResetAt = nextUp.resetAtMs;
    }
    alerts.waitingChats[key] = {
      chatKey: key,
      title: typeof p.title === "string" ? p.title.trim().slice(0, 80) : "",
      family: fam,
      modelName: typeof p.modelName === "string" ? p.modelName.trim().slice(0, 80) : "",
      reason: p.reason === "manual" ? "manual" : "limit-error",
      armedAt: Date.now(),
      targetResetAt,
      resumedCycle: "",
    };
    saveQuotaAlertsStore(alerts);
    try { syncWindowsOfflineQuotaTask(false); } catch {}
    const state = getStudioState(lastActiveChatKey);
    broadcastStudioSettings(state);
    return { ok: true, quotaAlerts: getPublicQuotaAlerts(), state };
  });
  handleTrustedStudioIpc("agy-studio:disarm-auto-continue", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey || lastActiveChatKey);
    const alerts = loadQuotaAlertsStore();
    if (key && alerts.waitingChats[key]) {
      delete alerts.waitingChats[key];
      saveQuotaAlertsStore(alerts);
      try { syncWindowsOfflineQuotaTask(false); } catch {}
    }
    const state = getStudioState(lastActiveChatKey);
    broadcastStudioSettings(state);
    return { ok: true, quotaAlerts: getPublicQuotaAlerts(), state };
  });
  handleTrustedStudioIpc("agy-studio:mark-auto-continue-resumed", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey || lastActiveChatKey);
    const cycleKey = typeof p.cycleKey === "string" ? p.cycleKey.trim().slice(0, 80) : "";
    const alerts = loadQuotaAlertsStore();
    const dedupeKey = `${key}:${cycleKey || "manual"}`;
    if (cycleKey && alerts.resumedCycles[dedupeKey]) {
      return { ok: true, alreadyResumed: true, quotaAlerts: getPublicQuotaAlerts() };
    }
    if (cycleKey) alerts.resumedCycles[dedupeKey] = Date.now();
    if (key && alerts.waitingChats[key]) delete alerts.waitingChats[key];
    saveQuotaAlertsStore(alerts);
    try { syncWindowsOfflineQuotaTask(false); } catch {}
    const state = getStudioState(lastActiveChatKey);
    broadcastStudioSettings(state);
    return { ok: true, alreadyResumed: false, quotaAlerts: getPublicQuotaAlerts(), state };
  });
  handleTrustedStudioIpc("agy-studio:focus-window", () => {
    return { ok: focusAntigravityWindow(null, null) };
  });
  handleTrustedStudioIpc("agy-studio:get-quota-summary", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    return buildQuotaSummary(
      p.chatKey || lastActiveChatKey,
      Boolean(p.forceFresh),
      p.lightweight ? { lightweight: true } : undefined
    );
  });
  handleTrustedStudioIpc("agy-studio:reset-quota-stats", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const store = loadQuotaStore();
    const resetAt = Date.now();
    store.resetAt = resetAt;
    store.families.gemini.resetAt = resetAt;
    store.families.gemini.pending5hByChat = {};
    store.families.gemini.pendingWeeklyByChat = {};
    store.families.claudeGpt.resetAt = resetAt;
    store.families.claudeGpt.pending5hByChat = {};
    store.families.claudeGpt.pendingWeeklyByChat = {};
    saveQuotaStore(store);
    const chats = loadStudioChats();
    for (const k of Object.keys(chats)) {
      chats[k] = sanitizeChatRecord(Object.assign({}, chats[k], { quota: defaultChatQuota(), quotaResetAt: resetAt }));
    }
    saveStudioChats(chats);
    invalidateQuotaSummaryCache(true);
    const nextSummary = buildQuotaSummary(p.chatKey || lastActiveChatKey, true);
    broadcastQuotaSummary(nextSummary);
    return { ok: true, summary: nextSummary };
  });
  handleTrustedStudioIpc("agy-studio:reset-chat-quota", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey || lastActiveChatKey);
    const resetAt = Date.now();
    const store = loadQuotaStore();
    for (const famId of ["gemini", "claudeGpt"]) {
      const fam = store.families && store.families[famId];
      if (!fam) continue;
      if (fam.pending5hByChat && Object.prototype.hasOwnProperty.call(fam.pending5hByChat, key)) {
        delete fam.pending5hByChat[key];
      }
      if (fam.pendingWeeklyByChat && Object.prototype.hasOwnProperty.call(fam.pendingWeeklyByChat, key)) {
        delete fam.pendingWeeklyByChat[key];
      }
    }
    saveQuotaStore(store);
    if (key && key !== "__new__") {
      const chats = loadStudioChats();
      const prev = chats[key] ? sanitizeChatRecord(chats[key]) : defaultChatRecord(typeof p.title === "string" ? p.title : "");
      chats[key] = sanitizeChatRecord(Object.assign({}, prev, {
        quota: defaultChatQuota(),
        quotaResetAt: resetAt,
      }));
      saveStudioChats(chats);
    }
    invalidateQuotaSummaryCache(true);
    const nextSummary = buildQuotaSummary(key, true);
    broadcastQuotaSummary(nextSummary);
    return { ok: true, chatKey: key, resetAt, summary: nextSummary };
  });
  handleTrustedStudioIpc("agy-studio:get-live-edits", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const { items } = loadAllLiveEdits();
    const key = normalizeChatKey(p.chatKey);
    return {
      ok: true,
      ...liveEditView(items, key),
    };
  });
  handleTrustedStudioIpc("agy-studio:send-live-edit", (_event, payload) => {
    const staged = [];
    let committed = false;
    try {
      const p = payload && typeof payload === "object" ? payload : {};
      const hasExplicitChatKey = typeof p.chatKey === "string" && p.chatKey.trim().length > 0;
      const key = hasExplicitChatKey
        ? normalizeChatKey(p.chatKey)
        : normalizeChatKey(lastActiveChatKey);
      const text = typeof p.text === "string" ? p.text.trim() : "";
      if (text.length > 8000) return { ok: false, error: "LIVE_EDIT_TOO_LONG" };
      if ((Array.isArray(p.images) && p.images.length > 6) || (Array.isArray(p.files) && p.files.length > 6)) {
        return { ok: false, error: "TOO_MANY_ATTACHMENTS" };
      }
      const rawImgs = Array.isArray(p.images) ? p.images.slice(0, 6) : [];
      const savedImgs = [];
      const seenImgSigs = new Set();
      for (let i = 0; i < rawImgs.length; i += 1) {
        const ri = rawImgs[i];
        const sig = ri && typeof ri === "object"
          ? (typeof ri.sourcePath === "string" && ri.sourcePath ? `src:${ri.sourcePath}` : (typeof ri.dataUrl === "string" ? ri.dataUrl : ""))
          : "";
        if (sig && seenImgSigs.has(sig)) continue;
        if (sig) seenImgSigs.add(sig);
        const saved = saveLiveEditImagePayload(ri, i);
        if (!saved) return { ok: false, error: "ATTACHMENT_UNAVAILABLE" };
        staged.push(saved.path);
        savedImgs.push(saved);
      }
      const rawFiles = Array.isArray(p.files) ? p.files.slice(0, 6) : [];
      const savedFiles = [];
      const seenFileSigs = new Set();
      for (let i = 0; i < rawFiles.length; i += 1) {
        const rf = rawFiles[i];
        const sig = rf && typeof rf === "object" && typeof rf.dataUrl === "string"
          ? `fdu:${rf.name || ""}:${rf.dataUrl}`
          : "";
        if (sig && seenFileSigs.has(sig)) continue;
        if (sig) seenFileSigs.add(sig);
        const saved = saveLiveEditFilePayload(rf, i);
        if (!saved) return { ok: false, error: "ATTACHMENT_UNAVAILABLE" };
        staged.push(saved.path);
        savedFiles.push(saved);
      }
      if (!text && savedImgs.length === 0 && savedFiles.length === 0) {
        return { ok: false, error: "EMPTY_LIVE_EDIT" };
      }
      const now = Date.now();
      const seq = ++liveEditSeqCounter;
      const editId = `le-${now}-${String(seq).padStart(4, "0")}-${Math.random().toString(36).slice(2, 7)}`;
      const curLeSettings = loadStudioSettings();
      const urgentFlag = typeof p.urgent === "boolean"
        ? p.urgent
        : Boolean(curLeSettings && curLeSettings.liveEditInline && curLeSettings.liveEditInline.urgentIntercept === true);
      const entry = {
        id: editId,
        seq,
        chatKey: key,
        title: typeof p.title === "string" ? p.title.trim().slice(0, 80) : "",
        text,
        images: savedImgs,
        files: savedFiles,
        status: "pending",
        urgent: urgentFlag,
        fallbackAny: Boolean((p.fallbackAny && !UUID_EXACT_RE.test(key)) || key === "__new__" || key.startsWith("chat-")),
        anchorRespIdx: typeof p.anchorRespIdx === "number" && Number.isFinite(p.anchorRespIdx) && p.anchorRespIdx >= 0 ? Math.floor(p.anchorRespIdx) : -1,
        anchorStepIndex: typeof p.anchorStepIndex === "number" && Number.isFinite(p.anchorStepIndex) && p.anchorStepIndex >= 0 ? Math.floor(p.anchorStepIndex) : -1,
        anchorUserCount: typeof p.anchorUserCount === "number" && Number.isFinite(p.anchorUserCount) && p.anchorUserCount >= 0 ? Math.floor(p.anchorUserCount) : -1,
        anchorUserText: typeof p.anchorUserText === "string" ? p.anchorUserText.replace(/\s+/g, " ").trim().slice(0, 140) : "",
        createdAt: now,
        deliveredAt: 0,
        deliveredConversationId: "",
      };
      const queueDir = getLiveEditsQueueDir();
      fs.mkdirSync(queueDir, { recursive: true });
      writeJsonAtomic(path.join(queueDir, editId + ".json"), entry);
      committed = true;
      // Touch pending.flag synchronously BEFORE archive hydration so concurrent PreToolUse/PreInvocation hooks see the edit immediately
      try {
        const flagPath = getLiveEditsFlagPath();
        fs.mkdirSync(path.dirname(flagPath), { recursive: true });
        fs.writeFileSync(flagPath, String(Date.now()), "utf8");
      } catch {}
      ensureLiveEditWatcher();
      const { items } = loadAllLiveEdits();
      broadcastLiveEditsChanged(items);
      return {
        ok: true,
        entry,
        ...liveEditView(items, key),
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "SEND_LIVE_EDIT_FAILED" };
    } finally {
      if (!committed) for (const file of staged) {
        try { fs.unlinkSync(file); } catch {}
      }
    }
  });
  handleTrustedStudioIpc("agy-studio:pick-live-edit-images", async () => {
    try {
      if (!dialog || typeof dialog.showOpenDialog !== "function") {
        return { ok: false, error: "DIALOG_UNAVAILABLE" };
      }
      const parentWin = getFocusedOrFirstWindow();
      const res = await dialog.showOpenDialog(parentWin, {
        title: tr("Выберите фото для дополнения", "Select images for supplement"),
        properties: ["openFile", "multiSelections"],
        filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] }],
      });
      if (!res || res.canceled || !Array.isArray(res.filePaths) || res.filePaths.length === 0) {
        return { ok: false, canceled: true };
      }
      const items = [];
      for (let i = 0; i < Math.min(res.filePaths.length, 4); i += 1) {
        const fp = path.resolve(res.filePaths[i]);
        try {
          const ext = path.extname(fp).toLowerCase();
          const st = fs.statSync(fp);
          if (!st.isFile() || st.size <= 0 || st.size > 15 * 1024 * 1024) continue;
          allowedLiveEditSourcePaths.add(fp);
          if (allowedLiveEditSourcePaths.size > 60) {
            const oldest = allowedLiveEditSourcePaths.values().next().value;
            allowedLiveEditSourcePaths.delete(oldest);
          }
          const mime = STUDIO_MEDIA_MIMES[ext] || "image/png";
          let previewDataUrl = "";
          if (st.size <= 4 * 1024 * 1024) {
            previewDataUrl = "data:" + mime + ";base64," + fs.readFileSync(fp).toString("base64");
          }
          items.push({
            name: path.basename(fp),
            sourcePath: fp,
            mime,
            sizeBytes: st.size,
            previewDataUrl,
          });
        } catch {}
      }
      return { ok: items.length > 0, items };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "PICK_IMAGES_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:clear-live-edits", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey);
    const clearAll = p.all === true;
    if (!clearAll && (typeof p.chatKey !== "string" || !p.chatKey.trim())) {
      return { ok: false, error: "CHAT_REQUIRED" };
    }
    let failed = false;
    const dirs = [getLiveEditsQueueDir(), getLiveEditsDeliveredDir(), getLiveEditsExpiredDir()];
    for (const dir of dirs) {
      const ents = readLiveEditDir(dir);
      for (const ent of ents) {
        const x = ent.item;
        const matchChat = liveEditOwner(x) === key;
        if (clearAll || matchChat) {
          try { fs.unlinkSync(ent.fullPath); } catch (err) { if (!err || err.code !== "ENOENT") failed = true; }
        }
      }
    }
    const { items } = loadAllLiveEdits();
    pruneUnreferencedLiveEditMedia(items);
    broadcastLiveEditsChanged(items);
    return { ok: !failed, error: failed ? "CLEAR_FAILED" : "", ...liveEditView(items, key) };
  });
  handleTrustedStudioIpc("agy-studio:get-update-state", () => getPublicUpdateState());
  handleTrustedStudioIpc("agy-studio:open-recovery-ui", () => {
    if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) {
      return { ok: false, error: "RUDEX_DISABLED" };
    }
    try {
      const pluginDir = path.join(getPluginsBaseDir(), "rudex");
      const recoveryJs = path.join(pluginDir, "skills", "rudex", "scripts", "rudex-recovery.js");
      if (!fs.existsSync(recoveryJs)) {
        return { ok: false, error: "RECOVERY_SCRIPT_MISSING" };
      }
      const lst = fs.lstatSync(recoveryJs);
      if (lst.isSymbolicLink() || !lst.isFile()) {
        return { ok: false, error: "RECOVERY_SCRIPT_UNSAFE" };
      }
      const udDir = (() => { try { return app && typeof app.getPath === "function" ? app.getPath("userData") : ""; } catch { return ""; } })();
      const resDir = process.resourcesPath || path.resolve(__dirname, "..", "..");
      const childEnv = Object.assign({}, process.env, {
        ELECTRON_RUN_AS_NODE: "1",
        ELECTRON_NO_ASAR: "1",
        ANTIGRAVITY_RESOURCES_DIR: resDir,
        RUDEX_PLUGIN_DIR: pluginDir,
      });
      if (udDir) childEnv.AGY_STUDIO_USER_DATA = udDir;
      const child = spawn(process.execPath, [recoveryJs, "--ui"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: childEnv,
      });
      if (child && typeof child.on === "function") child.on("error", () => {});
      if (child && typeof child.unref === "function") child.unref();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
  handleTrustedStudioIpc("agy-studio:check-updates", async (_event, payload) => {
    const manual = !payload || payload.manual !== false;
    return runUpdateCheck({ force: manual });
  });
  handleTrustedStudioIpc("agy-studio:dismiss-update", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const cur = getPublicUpdateState();
    const cache = loadUpdateCache();
    if (p.kind === "whats-new") {
      const instVer = String((cur.installed && cur.installed.version) || "").trim().replace(/^v/i, "");
      const reqVer = typeof p.version === "string" && p.version.trim()
        ? p.version.trim().replace(/^v/i, "").slice(0, 32)
        : instVer;
      if (reqVer) cache.seenWhatsNewVersion = reqVer;
      if (instVer) cache.lastKnownVersion = instVer;
      cache.justUpdatedFrom = "";
      cache.pendingWhatsNew = null;
      saveUpdateCache(cache);
      broadcastUpdateStatus();
      return getPublicUpdateState();
    }
    const key = typeof p.key === "string" && p.key ? p.key : (cur.updateKey || "");
    let snoozeMs = 6 * 60 * 60 * 1000;
    try {
      const core = loadUpdaterCore();
      if (core && typeof core.DEFAULT_SNOOZE_MS === "number") snoozeMs = core.DEFAULT_SNOOZE_MS;
    } catch {}
    if (typeof p.snoozeMs === "number" && Number.isFinite(p.snoozeMs) && p.snoozeMs > 0) {
      snoozeMs = p.snoozeMs;
    }
    cache.dismissedKey = key;
    cache.dismissedUntil = Date.now() + snoozeMs;
    saveUpdateCache(cache);
    stopIdleUpdate();
    broadcastUpdateStatus();
    return getPublicUpdateState();
  });
  handleTrustedStudioIpc("agy-studio:report-idle", (event, report) => {
    idleUpdateProbe?.report(event.sender, report);
    return { ok: true };
  });
  handleTrustedStudioIpc("agy-studio:install-update", () => installStudioUpdate());
  handleTrustedStudioIpc("agy-studio:translate-thinking-batch", async (_event, payload) => {
    const curSet = loadStudioSettings();
    if (!curSet.thinkingInRussian && !curSet.workLogInRussian) {
      return { ok: true, disabled: true, translations: {} };
    }
    const p = payload && typeof payload === "object" ? payload : {};
    const rawTexts = Array.isArray(p.texts) ? p.texts : [];
    const safeTexts = [];
    for (let i = 0; i < rawTexts.length && safeTexts.length < 12; i += 1) {
      if (typeof rawTexts[i] === "string" && rawTexts[i].length > 0 && rawTexts[i].length <= 6000) {
        safeTexts.push(rawTexts[i]);
      }
    }
    if (safeTexts.length === 0) {
      return { ok: true, translations: {} };
    }
    try {
      const trInst = loadThinkingTranslator();
      const res = await trInst.translateBatch(safeTexts);
      return { ok: true, translations: (res && res.translations) || {} };
    } catch (err) {
      return {
        ok: false,
        translations: {},
        error: err && err.message ? err.message : "TRANSLATE_FAILED",
      };
    }
  });
  const hydrateLiveEditForRestore = (rawItem) => {
    if (!rawItem || typeof rawItem !== "object") return null;
    const out = Object.assign({}, rawItem);
    const mediaDir = path.resolve(getLiveEditsMediaDir());
    let totalBytes = 0;
    const MAX_RESTORE_BYTES = 12 * 1024 * 1024;
    const hydrateArr = (arr, isImg) => {
      if (!Array.isArray(arr) || arr.length === 0) return [];
      const resArr = [];
      for (let i = 0; i < arr.length; i += 1) {
        const entry = arr[i];
        if (!entry || typeof entry !== "object") continue;
        const copy = Object.assign({}, entry);
        if (!copy.dataUrl && !copy.previewDataUrl && typeof copy.path === "string" && copy.path) {
          try {
            const abs = path.resolve(copy.path);
            const rel = path.relative(mediaDir, abs);
            if (rel && !rel.startsWith("..") && !path.isAbsolute(rel) && fs.existsSync(abs)) {
              const lst = fs.lstatSync(abs);
              if (lst && !lst.isSymbolicLink() && lst.isFile() && lst.size > 0 && totalBytes + lst.size <= MAX_RESTORE_BYTES) {
                const realMediaDir = fs.realpathSync(mediaDir);
                const realAbs = fs.realpathSync(abs);
                if (isPathWithinCanonicalDir(realAbs, realMediaDir) && realAbs !== realMediaDir) {
                  const buf = fs.readFileSync(realAbs);
                  totalBytes += buf.length;
                  const rawMime = typeof copy.mime === "string" && copy.mime ? copy.mime : (isImg ? "image/png" : "application/octet-stream");
                  const mime = sanitizeSafeDataUrlMime(rawMime, isImg);
                  copy.dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
                }
              }
            }
          } catch {}
        }
        resArr.push(copy);
      }
      return resArr;
    };
    out.images = hydrateArr(rawItem.images, true);
    out.files = hydrateArr(rawItem.files, false);
    return out;
  };
  handleTrustedStudioIpc("agy-studio:cancel-live-edit", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const editId = typeof p.id === "string" ? p.id.trim() : "";
    const key = normalizeChatKey(p.chatKey || lastActiveChatKey);
    if (!editId || /[^a-zA-Z0-9._-]/.test(editId)) return { ok: false, error: "INVALID_ID" };
    const queueFile = path.join(getLiveEditsQueueDir(), `${editId}.json`);
    const claimPath = `${queueFile}.claim-cancel-${process.pid}-${Math.random().toString(36).slice(2, 6)}`;
    let removed = false;
    let cancelledItem = null;
    try {
      if (fs.existsSync(queueFile)) {
        // Atomically claim before reading/unlinking so rudex-hook.js cannot simultaneously deliver it
        fs.renameSync(queueFile, claimPath);
        try {
          const parsed = JSON.parse(fs.readFileSync(claimPath, "utf8"));
          if (p.chatKey && liveEditOwner(parsed) !== key) {
            fs.renameSync(claimPath, queueFile);
            return { ok: false, error: "CHAT_CHANGED" };
          }
          cancelledItem = hydrateLiveEditForRestore(parsed);
          fs.unlinkSync(claimPath);
          removed = true;
        } catch {
          try { if (!fs.existsSync(queueFile)) fs.renameSync(claimPath, queueFile); } catch {}
          return { ok: false, error: "CANCEL_FAILED" };
        }
      }
    } catch {}
    const { items } = loadAllLiveEdits();
    pruneUnreferencedLiveEditMedia(items);
    broadcastLiveEditsChanged(items);
    return { ok: true, removed, cancelledItem, ...liveEditView(items, key) };
  });
  handleTrustedStudioIpc("agy-studio:clear-chat-live-edits", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey || lastActiveChatKey);
    const reason = typeof p.reason === "string" && p.reason.trim() ? p.reason.trim().slice(0, 40) : "turn-cancelled";
    const includeUnpromoted = p.includeUnpromoted === true;
    const supersedeRecentDelivered = Boolean(p.supersedeRecentDelivered);
    const cancelIdSet = new Set(Array.isArray(p.cancelIds) ? p.cancelIds.map((v) => String(v || "").trim()).filter(Boolean) : []);
    const rawMinAnchor = Number(p.minSupersededAnchorCount);
    const minSupersededAnchorCount = Number.isInteger(rawMinAnchor) && rawMinAnchor >= 1 ? rawMinAnchor : 0;
    const normAnchor = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 120).toLowerCase();
    const targetAnchor = normAnchor(p.anchorUserText || "");
    const now = Date.now();
    const queueDir = getLiveEditsQueueDir();
    const expiredDir = getLiveEditsExpiredDir();
    const deliveredDir = getLiveEditsDeliveredDir();
    let clearedCount = 0;
    const cancelledItems = [];

    const matchesChat = (it) => {
      if (!it || typeof it !== "object") return false;
      const owner = liveEditOwner(it);
      if (owner === key) return true;
      if (includeUnpromoted && cancelIdSet.has(it.id) && (owner === "__new__" || owner.startsWith("chat-"))) return true;
      return false;
    };

    // Never wipe undelivered pending queue items on "new-turn" unless explicitly requested via cancelPending/forceCancelPending —
    // let PreInvocation deliver queued items FIFO while honoring explicit orphan cancellations from renderer.
    if (reason !== "new-turn" || p.forceCancelPending === true || p.cancelPending === true) {
      for (const ent of readLiveEditDir(queueDir)) {
        if (!matchesChat(ent.item)) continue;
        const claimPath = `${ent.fullPath}.claim-cancel-${process.pid}-${Math.random().toString(36).slice(2, 6)}`;
        try {
          // Atomically claim before moving to expiredDir so a concurrently delivered item is never duplicated
          fs.renameSync(ent.fullPath, claimPath);
        } catch {
          continue;
        }
        const hydrated = hydrateLiveEditForRestore(ent.item);
        const nextIt = Object.assign({}, ent.item, {
          status: "cancelled",
          cancelledAt: now,
          cancelReason: reason,
        });
        try {
          writeJsonAtomic(path.join(expiredDir, ent.fileName), nextIt);
          try { fs.unlinkSync(claimPath); } catch {}
          if (hydrated) cancelledItems.push(hydrated);
          clearedCount += 1;
        } catch {
          try { if (fs.existsSync(claimPath) && !fs.existsSync(ent.fullPath)) fs.renameSync(claimPath, ent.fullPath); } catch {}
        }
      }
    }

    if (supersedeRecentDelivered || (reason === "turn-cancelled" && (targetAnchor || cancelIdSet.size > 0 || minSupersededAnchorCount > 0)) || minSupersededAnchorCount > 0) {
      for (const ent of readLiveEditDir(deliveredDir)) {
        const it = ent.item;
        if (!matchesChat(it) || it.superseded === true) continue;
        const idMatches = Boolean(it.id && cancelIdSet.has(String(it.id)));
        const itAnchor = normAnchor(it.anchorUserText || "");
        const anchorMatches = Boolean(
          targetAnchor &&
          itAnchor &&
          (itAnchor === targetAnchor ||
            (Math.min(itAnchor.length, targetAnchor.length) >= 16 && (itAnchor.startsWith(targetAnchor) || targetAnchor.startsWith(itAnchor))))
        );
        const itAnchorCount = typeof it.anchorUserCount === "number" && Number.isFinite(it.anchorUserCount) ? it.anchorUserCount : -1;
        const countMatches = minSupersededAnchorCount > 0 && itAnchorCount >= minSupersededAnchorCount;
        const isVeryRecentUnanchored = !targetAnchor && minSupersededAnchorCount === 0 && cancelIdSet.size === 0 && now - (Number(it.deliveredAt || it.createdAt) || 0) < 20 * 60 * 1000;
        if (idMatches || anchorMatches || countMatches || isVeryRecentUnanchored) {
          const nextIt = Object.assign({}, it, {
            superseded: true,
            supersededAt: now,
            cancelReason: reason,
          });
          try {
            writeJsonAtomic(ent.fullPath, nextIt);
            clearedCount += 1;
          } catch {}
        }
      }
    }

    const { items } = loadAllLiveEdits();
    pruneUnreferencedLiveEditMedia(items);
    broadcastLiveEditsChanged(items);
    return { ok: true, clearedCount, cancelledItems, ...liveEditView(items, key) };
  });
  handleTrustedStudioIpc("agy-studio:update-live-edit", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const editId = typeof p.id === "string" ? p.id.trim() : "";
    const nextText = typeof p.text === "string" ? p.text.trim() : "";
    if (nextText.length > 8000) return { ok: false, error: "LIVE_EDIT_TOO_LONG" };
    const key = normalizeChatKey(p.chatKey || lastActiveChatKey);
    if (!editId || /[^a-zA-Z0-9._-]/.test(editId) || !nextText) return { ok: false, error: "INVALID_ARGS" };
    const queueFile = path.join(getLiveEditsQueueDir(), `${editId}.json`);
    const claimFile = `${queueFile}.claim-edit-${process.pid}-${Date.now()}`;
    try {
      fs.renameSync(queueFile, claimFile);
    } catch {
      return { ok: false, error: "NOT_IN_QUEUE" };
    }
    try {
      const cur = JSON.parse(fs.readFileSync(claimFile, "utf8"));
      if (p.chatKey && liveEditOwner(cur) !== key) {
        fs.renameSync(claimFile, queueFile);
        return { ok: false, error: "CHAT_CHANGED" };
      }
      cur.text = nextText;
      if (typeof p.urgent === "boolean") cur.urgent = p.urgent;
      cur.updatedAt = Date.now();
      writeJsonAtomic(claimFile, cur);
      fs.renameSync(claimFile, queueFile);
    } catch {
      try { if (fs.existsSync(claimFile) && !fs.existsSync(queueFile)) fs.renameSync(claimFile, queueFile); } catch {}
      return { ok: false, error: "WRITE_FAILED" };
    } finally {
      if (fs.existsSync(queueFile) || fs.existsSync(claimFile)) {
        syncLiveEditsPendingFlag(true);
      }
    }
    const { items } = loadAllLiveEdits();
    broadcastLiveEditsChanged(items);
    return { ok: true, ...liveEditView(items, key) };
  });
  handleTrustedStudioIpc("agy-studio:save-chat-agent-profile", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = normalizeChatKey(p.chatKey || lastActiveChatKey);
    const prof = sanitizeAgentProfile(p.profile);
    const hasExplicitApply = Boolean(p.profile && Object.prototype.hasOwnProperty.call(p.profile, "applyToNewChats"));
    if (p.setAsDefault === true) {
      if (!saveStudioSettings({
        agentProfileDefault: Object.assign({}, prof, {
          applyToNewChats: hasExplicitApply ? Boolean(prof.applyToNewChats) : true,
        }),
      })) return { ok: false, error: "SETTINGS_WRITE_FAILED" };
    } else if (prof.applyToNewChats === true) {
      if (!saveStudioSettings({ agentProfileDefault: Object.assign({}, prof, { applyToNewChats: true }) })) return { ok: false, error: "SETTINGS_WRITE_FAILED" };
    } else if (hasExplicitApply && p.profile.applyToNewChats === false) {
      const curDef = loadStudioSettings().agentProfileDefault || DEFAULT_AGENT_PROFILE;
      if (curDef.applyToNewChats) {
        if (!saveStudioSettings({ agentProfileDefault: Object.assign({}, curDef, { applyToNewChats: false }) })) return { ok: false, error: "SETTINGS_WRITE_FAILED" };
      }
    }
    const store = loadStudioChatsStore();
    if (key !== "__new__") {
      const prev = store.chats[key] ? sanitizeChatRecord(store.chats[key]) : defaultChatRecord(p.title || "");
      store.chats[key] = sanitizeChatRecord(Object.assign({}, prev, {
        title: typeof p.title === "string" && p.title.trim() ? p.title.trim().slice(0, 80) : prev.title,
        agentProfile: prof,
        updatedAt: Date.now(),
      }));
      if (key.startsWith("chat-")) {
        store.pendingNewChatAgentProfile = prof.enabled
          ? { profile: prof, updatedAt: Date.now(), claimedBy: key }
          : null;
      } else if (UUID_EXACT_RE.test(key)) {
        store.pendingNewChatAgentProfile = null;
      }
    } else {
      store.pendingNewChatAgentProfile = prof.enabled
        ? {
            profile: prof,
            updatedAt: Date.now(),
            claimedBy: "",
          }
        : null;
    }
    lastActiveChatKey = key;
    store.lastActiveChatKey = key;
    if (!saveStudioChatsStore(store)) return { ok: false, error: "CHAT_WRITE_FAILED" };
    syncAgentProfileFlags(loadStudioSettings(), store.chats, store);
    const state = getStudioState(key);
    broadcastStudioSettings(state);
    return { ok: true, chatKey: key, agentProfile: prof, state };
  });
  handleTrustedStudioIpc("agy-studio:list-system-fonts", () => {
    try {
      const ws = loadWorkshopMod();
      if (ws && typeof ws.listSystemFonts === "function") {
        return { ok: true, fonts: ws.listSystemFonts() };
      }
    } catch {}
    return { ok: true, fonts: ["Segoe UI", "Inter", "JetBrains Mono", "Consolas", "Georgia", "Arial"] };
  });
  const getWorkshopSecurityOpts = () => ({ allowedWorkspaces: collectKnownWorkspaceRoots() });
  handleTrustedStudioIpc("agy-studio:workshop-list", (_event, payload) => {
    try {
      const ws = loadWorkshopMod();
      if (!ws) return { ok: false, error: "WORKSHOP_UNAVAILABLE" };
      return ws.listCustomizations(payload && typeof payload === "object" ? payload : {}, getWorkshopSecurityOpts());
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "WORKSHOP_LIST_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:workshop-save-rule", (_event, payload) => {
    try {
      const ws = loadWorkshopMod();
      if (!ws) return { ok: false, error: "WORKSHOP_UNAVAILABLE" };
      return ws.saveRule(payload && typeof payload === "object" ? payload : {}, getWorkshopSecurityOpts());
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "RULE_SAVE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:workshop-delete-rule", (_event, payload) => {
    try {
      const ws = loadWorkshopMod();
      if (!ws) return { ok: false, error: "WORKSHOP_UNAVAILABLE" };
      return ws.deleteRule(payload && typeof payload === "object" ? payload : {}, getWorkshopSecurityOpts());
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "RULE_DELETE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:workshop-save-skill", (_event, payload) => {
    try {
      const ws = loadWorkshopMod();
      if (!ws) return { ok: false, error: "WORKSHOP_UNAVAILABLE" };
      return ws.saveSkill(payload && typeof payload === "object" ? payload : {}, getWorkshopSecurityOpts());
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "SKILL_SAVE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:workshop-save-mcp", (_event, payload) => {
    try {
      const ws = loadWorkshopMod();
      if (!ws) return { ok: false, error: "WORKSHOP_UNAVAILABLE" };
      return ws.saveMcpServer(payload && typeof payload === "object" ? payload : {}, getWorkshopSecurityOpts());
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "MCP_SAVE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:workshop-delete-mcp", (_event, payload) => {
    try {
      const ws = loadWorkshopMod();
      if (!ws) return { ok: false, error: "WORKSHOP_UNAVAILABLE" };
      return ws.deleteMcpServer(payload && typeof payload === "object" ? payload : {}, getWorkshopSecurityOpts());
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "MCP_DELETE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:set-recording-keybinding", (_event, payload) => {
    const active = Boolean(payload && payload.active);
    return { ok: true, active: setRecordingKeybinding(active) };
  });
  handleTrustedStudioIpc("agy-studio:get-workspace-path", () => {
    try {
      const envWp = typeof process.env.RUDEX_WORKSPACE_PATH === "string" ? process.env.RUDEX_WORKSPACE_PATH.trim() : "";
      if (envWp && fs.existsSync(envWp)) {
        return { ok: true, workspacePath: path.resolve(envWp) };
      }
      // Best-effort: inspect Antigravity's recent workspaces in userData storage if available
      const userData = app.getPath("userData");
      for (const cand of ["storage.json", "state.json", "workspaces.json", "config.json"]) {
        const fp = path.join(userData, cand);
        if (!fs.existsSync(fp)) continue;
        try {
          const obj = JSON.parse(fs.readFileSync(fp, "utf8"));
          const candidates = [];
          if (obj && typeof obj.lastWorkspacePath === "string") candidates.push(obj.lastWorkspacePath);
          if (obj && typeof obj.workspacePath === "string") candidates.push(obj.workspacePath);
          if (obj && Array.isArray(obj.recentWorkspaces) && obj.recentWorkspaces[0]) {
            const first = obj.recentWorkspaces[0];
            candidates.push(typeof first === "string" ? first : (first && (first.path || first.folderUri || first.uri)) || "");
          }
          for (const rawCand of candidates) {
            if (typeof rawCand !== "string") continue;
            let c = rawCand.trim();
            if (!c) continue;
            if (/^file:\/\//i.test(c)) {
              try {
                const u = new URL(c);
                const hostLow = String(u.hostname || "").toLowerCase();
                if (!hostLow || hostLow === "localhost") {
                  c = fileURLToPath(u);
                } else {
                  continue;
                }
              } catch {
                continue;
              }
            }
            if (c && fs.existsSync(c)) {
              return { ok: true, workspacePath: path.resolve(c) };
            }
          }
        } catch {}
      }
      const cwd = process.cwd();
      if (cwd && (fs.existsSync(path.join(cwd, ".agents")) || fs.existsSync(path.join(cwd, ".git")) || fs.existsSync(path.join(cwd, "AGENTS.md")))) {
        return { ok: true, workspacePath: path.resolve(cwd) };
      }
    } catch {}
    return { ok: true, workspacePath: "" };
  });
  handleTrustedStudioIpc("agy-studio:open-path", async (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const rawPath = typeof p.path === "string" ? p.path.trim() : "";
    if (!rawPath) return { ok: false, error: "EMPTY_PATH" };
    // Reject UNC network paths (including mixed slash prefixes) to prevent SMB/NTLM leakage
    if (isUncNetworkPath(rawPath)) return { ok: false, error: "PATH_NOT_ALLOWED" };
    try {
      const target = path.resolve(rawPath);
      if (!fs.existsSync(target)) return { ok: false, error: "NOT_FOUND" };
      const realTarget = resolveAllowedUserPath(target);
      if (!realTarget) return { ok: false, error: "PATH_NOT_ALLOWED" };
      if (shell) {
        const isMacBundle = process.platform === "darwin" && /\.(?:app|pkg|bundle|framework)$/i.test(realTarget);
        if (fs.statSync(realTarget).isDirectory() && !isMacBundle && typeof shell.openPath === "function") {
          await shell.openPath(realTarget);
        } else if (typeof shell.showItemInFolder === "function") {
          shell.showItemInFolder(realTarget);
        }
        return { ok: true };
      }
      return { ok: false, error: "NOT_FOUND" };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "OPEN_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:capture-window-screenshot", async (event) => {
    try {
      const wc = event && event.sender && typeof event.sender.capturePage === "function"
        ? event.sender
        : (getHubZoomTargets()[0] || null);
      if (!wc || typeof wc.capturePage !== "function") return { ok: false, error: "CAPTURE_UNAVAILABLE" };
      const img = await wc.capturePage();
      if (!img || (typeof img.isEmpty === "function" && img.isEmpty())) return { ok: false, error: "EMPTY_CAPTURE" };
      return { ok: true, dataUrl: img.toDataURL() };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "CAPTURE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:read-clipboard-image", () => {
    try {
      if (!clipboard || typeof clipboard.readImage !== "function") return { ok: false, error: "CLIPBOARD_UNAVAILABLE" };
      const img = clipboard.readImage();
      if (!img || (typeof img.isEmpty === "function" && img.isEmpty())) return { ok: false, empty: true };
      return { ok: true, dataUrl: img.toDataURL() };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "CLIPBOARD_READ_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:read-local-image", (_event, payload) => {
    const raw = typeof payload === "string"
      ? payload
      : (payload && typeof payload === "object" ? (payload.uri || payload.filePath || payload.path || "") : "");
    return readLocalImageAsDataUrl(raw);
  });
  handleTrustedStudioIpc("agy-studio:sync-voice-flag-override", (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const curS = loadStudioSettings();
    const voiceDisabled = Boolean(curS.optimization && curS.optimization.voiceEnabled === false);
    const requestedMode = typeof p.mode === "string" && p.mode.trim()
      ? p.mode.trim()
      : ((curS.optimization && curS.optimization.voiceInputMode) || "native");
    const mode = voiceDisabled ? "native" : requestedMode;
    return syncHostVoiceFlagOverride(mode, {
      existingSerialized: typeof p.existingSerialized === "string" ? p.existingSerialized : "",
      skipDiskWrite: p.skipDiskWrite === true,
    });
  });
  handleTrustedStudioIpc("agy-studio:get-context-indicator", () => getHostContextIndicatorState());
  handleTrustedStudioIpc("agy-studio:set-context-indicator", (_event, payload) => setHostContextIndicatorState(payload));
  handleTrustedStudioIpc("agy-studio:report-window-telemetry", (event, payload) => {
    const wc = event && event.sender;
    const winId = wc && Number.isInteger(wc.id) && wc.id > 0 ? wc.id : 0;
    if (!winId) return { ok: false, error: "INVALID_SENDER" };
    if (typeof wc.isDestroyed === "function" && wc.isDestroyed()) {
      liveWindowTelemetry.delete(winId);
      liveWindowTelemetryHooked.delete(winId);
      return { ok: false, error: "WINDOW_DESTROYED" };
    }
    if (!liveWindowTelemetryHooked.has(winId) && typeof wc.once === "function") {
      liveWindowTelemetryHooked.add(winId);
      wc.once("destroyed", () => {
        liveWindowTelemetry.delete(winId);
        liveWindowTelemetryHooked.delete(winId);
        broadcastWindowTelemetryNow();
      });
    }
    const prev = liveWindowTelemetry.get(winId);
    const entry = sanitizeWindowTelemetryPayload(winId, payload, Date.now());
    liveWindowTelemetry.set(winId, entry);
    const statusChanged = !prev || prev.status !== entry.status || prev.chatKey !== entry.chatKey;
    scheduleBroadcastWindowTelemetry(statusChanged);
    if (isActiveWindowTelemetryStatus(entry.status)) {
      armWindowTelemetryExpiryTimer();
    }
    return { ok: true, winId };
  });
  handleTrustedStudioIpc("agy-studio:get-all-window-telemetry", (event) => {
    const wc = event && event.sender;
    const selfWinId = wc && Number.isInteger(wc.id) && wc.id > 0 ? wc.id : 0;
    return {
      ok: true,
      selfWinId,
      windows: listLiveWindowTelemetry(Date.now()),
    };
  });
  handleTrustedStudioIpc("agy-studio:focus-chat-window", (_event, payload) => {
    const rawId = typeof payload === "number" || typeof payload === "string"
      ? payload
      : (payload && typeof payload === "object" ? payload.winId : NaN);
    const winId = Number(rawId);
    if (!Number.isInteger(winId) || winId <= 0) {
      return { ok: false, error: "INVALID_WIN_ID" };
    }
    try {
      let wc = null;
      if (webContents && typeof webContents.fromId === "function") {
        wc = webContents.fromId(winId);
      } else if (webContents && typeof webContents.getAllWebContents === "function") {
        wc = webContents.getAllWebContents().find((item) => item && item.id === winId) || null;
      }
      if (!wc || (typeof wc.isDestroyed === "function" && wc.isDestroyed())) {
        return { ok: false, error: "WINDOW_NOT_FOUND" };
      }
      const win = resolveWindowForWebContents(wc);
      if (!win || (typeof win.isDestroyed === "function" && win.isDestroyed())) {
        return { ok: false, error: "WINDOW_NOT_FOUND" };
      }
      if (typeof win.isMinimized === "function" && win.isMinimized() && typeof win.restore === "function") {
        win.restore();
      }
      if (typeof win.show === "function") win.show();
      if (typeof win.focus === "function") win.focus();
      return { ok: true, winId };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "FOCUS_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:write-clipboard-image", (_event, payload) => {
    try {
      const MAX_CLIPBOARD_IMAGE_DATA_URL_LEN = 28 * 1024 * 1024;
      const dataUrl = payload && typeof payload.dataUrl === "string" ? payload.dataUrl : "";
      if (!dataUrl || dataUrl.length > MAX_CLIPBOARD_IMAGE_DATA_URL_LEN) {
        return { ok: false, error: "INVALID_IMAGE" };
      }
      const hdrMatch = /^data:(image\/[a-z0-9.+-]+);base64,/i.exec(dataUrl.slice(0, 64));
      const safeMime = hdrMatch ? sanitizeSafeImageMime(hdrMatch[1], "") : "";
      if (!safeMime || dataUrl.length <= hdrMatch[0].length || !clipboard || !nativeImage || typeof nativeImage.createFromDataURL !== "function") {
        return { ok: false, error: "INVALID_IMAGE" };
      }
      const img = nativeImage.createFromDataURL(dataUrl);
      if (!img || (typeof img.isEmpty === "function" && img.isEmpty())) return { ok: false, error: "EMPTY_IMAGE" };
      clipboard.writeImage(img);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "CLIPBOARD_WRITE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:clear-focused-input", async (event) => {
    try {
      const wc = event && event.sender;
      if (!wc || (typeof wc.isDestroyed === "function" && wc.isDestroyed())) return { ok: false };
      // Layout-independent Chromium editing commands only (never synthetic Ctrl+a/Backspace,
      // which fails to select-all on Cyrillic keyboard layouts and deletes 1 char at a time!).
      // Wait ~28ms after selectAll() so Lexical commits async selectionchange before delete() runs.
      if (typeof wc.selectAll === "function") wc.selectAll();
      await new Promise((r) => setTimeout(r, 28));
      if (typeof wc.isDestroyed === "function" && wc.isDestroyed()) return { ok: false };
      if (typeof wc.delete === "function") wc.delete();
      return { ok: true };
    } catch (_err) {
      return { ok: false };
    }
  });
  handleTrustedStudioIpc("agy-studio:open-native-settings", (event) => {
    try {
      const wc = event && event.sender;
      if (!wc || (typeof wc.isDestroyed === "function" && wc.isDestroyed())) return { ok: false };
      const mod = process.platform === "darwin" ? "meta" : "control";
      if (typeof wc.sendInputEvent === "function") {
        wc.sendInputEvent({ type: "keyDown", keyCode: ",", modifiers: [mod] });
        wc.sendInputEvent({ type: "keyUp", keyCode: ",", modifiers: [mod] });
        return { ok: true };
      }
      return { ok: false };
    } catch (_err) {
      return { ok: false };
    }
  });
  handleTrustedStudioIpc("agy-studio:insert-text-into-focused", async (event, payload) => {
    try {
      const text = payload && typeof payload.text === "string" ? payload.text : "";
      if (!text) return { ok: false };
      const wc = event && event.sender;
      if (!wc || (typeof wc.isDestroyed === "function" && wc.isDestroyed()) || typeof wc.insertText !== "function") {
        return { ok: false };
      }
      await wc.insertText(text);
      return { ok: true };
    } catch (_err) {
      return { ok: false };
    }
  });
  handleTrustedStudioIpc("agy-studio:save-composer-draft", (_event, payload) => {
    try {
      return saveComposerDraft(payload);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "DRAFT_SAVE_FAILED" };
    }
  });
  ipcMain.on("agy-studio:save-composer-draft-sync", (event, payload) => {
    try {
      if (!isAllowedStudioIpcEvent(event)) {
        if (event) event.returnValue = { ok: false, error: "UNTRUSTED_IPC_SENDER:agy-studio:save-composer-draft-sync" };
        return;
      }
      if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) {
        if (event) event.returnValue = { ok: false, error: "RUDEX_DISABLED" };
        return;
      }
      const syncPayload = payload && typeof payload === "object"
        ? Object.assign({}, payload, { _fromSync: true })
        : { _fromSync: true };
      const res = saveComposerDraft(syncPayload);
      if (event) event.returnValue = res || { ok: true };
    } catch (err) {
      if (event) event.returnValue = { ok: false, error: err && err.message ? err.message : "DRAFT_SAVE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:get-composer-draft", (_event, payload) => {
    try {
      const p = payload && typeof payload === "object" ? payload : {};
      return getComposerDraftWithData(p.chatKey);
    } catch (err) {
      return { ok: false, draft: null, error: err && err.message ? err.message : "DRAFT_READ_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:clear-composer-draft", (_event, payload) => {
    try {
      return clearComposerDraft(payload);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "DRAFT_CLEAR_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:record-input-history", (_event, payload) => {
    try {
      return recordInputHistoryItem(payload);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "HISTORY_RECORD_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:get-input-history", () => {
    try {
      return getInputHistoryForUi();
    } catch (err) {
      return { ok: false, items: [], error: err && err.message ? err.message : "HISTORY_READ_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:delete-input-history-item", (_event, payload) => {
    try {
      const p = payload && typeof payload === "object" ? payload : {};
      return deleteInputHistoryItem(p.id);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "HISTORY_DELETE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:clear-input-history", () => {
    try {
      return clearInputHistory();
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "HISTORY_CLEAR_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:copy-history-text", (_event, payload) => {
    try {
      const text = payload && typeof payload.text === "string" ? payload.text : "";
      if (!text || !clipboard || typeof clipboard.writeText !== "function") return { ok: false };
      clipboard.writeText(text);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "CLIPBOARD_WRITE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:copy-history-file", async (_event, payload) => {
    try {
      const p = payload && typeof payload === "object" ? payload : {};
      const safeName = typeof p.fileName === "string" ? path.basename(p.fileName.trim()) : "";
      if (!safeName || safeName !== String(p.fileName || "").trim()) return { ok: false, error: "INVALID_FILE" };
      const histDir = path.resolve(getInputHistoryMediaDir());
      const fullPath = path.resolve(path.join(histDir, safeName));
      if (!fullPath.startsWith(histDir + path.sep)) {
        return { ok: false, error: "FILE_NOT_FOUND" };
      }
      let lst;
      let realFile = "";
      try {
        lst = fs.lstatSync(fullPath);
        if (lst.isSymbolicLink() || !lst.isFile()) return { ok: false, error: "FILE_NOT_FOUND" };
        const realHistDir = fs.realpathSync(histDir);
        realFile = fs.realpathSync(fullPath);
        if (!isPathWithinCanonicalDir(realFile, realHistDir) || realFile === realHistDir) {
          return { ok: false, error: "FILE_NOT_FOUND" };
        }
      } catch {
        return { ok: false, error: "FILE_NOT_FOUND" };
      }
      const mode = p.mode || "clipboard";
      const rawMime = typeof p.mime === "string" && p.mime ? p.mime.split(";")[0].trim().toLowerCase() : "application/octet-stream";
      const isImage = Boolean(p.isImage || rawMime.startsWith("image/") || /\.(?:png|jpe?g|webp|gif|avif|bmp)$/i.test(safeName));
      const mime = sanitizeSafeDataUrlMime(rawMime, isImage);
      if (mode === "reveal") {
        if (shell && typeof shell.showItemInFolder === "function") shell.showItemInFolder(realFile);
        return { ok: true };
      }
      if (mode === "dataUrl") {
        const MAX_HISTORY_DATA_URL_BYTES = 20 * 1024 * 1024;
        if (lst.size > MAX_HISTORY_DATA_URL_BYTES) {
          return { ok: false, error: "FILE_TOO_LARGE" };
        }
        const buf = await fs.promises.readFile(realFile);
        if (buf.length > MAX_HISTORY_DATA_URL_BYTES) {
          return { ok: false, error: "FILE_TOO_LARGE" };
        }
        return {
          ok: true,
          name: typeof p.name === "string" && p.name ? p.name : safeName,
          mime,
          isImage,
          dataUrl: `data:${mime};base64,${buf.toString("base64")}`,
        };
      }
      if (isImage && clipboard && nativeImage && typeof nativeImage.createFromPath === "function") {
        const img = nativeImage.createFromPath(realFile);
        if (img && !(typeof img.isEmpty === "function" && img.isEmpty())) {
          clipboard.writeImage(img);
          return { ok: true, copiedAs: "image" };
        }
      }
      const res = await copyFileToWindowsClipboard(realFile);
      return Object.assign({ ok: true, copiedAs: "file" }, res);
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "COPY_FILE_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:export-config-json", async () => {
    try {
      if (!dialog || typeof dialog.showSaveDialog !== "function") return { ok: false, error: "DIALOG_UNAVAILABLE" };
      const parentWin = getFocusedOrFirstWindow();
      let desktopDir = "";
      try { desktopDir = app.getPath("desktop"); } catch {}
      if (!desktopDir || !fs.existsSync(desktopDir)) desktopDir = os.homedir();
      const res = await dialog.showSaveDialog(parentWin, {
        title: tr("Экспорт профиля Rudex", "Export Rudex Profile"),
        defaultPath: path.join(desktopDir, "rudex-profile-v5.json"),
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!res || res.canceled || !res.filePath) return { ok: false, canceled: true };
      const s = loadStudioSettings();
      const bundle = {
        format: "rudex-profile-v5",
        exportedAt: new Date().toISOString(),
        settings: Object.assign({ locale: getLocale() }, s),
      };
      writeJsonAtomic(res.filePath, bundle);
      return { ok: true, filePath: res.filePath };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "EXPORT_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:import-config-json", async (_event, payload) => {
    try {
      if (!dialog || typeof dialog.showOpenDialog !== "function") return { ok: false, error: "DIALOG_UNAVAILABLE" };
      const opts = payload && typeof payload === "object" ? payload : {};
      const allowSecurityFields = opts.allowSecurityFields === true;
      const parentWin = getFocusedOrFirstWindow();
      const res = await dialog.showOpenDialog(parentWin, {
        title: tr("Импорт профиля Rudex", "Import Rudex Profile"),
        properties: ["openFile"],
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!res || res.canceled || !Array.isArray(res.filePaths) || !res.filePaths[0]) return { ok: false, canceled: true };
      const filePath = res.filePaths[0];
      const st = fs.statSync(filePath);
      if (!st.isFile() || st.size > IMPORT_CONFIG_MAX_BYTES) {
        return { ok: false, error: "FILE_TOO_LARGE", maxBytes: IMPORT_CONFIG_MAX_BYTES, actualBytes: st.size };
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { ok: false, error: "INVALID_PROFILE_FORMAT" };
      }
      const hasEnvelopeFormat = parsed.format === "rudex-profile-v5";
      if (typeof parsed.format === "string" && parsed.format.trim() !== "" && !hasEnvelopeFormat) {
        return { ok: false, error: "INVALID_PROFILE_FORMAT" };
      }
      const hasSettingsObj = Boolean(parsed.settings && typeof parsed.settings === "object" && !Array.isArray(parsed.settings));
      const rawSettings = hasSettingsObj ? parsed.settings : parsed;
      if (!rawSettings || typeof rawSettings !== "object" || Array.isArray(rawSettings)) {
        return { ok: false, error: "INVALID_PROFILE_FORMAT" };
      }
      const hasKnownKey = Object.keys(rawSettings).some((k) => !UNSAFE_PROTO_KEYS.has(k) && KNOWN_IMPORT_SETTINGS_KEYS.has(k));
      if (!hasKnownKey && (!hasEnvelopeFormat || !hasSettingsObj)) {
        return { ok: false, error: "INVALID_PROFILE_FORMAT" };
      }
      const filtered = stripSecuritySensitiveImportFields(rawSettings, { allowSecurityFields });
      const settingsToSave = filtered.settings;
      delete settingsToSave.codexLink; // A settings import must never opt in to external consultation.
      if (!allowSecurityFields && Array.isArray(settingsToSave.settingsPresets)) {
        const curS = loadStudioSettings();
        settingsToSave.settingsPresets = settingsToSave.settingsPresets.map((preset) => {
          if (!preset || typeof preset !== "object" || !preset.snapshot || typeof preset.snapshot !== "object") return preset;
          const snap = Object.assign({}, preset.snapshot);
          snap.pcControl = Object.assign({}, curS.pcControl || DEFAULT_PC_CONTROL);
          snap.phoneControl = Object.assign({}, curS.phoneControl || DEFAULT_PHONE_CONTROL);
          snap.videoEdit = Object.assign({}, curS.videoEdit || DEFAULT_VIDEO_EDIT);
          snap.quotaAutomation = Object.assign({}, curS.quotaAutomation || DEFAULT_QUOTA_AUTOMATION);
          snap.thinkingInRussian = Boolean(curS.thinkingInRussian);
          snap.workLogInRussian = Boolean(curS.workLogInRussian);
          snap.thinkingTranslatorUrl = sanitizeLocalTranslatorUrl(curS.thinkingTranslatorUrl);
          const curOpt = curS.optimization || DEFAULT_OPTIMIZATION;
          const snapOpt = snap.optimization && typeof snap.optimization === "object" && !Array.isArray(snap.optimization)
            ? Object.assign({}, snap.optimization)
            : {};
          for (let oi = 0; oi < IMPORT_CONFIG_SECURITY_OPT_KEYS.length; oi += 1) {
            const ok = IMPORT_CONFIG_SECURITY_OPT_KEYS[oi];
            snapOpt[ok] = curOpt[ok];
          }
          snap.optimization = snapOpt;
          const curLe = curS.liveEditInline || DEFAULT_LIVE_EDIT_INLINE;
          const snapLe = snap.liveEditInline && typeof snap.liveEditInline === "object" && !Array.isArray(snap.liveEditInline)
            ? Object.assign({}, snap.liveEditInline)
            : {};
          for (let li = 0; li < IMPORT_CONFIG_SECURITY_LIVE_EDIT_KEYS.length; li += 1) {
            const lk = IMPORT_CONFIG_SECURITY_LIVE_EDIT_KEYS[li];
            snapLe[lk] = curLe[lk];
          }
          snap.liveEditInline = snapLe;
          return Object.assign({}, preset, { snapshot: snap });
        });
      }
      const clearMissingImportedWallpaper = (appObj, rawAppObj) => {
        if (!appObj || typeof appObj !== "object" || !appObj.wallpaper || typeof appObj.wallpaper !== "object") return appObj;
        const wp = appObj.wallpaper;
        const rawWp = rawAppObj && typeof rawAppObj === "object" && rawAppObj.wallpaper && typeof rawAppObj.wallpaper === "object"
          ? rawAppObj.wallpaper
          : null;
        const hadRawRef = Boolean(rawWp && (rawWp.mediaFile || rawWp.mediaUrl));
        if (!wp.mediaFile && !wp.mediaUrl) {
          if (hadRawRef && (wp.type === "image" || wp.type === "video")) wp.type = "none";
          return appObj;
        }
        const probeUrl = wp.mediaUrl || ("agy-media://local/" + encodeURIComponent(wp.mediaFile));
        if (!resolveSafeMediaFile(probeUrl)) {
          wp.mediaFile = "";
          wp.mediaUrl = "";
          wp.mediaMime = "";
          if (wp.type === "image" || wp.type === "video") wp.type = "none";
        }
        return appObj;
      };
      if (settingsToSave.appearance && typeof settingsToSave.appearance === "object" && !Array.isArray(settingsToSave.appearance)) {
        const rawApp = settingsToSave.appearance;
        settingsToSave.appearance = clearMissingImportedWallpaper(sanitizeAppearance(rawApp), rawApp);
      }
      if (settingsToSave.studioUi && typeof settingsToSave.studioUi === "object" && !Array.isArray(settingsToSave.studioUi)) {
        settingsToSave.studioUi = sanitizeStudioUi(settingsToSave.studioUi);
      }
      if (settingsToSave.limitsWidget && typeof settingsToSave.limitsWidget === "object" && !Array.isArray(settingsToSave.limitsWidget)) {
        settingsToSave.limitsWidget = sanitizeLimitsWidget(settingsToSave.limitsWidget);
      }
      if (settingsToSave.greeting && typeof settingsToSave.greeting === "object" && !Array.isArray(settingsToSave.greeting)) {
        settingsToSave.greeting = sanitizeGreeting(settingsToSave.greeting);
      }
      if (Array.isArray(settingsToSave.appearanceProfiles)) {
        const rawProfs = settingsToSave.appearanceProfiles;
        const validRawProfs = rawProfs.filter((r) => r && typeof r === "object" && typeof r.name === "string" && r.name.trim());
        settingsToSave.appearanceProfiles = sanitizeAppearanceProfiles(rawProfs).map((pr, idx) => {
          const rawMatch = validRawProfs[idx] || null;
          return Object.assign({}, pr, {
            appearance: clearMissingImportedWallpaper(pr.appearance, rawMatch && rawMatch.appearance),
          });
        });
      }
      if (Array.isArray(settingsToSave.settingsPresets)) {
        const rawPresets = settingsToSave.settingsPresets;
        const validRawPresets = rawPresets.filter((r) => r && typeof r === "object" && typeof r.name === "string" && r.name.trim() && r.snapshot && typeof r.snapshot === "object" && !Array.isArray(r.snapshot));
        settingsToSave.settingsPresets = sanitizeSettingsPresets(rawPresets).map((pr, idx) => {
          const rawMatch = validRawPresets[idx] || null;
          return Object.assign({}, pr, {
            snapshot: Object.assign({}, pr.snapshot, {
              appearance: clearMissingImportedWallpaper(
                pr.snapshot.appearance,
                rawMatch && rawMatch.snapshot && rawMatch.snapshot.appearance
              ),
            }),
          });
        });
      }
      const importedLocale = settingsToSave.locale === "en" || settingsToSave.locale === "ru" ? settingsToSave.locale : "";
      const nextSettings = saveStudioSettings(settingsToSave);
      if (!nextSettings) return { ok: false, error: "SETTINGS_WRITE_FAILED" };
      if (importedLocale) {
        setLocale(importedLocale);
      }
      syncAgentProfileFlags(nextSettings);
      syncPcControlRuntime(nextSettings);
      syncPhoneControlRuntime(nextSettings);
      syncVideoEditRuntime(nextSettings);
      syncSshFleetRuntime(nextSettings);
      syncPerfAgentFlag();
      const state = getStudioState(lastActiveChatKey);
      broadcastStudioSettings(state);
      return { ok: true, state, strippedSecurityFields: filtered.strippedSecurityFields };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "IMPORT_FAILED" };
    }
  });
  syncPerfAgentFlag();
  handleTrustedStudioIpc("agy-studio:build-diagnostic-snapshot", (event, payload) => {
    try {
      const rendererSnapshot = payload && typeof payload === "object" && payload.rendererSnapshot !== undefined
        ? payload.rendererSnapshot
        : payload;
      const built = collectLiveDiagnosticPayload(event, rendererSnapshot);
      return {
        ok: true,
        json: built.json,
        fileName: built.fileName,
        byteSize: built.byteSize,
        changedCount: built.changedCount,
        summary: built.summary,
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "DIAG_SNAPSHOT_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:export-diagnostic-snapshot", async (event, payload) => {
    try {
      if (!dialog || typeof dialog.showSaveDialog !== "function") return { ok: false, error: "DIALOG_UNAVAILABLE" };
      const rendererSnapshot = payload && typeof payload === "object" && payload.rendererSnapshot !== undefined
        ? payload.rendererSnapshot
        : payload;
      const built = collectLiveDiagnosticPayload(event, rendererSnapshot);
      let desktopDir = "";
      try { desktopDir = app.getPath("desktop"); } catch {}
      if (!desktopDir || !fs.existsSync(desktopDir)) desktopDir = os.homedir();
      const res = await dialog.showSaveDialog(built.parentWin, {
        title: tr("Сохранить диагностический слепок Rudex", "Save Rudex Diagnostic Snapshot"),
        defaultPath: path.join(desktopDir, built.fileName),
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (!res || res.canceled || !res.filePath) {
        return {
          ok: true,
          canceled: true,
          fileName: built.fileName,
          savedPath: "",
          byteSize: built.byteSize,
          changedCount: built.changedCount,
        };
      }
      writeFileAtomic(res.filePath, built.json);
      return {
        ok: true,
        canceled: false,
        fileName: path.basename(res.filePath),
        savedPath: res.filePath,
        byteSize: built.byteSize,
        changedCount: built.changedCount,
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "DIAG_SNAPSHOT_EXPORT_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:get-cache-diagnostics", () => {
    try {
      const mod = loadPerfCacheMod();
      if (!mod || typeof mod.inspectCacheDiagnostics !== "function") return { ok: false, error: "PERF_MOD_UNAVAILABLE" };
      const s = loadStudioSettings();
      const diag = mod.inspectCacheDiagnostics({
        userDataDir: app.getPath("userData"),
        optimization: s.optimization,
      });
      return { ok: true, diagnostics: diag };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "DIAG_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:clean-caches", () => {
    try {
      const mod = loadPerfCacheMod();
      if (!mod || typeof mod.cleanSafeCaches !== "function") return { ok: false, error: "PERF_MOD_UNAVAILABLE" };
      const userDataDir = app.getPath("userData");
      const cleaned = mod.cleanSafeCaches({ userDataDir, includeChromium: true, includePartitions: true, includeRudexTemp: true });
      const s = loadStudioSettings();
      const diagnostics = mod.inspectCacheDiagnostics({ userDataDir, optimization: s.optimization });
      return { ok: true, cleaned, diagnostics };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "CLEAN_FAILED" };
    }
  });
  handleTrustedStudioIpc("agy-studio:prune-app-storage", () => {
    try {
      const mod = loadPerfCacheMod();
      if (!mod || typeof mod.pruneStaleAppStorage !== "function") return { ok: false, error: "PERF_MOD_UNAVAILABLE" };
      const userDataDir = app.getPath("userData");
      const pruned = mod.pruneStaleAppStorage({ userDataDir, dryRun: false });
      const s = loadStudioSettings();
      const diagnostics = mod.inspectCacheDiagnostics({ userDataDir, optimization: s.optimization });
      return { ok: true, pruned, diagnostics };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "PRUNE_FAILED" };
    }
  });
  if (typeof ipcMain.on === "function") {
    ipcMain.on("agy-studio:get-voice-boot-sync", (event) => {
      try {
        if (globalThis.__RUDEX_DISABLED__ || pluginRemovedLive) {
          if (event) event.returnValue = null;
          return;
        }
        if (!isAllowedStudioIpcEvent(event)) {
          if (event) event.returnValue = null;
          return;
        }
        const s = loadStudioSettings();
        const opt = sanitizeOptimization(s.optimization);
        event.returnValue = {
          optimization: opt,
        };
      } catch {
        if (event) event.returnValue = { optimization: DEFAULT_OPTIMIZATION };
      }
    });
  }
  handleTrustedStudioIpc("agy-studio:trigger-os-summon", async (_event, payload) => {
    const withVoice = Boolean(payload && payload.withVoice);
    return triggerWinPilotSummon(withVoice);
  });
  handleTrustedStudioIpc("agy-studio:pc-engine-status", async () => {
    if (process.platform !== "win32") {
      try {
        const unixCandidates = [
          path.join(getPluginsBaseDir(), "rudex", "skills", "rudex", "pc-engine", "rudex-pc-unix.js"),
          path.join(__dirname, "..", "pc-engine", "rudex-pc-unix.js"),
        ];
        const foundUnix = unixCandidates.find((p) => fs.existsSync(p)) || "";
        if (foundUnix) {
          return { ok: true, engine: "unix-node", platform: process.platform, scriptPath: foundUnix };
        }
        return { ok: false, error: "PC_ENGINE_UNIX_MISSING", platform: process.platform };
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : "PC_STATUS_ERROR" };
      }
    }
    return runRudexPcCli(["--direct", "status"], 2500);
  });
  handleTrustedStudioIpc("agy-studio:pc-test-hud", async (_event, payload) => {
    const rawMsg = payload && typeof payload.text === "string"
      ? payload.text.replace(/[\x00-\x1f\x7f;]+/g, " ").replace(/"/g, "'").replace(/\\/g, "/").replace(/\s+/g, " ").trim().slice(0, 60)
      : "";
    const msg = rawMsg || (isRu() ? "Связь с рабочим столом активна!" : "Desktop link active!");
    return runRudexPcCli(["run", "--script", `hud "${msg}" 2200`], 3500);
  });
  handleTrustedStudioIpc("agy-studio:phone-status", async () => {
    return getPhoneControlStatus();
  });
  handleTrustedStudioIpc("agy-studio:codex-status", async (_event, opts) => getCodexLinkStatus(opts && opts.checkCli === true));
  handleTrustedStudioIpc("agy-studio:codex-open-chat", (_event, opts) => openRudexChat(opts?.thread));
  handleTrustedStudioIpc("agy-studio:video-edit-status", async () => {
    return getVideoEditStatus();
  });
  handleTrustedStudioIpc("agy-studio:ssh-status", async () => {
    try {
      const mod = loadRudexSshMod();
      if (!mod) return { ok: false, error: "SSH_ENGINE_MISSING", platform: process.platform };
      const client = mod.getSshClientInfo();
      const s = loadStudioSettings();
      const ssh = sanitizeSshFleet(s && s.sshFleet);
      const pluginRoot = path.join(getPluginsBaseDir(), "rudex");
      const mcpPath = path.join(pluginRoot, "mcp_config.json");
      let mcpRegistered = false;
      try {
        if (fs.existsSync(mcpPath)) {
          const parsedMcp = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
          mcpRegistered = Boolean(parsedMcp && parsedMcp.mcpServers && parsedMcp.mcpServers.ssh);
        }
      } catch {}
      return {
        ok: Boolean(client && client.ok),
        version: mod.SERVER_VERSION || "1.0.0",
        platform: process.platform,
        sshBin: (client && client.sshBin) || "",
        sshVersion: (client && client.version) || "",
        sshKeygenBin: (client && client.sshKeygenBin) || "",
        supportsAskpassForce: Boolean(client && client.supportsAskpassForce),
        error: client && !client.ok ? (client.error || "SSH_NOT_FOUND") : "",
        enabled: ssh.enabled,
        mcpRegistered,
        attachedCount: ssh.hosts.filter((h) => h.attached !== false).length,
        totalCount: ssh.hosts.length,
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "SSH_STATUS_ERROR" };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-discover", async () => {
    try {
      const mod = loadRudexSshMod();
      if (!mod || typeof mod.discoverSshConfigHosts !== "function") {
        return { ok: false, error: "SSH_ENGINE_MISSING", hosts: [] };
      }
      const s = loadStudioSettings();
      const ssh = sanitizeSshFleet(s && s.sshFleet);
      const disc = mod.discoverSshConfigHosts();
      const configured = new Set(ssh.hosts.map((h) => String(h.sshHost || "").toLowerCase()));
      // Also read Antigravity's native open SSH windows (ssh_windows.json) & recent hosts (strictly read-only!)
      const openWindows = [];
      const openWinSet = new Set();
      try {
        const sshWinsPath = path.join(path.dirname(getStudioSettingsPath()), "ssh_windows.json");
        if (fs.existsSync(sshWinsPath)) {
          const swRaw = JSON.parse(fs.readFileSync(sshWinsPath, "utf8"));
          if (swRaw && Array.isArray(swRaw.windows)) {
            for (const w of swRaw.windows) {
              const wh = w && typeof w.host === "string" ? w.host.trim() : "";
              if (!wh || wh.length > 255 || (typeof mod.isSafeSshToken === "function" && !mod.isSafeSshToken(wh))) continue;
              const wl = wh.toLowerCase();
              if (!openWinSet.has(wl)) {
                openWinSet.add(wl);
                openWindows.push(wh);
              }
            }
          }
        }
      } catch {}
      const recentHosts = [];
      const recentSeen = new Set();
      try {
        const pushRecent = (rawHost, sourceTag) => {
          const hStr = typeof rawHost === "string" ? rawHost.trim() : "";
          if (!hStr || hStr.length > 255 || (typeof mod.isSafeSshToken === "function" && !mod.isSafeSshToken(hStr))) return;
          const low = hStr.toLowerCase();
          if (recentSeen.has(low)) return;
          recentSeen.add(low);
          const meta = typeof mod.suggestHostMeta === "function" ? mod.suggestHostMeta(hStr) : { badge: "VPS", aliases: [] };
          recentHosts.push({
            sshHost: hStr,
            suggestedId: typeof mod.slugifyHostId === "function" ? mod.slugifyHostId(hStr, recentHosts.length + 1) : hStr,
            suggestedBadge: meta.badge || "VPS",
            suggestedAliases: Array.isArray(meta.aliases) ? meta.aliases : [],
            alreadyConfigured: configured.has(low),
            isOpenWindow: openWinSet.has(low),
            source: sourceTag || "recent",
          });
        };
        for (const wh of openWindows) pushRecent(wh, "open-window");
        const appStoragePath = path.join(path.dirname(getStudioSettingsPath()), "app_storage.json");
        if (fs.existsSync(appStoragePath)) {
          const stRaw = JSON.parse(fs.readFileSync(appStoragePath, "utf8"));
          if (stRaw && typeof stRaw["ssh.recentConnections"] === "string") {
            const arr = JSON.parse(stRaw["ssh.recentConnections"]);
            if (Array.isArray(arr)) {
              for (const it of arr) if (it && typeof it.host === "string") pushRecent(it.host, "recent");
            }
          }
          if (stRaw && typeof stRaw["ssh.recentHosts"] === "string") {
            const arr = JSON.parse(stRaw["ssh.recentHosts"]);
            if (Array.isArray(arr)) {
              for (const it of arr) pushRecent(it, "recent");
            }
          }
        }
      } catch {}
      return Object.assign({}, disc, {
        hosts: (disc.hosts || []).map((h) => {
          const low = String(h.sshHost || "").toLowerCase();
          return Object.assign({}, h, {
            alreadyConfigured: configured.has(low),
            isOpenWindow: openWinSet.has(low),
          });
        }),
        recentHosts,
        openWindows,
      });
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "SSH_DISCOVER_ERROR", hosts: [] };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-probe", async (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    let eng = null;
    try {
      const mod = loadRudexSshMod();
      if (!mod || typeof mod.createSshEngine !== "function") {
        return { ok: false, error: "SSH_ENGINE_MISSING", results: [] };
      }
      const s = loadStudioSettings();
      const ssh = sanitizeSshFleet(s && s.sshFleet);
      // Use a temporary one-shot engine so probes cleanly close worker sockets after returning
      const probeCfg = Object.assign({}, ssh, { enabled: true, persistentPool: false });
      eng = mod.createSshEngine({ staticConfig: probeCfg, allowWhenDisabled: true });
      const hostArg = typeof p.host === "string" && p.host.trim() ? p.host.trim() : "all";
      const includeDetached = p.includeDetached === true || hostArg !== "all";
      const timeoutMs = Math.round(clampNum(p.timeoutMs, 2000, 25000, Math.max(8000, (ssh.connectTimeoutSec + 3) * 1000)));
      return await eng.executeTool("ssh_hosts", { action: "status", host: hostArg, include_detached: includeDetached, timeout_ms: timeoutMs });
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "SSH_PROBE_ERROR", results: [] };
    } finally {
      try { if (eng) eng.destroy(); } catch {}
    }
  });
  const withSshStrict = (rawPayload) => {
    const p = rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
      ? Object.assign({}, rawPayload)
      : {};
    const s = loadStudioSettings();
    const ssh = sanitizeSshFleet(s && s.sshFleet);
    p.strictHostKeyChecking = ssh.strictHostKeyChecking;
    return p;
  };
  handleTrustedStudioIpc("agy-studio:ssh-parse-command", async (_event, payload) => {
    try {
      const mod = loadRudexSshMod();
      if (!mod) return { ok: false, error: "SSH_ENGINE_MISSING" };
      if (typeof mod.parseSshConnectionString !== "function") return { ok: false, error: "SSH_ENGINE_OUTDATED" };
      const p = payload && typeof payload === "object" ? payload : {};
      return mod.parseSshConnectionString(typeof p.input === "string" ? p.input : "");
    } catch {
      return { ok: false, error: "SSH_PARSE_ERROR" };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-pairing-init", async (_event, payload) => {
    try {
      const mod = loadRudexSshMod();
      if (!mod) return { ok: false, error: "SSH_ENGINE_MISSING" };
      if (typeof mod.buildSshPairingCommand !== "function") return { ok: false, error: "SSH_ENGINE_OUTDATED" };
      const p = payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
      return mod.buildSshPairingCommand({
        keyName: typeof p.keyName === "string" ? p.keyName : undefined,
        forceRegenerate: p.forceRegenerate === true,
      });
    } catch {
      return { ok: false, error: "SSH_PAIRING_INIT_ERROR" };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-pairing-parse", async (_event, payload) => {
    try {
      const mod = loadRudexSshMod();
      if (!mod) return { ok: false, error: "SSH_ENGINE_MISSING" };
      if (typeof mod.parseSshPairingToken !== "function") return { ok: false, error: "SSH_ENGINE_OUTDATED" };
      const p = payload && typeof payload === "object" ? payload : {};
      const opts = typeof p.expectedNonce === "string" && p.expectedNonce ? { expectedNonce: p.expectedNonce } : {};
      return mod.parseSshPairingToken(typeof p.token === "string" ? p.token : "", opts);
    } catch {
      return { ok: false, error: "SSH_PAIRING_PARSE_ERROR" };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-pairing-complete", async (_event, payload) => {
    try {
      const mod = loadRudexSshMod();
      if (!mod) return { ok: false, error: "SSH_ENGINE_MISSING" };
      if (typeof mod.completeSshPairing !== "function") return { ok: false, error: "SSH_ENGINE_OUTDATED" };
      return await mod.completeSshPairing(withSshStrict(payload));
    } catch {
      return { ok: false, error: "SSH_PAIRING_COMPLETE_ERROR" };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-onboard-password", async (_event, payload) => {
    try {
      const mod = loadRudexSshMod();
      if (!mod) return { ok: false, error: "SSH_ENGINE_MISSING" };
      if (typeof mod.bootstrapSshKeyWithPassword !== "function") return { ok: false, error: "SSH_ENGINE_OUTDATED" };
      return await mod.bootstrapSshKeyWithPassword(withSshStrict(payload), {
        nodeExecPath: resolveWinNodeExeForMcp() || process.execPath,
      });
    } catch {
      return { ok: false, error: "SSH_ONBOARD_PASSWORD_ERROR" };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-onboard-key", async (_event, payload) => {
    try {
      const mod = loadRudexSshMod();
      if (!mod) return { ok: false, error: "SSH_ENGINE_MISSING" };
      if (typeof mod.onboardWithKey !== "function") return { ok: false, error: "SSH_ENGINE_OUTDATED" };
      return await mod.onboardWithKey(withSshStrict(payload));
    } catch {
      return { ok: false, error: "SSH_ONBOARD_KEY_ERROR" };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-pick-key-file", async (event) => {
    try {
      if (!dialog || typeof dialog.showOpenDialog !== "function") {
        return { ok: false, error: "DIALOG_UNAVAILABLE", path: "", canceled: true };
      }
      const sshDir = path.join(os.homedir(), ".ssh");
      const defaultPath = fs.existsSync(sshDir) ? sshDir : os.homedir();
      const parentWin = (event && event.sender ? resolveWindowForWebContents(event.sender) : null) || getFocusedOrFirstWindow() || undefined;
      const dialogOpts = {
        title: isRu() ? "Выберите файл SSH-ключа" : "Select SSH private key file",
        defaultPath,
        properties: ["openFile", "showHiddenFiles"],
      };
      const res = parentWin
        ? await dialog.showOpenDialog(parentWin, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts);
      if (!res || res.canceled || !Array.isArray(res.filePaths) || !res.filePaths[0]) {
        return { ok: true, path: "", canceled: true };
      }
      return { ok: true, path: String(res.filePaths[0]), canceled: false };
    } catch {
      return { ok: false, error: "SSH_PICK_KEY_ERROR", path: "", canceled: true };
    }
  });
  handleTrustedStudioIpc("agy-studio:ssh-get-chat-target", async (_event, payload) => {
    const key = payload && typeof payload.chatKey === "string" ? payload.chatKey : (lastActiveChatKey || "__new__");
    return { ok: true, chatKey: normalizeChatKey(key) || "__new__", target: getSshChatTarget(key) };
  });
  handleTrustedStudioIpc("agy-studio:ssh-set-chat-target", async (_event, payload) => {
    const p = payload && typeof payload === "object" ? payload : {};
    const key = typeof p.chatKey === "string" ? p.chatKey : (lastActiveChatKey || "__new__");
    const clean = setSshChatTarget(key, p.target);
    return { ok: true, chatKey: normalizeChatKey(key) || "__new__", target: clean };
  });
}

const DIAGNOSTIC_MAX_RENDERER_BYTES = 256 * 1024;
const DIAGNOSTIC_MAX_OUTPUT_BYTES = 512 * 1024;
const DIAGNOSTIC_FORBIDDEN_KEY_RE = /(?:password|passwd|passphrase|secret|apikey|token|cookie|authorization|authheader|auth|credential|privatekey|email|remotehost|sshhosts?|remoteaddr|proxyurl|proxy|serial|hostname|username|phone)/i;
const DIAGNOSTIC_ALLOWED_KEY_RE = /^(?:cssTokens|tokenCount|authMode)$/i;
const DIAGNOSTIC_SAFE_FLAG_KEY_RE = /^(?:rudex|jetski\.|voice|dictat|audio|speech|context|sidebar|theme|ui|snow|seasonal|composer|anim|perf|gpu|flag|enable|disable|show|hide|use|layout)/i;
const DIAGNOSTIC_UNSAFE_FLAG_KEY_RE = /(?:token|secret|auth|cookie|email|mail|pass|key|session|cred|user|account|phone|host|addr|url|uri|path|dir|home|serial)/i;

function escapeRegExpLiteral(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function estimateBase64Bytes(b64) {
  const clean = String(b64 || "").replace(/[^A-Za-z0-9+/=]/g, "");
  if (!clean) return 0;
  const pad = clean.endsWith("==") ? 2 : (clean.endsWith("=") ? 1 : 0);
  return Math.max(0, Math.floor((clean.length * 3) / 4) - pad);
}

function redactDiagnosticString(raw, opts) {
  if (raw === null || raw === undefined) return "";
  const o = opts && typeof opts === "object" ? opts : {};
  let out = String(raw);
  if (!out) return "";

  // 1. Strip inline base64 and non-base64 data URLs before path/token passes
  out = out.replace(
    /data:[a-zA-Z0-9.+-]+(?:\/[a-zA-Z0-9.+-]+)?(?:;[a-zA-Z0-9=+./_-]+)*;base64,([A-Za-z0-9+/=\s]+)/gi,
    (_m, b64) => `<data-url redacted ${estimateBase64Bytes(b64)} bytes>`
  );
  out = out.replace(
    /(?<![A-Za-z0-9+.-])data:(?:[a-zA-Z0-9.+-]+(?:\/[a-zA-Z0-9.+-]+)?(?:;[a-zA-Z0-9=+./_-]+)*)?,[^\s"'<>)\r\n]*/gi,
    (m) => {
      const commaIdx = m.indexOf(",");
      const payload = commaIdx >= 0 ? m.slice(commaIdx + 1) : "";
      return `<data-url redacted ${Buffer.byteLength(payload, "utf8")} bytes>`;
    }
  );

  // 1b. Redact inline PEM private keys / certificates (including truncated blocks missing END footer)
  out = out.replace(
    /-----BEGIN [A-Z0-9 ]{2,40}-----[\s\S]*?(?:-----END [A-Z0-9 ]{2,40}-----|$)/g,
    "<pem-redacted>"
  );

  // 2. Replace explicit directories (longest first so nested media/plugin dirs match before homeDir)
  const dirPairs = [
    [o.mediaDir, "<MEDIA>"],
    [o.pluginDir, "<PLUGIN>"],
    [o.appDir, "<APP>"],
    [o.homeDir, "<HOME>"],
  ]
    .filter(([dir]) => typeof dir === "string" && dir.trim().length >= 2)
    .map(([dir, tag]) => [dir.trim().replace(/[\\/]+$/, ""), tag])
    .filter(([dir]) => dir.length >= 2)
    .sort((a, b) => b[0].length - a[0].length);

  for (let i = 0; i < dirPairs.length; i += 1) {
    const [dir, tag] = dirPairs[i];
    const bsDir = dir.replace(/\//g, "\\");
    const variants = Array.from(new Set([bsDir.replace(/\\/g, "\\\\"), dir, dir.replace(/\\/g, "/"), bsDir]));
    const flags = /^[A-Za-z]:/.test(dir) || dir.includes("\\") ? "gi" : "g";
    for (let vi = 0; vi < variants.length; vi += 1) {
      const v = variants[vi];
      if (!v) continue;
      out = out.replace(new RegExp(escapeRegExpLiteral(v), flags), tag);
    }
  }

  // 3. Generic Windows (incl. JSON-escaped and spaced usernames) & POSIX (incl. file:///) user home directories
  out = out.replace(/\b[A-Za-z]:\\\\Users\\\\[^\\/\r\n"'<>|:;,\])]{1,120}(?=\\\\)/gi, "<HOME>");
  out = out.replace(/(?<=['"])[A-Za-z]:\\\\Users\\\\[^\\/\r\n"'<>|:;,\])]{1,120}(?=['"])/gi, "<HOME>");
  out = out.replace(/^[A-Za-z]:\\\\Users\\\\[^\\/\r\n"'<>|:;,\])=]{1,80}$/gi, "<HOME>");
  out = out.replace(/\b[A-Za-z]:\\\\Users\\\\[^\\/\s"'<>|:;,\])]+/gi, "<HOME>");
  out = out.replace(/\b[A-Za-z]:\\Users\\[^\\/\r\n"'<>|:;,\])]{1,120}(?=\\)/gi, "<HOME>");
  out = out.replace(/(?<=['"])[A-Za-z]:\\Users\\[^\\/\r\n"'<>|:;,\])]{1,120}(?=['"])/gi, "<HOME>");
  out = out.replace(/^[A-Za-z]:\\Users\\[^\\/\r\n"'<>|:;,\])=]{1,80}$/gi, "<HOME>");
  out = out.replace(/\b[A-Za-z]:\\Users\\[^\\/\s"'<>|:;,\])]+/gi, "<HOME>");
  out = out.replace(/\b[A-Za-z]:\/Users\/[^\\/\r\n"'<>|:;,\])]{1,120}(?=\/)/gi, "<HOME>");
  out = out.replace(/(?<=['"])[A-Za-z]:\/Users\/[^\\/\r\n"'<>|:;,\])]{1,120}(?=['"])/gi, "<HOME>");
  out = out.replace(/^[A-Za-z]:\/Users\/[^\\/\r\n"'<>|:;,\])=]{1,80}$/gi, "<HOME>");
  out = out.replace(/\b[A-Za-z]:\/Users\/[^\\/\s"'<>|:;,\])]+/gi, "<HOME>");
  out = out.replace(/(^|file:\/\/|[\s"'(=:,;[{])(?:\/Users|\/home)\/[^\\/\r\n"'<>|:;,\])}]{1,120}(?=\/)/g, "$1<HOME>");
  out = out.replace(/(?<=['"])(?:\/Users|\/home)\/[^\\/\r\n"'<>|:;,\])}]{1,120}(?=['"])/g, "<HOME>");
  out = out.replace(/^(?:\/Users|\/home)\/[^\\/\r\n"'<>|:;,\])}=]{1,80}$/g, "<HOME>");
  out = out.replace(/(^|file:\/\/|[\s"'(=:,;[{])(?:\/Users|\/home)\/[^\\/\s"'<>|:;,\])}]+/g, "$1<HOME>");

  // 3a. UNC network shares (JSON-escaped and raw)
  out = out.replace(
    /(?<![A-Za-z0-9_:\\])\\\\\\\\[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}\\\\[A-Za-z0-9.$_-]{1,128}(?:\\\\[^\s"'<>|;,)\]]*)*/g,
    "<unc-path>"
  );
  out = out.replace(
    /(?<![A-Za-z0-9_:\\])\\\\[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}\\[A-Za-z0-9.$_-]{1,128}(?:\\[^\s"'<>|;,)\]]*)*/g,
    "<unc-path>"
  );

  // 3b. URL credentials (including non-TLD intranet hosts) and secret query parameters
  out = out.replace(/(\b[a-zA-Z][a-zA-Z0-9+.-]{1,15}:\/\/)([^\/\s:@"'<>?#]{1,128})(?::([^\/\s@"'<>?#]{1,256}))?@/g, "$1<redacted>@");
  out = out.replace(
    /([?&](?:access_token|refresh_token|id_token|api[-_]?key|bootstrap_?token|bootstrap|x-amz-signature|token|sig|signature|code|secret|password|passwd|auth|key|session|jwt)=)([^&#\s"'<>]*)/gi,
    "$1<redacted>"
  );

  // 4. SSH/SCP/SFTP command targets (e.g. "ssh -i key -p 2222 user@host", "scp f user@host:/srv/app", "sftp user@host:dir")
  out = out.replace(
    /\b(ssh|scp|sftp)\b([^\r\n;|&"'`]{0,160}?)\b[A-Za-z0-9._-]{1,64}@(?:[A-Za-z0-9._-]+|\[[0-9a-fA-F:]+\])(?::[^\s"'`<>|;&)]*)?/gi,
    "$1 <redacted-target>"
  );
  out = out.replace(
    /(?<![A-Za-z0-9._%+-/:])[A-Za-z0-9._-]{1,64}@(?:[A-Za-z0-9._-]+|\[[0-9a-fA-F:]+\]):(?:\/|~\/|\.\.?\/|[A-Za-z0-9._-][^\s"'`<>|;&)]*)/g,
    "<redacted-target>"
  );

  // 5. Auth/Cookie headers, JWTs, common API tokens, and inline key=value secrets
  out = out.replace(/\b((?:Bearer|Basic|Token)\s+)[A-Za-z0-9\-._~+/]+=*/gi, "$1<token>");
  out = out.replace(/\b((?:Set-)?Cookie\s*:\s*)[^\r\n]+/gi, "$1<redacted>");
  out = out.replace(/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g, "<jwt>");
  out = out.replace(
    /\b(?:sk(?:-(?:proj-|live-|test-|ant-)?|_(?:live|test)_)[A-Za-z0-9_-]{10,}|rk_(?:live|test)_[A-Za-z0-9_-]{10,}|gh[pousr]_[A-Za-z0-9_]{12,}|github_pat_[A-Za-z0-9_]{16,}|glpat-[A-Za-z0-9_-]{12,}|npm_[A-Za-z0-9]{16,}|hf_[A-Za-z0-9]{16,}|pypi-[A-Za-z0-9_-]{16,}|SG\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{16,}|ya29\.[0-9A-Za-z._-]{12,}|xox[baprs]-[0-9A-Za-z-]{10,}|(?:AKIA|ASIA)[0-9A-Z]{16}|\d{8,10}:[A-Za-z0-9_-]{35})\b/g,
    "<token>"
  );
  out = out.replace(/\bRDXVPS1:[A-Za-z0-9+/=_-]+(?![A-Za-z0-9+/=_-])/g, "<token>");
  out = out.replace(
    /(?<![A-Za-z0-9])((?:[A-Za-z0-9_-]*?)(?:password|passwd|passphrase|secret|api[-_]?key|private[-_]?key|access[-_]?token|auth[-_]?token|refresh[-_]?token|session[-_]?token|token)(?:[_-][A-Za-z0-9_-]+)?)["']?(\s*[:=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;}"'\]]+)/gi,
    "$1$2<redacted>"
  );

  // 6. Email addresses
  out = out.replace(/\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,128}\.[A-Za-z]{2,24}\b/g, "<email>");

  // 7. IPv4 addresses (preserve 127.0.0.1 and 0.0.0.0 loopback/unspecified)
  out = out.replace(
    /(?<![0-9.])((?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})(?![0-9.])/g,
    (ip) => (ip === "127.0.0.1" || ip === "0.0.0.0" ? ip : "<ip>")
  );

  // 8. IPv6 literals (bracketed or multi-segment/compressed; preserve ::1 and ::, ignore ISO timestamps)
  out = out.replace(/\[([0-9a-fA-F]{0,4}(?::[0-9a-fA-F]{0,4}){2,7}(?:%[^\]]+)?)\]/g, (full, inner) => {
    const bare = inner.split("%")[0].toLowerCase();
    return bare === "::1" || bare === "::" ? full : "[<ipv6>]";
  });
  out = out.replace(
    /(?<![0-9a-fA-F:])((?:[0-9a-fA-F]{1,4}:){3,7}[0-9a-fA-F]{1,4}|(?:[0-9a-fA-F]{1,4}:){1,6}:(?:[0-9a-fA-F]{1,4}:?){0,5}|::(?:[0-9a-fA-F]{1,4}:){0,5}[0-9a-fA-F]{1,4})(?![0-9a-fA-F:])/g,
    (ip) => {
      const lower = ip.toLowerCase();
      return lower === "::1" || lower === "::" ? ip : "<ipv6>";
    }
  );

  const maxLen = typeof o.maxLen === "number" && o.maxLen > 0 ? Math.floor(o.maxLen) : 0;
  if (maxLen > 0 && out.length > maxLen) {
    out = out.slice(0, maxLen) + "…[truncated]";
  }
  return out;
}

function sanitizeDiagnosticValue(val, redactOpts, depth, budget) {
  const d = typeof depth === "number" ? depth : 0;
  const b = budget || { nodes: 0, maxNodes: 4000 };
  if (val === null || val === undefined) return null;
  const t = typeof val;
  if (t === "boolean") return val;
  if (t === "number") return Number.isFinite(val) ? val : null;
  if (t === "string") {
    return redactDiagnosticString(val, Object.assign({ maxLen: 600 }, redactOpts));
  }
  if (d >= 10 || b.nodes >= b.maxNodes) return "[truncated]";
  b.nodes += 1;
  if (Array.isArray(val)) {
    const out = [];
    const lim = Math.min(val.length, 80);
    for (let i = 0; i < lim && b.nodes < b.maxNodes; i += 1) {
      out.push(sanitizeDiagnosticValue(val[i], redactOpts, d + 1, b));
    }
    return out;
  }
  if (t === "object") {
    const out = {};
    const keys = Object.keys(val);
    let kept = 0;
    for (let i = 0; i < keys.length && kept < 100 && b.nodes < b.maxNodes; i += 1) {
      const k = keys[i];
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (!DIAGNOSTIC_ALLOWED_KEY_RE.test(k) && DIAGNOSTIC_FORBIDDEN_KEY_RE.test(k.replace(/[-_]/g, ""))) continue;
      const safeKey = redactDiagnosticString(k, Object.assign({ maxLen: 120 }, redactOpts));
      out[safeKey] = sanitizeDiagnosticValue(val[k], redactOpts, d + 1, b);
      kept += 1;
    }
    return out;
  }
  return null;
}

function sanitizeUrlOriginOnly(rawUrl, redactOpts) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return redactDiagnosticString(`${u.protocol}//${u.host}`, redactOpts);
  } catch {
    return "";
  }
}

function extractSafeExtFromRef(ref, mime) {
  const s = String(ref || "").trim();
  if (s) {
    const noQuery = s.split(/[?#]/)[0];
    const parts = noQuery.split(/[\\/]/);
    const base = parts[parts.length - 1] || "";
    const m = /(\.[a-zA-Z0-9]{1,8})$/.exec(base);
    if (m) return m[1].toLowerCase();
  }
  const mm = String(mime || "").split(";")[0].trim().toLowerCase();
  const mimeMap = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
    "image/bmp": ".bmp",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
  };
  return mimeMap[mm] || "";
}

function sanitizeWallpaperForDiagnostic(normWp, rawWp, mediaDir, redactOpts) {
  const base = Object.assign({}, DEFAULT_APPEARANCE.wallpaper, normWp && typeof normWp === "object" ? normWp : {});
  const raw = rawWp && typeof rawWp === "object" ? rawWp : {};
  const rawUrl = typeof raw.mediaUrl === "string" && raw.mediaUrl.trim() ? raw.mediaUrl.trim() : String(base.mediaUrl || "").trim();
  const rawFile = typeof raw.mediaFile === "string" && raw.mediaFile.trim() ? raw.mediaFile.trim() : String(base.mediaFile || "").trim();

  const dataMatch = /^data:([^;,]+)?(?:;[^,]*)?;base64,([\s\S]*)$/i.exec(rawUrl);
  const detectedMime = (dataMatch && dataMatch[1] ? dataMatch[1].trim().toLowerCase() : "") || String(base.mediaMime || "").trim().toLowerCase();
  const ext = extractSafeExtFromRef(rawFile || (dataMatch ? "" : rawUrl), detectedMime);

  let safeMediaUrl = "";
  if (dataMatch) {
    safeMediaUrl = `<data-url redacted ${estimateBase64Bytes(dataMatch[2])} bytes>`;
  } else if (rawUrl) {
    if (/^(?:rudex-media|agy-media):\/\//i.test(rawUrl)) {
      const scheme = rawUrl.slice(0, rawUrl.indexOf("://")).toLowerCase();
      safeMediaUrl = `${scheme}://local/<redacted${ext}>`;
    } else {
      safeMediaUrl = ext ? `<redacted${ext}>` : "<redacted>";
    }
  }

  let safeMediaFile = "";
  let fileExists = false;
  let fileSizeBytes = null;
  if (rawFile) {
    const segs = rawFile.split(/[\\/]/).filter(Boolean);
    const leaf = segs.length > 0 ? segs[segs.length - 1] : "";
    const fileExt = extractSafeExtFromRef(leaf, detectedMime) || ext;
    safeMediaFile = leaf ? `<redacted${fileExt}>` : "";
    if (
      typeof mediaDir === "string" &&
      mediaDir.trim() &&
      leaf === rawFile &&
      !leaf.includes("..") &&
      SAFE_MEDIA_FILE_RE.test(leaf)
    ) {
      try {
        const rootDir = path.resolve(mediaDir);
        const fullPath = path.resolve(rootDir, leaf);
        if (fullPath.startsWith(rootDir + path.sep)) {
          const lst = fs.lstatSync(fullPath);
          if (!lst.isSymbolicLink() && lst.isFile()) {
            const realRoot = fs.realpathSync(rootDir);
            const realFile = fs.realpathSync(fullPath);
            if (isPathWithinCanonicalDir(realFile, realRoot) && realFile !== realRoot) {
              fileExists = true;
              fileSizeBytes = lst.size;
            }
          }
        }
      } catch {}
    }
  }

  const out = Object.assign({}, base, {
    mediaFile: safeMediaFile,
    mediaUrl: safeMediaUrl,
    ext,
    hasMediaFile: Boolean(rawFile || rawUrl),
    fileExists,
    fileSizeBytes,
  });
  if (raw.mesh !== undefined && out.mesh === undefined) {
    out.mesh = sanitizeDiagnosticValue(raw.mesh, redactOpts, 0, { nodes: 0, maxNodes: 80 });
  }
  return out;
}

function countCollectionField(val) {
  if (typeof val === "number" && Number.isFinite(val)) return Math.max(0, Math.floor(val));
  let target = val;
  if (typeof target === "string" && target.trim()) {
    try { target = JSON.parse(target); } catch { return 0; }
  }
  if (Array.isArray(target)) return target.length;
  if (target && typeof target === "object") return Object.keys(target).length;
  return 0;
}

function sanitizeStorageFlagsForDiagnostic(storageInfo, redactOpts) {
  const src = storageInfo && typeof storageInfo === "object" && !Array.isArray(storageInfo) ? storageInfo : {};
  let sidebarWidth = null;
  const rawSw = src.sidebarWidth;
  if (typeof rawSw === "number" && Number.isFinite(rawSw)) sidebarWidth = Math.round(rawSw);
  else if (typeof rawSw === "string" && /^\s*\d+(?:\.\d+)?\s*$/.test(rawSw)) sidebarWidth = Math.round(Number(rawSw));

  const collapsedSectionsCount = src.collapsedSectionsCount !== undefined
    ? countCollectionField(src.collapsedSectionsCount)
    : countCollectionField(src.collapsedSections);
  const collapsedHeadersCount = src.collapsedHeadersCount !== undefined
    ? countCollectionField(src.collapsedHeadersCount)
    : countCollectionField(src.collapsedHeaders);

  let rawFlags = src.customFlagOverrides !== undefined ? src.customFlagOverrides : src[VOICE_FLAG_STORAGE_KEY];
  if (typeof rawFlags === "string" && rawFlags.trim()) {
    try { rawFlags = JSON.parse(rawFlags); } catch { rawFlags = null; }
  }
  const safeFlags = {};
  let totalKeysCount = 0;
  if (rawFlags && typeof rawFlags === "object" && !Array.isArray(rawFlags)) {
    const keys = Object.keys(rawFlags);
    totalKeysCount = keys.length;
    let kept = 0;
    for (let i = 0; i < keys.length && kept < 30; i += 1) {
      const k = keys[i];
      if (!k || k.length > 80) continue;
      if (DIAGNOSTIC_UNSAFE_FLAG_KEY_RE.test(k)) continue;
      if (!DIAGNOSTIC_SAFE_FLAG_KEY_RE.test(k)) continue;
      const v = rawFlags[k];
      if (typeof v === "boolean") {
        safeFlags[redactDiagnosticString(k, Object.assign({ maxLen: 80 }, redactOpts))] = v;
        kept += 1;
      }
    }
  }
  return {
    sidebarWidth,
    collapsedSectionsCount,
    collapsedHeadersCount,
    customFlagOverrides: {
      totalKeysCount,
      flags: safeFlags,
    },
  };
}

function sanitizeSettingsForDiagnostic(rawSettings, mediaDir, redactOpts) {
  const raw = rawSettings && typeof rawSettings === "object" && !Array.isArray(rawSettings) ? rawSettings : {};
  const norm = sanitizeStudioSettings(raw);
  const rawApp = raw.appearance && typeof raw.appearance === "object" && !Array.isArray(raw.appearance) ? raw.appearance : {};
  const rawWp = rawApp.wallpaper && typeof rawApp.wallpaper === "object" && !Array.isArray(rawApp.wallpaper) ? rawApp.wallpaper : {};
  const rawGreeting = raw.greeting && typeof raw.greeting === "object" && !Array.isArray(raw.greeting) ? raw.greeting : {};
  const rawOpt = raw.optimization && typeof raw.optimization === "object" && !Array.isArray(raw.optimization) ? raw.optimization : {};
  const rawSsh = raw.sshFleet && typeof raw.sshFleet === "object" && !Array.isArray(raw.sshFleet) ? raw.sshFleet : {};
  const rawAutoCont = raw.autoContinue && typeof raw.autoContinue === "object" && !Array.isArray(raw.autoContinue) ? raw.autoContinue : null;
  const rawNotif = raw.notifications && typeof raw.notifications === "object" && !Array.isArray(raw.notifications) ? raw.notifications : null;

  const scrubDiagnosticSelector = (rawSelector) =>
    String(rawSelector || "").replace(
      /([a-zA-Z0-9_:-]+)(\s*[~|^$*]?=\s*)(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)')/g,
      (full, attr, op, dq, sq) => {
        const val = dq !== undefined ? dq : sq;
        if (attr.toLowerCase() === "data-testid" && /^[a-zA-Z0-9._:-]{1,64}$/.test(val)) {
          return full;
        }
        return `${attr}${op}"<redacted>"`;
      }
    );
  const safeOverrides = (Array.isArray(norm.appearance.elementOverrides) ? norm.appearance.elementOverrides : [])
    .slice(0, 80)
    .map((ov) => ({
      id: redactDiagnosticString(ov.id || "", Object.assign({ maxLen: 64 }, redactOpts)),
      name: redactDiagnosticString(ov.name || "", Object.assign({ maxLen: 60 }, redactOpts)),
      selector: redactDiagnosticString(scrubDiagnosticSelector(ov.selector || ""), Object.assign({ maxLen: 400 }, redactOpts)),
      zone: redactDiagnosticString(ov.zone || "", Object.assign({ maxLen: 48 }, redactOpts)),
      scope: ov.scope || "exact",
      enabled: ov.enabled !== false,
      styles: sanitizeDiagnosticValue(ov.styles || {}, redactOpts, 0, { nodes: 0, maxNodes: 80 }),
    }));

  const safeAppearance = Object.assign({}, norm.appearance, {
    wallpaper: sanitizeWallpaperForDiagnostic(norm.appearance.wallpaper, rawWp, mediaDir, redactOpts),
    elementOverrides: safeOverrides,
  });

  const rawLabels = Array.isArray(raw.customLabels) ? raw.customLabels : [];
  const usedRawLabelIdx = new Set();
  const findMatchingRawLabel = (it) => {
    for (let j = 0; j < rawLabels.length; j += 1) {
      if (usedRawLabelIdx.has(j)) continue;
      const cand = rawLabels[j];
      if (!cand || typeof cand !== "object") continue;
      if (it.id && cand.id === it.id) {
        usedRawLabelIdx.add(j);
        return cand;
      }
    }
    for (let j = 0; j < rawLabels.length; j += 1) {
      if (usedRawLabelIdx.has(j)) continue;
      const cand = rawLabels[j];
      if (!cand || typeof cand !== "object") continue;
      const cm = typeof cand.match === "string" ? cand.match.trim() : "";
      const cl = typeof cand.label === "string" ? cand.label.trim() : "";
      if (cm === it.match && cl === it.label) {
        usedRawLabelIdx.add(j);
        return cand;
      }
    }
    return null;
  };
  const labelEntries = [];
  for (let i = 0; i < norm.customLabels.length && labelEntries.length < 60; i += 1) {
    const it = norm.customLabels[i];
    const rIt = findMatchingRawLabel(it);
    labelEntries.push({
      matchLen: it.match.length,
      replaceLen: it.label.length,
      hasCustomStyle: Boolean(rIt && (rIt.hasCustomStyle || rIt.style || rIt.color || rIt.bg)),
      scope: (rIt && typeof rIt.scope === "string" ? rIt.scope.slice(0, 24) : "") || it.matchType || "exact",
      enabled: it.enabled !== false,
    });
  }

  const rawTranslatorUrl =
    (typeof rawOpt.thinkingTranslatorUrl === "string" && rawOpt.thinkingTranslatorUrl.trim())
      ? rawOpt.thinkingTranslatorUrl
      : (typeof raw.thinkingTranslatorUrl === "string" ? raw.thinkingTranslatorUrl : norm.thinkingTranslatorUrl);
  const safeTranslatorOrigin = sanitizeUrlOriginOnly(rawTranslatorUrl, redactOpts);
  const safeOptimization = Object.assign({}, norm.optimization);
  if (rawOpt.thinkingTranslatorUrl !== undefined || safeTranslatorOrigin) {
    safeOptimization.thinkingTranslatorUrl = safeTranslatorOrigin;
  }

  const notifications = {
    notifyOnReset: rawNotif && typeof rawNotif.notifyOnReset === "boolean" ? rawNotif.notifyOnReset : Boolean(norm.quotaAutomation.notifyOnReset),
    notifyWhenClosed: rawNotif && typeof rawNotif.notifyWhenClosed === "boolean" ? rawNotif.notifyWhenClosed : Boolean(norm.quotaAutomation.notifyWhenClosed),
    notifySound: rawNotif && typeof rawNotif.notifySound === "boolean" ? rawNotif.notifySound : Boolean(norm.quotaAutomation.notifySound),
  };

  const autoContinue = {
    enabled: typeof raw.autoContinue === "boolean"
      ? raw.autoContinue
      : (rawAutoCont && typeof rawAutoCont.enabled === "boolean" ? rawAutoCont.enabled : Boolean(norm.quotaAutomation.autoContinueEnabled)),
    scope: rawAutoCont && VALID_AUTO_CONTINUE_SCOPES.has(rawAutoCont.scope) ? rawAutoCont.scope : norm.quotaAutomation.autoContinueScope,
    retryFirst: rawAutoCont && typeof rawAutoCont.retryFirst === "boolean" ? rawAutoCont.retryFirst : Boolean(norm.quotaAutomation.autoContinueRetryFirst),
    chatKeysCount: Array.isArray(norm.quotaAutomation.autoContinueChatKeys) ? norm.quotaAutomation.autoContinueChatKeys.length : 0,
    hasCustomPrompt: Boolean(norm.quotaAutomation.autoContinuePrompt && norm.quotaAutomation.autoContinuePrompt.trim()),
  };

  const sshHostCount = Array.isArray(rawSsh.hosts)
    ? rawSsh.hosts.filter((h) => h && typeof h === "object").length
    : (Array.isArray(norm.sshFleet.hosts) ? norm.sshFleet.hosts.length : 0);

  return {
    appearance: safeAppearance,
    customLabels: {
      count: norm.customLabels.length,
      entries: labelEntries,
    },
    studioUi: sanitizeDiagnosticValue(norm.studioUi, redactOpts, 0, { nodes: 0, maxNodes: 80 }),
    miniFields: Object.assign({}, norm.miniFields),
    limitsWidget: sanitizeDiagnosticValue(norm.limitsWidget, redactOpts, 0, { nodes: 0, maxNodes: 80 }),
    optimization: sanitizeDiagnosticValue(safeOptimization, redactOpts, 0, { nodes: 0, maxNodes: 120 }),
    liveEditInline: Object.assign({}, norm.liveEditInline),
    panelEnabled: norm.panelEnabled,
    pinned: norm.pinned,
    dockPosition: norm.dockPosition,
    viewMode: norm.viewMode,
    widgetMode: typeof raw.widgetMode === "string" && (raw.widgetMode === "mini" || raw.widgetMode === "medium" || raw.widgetMode === "large")
      ? raw.widgetMode
      : norm.viewMode,
    layoutMode: norm.layoutMode,
    floatX: norm.floatX,
    floatY: norm.floatY,
    zenMode: norm.zenMode,
    composerDraftsEnabled: norm.composerDraftsEnabled,
    inputHistoryEnabled: norm.inputHistoryEnabled,
    autoCheckUpdates: norm.autoCheckUpdates,
    autoInstallUpdates: norm.autoInstallUpdates,
    quickStartDismissed: norm.quickStartDismissed,
    thinkingInRussian: norm.thinkingInRussian,
    workLogInRussian: norm.workLogInRussian,
    thinkingTranslatorUrl: safeTranslatorOrigin,
    autoContinue,
    notifications,
    greeting: {
      enabled: Boolean(norm.greeting.enabled),
      mode: norm.greeting.mode,
      hasCustomTitle: Boolean((typeof rawGreeting.title === "string" && rawGreeting.title.trim()) || norm.greeting.title.trim()),
      hasCustomSubtitle: Boolean((typeof rawGreeting.subtitle === "string" && rawGreeting.subtitle.trim()) || norm.greeting.subtitle.trim()),
      hasCustomDisplayName: Boolean((typeof rawGreeting.displayName === "string" && rawGreeting.displayName.trim()) || norm.greeting.displayName.trim()),
      hasCustomPlaceholder: Boolean((typeof rawGreeting.placeholder === "string" && rawGreeting.placeholder.trim()) || norm.greeting.placeholder.trim()),
    },
    appearanceProfilesCount: norm.appearanceProfiles.length,
    appearanceProfiles: norm.appearanceProfiles.slice(0, 30).map((pr) => ({
      id: redactDiagnosticString(pr.id || "", Object.assign({ maxLen: 48 }, redactOpts)),
      presetId: (pr.appearance && pr.appearance.presetId) || "",
      wallpaperType: (pr.appearance && pr.appearance.wallpaper && pr.appearance.wallpaper.type) || "none",
      uiStylePreset: (pr.appearance && pr.appearance.uiStyle && pr.appearance.uiStyle.preset) || "antigravity",
    })),
    settingsPresetsCount: norm.settingsPresets.length,
    settingsPresets: norm.settingsPresets.slice(0, 30).map((pr) => ({
      id: redactDiagnosticString(pr.id || "", Object.assign({ maxLen: 64 }, redactOpts)),
      dockPosition: (pr.snapshot && pr.snapshot.dockPosition) || "",
      widgetMode: (pr.snapshot && pr.snapshot.viewMode) || "",
      presetId: (pr.snapshot && pr.snapshot.appearance && pr.snapshot.appearance.presetId) || "",
    })),
    engines: {
      pcControl: {
        enabled: Boolean(norm.pcControl && norm.pcControl.enabled),
        allowHostShell: Boolean(norm.pcControl && norm.pcControl.allowHostShell),
      },
      phoneControl: {
        enabled: Boolean(norm.phoneControl && norm.phoneControl.enabled),
        readOnly: Boolean(norm.phoneControl && norm.phoneControl.readOnly),
        autoInjectHint: Boolean(norm.phoneControl && norm.phoneControl.autoInjectHint),
      },
      codexLink: norm.codexLink === true,
      videoEdit: {
        enabled: Boolean(norm.videoEdit && norm.videoEdit.enabled),
        enableNb3Layers: Boolean(norm.videoEdit && norm.videoEdit.enableNb3Layers !== false),
      },
      sshFleet: {
        enabled: Boolean(norm.sshFleet && norm.sshFleet.enabled),
        hostCount: Number(sshHostCount) || 0,
      },
    },
  };
}

const DIAGNOSTIC_DIFF_ROOT_KEYS = [
  "appearance",
  "studioUi",
  "miniFields",
  "limitsWidget",
  "optimization",
  "liveEditInline",
  "dockPosition",
  "widgetMode",
  "viewMode",
  "layoutMode",
  "panelEnabled",
  "pinned",
  "floatX",
  "floatY",
  "composerDraftsEnabled",
  "thinkingInRussian",
  "workLogInRussian",
  "thinkingTranslatorUrl",
  "autoContinue",
  "notifications",
  "greeting",
  "zenMode",
  "engines",
];

function computeDiagnosticDiffs(currentSettings, defaultSettings) {
  const diffs = [];
  const isPlainObj = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v));
  const walk = (prefix, cur, def, depth) => {
    if (diffs.length >= 250) return;
    if (cur === def) return;
    if (Array.isArray(cur) || Array.isArray(def)) {
      const cVal = Array.isArray(cur) ? cur.slice(0, 40) : cur;
      const dVal = Array.isArray(def) ? def.slice(0, 40) : def;
      if (JSON.stringify(cVal) !== JSON.stringify(dVal)) {
        diffs.push({ path: prefix, value: cVal, default: dVal });
      }
      return;
    }
    if (isPlainObj(cur) && isPlainObj(def) && depth < 6) {
      const keys = Array.from(new Set(Object.keys(cur).concat(Object.keys(def)))).sort();
      for (let i = 0; i < keys.length && diffs.length < 250; i += 1) {
        const k = keys[i];
        const nextPath = prefix ? `${prefix}.${k}` : k;
        walk(nextPath, cur[k], def[k], depth + 1);
      }
      return;
    }
    if (cur !== def) {
      diffs.push({
        path: prefix,
        value: cur === undefined ? null : cur,
        default: def === undefined ? null : def,
      });
    }
  };
  for (let i = 0; i < DIAGNOSTIC_DIFF_ROOT_KEYS.length; i += 1) {
    const key = DIAGNOSTIC_DIFF_ROOT_KEYS[i];
    walk(key, currentSettings[key], defaultSettings[key], 0);
  }
  diffs.sort((a, b) => (a.path < b.path ? -1 : (a.path > b.path ? 1 : 0)));
  return diffs;
}

function buildDiagnosticSnapshot(input) {
  const opts = input && typeof input === "object" ? input : {};
  const redactOpts = {
    homeDir: typeof opts.homeDir === "string" ? opts.homeDir : "",
    appDir: typeof opts.appDir === "string" ? opts.appDir : "",
    pluginDir: typeof opts.pluginDir === "string" ? opts.pluginDir : "",
    mediaDir: typeof opts.mediaDir === "string" ? opts.mediaDir : "",
  };
  const pm = opts.patchMeta && typeof opts.patchMeta === "object" && !Array.isArray(opts.patchMeta) ? opts.patchMeta : {};
  const rawWarnings = Array.isArray(pm.warnings) ? pm.warnings : [];
  const safePatchMeta = {
    version: typeof pm.version === "string" ? pm.version.slice(0, 32) : "",
    commitShort: typeof pm.commitShort === "string" ? pm.commitShort.slice(0, 16) : "",
    appVersion: typeof pm.appVersion === "string" ? pm.appVersion.slice(0, 48) : "",
    electronVersion: typeof pm.electronVersion === "string" ? pm.electronVersion.slice(0, 32) : "",
    patchedAt: typeof pm.patchedAt === "string" ? pm.patchedAt.slice(0, 48) : "",
    managedByPlugin: typeof pm.managedByPlugin === "boolean" ? pm.managedByPlugin : null,
    patchedFilesCount: typeof pm.patchedFilesCount === "number" && Number.isFinite(pm.patchedFilesCount)
      ? Math.max(0, Math.floor(pm.patchedFilesCount))
      : (Array.isArray(pm.patchedFiles) ? pm.patchedFiles.length : 0),
    warningsCount: typeof pm.warningsCount === "number" && Number.isFinite(pm.warningsCount)
      ? Math.max(0, Math.floor(pm.warningsCount))
      : rawWarnings.length,
    warnings: rawWarnings.slice(0, 20).map((w) => redactDiagnosticString(w, Object.assign({ maxLen: 240 }, redactOpts))),
  };
  const version = String(opts.version || safePatchMeta.version || "");
  const commitShort = String(opts.commitShort || safePatchMeta.commitShort || "");
  const locale = opts.locale === "en" ? "en" : "ru";

  const wi = opts.windowInfo && typeof opts.windowInfo === "object" ? opts.windowInfo : {};
  const numOrNull = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const windowSummary = {
    width: numOrNull(wi.width),
    height: numOrNull(wi.height),
    x: numOrNull(wi.x),
    y: numOrNull(wi.y),
    maximized: typeof wi.maximized === "boolean" ? wi.maximized : null,
    fullScreen: typeof wi.fullScreen === "boolean" ? wi.fullScreen : null,
    scaleFactor: numOrNull(wi.scaleFactor),
    zoomFactor: numOrNull(wi.zoomFactor),
    nativeDark: typeof wi.nativeDark === "boolean" ? wi.nativeDark : null,
  };

  const safeSettings = sanitizeSettingsForDiagnostic(opts.settings, redactOpts.mediaDir, redactOpts);
  const safeDefaults = sanitizeSettingsForDiagnostic(opts.defaults, "", redactOpts);
  const changedFromDefaults = computeDiagnosticDiffs(safeSettings, safeDefaults);

  const rawRenderer = opts.rendererSnapshot && typeof opts.rendererSnapshot === "object" && !Array.isArray(opts.rendererSnapshot)
    ? opts.rendererSnapshot
    : null;
  const rawErrors = rawRenderer && Array.isArray(rawRenderer.rendererErrors) ? rawRenderer.rendererErrors : [];
  const rendererErrors = rawErrors.slice(-20).map((entry) => {
    if (entry && typeof entry === "object") {
      return {
        ts: typeof entry.ts === "string" ? entry.ts.slice(0, 40) : "",
        source: redactDiagnosticString(entry.source || "rudex", Object.assign({ maxLen: 64 }, redactOpts)),
        message: redactDiagnosticString(entry.message || "", Object.assign({ maxLen: 300 }, redactOpts)),
      };
    }
    return {
      ts: "",
      source: "rudex",
      message: redactDiagnosticString(entry, Object.assign({ maxLen: 300 }, redactOpts)),
    };
  });

  let safeRuntime = null;
  if (rawRenderer) {
    const rendererCopy = Object.assign({}, rawRenderer);
    delete rendererCopy.rendererErrors;
    safeRuntime = sanitizeDiagnosticValue(rendererCopy, redactOpts, 0, { nodes: 0, maxNodes: 4000 });
  }

  let repatchLines = [];
  if (Array.isArray(opts.repatchLogTail)) {
    repatchLines = opts.repatchLogTail;
  } else if (typeof opts.repatchLogTail === "string" && opts.repatchLogTail) {
    repatchLines = opts.repatchLogTail.split(/\r?\n/);
  }
  const repatchLogTail = repatchLines
    .filter((l) => typeof l === "string" && l.length > 0)
    .slice(-15)
    .map((l) => redactDiagnosticString(l, Object.assign({ maxLen: 400 }, redactOpts)));

  const snapshot = {
    schemaVersion: 1,
    kind: "rudex-diagnostic-snapshot",
    generatedAt: new Date().toISOString(),
    rudex: {
      version,
      commitShort,
      locale,
      patchMeta: safePatchMeta,
    },
    environment: {
      os: {
        platform: os.platform(),
        release: os.release(),
        arch: os.arch(),
      },
      window: windowSummary,
    },
    storageFlags: sanitizeStorageFlagsForDiagnostic(opts.storageInfo, redactOpts),
    changedFromDefaults,
    settings: safeSettings,
    runtime: safeRuntime,
    logs: {
      repatchLogTail,
      rendererErrors,
    },
  };
  if (opts.mcpStatus && typeof opts.mcpStatus === "object") {
    snapshot.mcpStatus = sanitizeDiagnosticValue(opts.mcpStatus, redactOpts, 0, { nodes: 0, maxNodes: 120 });
  }
  return snapshot;
}

function readTailLinesSafe(filePath, maxLines, maxReadBytes) {
  try {
    if (!filePath) return [];
    const fd = fs.openSync(filePath, "r");
    try {
      const st = fs.fstatSync(fd);
      if (!st.isFile() || st.size <= 0) return [];
      const cap = Math.min(st.size, maxReadBytes || 32768);
      const startPos = Math.max(0, st.size - cap);
      const buf = Buffer.alloc(cap);
      let totalRead = 0;
      while (totalRead < cap) {
        const n = fs.readSync(fd, buf, totalRead, cap - totalRead, startPos + totalRead);
        if (n <= 0) break;
        totalRead += n;
      }
      if (totalRead <= 0) return [];
      return buf.subarray(0, totalRead).toString("utf8").split(/\r?\n/).filter(Boolean).slice(-(maxLines || 15));
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return [];
  }
}

function collectLiveDiagnosticPayload(event, rawRendererSnapshot) {
  let boundedRenderer = null;
  if (rawRendererSnapshot && typeof rawRendererSnapshot === "object" && !Array.isArray(rawRendererSnapshot)) {
    try {
      const serialized = JSON.stringify(rawRendererSnapshot);
      const byteSize = Buffer.byteLength(serialized, "utf8");
      boundedRenderer = byteSize <= DIAGNOSTIC_MAX_RENDERER_BYTES
        ? rawRendererSnapshot
        : { _truncated: true, reason: "PAYLOAD_TOO_LARGE", byteSize };
    } catch {
      boundedRenderer = { _truncated: true, reason: "UNSERIALIZABLE_PAYLOAD" };
    }
  }
  let targetWin = null;
  try {
    if (event && event.sender) {
      targetWin = resolveWindowForWebContents(event.sender);
    }
  } catch {}
  if (!targetWin || (targetWin.isDestroyed && targetWin.isDestroyed())) {
    targetWin = getFocusedOrFirstWindow() || null;
  }
  const windowInfo = {
    width: null,
    height: null,
    x: null,
    y: null,
    maximized: null,
    fullScreen: null,
    scaleFactor: null,
    zoomFactor: null,
    nativeDark: isHostNativeDark(),
  };
  if (targetWin && !(targetWin.isDestroyed && targetWin.isDestroyed())) {
    try {
      const b = typeof targetWin.getBounds === "function" ? targetWin.getBounds() : null;
      if (b) {
        windowInfo.width = b.width;
        windowInfo.height = b.height;
        windowInfo.x = b.x;
        windowInfo.y = b.y;
        if (screen && typeof screen.getDisplayMatching === "function") {
          const disp = screen.getDisplayMatching(b);
          if (disp && Number.isFinite(disp.scaleFactor)) windowInfo.scaleFactor = disp.scaleFactor;
        }
      }
      if (typeof targetWin.isMaximized === "function") windowInfo.maximized = Boolean(targetWin.isMaximized());
      if (typeof targetWin.isFullScreen === "function") windowInfo.fullScreen = Boolean(targetWin.isFullScreen());
    } catch {}
  }
  try {
    const wc = (event && event.sender) || (targetWin && targetWin.webContents) || null;
    if (wc && typeof wc.getZoomFactor === "function") {
      const zf = wc.getZoomFactor();
      if (Number.isFinite(zf)) windowInfo.zoomFactor = Math.round(zf * 1000) / 1000;
    }
  } catch {}

  let userDataDir = "";
  try { userDataDir = path.dirname(getStudioSettingsPath()); } catch {}
  let storageInfo = null;
  if (userDataDir) {
    try {
      const stPath = path.join(userDataDir, "app_storage.json");
      if (fs.existsSync(stPath)) {
        const stStat = fs.statSync(stPath);
        if (stStat.isFile() && stStat.size <= 2 * 1024 * 1024) {
          storageInfo = JSON.parse(fs.readFileSync(stPath, "utf8"));
        }
      }
    } catch {}
  }
  const repatchLogTail = userDataDir
    ? readTailLinesSafe(path.join(userDataDir, "logs", "rudex-repatch.log"), 15, 32768)
    : [];
  const installed = getInstalledRudexMeta();
  const patchMeta = Object.assign(
    {
      appVersion: app && typeof app.getVersion === "function" ? String(app.getVersion() || "") : "",
      electronVersion: process.versions && process.versions.electron ? String(process.versions.electron) : "",
    },
    getPatchMeta() || {}
  );
  let appDir = "";
  try { appDir = app && typeof app.getAppPath === "function" ? String(app.getAppPath() || "") : ""; } catch {}
  const liveSettings = loadStudioSettings();
  const mcpStatus = (() => {
    const pc = liveSettings && liveSettings.pcControl && typeof liveSettings.pcControl === "object" ? liveSettings.pcControl : {};
    const ssh = sanitizeSshFleet(liveSettings && liveSettings.sshFleet);
    const phone = liveSettings && liveSettings.phoneControl && typeof liveSettings.phoneControl === "object" ? liveSettings.phoneControl : {};
    const serverNames = [];
    const pluginServerNames = [];
    try {
      const pluginMcpPath = path.join(getPluginsBaseDir(), "rudex", "mcp_config.json");
      if (fs.existsSync(pluginMcpPath)) {
        const parsedPm = JSON.parse(fs.readFileSync(pluginMcpPath, "utf8").replace(/^\uFEFF/, ""));
        const pmSrvs = parsedPm && parsedPm.mcpServers && typeof parsedPm.mcpServers === "object" ? Object.keys(parsedPm.mcpServers) : [];
        for (let i = 0; i < pmSrvs.length && pluginServerNames.length < 32; i += 1) {
          pluginServerNames.push(String(pmSrvs[i]).slice(0, 64));
        }
      }
      const mcpPath = path.join(os.homedir(), ".gemini", "antigravity", "mcp_config.json");
      if (fs.existsSync(mcpPath)) {
        const parsedMcp = JSON.parse(fs.readFileSync(mcpPath, "utf8").replace(/^\uFEFF/, ""));
        const srvs = parsedMcp && parsedMcp.mcpServers && typeof parsedMcp.mcpServers === "object" ? Object.keys(parsedMcp.mcpServers) : [];
        for (let i = 0; i < srvs.length && serverNames.length < 32; i += 1) {
          serverNames.push(String(srvs[i]).slice(0, 64));
        }
      }
    } catch {}
    const allSrvNames = pluginServerNames.concat(serverNames);
    const codexCfg = sanitizeCodexLink(liveSettings && liveSettings.codexLink);
    return {
      rudexPc: { enabled: Boolean(pc.enabled), allowHostShell: Boolean(pc.allowHostShell) },
      rudexSsh: { enabled: Boolean(ssh.enabled), hostCount: Array.isArray(ssh.hosts) ? ssh.hosts.length : 0 },
      rudexPhone: { enabled: Boolean(phone.enabled), readOnly: Boolean(phone.readOnly) },
      rudexCodex: { enabled: Boolean(codexCfg.enabled) },
      registeredServerCount: allSrvNames.length,
      hasRudexPcEntry: pluginServerNames.some((n) => /^(?:pc|rudex[_-]pc)$/i.test(n)) || serverNames.some((n) => /^rudex[_-]pc$/i.test(n)),
      hasRudexSshEntry: pluginServerNames.some((n) => /^(?:ssh|rudex[_-]ssh)$/i.test(n)) || serverNames.some((n) => /^rudex[_-]ssh$/i.test(n)),
      hasRudexPhoneEntry: pluginServerNames.some((n) => /^(?:phone|rudex[_-]phone)$/i.test(n)) || serverNames.some((n) => /^rudex[_-]phone$/i.test(n)),
      hasRudexCodexEntry: pluginServerNames.some((n) => /^(?:codex|rudex[_-]codex)$/i.test(n)) || serverNames.some((n) => /^rudex[_-]codex$/i.test(n)),
    };
  })();
  let snapshot = buildDiagnosticSnapshot({
    rendererSnapshot: boundedRenderer,
    settings: liveSettings,
    defaults: {},
    locale: getLocale(),
    version: installed.version,
    commitShort: installed.commitShort,
    patchMeta,
    windowInfo,
    storageInfo,
    repatchLogTail,
    mcpStatus,
    homeDir: os.homedir(),
    appDir,
    pluginDir: path.join(getPluginsBaseDir(), "rudex"),
    mediaDir: getStudioMediaDir(),
  });
  const stamp = snapshot.generatedAt.replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z").replace("T", "-");
  const fileName = `rudex-diagnostic-${stamp}.json`;
  const changedCount = Array.isArray(snapshot.changedFromDefaults) ? snapshot.changedFromDefaults.length : 0;
  const overridesCount = Array.isArray(snapshot.settings && snapshot.settings.appearance && snapshot.settings.appearance.elementOverrides)
    ? snapshot.settings.appearance.elementOverrides.length
    : 0;
  const errorsCount = Array.isArray(snapshot.logs && snapshot.logs.rendererErrors)
    ? snapshot.logs.rendererErrors.length
    : 0;
  const presetId = snapshot.settings && snapshot.settings.appearance ? snapshot.settings.appearance.presetId : "";
  const wallpaperType = snapshot.settings && snapshot.settings.appearance && snapshot.settings.appearance.wallpaper
    ? snapshot.settings.appearance.wallpaper.type
    : "";
  let json = JSON.stringify(snapshot, null, 2) + "\n";
  if (Buffer.byteLength(json, "utf8") > DIAGNOSTIC_MAX_OUTPUT_BYTES) {
    snapshot._truncated = true;
    snapshot._maxOutputBytes = DIAGNOSTIC_MAX_OUTPUT_BYTES;
    snapshot.runtime = { _truncated: true, reason: "OUTPUT_SIZE_CAP" };
    if (snapshot.logs && typeof snapshot.logs === "object") {
      snapshot.logs = { _truncated: true, reason: "OUTPUT_SIZE_CAP" };
    }
    json = JSON.stringify(snapshot, null, 2) + "\n";
    if (Buffer.byteLength(json, "utf8") > DIAGNOSTIC_MAX_OUTPUT_BYTES) {
      json = JSON.stringify(snapshot) + "\n";
    }
    if (Buffer.byteLength(json, "utf8") > DIAGNOSTIC_MAX_OUTPUT_BYTES) {
      snapshot = {
        schemaVersion: snapshot.schemaVersion,
        kind: snapshot.kind,
        generatedAt: snapshot.generatedAt,
        rudex: snapshot.rudex,
        _truncated: true,
        _maxOutputBytes: DIAGNOSTIC_MAX_OUTPUT_BYTES,
      };
      json = JSON.stringify(snapshot) + "\n";
    }
  }
  const byteSize = Buffer.byteLength(json, "utf8");
  return {
    parentWin: targetWin || undefined,
    snapshot,
    json,
    fileName,
    byteSize,
    changedCount,
    summary: {
      version: snapshot.rudex.version,
      commitShort: snapshot.rudex.commitShort,
      locale: snapshot.rudex.locale,
      presetId,
      wallpaperType,
      changedCount,
      overridesCount,
      errorsCount,
    },
  };
}


exports.getLocale = getLocale;
exports.setLocale = setLocale;
exports.toggleLocale = toggleLocale;
exports.toggleLocaleFromHotkey = toggleLocaleFromHotkey;
exports.togglePanelFromHotkey = togglePanelFromHotkey;
exports.toggleLiveEditFromHotkey = toggleLiveEditFromHotkey;
exports.handleKeybindingEvent = handleKeybindingEvent;
exports.setRecordingKeybinding = setRecordingKeybinding;
exports.matchInputToCombo = matchInputToCombo;
exports.sanitizeLimitsWidget = sanitizeLimitsWidget;
exports.sanitizeKeybindings = sanitizeKeybindings;
exports.sanitizeAgentProfile = sanitizeAgentProfile;
exports.DEFAULT_LIMITS_WIDGET = DEFAULT_LIMITS_WIDGET;
exports.DEFAULT_KEYBINDINGS = DEFAULT_KEYBINDINGS;
exports.DEFAULT_AGENT_PROFILE = DEFAULT_AGENT_PROFILE;
exports.DEFAULT_QUOTA_AUTOMATION = DEFAULT_QUOTA_AUTOMATION;
exports.sanitizeQuotaAutomation = sanitizeQuotaAutomation;
exports.DEFAULT_OPTIMIZATION = DEFAULT_OPTIMIZATION;
exports.sanitizeOptimization = sanitizeOptimization;
exports.DEFAULT_PC_CONTROL = DEFAULT_PC_CONTROL;
exports.sanitizePcControl = sanitizePcControl;
exports.DEFAULT_PHONE_CONTROL = DEFAULT_PHONE_CONTROL;
exports.sanitizePhoneControl = sanitizePhoneControl;
exports.syncPhoneControlRuntime = syncPhoneControlRuntime;
exports.getPhoneControlStatus = getPhoneControlStatus;
exports.PRESET_CURTAIN_BG = PRESET_CURTAIN_BG;
exports.PRESET_TITLEBAR_CHROME = PRESET_TITLEBAR_CHROME;
exports.DEFAULT_VIDEO_EDIT = DEFAULT_VIDEO_EDIT;
exports.sanitizeVideoEdit = sanitizeVideoEdit;
exports.syncVideoEditRuntime = syncVideoEditRuntime;
exports.getVideoEditStatus = getVideoEditStatus;
exports.getCodexLinkStatus = getCodexLinkStatus;
exports.openRudexChat = openRudexChat;
exports.buildPcControlRuleMarkdown = buildPcControlRuleMarkdown;
exports.buildPcMcpServerEntry = buildPcMcpServerEntry;
exports.DEFAULT_SSH_FLEET = DEFAULT_SSH_FLEET;
exports.sanitizeSshFleet = sanitizeSshFleet;
exports.buildSshMcpServerEntry = buildSshMcpServerEntry;
exports.syncPluginMcpConfigFile = syncPluginMcpConfigFile;
exports.syncSshFleetRuntime = syncSshFleetRuntime;
exports.setSshChatTarget = setSshChatTarget;
exports.getSshChatTarget = getSshChatTarget;
exports.mergeAgentsRuleSection = mergeAgentsRuleSection;
exports.syncPcControlRuntime = syncPcControlRuntime;
exports.loadStudioSettings = loadStudioSettings;
exports.saveStudioSettings = saveStudioSettings;
exports.sanitizeSettingsPresets = sanitizeSettingsPresets;
exports.syncPerfAgentFlag = syncPerfAgentFlag;
exports.syncHostVoiceFlagOverride = syncHostVoiceFlagOverride;
exports.syncHostLocalePreference = syncHostLocalePreference;
exports.readLocalImageAsDataUrl = readLocalImageAsDataUrl;
exports.PRE_TOOL_USE_MATCHER = PRE_TOOL_USE_MATCHER;
exports.PRE_TOOL_USE_WITH_SHELL_MATCHER = PRE_TOOL_USE_WITH_SHELL_MATCHER;
exports.buildDynamicPreToolUseMatcher = buildDynamicPreToolUseMatcher;
exports.shouldEnablePreToolUseHook = shouldEnablePreToolUseHook;
exports.syncDynamicPreToolUseHook = syncDynamicPreToolUseHook;
exports.sanitizeLocalTranslatorUrl = sanitizeLocalTranslatorUrl;
exports.focusAntigravityWindow = focusAntigravityWindow;
exports.trackDesktopNotification = trackDesktopNotification;
exports.showDesktopNotification = showDesktopNotification;
exports.evaluateQuotaResetTransitions = evaluateQuotaResetTransitions;
exports.buildOfflineQuotaNotifierWsh = buildOfflineQuotaNotifierWsh;
exports.buildOfflineQuotaNotifierPosix = buildOfflineQuotaNotifierPosix;
exports.syncWindowsOfflineQuotaTask = syncWindowsOfflineQuotaTask;
exports.isRu = isRu;
exports.tr = tr;
exports.ruPlural = ruPlural;
exports.onLocaleChange = onLocaleChange;
exports.registerI18nIpc = registerI18nIpc;
exports.registerStudioMediaProtocol = registerStudioMediaProtocol;
exports.handleStudioMediaProtocolRequest = handleStudioMediaProtocolRequest;
exports.translateUiString = translateUiString;
exports.schedulePostAppUpdateRepatch = schedulePostAppUpdateRepatch;
exports.writePostAppUpdateWatcherWsh = writePostAppUpdateWatcherWsh;
exports.writePostAppUpdateWatcherPosix = writePostAppUpdateWatcherPosix;
const hostCtxJsonCache = new Map();
function hostCtxCacheKey(filePath) {
  return process.platform === "win32" ? String(filePath).toLowerCase() : String(filePath);
}
function readHostCtxJsonCached(filePath) {
  const key = hostCtxCacheKey(filePath);
  try {
    const st = fs.statSync(filePath);
    const prev = hostCtxJsonCache.get(key);
    if (prev && prev.ino === st.ino && prev.mtimeMs === st.mtimeMs && prev.ctimeMs === st.ctimeMs && prev.size === st.size) {
      return prev.value;
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (hostCtxJsonCache.size >= 8 && !hostCtxJsonCache.has(key)) {
      const oldestKey = hostCtxJsonCache.keys().next().value;
      if (oldestKey !== undefined) hostCtxJsonCache.delete(oldestKey);
    }
    hostCtxJsonCache.set(key, { ino: st.ino, mtimeMs: st.mtimeMs, ctimeMs: st.ctimeMs, size: st.size, value: parsed });
    return parsed;
  } catch {
    hostCtxJsonCache.delete(key);
    return null;
  }
}

function getHostContextIndicatorState(options) {
  const opts = options && typeof options === "object" ? options : {};
  const configDir = typeof opts.configDir === "string" && opts.configDir.trim()
    ? path.resolve(opts.configDir.trim())
    : getAgyConfigDir();
  const userDataDir = typeof opts.userDataDir === "string" && opts.userDataDir.trim()
    ? path.resolve(opts.userDataDir.trim())
    : (() => { try { return app.getPath("userData"); } catch { return ""; } })();

  const cfgPath = path.join(configDir, "config.json");
  const parsed = readHostCtxJsonCached(cfgPath);
  const us = parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.userSettings && typeof parsed.userSettings === "object" && !Array.isArray(parsed.userSettings)
    ? parsed.userSettings
    : null;
  if (us && typeof us.contextUsageIndicatorEnabled === "boolean") {
    return { ok: true, enabled: us.contextUsageIndicatorEnabled, source: "config" };
  }

  if (userDataDir) {
    const appStoragePath = path.join(userDataDir, "app_storage.json");
    const parsedSt = readHostCtxJsonCached(appStoragePath);
    if (parsedSt && typeof parsedSt === "object" && !Array.isArray(parsedSt)) {
      const rawVal = parsedSt.contextUsageIndicatorEnabled;
      if (typeof rawVal === "boolean") {
        return { ok: true, enabled: rawVal, source: "storage" };
      }
      if (rawVal === "true" || rawVal === "false") {
        return { ok: true, enabled: rawVal === "true", source: "storage" };
      }
    }
  }

  return { ok: true, enabled: false, source: "default" };
}

function setHostContextIndicatorState(enabledOrPayload, options) {
  const opts = options && typeof options === "object" ? options : {};
  const rawVal = enabledOrPayload && typeof enabledOrPayload === "object"
    ? enabledOrPayload.enabled
    : enabledOrPayload;
  if (typeof rawVal !== "boolean") {
    return { ok: false, error: "INVALID_ARGUMENT" };
  }
  const enabled = rawVal;
  const configDir = typeof opts.configDir === "string" && opts.configDir.trim()
    ? path.resolve(opts.configDir.trim())
    : getAgyConfigDir();
  const userDataDir = typeof opts.userDataDir === "string" && opts.userDataDir.trim()
    ? path.resolve(opts.userDataDir.trim())
    : (() => { try { return app.getPath("userData"); } catch { return ""; } })();

  const cfgPath = path.join(configDir, "config.json");
  let cfgObj = {};
  try {
    if (fs.existsSync(cfgPath)) {
      const rawCfg = fs.readFileSync(cfgPath, "utf8");
      if (rawCfg.trim()) {
        const parsed = JSON.parse(rawCfg);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return { ok: false, error: "CONFIG_INVALID_SHAPE" };
        }
        cfgObj = parsed;
      }
    }
  } catch (err) {
    return {
      ok: false,
      error: "CONFIG_READ_FAILED",
      detail: err && err.message ? err.message : String(err),
    };
  }
  if (!cfgObj.userSettings || typeof cfgObj.userSettings !== "object" || Array.isArray(cfgObj.userSettings)) {
    if (cfgObj.userSettings !== undefined) {
      return { ok: false, error: "CONFIG_INVALID_USER_SETTINGS" };
    }
    cfgObj.userSettings = {};
  }
  if (cfgObj.userSettings.contextUsageIndicatorEnabled !== enabled) {
    try {
      cfgObj.userSettings.contextUsageIndicatorEnabled = enabled;
      writeJsonAtomic(cfgPath, cfgObj);
      hostCtxJsonCache.delete(hostCtxCacheKey(cfgPath));
    } catch (err) {
      return {
        ok: false,
        error: "CONFIG_WRITE_FAILED",
        detail: err && err.message ? err.message : String(err),
      };
    }
  }

  let storageUpdated = false;
  if (userDataDir && opts.skipStorageWrite !== true) {
    const appStoragePath = path.join(userDataDir, "app_storage.json");
    try {
      const strVal = enabled ? "true" : "false";
      if (fs.existsSync(appStoragePath)) {
        const parsedSt = JSON.parse(fs.readFileSync(appStoragePath, "utf8"));
        if (parsedSt && typeof parsedSt === "object" && !Array.isArray(parsedSt)) {
          if (parsedSt.contextUsageIndicatorEnabled !== strVal) {
            parsedSt.contextUsageIndicatorEnabled = strVal;
            writeJsonAtomic(appStoragePath, parsedSt);
            hostCtxJsonCache.delete(hostCtxCacheKey(appStoragePath));
            storageUpdated = true;
          }
        }
      } else if (fs.existsSync(userDataDir)) {
        writeJsonAtomic(appStoragePath, { contextUsageIndicatorEnabled: strVal });
        hostCtxJsonCache.delete(hostCtxCacheKey(appStoragePath));
        storageUpdated = true;
      }
    } catch {}
  }

  return { ok: true, enabled, storageUpdated };
}

exports.getHostContextIndicatorState = getHostContextIndicatorState;
exports.setHostContextIndicatorState = setHostContextIndicatorState;
exports.DEFAULT_CONTEXT_WINDOW = DEFAULT_CONTEXT_WINDOW;
exports.sanitizeStudioUi = sanitizeStudioUi;
exports.sanitizeStudioSettings = sanitizeStudioSettings;
exports.sanitizeAppearance = sanitizeAppearance;
exports.sanitizeUiStyle = sanitizeUiStyle;
exports.formatLiveResetRemaining = formatLiveResetRemaining;
exports.buildQuotaSummary = buildQuotaSummary;
exports.saveQuotaStore = saveQuotaStore;
exports.loadQuotaStore = loadQuotaStore;
exports.applyAppScaleToWindows = applyAppScaleToWindows;
exports.saveComposerDraft = saveComposerDraft;
exports.getComposerDraftWithData = getComposerDraftWithData;
exports.clearComposerDraft = clearComposerDraft;
exports.recordInputHistoryItem = recordInputHistoryItem;
exports.getInputHistoryForUi = getInputHistoryForUi;
exports.deleteInputHistoryItem = deleteInputHistoryItem;
exports.clearInputHistory = clearInputHistory;
exports.hasRudexPluginFiles = hasRudexPluginFiles;
exports.restoreStockAppAsarInBackground = restoreStockAppAsarInBackground;
exports.handlePluginRemovedLive = handlePluginRemovedLive;
exports.startPluginRemovalWatcher = startPluginRemovalWatcher;
exports.stopPluginRemovalWatcher = stopPluginRemovalWatcher;
exports.DEFAULT_AUTUMN_LEAVES = DEFAULT_AUTUMN_LEAVES;
exports.DEFAULT_SNOW_CONFIG = DEFAULT_SNOW_CONFIG;
exports.DEFAULT_HIDDEN_ELEMENTS = DEFAULT_HIDDEN_ELEMENTS;
exports.formatRemainingDurationText = formatRemainingDurationText;
exports.toNullableRemPct = toNullableRemPct;
exports.listLiveWindowTelemetry = listLiveWindowTelemetry;
exports.clearLiveWindowTelemetryRegistry = clearLiveWindowTelemetryRegistry;
exports.IMPORT_CONFIG_MAX_BYTES = IMPORT_CONFIG_MAX_BYTES;
exports.stripSecuritySensitiveImportFields = stripSecuritySensitiveImportFields;
exports.isTrustedStudioIpcOrigin = isTrustedStudioIpcOrigin;
exports.isTrustedStudioIpcEvent = isTrustedStudioIpcEvent;
exports.handleTrustedStudioIpc = handleTrustedStudioIpc;
exports.resolveSidebarExportKey = resolveSidebarExportKey;
exports.buildDiagnosticSnapshot = buildDiagnosticSnapshot;
exports.redactDiagnosticString = redactDiagnosticString;
exports.sanitizeMediaUrl = sanitizeMediaUrl;
exports.sanitizeSafeImageMime = sanitizeSafeImageMime;
exports.recoverStaleLiveEditPromotes = recoverStaleLiveEditPromotes;
exports.promotePendingLiveEditsChatKey = promotePendingLiveEditsChatKey;
exports.loadComposerDraftsStore = loadComposerDraftsStore;
exports.writeFileAtomic = writeFileAtomic;
exports.syncAgentProfileFlags = syncAgentProfileFlags;
exports.resolvePostUpdateWhatsNew = resolvePostUpdateWhatsNew;
exports.detectDefaultLocale = detectDefaultLocale;

// Self-boot safety net for older/future Antigravity builds where main.js registerIpcHandlers anchor shifted:
// registerI18nIpc() is idempotent (`if (ipcRegistered) return`), so attaching to app.whenReady() guarantees
// Rudex IPC handlers always come online cleanly without ever double-registering.
try {
  if (app && typeof app.whenReady === "function" && ipcMain && typeof ipcMain.handle === "function") {
    const readyPromise = app.whenReady();
    if (readyPromise && typeof readyPromise.then === "function") {
      readyPromise.then(() => {
        try { registerI18nIpc(); } catch {}
      }).catch(() => {});
    }
  }
} catch {}
