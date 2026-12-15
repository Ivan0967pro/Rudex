import React, { createContext, useContext, useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  clamp,
  expDecay,
  framesToMs,
  getBeatStateAtFrame,
} from '../core/timing.ts';
import {
  normalizeBeatmapV2,
  type GeneratorBeatmapJson,
} from '../core/beatmapAdapter.ts';
import type {
  AccentTier,
  BeatSyncState,
  BeatTriggerProps,
  BeatmapV2,
  FrequencyBand,
} from '../core/types.ts';

export interface BeatSyncContextValue extends BeatSyncState {
  beatmap: BeatmapV2;
  /** Convenience helper to sample peak impulse [0, 1] matching optional tier/band filters. */
  getImpulse: (opts?: {
    tiers?: AccentTier[];
    bands?: FrequencyBand[];
    halfLifeMs?: number;
  }) => number;
}

const BeatSyncContext = createContext<BeatSyncContextValue | null>(null);

export interface BeatSyncProviderProps {
  /** Accepts either snake_case BeatmapV2 or raw camelCase JSON from scripts/generate-beatmap.py. */
  beatmap: BeatmapV2 | GeneratorBeatmapJson;
  /** Optional frame override (defaults to Remotion's useCurrentFrame()). */
  frameOverride?: number;
  /** Optional FPS override (defaults to Remotion's useVideoConfig().fps). */
  fpsOverride?: number;
  children: React.ReactNode;
}

/**
 * Provides Beatmap v2 synchronized state to all descendant audio-reactive,
 * camera, optical effect, transition, and typography components.
 */
export const BeatSyncProvider: React.FC<BeatSyncProviderProps> = ({
  beatmap,
  frameOverride,
  fpsOverride,
  children,
}) => {
  const remotionFrame = useCurrentFrame();
  const { fps: remotionFps } = useVideoConfig();

  const frame = frameOverride ?? remotionFrame;
  const fps = fpsOverride ?? remotionFps;
  const normalizedBeatmap = useMemo(() => normalizeBeatmapV2(beatmap), [beatmap]);

  const value = useMemo<BeatSyncContextValue>(() => {
    const state = getBeatStateAtFrame(frame, fps, normalizedBeatmap);

    const getImpulse = (opts?: {
      tiers?: AccentTier[];
      bands?: FrequencyBand[];
      halfLifeMs?: number;
    }): number => {
      const tiersFilter = opts?.tiers;
      const bandsFilter = opts?.bands;
      const halfLifeMs = opts?.halfLifeMs ?? 80;

      let peak = 0;

      // Check active choreographed events first (carries exact tier + driver_band)
      for (const item of state.activeEvents) {
        if (item.dtMs < 0) continue;
        if (tiersFilter && tiersFilter.length > 0 && !tiersFilter.includes(item.event.tier)) {
          continue;
        }
        if (bandsFilter && bandsFilter.length > 0 && !bandsFilter.includes(item.event.driver_band)) {
          continue;
        }
        peak = Math.max(peak, expDecay(item.dtMs, halfLifeMs));
      }

      // Also check raw beat markers if no event matched or stronger beat exists
      for (const beat of normalizedBeatmap.beats) {
        const dt = state.timeMs - beat.time * 1000;
        if (dt < 0 || dt > halfLifeMs * 6) continue;
        if (tiersFilter && tiersFilter.length > 0 && !tiersFilter.includes(beat.tier)) {
          continue;
        }
        if (bandsFilter && bandsFilter.length > 0 && !bandsFilter.includes(beat.dominant_band)) {
          continue;
        }
        const weight = clamp(beat.intensity ?? beat.strength ?? 0.85, 0.1, 1);
        peak = Math.max(peak, expDecay(dt, halfLifeMs) * weight);
      }

      return clamp(peak, 0, 1);
    };

    return {
      ...state,
      beatmap: normalizedBeatmap,
      getImpulse,
    };
  }, [normalizedBeatmap, frame, fps]);

  return (
    <BeatSyncContext.Provider value={value}>{children}</BeatSyncContext.Provider>
  );
};

/**
 * Subscribe to the nearest BeatSyncProvider. Throws if rendered outside a provider.
 */
export function useBeatSync(): BeatSyncContextValue {
  const ctx = useContext(BeatSyncContext);
  if (!ctx) {
    throw new Error(
      'useBeatSync() must be used inside a <BeatSyncProvider beatmap={...}>.'
    );
  }
  return ctx;
}

/**
 * Optional subscription hook — returns null when rendered outside BeatSyncProvider,
 * allowing components to work seamlessly with explicit triggerTimesMs/triggerFrames.
 */
export function useOptionalBeatSync(): BeatSyncContextValue | null {
  return useContext(BeatSyncContext);
}

/**
 * Resolve the strongest post-trigger impulse [0, 1] at `(frame, fps)` from either
 * explicit `triggerTimesMs` / `triggerFrames` OR `BeatSyncContext`.
 */
export function resolveTriggerEnvelope(
  frame: number,
  fps: number,
  beatSync: BeatSyncContextValue | null,
  triggers: BeatTriggerProps,
  halfLifeMs = 75
): { value: number; dtMs: number | null; triggerIndex: number } {
  const timeMs = framesToMs(frame, fps);
  const explicitMs: number[] = [];

  if (triggers.triggerTimesMs && triggers.triggerTimesMs.length > 0) {
    for (const t of triggers.triggerTimesMs) explicitMs.push(t);
  }
  if (triggers.triggerFrames && triggers.triggerFrames.length > 0) {
    for (const f of triggers.triggerFrames) explicitMs.push(framesToMs(f, fps));
  }

  if (explicitMs.length > 0) {
    let bestVal = 0;
    let bestDt: number | null = null;
    let bestIdx = -1;
    for (let i = 0; i < explicitMs.length; i++) {
      const dt = timeMs - explicitMs[i];
      if (dt < 0) continue;
      const v = expDecay(dt, halfLifeMs);
      if (v > bestVal) {
        bestVal = v;
        bestDt = dt;
        bestIdx = i;
      }
    }
    return { value: clamp(bestVal, 0, 1), dtMs: bestDt, triggerIndex: bestIdx };
  }

  if (beatSync) {
    const val = beatSync.getImpulse({
      tiers: triggers.tiers,
      bands: triggers.bands,
      halfLifeMs,
    });
    const active = beatSync.activeEvents.find((ev) => {
      if (ev.dtMs < 0) return false;
      if (triggers.tiers && triggers.tiers.length > 0 && !triggers.tiers.includes(ev.event.tier)) {
        return false;
      }
      if (triggers.bands && triggers.bands.length > 0 && !triggers.bands.includes(ev.event.driver_band)) {
        return false;
      }
      return true;
    });
    return {
      value: val,
      dtMs: active ? active.dtMs : null,
      triggerIndex: active ? active.event.event_id : beatSync.beatIndex,
    };
  }

  return { value: 0, dtMs: null, triggerIndex: -1 };
}
