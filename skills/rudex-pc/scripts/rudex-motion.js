#!/usr/bin/env node
/**
 * Rudex Media & Project Bridge — Optional Cross-Platform CLI Utilities:
 *   1. analyze-audio : Zero-dep BPM, beat/drop timestamp & per-frame RMS extractor (ffmpeg / WAV)
 *   2. export-capcut : CapCut Desktop v193 draft exporter (draft_content.json + beats + safe root_meta_info.json backup)
 *   3. export-ae     : Adobe After Effects ExtendScript (.jsx with UTF-8 BOM, markers, parenting & KeyframeEase)
 *
 * Intentionally contains NO rigid 2D renderer or primitive flood cutout — agents should write
 * real custom animation / mesh-deformation / shader code freely and use this tool only for
 * audio beat analysis or exporting editable CapCut / After Effects projects.
 *
 * Zero external npm dependencies (uses Node.js built-ins + system ffmpeg/ffprobe when available).
 */

"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const cp = require("child_process");
const crypto = require("crypto");

// ============================================================================
// 1. SHARED HELPERS (COLOR, BINARY CHECK, LIGHTWEIGHT MEDIA DIMENSION PROBE)
// ============================================================================

const _binCache = new Map();

function writeFileAtomic(filePath, content) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
  let renamed = false;
  try {
    fs.writeFileSync(tmpPath, content, { encoding: "utf8", flag: "wx" });
    const spinBuf = typeof SharedArrayBuffer === "function" ? new Int32Array(new SharedArrayBuffer(4)) : null;
    let lastErr = null;
    for (let attempt = 0; attempt < 4 && !renamed; attempt += 1) {
      try {
        fs.renameSync(tmpPath, filePath);
        renamed = true;
      } catch (renErr) {
        lastErr = renErr;
        const code = renErr && renErr.code ? String(renErr.code) : "";
        if (code !== "EPERM" && code !== "EACCES" && code !== "EBUSY") break;
        if (attempt < 3 && spinBuf) {
          try { Atomics.wait(spinBuf, 0, 0, Math.min(24, 8 * (attempt + 1))); } catch (_wErr) {}
        }
      }
    }
    if (!renamed) throw lastErr || new Error(`Failed atomic write to ${filePath}`);
  } finally {
    if (!renamed) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_uErr) {}
    }
  }
}

function isExecutableFileSafe(filePath) {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile()) return false;
    if (process.platform !== "win32") {
      fs.accessSync(filePath, (fs.constants && fs.constants.X_OK) || 1);
    }
    return true;
  } catch (_e) {
    return false;
  }
}

function resolveBinary(cmd) {
  // Honour an explicitly empty path, while retaining GUI fallbacks if PATH is absent.
  if (process.env.PATH === "" && !process.env.Path) return "";
  const pathEnv = process.env.PATH || process.env.Path || "";
  const cacheKey = `${pathEnv}|${cmd}`;
  if (_binCache.has(cacheKey)) return _binCache.get(cacheKey);
  let resolved = "";
  try {
    const checker = process.platform === "win32" ? "where" : "which";
    const r = cp.spawnSync(checker, [cmd], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 3000, windowsHide: true });
    if (r.status === 0 && r.stdout) {
      const first = String(r.stdout).split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (first) resolved = first;
    }
  } catch (_e) {}
  if (!resolved) {
    const isWin = process.platform === "win32";
    const exeName = isWin && !/\.(?:exe|cmd|bat)$/i.test(cmd) ? `${cmd}.exe` : cmd;
    const extraDirs = isWin
      ? [
          path.join(os.homedir(), "scoop", "shims"),
          path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Microsoft", "WinGet", "Links"),
          "C:\\ProgramData\\chocolatey\\bin",
          "C:\\ffmpeg\\bin",
        ]
      : (process.platform === "darwin"
        ? ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin", path.join(os.homedir(), ".local", "bin")]
        : ["/usr/local/bin", "/usr/bin", "/home/linuxbrew/.linuxbrew/bin", path.join(os.homedir(), ".local", "bin")]);
    const dirs = pathEnv.split(path.delimiter).map((d) => d.trim().replace(/^"(.*)"$/, "$1")).filter(Boolean).concat(extraDirs);
    for (let i = 0; i < dirs.length; i += 1) {
      const cand = path.join(dirs[i], exeName);
      if (isExecutableFileSafe(cand)) {
        resolved = cand;
        break;
      }
    }
  }
  _binCache.set(cacheKey, resolved);
  return resolved;
}

function finiteOr(v, fallback) {
  if (v === undefined || v === null || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function isFiniteNumericInput(v) {
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string" && v.trim() !== "") return Number.isFinite(Number(v));
  return false;
}

function sanitizeFileSlug(raw, fallback) {
  let cleaned = String(raw || "")
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "_")
    .replace(/\s+/g, " ")
    .replace(/[. ]+$/g, "")
    .replace(/^[. ]+/g, "")
    .trim();
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }
  return cleaned || fallback;
}

// Parses CSS hex colors: #RGB, #RRGGBB, or #RRGGBBAA (note: desktop_paint uses #AARRGGBB).
function parseHexColor(str, fallback = [255, 255, 255, 255]) {
  const s = String(str || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(s)) {
    const n = parseInt(s, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  }
  if (/^[0-9a-fA-F]{8}$/.test(s)) {
    const n = parseInt(s, 16);
    return [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    const r = parseInt(s[0] + s[0], 16);
    const g = parseInt(s[1] + s[1], 16);
    const b = parseInt(s[2] + s[2], 16);
    return [r, g, b, 255];
  }
  return fallback;
}

function probeMediaDimensions(filePath, fallbackW = 1080, fallbackH = 1080) {
  if (!filePath || !fs.existsSync(filePath)) return { width: fallbackW, height: fallbackH };
  let fd = -1;
  try {
    fd = fs.openSync(filePath, "r");
    const head = Buffer.alloc(65536);
    const n = fs.readSync(fd, head, 0, head.length, 0);
    // PNG IHDR header (24 bytes)
    if (n >= 24 && head[0] === 137 && head[1] === 80 && head[2] === 78 && head[3] === 71) {
      const w = head.readUInt32BE(16);
      const h = head.readUInt32BE(20);
      if (w > 0 && h > 0) return { width: w, height: h };
    }
    // JPEG SOF0/SOF1/SOF2 marker scan
    if (n >= 4 && head[0] === 0xff && head[1] === 0xd8) {
      let off = 2;
      while (off + 4 < n) {
        while (off < n && head[off] === 0xff) off += 1;
        if (off >= n) break;
        const marker = head[off];
        off += 1;
        if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue; // standalone marker
        if (off + 1 >= n) break;
        const segLen = head.readUInt16BE(off);
        if (segLen < 2) break;
        if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && off + 6 < n) {
          const h = head.readUInt16BE(off + 3);
          const w = head.readUInt16BE(off + 5);
          if (w > 0 && h > 0) return { width: w, height: h };
          break;
        }
        off += segLen;
      }
    }
  } catch (_e) {
  } finally {
    if (fd >= 0) {
      try { fs.closeSync(fd); } catch (_e2) {}
    }
  }

  const ffprobeBin = resolveBinary("ffprobe");
  if (ffprobeBin) {
    try {
      const resolvedProbePath = path.resolve(String(filePath));
      const r = cp.spawnSync(
        ffprobeBin,
        ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=s=x:p=0", resolvedProbePath],
        { encoding: "utf8", timeout: 5000, windowsHide: true }
      );
      if (r.status === 0 && r.stdout) {
        const m = /(\d+)x(\d+)/.exec(r.stdout.trim());
        if (m) return { width: Number(m[1]), height: Number(m[2]) };
      }
    } catch (_e) {}
  }
  return { width: fallbackW, height: fallbackH };
}

// ============================================================================
// 2. AUDIO BEAT, DROP, BPM & PER-FRAME RMS ANALYZER
// ============================================================================

function decodeWavPcm16Mono(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Not a standard RIFF WAVE file");
  }
  let off = 12;
  let audioFormat = 0;
  let hasFmt = false;
  let channels = 1;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataSlice = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const sz = buf.readUInt32LE(off + 4);
    if (id === "fmt " && sz >= 16) {
      if (off + 24 > buf.length) {
        throw new Error("Truncated WAV fmt chunk");
      }
      audioFormat = buf.readUInt16LE(off + 8);
      channels = buf.readUInt16LE(off + 10);
      sampleRate = buf.readUInt32LE(off + 12);
      bitsPerSample = buf.readUInt16LE(off + 22);
      hasFmt = true;
    } else if (id === "data") {
      dataSlice = buf.subarray(off + 8, Math.min(buf.length, off + 8 + sz));
      break;
    }
    const step = 8 + sz + (sz % 2);
    if (step <= 0) break;
    off += step;
  }
  if (!hasFmt || audioFormat !== 1 || !dataSlice || bitsPerSample !== 16 || channels < 1 || sampleRate < 1) {
    throw new Error("Unsupported WAV PCM format (expected 16-bit PCM RIFF WAVE)");
  }
  const frames = Math.floor(dataSlice.length / (2 * channels));
  const samples = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    let acc = 0;
    for (let c = 0; c < channels; c += 1) {
      acc += dataSlice.readInt16LE((i * channels + c) * 2) / 32768;
    }
    samples[i] = acc / channels;
  }
  return { sampleRate, samples };
}

function loadAudioMonoFloat(audioPath, targetSr = 44100, useFfmpeg = true) {
  if (!audioPath || !fs.existsSync(audioPath)) {
    throw new Error(`Audio file not found: ${audioPath}`);
  }
  const resolvedAudioPath = path.resolve(String(audioPath));
  const ffmpegBin = useFfmpeg ? resolveBinary("ffmpeg") : "";
  const ffmpegAvailable = Boolean(ffmpegBin);
  let lastFfmpegErr = "";
  if (ffmpegAvailable) {
    // Handle non-standard TikTok/Telegram AAC channel layouts (e.g. LFE+LFE2) cleanly via pan filter
    for (const afExpr of [`pan=1c|c0=0.5*c0+0.5*c1,aresample=${targetSr}`, `pan=1c|c0=c0,aresample=${targetSr}`]) {
      const r = cp.spawnSync(
        ffmpegBin,
        ["-v", "error", "-i", resolvedAudioPath, "-vn", "-af", afExpr, "-f", "s16le", "pipe:1"],
        { maxBuffer: 120 * 1024 * 1024, timeout: 30000, windowsHide: true }
      );
      if (r.status === 0 && r.stdout && r.stdout.length >= 4) {
        const count = Math.floor(r.stdout.length / 2);
        const samples = new Float32Array(count);
        for (let i = 0; i < count; i += 1) {
          samples[i] = r.stdout.readInt16LE(i * 2) / 32768;
        }
        return { sampleRate: targetSr, samples };
      }
      if (r.stderr && r.stderr.length > 0) {
        lastFfmpegErr = r.stderr.toString("utf8").trim();
      }
    }
  }
  const MAX_WAV_BYTES = 200 * 1024 * 1024;
  let isWav = false;
  let wavSize = 0;
  let rawBuf = null;
  let fd = -1;
  try {
    fd = fs.openSync(audioPath, "r");
    const st = fs.fstatSync(fd);
    if (!st.isFile()) {
      throw new Error(`Audio path is not a regular file: ${audioPath}`);
    }
    wavSize = st.size;
    const hdr = Buffer.alloc(12);
    const n = fs.readSync(fd, hdr, 0, 12, 0);
    isWav = n >= 12 && hdr.toString("ascii", 0, 4) === "RIFF" && hdr.toString("ascii", 8, 12) === "WAVE";
    if (isWav) {
      if (wavSize > MAX_WAV_BYTES) {
        throw new Error(`WAV file exceeds maximum allowed size of ${MAX_WAV_BYTES} bytes (${wavSize} bytes): ${audioPath}`);
      }
      const chunks = [hdr.subarray(0, n)];
      let totalRead = n;
      const buf = Buffer.allocUnsafe(65536);
      while (true) {
        const r = fs.readSync(fd, buf, 0, buf.length, totalRead);
        if (r <= 0) break;
        totalRead += r;
        if (totalRead > MAX_WAV_BYTES) {
          throw new Error(`WAV file exceeds maximum allowed size of ${MAX_WAV_BYTES} bytes: ${audioPath}`);
        }
        chunks.push(Buffer.from(buf.subarray(0, r)));
      }
      rawBuf = Buffer.concat(chunks, totalRead);
    }
  } finally {
    if (fd >= 0) {
      try { fs.closeSync(fd); } catch (_e) {}
    }
  }
  if (!isWav) {
    if (!ffmpegAvailable) {
      throw new Error(`ffmpeg not found in PATH: install ffmpeg to analyze non-WAV media (or provide a 16-bit PCM .wav file): ${audioPath}`);
    }
    throw new Error(`ffmpeg could not decode audio stream from ${audioPath}${lastFfmpegErr ? `: ${lastFfmpegErr}` : ""}`);
  }
  return decodeWavPcm16Mono(rawBuf);
}

function analyzeAudioFile(audioPath, opts = {}) {
  const fps = Math.max(12, Math.min(120, Number(opts.fps) || 60));
  const sensitivity = Math.max(0.6, Math.min(2.5, Number(opts.sensitivity) || 1.32));
  const minIntervalSec = Math.max(0.12, (Number(opts.min_interval_ms) || 210) / 1000);
  const { sampleRate, samples } = loadAudioMonoFloat(audioPath, 44100, opts.useFfmpeg !== false);
  const duration = samples.length / sampleRate;

  // 2-stage low-pass filter (~155 Hz) to isolate kick / sub-bass transients
  const rc = 1 / (2 * Math.PI * 155);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);
  let lp1 = 0;
  let lp2 = 0;
  const hop = 512; // ~11.6ms
  const numHops = Math.max(1, Math.floor(samples.length / hop));
  const bassEnv = new Float32Array(numHops);
  const fullEnv = new Float32Array(numHops);

  for (let h = 0; h < numHops; h += 1) {
    let bSum = 0;
    let fSum = 0;
    const base = h * hop;
    for (let i = 0; i < hop; i += 1) {
      const x = samples[base + i] || 0;
      lp1 += alpha * (x - lp1);
      lp2 += alpha * (lp1 - lp2);
      bSum += lp2 * lp2;
      fSum += x * x;
    }
    bassEnv[h] = Math.sqrt(bSum / hop);
    fullEnv[h] = Math.sqrt(fSum / hop);
  }

  // Positive first-order energy flux (bass weighted 72% + full transient 28%)
  const flux = new Float32Array(numHops);
  let maxFlux = 1e-6;
  for (let h = 1; h < numHops; h += 1) {
    const db = Math.max(0, bassEnv[h] - bassEnv[h - 1]);
    const df = Math.max(0, fullEnv[h] - fullEnv[h - 1]);
    const v = db * 0.72 + df * 0.28;
    flux[h] = v;
    if (v > maxFlux) maxFlux = v;
  }

  // Adaptive local threshold window (~0.45s each side)
  const winRadius = Math.max(4, Math.round((0.45 * sampleRate) / hop));
  const beats = [];
  let lastBeatSec = -999;
  for (let h = 2; h < numHops - 2; h += 1) {
    const cur = flux[h];
    if (cur <= maxFlux * 0.06) continue;
    if (cur < flux[h - 1] || cur < flux[h + 1] || cur < flux[h - 2] || cur < flux[h + 2]) continue;
    let localSum = 0;
    let localCnt = 0;
    for (let k = Math.max(0, h - winRadius); k <= Math.min(numHops - 1, h + winRadius); k += 1) {
      localSum += flux[k];
      localCnt += 1;
    }
    const localMean = localSum / Math.max(1, localCnt);
    const thresh = localMean * (2.15 / sensitivity) + maxFlux * 0.035;
    if (cur >= thresh) {
      const tSec = (h * hop) / sampleRate;
      if (tSec - lastBeatSec >= minIntervalSec) {
        const strength = Math.min(1, cur / (maxFlux * 0.85));
        beats.push({
          time: Number(tSec.toFixed(4)),
          strength: Number(strength.toFixed(3)),
          kind: strength >= 0.72 ? "drop" : (strength >= 0.42 ? "kick" : "beat"),
        });
        lastBeatSec = tSec;
      }
    }
  }

  // Estimate BPM via autocorrelation of flux in 78..182 BPM (0 on silence)
  const minLag = Math.max(1, Math.round(((60 / 182) * sampleRate) / hop));
  const maxLag = Math.max(minLag + 1, Math.round(((60 / 78) * sampleRate) / hop));
  let bestLag = Math.round(((60 / 120) * sampleRate) / hop);
  let bestCorr = 0;
  for (let lag = minLag; lag <= maxLag && lag < numHops; lag += 1) {
    let sum = 0;
    for (let i = 0; i + lag < numHops; i += 1) {
      sum += flux[i] * flux[i + lag];
    }
    const bpmCand = (60 * sampleRate) / (lag * hop);
    const prior = (bpmCand >= 95 && bpmCand <= 160) ? 1.08 : 1.0;
    if (sum * prior > bestCorr) {
      bestCorr = sum * prior;
      bestLag = lag;
    }
  }
  const bpm = bestCorr > 0 && maxFlux > 1e-6
    ? Number(((60 * sampleRate) / (bestLag * hop)).toFixed(1))
    : 0;

  // Per-video-frame RMS envelope (for lip-sync & audio-reactive animation)
  const totalFrames = Math.max(1, Math.ceil(duration * fps));
  const spf = sampleRate / fps;
  const rawFrameRms = new Float32Array(totalFrames);
  let maxRms = 1e-6;
  for (let f = 0; f < totalFrames; f += 1) {
    const s0 = Math.floor(f * spf);
    const s1 = Math.min(samples.length, Math.ceil((f + 1) * spf));
    let sumSq = 0;
    for (let i = s0; i < s1; i += 1) sumSq += samples[i] * samples[i];
    const r = s1 > s0 ? Math.sqrt(sumSq / (s1 - s0)) : 0;
    rawFrameRms[f] = r;
    if (r > maxRms) maxRms = r;
  }
  const frameRms = Array.from(rawFrameRms, (v) => Number(Math.min(1, v / (maxRms * 0.92)).toFixed(3)));

  return {
    ok: true,
    audio_path: audioPath,
    duration: Number(duration.toFixed(3)),
    sample_rate: sampleRate,
    bpm,
    beat_count: beats.length,
    beats,
    fps,
    frame_rms: frameRms,
  };
}

function normalizeProjectSpec(rawSpec) {
  const spec = typeof rawSpec === "string"
    ? JSON.parse(fs.readFileSync(rawSpec, "utf8").replace(/^\uFEFF/, ""))
    : Object.assign({}, rawSpec);
  const width = Math.max(64, Math.min(3840, Math.round(Number(spec.width) || 1080)) & ~1);
  const height = Math.max(64, Math.min(3840, Math.round(Number(spec.height) || 1080)) & ~1);
  const fps = Math.max(12, Math.min(120, Math.round(Number(spec.fps) || 60)));

  let audioAnalysis = null;
  if (spec.audio_path && fs.existsSync(spec.audio_path) && spec.auto_beats !== false && !Array.isArray(spec.beats)) {
    try {
      audioAnalysis = analyzeAudioFile(spec.audio_path, { fps, sensitivity: spec.beat_sensitivity });
    } catch (_e) {}
  }

  const audioStart = Math.max(0, finiteOr(spec.audio_start, 0));
  const rawBpm = finiteOr(spec.bpm, 0) || (audioAnalysis && audioAnalysis.bpm > 0 ? audioAnalysis.bpm : 0) || 128;
  const bpm = Math.max(20, Math.min(400, Number.isFinite(rawBpm) ? rawBpm : 128));
  const specDur = finiteOr(spec.duration, 0);
  const duration = Math.max(0.5, specDur > 0 ? specDur : (audioAnalysis ? Math.max(0.5, audioAnalysis.duration - audioStart) : 8.0));

  let beats;
  if (Array.isArray(spec.beats)) {
    beats = spec.beats.map((b) => {
      if (typeof b === "number") {
        return { time: Number.isFinite(b) ? b : 0, strength: 0.85, kind: "beat" };
      }
      const obj = b && typeof b === "object" ? Object.assign({}, b) : {};
      const tVal = Number(obj.time);
      obj.time = Number.isFinite(tVal) ? tVal : 0;
      return obj;
    });
  } else if (audioAnalysis) {
    beats = audioAnalysis.beats
      .map((b) => ({ time: Number((b.time - audioStart).toFixed(4)), strength: b.strength, kind: b.kind }))
      .filter((b) => b.time >= -0.02 && b.time <= duration + 0.05)
      .map((b) => (b.time < 0 ? Object.assign({}, b, { time: 0 }) : b));
  } else {
    beats = [];
  }

  if (beats.length === 0 && spec.generate_bpm_beats !== false && bpm > 0) {
    const step = 60 / bpm;
    const rawOff = Number(spec.beat_offset);
    const offset = Number.isFinite(rawOff) ? Math.max(0, rawOff) : 0;
    const maxBeats = 20000;
    for (let t = offset; t < duration && beats.length < maxBeats; t += step) {
      beats.push({ time: Number(t.toFixed(4)), strength: 0.85, kind: "beat" });
    }
  }
  beats.sort((a, b) => a.time - b.time);

  return {
    name: String(spec.name || "Rudex Project"),
    width,
    height,
    fps,
    duration,
    bpm,
    beats,
    audio_path: spec.audio_path || "",
    audio_start: audioStart,
    audio_volume: Math.max(0, Math.min(4, finiteOr(spec.audio_volume, 1.0))),
    background: spec.background || { from: "#141225" },
    layers: Array.isArray(spec.layers) ? spec.layers : [],
    texts: Array.isArray(spec.texts) ? spec.texts : [],
    subtitles: Array.isArray(spec.subtitles) ? spec.subtitles : [],
  };
}

// ============================================================================
// 3. CAPCUT DESKTOP DRAFT EXPORTER (WINDOWS & MACOS, CAPCUT v193+ SCHEMA)
// ============================================================================

function resolveDefaultCapCutDraftsDir() {
  if (process.platform === "win32") {
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(localApp, "CapCut", "User Data", "Projects", "com.lveditor.draft");
  }
  if (process.platform === "darwin") {
    const stdDir = path.join(os.homedir(), "Movies", "CapCut", "User Data", "Projects", "com.lveditor.draft");
    const sandboxDir = path.join(os.homedir(), "Library", "Containers", "com.lemon.lvoverseas", "Data", "Movies", "CapCut", "User Data", "Projects", "com.lveditor.draft");
    if (!fs.existsSync(stdDir) && fs.existsSync(sandboxDir)) return sandboxDir;
    return stdDir;
  }
  return path.join(os.homedir(), "Documents", "CapCutDrafts");
}

function capcutUuid() {
  return crypto.randomUUID().toUpperCase();
}

function exportCapCutDraft(specOrPath, opts = {}) {
  const scene = normalizeProjectSpec(specOrPath);
  const baseDraftsDir = path.resolve(opts.drafts_dir || resolveDefaultCapCutDraftsDir());
  const requestedName = sanitizeFileSlug(opts.name || scene.name, `Rudex_Edit_${Date.now()}`);
  const allowMissingMedia = Boolean(opts.allow_missing_media || opts.allowMissingMedia);
  const overwriteExisting = Boolean(opts.overwrite);

  // Pre-validate all explicitly referenced media/audio paths BEFORE modifying any directory or root_meta_info.json
  const missingMedia = [];
  for (let i = 0; i < scene.layers.length; i += 1) {
    const l = scene.layers[i];
    if (!l || typeof l !== "object") continue;
    const rawSrc = l.path || l.video_path || l.image_path || (Array.isArray(l.frames) && l.frames[0] ? (typeof l.frames[0] === "string" ? l.frames[0] : l.frames[0].image_path) : "");
    if (rawSrc && !fs.existsSync(rawSrc)) {
      missingMedia.push(String(rawSrc));
    }
  }
  if (scene.audio_path && !fs.existsSync(scene.audio_path)) {
    missingMedia.push(String(scene.audio_path));
  }
  if (missingMedia.length > 0 && !allowMissingMedia) {
    const err = new Error(`Missing required media file(s): ${missingMedia.join(", ")}`);
    err.code = "MISSING_MEDIA_FILE";
    err.missingFiles = missingMedia;
    throw err;
  }

  let rawName = requestedName;
  let draftFolder = path.join(baseDraftsDir, rawName);
  let backupDir = null;
  const hasExistingDraft = (dir) =>
    fs.existsSync(path.join(dir, "draft_content.json")) || fs.existsSync(path.join(dir, "draft_meta_info.json"));

  if (hasExistingDraft(draftFolder)) {
    if (!overwriteExisting) {
      let rev = 2;
      while (rev < 1000 && fs.existsSync(path.join(baseDraftsDir, `${requestedName}_v${rev}`))) {
        rev += 1;
      }
      rawName = rev < 1000 ? `${requestedName}_v${rev}` : `${requestedName}_${Date.now()}`;
      draftFolder = path.join(baseDraftsDir, rawName);
    } else {
      backupDir = path.join(baseDraftsDir, `${requestedName}.rudex.bak-${Date.now()}`);
      fs.cpSync(draftFolder, backupDir, { recursive: true, force: true });
    }
  }

  fs.mkdirSync(path.join(draftFolder, "Resources"), { recursive: true });

  const durUs = Math.round(scene.duration * 1_000_000);
  const nowSec = Math.floor(Date.now() / 1000);
  const nowUs = Date.now() * 1000;
  const draftId = capcutUuid();

  const materials = {
    videos: [],
    audios: [],
    texts: [],
    canvases: [],
    beats: [],
    speeds: [],
    transitions: [],
    effects: [],
    video_effects: [],
    material_animations: [],
    audio_fades: [],
    sound_channel_mappings: [],
    vocal_separations: [],
  };
  const tracks = [];

  for (let i = 0; i < scene.layers.length; i += 1) {
    const l = scene.layers[i];
    if (!l || typeof l !== "object") continue;
    const srcPath = l.path || l.video_path || l.image_path || (Array.isArray(l.frames) && l.frames[0] ? (typeof l.frames[0] === "string" ? l.frames[0] : l.frames[0].image_path) : "");
    if (!srcPath || !fs.existsSync(srcPath)) continue;
    const absPath = path.resolve(srcPath).replace(/\\/g, "/");
    const dims = probeMediaDimensions(srcPath, scene.width, scene.height);

    const matId = capcutUuid();
    const speedId = capcutUuid();
    const canvasId = capcutUuid();
    const isVid = /\.(mp4|mov|m4v|webm|mkv|avi|wmv|flv)$/i.test(srcPath);
    const startSec = Math.max(0, finiteOr(l.start, 0));
    const endSec = finiteOr(l.end, scene.duration);
    const startUs = Math.round(startSec * 1_000_000);
    const endUs = Math.round(endSec * 1_000_000);
    const segDurUs = Math.max(100_000, endUs - startUs);
    const srcStartUs = Math.max(0, Math.round(finiteOr(l.source_start, 0) * 1_000_000));

    materials.videos.push({
      id: matId,
      type: isVid ? "video" : "photo",
      path: absPath,
      media_path: absPath,
      material_name: path.basename(srcPath),
      category_name: "local",
      duration: isVid ? (srcStartUs + segDurUs) : 10800000000,
      width: dims.width,
      height: dims.height,
      has_audio: Boolean(l.has_audio),
      crop_ratio: "free",
      crop_scale: 1.0,
      check_flag: 62978047,
      source_platform: 0,
      crop: { upper_left_x: 0, upper_left_y: 0, upper_right_x: 1, upper_right_y: 0, lower_left_x: 0, lower_left_y: 1, lower_right_x: 1, lower_right_y: 1 },
    });
    materials.speeds.push({ id: speedId, type: "speed", mode: 0, speed: 1.0, curve_speed: null });
    materials.canvases.push({ id: canvasId, type: "canvas_color", color: "", blur: 0.0, image: "" });

    const lx = finiteOr(l.x, scene.width * 0.5);
    const ly = finiteOr(l.y, scene.height * 0.5);
    const normX = (lx - scene.width * 0.5) / (scene.width * 0.5);
    const normY = -((ly - scene.height * 0.5) / (scene.height * 0.5));
    const sc = finiteOr(l.scale, 1.0);
    const alphaVal = Math.max(0, Math.min(1, finiteOr(l.opacity, 1.0)));
    const rotVal = finiteOr(l.rotation, 0.0);

    const commonKeyframes = [];
    if (l.keyframes && Array.isArray(l.keyframes.scale) && l.keyframes.scale.length > 0) {
      const validScaleKfs = l.keyframes.scale.filter((k) => k && typeof k === "object" && isFiniteNumericInput(k.time) && isFiniteNumericInput(k.value));
      if (validScaleKfs.length > 0) {
        const makeScaleKf = (propType) => ({
          id: capcutUuid(),
          property_type: propType,
          keyframe_list: validScaleKfs.map((k) => ({
            id: capcutUuid(),
            time_offset: Math.max(0, Math.round((Number(k.time) * 1_000_000) - startUs)),
            values: [Number(k.value)],
            curveType: "Line",
          })),
        });
        commonKeyframes.push(makeScaleKf("KFTypeScaleX"), makeScaleKf("KFTypeScaleY"));
      }
    }

    tracks.push({
      id: capcutUuid(),
      type: "video",
      attribute: 0,
      flag: 0,
      segments: [{
        id: capcutUuid(),
        material_id: matId,
        source_timerange: { start: isVid ? srcStartUs : 0, duration: segDurUs },
        target_timerange: { start: startUs, duration: segDurUs },
        render_timerange: { start: 0, duration: 0 },
        speed: 1.0,
        volume: 1.0,
        visible: true,
        clip: {
          alpha: alphaVal,
          flip: { horizontal: Boolean(l.flip_x), vertical: false },
          rotation: rotVal,
          scale: { x: sc, y: sc },
          transform: { x: Number(normX.toFixed(4)), y: Number(normY.toFixed(4)) },
        },
        common_keyframes: commonKeyframes,
        extra_material_refs: [speedId, canvasId],
      }],
    });
  }

  const buildTextTrackSegments = (list, defaultY, defaultSize) => {
    const built = [];
    for (const raw of list) {
      if (!raw || typeof raw !== "object") continue;
      const matId = capcutUuid();
      const tStart = Math.max(0, finiteOr(raw.start, 0));
      const tEnd = finiteOr(raw.end, scene.duration);
      const startUs = Math.round(tStart * 1_000_000);
      const durSegUs = Math.max(100_000, Math.round((tEnd - tStart) * 1_000_000));
      const endUs = startUs + durSegUs;
      const fontSizePx = Math.max(8, finiteOr(raw.font_size, defaultSize));
      const colorHex = String(raw.color || "#FFFFFF");
      const rgba = parseHexColor(colorHex);
      const rgb = rgba.slice(0, 3).map((v) => Number((v / 255).toFixed(3)));
      const textAlpha = Number((rgba[3] / 255).toFixed(3));
      const txtStr = String(raw.text || "");
      const contentObj = {
        text: txtStr,
        styles: [{
          fill: { content: { render_type: "solid", solid: { alpha: textAlpha, color: rgb } } },
          range: [0, txtStr.length],
          size: Math.max(8, Math.round(fontSizePx / 6)),
          bold: true,
          strokes: [{ content: { render_type: "solid", solid: { alpha: 1.0, color: [0, 0, 0] } }, width: 0.08 }],
        }],
      };
      materials.texts.push({
        id: matId,
        type: "text",
        content: JSON.stringify(contentObj),
        alignment: 1,
        font_size: Math.max(8, Math.round(fontSizePx / 6)),
        text_color: colorHex,
        text_alpha: textAlpha,
        has_shadow: true,
        check_flag: 47,
        global_alpha: textAlpha,
      });
      const yPx = raw.y !== undefined ? finiteOr(raw.y, defaultY) : defaultY;
      const xPx = raw.x !== undefined ? finiteOr(raw.x, scene.width * 0.5) : scene.width * 0.5;
      const normX = (xPx - scene.width * 0.5) / (scene.width * 0.5);
      const normY = -((yPx - scene.height * 0.5) / (scene.height * 0.5));
      built.push({
        startUs,
        endUs,
        segment: {
          id: capcutUuid(),
          material_id: matId,
          source_timerange: { start: 0, duration: durSegUs },
          target_timerange: { start: startUs, duration: durSegUs },
          speed: 1.0,
          volume: 1.0,
          visible: true,
          clip: {
            alpha: textAlpha,
            flip: { horizontal: false, vertical: false },
            rotation: 0,
            scale: { x: 1.0, y: 1.0 },
            transform: { x: Number(normX.toFixed(4)), y: Number(normY.toFixed(4)) },
          },
          common_keyframes: [],
          extra_material_refs: [],
        },
      });
    }
    built.sort((a, b) => a.startUs - b.startUs || a.endUs - b.endUs);
    const lanes = [];
    for (const item of built) {
      let placed = false;
      for (const lane of lanes) {
        if (item.startUs >= lane.endUs) {
          lane.segments.push(item.segment);
          lane.endUs = item.endUs;
          placed = true;
          break;
        }
      }
      if (!placed) lanes.push({ endUs: item.endUs, segments: [item.segment] });
    }
    return lanes;
  };

  for (const lane of buildTextTrackSegments(scene.texts, scene.height * 0.86, 52)) {
    tracks.push({ id: capcutUuid(), type: "text", attribute: 0, flag: 0, segments: lane.segments });
  }
  for (const lane of buildTextTrackSegments(scene.subtitles, scene.height * 0.86, 42)) {
    tracks.push({ id: capcutUuid(), type: "text", attribute: 0, flag: 0, segments: lane.segments });
  }

  let capcutBeatsExported = 0;
  if (scene.audio_path && fs.existsSync(scene.audio_path)) {
    const absAudio = path.resolve(scene.audio_path).replace(/\\/g, "/");
    const audMatId = capcutUuid();
    const beatMatId = capcutUuid();
    const speedId = capcutUuid();
    const audioStartUs = Math.round(scene.audio_start * 1_000_000);
    // CapCut user_beats live in source audio file coordinates (matching source_timerange.start)
    const userBeatsUs = scene.beats.map((b) => Math.max(0, Math.round((finiteOr(b && b.time, 0) + scene.audio_start) * 1_000_000)));
    capcutBeatsExported = userBeatsUs.length;
    materials.audios.push({
      id: audMatId,
      type: "extract_music",
      name: path.basename(scene.audio_path),
      path: absAudio,
      duration: audioStartUs + durUs,
      category_name: "local",
      check_flag: 1,
      source_platform: 0,
    });
    materials.beats.push({
      id: beatMatId,
      type: "beats",
      user_beats: userBeatsUs,
      ai_beats: { beat_speed_infos: [], beats_path: "", beats_url: "", melo_id: "" },
      enable_ai_beats: false,
      gear: 404,
      mode: 404,
    });
    materials.speeds.push({ id: speedId, type: "speed", mode: 0, speed: 1.0, curve_speed: null });
    tracks.push({
      id: capcutUuid(),
      type: "audio",
      attribute: 0,
      flag: 0,
      segments: [{
        id: capcutUuid(),
        material_id: audMatId,
        source_timerange: { start: audioStartUs, duration: durUs },
        target_timerange: { start: 0, duration: durUs },
        speed: 1.0,
        volume: scene.audio_volume,
        visible: true,
        common_keyframes: [],
        extra_material_refs: [speedId, beatMatId],
      }],
    });
  }

  const draftContent = {
    id: draftId,
    version: 360000,
    new_version: "193.0.0",
    name: rawName,
    duration: durUs,
    create_time: nowSec,
    update_time: nowSec,
    fps: scene.fps,
    is_drop_frame_timecode: false,
    color_space: 0,
    canvas_config: { width: scene.width, height: scene.height, ratio: "original", background: null },
    config: { maintrack_adsorb: true, video_mute: false },
    keyframes: { adjusts: [], audios: [], effects: [], filters: [], handwrites: [], stickers: [], texts: [], videos: [] },
    materials,
    tracks,
    platform: { os: process.platform === "darwin" ? "mac" : "windows", app_id: 359289 },
    last_modified_platform: { os: process.platform === "darwin" ? "mac" : "windows", app_id: 359289 },
  };

  const draftMeta = {
    draft_id: draftId,
    draft_name: rawName,
    draft_fold_path: draftFolder.replace(/\\/g, "/"),
    draft_root_path: baseDraftsDir.replace(/\\/g, "/"),
    draft_json_file: path.join(draftFolder, "draft_content.json").replace(/\\/g, "/"),
    draft_cover: "",
    draft_new_version: "193.0.0",
    tm_draft_create: nowUs,
    tm_draft_modified: nowUs,
    tm_draft_removed: 0,
    tm_duration: durUs,
  };

  const contentFile = path.join(draftFolder, "draft_content.json");
  const metaFile = path.join(draftFolder, "draft_meta_info.json");
  writeFileAtomic(contentFile, JSON.stringify(draftContent, null, 2));
  writeFileAtomic(metaFile, JSON.stringify(draftMeta, null, 2));

  const rootMetaPath = path.join(baseDraftsDir, "root_meta_info.json");
  let registeredInRoot = false;
  let rootWarning;
  if (fs.existsSync(rootMetaPath)) {
    try {
      const rawRoot = fs.readFileSync(rootMetaPath, "utf8");
      const parsedRoot = JSON.parse(rawRoot.replace(/^\uFEFF/, ""));
      if (parsedRoot && Array.isArray(parsedRoot.all_draft_store)) {
        const bakPath = `${rootMetaPath}.rudex.bak`;
        const origBakPath = `${rootMetaPath}.rudex.orig.bak`;
        if (!fs.existsSync(origBakPath)) writeFileAtomic(origBakPath, rawRoot);
        writeFileAtomic(bakPath, rawRoot);
        parsedRoot.all_draft_store = parsedRoot.all_draft_store.filter((d) => d && d.draft_name !== rawName && d.draft_id !== draftId);
        parsedRoot.all_draft_store.unshift(Object.assign({
          cloud_draft_cover: false,
          cloud_draft_sync: false,
          draft_is_invisible: false,
          draft_timeline_materials_size: 0,
          draft_type: "",
          streaming_edit_draft_ready: true,
        }, draftMeta));
        writeFileAtomic(rootMetaPath, JSON.stringify(parsedRoot));
        registeredInRoot = true;
      }
    } catch (err) {
      rootWarning = `Failed to update root_meta_info.json: ${err && err.message ? err.message : String(err)}`;
    }
  }

  return {
    ok: true,
    draft_id: draftId,
    draft_name: rawName,
    requested_name: requestedName,
    created_revision: rawName !== requestedName,
    backup_dir: backupDir,
    missing_media_skipped: missingMedia.length > 0 ? missingMedia : undefined,
    draft_dir: draftFolder,
    draft_content_path: contentFile,
    registered_in_capcut_home: registeredInRoot,
    warning: rootWarning,
    tracks_created: tracks.length,
    beats_exported: capcutBeatsExported,
  };
}

// ============================================================================
// 4. ADOBE AFTER EFFECTS (.JSX EXTENDSCRIPT) EXPORTER
// ============================================================================

function exportAfterEffectsJsx(specOrPath, opts = {}) {
  const scene = normalizeProjectSpec(specOrPath);
  const safeBase = sanitizeFileSlug(scene.name, "Rudex_Project").replace(/\s+/g, "_");
  const jsxPath = path.resolve(opts.output_path || path.join(os.tmpdir(), `${safeBase}.jsx`));
  const aepPath = opts.aep_path
    ? path.resolve(opts.aep_path)
    : (/\.jsx$/i.test(jsxPath) ? jsxPath.replace(/\.jsx$/i, ".aep") : `${jsxPath}.aep`);
  if (aepPath.toLowerCase() === jsxPath.toLowerCase()) {
    throw new Error(`Refused to overwrite ExtendScript file: aep_path matches jsx output_path (${jsxPath})`);
  }
  fs.mkdirSync(path.dirname(jsxPath), { recursive: true });
  fs.mkdirSync(path.dirname(aepPath), { recursive: true });

  const esc = (s) => JSON.stringify(String(s || "")).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const bgSpec = Array.isArray(scene.background) ? scene.background[0] : scene.background;
  const bgRgb = parseHexColor((bgSpec && (bgSpec.from || bgSpec.color)) || "#141225").slice(0, 3).map((v) => (v / 255).toFixed(3));
  const lines = [
    "// Generated by Rudex Media Bridge — Adobe After Effects ExtendScript",
    "(function () {",
    "  app.beginUndoGroup('Rudex Project Build');",
    "  try {",
    "    if (!app.project) app.newProject();",
    `    var comp = app.project.items.addComp(${esc(scene.name)}, ${scene.width}, ${scene.height}, 1.0, ${scene.duration.toFixed(3)}, ${scene.fps});`,
    "    comp.motionBlur = true;",
    "    comp.shutterAngle = 200;",
    "",
    "    // Background Solid",
    `    var bgCol = [${bgRgb.join(", ")}];`,
    "    var bgSolid = comp.layers.addSolid(bgCol, 'Background', comp.width, comp.height, 1.0, comp.duration);",
    "",
    "    // Beat Markers on Comp Timeline",
  ];

  const exportedBeatCount = Math.min(400, scene.beats.length);
  for (let bi = 0; bi < exportedBeatCount; bi += 1) {
    const b = scene.beats[bi];
    const safeBt = finiteOr(b && b.time, 0);
    lines.push(`    comp.markerProperty.setValueAtTime(${safeBt.toFixed(4)}, new MarkerValue(${esc(((b && b.kind) || "beat").toUpperCase() + " " + (bi + 1))}));`);
  }

  lines.push("", "    // Audio Track");
  if (scene.audio_path && fs.existsSync(scene.audio_path)) {
    const audVol = Math.max(0, finiteOr(scene.audio_volume, 1.0));
    const audDb = audVol <= 0 ? -192 : Math.max(-96, Math.min(12, 20 * Math.log10(audVol)));
    lines.push(
      `    var audFile = new File(${esc(path.resolve(scene.audio_path).replace(/\\/g, "/"))});`,
      "    if (audFile.exists) {",
      "      var audItem = app.project.importFile(new ImportOptions(audFile));",
      "      var audLayer = comp.layers.add(audItem);",
      "      audLayer.name = 'Master_Audio';",
      `      audLayer.startTime = ${(-scene.audio_start).toFixed(4)};`,
      `      if (audLayer.property('Audio') && audLayer.property('Audio').property('Audio Levels')) { audLayer.property('Audio').property('Audio Levels').setValue([${audDb.toFixed(2)}, ${audDb.toFixed(2)}]); }`,
      "    }"
    );
  }

  lines.push("", "    var layerRefs = {};");
  lines.push("    var easeSnapIn = new KeyframeEase(0, 82); var easeSnapOut = new KeyframeEase(0, 28);");

  let exportedLayerCount = 0;
  let skippedLayerCount = 0;
  for (let i = 0; i < scene.layers.length; i += 1) {
    const l = scene.layers[i];
    if (!l || typeof l !== "object") { skippedLayerCount += 1; continue; }
    const srcPath = l.path || l.video_path || l.image_path || (Array.isArray(l.frames) && l.frames[0] ? (typeof l.frames[0] === "string" ? l.frames[0] : l.frames[0].image_path) : "");
    if (!srcPath || !fs.existsSync(srcPath)) { skippedLayerCount += 1; continue; }
    exportedLayerCount += 1;
    const varName = `lyr_${i}`;
    const lid = l.id || varName;
    const x0 = finiteOr(l.x, scene.width * 0.5);
    const y0 = finiteOr(l.y, scene.height * 0.5);
    const sc0 = finiteOr(l.scale, 1.0) * 100;
    const scX = l.flip_x ? -sc0 : sc0;
    const tStart = Math.max(0, finiteOr(l.start, 0));
    const tEnd = Math.max(tStart + 0.01, finiteOr(l.end, scene.duration));
    const srcStart = Math.max(0, finiteOr(l.source_start, 0));
    const rotDeg = finiteOr(l.rotation, 0);
    const opacityPct = Math.max(0, Math.min(1, finiteOr(l.opacity, 1.0))) * 100;
    const piv = [
      Array.isArray(l.pivot) && l.pivot.length >= 2 ? finiteOr(l.pivot[0], 0.5) : 0.5,
      Array.isArray(l.pivot) && l.pivot.length >= 2 ? finiteOr(l.pivot[1], 0.5) : 0.5,
    ];

    lines.push(
      `    var f_${i} = new File(${esc(path.resolve(srcPath).replace(/\\/g, "/"))});`,
      `    if (f_${i}.exists) {`,
      `      var ftg_${i} = app.project.importFile(new ImportOptions(f_${i}));`,
      `      var ${varName} = comp.layers.add(ftg_${i});`,
      `      ${varName}.name = ${esc(lid)};`,
      `      ${varName}.motionBlur = true;`,
      `      ${varName}.startTime = ${(tStart - srcStart).toFixed(4)};`,
      `      ${varName}.inPoint = ${tStart.toFixed(4)};`,
      `      ${varName}.outPoint = ${tEnd.toFixed(4)};`,
      `      ${varName}.property('Transform').property('Anchor Point').setValue([ftg_${i}.width * ${piv[0].toFixed(4)}, ftg_${i}.height * ${piv[1].toFixed(4)}]);`,
      `      ${varName}.property('Transform').property('Position').setValue([${x0.toFixed(2)}, ${y0.toFixed(2)}]);`,
      `      ${varName}.property('Transform').property('Scale').setValue([${scX.toFixed(2)}, ${sc0.toFixed(2)}]);`,
      `      ${varName}.property('Transform').property('Rotation').setValue(${rotDeg.toFixed(2)});`,
      `      ${varName}.property('Transform').property('Opacity').setValue(${opacityPct.toFixed(1)});`,
      `      layerRefs[${esc(lid)}] = ${varName};`
    );

    if (l.keyframes && Array.isArray(l.keyframes.scale)) {
      for (const k of l.keyframes.scale) {
        if (!k || typeof k !== "object" || !isFiniteNumericInput(k.time) || !isFiniteNumericInput(k.value)) continue;
        const kt = Number(k.time);
        const kv = Number(k.value) * 100;
        const svX = (l.flip_x ? -kv : kv).toFixed(2);
        const svY = kv.toFixed(2);
        lines.push(
          `      var skIdx = ${varName}.property('Transform').property('Scale').addKey(${kt.toFixed(4)});`,
          `      ${varName}.property('Transform').property('Scale').setValueAtKey(skIdx, [${svX}, ${svY}]);`,
          `      ${varName}.property('Transform').property('Scale').setTemporalEaseAtKey(skIdx, [easeSnapIn, easeSnapIn, easeSnapIn], [easeSnapOut, easeSnapOut, easeSnapOut]);`
        );
      }
    }
    lines.push("    }");
  }

  lines.push("", "    // Parent-Child Rig Hierarchy");
  for (const l of scene.layers) {
    if (l && l.id && l.parent) {
      lines.push(`    if (layerRefs[${esc(l.id)}] && layerRefs[${esc(l.parent)}]) { layerRefs[${esc(l.id)}].parent = layerRefs[${esc(l.parent)}]; }`);
    }
  }

  const allTx = [...scene.texts, ...scene.subtitles];
  for (let ti = 0; ti < allTx.length; ti += 1) {
    const tx = allTx[ti];
    if (!tx || typeof tx !== "object") continue;
    const t0 = Math.max(0, finiteOr(tx.start, 0));
    const t1 = Math.max(t0 + 0.01, finiteOr(tx.end, scene.duration));
    const txX = finiteOr(tx.x, scene.width * 0.5);
    const txY = finiteOr(tx.y, scene.height * 0.86);
    const txSize = Math.max(10, finiteOr(tx.font_size, 48));
    const txRgb = parseHexColor(tx.color || "#FFFFFF").slice(0, 3).map((v) => (v / 255).toFixed(3));
    lines.push(
      `    var txtLyr_${ti} = comp.layers.addText(${esc(tx.text || "")});`,
      `    var txtProp_${ti} = txtLyr_${ti}.property('Source Text');`,
      `    var txtDoc_${ti} = txtProp_${ti}.value;`,
      `    txtDoc_${ti}.fontSize = ${txSize};`,
      `    txtDoc_${ti}.fillColor = [${txRgb.join(", ")}];`,
      `    txtDoc_${ti}.justification = ParagraphJustification.CENTER_JUSTIFY;`,
      `    txtProp_${ti}.setValue(txtDoc_${ti});`,
      `    txtLyr_${ti}.inPoint = ${t0.toFixed(4)};`,
      `    txtLyr_${ti}.outPoint = ${t1.toFixed(4)};`,
      `    txtLyr_${ti}.property('Transform').property('Position').setValue([${txX.toFixed(1)}, ${txY.toFixed(1)}]);`
    );
  }

  lines.push(
    "",
    `    var aepFile = new File(${esc(aepPath.replace(/\\/g, "/"))});`,
    "    if (aepFile.parent && !aepFile.parent.exists) { aepFile.parent.create(); }",
    "    app.project.save(aepFile);",
    "  } finally {",
    "    app.endUndoGroup();",
    "  }",
    "})();"
  );

  writeFileAtomic(jsxPath, "\uFEFF" + lines.join("\n"));

  return {
    ok: true,
    jsx_path: jsxPath,
    aep_target_path: aepPath,
    comp_name: scene.name,
    layers_exported: exportedLayerCount,
    skipped_layers: skippedLayerCount,
    beats_exported: exportedBeatCount,
  };
}

// ============================================================================
// 5. CLI ENTRYPOINT & MODULE EXPORTS
// ============================================================================

function parseCliArgs(argv) {
  const args = {};
  const pos = [];
  const isFlagTok = (s) => /^--/.test(s) || /^-[a-zA-Z](?:=|$)/.test(s);
  for (let i = 0; i < argv.length; i += 1) {
    const a = String(argv[i] || "");
    if (a.startsWith("--") && a.length > 2) {
      const body = a.slice(2);
      const eq = body.indexOf("=");
      if (eq > 0) {
        args[body.slice(0, eq).replace(/-/g, "_")] = body.slice(eq + 1);
      } else {
        const key = body.replace(/-/g, "_");
        const next = argv[i + 1];
        if (next !== undefined && !isFlagTok(String(next))) {
          args[key] = next;
          i += 1;
        } else {
          args[key] = true;
        }
      }
    } else if (/^-[a-zA-Z](?:=.*)?$/.test(a)) {
      const key = a[1];
      if (a[2] === "=") {
        args[key] = a.slice(3);
      } else {
        const next = argv[i + 1];
        if (next !== undefined && !isFlagTok(String(next))) {
          args[key] = next;
          i += 1;
        } else {
          args[key] = true;
        }
      }
    } else {
      pos.push(a);
    }
  }
  return { cmd: (pos[0] || "").toLowerCase(), pos, args };
}

async function runCli(argv) {
  const { cmd, args } = parseCliArgs(argv);
  if (cmd === "analyze_audio" || cmd === "analyze-audio") {
    const input = args.input || args.audio || args.i;
    if (!input) throw new Error("Missing --input <audio_or_video_path>");
    const res = analyzeAudioFile(input, args);
    const outArg = args.out || args.output || args.o;
    if (outArg && typeof outArg === "string") {
      const outPath = path.resolve(outArg);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      writeFileAtomic(outPath, JSON.stringify(res, null, 2));
      const summary = Object.assign({}, res, { out_path: outPath, frame_rms_count: Array.isArray(res.frame_rms) ? res.frame_rms.length : 0 });
      delete summary.frame_rms;
      process.stdout.write(JSON.stringify(summary) + "\n");
      return;
    }
    process.stdout.write(JSON.stringify(res) + "\n");
    return;
  }
  if (cmd === "export_capcut" || cmd === "export-capcut") {
    const specPath = args.spec || args.input || args.i;
    if (!specPath) throw new Error("Missing --spec <project.json>");
    if (args.out || args.output || args.o) {
      throw new Error("export-capcut does not accept --out/-o; use --drafts-dir <dir> and --name <draft-name> instead.");
    }
    const res = exportCapCutDraft(specPath, {
      name: args.name,
      drafts_dir: args.drafts_dir,
      overwrite: Boolean(args.overwrite),
      allow_missing_media: Boolean(args.allow_missing_media),
    });
    process.stdout.write(JSON.stringify(res) + "\n");
    return;
  }
  if (cmd === "export_ae" || cmd === "export-ae") {
    const specPath = args.spec || args.input || args.i;
    if (!specPath) throw new Error("Missing --spec <project.json>");
    const res = exportAfterEffectsJsx(specPath, { output_path: args.out || args.output || args.o, aep_path: args.aep });
    process.stdout.write(JSON.stringify(res) + "\n");
    return;
  }
  throw new Error("Usage: node rudex-motion.js <analyze-audio|export-capcut|export-ae> [options]");
}

if (require.main === module) {
  runCli(process.argv.slice(2)).catch((err) => {
    process.stderr.write(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }) + "\n");
    process.exit(1);
  });
}

module.exports = {
  probeMediaDimensions,
  analyzeAudioFile,
  normalizeProjectSpec,
  exportCapCutDraft,
  exportAfterEffectsJsx,
};
