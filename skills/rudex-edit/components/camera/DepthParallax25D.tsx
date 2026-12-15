import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import {
  clamp,
  framesToMs,
  scaleByViewport,
} from '../core/timing.ts';
import type { CommonEffectProps } from '../core/types.ts';

export interface Camera25DState {
  /** Camera world X coordinate (in reference px, 0 = stage center). */
  x: number;
  /** Camera world Y coordinate (in reference px, 0 = stage center). */
  y: number;
  /** Camera world Z coordinate (negative = pulled back toward viewer, e.g. -900). */
  z: number;
  /** Camera yaw rotation in degrees. Default 0. */
  yawDeg?: number;
  /** Camera pitch rotation in degrees. Default 0. */
  pitchDeg?: number;
  /** Perspective focal length in reference px (default 900). */
  focalLength?: number;
}

export interface ProjectedPlane25D {
  /** Screen X coordinate relative to viewport center (px). */
  screenX: number;
  /** Screen Y coordinate relative to viewport center (px). */
  screenY: number;
  /** Perspective scale factor (focalLength / dz). */
  scale: number;
  /** Positive camera-space depth along view axis. */
  depth: number;
  /** Whether plane sits in front of the near clipping plane. */
  visible: boolean;
}

/**
 * Pure 2.5D perspective projection function (`x, y, z, yaw, pitch, focalLength`).
 * Exported directly for deterministic Node unit testing & Canvas 2D reuse.
 */
export function projectPlane25D(
  worldX: number,
  worldY: number,
  worldZ: number,
  camera: Camera25DState
): ProjectedPlane25D {
  const f = Math.max(50, camera.focalLength ?? 900);
  const dx = worldX - camera.x;
  const dy = worldY - camera.y;
  const dz = worldZ - camera.z;

  const yaw = ((camera.yawDeg ?? 0) * Math.PI) / 180;
  const pitch = ((camera.pitchDeg ?? 0) * Math.PI) / 180;

  // Rotate world offset by inverse camera yaw (around Y) then pitch (around X)
  const cosY = Math.cos(-yaw);
  const sinY = Math.sin(-yaw);
  const rx = dx * cosY + dz * sinY;
  const rz1 = -dx * sinY + dz * cosY;

  const cosP = Math.cos(-pitch);
  const sinP = Math.sin(-pitch);
  const ry = dy * cosP - rz1 * sinP;
  const rz = dy * sinP + rz1 * cosP;

  const nearPlane = 20;
  if (rz <= nearPlane) {
    return { screenX: 0, screenY: 0, scale: 0, depth: rz, visible: false };
  }

  const scale = f / rz;
  return {
    screenX: rx * scale,
    screenY: ry * scale,
    scale,
    depth: rz,
    visible: true,
  };
}

export interface DepthPlaneItem {
  id: string;
  /** World X position in 1080p-reference coordinates (0 = center). */
  x: number;
  /** World Y position in 1080p-reference coordinates (0 = center). */
  y: number;
  /** World Z depth (larger Z = further away; e.g. bg = 200, mid = 0, hero = -120). */
  z: number;
  /** Plane width as fraction of viewport minor axis (default 0.55). */
  widthRatio?: number;
  /** Plane height as fraction of viewport minor axis (default 0.72). */
  heightRatio?: number;
  /** Optional local Y-axis card tilt in degrees. */
  rotateYDeg?: number;
  /** Optional local Z-axis card tilt in degrees. */
  rotateZDeg?: number;
  /** Mark as hero plane so `backgroundDesat` leaves this plane in full vibrant color (`v13` style). */
  isHero?: boolean;
  /** Cast realistic drop shadow onto rear planes (`v13`/`v14` cutout look). Default true. */
  castShadow?: boolean;
  /** Plane visual content (image, cutout, card, typography). */
  content: React.ReactNode;
}

export interface DepthParallax25DProps extends CommonEffectProps {
  /** Camera state (static object or pure function of timeMs for FPS-invariant animation). */
  camera: Camera25DState | ((timeMs: number) => Camera25DState);
  /** Z-ordered parallax planes to project onto the stage. */
  planes: DepthPlaneItem[];
  /** Z coordinate in crisp focus for automatic depth-of-field blur. Default 0. */
  focusDepth?: number;
  /** Maximum depth-of-field blur radius at 1080p minor axis. Default 12px. */
  maxDofBlurPx?: number;
  /** Distance from `focusDepth` over which DOF blur ramps to max. Default 550. */
  dofRange?: number;
  /** Selective background desaturation [0..1] on non-hero planes (v13 hero-lock!). Default 0. */
  backgroundDesat?: number;
  /** Studio stage backdrop color or radial gradient. Default radial studio white (`v13`). */
  background?: string;
  style?: React.CSSProperties;
}

/**
 * True 2.5D Perspective Projection Stage (Layer 1 / Layer 2).
 * Projects Z-layered parallax planes with automatic painter's-algorithm Z-sorting,
 * focal-plane depth-of-field blur, extruded cutout cast shadows, and selective
 * background desaturation for hero locks (`v13` / `v10` diorama worlds).
 */
export const DepthParallax25D: React.FC<DepthParallax25DProps> = ({
  intensity = 1,
  enabled = true,
  camera,
  planes,
  focusDepth = 0,
  maxDofBlurPx = 12,
  dofRange = 550,
  backgroundDesat = 0,
  background = 'radial-gradient(circle at 50% 45%, #FFFFFF 0%, #EAECEF 72%, #D4D8DF 100%)',
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();

  const timeMs = framesToMs(frame, fps);
  const clampedIntensity = clamp(intensity, 0, 2);
  const camState = typeof camera === 'function' ? camera(timeMs) : camera;

  // Scale reference world coordinates cleanly to arbitrary viewport resolution
  const resScale = Math.min(width, height) / 1080;
  const minor = Math.min(width, height);

  const projected = planes
    .map((plane) => {
      const proj = enabled
        ? projectPlane25D(plane.x, plane.y, plane.z, camState)
        : {
            screenX: plane.x,
            screenY: plane.y,
            scale: 1,
            depth: 900 + plane.z,
            visible: true,
          };
      return { plane, proj };
    })
    .filter((entry) => entry.proj.visible)
    // Painter's algorithm: farthest (largest depth) drawn first
    .sort((a, b) => b.proj.depth - a.proj.depth);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background,
        perspective: `${Math.round((camState.focalLength ?? 900) * resScale)}px`,
        ...style,
      }}
    >
      {projected.map(({ plane, proj }, zIndex) => {
        const w = minor * (plane.widthRatio ?? 0.55);
        const h = minor * (plane.heightRatio ?? 0.72);
        const sx = width * 0.5 + proj.screenX * resScale - w * 0.5;
        const sy = height * 0.5 + proj.screenY * resScale - h * 0.5;

        const dofDist = Math.abs(plane.z - focusDepth);
        const dofNorm = clamp(dofDist / Math.max(1, dofRange), 0, 1);
        const dofBlur =
          enabled && maxDofBlurPx > 0
            ? scaleByViewport(maxDofBlurPx * dofNorm * clampedIntensity, width, height)
            : 0;

        const sat = plane.isHero ? 1 : 1 - clamp(backgroundDesat, 0, 1);

        const filters: string[] = [];
        if (dofBlur > 0.15) {
          filters.push(`blur(${dofBlur.toFixed(2)}px)`);
        }
        if (sat < 0.995) {
          filters.push(`saturate(${sat.toFixed(3)})`);
        }
        if (plane.castShadow !== false) {
          // Cast shadow shifts subtly with camera X for physical parallax grounding
          const shadowX = scaleByViewport(
            clamp((plane.x - camState.x) * 0.035, -24, 24),
            width,
            height
          );
          const shadowY = scaleByViewport(18, width, height);
          const shadowBlur = scaleByViewport(28, width, height);
          filters.push(
            `drop-shadow(${shadowX.toFixed(1)}px ${shadowY.toFixed(
              1
            )}px ${shadowBlur.toFixed(1)}px rgba(10, 14, 24, 0.34))`
          );
        }

        const localTilt =
          (plane.rotateYDeg ? ` rotateY(${plane.rotateYDeg.toFixed(2)}deg)` : '') +
          (plane.rotateZDeg ? ` rotateZ(${plane.rotateZDeg.toFixed(2)}deg)` : '');

        return (
          <div
            key={plane.id}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: w,
              height: h,
              zIndex: zIndex + 1,
              transform: `translate3d(${sx.toFixed(2)}px, ${sy.toFixed(
                2
              )}px, 0) scale(${proj.scale.toFixed(5)})${localTilt}`,
              transformOrigin: '50% 50%',
              filter: filters.length > 0 ? filters.join(' ') : undefined,
              willChange: 'transform, filter',
            }}
          >
            {plane.content}
          </div>
        );
      })}
    </div>
  );
};
