/**
 * 100% Deterministic PRNG & continuous smooth noise utilities.
 * Zero Math.random(), zero Date.now(), zero mutable global state.
 * Safe for parallel/out-of-order Remotion frame rendering at any FPS.
 */

import { expDecay } from './timing.ts';

/**
 * Stateless 32-bit integer avalanche hash (Murmur3 finalizer).
 */
export function hashUint32(x: number): number {
  let h = (x | 0) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Mulberry32 deterministic PRNG factory.
 * Always returns the identical sequence for a given integer seed.
 */
export function mulberry32(seed: number): () => number {
  let state = (seed | 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure stateless deterministic float in [0, 1) from (seed, index).
 */
export function seededRandom(seed: number, index = 0): number {
  const mixed = hashUint32((seed | 0) ^ Math.imul((index | 0) + 1, 0x9e3779b1));
  return mixed / 4294967296;
}

/**
 * Pure stateless deterministic float in [min, max).
 */
export function seededRange(
  seed: number,
  min: number,
  max: number,
  index = 0
): number {
  return min + seededRandom(seed, index) * (max - min);
}

/**
 * Deterministic bipolar hash noise in [-1, 1] for discrete steps (e.g., glitch rows/frames).
 */
export function hashNoise(step: number, seed: number): number {
  const mixed = hashUint32(
    Math.imul(Math.floor(step), 0x27d4eb2d) ^ hashUint32(seed | 0)
  );
  return (mixed / 2147483648) - 1;
}

/**
 * Deterministic 2D hash in [0, 1) for (a, b, seed) — ideal for row-tear / cell glitches.
 */
export function hash2D(a: number, b: number, seed = 0): number {
  const h1 = hashUint32(Math.imul(Math.floor(a), 0x27d4eb2d) ^ (seed | 0));
  const h2 = hashUint32(Math.imul(Math.floor(b), 0x165667b1) ^ h1);
  return h2 / 4294967296;
}

/**
 * Quintic Hermite fade curve (Perlin improved noise C2 continuity).
 */
function fadeQuintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * 1D continuous smooth value noise in [-1, 1].
 * Pass wall-clock time (e.g. `timeSec * freqHz`) so output is 100% FPS-invariant!
 */
export function smoothNoise1D(t: number, seed: number): number {
  const i0 = Math.floor(t);
  const f = t - i0;
  const u = fadeQuintic(f);
  const v0 = hashNoise(i0, seed);
  const v1 = hashNoise(i0 + 1, seed);
  return v0 + (v1 - v0) * u;
}

/**
 * Multi-octave fractional Brownian motion (fBm) 1D noise in approximately [-1, 1].
 */
export function fbmNoise1D(
  t: number,
  seed: number,
  octaves = 3,
  lacunarity = 2.05,
  gain = 0.5
): number {
  let sum = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  const count = Math.max(1, Math.min(6, Math.floor(octaves)));
  for (let i = 0; i < count; i++) {
    sum += smoothNoise1D(t * freq, seed + i * 1013) * amp;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

export interface DampedShakeOptions {
  /** Base oscillation frequency in Hz (default 18 Hz; use 8-12 Hz for sub-bass, 24-30 Hz for air). */
  freqHz?: number;
  /** Exponential decay half-life in ms (default 65 ms matching corpus recoil ERP). */
  halfLifeMs?: number;
  /** Peak translation amplitude in px (already resolution-scaled). */
  ampPx?: number;
  /** Peak Z-rotation amplitude in degrees (default 1.5 deg). */
  rotAmpDeg?: number;
}

export interface DampedShakeSample {
  x: number;
  y: number;
  rotDeg: number;
  envelope: number;
}

/**
 * Pure FPS-invariant multi-frequency damped camera shake sample at `dtMs` after an impact.
 * Returns zero for `dtMs < 0` or negligible tail.
 */
export function dampedShake2D(
  dtMs: number,
  seed: number,
  opts: DampedShakeOptions = {}
): DampedShakeSample {
  if (dtMs < 0) {
    return { x: 0, y: 0, rotDeg: 0, envelope: 0 };
  }
  const freqHz = opts.freqHz ?? 18;
  const halfLifeMs = opts.halfLifeMs ?? 65;
  const ampPx = opts.ampPx ?? 12;
  const rotAmpDeg = opts.rotAmpDeg ?? 1.5;

  const env = expDecay(dtMs, halfLifeMs);
  if (env < 0.001) {
    return { x: 0, y: 0, rotDeg: 0, envelope: 0 };
  }

  const t = (dtMs / 1000) * freqHz;
  const x = fbmNoise1D(t, seed + 17, 3) * ampPx * env;
  const y = fbmNoise1D(t * 1.13 + 3.7, seed + 131, 3) * ampPx * env;
  const rotDeg = fbmNoise1D(t * 0.87 + 7.1, seed + 257, 2) * rotAmpDeg * env;

  return { x, y, rotDeg, envelope: env };
}
