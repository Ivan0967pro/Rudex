# Render Engines: Remotion, S8 Starter Template, PuppetRig2D, WebGL/GLSL, Three.js & CapCut/AE

---

## 1. Ready-to-Run S8 Remotion Starter Template (`templates/s8-starter/`)

For `S8 puppet-headbop` or any layered 2D beat-synced Remotion project, **copy `templates/s8-starter/`** instead of rebuilding Remotion boilerplate from scratch:
- `package.json` — `remotion`, `@remotion/cli`, `react`, `react-dom`, plus `dev`, `render:draft`, and `render` scripts.
- `src/index.ts` & `src/Root.tsx` — registered `PuppetHeadbop` composition with configurable `width`, `height`, `fps`, `durationInFrames`, and `draftNoFx` prop.
- `src/PuppetHeadbopScene.tsx` — complete working composition wired to `<BeatSyncProvider>`, `<LayeredStage>`, `<Audio>`, `<PuppetRig2D>`, `<CameraRig>`, and `<ExposureFlash>`.
- Run `node scripts/prepare-s8.js <work> <new-project> <aspect>`. JSON files belong to `src/data/`, media to `public/`. The project resolves FPS, duration and the four-beat draft from the map. Set `acts` and the optional `phrase` preset in the scene defaults. See the [starter](../templates/s8-starter/README.md).

---

## 2. Remotion Deterministic Rules

Remotion renders frames in parallel headless Chromium workers out of order. Every component MUST be a pure function of `(frame, fps)`:
1. **Frame-Driven Everything:** Read `useCurrentFrame()` and `useVideoConfig()`.
2. **Forbidden Non-Deterministic APIs:** Never use CSS `transition`, CSS `@keyframes`, Tailwind `animate-*`, `Math.random()`, `Date.now()`, or `requestAnimationFrame`. Use `components/core/deterministic.ts` (`seededRandom`, `dampedShake2D`) and `components/core/timing.ts` (`msToFrames`, `smoothstep`, `expDecay`).
3. **Media & Audio:** Always load local images via `<Img src={staticFile('...')} />` and sample-accurate PCM audio via `<Audio src={staticFile('track.wav')} />`. Use `<Sequence premountFor={fps}>` for shot scheduling.
4. **Render Command:**
   ```bash
   npx remotion render src/index.ts PuppetHeadbop out/raw.mp4 --codec=h264 --crf=16 --pixel-format=yuv420p
   ```

---

## 3. `<PuppetRig2D>` — Hierarchical 2D Affine Matrix & Smooth Physics Engine

Located at `components/compositing/PuppetRig2D.tsx` with pure zero-dependency math in `components/compositing/puppetPhysics.ts`.

### True Parent → Child Matrix Hierarchy (Independent of Z-Order)
`solvePuppetHierarchy()` computes each layer's local pivot matrix `localMatrix = T(p + t) * R(θ) * S(sx, sy) * T(-p)` and recursively multiplies `worldMatrix = parentWorldMatrix * localMatrix` before sorting layers by `zIndex` for rendering:

```text
torso (root, hip pivot, zIndex 30)
├── skirt / cape (waist pivot, zIndex 15–20)
├── arm_left / arm_right (shoulder pivots, zIndex 25 / 35)
└── head (neck pivot, zIndex 40)
    ├── hair_back (crown pivot, zIndex 10 — DRAWN BEHIND TORSO while inheriting head's exact world transform!)
    ├── expression (locked rigidly to head, zIndex 45)
    ├── hair_front (forehead pivot, zIndex 50 — secondary follow-through swing)
    └── bow / ears / accessory (root pivot, zIndex 55 — snappy overshoot)
```

### C1-Smooth Beat Envelope & Anti-Jitter Physics (FPS-Invariant)
- **Pre-beat anticipation (`smoothBeatEnvelope` vs `PuppetRig2D`):** Low-level `smoothBeatEnvelope` ramps smoothly across `[-anticipationMs, 0]` (`default 75 ms`), while high-level `computePuppetPartPose` / `<PuppetRig2D>` default to `115 ms` for expressive character anticipation before decaying exponentially on `dtMs > 0`. Both eliminate harsh single-frame teleports at `60 / 120 fps` and produce identical world poses across `24 / 30 / 60 / 120 fps` at any wall-clock `timeMs`.
- **Musical Dynamics:** Scales amplitude by beat `strength`, `tier` (`T1_DROP` > `T2_MAJOR` > `T3_BEAT` > `T4_SUB`), and 4-beat phrase weights (`[1.0, 0.72, 0.88, 0.64]`).
- **Clipped-Edge Protection:** Reads `clippedEdges` from `layers-manifest.json` (`allowClippedDrift={false}` by default) so a limb/hair cutout touching the source canvas edge will not drift inward into view.

### Complete Working Usage Example
```tsx
import React from 'react';
import { Audio, Img, staticFile } from 'remotion';
import {
  BeatSyncProvider,
  CameraRig,
  ExposureFlash,
  LayeredStage,
  PuppetRig2D,
} from './components';
import manifest from '../work/layers-manifest.json';
import beatmap from '../work/beatmap.json';

export const HeadbopEdit: React.FC<{ draftNoFx?: boolean }> = ({ draftNoFx = false }) => (
  <BeatSyncProvider beatmap={beatmap}>
    <Audio src={staticFile('track.wav')} />
    <LayeredStage
      bg={
        <Img
          src={staticFile('layers/background_clean.png')}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      }
      hero={
        <PuppetRig2D
          manifest={manifest}
          assetBaseUrl={staticFile('puppet-parts')}
          preset="headbop"
          bobIntensity={1.0}
          alternateTiltDeg={8.5}
          squashAmount={0.055}
          anticipationMs={75}
          dropExpressionSrc={staticFile('puppet-parts/head_excited.png')}
          blinkExpressionSrc={staticFile('puppet-parts/head_blink.png')}
        />
      }
      cameraWrapper={
        draftNoFx
          ? undefined
          : (scene) => (
              <CameraRig punchZoom={0.055} shakeAmpPx={5} edgeSafety="overscale">
                {scene}
              </CameraRig>
            )
      }
      opticalBusWrapper={
        draftNoFx
          ? undefined
          : (scene) => (
              <ExposureFlash mode="exposure" peakOpacity={0.5}>
                {scene}
              </ExposureFlash>
            )
      }
    />
  </BeatSyncProvider>
);
```

---

## 4. Optional WebGL / GLSL (`<WebGLPostPass>`), Three.js & CapCut/AE

Use these ONLY when the creative brief or reference explicitly needs them:

- **WebGL / GLSL (`components/effects/WebGLPostPass.tsx` + `components/shaders/*.glsl`):** `radial_zoom_blur`, `liquid_warp` (`mirrorUV()`), `edge_chromatic`, `halftone_45` (`L6b`), `crt_scanline`. Never fake directional/radial blur with CSS `filter: blur()`.
- **Three.js / `@remotion/three`:** Wrap inside `<ThreeCanvas width={width} height={height}>`, drive transforms and `AnimationMixer.setTime(frame / fps)` deterministically from `useCurrentFrame()`, and keep `EffectComposer` linear: `RenderPass → Bloom/SSAO → SMAAPass → OutputPass → FXAAPass`. Dispose geometries/materials/render targets on unmount.
- **CapCut Desktop / After Effects Export (only when requested):**
  Build a `<work>/project.json` motion spec (with `name`, `width`, `height`, `fps`, `audio_path` / `layers` / `texts` / `subtitles` — see `skills/rudex-pc/references/motion-studio.md`), then run:
  ```bash
  node <EDIT_ROOT>/scripts/rudex-edit-cli.js export-capcut --spec <work>/project.json --drafts-dir <work>/capcut-drafts --name <draft-name>
  node <EDIT_ROOT>/scripts/rudex-edit-cli.js export-ae --spec <work>/project.json --out <work>/edit.jsx
  ```
