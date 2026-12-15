/**
 * FPS-agnostic timing math, measured ERP envelopes, cubic-bezier solver,
 * resolution scaling, and pure Beatmap v2 query helpers.
 *
 * Engineering Contract:
 *   ALL durations, attack/decay half-lives, and trigger windows are in milliseconds (ms).
 *   Never hardcode frame counts!
 */

import type {
  AccentTier,
  ActiveBeatEvent,
  BandEnergy,
  BeatEvent,
  BeatMarker,
  BeatSyncState,
  BeatmapV2,
  FrequencyBand,
  PauseRange,
  SectionMarker,
  TierImpulses,
  TimingSchool,
} from './types.ts';

/** Canonical corpus ERP half-lives in ms (audio_sync_master.md §3.6). */
export const ERP_HALF_LIVES_MS = {
  flash: 25,
  chromaticAberration: 60,
  cameraRecoil: 65,
  motionBlur: 105,
  beatPulse: 95,
  downbeatPulse: 130,
} as const;

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Convert integer/fractional frame to wall-clock milliseconds. */
export function framesToMs(frame: number, fps: number): number {
  if (fps <= 0) return 0;
  return (frame / fps) * 1000;
}

/** Convert milliseconds to floating-point frame offset. */
export function msToFramesFloat(ms: number, fps: number): number {
  if (fps <= 0) return 0;
  return (ms * fps) / 1000;
}

/** Convert duration in milliseconds to integer frames (minimum 1 for positive durations). */
export function msToFrames(ms: number, fps: number): number {
  if (ms <= 0 || fps <= 0) return 0;
  return Math.max(1, Math.round((ms * fps) / 1000));
}

/**
 * Scale a pixel value authored at 1080p reference minor-axis to arbitrary resolution & aspect ratio
 * (1:1, 9:16, 16:9, 4:3, 4K, 576p, etc.).
 */
export function scaleByViewport(
  pxAt1080: number,
  width: number,
  height: number
): number {
  const minorAxis = Math.max(1, Math.min(width, height));
  return pxAt1080 * (minorAxis / 1080);
}

// ---------------------------------------------------------------------------
// Easing Curves (pure, clamped to [0, 1] input)
// ---------------------------------------------------------------------------

const EXPO_NORM = 1 - Math.pow(2, -10);

export function easeOutExpo(t: number): number {
  const u = clamp(t, 0, 1);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return (1 - Math.pow(2, -10 * u)) / EXPO_NORM;
}

export function easeInExpo(t: number): number {
  const u = clamp(t, 0, 1);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return (Math.pow(2, 10 * (u - 1)) - Math.pow(2, -10)) / EXPO_NORM;
}

export function easeInOutExpo(t: number): number {
  const u = clamp(t, 0, 1);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  return u < 0.5
    ? ((Math.pow(2, 20 * u - 10) - Math.pow(2, -10)) / EXPO_NORM) / 2
    : 1 - ((Math.pow(2, -20 * u + 10) - Math.pow(2, -10)) / EXPO_NORM) / 2;
}

export function easeOutQuart(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 4);
}

export function easeInQuart(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u * u;
}

export function easeInOutQuart(t: number): number {
  const u = clamp(t, 0, 1);
  return u < 0.5 ? 8 * u * u * u * u : 1 - Math.pow(-2 * u + 2, 4) / 2;
}

export function easeOutQuint(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 5);
}

export function easeOutBack(t: number, overshoot = 1.70158): number {
  const u = clamp(t, 0, 1);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + overshoot * Math.pow(u - 1, 2);
}

/**
 * Exact CSS-compatible cubic-bezier(x1, y1, x2, y2) evaluator using Newton-Raphson + bisection.
 */
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): (t: number) => number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number) => ((ay * u + by) * u + cy) * u;
  const sampleDerivX = (u: number) => (3 * ax * u + 2 * bx) * u + cx;

  return (t: number): number => {
    const x = clamp(t, 0, 1);
    if (x <= 0) return 0;
    if (x >= 1) return 1;

    // Newton-Raphson first
    let u = x;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(u) - x;
      if (Math.abs(err) < 1e-6) return sampleY(u);
      const d = sampleDerivX(u);
      if (Math.abs(d) < 1e-6) break;
      u -= err / d;
    }

    // Fallback bisection for extreme curves
    let lo = 0;
    let hi = 1;
    u = x;
    for (let i = 0; i < 16; i++) {
      const val = sampleX(u);
      if (Math.abs(val - x) < 1e-6) break;
      if (x > val) lo = u;
      else hi = u;
      u = 0.5 * (lo + hi);
    }
    return sampleY(u);
  };
}

/** Corpus whip/recoil easing: cubic-bezier(0.16, 1, 0.3, 1). */
export const easeRecoilOut = cubicBezier(0.16, 1, 0.3, 1);

// ---------------------------------------------------------------------------
// Envelopes (100% ms-based, FPS-invariant)
// ---------------------------------------------------------------------------

/**
 * Pure half-life exponential decay: 1.0 at dtMs = 0, 0.5 at dtMs = halfLifeMs, 0 for dtMs < 0.
 */
export function expDecay(dtMs: number, halfLifeMs: number): number {
  if (dtMs < 0) return 0;
  if (halfLifeMs <= 0) return dtMs === 0 ? 1 : 0;
  return Math.pow(2, -dtMs / halfLifeMs);
}

/**
 * Three-stage attack-hold-decay envelope starting at dtMs = 0:
 *   [0, attackMs]: easeInExpo ramp 0 -> 1
 *   [attackMs, attackMs + holdMs]: 1
 *   [attackMs + holdMs, attackMs + holdMs + decayMs]: (1 - easeOutExpo) decay 1 -> 0
 */
export function attackDecayEnvelope(
  dtMs: number,
  attackMs: number,
  holdMs: number,
  decayMs: number
): number {
  if (dtMs < 0) return 0;
  const a = Math.max(0, attackMs);
  const h = Math.max(0, holdMs);
  const d = Math.max(0, decayMs);

  if (a > 0 && dtMs < a) {
    return easeInExpo(dtMs / a);
  }
  if (dtMs <= a + h) {
    return 1;
  }
  if (d <= 0) {
    return 0;
  }
  const decayElapsed = dtMs - (a + h);
  if (decayElapsed >= d) return 0;
  return 1 - easeOutExpo(decayElapsed / d);
}

/**
 * Asymmetric cut envelope centered on impact time (`dtMs = 0`):
 * Matches corpus ERP 1.75:1 post-heavy ratio (-80ms easeInExpo -> 0ms peak -> +140ms easeOutExpo).
 */
export function asymmetricCutEnvelope(
  dtMs: number,
  preMs = 80,
  postMs = 140
): number {
  if (dtMs < 0) {
    if (preMs <= 0 || dtMs < -preMs) return 0;
    return easeInExpo(1 + dtMs / preMs);
  }
  if (postMs <= 0) return dtMs === 0 ? 1 : 0;
  if (dtMs >= postMs) return 0;
  return 1 - easeOutExpo(dtMs / postMs);
}

/**
 * Accelerated beat-jump timeline mapping:
 * Advances source/visual clock smoothly while adding discrete `jumpSec` leaps per passed beat.
 */
export function acceleratedTime(
  frame: number,
  fps: number,
  passedBeats: number,
  jumpSec: number
): number {
  const baseSec = fps > 0 ? frame / fps : 0;
  return baseSec + Math.max(0, passedBeats) * jumpSec;
}

// ---------------------------------------------------------------------------
// Beatmap v2 Pure Query Helpers (FPS-invariant: evaluates on timeMs)
// ---------------------------------------------------------------------------

/**
 * Compute an event's FPS-invariant visual impact time in milliseconds.
 * Uses `audio_time * 1000` adjusted by timing school lead offset so the exact same
 * Beatmap v2 JSON produces identical physical timing at 24/30/59.94/60/120 fps!
 */
export function getEventImpactTimeMs(
  event: BeatEvent,
  beatmap?: BeatmapV2,
  timingSchoolOverride?: TimingSchool
): number {
  const school =
    timingSchoolOverride ??
    beatmap?.choreography_config?.timing_school ??
    'A_PREBEAT_ANTICIPATION';
  const configuredLead = beatmap?.choreography_config?.cut_lead_ms;
  const defaultLead = school === 'A_PREBEAT_ANTICIPATION' ? -16 : 0;
  const leadMs = configuredLead ?? defaultLead;
  return Math.max(0, event.audio_time * 1000 + leadMs);
}

/**
 * Check if `timeMs` falls inside a protected musical pause / micro-silence.
 */
export function isInsidePause(
  timeMs: number,
  beatmap: BeatmapV2,
  marginMs = 0
): { inPause: boolean; pause: PauseRange | null; progress: number } {
  for (const pause of beatmap.pauses) {
    const startMs = pause.start_sec * 1000 + marginMs;
    const endMs = pause.end_sec * 1000 - marginMs;
    if (endMs > startMs && timeMs >= startMs && timeMs <= endMs) {
      const fullDur = Math.max(1, (pause.end_sec - pause.start_sec) * 1000);
      const progress = clamp((timeMs - pause.start_sec * 1000) / fullDur, 0, 1);
      return { inPause: true, pause, progress };
    }
  }
  return { inPause: false, pause: null, progress: 0 };
}

/**
 * Find the structural section active at `timeMs`.
 */
export function getSectionAtTime(
  timeMs: number,
  beatmap: BeatmapV2
): SectionMarker | null {
  const tSec = timeMs / 1000;
  for (const sec of beatmap.structure) {
    if (tSec >= sec.start_sec && tSec < sec.end_sec) {
      return sec;
    }
  }
  if (beatmap.structure.length > 0 && tSec >= beatmap.structure[beatmap.structure.length - 1].start_sec) {
    return beatmap.structure[beatmap.structure.length - 1];
  }
  return null;
}

/**
 * Find the active local BPM at `timeMs` (supports mid-track tempo switches like v05!).
 */
export function getBpmAtTime(timeMs: number, beatmap: BeatmapV2): number {
  const tSec = timeMs / 1000;
  const segments = beatmap.tempo.tempo_segments;
  if (segments && segments.length > 0) {
    for (const seg of segments) {
      if (tSec >= seg.start_sec && tSec <= seg.end_sec) {
        return seg.bpm;
      }
    }
  }
  return beatmap.tempo.bpm;
}

/**
 * Return all Beatmap v2 events whose anticipation/aftershock window covers `(frame, fps)`.
 */
export function getActiveEventsAtFrame(
  frame: number,
  fps: number,
  beatmap: BeatmapV2,
  windowPreMs?: number,
  windowPostMs?: number
): ActiveBeatEvent[] {
  const timeMs = framesToMs(frame, fps);
  const defaultPre =
    windowPreMs ?? beatmap.choreography_config?.anticipation_window_ms ?? 120;
  const defaultPost =
    windowPostMs ?? beatmap.choreography_config?.decay_window_ms ?? 260;

  const active: ActiveBeatEvent[] = [];
  for (const event of beatmap.events) {
    const impactTimeMs = getEventImpactTimeMs(event, beatmap);
    const dtMs = timeMs - impactTimeMs;
    const pre = Math.max(defaultPre, event.fx?.pre_anticipation_ms ?? 0);
    const post = Math.max(
      defaultPost,
      (event.fx?.blur_half_life_ms ?? ERP_HALF_LIVES_MS.motionBlur) * 3.5
    );
    if (dtMs >= -pre && dtMs <= post) {
      active.push({ event, impactTimeMs, dtMs });
    }
  }

  active.sort((a, b) => Math.abs(a.dtMs) - Math.abs(b.dtMs));
  return active;
}

const TIER_RANK: Record<AccentTier, number> = {
  T1_DROP: 4,
  T2_MAJOR: 3,
  T3_BEAT: 2,
  T4_SUB: 1,
};

function findLatestBeatAtTime(
  timeMs: number,
  beats: BeatMarker[]
): { current: BeatMarker | null; next: BeatMarker | null } {
  if (beats.length === 0) return { current: null, next: null };
  let lo = 0;
  let hi = beats.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (beats[mid].time * 1000 <= timeMs) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const current = idx >= 0 ? beats[idx] : null;
  const next = idx + 1 < beats.length ? beats[idx + 1] : null;
  return { current, next };
}

/**
 * Compute the complete, deterministic, FPS-invariant `BeatSyncState` for any `(frame, fps)`
 * directly from a `BeatmapV2` document.
 */
export function getBeatStateAtFrame(
  frame: number,
  fps: number,
  beatmap: BeatmapV2
): BeatSyncState {
  const timeMs = framesToMs(frame, fps);
  const timeSec = timeMs / 1000;
  const bpm = getBpmAtTime(timeMs, beatmap);
  const beatPeriodMs = bpm > 0 ? 60000 / bpm : beatmap.tempo.beat_period_ms || 500;

  const { current: currentBeat, next: nextBeat } = findLatestBeatAtTime(
    timeMs,
    beatmap.beats
  );

  let beatPhase = 0;
  if (currentBeat) {
    const beatStartMs = currentBeat.time * 1000;
    const period = nextBeat
      ? Math.max(1, nextBeat.time * 1000 - beatStartMs)
      : beatPeriodMs;
    beatPhase = clamp((timeMs - beatStartMs) / period, 0, 0.999999);
  } else if (beatPeriodMs > 0) {
    const phaseStartMs = (beatmap.tempo.phase_sec ?? 0) * 1000;
    const raw = (timeMs - phaseStartMs) / beatPeriodMs;
    beatPhase = raw - Math.floor(raw);
  }

  // Compute beat & downbeat impulses
  let beatPulse = 0;
  let downbeatPulse = 0;
  const tiers: TierImpulses = { t1: 0, t2: 0, t3: 0, t4: 0 };
  const bands: BandEnergy = {
    sub: 0,
    bass: 0,
    low_mid: 0,
    high_mid: 0,
    air: 0,
  };

  // Sample recent beats within 600ms for smooth beat/tier/band decay
  for (const beat of beatmap.beats) {
    const dt = timeMs - beat.time * 1000;
    if (dt < 0 || dt > 600) continue;
    const weight = clamp(beat.intensity ?? beat.strength ?? 0.8, 0.1, 1);
    const pulse = expDecay(dt, ERP_HALF_LIVES_MS.beatPulse) * weight;
    beatPulse = Math.max(beatPulse, pulse);
    if (beat.downbeat) {
      downbeatPulse = Math.max(
        downbeatPulse,
        expDecay(dt, ERP_HALF_LIVES_MS.downbeatPulse) * weight
      );
    }

    const tierDecay = expDecay(dt, 85) * weight;
    if (beat.tier === 'T1_DROP') tiers.t1 = Math.max(tiers.t1, tierDecay);
    else if (beat.tier === 'T2_MAJOR') tiers.t2 = Math.max(tiers.t2, tierDecay);
    else if (beat.tier === 'T3_BEAT') tiers.t3 = Math.max(tiers.t3, tierDecay);
    else tiers.t4 = Math.max(tiers.t4, tierDecay);

    const bandKey: FrequencyBand = beat.dominant_band ?? 'bass';
    bands[bandKey] = Math.max(bands[bandKey], tierDecay);
  }

  // Fold in choreographed Beatmap events (flashes, blur, CA, recoil, pre-dark-dip)
  const activeEvents = getActiveEventsAtFrame(frame, fps, beatmap);
  let flashEnvelope = 0;
  let blurEnvelope = 0;
  let caEnvelope = 0;
  let recoilEnvelope = 0;
  let preDarkDip = 0;
  let primaryEvent: ActiveBeatEvent | null = null;
  let bestScore = -1;

  for (const item of activeEvents) {
    const { event, dtMs } = item;
    const fx = event.fx;
    const preMs = Math.max(0, fx?.pre_anticipation_ms ?? 80);

    // Tier & band impulses from choreographed events (captures offbeat/transient events too!)
    if (dtMs >= 0) {
      const evEnv = expDecay(dtMs, 80);
      if (event.tier === 'T1_DROP') tiers.t1 = Math.max(tiers.t1, evEnv);
      else if (event.tier === 'T2_MAJOR') tiers.t2 = Math.max(tiers.t2, evEnv);
      else if (event.tier === 'T3_BEAT') tiers.t3 = Math.max(tiers.t3, evEnv);
      else tiers.t4 = Math.max(tiers.t4, evEnv);

      const bandKey: FrequencyBand = event.driver_band ?? 'bass';
      bands[bandKey] = Math.max(bands[bandKey], evEnv);
    }

    // Flash envelope (instant attack at dtMs = 0, ~25ms half-life)
    const flashPeak = clamp(fx?.flash_intensity ?? 0, 0, 1);
    if (flashPeak > 0 && dtMs >= 0) {
      const halfLife = fx?.flash_half_life_ms ?? ERP_HALF_LIVES_MS.flash;
      flashEnvelope = Math.max(flashEnvelope, flashPeak * expDecay(dtMs, halfLife));
    }

    // Pre-flash dark dip (School B / explicit pre_dark_dip_frames converted via target_fps or 33.3ms/f)
    const dipFrames = fx?.pre_dark_dip_frames ?? 0;
    if (dipFrames > 0) {
      const refFps = beatmap.audio?.target_fps || 60;
      const dipDurMs = (dipFrames / refFps) * 1000;
      if (dtMs >= -dipDurMs && dtMs < 0) {
        preDarkDip = Math.max(preDarkDip, 1);
      }
    }

    // Blur envelope (asymmetric: pre-anticipation easeInExpo -> post-hit expDecay ~105ms half-life)
    const blurPeak = clamp(fx?.blur_peak ?? 0, 0, 1);
    if (blurPeak > 0) {
      if (dtMs < 0 && preMs > 0 && dtMs >= -preMs) {
        blurEnvelope = Math.max(
          blurEnvelope,
          blurPeak * 0.72 * easeInExpo(1 + dtMs / preMs)
        );
      } else if (dtMs >= 0) {
        const halfLife = fx?.blur_half_life_ms ?? ERP_HALF_LIVES_MS.motionBlur;
        blurEnvelope = Math.max(blurEnvelope, blurPeak * expDecay(dtMs, halfLife));
      }
    }

    // Chromatic aberration envelope (peaks 0..+20ms, 60ms half-life)
    const caNorm = clamp((fx?.rgb_ca_px ?? 0) / 10, 0, 1.5);
    if (caNorm > 0) {
      if (dtMs < 0 && preMs > 0 && dtMs >= -preMs) {
        caEnvelope = Math.max(
          caEnvelope,
          caNorm * 0.6 * easeInExpo(1 + dtMs / preMs)
        );
      } else if (dtMs >= 0) {
        caEnvelope = Math.max(
          caEnvelope,
          caNorm * expDecay(dtMs, ERP_HALF_LIVES_MS.chromaticAberration)
        );
      }
    }

    // Camera recoil envelope (65ms half-life)
    const recoilStrength = Math.max(
      Math.abs((fx?.zoom_punch_scale ?? 1) - 1) * 5,
      (fx?.shake_amp_px ?? 0) / 14
    );
    if (recoilStrength > 0 && dtMs >= 0) {
      recoilEnvelope = Math.max(
        recoilEnvelope,
        clamp(recoilStrength, 0, 1.5) * expDecay(dtMs, ERP_HALF_LIVES_MS.cameraRecoil)
      );
    }

    const proximity = 1 / (1 + Math.abs(dtMs) / 40);
    const score = TIER_RANK[event.tier] * proximity;
    if (score > bestScore) {
      bestScore = score;
      primaryEvent = item;
    }
  }

  const pauseState = isInsidePause(timeMs, beatmap);
  const section = getSectionAtTime(timeMs, beatmap);

  return {
    frame,
    fps,
    timeMs,
    timeSec,
    bpm,
    beatPeriodMs,
    beatIndex: currentBeat?.index ?? -1,
    beatPhase,
    barPos: currentBeat?.bar_pos ?? 1,
    downbeatPulse: clamp(downbeatPulse, 0, 1),
    beatPulse: clamp(beatPulse, 0, 1),
    tiers: {
      t1: clamp(tiers.t1, 0, 1),
      t2: clamp(tiers.t2, 0, 1),
      t3: clamp(tiers.t3, 0, 1),
      t4: clamp(tiers.t4, 0, 1),
    },
    bands: {
      sub: clamp(bands.sub, 0, 1),
      bass: clamp(bands.bass, 0, 1),
      low_mid: clamp(bands.low_mid, 0, 1),
      high_mid: clamp(bands.high_mid, 0, 1),
      air: clamp(bands.air, 0, 1),
    },
    flashEnvelope: clamp(flashEnvelope, 0, 1),
    blurEnvelope: clamp(blurEnvelope, 0, 1),
    caEnvelope: clamp(caEnvelope, 0, 1.5),
    recoilEnvelope: clamp(recoilEnvelope, 0, 1.5),
    preDarkDip: clamp(preDarkDip, 0, 1),
    activeEvents,
    primaryEvent,
    section,
    inPause: pauseState.inPause,
    activePause: pauseState.pause,
    pauseProgress: pauseState.progress,
  };
}
