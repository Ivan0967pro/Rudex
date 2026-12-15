import React from 'react';
import type { LayerSlot } from '../core/types.ts';

export interface StageLayerProps {
  slot: LayerSlot;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/**
 * Declarative marker component for placing content into one of the Strict 7-Layer Stack slots
 * inside <LayeredStage>.
 */
export const StageLayer: React.FC<StageLayerProps> = ({ children }) => {
  return <>{children}</>;
};

export interface LayeredStageProps {
  /** Layer 0: Background plate / studio void / strobe canvas. */
  bg?: React.ReactNode;
  /** Layer 1: Midground 2.5D/3D planes, occluded roto type, PiP/cards. */
  depth?: React.ReactNode;
  /** Layer 2: Foreground hero subject / rotoscoped alpha matte + shadow. */
  hero?: React.ReactNode;
  /** Layer 3: World-integrated typography, HUD & tracked vectors. */
  worldType?: React.ReactNode;
  /**
   * Layer 4: Virtual camera wrapper function (e.g. `(scene) => <CameraRig>{scene}</CameraRig>`).
   * Wraps Layers 0..3 so world-integrated elements move coherently with the camera.
   */
  cameraWrapper?: (worldScene: React.ReactNode) => React.ReactNode;
  /**
   * Layer 5: Lens / optical impact wrapper function.
   * Nest inner-to-outer in exact execution order 5b -> 5d -> 5f:
   * `(scene) => <ExposureFlash><ChromaticAberration><MotionBlurBus>{scene}</MotionBlurBus></ChromaticAberration></ExposureFlash>`.
   */
  opticalBusWrapper?: (cameraScene: React.ReactNode) => React.ReactNode;
  /** Layer 5 optional additive optical overlay elements rendered inside the optical bus slot. */
  opticalOverlay?: React.ReactNode;
  /** Layer 6: Master grade, 45° halftone, letterbox/rounded chrome, watermark (locked to viewport, outside camera shake). */
  finishing?: React.ReactNode;
  /** Optional declarative <StageLayer slot="..." /> children (merged with slot props). */
  children?: React.ReactNode;
  /** Stage base background color (default '#000000'). */
  backgroundColor?: string;
  style?: React.CSSProperties;
}

const SLOT_Z_INDEX: Record<LayerSlot, number> = {
  bg: 0,
  depth: 10,
  hero: 20,
  worldType: 30,
  camera: 40,
  opticalBus: 50,
  finishing: 60,
};

/**
 * Strict 7-Layer Compositing Stack Coordinator.
 * Enforces deterministic render order:
 *   L0 (bg) -> L1 (depth) -> L2 (hero) -> L3 (worldType)
 *     wrapped by L4 (cameraWrapper)
 *       wrapped by L5 (opticalBusWrapper + opticalOverlay)
 *         topped by L6 (finishing chrome locked to viewport).
 */
export const LayeredStage: React.FC<LayeredStageProps> = ({
  bg,
  depth,
  hero,
  worldType,
  cameraWrapper,
  opticalBusWrapper,
  opticalOverlay,
  finishing,
  children,
  backgroundColor = '#000000',
  style,
}) => {
  const buckets: Record<LayerSlot, React.ReactNode[]> = {
    bg: bg ? [bg] : [],
    depth: depth ? [depth] : [],
    hero: hero ? [hero] : [],
    worldType: worldType ? [worldType] : [],
    camera: [],
    opticalBus: opticalOverlay ? [opticalOverlay] : [],
    finishing: finishing ? [finishing] : [],
  };

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<StageLayerProps>(child)) return;
    if (child.type === StageLayer && child.props.slot) {
      buckets[child.props.slot].push(child.props.children);
    } else {
      // Unwrapped children default to hero plane
      buckets.hero.push(child);
    }
  });

  const worldScene = (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {buckets.bg.length > 0 && (
        <div
          data-layer="bg"
          style={{ position: 'absolute', inset: 0, zIndex: SLOT_Z_INDEX.bg }}
        >
          {buckets.bg}
        </div>
      )}
      {buckets.depth.length > 0 && (
        <div
          data-layer="depth"
          style={{ position: 'absolute', inset: 0, zIndex: SLOT_Z_INDEX.depth }}
        >
          {buckets.depth}
        </div>
      )}
      {buckets.hero.length > 0 && (
        <div
          data-layer="hero"
          style={{ position: 'absolute', inset: 0, zIndex: SLOT_Z_INDEX.hero }}
        >
          {buckets.hero}
        </div>
      )}
      {buckets.worldType.length > 0 && (
        <div
          data-layer="worldType"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: SLOT_Z_INDEX.worldType,
            pointerEvents: 'none',
          }}
        >
          {buckets.worldType}
        </div>
      )}
    </div>
  );

  const cameraScene = cameraWrapper ? cameraWrapper(worldScene) : worldScene;

  const opticalContent = (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      <div style={{ position: 'absolute', inset: 0 }}>{cameraScene}</div>
      {buckets.camera.length > 0 && (
        <div
          data-layer="camera"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: SLOT_Z_INDEX.camera,
            pointerEvents: 'none',
          }}
        >
          {buckets.camera}
        </div>
      )}
      {buckets.opticalBus.length > 0 && (
        <div
          data-layer="opticalBus"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: SLOT_Z_INDEX.opticalBus,
            pointerEvents: 'none',
          }}
        >
          {buckets.opticalBus}
        </div>
      )}
    </div>
  );

  const opticalScene = opticalBusWrapper
    ? opticalBusWrapper(opticalContent)
    : opticalContent;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor,
        ...style,
      }}
    >
      <div style={{ position: 'absolute', inset: 0 }}>{opticalScene}</div>

      {buckets.finishing.length > 0 && (
        <div
          data-layer="finishing"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: SLOT_Z_INDEX.finishing,
            pointerEvents: 'none',
          }}
        >
          {buckets.finishing}
        </div>
      )}
    </div>
  );
};
