---
name: rudex-edit
description: Create and review music edits, AMVs, character headbops, animation from stills, kinetic typography, parallax, video mastering and CapCut or After Effects exports from source media. Use for эдит, твинслоп, оживи фото, анимация под бит, монтаж по референсу. Supports local beat analysis, optional Nano Banana 3 layers, Remotion and FFmpeg. Never use for desktop GUI automation, MS Paint, SSH, Android ADB, or standalone static image generation.
---

# Rudex Edit — Video Editing, Motion Design & Nano Banana 3 Animation Studio

Produce beat-synced music edits, 2.5D parallax scenes, and hierarchical 2D puppet animations across `24 / 30 / 60 / 120 fps` using zero-dependency Node.js + FFmpeg CLI tools (`scripts/nb3-layers.js`, `scripts/rudex-edit-cli.js`), Nano Banana 3 RGBA layering, Remotion (`components/` + `templates/s8-starter/`), and optional WebGL / Three.js / CapCut / After Effects workflows.

---

## Core Principles (Always Enforced)

1. **Millisecond-Invariance:** Author every transition, anticipation ramp, spring lag, and flash half-life in wall-clock milliseconds via `msToFrames(ms, fps)` — never hardcode frame counts (`3f`, `6f`, `12f`).
2. **True Motion & Hierarchy, Never Rigid Stickers:** For 2D character animation, use `<PuppetRig2D>`'s parent → child matrix hierarchy (`torso → head → hair/ears/bow/expression`) with `C1`-smooth pre-beat anticipation (`anticipationMs`) and beat-strength scaling. Never animate parts independently without parent inheritance.
3. **Edge & Alpha Hygiene:** Check `clippedEdges` in `layers-manifest.json` before animating. If a limb/hair/prop touches the source canvas border, never drift it inward into view — crop tighter or extend the artwork. `allowClippedDrift={false}` limits local translation only. Check both extreme poses after camera and parent transforms. Clean sparse alpha fringes (`--clean-fringe`) on every RGBA layer.
4. **Draft Motion First, Polish Second:** Always render a short **2–4 beat draft around `primary_drop` with FX disabled** first, inspect extreme poses via `read_file`, fix any neck gaps, clipped edges, or jitter, and only then render the full timeline with camera/FX.
5. **No Unverified Completion:** Never declare a render finished until `validate-render` returns `technical_ok: true` AND you visually inspect `overview_qa.jpg` + `key_poses_qa.jpg` (or `cut_verify.jpg`) via `read_file` and confirm zero visual defects.

---

## Progressive Disclosure Routing Map

Load ONLY the reference file needed for your current task — do not preload all four upfront:

| Load When You Need To… | Reference File |
|---|---|
| Split stills into RGBA layers with Nano Banana 3 (`v1beta` Interactions API, recursive Pass 1 → Pass 2 via `--from-manifest`, `clippedEdges`, `mask-edit`, `upscale`, `svg-layers`, or `image-generator` fallback) | [references/nano-banana-3-layers.md](references/nano-banana-3-layers.md) |
| Run audio DSP (`primary_drop` vs `drop_candidates`, `--drop-sec`, piecewise tempo, Schools `A`–`E`), Beatmap v2 guardrails, FFmpeg mastering, or strict QA (`technical_ok`, `key_poses_qa.jpg`, `cut_verify.jpg`) | [references/beat-sync-and-qa.md](references/beat-sync-and-qa.md) |
| Assemble Remotion scenes (`templates/s8-starter/`, `<BeatSyncProvider>`, `<LayeredStage>`, `<PuppetRig2D>`, `<CameraRig>`, `<ExposureFlash>`), WebGL/GLSL shaders, Three.js `@remotion/three`, or CapCut / After Effects export | [references/engines-remotion-three-puppet.md](references/engines-remotion-three-puppet.md) |
| Pick among the 8 directing styles (`S1`–`S8`), 7-layer compositing stack, 8 effect chains, typography/safe-zone budgets, or anti-pattern checklist (`AP-01`–`AP-14`) | [references/editing-craft-and-styles.md](references/editing-craft-and-styles.md) |

---

## Route the request

- Start from the reference, requested format and deliverable. A looping portrait, an AMV and an editable project need different plans. Pick the style before generating the beatmap.
- For existing footage skip layer extraction. For already-separated artwork inspect the layers directly. Use only the necessary compositing slots. Do not invent text, actors, backgrounds, scene changes or watermarks.
- Stages 3–4 below describe the S8 portrait workflow. For live footage, type or 3D, draft the same musical passage using the selected engine. If a tool is unavailable, state the limitation and use a supported local alternative.
- Use one FPS throughout. After any timing change regenerate the beatmap and inspect the new draft. Use one primary audio map when handing off to an editor.

## 6-Stage Core Production Workflow

### Stage 1: Reference & Input Audit
1. **Break down the reference first (if provided):** Inspect the reference video (`read_file`) and note its **aspect ratio**, **act structure** (e.g., intro title/card → transition → buildup → drop world/framing switch), **camera rhythm**, and **background treatment**. Do not flatten a multi-act reference into one static composition.
2. **Audit source art & audio:** Inspect source image edges for clipped limbs/hair/props before rigging. Identify the musical structure and confirm where the real primary drop hits (do not blindly trust an intro accent).

### Stage 2: Audio Telemetry & Choreography
*(Resolve `<EDIT_ROOT>` to `~/.gemini/config/plugins/rudex/skills/rudex-edit` — or `./skills/rudex-edit` inside a repo checkout — so commands work from any workspace `cwd`.)*
```bash
node <EDIT_ROOT>/scripts/rudex-edit-cli.js analyze-audio <audio-or-video> -o <work>/audio-analysis.json --fps 60 --wav-out <work>/track.wav
node <EDIT_ROOT>/scripts/rudex-edit-cli.js generate-beatmap <work>/audio-analysis.json -o <work>/beatmap.json --fps 60 --style <slug> --seed 42
```
- Verify `primary_drop.time` matches the sustained bass/energy drop (override with `--drop-sec <sec>` if needed).
- For `S8` (`puppet-headbop`), `generate-beatmap` defaults to **`single_shot: true` (`0` cuts)** with beat-driven `intra_shot_hit` impulses; pass `--allow-cuts` only when multi-shot cutting is requested.

### Stage 3: Minimal Needed RGBA Layering (Skip if Raw Video Clips)
*Load [references/nano-banana-3-layers.md](references/nano-banana-3-layers.md) for full `v1beta` / fallback protocols.*
1. Split ONLY the layers that need independent motion (for a 2D headbop: `torso`, `head`, `hair_back`, `hair_front`, `ears`/`bow`, plus optional `blink`/`drop` expression variants).
2. Run Pass 1 → Pass 2 using `--from-manifest` so filenames never drift, then inspect & clean alpha fringes:
   ```bash
   node scripts/nb3-layers.js decompose <source.png> --out-dir <work>/pass1 --layers "background_clean,midground_props,character_full,foreground_fx" --size 2K
   node scripts/nb3-layers.js decompose-recursive --from-manifest <work>/pass1/layers-manifest.json --role hero --out-dir <work>/puppet-parts --parts "hair_back,torso_body,head_face,hair_front_bangs,bow_or_accessory" --size 2K
   node scripts/nb3-layers.js inspect-layers <work>/puppet-parts --clean-fringe --manifest <work>/layers-manifest.json
   ```
3. Check `layers-manifest.json` (`ok: true`, matching canvas dimensions, `clippedEdges` warnings) and visually verify a neutral recomposite matches the original artwork cleanly.

### Stage 4: Draft Motion Preview (2–4 Beats, Effects OFF) — Mandatory Before Full Render
*Load [references/engines-remotion-three-puppet.md](references/engines-remotion-three-puppet.md) for the S8 project. The preparation command copies the template.*
1. Prepare the S8 project. Use the reference aspect, or `source` to preserve the art. The helper resolves the actual numbered background and the selected beatmap.
   ```bash
   node scripts/prepare-s8.js <work> <new-project> <aspect>
   cd <new-project>
   npm install
   npm run plan
   npm run typecheck
   ```
2. Set `preset: "phrase"` for a strong nod, rebound, hold and answering tilt. Enable `acts: true` only if a buildup is appropriate. A second background is optional. Run `npm run render:draft` for four beats around the primary drop with `draftNoFx` enabled. Keep the chosen framing and inspect the full composition at the drop with FX on before final export.
3. Inspect extreme pose frames via `read_file`. Check for:
   - Clipped arm/hair rectangles drifting into view (`clippedEdges`)
   - Detached neck/collar gaps or floating hair/ears
   - Jerky jumps or rigid sticker wobble
4. Fix framing, pivots, or layers before moving to the full render.

### Stage 5: Full Render & Act Choreography
Enable camera rhythm, reference-matched intro/transition/drop framing or background switches, and restrained optical polish (`1–2` signature effects — never "template soup"). For S8 run `npm run render`, then use `out/raw.mp4` as the input below. Run the CLI from the skill folder. Replace the example rate with the selected FPS.

### Stage 6: FFmpeg Mastering & Self-Correction QA Loop
*Load [references/beat-sync-and-qa.md](references/beat-sync-and-qa.md).*
```bash
node scripts/rudex-edit-cli.js master-ffmpeg <new-project>/out/raw.mp4 -o <work>/final.mp4 --fps 60 --loudnorm
node scripts/rudex-edit-cli.js validate-render <work>/final.mp4 --beatmap <work>/beatmap.json --out-dir <work>/qa
```
1. Confirm `technical_ok: true` (strictly fails black renders, CFR drift, clipping, silence, or unintended freezes).
2. Open `<work>/qa/overview_qa.jpg` AND `<work>/qa/key_poses_qa.jpg` (or `<work>/qa/cut_verify.jpg` when cuts > 0) via `read_file`.
3. **Self-correction:** If you spot any framing cut-off, alpha halo, neck seam, or mistimed transition, fix the root cause and re-render before delivering the final file.

---

## Quick Troubleshooting

| Symptom | Root Cause | Fix |
|---|---|---|
| Rectangular cut-off on raised limb/hair | Source art clipped at canvas border (`clippedEdges`) | Frame/crop tighter so the cut edge stays outside viewport, or outpaint before rigging; keep `allowClippedDrift={false}` |
| White/grey halo around cutouts | Sparse `alpha 1..15` pixels or JPEG output | Force `image/png` + run `nb3-layers.js inspect-layers --clean-fringe` |
| Drop lands on quiet intro accent | Local peak mistaken for main drop | Check `primary_drop` in `audio-analysis.json` (sustained RMS+bass jump) or pass `--drop-sec <sec>` |
| Puppet head/hair detaches or jumps | Missing parent matrix or discontinuous kick | Use `<PuppetRig2D>` (`solvePuppetHierarchy` + `anticipationMs` 115 ms by default) |
| Black corner wedges during shake/spin | Missing edge safety | Use `<CameraRig edgeSafety="overscale">` or `WebGLPostPass` `mirrorUV()` |
