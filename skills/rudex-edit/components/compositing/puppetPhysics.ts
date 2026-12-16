import { clamp, smoothstep } from '../core/timing.ts';
import type { AccentTier } from '../core/types.ts';

export type PuppetPartRole =
  | 'hair_back'
  | 'skirt'
  | 'cape'
  | 'arm_left'
  | 'arm_right'
  | 'torso'
  | 'head'
  | 'hair_front'
  | 'bow'
  | 'expression'
  | 'prop';

export type ClippedEdge = 'top' | 'bottom' | 'left' | 'right';

export interface PuppetLayerManifestEntry {
  id?: string;
  name: string;
  file: string;
  role?: PuppetPartRole;
  zIndex?: number;
  /** Normalized full-canvas pivot [0..1, 0..1] emitted by nb3-layers.js inspect-layers. */
  pivot: [number, number];
  /** Optional custom secondary-motion lag in milliseconds (tip/sway follow-through; joint stays parent-locked!). */
  followThroughMs?: number;
  /** Optional custom rotation multiplier. */
  rotMultiplier?: number;
  /** Parent joint ('root' | 'torso' | 'head' | explicit parent layer id). Defaults by anatomical role. */
  parent?: string;
  /** Source canvas edges touched by this cutout (emitted by nb3-layers.js inspect-layers). */
  clippedEdges?: ClippedEdge[];
}

// All full-canvas layers use the same contained rectangle, including the pivots.
export function fitPuppetCanvas(width: number, height: number, sourceWidth: number, sourceHeight: number) {
  if (![width,height,sourceWidth,sourceHeight].every(n => Number.isFinite(n) && n > 0)) throw new Error('Invalid puppet canvas size');
  const scale = Math.min(width / sourceWidth, height / sourceHeight);
  const w = sourceWidth * scale, h = sourceHeight * scale;
  return { width:w, height:h, left:(width-w)/2, top:(height-h)/2 };
}

export interface PuppetLayersManifest {
  canvas: { width: number; height: number };
  layers: PuppetLayerManifestEntry[];
}

export interface PuppetBeatCue {
  timeMs: number;
  strength?: number;
  tier?: AccentTier;
  barPos?: number;
}

export interface PuppetPartPose {
  txPx: number;
  tyPx: number;
  rotateDeg: number;
  scaleX: number;
  scaleY: number;
}

/** 2D affine matrix [a, b, c, d, tx, ty] matching CSS matrix(a, b, c, d, tx, ty) in pixel space. */
export type Mat2D = [number, number, number, number, number, number];

export interface SolvedPuppetLayer {
  layer: PuppetLayerManifestEntry;
  id: string;
  role: PuppetPartRole;
  zIndex: number;
  parentId: string | null;
  pivotPx: [number, number];
  localPose: PuppetPartPose;
  localMatrix: Mat2D;
  worldMatrix: Mat2D;
  /** Transformed world-space position of this layer's own joint pivot (for QA & rigging verification). */
  worldPivotPx: [number, number];
}

export type PuppetPreset = 'headbop' | 'bounce' | 'sway' | 'hyper' | 'phrase';

export const ROLE_ORDER: Record<PuppetPartRole, number> = {
  hair_back: 10,
  cape: 15,
  skirt: 20,
  arm_left: 25,
  torso: 30,
  arm_right: 35,
  head: 40,
  expression: 45,
  hair_front: 50,
  bow: 55,
  prop: 60,
};

export const DEFAULT_PARENT_ROLE: Record<PuppetPartRole, string | null> = {
  torso: null,
  skirt: 'torso',
  cape: 'torso',
  arm_left: 'torso',
  arm_right: 'torso',
  head: 'torso',
  expression: 'head',
  hair_front: 'head',
  bow: 'head',
  hair_back: 'head', // Drawn BEHIND torso (zIndex 10) while its root follows the head joint!
  prop: 'torso',
};

export const ROLE_DEFAULT_LAG_MS: Record<PuppetPartRole, number> = {
  torso: 0,
  head: 14,
  expression: 14,
  arm_left: 34,
  arm_right: 34,
  skirt: 46,
  cape: 60,
  hair_front: 42,
  bow: 58,
  hair_back: 72,
  prop: 28,
};

const PHRASE_WEIGHTS = [1.0, 0.72, 0.88, 0.64];

/**
 * Infer anatomical puppet role from a layer filename or label.
 */
export function inferPuppetRole(name: string): PuppetPartRole {
  const s = String(name || '').toLowerCase();
  if (/hair.?back|back.?hair|ponytail|twintail|braid/.test(s)) return 'hair_back';
  if (/hair.?front|bang|fringe|ahoge/.test(s)) return 'hair_front';
  if (/bow|ribbon|ear|hat|crown|horn|halo|accessory|acc/.test(s)) return 'bow';
  if (/expr|face.?alt|mouth|eyes|blink/.test(s)) return 'expression';
  if (/head|face/.test(s)) return 'head';
  if (/arm.?l|left.?arm|hand.?l/.test(s)) return 'arm_left';
  if (/arm.?r|right.?arm|hand.?r/.test(s)) return 'arm_right';
  if (/skirt|dress|lower|legs/.test(s)) return 'skirt';
  if (/cape|cloak|wing|tail|scarf/.test(s)) return 'cape';
  if (/torso|body|chest|shirt|jacket/.test(s)) return 'torso';
  return 'prop';
}

// ---------------------------------------------------------------------------
// 2D Affine Matrix Math (Exact Parent -> Child Joint Inheritance)
// ---------------------------------------------------------------------------

export const IDENTITY_MAT2D: Mat2D = [1, 0, 0, 1, 0, 0];

export function multiplyMat2D(m1: Mat2D, m2: Mat2D): Mat2D {
  const [a1, b1, c1, d1, tx1, ty1] = m1;
  const [a2, b2, c2, d2, tx2, ty2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * tx2 + c1 * ty2 + tx1,
    b1 * tx2 + d1 * ty2 + ty1,
  ];
}

export function applyMat2DPoint(m: Mat2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/**
 * Build a pixel-space 2D transform matrix around a pivot point `(px, py)`:
 * `T(px + tx, py + ty) * R(rotateDeg) * S(scaleX, scaleY) * T(-px, -py)`.
 */
export function buildPivotMat2D(
  px: number,
  py: number,
  pose: PuppetPartPose
): Mat2D {
  const rad = (pose.rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const a = cos * pose.scaleX;
  const b = sin * pose.scaleX;
  const c = -sin * pose.scaleY;
  const d = cos * pose.scaleY;
  const tx = px + pose.txPx - (a * px + c * py);
  const ty = py + pose.tyPx - (b * px + d * py);
  return [a, b, c, d, tx, ty];
}

export function formatCssMatrix2D(m: Mat2D): string {
  return `matrix(${m[0].toFixed(5)}, ${m[1].toFixed(5)}, ${m[2].toFixed(5)}, ${m[3].toFixed(5)}, ${m[4].toFixed(2)}, ${m[5].toFixed(2)})`;
}

// ---------------------------------------------------------------------------
// C1-Smooth Beat Envelope & Secondary Spring Physics (Zero Single-Frame Jumps!)
// ---------------------------------------------------------------------------

/**
 * Smooth, C1-continuous beat impulse with pre-beat anticipation (`[-anticipationMs, 0]`)
 * and smooth exponential release (`dtMs > 0`). Eliminates harsh single-frame teleports
 * while remaining 100% deterministic and FPS-invariant across 24/30/60/120 fps!
 */
export function smoothBeatEnvelope(
  dtMs: number,
  anticipationMs = 75,
  releaseHalfLifeMs = 95
): number {
  const ant = Math.max(16, anticipationMs);
  if (dtMs < -ant) return 0;
  if (dtMs < 0) {
    return smoothstep(-ant, 0, dtMs);
  }
  // Zero right derivative at the peak, still exactly half amplitude at one half-life.
  const x = dtMs / Math.max(16, releaseHalfLifeMs);
  return Math.pow(2, -2 * x * x / (1 + x));
}

/**
 * Smoothly gated damped harmonic spring wave (strictly C1-continuous at dtMs = 0!).
 */
export function smoothDampedSpring(
  dtMs: number,
  anticipationMs: number,
  tauMs: number,
  omegaRadPerSec: number
): number {
  const ant = Math.max(24, anticipationMs);
  if (dtMs < -ant) return 0;
  if (dtMs < 0) {
    // Cubic Hermite wind-up matches both velocity and displacement at impact.
    const u = (dtMs + ant) / ant;
    return (omegaRadPerSec * ant / 1000) * u * u * (u - 1);
  }
  return Math.exp(-dtMs / Math.max(16, tauMs)) * Math.sin((dtMs / 1000) * omegaRadPerSec);
}

const SORTED_CUES_CACHE = new WeakMap<PuppetBeatCue[], boolean>();

function areCuesSortedByTime(cues: PuppetBeatCue[]): boolean {
  const cached = SORTED_CUES_CACHE.get(cues);
  if (cached !== undefined) return cached;
  let sorted = true;
  for (let i = 1; i < cues.length; i += 1) {
    if (cues[i].timeMs < cues[i - 1].timeMs) {
      sorted = false;
      break;
    }
  }
  SORTED_CUES_CACHE.set(cues, sorted);
  return sorted;
}

function lowerBoundCueTime(cues: PuppetBeatCue[], targetTimeMs: number): number {
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].timeMs < targetTimeMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBoundCueTime(cues: PuppetBeatCue[], targetTimeMs: number): number {
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].timeMs <= targetTimeMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function normalizeBeatCues(
  beats?: PuppetBeatCue[],
  beatTimesMs?: number[]
): PuppetBeatCue[] {
  if (beats && beats.length > 0) return beats;
  if (beatTimesMs && beatTimesMs.length > 0) {
    return beatTimesMs.map((t, i) => ({
      timeMs: t,
      strength: 0.72,
      tier: i % 4 === 0 ? 'T2_MAJOR' : 'T3_BEAT',
      barPos: (i % 4) + 1,
    }));
  }
  return [];
}

function tierMultiplier(tier?: AccentTier): number {
  if (tier === 'T1_DROP') return 1.25;
  if (tier === 'T2_MAJOR') return 1.05;
  if (tier === 'T4_SUB') return 0.65;
  return 0.88;
}

/**
 * Pure deterministic solver for a single puppet bone's LOCAL pose at `(timeMs, beatPeriodMs)`.
 * Because parent transforms are composed via `solvePuppetHierarchy()`, child parts express ONLY
 * their local articulation relative to their parent joint (zero double-counting!).
 */
export function computePuppetPartPose(params: {
  role: PuppetPartRole;
  timeMs: number;
  beats?: PuppetBeatCue[];
  beatTimesMs?: number[];
  beatPeriodMs: number;
  canvasHeight: number;
  preset?: PuppetPreset;
  bobIntensity?: number;
  alternateTiltDeg?: number;
  squashAmount?: number;
  anticipationMs?: number;
  followThroughMs?: number;
  rotMultiplier?: number;
  inPause?: boolean;
  rigid?: boolean;
  clippedEdges?: ClippedEdge[];
  allowClippedDrift?: boolean;
}): PuppetPartPose {
  const {
    role,
    timeMs,
    beats,
    beatTimesMs,
    beatPeriodMs,
    canvasHeight,
    preset = 'headbop',
    bobIntensity = 1,
    alternateTiltDeg = 8.5,
    squashAmount = 0.028,
    anticipationMs = 115,
    followThroughMs,
    rotMultiplier = 1,
    inPause = false,
    rigid = false,
    clippedEdges,
    allowClippedDrift = false,
  } = params;

  const mult = clamp(bobIntensity, 0, 2.2) * (inPause ? 0.22 : 1);
  if (mult <= 0.0001) {
    return { txPx: 0, tyPx: 0, rotateDeg: 0, scaleX: 1, scaleY: 1 };
  }

  const lagMs = rigid ? 0 : (followThroughMs ?? ROLE_DEFAULT_LAG_MS[role] ?? 0);
  const tSec = timeMs / 1000;
  const periodMs = Math.max(220, beatPeriodMs || 480);
  const cues = normalizeBeatCues(beats, beatTimesMs);

  let downKick = 0;
  let springWave = 0;
  let activeIdx = 0;
  let localPhase = 0;
  let activeStrength = 0.72;

  if (cues.length > 0) {
    const omega = role === 'bow' || role === 'hair_front' ? 17 : (role === 'hair_back' || role === 'cape' ? 12 : 15);
    const tau = role === 'hair_back' || role === 'cape' ? 155 : 115;
    if (cues.length > 16 && areCuesSortedByTime(cues)) {
      const shiftedT = timeMs - lagMs;
      const actUpper = upperBoundCueTime(cues, shiftedT);
      if (actUpper > 0) {
        activeIdx = actUpper - 1;
        activeStrength = clamp(cues[activeIdx].strength ?? 0.72, 0.15, 1.0);
      }
      const winStart = lowerBoundCueTime(cues, shiftedT - 1000);
      const winEnd = upperBoundCueTime(cues, shiftedT + anticipationMs);
      for (let i = winStart; i < winEnd; i += 1) {
        const cue = cues[i];
        const dt = shiftedT - cue.timeMs;
        if (dt < -anticipationMs || dt > 1000) continue;

        const str = clamp(cue.strength ?? 0.72, 0.15, 1.0);
        const slot = ((cue.barPos ?? (i % 4) + 1) - 1) % 4;
        const phraseW = preset === 'phrase' ? [1.12, 0.62, 0.27, 0.91][slot] : PHRASE_WEIGHTS[slot];
        const weight = (0.35 + 0.65 * str) * tierMultiplier(cue.tier) * phraseW;

        const env = smoothBeatEnvelope(dt, anticipationMs, 95) * weight;
        if (env > downKick) downKick = env;

        springWave += smoothDampedSpring(dt, anticipationMs, tau, omega) * weight * (1 - smoothstep(840, 1000, dt));
      }
    } else {
      for (let i = 0; i < cues.length; i += 1) {
        const cue = cues[i];
        const cueT = cue.timeMs + lagMs;
        if (cueT <= timeMs) {
          activeIdx = i;
          activeStrength = clamp(cue.strength ?? 0.72, 0.15, 1.0);
        }
        const dt = timeMs - cueT;
        if (dt < -anticipationMs || dt > 1000) continue;

        const str = clamp(cue.strength ?? 0.72, 0.15, 1.0);
        const slot = ((cue.barPos ?? (i % 4) + 1) - 1) % 4;
        const phraseW = preset === 'phrase' ? [1.12, 0.62, 0.27, 0.91][slot] : PHRASE_WEIGHTS[slot];
        const weight = (0.35 + 0.65 * str) * tierMultiplier(cue.tier) * phraseW;

        const env = smoothBeatEnvelope(dt, anticipationMs, 95) * weight;
        if (env > downKick) downKick = env;

        springWave += smoothDampedSpring(dt, anticipationMs, tau, omega) * weight * (1 - smoothstep(840, 1000, dt));
      }
    }

    const curT = cues[activeIdx].timeMs + lagMs;
    const nextT = activeIdx + 1 < cues.length ? cues[activeIdx + 1].timeMs + lagMs : curT + periodMs;
    const span = Math.max(180, nextT - curT);
    localPhase = clamp((timeMs - curT) / span, 0, 1);
    // Interpolate across adjacent strengths, including when a very soft beat follows a drop.
    const nextStrength = clamp(cues[activeIdx + 1]?.strength ?? activeStrength, 0.15, 1);
    activeStrength += (nextStrength - activeStrength) * smoothstep(0, 1, localPhase);
  } else {
    const shifted = timeMs - lagMs;
    activeIdx = Math.floor(shifted / periodMs);
    const localDt = shifted - activeIdx * periodMs;
    localPhase = clamp(localDt / periodMs, 0, 1);
    // Include the incoming beat during anticipation, also without a BeatSyncProvider.
    for (let k = -1; k * periodMs < 1000; k++) {
      const dt = localDt + k * periodMs;
      downKick = Math.max(downKick, smoothBeatEnvelope(dt, anticipationMs, 95) * 0.75);
      springWave += smoothDampedSpring(dt, anticipationMs, 115, 15) * 0.75 * (1 - smoothstep(840, 1000, dt));
    }
  }

  downKick = clamp(downKick, 0, 1.35);
  springWave = clamp(springWave, -1.25, 1.25);

  // The third beat lingers in its pose. Smootherstep starts and ends at rest.
  const barSlot = ((cues[activeIdx]?.barPos ?? activeIdx + 1) - 1 + 40000) % 4;
  const phase = preset === 'phrase'
    ? smoothstep(barSlot === 2 ? 0.32 : 0, 1, localPhase)
    : localPhase;
  const grooveProgress = activeIdx + phase;
  const swaySin = Math.sin(grooveProgress * Math.PI) *
    (preset === 'phrase' ? [1.0, 0.72, 0.42, 1.15][barSlot] : 1);
  // Continuous alternating sign (zero step discontinuity when activeIdx increments!)
  const beatSign = Math.cos(grooveProgress * Math.PI);
  const breathe = Math.sin(tSec * Math.PI * 0.88);
  const strengthScale = 0.45 + 0.55 * activeStrength;

  const presetScale = preset === 'hyper' ? 1.28 : (preset === 'sway' ? 0.75 : 1.0);
  const baseDropPx = canvasHeight * 0.0095 * mult * presetScale;
  const tilt = alternateTiltDeg * mult * presetScale * rotMultiplier;
  const sq = clamp(squashAmount * mult * presetScale * downKick, 0, 0.14);

  let txPx = 0;
  let tyPx = 0;
  let rotateDeg = 0;
  let scaleY = 1;
  let scaleX = 1;

  switch (role) {
    case 'torso': {
      tyPx = baseDropPx * 0.55 * downKick + breathe * canvasHeight * 0.0025;
      txPx = swaySin * canvasHeight * 0.005 * mult * strengthScale;
      rotateDeg = swaySin * tilt * 0.26 * strengthScale;
      scaleY = 1 - sq;
      scaleX = 1 / Math.sqrt(Math.max(0.6, scaleY));
      break;
    }
    case 'head': {
      const headBob = preset === 'bounce' ? 0.55 : 0.45;
      tyPx = baseDropPx * headBob * downKick - springWave * baseDropPx * 0.16;
      rotateDeg = (swaySin * 0.62 * strengthScale + beatSign * downKick * 0.42) * tilt;
      scaleY = 1 - sq * 0.45;
      scaleX = 1 / Math.sqrt(Math.max(0.7, scaleY));
      break;
    }
    case 'expression': {
      break;
    }
    case 'hair_front': {
      rotateDeg = (-springWave * beatSign * 0.52 + swaySin * 0.25 * strengthScale) * tilt * 0.9;
      scaleY = 1 + springWave * sq * 0.55;
      break;
    }
    case 'bow': {
      rotateDeg = (springWave * beatSign * 0.78 + swaySin * 0.35 * strengthScale) * tilt * 1.15;
      scaleY = 1 + springWave * sq * 0.8;
      scaleX = 1 - springWave * sq * 0.3;
      break;
    }
    case 'hair_back':
    case 'cape': {
      rotateDeg = (-springWave * beatSign * 0.62 - swaySin * 0.32 * strengthScale) * tilt * 1.05;
      scaleX = 1 + downKick * sq * 0.7;
      scaleY = 1 + springWave * sq * 0.45;
      break;
    }
    case 'skirt': {
      rotateDeg = (-swaySin * 0.25 + springWave * beatSign * 0.25) * tilt;
      scaleX = 1 + downKick * sq * 1.1;
      scaleY = 1 - downKick * sq * 0.55;
      break;
    }
    case 'arm_left': {
      rotateDeg = (swaySin * 0.65 * strengthScale + downKick * 0.5) * tilt * 0.85;
      break;
    }
    case 'arm_right': {
      rotateDeg = (-swaySin * 0.65 * strengthScale - downKick * 0.5) * tilt * 0.85;
      break;
    }
    default: {
      tyPx = baseDropPx * 0.35 * downKick;
      rotateDeg = swaySin * tilt * 0.25 * strengthScale;
      break;
    }
  }

  if (!allowClippedDrift && Array.isArray(clippedEdges) && clippedEdges.length > 0) {
    if (clippedEdges.includes('right') && txPx < 0) txPx = 0;
    if (clippedEdges.includes('left') && txPx > 0) txPx = 0;
    if (clippedEdges.includes('top') && tyPx > 0) tyPx = 0;
    if (clippedEdges.includes('bottom') && tyPx < 0) tyPx = 0;
  }

  return { txPx, tyPx, rotateDeg, scaleX, scaleY };
}

/**
 * Resolve true hierarchical parent -> child world matrices for every puppet layer,
 * while preserving independent zIndex draw order (so `hair_back` renders behind `torso`
 * yet inherits `head`'s exact world transform!).
 */
export function solvePuppetHierarchy(params: {
  layers: PuppetLayerManifestEntry[];
  canvasWidth: number;
  canvasHeight: number;
  timeMs: number;
  beats?: PuppetBeatCue[];
  beatTimesMs?: number[];
  beatPeriodMs: number;
  preset?: PuppetPreset;
  bobIntensity?: number;
  alternateTiltDeg?: number;
  squashAmount?: number;
  anticipationMs?: number;
  inPause?: boolean;
  rigid?: boolean;
  allowClippedDrift?: boolean;
  poseOverrides?: Record<string, Partial<PuppetPartPose>>;
}): SolvedPuppetLayer[] {
  const {
    layers,
    canvasWidth,
    canvasHeight,
    timeMs,
    beats,
    beatTimesMs,
    beatPeriodMs,
    preset = 'headbop',
    bobIntensity = 1,
    alternateTiltDeg = 8.5,
    squashAmount = 0.028,
    anticipationMs = 115,
    inPause = false,
    rigid = false,
    allowClippedDrift = false,
    poseOverrides,
  } = params;

  const prepared = layers.map((layer, idx) => {
    const role = layer.role || inferPuppetRole(layer.name || layer.file);
    const id = layer.id || layer.name || `part-${idx}`;
    const zIndex = layer.zIndex ?? ROLE_ORDER[role] ?? 30 + idx;
    const pivotPx: [number, number] = [
      clamp(layer.pivot?.[0] ?? 0.5, 0, 1) * canvasWidth,
      clamp(layer.pivot?.[1] ?? 0.5, 0, 1) * canvasHeight,
    ];
    return { layer, id, role, zIndex, pivotPx };
  });

  const byId = new Map<string, (typeof prepared)[number]>();
  const byRole = new Map<PuppetPartRole, (typeof prepared)[number]>();
  for (const item of prepared) {
    if (byId.has(item.id)) throw new Error(`Duplicate puppet layer ID: ${item.id}`);
    byId.set(item.id, item);
    if (!byRole.has(item.role)) byRole.set(item.role, item);
  }

  const resolveParentId = (item: (typeof prepared)[number]): string | null => {
    const rawParent = item.layer.parent;
    if (rawParent === 'root' || rawParent === 'none') return null;
    if (rawParent) {
      if (rawParent === item.id) throw new Error(`Layer cannot parent itself: ${item.id}`);
      if (byId.has(rawParent) && rawParent !== item.id) return rawParent;
      const byR = byRole.get(rawParent as PuppetPartRole);
      if (byR && byR.id !== item.id) return byR.id;
      throw new Error(`Unknown or invalid parent ${rawParent} for ${item.id}`);
    }
    const defRole = DEFAULT_PARENT_ROLE[item.role];
    if (!defRole) return null;
    const target = byRole.get(defRole as PuppetPartRole);
    if (target && target.id !== item.id) return target.id;
    if (defRole === 'head' && byRole.has('torso') && byRole.get('torso')!.id !== item.id) {
      return byRole.get('torso')!.id;
    }
    return null;
  };

  const localMap = new Map<string, { pose: PuppetPartPose; localMat: Mat2D; parentId: string | null }>();
  for (const item of prepared) {
    let pose = computePuppetPartPose({
      role: item.role,
      timeMs,
      beats,
      beatTimesMs,
      beatPeriodMs,
      canvasHeight,
      preset,
      bobIntensity,
      alternateTiltDeg,
      squashAmount,
      anticipationMs,
      followThroughMs: item.layer.followThroughMs,
      rotMultiplier: item.layer.rotMultiplier,
      inPause,
      rigid,
      clippedEdges: item.layer.clippedEdges,
      allowClippedDrift,
    });
    const ov = poseOverrides && (poseOverrides[item.id] || poseOverrides[item.role]);
    if (ov) pose = { ...pose, ...ov };
    const localMat = buildPivotMat2D(item.pivotPx[0], item.pivotPx[1], pose);
    localMap.set(item.id, { pose, localMat, parentId: resolveParentId(item) });
  }

  const worldCache = new Map<string, Mat2D>();
  const visiting = new Set<string>();
  const getWorldMat = (id: string): Mat2D => {
    const cached = worldCache.get(id);
    if (cached) return cached;
    const entry = localMap.get(id);
    if (!entry) return IDENTITY_MAT2D;
    if (visiting.has(id)) throw new Error(`Puppet parent cycle at ${id}`);
    if (!entry.parentId) {
      worldCache.set(id, entry.localMat);
      return entry.localMat;
    }
    visiting.add(id);
    const parentWorld = getWorldMat(entry.parentId);
    visiting.delete(id);
    const world = multiplyMat2D(parentWorld, entry.localMat);
    worldCache.set(id, world);
    return world;
  };

  const solved: SolvedPuppetLayer[] = prepared.map((item) => {
    const entry = localMap.get(item.id)!;
    const worldMatrix = getWorldMat(item.id);
    const worldPivotPx = applyMat2DPoint(worldMatrix, item.pivotPx[0], item.pivotPx[1]);
    return {
      layer: item.layer,
      id: item.id,
      role: item.role,
      zIndex: item.zIndex,
      parentId: entry.parentId,
      pivotPx: item.pivotPx,
      localPose: entry.pose,
      localMatrix: entry.localMat,
      worldMatrix,
      worldPivotPx,
    };
  });

  solved.sort((a, b) => a.zIndex - b.zIndex);
  return solved;
}
