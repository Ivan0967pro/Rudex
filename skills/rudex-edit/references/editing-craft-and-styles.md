# Editing Craft, 7-Layer Stack, 8 Directing Styles & 14 Anti-Patterns

> Grounded in `lenentwin/edit-skill` (14-video forensic corpus `v01`–`v14`, 382 cuts, 452 beats across 30/60/120 fps, MIT License) extended with `S8 puppet-headbop` for Nano Banana 3 layered 2D animation.

---

## 1. Millisecond-Invariance & Cross-FPS Conversion

Never author transitions, flashes, or blurs in raw frame counts:

```ts
export const msToFrames = (ms: number, fps: number): number =>
  Math.max(1, Math.round((ms * fps) / 1000));

export const clampTransitionMs = (targetMs: number, shotDurationMs: number): number =>
  shotDurationMs <= 233 ? 0 : Math.min(targetMs, shotDurationMs * 0.35);
```

| Envelope / Effect | Target (`ms`) | `30 fps` | `60 fps` | `120 fps` |
|---|---:|---:|---:|---:|
| Pre-cut anticipation ramp | `80–100 ms` | `3 f` | `5–6 f` | `10–12 f` |
| Whip travel | `67–83 ms` | `2–3 f` | `4–5 f` | `8–10 f` |
| B&W liquid glitch bridge | `100 ms` | `3 f` | `6 f` | `12 f` |
| Post-cut impact blur-snap | `133–167 ms` | `4–5 f` | `8–10 f` | `16–20 f` |
| Exposure flash decay (`τ½ = 25 ms`) | `150–200 ms` | `5–6 f` | `9–12 f` | `18–24 f` |
| 15 Hz invert strobe floor (H.264 safe) | **`33.3 ms`** | `1 f` | `2 f` | `4 f` |

---

## 2. Strict 7-Layer Compositing Stack (`<LayeredStage>`)

Always composite bottom-to-top — never invert layers to patch a local bug:

- **`L0` Background (`bg`):** Full-bleed plate, inpainted NB3 background, studio void, or exponential strobe fill (`#A65CE6 → #0A0610`).
- **`L1` Midground Depth (`depth`):** 2.5D/3D planes, comic speedlines, **rotoscoped giant display type BEHIND hero** (`45–65%` H, `<50%` glyph occlusion), stacked Polaroids, nested PiP portals.
- **`L2` Foreground Hero (`hero`):** NB3 foreground cutout or **`<PuppetRig2D>`** character rig + cast drop shadow onto `L0`/`L1`.
- **`L3` World-Integrated Type & HUD (`worldType`):** Tracked reticles, lens-baked mantras, adaptive subtitle pills — placed **BELOW `L5`** so text blurs, blooms, recoils, and inverts with the lens!
- **`L4` Virtual Camera (`cameraWrapper`):** `<CameraRig>` scale/pan/orbit/whip/damped-shake + optical-flow speed ramps.
- **`L5` Optical Impact Bus (`opticalBusWrapper`):** Exact internal order:
  - `5a` Mirrored-UV Edge Padding (`mirrorUV()`) — MUST precede zoom-out/shake/warp!
  - `5b` Velocity-Coupled Blur (radial zoom / 1D whip / lens defocus)
  - `5c` Desaturation + S-Curve Crush + Low-Freq Liquid UV Warp (if used, MUST precede CA!)
  - `5d` Edge-Only RGB Chromatic Aberration (velocity-coupled, `0 px` on calm holds)
  - `5e` Thresholded Highlight Bloom / Anamorphic Streaks (`luma > 0.75`, `Screen`/`Add`)
  - `5f` Exposure Lift Flash (`peak luma 195–240`, `τ½ = 22–28 ms`) OR `15 Hz` Polarity Invert Strobe
- **`L6` Master Chrome (`finishing`):** Screen-locked post-scale: `6a` Master color grade/LUT → `6b` Screen-locked 45° halftone / grain (NEVER before `L4` scale!) → `6c` Breathing letterbox / rounded gallery card mask (`R=72 px`) / hairline frame → `6d` Static unblurred watermark (hidden on pure blackouts).

### Staggered Optical ERP Half-Lives (Never Dump Everything Linearly on `t = 0`)
- `-100..-40 ms`: Whip/blur wind-up (`easeInExpo`) → `-20 ms`: Speed peak → `0 ms`: Hard cut + RGB CA peak → `+20..+40 ms`: Flash & blur apex → Staggered exponential recoil (`Flash τ½ = 25 ms`, `CA τ½ = 60 ms`, `Camera recoil τ½ = 65 ms`, `Blur τ½ = 105 ms`; post-heavy `1.75 : 1` decay:attack).

---

## 3. The 8 Canonical Effect Chains (Pick 1–2 Per Edit)

1. **Radial Flash-Zoom (`23/31/46%`):** `100 ms` `1.0→1.35x` push + `mirrorUV` + radial blur + edge CA → `0 ms` cut + exposure lift (`luma 215–238`) → `133 ms` `exp(-4.5u)` decay → `46%` crisp hold.
2. **Zero-Anticipation Impact Blur-Snap:** `0 ms` pre-blur (optional `33 ms` horizontal scanline tear) → hard cut + Dirac lens blur (`28–36 px`) + `1.10x` punch + optional `90%` desat palate cleanser → `133–167 ms` `easeOutQuint` snap-sharp.
3. **2.5D Carousel → Selective BG Desat → `X → Y` Axis Pivot:** Shared radial white studio (`z=-200 / 0 / +120`), horizontal `X`-whips → `167 ms` BG-only `saturate(1→0)` lock → vertical `Y` white-gap (`60%` H `#FFF`) film-slip + `45°` halftone decay.
4. **PiP / Split-Strip Zoom-Through Portal:** `25–40%` inset appears during `185–205 ms` audio pause → `50–100 ms` `easeInExpo` zoom-through → `150 ms` exposure bloom hiding full-screen handoff.
5. **15 Hz Noir Invert Strobe:** Crushed obsidian grade (`avg_luma < 45`) → `167 ms` pre-cut `invert(1)` square wave (`33.3 ms ON / 33.3 ms OFF`) → hard cut to dark (`HIGH→LOW` sawtooth).
6. **`100 ms` B&W Liquid-Warp Bridge:** Desat + `3.5x` contrast → Simplex UV warp (`amp 0.08 * sin(πu)`) + hidden cut at `50 ms` → post-monochrome edge RGB CA (`±14 px`) → restore color preserving vector cosine `>= +0.85`.
7. **2-Stage Graphic Shape Wipe + Early Type Bleed:** Outer graphic matte (`167–333 ms` pre-cut: shutters, striped circle, 4-layer liquid brush) + inner mask lagged `100–133 ms` (`easeOutExpo`) + incoming type starting `100–200 ms` before wipe clears.
8. **Polarity Flip → 4-Beat Cutout Stacker → Halftone Showcase:** Instant `0 ms` `#000 ↔ Pastel` flips under continuous parent scale (`0.12→1.00x`) → 4-beat `R→L` cutout stacker with `3.5%` ensemble bounce → warm `45°` halftone + cyan anamorphic streaks.

---

## 4. The 8 Directing Styles (`--style` Slugs)

| Slug | Name | Ideal BPM | School | Drop CPS | Signature Mechanics |
|---|---|---|---|---|---|
| `S1` `kinetic-flow` | Kinetic Flow & Flash-Zoom | `128–145` | **B** (`+35..80 ms`) | `2.0–2.3` | 3-act color arc, radial flash-zoom, `100 ms` B&W liquid-warp, 4 clean hard-cut finale |
| `S2` `motion-gfx` | Depth-Type Motion Graphics | `110–128` | **A** (`-16..0 ms`) | `1.2–2.0` | 3-layer roto depth type (`L1` behind `L2`), 2-stage graphic wipes, 3D Polaroid/notebook flips |
| `S3` `carousel-25d` | 2.5D Carousel & Axis-Pivot | `110–135` | **A** / **E** | `1.85–2.2` | 2.5D white studio carousel, BG desat lock, `X→Y` white-gap slip, 45° halftone, breathing bars |
| `S4` `pop-art` | Editorial Pop-Art & Stacker | `90–115` | **B** (`+20..35 ms`) | `1.5–1.8` | `0 ms` `#000↔Pastel` flips, parent scale rail, 50/50 freeze type, 4-beat stacker, hairline frame |
| `S5` `dark-strobe` | Dark Restrained Strobe | `100–138` | **A** / **D** | `1.3–1.8` | `50%` obsidian slow-burn, `15 Hz` invert strobe OR `150 ms` lens-baked defocus + 3D particles |
| `S6` `rubato-bloom` | Rubato Narrative & Portal | Rubato / `115–135` | **C** / **B** | `1.0–2.4` | `24→60 fps` cadence rupture, twin PiP portals, `252` blooms, typewriter pills, linear `bass_out` fade |
| `S7` `micro-120hz` | Micro-Card 120Hz High-Key | `128–145` | **A** / **B** | `2.1–2.5` | Rounded `1:1` (`R=72 px`) card in `9:16`, `33 ms` scanline tear → `100 ms` desat bloom, eye lock |
| **`S8` `puppet-headbop`** | **2D Puppet & Headbop Rig** | **`100–150`** | **A** (`-16..0 ms`) | `0.8–2.2` | **Nano Banana 3 recursive layers + `<PuppetRig2D>`: beat-locked head bob, squash-and-stretch, `35–85 ms` spring follow-through on hair/bows/arms/skirt, expression swaps, comic bursts & subtle camera rhythm bounce** |

---

## 5. Cinematography, Safe Zones & Typography Rules

- **Foveal Eye-Line Lock (`>= 2.0 CPS`):** Human saccades take `180–220 ms`. Pin eyes/focal subject inside `±8%` of `(50%, 40–50%)` across consecutive fast cuts.
- **9:16 Social Safe Zones:** Keep critical text/eyes inside `x ∈ [8%, 84%]`, `y ∈ [14%, 78%]` (avoid bottom-caption and right-side like/comment chrome).
- **Color-Chapter Arcs:** Change lighting worlds cleanly by act (Warm → Crimson → Cold Blue) or insert a `100 ms` `90%`-desaturated bloom palate cleanser between clashing hues.
- **Shot-Duration Typography Limits:**
  - `< 450 ms` (`>= 2.2 CPS` drop): **0–2 words max (`<= 12 chars`)** — never kinetic sentences!
  - `500–900 ms`: `<= 3` bold display words (`12–18%` H foreground or `45–65%` H occluded behind hero on `L1`).
  - `>= 1500 ms` intro/narrative: Front-load dialogue pills (`y = 90–92%`, `#000` `90%` alpha, `33–67 ms/char`) or diegetic UI screens.
- **25% Quarter-Scale Test:** Every display word must read instantaneously when shrunk to `25%` viewport width (`>= 12:1` contrast).

---

## 6. The 14 AI-Edit Anti-Patterns (`AP-01`–`AP-14`)

Audit every plan and render against these exact failure modes:

- **`AP-01` Static Slides Under Music:** Never hold motionless cards (`MAD ~ 0`). Carry velocity (`2.23x` post-cut recoil) or parent-driven motion across cuts.
- **`AP-02` Title + Description Slides:** Zero H1 + grey paragraph templates. Tell stories visually with `1–3` anchor words or diegetic UI.
- **`AP-03` Dead Long Shots:** Any held shot `> 2 beats` MUST fire `intra_shot_hit` pulses (scale pump `1.05x`, puppet bounce, prop pop, micro-shake).
- **`AP-04` Uniform Smooth Crossfades:** Replace `400 ms` linear opacity dissolves with asymmetric exponential cuts (`1.75 : 1` post-heavy). Only dissolve on `< 3%` pixel-aligned morphs.
- **`AP-05` Metronome Spam:** Never repeat identical effects on consecutive beats. Enforce 3-slot LRU rotation, flash caps, and duration entropy (`2b→1b→0.5+0.5b→2b`).
- **`AP-06` Meaningless Floating Orbs:** Delete arbitrary neon particles/glows; drive bloom strictly from thresholded highlights (`luma > 0.78`) or motivated scene props.
- **`AP-07` Muddy Climax Soup:** Clamp `decayMs = shotDurationMs <= 233 ? 0 : min(target, 0.35 * shotDurationMs)`. Strip blur to `0 ms` on ultra-fast climax strobes (`>= 45%` sharp frames/beat).
- **`AP-08` Flat Zero-Depth Stickers:** Separate at least 3 depth planes (`L0`/`L1`/`L2`) with perspective parallax and grounded drop shadows.
- **`AP-09` Half-Time BPM & Hardcoded FPS:** Use `rudex-edit-cli.js analyze-audio` (unbiased ACF + Ellis prior), School A lead (`-16 ms`), pause lock, `msToFrames()`, and `33.3 ms` strobe floor.
- **`AP-10` Unintegrated / Unreadable Type:** Place type on `L1` (behind roto) or `L3` (under `L5` optics), pass 25% thumbnail test, respect duration word caps.
- **`AP-11` Monotonic Redlining:** Follow the 7-Stage Pacing Arc (`Drop CPS >= 2.0x Intro CPS`) with a calm pre-drop breath, mid-edit pressure valve, and clean resolve.
- **`AP-12` Static AI Image Slideshows:** Never Ken-Burns raw still images for 2 seconds! Decompose via **Nano Banana 3** (`nb3-layers.js`) into 2.5D parallax planes, cutout stackers, or `<PuppetRig2D>` skeletal animations.
- **`AP-13` Clipped `255` Solid-White Slabs:** Replace opaque white `div` flashes with `<ExposureFlash mode="exposure">` (`peak luma 195–240`, `τ½ = 22–28 ms`).
- **`AP-14` Inverted Stack & Missing `mirrorUV()`:** Always apply `mirrorUV()` before warps/shakes/zoom-outs, desat before edge CA, 45° halftone on `L6b` post-scale, and clip blooms inside `L6c` rounded card masks.
