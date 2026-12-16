import React, { useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  resolveTriggerEnvelope,
  useOptionalBeatSync,
} from '../audio-reactive/BeatSyncProvider.tsx';
import {
  ERP_HALF_LIVES_MS,
  clamp,
  expDecay,
  framesToMs,
} from '../core/timing.ts';
import type { BeatTriggerProps, CommonEffectProps } from '../core/types.ts';

export type ExposureFlashMode = 'white' | 'warm' | 'cyan' | 'exposure';

export interface ExposureFlashProps extends CommonEffectProps, BeatTriggerProps {
  /** Flash decay half-life in ms (default 25ms, corpus ERP flash half-life). */
  halfLifeMs?: number;
  /** Peak opacity of additive/screen flash veil at intensity=1 (default 0.85). */
  peakOpacity?: number;
  /** Peak CSS brightness boost in 'exposure' or hybrid mode (default 1.85). */
  peakBrightness?: number;
  /** Peak contrast push during flash (default 1.25). */
  peakContrast?: number;
  /** Optional pre-flash dark dip duration in ms (School B punch contrast, default 0 unless beatmap provides preDarkDip). */
  preDarkDipMs?: number;
  /** Brightness floor during pre-flash dark dip (default 0.35). */
  darkDipBrightness?: number;
  /** Color/style preset for the flash bloom. Default 'exposure'. */
  mode?: ExposureFlashMode;
  /** Custom flash tint hex/rgba (overrides preset color). */
  tintColor?: string;
  /** Direct override amount in [0, 1] (adds to/overrides trigger envelope). */
  amount?: number;
  /** Suppress flashes inside protected musical pauses (default true). */
  suppressInPause?: boolean;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

export interface ComputedExposureFlash {
  flash: number;
  darkDip: number;
  brightness: number;
  contrast: number;
  overlayOpacity: number;
}

/**
 * Pure FPS-invariant exposure flash solver for direct unit testing.
 */
export function computeExposureFlashAtTime(params: {
  timeMs: number;
  triggerTimesMs?: number[];
  halfLifeMs?: number;
  preDarkDipMs?: number;
  externalFlash?: number;
  externalDarkDip?: number;
  intensity?: number;
  peakOpacity?: number;
  peakBrightness?: number;
  peakContrast?: number;
  darkDipBrightness?: number;
}): ComputedExposureFlash {
  const {
    timeMs,
    triggerTimesMs,
    halfLifeMs = ERP_HALF_LIVES_MS.flash,
    preDarkDipMs = 0,
    externalFlash = 0,
    externalDarkDip = 0,
    intensity = 1,
    peakOpacity = 0.85,
    peakBrightness = 1.85,
    peakContrast = 1.25,
    darkDipBrightness = 0.35,
  } = params;

  const mult = clamp(intensity, 0, 2);
  let rawFlash = clamp(externalFlash, 0, 1);
  let rawDip = clamp(externalDarkDip, 0, 1);

  if (triggerTimesMs && triggerTimesMs.length > 0) {
    for (const t of triggerTimesMs) {
      const dt = timeMs - t;
      if (dt >= 0) {
        rawFlash = Math.max(rawFlash, expDecay(dt, halfLifeMs));
      } else if (preDarkDipMs > 0 && dt >= -preDarkDipMs && dt < 0) {
        rawDip = Math.max(rawDip, 1);
      }
    }
  }

  const flash = clamp(rawFlash * mult, 0, 1.5);
  const darkDip = flash > 0.05 ? 0 : clamp(rawDip * clamp(mult, 0, 1), 0, 1);

  const brightness =
    darkDip > 0
      ? 1 - darkDip * (1 - clamp(darkDipBrightness, 0.05, 1))
      : 1 + flash * (peakBrightness - 1);

  const contrast =
    darkDip > 0 ? 1 + darkDip * 0.15 : 1 + flash * (peakContrast - 1);

  const overlayOpacity = clamp(flash * peakOpacity, 0, 1);

  return {
    flash,
    darkDip,
    brightness,
    contrast,
    overlayOpacity,
  };
}

const MODE_COLORS: Record<ExposureFlashMode, string> = {
  white: '#ffffff',
  warm: '#ffe8c2',
  cyan: '#c4f5ff',
  exposure: '#ffffff',
};

/**
 * Layer 5 Optical Exposure Flash.
 * Instant-attack, ~25ms half-life exponential decay flash with optional School-B pre-flash dark dip.
 * Works both as a wrapper around scene layers and as a standalone overlay.
 */
export const ExposureFlash: React.FC<ExposureFlashProps> = ({
  intensity = 1,
  enabled = true,
  triggerTimesMs,
  triggerFrames,
  tiers = ['T1_DROP', 'T2_MAJOR'],
  bands,
  halfLifeMs = ERP_HALF_LIVES_MS.flash,
  peakOpacity = 0.85,
  peakBrightness = 1.85,
  peakContrast = 1.25,
  preDarkDipMs = 0,
  darkDipBrightness = 0.35,
  mode = 'exposure',
  tintColor,
  amount,
  suppressInPause = true,
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const beatSync = useOptionalBeatSync();

  const state = useMemo<ComputedExposureFlash>(() => {
    if (!enabled || intensity <= 0) {
      return {
        flash: 0,
        darkDip: 0,
        brightness: 1,
        contrast: 1,
        overlayOpacity: 0,
      };
    }

    if (suppressInPause && beatSync?.inPause) {
      return {
        flash: 0,
        darkDip: 0,
        brightness: 1,
        contrast: 1,
        overlayOpacity: 0,
      };
    }

    const timeMs = framesToMs(frame, fps);
    const hasExplicitTriggers = Boolean(
      (triggerTimesMs && triggerTimesMs.length > 0) ||
        (triggerFrames && triggerFrames.length > 0)
    );

    const explicitTimesMs: number[] = [];
    if (triggerTimesMs) {
      for (const t of triggerTimesMs) explicitTimesMs.push(t);
    }
    if (triggerFrames) {
      for (const f of triggerFrames) explicitTimesMs.push(framesToMs(f, fps));
    }

    let externalFlash = amount ?? 0;
    let externalDarkDip = 0;

    if (!hasExplicitTriggers && beatSync) {
      // Prefer choreographed flashEnvelope when available; fallback to filtered tier impulse
      const trig = resolveTriggerEnvelope(
        frame,
        fps,
        beatSync,
        { tiers, bands },
        halfLifeMs
      );
      externalFlash = Math.max(
        externalFlash,
        beatSync.flashEnvelope > 0 ? beatSync.flashEnvelope : trig.value * 0.75
      );
      externalDarkDip = beatSync.preDarkDip;
    }

    return computeExposureFlashAtTime({
      timeMs,
      triggerTimesMs: hasExplicitTriggers ? explicitTimesMs : undefined,
      halfLifeMs,
      preDarkDipMs,
      externalFlash,
      externalDarkDip,
      intensity,
      peakOpacity,
      peakBrightness,
      peakContrast,
      darkDipBrightness,
    });
  }, [
    enabled,
    intensity,
    suppressInPause,
    beatSync,
    frame,
    fps,
    triggerTimesMs,
    triggerFrames,
    tiers,
    bands,
    halfLifeMs,
    preDarkDipMs,
    amount,
    peakOpacity,
    peakBrightness,
    peakContrast,
    darkDipBrightness,
  ]);

  const fill = tintColor ?? MODE_COLORS[mode];
  const withAlphaColor = (rawColor: string, alphaFactor: number): string => {
    const c = String(rawColor || '#ffffff').trim();
    const a = clamp(alphaFactor, 0, 1);
    const hex6 = /^#([0-9a-f]{6})$/i.exec(c);
    if (hex6) {
      const r = parseInt(hex6[1].slice(0, 2), 16);
      const g = parseInt(hex6[1].slice(2, 4), 16);
      const b = parseInt(hex6[1].slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
    }
    const hex3 = /^#([0-9a-f]{3})$/i.exec(c);
    if (hex3) {
      const r = parseInt(hex3[1][0] + hex3[1][0], 16);
      const g = parseInt(hex3[1][1] + hex3[1][1], 16);
      const b = parseInt(hex3[1][2] + hex3[1][2], 16);
      return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
    }
    const rgbaM = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(c);
    if (rgbaM) {
      const baseA = rgbaM[4] !== undefined ? clamp(Number(rgbaM[4]), 0, 1) : 1;
      return `rgba(${rgbaM[1]}, ${rgbaM[2]}, ${rgbaM[3]}, ${(baseA * a).toFixed(3)})`;
    }
    return `color-mix(in srgb, ${c} ${Math.round(a * 100)}%, transparent)`;
  };
  const needsFilter =
    Math.abs(state.brightness - 1) > 0.005 || Math.abs(state.contrast - 1) > 0.005;

  const filterStr =
    needsFilter && (mode === 'exposure' || state.darkDip > 0)
      ? `brightness(${state.brightness.toFixed(3)}) contrast(${state.contrast.toFixed(3)})`
      : undefined;

  const overlay =
    state.overlayOpacity > 0.003 ? (
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background:
            mode === 'exposure'
              ? `radial-gradient(circle at 50% 50%, ${fill} 0%, ${withAlphaColor(fill, 0.8)} 55%, ${withAlphaColor(fill, 0.467)} 100%)`
              : fill,
          mixBlendMode: mode === 'exposure' ? 'screen' : 'lighten',
          opacity: state.overlayOpacity,
        }}
      />
    ) : null;

  const darkVeil =
    !children && state.darkDip > 0.01 ? (
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          backgroundColor: '#000000',
          opacity: clamp(state.darkDip * (1 - darkDipBrightness), 0, 0.92),
        }}
      />
    ) : null;

  if (!children) {
    return (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          ...style,
        }}
      >
        {darkVeil}
        {overlay}
      </div>
    );
  }

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        ...style,
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          filter: filterStr,
          willChange: filterStr ? 'filter' : undefined,
        }}
      >
        {children}
      </div>
      {overlay}
    </div>
  );
};
