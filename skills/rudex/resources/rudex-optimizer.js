"use strict";

/**
 * Rudex Voice Dictation Pro & GPU Animation Optimizer (browser-safe & Node-testable).
 * Zero Node.js imports so install.js embeds it directly into Electron's sandboxed preload.js.
 */

const VALID_VOICE_LANG_PRESETS = new Set(["auto", "ru-en", "ru", "en-ru", "en", "uk-ru-en", "custom"]);
const VALID_VOICE_INPUT_MODES = new Set(["native", "dictation_stt", "voice_memo", "audio_clip"]);
const VALID_ANIM_MODES = new Set(["smooth", "snappy", "reduced", "native"]);
const VALID_VOICE_CHUNK_MS = new Set([40, 64, 80, 100]);
const BCP47_RE = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/;

const DEFAULT_OPTIMIZATION_SETTINGS = {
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
  voiceShowBadge: true,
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

function rxOptClamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeBcp47Tag(tag) {
  const clean = String(tag || "").trim();
  if (!BCP47_RE.test(clean)) return "";
  return clean
    .split("-")
    .map((part, idx) => {
      const lo = part.toLowerCase();
      if (idx === 0) return lo;
      if (part.length === 4) return lo[0].toUpperCase() + lo.slice(1);
      if (part.length === 2) return lo.toUpperCase();
      return lo;
    })
    .join("-");
}

function parseVoiceLangList(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw || "").split(/[,;\s]+/);
  const out = [];
  const seen = new Set();
  for (let i = 0; i < parts.length; i += 1) {
    const norm = normalizeBcp47Tag(parts[i]);
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(norm);
    if (out.length >= 6) break;
  }
  return out;
}

function sanitizeOptimizationSettings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const chunkRaw = Math.round(rxOptClamp(src.voiceChunkMs, 40, 100, DEFAULT_OPTIMIZATION_SETTINGS.voiceChunkMs));
  const voiceChunkMs = VALID_VOICE_CHUNK_MS.has(chunkRaw) ? chunkRaw : (chunkRaw <= 52 ? 40 : (chunkRaw <= 72 ? 64 : (chunkRaw >= 90 ? 100 : 80)));
  const voiceLangPreset = VALID_VOICE_LANG_PRESETS.has(src.voiceLangPreset)
    ? src.voiceLangPreset
    : DEFAULT_OPTIMIZATION_SETTINGS.voiceLangPreset;
  const animMode = VALID_ANIM_MODES.has(src.animMode)
    ? src.animMode
    : DEFAULT_OPTIMIZATION_SETTINGS.animMode;
  const isLegacyV1 = !src.voiceSchemaV2 && src.voiceInputMode === "voice_message";
  const isLegacyV2 = src.voiceSchemaV2 === true && src.voiceSchemaV3 !== true;
  const migrateVoice = isLegacyV1 || isLegacyV2;
  const rawVoiceMode = src.voiceInputMode === "voice_message" ? "native" : src.voiceInputMode;
  const voiceInputMode = migrateVoice
    ? "native"
    : (VALID_VOICE_INPUT_MODES.has(rawVoiceMode)
      ? rawVoiceMode
      : DEFAULT_OPTIMIZATION_SETTINGS.voiceInputMode);
  const hasLegacyPreV4 = (src.voiceSchemaV2 === true || src.voiceSchemaV3 === true) && src.voiceSchemaV4 !== true;
  const voiceSchemaV4 = typeof src.voiceSchemaV4 === "boolean"
    ? src.voiceSchemaV4
    : !hasLegacyPreV4;
  return {
    voiceSchemaV2: true,
    voiceSchemaV3: true,
    voiceSchemaV4,
    voiceEnabled: src.voiceEnabled !== false,
    voiceInputMode,
    voiceLangPreset,
    voiceCustomLangs: typeof src.voiceCustomLangs === "string"
      ? parseVoiceLangList(src.voiceCustomLangs).join(", ")
      : "",
    voiceExplicitLang: migrateVoice ? false : src.voiceExplicitLang === true,
    voiceChunkMs: migrateVoice ? 40 : voiceChunkMs,
    voiceDspFilter: migrateVoice ? false : src.voiceDspFilter === true,
    voiceDisableWinIsolation: migrateVoice ? false : src.voiceDisableWinIsolation === true,
    voiceAutoGain: migrateVoice ? false : src.voiceAutoGain === true,
    voiceVerbatimMode: migrateVoice ? false : src.voiceVerbatimMode === true,
    voiceFastFinalize: migrateVoice ? false : src.voiceFastFinalize === true,
    voicePauseHeavyUi: src.voicePauseHeavyUi !== false,
    voiceTextCleanup: src.voiceTextCleanup === true,
    voiceShowBadge: src.voiceShowBadge !== false,
    voiceNativeBadge: migrateVoice ? false : src.voiceNativeBadge === true,
    webSearchFreshness: src.webSearchFreshness === true,
    animMode,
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

function resolveVoiceLanguageCodes(opt, locale) {
  const cfg = sanitizeOptimizationSettings(opt);
  const loc = String(locale || "ru").toLowerCase();
  switch (cfg.voiceLangPreset) {
    case "ru-en":
      return ["ru-RU", "en-US"];
    case "ru":
      return ["ru-RU"];
    case "en-ru":
      return ["en-US", "ru-RU"];
    case "en":
      return ["en-US"];
    case "uk-ru-en":
      return ["uk-UA", "ru-RU", "en-US"];
    case "custom": {
      const parsed = parseVoiceLangList(cfg.voiceCustomLangs);
      if (parsed.length > 0) return parsed;
      return loc === "en" ? ["en-US", "ru-RU"] : ["ru-RU", "en-US"];
    }
    case "auto":
    default:
      return loc === "en" ? ["en-US", "ru-RU"] : ["ru-RU", "en-US"];
  }
}

/**
 * Cleans speech-to-text artifacts: collapses repeated spaces, removes immediate
 * duplicate-word boundary stutters, normalizes unambiguous IT/Antigravity garbles,
 * and fixes misplaced punctuation spacing.
 */
function cleanDictationText(text) {
  if (typeof text !== "string" || !text) return text || "";
  // This function is also serialized into the renderer. Keep all helpers local.
  // Reserve literals before cleanup. A partially dictated open code span stays
  // untouched until the closing delimiter arrives in a later transcript.
  const protectedText = /(\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\x60\r\n]+\x60|"[^"\r\n]*"|«[^»\r\n]*»|(?:https?:\/\/|[a-z]:[\\/]|\\\\|\.{0,2}\/|--)[^\s]+|(?<![\p{L}\d_.+-])[\p{L}\d_.+-]+@[\p{L}\d_.-]+|\r\n?|\n)/giu;
  return text.split(protectedText).map((part, i) => {
    if (i % 2 || !part) return part;
    let out = part.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,!?;:])/g, "$1");
    // Normalize common Russian transcriptions of technical terms.
    out = out
      .replace(/(^|[^\p{L}\p{M}\p{N}_])(?:антиграв?[еюи]т[еи]?|анти\s*гравити)(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1Antigravity")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])(?:ру\s+декс|рудекс)(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1Rudex")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])(?:эй[ -]ди[ -]би|а[ -]дэ[ -]бэ|адб)(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1ADB")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])(?:ви[ -]пи[ -]эс|вэ[ -]пэ[ -]эс|впс)(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1VPS")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])эс[ -]эс[ -]эйч(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1SSH")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])эм[ -]си[ -]пи(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1MCP")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])оупен[ -]эй[ -]ай[ -]кодекс(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1OpenAI Codex")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])(?:ги[тд]\s*ха[бх]|ги[тд]ха)(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1GitHub")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])кишировани([еяюи]|ем|ям|ями|ях)(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1кэшировани$2")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])пауэр\s+шелл(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1PowerShell")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])тайп\s+скрипт(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1TypeScript")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])джава\s+скрипт(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1JavaScript")
      .replace(/(^|[^\p{L}\p{M}\p{N}_])веб\s+сокет(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1WebSocket");
    // Restrict stutter removal to prose. Keep Latin arguments, numbers and negations.
    return out.replace(/(^|[^\p{L}\p{M}\p{N}_])((?!(?:нет|нельзя|стоп|никогда|ничего|очень)[ \t])[а-яё]{3,})[ \t]+\2(?=$|[^\p{L}\p{M}\p{N}_])/giu, "$1$2");
  }).join("");
}

/**
 * Generates an upgraded AudioWorkletProcessor source for 16kHz dictation PCM streaming:
 * - DC-blocker / 65Hz High-Pass Filter (removes mains hum & mic thumps)
 * - 2-pole Butterworth Low-Pass Anti-Aliasing Filter at 7.4kHz before decimation
 * - Smooth linear interpolation resampler (far cleaner Russian sibilants than boxcar avg)
 * - Transparent unity-gain peak soft-limiter above 0.92 (NO double-AGC noise pumping!)
 * - Tunable chunk framing (ONLY used for dictation /audio_processor.js — NEVER Voice Mode!)
 */
function buildUpgradedAudioWorkletSource(chunkSamples, dspFilter) {
  const chunk = Math.max(320, Math.min(3200, Math.round(Number(chunkSamples) || 640)));
  const useDsp = dspFilter !== false;
  return `/* Rudex Voice Dictation Pro DSP AudioWorklet */
const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = ${chunk};
const USE_DSP = ${useDsp ? "true" : "false"};

class AudioStreamingProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.out = new Int16Array(CHUNK_SAMPLES);
    this.outLen = 0;
    this.stopped = false;
    this.phase = 0;
    this.prevSample = 0;
    this.hasPrev = false;
    this.mixBuf = null;
    // DC-blocker / 65Hz high-pass state
    this.hpX1 = 0;
    this.hpY1 = 0;
    this.hpSr = 0;
    this.hpR = 0.9915;
    // 2-pole Butterworth anti-aliasing LPF state
    this.lpX1 = 0;
    this.lpX2 = 0;
    this.lpY1 = 0;
    this.lpY2 = 0;
    this.lpfSr = 0;
    this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0;

    this.port.onmessage = (event) => {
      if (event.data === 'stop') {
        this.stopped = true;
        if (this.outLen > 0) {
          const rem = this.out.slice(0, this.outLen);
          this.outLen = 0;
          this.port.postMessage(rem.buffer, [rem.buffer]);
        }
        this.port.postMessage('done');
      }
    };
  }

  initLpf(sr) {
    this.lpfSr = sr;
    if (sr <= TARGET_SAMPLE_RATE * 1.05) {
      this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0;
      return;
    }
    const fc = 7400;
    const w0 = (2 * Math.PI * fc) / sr;
    const cosW = Math.cos(w0);
    const sinW = Math.sin(w0);
    const alpha = sinW / Math.SQRT2;
    const a0 = 1 + alpha;
    this.b0 = ((1 - cosW) / 2) / a0;
    this.b1 = (1 - cosW) / a0;
    this.b2 = ((1 - cosW) / 2) / a0;
    this.a1 = (-2 * cosW) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  shapeSample(x, sr) {
    if (!Number.isFinite(x)) x = 0;
    if (!USE_DSP) return x;
    // 1. Sample-rate-calibrated 65Hz DC-blocker / high-pass filter (preserves vocal fundamentals & consonants)
    if (this.hpSr !== sr) {
      this.hpSr = sr;
      this.hpR = Math.exp((-2 * Math.PI * 65) / Math.max(8000, sr));
    }
    const yHp = x - this.hpX1 + this.hpR * this.hpY1;
    this.hpX1 = x;
    this.hpY1 = yHp;

    // 2. Anti-aliasing 2-pole Butterworth LPF when downsampling (48kHz -> 16kHz)
    let y = yHp;
    if (sr > TARGET_SAMPLE_RATE * 1.05) {
      if (this.lpfSr !== sr) this.initLpf(sr);
      y = this.b0 * yHp + this.b1 * this.lpX1 + this.b2 * this.lpX2 - this.a1 * this.lpY1 - this.a2 * this.lpY2;
      this.lpX2 = this.lpX1;
      this.lpX1 = yHp;
      this.lpY2 = this.lpY1;
      this.lpY1 = y;
    }

    // 3. Transparent unity-gain soft peak limiter above 0.92 (no double-AGC noise floor pumping)
    if (y > 0.92) y = 0.92 + 0.08 * Math.tanh((y - 0.92) / 0.08);
    else if (y < -0.92) y = -0.92 + 0.08 * Math.tanh((y + 0.92) / 0.08);
    return y;
  }

  emit(s) {
    const c = s > 1 ? 1 : (s < -1 ? -1 : s);
    this.out[this.outLen++] = Math.round(c < 0 ? c * 0x8000 : c * 0x7fff);
    if (this.outLen >= CHUNK_SAMPLES) {
      const buf = this.out.buffer;
      this.out = new Int16Array(CHUNK_SAMPLES);
      this.outLen = 0;
      this.port.postMessage(buf, [buf]);
    }
  }

  process(inputs) {
    if (this.stopped) return false;
    const channels = inputs && inputs[0];
    if (!channels || channels.length === 0) return true;
    let ch = channels[0];
    if (channels.length > 1) {
      let len = 0;
      let count = 0;
      for (let c = 0; c < channels.length; c++) {
        const cur = channels[c];
        if (cur && cur.length > 0) {
          len = len === 0 ? cur.length : Math.min(len, cur.length);
          count++;
        }
      }
      if (count === 0 || len === 0) return true;
      if (count > 1) {
        if (!this.mixBuf || this.mixBuf.length !== len) {
          this.mixBuf = new Float32Array(len);
        } else {
          this.mixBuf.fill(0);
        }
        for (let c = 0; c < channels.length; c++) {
          const cur = channels[c];
          if (cur && cur.length >= len) {
            for (let i = 0; i < len; i++) this.mixBuf[i] += cur[i];
          }
        }
        for (let i = 0; i < len; i++) this.mixBuf[i] /= count;
        ch = this.mixBuf;
      } else {
        for (let c = 0; c < channels.length; c++) {
          if (channels[c] && channels[c].length > 0) {
            ch = channels[c];
            break;
          }
        }
      }
    }
    if (!ch || ch.length === 0) return true;

    const sr = (typeof globalThis !== 'undefined' && globalThis.sampleRate > 0)
      ? globalThis.sampleRate
      : ((typeof sampleRate === 'number' && sampleRate > 0) ? sampleRate : TARGET_SAMPLE_RATE);
    if (sr === TARGET_SAMPLE_RATE) {
      for (let i = 0; i < ch.length; i++) {
        this.emit(this.shapeSample(ch[i], sr));
      }
      return true;
    }

    const step = sr / TARGET_SAMPLE_RATE;
    for (let i = 0; i < ch.length; i++) {
      const cur = this.shapeSample(ch[i], sr);
      if (!this.hasPrev) {
        this.prevSample = cur;
        this.hasPrev = true;
      }
      while (this.phase < 1) {
        this.emit(this.prevSample + (cur - this.prevSample) * this.phase);
        this.phase += step;
      }
      this.phase -= 1;
      this.prevSample = cur;
    }
    return true;
  }
}

registerProcessor('audio-streaming-processor', AudioStreamingProcessor);
`;
}

/**
 * Pure self-contained helper: patches a StartAudioTranscriptionRequest payload
 * with explicit languageCodes (fixing Antigravity's auto-en-US browserLanguages bug)
 * and trims heavy dialogue_history context when voiceVerbatimMode is enabled to cut
 * startup latency and reduce Gemini's urge to paraphrase dictated speech.
 */
function patchStreamAudioStartPayload(payload, langs, cfg) {
  if (!payload || typeof payload !== "object") {
    return { patched: false, languages: [] };
  }
  let patched = false;
  const existing = Array.isArray(payload.languageCodes) ? payload.languageCodes.filter(Boolean) : [];
  const hasExplicitExisting = payload.languageCodesExplicit === true && existing.length > 0;
  let finalLangs = existing;

  if (!hasExplicitExisting && Array.isArray(langs) && langs.length > 0) {
    payload.languageCodes = langs.slice();
    payload.languageCodesExplicit = Boolean(!cfg || cfg.voiceExplicitLang !== false);
    finalLangs = langs.slice();
    patched = true;
  }

  if (cfg && cfg.voiceVerbatimMode === true) {
    const trimTailAtWordBoundary = (str, maxLen) => {
      if (typeof str !== "string" || str.length <= maxLen) return str;
      let start = str.length - maxLen;
      if (start > 0 && /[\p{L}\p{M}\p{N}_]/u.test(str[start - 1]) && /[\p{L}\p{M}\p{N}_]/u.test(str[start])) {
        const wsIdx = str.slice(start).search(/\s/);
        if (wsIdx !== -1) {
          let nextStart = start + wsIdx;
          while (nextStart < str.length && /\s/.test(str[nextStart])) nextStart += 1;
          if (nextStart < str.length) start = nextStart;
        }
      }
      return str.slice(start);
    };
    if (Array.isArray(payload.context) && payload.context.length > 0) {
      const trimmedCtx = [];
      for (let i = 0; i < payload.context.length; i += 1) {
        const entry = payload.context[i];
        if (!entry || typeof entry !== "object") continue;
        const target = String(entry.target || "");
        if (target === "open_file_names") {
          trimmedCtx.push(entry);
        } else if (target === "current_text_box" && typeof entry.text === "string" && entry.text.trim()) {
          const shortTxt = trimTailAtWordBoundary(entry.text, 120);
          trimmedCtx.push({ target, text: shortTxt });
        }
      }
      if (trimmedCtx.length !== payload.context.length || JSON.stringify(trimmedCtx) !== JSON.stringify(payload.context)) {
        payload.context = trimmedCtx;
        patched = true;
      }
    }
    if (typeof payload.preCursorText === "string" && payload.preCursorText.length > 120) {
      payload.preCursorText = trimTailAtWordBoundary(payload.preCursorText, 120);
      patched = true;
    }
    if (typeof payload.postCursorText === "string" && payload.postCursorText.length > 0) {
      payload.postCursorText = "";
      patched = true;
    }
  }

  return { patched, languages: finalLangs };
}

/**
 * Pure self-contained helper: guards live interim (isFinal: false) transcripts
 * against sudden mid-segment truncation/rewriting while preserving normal growth.
 */
function guardInterimTranscript(segState, incomingText, nowMs) {
  const txt = typeof incomingText === "string" ? incomingText : "";
  const trimmed = txt.trim();
  const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
  if (!segState || typeof segState !== "object") return txt;
  if (!trimmed) {
    segState.lastInterim = txt;
    segState.lastInterimAt = now;
    return txt;
  }

  const words = trimmed.toLowerCase().replace(/ё/g, "е").match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const wc = words.length;
  const peakWc = Number(segState.peakWordCount) || 0;
  const gapMs = segState.lastInterimAt > 0 ? Math.max(0, now - segState.lastInterimAt) : 0;

  // Guard mid-segment server truncation ONLY when incomingText still overlaps peakInterim within the same continuous phrase!
  // If Gemini rolled over to a brand-new utterance (low overlap or >4.5s pause), reset cleanly so continuous speech NEVER repeats old sentences.
  if (peakWc >= 4 && wc > 0 && wc < Math.floor(peakWc * 0.68) && segState.peakInterim) {
    const peakWords = String(segState.peakInterim).toLowerCase().replace(/ё/g, "е").match(/[\p{L}\p{M}\p{N}]+/gu) || [];
    const peakSet = new Set(peakWords);
    let overlap = 0;
    for (let i = 0; i < words.length; i += 1) {
      if (peakSet.has(words[i])) overlap += 1;
    }
    const overlapRatio = words.length > 0 ? (overlap / words.length) : 0;
    const sameHead = peakWords.length > 0 && words.length > 0 && peakWords[0] === words[0];
    if (gapMs <= 4500 && (overlapRatio >= 0.35 || sameHead)) {
      return segState.peakInterim;
    }
    // New utterance rollover in continuous dictation — reset peak cleanly!
    segState.peakInterim = txt;
    segState.peakWordCount = wc;
    segState.lastInterim = txt;
    segState.lastInterimAt = now;
    return txt;
  }

  segState.lastInterim = txt;
  segState.lastInterimAt = now;
  if (wc >= peakWc || (wc >= peakWc - 1 && trimmed.length >= String(segState.peakInterim || "").trim().length)) {
    segState.peakInterim = txt;
    segState.peakWordCount = Math.max(wc, peakWc);
  }
  return txt;
}

/**
 * Pure self-contained helper: prevents Gemini's post-stop / pause isFinal pass
 * from shortening, simplifying, censoring, or paraphrasing what the user actually said.
 * Accepts isFinal directly ONLY when all spoken words are preserved verbatim (allowing
 * punctuation/capitalization upgrades and newly decoded trailing words). Otherwise keeps
 * the verbatim live draft and recovers any genuinely new trailing words spoken right before Stop.
 */
function reconcileVerbatimFinalTranscript(draftText, finalText) {
  let draft = typeof draftText === "string" ? draftText.trim() : "";
  const finalStr = typeof finalText === "string" ? finalText.trim() : "";
  if (!draft) return finalStr;
  if (!finalStr) return draft;

  const tokenize = (s) => {
    const out = [];
    const re = /[\p{L}\p{M}\p{N}]+/gu;
    let m;
    while ((m = re.exec(s)) !== null) {
      out.push({
        raw: m[0],
        norm: m[0].toLowerCase().replace(/ё/g, "е"),
        start: m.index,
        end: m.index + m[0].length,
      });
    }
    return out;
  };

  // A streaming recognizer may join a list number to the preceding acronym.
  // Only restore the split if the other pass contains the exact boundary at
  // the same location. Keep version identifiers, literals and URLs intact.
  if (/\b(?:ADB|MCP|SSH|VPS)[1-9]\b/i.test(draft) && !/[\x60"«»/\\]/.test(draft)) {
    const ordinals = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
    const fields = tokenize(finalStr);
    const streamed = tokenize(draft);
    for (let i = 1; i < streamed.length && i + 1 < fields.length; i++) {
      const match = /^(adb|mcp|ssh|vps)([1-9])$/.exec(streamed[i].norm);
      if (!match) continue;
      if (fields[i].norm !== match[1] || fields[i+1].norm !== ordinals[+match[2]] ||
          !/^[.!?]\s+$/.test(finalStr.slice(fields[i].end, fields[i+1].start)) ||
          !streamed.slice(0,i).every((word,j) => fields[j].norm === word.norm)) break;
      draft = draft.slice(0,streamed[i].start) + finalStr.slice(fields[i].start,fields[i+1].end) +
        draft.slice(streamed[i].end);
      break;
    }
  }

  const isNegative = word => /^(?:не|нет|ни|никогда|ничего|нельзя|запрещено|стоп|no|not|never|stop)$/.test(word);
  const protectedWord = word => isNegative(word) || /\d/.test(word);
  const wordsClose = (a, b, allowPrefix, allowClippedRestore) => {
    if (a === b) return true;
    if (protectedWord(a) || protectedWord(b)) return false;
    if (allowPrefix && a.length >= 2 && b.startsWith(a)) return true;
    // Allow isFinal to restore a streaming-clipped word onset/coda (e.g. interim "ывает" -> final "срабатывает", "антивиру" -> "антивирус")
    if (allowClippedRestore && a.length >= 4 && b.length > a.length && (b.endsWith(a) || b.startsWith(a))) return true;
    if (a.length < 4 || b.length < 4) return false;
    const maxLen = Math.max(a.length, b.length);
    const maxEdits = maxLen >= 8 ? 3 : (maxLen >= 6 ? 2 : 1);
    const diffLen = Math.abs(a.length - b.length);
    if (diffLen > maxEdits) return false;
    // Bounded Levenshtein-Damerau distance <= maxEdits (handles Russian ASR phonetic typos & transpositions)
    const m = a.length;
    const n = b.length;
    const prev2 = new Array(n + 1).fill(0);
    let prev = new Array(n + 1).fill(0);
    let curr = new Array(n + 1).fill(0);
    for (let j = 0; j <= n; j += 1) prev[j] = j;
    for (let i = 1; i <= m; i += 1) {
      curr[0] = i;
      let rowMin = curr[0];
      for (let j = 1; j <= n; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          v = Math.min(v, prev2[j - 2] + 1);
        }
        curr[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > maxEdits) return false;
      for (let j = 0; j <= n; j += 1) {
        prev2[j] = prev[j];
        prev[j] = curr[j];
      }
    }
    return prev[n] <= maxEdits;
  };

  const dWords = tokenize(draft);
  const fWords = tokenize(finalStr);
  if (dWords.length === 0) return finalStr;
  if (fWords.length === 0) return draft;
  // A fuzzy match or an unmatched final word must never reverse a refusal.
  // Prefer the pass with the explicit negative when only one pass has it.
  const negatives = words => words.filter(w => isNegative(w.norm)).map(w => w.norm);
  const dNeg = negatives(dWords), fNeg = negatives(fWords);
  if (dNeg.length && !fNeg.length) return draft;
  if (fNeg.length && !dNeg.length && fWords.length >= dWords.length) return finalStr;
  if (dNeg.length && dNeg.join(" ") !== fNeg.join(" ")) return draft;
  // A changed digit in the same position is a correction, not a trailing word
  // to append (e.g. "port 5432" must not become "port 5432 5433").
  for (let i=0; i<Math.min(dWords.length, fWords.length); i++) {
    if (dWords[i].norm === fWords[i].norm) continue;
    if (/\d/.test(dWords[i].norm) && /\d/.test(fWords[i].norm)) return draft;
    break;
  }


  // Ordered forward match of every draft word inside finalStr
  let preserveAll = false;
  if (fWords.length >= dWords.length && finalStr.length >= Math.floor(draft.length * 0.88)) {
    let fi = 0;
    let matchedBeforeLast = 0;
    let lastMatched = false;
    const isNonShortenedFinal = finalStr.length >= draft.length;
    for (let di = 0; di < dWords.length; di += 1) {
      const isLast = di === dWords.length - 1;
      const dw = dWords[di].norm;
      let foundAt = -1;
      let span = 1;
      const maxSearch = Math.min(fWords.length, fi + 6);
      for (let k = fi; k < maxSearch; k += 1) {
        if (wordsClose(dw, fWords[k].norm, isLast, isNonShortenedFinal)) {
          foundAt = k;
          span = 1;
          break;
        }
        // Handle a single glued interim token split cleanly back into two words in isFinal (e.g. "онлайнчат" -> "онлайн чат")
        if (isNonShortenedFinal && dw.length >= 6 && k + 1 < fWords.length && wordsClose(dw, fWords[k].norm + fWords[k + 1].norm, false, false)) {
          foundAt = k;
          span = 2;
          break;
        }
      }
      if (foundAt !== -1) {
        if (isLast) lastMatched = true;
        else matchedBeforeLast += 1;
        fi = foundAt + span;
      }
    }
    const needBeforeLast = dWords.length - 1;
    if (matchedBeforeLast === needBeforeLast && (lastMatched || dWords.length >= 4 && fi < fWords.length && !protectedWord(dWords[dWords.length - 1].norm))) {
      preserveAll = true;
    }
  }

  if (preserveAll) {
    return finalStr;
  }

  // Gemini shortened, dropped, simplified, or paraphrased words -> keep draft verbatim!
  // Recover genuinely new trailing words spoken right before Stop if final ends with an anchor from draft's end.
  const minAnchorIdx = Math.floor(fWords.length * 0.45);
  const recentDraftNorms = dWords.slice(-5).map((w) => w.norm);
  const anchorCandidates = Math.min(3, dWords.length);
  for (let back = 1; back <= anchorCandidates; back += 1) {
    const dw = dWords[dWords.length - back].norm;
    if (dw.length < 3 && back > 1) continue;
    for (let fi = fWords.length - 2; fi >= minAnchorIdx; fi -= 1) {
      if (wordsClose(dw, fWords[fi].norm, back === 1)) {
        const trailing = fWords.slice(fi + 1);
        const anchorSep = trailing.length > 0 ? finalStr.slice(fWords[fi].end, trailing[0].start) : "";
        if (/^[-'’\u2010\u2011]$/.test(anchorSep)) continue;
        if (trailing.length >= 1 && trailing.length <= 6) {
          const allNew = trailing.every((tw) => !recentDraftNorms.some((rdw) => wordsClose(rdw, tw.norm, false)));
          if (allNew) {
            const tailSlice = finalStr.slice(trailing[0].start).trim();
            if (tailSlice) {
              return draft.replace(/[,;\s]+$/, "") + " " + tailSlice;
            }
          }
        }
        break;
      }
    }
  }

  return draft;
}

/**
 * Pure self-contained helper: prevents duplicate text insertion during active voice dictation,
 * including sending a message mid-dictation without stopping the microphone (suppresses trailing
 * echoes of already-sent speech, strips already-sent cumulative prefixes when a continuous stream
 * remains open, and drops duplicate consecutive `isFinal: true` flushes on `EndAudioSession`).
 */
function dedupeDictationTranscription(streamState, incomingText, isFinal, nowMs) {
  const txt = typeof incomingText === "string" ? incomingText : "";
  if (!streamState || typeof streamState !== "object") {
    return { drop: false, text: txt };
  }
  if (streamState.abortedOnSend === true) {
    return { drop: true, text: "" };
  }
  const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
  const tokenize = (s) => {
    const out = [];
    // Keep intra-word hyphenated and apostrophe compounds (e.g. "что-то", "онлайн-чат", "it's") as single tokens
    const re = /[\p{L}\p{M}\p{N}]+(?:[-'’\u2010\u2011][\p{L}\p{M}\p{N}]+)*/gu;
    let m;
    while ((m = re.exec(s)) !== null) {
      out.push({
        norm: m[0].toLowerCase().replace(/ё/g, "е").replace(/[\u2010\u2011]/g, "-").replace(/’/g, "'"),
        start: m.index,
        end: m.index + m[0].length,
      });
    }
    return out;
  };
  const stripLeadingWordCount = (raw, count) => {
    if (count <= 0) return raw;
    const toks = tokenize(raw);
    if (toks.length <= count) return "";
    // Never slice inside a hyphenated/apostrophe compound word (e.g. "что-то", "онлайн-чат")
    const sep = raw.slice(toks[count - 1].end, toks[count].start);
    if (/^[-'’\u2010\u2011]$/.test(sep)) return null;
    const sliceStart = toks[count].start;
    return raw.slice(sliceStart).replace(/^[\s,.;:!?-]+/, "").trim();
  };
  const inTokens = tokenize(txt);
  const norm = inTokens.map((t) => t.norm).join(" ");

  if (streamState.suppressAfterSendUntil > 0) {
    if (now <= streamState.suppressAfterSendUntil) {
      if (!norm) return { drop: true, text: "" };
      const rawBaseNorm = typeof streamState.sentBaselineNorm === "string" ? streamState.sentBaselineNorm.trim() : "";
      const baseNorm = rawBaseNorm ? tokenize(rawBaseNorm).map((t) => t.norm).join(" ") : "";
      const sentAt = Number(streamState.sentAt) || 0;
      if (baseNorm) {
        const baseWords = baseNorm.split(" ").filter(Boolean);
        const isWholeWordPrefix = baseNorm.startsWith(norm + " ");
        const isWholeWordSuffix = norm.length >= 4 && baseNorm.endsWith(" " + norm);
        const isImmediateInterimHead =
          !isFinal &&
          (now - sentAt) < 650 &&
          inTokens.length === 1 &&
          baseWords[0] &&
          baseWords[0].length > norm.length &&
          baseWords[0].startsWith(norm) &&
          !/^[-']/.test(baseWords[0].slice(norm.length));
        if (norm === baseNorm || isWholeWordPrefix || isWholeWordSuffix || isImmediateInterimHead) {
          return { drop: true, text: "" };
        }
        if (norm.startsWith(baseNorm + " ")) {
          const tail = stripLeadingWordCount(txt, baseWords.length);
          if (tail === null) {
            streamState.suppressAfterSendUntil = 0;
            streamState.sentBaselineNorm = "";
            return { drop: false, text: txt };
          }
          if (!tail) return { drop: true, text: "" };
          if (isFinal) {
            streamState.suppressAfterSendUntil = 0;
            streamState.sentBaselineNorm = "";
            streamState.lastFinalNorm = norm;
            streamState.lastFinalAt = now;
            streamState.lastFinalText = txt;
            streamState.sawNewInterimAfterFinal = false;
          } else {
            streamState.sawNewInterimAfterFinal = true;
          }
          return { drop: false, text: tail };
        }
        const baseSet = new Set(baseWords);
        let overlap = 0;
        for (let i = 0; i < inTokens.length; i += 1) {
          if (baseSet.has(inTokens[i].norm)) overlap += 1;
        }
        if (inTokens.length > 0 && (overlap / inTokens.length) >= 0.6) {
          return { drop: true, text: "" };
        }
        if (now - sentAt < 350) {
          return { drop: true, text: "" };
        }
        streamState.suppressAfterSendUntil = 0;
        streamState.sentBaselineNorm = "";
      } else {
        if (isFinal || (now - sentAt) <= 900) {
          return { drop: true, text: "" };
        }
        streamState.suppressAfterSendUntil = 0;
      }
    } else {
      streamState.suppressAfterSendUntil = 0;
      streamState.sentBaselineNorm = "";
    }
  }

  const prevFinalNorm = typeof streamState.lastFinalNorm === "string" ? streamState.lastFinalNorm : "";
  const prevFinalAt = Number(streamState.lastFinalAt) || 0;
  if (!isFinal) {
    if (norm) {
      if (prevFinalNorm && !streamState.sawNewInterimAfterFinal && norm === prevFinalNorm && (now - prevFinalAt) <= 1500) {
        return { drop: true, text: "" };
      }
      streamState.sawNewInterimAfterFinal = true;
    }
    return { drop: false, text: txt };
  }

  if (norm && prevFinalNorm && (now - prevFinalAt) <= 4000) {
    const endRequested = (Number(streamState.endRequestedAt) || 0) > 0;
    if ((!streamState.sawNewInterimAfterFinal || endRequested) && norm === prevFinalNorm) {
      return { drop: true, text: "" };
    }
    if (!streamState.sawNewInterimAfterFinal && prevFinalNorm.indexOf(" ") !== -1 && norm.startsWith(prevFinalNorm + " ")) {
      const prevWordCount = prevFinalNorm.split(" ").filter(Boolean).length;
      const tail = stripLeadingWordCount(txt, prevWordCount);
      if (tail === null) {
        streamState.lastFinalNorm = norm;
        streamState.lastFinalAt = now;
        streamState.lastFinalText = txt;
        streamState.sawNewInterimAfterFinal = false;
        return { drop: false, text: txt };
      }
      if (!tail) return { drop: true, text: "" };
      streamState.lastFinalNorm = norm;
      streamState.lastFinalAt = now;
      streamState.lastFinalText = txt;
      streamState.sawNewInterimAfterFinal = false;
      return { drop: false, text: tail };
    }
  }

  if (norm) {
    streamState.lastFinalNorm = norm;
    streamState.lastFinalAt = now;
    streamState.lastFinalText = txt;
    streamState.sawNewInterimAfterFinal = false;
  }
  return { drop: false, text: txt };
}

/**
 * Pure helper: injects configured languageCodes & verbatim context trimming into an outgoing
 * WebSocket /connect-websocket JSON frame when procedure is StreamAudioTranscription.
 */
function patchWsStreamAudioFrame(rawData, cfg, locale) {
  if (typeof rawData !== "string" || rawData.indexOf("StreamAudioTranscription") === -1) {
    return { data: rawData, patched: false };
  }
  try {
    const msg = JSON.parse(rawData);
    if (
      !msg ||
      msg.type !== "start" ||
      typeof msg.procedure !== "string" ||
      !/StreamAudioTranscription$/i.test(msg.procedure) ||
      !msg.payload ||
      typeof msg.payload !== "object"
    ) {
      return { data: rawData, patched: false };
    }
    const langs = cfg && cfg.voiceExplicitLang === false ? [] : resolveVoiceLanguageCodes(cfg, locale);
    const res = patchStreamAudioStartPayload(msg.payload, langs, cfg);
    if (!res.patched) {
      return { data: rawData, patched: false, languages: res.languages };
    }
    return { data: JSON.stringify(msg), patched: true, languages: res.languages };
  } catch (_e) {
    return { data: rawData, patched: false };
  }
}

/**
 * Pure helper: injects languageCodes & verbatim context trimming into gRPC-Web framed JSON
 * (5-byte prefix) or raw JSON body for /StreamAudioTranscription HTTP fallback requests.
 */
function patchGrpcWebStreamAudioBody(body, cfg, locale) {
  if (!body) return { body, patched: false };
  const langs = cfg && cfg.voiceExplicitLang === false ? [] : resolveVoiceLanguageCodes(cfg, locale);

  if (typeof body === "string") {
    try {
      const parsed = JSON.parse(body);
      const res = patchStreamAudioStartPayload(parsed, langs, cfg);
      if (res.patched) {
        return { body: JSON.stringify(parsed), patched: true, languages: res.languages };
      }
    } catch (_e) {}
    return { body, patched: false };
  }

  let bytes = null;
  if (body instanceof Uint8Array) bytes = body;
  else if (typeof ArrayBuffer !== "undefined" && body instanceof ArrayBuffer) bytes = new Uint8Array(body);
  else if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView && ArrayBuffer.isView(body)) {
    bytes = new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  }
  if (!bytes || bytes.byteLength < 7) return { body, patched: false };

  try {
    const flags = bytes[0];
    if (flags !== 0) return { body, patched: false };
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const frameLen = view.getUint32(1, false);
    if (frameLen + 5 !== bytes.byteLength) return { body, patched: false };
    const dec = new TextDecoder("utf-8");
    const jsonStr = dec.decode(bytes.subarray(5, 5 + frameLen));
    if (!jsonStr || jsonStr[0] !== "{") return { body, patched: false };
    const parsed = JSON.parse(jsonStr);
    const res = patchStreamAudioStartPayload(parsed, langs, cfg);
    if (!res.patched) return { body, patched: false };
    const enc = new TextEncoder();
    const nextPayload = enc.encode(JSON.stringify(parsed));
    const out = new Uint8Array(5 + nextPayload.byteLength);
    out[0] = 0;
    const outView = new DataView(out.buffer);
    outView.setUint32(1, nextPayload.byteLength, false);
    out.set(nextPayload, 5);
    return { body: out, patched: true, languages: res.languages };
  } catch (_e) {
    return { body, patched: false };
  }
}

/**
 * Pure helper: cleans incoming WebSocket /connect-websocket JSON transcription frame text.
 */
function cleanIncomingWsTranscriptionFrame(rawData, enabled) {
  if (!enabled || typeof rawData !== "string" || rawData.indexOf('"transcription"') === -1) {
    return rawData;
  }
  try {
    const msg = JSON.parse(rawData);
    if (msg && msg.type === "data" && msg.payload && msg.payload.transcription && typeof msg.payload.transcription.text === "string") {
      const cleaned = cleanDictationText(msg.payload.transcription.text);
      if (cleaned !== msg.payload.transcription.text) {
        msg.payload.transcription.text = cleaned;
        return JSON.stringify(msg);
      }
    }
  } catch (_e) {}
  return rawData;
}

/**
 * Pure helper: locks Antigravity's Mendel `GetMendelFlags` response to the user's chosen microphone mode
 * so Antigravity never randomly jumps between Native Waveform Voice Memos and Speech-to-Text on startup or 5-min polls:
 * - "dictation_stt" (with voiceEnabled !== false): forces `enable-audio-transcription` ON (`disabled: false`)
 * - "voice_memo": forces `enable-audio-transcription` OFF (`disabled: true`) -> activates native 30-bar waveform voice memos (`▶ |||| 0:00 / 0:04 ×`)
 * - "native" / "audio_clip" / voiceEnabled === false: 0% mutation (pure stock Google Mendel flags)
 */
function patchMendelVoiceExperimentsPayload(payload, voiceInputMode, voiceEnabled) {
  if (!payload || typeof payload !== "object") {
    return { patched: false, payload };
  }
  const origCfg = payload.experimentConfig;
  if (!origCfg || typeof origCfg !== "object" || !Array.isArray(origCfg.experiments) || origCfg.experiments.length === 0) {
    return { patched: false, payload };
  }
  const mode = String(voiceInputMode || "");
  const wantStt = mode === "dictation_stt" && voiceEnabled !== false;
  const wantMemo = mode === "voice_memo" && voiceEnabled !== false;
  if (!wantStt && !wantMemo) {
    return { patched: false, payload };
  }
  const targetDisabled = wantMemo;
  const flagKeys = ["enable-audio-transcription", "enable-remote-control-audio-transcription"];
  const origList = origCfg.experiments;
  let changed = false;
  const seen = new Set();
  const nextList = origList.map((entry) => {
    if (!entry || typeof entry !== "object" || typeof entry.keyString !== "string") return entry;
    if (flagKeys.indexOf(entry.keyString) === -1) return entry;
    seen.add(entry.keyString);
    const curDisabled = Boolean(entry.disabled);
    if (curDisabled === targetDisabled) return entry;
    changed = true;
    return Object.assign({}, entry, { disabled: targetDisabled });
  });
  for (let i = 0; i < flagKeys.length; i += 1) {
    const fk = flagKeys[i];
    if (!seen.has(fk) && fk === "enable-audio-transcription") {
      nextList.push({ keyString: fk, disabled: targetDisabled });
      changed = true;
    }
  }
  if (!changed) return { patched: false, payload };
  const nextPayload = Object.assign({}, payload, {
    experimentConfig: Object.assign({}, origCfg, { experiments: nextList }),
  });
  return { patched: true, payload: nextPayload };
}

/**
 * Builds the GPU-composited Animation & Performance Polish stylesheet.
 */
function buildAnimationPolishCss(rawOpt) {
  const opt = sanitizeOptimizationSettings(rawOpt);
  const voiceSttActive = Boolean(opt.voiceEnabled && (opt.voiceInputMode === "dictation_stt" || (opt.voiceInputMode === "native" && opt.voiceNativeBadge === true)));
  if (
    opt.animMode === "native" &&
    !opt.animFixTransitionAll &&
    !opt.animContainChat &&
    !opt.animFreezeHidden &&
    !voiceSttActive
  ) {
    return "";
  }

  const lines = ["/* Rudex Animation & Compositor Polish */"];

  if (opt.animMode === "smooth") {
    lines.push(`
:root {
  --ease-expo-out: cubic-bezier(0.16, 1, 0.3, 1);
  --sdk-transition-fast: 115ms cubic-bezier(0.16, 1, 0.3, 1);
  --sdk-transition-normal: 185ms cubic-bezier(0.16, 1, 0.3, 1);
  --sdk-transition-slow: 260ms cubic-bezier(0.16, 1, 0.3, 1);
}
@keyframes sdk-slide-in-left {
  from { transform: translate3d(-20px, 0, 0); opacity: 0; }
  to { transform: translate3d(0, 0, 0); opacity: 1; }
}
@keyframes sdk-slide-in-right {
  from { transform: translate3d(20px, 0, 0); opacity: 0; }
  to { transform: translate3d(0, 0, 0); opacity: 1; }
}
.animate-slideIn {
  transition: opacity 150ms cubic-bezier(0.16, 1, 0.3, 1), transform 170ms cubic-bezier(0.16, 1, 0.3, 1) !important;
}
.animate-overview-panel {
  transition: opacity 220ms cubic-bezier(0.16, 1, 0.3, 1), transform 240ms cubic-bezier(0.16, 1, 0.3, 1) !important;
}
.agy-overlay, [data-hover-card-popup] {
  backface-visibility: hidden;
}`);
  } else if (opt.animMode === "snappy") {
    lines.push(`
:root {
  --ease-expo-out: cubic-bezier(0.2, 0.9, 0.2, 1);
  --sdk-transition-fast: 70ms cubic-bezier(0.2, 0.9, 0.2, 1);
  --sdk-transition-normal: 110ms cubic-bezier(0.2, 0.9, 0.2, 1);
  --sdk-transition-slow: 150ms cubic-bezier(0.2, 0.9, 0.2, 1);
}
.animate-slideIn, .animate-overview-panel {
  transition-duration: 100ms !important;
}`);
  } else if (opt.animMode === "reduced") {
    lines.push(`
:root {
  --sdk-transition-fast: 1ms linear;
  --sdk-transition-normal: 1ms linear;
  --sdk-transition-slow: 1ms linear;
}
*, *::before, *::after {
  scroll-behavior: auto !important;
}
.animate-slideIn, .animate-overview-panel, .animate-fade-in, .animate-pulse, .animate-pulse-strong {
  animation-duration: 1ms !important;
  transition-duration: 1ms !important;
}`);
  }

  if (opt.animFixTransitionAll) {
    lines.push(`
.transition-all {
  transition-property: color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform !important;
}
@keyframes skeleton-shimmer {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.85; }
}`);
  }

  if (opt.animContainChat) {
    lines.push(`
body:not(:has(#rudex-bg)) [data-testid="agent-response"],
body:not(:has(#rudex-bg)) [data-testid="user-message-bubble"] {
  contain: layout style;
}
body:has(#rudex-bg) [data-testid="agent-response"],
body:has(#rudex-bg) [data-testid="user-message-bubble"] {
  contain: style;
}
[data-testid="sidebar"] {
  contain: layout style;
}`);
  }

  if (opt.animFreezeHidden) {
    lines.push(`
html[data-rudex-window-hidden="1"] *,
html[data-rudex-window-hidden="1"] *::before,
html[data-rudex-window-hidden="1"] *::after,
html[data-rudex-window-hidden="1"] #rudex-bg {
  animation-play-state: paused !important;
}`);
  }

  if (voiceSttActive && opt.voicePauseHeavyUi) {
    lines.push(`
html[data-rudex-dictating="1"] [data-rudex-theme-composer="1"],
html[data-rudex-dictating="1"] [data-rudex-comp-toolbar="1"] {
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  transition: none !important;
}`);
  }

  if (voiceSttActive) {
    // Preserve stock Antigravity's native red recording circle (.bg-red-500 text-white) and its 3 white animated Ftb waveform bars!
    // Only outline the mic button in red when microphone permission/hardware genuinely fails.
    lines.push(`
html[data-rudex-mic-error="1"] button[data-testid="chat-composer-mic"],
html[data-rudex-mic-error="1"] button[data-tooltip-id="input-send-button-record-tooltip"],
html[data-rudex-mic-error="1"] button[aria-label="Stop recording"],
html[data-rudex-mic-error="1"] button[aria-label="Остановить запись"] {
  background-color: rgba(239, 68, 68, 0.22) !important;
  border-color: rgba(239, 68, 68, 0.65) !important;
  color: #ef4444 !important;
  box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.42), 0 0 12px rgba(239, 68, 68, 0.35) !important;
}
#rudex-voice-badge {
  position: fixed;
  z-index: 2147483135;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 10px 0 8px;
  border-radius: 999px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  color: rgba(244, 245, 248, 0.94);
  background: rgba(19, 19, 23, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 0 0 1px rgba(34, 197, 94, 0.22), 0 6px 20px rgba(0, 0, 0, 0.36);
  -webkit-backdrop-filter: blur(18px) saturate(1.4);
  backdrop-filter: blur(18px) saturate(1.4);
  pointer-events: none;
  user-select: none;
  opacity: 0;
  transform: translate3d(-4px, -50%, 0);
  transition: opacity 150ms cubic-bezier(0.16, 1, 0.3, 1), transform 170ms cubic-bezier(0.16, 1, 0.3, 1), border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease;
}
html[data-theme="light"] #rudex-voice-badge,
body[data-theme="light"] #rudex-voice-badge,
body[data-agy-theme="light"] #rudex-voice-badge,
html[data-rudex-theme-mode="light"] #rudex-voice-badge,
html.light #rudex-voice-badge,
body.light #rudex-voice-badge {
  color: rgba(17, 19, 24, 0.92);
  background: rgba(255, 255, 255, 0.86);
  border-color: rgba(10, 12, 16, 0.09);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72), 0 0 0 1px rgba(34, 197, 94, 0.28), 0 6px 18px rgba(15, 23, 42, 0.12);
}
#rudex-voice-badge.is-visible {
  opacity: 1;
  transform: translate3d(0, -50%, 0);
}
#rudex-voice-badge .rx-vb-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #22c55e;
  box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.2), 0 0 8px rgba(34, 197, 94, 0.72);
  animation: rxVoicePulse 1.2s ease-in-out infinite;
}
#rudex-voice-badge.is-mic-error {
  background: rgba(28, 18, 20, 0.90);
  border-color: rgba(239, 68, 68, 0.38);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 0 0 1px rgba(239, 68, 68, 0.28), 0 6px 20px rgba(0, 0, 0, 0.38);
}
html[data-theme="light"] #rudex-voice-badge.is-mic-error,
body[data-theme="light"] #rudex-voice-badge.is-mic-error,
body[data-agy-theme="light"] #rudex-voice-badge.is-mic-error,
html[data-rudex-theme-mode="light"] #rudex-voice-badge.is-mic-error,
html.light #rudex-voice-badge.is-mic-error,
body.light #rudex-voice-badge.is-mic-error {
  background: rgba(254, 242, 242, 0.94);
  border-color: rgba(239, 68, 68, 0.34);
  color: #991b1b;
}
#rudex-voice-badge.is-mic-error .rx-vb-dot {
  background: #ef4444;
  box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.22), 0 0 8px rgba(239, 68, 68, 0.78);
}
#rudex-voice-badge.is-reconnecting {
  border-color: rgba(245, 158, 11, 0.42);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.06), 0 0 0 1px rgba(245, 158, 11, 0.26), 0 6px 20px rgba(0, 0, 0, 0.36);
}
#rudex-voice-badge.is-reconnecting .rx-vb-dot {
  background: #f59e0b;
  box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.22), 0 0 8px rgba(245, 158, 11, 0.78);
}
@keyframes rxVoicePulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(0.76); opacity: 0.5; }
}
#rudex-voice-badge .rx-vb-time {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.015em;
  color: inherit;
  font-size: 11px;
}
#rudex-voice-badge.is-mic-error .rx-vb-time {
  color: #fca5a5;
}
html[data-theme="light"] #rudex-voice-badge.is-mic-error .rx-vb-time,
body[data-theme="light"] #rudex-voice-badge.is-mic-error .rx-vb-time,
body[data-agy-theme="light"] #rudex-voice-badge.is-mic-error .rx-vb-time,
html[data-rudex-theme-mode="light"] #rudex-voice-badge.is-mic-error .rx-vb-time,
html.light #rudex-voice-badge.is-mic-error .rx-vb-time,
body.light #rudex-voice-badge.is-mic-error .rx-vb-time {
  color: #b91c1c;
}
@media (prefers-reduced-motion: reduce) {
  .animate-slideIn, .animate-overview-panel, #rudex-voice-badge {
    transition-duration: 1ms !important;
  }
  #rudex-voice-badge .rx-vb-dot { animation: none !important; }
}`);
  } else if (opt.animMode !== "native") {
    lines.push(`
@media (prefers-reduced-motion: reduce) {
  .animate-slideIn, .animate-overview-panel {
    transition-duration: 1ms !important;
  }
}`);
  }

  return lines.join("\n");
}

/**
 * Pure schema-resilient extractor for account identity / auth state from official Antigravity RPCs
 * (GetUserStatus, GetAuthStatus, FetchUserInfo, Logout/SignOut).
 */
function extractAccountIdentityFromRpcPayload(rawObj) {
  if (!rawObj || typeof rawObj !== "object") return null;
  const emailRe = /^[^\s@]{1,96}@[^\s@]{1,128}\.[^\s@]{2,32}$/;
  let foundEmail = "";
  let foundSignedOut = false;
  let foundSignedIn = false;
  const visited = new WeakSet();
  let nodes = 0;

  const inspect = (node, depth, inAuthCtx) => {
    if (!node || typeof node !== "object" || depth > 8 || nodes > 400) return;
    if (visited.has(node)) return;
    visited.add(node);
    nodes += 1;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && i < 16; i += 1) inspect(node[i], depth + 1, inAuthCtx);
      return;
    }
    const emailFields = ["email", "userEmail", "user_email", "accountEmail", "account_email"];
    for (let i = 0; i < emailFields.length; i += 1) {
      const v = node[emailFields[i]];
      if (typeof v === "string" && !foundEmail) {
        const clean = v.trim().toLowerCase();
        if (emailRe.test(clean) && !/example\.com$|noreply@|support@|google\.com$/i.test(clean.replace(/@gmail\.com$/i, "@user.local"))) {
          foundEmail = clean;
        }
      }
    }
    const isPluginOrExternalAuthObj = Boolean(
      "provider" in node ||
      "providerId" in node ||
      "provider_id" in node ||
      "pluginId" in node ||
      "plugin_id" in node ||
      "plugin" in node ||
      "serverName" in node ||
      "server_name" in node ||
      "mcpServer" in node ||
      "mcp_server" in node ||
      "connector" in node ||
      "cli" in node ||
      "clis" in node
    );
    if (!isPluginOrExternalAuthObj && (inAuthCtx || depth === 0) && ("signedIn" in node || "signed_in" in node || "isAuthenticated" in node || "is_authenticated" in node || "authenticated" in node || "hasValidAuth" in node || "has_valid_auth" in node || "hasToken" in node || "has_token" in node)) {
      const si = node.signedIn !== undefined ? node.signedIn
        : (node.signed_in !== undefined ? node.signed_in
        : (node.isAuthenticated !== undefined ? node.isAuthenticated
        : (node.is_authenticated !== undefined ? node.is_authenticated
        : (node.authenticated !== undefined ? node.authenticated
        : (node.hasValidAuth !== undefined ? node.hasValidAuth
        : (node.has_valid_auth !== undefined ? node.has_valid_auth
        : (node.hasToken !== undefined ? node.hasToken : node.has_token)))))));
      if (si === false) foundSignedOut = true;
      else if (si === true) foundSignedIn = true;
    }
    const ctxKeys = ["userStatus", "user_status", "authStatus", "auth_status", "authResult", "auth_result", "userInfo", "user_info", "user", "account", "profile", "response", "payload", "data", "result"];
    for (let i = 0; i < ctxKeys.length; i += 1) {
      const k = ctxKeys[i];
      if (node[k] && typeof node[k] === "object") {
        inspect(node[k], depth + 1, inAuthCtx || /^(?:userStatus|user_status|authStatus|auth_status|authResult|auth_result|userInfo|user_info|account|profile)$/i.test(k));
      }
    }
  };

  inspect(rawObj, 0, false);
  if (foundEmail) return { email: foundEmail, signedOut: false };
  if (foundSignedOut && !foundSignedIn) return { email: "", signedOut: true };
  if (foundSignedIn && !foundSignedOut) return { email: "", signedOut: false, signedIn: true };
  return null;
}

/**
 * Pure schema-resilient extractor for official Antigravity Connect-RPC / JSON quota responses.
 * Passively parses real server-sent remaining % and reset timestamps without probing or forging requests.
 * Supports QuotaSummary (groups[].buckets[] with refreshWindowLabel & proto3 omitted 0%),
 * ClientModelConfig (quotaInfo), RetrieveUserQuotaResponse (buckets[]), and UserStatus (email).
 */
function extractQuotaFromRpcPayload(rawObj, nowMs, locale) {
  if (!rawObj || typeof rawObj !== "object") return null;
  const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
  const isRu = locale !== "en";
  const accountInfo = extractAccountIdentityFromRpcPayload(rawObj);
  const accountEmail = accountInfo && accountInfo.email ? accountInfo.email : "";

  const classifyFam = (hint) => {
    const s = String(hint || "").toLowerCase();
    if (!s) return "";
    if (/claude|sonnet|opus|haiku|anthropic|gpt|openai|chatgpt|third[_\s-]*party|partner|\boss\b|\bo[134](?:[-_\s]|$)/.test(s)) return "claudeGpt";
    if (/gemini|neon|carbon|argon|hydrogen|flash|orchestrator|google/.test(s)) return "gemini";
    return "";
  };

  const parseResetMs = (val) => {
    if (val === null || val === undefined || val === "") return 0;
    if (typeof val === "number" && Number.isFinite(val)) {
      if (val > 1e12) return Math.max(0, Math.round(val - now));
      if (val > 1e9) return Math.max(0, Math.round(val * 1000 - now));
      if (val > 60 && val <= 10 * 86400) return Math.round(val * 1000);
      return 0;
    }
    if (typeof val === "object") {
      const sec = Number(val.seconds !== undefined ? val.seconds : val.sec);
      if (Number.isFinite(sec) && sec > 1e9) {
        const nanos = Number(val.nanos) || 0;
        return Math.max(0, Math.round(sec * 1000 + nanos / 1e6 - now));
      }
      return 0;
    }
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (!trimmed) return 0;
      if (/^\d{10,13}$/.test(trimmed)) {
        const num = Number(trimmed);
        if (num > 1e12) return Math.max(0, Math.round(num - now));
        if (num > 1e9) return Math.max(0, Math.round(num * 1000 - now));
      }
      const isoMs = Date.parse(trimmed);
      if (Number.isFinite(isoMs) && isoMs > now - 60000) {
        return Math.max(0, Math.round(isoMs - now));
      }
      const secM = /^(\d+(?:\.\d+)?)s$/i.exec(trimmed);
      if (secM) return Math.max(0, Math.round(parseFloat(secM[1]) * 1000));
    }
    return 0;
  };

  const fmtResetMs = (ms) => {
    if (!Number.isFinite(ms) || ms <= 0) return "";
    // Match Antigravity 44.9.1 native Gwa countdown formatter (Math.floor + <1m)
    const totalMin = Math.floor(ms / 60000);
    if (totalMin <= 0) return isRu ? "<1 мин" : "<1m";
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    if (days > 0) {
      return isRu
        ? (hours > 0 ? `${days} д ${hours} ч` : `${days} д`)
        : (hours > 0 ? `${days}d ${hours}h` : `${days}d`);
    }
    if (hours > 0) {
      return isRu
        ? (mins > 0 ? `${hours} ч ${mins} мин` : `${hours} ч`)
        : (mins > 0 ? `${hours}h ${mins}m` : `${hours}h`);
    }
    return isRu ? `${mins} мин` : `${mins}m`;
  };

  const toPct = (v, isFraction, isUsed) => {
    if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return null;
    let pct = isFraction && n <= 1.0001 ? n * 100 : n;
    if (pct > 100.01) return null;
    if (isUsed) pct = 100 - pct;
    const clamped = Math.max(0, Math.min(100, pct));
    // Preserve exact native Antigravity xlc() integer parity (Math.round(remainingFraction * 100)):
    // snap IEEE-754 float noise (e.g. 0.29 * 100 -> 29) only when integer rounding stays identical.
    const snapped = Math.round(clamped * 10000) / 10000;
    return Math.round(snapped) === Math.round(clamped) ? snapped : clamped;
  };

  const inferWindowKind = (hintStr, resetMs, durVal) => {
    const h = String(hintStr || "").toLowerCase();
    if (/five[_\s-]*hour|5[_\s-]*h(?:our|r)?s?\b|5\s*ч(?=$|[^a-zа-яё0-9_])|5[-\s]*час|пятичас|short[_\s-]*term|burst/.test(h)) return "fiveHour";
    if (/week|weekly|7[_\s-]*d(?:ay)?s?\b|7\s*д|недел|long[_\s-]*term/.test(h)) return "weekly";
    if (durVal !== undefined && durVal !== null) {
      let durSec = 0;
      if (typeof durVal === "number" && Number.isFinite(durVal)) durSec = durVal;
      else if (typeof durVal === "string") {
        const dm = /^(\d+(?:\.\d+)?)s$/i.exec(durVal.trim());
        if (dm) durSec = parseFloat(dm[1]);
      } else if (typeof durVal === "object" && Number.isFinite(Number(durVal.seconds))) {
        durSec = Number(durVal.seconds);
      }
      if (durSec > 0 && durSec <= 8 * 3600) return "fiveHour";
      if (durSec >= 2 * 86400 && durSec <= 10 * 86400) return "weekly";
    }
    if (resetMs > 0 && resetMs <= 6.5 * 3600000) return "fiveHour";
    if (resetMs > 6.5 * 3600000 && resetMs <= 8.5 * 86400000) return "weekly";
    return "";
  };

  const acc = {
    gemini: { fiveHourRem: null, weeklyRem: null, fiveHourReset: "", weeklyReset: "", fiveHourResetAtMs: 0, weeklyResetAtMs: 0 },
    claudeGpt: { fiveHourRem: null, weeklyRem: null, fiveHourReset: "", weeklyReset: "", fiveHourResetAtMs: 0, weeklyResetAtMs: 0 },
  };
  let hits = 0;
  const authByFamily = { gemini: false, claudeGpt: false };
  let sawFractionalMetric = false;
  let sawPercentRemaining = false;
  const pendingUnitRem = [];
  const fracArrays = new WeakSet();
  const pctArrays = new WeakSet();

  const recordSample = (fam, winKind, pct, resetStr, resetMsVal, fromAuthGroup) => {
    if (!fam || !winKind || pct === null) return;
    const dst = acc[fam];
    if (!dst) return;
    hits += 1;
    if (fromAuthGroup && (fam === "gemini" || fam === "claudeGpt")) {
      authByFamily[fam] = true;
    }
    const resetAtMs = typeof resetMsVal === "number" && Number.isFinite(resetMsVal) && resetMsVal > 0
      ? Math.round(now + resetMsVal)
      : 0;
    if (winKind === "fiveHour") {
      const isTighter = dst.fiveHourRem === null || pct < dst.fiveHourRem;
      if (isTighter) {
        dst.fiveHourRem = pct;
        if (resetStr) dst.fiveHourReset = resetStr;
        if (resetAtMs > 0) dst.fiveHourResetAtMs = resetAtMs;
      } else {
        if (resetStr && !dst.fiveHourReset) dst.fiveHourReset = resetStr;
        if (resetAtMs > 0 && !dst.fiveHourResetAtMs) dst.fiveHourResetAtMs = resetAtMs;
      }
    } else if (winKind === "weekly") {
      const isTighter = dst.weeklyRem === null || pct < dst.weeklyRem;
      if (isTighter) {
        dst.weeklyRem = pct;
        if (resetStr) dst.weeklyReset = resetStr;
        if (resetAtMs > 0) dst.weeklyResetAtMs = resetAtMs;
      } else {
        if (resetStr && !dst.weeklyReset) dst.weeklyReset = resetStr;
        if (resetAtMs > 0 && !dst.weeklyResetAtMs) dst.weeklyResetAtMs = resetAtMs;
      }
    }
  };

  const visited = new WeakSet();
  let nodesVisited = 0;

  const walk = (node, ctxFam, ctxWin, ctxHasQuota, depth, ctxStrictBucket, ctxInAuthGroup, parentArr) => {
    if (!node || typeof node !== "object" || depth > 16 || nodesVisited > 3000) return;
    if (visited.has(node)) return;
    visited.add(node);
    nodesVisited += 1;

    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && i < 128; i += 1) {
        walk(node[i], ctxFam, ctxWin, ctxHasQuota, depth + 1, ctxStrictBucket, ctxInAuthGroup, node);
      }
      return;
    }

    if (node.disabled === true && ("bucketId" in node || "bucket_id" in node || "window" in node || "remainingFraction" in node || "remaining_fraction" in node || "refreshWindowLabel" in node || "refresh_window_label" in node)) {
      return;
    }

    const keys = Object.keys(node);
    let ownFam = ctxFam;
    let ownWin = ctxWin;
    let ownHasQuota = ctxHasQuota;

    // Detect family & window hints on this object before inspecting metrics
    const primaryIdFields = [
      "label", "displayName", "display_name", "modelName", "model_name", "modelId", "model_id",
      "name", "id", "alias", "model", "family", "quotaGroup", "quota_group", "poolName", "pool_name",
      "groupName", "group_name", "title", "category", "bucketId", "bucket_id",
      "refreshWindowLabel", "refresh_window_label",
    ];
    let primaryFamHit = "";
    for (let i = 0; i < primaryIdFields.length; i += 1) {
      const v = node[primaryIdFields[i]];
      if (typeof v === "string" && v) {
        const f = classifyFam(v);
        if (f && (!primaryFamHit || (primaryFamHit === "gemini" && f === "claudeGpt"))) {
          ownFam = f;
          primaryFamHit = f;
        }
        const w = inferWindowKind(v, 0, null);
        if (w) ownWin = w;
      }
    }
    if (typeof node.description === "string" && node.description) {
      if (!primaryFamHit) {
        const df = classifyFam(node.description);
        if (df) ownFam = df;
      }
      if (!ownWin) {
        const dw = inferWindowKind(node.description, 0, null);
        if (dw) ownWin = dw;
      }
    }
    if (node.modelOrAlias && typeof node.modelOrAlias === "object") {
      const f = classifyFam(node.modelOrAlias.model || node.modelOrAlias.alias || "");
      if (f) ownFam = f;
    }
    if (node.model_or_alias && typeof node.model_or_alias === "object") {
      const f = classifyFam(node.model_or_alias.model || node.model_or_alias.alias || "");
      if (f) ownFam = f;
    }

    // Check if this object itself carries a quota metric
    let pct = null;
    let deferUnitRem = false;
    let hasExplicitInvalidMetric = false;
    const markFractionalSeen = () => {
      sawFractionalMetric = true;
      if (parentArr) fracArrays.add(parentArr);
    };
    const readMetric = (rawVal, isFrac, isUsed) => {
      const parsed = toPct(rawVal, isFrac, isUsed);
      if (parsed === null) hasExplicitInvalidMetric = true;
      else if (isFrac) markFractionalSeen();
      return parsed;
    };
    if (node.remainingFraction !== undefined) { pct = readMetric(node.remainingFraction, true, false); if (pct !== null) ownHasQuota = true; }
    else if (node.remaining_fraction !== undefined) { pct = readMetric(node.remaining_fraction, true, false); if (pct !== null) ownHasQuota = true; }
    else if (node.remainingPercentage !== undefined) { pct = readMetric(node.remainingPercentage, false, false); if (pct !== null) ownHasQuota = true; }
    else if (node.remaining_percentage !== undefined) { pct = readMetric(node.remaining_percentage, false, false); if (pct !== null) ownHasQuota = true; }
    else if (node.remainingPercent !== undefined) { pct = readMetric(node.remainingPercent, false, false); if (pct !== null) ownHasQuota = true; }
    else if (node.remaining_percent !== undefined) { pct = readMetric(node.remaining_percent, false, false); if (pct !== null) ownHasQuota = true; }
    else if (node.percentRemaining !== undefined) { pct = readMetric(node.percentRemaining, false, false); if (pct !== null) ownHasQuota = true; }
    else if (node.percent_remaining !== undefined) { pct = readMetric(node.percent_remaining, false, false); if (pct !== null) ownHasQuota = true; }
    else if (node.remainingPct !== undefined) { pct = readMetric(node.remainingPct, false, false); if (pct !== null) ownHasQuota = true; }
    else if (node.remaining_pct !== undefined) { pct = readMetric(node.remaining_pct, false, false); if (pct !== null) ownHasQuota = true; }
    else if (node.remaining && typeof node.remaining === "object" && node.remaining.case === "remainingFraction") {
      pct = readMetric(node.remaining.value, true, false);
      if (pct !== null) ownHasQuota = true;
    }
    else if (node.remaining !== undefined && ownHasQuota) {
      const rawRem = node.remaining;
      const remStr = typeof rawRem === "string" ? rawRem.trim() : "";
      const remNum = Number(rawRem);
      const hasPctSuffix = remStr.endsWith("%");
      const rawHasDot = typeof rawRem === "string" && remStr.includes(".");
      const unitLow = typeof node.unit === "string" ? node.unit.trim().toLowerCase() : "";
      const capRaw = node.total !== undefined ? node.total : (node.limit !== undefined ? node.limit : (node.max !== undefined ? node.max : node.capacity));
      const capNum = Number(capRaw);
      const nodeHasFracKey = keys.some((kn) => /fraction|ratio/i.test(kn));
      const nodeIsFrac = !hasPctSuffix && (rawHasDot || unitLow === "fraction" || unitLow === "ratio" || capNum === 1 || nodeHasFracKey);
      const nodeIsPct = hasPctSuffix || unitLow === "percent" || unitLow === "percentage" || unitLow === "%" || capNum === 100 || (Number.isFinite(remNum) && remNum > 1 && remNum <= 100);
      if (Number.isFinite(remNum) && remNum > 0 && remNum < 1 && !hasPctSuffix) {
        pct = readMetric(rawRem, true, false);
      } else if (Number.isFinite(remNum) && remNum === 1 && !nodeIsPct) {
        if (nodeIsFrac) {
          pct = readMetric(rawRem, true, false);
        } else {
          deferUnitRem = true;
        }
      } else {
        if (nodeIsPct) {
          sawPercentRemaining = true;
          if (parentArr) pctArrays.add(parentArr);
        }
        pct = readMetric(rawRem, false, false);
      }
    }
    else if (node.usedFraction !== undefined && ownHasQuota) { pct = readMetric(node.usedFraction, true, true); }
    else if (node.used_fraction !== undefined && ownHasQuota) { pct = readMetric(node.used_fraction, true, true); }
    else if (node.usedPercentage !== undefined && ownHasQuota) { pct = readMetric(node.usedPercentage, false, true); }
    else if (node.used_percentage !== undefined && ownHasQuota) { pct = readMetric(node.used_percentage, false, true); }
    else if (node.usedPercent !== undefined && ownHasQuota) { pct = readMetric(node.usedPercent, false, true); }
    else if (node.used_percent !== undefined && ownHasQuota) { pct = readMetric(node.used_percent, false, true); }

    const rawReset = node.resetTime !== undefined ? node.resetTime
      : (node.reset_time !== undefined ? node.reset_time
      : (node.resetAt !== undefined ? node.resetAt
      : (node.reset_at !== undefined ? node.reset_at
      : (node.nextResetTime !== undefined ? node.nextResetTime
      : (node.next_reset_time !== undefined ? node.next_reset_time
      : (node.quotaResetTime !== undefined ? node.quotaResetTime
      : (node.quota_reset_time !== undefined ? node.quota_reset_time
      : (node.resetsAt !== undefined ? node.resetsAt
      : (node.resets_at !== undefined ? node.resets_at
      : (node.nextRefreshTime !== undefined ? node.nextRefreshTime
      : (node.next_refresh_time !== undefined ? node.next_refresh_time
      : (node.refreshTime !== undefined ? node.refreshTime : node.refresh_time))))))))))));
    const resetMs = parseResetMs(rawReset);
    const resetStr = fmtResetMs(resetMs);

    // Proto3 omits default float 0.0 (`remainingFraction: 0`) when a quota bucket is exhausted (0% left)
    // while still emitting `resetTime` / `resetAt` / `nextResetTime` or an exhausted boolean flag.
    // Recover exact 0% instead of dropping the update and leaving stale >0% stuck in the widget!
    const isExplicitlyExhausted =
      node.exhausted === true ||
      node.isExhausted === true ||
      node.is_exhausted === true ||
      node.quotaExhausted === true ||
      node.quota_exhausted === true ||
      node.depleted === true ||
      node.isDepleted === true;
    const hasExplicitBucketKey =
      "bucketId" in node ||
      "bucket_id" in node ||
      "window" in node ||
      "refreshWindowLabel" in node ||
      "refresh_window_label" in node ||
      "windowDuration" in node ||
      "window_duration" in node ||
      "windowDurationSeconds" in node ||
      "window_duration_seconds" in node ||
      "windowType" in node ||
      "window_type" in node ||
      "bucketType" in node ||
      "bucket_type" in node ||
      "quotaResetTime" in node ||
      "quota_reset_time" in node;
    const isBucketOrQuotaLeaf =
      hasExplicitBucketKey ||
      (Boolean(ctxStrictBucket) && rawReset !== undefined && keys.length <= 16);
    const isInferredOmittedZero =
      pct === null &&
      !deferUnitRem &&
      node.disabled !== true &&
      !isExplicitlyExhausted &&
      !hasExplicitInvalidMetric &&
      isBucketOrQuotaLeaf &&
      resetMs > 0;
    if (pct === null && !deferUnitRem && node.disabled !== true && isExplicitlyExhausted) {
      pct = 0;
      ownHasQuota = true;
    }

    const rawDur = node.windowDuration || node.window_duration || node.windowDurationSeconds || node.window_duration_seconds || node.duration || node.period || node.windowSeconds || node.window_seconds || (node.windowHours ? Number(node.windowHours) * 3600 : null) || (node.window_hours ? Number(node.window_hours) * 3600 : null) || (node.windowDays ? Number(node.windowDays) * 86400 : null) || (node.window_days ? Number(node.window_days) * 86400 : null) || null;
    const rawWinHint = [
      typeof node.window === "string" ? node.window : "",
      node.refreshWindowLabel || node.refresh_window_label || "",
      node.windowType || node.window_type || node.bucketType || node.bucket_type || node.kind || node.periodType || "",
      node.bucketId || node.bucket_id || "",
      node.displayName || node.display_name || "",
      ownWin || "",
    ].filter(Boolean).join(" ");
    const resolvedWin = inferWindowKind(rawWinHint, resetMs, rawDur);

    if (deferUnitRem && ownHasQuota && ownFam) {
      const targetWin = resolvedWin || (!rawReset && (ownWin === "fiveHour" || ownWin === "weekly") ? ownWin : "");
      if (targetWin) {
        pendingUnitRem.push({
          fam: ownFam,
          winKind: targetWin,
          resetStr: resolvedWin ? resetStr : "",
          resetMs: resolvedWin ? resetMs : 0,
          fromAuthGroup: Boolean(ctxInAuthGroup),
          parentArr,
          hasBucketKey: hasExplicitBucketKey,
        });
      }
    } else if (pct !== null && ownHasQuota && ownFam) {
      if (resolvedWin) {
        recordSample(ownFam, resolvedWin, pct, resetStr, resetMs, Boolean(ctxInAuthGroup));
      } else if (pct === 100 && !rawReset && (ownWin === "fiveHour" || ownWin === "weekly")) {
        recordSample(ownFam, ownWin, pct, "", 0, Boolean(ctxInAuthGroup));
      }
    }

    const hitsBeforeChildren = hits;
    const pendingBeforeChildren = pendingUnitRem.length;
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const v = node[k];
      if (!v || typeof v !== "object") continue;
      const kLow = k.toLowerCase();
      const childFam = classifyFam(k) || ownFam;
      const childWin = inferWindowKind(k, 0, null) || ownWin;
      const childQuota = ownHasQuota || isInferredOmittedZero || /quota|limit|usage|bucket|window|pool|credit|group/.test(kLow);
      const childStrictBucket = /quota|bucket/.test(kLow);
      // Only full QuotaSummary (`groups[].buckets[]`) is authoritative per family (5h + Weekly).
      // Partial `clientModelConfigs` (`GetUserStatus`) must NEVER inherit authoritativeness from another group.
      if (k === "groups" && Array.isArray(v)) {
        for (let gi = 0; gi < v.length && gi < 128; gi += 1) {
          const grp = v[gi];
          const grpAuth = Boolean(grp && typeof grp === "object" && Array.isArray(grp.buckets));
          walk(grp, childFam, childWin, childQuota, depth + 2, childStrictBucket, Boolean(ctxInAuthGroup || grpAuth), v);
        }
      } else {
        walk(v, childFam, childWin, childQuota, depth + 1, childStrictBucket, Boolean(ctxInAuthGroup), parentArr);
      }
    }
    const childYieldedMetric = hits > hitsBeforeChildren || pendingUnitRem.length > pendingBeforeChildren;
    if (isInferredOmittedZero && !childYieldedMetric && ownFam && resolvedWin) {
      recordSample(ownFam, resolvedWin, 0, resetStr, resetMs, Boolean(ctxInAuthGroup));
    }
  };

  walk(rawObj, "", "", false, 0, false, false, null);
  for (let pi = 0; pi < pendingUnitRem.length; pi += 1) {
    const it = pendingUnitRem[pi];
    const arrFrac = Boolean(it.parentArr && fracArrays.has(it.parentArr) && !pctArrays.has(it.parentArr));
    const globalFrac = sawFractionalMetric && !sawPercentRemaining;
    const asFraction = arrFrac || globalFrac || (it.hasBucketKey && !sawPercentRemaining);
    recordSample(it.fam, it.winKind, asFraction ? 100 : 1, it.resetStr, it.resetMs, it.fromAuthGroup);
  }
  if (hits === 0) return null;

  const out = { gemini: null, claudeGpt: null };
  if (acc.gemini.fiveHourRem !== null || acc.gemini.weeklyRem !== null) {
    out.gemini = authByFamily.gemini ? Object.assign({}, acc.gemini, { isAuthoritative: true }) : acc.gemini;
  }
  if (acc.claudeGpt.fiveHourRem !== null || acc.claudeGpt.weeklyRem !== null) {
    out.claudeGpt = authByFamily.claudeGpt ? Object.assign({}, acc.claudeGpt, { isAuthoritative: true }) : acc.claudeGpt;
  }
  if (!out.gemini && !out.claudeGpt) return null;
  if (accountEmail) out.accountEmail = accountEmail;
  if (authByFamily.gemini || authByFamily.claudeGpt) {
    out.authoritativeFamilies = { gemini: authByFamily.gemini, claudeGpt: authByFamily.claudeGpt };
  }
  if ((!out.gemini || authByFamily.gemini) && (!out.claudeGpt || authByFamily.claudeGpt)) {
    out.isAuthoritative = true;
  }
  return out;
}

/**
 * Generates self-contained main-world JS snippet executed via webFrame.executeJavaScript.
 * Upgrades AudioWorklet DSP, getUserMedia constraints, StreamAudioTranscription languageCodes,
 * and passively observes official Connect-RPC / fetch model quota updates cleanly.
 */
function buildMainWorldVoicePatchScript(initialConfig) {
  const safeInit = JSON.stringify(initialConfig || {});
  const accountExtractorSrc = extractAccountIdentityFromRpcPayload.toString();
  const quotaExtractorSrc = extractQuotaFromRpcPayload.toString();
  const cleanDictationSrc = cleanDictationText.toString();
  const patchStartSrc = patchStreamAudioStartPayload.toString();
  const patchMendelSrc = patchMendelVoiceExperimentsPayload.toString();
  const guardInterimSrc = guardInterimTranscript.toString();
  const reconcileFinalSrc = reconcileVerbatimFinalTranscript.toString();
  const dedupeTranscriptionSrc = dedupeDictationTranscription.toString();
  const isSendActionBtnSrc = isSendActionButton.toString();
  const findNativeDictBtnSrc = findNativeDictationButton.toString();
  return `(() => {
  "use strict";
  const _pmInfo = (() => {
    try {
      const loc = typeof location !== "undefined" && location ? location : (typeof window !== "undefined" && window ? window.location : null);
      if (loc && typeof loc.origin === "string") {
        if ((loc.protocol === "http:" || loc.protocol === "https:") && loc.origin && loc.origin !== "null") {
          return { origin: loc.origin, opaque: false, headless: false };
        }
        return { origin: "", opaque: true, headless: false };
      }
      return { origin: "", opaque: false, headless: true };
    } catch (_pe) {}
    return { origin: "", opaque: true, headless: false };
  })();
  const _pmOrigin = _pmInfo.origin;
  const _pmControlOrigin = _pmOrigin || (_pmInfo.headless ? "*" : "");
  const isLoopbackHttpOrWsUrl = (rawUrl) => {
    try {
      const s = typeof rawUrl === "string" ? rawUrl.trim() : "";
      if (!s) return _pmOrigin ? isLoopbackHttpOrWsUrl(_pmOrigin) : false;
      if (s.startsWith("//")) return false;
      if (typeof URL === "function") {
        const base = _pmOrigin || "";
        const parsed = base ? new URL(s, base) : new URL(s);
        const proto = String(parsed.protocol || "").toLowerCase();
        if (proto !== "http:" && proto !== "https:" && proto !== "ws:" && proto !== "wss:") return false;
        const host = String(parsed.hostname || "").toLowerCase();
        return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
      }
      return /^(?:https?|wss?):\\/\\/(?:127\\.0\\.0\\.1|localhost|\\[::1\\])(?::\\d{1,5})?(?:[\\/?#]|$)/i.test(s);
    } catch (_e) {
      return false;
    }
  };
  if (window.__RUDEX_VOICE_OPT_INSTALLED__) {
    if (_pmControlOrigin) {
      try {
        window.postMessage({ __rudexVoice: "opt-config", payload: ${safeInit} }, _pmControlOrigin);
      } catch (_e) {}
    }
    return;
  }
  window.__RUDEX_VOICE_OPT_INSTALLED__ = true;

  const _win = typeof window !== "undefined" && window ? window : null;
  const _nav = typeof navigator !== "undefined" && navigator
    ? navigator
    : (_win && _win.navigator ? _win.navigator : null);
  const _setTimeout = typeof setTimeout === "function"
    ? setTimeout
    : (_win && typeof _win.setTimeout === "function" ? _win.setTimeout.bind(_win) : null);
  const _clearTimeout = typeof clearTimeout === "function"
    ? clearTimeout
    : (_win && typeof _win.clearTimeout === "function" ? _win.clearTimeout.bind(_win) : null);
  const _setInterval = typeof setInterval === "function"
    ? setInterval
    : (_win && typeof _win.setInterval === "function" ? _win.setInterval.bind(_win) : null);
  const _clearInterval = typeof clearInterval === "function"
    ? clearInterval
    : (_win && typeof _win.clearInterval === "function" ? _win.clearInterval.bind(_win) : null);
  const safeSetTimeout = (fn, ms) => (_setTimeout ? _setTimeout(fn, ms) : null);
  const safeClearTimeout = (id) => {
    if (id != null && _clearTimeout) {
      try { _clearTimeout(id); } catch (_e) {}
    }
  };
  const safeSetInterval = (fn, ms) => (_setInterval ? _setInterval(fn, ms) : null);
  const safeClearInterval = (id) => {
    if (id != null && _clearInterval) {
      try { _clearInterval(id); } catch (_e) {}
    }
  };

  let cfg = Object.assign({
    voiceEnabled: true,
    voiceInputMode: "native",
    languages: ["ru-RU", "en-US"],
    voiceExplicitLang: false,
    voiceChunkMs: 40,
    voiceDspFilter: false,
    voiceDisableWinIsolation: false,
    voiceAutoGain: false,
    voiceVerbatimMode: false,
    voiceFastFinalize: false,
    voiceTextCleanup: false,
    voiceNativeBadge: false,
    locale: "ru",
    composerDraftsEnabled: true,
    isWindows: /Windows/i.test((_nav && _nav.userAgent) || ""),
    workletSource: "",
  }, ${safeInit});

  let orphanMicSweepTimer = null;
  let activeFetchVoiceUntil = 0;
  const liveDictationStreams = new Set();
  function clearOrphanMicSweep() {
    if (orphanMicSweepTimer != null) {
      safeClearTimeout(orphanMicSweepTimer);
      orphanMicSweepTimer = null;
    }
  }
  function sweepStaleCloudStreams() {
    try {
      if (cloudStreamsById.size === 0) return;
      const now = Date.now();
      for (const st of Array.from(cloudStreamsById.values())) {
        if (!st) continue;
        const lastAct = Math.max(Number(st.lastActivityAt) || 0, Number(st.lastAudioChunkAt) || 0, Number(st.lastInterimAt) || 0, Number(st.createdAt) || 0);
        if (lastAct > 0 && now - lastAct > 60000) {
          cleanupCloudStream(st);
        }
      }
    } catch (_e) {}
  }
  function stopOrphanedDictationStreams(forceAll) {
    try {
      if (forceAll) clearOrphanMicSweep();
      if (liveDictationStreams.size === 0) return;
      if (!forceAll) {
        sweepStaleCloudStreams();
        if (cloudStreamsById.size > 0 || (activeFetchVoiceUntil > 0 && Date.now() < activeFetchVoiceUntil)) return;
        if (voiceReconnect.active || voiceReconnect.awaitingStart) return;
      }
      const docRef = typeof document !== "undefined" && document ? document : (_win && _win.document ? _win.document : null);
      if (!forceAll && docRef && typeof docRef.querySelector === "function") {
        const activeBtn = docRef.querySelector('[data-rudex-comp-mic-active="1"], [data-testid="chat-composer-mic"][aria-pressed="true"], [data-testid="aux-pane-floating-composer-mic"][aria-pressed="true"], [data-testid="chat-composer-dictation-finalizing"], button[aria-label="Stop recording"], button[aria-label="Остановить запись"], button[aria-label*="stop dictat" i], button[aria-label*="останов" i][aria-label*="запис" i], button[aria-label="Cancel recording"], button[aria-label="Отменить запись"], [data-testid="voice-call-controls"], [data-testid*="voice-call"], [data-testid*="live-voice"], [aria-label*="End voice" i], [aria-label*="Завершить голосов" i]');
        if (activeBtn) return;
      }
      const now = Date.now();
      for (const stream of Array.from(liveDictationStreams)) {
        if (!stream) { liveDictationStreams.delete(stream); continue; }
        if (!forceAll && stream.__rudexActiveRecorders > 0) continue;
        // Grace window: never kill a newly acquired mic stream while AudioWorklet / WS start is still initializing
        if (!forceAll && stream.__rudexCreatedAt && (now - stream.__rudexCreatedAt) < 5000) continue;
        try {
          const trks = typeof stream.getTracks === "function" ? stream.getTracks() : (typeof stream.getAudioTracks === "function" ? stream.getAudioTracks() : []);
          let anyLive = false;
          for (let i = 0; trks && i < trks.length; i += 1) {
            const t = trks[i];
            if (t && t.readyState === "live" && typeof t.stop === "function") {
              t.stop();
            } else if (t && t.readyState === "live") {
              anyLive = true;
            }
          }
          if (!anyLive) liveDictationStreams.delete(stream);
        } catch (_se) {
          liveDictationStreams.delete(stream);
        }
      }
    } catch (_e) {}
  }

  function scheduleOrphanMicSweep() {
    clearOrphanMicSweep();
    orphanMicSweepTimer = safeSetTimeout(() => {
      orphanMicSweepTimer = null;
      stopOrphanedDictationStreams(false);
    }, 1800);
  }

  const restoreCallbacks = [];
  const registerRestore = (fn) => { if (typeof fn === "function") restoreCallbacks.push(fn); };
  const addBoundedSet = (set, value, maxSize) => {
    if (!set || value === undefined || value === null || value === "") return;
    if (set.has(value)) {
      set.delete(value);
      set.add(value);
      return;
    }
    const cap = maxSize > 0 ? maxSize : 64;
    while (set.size >= cap) {
      const oldest = set.values().next().value;
      if (oldest === undefined) break;
      set.delete(oldest);
    }
    set.add(value);
  };
  const registerWindowListener = (type, fn, options) => {
    if (typeof window.addEventListener !== "function" || typeof fn !== "function") return;
    window.addEventListener(type, fn, options);
    registerRestore(() => {
      try {
        if (typeof window.removeEventListener === "function") {
          window.removeEventListener(type, fn, options);
        }
      } catch (_rl) {}
    });
  };
  let sharedUtf8Decoder = null;
  const getUtf8Decoder = () => {
    if (!sharedUtf8Decoder && typeof TextDecoder === "function") {
      sharedUtf8Decoder = new TextDecoder("utf-8");
    }
    return sharedUtf8Decoder;
  };

  const patchCtrl = {
    enabled: true,
    disabled: false,
    disable() {
      this.enabled = false;
      this.disabled = true;
      cfg.voiceEnabled = false;
      safeClearTimeout(orphanMicSweepTimer);
      orphanMicSweepTimer = null;
      activeFetchVoiceUntil = 0;
      try { cancelAutoResume(true, true); } catch (_e) {}
      try { clearObservedQuotaFetchReqs(); } catch (_e) {}
      try { abortActiveVoiceStreamsOnSend({ silent: true }); } catch (_e) {}
      try { stopOrphanedDictationStreams(true); } catch (_e) {}
      try { mendelWsStreamIds.clear(); } catch (_e) {}
      try { suppressedCloudStreamIds.clear(); } catch (_e) {}
      try { abortedOnSendStreamIds.clear(); } catch (_e) {}
      try { abortedOnSendSessionIds.clear(); } catch (_e) {}
      try { passiveVoiceStreamIds.clear(); } catch (_e) {}
      try { syntheticQuotaWsStreamIds.clear(); } catch (_e) {}
      try { derivedQuotaWsStreamIds.clear(); } catch (_e) {}
      try {
        for (const settle of syntheticQuotaWsResolvers.values()) {
          try { settle(false); } catch (_sr) {}
        }
        syntheticQuotaWsResolvers.clear();
        for (const tid of syntheticQuotaWsCleanupTimers) safeClearTimeout(tid);
        syntheticQuotaWsCleanupTimers.clear();
      } catch (_e) {}
      try { quotaWsStreamIds.clear(); } catch (_e) {}
      lastActiveConnectWs = null;
      try {
        const UrlObj = typeof URL !== "undefined" && URL ? URL : (_win && _win.URL ? _win.URL : null);
        if (UrlObj && typeof UrlObj.revokeObjectURL === "function") {
          for (const u of workletBlobCache.values()) {
            try { UrlObj.revokeObjectURL(u); } catch (_ru) {}
          }
          workletBlobCache.clear();
          cachedWorkletBlobUrl = "";
        }
      } catch (_e) {}
      for (let ri = restoreCallbacks.length - 1; ri >= 0; ri -= 1) {
        try { restoreCallbacks[ri](); } catch (_re) {}
      }
      restoreCallbacks.length = 0;
      try {
        if (rawOrigFetchRef && window.fetch && window.fetch.__rudexVoicePatched) {
          window.fetch = rawOrigFetchRef;
        }
      } catch (_e) {}
      try { delete window.__RUDEX_VOICE_OPT_INSTALLED__; } catch (_e) {}
      try { delete window.__RUDEX_FILE_OBS_INSTALLED__; } catch (_e) {}
      try { delete window.__RUDEX_NAV_OBS_INSTALLED__; } catch (_e) {}
    },
  };
  window.__RUDEX_VOICE_PATCH__ = patchCtrl;
  const isPatchDisabled = () => Boolean(patchCtrl.disabled || patchCtrl.enabled === false);
  // Strict opt-out gate: in "native" ("Antigravity Standard"), "audio_clip", or voiceEnabled=false,
  // Rudex MUST NOT touch AudioWorklet, getUserMedia, WebSocket transcription, or fetch voice payloads
  // so stock Google Antigravity voice (and any future Google updates) run 100% natively with zero interference.
  const isVoiceOptActive = () => !isPatchDisabled() && cfg.voiceEnabled === true && (
    cfg.voiceInputMode === "dictation_stt" ||
    (cfg.voiceInputMode === "native" && (
      cfg.voiceVerbatimMode === true ||
      cfg.voiceFastFinalize === true ||
      cfg.voiceExplicitLang === true ||
      cfg.voiceTextCleanup === true ||
      cfg.voiceNativeBadge === true
    ))
  );
  const isVoiceHardwareOptActive = () => !isPatchDisabled() && cfg.voiceEnabled === true && cfg.voiceInputMode === "dictation_stt";
  const isVoiceBadgeOptActive = () => !isPatchDisabled() && cfg.voiceEnabled === true && (
    cfg.voiceInputMode === "dictation_stt" ||
    (cfg.voiceInputMode === "native" && cfg.voiceNativeBadge === true)
  );
  const getMendelOverrideMode = () => {
    if (isPatchDisabled() || cfg.voiceEnabled === false) return "native";
    if (cfg.voiceInputMode === "voice_memo") return "voice_memo";
    if (cfg.voiceInputMode === "dictation_stt") return "dictation_stt";
    return "native";
  };

  ${accountExtractorSrc}
  ${quotaExtractorSrc}
  ${cleanDictationSrc}
  ${patchStartSrc}
  ${patchMendelSrc}
  ${guardInterimSrc}
  ${reconcileFinalSrc}
  ${dedupeTranscriptionSrc}
  ${isSendActionBtnSrc}
  ${findNativeDictBtnSrc}

  const mendelWsStreamIds = new Set();

  let lastQuotaRpcSig = "";
  let lastQuotaRpcAt = 0;
  let lastAuthoritativeQuotaAt = 0;
  let quotaRpcSeq = 0;
  let quotaPayloadObservedSeq = 0;
  let forceNextQuotaEmit = false;
  let lastObservedAccountEmail = "";
  let wasExplicitlySignedOut = false;
  let lastAccountEventAt = 0;
  const QUOTA_REQ_TTL_MS = 60 * 60 * 1000;
  const WS_PENDING_TTL_MS = 2 * 60 * 1000;
  let quotaSlotEpoch = 0;
  let derivedQuotaSummaryUnsupportedEpoch = -1;
  const MAX_SAFE_HEADERS = 24;
  const MAX_HEADER_VAL_LEN = 4096;
  const RETRIEVE_QUOTA_SUMMARY_PROC = "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary";
  const LS_SERVICE_PROC_RE = /(\\/exa\\.language_server_pb\\.LanguageServerService\\/)([A-Za-z0-9_]+)(?:\\?.*)?$/;
  const observedQuotaFetchReqs = Object.create(null);
  const observedQuotaWsReqs = Object.create(null);
  let lastActiveConnectWs = null;
  let lastConnectWsHeaders = null;
  const wsPendingRpcByStreamId = new Map();
  const quotaWsStreamIds = new Set();
  const syntheticQuotaWsStreamIds = new Set();
  const derivedQuotaWsStreamIds = new Set();
  const syntheticQuotaWsResolvers = new Map();
  const syntheticQuotaWsCleanupTimers = new Set();
  let syntheticQuotaWsSeq = 0;
  let origFetchRef = null;
  let rawOrigFetchRef = null;
  let origWsSendRef = null;
  const wipeQuotaReqSnap = (snap) => {
    if (!snap || typeof snap !== "object") return;
    try {
      if (snap.headers && typeof snap.headers === "object") {
        for (const hk of Object.keys(snap.headers)) delete snap.headers[hk];
      }
      snap.headers = null;
      snap.body = undefined;
      snap.bodyPending = null;
    } catch (_we) {}
  };
  const isQuotaReqFresh = (rec, nowMs, ttlMs) => Boolean(rec && typeof rec.savedAt === "number" && (nowMs - rec.savedAt) <= (ttlMs || QUOTA_REQ_TTL_MS));
  const pruneExpiredQuotaReqs = () => {
    const now = Date.now();
    for (const k of Object.keys(observedQuotaFetchReqs)) {
      if (!isQuotaReqFresh(observedQuotaFetchReqs[k], now, QUOTA_REQ_TTL_MS)) {
        wipeQuotaReqSnap(observedQuotaFetchReqs[k]);
        delete observedQuotaFetchReqs[k];
      }
    }
    for (const k of Object.keys(observedQuotaWsReqs)) {
      const rec = observedQuotaWsReqs[k];
      // Connect-WS slot holds no HTTP auth headers (only live loopback socket + procedure) and stays valid for the whole open socket lifetime until close or account switch.
      if (!rec || !rec.ws || rec.ws.readyState === 2 || rec.ws.readyState === 3) {
        delete observedQuotaWsReqs[k];
      }
    }
    for (const [sid, rec] of wsPendingRpcByStreamId.entries()) {
      if (!isQuotaReqFresh(rec, now, WS_PENDING_TTL_MS)) wsPendingRpcByStreamId.delete(sid);
    }
  };
  const QUOTA_PAYLOAD_RE = /remaining(?:Fraction|_fraction|Percentage|_percentage|Percent|_percent|Pct|_pct)|percent(?:Remaining|_remaining)|used(?:Percentage|_percentage|Percent|_percent|Fraction|_fraction)|quota(?:Info|_info|Pools|_pools|Buckets|_buckets|Status|_status|Summary|_summary)|refreshWindowLabel|refresh_window_label|bucketId|bucket_id|rateLimits|rate_limits|modelQuotas|model_quotas|clientModelConfigs|client_model_configs|cascadeModelConfigData|cascade_model_config_data|availableModels|available_models|usageLimits|usage_limits|userStatus|user_status|authStatus|auth_status/;
  const QUOTA_FETCH_URL_RE = /(?:^|\\/|_|-)((?:Retrieve|Get|Fetch|List|Stream|Watch)?(?:User|Model|Cascade|Command|Auth|Account)?(?:Quota|Usage|RateLimit|UserStatus|AuthStatus|UserInfo|ModelConfig|AvailableModel|Credit|Entitlement|Billing|Subscription|Bootstrap))|Quota|UsageLimit|RateLimit|UserStatus|AuthStatus|ModelConfig|AvailableModel/i;
  const AUTH_LOGOUT_RPC_RE = /(?:^|\\/)(?:AuthLogout|Logout|SignOut|ClearAuth|RevokeAuth|SwitchAccount|SelectAccount)(?:\\b|$|\\?)/i;
  const AUTH_WATCH_RPC_RE = /(?:^|\\/)(?:Login|SubmitLoginAuthCode|GetLocalUserInfo|FetchUserInfo|HasAuthToken|GetAuthStatus|ClaimBankedQuotaReset)(?:\\b|$|\\?)/i;
  const NON_REPLAYABLE_QUOTA_RPC_RE = /(?:^|\\/)(?:ClaimBankedQuotaReset|Login|CancelLogin|SubmitLoginAuthCode|SwitchLoginToAuthCode|AuthLogout|Logout|SignOut|ClearAuth|RevokeAuth|SwitchAccount|SelectAccount|SetUser|Delete|Save|Update|Create|Send|Append|Start|Complete|Disconnect|Register|SelfAssign|RequestAgentQuota)/i;
  const SKIP_FETCH_URL_RE = /StreamAgent|StreamCascade|SendUser|AppendAgent|WatchAgent|ListAgent|SearchAgent|Trajectory|Transcript|ReadFile|WriteFile|EditFile|ReadAgent|GetDiff|GetHover|GetDefinition|GetReferences|GetInputCompletion|SendInputCompletion|Artifact|Heartbeat|Telemetry|StreamAudio|SendAudio|EndAudio|Narration|AcquireHostMic|GetRepoInfo|Terminal|Shell/i;
  const USER_SEND_RPC_RE = /(?:^|\\/)(?:SendUser[A-Za-z]*Message|SendUserCascadeMessage|AppendUserMessage|SubmitUserMessage|SendChatMessage|EnqueueUserMessage)(?:\\b|$|\\?)/i;
  function extractUserSendTextHint(payload) {
    try {
      if (!payload || typeof payload !== "object") return "";
      if (typeof payload.text === "string" && payload.text.trim()) return payload.text.trim();
      if (typeof payload.message === "string" && payload.message.trim()) return payload.message.trim();
      if (typeof payload.prompt === "string" && payload.prompt.trim()) return payload.prompt.trim();
      const items = Array.isArray(payload.items) ? payload.items : (Array.isArray(payload.parts) ? payload.parts : null);
      if (items) {
        const parts = [];
        for (let i = 0; i < items.length && i < 16; i += 1) {
          const it = items[i];
          if (typeof it === "string" && it.trim()) parts.push(it.trim());
          else if (it && typeof it.text === "string" && it.text.trim()) parts.push(it.text.trim());
        }
        if (parts.length > 0) return parts.join(" ");
      }
    } catch (_eh) {}
    return "";
  }
  function looksLikeQuotaPayload(str) {
    if (isPatchDisabled() || typeof str !== "string" || str.length < 20 || str.length > 2500000) return false;
    if (QUOTA_PAYLOAD_RE.test(str)) return true;
    return str.length < 32768 && (
      str.indexOf('"email"') !== -1 ||
      str.indexOf('"signedIn"') !== -1 ||
      str.indexOf('"signed_in"') !== -1 ||
      str.indexOf('"hasValidAuth"') !== -1 ||
      str.indexOf('"has_valid_auth"') !== -1 ||
      str.indexOf('"hasToken"') !== -1 ||
      str.indexOf('"has_token"') !== -1 ||
      str.indexOf('"authResult"') !== -1 ||
      str.indexOf('"auth_result"') !== -1
    );
  }
  function clearObservedQuotaFetchReqs(opts) {
    const preserveLiveWs = Boolean(opts && opts.preserveLiveWs);
    quotaSlotEpoch += 1;
    derivedQuotaSummaryUnsupportedEpoch = -1;
    try {
      for (const k of Object.keys(observedQuotaFetchReqs)) {
        wipeQuotaReqSnap(observedQuotaFetchReqs[k]);
        delete observedQuotaFetchReqs[k];
      }
      if (preserveLiveWs) {
        for (const k of Object.keys(observedQuotaWsReqs)) {
          const rec = observedQuotaWsReqs[k];
          if (!rec || !rec.ws || rec.ws.readyState === 2 || rec.ws.readyState === 3) {
            delete observedQuotaWsReqs[k];
          } else {
            // Strip any prior-account payload metadata while keeping the open loopback socket alive
            rec.payload = {};
          }
        }
        if (lastActiveConnectWs && (lastActiveConnectWs.readyState === 2 || lastActiveConnectWs.readyState === 3)) {
          lastActiveConnectWs = null;
        }
      } else {
        for (const k of Object.keys(observedQuotaWsReqs)) delete observedQuotaWsReqs[k];
        lastActiveConnectWs = null;
        lastConnectWsHeaders = null;
      }
      wsPendingRpcByStreamId.clear();
      quotaWsStreamIds.clear();
    } catch (_e) {}
  }
  function notifyAccountChangeIfNeeded(email, signedOut, explicitLogout, explicitSignedIn) {
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const now = Date.now();
    if (signedOut) {
      // Never wipe persisted quota on cold boot before an account was observed,
      // unless an explicit Logout/AuthLogout/SignOut/ClearAuth/RevokeAuth endpoint was invoked.
      if (!explicitLogout && !lastObservedAccountEmail) return;
      if (lastObservedAccountEmail || !wasExplicitlySignedOut || now - lastAccountEventAt > 4000) {
        const prev = lastObservedAccountEmail;
        lastObservedAccountEmail = "";
        wasExplicitlySignedOut = true;
        lastQuotaRpcSig = "";
        lastQuotaRpcAt = 0;
        lastAuthoritativeQuotaAt = 0;
        lastAccountEventAt = now;
        clearObservedQuotaFetchReqs();
        postToPreload("account-changed", { email: "", signedOut: true, prevEmail: prev });
      }
      return;
    }
    if (!cleanEmail && explicitSignedIn && wasExplicitlySignedOut) {
      wasExplicitlySignedOut = false;
      lastQuotaRpcSig = "";
      lastQuotaRpcAt = 0;
      lastAuthoritativeQuotaAt = 0;
      lastAccountEventAt = now;
      forceNextQuotaEmit = true;
      postToPreload("account-changed", { email: "", signedOut: false, prevEmail: "" });
      return;
    }
    if (cleanEmail && (cleanEmail !== lastObservedAccountEmail || wasExplicitlySignedOut)) {
      const prev = lastObservedAccountEmail;
      const returningFromLogout = wasExplicitlySignedOut;
      lastObservedAccountEmail = cleanEmail;
      wasExplicitlySignedOut = false;
      lastQuotaRpcSig = "";
      lastQuotaRpcAt = 0;
      lastAuthoritativeQuotaAt = 0;
      lastAccountEventAt = now;
      forceNextQuotaEmit = true;
      if (prev || returningFromLogout) {
        clearObservedQuotaFetchReqs({ preserveLiveWs: true });
      }
      postToPreload("account-changed", { email: cleanEmail, signedOut: false, prevEmail: prev });
      if (prev || returningFromLogout) {
        const switchedAt = now;
        const switchEpoch = quotaSlotEpoch;
        safeSetTimeout(() => {
          if (!isPatchDisabled() && switchEpoch === quotaSlotEpoch && lastAuthoritativeQuotaAt < switchedAt) replayObservedQuotaRpc(false);
        }, 850);
      }
    }
  }
  function cloneSafeHeaders(rawHeaders) {
    const out = {};
    let count = 0;
    const put = (k, v) => {
      if (count >= MAX_SAFE_HEADERS || !k || v == null) return;
      const ks = String(k).slice(0, 128);
      const vs = String(v);
      if (!ks || vs.length > MAX_HEADER_VAL_LEN) return;
      out[ks] = vs;
      count += 1;
    };
    try {
      if (!rawHeaders) return out;
      if (typeof rawHeaders.forEach === "function") {
        rawHeaders.forEach((v, k) => put(k, v));
      } else if (Array.isArray(rawHeaders)) {
        for (let i = 0; i < rawHeaders.length && count < MAX_SAFE_HEADERS; i += 1) {
          if (Array.isArray(rawHeaders[i]) && rawHeaders[i][0]) put(rawHeaders[i][0], rawHeaders[i][1] || "");
        }
      } else if (typeof rawHeaders === "object") {
        for (const k of Object.keys(rawHeaders)) {
          if (count >= MAX_SAFE_HEADERS) break;
          if (rawHeaders[k] != null) put(k, rawHeaders[k]);
        }
      }
    } catch (_e) {}
    return out;
  }
  function buildQuotaFetchSnapshot(input, init) {
    try {
      const isReqObj = Boolean(input && typeof input === "object" && typeof input.url === "string");
      const url = typeof input === "string" ? input : (isReqObj ? String(input.url) : "");
      if (!url) return null;
      const rawMethod = (init && init.method) || (isReqObj && input.method) || "POST";
      const method = String(rawMethod).toUpperCase();
      if (method !== "GET" && method !== "POST") return null;
      const headers = cloneSafeHeaders((init && init.headers) || (isReqObj ? input.headers : null));
      const credentials = (init && init.credentials) || (isReqObj ? input.credentials : undefined);
      let bodyCopy = undefined;
      let bodyPending = null;
      if (init && init.body !== undefined && init.body !== null) {
        if (typeof init.body === "string" && init.body.length <= 16384) bodyCopy = init.body;
        else if (init.body instanceof Uint8Array && init.body.byteLength <= 16384) bodyCopy = init.body.slice();
        else if (init.body instanceof ArrayBuffer && init.body.byteLength <= 16384) bodyCopy = new Uint8Array(init.body).slice();
        else return null;
      } else if (isReqObj && method === "POST" && typeof input.clone === "function") {
        try {
          const reqClone = input.clone();
          if (reqClone && typeof reqClone.arrayBuffer === "function") {
            bodyPending = reqClone.arrayBuffer().then((ab) => {
              if (ab && ab.byteLength > 0 && ab.byteLength <= 16384) return new Uint8Array(ab).slice();
              return undefined;
            }).catch(() => undefined);
          }
        } catch (_rc) {}
      }
      const snapEpoch = quotaSlotEpoch;
      const snap = { url, method, headers, body: bodyCopy, bodyPending, credentials, savedAt: Date.now(), epoch: snapEpoch };
      if (bodyPending) {
        bodyPending.then((buf) => {
          if (snap.epoch === quotaSlotEpoch && snap.headers !== null && buf !== undefined) {
            snap.body = buf;
          }
          snap.bodyPending = null;
        });
      }
      return snap;
    } catch (_e) {
      return null;
    }
  }
  function classifyQuotaRpcSlot(nameOrUrl) {
    const s = String(nameOrUrl || "");
    if (!s) return "";
    if (/RetrieveUserQuotaSummary|GetUserQuotaSummary|GetQuotaSummary|FetchQuotaStatus|GetModelQuota|GetUserQuota|UsageLimits|GetUsageSummary|QuotaSummary/i.test(s)) return "summary";
    if (/GetUserStatus|GetAuthStatus|UserStatus/i.test(s)) return "status";
    if (/GetCommandModelConfigs|GetCascadeModelConfigs|ModelConfigs/i.test(s)) return "models";
    return "";
  }
  function saveObservedQuotaFetchSnap(slot, snap, onlyIfEmpty) {
    if (!slot || !snap || isPatchDisabled() || snap.epoch !== quotaSlotEpoch || !snap.headers) {
      if (snap) wipeQuotaReqSnap(snap);
      return false;
    }
    const existing = observedQuotaFetchReqs[slot];
    if (existing === snap) return true;
    if (onlyIfEmpty && existing) {
      const sharedWithOther = Object.keys(observedQuotaFetchReqs).some((k) => observedQuotaFetchReqs[k] === snap);
      if (!sharedWithOther) wipeQuotaReqSnap(snap);
      return false;
    }
    if (existing) {
      const stillReferenced = Object.keys(observedQuotaFetchReqs).some((k) => k !== slot && observedQuotaFetchReqs[k] === existing);
      if (!stillReferenced) wipeQuotaReqSnap(existing);
    }
    observedQuotaFetchReqs[slot] = snap;
    return true;
  }
  function rememberQuotaFetchRequest(input, init, forcedSlot) {
    try {
      const url = typeof input === "string" ? input : (input && input.url ? String(input.url) : "");
      if (!url) return null;
      const slot = forcedSlot || classifyQuotaRpcSlot(url);
      if (!slot) return null;
      const snap = buildQuotaFetchSnapshot(input, init);
      if (snap && !saveObservedQuotaFetchSnap(slot, snap, false)) {
        return null;
      }
      return snap;
    } catch (_e) {
      return null;
    }
  }
  function getHeaderCaseInsensitive(hdrs, targetLower) {
    if (!hdrs || typeof hdrs !== "object") return "";
    for (const k of Object.keys(hdrs)) {
      if (String(k).toLowerCase() === targetLower) return String(hdrs[k] || "");
    }
    return "";
  }
  function stripHeaderCaseInsensitive(hdrs, targetLower) {
    if (!hdrs || typeof hdrs !== "object") return;
    for (const k of Object.keys(hdrs)) {
      if (String(k).toLowerCase() === targetLower) delete hdrs[k];
    }
  }
  function buildForceRefreshFetchInit(req, targetUrl, isDerived) {
    const headers = Object.assign({}, req.headers || {});
    const reqInit = { method: isDerived ? "POST" : req.method, headers };
    if (req.credentials !== undefined) reqInit.credentials = req.credentials;
    const ct = getHeaderCaseInsensitive(headers, "content-type").toLowerCase();
    const isBinaryProto = Boolean(ct && ct.indexOf("proto") !== -1 && ct.indexOf("json") === -1);
    const wantsForceRefresh = /\\/RetrieveUserQuotaSummary(?:\\?|$)/i.test(String(targetUrl || ""));
    if (isDerived && isBinaryProto) return null;
    if (!wantsForceRefresh || isBinaryProto) {
      if (!isDerived && req.body !== undefined) reqInit.body = req.body;
      return reqInit;
    }
    const isFramedJson = ct.indexOf("connect+json") !== -1 || ct.indexOf("grpc-web+json") !== -1;
    let payloadObj = {};
    let useFramed = isFramedJson;
    if (!isDerived && req.body !== undefined) {
      if (typeof req.body === "string") {
        const trimmed = req.body.trim();
        if (trimmed && trimmed[0] === "{") {
          try {
            const parsed = JSON.parse(trimmed);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) payloadObj = Object.assign({}, parsed);
          } catch (_je) {
            reqInit.body = req.body;
            return reqInit;
          }
        }
      } else if (req.body instanceof Uint8Array) {
        if (req.body.byteLength >= 7 && req.body[0] === 0) {
          const dv = new DataView(req.body.buffer, req.body.byteOffset, req.body.byteLength);
          const fLen = dv.getUint32(1, false);
          if (5 + fLen === req.body.byteLength) {
            const dec = getUtf8Decoder();
            const txt = dec ? dec.decode(req.body.subarray(5, 5 + fLen)).trim() : "";
            if (txt && txt[0] === "{") {
              try {
                const parsed = JSON.parse(txt);
                if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                  payloadObj = Object.assign({}, parsed);
                  useFramed = true;
                }
              } catch (_fe) {
                reqInit.body = req.body;
                return reqInit;
              }
            } else {
              reqInit.body = req.body;
              return reqInit;
            }
          } else {
            reqInit.body = req.body;
            return reqInit;
          }
        } else {
          reqInit.body = req.body;
          return reqInit;
        }
      }
    }
    payloadObj.forceRefresh = true;
    const jsonStr = JSON.stringify(payloadObj);
    stripHeaderCaseInsensitive(headers, "content-length");
    if (useFramed && typeof TextEncoder === "function" && typeof Uint8Array === "function") {
      const enc = new TextEncoder().encode(jsonStr);
      const out = new Uint8Array(5 + enc.byteLength);
      out[0] = 0;
      new DataView(out.buffer).setUint32(1, enc.byteLength >>> 0, false);
      out.set(enc, 5);
      reqInit.body = out;
    } else {
      if (!ct) headers["content-type"] = "application/json";
      reqInit.body = jsonStr;
    }
    return reqInit;
  }
  function readLoopbackCsrfToken() {
    try {
      const ac = typeof window !== "undefined" && window && window.__APP_CONFIG__;
      if (ac && typeof ac.csrfToken === "string" && ac.csrfToken.trim()) return ac.csrfToken.trim();
    } catch (_ce1) {}
    try {
      const ls = typeof window !== "undefined" && window && window.localStorage;
      const tok = ls && typeof ls.getItem === "function" ? ls.getItem("agy_session_csrf_token") : "";
      if (typeof tok === "string" && tok.trim()) return tok.trim();
    } catch (_ce2) {}
    return "";
  }
  function cloneSafeWsHeaders(rawHeaders) {
    if (!rawHeaders || typeof rawHeaders !== "object" || Array.isArray(rawHeaders)) return null;
    const out = {};
    let count = 0;
    for (const k of Object.keys(rawHeaders)) {
      if (count >= 16) break;
      const low = String(k).toLowerCase();
      if (low !== "x-codeium-csrf-token" && low !== "x-host-client" && low !== "x-host-ide-version" && low !== "x-host-browser-enabled" && low !== "content-type") continue;
      const v = rawHeaders[k];
      if (Array.isArray(v)) {
        const arr = v.filter((x) => typeof x === "string" && x.length <= 512).slice(0, 4);
        if (arr.length > 0) { out[k] = arr; count += 1; }
      } else if (typeof v === "string" && v.length <= 512) {
        out[k] = [v];
        count += 1;
      }
    }
    return count > 0 ? out : null;
  }
  function buildWsQuotaHeaders(recHeaders) {
    const src = recHeaders || lastConnectWsHeaders;
    const out = src ? cloneSafeWsHeaders(src) || {} : {};
    let hasCt = false;
    let csrfKey = "";
    for (const k of Object.keys(out)) {
      const low = k.toLowerCase();
      if (low === "content-type") { out[k] = ["application/json"]; hasCt = true; }
      if (low === "x-codeium-csrf-token") csrfKey = k;
    }
    if (!hasCt) out["Content-Type"] = ["application/json"];
    const liveTok = readLoopbackCsrfToken();
    if (liveTok) {
      out[csrfKey || "x-codeium-csrf-token"] = [liveTok];
    }
    return out;
  }
  function getDirectLoopbackCsrf() {
    const liveTok = readLoopbackCsrfToken();
    if (liveTok) return liveTok;
    if (lastConnectWsHeaders && typeof lastConnectWsHeaders === "object") {
      for (const k of Object.keys(lastConnectWsHeaders)) {
        if (k.toLowerCase() === "x-codeium-csrf-token") {
          const v = lastConnectWsHeaders[k];
          if (Array.isArray(v) && typeof v[0] === "string" && v[0].trim()) return v[0].trim();
          if (typeof v === "string" && v.trim()) return v.trim();
        }
      }
    }
    return "";
  }
  function buildWsQuotaPayload(procedure, rawPayload) {
    const base = rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
      ? Object.assign({}, rawPayload)
      : {};
    if (/\\/RetrieveUserQuotaSummary$/i.test(String(procedure || ""))) {
      base.forceRefresh = true;
    }
    return base;
  }
  function hasWrappedWsMessageFilter(ws) {
    return Boolean(ws && (wsRawOnMsgMap.has(ws) || (wsMessageListenersMap.has(ws) && wsMessageListenersMap.get(ws).size > 0)));
  }
  function replayObservedQuotaRpc(notifyResult) {
    pruneExpiredQuotaReqs();
    const fn = origFetchRef;
    const replayEpoch = quotaSlotEpoch;
    const fetchTargets = [];
    if (observedQuotaFetchReqs.summary) fetchTargets.push({ slot: "summary", req: observedQuotaFetchReqs.summary, targetUrl: observedQuotaFetchReqs.summary.url, derived: false });
    if (observedQuotaFetchReqs.status) fetchTargets.push({ slot: "status", req: observedQuotaFetchReqs.status, targetUrl: observedQuotaFetchReqs.status.url, derived: false });
    if (fetchTargets.length === 0 && observedQuotaFetchReqs.models) fetchTargets.push({ slot: "models", req: observedQuotaFetchReqs.models, targetUrl: observedQuotaFetchReqs.models.url, derived: false });

    const wsTargets = [];
    let hasWsRetrieveSummary = false;
    for (const slot of ["summary", "status", "models"]) {
      const rec = observedQuotaWsReqs[slot];
      if (rec && rec.ws && rec.ws.readyState === 1 && rec.procedure && hasWrappedWsMessageFilter(rec.ws)) {
        if (/\\/RetrieveUserQuotaSummary$/i.test(rec.procedure)) hasWsRetrieveSummary = true;
        wsTargets.push({ slot, rec, derived: false });
      }
    }
    // Upgrade GetUserStatus-only or GetUserQuotaSummary sessions to also call sibling official read-only
    // RetrieveUserQuotaSummary({ forceRefresh: true }) on the exact same open loopback socket so LanguageServer's
    // retrieveUserQuotaSummaryCache / FetchAvailableModelsCache never serves stale cached % for minutes.
    if (!hasWsRetrieveSummary && derivedQuotaSummaryUnsupportedEpoch !== replayEpoch && typeof origWsSendRef === "function") {
      let baseWs = null;
      for (let i = 0; i < wsTargets.length; i += 1) {
        const cand = wsTargets[i].rec;
        if (cand && cand.ws && cand.ws.readyState === 1 && LS_SERVICE_PROC_RE.test(cand.procedure || "")) {
          baseWs = cand.ws;
          break;
        }
      }
      if (!baseWs && lastActiveConnectWs && lastActiveConnectWs.readyState === 1 && hasWrappedWsMessageFilter(lastActiveConnectWs)) {
        baseWs = lastActiveConnectWs;
      }
      if (baseWs) {
        wsTargets.unshift({
          slot: "summary",
          rec: { ws: baseWs, procedure: RETRIEVE_QUOTA_SUMMARY_PROC, payload: { forceRefresh: true }, headers: buildWsQuotaHeaders(null), savedAt: Date.now() },
          derived: true,
        });
        hasWsRetrieveSummary = true;
      }
    }

    const hasFetchRetrieveSummary = fetchTargets.some((t) => /\\/RetrieveUserQuotaSummary(?:\\?|$)/i.test(String(t.targetUrl || "")));
    if (typeof fn === "function" && !hasWsRetrieveSummary && !hasFetchRetrieveSummary && derivedQuotaSummaryUnsupportedEpoch !== replayEpoch && fetchTargets.length > 0) {
      for (let i = 0; i < fetchTargets.length; i += 1) {
        const baseReq = fetchTargets[i].req;
        if (baseReq && typeof baseReq.url === "string" && isLoopbackHttpOrWsUrl(baseReq.url) && LS_SERVICE_PROC_RE.test(baseReq.url)) {
          const derivedUrl = baseReq.url.replace(LS_SERVICE_PROC_RE, "$1RetrieveUserQuotaSummary");
          if (derivedUrl !== baseReq.url) {
            fetchTargets.unshift({ slot: fetchTargets[i].slot, req: baseReq, targetUrl: derivedUrl, derived: true });
            break;
          }
        }
      }
    }

    const directCsrf = typeof fn === "function" && _pmOrigin && isLoopbackHttpOrWsUrl(_pmOrigin) && derivedQuotaSummaryUnsupportedEpoch !== replayEpoch
      ? getDirectLoopbackCsrf()
      : "";
    const runDirectSameOriginSummary = () => {
      if (!directCsrf || isPatchDisabled() || replayEpoch !== quotaSlotEpoch) return Promise.resolve(false);
      const targetUrl = _pmOrigin + RETRIEVE_QUOTA_SUMMARY_PROC;
      const reqHeaders = {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-codeium-csrf-token": directCsrf,
      };
      const wsMeta = lastConnectWsHeaders && typeof lastConnectWsHeaders === "object" ? lastConnectWsHeaders : null;
      if (wsMeta) {
        for (const hk of Object.keys(wsMeta)) {
          const low = hk.toLowerCase();
          if (low === "x-host-client" || low === "x-host-ide-version" || low === "x-host-browser-enabled") {
            const val = Array.isArray(wsMeta[hk]) ? wsMeta[hk][0] : wsMeta[hk];
            if (typeof val === "string" && val) reqHeaders[hk] = val;
          }
        }
      }
      return fn(targetUrl, {
        method: "POST",
        credentials: "same-origin",
        headers: reqHeaders,
        body: JSON.stringify({ forceRefresh: true }),
      }).then((res) => {
        if (!res || !res.ok || typeof res.clone !== "function") {
          if (res && (res.status === 400 || res.status === 404 || res.status === 501)) {
            derivedQuotaSummaryUnsupportedEpoch = replayEpoch;
          }
          return false;
        }
        const beforeObsSeq = quotaPayloadObservedSeq;
        const ct = res.headers && typeof res.headers.get === "function" ? String(res.headers.get("content-type") || "").toLowerCase() : "";
        const cloned = res.clone();
        if ((ct.indexOf("connect+") !== -1 || ct.indexOf("grpc") !== -1) && typeof cloned.arrayBuffer === "function") {
          return cloned.arrayBuffer().then((ab) => { observeQuotaBuffer(ab); return quotaPayloadObservedSeq > beforeObsSeq; }).catch(() => false);
        }
        return cloned.text().then((txt) => { observeQuotaJsonText(txt); return quotaPayloadObservedSeq > beforeObsSeq; }).catch(() => false);
      }).catch(() => false);
    };

    if ((typeof fn !== "function" || fetchTargets.length === 0) && wsTargets.length === 0 && !directCsrf) {
      if (notifyResult) postToPreload("quota-refresh-result", { ok: false, usedRpc: false });
      return;
    }
    forceNextQuotaEmit = true;
    const isRetrieveSummaryTarget = (urlOrProc) => /\\/RetrieveUserQuotaSummary(?:\\?|$)/i.test(String(urlOrProc || ""));
    const primaryFetchTargets = fetchTargets.filter((t) => isRetrieveSummaryTarget(t.targetUrl));
    const fallbackFetchTargets = fetchTargets.filter((t) => !isRetrieveSummaryTarget(t.targetUrl));
    const primaryWsTargets = wsTargets.filter((t) => isRetrieveSummaryTarget(t.rec && t.rec.procedure));
    const fallbackWsTargets = wsTargets.filter((t) => !isRetrieveSummaryTarget(t.rec && t.rec.procedure));

    const runFetchTarget = (entry) => {
      const { slot, req, targetUrl, derived } = entry;
      const pendingBody = !derived && req && req.bodyPending ? req.bodyPending : null;
      return Promise.resolve(pendingBody).then(() => {
        if (isPatchDisabled() || replayEpoch !== quotaSlotEpoch || observedQuotaFetchReqs[slot] !== req || !req.headers) {
          return false;
        }
        if (!isQuotaReqFresh(req, Date.now())) {
          wipeQuotaReqSnap(req);
          delete observedQuotaFetchReqs[slot];
          return false;
        }
        const reqInit = buildForceRefreshFetchInit(req, targetUrl, derived);
        if (!reqInit) return false;
        return fn(targetUrl, reqInit);
      }).then((res) => {
        if (!res || !res.ok || typeof res.clone !== "function") {
          if (derived && res && (res.status === 400 || res.status === 404 || res.status === 501)) {
            derivedQuotaSummaryUnsupportedEpoch = replayEpoch;
          } else if (!derived && res && (res.status === 401 || res.status === 403)) {
            wipeQuotaReqSnap(observedQuotaFetchReqs[slot]);
            delete observedQuotaFetchReqs[slot];
          }
          return false;
        }
        if (observedQuotaFetchReqs[slot] === req) req.savedAt = Date.now();
        const beforeObsSeq = quotaPayloadObservedSeq;
        const ct = res.headers && typeof res.headers.get === "function" ? String(res.headers.get("content-type") || "").toLowerCase() : "";
        const cloned = res.clone();
        if ((ct.indexOf("connect+") !== -1 || ct.indexOf("grpc") !== -1) && typeof cloned.arrayBuffer === "function") {
          return cloned.arrayBuffer().then((ab) => { observeQuotaBuffer(ab); return quotaPayloadObservedSeq > beforeObsSeq; }).catch(() => false);
        }
        return cloned.text().then((txt) => { observeQuotaJsonText(txt); return quotaPayloadObservedSeq > beforeObsSeq; }).catch(() => false);
      }).catch(() => false);
    };

    const runWsTarget = (entry) => {
      const { rec, derived } = entry;
      if (!hasWrappedWsMessageFilter(rec.ws)) return null;
      return new Promise((resolve) => {
        try {
          const beforeObsSeq = quotaPayloadObservedSeq;
          const sid = "rudex-q-" + Date.now() + "-" + (++syntheticQuotaWsSeq);
          addBoundedSet(syntheticQuotaWsStreamIds, sid, 64);
          addBoundedSet(quotaWsStreamIds, sid, 64);
          if (derived) addBoundedSet(derivedQuotaWsStreamIds, sid, 32);
          let settled = false;
          let finishTimer = null;
          const finish = (erroredUnsupported) => {
            if (settled) return;
            settled = true;
            if (finishTimer != null) safeClearTimeout(finishTimer);
            syntheticQuotaWsResolvers.delete(sid);
            const ok = quotaPayloadObservedSeq > beforeObsSeq;
            if (ok) {
              rec.savedAt = Date.now();
              if (derived && replayEpoch === quotaSlotEpoch && rec.ws && rec.ws.readyState === 1) {
                observedQuotaWsReqs.summary = {
                  ws: rec.ws,
                  procedure: RETRIEVE_QUOTA_SUMMARY_PROC,
                  payload: { forceRefresh: true },
                  headers: buildWsQuotaHeaders(rec.headers),
                  savedAt: Date.now(),
                };
              }
            } else if (derived && erroredUnsupported && replayEpoch === quotaSlotEpoch) {
              derivedQuotaSummaryUnsupportedEpoch = replayEpoch;
            }
            resolve(ok);
          };
          const startFrame = JSON.stringify({
            streamId: sid,
            type: "start",
            procedure: rec.procedure,
            stream: false,
            headers: buildWsQuotaHeaders(rec.headers),
            payload: buildWsQuotaPayload(rec.procedure, rec.payload),
          });
          if (_setTimeout) {
            syntheticQuotaWsResolvers.set(sid, finish);
            finishTimer = safeSetTimeout(() => finish(false), 7500);
            const cleanupTid = safeSetTimeout(() => {
              syntheticQuotaWsCleanupTimers.delete(cleanupTid);
              syntheticQuotaWsStreamIds.delete(sid);
              derivedQuotaWsStreamIds.delete(sid);
              quotaWsStreamIds.delete(sid);
              syntheticQuotaWsResolvers.delete(sid);
            }, 15000);
            if (cleanupTid != null) syntheticQuotaWsCleanupTimers.add(cleanupTid);
            origWsSendRef.call(rec.ws, startFrame);
          } else {
            origWsSendRef.call(rec.ws, startFrame);
            finish(false);
          }
        } catch (_wsErr) {
          resolve(false);
        }
      });
    };

    const runBatch = (fList, wList) => {
      const batch = [];
      if (typeof fn === "function") {
        for (let i = 0; i < fList.length; i += 1) batch.push(runFetchTarget(fList[i]));
      }
      if (typeof origWsSendRef === "function") {
        for (let i = 0; i < wList.length; i += 1) {
          const p = runWsTarget(wList[i]);
          if (p) batch.push(p);
        }
      }
      return batch;
    };

    const runFallbackOrDirect = (allowDirectFirst) => {
      const tryFallback = () => {
        const fbBatch = runBatch(fallbackFetchTargets, fallbackWsTargets);
        if (fbBatch.length === 0) {
          if (notifyResult) postToPreload("quota-refresh-result", { ok: false, usedRpc: true });
          return;
        }
        return Promise.all(fbBatch).then((fbResults) => {
          if (notifyResult) postToPreload("quota-refresh-result", { ok: fbResults.some(Boolean), usedRpc: true });
        });
      };
      if (allowDirectFirst && directCsrf && primaryFetchTargets.length === 0) {
        return runDirectSameOriginSummary().then((directOk) => {
          if (directOk) {
            if (notifyResult) postToPreload("quota-refresh-result", { ok: true, usedRpc: true });
            return;
          }
          return tryFallback();
        });
      }
      return tryFallback();
    };

    // Run authoritative RetrieveUserQuotaSummary({ forceRefresh: true }) FIRST without racing stale cached GetUserStatus.
    // Only fall back to GetUserStatus / ModelConfigs if RetrieveUserQuotaSummary failed or is unavailable.
    const primaryBatch = runBatch(primaryFetchTargets, primaryWsTargets);
    if (primaryBatch.length > 0) {
      Promise.all(primaryBatch).then((primaryResults) => {
        if (primaryResults.some(Boolean)) {
          if (notifyResult) postToPreload("quota-refresh-result", { ok: true, usedRpc: true });
          return;
        }
        return runFallbackOrDirect(true);
      }).catch(() => {
        if (notifyResult) postToPreload("quota-refresh-result", { ok: false, usedRpc: true });
      });
      return;
    }

    if (directCsrf) {
      runDirectSameOriginSummary().then((directOk) => {
        if (directOk) {
          if (notifyResult) postToPreload("quota-refresh-result", { ok: true, usedRpc: true });
          return;
        }
        return runFallbackOrDirect(false);
      }).catch(() => {
        if (notifyResult) postToPreload("quota-refresh-result", { ok: false, usedRpc: true });
      });
      return;
    }

    const fallbackBatch = runBatch(fallbackFetchTargets, fallbackWsTargets);
    if (fallbackBatch.length === 0) {
      if (notifyResult) postToPreload("quota-refresh-result", { ok: false, usedRpc: false });
      return;
    }
    Promise.all(fallbackBatch).then((results) => {
      if (notifyResult) {
        postToPreload("quota-refresh-result", { ok: results.some(Boolean), usedRpc: true });
      }
    }).catch(() => {
      if (notifyResult) postToPreload("quota-refresh-result", { ok: false, usedRpc: true });
    });
  }
  function emitExtractedQuota(parsed) {
    const accInfo = extractAccountIdentityFromRpcPayload(parsed);
    if (accInfo) {
      notifyAccountChangeIfNeeded(accInfo.email, accInfo.signedOut, false, Boolean(accInfo.signedIn));
    }
    const extracted = extractQuotaFromRpcPayload(parsed, Date.now(), cfg.locale || "ru");
    if (!extracted) return;
    quotaPayloadObservedSeq += 1;
    if (!extracted.accountEmail && lastObservedAccountEmail) {
      extracted.accountEmail = lastObservedAccountEmail;
    }
    const sig = JSON.stringify(extracted);
    const now = Date.now();
    if (extracted.isAuthoritative) lastAuthoritativeQuotaAt = now;
    if (!forceNextQuotaEmit && sig === lastQuotaRpcSig && now - lastQuotaRpcAt < 1200) return;
    forceNextQuotaEmit = false;
    lastQuotaRpcSig = sig;
    lastQuotaRpcAt = now;
    quotaRpcSeq += 1;
    postToPreload("quota-rpc", extracted);
  }
  function parseOneQuotaJsonChunk(chunk) {
    if (!looksLikeQuotaPayload(chunk)) return false;
    try {
      let jsonStr = chunk.trim();
      if (jsonStr.startsWith("data:")) jsonStr = jsonStr.slice(5).trim();
      if (!jsonStr) return false;
      if (jsonStr[0] !== "{" && jsonStr[0] !== "[") {
        const firstBrace = jsonStr.indexOf("{");
        if (firstBrace === -1 || firstBrace > 96) return false;
        jsonStr = jsonStr.slice(firstBrace);
      }
      emitExtractedQuota(JSON.parse(jsonStr));
      return true;
    } catch (_e) {
      return false;
    }
  }
  function observeQuotaJsonText(rawText) {
    if (!looksLikeQuotaPayload(rawText)) return;
    if (parseOneQuotaJsonChunk(rawText)) return;
    if (rawText.indexOf("\\n") !== -1) {
      const lines = rawText.split("\\n");
      for (let i = 0; i < lines.length && i < 64; i += 1) {
        const ln = lines[i];
        if (ln && ln.length >= 20) parseOneQuotaJsonChunk(ln);
      }
    }
  }
  function observeQuotaBuffer(buf) {
    try {
      const bytes = buf instanceof Uint8Array
        ? buf
        : (buf instanceof ArrayBuffer ? new Uint8Array(buf) : (ArrayBuffer.isView && ArrayBuffer.isView(buf) ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : null));
      if (!bytes || bytes.byteLength < 12 || bytes.byteLength > 2500000) return;
      const dec = getUtf8Decoder();
      if (!dec) return;
      // Handle Connect / gRPC-Web 5-byte length-prefixed JSON envelopes ([flags, len32be, payload...])
      if (bytes.byteLength >= 7 && (bytes[0] === 0 || bytes[0] === 2)) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let pos = 0;
        let frames = 0;
        while (pos + 5 <= bytes.byteLength && frames < 64) {
          const flags = bytes[pos];
          const len = dv.getUint32(pos + 1, false);
          if (len === 0 || pos + 5 + len > bytes.byteLength) break;
          if ((flags & 1) === 0) {
            const chunkTxt = dec.decode(bytes.subarray(pos + 5, pos + 5 + len));
            observeQuotaJsonText(chunkTxt);
          }
          pos += 5 + len;
          frames += 1;
        }
        if (frames > 0) return;
      }
      observeQuotaJsonText(dec.decode(bytes));
    } catch (_e) {}
  }
  function observeQuotaStreamResponse(cloned, ct, pendingSnap) {
    try {
      const reader = cloned && cloned.body && typeof cloned.body.getReader === "function" ? cloned.body.getReader() : null;
      if (!reader) return false;
      const streamEpoch = pendingSnap && typeof pendingSnap.epoch === "number" ? pendingSnap.epoch : quotaSlotEpoch;
      const isFramed = ct.indexOf("connect+") !== -1 || ct.indexOf("grpc") !== -1;
      const dec = new TextDecoder("utf-8");
      let binChunks = [];
      let binTotalBytes = 0;
      let expectedFrameTotal = 0;
      let txtBuf = "";
      const resetBinBuf = () => {
        binChunks = [];
        binTotalBytes = 0;
        expectedFrameTotal = 0;
      };
      const readHeaderByte = (idx) => {
        let pos = idx;
        for (let ci = 0; ci < binChunks.length; ci += 1) {
          const c = binChunks[ci];
          if (pos < c.byteLength) return c[pos];
          pos -= c.byteLength;
        }
        return 0;
      };
      const mergeBinChunks = () => {
        if (binChunks.length === 0) return new Uint8Array(0);
        if (binChunks.length === 1) return binChunks[0];
        const out = new Uint8Array(binTotalBytes);
        let p = 0;
        for (let ci = 0; ci < binChunks.length; ci += 1) {
          const c = binChunks[ci];
          out.set(c, p);
          p += c.byteLength;
        }
        return out;
      };
      const maybeSaveSnap = (beforeObsSeq, sampleTxt) => {
        if (!pendingSnap) return;
        if (isPatchDisabled() || pendingSnap.epoch !== quotaSlotEpoch) {
          wipeQuotaReqSnap(pendingSnap);
          return;
        }
        if (quotaPayloadObservedSeq > beforeObsSeq) {
          const isFull = typeof sampleTxt === "string" && sampleTxt.indexOf("buckets") !== -1 && sampleTxt.indexOf("groups") !== -1;
          saveObservedQuotaFetchSnap(isFull ? "summary" : "status", pendingSnap, false);
        }
      };
      const cancelReaderSafe = () => {
        try {
          if (typeof reader.cancel === "function") reader.cancel().catch(() => {});
        } catch (_ce) {}
      };
      const pump = () => {
        if (isPatchDisabled() || streamEpoch !== quotaSlotEpoch || (pendingSnap && pendingSnap.epoch !== quotaSlotEpoch)) {
          if (pendingSnap) wipeQuotaReqSnap(pendingSnap);
          cancelReaderSafe();
          return;
        }
        reader.read().then(({ done, value }) => {
          try {
            if (isPatchDisabled() || streamEpoch !== quotaSlotEpoch || (pendingSnap && pendingSnap.epoch !== quotaSlotEpoch)) {
              if (pendingSnap) wipeQuotaReqSnap(pendingSnap);
              cancelReaderSafe();
              return;
            }
            if (value && value.byteLength > 0) {
              if (isFramed) {
                if (binTotalBytes + value.byteLength <= 2500000) {
                  binChunks.push(value);
                  binTotalBytes += value.byteLength;
                  if (expectedFrameTotal === 0 && binTotalBytes >= 5) {
                    const hdrFlags = readHeaderByte(0);
                    if (hdrFlags !== 0 && hdrFlags !== 1 && hdrFlags !== 2 && hdrFlags !== 3) {
                      resetBinBuf();
                    } else {
                      const hdrLen = (((readHeaderByte(1) << 24) >>> 0) + (readHeaderByte(2) << 16) + (readHeaderByte(3) << 8) + readHeaderByte(4)) >>> 0;
                      if (hdrLen > 2500000) resetBinBuf();
                      else expectedFrameTotal = 5 + hdrLen;
                    }
                  }
                  if (expectedFrameTotal > 0 && binTotalBytes >= expectedFrameTotal) {
                    const merged = mergeBinChunks();
                    let offset = 0;
                    let frames = 0;
                    let malformed = false;
                    while (offset + 5 <= merged.byteLength && frames < 64) {
                      const flags = merged[offset];
                      if (flags !== 0 && flags !== 1 && flags !== 2 && flags !== 3) { malformed = true; break; }
                      const len = new DataView(merged.buffer, merged.byteOffset + offset + 1, 4).getUint32(0, false);
                      if (len === 0) {
                        offset += 5;
                        frames += 1;
                        continue;
                      }
                      if (len > 2500000) { malformed = true; break; }
                      if (offset + 5 + len > merged.byteLength) break;
                      if ((flags & 1) === 0) {
                        const beforeObsSeq = quotaPayloadObservedSeq;
                        const frameTxt = dec.decode(merged.subarray(offset + 5, offset + 5 + len));
                        observeQuotaJsonText(frameTxt);
                        maybeSaveSnap(beforeObsSeq, frameTxt);
                      }
                      offset += 5 + len;
                      frames += 1;
                    }
                    if (malformed || offset >= merged.byteLength) {
                      resetBinBuf();
                    } else {
                      const rem = merged.slice(offset);
                      if (rem.byteLength >= 5) {
                        const nextFlags = rem[0];
                        const nextLen = new DataView(rem.buffer, rem.byteOffset + 1, 4).getUint32(0, false);
                        if ((nextFlags !== 0 && nextFlags !== 1 && nextFlags !== 2 && nextFlags !== 3) || nextLen > 2500000) {
                          resetBinBuf();
                        } else {
                          binChunks = [rem];
                          binTotalBytes = rem.byteLength;
                          expectedFrameTotal = 5 + nextLen;
                        }
                      } else {
                        binChunks = [rem];
                        binTotalBytes = rem.byteLength;
                        expectedFrameTotal = 0;
                      }
                    }
                  }
                } else {
                  resetBinBuf();
                }
              } else {
                txtBuf += dec.decode(value, { stream: true });
                if (txtBuf.length > 2500000) txtBuf = txtBuf.slice(-262144);
                const nlIdx = txtBuf.lastIndexOf("\\n");
                if (nlIdx !== -1) {
                  const ready = txtBuf.slice(0, nlIdx);
                  txtBuf = txtBuf.slice(nlIdx + 1);
                  const beforeObsSeq = quotaPayloadObservedSeq;
                  observeQuotaJsonText(ready);
                  maybeSaveSnap(beforeObsSeq, ready);
                }
              }
            }
            if (done) {
              if (isFramed && binTotalBytes >= 12) {
                const finalBuf = mergeBinChunks();
                resetBinBuf();
                const beforeObsSeq = quotaPayloadObservedSeq;
                observeQuotaBuffer(finalBuf);
                maybeSaveSnap(beforeObsSeq, "");
              } else if (!isFramed && txtBuf.trim()) {
                const beforeObsSeq = quotaPayloadObservedSeq;
                observeQuotaJsonText(txtBuf);
                maybeSaveSnap(beforeObsSeq, txtBuf);
              }
              return;
            }
            pump();
          } catch (_e2) {
            cancelReaderSafe();
          }
        }).catch(() => {
          cancelReaderSafe();
        });
      };
      pump();
      return true;
    } catch (_e) {
      return false;
    }
  }

  let cachedWorkletBlobUrl = "";
  let cachedWorkletKey = "";
  const workletBlobCache = new Map();

  function getWorkletBlobUrl() {
    const key = String(cfg.voiceChunkMs || 40) + ":" + (cfg.voiceDspFilter ? "1" : "0");
    if (workletBlobCache.has(key)) {
      cachedWorkletBlobUrl = workletBlobCache.get(key);
      cachedWorkletKey = key;
      return cachedWorkletBlobUrl;
    }
    if (!cfg.workletSource) return "";
    try {
      const BlobCtor = typeof Blob === "function" ? Blob : (_win && typeof _win.Blob === "function" ? _win.Blob : null);
      const UrlObj = typeof URL !== "undefined" && URL ? URL : (_win && _win.URL ? _win.URL : null);
      if (!BlobCtor || !UrlObj || typeof UrlObj.createObjectURL !== "function") return "";
      const blob = new BlobCtor([cfg.workletSource], { type: "application/javascript" });
      const nextUrl = UrlObj.createObjectURL(blob);
      workletBlobCache.set(key, nextUrl);
      cachedWorkletBlobUrl = nextUrl;
      cachedWorkletKey = key;
      // Delay revoking evicted blob URLs so any in-flight AudioWorklet.addModule() never fails mid-load
      if (workletBlobCache.size > 6) {
        const oldestKey = workletBlobCache.keys().next().value;
        const oldestUrl = oldestKey !== undefined ? workletBlobCache.get(oldestKey) : "";
        if (oldestKey !== undefined) workletBlobCache.delete(oldestKey);
        if (oldestUrl && typeof UrlObj.revokeObjectURL === "function") {
          safeSetTimeout(() => {
            try { UrlObj.revokeObjectURL(oldestUrl); } catch (_r) {}
          }, 15000);
        }
      }
      return cachedWorkletBlobUrl;
    } catch (_e) {
      return "";
    }
  }

  function postToPreload(kind, payload) {
    const targetOrigin = kind === "composer-file" ? _pmOrigin : _pmControlOrigin;
    if (!targetOrigin || targetOrigin === "null") return;
    try {
      window.postMessage({ __rudexVoice: kind, payload }, targetOrigin);
    } catch (_e) {}
  }

  let voiceStateSeq = 0;
  function emitVoiceState(active, extra) {
    voiceStateSeq += 1;
    const detail = Object.assign({ active: Boolean(active), languages: cfg.languages || [], mode: "cloud", _seq: voiceStateSeq }, extra || {});
    postToPreload("voice-state", detail);
    try {
      const CustEv = typeof CustomEvent === "function" ? CustomEvent : (_win && typeof _win.CustomEvent === "function" ? _win.CustomEvent : null);
      if (CustEv) window.dispatchEvent(new CustEv("rudex:voice-stream-state", { detail }));
    } catch (_e) {}
  }

  function cleanText(text) {
    return cfg.voiceTextCleanup ? cleanDictationText(text) : text;
  }

  // Bounded, user-cancellable auto-resume when Antigravity's upstream StreamAudioTranscription drops mid-session
  const VOICE_RECONNECT_DELAYS = [600, 1500, 3000];
  const VOICE_RECONNECT_HEALTHY_MS = 20000;
  const VOICE_RECONNECT_START_GUARD_MS = 6000;
  const voiceReconnect = {
    timer: null,
    startGuardTimer: null,
    healthyTimer: null,
    attempts: 0,
    active: false,
    awaitingStart: false,
    dismissBannerPending: false,
    cancelBound: false,
  };
  const onUserCancelReconnectClick = (ev) => {
    if (!ev || ev.isTrusted === false) return;
    const tgt = ev.target;
    if (tgt && typeof tgt.closest === "function" && tgt.closest('button, [role="button"]')) {
      cancelAutoResume(true, false);
    }
  };
  const onUserCancelReconnectKey = (ev) => {
    if (!ev || ev.isTrusted === false) return;
    if (ev.key === "Escape" || (ev.key === "Enter" && !ev.shiftKey)) {
      cancelAutoResume(true, false);
    }
  };
  function detachReconnectCancelListeners() {
    if (!voiceReconnect.cancelBound) return;
    voiceReconnect.cancelBound = false;
    try {
      const docRef = typeof document !== "undefined" && document ? document : (_win && _win.document ? _win.document : null);
      if (docRef && typeof docRef.removeEventListener === "function") {
        docRef.removeEventListener("click", onUserCancelReconnectClick, true);
        docRef.removeEventListener("keydown", onUserCancelReconnectKey, true);
      }
    } catch (_e) {}
  }
  function attachReconnectCancelListeners() {
    if (voiceReconnect.cancelBound) return;
    try {
      const docRef = typeof document !== "undefined" && document ? document : (_win && _win.document ? _win.document : null);
      if (docRef && typeof docRef.addEventListener === "function") {
        docRef.addEventListener("click", onUserCancelReconnectClick, true);
        docRef.addEventListener("keydown", onUserCancelReconnectKey, true);
        voiceReconnect.cancelBound = true;
      }
    } catch (_e) {}
  }
  function clearReconnectHealthyTimer() {
    if (voiceReconnect.healthyTimer != null) {
      safeClearTimeout(voiceReconnect.healthyTimer);
      voiceReconnect.healthyTimer = null;
    }
  }
  function armReconnectHealthyTimer() {
    clearReconnectHealthyTimer();
    if (voiceReconnect.attempts <= 0 || !_setTimeout) return;
    voiceReconnect.healthyTimer = safeSetTimeout(() => {
      voiceReconnect.healthyTimer = null;
      if (cloudStreamsById.size > 0) {
        voiceReconnect.attempts = 0;
      }
    }, VOICE_RECONNECT_HEALTHY_MS);
  }
  function cancelAutoResume(resetAttempts, silent) {
    const wasBusy = Boolean(voiceReconnect.active || voiceReconnect.awaitingStart);
    if (voiceReconnect.timer != null) {
      safeClearTimeout(voiceReconnect.timer);
      voiceReconnect.timer = null;
    }
    if (voiceReconnect.startGuardTimer != null) {
      safeClearTimeout(voiceReconnect.startGuardTimer);
      voiceReconnect.startGuardTimer = null;
    }
    voiceReconnect.active = false;
    voiceReconnect.awaitingStart = false;
    detachReconnectCancelListeners();
    if (resetAttempts) {
      clearReconnectHealthyTimer();
      voiceReconnect.attempts = 0;
      voiceReconnect.dismissBannerPending = false;
    }
    if (wasBusy && !silent && cloudStreamsById.size === 0 && isVoiceBadgeOptActive()) {
      emitVoiceState(false, { mode: "cloud", reconnecting: false });
    }
  }
  function isTransientDictationError(parsed, isWsClose) {
    if (isWsClose) return true;
    let raw = "";
    try {
      const errObj = parsed && (parsed.error !== undefined ? parsed.error : (parsed.payload && parsed.payload.error));
      if (typeof errObj === "string") raw = errObj;
      else if (errObj && typeof errObj === "object") {
        raw = [errObj.code, errObj.status, errObj.name, errObj.message].filter((v) => v != null).join(" ");
      }
      if (parsed && typeof parsed.message === "string") raw += " " + parsed.message;
      if (parsed && typeof parsed.code !== "undefined") raw += " " + String(parsed.code);
    } catch (_e) {}
    const txt = String(raw || "").trim();
    if (/permission|denied|not\\s*allowed|unauthenticated|unauthorized|forbidden|invalid_?argument|resource_?exhausted|quota|unsupported|microphone|no\\s+audio/i.test(txt)) {
      return false;
    }
    if (!txt) return true;
    return /network|lost\\s+connection|disconnect|unavailable|deadline|timeout|timed\\s*out|aborted|internal|reset|eof|broken\\s+pipe|closed|transport|stream|cancel|unknown|50[0234]|\\b1[34]\\b/i.test(txt);
  }
  function dismissStaleDictationErrorBanner() {
    try {
      const docRef = typeof document !== "undefined" && document ? document : (_win && _win.document ? _win.document : null);
      if (!docRef || typeof docRef.querySelectorAll !== "function") return;
      const errRe = /voice dictation error|voice dictation lost connection|ошибка голосового ввода|голосовой ввод потерял соединение/i;
      const nodes = docRef.querySelectorAll('[role="alert"], [role="status"]');
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const el = nodes[i];
        if (!el || typeof el.closest !== "function") continue;
        if (el.closest("#rudex-studio-host, [data-testid='agent-response'], [data-testid='user-message-content']")) continue;
        const txt = String(el.textContent || "").trim();
        if (!txt || txt.length > 260 || !errRe.test(txt)) continue;
        const btns = typeof el.querySelectorAll === "function" ? el.querySelectorAll("button") : null;
        if (!btns || btns.length === 0 || btns.length > 2) continue;
        for (let bi = 0; bi < btns.length; bi += 1) {
          const b = btns[bi];
          if (!b || isSendActionButton(b)) continue;
          const bLbl = String((b.getAttribute && (b.getAttribute("aria-label") || b.getAttribute("title"))) || b.textContent || "").trim();
          const hasSvgOnly = !bLbl && typeof b.querySelector === "function" && Boolean(b.querySelector("svg"));
          if (/close|dismiss|закры|×|✕/i.test(bLbl) || hasSvgOnly) {
            if (typeof b.click === "function") b.click();
            return;
          }
        }
      }
    } catch (_e) {}
  }
  function canAutoResumeStream(st, isWsClose, parsed) {
    if (isPatchDisabled() || !isVoiceOptActive() || !_setTimeout) return false;
    if (!st || !st.sawReady || st.endRequestedAt > 0 || st.abortedOnSend || st.cancelledByUser) return false;
    if (voiceReconnect.active || voiceReconnect.awaitingStart) return false;
    if (_nav && _nav.onLine === false) return false;
    if (voiceReconnect.attempts >= VOICE_RECONNECT_DELAYS.length) return false;
    return isTransientDictationError(parsed, isWsClose);
  }
  function scheduleAutoResume() {
    const attempt = voiceReconnect.attempts + 1;
    const delay = VOICE_RECONNECT_DELAYS[Math.min(attempt - 1, VOICE_RECONNECT_DELAYS.length - 1)];
    clearReconnectHealthyTimer();
    clearOrphanMicSweep();
    voiceReconnect.attempts = attempt;
    voiceReconnect.active = true;
    voiceReconnect.dismissBannerPending = true;
    attachReconnectCancelListeners();
    emitVoiceState(true, { mode: "cloud", reconnecting: true, attempt, maxAttempts: VOICE_RECONNECT_DELAYS.length });
    voiceReconnect.timer = safeSetTimeout(() => {
      voiceReconnect.timer = null;
      voiceReconnect.active = false;
      if (isPatchDisabled() || !isVoiceOptActive() || (_nav && _nav.onLine === false)) {
        cancelAutoResume(true, false);
        return;
      }
      if (cloudStreamsById.size > 0) {
        detachReconnectCancelListeners();
        return;
      }
      const docRef = typeof document !== "undefined" && document ? document : (_win && _win.document ? _win.document : null);
      const studioHost = docRef && typeof docRef.getElementById === "function" ? docRef.getElementById("rudex-studio-host") : null;
      const found = findNativeDictationButton(docRef, studioHost);
      if (!found || !found.button || typeof found.button.click !== "function") {
        voiceReconnect.awaitingStart = false;
        detachReconnectCancelListeners();
        emitVoiceState(false, { mode: "cloud", reconnecting: false });
        return;
      }
      if (found.active) {
        detachReconnectCancelListeners();
        return;
      }
      voiceReconnect.awaitingStart = true;
      voiceReconnect.startGuardTimer = safeSetTimeout(() => {
        voiceReconnect.startGuardTimer = null;
        if (voiceReconnect.awaitingStart && cloudStreamsById.size === 0) {
          voiceReconnect.awaitingStart = false;
          detachReconnectCancelListeners();
          emitVoiceState(false, { mode: "cloud", reconnecting: false });
        }
      }, VOICE_RECONNECT_START_GUARD_MS);
      try {
        found.button.click();
      } catch (_ce) {
        cancelAutoResume(true, false);
      }
    }, delay);
  }

  // Native Gemini Cloud StreamAudioTranscription tracking for Verbatim Anti-Rewrite, Mid-Send Deduplication & Fast-Stop Finalizer
  const cloudStreamsById = new Map();
  const cloudStreamsBySession = new Map();
  const suppressedCloudStreamIds = new Set();
  const abortedOnSendStreamIds = new Set();
  const abortedOnSendSessionIds = new Set();
  const passiveVoiceStreamIds = new Set();
  let recentVoiceStreamId = "";
  let recentVoiceStreamAt = 0;
  let postSendSuppressUntil = 0;
  const wsRawOnMsgMap = new WeakMap();
  const wsMessageListenersMap = new WeakMap();
  const normalizeVoiceBaseline = (s) => {
    if (typeof s !== "string" || !s) return "";
    const toks = s
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[\\u2010\\u2011]/g, "-")
      .replace(/’/g, "'")
      .match(/[\\p{L}\\p{M}\\p{N}]+(?:[-'][\\p{L}\\p{M}\\p{N}]+)*/gu);
    return toks ? toks.join(" ") : "";
  };

  function makeMessageEvent(initObj) {
    const MsgEv = typeof MessageEvent === "function" ? MessageEvent : (_win && typeof _win.MessageEvent === "function" ? _win.MessageEvent : null);
    return MsgEv ? new MsgEv("message", initObj) : Object.assign({ type: "message" }, initObj || {});
  }

  function deliverSyntheticToSocket(ws, obj) {
    if (!ws) return;
    let delivered = false;
    const dataStr = JSON.stringify(obj);
    const fn = wsRawOnMsgMap.get(ws) || ws.onmessage;
    if (typeof fn === "function") {
      try {
        fn.call(ws, makeMessageEvent({ data: dataStr }));
        delivered = true;
      } catch (_e) {}
    }
    const listenerMap = wsMessageListenersMap.get(ws);
    if (listenerMap && listenerMap.size > 0) {
      for (const origListener of Array.from(listenerMap.keys())) {
        try {
          const ev = makeMessageEvent({ data: dataStr });
          if (typeof origListener === "function") origListener.call(ws, ev);
          else if (origListener && typeof origListener.handleEvent === "function") origListener.handleEvent(ev);
          delivered = true;
        } catch (_e) {}
      }
    }
    return delivered;
  }

  function cleanupCloudStream(st, opts) {
    if (!st) return;
    if (st.settleTimer) {
      safeClearInterval(st.settleTimer);
      st.settleTimer = null;
    }
    st.closed = true;
    cloudStreamsById.delete(st.streamId);
    if (st.sessionId) cloudStreamsBySession.delete(st.sessionId);
    if (cloudStreamsById.size === 0) {
      clearReconnectHealthyTimer();
      if (!(opts && opts.suppressEmit)) {
        if (isVoiceBadgeOptActive()) emitVoiceState(false, { mode: "cloud" });
        scheduleOrphanMicSweep();
      }
    }
  }

  function finalizeCloudStreamFast(st) {
    if (!st || st.closed) return;
    const draft = String(st.peakInterim || st.lastInterim || "").trim();
    const outText = draft ? cleanText(draft) : "";
    const wsRef = st.ws;
    const sid = st.streamId;
    addBoundedSet(suppressedCloudStreamIds, sid, 64);
    cleanupCloudStream(st);
    if (outText) {
      deliverSyntheticToSocket(wsRef, {
        streamId: sid,
        type: "data",
        payload: { transcription: { text: outText, isFinal: true } },
      });
    }
    deliverSyntheticToSocket(wsRef, {
      streamId: sid,
      type: "data",
      payload: { complete: {} },
    });
    deliverSyntheticToSocket(wsRef, {
      streamId: sid,
      type: "end",
    });
  }

  function armFastFinalize(st) {
    if (!st || st.closed || !cfg.voiceEnabled || cfg.voiceFastFinalize !== true || !_setInterval) return;
    if (!st.endRequestedAt) st.endRequestedAt = Date.now();
    if (st.settleTimer) return;
    st.settleTimer = safeSetInterval(() => {
      if (st.closed) {
        safeClearInterval(st.settleTimer);
        st.settleTimer = null;
        return;
      }
      const now = Date.now();
      const elapsed = now - st.endRequestedAt;
      const chunkQuietMs = st.lastAudioChunkAt > 0 ? (now - st.lastAudioChunkAt) : elapsed;
      const draft = String(st.peakInterim || st.lastInterim || "").trim();
      if (st.committedAny && !draft) {
        // Wait at least 950ms (and >=550ms after last audio chunk) so trailing words spoken after a pause are never cut off!
        if (elapsed >= 950 && chunkQuietMs >= 550) finalizeCloudStreamFast(st);
        return;
      }
      if (draft) {
        const quietMs = st.lastInterimAt > 0 ? (now - st.lastInterimAt) : elapsed;
        if ((elapsed >= 520 && quietMs >= 260 && chunkQuietMs >= 450) || (elapsed >= 1400 && chunkQuietMs >= 550)) {
          finalizeCloudStreamFast(st);
        }
        return;
      }
      // No text received yet (very short click-speak-stop): let Gemini finish naturally
      if (elapsed >= 2600) {
        safeClearInterval(st.settleTimer);
        st.settleTimer = null;
      }
    }, 60);
  }

  function findCloudStreamBySession(sessionId) {
    if (sessionId && cloudStreamsBySession.has(sessionId)) {
      return cloudStreamsBySession.get(sessionId);
    }
    if (cloudStreamsById.size === 1) {
      return cloudStreamsById.values().next().value || null;
    }
    return null;
  }

  function abortActiveVoiceStreamsOnSend(opts) {
    const silent = Boolean(opts && opts.silent);
    const now = Date.now();
    activeFetchVoiceUntil = 0;
    cancelAutoResume(true, silent);
    let abortedAny = false;
    if (cloudStreamsById.size > 0) {
      const list = Array.from(cloudStreamsById.values());
      for (let i = 0; i < list.length; i += 1) {
        const st = list[i];
        if (!st) continue;
        st.abortedOnSend = true;
        st.lastInterim = "";
        st.peakInterim = "";
        st.peakWordCount = 0;
        st.lastFinalNorm = "";
        st.lastFinalText = "";
        st.sawNewInterimAfterFinal = false;
        st.sentBaselineNorm = "";
        st.suppressAfterSendUntil = 0;
        addBoundedSet(abortedOnSendStreamIds, st.streamId, 64);
        if (st.sessionId) addBoundedSet(abortedOnSendSessionIds, st.sessionId, 64);
        cleanupCloudStream(st);
        abortedAny = true;
      }
    }
    if (!isVoiceOptActive()) {
      return;
    }
    if (passiveVoiceStreamIds.size > 0) {
      for (const psid of Array.from(passiveVoiceStreamIds)) {
        addBoundedSet(abortedOnSendStreamIds, psid, 64);
        passiveVoiceStreamIds.delete(psid);
        abortedAny = true;
      }
    }
    if (recentVoiceStreamId && (now - recentVoiceStreamAt) <= 15000) {
      addBoundedSet(abortedOnSendStreamIds, recentVoiceStreamId, 64);
      abortedAny = true;
    }
    postSendSuppressUntil = now + 2500;
    if (abortedAny && !silent && isVoiceOptActive()) {
      emitVoiceState(false, { mode: "cloud", abortedOnSend: true });
    }
  }

  function markVoiceStreamsSentInPlace(sentHintText) {
    if (!isVoiceOptActive()) return;
    const now = Date.now();
    cancelAutoResume(true, false);
    if (cloudStreamsById.size > 0) {
      const list = Array.from(cloudStreamsById.values());
      for (let i = 0; i < list.length; i += 1) {
        const st = list[i];
        if (!st || st.closed) continue;
        if (st.settleTimer) {
          safeClearInterval(st.settleTimer);
          st.settleTimer = null;
        }
        if (st.endRequestedAt > 0) {
          st.abortedOnSend = true;
          addBoundedSet(abortedOnSendStreamIds, st.streamId, 64);
          if (st.sessionId) addBoundedSet(abortedOnSendSessionIds, st.sessionId, 64);
          cleanupCloudStream(st);
          continue;
        }
        const baseSrc = (typeof sentHintText === "string" && sentHintText.trim())
          ? sentHintText.trim()
          : String(st.peakInterim || st.lastInterim || st.lastFinalText || "").trim();
        st.sentAt = now;
        st.suppressAfterSendUntil = now + 2600;
        st.sentBaselineNorm = normalizeVoiceBaseline(cfg.voiceTextCleanup ? cleanText(baseSrc) : baseSrc);
        st.lastInterim = "";
        st.peakInterim = "";
        st.peakWordCount = 0;
        st.sawNewInterimAfterFinal = false;
      }
    }
    if (passiveVoiceStreamIds.size > 0) {
      for (const psid of Array.from(passiveVoiceStreamIds)) {
        addBoundedSet(abortedOnSendStreamIds, psid, 64);
        passiveVoiceStreamIds.delete(psid);
      }
    }
    if (recentVoiceStreamId && !cloudStreamsById.has(recentVoiceStreamId) && (now - recentVoiceStreamAt) <= 15000) {
      addBoundedSet(abortedOnSendStreamIds, recentVoiceStreamId, 64);
      postSendSuppressUntil = now + 2200;
    }
  }

  const onSyncAbortVoiceEvent = () => {
    if (isPatchDisabled()) return;
    abortActiveVoiceStreamsOnSend();
  };
  registerWindowListener("rudex:abort-voice-on-send", onSyncAbortVoiceEvent);

  const isTrustedWindowMsgOrigin = (ev) => {
    if (!ev) return false;
    const org = ev.origin;
    if (org === "null") return false;
    if (_pmInfo.opaque) return false;
    if (_pmInfo.headless) return org === undefined || org === "";
    return typeof org === "string" && org === _pmInfo.origin;
  };
  const onWindowMsg = (ev) => {
    if (!ev || ev.source !== window || !isTrustedWindowMsgOrigin(ev) || !ev.data || typeof ev.data !== "object") return;
    const kind = ev.data.__rudexVoice;
    if (kind === "disable-all") {
      patchCtrl.disable();
      return;
    }
    if (isPatchDisabled()) return;
    if (kind === "opt-config" && ev.data.payload && typeof ev.data.payload === "object") {
      const wasVoiceActive = isVoiceOptActive();
      // Security: explicitly exclude workletSource from postMessage config updates so same-origin scripts
      // cannot inject arbitrary JS into AudioWorkletGlobalScope via Trusted Types blob minting.
      const safePatch = {};
      const srcPatch = ev.data.payload;
      for (const k in srcPatch) {
        if (!Object.prototype.hasOwnProperty.call(srcPatch, k) || k === "workletSource" || k === "__proto__" || k === "constructor" || k === "prototype") continue;
        safePatch[k] = srcPatch[k];
      }
      cfg = Object.assign({}, cfg, safePatch);
      if (!isVoiceOptActive()) {
        const hadStreams = cloudStreamsById.size > 0 || activeFetchVoiceUntil > 0;
        safeClearTimeout(orphanMicSweepTimer);
        orphanMicSweepTimer = null;
        activeFetchVoiceUntil = 0;
        postSendSuppressUntil = 0;
        recentVoiceStreamId = "";
        passiveVoiceStreamIds.clear();
        abortedOnSendStreamIds.clear();
        abortedOnSendSessionIds.clear();
        suppressedCloudStreamIds.clear();
        cancelAutoResume(true, false);
        if (cloudStreamsById.size > 0) {
          for (const st of Array.from(cloudStreamsById.values())) {
            if (st && st.settleTimer) {
              safeClearInterval(st.settleTimer);
              st.settleTimer = null;
            }
            if (st) st.closed = true;
          }
          cloudStreamsById.clear();
          cloudStreamsBySession.clear();
        }
        if (wasVoiceActive || hadStreams) {
          emitVoiceState(false, { mode: "cloud", micStatus: "ok", micError: "" });
        }
      }
      return;
    }
    if (kind === "abort-on-send") {
      abortActiveVoiceStreamsOnSend();
      return;
    }
    if (kind === "request-quota-refresh") {
      replayObservedQuotaRpc(true);
    }
  };
  registerWindowListener("message", onWindowMsg);

  const onUnloadSweep = () => {
    cancelAutoResume(true, true);
    stopOrphanedDictationStreams(true);
  };
  const onOfflineCancel = () => {
    cancelAutoResume(true, false);
  };
  try {
    registerWindowListener("offline", onOfflineCancel);
    registerWindowListener("pagehide", onUnloadSweep);
    registerWindowListener("beforeunload", onUnloadSweep);
  } catch (_e) {}

  // 1. Upgrade AudioWorklet.prototype.addModule ONLY for Dictation (/audio_processor.js).
  // NEVER touch inline data:application/javascript;base64 worklets used by Antigravity Live Voice Mode
  // (Voice Mode requires native 40ms/640-sample unmodified PCM frames for low-latency VAD & 120ms barge-in).
  try {
    const AWRef = typeof AudioWorklet !== "undefined" ? AudioWorklet : (_win && _win.AudioWorklet ? _win.AudioWorklet : null);
    const AWProto = AWRef ? AWRef.prototype : null;
    let workletDisabledAfterMismatch = false;
    let ttPolicy = null;
    let ttPolicyTried = false;
    const wrapTrustedScriptUrl = (rawUrl) => {
      if (!rawUrl || typeof window.trustedTypes === "undefined" || !window.trustedTypes) return rawUrl;
      try {
        if (!ttPolicyTried) {
          ttPolicyTried = true;
          if (typeof window.trustedTypes.createPolicy === "function") {
            ttPolicy = window.trustedTypes.createPolicy("rudex-voice-worklet", {
              createScriptURL: (u) => (typeof u === "string" && u.startsWith("blob:") ? u : ""),
            });
          }
        }
        if (ttPolicy && typeof ttPolicy.createScriptURL === "function") {
          return ttPolicy.createScriptURL(rawUrl);
        }
      } catch (_te) {}
      return rawUrl;
    };
    if (AWProto && typeof AWProto.addModule === "function" && !AWProto.__rudexPatched) {
      const origAddModule = AWProto.addModule;
      let workletConsecFailures = 0;
      const wrappedAddModule = function rudexAddModule(moduleURL, options) {
        if (workletDisabledAfterMismatch || !isVoiceHardwareOptActive()) {
          return origAddModule.call(this, moduleURL, options);
        }
        try {
          const wantsUpgrade = Boolean(cfg.voiceInputMode === "dictation_stt" && (cfg.voiceDspFilter === true || (Number(cfg.voiceChunkMs) && Number(cfg.voiceChunkMs) !== 40)));
          if (!wantsUpgrade) {
            return origAddModule.call(this, moduleURL, options);
          }
          const urlStr = typeof moduleURL === "string"
            ? moduleURL
            : (moduleURL && typeof moduleURL.toString === "function" ? String(moduleURL) : "");
          if (urlStr && urlStr.indexOf("data:") !== 0 && urlStr.indexOf("audio_processor.js") !== -1) {
            const blobUrl = getWorkletBlobUrl();
            if (blobUrl) {
              const safeUrl = typeof moduleURL === "string" ? blobUrl : wrapTrustedScriptUrl(blobUrl);
              return origAddModule.call(this, safeUrl, options).then((res) => {
                workletConsecFailures = 0;
                return res;
              }, (err) => {
                const errName = err && err.name ? String(err.name) : "";
                const isTransient = errName === "InvalidStateError" || errName === "AbortError";
                if (!isTransient) {
                  workletConsecFailures += 1;
                  if (errName === "SecurityError" || errName === "SyntaxError" || workletConsecFailures >= 3) {
                    workletDisabledAfterMismatch = true;
                  }
                }
                return origAddModule.call(this, moduleURL, options);
              });
            }
          }
        } catch (_e) {
          workletConsecFailures += 1;
          if (workletConsecFailures >= 3) workletDisabledAfterMismatch = true;
        }
        return origAddModule.call(this, moduleURL, options);
      };
      AWProto.addModule = wrappedAddModule;
      AWProto.__rudexPatched = true;
      registerRestore(() => {
        if (AWProto.addModule === wrappedAddModule) AWProto.addModule = origAddModule;
        delete AWProto.__rudexPatched;
      });
      if (typeof window.AudioWorkletNode === "function" && !window.AudioWorkletNode.__rudexGuarded) {
        const OrigAWN = window.AudioWorkletNode;
        const GuardedAWN = function RudexGuardedAudioWorkletNode(ctx, name, opts) {
          if (!isVoiceHardwareOptActive()) {
            return new OrigAWN(ctx, name, opts);
          }
          try {
            return new OrigAWN(ctx, name, opts);
          } catch (err) {
            if (name && name !== "audio-streaming-processor") {
              workletDisabledAfterMismatch = true;
            }
            throw err;
          }
        };
        GuardedAWN.prototype = OrigAWN.prototype;
        try { Object.setPrototypeOf(GuardedAWN, OrigAWN); } catch (_sp) {}
        GuardedAWN.__rudexGuarded = true;
        window.AudioWorkletNode = GuardedAWN;
        registerRestore(() => {
          if (window.AudioWorkletNode === GuardedAWN) window.AudioWorkletNode = OrigAWN;
        });
      }
    }
  } catch (_e) {}

  // 2. Optimize getUserMedia constraints ONLY for Dictation (skip Live Voice Mode which explicitly sets autoGainControl: false)
  //    Also monitor live audio track health so the badge turns RED only on genuine mic failure, and ensure tracks clean up cleanly.
  try {
    const md = _nav && _nav.mediaDevices;
    if (md && typeof md.getUserMedia === "function" && !md.__rudexMicPatched) {
      const rawOrigGum = md.getUserMedia;
      const origGum = rawOrigGum.bind(md);
      let pendingMicFailureTimer = null;
      const clearPendingMicFailure = () => {
        if (pendingMicFailureTimer) {
          safeClearTimeout(pendingMicFailureTimer);
          pendingMicFailureTimer = null;
        }
      };
      const attachMicHealthMonitor = (stream) => {
        clearPendingMicFailure();
        clearOrphanMicSweep();
        try {
          if (!stream || typeof stream.getAudioTracks !== "function") return stream;
          const tracks = stream.getAudioTracks();
          if (!tracks || tracks.length === 0) {
            emitVoiceState(false, { mode: "cloud", micStatus: "error", micError: "NoAudioTrack" });
            return stream;
          }
          stream.__rudexCreatedAt = Date.now();
          if (!stream.__rudexVoiceMemoStream) {
            liveDictationStreams.add(stream);
          }
          const track = tracks[0];
          const isSttMode = () => isVoiceHardwareOptActive();
          let muteDebounceTimer = null;
          let initSweepTimer = null;
          let reportedMuteError = false;
          let badgeCleanedUp = false;
          const cleanupTrackListeners = [];
          const clearMuteTimer = () => {
            if (muteDebounceTimer) {
              safeClearTimeout(muteDebounceTimer);
              muteDebounceTimer = null;
            }
          };
          const stopBadgeNow = () => {
            if (badgeCleanedUp) return;
            badgeCleanedUp = true;
            clearMuteTimer();
            if (initSweepTimer) {
              safeClearTimeout(initSweepTimer);
              initSweepTimer = null;
            }
            for (let ci = 0; ci < cleanupTrackListeners.length; ci += 1) {
              try { cleanupTrackListeners[ci](); } catch (_cl) {}
            }
            cleanupTrackListeners.length = 0;
            liveDictationStreams.delete(stream);
            try {
              const anotherActive = liveDictationStreams.size > 0 || cloudStreamsById.size > 0 || voiceReconnect.active || voiceReconnect.awaitingStart;
              if (reportedMuteError) {
                reportedMuteError = false;
                emitVoiceState(anotherActive && isSttMode(), { mode: "cloud", micStatus: "ok", micError: "" });
              } else if (isSttMode() && !anotherActive) {
                emitVoiceState(false, { mode: "cloud", micStatus: "ok", micError: "" });
              }
            } catch (_se) {}
          };
          // Safety sweep if getUserMedia succeeded but worklet/WS init subsequently failed without stopping tracks
          if (!stream.__rudexVoiceMemoStream) {
            initSweepTimer = safeSetTimeout(() => {
              initSweepTimer = null;
              if (!isPatchDisabled() && liveDictationStreams.has(stream) && cloudStreamsById.size === 0 && !(activeFetchVoiceUntil > 0 && Date.now() < activeFetchVoiceUntil)) {
                scheduleOrphanMicSweep();
              }
            }, 6000);
          }
          if (track.readyState === "ended") {
            stopBadgeNow();
            return stream;
          }
          if (track.enabled === false) {
            reportedMuteError = true;
            emitVoiceState(isSttMode(), { mode: "cloud", micStatus: "error", micError: "Muted" });
          } else if (isSttMode()) {
            emitVoiceState(true, { mode: "cloud", micStatus: "ok", micError: "" });
          }
          const onTrackMute = () => {
            clearMuteTimer();
            // Debounce WASAPI startup mute (Windows audio service often opens tracks muted for the first 30-120ms)
            muteDebounceTimer = safeSetTimeout(() => {
              muteDebounceTimer = null;
              if (!track || track.readyState === "ended") return;
              if (track.muted === true || track.enabled === false) {
                reportedMuteError = true;
                emitVoiceState(isSttMode(), { mode: "cloud", micStatus: "error", micError: "Muted" });
              }
            }, 850);
          };
          const onTrackUnmute = () => {
            clearMuteTimer();
            if (!track || track.readyState === "ended") return;
            if (reportedMuteError || isSttMode()) {
              reportedMuteError = false;
              emitVoiceState(isSttMode(), { mode: "cloud", micStatus: "ok", micError: "" });
            }
          };
          for (let ti = 0; ti < tracks.length; ti += 1) {
            const trk = tracks[ti];
            if (!trk) continue;
            if (typeof trk.stop === "function" && !trk.__rudexStopWrapped) {
              const origStop = trk.stop;
              trk.stop = function rudexTrackStop() {
                stopBadgeNow();
                return origStop.apply(this, arguments);
              };
              trk.__rudexStopWrapped = true;
            }
            if (typeof trk.addEventListener === "function") {
              trk.addEventListener("ended", stopBadgeNow);
              if (typeof trk.removeEventListener === "function") {
                cleanupTrackListeners.push(() => trk.removeEventListener("ended", stopBadgeNow));
              }
            }
          }
          if (typeof stream.addEventListener === "function") {
            stream.addEventListener("inactive", stopBadgeNow);
            if (typeof stream.removeEventListener === "function") {
              cleanupTrackListeners.push(() => stream.removeEventListener("inactive", stopBadgeNow));
            }
          }
          if (typeof track.addEventListener === "function") {
            track.addEventListener("mute", onTrackMute);
            track.addEventListener("unmute", onTrackUnmute);
            if (typeof track.removeEventListener === "function") {
              cleanupTrackListeners.push(() => {
                track.removeEventListener("mute", onTrackMute);
                track.removeEventListener("unmute", onTrackUnmute);
              });
            }
          }
        } catch (_m) {}
        return stream;
      };
      const reportMicFailure = (err) => {
        const errName = err && err.name ? String(err.name) : "MicUnavailable";
        if (errName === "AbortError") throw err;
        // Stock Antigravity b4a retries transient NotReadableError after 150ms; debounce so transient retries never flash red
        if (errName === "NotReadableError" && _setTimeout) {
          clearPendingMicFailure();
          pendingMicFailureTimer = safeSetTimeout(() => {
            pendingMicFailureTimer = null;
            emitVoiceState(false, { mode: "cloud", micStatus: "error", micError: errName });
          }, 320);
          throw err;
        }
        emitVoiceState(false, { mode: "cloud", micStatus: "error", micError: errName });
        throw err;
      };
      const wrappedGum = function rudexGetUserMedia(constraints) {
        if (!isVoiceHardwareOptActive()) {
          return origGum(constraints);
        }
        try {
          const rawAudio = constraints && typeof constraints === "object" ? constraints.audio : null;
          const audioObj = rawAudio && typeof rawAudio === "object"
            ? rawAudio
            : (rawAudio === true ? {} : null);
          // Live Voice Mode passes autoGainControl: false and relies on full-duplex AEC + voiceIsolation
          if (audioObj && audioObj.autoGainControl !== false) {
            clearOrphanMicSweep();
            const nextAudio = Object.assign({}, audioObj);
            const isWinRuntime = Boolean(cfg.isWindows || (_nav && /Windows/i.test(_nav.userAgent || "")));
            if (cfg.voiceDisableWinIsolation === true && isWinRuntime && "voiceIsolation" in nextAudio) {
              delete nextAudio.voiceIsolation;
            }
            if (cfg.voiceAutoGain === true && nextAudio.autoGainControl === undefined) {
              nextAudio.autoGainControl = true;
            }
            const nextConstraints = Object.assign({}, constraints, { audio: nextAudio });
            const hadDeviceOrIso = "deviceId" in audioObj || "voiceIsolation" in audioObj;
            return origGum(nextConstraints).then(attachMicHealthMonitor).catch((err) => {
              const name = err && err.name ? String(err.name) : "";
              if (name === "OverconstrainedError" || (name === "NotFoundError" && hadDeviceOrIso)) {
                const relaxed = Object.assign({}, nextAudio);
                delete relaxed.deviceId;
                delete relaxed.voiceIsolation;
                return origGum(Object.assign({}, constraints, { audio: relaxed }))
                  .then(attachMicHealthMonitor)
                  .catch((err2) => {
                    const n2 = err2 && err2.name ? String(err2.name) : "";
                    if (n2 === "NotFoundError" || rawAudio === true) return reportMicFailure(err2);
                    return origGum(constraints).then(attachMicHealthMonitor).catch(reportMicFailure);
                  });
              }
              return reportMicFailure(err);
            });
          }
        } catch (_e) {}
        return origGum(constraints);
      };
      md.getUserMedia = wrappedGum;
      md.__rudexMicPatched = true;
      registerRestore(() => {
        if (md.getUserMedia === wrappedGum) md.getUserMedia = rawOrigGum;
        delete md.__rudexMicPatched;
      });
    }
  } catch (_e) {}

  // 3. Intercept ONLY /connect-websocket for native Gemini Cloud StreamAudioTranscription:
  //    - explicit languageCodes & trimmed context (fast startup, no rewrite priming)
  //    - Verbatim Anti-Rewrite Guard (prevents Gemini from shortening/editing spoken text on isFinal)
  //    - Fast-Stop Finalizer (eliminates 2-3s "Finalizing transcription..." stall)
  // (Never inspect or wrap Voice Mode's dedicated binary/relay WebSocket!)
  try {
    const WS = window.WebSocket;
    if (typeof WS === "function" && WS.prototype && !WS.prototype.__rudexWsPatched) {
      const origSend = WS.prototype.send;
      origWsSendRef = origSend;
      const isConnectWs = (ws) => {
        try {
          const u = ws && typeof ws.url === "string" ? ws.url.trim() : "";
          return Boolean(u) && isLoopbackHttpOrWsUrl(u) && u.indexOf("connect-websocket") !== -1;
        } catch (_e) { return false; }
      };

      const wrapOnMessage = (ws) => {
        if (!ws || ws.__rudexMsgWrapped) return;
        ws.__rudexMsgWrapped = true;
        ws.addEventListener("close", () => {
          try {
            if (lastActiveConnectWs === ws) lastActiveConnectWs = null;
            for (const k of Object.keys(observedQuotaWsReqs)) {
              if (observedQuotaWsReqs[k] && observedQuotaWsReqs[k].ws === ws) {
                delete observedQuotaWsReqs[k];
              }
            }
            for (const [sid, rec] of wsPendingRpcByStreamId.entries()) {
              if (rec && rec.ws === ws) wsPendingRpcByStreamId.delete(sid);
            }
          } catch (_cw) {}
          let shouldResume = false;
          if (cloudStreamsById.size > 0) {
            for (const st of Array.from(cloudStreamsById.values())) {
              if (st && st.ws === ws) {
                const canRetry = !shouldResume && canAutoResumeStream(st, true, null);
                if (canRetry) shouldResume = true;
                cleanupCloudStream(st, { suppressEmit: canRetry || shouldResume });
              }
            }
          }
          if (cloudStreamsById.size === 0) {
            suppressedCloudStreamIds.clear();
            abortedOnSendStreamIds.clear();
            abortedOnSendSessionIds.clear();
          }
          if (shouldResume) {
            scheduleAutoResume();
          }
        });
      };

      const isLocalQuotaWs = (ws) => {
        try {
          if (ws && typeof ws.protocol === "string" && ws.protocol.indexOf("agy-mic") !== -1) return false;
          const rawUrl = ws && typeof ws.url === "string" ? ws.url : "";
          if (rawUrl && !isLoopbackHttpOrWsUrl(rawUrl)) return false;
          if (isConnectWs(ws)) return true;
          const u = rawUrl.toLowerCase();
          if (!u) return false;
          if (u.indexOf("/voice") !== -1 || u.indexOf("/audio") !== -1 || u.indexOf("/mic") !== -1 || u.indexOf("/live") !== -1 || u.indexOf("/realtime") !== -1) return false;
          return isLoopbackHttpOrWsUrl(rawUrl);
        } catch (_e) { return false; }
      };
      const extractWsStreamIdFast = (rawStr) => {
        if (typeof rawStr !== "string" || rawStr.indexOf('"streamId"') === -1) return "";
        const head = rawStr.length > 384 ? rawStr.slice(0, 384) : rawStr;
        let m = /"streamId"\\s*:\\s*"([^"]+)"/.exec(head);
        if (!m && rawStr.length > 384) {
          const tail = rawStr.slice(-256);
          m = /"streamId"\\s*:\\s*"([^"]+)"/.exec(tail);
        }
        return m ? m[1] : "";
      };
      const extractWsSessionIdFast = (rawStr) => {
        if (typeof rawStr !== "string" || rawStr.indexOf('"sessionId"') === -1) return "";
        const head = rawStr.length > 512 ? rawStr.slice(0, 512) : rawStr;
        let m = /"sessionId"\\s*:\\s*"([^"]+)"/.exec(head);
        if (!m && rawStr.length > 512) {
          const tail = rawStr.slice(-256);
          m = /"sessionId"\\s*:\\s*"([^"]+)"/.exec(tail);
        }
        return m ? m[1] : "";
      };
      const handleWsQuotaText = (rawStr, knownSid) => {
        if (typeof rawStr !== "string" || rawStr.length < 20 || rawStr.length > 2500000) return;
        const sid = knownSid !== undefined ? knownSid : extractWsStreamIdFast(rawStr);
        if (!sid) return;
        const isTrackedQuota = quotaWsStreamIds.has(sid) || syntheticQuotaWsStreamIds.has(sid) || wsPendingRpcByStreamId.has(sid);
        if (!isTrackedQuota) return;
        const head256 = rawStr.length > 256 ? rawStr.slice(0, 256) : rawStr;
        if (/"type"\\s*:\\s*"(?:end|error)"/.test(head256) || (rawStr.length < 512 && /"type"\\s*:\\s*"(?:end|error)"/.test(rawStr))) {
          const isUnsupportedErr = derivedQuotaWsStreamIds.has(sid) && /unimplemented|not[_\\s-]*found|unknown\\s+method|404/i.test(rawStr);
          quotaWsStreamIds.delete(sid);
          wsPendingRpcByStreamId.delete(sid);
          derivedQuotaWsStreamIds.delete(sid);
          const settleFn = syntheticQuotaWsResolvers.get(sid);
          if (settleFn) {
            syntheticQuotaWsResolvers.delete(sid);
            safeSetTimeout(() => settleFn(isUnsupportedErr), 20);
          }
          return;
        }
        const beforeObsSeq = quotaPayloadObservedSeq;
        observeQuotaJsonText(rawStr);
        if (wsPendingRpcByStreamId.size > 0 && quotaPayloadObservedSeq > beforeObsSeq) {
          try {
            const pend = wsPendingRpcByStreamId.get(sid);
            if (pend) {
              const isFull = rawStr.indexOf("buckets") !== -1 && rawStr.indexOf("groups") !== -1;
              observedQuotaWsReqs[isFull ? "summary" : "status"] = pend;
              addBoundedSet(quotaWsStreamIds, sid, 64);
              wsPendingRpcByStreamId.delete(sid);
            }
          } catch (_pe) {}
        }
      };
      const origAddEvt = WS.prototype.addEventListener;
      const origRemoveEvt = WS.prototype.removeEventListener;
      const wsEventOutcomeCache = typeof WeakMap === "function" ? new WeakMap() : null;
      const processConnectWsIncoming = (ws, ev, invokeTarget) => {
        if (isPatchDisabled()) return invokeTarget(ev);
        if (wsEventOutcomeCache && ev && typeof ev === "object" && wsEventOutcomeCache.has(ev)) {
          const cached = wsEventOutcomeCache.get(ev);
          if (cached.drop) return;
          return invokeTarget(cached.outEv || ev);
        }
        const finishOutcome = (drop, outEv) => {
          if (wsEventOutcomeCache && ev && typeof ev === "object") {
            wsEventOutcomeCache.set(ev, { drop: Boolean(drop), outEv: outEv || ev });
          }
          if (drop) return;
          return invokeTarget(outEv || ev);
        };
        try {
          if (ev && typeof ev.data === "string") {
            const fastSid = extractWsStreamIdFast(ev.data);
            if (!ev.__rudexQuotaSeen) {
              ev.__rudexQuotaSeen = true;
              handleWsQuotaText(ev.data, fastSid);
            }
            if (fastSid && fastSid.indexOf("rudex-q-") === 0) {
              if (ev.data.indexOf('"end"') !== -1 || ev.data.indexOf('"error"') !== -1) {
                syntheticQuotaWsStreamIds.delete(fastSid);
                derivedQuotaWsStreamIds.delete(fastSid);
                quotaWsStreamIds.delete(fastSid);
              }
              return finishOutcome(true, null);
            }
            if (fastSid && mendelWsStreamIds.size > 0 && mendelWsStreamIds.has(fastSid)) {
              try {
                const mFrame = JSON.parse(ev.data);
                if (mFrame.type === "end" || mFrame.type === "error") {
                  mendelWsStreamIds.delete(fastSid);
                } else if (mFrame.type === "data" && mFrame.payload && typeof mFrame.payload === "object") {
                  const mMode = getMendelOverrideMode();
                  if (mMode === "dictation_stt" || mMode === "voice_memo") {
                    const mRes = patchMendelVoiceExperimentsPayload(mFrame.payload, mMode, cfg.voiceEnabled);
                    if (mRes.patched) {
                      mFrame.payload = mRes.payload;
                      const synthMendelEv = makeMessageEvent({
                        data: JSON.stringify(mFrame),
                        origin: ev.origin,
                        lastEventId: ev.lastEventId,
                      });
                      return finishOutcome(false, synthMendelEv);
                    }
                  }
                }
              } catch (_mWsErr) {}
            }
            const voiceOptNow = isVoiceOptActive();
            const isKnownVoiceSid = Boolean(
              voiceOptNow &&
              fastSid && (
                cloudStreamsById.has(fastSid) ||
                suppressedCloudStreamIds.has(fastSid) ||
                abortedOnSendStreamIds.has(fastSid) ||
                passiveVoiceStreamIds.has(fastSid)
              )
            );
            const hasTranscriptionKey = ev.data.indexOf('"transcription"') !== -1;
            const inPostSendWindow = voiceOptNow && postSendSuppressUntil > 0 && Date.now() <= postSendSuppressUntil;
            if (isKnownVoiceSid || (voiceOptNow && hasTranscriptionKey)) {
              const parsed = JSON.parse(ev.data);
              const sid = parsed && parsed.streamId;
              if (sid && suppressedCloudStreamIds.has(sid)) {
                if (parsed.type === "end" || parsed.type === "error") suppressedCloudStreamIds.delete(sid);
                return finishOutcome(true, null);
              }
              if (sid && abortedOnSendStreamIds.has(sid)) {
                if (parsed.type === "end" || parsed.type === "error") {
                  abortedOnSendStreamIds.delete(sid);
                  passiveVoiceStreamIds.delete(sid);
                  return finishOutcome(false, ev);
                }
                if (parsed.type === "data" && parsed.payload && parsed.payload.complete && !parsed.payload.transcription) {
                  return finishOutcome(false, ev);
                }
                return finishOutcome(true, null);
              }
              if (sid && passiveVoiceStreamIds.has(sid)) {
                if (parsed.type === "end" || parsed.type === "error") {
                  passiveVoiceStreamIds.delete(sid);
                }
                return finishOutcome(false, ev);
              }
              const st = sid ? cloudStreamsById.get(sid) : null;
              if (!st && hasTranscriptionKey && inPostSendWindow) {
                if (sid) addBoundedSet(abortedOnSendStreamIds, sid, 64);
                return finishOutcome(true, null);
              }
              if (parsed && (parsed.type === "end" || parsed.type === "error") && st) {
                const shouldResume = parsed.type === "error" && canAutoResumeStream(st, false, parsed);
                cleanupCloudStream(st, { suppressEmit: shouldResume });
                if (shouldResume) {
                  scheduleAutoResume();
                }
                return finishOutcome(false, ev);
              }
              if (parsed && parsed.type === "data" && parsed.payload && typeof parsed.payload === "object") {
                if (st && parsed.payload.ready && parsed.payload.ready.sessionId) {
                  st.sawReady = true;
                  st.lastActivityAt = Date.now();
                  st.sessionId = String(parsed.payload.ready.sessionId);
                  cloudStreamsBySession.set(st.sessionId, st);
                  armReconnectHealthyTimer();
                  if (voiceReconnect.dismissBannerPending) {
                    voiceReconnect.dismissBannerPending = false;
                    dismissStaleDictationErrorBanner();
                  }
                } else if (st && parsed.payload.ready) {
                  st.sawReady = true;
                  st.lastActivityAt = Date.now();
                  armReconnectHealthyTimer();
                  if (voiceReconnect.dismissBannerPending) {
                    voiceReconnect.dismissBannerPending = false;
                    dismissStaleDictationErrorBanner();
                  }
                } else if (parsed.payload.transcription && typeof parsed.payload.transcription.text === "string") {
                  const nowTsEarly = Date.now();
                  if (st) st.lastActivityAt = nowTsEarly;
                  if (sid) {
                    recentVoiceStreamId = String(sid);
                    recentVoiceStreamAt = Date.now();
                  }
                  let nextTxt = parsed.payload.transcription.text;
                  const isFinal = Boolean(parsed.payload.transcription.isFinal);
                  const nowTs = Date.now();
                  if (isVoiceOptActive()) {
                    const rawIncomingTxt = nextTxt;
                    if (st && st.suppressAfterSendUntil > 0 && nowTs > st.suppressAfterSendUntil) {
                      st.suppressAfterSendUntil = 0;
                      st.sentBaselineNorm = "";
                    }
                    const ddPreInput = st && st.suppressAfterSendUntil > 0
                      ? (cfg.voiceTextCleanup ? cleanText(nextTxt) : nextTxt)
                      : nextTxt;
                    const ddPre = st && st.suppressAfterSendUntil > 0
                      ? dedupeDictationTranscription(st, ddPreInput, isFinal, nowTs)
                      : null;
                    if (ddPre && ddPre.drop) {
                      return finishOutcome(true, null);
                    }
                    if (ddPre) nextTxt = ddPre.text;
                    if (!isFinal) {
                      if (st && cfg.voiceVerbatimMode === true) {
                        nextTxt = guardInterimTranscript(st, nextTxt, nowTs);
                      } else if (st) {
                        st.lastInterim = nextTxt;
                        st.lastInterimAt = nowTs;
                      }
                      if (cfg.voiceTextCleanup) nextTxt = cleanText(nextTxt);
                    } else {
                      if (st && cfg.voiceVerbatimMode === true) {
                        const draft = st.peakInterim || st.lastInterim || "";
                        nextTxt = reconcileVerbatimFinalTranscript(draft, nextTxt);
                      }
                      if (cfg.voiceTextCleanup) nextTxt = cleanText(nextTxt);
                      if (st) {
                        st.lastInterim = "";
                        st.peakInterim = "";
                        st.peakWordCount = 0;
                        st.committedAny = true;
                      }
                      if (st && st.endRequestedAt > 0 && cfg.voiceFastFinalize === true && !st.closed) {
                        armFastFinalize(st);
                      }
                    }
                    if (st && !ddPre) {
                      const ddPost = dedupeDictationTranscription(st, nextTxt, isFinal, nowTs);
                      if (ddPost.drop) {
                        return finishOutcome(true, null);
                      }
                      nextTxt = ddPost.text;
                    } else if (st && ddPre && isFinal) {
                      const postNormSrc = ddPre.text === ddPreInput
                        ? nextTxt
                        : (cfg.voiceTextCleanup ? cleanText(rawIncomingTxt) : rawIncomingTxt);
                      const postNorm = normalizeVoiceBaseline(postNormSrc);
                      if (postNorm) {
                        st.lastFinalNorm = postNorm;
                        st.lastFinalAt = nowTs;
                        st.lastFinalText = postNormSrc;
                        st.sawNewInterimAfterFinal = false;
                      }
                    }
                  }
                  if (nextTxt !== parsed.payload.transcription.text) {
                    parsed.payload.transcription.text = nextTxt;
                    const syntheticEv = makeMessageEvent({
                      data: JSON.stringify(parsed),
                      origin: ev.origin,
                      lastEventId: ev.lastEventId,
                    });
                    return finishOutcome(false, syntheticEv);
                  }
                } else if (st && parsed.payload.complete) {
                  if (st.settleTimer) {
                    safeClearInterval(st.settleTimer);
                    st.settleTimer = null;
                  }
                }
              }
            }
          }
        } catch (_e) {}
        return finishOutcome(false, ev);
      };

      const attachPassiveQuotaListener = (ws) => {
        if (!ws || ws.__rudexQuotaListenerAttached || !isLocalQuotaWs(ws)) return;
        ws.__rudexQuotaListenerAttached = true;
        try {
          origAddEvt.call(ws, "message", (ev) => {
            if (isPatchDisabled() || !ev || typeof ev.data !== "string") return;
            if (!ev.__rudexQuotaSeen) {
              ev.__rudexQuotaSeen = true;
              handleWsQuotaText(ev.data);
            }
          });
        } catch (_e) {}
      };
      if (typeof origAddEvt === "function") {
        WS.prototype.addEventListener = function rudexWsAddEventListener(type, listener, options) {
          if (type === "message") {
            attachPassiveQuotaListener(this);
            const isCallable = typeof listener === "function" || (listener && typeof listener.handleEvent === "function");
            if (isCallable && isConnectWs(this)) {
              const isOnce = Boolean(options && typeof options === "object" && options.once === true);
              const abortSig = options && typeof options === "object" ? options.signal : null;
              if (abortSig && abortSig.aborted) return;
              let lmap = wsMessageListenersMap.get(this);
              if (!lmap) {
                lmap = new Map();
                wsMessageListenersMap.set(this, lmap);
              }
              let wrappedListener = lmap.get(listener);
              if (!wrappedListener) {
                wrappedListener = function rudexWsListenerWrapper(ev) {
                  if (isOnce) lmap.delete(listener);
                  return processConnectWsIncoming(this, ev, (eOut) => {
                    if (typeof listener === "function") return listener.call(this, eOut);
                    return listener.handleEvent(eOut);
                  });
                };
                lmap.set(listener, wrappedListener);
                if (abortSig && typeof abortSig.addEventListener === "function") {
                  try {
                    abortSig.addEventListener("abort", () => { lmap.delete(listener); }, { once: true });
                  } catch (_ae) {}
                }
              }
              return origAddEvt.call(this, type, wrappedListener, options);
            }
          }
          return origAddEvt.call(this, type, listener, options);
        };
      }
      if (typeof origRemoveEvt === "function") {
        WS.prototype.removeEventListener = function rudexWsRemoveEventListener(type, listener, options) {
          if (type === "message" && listener) {
            const lmap = wsMessageListenersMap.get(this);
            const wrappedListener = lmap && lmap.get(listener);
            if (wrappedListener) {
              lmap.delete(listener);
              return origRemoveEvt.call(this, type, wrappedListener, options);
            }
          }
          return origRemoveEvt.call(this, type, listener, options);
        };
      }

      const origOnMsgDesc = Object.getOwnPropertyDescriptor(WS.prototype, "onmessage");
      const ensureOnMessageWrapped = (ws) => {
        if (!ws || !isConnectWs(ws) || !origOnMsgDesc || typeof origOnMsgDesc.get !== "function" || typeof origOnMsgDesc.set !== "function") return;
        try {
          if (wsRawOnMsgMap.has(ws)) return;
          const existingFn = origOnMsgDesc.get.call(ws);
          if (typeof existingFn !== "function" || existingFn.__rudexOnMsgWrapper) return;
          wsRawOnMsgMap.set(ws, existingFn);
          const wrapped = function rudexOnMessageExisting(ev) {
            return processConnectWsIncoming(this, ev, (eOut) => existingFn.call(this, eOut));
          };
          wrapped.__rudexOnMsgWrapper = true;
          origOnMsgDesc.set.call(ws, wrapped);
        } catch (_wm) {}
      };
      if (origOnMsgDesc && typeof origOnMsgDesc.set === "function") {
        Object.defineProperty(WS.prototype, "onmessage", {
          configurable: true,
          enumerable: true,
          get() { return origOnMsgDesc.get ? origOnMsgDesc.get.call(this) : undefined; },
          set(fn) {
            if (typeof fn !== "function" || !isConnectWs(this)) {
              wsRawOnMsgMap.delete(this);
              return origOnMsgDesc.set.call(this, fn);
            }
            if (fn.__rudexOnMsgWrapper) {
              return origOnMsgDesc.set.call(this, fn);
            }
            wsRawOnMsgMap.set(this, fn);
            const wrapped = function rudexOnMessage(ev) {
              return processConnectWsIncoming(this, ev, (eOut) => fn.call(this, eOut));
            };
            wrapped.__rudexOnMsgWrapper = true;
            return origOnMsgDesc.set.call(this, wrapped);
          },
        });
      }

      WS.prototype.send = function rudexWsSend(data) {
        if (isPatchDisabled()) return origSend.call(this, data);
        ensureOnMessageWrapped(this);
        attachPassiveQuotaListener(this);
        try {
          if (typeof data === "string" && isConnectWs(this)) {
            wrapOnMessage(this);
            if (this.readyState === 1 || this.readyState === undefined) {
              lastActiveConnectWs = this;
            }
            if (isVoiceOptActive() && data.indexOf("SendAudioChunk") !== -1) {
              if (abortedOnSendSessionIds.size > 0 || cloudStreamsById.size > 0) {
                const sessId = extractWsSessionIdFast(data);
                if (sessId && abortedOnSendSessionIds.has(sessId)) {
                  return;
                }
                if (cloudStreamsById.size > 0) {
                  const st = findCloudStreamBySession(sessId);
                  if (st) {
                    const chunkNow = Date.now();
                    st.lastAudioChunkAt = chunkNow;
                    st.lastActivityAt = chunkNow;
                  }
                }
              }
              return origSend.call(this, data);
            }
            let startMsg = null;
            const headSlice = data.length > 512 ? data.slice(0, 512) : data;
            const isStartFrame = /"type"\\s*:\\s*"start"/.test(headSlice) || (data.length > 512 && data.length <= 2048 && /"type"\\s*:\\s*"start"/.test(data));
            const procMatch = isStartFrame
              ? (/"procedure"\\s*:\\s*"([^"]+)"/.exec(headSlice) || (data.length > 512 && data.length <= 2048 ? /"procedure"\\s*:\\s*"([^"]+)"/.exec(data) : null))
              : null;
            if (procMatch && procMatch[1]) {
              const fastProc = procMatch[1];
              const fastSid = extractWsStreamIdFast(data);
              if (fastSid && /\\/GetMendelFlags$/i.test(fastProc)) {
                ensureOnMessageWrapped(this);
                addBoundedSet(mendelWsStreamIds, fastSid, 32);
              }
              if (AUTH_LOGOUT_RPC_RE.test(fastProc)) {
                notifyAccountChangeIfNeeded("", true, true);
              }
              const isNonReplayableProc = NON_REPLAYABLE_QUOTA_RPC_RE.test(fastProc);
              const isPassiveWatchProc = Boolean(fastSid && AUTH_WATCH_RPC_RE.test(fastProc));
              if (isPassiveWatchProc) {
                addBoundedSet(quotaWsStreamIds, fastSid, 64);
              }
              const fastSlot = isNonReplayableProc ? "" : classifyQuotaRpcSlot(fastProc);
              const isPendingQuota = Boolean(!fastSlot && !isNonReplayableProc && fastSid && !SKIP_FETCH_URL_RE.test(fastProc) && /quota|usage|limit|status|model|user|account|auth|credit|billing/i.test(fastProc));
              const hasActiveVoiceRef = Boolean(isVoiceOptActive() && (cloudStreamsById.size > 0 || passiveVoiceStreamIds.size > 0 || recentVoiceStreamId));
              const isUserSendVoice = Boolean(hasActiveVoiceRef && USER_SEND_RPC_RE.test(fastProc));
              const isVoiceStart = /StreamAudioTranscription$/i.test(fastProc);
              const isVoiceEnd = isVoiceOptActive() && /EndAudioSession$/i.test(fastProc);
              if (fastSlot || isPendingQuota || isUserSendVoice || isVoiceStart || isVoiceEnd) {
                try {
                  const parsedStart = JSON.parse(data);
                  if (parsedStart && parsedStart.type === "start" && typeof parsedStart.procedure === "string") {
                    startMsg = parsedStart;
                    const clonedWsHdrs = startMsg.headers ? cloneSafeWsHeaders(startMsg.headers) : null;
                    if (clonedWsHdrs) lastConnectWsHeaders = clonedWsHdrs;
                    const proc = startMsg.procedure;
                    const sidStr = startMsg.streamId ? String(startMsg.streamId) : "";
                    const slot = classifyQuotaRpcSlot(proc);
                    if (slot) {
                      if (sidStr) addBoundedSet(quotaWsStreamIds, sidStr, 64);
                      observedQuotaWsReqs[slot] = {
                        ws: this,
                        procedure: proc,
                        payload: startMsg.payload && typeof startMsg.payload === "object" ? startMsg.payload : {},
                        headers: clonedWsHdrs || lastConnectWsHeaders,
                        savedAt: Date.now(),
                      };
                    } else if (sidStr && !SKIP_FETCH_URL_RE.test(proc) && /quota|usage|limit|status|model|user|account|auth|credit|billing/i.test(proc)) {
                      wsPendingRpcByStreamId.set(sidStr, {
                        ws: this,
                        procedure: proc,
                        payload: startMsg.payload && typeof startMsg.payload === "object" ? startMsg.payload : {},
                        headers: clonedWsHdrs || lastConnectWsHeaders,
                        savedAt: Date.now(),
                      });
                      if (wsPendingRpcByStreamId.size > 32) {
                        const firstKey = wsPendingRpcByStreamId.keys().next().value;
                        if (firstKey !== undefined) wsPendingRpcByStreamId.delete(firstKey);
                      }
                    }
                    if (USER_SEND_RPC_RE.test(proc) && hasActiveVoiceRef) {
                      markVoiceStreamsSentInPlace(extractUserSendTextHint(startMsg.payload));
                    }
                  }
                } catch (_wsCapErr) {}
              } else if (!lastConnectWsHeaders && data.length <= 16384 && data.indexOf("x-codeium-csrf-token") !== -1) {
                try {
                  const hdrFrame = JSON.parse(data);
                  const clonedWsHdrs = hdrFrame && hdrFrame.headers ? cloneSafeWsHeaders(hdrFrame.headers) : null;
                  if (clonedWsHdrs) lastConnectWsHeaders = clonedWsHdrs;
                } catch (_wsHdrErr) {}
              }
            }
            if (isVoiceOptActive() && startMsg && /StreamAudioTranscription$/i.test(startMsg.procedure)) {
              postSendSuppressUntil = 0;
              cancelAutoResume(false, true);
              if (startMsg.streamId) {
                const newSid = String(startMsg.streamId);
                abortedOnSendStreamIds.delete(newSid);
                suppressedCloudStreamIds.delete(newSid);
              }
              if (startMsg.payload && typeof startMsg.payload === "object") {
                clearOrphanMicSweep();
                sweepStaleCloudStreams();
                wrapOnMessage(this);
                ensureOnMessageWrapped(this);
                if (startMsg.streamId) {
                  const createdNow = Date.now();
                  cloudStreamsById.set(startMsg.streamId, {
                    ws: this,
                    streamId: startMsg.streamId,
                    sessionId: "",
                    sawReady: false,
                    cancelledByUser: false,
                    createdAt: createdNow,
                    lastActivityAt: createdNow,
                    lastInterim: "",
                    peakInterim: "",
                    peakWordCount: 0,
                    lastInterimAt: 0,
                    lastAudioChunkAt: 0,
                    lastFinalNorm: "",
                    lastFinalText: "",
                    lastFinalAt: 0,
                    sawNewInterimAfterFinal: false,
                    sentAt: 0,
                    suppressAfterSendUntil: 0,
                    sentBaselineNorm: "",
                    abortedOnSend: false,
                    committedAny: false,
                    endRequestedAt: 0,
                    settleTimer: null,
                    closed: false,
                  });
                }
                const langs = cfg && cfg.voiceExplicitLang === true && Array.isArray(cfg.languages) ? cfg.languages.filter(Boolean) : [];
                const patchRes = patchStreamAudioStartPayload(startMsg.payload, langs, cfg);
                if (patchRes.patched) {
                  data = JSON.stringify(startMsg);
                }
                emitVoiceState(true, { mode: "cloud", languages: patchRes.languages });
              } else if (isVoiceOptActive() && startMsg.streamId) {
                addBoundedSet(passiveVoiceStreamIds, String(startMsg.streamId), 16);
              }
            } else if (isVoiceOptActive() && ((startMsg && /EndAudioSession$/i.test(startMsg.procedure)) || (!startMsg && data.indexOf("EndAudioSession") !== -1))) {
              cancelAutoResume(true, true);
              const msg = startMsg || JSON.parse(data);
              const sid = msg && msg.payload && msg.payload.sessionId ? String(msg.payload.sessionId) : "";
              if (sid) abortedOnSendSessionIds.delete(sid);
              const st = findCloudStreamBySession(sid);
              if (st && !st.closed) {
                st.endRequestedAt = Date.now();
                if (st.suppressAfterSendUntil > st.endRequestedAt) {
                  st.abortedOnSend = true;
                  addBoundedSet(abortedOnSendStreamIds, st.streamId, 64);
                  cleanupCloudStream(st);
                } else if (cfg.voiceFastFinalize === true) {
                  armFastFinalize(st);
                }
              }
              emitVoiceState(false, { mode: "cloud" });
              scheduleOrphanMicSweep();
            } else if (isVoiceOptActive() && cloudStreamsById.size > 0 && data.indexOf('"cancel"') !== -1) {
              try {
                const msg = JSON.parse(data);
                if (msg && msg.type === "cancel" && cloudStreamsById.has(msg.streamId)) {
                  const stCancel = cloudStreamsById.get(msg.streamId);
                  if (stCancel) stCancel.cancelledByUser = true;
                  cancelAutoResume(true, true);
                  cleanupCloudStream(stCancel);
                }
              } catch (_c) {}
            }
          }
        } catch (_e) {}
        return origSend.call(this, data);
      };
      WS.prototype.__rudexWsPatched = true;
      registerRestore(() => {
        try { WS.prototype.send = origSend; } catch (_rs) {}
        try { if (typeof origAddEvt === "function") WS.prototype.addEventListener = origAddEvt; } catch (_ra) {}
        try { if (typeof origRemoveEvt === "function") WS.prototype.removeEventListener = origRemoveEvt; } catch (_rr) {}
        try { if (origOnMsgDesc) Object.defineProperty(WS.prototype, "onmessage", origOnMsgDesc); } catch (_ro) {}
        delete WS.prototype.__rudexWsPatched;
      });
    }
  } catch (_e) {}

  // 4. Fallback HTTP gRPC-Web / Connect fetch interceptor for StreamAudioTranscription, EndAudioSession & Quota/Auth sync
  try {
    if (typeof window.fetch === "function" && !window.fetch.__rudexVoicePatched) {
      rawOrigFetchRef = window.fetch;
      const origFetch = window.fetch.bind(window);
      origFetchRef = origFetch;
      const wrappedFetch = function rudexFetch(input, init) {
        if (isPatchDisabled()) return origFetch(input, init);
        let matchedQuotaSnap = null;
        var rudexPendingFetchSnap = null;
        const fetchEpoch = quotaSlotEpoch;
        try {
          const url = typeof input === "string" ? input : (input && input.url ? String(input.url) : "");
          const isLocalUrl = isLoopbackHttpOrWsUrl(url);
          if (isLocalUrl) {
            const isNonReplayableFetch = NON_REPLAYABLE_QUOTA_RPC_RE.test(url);
            if (!isNonReplayableFetch) {
              matchedQuotaSnap = rememberQuotaFetchRequest(input, init);
              if (!matchedQuotaSnap && QUOTA_FETCH_URL_RE.test(url) && !SKIP_FETCH_URL_RE.test(url)) {
                rudexPendingFetchSnap = buildQuotaFetchSnapshot(input, init);
              }
            }
            if (AUTH_LOGOUT_RPC_RE.test(url)) {
              notifyAccountChangeIfNeeded("", true, true);
            }
            if (isVoiceOptActive() && USER_SEND_RPC_RE.test(url) && (cloudStreamsById.size > 0 || passiveVoiceStreamIds.size > 0 || recentVoiceStreamId)) {
              let hint = "";
              try {
                if (init && typeof init.body === "string" && init.body[0] === "{") {
                  hint = extractUserSendTextHint(JSON.parse(init.body));
                }
              } catch (_sh) {}
              markVoiceStreamsSentInPlace(hint);
            }
          }
          if (isLocalUrl && isVoiceOptActive() && url.indexOf("StreamAudioTranscription") !== -1) {
            postSendSuppressUntil = 0;
          }
          if (isLocalUrl && isVoiceOptActive() && url.indexOf("StreamAudioTranscription") !== -1 && init && init.body) {
            const langs = cfg && cfg.voiceExplicitLang === true && Array.isArray(cfg.languages) ? cfg.languages.filter(Boolean) : [];
            let nextBody = init.body;
            let usedLangs = langs;
            if (typeof nextBody === "string" && nextBody[0] === "{") {
              const obj = JSON.parse(nextBody);
              const res = patchStreamAudioStartPayload(obj, langs, cfg);
              usedLangs = res.languages;
              if (res.patched) nextBody = JSON.stringify(obj);
            } else if (nextBody instanceof Uint8Array || nextBody instanceof ArrayBuffer || (ArrayBuffer.isView && ArrayBuffer.isView(nextBody))) {
              const bytes = nextBody instanceof Uint8Array ? nextBody : (nextBody instanceof ArrayBuffer ? new Uint8Array(nextBody) : new Uint8Array(nextBody.buffer, nextBody.byteOffset, nextBody.byteLength));
              if (bytes.byteLength >= 7 && bytes[0] === 0) {
                const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
                const len = dv.getUint32(1, false);
                if (len + 5 === bytes.byteLength) {
                  const txt = new TextDecoder("utf-8").decode(bytes.subarray(5, 5 + len));
                  if (txt[0] === "{") {
                    const obj = JSON.parse(txt);
                    const res = patchStreamAudioStartPayload(obj, langs, cfg);
                    usedLangs = res.languages;
                    if (res.patched) {
                      const enc = new TextEncoder().encode(JSON.stringify(obj));
                      const out = new Uint8Array(5 + enc.byteLength);
                      out[0] = 0;
                      new DataView(out.buffer).setUint32(1, enc.byteLength, false);
                      out.set(enc, 5);
                      nextBody = out;
                    }
                  }
                }
              }
            }
            activeFetchVoiceUntil = Date.now() + 65000;
            clearOrphanMicSweep();
            emitVoiceState(true, { mode: "cloud", languages: usedLangs });
            if (nextBody !== init.body) {
              const nextInit = Object.assign({}, init, { body: nextBody });
              if (init.headers) {
                try {
                  if (typeof Headers === "function") {
                    const h = new Headers(init.headers);
                    h.delete("content-length");
                    nextInit.headers = h;
                  } else if (Array.isArray(init.headers)) {
                    nextInit.headers = init.headers.filter((pair) => pair && String(pair[0] || "").toLowerCase() !== "content-length");
                  } else if (typeof init.headers === "object") {
                    const hObj = {};
                    for (const hk of Object.keys(init.headers)) {
                      if (hk.toLowerCase() !== "content-length") hObj[hk] = init.headers[hk];
                    }
                    nextInit.headers = hObj;
                  }
                } catch (_chErr) {}
              }
              return origFetch(input, nextInit);
            }
          } else if (isLocalUrl && isVoiceOptActive() && url.indexOf("SendAudioChunk") !== -1) {
            const chunkNow = Date.now();
            if (activeFetchVoiceUntil > 0) activeFetchVoiceUntil = chunkNow + 65000;
            for (const st of cloudStreamsById.values()) {
              if (st && !st.closed) {
                st.lastAudioChunkAt = chunkNow;
                st.lastActivityAt = chunkNow;
              }
            }
          } else if (isLocalUrl && isVoiceOptActive() && url.indexOf("EndAudioSession") !== -1) {
            activeFetchVoiceUntil = 0;
            cancelAutoResume(true, true);
            let sid = "";
            try {
              if (init && typeof init.body === "string" && init.body[0] === "{") {
                const parsedEnd = JSON.parse(init.body);
                if (parsedEnd && parsedEnd.sessionId) sid = String(parsedEnd.sessionId);
              }
            } catch (_eEnd) {}
            const st = findCloudStreamBySession(sid);
            if (sid) abortedOnSendSessionIds.delete(sid);
            if (st && !st.closed) {
              st.endRequestedAt = Date.now();
              if (st.suppressAfterSendUntil > st.endRequestedAt) {
                st.abortedOnSend = true;
                addBoundedSet(abortedOnSendStreamIds, st.streamId, 64);
                cleanupCloudStream(st);
              } else if (cfg.voiceFastFinalize === true) {
                armFastFinalize(st);
              }
            }
            emitVoiceState(false, { mode: "cloud" });
            scheduleOrphanMicSweep();
          }
        } catch (_e) {}
        const resPromise = origFetch(input, init);
        try {
          const url = typeof input === "string" ? input : (input && input.url ? String(input.url) : "");
          const isLocalOrigin = isLoopbackHttpOrWsUrl(url);
          const mFetchMode = getMendelOverrideMode();
          if (isLocalOrigin && (mFetchMode === "dictation_stt" || mFetchMode === "voice_memo") && /\\/GetMendelFlags(?:\\b|$|\\?)/i.test(url) && resPromise && typeof resPromise.then === "function" && typeof Response === "function") {
            return resPromise.then((res) => {
              if (!res || !res.ok || typeof res.clone !== "function") return res;
              const ct = res.headers && typeof res.headers.get === "function" ? String(res.headers.get("content-type") || "").toLowerCase() : "";
              if (ct && ct.indexOf("json") === -1) return res;
              const copyHeadersWithoutLen = (hdrs) => {
                try {
                  if (typeof Headers === "function" && hdrs) {
                    const outH = new Headers(hdrs);
                    outH.delete("content-length");
                    outH.delete("content-encoding");
                    return outH;
                  }
                } catch (_he) {}
                return hdrs;
              };
              const isFramedCt = ct.indexOf("grpc-web") !== -1 || ct.indexOf("connect+") !== -1;
              if (isFramedCt && typeof res.arrayBuffer === "function" && typeof Uint8Array === "function" && typeof TextDecoder === "function" && typeof TextEncoder === "function") {
                return res.clone().arrayBuffer().then((ab) => {
                  const buf = new Uint8Array(ab);
                  if (buf.length < 5) return res;
                  // 5-byte gRPC-Web / Connect envelope: [flags(1), len32be(4), payload...]
                  const flags = buf[0];
                  const fLen = (((buf[1] << 24) >>> 0) + (buf[2] << 16) + (buf[3] << 8) + buf[4]) >>> 0;
                  if ((flags & 0x81) !== 0 || fLen <= 0 || 5 + fLen > buf.length) return res;
                  const txt = new TextDecoder("utf-8").decode(buf.subarray(5, 5 + fLen));
                  if (!txt || txt[0] !== "{") return res;
                  const parsed = JSON.parse(txt);
                  const mRes = patchMendelVoiceExperimentsPayload(parsed, getMendelOverrideMode(), cfg.voiceEnabled);
                  if (!mRes.patched) return res;
                  const encBody = new TextEncoder().encode(JSON.stringify(mRes.payload));
                  const tail = buf.subarray(5 + fLen);
                  const out = new Uint8Array(5 + encBody.length + tail.length);
                  out[0] = flags;
                  const nLen = encBody.length >>> 0;
                  out[1] = (nLen >>> 24) & 0xff;
                  out[2] = (nLen >>> 16) & 0xff;
                  out[3] = (nLen >>> 8) & 0xff;
                  out[4] = nLen & 0xff;
                  out.set(encBody, 5);
                  if (tail.length > 0) out.set(tail, 5 + encBody.length);
                  return new Response(out, {
                    status: res.status,
                    statusText: res.statusText,
                    headers: copyHeadersWithoutLen(res.headers),
                  });
                }).catch(() => res);
              }
              return res.clone().text().then((rawTxt) => {
                if (!rawTxt) return res;
                // Also handle framed JSON even if content-type didn't declare grpc-web/connect+
                if (rawTxt[0] !== "{") {
                  const firstBrace = rawTxt.indexOf("{");
                  if (firstBrace > 0 && firstBrace <= 8 && typeof res.arrayBuffer === "function" && typeof Uint8Array === "function" && typeof TextDecoder === "function" && typeof TextEncoder === "function") {
                    return res.clone().arrayBuffer().then((ab) => {
                      const buf = new Uint8Array(ab);
                      if (buf.length < 5) return res;
                      const flags = buf[0];
                      const fLen = (((buf[1] << 24) >>> 0) + (buf[2] << 16) + (buf[3] << 8) + buf[4]) >>> 0;
                      if ((flags & 0x81) !== 0 || fLen <= 0 || 5 + fLen > buf.length) return res;
                      const txt = new TextDecoder("utf-8").decode(buf.subarray(5, 5 + fLen));
                      if (!txt || txt[0] !== "{") return res;
                      const parsed = JSON.parse(txt);
                      const mRes = patchMendelVoiceExperimentsPayload(parsed, getMendelOverrideMode(), cfg.voiceEnabled);
                      if (!mRes.patched) return res;
                      const encBody = new TextEncoder().encode(JSON.stringify(mRes.payload));
                      const tail = buf.subarray(5 + fLen);
                      const out = new Uint8Array(5 + encBody.length + tail.length);
                      out[0] = flags;
                      const nLen = encBody.length >>> 0;
                      out[1] = (nLen >>> 24) & 0xff;
                      out[2] = (nLen >>> 16) & 0xff;
                      out[3] = (nLen >>> 8) & 0xff;
                      out[4] = nLen & 0xff;
                      out.set(encBody, 5);
                      if (tail.length > 0) out.set(tail, 5 + encBody.length);
                      return new Response(out, {
                        status: res.status,
                        statusText: res.statusText,
                        headers: copyHeadersWithoutLen(res.headers),
                      });
                    }).catch(() => res);
                  }
                  return res;
                }
                const parsed = JSON.parse(rawTxt);
                const mRes = patchMendelVoiceExperimentsPayload(parsed, getMendelOverrideMode(), cfg.voiceEnabled);
                if (!mRes.patched) return res;
                return new Response(JSON.stringify(mRes.payload), {
                  status: res.status,
                  statusText: res.statusText,
                  headers: copyHeadersWithoutLen(res.headers),
                });
              }).catch(() => res);
            });
          }
          const shouldInspectQuotaResp = isLocalOrigin && !SKIP_FETCH_URL_RE.test(url) && (Boolean(matchedQuotaSnap || rudexPendingFetchSnap) || QUOTA_FETCH_URL_RE.test(url) || AUTH_WATCH_RPC_RE.test(url));
          if (shouldInspectQuotaResp && resPromise && typeof resPromise.then === "function") {
            resPromise.then((res) => {
              try {
                if (isPatchDisabled() || fetchEpoch !== quotaSlotEpoch || (rudexPendingFetchSnap && rudexPendingFetchSnap.epoch !== quotaSlotEpoch)) {
                  if (rudexPendingFetchSnap) wipeQuotaReqSnap(rudexPendingFetchSnap);
                  return;
                }
                if (!res || !res.ok || typeof res.clone !== "function") return;
                const ct = res.headers && typeof res.headers.get === "function" ? String(res.headers.get("content-type") || "").toLowerCase() : "";
                if (ct && ct.indexOf("json") === -1 && ct.indexOf("connect") === -1 && ct.indexOf("grpc") === -1 && ct.indexOf("text/") === -1 && ct.indexOf("ndjson") === -1 && ct.indexOf("event-stream") === -1) return;
                const cloned = res.clone();
                const isStreamingCt = ct.indexOf("connect+") !== -1 || ct.indexOf("grpc") !== -1 || ct.indexOf("event-stream") !== -1 || ct.indexOf("ndjson") !== -1;
                if (isStreamingCt && observeQuotaStreamResponse(cloned, ct, rudexPendingFetchSnap)) {
                  return;
                }
                if ((ct.indexOf("connect+") !== -1 || ct.indexOf("grpc") !== -1) && typeof cloned.arrayBuffer === "function") {
                  cloned.arrayBuffer().then((ab) => {
                    if (isPatchDisabled() || fetchEpoch !== quotaSlotEpoch || (rudexPendingFetchSnap && rudexPendingFetchSnap.epoch !== quotaSlotEpoch)) {
                      if (rudexPendingFetchSnap) wipeQuotaReqSnap(rudexPendingFetchSnap);
                      return;
                    }
                    const beforeObsSeq = quotaPayloadObservedSeq;
                    observeQuotaBuffer(ab);
                    if (rudexPendingFetchSnap && quotaPayloadObservedSeq > beforeObsSeq) {
                      saveObservedQuotaFetchSnap("summary", rudexPendingFetchSnap, true);
                    }
                  }).catch(() => {});
                } else {
                  cloned.text().then((txt) => {
                    if (isPatchDisabled() || fetchEpoch !== quotaSlotEpoch || (rudexPendingFetchSnap && rudexPendingFetchSnap.epoch !== quotaSlotEpoch)) {
                      if (rudexPendingFetchSnap) wipeQuotaReqSnap(rudexPendingFetchSnap);
                      return;
                    }
                    const beforeObsSeq = quotaPayloadObservedSeq;
                    observeQuotaJsonText(txt);
                    if (rudexPendingFetchSnap && quotaPayloadObservedSeq > beforeObsSeq) {
                      const isFullSummary = txt.indexOf("buckets") !== -1 && txt.indexOf("groups") !== -1;
                      saveObservedQuotaFetchSnap(isFullSummary ? "summary" : "status", rudexPendingFetchSnap, false);
                    }
                  }).catch(() => {});
                }
              } catch (_e2) {}
            }).catch(() => {});
          }
        } catch (_e3) {}
        return resPromise;
      };
      wrappedFetch.__rudexVoicePatched = true;
      window.fetch = wrappedFetch;
    }
  } catch (_e) {}

  // 5. Passive Main-World composer attachment observer (catches detached React <input type="file">, drop & paste files across contextIsolation)
  try {
    if (!window.__RUDEX_FILE_OBS_INSTALLED__) {
      window.__RUDEX_FILE_OBS_INSTALLED__ = true;
      const MAX_DRAFT_FILE_BYTES = 12 * 1024 * 1024;
      const emitComposerFile = (file) => {
        try {
          if (isPatchDisabled() || !file || typeof FileReader === "undefined") return;
          const blobSrc = file._blob || file;
          const size = Number(file.size || (blobSrc && blobSrc.size)) || 0;
          if (size <= 0 || size > MAX_DRAFT_FILE_BYTES) return;
          const name = String(file.name || "").trim() || ("file-" + Date.now());
          const mime = String(file.type || (blobSrc && blobSrc.type) || "").toLowerCase();
          const isImgOrAudio = mime.startsWith("image/") || mime.startsWith("audio/") || /\\.(?:png|jpe?g|webp|gif|bmp|webm|ogg|opus|wav|mp3|m4a)$/i.test(name);
          // Always cache full-res images (for Screenshot Annotator) and voice audio (for Live Edits) even if Drafts are disabled!
          if (cfg.composerDraftsEnabled === false && !isImgOrAudio) return;
          if (!_pmOrigin || _pmOrigin === "null") return;
          const reader = new FileReader();
          reader.onload = () => {
            if (_pmOrigin && _pmOrigin !== "null" && typeof reader.result === "string" && reader.result.startsWith("data:")) {
              postToPreload("composer-file", { name, mime, size, dataUrl: reader.result });
            }
          };
          reader.readAsDataURL(blobSrc);
        } catch (_e) {}
      };
      const readFileList = (list) => {
        if (!list || !list.length) return;
        for (let i = 0; i < list.length && i < 6; i += 1) {
          if (list[i]) emitComposerFile(list[i]);
        }
      };
      const isSyntheticRestore = () => Date.now() < (Number(window.__RUDEX_SYNTHETIC_ATTACH_UNTIL__) || 0);
      // Hook detached <input type="file"> created via document.createElement("input") without appending to DOM
      const inpProto = typeof HTMLInputElement !== "undefined" ? HTMLInputElement.prototype : null;
      if (inpProto && typeof inpProto.click === "function" && !inpProto.__rudexFileClickPatched) {
        const origInpClick = inpProto.click;
        const wrappedInpClick = function rudexFileInputClick() {
          try {
            if (!isPatchDisabled()) {
              const inStudio = this && typeof this.closest === "function" && Boolean(this.closest("#rudex-studio-host"));
              if (this && !inStudio && String(this.type || "").toLowerCase() === "file" && !this.__rudexFileObsBound) {
                this.__rudexFileObsBound = true;
                this.addEventListener("change", () => {
                  try {
                    if (isPatchDisabled() || isSyntheticRestore()) return;
                    if (this.files && this.files.length > 0) readFileList(this.files);
                  } catch (_e) {}
                });
              }
            }
          } catch (_e) {}
          return origInpClick.apply(this, arguments);
        };
        inpProto.click = wrappedInpClick;
        inpProto.__rudexFileClickPatched = true;
        registerRestore(() => {
          try {
            if (inpProto.click === wrappedInpClick) inpProto.click = origInpClick;
            delete inpProto.__rudexFileClickPatched;
          } catch (_ri) {}
        });
      }
      const onFileDrop = (ev) => {
        try {
          if (isPatchDisabled() || isSyntheticRestore()) return;
          if (ev && ev.target && typeof ev.target.closest === "function" && ev.target.closest("#rudex-studio-host")) return;
          if (ev && ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length > 0) {
            readFileList(ev.dataTransfer.files);
          }
        } catch (_e) {}
      };
      const onFilePaste = (ev) => {
        try {
          if (isPatchDisabled() || isSyntheticRestore()) return;
          if (ev && ev.target && typeof ev.target.closest === "function" && ev.target.closest("#rudex-studio-host")) return;
          const items = ev && ev.clipboardData && ev.clipboardData.items;
          if (!items || !items.length) return;
          for (let i = 0; i < items.length && i < 6; i += 1) {
            if (items[i] && items[i].kind === "file" && typeof items[i].getAsFile === "function") {
              const f = items[i].getAsFile();
              if (f) emitComposerFile(f);
            }
          }
        } catch (_e) {}
      };
      registerWindowListener("drop", onFileDrop, true);
      registerWindowListener("paste", onFilePaste, true);
      // Passively observe native Antigravity Voice Memo MediaRecorder audio blobs (64kbps oPb, NOT 24kbps kDb STT backup!)
      try {
        const OrigMR = window.MediaRecorder;
        if (typeof OrigMR === "function" && !OrigMR.__rudexMrPatched) {
          const WrappedMR = function RudexMediaRecorder(stream, options) {
            const inst = new OrigMR(stream, options);
            try {
              if (stream && typeof inst.addEventListener === "function") {
                let recActive = false;
                const incRec = () => {
                  if (recActive) return;
                  recActive = true;
                  stream.__rudexActiveRecorders = (stream.__rudexActiveRecorders || 0) + 1;
                };
                const decRec = () => {
                  if (!recActive) return;
                  recActive = false;
                  if (stream.__rudexActiveRecorders > 0) stream.__rudexActiveRecorders -= 1;
                };
                inst.addEventListener("start", incRec);
                inst.addEventListener("stop", decRec);
                inst.addEventListener("error", decRec);
              }
              if (stream && stream.__rudexVoiceMemoStream) return inst;
              // Skip 12MB chunk buffering when Composer Drafts are disabled (nothing consumes passive composer-file blobs)
              if (cfg.composerDraftsEnabled === false) return inst;
              // Skip stock Antigravity kDb's 24kbps background STT disaster-recovery recorder so text dictation never emits phantom .webm files
              const bps = options && typeof options === "object" ? Number(options.audioBitsPerSecond) : 0;
              sweepStaleCloudStreams();
              if (bps === 24000 || cloudStreamsById.size > 0) return inst;
              const optMime = options && typeof options === "object" && typeof options.mimeType === "string" ? options.mimeType.trim().toLowerCase() : "";
              const hasVideoTracks = Boolean(stream && typeof stream.getVideoTracks === "function" && stream.getVideoTracks().length > 0);
              if (optMime.startsWith("video/") || (cfg.voiceInputMode === "native" && hasVideoTracks)) return inst;
              const chunks = [];
              let totalBytes = 0;
              if (typeof inst.addEventListener === "function") {
                inst.addEventListener("dataavailable", (ev) => {
                  try {
                    const b = ev && ev.data;
                    const curMime = String(inst.mimeType || (b && b.type) || "").trim().toLowerCase();
                    if (curMime.startsWith("video/") || (cfg.voiceInputMode === "native" && hasVideoTracks)) {
                      chunks.length = 0;
                      totalBytes = 0;
                      return;
                    }
                    if (b && Number(b.size) > 0 && totalBytes + Number(b.size) <= MAX_DRAFT_FILE_BYTES) {
                      chunks.push(b);
                      totalBytes += Number(b.size);
                    }
                  } catch (_de) {}
                });
                inst.addEventListener("stop", () => {
                  try {
                    sweepStaleCloudStreams();
                    if (cloudStreamsById.size > 0 || chunks.length === 0 || totalBytes <= 0 || typeof Blob === "undefined") {
                      chunks.length = 0;
                      totalBytes = 0;
                      return;
                    }
                    const rawMime = String(inst.mimeType || (chunks[0] && chunks[0].type) || "").toLowerCase();
                    if (!rawMime.startsWith("audio/")) {
                      chunks.length = 0;
                      totalBytes = 0;
                      return;
                    }
                    const blob = new Blob(chunks.slice(), { type: rawMime });
                    chunks.length = 0;
                    totalBytes = 0;
                    const ext = rawMime.indexOf("ogg") !== -1 ? ".ogg" : (rawMime.indexOf("wav") !== -1 ? ".wav" : (rawMime.indexOf("mp4") !== -1 || rawMime.indexOf("m4a") !== -1 ? ".m4a" : (rawMime.indexOf("mpeg") !== -1 ? ".mp3" : ".webm")));
                    emitComposerFile({ name: "voice-message-" + Date.now() + ext, type: rawMime, size: blob.size, _blob: blob });
                  } catch (_se) {}
                });
              }
            } catch (_ie) {}
            return inst;
          };
          WrappedMR.prototype = OrigMR.prototype;
          try { Object.setPrototypeOf(WrappedMR, OrigMR); } catch (_sp) {}
          if (typeof OrigMR.isTypeSupported === "function") {
            WrappedMR.isTypeSupported = OrigMR.isTypeSupported.bind(OrigMR);
          }
          WrappedMR.__rudexMrPatched = true;
          window.MediaRecorder = WrappedMR;
          registerRestore(() => {
            if (window.MediaRecorder === WrappedMR) window.MediaRecorder = OrigMR;
          });
        }
      } catch (_mre) {}
    }
  } catch (_e) {}

  // 6. Passive Main-World 0ms SPA navigation bridge (notifies preload instantly on pushState/replaceState/popstate)
  try {
    if (!window.__RUDEX_NAV_OBS_INSTALLED__) {
      window.__RUDEX_NAV_OBS_INSTALLED__ = true;
      const emitNav = () => {
        if (isPatchDisabled()) return;
        try {
          const loc = typeof location !== "undefined" && location ? location : (_win && _win.location ? _win.location : null);
          if (!loc) return;
          const url = String(loc.pathname || "") + String(loc.search || "") + String(loc.hash || "");
          postToPreload("nav-change", { url });
        } catch (_e) {}
      };
      if (window.history) {
        ["pushState", "replaceState"].forEach((m) => {
          const orig = window.history[m];
          if (typeof orig === "function" && !orig.__rudexNavPatched) {
            const wrapped = function rudexNavWrap() {
              const res = orig.apply(this, arguments);
              emitNav();
              return res;
            };
            wrapped.__rudexNavPatched = true;
            window.history[m] = wrapped;
            registerRestore(() => {
              if (window.history && window.history[m] === wrapped) window.history[m] = orig;
            });
          }
        });
      }
      registerWindowListener("popstate", emitNav, true);
      registerWindowListener("hashchange", emitNav, true);
    }
  } catch (_e) {}
})();`;
}

function isSendActionButton(el) {
  if (!el) return false;
  try {
    if (typeof el.getAttribute === "function") {
      if (el.getAttribute("data-rudex-comp-send") === "1") return true;
      const meta = [
        el.getAttribute("data-testid") || "",
        el.getAttribute("aria-label") || "",
        el.getAttribute("title") || "",
      ].join(" ");
      if (/\b(?:send|submit|queue|enqueue)\b|отправ|очеред/i.test(meta)) return true;
    }
  } catch (_e) {}
  return false;
}

/**
 * Finds the native Antigravity dictation toggle button (idle or active recording).
 * Never matches "Stop Recording and Send" / "Остановить запись и отправить" send buttons!
 */
function findNativeDictationButton(doc, hostEl) {
  if (!doc || typeof doc.querySelector !== "function") return null;
  const pickMatch = (sel) => {
    const nodes = typeof doc.querySelectorAll === "function" ? doc.querySelectorAll(sel) : [doc.querySelector(sel)];
    for (let j = 0; nodes && j < nodes.length; j += 1) {
      const el = nodes[j];
      if (!el) continue;
      if (hostEl && typeof hostEl.contains === "function" && hostEl.contains(el)) continue;
      if (isSendActionButton(el)) continue;
      return el;
    }
    return null;
  };
  try {
    // 1. Active recording button first (always target the clickable <button>, never its outer wrapper <div>!)
    const activeSelectors = [
      'button[data-rudex-comp-mic-active="1"]',
      '[role="button"][data-rudex-comp-mic-active="1"]',
      '[data-rudex-comp-mic-active="1"] button',
      '[data-rudex-comp-mic-active="1"] [role="button"]',
      'button[data-testid="chat-composer-mic"][aria-pressed="true"]',
      'button[data-testid="aux-pane-floating-composer-mic"][aria-pressed="true"]',
      'button[aria-label="Stop recording"]',
      'button[aria-label="Остановить запись"]',
      'button[aria-label*="stop record" i]',
      'button[aria-label*="stop dictat" i]',
      'button[aria-label*="остановить запись" i]',
      'button[aria-label*="останов" i][aria-label*="запис" i]',
      'button[aria-pressed="true"][aria-label*="dictat" i]',
      'button[aria-pressed="true"][aria-label*="record" i]',
      'button[data-tooltip-id="input-send-button-record-tooltip"].bg-red-500',
    ];
    for (let i = 0; i < activeSelectors.length; i += 1) {
      const el = pickMatch(activeSelectors[i]);
      if (el) return { button: el, active: true };
    }
    // 2. Idle record button
    const idleSelectors = [
      'button[data-testid="chat-composer-mic"]',
      'button[data-tooltip-id="input-send-button-record-tooltip"]',
      'button[data-testid="aux-pane-floating-composer-mic"]',
      'button[aria-label="Record voice memo"]',
      'button[aria-label="Записать голосовую заметку"]',
      'button[aria-label*="record voice" i]',
      'button[aria-label*="start dictat" i]',
      'button[aria-label*="записать голосов" i]',
      'button[aria-label*="диктов" i]',
      '[data-rudex-comp-mic="1"] button',
      'button[data-rudex-comp-mic="1"]',
    ];
    for (let i = 0; i < idleSelectors.length; i += 1) {
      const el = pickMatch(idleSelectors[i]);
      if (el) {
        const cls = typeof el.className === "string" ? el.className : "";
        const isAct = /\bbg-red-500\b/.test(cls) || String(el.getAttribute && el.getAttribute("aria-pressed") || "") === "true";
        return { button: el, active: isAct };
      }
    }
  } catch (_e) {}
  return null;
}

function buildVoiceMainWorldPayload(rawOpt, locale, extraOpts) {
  const settings = sanitizeOptimizationSettings(rawOpt);
  const chunkMs = settings.voiceChunkMs;
  const chunkSamples = Math.round((chunkMs / 1000) * 16000);
  const composerDraftsEnabled = extraOpts && typeof extraOpts.composerDraftsEnabled === "boolean"
    ? extraOpts.composerDraftsEnabled
    : (rawOpt && typeof rawOpt.composerDraftsEnabled === "boolean" ? rawOpt.composerDraftsEnabled : true);
  return {
    voiceEnabled: settings.voiceEnabled,
    voiceInputMode: settings.voiceInputMode,
    languages: resolveVoiceLanguageCodes(settings, locale),
    voiceExplicitLang: settings.voiceExplicitLang,
    voiceChunkMs: chunkMs,
    voiceDspFilter: settings.voiceDspFilter,
    voiceDisableWinIsolation: settings.voiceDisableWinIsolation,
    voiceVerbatimMode: settings.voiceVerbatimMode,
    voiceFastFinalize: settings.voiceFastFinalize,
    locale: locale === "en" ? "en" : "ru",
    voiceAutoGain: settings.voiceAutoGain,
    voiceTextCleanup: settings.voiceTextCleanup,
    voiceNativeBadge: settings.voiceNativeBadge === true,
    composerDraftsEnabled,
    isWindows: typeof navigator !== "undefined" ? /Windows/i.test(navigator.userAgent || "") : false,
    workletSource: (settings.voiceEnabled === true && settings.voiceInputMode === "dictation_stt")
      ? buildUpgradedAudioWorkletSource(chunkSamples, settings.voiceDspFilter)
      : "",
  };
}

/**
 * Early document_start initializer called at top of preload.js BEFORE Antigravity's
 * /main.js creates its persistent /connect-websocket socket.
 * Injects native Gemini Cloud Voice optimization (40ms DSP worklet, WASAPI fix,
 * explicit languageCodes, Verbatim Anti-Rewrite Guard, Fast-Stop Finalizer).
 */
function bootMainWorldVoiceEarly(options = {}) {
  const win = options.window || (typeof window !== "undefined" ? window : null);
  const webFrame = options.webFrame || null;
  const boot = options.boot && typeof options.boot === "object" ? options.boot : {};
  const locale = options.locale === "en" ? "en" : "ru";
  const rawOpt = boot.optimization && typeof boot.optimization === "object" ? boot.optimization : null;
  const effectiveOpt = rawOpt && rawOpt.voiceSchemaV4 !== true
    ? Object.assign({}, rawOpt, {
        voiceInputMode: "native",
        voiceVerbatimMode: false,
        voiceFastFinalize: false,
        voiceExplicitLang: false,
        voiceTextCleanup: false,
        voiceNativeBadge: false,
      })
    : rawOpt;
  const payload = buildVoiceMainWorldPayload(effectiveOpt, locale, {
    composerDraftsEnabled: boot.composerDraftsEnabled !== false,
  });

  if (webFrame && typeof webFrame.executeJavaScript === "function") {
    if (win) {
      win.__RUDEX_MAIN_WORLD_VOICE_BOOTED__ = true;
    }
    try {
      const p = webFrame.executeJavaScript(buildMainWorldVoicePatchScript(payload), false);
      if (p && typeof p.catch === "function") {
        p.catch(() => {
          if (win) win.__RUDEX_MAIN_WORLD_VOICE_BOOTED__ = false;
        });
      }
    } catch (_e) {
      if (win) win.__RUDEX_MAIN_WORLD_VOICE_BOOTED__ = false;
    }
  }

  return payload;
}

/**
 * Runtime controller installed inside preload.js alongside studio-panel.
 */
function createRudexOptimizer(options = {}) {
  const doc = options.document || (typeof document !== "undefined" ? document : null);
  const win = options.window || (typeof window !== "undefined" ? window : null);
  const webFrame = options.webFrame || null;

  let settings = sanitizeOptimizationSettings(options.initialSettings);
  let composerDraftsEnabled = options.initialSettings && typeof options.initialSettings.composerDraftsEnabled === "boolean"
    ? options.initialSettings.composerDraftsEnabled
    : true;
  let locale = options.initialLocale === "en" ? "en" : "ru";
  let styleEl = null;
  let badgeEl = null;
  let badgeTimer = null;
  let badgePosRafId = 0;
  let badgeResizeObs = null;
  let badgeObservedEl = null;
  let cachedMicBtn = null;
  const getPostMessageOrigin = () => {
    try {
      const loc = win && win.location ? win.location : (typeof location !== "undefined" ? location : null);
      if (loc && (loc.protocol === "http:" || loc.protocol === "https:") && loc.origin && loc.origin !== "null") {
        return loc.origin;
      }
    } catch (_pe) {}
    return "";
  };
  const cancelScheduledBadgePos = () => {
    if (badgePosRafId && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(badgePosRafId); } catch (_ce) {}
    }
    badgePosRafId = 0;
  };
  const schedulePositionBadge = () => {
    if (destroyed || !badgeEl) return;
    if (win && typeof win.requestAnimationFrame === "function") {
      if (badgePosRafId) return;
      badgePosRafId = win.requestAnimationFrame(() => {
        badgePosRafId = 0;
        if (!destroyed && badgeEl) positionBadge();
      });
    } else {
      positionBadge();
    }
  };
  const readMicInfoCached = (forceRescan) => {
    if (!forceRescan && cachedMicBtn && cachedMicBtn.isConnected === true && !isSendActionButton(cachedMicBtn)) {
      const cls = typeof cachedMicBtn.className === "string" ? cachedMicBtn.className : "";
      const lbl = typeof cachedMicBtn.getAttribute === "function" ? String(cachedMicBtn.getAttribute("aria-label") || "").toLowerCase() : "";
      const pressed = typeof cachedMicBtn.getAttribute === "function" ? String(cachedMicBtn.getAttribute("aria-pressed") || "") : "";
      const markAct = typeof cachedMicBtn.getAttribute === "function" ? cachedMicBtn.getAttribute("data-rudex-comp-mic-active") === "1" : false;
      const isAct = markAct || /\bbg-red-500\b/.test(cls) || pressed === "true" || /stop record|stop dictat|остановить запись|останов.*запис/.test(lbl);
      return { button: cachedMicBtn, active: isAct };
    }
    const found = findNativeDictationButton(doc);
    cachedMicBtn = found && found.button ? found.button : null;
    return found;
  };
  let dictating = false;
  let dictatingStartedAt = 0;
  let micErrorText = "";
  let reconnectingText = "";
  let micErrorClearTimer = null;
  let mainWorldInjected = Boolean(win && win.__RUDEX_MAIN_WORLD_VOICE_BOOTED__);
  let listenersAttached = false;
  let destroyed = false;

  function buildMainWorldConfig() {
    return buildVoiceMainWorldPayload(settings, locale, { composerDraftsEnabled });
  }

  function syncMainWorldVoiceConfig() {
    if (destroyed || !win) return;
    const payload = buildMainWorldConfig();
    if (win.__RUDEX_MAIN_WORLD_VOICE_BOOTED__ === false) {
      mainWorldInjected = false;
    }
    if (!mainWorldInjected && webFrame && typeof webFrame.executeJavaScript === "function") {
      mainWorldInjected = true;
      win.__RUDEX_MAIN_WORLD_VOICE_BOOTED__ = true;
      try {
        const p = webFrame.executeJavaScript(buildMainWorldVoicePatchScript(payload), false);
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            mainWorldInjected = false;
            if (win) win.__RUDEX_MAIN_WORLD_VOICE_BOOTED__ = false;
          });
        }
        return;
      } catch (_e) {
        mainWorldInjected = false;
        win.__RUDEX_MAIN_WORLD_VOICE_BOOTED__ = false;
      }
    }
    try {
      const targetOrigin = getPostMessageOrigin();
      if (targetOrigin && typeof win.postMessage === "function") {
        win.postMessage({ __rudexVoice: "opt-config", payload }, targetOrigin);
      }
    } catch (_e) {}
    try {
      if (typeof win.CustomEvent === "function" && typeof win.dispatchEvent === "function") {
        win.dispatchEvent(new win.CustomEvent("rudex:opt-config", { detail: payload }));
      }
    } catch (_e) {}
  }

  function ensureStyleEl() {
    if (!doc || !doc.head) return null;
    if (styleEl && styleEl.parentNode) return styleEl;
    const existing = typeof doc.getElementById === "function" ? doc.getElementById("rudex-anim-polish") : null;
    if (existing) {
      styleEl = existing;
      return styleEl;
    }
    styleEl = doc.createElement("style");
    styleEl.id = "rudex-anim-polish";
    styleEl.setAttribute("data-rudex-ignore", "1");
    doc.head.appendChild(styleEl);
    return styleEl;
  }

  function applyAnimationCss() {
    if (destroyed || !doc) return;
    const css = buildAnimationPolishCss(settings);
    const el = ensureStyleEl();
    if (el && el.textContent !== css) {
      el.textContent = css;
    }
    if (doc.documentElement && typeof doc.documentElement.setAttribute === "function") {
      doc.documentElement.setAttribute("data-rudex-anim-mode", settings.animMode);
    }
  }

  function formatElapsed(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  function findComposerAnchorEl() {
    if (!doc || typeof doc.querySelector !== "function") return null;
    try {
      const nativeComp = (typeof doc.getElementById === "function" && doc.getElementById("antigravity.agentSidePanelInputBox")) ||
        doc.querySelector(".surface-composer") ||
        doc.querySelector('[data-rudex-theme-composer="1"]');
      if (nativeComp) return nativeComp;
      const vh = (win && Number(win.innerHeight)) || 900;
      const candidates = typeof doc.querySelectorAll === "function" ? doc.querySelectorAll('[contenteditable="true"], textarea') : [];
      let ed = null;
      for (let i = 0; candidates && i < candidates.length; i += 1) {
        const c = candidates[i];
        if (!c) continue;
        if (typeof c.closest === "function" && c.closest('[role="dialog"], [role="alertdialog"], .monaco-editor, #rudex-studio-host')) continue;
        ed = c;
        break;
      }
      if (ed) {
        // Walk up to the true outer composer frame that wraps BOTH the editor AND its bottom toolbar buttons
        let cur = ed.parentElement;
        let best = null;
        for (let up = 0; cur && cur !== doc.body && cur !== doc.documentElement && up < 8; up += 1) {
          if (typeof cur.getBoundingClientRect === "function") {
            const r = cur.getBoundingClientRect();
            if (r && r.width >= 150 && r.height >= 44 && r.height < vh * 0.62) {
              const hasBtns = typeof cur.querySelector === "function" && Boolean(cur.querySelector("button"));
              if (hasBtns) {
                best = cur;
                // If immediate parent is the outer rounded border shell of the same composer, include it too
                const par = cur.parentElement;
                if (par && par !== doc.body && typeof par.getBoundingClientRect === "function") {
                  const pr = par.getBoundingClientRect();
                  const pCls = typeof par.className === "string" ? par.className : "";
                  if (pr && pr.width <= r.width + 28 && pr.height <= r.height + 24 && pr.height < vh * 0.62 && /rounded-|border/.test(pCls)) {
                    best = par;
                  }
                }
                break;
              }
            }
          }
          cur = cur.parentElement;
        }
        if (best) return best;
        if (typeof ed.closest === "function") {
          return ed.closest("form, [class*='rounded-']") || ed.parentElement || ed;
        }
        return ed;
      }
      return null;
    } catch (_e) {
      return null;
    }
  }

  function disconnectBadgeResizeObs() {
    if (badgeResizeObs) {
      try { badgeResizeObs.disconnect(); } catch (_e) {}
      badgeResizeObs = null;
    }
    badgeObservedEl = null;
  }

  function positionBadge() {
    if (!badgeEl || !doc || !win) return;
    const vw = win.innerWidth || 1200;
    const vh = win.innerHeight || 800;
    let badgeW = (micErrorText || reconnectingText) ? 156 : 70;
    let badgeH = 24;
    try {
      if (typeof badgeEl.getBoundingClientRect === "function") {
        const br = badgeEl.getBoundingClientRect();
        if (br && br.width > 12) badgeW = Math.max(64, Math.ceil(br.width));
        if (br && br.height > 10) badgeH = Math.max(22, Math.ceil(br.height));
      }
    } catch (_e) {}
    let leftPx = 96;
    let topPx = Math.max(24, vh - 34);
    let anchored = false;
    try {
      const micInfo = readMicInfoCached(false);
      let comp = findComposerAnchorEl();
      if (!comp && micInfo && micInfo.button) {
        if (typeof micInfo.button.closest === "function") {
          comp = micInfo.button.closest('[data-rudex-theme-composer="1"], form, [data-testid="composer"], .composer-container');
        }
        if (!comp) {
          let p = micInfo.button.parentElement;
          for (let up = 0; p && up < 6; up += 1) {
            if (typeof p.getBoundingClientRect === "function") {
              const pr = p.getBoundingClientRect();
              if (pr && pr.width >= 240 && pr.height >= 44 && pr.height < vh * 0.62) {
                comp = p;
                break;
              }
            }
            p = p.parentElement;
          }
        }
      }
      const cr = comp && typeof comp.getBoundingClientRect === "function" ? comp.getBoundingClientRect() : null;
      const validCr = cr && cr.width > 120 && cr.height > 20 ? cr : null;

      // Collect parked Studio widgets / Context Meter / Tools chip above composer so voice badge NEVER overlaps any of them
      const topObstacles = [];
      try {
        const stHost = typeof doc.getElementById === "function" ? doc.getElementById("rudex-studio-host") : null;
        if (stHost && stHost.shadowRoot && typeof stHost.shadowRoot.querySelectorAll === "function") {
          const obsNodes = stHost.shadowRoot.querySelectorAll(
            ".widget-wrap:not(.is-hidden):not(.is-overlay-hidden), .rx-limits-mount:not(.rx-zen-hidden):not(.is-overlay-hidden), .rx-ctx-pill, .rx-agent-chip, .rx-ac-pill, .rx-live-queue-strip"
          );
          for (let oi = 0; obsNodes && oi < obsNodes.length; oi += 1) {
            const on = obsNodes[oi];
            if (!on || typeof on.getBoundingClientRect !== "function") continue;
            const or = on.getBoundingClientRect();
            if (or && or.width > 20 && or.height > 10) topObstacles.push(or);
          }
        }
      } catch (_e) {}

      const placeAboveComposerRight = (box) => {
        let lx = Math.round(box.right - badgeW);
        let ty = Math.round(box.top - badgeH / 2 - 8);
        const overlapsAt = (x, y) => {
          const topE = y - badgeH / 2;
          const botE = y + badgeH / 2;
          return topObstacles.filter((or) => !(x + badgeW + 6 <= or.left || x - 6 >= or.right || botE + 4 <= or.top || topE - 4 >= or.bottom));
        };
        let hits = overlapsAt(lx, ty);
        if (hits.length > 0) {
          // Try shifting left of blocking right-side pill (TPS / Limits / Context Meter)
          const minLeft = Math.min(...hits.map((h) => h.left));
          const shiftedX = Math.round(minLeft - badgeW - 8);
          if (shiftedX >= box.left + 8 && overlapsAt(shiftedX, ty).length === 0) {
            lx = shiftedX;
          } else {
            // Stack cleanly 1 row higher above the obstacles so nothing overlaps (Tools · Auto, Context Meter, or TPS)
            const minTop = Math.min(...hits.map((h) => h.top));
            ty = Math.max(Math.ceil(badgeH / 2) + 8, Math.round(minTop - badgeH / 2 - 6));
          }
        }
        return { left: lx, top: ty };
      };

      if (micInfo && micInfo.button && typeof micInfo.button.getBoundingClientRect === "function") {
        const mr = micInfo.button.getBoundingClientRect();
        if (mr && mr.width > 8 && mr.height > 8) {
          // Scan visible sibling buttons scoped to composer container (avoids O(all chat buttons) layout thrash)
          let hasRightSibling = false;
          const studioHost = typeof doc.getElementById === "function" ? doc.getElementById("rudex-studio-host") : null;
          const scanRoot = (comp && typeof comp.querySelectorAll === "function")
            ? comp
            : ((micInfo.button.parentElement && typeof micInfo.button.parentElement.querySelectorAll === "function") ? micInfo.button.parentElement : doc);
          const allBtns = typeof scanRoot.querySelectorAll === "function" ? scanRoot.querySelectorAll('button, [role="button"]') : null;
          for (let i = 0; allBtns && i < allBtns.length; i += 1) {
            const sb = allBtns[i];
            if (!sb || sb === micInfo.button) continue;
            if (studioHost && (sb === studioHost || (typeof studioHost.contains === "function" && studioHost.contains(sb)))) continue;
            if (typeof micInfo.button.contains === "function" && micInfo.button.contains(sb)) continue;
            if (typeof sb.contains === "function" && sb.contains(micInfo.button)) continue;
            if (typeof sb.getBoundingClientRect !== "function") continue;
            const sr = sb.getBoundingClientRect();
            if (!sr || sr.width < 10 || sr.height < 10) continue;
            const sameRow = sr.bottom >= mr.top - 10 && sr.top <= mr.bottom + 10;
            const toRight = sr.left >= mr.right - 8 && sr.left <= mr.right + badgeW + 28;
            if (sameRow && toRight) {
              hasRightSibling = true;
              break;
            }
          }

          const isBelowComposerFrame = validCr ? mr.top >= validCr.bottom - 4 : false;
          const micInRightHalf = validCr ? mr.left >= validCr.left + validCr.width * 0.45 : false;
          const fitsRightOfLeftMic = !hasRightSibling && !micInRightHalf && (mr.right + 8 + badgeW <= vw - 12) && (!validCr || isBelowComposerFrame || (mr.right + 8 + badgeW <= validCr.right - 8));

          if (fitsRightOfLeftMic) {
            // Left-side mic with free space right next to it (e.g. Claude Code split layout)
            leftPx = Math.round(mr.right + 8);
            topPx = Math.round(mr.top + mr.height / 2);
            anchored = true;
          } else if (validCr && validCr.top >= badgeH + 14) {
            // Stock Antigravity / Codex / OpenCode right-side mic: place cleanly ABOVE the top-right corner of the composer frame
            // (symmetric with "Tools · Auto" on the top-left; NEVER overlaps Send, Turbo, Mic, text, or open right side panel!)
            const pos = placeAboveComposerRight(validCr);
            leftPx = pos.left;
            topPx = pos.top;
            anchored = true;
          } else if (validCr && validCr.right + 10 + badgeW <= vw - 12) {
            leftPx = Math.round(validCr.right + 10);
            topPx = Math.round(mr.top + mr.height / 2);
            anchored = true;
          } else {
            // Fallback when composer anchor unavailable: sit directly ABOVE mic button (never on top of Send to its right)
            leftPx = Math.round(mr.left);
            topPx = Math.round(mr.top - badgeH / 2 - 10);
            anchored = true;
          }
        }
      }

      if (validCr && !anchored) {
        if (validCr.top >= badgeH + 14) {
          const pos = placeAboveComposerRight(validCr);
          leftPx = pos.left;
          topPx = pos.top;
        } else if (validCr.right + 10 + badgeW <= vw - 12) {
          leftPx = Math.round(validCr.right + 10);
          topPx = Math.round(validCr.bottom - 20);
        } else {
          leftPx = Math.round(validCr.left + 58);
          topPx = Math.round(validCr.bottom + 18);
        }
      }
      if (comp && typeof win.ResizeObserver === "function" && badgeObservedEl !== comp) {
        disconnectBadgeResizeObs();
        badgeObservedEl = comp;
        badgeResizeObs = new win.ResizeObserver(() => {
          schedulePositionBadge();
        });
        badgeResizeObs.observe(comp);
      }
    } catch (_e) {}
    leftPx = Math.min(Math.max(8, vw - badgeW - 8), Math.max(8, leftPx));
    topPx = Math.min(Math.max(Math.ceil(badgeH / 2) + 6, vh - Math.ceil(badgeH / 2) - 6), Math.max(Math.ceil(badgeH / 2) + 6, topPx));
    badgeEl.style.left = `${leftPx}px`;
    badgeEl.style.top = `${topPx}px`;
    badgeEl.style.bottom = "";
  }

  function formatMicErrorLabel(code) {
    const isRu = locale !== "en";
    const c = String(code || "");
    if (c === "NotAllowedError" || c === "PermissionDeniedError" || c === "SecurityError") {
      return isRu ? "Нет доступа к микрофону" : "Mic permission denied";
    }
    if (c === "NotReadableError" || c === "TrackStartError") {
      return isRu ? "Микрофон занят" : "Mic busy";
    }
    if (c === "Muted") {
      return isRu ? "Микрофон заглушён" : "Mic muted";
    }
    return isRu ? "Микрофон не найден" : "No microphone";
  }

  function isVoiceSttEnabledNow() {
    return Boolean(settings.voiceEnabled && (settings.voiceInputMode === "dictation_stt" || (settings.voiceInputMode === "native" && settings.voiceNativeBadge === true)));
  }

  function renderVoiceBadge() {
    if (destroyed || !doc || !doc.body) return;
    const hasErr = Boolean(micErrorText);
    const isReconn = !hasErr && Boolean(reconnectingText);
    if ((!dictating && !hasErr && !isReconn) || !isVoiceSttEnabledNow() || !settings.voiceShowBadge) {
      disconnectBadgeResizeObs();
      cancelScheduledBadgePos();
      cachedMicBtn = null;
      if (badgeTimer && win && typeof win.clearInterval === "function") {
        win.clearInterval(badgeTimer);
        badgeTimer = null;
      }
      if (badgeEl) {
        badgeEl.classList.remove("is-visible");
        if (badgeEl.parentNode) badgeEl.parentNode.removeChild(badgeEl);
        badgeEl = null;
      }
      return;
    }
    if (!badgeEl) {
      badgeEl = doc.createElement("div");
      badgeEl.id = "rudex-voice-badge";
      badgeEl.setAttribute("data-rudex-ignore", "1");
      const dot = doc.createElement("span");
      dot.className = "rx-vb-dot";
      const time = doc.createElement("span");
      time.className = "rx-vb-time";
      badgeEl.appendChild(dot);
      badgeEl.appendChild(time);
      doc.body.appendChild(badgeEl);
      if (win && typeof win.requestAnimationFrame === "function") {
        win.requestAnimationFrame(() => {
          if (badgeEl) {
            badgeEl.classList.add("is-visible");
            positionBadge();
          }
        });
      } else {
        badgeEl.classList.add("is-visible");
      }
    }
    if (hasErr) badgeEl.classList.add("is-mic-error");
    else badgeEl.classList.remove("is-mic-error");
    if (isReconn) badgeEl.classList.add("is-reconnecting");
    else badgeEl.classList.remove("is-reconnecting");
    const timeEl = badgeEl.querySelector(".rx-vb-time");
    if (timeEl) {
      timeEl.textContent = hasErr ? micErrorText : (isReconn ? reconnectingText : formatElapsed(Date.now() - (dictatingStartedAt || Date.now())));
    }
    positionBadge();
    if (!badgeTimer && win && typeof win.setInterval === "function") {
      let badgeTick = 0;
      badgeTimer = win.setInterval(() => {
        if ((!dictating && !micErrorText && !reconnectingText) || !badgeEl) {
          disconnectBadgeResizeObs();
          if (badgeTimer) { win.clearInterval(badgeTimer); badgeTimer = null; }
          return;
        }
        badgeTick += 1;
        if (dictating && !micErrorText && !reconnectingText && dictatingStartedAt > 0 && (badgeTick % 4 === 0) && Date.now() - dictatingStartedAt > 1800) {
          const natMic = readMicInfoCached(badgeTick % 12 === 0);
          if (natMic && natMic.active === false) {
            setDictating(false);
            return;
          }
        }
        const tEl = badgeEl.querySelector(".rx-vb-time");
        if (tEl) {
          const nextTxt = micErrorText ? micErrorText : (reconnectingText ? reconnectingText : formatElapsed(Date.now() - (dictatingStartedAt || Date.now())));
          if (tEl.textContent !== nextTxt) tEl.textContent = nextTxt;
        }
        if (badgeTick % 9 === 0) schedulePositionBadge();
      }, 220);
    }
  }

  function setDictating(active, meta) {
    const m = meta && typeof meta === "object" ? meta : null;
    const sttActive = isVoiceSttEnabledNow();
    const allowDictatingAttr = sttActive || settings.voicePauseHeavyUi !== false;
    if (micErrorClearTimer && win && typeof win.clearTimeout === "function") {
      win.clearTimeout(micErrorClearTimer);
      micErrorClearTimer = null;
    }
    if (m && m.micStatus === "error") {
      if (!sttActive) return;
      micErrorText = formatMicErrorLabel(m.micError);
      if (doc && doc.documentElement && typeof doc.documentElement.setAttribute === "function") {
        doc.documentElement.setAttribute("data-rudex-mic-error", "1");
      }
      if (!dictating && win && typeof win.setTimeout === "function") {
        micErrorClearTimer = win.setTimeout(() => {
          micErrorClearTimer = null;
          micErrorText = "";
          if (doc && doc.documentElement && typeof doc.documentElement.removeAttribute === "function") {
            doc.documentElement.removeAttribute("data-rudex-mic-error");
          }
          renderVoiceBadge();
        }, 4500);
      }
      renderVoiceBadge();
      return;
    }
    if (m && m.reconnecting === true) {
      if (!sttActive) return;
      const att = Math.max(1, Number(m.attempt) || 1);
      const maxAtt = Math.max(att, Number(m.maxAttempts) || 3);
      reconnectingText = locale !== "en" ? `Переподкл… ${att}/${maxAtt}` : `Reconnecting… ${att}/${maxAtt}`;
      dictating = true;
      micErrorText = "";
      if (doc && doc.documentElement && typeof doc.documentElement.removeAttribute === "function") {
        doc.documentElement.removeAttribute("data-rudex-mic-error");
      }
      if (doc && doc.documentElement && typeof doc.documentElement.setAttribute === "function") {
        doc.documentElement.setAttribute("data-rudex-dictating", "1");
      }
      renderVoiceBadge();
      return;
    }
    reconnectingText = "";
    const next = Boolean(active);
    if (next && !dictating) {
      dictatingStartedAt = Date.now();
    } else if (!next) {
      dictatingStartedAt = 0;
    }
    dictating = next;
    if (!next || !sttActive || (m && m.micStatus === "ok") || (!m && next)) {
      micErrorText = "";
      if (doc && doc.documentElement && typeof doc.documentElement.removeAttribute === "function") {
        doc.documentElement.removeAttribute("data-rudex-mic-error");
      }
    }
    if (doc && doc.documentElement && typeof doc.documentElement.setAttribute === "function") {
      if (next && allowDictatingAttr) doc.documentElement.setAttribute("data-rudex-dictating", "1");
      else doc.documentElement.removeAttribute("data-rudex-dictating");
    }
    renderVoiceBadge();
  }

  function syncHiddenState() {
    if (!doc || !doc.documentElement) return;
    const isHidden = Boolean(doc.hidden);
    if (isHidden && settings.animFreezeHidden) {
      doc.documentElement.setAttribute("data-rudex-window-hidden", "1");
    } else {
      doc.documentElement.removeAttribute("data-rudex-window-hidden");
    }
  }

  let lastHandledVoiceSeq = 0;
  function handleIncomingVoiceState(p) {
    if (!p || typeof p.active !== "boolean") return;
    const seq = Number(p._seq);
    if (Number.isFinite(seq) && seq > 0) {
      if (seq === lastHandledVoiceSeq) return;
      lastHandledVoiceSeq = seq;
    }
    if (!isVoiceSttEnabledNow() && (p.micStatus === "error" || p.reconnecting === true || (p.active && settings.voicePauseHeavyUi === false))) return;
    setDictating(p.active, p);
  }

  function onVoiceStreamEvent(ev) {
    if (destroyed) return;
    const detail = ev && ev.detail ? ev.detail : null;
    handleIncomingVoiceState(detail);
  }

  function isTrustedMsgOrigin(ev) {
    if (!ev) return false;
    const org = ev.origin;
    if (org === "null") return false;
    try {
      const loc = win && win.location ? win.location : (typeof location !== "undefined" ? location : null);
      if (loc && typeof loc.origin === "string") {
        if ((loc.protocol === "http:" || loc.protocol === "https:") && loc.origin && loc.origin !== "null") {
          return typeof org === "string" && org === loc.origin;
        }
        return false;
      }
      return org === undefined || org === "";
    } catch (_pe) {
      return false;
    }
  }

  function onWindowMessage(ev) {
    if (destroyed || !ev || ev.source !== win || !isTrustedMsgOrigin(ev) || !ev.data || typeof ev.data !== "object") return;
    if (ev.data.__rudexVoice === "voice-state" && ev.data.payload && typeof ev.data.payload.active === "boolean") {
      handleIncomingVoiceState(ev.data.payload);
    }
  }

  function onWindowResize() {
    if ((dictating || micErrorText) && badgeEl) schedulePositionBadge();
  }

  function attachListeners() {
    if (listenersAttached || !doc || !win) return;
    listenersAttached = true;
    try {
      doc.addEventListener("visibilitychange", syncHiddenState);
      win.addEventListener("rudex:voice-stream-state", onVoiceStreamEvent);
      win.addEventListener("message", onWindowMessage);
      win.addEventListener("resize", onWindowResize);
    } catch (_e) {}
    syncHiddenState();
  }

  function apply(nextSettings, nextLocale) {
    if (destroyed) return;
    if (nextSettings && typeof nextSettings === "object") {
      if (typeof nextSettings.composerDraftsEnabled === "boolean") {
        composerDraftsEnabled = nextSettings.composerDraftsEnabled;
      }
      settings = sanitizeOptimizationSettings(nextSettings);
    }
    if (nextLocale === "en" || nextLocale === "ru") {
      locale = nextLocale;
    }
    attachListeners();
    applyAnimationCss();
    syncMainWorldVoiceConfig();
    syncHiddenState();
    const allowDictatingAttr = isVoiceSttEnabledNow() || settings.voicePauseHeavyUi !== false;
    if (!isVoiceSttEnabledNow()) {
      micErrorText = "";
      reconnectingText = "";
      if (doc && doc.documentElement && typeof doc.documentElement.removeAttribute === "function") {
        doc.documentElement.removeAttribute("data-rudex-mic-error");
      }
      if (!allowDictatingAttr && (dictating || badgeEl)) {
        setDictating(false);
      } else {
        if (doc && doc.documentElement && typeof doc.documentElement.setAttribute === "function") {
          if (dictating) doc.documentElement.setAttribute("data-rudex-dictating", "1");
          else doc.documentElement.removeAttribute("data-rudex-dictating");
        }
        if (badgeEl || dictating) renderVoiceBadge();
      }
    } else if (dictating || micErrorText || badgeEl) {
      if (doc && doc.documentElement && typeof doc.documentElement.setAttribute === "function" && dictating) {
        doc.documentElement.setAttribute("data-rudex-dictating", "1");
      }
      renderVoiceBadge();
    }
  }

  function abortVoiceOnSend() {
    if (destroyed) return;
    if (win && typeof win.dispatchEvent === "function") {
      try {
        const EvCtor = typeof win.Event === "function" ? win.Event : (typeof Event === "function" ? Event : null);
        if (EvCtor) win.dispatchEvent(new EvCtor("rudex:abort-voice-on-send"));
      } catch (_se) {}
    }
    if (win && typeof win.postMessage === "function") {
      try {
        const targetOrigin = getPostMessageOrigin();
        if (targetOrigin) {
          win.postMessage({ __rudexVoice: "abort-on-send", payload: { ts: Date.now() } }, targetOrigin);
        }
      } catch (_e) {}
    }
    setDictating(false);
  }

  function triggerNativeDictation(hostEl) {
    const found = findNativeDictationButton(doc, hostEl);
    if (found && found.button && typeof found.button.click === "function") {
      try {
        found.button.click();
        return { triggered: true, wasActive: found.active };
      } catch (_e) {}
    }
    return { triggered: false, wasActive: false };
  }

  function destroy() {
    setDictating(false);
    if (badgeTimer && win && typeof win.clearInterval === "function") {
      try { win.clearInterval(badgeTimer); } catch (_e) {}
      badgeTimer = null;
    }
    if (badgeEl) {
      try {
        badgeEl.classList.remove("is-visible");
        if (badgeEl.parentNode) badgeEl.parentNode.removeChild(badgeEl);
      } catch (_e) {}
      badgeEl = null;
    }
    destroyed = true;
    if (micErrorClearTimer && win && typeof win.clearTimeout === "function") {
      try { win.clearTimeout(micErrorClearTimer); } catch (_e) {}
      micErrorClearTimer = null;
    }
    micErrorText = "";
    reconnectingText = "";
    disconnectBadgeResizeObs();
    cancelScheduledBadgePos();
    cachedMicBtn = null;
    try {
      if (doc) {
        doc.removeEventListener("visibilitychange", syncHiddenState);
        if (doc.documentElement && typeof doc.documentElement.removeAttribute === "function") {
          doc.documentElement.removeAttribute("data-rudex-dictating");
          doc.documentElement.removeAttribute("data-rudex-mic-error");
          doc.documentElement.removeAttribute("data-rudex-window-hidden");
          doc.documentElement.removeAttribute("data-rudex-anim-mode");
        }
      }
      if (win) {
        win.removeEventListener("rudex:voice-stream-state", onVoiceStreamEvent);
        win.removeEventListener("message", onWindowMessage);
        win.removeEventListener("resize", onWindowResize);
      }
      if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    } catch (_e) {}
    styleEl = null;
  }

  return {
    apply,
    setDictating,
    abortVoiceOnSend,
    positionBadge,
    isDictating: () => dictating,
    triggerNativeDictation,
    getSettings: () => Object.assign({}, settings),
    destroy,
  };
}

/**
 * Surgical, version-resilient in-memory patch for Antigravity's native Hub UI bundle (`/main.js`).
 * Keeps the stock native Context Window & Quota component (`context-usage-indicator` +
 * `context-usage-panel` + live `model-quota-panel`) rendered even in brand-new empty chats
 * (and during turn-1 loading before the backend sends `contextWindowUsage`), while still
 * strictly respecting Antigravity's own `contextUsageIndicatorEnabled` setting.
 * Caches exact server-reported `maxTokens` per model in `localStorage("rudex.ctxMaxByModel")`.
 * Atomic fail-open: returns `{ changed: false, code: rawSrc }` unless BOTH the component
 * definition and the composer call site match cleanly.
 */
function patchAntigravityMainBundle(rawSrc) {
  if (typeof rawSrc !== "string" || rawSrc.length < 128) {
    return { changed: false, code: rawSrc, reason: "empty" };
  }
  if (rawSrc.includes("__rudexCtxMaxCache")) {
    return { changed: false, code: rawSrc, reason: "already_patched" };
  }
  let markerIdx = rawSrc.indexOf('"data-testid":"context-usage-indicator"');
  if (markerIdx < 0) markerIdx = rawSrc.indexOf("'data-testid':'context-usage-indicator'");
  if (markerIdx < 0) {
    const mLoose = /["']data-testid["']\s*:\s*["']context-usage-indicator["']/.exec(rawSrc);
    if (mLoose) markerIdx = mLoose.index;
  }
  if (markerIdx < 0) {
    return { changed: false, code: rawSrc, reason: "indicator_marker_missing" };
  }

  const winStart = Math.max(0, markerIdx - 960);
  const winSlice = rawSrc.slice(winStart, markerIdx + 64);
  const fnRe = /function\s+([A-Za-z0-9_$]+)\(\{conversationId:([A-Za-z0-9_$]+)\}\)\{([\s\S]{0,600}?)if\(!([A-Za-z0-9_$]+)\)return null;/;
  const fm = fnRe.exec(winSlice);
  if (!fm) {
    return { changed: false, code: rawSrc, reason: "component_signature_mismatch" };
  }
  const fnName = fm[1];
  const idVar = fm[2];
  const bodyBeforeNull = fm[3];
  const sumVar = fm[4];
  if (sumVar !== idVar) {
    const afterNullSlice = winSlice.slice(fm.index + fm[0].length);
    const sumEsc = sumVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`\\b${sumEsc}\\.usedFraction\\b`).test(afterNullSlice)) {
      return { changed: false, code: rawSrc, reason: "component_signature_mismatch" };
    }
  }

  const fallbackBlock =
    `function ${fnName}({conversationId:${idVar},rudexModel:_rxM}){${bodyBeforeNull}` +
    // Reasoning effort ("(xhigh)", "Средний", ...) never changes the context window: strip it from cache keys.
    `var _rxNk=function(s){return String(s||"").toLowerCase().replace(/\\s*\\([^)]*?(?:high|medium|low|minimal|auto|сверх|высок|средн|низк|авто)[^)]*\\)/g,"").replace(/\\s+(?:сверхвысокий|высокий|средний|низкий|авто|xhigh|extra\\s*high|high|medium|low|minimal|thinking|fast)(?=$|\\s|\\))/g,"").replace(/\\s+/g," ").trim();};` +
    `var _rxBaseK=_rxNk(_rxM&&(_rxM.label||_rxM.modelId));` +
    // In Split View multiple model-selector-triggers exist: avoid global cross-pane DOM contamination when _rxM already identifies the model.
    `var _rxEls=typeof document!=="undefined"&&typeof document.querySelectorAll==="function"?document.querySelectorAll('[data-testid="model-selector-trigger"]'):null;` +
    `var _rxEl=_rxEls?(_rxEls.length===1?_rxEls[0]:(!_rxBaseK&&_rxEls.length>0?_rxEls[0]:null)):(typeof document!=="undefined"&&typeof document.querySelector==="function"?document.querySelector('[data-testid="model-selector-trigger"]'):null);` +
    `var _rxDomL=_rxEl?_rxNk(_rxEl.textContent):"";` +
    `var _rxTagM=/\\b([12]m|\\d{2,4}k)\\b/i.exec(_rxDomL);` +
    `var _rxK=_rxBaseK?(_rxTagM&&!_rxBaseK.includes(_rxTagM[1])?_rxBaseK+"|"+_rxTagM[1]:_rxBaseK):_rxDomL;` +
    `var _rxC=globalThis.__rudexCtxMaxCache||(globalThis.__rudexCtxMaxCache=(()=>{try{var p=JSON.parse(localStorage.getItem("rudex.ctxMaxByModel")||"{}");return p&&typeof p==="object"&&!Array.isArray(p)?p:{}}catch(_e){return{}}})());` +
    `if(${sumVar}&&${sumVar}.maxTokens>0&&_rxK&&_rxC[_rxK]!==${sumVar}.maxTokens){var _rxKs=Object.keys(_rxC);if(_rxKs.length>=64){delete _rxC[_rxKs[0]];}_rxC[_rxK]=${sumVar}.maxTokens;try{localStorage.setItem("rudex.ctxMaxByModel",JSON.stringify(_rxC))}catch(_e){}}` +
    `if(!${sumVar}){var _rxT=(_rxK&&_rxC[_rxK]>0)?_rxC[_rxK]:(_rxBaseK&&_rxC[_rxBaseK]>0?_rxC[_rxBaseK]:0);` +
    `if(!_rxT){for(var _rxCk in _rxC){var _rxCn=_rxNk(_rxCk);if(_rxC[_rxCk]>0&&_rxCn&&(_rxCn===_rxK||_rxCn===_rxBaseK)){_rxT=_rxC[_rxCk];break;}}}` +
    `if(!_rxT){var _rxL=_rxDomL||_rxBaseK;var _rxMm=/\\b([12])m\\b/i.exec(_rxL),_rxKm=/\\b(\\d{2,4})k\\b/i.exec(_rxL);` +
    `_rxT=_rxMm?parseInt(_rxMm[1],10)*1e6:(_rxKm&&parseInt(_rxKm[1],10)>=32&&parseInt(_rxKm[1],10)<=4096?parseInt(_rxKm[1],10)*1e3:(/gemini[\\s-]*4(?![.\\d])/.test(_rxL)?512e3:/gemini/.test(_rxL)?(/1\\.5\\s*pro/.test(_rxL)?2e6:1e6):(/gpt-?4\\.1/.test(_rxL)?1e6:(/gpt-?5|codex/.test(_rxL)?4e5:(/grok/.test(_rxL)?256e3:(/claude|opus|sonnet|haiku|\\bo[134](?:\\b|-)/.test(_rxL)?2e5:(/gpt-?4|chatgpt|deepseek|qwen|llama|mistral/.test(_rxL)?128e3:1e6)))))));}` +
    `${sumVar}={usedTokens:0,maxTokens:_rxT,usedFraction:0,instructionTokens:0,conversationTokens:0,freeTokens:_rxT,compactedSinceLastCall:!1};}`;

  let out = rawSrc.slice(0, winStart + fm.index) + fallbackBlock + rawSrc.slice(winStart + fm.index + fm[0].length);

  const escFn = fnName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const callRe = new RegExp(
    `contextUsageIndicator:([A-Za-z0-9_$]+)&&([A-Za-z0-9_$]+)\\?([A-Za-z0-9_$]+)\\.(createElement|jsx|jsxs)\\(${escFn},\\{conversationId:\\2\\}\\):(void 0|null)`
  );
  let callHit = null;
  let searchPos = 0;
  while (true) {
    const idx = out.indexOf("contextUsageIndicator:", searchPos);
    if (idx < 0) break;
    const cwStart = Math.max(0, idx - 320);
    const cwSlice = out.slice(cwStart, idx + 220);
    const cm = callRe.exec(cwSlice);
    if (cm) {
      const modM = /currentModelConfig:([A-Za-z0-9_$]+)/.exec(cwSlice.slice(0, cm.index));
      const rep = `contextUsageIndicator:${cm[1]}?${cm[3]}.${cm[4]}(${fnName},{conversationId:${cm[2]}${modM ? `,rudexModel:${modM[1]}` : ""}}):${cm[5]}`;
      out = out.slice(0, cwStart + cm.index) + rep + out.slice(cwStart + cm.index + cm[0].length);
      callHit = true;
      break;
    }
    searchPos = idx + 22;
  }
  if (!callHit) {
    return { changed: false, code: rawSrc, reason: "caller_signature_mismatch" };
  }
  return { changed: true, code: out, reason: "patched", fnName };
}

/**
 * Early document_start preload hook that pairs with i18n-main's loopback `/main.js`
 * `webRequest.onBeforeRequest` interceptor. Fetches `/main.js?rudex_raw=1` same-origin,
 * applies `patchAntigravityMainBundle`, and executes in the Main World via `webFrame.executeJavaScript`.
 * Always fails open to appending stock `<script src="/main.js?rudex_raw=1">` on any error.
 */
function bootMainWorldNativeContextPatch(options) {
  const opts = options && typeof options === "object" ? options : {};
  const win = opts.window || (typeof window !== "undefined" ? window : null);
  const doc = opts.document || (typeof document !== "undefined" ? document : null);
  const webFrame = opts.webFrame || null;
  const ipc = opts.ipcRenderer || null;
  const fetchFn = typeof opts.fetch === "function"
    ? opts.fetch
    : (typeof fetch === "function" ? fetch : (win && typeof win.fetch === "function" ? win.fetch.bind(win) : null));
  if (!win || !doc || !webFrame || typeof webFrame.executeJavaScript !== "function" || !ipc || typeof ipc.sendSync !== "function" || !fetchFn) {
    return false;
  }
  try {
    if (win.top && win !== win.top) return false;
  } catch (_e) {
    return false;
  }
  let locOrigin = "";
  try {
    const loc = win.location;
    if (!loc || (loc.protocol !== "https:" && loc.protocol !== "http:")) return false;
    if (loc.hostname !== "127.0.0.1" && loc.hostname !== "localhost") return false;
    locOrigin = String(loc.origin || `${loc.protocol}//${loc.host}`);
  } catch (_e) {
    return false;
  }

  let armed = false;
  try {
    armed = Boolean(ipc.sendSync("agy-studio:register-hub-bundle-hook", { origin: locOrigin }));
  } catch (_e) {
    return false;
  }
  if (!armed) return false;

  let started = false;
  let fallbackInjected = false;
  let execDone = false;
  let watchdogTimer = null;

  const hasMountedRoot = () => {
    try {
      const r = typeof doc.getElementById === "function" ? doc.getElementById("root") : null;
      return Boolean(r && r.childNodes && r.childNodes.length > 0);
    } catch (_e) {
      return false;
    }
  };

  const clearWatchdog = () => {
    if (watchdogTimer && typeof win.clearTimeout === "function") {
      try { win.clearTimeout(watchdogTimer); } catch (_e) {}
    }
    watchdogTimer = null;
  };

  const injectStockFallback = (rawUrlStr) => {
    if (fallbackInjected || execDone || hasMountedRoot()) return;
    fallbackInjected = true;
    clearWatchdog();
    const doAppend = () => {
      try {
        if (hasMountedRoot()) return;
        const sc = doc.createElement("script");
        try {
          if (typeof doc.querySelectorAll === "function") {
            const origScripts = doc.querySelectorAll("script[src]");
            for (let si = 0; origScripts && si < origScripts.length; si += 1) {
              const os = origScripts[si];
              const sr = typeof os.getAttribute === "function" ? String(os.getAttribute("src") || "") : String(os.src || "");
              if (sr.includes("main.js") && !sr.includes("rudex_raw")) {
                const tp = typeof os.getAttribute === "function" ? os.getAttribute("type") : os.type;
                if (tp) sc.type = tp;
                const nc = os.nonce || (typeof os.getAttribute === "function" ? os.getAttribute("nonce") : "");
                if (nc && typeof sc.setAttribute === "function") sc.setAttribute("nonce", nc);
                const co = typeof os.getAttribute === "function" ? os.getAttribute("crossorigin") : null;
                if (co !== null && co !== undefined && typeof sc.setAttribute === "function") sc.setAttribute("crossorigin", co);
                break;
              }
            }
          }
        } catch (_ae) {}
        sc.src = rawUrlStr;
        const parent = doc.body || doc.head || doc.documentElement;
        if (parent && typeof parent.appendChild === "function") parent.appendChild(sc);
      } catch (_e) {}
    };
    if (doc.readyState === "loading" && typeof doc.addEventListener === "function") {
      doc.addEventListener("DOMContentLoaded", doAppend, { once: true });
    } else {
      doAppend();
    }
  };

  const waitForDomRoot = () => {
    try {
      if (doc.readyState !== "loading" || (typeof doc.getElementById === "function" && doc.getElementById("root"))) {
        return Promise.resolve();
      }
    } catch (_e) {}
    return new Promise((resolve) => {
      if (typeof doc.addEventListener === "function") {
        doc.addEventListener("DOMContentLoaded", () => resolve(), { once: true });
      } else {
        resolve();
      }
    });
  };

  const runForCancelledUrl = (cancelledUrl) => {
    if (started || !cancelledUrl) return;
    let rawUrlStr = "";
    try {
      const expectedOrigin = new URL(locOrigin).origin;
      if (!expectedOrigin || expectedOrigin === "null") return;
      const u = new URL(cancelledUrl, expectedOrigin);
      if (u.origin !== expectedOrigin || (u.protocol !== "http:" && u.protocol !== "https:")) return;
      u.searchParams.set("rudex_raw", "1");
      rawUrlStr = u.toString();
    } catch (_e) {
      return;
    }
    started = true;

    if (typeof win.setTimeout === "function") {
      watchdogTimer = win.setTimeout(() => {
        if (!execDone && !hasMountedRoot()) injectStockFallback(rawUrlStr);
      }, 8000);
    }

    const loadPatchedPromise = Promise.resolve()
      .then(() => fetchFn(rawUrlStr, { credentials: "same-origin" }))
      .then((res) => {
        if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 0}`);
        return res.text();
      })
      .then((rawCode) => patchAntigravityMainBundle(rawCode));

    loadPatchedPromise
      .then(async (patched) => {
        await waitForDomRoot();
        if (fallbackInjected || hasMountedRoot()) {
          if (patched && typeof patched === "object") patched.code = "";
          clearWatchdog();
          return;
        }
        if (!patched || !patched.changed || !patched.code) {
          if (patched && typeof patched === "object") patched.code = "";
          injectStockFallback(rawUrlStr);
          return;
        }
        let runCode = `${patched.code}\n;void 0;`;
        patched.code = "";
        await webFrame.executeJavaScript(runCode, false);
        runCode = "";
        execDone = true;
        clearWatchdog();
      })
      .catch((err) => {
        try { console.warn("[Rudex] Native context bundle patch fallback:", err && err.message ? err.message : err); } catch (_e) {}
        injectStockFallback(rawUrlStr);
      });
  };

  const tryConsume = () => {
    if (started) return true;
    let cancelledUrl = "";
    try {
      cancelledUrl = String(ipc.sendSync("agy-studio:consume-cancelled-main-js") || "");
    } catch (_e) {
      cancelledUrl = "";
    }
    if (cancelledUrl) {
      runForCancelledUrl(cancelledUrl);
      return true;
    }
    return false;
  };

  let onScriptError = null;
  const cleanupErrorListener = () => {
    if (onScriptError && typeof win.removeEventListener === "function") {
      try { win.removeEventListener("error", onScriptError, true); } catch (_e) {}
    }
    onScriptError = null;
  };

  if (tryConsume()) return true;

  if (typeof win.addEventListener === "function") {
    onScriptError = (ev) => {
      if (started) {
        cleanupErrorListener();
        return;
      }
      const tgt = ev && ev.target;
      if (!tgt || String(tgt.tagName || "").toUpperCase() !== "SCRIPT") return;
      const scriptType = String((typeof tgt.getAttribute === "function" ? tgt.getAttribute("type") : tgt.type) || "").trim().toLowerCase();
      if (scriptType === "module") return;
      const srcAttr = typeof tgt.getAttribute === "function" ? String(tgt.getAttribute("src") || "") : String(tgt.src || "");
      if (!srcAttr.includes("main.js") || srcAttr.includes("rudex_raw")) return;
      if (tryConsume()) {
        cleanupErrorListener();
      }
    };
    try { win.addEventListener("error", onScriptError, true); } catch (_e) {}
  }

  if (doc.readyState === "loading" && typeof doc.addEventListener === "function") {
    try {
      doc.addEventListener("DOMContentLoaded", () => {
        tryConsume();
        if (started || hasMountedRoot()) cleanupErrorListener();
      }, { once: true });
    } catch (_e) {}
  }
  if (typeof win.setTimeout === "function") {
    try { win.setTimeout(cleanupErrorListener, 12000); } catch (_e) {}
  }
  return true;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    DEFAULT_OPTIMIZATION_SETTINGS,
    VALID_VOICE_LANG_PRESETS,
    VALID_VOICE_INPUT_MODES,
    VALID_ANIM_MODES,
    normalizeBcp47Tag,
    parseVoiceLangList,
    sanitizeOptimizationSettings,
    resolveVoiceLanguageCodes,
    cleanDictationText,
    buildUpgradedAudioWorkletSource,
    patchStreamAudioStartPayload,
    guardInterimTranscript,
    reconcileVerbatimFinalTranscript,
    dedupeDictationTranscription,
    patchWsStreamAudioFrame,
    patchGrpcWebStreamAudioBody,
    cleanIncomingWsTranscriptionFrame,
    patchMendelVoiceExperimentsPayload,
    buildAnimationPolishCss,
    extractAccountIdentityFromRpcPayload,
    extractQuotaFromRpcPayload,
    buildMainWorldVoicePatchScript,
    buildVoiceMainWorldPayload,
    bootMainWorldVoiceEarly,
    patchAntigravityMainBundle,
    bootMainWorldNativeContextPatch,
    findNativeDictationButton,
    createRudexOptimizer,
  };
}
