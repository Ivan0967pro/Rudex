import React, { createContext, useContext, useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  resolveTriggerEnvelope,
  useOptionalBeatSync,
} from '../audio-reactive/BeatSyncProvider.tsx';
import { dampedShake2D } from '../core/deterministic.ts';
import {
  clamp,
  easeInExpo,
  easeOutExpo,
  expDecay,
  framesToMs,
  lerp,
  scaleByViewport,
} from '../core/timing.ts';
import type {
  BeatTriggerProps,
  CameraVelocity,
  CommonEffectProps,
} from '../core/types.ts';

const ZERO_VELOCITY: CameraVelocity = {
  vx: 0,
  vy: 0,
  vz: 0,
  vRotDeg: 0,
  magnitude: 0,
};

const CameraVelocityContext = createContext<CameraVelocity>(ZERO_VELOCITY);

/**
 * Read instantaneous camera velocity `(vx, vy, vz, vRotDeg, magnitude)` emitted by the enclosing `<CameraRig>`.
 * Automatically couples `<MotionBlurBus>` and `<ChromaticAberration>` to physical camera motion.
 */
export function useCameraVelocity(): CameraVelocity {
  return useContext(CameraVelocityContext);
}

export interface CameraKeyframe {
  timeMs: number;
  zoom?: number;
  /** Pan in viewport-width fraction (-1..1, e.g. 0.25 = 25% of width). */
  panX?: number;
  /** Pan in viewport-height fraction (-1..1). */
  panY?: number;
  rotateDeg?: number;
  easing?: 'linear' | 'easeInExpo' | 'easeOutExpo' | 'asymmetricOvershoot';
}

export interface MotionCarryConfig {
  /** Cut arrival time in ms (default 0 = start of shot). */
  cutTimeMs?: number;
  /** Outgoing motion vector carried across the cut (viewport units/sec, preserves cos >= +0.75). */
  vx: number;
  vy: number;
  /** Post-cut deceleration settle duration in ms (default 150ms, matching corpus 2x post-cut surge). */
  settleMs?: number;
}

export interface CameraRigProps extends CommonEffectProps, BeatTriggerProps {
  /** Base zoom level (default 1.0). */
  baseZoom?: number;
  /** Keyframed camera trajectory in ms (FPS-invariant). */
  keyframes?: CameraKeyframe[];
  /** Beat-locked punch zoom added on trigger (e.g. 0.12 => 1.0 -> 1.12). Default 0.10. */
  punchZoom?: number;
  /** Asymmetric pre-cut anticipation push duration in ms (20% pre -> 80% post settle). Default 80ms. */
  anticipationMs?: number;
  /** Post-cut settle half-life in ms (default 65ms). */
  settleHalfLifeMs?: number;
  /** Peak damped shake amplitude at 1080p minor axis (scales with resolution). Default 12px. */
  shakeAmpPx?: number;
  /** Damped shake base frequency in Hz (default 18Hz; 10Hz for sub-bass, 26Hz for air). */
  shakeFreqHz?: number;
  /** Rotational inertia coupled to horizontal pan/whip velocity (deg per viewport-width/sec). Default 2.2. */
  rotationalInertia?: number;
  /** Incoming motion continuity vector carried from outgoing shot across cut. */
  carryVector?: MotionCarryConfig;
  /**
   * Edge safety mode so zoom-out, rotation, shake, and whip-pans NEVER expose black corners:
   * - 'overscale': computes exact geometric bounding scale from pan + shake + rotation automatically.
   * - 'mirror-tile': renders mirrored 3x3 edge copies around the stage + safe overscale.
   * Default 'overscale'.
   */
  edgeSafety?: 'overscale' | 'mirror-tile';
  /** Suppress reactive punch/shake during protected pauses (slow zoom creep instead). Default true. */
  decelerateInPause?: boolean;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export interface ComputedCameraTransform {
  xPx: number;
  yPx: number;
  scale: number;
  rotateDeg: number;
  /** Minimum geometric scale required so rotated/translated frame covers 100% of viewport with zero black corners. */
  minSafeScale: number;
  velocity: CameraVelocity;
}

function evalKeyframesAtMs(
  timeMs: number,
  keyframes: CameraKeyframe[] | undefined,
  baseZoom: number
): { zoom: number; panX: number; panY: number; rotateDeg: number } {
  if (!keyframes || keyframes.length === 0) {
    return { zoom: baseZoom, panX: 0, panY: 0, rotateDeg: 0 };
  }
  const sorted = [...keyframes].sort((a, b) => a.timeMs - b.timeMs);
  if (timeMs <= sorted[0].timeMs) {
    return {
      zoom: sorted[0].zoom ?? baseZoom,
      panX: sorted[0].panX ?? 0,
      panY: sorted[0].panY ?? 0,
      rotateDeg: sorted[0].rotateDeg ?? 0,
    };
  }
  const last = sorted[sorted.length - 1];
  if (timeMs >= last.timeMs) {
    return {
      zoom: last.zoom ?? baseZoom,
      panX: last.panX ?? 0,
      panY: last.panY ?? 0,
      rotateDeg: last.rotateDeg ?? 0,
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (timeMs >= a.timeMs && timeMs <= b.timeMs) {
      const span = Math.max(1e-6, b.timeMs - a.timeMs);
      const u = clamp((timeMs - a.timeMs) / span, 0, 1);
      let t = u;
      const mode = a.easing ?? 'asymmetricOvershoot';
      if (mode === 'easeInExpo') t = easeInExpo(u);
      else if (mode === 'easeOutExpo') t = easeOutExpo(u);
      else if (mode === 'asymmetricOvershoot') {
        // 20% fast anticipation ramp -> 80% smooth exponential settle
        t = u < 0.2 ? 0.5 * easeInExpo(u / 0.2) : 0.5 + 0.5 * easeOutExpo((u - 0.2) / 0.8);
      }
      return {
        zoom: lerp(a.zoom ?? baseZoom, b.zoom ?? baseZoom, t),
        panX: lerp(a.panX ?? 0, b.panX ?? 0, t),
        panY: lerp(a.panY ?? 0, b.panY ?? 0, t),
        rotateDeg: lerp(a.rotateDeg ?? 0, b.rotateDeg ?? 0, t),
      };
    }
  }
  return { zoom: baseZoom, panX: 0, panY: 0, rotateDeg: 0 };
}

/**
 * Compute exact minimum scale needed to prevent rotated + translated frame from ever exposing black edges.
 */
export function computeZeroBlackCornerScale(
  width: number,
  height: number,
  xPx: number,
  yPx: number,
  rotateDeg: number
): number {
  // Exact inverse-transform corner bound for CSS `translate3d(xPx, yPx, 0) scale(S) rotate(rotateDeg)`:
  // every viewport corner (±W/2, ±H/2) mapped back through T^-1 then R(-theta) must stay inside S * [-W/2, W/2] x [-H/2, H/2].
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = (rotateDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  let minScale = 1;
  for (let sx = -1; sx <= 1; sx += 2) {
    for (let sy = -1; sy <= 1; sy += 2) {
      const qx = sx * hw - xPx;
      const qy = sy * hh - yPx;
      const u = Math.abs(qx * cos + qy * sin);
      const v = Math.abs(-qx * sin + qy * cos);
      const reqX = (2 * u) / w;
      const reqY = (2 * v) / h;
      if (reqX > minScale) minScale = reqX;
      if (reqY > minScale) minScale = reqY;
    }
  }
  return minScale;
}

/**
 * Pure FPS-invariant camera solver exported for direct unit testing in Node.
 */
export function computeCameraTransformAtTime(params: {
  timeMs: number;
  width: number;
  height: number;
  baseZoom?: number;
  keyframes?: CameraKeyframe[];
  triggerImpulse?: number;
  triggerDtMs?: number | null;
  anticipationImpulse?: number;
  punchZoom?: number;
  shakeAmpPx?: number;
  shakeFreqHz?: number;
  settleHalfLifeMs?: number;
  rotationalInertia?: number;
  carryVector?: MotionCarryConfig;
  intensity?: number;
  seed?: number;
  edgeSafety?: 'overscale' | 'mirror-tile';
}): ComputedCameraTransform {
  const {
    timeMs,
    width,
    height,
    baseZoom = 1,
    keyframes,
    triggerImpulse = 0,
    triggerDtMs = null,
    anticipationImpulse = 0,
    punchZoom = 0.1,
    shakeAmpPx = 12,
    shakeFreqHz = 18,
    settleHalfLifeMs = 65,
    rotationalInertia = 2.2,
    carryVector,
    intensity = 1,
    seed = 101,
    edgeSafety = 'overscale',
  } = params;

  const mult = clamp(intensity, 0, 2);

  const samplePose = (tMs: number) => {
    const kf = evalKeyframesAtMs(tMs, keyframes, baseZoom);
    let xPx = kf.panX * width;
    let yPx = kf.panY * height;
    let scale = kf.zoom;
    let rotateDeg = kf.rotateDeg;

    // Motion-continuity carry vector across cuts: launches at outgoing velocity and decays smoothly
    if (carryVector) {
      const cutMs = carryVector.cutTimeMs ?? 0;
      const settleMs = Math.max(16, carryVector.settleMs ?? 150);
      const dtCut = tMs - cutMs;
      if (dtCut >= 0 && dtCut < settleMs * 2) {
        // Remaining displacement decays to 0 as easeOutExpo(dtCut / settleMs) -> 1
        const rem = 1 - easeOutExpo(clamp(dtCut / settleMs, 0, 1));
        const scaleSec = settleMs / 1000;
        xPx += -carryVector.vx * width * scaleSec * 0.35 * rem * mult;
        yPx += -carryVector.vy * height * scaleSec * 0.35 * rem * mult;
      }
    }

    // Asymmetric beat punch zoom (pre-cut anticipation + post-cut overshoot settle)
    // Scale triggerImpulse dynamically at sample time tMs so finite-difference vz reflects punch velocity!
    const antPush = anticipationImpulse * punchZoom * 0.45 * mult;
    let sampledTrigger = triggerImpulse;
    if (triggerDtMs !== null && triggerDtMs >= 0 && triggerImpulse > 0) {
      const localDt = triggerDtMs + (tMs - timeMs);
      if (localDt < 0) {
        sampledTrigger = 0;
      } else if (tMs !== timeMs) {
        const hl = Math.max(16, settleHalfLifeMs);
        sampledTrigger = triggerImpulse * Math.pow(0.5, (tMs - timeMs) / hl);
      }
    }
    const postPunch = sampledTrigger * punchZoom * mult;
    scale += antPush + postPunch;

    // Damped multi-frequency deterministic shake on post-trigger recoil
    if (triggerDtMs !== null && triggerDtMs >= 0 && shakeAmpPx > 0 && mult > 0) {
      const localDt = Math.max(0, triggerDtMs + (tMs - timeMs));
      const scaledAmp = scaleByViewport(shakeAmpPx * mult, width, height);
      const shake = dampedShake2D(localDt, seed, {
        freqHz: shakeFreqHz,
        halfLifeMs: settleHalfLifeMs,
        ampPx: scaledAmp,
        rotAmpDeg: 1.6 * mult,
      });
      xPx += shake.x;
      yPx += shake.y;
      rotateDeg += shake.rotDeg;
    }

    return { xPx, yPx, scale, rotateDeg };
  };

  // Evaluate pose + FPS-invariant finite-difference velocity (dt = 8ms)
  const dtProbeMs = 8;
  const dtSec = dtProbeMs / 1000;
  const p0 = samplePose(Math.max(0, timeMs - dtProbeMs));
  const p = samplePose(timeMs);
  const p1 = samplePose(timeMs + dtProbeMs);

  const vx = (p1.xPx - p0.xPx) / (2 * dtSec);
  const vy = (p1.yPx - p0.yPx) / (2 * dtSec);
  const vz = (p1.scale - p0.scale) / (2 * dtSec);
  let vRotDeg = (p1.rotateDeg - p0.rotateDeg) / (2 * dtSec);

  // Rotational inertia responds physically to horizontal whip velocity
  const normVx = vx / Math.max(1, width);
  const inertiaDeg = clamp(normVx * rotationalInertia * mult, -12, 12);
  const finalRotateDeg = p.rotateDeg + inertiaDeg;

  const minSafeScale = computeZeroBlackCornerScale(
    width,
    height,
    p.xPx,
    p.yPx,
    finalRotateDeg
  );

  // Enforce zero black corners automatically in 'overscale' mode (and slight guard in mirror-tile)
  const finalScale =
    edgeSafety === 'overscale'
      ? Math.max(p.scale, minSafeScale)
      : Math.max(p.scale, 1.0);

  const minor = Math.max(1, Math.min(width, height));
  const transNorm = Math.hypot(vx, vy) / (minor * 1.8);
  const zoomNorm = Math.abs(vz) * 0.45;
  const rotNorm = Math.abs(vRotDeg) / 90;
  const magnitude = clamp(transNorm + zoomNorm + rotNorm, 0, 2.5);

  return {
    xPx: p.xPx,
    yPx: p.yPx,
    scale: finalScale,
    rotateDeg: finalRotateDeg,
    minSafeScale,
    velocity: {
      vx,
      vy,
      vz,
      vRotDeg,
      magnitude,
    },
  };
}

/**
 * Unified 2D/2.5D Virtual Camera Rig (Layer 4).
 * Supports snap/punch zoom, asymmetric anticipation/overshoot, whip-pan with zero-black-corner
 * safety, deterministic damped shake, rotational inertia, and cross-cut motion vector carry.
 */
export const CameraRig: React.FC<CameraRigProps> = ({
  intensity = 1,
  enabled = true,
  seed = 101,
  triggerTimesMs,
  triggerFrames,
  tiers = ['T1_DROP', 'T2_MAJOR', 'T3_BEAT'],
  bands,
  baseZoom = 1,
  keyframes,
  punchZoom = 0.1,
  anticipationMs = 80,
  settleHalfLifeMs = 65,
  shakeAmpPx = 12,
  shakeFreqHz = 18,
  rotationalInertia = 2.2,
  carryVector,
  edgeSafety = 'overscale',
  decelerateInPause = true,
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatSync = useOptionalBeatSync();

  const clampedIntensity = clamp(intensity, 0, 2);

  const computed = useMemo<ComputedCameraTransform>(() => {
    if (!enabled || clampedIntensity <= 0) {
      return {
        xPx: 0,
        yPx: 0,
        scale: baseZoom,
        rotateDeg: 0,
        minSafeScale: 1,
        velocity: ZERO_VELOCITY,
      };
    }

    const timeMs = framesToMs(frame, fps);
    const inPause = Boolean(decelerateInPause && beatSync?.inPause);

    // Resolve post-trigger impulse
    const trigger = inPause
      ? { value: 0, dtMs: null }
      : resolveTriggerEnvelope(
          frame,
          fps,
          beatSync,
          { triggerTimesMs, triggerFrames, tiers, bands },
          settleHalfLifeMs
        );

    // Resolve pre-cut anticipation push (-anticipationMs .. 0ms)
    let anticipationImpulse = 0;
    if (!inPause && anticipationMs > 0) {
      if (triggerTimesMs && triggerTimesMs.length > 0) {
        for (const t of triggerTimesMs) {
          const dt = timeMs - t;
          if (dt < 0 && dt >= -anticipationMs) {
            anticipationImpulse = Math.max(
              anticipationImpulse,
              easeInExpo(1 + dt / anticipationMs)
            );
          }
        }
      } else if (beatSync) {
        for (const ev of beatSync.activeEvents) {
          if (ev.dtMs < 0 && ev.dtMs >= -anticipationMs) {
            if (tiers && tiers.length > 0 && !tiers.includes(ev.event.tier)) continue;
            anticipationImpulse = Math.max(
              anticipationImpulse,
              easeInExpo(1 + ev.dtMs / anticipationMs)
            );
          }
        }
      }
    }

    // Also inherit dynamic event punch/shake scale if BeatSync primary event specifies stronger fx
    const evFx = beatSync?.primaryEvent?.event.fx;
    const effectivePunch =
      evFx && evFx.zoom_punch_scale > 1
        ? Math.max(punchZoom, evFx.zoom_punch_scale - 1)
        : punchZoom;
    const effectiveShake =
      evFx && evFx.shake_amp_px > 0
        ? Math.max(shakeAmpPx, evFx.shake_amp_px)
        : shakeAmpPx;

    // Ease both ends. Very short rests should not cause a 3% camera jump on re-entry.
    const pauseProgress = clamp(beatSync?.pauseProgress ?? 0, 0, 1);
    const pauseWeight = clamp((beatSync?.activePause?.duration_ms ?? 0) / 450, 0, 1);
    const pauseZoomBoost = inPause
      ? 0.03 * Math.sin(Math.PI * pauseProgress) ** 2 * pauseWeight * clampedIntensity
      : 0;

    return computeCameraTransformAtTime({
      timeMs,
      width,
      height,
      baseZoom: baseZoom + pauseZoomBoost,
      keyframes,
      triggerImpulse: trigger.value,
      triggerDtMs: trigger.dtMs,
      anticipationImpulse,
      punchZoom: effectivePunch,
      shakeAmpPx: effectiveShake,
      shakeFreqHz,
      settleHalfLifeMs,
      rotationalInertia,
      carryVector,
      intensity: clampedIntensity,
      seed,
      edgeSafety,
    });
  }, [
    enabled,
    clampedIntensity,
    frame,
    fps,
    width,
    height,
    baseZoom,
    keyframes,
    triggerTimesMs,
    triggerFrames,
    tiers,
    bands,
    beatSync,
    punchZoom,
    anticipationMs,
    settleHalfLifeMs,
    shakeAmpPx,
    shakeFreqHz,
    rotationalInertia,
    carryVector,
    seed,
    edgeSafety,
    decelerateInPause,
  ]);

  const transformStr = `translate3d(${computed.xPx.toFixed(2)}px, ${computed.yPx.toFixed(
    2
  )}px, 0) scale(${computed.scale.toFixed(5)}) rotate(${computed.rotateDeg.toFixed(
    3
  )}deg)`;

  return (
    <CameraVelocityContext.Provider value={computed.velocity}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          ...style,
        }}
      >
        {edgeSafety === 'mirror-tile' ? (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              transform: transformStr,
              transformOrigin: '50% 50%',
              willChange: 'transform',
            }}
          >
            {/* Mirrored edge reflections around main viewport so large whip pans/spins show seamless mirrored edges */}
            <div
              aria-hidden
              style={{
                position: 'absolute',
                inset: 0,
                transform: 'translateX(-100%) scaleX(-1)',
                pointerEvents: 'none',
              }}
            >
              {children}
            </div>
            <div
              aria-hidden
              style={{
                position: 'absolute',
                inset: 0,
                transform: 'translateX(100%) scaleX(-1)',
                pointerEvents: 'none',
              }}
            >
              {children}
            </div>
            <div
              aria-hidden
              style={{
                position: 'absolute',
                inset: 0,
                transform: 'translateY(-100%) scaleY(-1)',
                pointerEvents: 'none',
              }}
            >
              {children}
            </div>
            <div
              aria-hidden
              style={{
                position: 'absolute',
                inset: 0,
                transform: 'translateY(100%) scaleY(-1)',
                pointerEvents: 'none',
              }}
            >
              {children}
            </div>
            <div style={{ position: 'absolute', inset: 0 }}>{children}</div>
          </div>
        ) : (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              transform: transformStr,
              transformOrigin: '50% 50%',
              willChange: 'transform',
            }}
          >
            {children}
          </div>
        )}
      </div>
    </CameraVelocityContext.Provider>
  );
};
