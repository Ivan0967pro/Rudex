import React, { useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { useOptionalBeatSync } from '../audio-reactive/BeatSyncProvider.tsx';
import { seededRange } from '../core/deterministic.ts';
import {
  clamp,
  easeOutBack,
  easeOutExpo,
  framesToMs,
  lerp,
  scaleByViewport,
} from '../core/timing.ts';
import type { CommonEffectProps } from '../core/types.ts';

export interface CutoutItem {
  id?: string;
  /** Cutout visual element (transparent PNG, SVG, styled card, etc.). */
  content: React.ReactNode;
  /** Explicit appearance time in ms (overrides uniform/beat spacing). */
  enterMs?: number;
  /** Resting normalized X center in [0, 1] (default deterministic spread around 0.5). */
  x?: number;
  /** Resting normalized Y center in [0, 1] (default deterministic spread around 0.5). */
  y?: number;
  /** Resting scale multiplier (default 1.0). */
  scale?: number;
  /** Resting Z-rotation in degrees (default deterministic tilt). */
  rotateDeg?: number;
  /** Optional width as fraction of viewport minor axis (default 0.48). */
  widthFrac?: number;
}

export interface CutoutStackerProps extends CommonEffectProps {
  /** Cutouts to stack sequentially onto the canvas. */
  items: CutoutItem[];
  /** Sequence start timestamp in ms (default 0). */
  startMs?: number;
  /** Uniform time interval between cutouts when enterMs is omitted and no BeatSyncProvider is used (default 240ms). */
  stepMs?: number;
  /** Slap-in animation duration per cutout in ms (default 170ms). */
  slamDurationMs?: number;
  /** Optional paper/sticker outline stroke glow color (set null to disable). Default '#ffffff'. */
  stickerHaloColor?: string | null;
  /** Sticker outline halo thickness at 1080p minor axis (default 6px). */
  stickerHaloPx?: number;
  /** Auto-sync cutout entrances to Beatmap beats when item.enterMs is omitted (default true). */
  syncToBeats?: boolean;
  /** Max deterministic rotation jitter in degrees when item.rotateDeg is omitted (default 9°). */
  maxJitterDeg?: number;
  style?: React.CSSProperties;
}

/**
 * Layer 1/2 Rapid Magazine / Sticker Cutout Stacker.
 * Slaps alpha-cutout subjects or graphic stickers onto the frame on beats with overshoot spring physics,
 * deterministic layout scatter, crisp sticker rim halo, and layered drop shadows.
 */
export const CutoutStacker: React.FC<CutoutStackerProps> = ({
  intensity = 1,
  enabled = true,
  seed = 505,
  items,
  startMs = 0,
  stepMs = 240,
  slamDurationMs = 170,
  stickerHaloColor = '#ffffff',
  stickerHaloPx = 6,
  syncToBeats = true,
  maxJitterDeg = 9,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatSync = useOptionalBeatSync();

  const beatmapBeats = beatSync?.beatmap?.beats;

  const resolved = useMemo(() => {
    const beatTimesMs =
      syncToBeats && beatmapBeats
        ? beatmapBeats
            .map((b) => b.time * 1000)
            .filter((t) => t >= startMs - 10)
        : [];

    return items.map((item, idx) => {
      const enterMs =
        item.enterMs ??
        (beatTimesMs[idx] !== undefined
          ? beatTimesMs[idx]
          : startMs + idx * stepMs);

      const x = item.x ?? clamp(0.5 + seededRange(seed + 11, -0.22, 0.22, idx), 0.14, 0.86);
      const y = item.y ?? clamp(0.5 + seededRange(seed + 23, -0.18, 0.18, idx), 0.16, 0.84);
      const rot =
        item.rotateDeg ?? seededRange(seed + 37, -maxJitterDeg, maxJitterDeg, idx);

      return {
        key: item.id ?? `cutout-${idx}`,
        content: item.content,
        enterMs,
        x,
        y,
        scale: item.scale ?? 1,
        rotateDeg: rot,
        widthFrac: item.widthFrac ?? 0.48,
      };
    });
  }, [items, syncToBeats, beatmapBeats, startMs, stepMs, seed, maxJitterDeg]);

  if (!enabled || resolved.length === 0) return null;

  const timeMs = framesToMs(frame, fps);
  const mult = clamp(intensity, 0, 2);
  const minor = Math.min(width, height);
  const haloPx = scaleByViewport(stickerHaloPx, width, height);
  const shadowY = scaleByViewport(16, width, height);
  const shadowBlur = scaleByViewport(28, width, height);
  const beatBump = beatSync && !beatSync.inPause ? beatSync.beatPulse * 0.025 * mult : 0;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        ...style,
      }}
    >
      {resolved.map((item, idx) => {
        const dt = timeMs - item.enterMs;
        if (dt < 0) return null;

        const u = clamp(dt / Math.max(1, slamDurationMs), 0, 1);
        // Slams down from elevated scale with slight overshoot settle
        const enterScale = lerp(1.55, 1, easeOutBack(u, 1.35));
        const enterOpacity = easeOutExpo(clamp(u * 3, 0, 1));
        const enterRot = lerp(item.rotateDeg + (idx % 2 === 0 ? -12 : 12), item.rotateDeg, easeOutExpo(u));
        const finalScale = item.scale * enterScale * (1 + beatBump);
        const itemW = minor * item.widthFrac;

        const filters: string[] = [];
        if (stickerHaloColor && haloPx > 0.2) {
          const h = haloPx.toFixed(1);
          filters.push(`drop-shadow(${h}px 0 0 ${stickerHaloColor})`);
          filters.push(`drop-shadow(-${h}px 0 0 ${stickerHaloColor})`);
          filters.push(`drop-shadow(0 ${h}px 0 ${stickerHaloColor})`);
          filters.push(`drop-shadow(0 -${h}px 0 ${stickerHaloColor})`);
        }
        filters.push(
          `drop-shadow(0 ${shadowY.toFixed(1)}px ${shadowBlur.toFixed(1)}px rgba(0, 0, 0, 0.5))`
        );

        return (
          <div
            key={item.key}
            style={{
              position: 'absolute',
              left: `${(item.x * 100).toFixed(3)}%`,
              top: `${(item.y * 100).toFixed(3)}%`,
              width: `${itemW.toFixed(1)}px`,
              transform: `translate(-50%, -50%) scale(${finalScale.toFixed(
                4
              )}) rotate(${enterRot.toFixed(2)}deg)`,
              opacity: enterOpacity,
              filter: filters.join(' '),
              zIndex: idx + 1,
            }}
          >
            {item.content}
          </div>
        );
      })}
    </div>
  );
};
