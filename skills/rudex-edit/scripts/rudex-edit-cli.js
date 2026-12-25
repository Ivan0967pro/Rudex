#!/usr/bin/env node
"use strict";

/**
 * Rudex Edit — Unified Video Editing, Beatmap v2 Audio DSP, FFmpeg Mastering & QA CLI.
 *
 * Zero npm / zero Python dependencies (pure Node.js >= 18 + system ffmpeg/ffprobe).
 *
 * Subcommands:
 *   analyze-audio <input> -o <analysis.json> [--fps 60] [--wav-out track.wav]
 *   generate-beatmap <analysis.json> -o <beatmap.json> [--fps 60] [--style puppet-headbop] [--school A|B] [--seed 42]
 *   validate-render <video.mp4> [--beatmap beatmap.json] [--out-dir qa]
 *   master-ffmpeg <in.mp4> -o <out.mp4> [--fps 60] [--loudnorm] [--crf 17] [--aspect 9:16] [--grain 6] [--prores]
 *   export-capcut [args forwarded to rudex-motion.js]
 *   export-ae [args forwarded to rudex-motion.js]
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const SAMPLE_RATE = 22050;
const FFT_SIZE = 512;
const HOP_SIZE = 220; // ~9.98 ms resolution

const STYLE_PROFILES = {
  "kinetic-flow": {
    id: "S1",
    defaultSchool: "B",
    transitions: ["zoom_punch_cut", "whip_pan", "flash_cut", "blur_bridge"],
    flashCap4Beats: 2,
    maxConsec1Beat: 4,
    dropCutProb: 0.72,
    buildCutProb: 0.36,
    introCutProb: 0.16,
  },
  "motion-gfx": {
    id: "S2",
    defaultSchool: "A",
    transitions: ["blur_bridge", "whip_pan", "hard_cut", "zoom_punch_cut"],
    flashCap4Beats: 1,
    maxConsec1Beat: 3,
    dropCutProb: 0.58,
    buildCutProb: 0.3,
    introCutProb: 0.12,
  },
  "carousel-25d": {
    id: "S3",
    defaultSchool: "A",
    transitions: ["whip_pan", "flash_cut", "blur_bridge", "hard_cut"],
    flashCap4Beats: 2,
    maxConsec1Beat: 4,
    dropCutProb: 0.68,
    buildCutProb: 0.34,
    introCutProb: 0.18,
  },
  "pop-art": {
    id: "S4",
    defaultSchool: "B",
    transitions: ["hard_cut", "whip_pan", "flash_cut", "zoom_punch_cut"],
    flashCap4Beats: 1,
    maxConsec1Beat: 3,
    dropCutProb: 0.56,
    buildCutProb: 0.32,
    introCutProb: 0.2,
  },
  "dark-strobe": {
    id: "S5",
    defaultSchool: "A",
    transitions: ["flash_cut", "hard_cut", "zoom_punch_cut", "whip_pan"],
    flashCap4Beats: 2,
    maxConsec1Beat: 4,
    dropCutProb: 0.62,
    buildCutProb: 0.22,
    introCutProb: 0.08,
  },
  "rubato-bloom": {
    id: "S6",
    defaultSchool: "B",
    transitions: ["blur_bridge", "flash_cut", "whip_pan", "hard_cut"],
    flashCap4Beats: 2,
    maxConsec1Beat: 3,
    dropCutProb: 0.54,
    buildCutProb: 0.28,
    introCutProb: 0.14,
  },
  "micro-120hz": {
    id: "S7",
    defaultSchool: "A",
    transitions: ["whip_pan", "zoom_punch_cut", "flash_cut", "hard_cut"],
    flashCap4Beats: 2,
    maxConsec1Beat: 4,
    dropCutProb: 0.78,
    buildCutProb: 0.4,
    introCutProb: 0.22,
  },
  "puppet-headbop": {
    id: "S8",
    defaultSchool: "A",
    singleShotDefault: true,
    transitions: ["zoom_punch_cut", "hard_cut", "whip_pan", "flash_cut"],
    flashCap4Beats: 1,
    maxConsec1Beat: 2,
    dropCutProb: 0.0,
    buildCutProb: 0.0,
    introCutProb: 0.0,
  },
};

const VALID_SCHOOLS = {
  A: { id: "A_PREBEAT_ANTICIPATION", cutLeadMs: -16.0 },
  B: { id: "B_ONBEAT_DIP_REVEAL", cutLeadMs: 40.0 },
  C: { id: "C_RUBATO_ONSET_LOCK", cutLeadMs: -3.0 },
  D: { id: "D_TEMPO_SWITCH_PIECEWISE", cutLeadMs: -12.0 },
  E: { id: "E_SYNCOPATED_ACCENT", cutLeadMs: -8.0 },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function roundNum(v, digits = 4) {
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
}

function mulberry32(seed) {
  let state = (seed | 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Audio Loading (Pure-Node PCM WAV + FFmpeg Fallback for Any Media Format)
// ---------------------------------------------------------------------------

function readPcmWavMono(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    return null;
  }
  let offset = 12;
  let audioFormat = 0;
  let numChannels = 1;
  let sampleRate = 0;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataLen = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt " && size >= 16) {
      if (body + 16 > buf.length) return null;
      audioFormat = buf.readUInt16LE(body);
      numChannels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bitsPerSample = buf.readUInt16LE(body + 14);
    } else if (id === "data") {
      dataStart = body;
      dataLen = Math.min(size, buf.length - body);
      break;
    }
    offset = body + size + (size & 1);
  }

  if (dataStart < 0 || !sampleRate || (audioFormat !== 1 && audioFormat !== 3)) {
    return null;
  }
  const supportedFmt =
    (audioFormat === 3 && bitsPerSample === 32) ||
    (audioFormat === 1 && (bitsPerSample === 8 || bitsPerSample === 16 || bitsPerSample === 24 || bitsPerSample === 32));
  if (!supportedFmt) {
    return null;
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameBytes = bytesPerSample * numChannels;
  if (!frameBytes) return null;
  const totalFrames = Math.floor(dataLen / frameBytes);
  const rawMono = new Float32Array(totalFrames);

  for (let i = 0; i < totalFrames; i += 1) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch += 1) {
      const p = dataStart + i * frameBytes + ch * bytesPerSample;
      if (audioFormat === 3 && bitsPerSample === 32) {
        sum += buf.readFloatLE(p);
      } else if (audioFormat === 1 && bitsPerSample === 32) {
        sum += buf.readInt32LE(p) / 2147483648;
      } else if (bitsPerSample === 16) {
        sum += buf.readInt16LE(p) / 32768;
      } else if (bitsPerSample === 24) {
        let v = buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16);
        if (v & 0x800000) v |= ~0xffffff;
        sum += v / 8388608;
      } else if (bitsPerSample === 8) {
        sum += (buf[p] - 128) / 128;
      }
    }
    rawMono[i] = sum / numChannels;
  }

  if (sampleRate === SAMPLE_RATE) {
    return { samples: rawMono, sampleRate: SAMPLE_RATE, durationSec: totalFrames / SAMPLE_RATE };
  }

  // Linear resample to SAMPLE_RATE
  const durationSec = totalFrames / sampleRate;
  const outLen = Math.max(1, Math.round(durationSec * SAMPLE_RATE));
  const out = new Float32Array(outLen);
  const ratio = sampleRate / SAMPLE_RATE;
  for (let i = 0; i < outLen; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = rawMono[Math.min(idx, totalFrames - 1)] || 0;
    const s1 = rawMono[Math.min(idx + 1, totalFrames - 1)] || s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return { samples: out, sampleRate: SAMPLE_RATE, durationSec };
}

function writePcm16Wav(filePath, samples, sampleRate) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);

  let peak = 0;
  for (let i = 0; i < numSamples; i += 1) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const gain = peak > 0.001 ? Math.min(1, 0.94 / peak) : 1;
  for (let i = 0; i < numSamples; i += 1) {
    const clamped = clamp(samples[i] * gain, -1, 1);
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  fs.writeFileSync(path.resolve(filePath), buf);
}

function isSameResolvedPath(a, b) {
  if (!a || !b) return false;
  let pa = path.resolve(a);
  let pb = path.resolve(b);
  try { if (fs.existsSync(pa)) pa = fs.realpathSync(pa); } catch {}
  try { if (fs.existsSync(pb)) pb = fs.realpathSync(pb); } catch {}
  if (process.platform === "win32" || process.platform === "darwin") {
    return pa.toLowerCase() === pb.toLowerCase();
  }
  return pa === pb;
}

const _mediaBinCache = new Map();

function resolveMediaBinary(cmd) {
  const envKey = cmd === "ffmpeg" ? "FFMPEG_PATH" : (cmd === "ffprobe" ? "FFPROBE_PATH" : "");
  const explicit = envKey && process.env[envKey] ? String(process.env[envKey]).trim() : "";
  if (explicit && fs.existsSync(explicit)) return explicit;
  const pathEnv = process.env.PATH || process.env.Path || "";
  const cacheKey = `${pathEnv}|${cmd}`;
  if (_mediaBinCache.has(cacheKey)) return _mediaBinCache.get(cacheKey);
  const isWin = process.platform === "win32";
  const exe = isWin && !/\.(?:exe|cmd|bat)$/i.test(cmd) ? `${cmd}.exe` : cmd;
  const dirs = pathEnv.split(path.delimiter).map((d) => d.trim().replace(/^"(.*)"$/, "$1")).filter(Boolean);
  const home = os.homedir();
  const extraDirs = isWin
    ? [
        path.join(home, "scoop", "shims"),
        path.join(process.env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "Microsoft", "WinGet", "Links"),
        "C:\\ProgramData\\chocolatey\\bin",
        "C:\\ffmpeg\\bin",
      ]
    : (process.platform === "darwin"
      ? ["/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin", path.join(home, ".local", "bin")]
      : ["/usr/local/bin", "/usr/bin", "/home/linuxbrew/.linuxbrew/bin", path.join(home, ".local", "bin")]);
  let resolved = cmd;
  const seen = new Set();
  for (const dir of dirs.concat(extraDirs)) {
    if (!dir) continue;
    const norm = isWin ? dir.toLowerCase() : dir;
    if (seen.has(norm)) continue;
    seen.add(norm);
    const cand = path.join(dir, exe);
    try {
      const st = fs.statSync(cand);
      if (!st.isFile()) continue;
      if (!isWin) fs.accessSync(cand, fs.constants.X_OK);
      resolved = cand;
      break;
    } catch {}
  }
  _mediaBinCache.set(cacheKey, resolved);
  return resolved;
}

function decodeAudioToMonoFloat(inputPath, wavOutPath) {
  const absIn = path.resolve(inputPath);
  if (!fs.existsSync(absIn)) {
    throw new Error(`Input audio/video not found: ${absIn}`);
  }
  if (wavOutPath && isSameResolvedPath(absIn, wavOutPath)) {
    throw new RangeError(`Refusing to overwrite input audio file with --wav-out: ${absIn}`);
  }
  const ffmpegBin = resolveMediaBinary("ffmpeg");

  // Fast pure-Node path for uncompressed PCM WAV
  if (/\.wav$/i.test(absIn)) {
    const wav = readPcmWavMono(absIn);
    if (wav) {
      if (wavOutPath) {
        const outAbs = path.resolve(wavOutPath);
        fs.mkdirSync(path.dirname(outAbs), { recursive: true });
        const wRes = spawnSync(
          ffmpegBin,
          ["-y", "-v", "error", "-i", absIn, "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", outAbs],
          { windowsHide: true }
        );
        if (wRes.status !== 0 || !fs.existsSync(outAbs)) {
          fs.copyFileSync(absIn, outAbs);
        }
      }
      return wav;
    }
  }

  const res = spawnSync(
    ffmpegBin,
    ["-v", "error", "-i", absIn, "-ac", "1", "-ar", String(SAMPLE_RATE), "-f", "f32le", "pipe:1"],
    { maxBuffer: 256 * 1024 * 1024, windowsHide: true }
  );
  if (res.error || res.status !== 0 || !res.stdout || res.stdout.length < 16) {
    const errMsg = res.error ? res.error.message : (res.stderr ? res.stderr.toString("utf8") : "ffmpeg decode failed");
    throw new Error(`Failed to decode audio via ffmpeg: ${errMsg}`);
  }
  const count = Math.floor(res.stdout.length / 4);
  const alignedBuf = (res.stdout.byteOffset % 4 === 0)
    ? res.stdout
    : Buffer.from(res.stdout.subarray(0, count * 4));
  const samples = new Float32Array(alignedBuf.buffer, alignedBuf.byteOffset, count);
  if (wavOutPath) {
    const outAbs = path.resolve(wavOutPath);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    const wRes = spawnSync(
      ffmpegBin,
      ["-y", "-v", "error", "-i", absIn, "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", outAbs],
      { windowsHide: true }
    );
    if (wRes.status !== 0) writePcm16Wav(outAbs, samples, SAMPLE_RATE);
  }
  return { samples, sampleRate: SAMPLE_RATE, durationSec: count / SAMPLE_RATE };
}

// ---------------------------------------------------------------------------
// Pure-Node Radix-2 FFT + Multi-Band Spectral Flux + Unbiased Overlap ACF
// ---------------------------------------------------------------------------

function fftRadix2(re, im) {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let k = 0; k < half; k += 1) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + half] * wRe - im[i + k + half] * wIm;
        const vIm = re[i + k + half] * wIm + im[i + k + half] * wRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + half] = uRe - vRe;
        im[i + k + half] = uIm - vIm;
        const nextRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextRe;
      }
    }
  }
}

const HANN_WINDOW = (() => {
  const w = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i += 1) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  }
  return w;
})();

function estimateTempoFromEnv(env, frameRate, startIdx = 0, endIdx = env.length) {
  const sliceLen = endIdx - startIdx;
  if (sliceLen < Math.round(frameRate * 2)) {
    return { bpm: 120, confidence: 0, phaseSec: 0 };
  }

  let mean = 0;
  for (let i = startIdx; i < endIdx; i += 1) mean += env[i];
  mean /= sliceLen;
  const x = new Float64Array(sliceLen);
  for (let i = 0; i < sliceLen; i += 1) x[i] = Math.max(0, env[startIdx + i] - mean * 0.35);

  // Unbiased overlap-normalized autocorrelation R(lag) for 60..200 BPM
  const minLag = Math.max(4, Math.floor((60 / 205) * frameRate));
  const maxLag = Math.min(Math.floor(sliceLen * 0.48), Math.ceil((60 / 58) * frameRate));
  const acf = new Float64Array(maxLag + 4);

  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let dot = 0;
    let e1 = 0;
    let e2 = 0;
    const limit = sliceLen - lag;
    for (let t = 0; t < limit; t += 1) {
      const a = x[t];
      const b = x[t + lag];
      dot += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const denom = Math.sqrt(e1 * e2);
    acf[lag] = denom > 1e-12 ? dot / denom : 0;
  }

  const sampleAcf = (lagFloat) => {
    const lo = Math.floor(lagFloat);
    if (lo < minLag || lo + 1 > maxLag) return 0;
    const frac = lagFloat - lo;
    return acf[lo] * (1 - frac) + acf[lo + 1] * frac;
  };

  // Multi-harmonic comb + Ellis perceptual prior centered at 120 BPM (sigma = 0.45 octaves)
  let bestBpm = 120;
  let bestScore = -1;
  let bestRawAcf = 0;

  for (let bpm = 68; bpm <= 188; bpm += 0.25) {
    const lag = (60 / bpm) * frameRate;
    const r1 = sampleAcf(lag);
    const r2 = sampleAcf(lag * 2);
    const r4 = sampleAcf(lag * 4);
    const rHalf = sampleAcf(lag * 0.5);
    const wSum = 0.52 + (r2 > 0 ? 0.26 : 0) + (r4 > 0 ? 0.14 : 0) + (rHalf > 0 ? 0.08 : 0);
    const comb = Math.max(0, (0.52 * r1 + 0.26 * r2 + 0.14 * r4 + 0.08 * rHalf) / wSum);
    const oct = Math.log2(bpm / 120) / 0.45;
    const prior = Math.exp(-0.5 * oct * oct);
    const score = comb * prior;
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
      bestRawAcf = r1;
    }
  }

  // Octave guard: if double BPM stays in [95, 175] and has comparable raw ACF, avoid half-time collapse!
  if (bestBpm < 88) {
    const dbl = bestBpm * 2;
    const rCur = sampleAcf((60 / bestBpm) * frameRate);
    const rDbl = sampleAcf((60 / dbl) * frameRate);
    if (dbl <= 176 && rDbl >= rCur * 0.72) {
      bestBpm = dbl;
      bestRawAcf = rDbl;
    }
  }

  // Find optimal beat phase via circular phase folding
  const periodFrames = (60 / bestBpm) * frameRate;
  const bins = 64;
  const phaseHist = new Float64Array(bins);
  for (let i = 0; i < sliceLen; i += 1) {
    const phase = ((i % periodFrames) / periodFrames);
    const bin = Math.min(bins - 1, Math.floor(phase * bins));
    phaseHist[bin] += x[i];
  }
  let bestBin = 0;
  let bestBinVal = -1;
  for (let b = 0; b < bins; b += 1) {
    // Smooth with neighbors for sub-bin robustness
    const v = phaseHist[(b - 1 + bins) % bins] * 0.25 + phaseHist[b] * 0.5 + phaseHist[(b + 1) % bins] * 0.25;
    if (v > bestBinVal) {
      bestBinVal = v;
      bestBin = b;
    }
  }
  const phaseSec = ((bestBin + 0.5) / bins) * (60 / bestBpm);

  return {
    bpm: roundNum(bestBpm, 2),
    confidence: roundNum(clamp(bestRawAcf, 0, 1), 3),
    phaseSec: roundNum(phaseSec, 4),
  };
}

function analyzeSamples(samples, sampleRate = SAMPLE_RATE, targetFps = 60, opts = {}) {
  const durationSec = samples.length / sampleRate;
  if (!Number.isFinite(targetFps) || targetFps <= 0) throw new RangeError("Expected positive --fps");
  if (opts.manualDropSec !== undefined && (!Number.isFinite(opts.manualDropSec) || opts.manualDropSec < 0 || opts.manualDropSec >= durationSec)) {
    throw new RangeError("Expected --drop-sec within the track");
  }
  const frameRate = sampleRate / HOP_SIZE;
  const numFrames = Math.max(1, Math.floor((samples.length - FFT_SIZE) / HOP_SIZE) + 1);
  const halfFft = FFT_SIZE >> 1;
  const binHz = sampleRate / FFT_SIZE;

  const rmsArr = new Float32Array(numFrames);
  const subArr = new Float32Array(numFrames);
  const bassArr = new Float32Array(numFrames);
  const lowMidArr = new Float32Array(numFrames);
  const highMidArr = new Float32Array(numFrames);
  const airArr = new Float32Array(numFrames);
  const onsetEnv = new Float32Array(numFrames);

  const prevMag = new Float32Array(halfFft);
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  let sumSqGlobal = 0;
  for (let i = 0; i < samples.length; i += 1) sumSqGlobal += samples[i] * samples[i];
  const globalRms = Math.sqrt(sumSqGlobal / Math.max(1, samples.length));
  const meanRmsDb = globalRms > 1e-7 ? 20 * Math.log10(globalRms) : -70;

  const bandTotals = { sub: 0, bass: 0, low_mid: 0, high_mid: 0, air: 0 };

  for (let f = 0; f < numFrames; f += 1) {
    const start = f * HOP_SIZE;
    let sq = 0;
    for (let i = 0; i < FFT_SIZE; i += 1) {
      const s = samples[start + i] || 0;
      sq += s * s;
      re[i] = s * HANN_WINDOW[i];
      im[i] = 0;
    }
    rmsArr[f] = Math.sqrt(sq / FFT_SIZE);
    fftRadix2(re, im);

    let fSub = 0, fBass = 0, fLowMid = 0, fHighMid = 0, fAir = 0;
    for (let k = 1; k < halfFft; k += 1) {
      const mag = Math.hypot(re[k], im[k]);
      const flux = Math.max(0, mag - prevMag[k]);
      prevMag[k] = mag;
      const hz = k * binHz;
      if (hz < 85) fSub += flux;
      else if (hz < 220) fBass += flux;
      else if (hz < 1200) fLowMid += flux;
      else if (hz < 4500) fHighMid += flux;
      else fAir += flux;
    }
    subArr[f] = fSub;
    bassArr[f] = fBass;
    lowMidArr[f] = fLowMid;
    highMidArr[f] = fHighMid;
    airArr[f] = fAir;

    bandTotals.sub += fSub;
    bandTotals.bass += fBass;
    bandTotals.low_mid += fLowMid;
    bandTotals.high_mid += fHighMid;
    bandTotals.air += fAir;

    onsetEnv[f] = 0.18 * fSub + 0.34 * fBass + 0.18 * fLowMid + 0.20 * fHighMid + 0.10 * fAir;
  }

  // Normalize onset envelope
  let maxOnset = 1e-6;
  for (let f = 0; f < numFrames; f += 1) if (onsetEnv[f] > maxOnset) maxOnset = onsetEnv[f];
  for (let f = 0; f < numFrames; f += 1) onsetEnv[f] /= maxOnset;

  // Keep independent local attacks for rubato and syncopated visual accents.
  // Non-max suppression selects the strongest attack in an 85 ms cluster.
  const transients = [];
  for (let k=1; k+1<numFrames; k++) {
    const peak = onsetEnv[k];
    if (peak < 0.18 || peak <= onsetEnv[k-1] || peak < onsetEnv[k+1]) continue;
    const time = roundNum(k / frameRate, 4);
    const previous = transients.at(-1);
    if (previous && time - previous.time < 0.085) {
      if (previous.strength >= peak) continue;
      transients.pop();
    }
    const bands = [subArr[k],bassArr[k],lowMidArr[k],highMidArr[k],airArr[k]];
    transients.push({time, frame: Math.round(time * targetFps), strength:roundNum(peak,3),
      dominant_band:["sub","bass","low_mid","high_mid","air"][bands.indexOf(Math.max(...bands))],
      source_type:"percussive", grid_relation:"onset_free", tier:peak >= 0.7 ? "T2_MAJOR" : "T3_BEAT"});
  }

  // Dynamic range estimate
  const sortedRms = Array.from(rmsArr).sort((a, b) => a - b);
  const p10 = sortedRms[Math.floor(sortedRms.length * 0.1)] || 1e-5;
  const p95 = sortedRms[Math.floor(sortedRms.length * 0.95)] || 1e-4;
  const dynamicRangeDb = clamp(20 * Math.log10(Math.max(1e-5, p95) / Math.max(1e-6, p10)), 1, 48);

  // Dominant frequency band
  let primaryDriverBand = "bass";
  let topBandVal = -1;
  for (const [k, v] of Object.entries(bandTotals)) {
    if (v > topBandVal) {
      topBandVal = v;
      primaryDriverBand = k;
    }
  }

  // Tempo estimation + adaptive piecewise tempo-switch scan (scans 20%..80% instead of blind midpoint!)
  const globalTempo = estimateTempoFromEnv(onsetEnv, frameRate, 0, numFrames);
  let bestSplit = {
    idx: Math.floor(numFrames / 2),
    t1: estimateTempoFromEnv(onsetEnv, frameRate, 0, Math.floor(numFrames / 2)),
    t2: estimateTempoFromEnv(onsetEnv, frameRate, Math.floor(numFrames / 2), numFrames),
    score: -1,
  };
  const minSegFrames = Math.round(frameRate * 2.5);
  if (numFrames >= minSegFrames * 2 + 10) {
    const stepFrames = Math.max(Math.round(frameRate * 0.5), Math.floor(numFrames / 16));
    for (let sIdx = minSegFrames; sIdx <= numFrames - minSegFrames; sIdx += stepFrames) {
      const seg1 = estimateTempoFromEnv(onsetEnv, frameRate, 0, sIdx);
      const seg2 = estimateTempoFromEnv(onsetEnv, frameRate, sIdx, numFrames);
      const diffPct = Math.abs(seg1.bpm - seg2.bpm) / Math.max(1, Math.min(seg1.bpm, seg2.bpm));
      const confProduct = (seg1.confidence + 0.05) * (seg2.confidence + 0.05);
      // Favor split points where BOTH halves are rhythmically coherent and have distinct tempos
      const splitScore = confProduct * (1 + Math.min(0.6, diffPct * 2.5));
      if (splitScore > bestSplit.score) {
        bestSplit = { idx: sIdx, t1: seg1, t2: seg2, score: splitScore };
      }
    }
  }
  const tempoDriftPct = globalTempo.bpm > 0
    ? roundNum((Math.abs(bestSplit.t1.bpm - bestSplit.t2.bpm) / globalTempo.bpm) * 100, 2)
    : 0;

  let syncMode = "metronomic_grid";
  if (globalTempo.confidence < 0.12 && Math.max(bestSplit.t1.confidence, bestSplit.t2.confidence) < 0.18) {
    syncMode = "rubato_onset_only";
  } else if (tempoDriftPct > 10 && durationSec >= 7 && bestSplit.t1.confidence >= 0.14 && bestSplit.t2.confidence >= 0.14) {
    syncMode = "tempo_switch_piecewise";
  }

  const splitSec = roundNum(bestSplit.idx / frameRate, 3);
  const tempoSegments = syncMode === "tempo_switch_piecewise"
    ? [
        { start_sec: 0, end_sec: splitSec, bpm: bestSplit.t1.bpm, phase_sec: bestSplit.t1.phaseSec },
        { start_sec: splitSec, end_sec: roundNum(durationSec, 3), bpm: bestSplit.t2.bpm, phase_sec: bestSplit.t2.phaseSec },
      ]
    : [
        { start_sec: 0, end_sec: roundNum(durationSec, 3), bpm: globalTempo.bpm, phase_sec: globalTempo.phaseSec },
      ];

  // Detect musical pauses (>= 65 ms below silence threshold)
  const silenceThresh = Math.max(globalRms * 0.16, 0.004);
  const pauses = [];
  let pStart = -1;
  for (let f = 0; f < numFrames; f += 1) {
    const silent = rmsArr[f] < silenceThresh;
    if (silent && pStart < 0) {
      pStart = f;
    } else if (!silent && pStart >= 0) {
      const startSec = pStart / frameRate;
      const endSec = f / frameRate;
      const durMs = (endSec - startSec) * 1000;
      if (durMs >= 65 && startSec > 0.15 && endSec < durationSec - 0.15) {
        pauses.push({
          start_sec: roundNum(startSec, 4),
          end_sec: roundNum(endSec, 4),
          duration_ms: roundNum(durMs, 1),
          kind: durMs >= 140 ? "hard_silence" : "breath_or_bass_dropout",
          allow_cut_inside: false,
          reentry_frame: Math.round(endSec * targetFps),
        });
      }
      pStart = -1;
    }
  }

  // Detect drop candidates (local jumps + sustained phrase energy contrast) and confirm ONE primary_drop
  const shortWin = Math.max(6, Math.round(0.45 * frameRate));
  const sustainWin = Math.max(shortWin * 2, Math.round(Math.min(2.2, durationSec * 0.22) * frameRate));
  const rawCandidates = [];

  const meanRange = (arr, a, b) => {
    const lo = clamp(a, 0, arr.length - 1);
    const hi = clamp(b, lo + 1, arr.length);
    let s = 0;
    for (let i = lo; i < hi; i += 1) s += arr[i];
    return s / Math.max(1, hi - lo);
  };

  for (let f = shortWin; f < numFrames - shortWin; f += Math.max(2, Math.round(0.05 * frameRate))) {
    const tSec = f / frameRate;
    const preBassShort = meanRange(subArr, f - shortWin, f) + meanRange(bassArr, f - shortWin, f) + 1e-6;
    const postBassShort = meanRange(subArr, f, f + shortWin) + meanRange(bassArr, f, f + shortWin) + 1e-6;
    const shortJumpDb = 10 * Math.log10(postBassShort / preBassShort);

    const preRmsSust = meanRange(rmsArr, f - sustainWin, f) + 1e-6;
    const postRmsSust = meanRange(rmsArr, f, f + sustainWin) + 1e-6;
    const sustRmsJumpDb = 20 * Math.log10(postRmsSust / preRmsSust);

    const preBassSust = meanRange(subArr, f - sustainWin, f) + meanRange(bassArr, f - sustainWin, f) + 1e-6;
    const postBassSust = meanRange(subArr, f, f + sustainWin) + meanRange(bassArr, f, f + sustainWin) + 1e-6;
    const sustBassJumpDb = 10 * Math.log10(postBassSust / preBassSust);

    const postLoudnessRatio = clamp(postRmsSust / Math.max(1e-5, p95), 0, 1.2);
    const afterPause = pauses.some((p) => tSec >= p.end_sec - 0.08 && tSec <= p.end_sec + 0.25);

    const qualifies =
      sustRmsJumpDb >= 2.6 ||
      (sustBassJumpDb >= 3.0 && postLoudnessRatio >= 0.45) ||
      (afterPause && shortJumpDb >= 4.2) ||
      shortJumpDb >= 7.5;

    if (qualifies) {
      // Snap narrowly around local onset/RMS rise edge so drop lands on the FIRST downbeat of the loud plateau
      const refineStart = Math.max(shortWin, f - Math.round(0.06 * frameRate));
      const refineEnd = Math.min(numFrames - 1, f + Math.round(0.18 * frameRate));
      let peakF = f;
      let peakMetric = -1;
      for (let k = refineStart; k <= refineEnd; k += 1) {
        const prevR = rmsArr[Math.max(0, k - 2)];
        const rise = Math.max(0, rmsArr[k] - prevR) / Math.max(1e-5, p95);
        const m = onsetEnv[k] * 0.55 + rise * 0.30 + clamp(rmsArr[k] / Math.max(1e-5, p95), 0, 1.2) * 0.15;
        if (m > peakMetric) {
          peakMetric = m;
          peakF = k;
        }
      }
      const refinedSec = peakF / frameRate;
      // Macro sustained drop score heavily prefers the exact entry into the loudest sustained bass/RMS phrase!
      const sustainScore =
        clamp(sustRmsJumpDb / 6.5, 0, 1.5) * 0.54 +
        clamp(sustBassJumpDb / 8.0, 0, 1.4) * 0.22 +
        clamp(postLoudnessRatio, 0, 1.0) * 0.24 +
        (afterPause && sustRmsJumpDb >= 3.0 ? 0.05 : 0);
      rawCandidates.push({
        time: roundNum(refinedSec, 4),
        frame: Math.round(refinedSec * targetFps),
        cue: sustRmsJumpDb >= 3.0 ? "sustained_bass_drop" : (afterPause ? "post_pause_slam" : "bass_jump"),
        bass_jump_db: roundNum(Math.max(shortJumpDb, sustBassJumpDb), 2),
        sustained_rms_jump_db: roundNum(sustRmsJumpDb, 2),
        post_loudness_ratio: roundNum(postLoudnessRatio, 3),
        after_pause: afterPause,
        drop_score: roundNum(clamp(sustainScore, 0.1, 1.5), 3),
      });
    }
  }

  // Non-maximum suppression: keep the strongest candidate in every 3.0s neighborhood,
  // preferring the FIRST onset of a sustained loud plateau when two beats within 1.2s tie closely.
  rawCandidates.sort((a, b) => b.drop_score - a.drop_score || a.time - b.time);
  const dropCandidates = [];
  for (const cand of rawCandidates) {
    if (!dropCandidates.some((kept) => Math.abs(kept.time - cand.time) < 3.0)) {
      // Check if an earlier beat within [-1.2s, -0.15s] already launched this same loud plateau
      let chosen = cand;
      for (const earlier of rawCandidates) {
        if (
          earlier.time < chosen.time - 0.12 &&
          earlier.time >= cand.time - 1.25 &&
          earlier.sustained_rms_jump_db >= cand.sustained_rms_jump_db * 0.9 &&
          earlier.post_loudness_ratio >= cand.post_loudness_ratio * 0.9 &&
          earlier.drop_score >= cand.drop_score * 0.9
        ) {
          chosen = earlier;
        }
      }
      if (!dropCandidates.some((kept) => Math.abs(kept.time - chosen.time) < 3.0)) {
        dropCandidates.push(chosen);
      }
    }
  }
  dropCandidates.sort((a, b) => a.time - b.time);

  // Determine confirmed primary_drop (manual --drop-sec override takes precedence)
  let primaryDrop = null;
  if (Number.isFinite(Number(opts.manualDropSec)) && Number(opts.manualDropSec) >= 0) {
    const manSec = clamp(Number(opts.manualDropSec), 0, durationSec);
    primaryDrop = {
      time: roundNum(manSec, 4),
      frame: Math.round(manSec * targetFps),
      cue: "manual_override",
      bass_jump_db: 0,
      sustained_rms_jump_db: 0,
      post_loudness_ratio: 1,
      after_pause: false,
      drop_score: 1.5,
      is_primary: true,
    };
  } else if (dropCandidates.length > 0) {
    // Pick candidate with highest sustained drop_score (preferring candidates after 15% of track if scores tie closely)
    let best = dropCandidates[0];
    for (const c of dropCandidates) {
      const cBonus = c.time >= durationSec * 0.16 && c.time <= durationSec * 0.84 ? 0.08 : 0;
      const bBonus = best.time >= durationSec * 0.16 && best.time <= durationSec * 0.84 ? 0.08 : 0;
      if (c.drop_score + cBonus > best.drop_score + bBonus) best = c;
    }
    primaryDrop = Object.assign({}, best, { is_primary: true });
  }

  const drops = dropCandidates.map((c) => Object.assign({}, c, {
    is_primary: Boolean(primaryDrop && Math.abs(c.time - primaryDrop.time) < 0.05),
  }));
  if (primaryDrop && !drops.some((d) => d.is_primary)) {
    drops.push(primaryDrop);
    drops.sort((a, b) => a.time - b.time);
  }

  // Generate unified beat grid strictly from tempoSegments so beats & timing.ts stay 100% consistent!
  const beats = [];
  let bIdx = 0;
  for (const seg of tempoSegments) {
    const segPeriod = 60 / Math.max(40, seg.bpm);
    let tCursor = seg.start_sec + seg.phase_sec;
    while (tCursor - segPeriod >= seg.start_sec) tCursor -= segPeriod;
    if (tCursor < seg.start_sec) tCursor += segPeriod;
    if (beats.length > 0 && tCursor - beats[beats.length - 1].time < segPeriod * 0.45) {
      tCursor += segPeriod;
    }
    while (tCursor < seg.end_sec - 0.025 && tCursor < durationSec - 0.025) {
      const fCenter = Math.round(tCursor * frameRate);
      const searchRad = Math.max(1, Math.round(0.035 * frameRate));
      let bestF = clamp(fCenter, 0, numFrames - 1);
      let bestVal = onsetEnv[bestF];
      for (let k = Math.max(0, fCenter - searchRad); k <= Math.min(numFrames - 1, fCenter + searchRad); k += 1) {
        if (onsetEnv[k] > bestVal) {
          bestVal = onsetEnv[k];
          bestF = k;
        }
      }
      const snappedSec = bestVal > 0.15 ? bestF / frameRate : tCursor;
      const isPrimaryDropBeat = Boolean(primaryDrop && Math.abs(primaryDrop.time - snappedSec) <= segPeriod * 0.42);
      const isAnyDrop = drops.some((d) => Math.abs(d.time - snappedSec) <= segPeriod * 0.4);
      const downbeat = bIdx % 4 === 0;
      const strength = roundNum(clamp(bestVal, 0.12, 1), 3);

      const bandScores = [
        ["sub", subArr[bestF] || 0],
        ["bass", bassArr[bestF] || 0],
        ["low_mid", lowMidArr[bestF] || 0],
        ["high_mid", highMidArr[bestF] || 0],
        ["air", airArr[bestF] || 0],
      ];
      bandScores.sort((a, b) => b[1] - a[1]);
      const domBand = bandScores[0][1] > 0 ? bandScores[0][0] : primaryDriverBand;

      let tier = "T3_BEAT";
      if (isPrimaryDropBeat || (isAnyDrop && strength >= 0.45)) tier = "T1_DROP";
      else if (downbeat || strength >= 0.7) tier = "T2_MAJOR";
      else if (strength < 0.3) tier = "T4_SUB";

      beats.push({
        index: bIdx,
        bar: Math.floor(bIdx / 4) + 1,
        bar_pos: (bIdx % 4) + 1,
        time: roundNum(snappedSec, 4),
        frame: Math.round(snappedSec * targetFps),
        local_bpm: seg.bpm,
        downbeat,
        strength,
        intensity: strength,
        dominant_band: domBand,
        percussive_ratio: roundNum(clamp(strength * 0.85 + 0.15, 0.15, 0.98), 3),
        tier,
      });

      bIdx += 1;
      tCursor += segPeriod;
    }
  }

  // Snap primary_drop precisely onto its closest beat downbeat if within 0.12s for frame-tight alignment
  if (primaryDrop && primaryDrop.cue !== "manual_override" && beats.length > 0) {
    let closest = null;
    let bestDist = Infinity;
    for (const b of beats) {
      const d = Math.abs(b.time - primaryDrop.time);
      if (d < bestDist) {
        bestDist = d;
        closest = b;
      }
    }
    if (closest && bestDist <= 0.14) {
      primaryDrop.time = closest.time;
      primaryDrop.frame = closest.frame;
      closest.tier = "T1_DROP";
    }
  }

  // Build 7-Stage Pacing Arc sections grounded in confirmed primary_drop & pauses
  const structure = buildStructureSections(durationSec, primaryDrop, drops, pauses, rmsArr, frameRate);
  const beatPeriodSec = 60 / globalTempo.bpm;

  return {
    schema_version: "audio_analysis_v2",
    audio: {
      duration_sec: roundNum(durationSec, 4),
      target_fps: targetFps,
      mean_rms_db: roundNum(meanRmsDb, 2),
      dynamic_range_db: roundNum(dynamicRangeDb, 2),
      percussive_energy_ratio: roundNum(clamp(topBandVal / Math.max(1e-6, bandTotals.sub + bandTotals.bass + bandTotals.low_mid + bandTotals.high_mid + bandTotals.air), 0.25, 0.95), 3),
      primary_driver_band: primaryDriverBand,
    },
    tempo: {
      bpm: globalTempo.bpm,
      beat_period_ms: roundNum(beatPeriodSec * 1000, 2),
      phase_sec: globalTempo.phaseSec,
      meter: "4/4",
      confidence: globalTempo.confidence,
      dp_grid_jitter_ms: 4.5,
      tempo_drift_pct: tempoDriftPct,
      sync_mode: syncMode,
      tempo_segments: tempoSegments,
    },
    structure,
    pauses,
    primary_drop: primaryDrop,
    drop_candidates: dropCandidates,
    transients,
    drops,
    beats,
  };
}

function buildStructureSections(durationSec, primaryDrop, drops, pauses, rmsArr, frameRate) {
  const mainDrop = primaryDrop ? primaryDrop.time : (drops.length > 0 ? drops[0].time : durationSec * 0.34);
  const introEnd = Math.min(mainDrop * 0.8, durationSec * 0.4, Math.max(Math.min(1.2, durationSec * 0.18), mainDrop * 0.45));
  const prePause = pauses.find((p) => Math.abs(p.end_sec - mainDrop) < 0.35);
  const buildEnd = clamp(prePause ? prePause.start_sec : mainDrop - 0.18, introEnd, mainDrop);
  const dropStart = mainDrop;
  const outroStart = Math.min(durationSec, Math.max(durationSec * 0.88, dropStart + 1.5));
  const valveStart = Math.min(outroStart, dropStart + Math.max(0.8, (outroStart - dropStart) * 0.52));
  const valveEnd = clamp(valveStart + 0.75, valveStart, Math.max(valveStart, outroStart - 0.3));

  const avgEnergy = (s0, s1) => {
    if (!rmsArr || !rmsArr.length) return null;
    const f0 = clamp(Math.floor(s0 * frameRate), 0, rmsArr.length - 1);
    const f1 = clamp(Math.ceil(s1 * frameRate), f0 + 1, rmsArr.length);
    let acc = 0;
    for (let i = f0; i < f1; i += 1) acc += rmsArr[i];
    return roundNum(clamp((acc / Math.max(1, f1 - f0)) * 3.5, 0.1, 1), 3);
  };

  const raw = [
    { label: "intro", start_sec: 0, end_sec: introEnd, target_cps: 0.55 },
    { label: "build", start_sec: introEnd, end_sec: buildEnd, target_cps: 1.0 },
    { label: "pause_pre_drop", start_sec: buildEnd, end_sec: dropStart, target_cps: 0.0 },
    { label: "drop", start_sec: dropStart, end_sec: valveStart, target_cps: 2.2 },
    { label: "breakdown", start_sec: valveStart, end_sec: valveEnd, target_cps: 0.9 },
    { label: "high_energy", start_sec: valveEnd, end_sec: outroStart, target_cps: 2.6 },
    { label: "outro", start_sec: outroStart, end_sec: durationSec, target_cps: 0.7 },
  ];

  return raw
    .filter((s) => roundNum(s.end_sec, 4) > roundNum(s.start_sec, 4))
    .map((s) => ({
      label: s.label,
      start_sec: roundNum(s.start_sec, 4),
      end_sec: roundNum(s.end_sec, 4),
      target_cps: s.target_cps,
      energy_level: avgEnergy(s.start_sec, s.end_sec),
    }));
}

// ---------------------------------------------------------------------------
// Deterministic Beatmap v2 Generator (6 Anti-Monotony Guardrails)
// ---------------------------------------------------------------------------

function generateBeatmapV2(analysis, opts = {}) {
  const fps = Number(opts.fps ?? analysis.audio?.target_fps ?? 60);
  if (!Number.isFinite(fps) || fps <= 0) throw new RangeError("Expected positive --fps");
  if (opts.style && !Object.hasOwn(STYLE_PROFILES, opts.style)) throw new Error("Unknown --style " + opts.style);
  const styleSlug = opts.style || "kinetic-flow";
  const profile = STYLE_PROFILES[styleSlug];
  if (opts.allowCuts && opts.singleShot) throw new Error("Choose either --allow-cuts or --single-shot");
  const rawSchool = opts.school !== undefined ? String(opts.school).trim().toUpperCase() : (profile.defaultSchool || "A");
  if (!Object.prototype.hasOwnProperty.call(VALID_SCHOOLS, rawSchool)) {
    throw new Error(`Unsupported timing school "${opts.school}" (supported: ${Object.keys(VALID_SCHOOLS).join(", ")})`);
  }
  const schoolCfg = VALID_SCHOOLS[rawSchool];
  const schoolChar = rawSchool;
  const timingSchool = schoolCfg.id;
  const cutLeadMs = schoolCfg.cutLeadMs;
  const seed = Number.isFinite(Number(opts.seed)) ? Number(opts.seed) : 42;
  const rng = mulberry32(seed);
  // S8 single-shot puppet mode emits 0 mandatory cuts unless --allow-cuts is explicitly passed
  const singleShot = opts.singleShot !== undefined
    ? Boolean(opts.singleShot)
    : (opts.allowCuts ? false : Boolean(profile.singleShotDefault));

  // Seconds are canonical. Never carry the analysis frame grid into a different export FPS.
  const duration = Number(analysis.audio?.duration_sec);
  const maxValidFrame = Number.isFinite(duration) && duration > 0 ? Math.max(0, Math.round(duration * fps) - 1) : Infinity;
  const atFrame = (item) => ({ ...item, frame: clamp(Math.round(item.time * fps), 0, maxValidFrame) });
  const pauses = (analysis.pauses || []).map(p => ({ ...p, reentry_frame: clamp(Math.round(p.end_sec * fps), 0, maxValidFrame) }));
  const beats = (analysis.beats || []).map(atFrame);
  const transients = (analysis.transients || []).map(atFrame).sort((a,b)=>a.time-b.time);
  let primary = analysis.primary_drop ? atFrame(analysis.primary_drop) : null;
  let sections = analysis.structure || [];
  const drops = (analysis.drops || []).map(d => atFrame(d.is_primary && primary ? { ...d, ...primary } : d));
  if (opts.manualDropSec !== undefined) {
    const time = Number(opts.manualDropSec);
    if (!Number.isFinite(time) || time < 0 || !(time < duration)) throw new RangeError("Expected --drop-sec within the track");
    primary = atFrame({ time, cue: "manual_override", is_primary: true, manual_override: true, bass_jump_db: 0, after_pause: false, drop_score: 1 });
    for (const d of drops) d.is_primary = false;
    const match = drops.find(d => Math.abs(d.time - time) < 0.04);
    if (match) Object.assign(match, primary);
    else drops.push(primary);
    drops.sort((a,b) => a.time - b.time);
    const closest = beats.reduce((best,b) => !best || Math.abs(b.time-time) < Math.abs(best.time-time) ? b : best, null);
    if (closest && Math.abs(closest.time - time) <= 0.14) closest.tier = "T1_DROP";
    // Preserve measured energy where available, without inventing RMS values.
    sections = buildStructureSections(duration, primary, drops, pauses, null, 0).map(s => {
      const near = beats.filter(b => b.time >= s.start_sec && b.time < s.end_sec);
      return { ...s, energy_level: near.length ? roundNum(near.reduce((acc,b) => acc + (b.strength || 0),0)/near.length,3) : 0 };
    });
  }

  const getSectionLabel = (tSec) => {
    for (const s of sections) {
      if (tSec >= s.start_sec && tSec < s.end_sec) return s.label;
    }
    return sections.length > 0 ? sections[sections.length - 1].label : "high_energy";
  };

  const isInsideProtectedPause = (tSec) => {
    for (const p of pauses) {
      if (tSec >= p.start_sec + 0.03 && tSec <= p.end_sec - 0.03) return p;
    }
    return null;
  };

  const isPauseReentry = (tSec) => {
    return pauses.some((p) => tSec >= p.end_sec - 0.025 && tSec <= p.end_sec + 0.12);
  };

  let timingCues = beats;
  if (schoolChar === "C" && transients.length) {
    // Use real attacks instead of quantizing the visual events to a fixed pulse.
    timingCues = transients.map((p,i) => ({...p, downbeat:i%4===0, grid_relation:"onset_free",
      tier:primary && Math.abs(p.time-primary.time)<0.08 ? "T1_DROP" : (p.tier || "T3_BEAT")}));
  } else if (schoolChar === "E" && beats.length > 1) {
    // Keep at most one prominent offbeat per interval. This is a pose accent, never a forced cut.
    timingCues = [];
    let j=0;
    for (let i=0;i<beats.length;i++) {
      const current=beats[i], next=beats[i+1];
      timingCues.push(current);
      if (!next) break;
      const span=next.time-current.time;
      let best=null;
      while (j<transients.length && transients[j].time<next.time) {
        const p=transients[j++];
        const phase=(p.time-current.time)/span;
        if (phase<0.30 || phase>0.72 || p.strength<0.4 || isInsideProtectedPause(p.time)) continue;
        if (!best || p.strength>best.strength) best=p;
      }
      if (best) timingCues.push({...best, tier:"T3_BEAT",grid_relation:"syncopated_16th",accentOnly:true});
    }
  }
  const lruTransitions = [];
  const pickNextTransition = (tier) => {
    if (tier === "T1_DROP") return "zoom_punch_cut";
    const candidates = profile.transitions.filter((t) => !lruTransitions.slice(-2).includes(t));
    const pool = candidates.length > 0 ? candidates : profile.transitions;
    const chosen = pool[Math.floor(rng() * pool.length)];
    lruTransitions.push(chosen);
    if (lruTransitions.length > 3) lruTransitions.shift();
    return chosen;
  };

  const events = [];
  let consecutive1BeatCuts = 0;
  const flashBeatIndices = [];
  let eventId = 1;

  for (let i = 0; i < timingCues.length; i += 1) {
    const b = timingCues[i];
    const tSec = b.time;
    const secLabel = getSectionLabel(tSec);
    const insidePause = isInsideProtectedPause(tSec);
    const reentry = isPauseReentry(tSec);

    // Guardrail 5: Silence-Protection Lock (zero cuts inside >=65ms pauses!)
    if (insidePause) {
      events.push({
        event_id: eventId++,
        audio_time: b.time,
        visual_frame: Math.max(0, Math.round((b.time * 1000 + cutLeadMs) * fps / 1000)),
        section: "pause_pre_drop",
        tier: "T3_BEAT",
        grid_relation: "on_beat",
        driver_band: b.dominant_band || "bass",
        source_type: "percussive",
        action: "pause_hold",
        transition: "none",
        fx: {
          pre_anticipation_ms: 0,
          pre_dark_dip_frames: 0,
          flash_intensity: 0,
          flash_half_life_ms: 25,
          hit_stop_frames: 0,
          zoom_punch_scale: 1.0,
          shake_amp_px: 0,
          blur_peak: 0,
          blur_half_life_ms: 90,
          rgb_ca_px: 0,
        },
      });
      consecutive1BeatCuts = 0;
      continue;
    }

    const effTier = reentry && !b.accentOnly ? "T1_DROP" : b.tier;
    const gridRel = b.grid_relation || (reentry ? "pause_reentry" : "on_beat");

    // Decide cut vs intra_shot_hit honoring singleShot mode, Guardrail 3, & 7-Stage Pacing Arc
    let shouldCut = false;
    if (singleShot || b.accentOnly) {
      shouldCut = false;
    } else if (effTier === "T1_DROP") {
      shouldCut = true;
    } else if (secLabel === "intro") {
      shouldCut = b.downbeat && rng() < profile.introCutProb + 0.2;
    } else if (secLabel === "outro" || secLabel === "breakdown") {
      shouldCut = b.downbeat && rng() < 0.45;
    } else if (secLabel === "build") {
      shouldCut = (effTier === "T2_MAJOR" && rng() < 0.7) || (effTier === "T3_BEAT" && rng() < profile.buildCutProb);
    } else {
      // drop / high_energy
      shouldCut = (effTier === "T2_MAJOR" && rng() < 0.85) || (effTier === "T3_BEAT" && rng() < profile.dropCutProb);
    }

    if (shouldCut && effTier !== "T1_DROP" && consecutive1BeatCuts >= profile.maxConsec1Beat) {
      shouldCut = false; // Guardrail 3: mandatory breathing room
    }

    // Guardrail 4: skipped beats become energetic intra_shot_hit pulses (never dead slides!)
    const action = shouldCut ? "cut" : "intra_shot_hit";
    const transition = shouldCut ? pickNextTransition(effTier) : "none";
    if (shouldCut) consecutive1BeatCuts += 1;
    else consecutive1BeatCuts = 0;

    // Guardrail 2: Global Flash Budget Cap (0 in intro, <= cap per 4 beats in drop/high_energy, no back-to-back flash)
    const recentFlashes = flashBeatIndices.filter((idx) => i - idx < 4).length;
    const lastWasFlash = flashBeatIndices.length > 0 && flashBeatIndices[flashBeatIndices.length - 1] === i - 1;
    let flashIntensity = 0;
    if (
      secLabel !== "intro" &&
      secLabel !== "breakdown" &&
      !lastWasFlash &&
      recentFlashes < profile.flashCap4Beats &&
      (effTier === "T1_DROP" || (shouldCut && (transition === "flash_cut" || effTier === "T2_MAJOR") && rng() < 0.45))
    ) {
      flashIntensity = effTier === "T1_DROP" ? 0.86 : 0.58;
      flashBeatIndices.push(i);
    }

    const visualFrame = Math.max(0, Math.round(((b.time * 1000 + cutLeadMs) * fps) / 1000));
    const isFastSection = secLabel === "drop" || secLabel === "high_energy";

    events.push({
      event_id: eventId++,
      audio_time: b.time,
      visual_frame: visualFrame,
      section: secLabel,
      tier: effTier,
      grid_relation: gridRel,
      driver_band: b.dominant_band || "bass",
      source_type: "percussive",
      action,
      transition,
      fx: {
        pre_anticipation_ms: shouldCut ? (schoolChar === "A" ? 80 : 35) : 75,
        pre_dark_dip_frames: schoolChar === "B" && flashIntensity > 0.7 ? 1 : 0,
        flash_intensity: roundNum(flashIntensity, 2),
        flash_half_life_ms: 25,
        hit_stop_frames: effTier === "T1_DROP" && !singleShot ? 1 : 0,
        zoom_punch_scale: effTier === "T1_DROP" ? 1.14 : (shouldCut ? (isFastSection ? 1.09 : 1.05) : 1.045),
        shake_amp_px: effTier === "T1_DROP" ? 13 : (shouldCut ? (isFastSection ? 8 : 4) : 4),
        blur_peak: shouldCut ? (effTier === "T1_DROP" ? 0.65 : (isFastSection ? 0.45 : 0.22)) : 0.14,
        blur_half_life_ms: 105,
        rgb_ca_px: effTier === "T1_DROP" ? 6 : (shouldCut && isFastSection ? 3.5 : 1.5),
      },
    });
  }

  return {
    schema_version: "beatmap_v2",
    style: styleSlug,
    single_shot: singleShot,
    seed,
    audio: Object.assign({}, analysis.audio, { target_fps: fps }),
    tempo: analysis.tempo,
    choreography_config: {
      timing_school: timingSchool,
      single_shot: singleShot,
      cut_lead_ms: cutLeadMs,
      anticipation_window_ms: 85,
      decay_window_ms: 165,
      max_consecutive_1beat_cuts: profile.maxConsec1Beat,
      max_flashes_per_4beats: profile.flashCap4Beats,
      protect_pauses: true,
    },
    structure: sections,
    pauses,
    primary_drop: primary,
    transients,
    drops,
    beats,
    events,
  };
}

// ---------------------------------------------------------------------------
// FFmpeg Mastering & Automated Render QA (Contact Sheets + Cut Strips)
// ---------------------------------------------------------------------------

function parseFrac(str) {
  const s = String(str || "0");
  const m = s.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (m) {
    const den = Number(m[2]);
    return den > 0 ? Number(m[1]) / den : 0;
  }
  return Number(s) || 0;
}

function validateRender(videoPath, opts = {}) {
  const absVid = path.resolve(videoPath);
  if (!fs.existsSync(absVid)) throw new Error(`Rendered video not found: ${absVid}`);
  const outDir = path.resolve(opts.outDir || path.join(path.dirname(absVid), "qa"));
  fs.mkdirSync(outDir, { recursive: true });
  const ffprobeBin = resolveMediaBinary("ffprobe");
  const ffmpegBin = resolveMediaBinary("ffmpeg");

  const probe = spawnSync(
    ffprobeBin,
    ["-v", "error", "-show_format", "-show_streams", "-print_format", "json", absVid],
    { encoding: "utf8", windowsHide: true }
  );
  if (probe.error || probe.status !== 0) {
    throw new Error(`ffprobe failed: ${probe.error ? probe.error.message : probe.stderr}`);
  }
  const meta = JSON.parse(probe.stdout || "{}");
  const streams = Array.isArray(meta.streams) ? meta.streams : [];
  const vStream = streams.find((s) => s.codec_type === "video") || null;
  const aStream = streams.find((s) => s.codec_type === "audio") || null;

  const rFps = vStream ? parseFrac(vStream.r_frame_rate) : 0;
  const avgFps = vStream ? parseFrac(vStream.avg_frame_rate) : 0;
  const isCfr = rFps > 0 && Math.abs(rFps - avgFps) <= 0.35;
  const durationSec = Number((meta.format && meta.format.duration) || (vStream && vStream.duration) || 0);

  const issues = [];
  // Audio RMS / Peak check
  let audioPeakDb = null;
  let audioRmsDb = null;
  if (aStream) {
    const aRes = spawnSync(
      ffmpegBin,
      ["-v", "info", "-nostats", "-i", absVid, "-map", "0:a:0", "-vn", "-af", "astats=metadata=0:reset=0", "-f", "null", "-"],
      { encoding: "utf8", windowsHide: true }
    );
    if (aRes.error || aRes.status !== 0) issues.push("FFmpeg audio scan failed");
    const txt = String(aRes.stderr || "");
    const peakMatches = Array.from(txt.matchAll(/Peak level dB:\s*(-?\d+(?:\.\d+)?)/g));
    const rmsMatches = Array.from(txt.matchAll(/RMS level dB:\s*(-?\d+(?:\.\d+)?)/g));
    if (peakMatches.length > 0) audioPeakDb = Number(peakMatches[peakMatches.length - 1][1]);
    if (rmsMatches.length > 0) audioRmsDb = Number(rmsMatches[rmsMatches.length - 1][1]);
    if (/RMS level dB:\s*-inf/i.test(txt.split(/\bOverall\b/i).pop() || "")) {
      issues.push("Audio stream is silent (-inf dBFS)");
    } else if (audioRmsDb === null || audioPeakDb === null) issues.push("Missing audio level measurements");
  }

  // Blackdetect & Freezedetect audit (handles both closed and unclosed end-of-file intervals!)
  const vfRes = spawnSync(
    ffmpegBin,
    ["-v", "info", "-i", absVid, "-vf", "blackdetect=d=0.12:pix_th=0.05,freezedetect=n=0.002:d=0.5", "-an", "-f", "null", "-"],
    { encoding: "utf8", windowsHide: true }
  );
  if (vfRes.error || vfRes.status !== 0) {
    issues.push(`FFmpeg black/freeze scan failed (code ${vfRes.status})`);
  }
  const vfLog = String(vfRes.stderr || "");
  const blackRuns = Array.from(vfLog.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)/g)).map((m) => ({
    start_sec: Number(m[1]),
    end_sec: Number(m[2]),
    duration_sec: Number(m[3]),
  }));
  // Parse freeze intervals including unclosed trailing freeze_start without freeze_end
  const freezeRuns = [];
  const freezeTokens = Array.from(vfLog.matchAll(/(freeze_start|freeze_duration|freeze_end):\s*([\d.]+)/g));
  let curFreezeStart = null;
  for (const tok of freezeTokens) {
    const kind = tok[1];
    const val = Number(tok[2]);
    if (kind === "freeze_start") {
      if (curFreezeStart !== null && durationSec > curFreezeStart) {
        freezeRuns.push({ start_sec: curFreezeStart, duration_sec: roundNum(durationSec - curFreezeStart, 3) });
      }
      curFreezeStart = val;
    } else if (kind === "freeze_duration" && curFreezeStart !== null) {
      freezeRuns.push({ start_sec: curFreezeStart, duration_sec: val });
      curFreezeStart = null;
    }
  }
  if (curFreezeStart !== null && durationSec > curFreezeStart) {
    freezeRuns.push({ start_sec: curFreezeStart, duration_sec: roundNum(durationSec - curFreezeStart, 3), unclosed: true });
  }

  // Generate 4x4 overview_qa.jpg contact sheet (verify exit status & output file!)
  const overviewPath = path.join(outDir, "overview_qa.jpg");
  const sampleFps = durationSec > 0.2 ? 16 / durationSec : 4;
  const ovRes = spawnSync(
    ffmpegBin,
    [
      "-y", "-v", "error", "-i", absVid,
      "-vf", `fps=${sampleFps.toFixed(4)},scale=320:-2,tile=4x4:padding=4:margin=4:color=black`,
      "-frames:v", "1", "-q:v", "3", overviewPath,
    ],
    { encoding: "utf8", windowsHide: true }
  );
  if (ovRes.error || ovRes.status !== 0 || !fs.existsSync(overviewPath)) {
    issues.push(`Failed to generate overview_qa.jpg (${ovRes.stderr ? ovRes.stderr.trim() : "ffmpeg error"})`);
  }

  // Helper for frame-select contact sheets compatible with FFmpeg 5..9+
  const renderSelectedSheet = (frameList, cols, rows, outPath) => {
    const expr = frameList.map((f) => `eq(n\\,${f})`).join("+");
    let res = spawnSync(
      ffmpegBin,
      [
        "-y", "-v", "error", "-i", absVid,
        "-vf", `select=${expr},scale=280:-2,tile=${cols}x${rows}:padding=3:margin=4:color=0x111111`,
        "-fps_mode", "vfr", "-frames:v", "1", "-q:v", "3", outPath,
      ],
      { encoding: "utf8", windowsHide: true }
    );
    if (res.status !== 0 || !fs.existsSync(outPath)) {
      res = spawnSync(
        ffmpegBin,
        [
          "-y", "-v", "error", "-i", absVid,
          "-vf", `select=${expr},scale=280:-2,tile=${cols}x${rows}:padding=3:margin=4:color=0x111111`,
          "-vsync", "0", "-frames:v", "1", "-q:v", "3", outPath,
        ],
        { encoding: "utf8", windowsHide: true }
      );
    }
    return res.status === 0 && fs.existsSync(outPath);
  };

  // Generate cut_verify.jpg ([cut-1, cut, cut+1] per sampled cut) OR key_poses_qa.jpg for 0-cut / S8 scenes!
  let cutVerifyPath = null;
  let keyPosesPath = null;
  let sampledCuts = 0;
  let bm = null;
  const totalEstFrames = Math.max(1, Math.round(durationSec * (rFps || 30)));
  if (opts.beatmapPath && !fs.existsSync(path.resolve(opts.beatmapPath))) issues.push("Requested beatmap not found");
  if (opts.beatmapPath && fs.existsSync(path.resolve(opts.beatmapPath))) {
    bm = JSON.parse(fs.readFileSync(path.resolve(opts.beatmapPath), "utf8"));
    const target = Number(bm.audio?.target_fps);
    if (target > 0 && Math.abs(target - avgFps) > 0.05) issues.push(`Beatmap FPS mismatch: expected ${target}, got ${avgFps}`);
    const expectedSec = Number(bm.audio?.duration_sec);
    const actualSec = Number(vStream?.duration) || durationSec;
    if (expectedSec > 0 && Math.abs(expectedSec - actualSec) > Math.max(0.08, 2 / (avgFps || 30))) {
      issues.push(`Timeline duration mismatch: expected ${expectedSec}s, got ${actualSec}s`);
    }
    const cutEvents = (bm.events || []).filter((e) => e.action === "cut" && Number.isFinite(e.visual_frame));
    const outOfRangeCuts = [];
    const validCutEvents = [];
    for (let i = 0; i < cutEvents.length; i += 1) {
      const vf = Math.round(cutEvents[i].visual_frame);
      if (vf < 0 || vf >= totalEstFrames) {
        outOfRangeCuts.push(vf);
      } else {
        validCutEvents.push(vf);
      }
    }
    if (outOfRangeCuts.length > 0) {
      issues.push(`Cut frame(s) out of video range [0..${Math.max(0, totalEstFrames - 1)}]: ${outOfRangeCuts.slice(0, 6).join(", ")}`);
    }
    const maxCuts = Math.min(12, validCutEvents.length);
    if (maxCuts > 0) {
      // Stratify sampled cuts evenly across the full video (start, middle, end) instead of only the first 12
      const selectedFrames = [];
      for (let i = 0; i < maxCuts; i += 1) {
        const idx = maxCuts === validCutEvents.length
          ? i
          : Math.min(validCutEvents.length - 1, Math.round((i * (validCutEvents.length - 1)) / Math.max(1, maxCuts - 1)));
        const f = clamp(validCutEvents[idx], 1, Math.max(1, totalEstFrames - 2));
        selectedFrames.push(f - 1, f, f + 1);
      }
      sampledCuts = maxCuts;
      cutVerifyPath = path.join(outDir, "cut_verify.jpg");
      if (!renderSelectedSheet(selectedFrames, 3, maxCuts, cutVerifyPath)) {
        issues.push("Failed to generate cut_verify.jpg");
        cutVerifyPath = null;
      }
    }
  }

  // Always emit key_poses_qa.jpg when there are 0 cuts (e.g. S8 puppet-headbop) or when requested
  if (sampledCuts === 0 || opts.keyPoses) {
    const fpsEff = rFps || 30;
    const dropSec = (bm && bm.primary_drop && Number.isFinite(bm.primary_drop.time))
      ? bm.primary_drop.time
      : durationSec * 0.5;
    const poseTimes = [
      Math.min(durationSec * 0.12, 0.5),
      Math.max(0.05, dropSec - 0.08),
      clamp(dropSec, 0.05, Math.max(0.05, durationSec - 0.1)),
      clamp(dropSec + 0.12, 0.05, Math.max(0.05, durationSec - 0.08)),
      clamp(dropSec + (durationSec - dropSec) * 0.45, 0.05, Math.max(0.05, durationSec - 0.06)),
      Math.max(0.05, durationSec - 0.25),
    ];
    const poseFrames = Array.from(new Set(poseTimes.map((t) => clamp(Math.round(t * fpsEff), 0, Math.max(0, totalEstFrames - 1))))).sort((a, b) => a - b);
    while (poseFrames.length < 6 && totalEstFrames > 6) {
      const candidate = clamp(Math.round((poseFrames.length / 6) * (totalEstFrames - 1)), 0, totalEstFrames - 1);
      if (!poseFrames.includes(candidate)) poseFrames.push(candidate);
      else break;
    }
    if (poseFrames.length >= 2) {
      const cols = Math.min(3, poseFrames.length);
      const rows = Math.ceil(poseFrames.length / cols);
      keyPosesPath = path.join(outDir, "key_poses_qa.jpg");
      if (!renderSelectedSheet(poseFrames, cols, rows, keyPosesPath)) {
        issues.push("Failed to generate key_poses_qa.jpg");
        keyPosesPath = null;
      }
    }
  }

  // Evaluate black_runs strictly against planned blackouts (a completely black video MUST FAIL!)
  const allowedBlackouts = Array.isArray(opts.allowedBlackouts)
    ? opts.allowedBlackouts
    : (bm && Array.isArray(bm.allowed_blackouts) ? bm.allowed_blackouts : []);
  const isAllowedBlackRun = (br) => {
    // Allow explicit planned blackouts
    if (allowedBlackouts.some((a) => br.start_sec >= a.start_sec - 0.15 && br.end_sec <= a.end_sec + 0.15)) {
      return true;
    }
    // Allow brief intro/outro fades (<= 0.65s) strictly at start/end of file
    if (br.duration_sec <= 0.65 && (br.start_sec <= 0.1 || br.end_sec >= durationSec - 0.15)) {
      return true;
    }
    // Allow intentional brief dramatic dip (<= 0.35s) if total video is mostly non-black
    return false;
  };

  const totalBlackSec = blackRuns.reduce((acc, b) => acc + (b.duration_sec || 0), 0);
  const blackRatio = durationSec > 0 ? totalBlackSec / durationSec : 0;
  const unexpectedBlackRuns = blackRuns.filter((br) => !isAllowedBlackRun(br) && br.duration_sec >= 0.35);

  if (!vStream) issues.push("Missing video stream");
  if (!isCfr) issues.push(`Variable framerate detected (r_fps=${roundNum(rFps, 2)}, avg_fps=${roundNum(avgFps, 2)})`);
  if (vStream && vStream.pix_fmt && vStream.pix_fmt !== "yuv420p" && !(vStream.codec_name === "prores" && vStream.pix_fmt === "yuv422p10le")) {
    issues.push(`Non-universal pixel format: ${vStream.pix_fmt} (expected yuv420p for social/web delivery)`);
  }
  if (blackRatio >= 0.5) {
    issues.push(`Video is predominantly black (${Math.round(blackRatio * 100)}% black frames, ${roundNum(totalBlackSec, 2)}s / ${roundNum(durationSec, 2)}s)`);
  } else if (unexpectedBlackRuns.length > 0) {
    issues.push(`Unexpected black interval(s) detected: ${unexpectedBlackRuns.map((b) => `${b.start_sec}s-${b.end_sec}s (${b.duration_sec}s)`).join(", ")}`);
  }
  if (!aStream) issues.push("Missing audio stream");
  if (audioPeakDb !== null && audioPeakDb > -0.1) issues.push(`Audio clipping risk (peak ${audioPeakDb} dBFS)`);
  if (audioRmsDb !== null && audioRmsDb < -55) issues.push(`Audio appears near-silent (RMS ${audioRmsDb} dBFS)`);
  if (freezeRuns.some((fr) => fr.start_sec < durationSec * 0.85)) {
    issues.push(`Unintended >=500ms freeze detected before outro (${freezeRuns.length} run(s))`);
  }

  const technicalOk = issues.length === 0;
  const report = {
    schema_version: "rudex_qa_v2",
    ok: technicalOk,
    technical_ok: technicalOk,
    visual_qa_required: true,
    videoPath: absVid,
    video: vStream ? {
      codec: vStream.codec_name,
      width: Number(vStream.width),
      height: Number(vStream.height),
      pix_fmt: vStream.pix_fmt,
      r_fps: roundNum(rFps, 3),
      avg_fps: roundNum(avgFps, 3),
      is_cfr: isCfr,
      duration_sec: roundNum(durationSec, 3),
    } : null,
    audio: aStream ? {
      codec: aStream.codec_name,
      sample_rate: Number(aStream.sample_rate),
      channels: Number(aStream.channels),
      rms_db: audioRmsDb,
      peak_db: audioPeakDb,
    } : null,
    black_runs: blackRuns,
    black_ratio: roundNum(blackRatio, 3),
    freeze_runs: freezeRuns,
    sampled_cuts: sampledCuts,
    sheets: {
      overview: fs.existsSync(overviewPath) ? overviewPath : null,
      cut_verify: cutVerifyPath,
      key_poses: keyPosesPath,
    },
    issues,
  };

  const reportPath = path.join(outDir, "qa_report.json");
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  return { report, reportPath };
}

function masterFfmpeg(inPath, outPath, opts = {}) {
  const absIn = path.resolve(inPath);
  const absOut = path.resolve(outPath);
  if (isSameResolvedPath(absIn, absOut)) {
    throw new RangeError(`Refusing to overwrite input video file with master-ffmpeg output: ${absIn}`);
  }

  const vfParts = [];
  if (opts.fps !== undefined) {
    const fpsNum = Number(opts.fps);
    if (!Number.isFinite(fpsNum) || fpsNum <= 0 || fpsNum > 240) {
      throw new RangeError(`Invalid --fps value: ${opts.fps}`);
    }
    vfParts.push(`fps=${fpsNum}`);
  }
  const ASPECT_DIMS = {
    "9:16": [1080, 1920],
    "1:1": [1080, 1080],
    "16:9": [1920, 1080],
    "4:5": [1080, 1350],
    "4:3": [1440, 1080],
    "3:4": [1080, 1440],
  };
  if (opts.aspect !== undefined && opts.aspect !== "" && opts.aspect !== "source") {
    const dims = ASPECT_DIMS[String(opts.aspect).trim()];
    if (!dims) {
      throw new RangeError(`Unsupported --aspect "${opts.aspect}" (supported: ${Object.keys(ASPECT_DIMS).join(", ")})`);
    }
    const [tw, th] = dims;
    vfParts.push(`scale=${tw}:${th}:force_original_aspect_ratio=increase:flags=lanczos,crop=${tw}:${th},setsar=1`);
  }
  if (opts.grain !== undefined && opts.grain !== false && opts.grain !== "") {
    const grainNum = Number(opts.grain);
    if (!Number.isFinite(grainNum) || grainNum < 0 || grainNum > 100) {
      throw new RangeError(`Invalid --grain value (expected 0..100): ${opts.grain}`);
    }
    if (grainNum > 0) {
      vfParts.push(`noise=alls=${Math.round(grainNum)}:allf=t+u`);
    }
  }
  if (!opts.prores) vfParts.push("scale=in_range=auto:out_range=tv,format=yuv420p");

  const args = ["-y", "-v", "error", "-i", absIn];
  if (vfParts.length > 0) args.push("-vf", vfParts.join(","));
  if (opts.loudnorm) {
    args.push("-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000");
  }

  if (opts.prores) {
    args.push("-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le", "-c:a", "pcm_s16le");
  } else {
    let crf = "17";
    if (opts.crf !== undefined) {
      const crfNum = Number(opts.crf);
      if (!Number.isFinite(crfNum) || crfNum < 0 || crfNum > 51) {
        throw new RangeError(`Invalid --crf value (expected 0..51): ${opts.crf}`);
      }
      crf = String(Math.round(crfNum));
    }
    args.push("-c:v", "libx264", "-preset", "slow", "-crf", crf, "-pix_fmt", "yuv420p", "-color_range", "tv", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "192k");
  }
  args.push(absOut);
  if (!fs.existsSync(absIn)) {
    throw new Error(`Input video not found: ${absIn}`);
  }
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  const res = spawnSync(resolveMediaBinary("ffmpeg"), args, { encoding: "utf8", windowsHide: true });
  if (res.error || res.status !== 0) {
    throw new Error(`FFmpeg master failed: ${res.error ? res.error.message : res.stderr}`);
  }
  return { ok: true, outPath: absOut };
}

// ---------------------------------------------------------------------------
// CLI Runner & CapCut / AE Bridge
// ---------------------------------------------------------------------------

const CLI_BOOLEAN_FLAGS = new Set([
  "loudnorm",
  "prores",
  "key-poses",
  "single-shot",
  "allow-cuts",
  "overwrite",
  "allow-missing-media",
  "help",
  "version",
]);

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq > 0) {
        flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        if (CLI_BOOLEAN_FLAGS.has(key)) {
          flags[key] = true;
        } else {
          const next = argv[i + 1];
          if (next !== undefined && (!next.startsWith("-") || /^-\d/.test(next))) {
            flags[key] = next;
            i += 1;
          } else {
            flags[key] = true;
          }
        }
      }
    } else if (a === "-o" && argv[i + 1]) {
      flags.out = argv[i + 1];
      i += 1;
    } else {
      pos.push(a);
    }
  }
  return { pos, flags };
}

function forwardToRudexMotion(subCmd, rawArgs) {
  const motionScript = path.resolve(__dirname, "..", "..", "rudex-pc", "scripts", "rudex-motion.js");
  if (!fs.existsSync(motionScript)) {
    throw new Error(`Rudex motion bridge not found at ${motionScript}`);
  }
  const res = spawnSync(process.execPath, [motionScript, subCmd, ...rawArgs], {
    stdio: "inherit",
    windowsHide: true,
  });
  const exitCode = (res.error || res.signal) ? 1 : (typeof res.status === "number" ? res.status : 1);
  process.exit(exitCode);
}

function main() {
  const rawArgv = process.argv.slice(2);
  const cmd = rawArgv[0] || "";

  if (cmd === "export-capcut" || cmd === "export-ae") {
    forwardToRudexMotion(cmd, rawArgv.slice(1));
    return;
  }

  const { pos, flags } = parseArgs(rawArgv);

  if (!cmd || cmd === "help" || flags.help) {
    console.log([
      "Rudex Edit — Beatmap v2 Audio DSP, FFmpeg Master & QA CLI (zero npm/Python deps)",
      "",
      "Usage:",
      "  node rudex-edit-cli.js analyze-audio <audio-or-video> -o <analysis.json> [--fps 60] [--wav-out track.wav] [--drop-sec 9.19]",
      "  node rudex-edit-cli.js generate-beatmap <analysis.json> -o <beatmap.json> [--fps 60] [--style puppet-headbop] [--school A|B|C|D|E] [--seed 42] [--allow-cuts] [--single-shot] [--drop-sec 9.19]",
      "  node rudex-edit-cli.js validate-render <video.mp4> [--beatmap beatmap.json] [--out-dir qa] [--key-poses]",
      "  node rudex-edit-cli.js master-ffmpeg <in.mp4> -o <out.mp4> [--fps 60] [--loudnorm] [--crf 17] [--aspect 9:16] [--grain 6] [--prores]",
      "  node rudex-edit-cli.js export-capcut [...args forwarded to rudex-motion.js]",
      "  node rudex-edit-cli.js export-ae [...args forwarded to rudex-motion.js]",
    ].join("\n"));
    return;
  }

  if (cmd === "analyze-audio") {
    const input = pos[1];
    if (!input) throw new Error("Usage: analyze-audio <input> -o <analysis.json>");
    const fps = flags.fps ? Number(flags.fps) : 60;
    const decoded = decodeAudioToMonoFloat(input, flags["wav-out"] || "");
    const analysis = analyzeSamples(decoded.samples, decoded.sampleRate, fps, {
      manualDropSec: flags["drop-sec"] !== undefined ? Number(flags["drop-sec"]) : undefined,
    });
    const outPath = flags.out || pos[2];
    if (outPath) {
      const absOut = path.resolve(outPath);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, JSON.stringify(analysis, null, 2) + "\n", "utf8");
    }
    console.log(JSON.stringify({
      ok: true,
      out: outPath ? path.resolve(outPath) : null,
      bpm: analysis.tempo.bpm,
      sync_mode: analysis.tempo.sync_mode,
      confidence: analysis.tempo.confidence,
      primary_driver_band: analysis.audio.primary_driver_band,
      beats: analysis.beats.length,
      primary_drop: analysis.primary_drop,
      drop_candidates: analysis.drop_candidates.length,
      drops: analysis.drops.length,
      pauses: analysis.pauses.length,
    }, null, 2));
    return;
  }

  if (cmd === "generate-beatmap") {
    const inJson = pos[1];
    if (!inJson) throw new Error("Usage: generate-beatmap <analysis.json> -o <beatmap.json>");
    const analysis = JSON.parse(fs.readFileSync(path.resolve(inJson), "utf8"));
    const beatmap = generateBeatmapV2(analysis, {
      manualDropSec: flags["drop-sec"] === undefined ? undefined : Number(flags["drop-sec"]),
      fps: flags.fps ? Number(flags.fps) : undefined,
      style: flags.style || "kinetic-flow",
      school: flags.school || undefined,
      seed: flags.seed !== undefined ? Number(flags.seed) : 42,
      allowCuts: Boolean(flags["allow-cuts"]),
      singleShot: flags["single-shot"] !== undefined ? Boolean(flags["single-shot"]) : undefined,
    });
    const outPath = flags.out || pos[2];
    if (outPath) {
      const absOut = path.resolve(outPath);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, JSON.stringify(beatmap, null, 2) + "\n", "utf8");
    }
    const cutCount = beatmap.events.filter((e) => e.action === "cut").length;
    const intraCount = beatmap.events.filter((e) => e.action === "intra_shot_hit").length;
    console.log(JSON.stringify({
      ok: true,
      out: outPath ? path.resolve(outPath) : null,
      style: beatmap.style,
      school: beatmap.choreography_config.timing_school,
      single_shot: beatmap.choreography_config.single_shot,
      bpm: beatmap.tempo.bpm,
      primary_drop: beatmap.primary_drop,
      events: beatmap.events.length,
      cuts: cutCount,
      intra_shot_hits: intraCount,
    }, null, 2));
    return;
  }

  if (cmd === "validate-render") {
    const video = pos[1];
    if (!video) throw new Error("Usage: validate-render <video.mp4> [--beatmap beatmap.json] [--out-dir qa] [--key-poses]");
    const { report, reportPath } = validateRender(video, {
      beatmapPath: flags.beatmap || "",
      outDir: flags["out-dir"] || flags.out || "",
      keyPoses: Boolean(flags["key-poses"]),
    });
    console.log(JSON.stringify({ reportPath, ...report }, null, 2));
    if (!report.ok) process.exitCode = 2;
    return;
  }

  if (cmd === "master-ffmpeg") {
    const inVid = pos[1];
    const outVid = flags.out || pos[2];
    if (!inVid || !outVid) throw new Error("Usage: master-ffmpeg <in.mp4> -o <out.mp4>");
    const res = masterFfmpeg(inVid, outVid, {
      fps: flags.fps ? Number(flags.fps) : undefined,
      loudnorm: Boolean(flags.loudnorm),
      crf: flags.crf,
      aspect: flags.aspect,
      grain: flags.grain,
      prores: Boolean(flags.prores),
    });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  throw new Error(`Unknown subcommand: ${cmd}`);
}

module.exports = {
  STYLE_PROFILES,
  VALID_SCHOOLS,
  SAMPLE_RATE,
  readPcmWavMono,
  writePcm16Wav,
  analyzeSamples,
  estimateTempoFromEnv,
  generateBeatmapV2,
  validateRender,
  masterFfmpeg,
};

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(`[rudex-edit-cli] ${err && err.message ? err.message : String(err)}`);
    process.exit(1);
  }
}
