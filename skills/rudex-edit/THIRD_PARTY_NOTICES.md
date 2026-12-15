# Third-Party Notices & Attributions

`skills/rudex-edit` synthesizes and adapts open-source video editing, motion design, and rendering practices for Rudex.

---

## 1. `lenentwin/edit-skill` (`professional-video-editing`)

Core video editing craft principles, 7-layer compositing architecture, Beatmap v2 specification, 7 directing styles (`S1`–`S7`), 14 AI-edit anti-patterns (`AP-01`–`AP-14`), GLSL shaders (`components/shaders/*.glsl`), and core Remotion components (`components/core/`, `BeatSyncProvider.tsx`, `LayeredStage.tsx`, `CutoutStacker.tsx`, `DepthParallax25D.tsx`, `CameraRig.tsx`, `ExposureFlash.tsx`, `WebGLPostPass.tsx`) are adapted from [lenentwin/edit-skill](https://github.com/lenentwin/edit-skill) under the MIT License:

```text
MIT License

Copyright (c) 2026 Max

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 2. Companion Ecosystem References

Best-practice guidelines distilled into `references/` also incorporate public community conventions from:
- **Remotion Skills** ([remotion-dev/skills](https://github.com/remotion-dev/skills)) — deterministic frame-driven `useCurrentFrame()`, `spring()`/`interpolate()`, `<ThreeCanvas>`, and `remotion render` conventions.
- **Three.js Skills** ([CloudAI-X/threejs-skills](https://github.com/CloudAI-X/threejs-skills)) — linear-space `EffectComposer` pass ordering and frame-independent `AnimationMixer` practices.
- **FFmpeg Skill** ([kajisho5/ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill)) — measure-and-verify mastering workflows (`ffprobe`, `loudnorm`, CFR lock, social reframing).
- **Google Gemini API (`gemini-nano-banana-3`, `gemini-omni-1.2-flash`, `lyria-3.5`)** — official `v1beta` multi-layer transparent PNG, upscaling, and SVG layering contracts.

## 3. Original Rudex Contributions

- Pure Node.js zero-dependency CLI tools (`scripts/rudex-edit-cli.js`, `scripts/nb3-layers.js`) with native PNG RGBA decoding, fringe cleanup, auto-pivot extraction, multi-band beat/pause/drop DSP, and FFmpeg QA contact-sheet rendering.
- Recursive Pass-1 → Pass-2 Nano Banana 3 character sub-layering workflow for 8–14 part 2D rigging.
- `<PuppetRig2D>` hierarchical spring-physics 2D cutout/headbop rig component and `S8 puppet-headbop` directing style.
- Seamless bridge to Rudex's CapCut Desktop (`v193`) & Adobe After Effects (`.jsx`) exporters (`rudex-motion.js`) and Rudex Studio opt-in module toggle.
