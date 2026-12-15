# Nano Banana 3 (`gemini-nano-banana-3`) — Layered RGBA & Recursive Decomposition Guide

Use Nano Banana 3 to turn still art, portraits, posters, UI mockups, or concept frames into **pixel-registered RGBA PNG layers** ready for `<PuppetRig2D>`, `<DepthParallax25D>`, or `<CutoutStacker>`.

---

## 1. Non-Negotiable `gemini-nano-banana-3` `v1beta` Interactions Contract

Always obey these exact `v1beta` Interactions API rules (encoded in `scripts/nb3-layers.js`):

1. **Endpoint & Model:** `POST https://generativelanguage.googleapis.com/v1beta/interactions` with `model: "gemini-nano-banana-3"` and header `x-goog-api-key`.
2. **Place Output Image Options in `response_format`:**
   ```json
   {
     "model": "gemini-nano-banana-3",
     "input": [ ... ],
     "response_format": {
       "type": "image",
       "mime_type": "image/png",
       "image_size": "2K",
       "aspect_ratio": "9:16",
       "background": "auto"
     },
     "generation_config": {
       "thinking_level": "high"
     }
   }
   ```
   - Never put `image_size` or `aspect_ratio` inside `generation_config.image_config`.
   - Never set `max_output_tokens` (it truncates multi-layer image payloads or fails generation).
3. **Valid `thinking_level` Values:** Only `"minimal"`, `"medium"`, or `"high"` (`"low"` is invalid). Use `"high"` for multi-layer decomposition and `"minimal"` for fast iterations/upscales.
4. **Transparent PNG Output:** Set `mime_type: "image/png"` (JPEG destroys alpha!).
   - `background: "auto"` for **Pass-1 full-scene decomposition** (opaque background plate + transparent midground/foreground layers).
   - `background: "transparent"` for **Pass-2 recursive character sub-layering** and standalone cutouts.
5. **Parse `model_output` Steps Only:** Interactions responses echo input attachments inside `user_input` steps. `extractImagesFromNb3Response()` reads **only** `steps` where `type === "model_output"` (or `output_image`) and ignores `user_input` so input images are never saved back as fake outputs.
6. **Resolutions & Aspect Ratios:** `image_size: "1K" | "2K" | "4K" | "8K"` (`"2K"` recommended default for 1080p edits with zoom headroom). Supported aspect ratios: `"1:1"`, `"2:3"`, `"3:2"`, `"3:4"`, `"4:3"`, `"4:5"`, `"5:4"`, `"9:16"`, `"16:9"`, `"21:9"`, `"1:4"`, `"4:1"`, `"1:8"`, `"8:1"`.
7. **Client Timeout:** Always set HTTP timeout `>= 300_000 ms` (5 minutes).
8. **Sparse Alpha Fringe Cleanup (`alpha < 16`):** Always run `nb3-layers.js inspect-layers --clean-fringe` to clamp `alpha < 16 → 0` before rendering drop shadows or sticker halos.

---

## 2. Single-Pass vs. Recursive Two-Pass Layer Decomposition

A single Nano Banana 3 call reliably emits **3 to 6 full-canvas layers** in one turn. For 2D character rigging, split only the parts that actually move (usually `5–8` parts) using **Two-Pass Decomposition** chained via `layers-manifest.json`:

### Pass 1: Macro Scene Decomposition (3–6 Full-Canvas Layers)
```bash
node scripts/nb3-layers.js decompose input.png \
  --out-dir work/pass1 \
  --layers "background_clean,midground_props,character_full,foreground_fx" \
  --size 2K
```
- Saves numbered files (`01_background_clean.png`, …, `03_character_full.png`) AND writes `work/pass1/layers-manifest.json` (`schema_version: "rudex_layers_v2"`).
- Strict layer count validation: fails if NB3 returns fewer layers than requested (pass `--allow-partial` only when intentionally accepting a partial batch).

### Pass 2: Recursive Character Sub-Layering via `--from-manifest`
Do **not** hardcode `character_full.png` — pass the Pass-1 manifest directly so `nb3-layers.js` resolves `03_character_full.png` automatically by role (`hero` / `character_full`):
```bash
node scripts/nb3-layers.js decompose-recursive \
  --from-manifest work/pass1/layers-manifest.json \
  --role hero \
  --out-dir work/puppet-parts \
  --parts "hair_back,torso_body,head_face,hair_front_bangs,bow_or_accessory" \
  --size 2K
```
*(You can also pass `work/pass1/layers-manifest.json` directly as the positional input argument.)*

#### Rules to Keep Recursive Layers Pixel-Locked
1. **Batch Into `<= 6` Parts Per Call:** Requests over 6 parts automatically batch while referencing the exact same Pass-1 full-canvas PNG.
2. **Joint Overlap Inpainting:** Instruct NB3 to extend occluded joints `~8–16 px` behind front layers (e.g., extend `torso_body` neck under `head_face` and `hair_back` behind the ears) so head tilts never open transparent gaps at the collar.
3. **Zero Re-Cropping Between Passes:** Every Pass-1 and Pass-2 PNG must share identical full-canvas pixel dimensions.

---

## 3. Offline Layer QA, `clippedEdges`, Fringe Cleanup & Auto-Pivots

Run after Pass 1 and Pass 2 (100% offline pure Node.js `zlib`):
```bash
node scripts/nb3-layers.js inspect-layers work/puppet-parts \
  --clean-fringe \
  --fringe-threshold 16 \
  --manifest work/layers-manifest.json
```

`layers-manifest.json` (`schema_version: "rudex_layers_v2"`) reports:
- `ok`, `errors`, `warnings`: fails (`ok: false`) if any layer dimension mismatches the canvas reference.
- **Alpha fringe cleanup (`--clean-fringe`):** Clamps `alpha < 16 → 0` in place (or into `--cleaned-dir`).
- **`clippedEdges` (`["top" | "bottom" | "left" | "right"]`):** Automatically detects if opaque pixels of a cutout touch the source canvas edges!
  - **Critical rigging rule:** If a hero limb/hair layer has `clippedEdges: ["right"]` (e.g., a raised arm cut off by the right frame edge), moving it leftward or zooming out will reveal a hard straight rectangle! Fix by framing/cropping tighter so the cut edge stays off-screen, outpainting the missing limb first, or relying on `<PuppetRig2D allowClippedDrift={false}>`.
- **Tight `bbox` & Auto-Pivot (`pivot: [nx, ny]`):** Anatomical pivot heuristics (`head` → neck base, `hair_*`/`bow`/`ear` → root, `arm_*` → shoulder, `torso` → hip) directly consumable by `<PuppetRig2D>`.

---

## 4. Additional Nano Banana 3 Modes (`nb3-layers.js`)

| Subcommand | Purpose | `v1beta` Contract Details |
|---|---|---|
| `nb3-layers.js upscale <in.png> -o <out.png> --size 4K` | Crisp upscaling (`2K` / `4K` / `8K`) | **Image-only `input`** (no text prompt), `generation_config.image_config: { task: "upscale" }`, `aspect_ratio` omitted |
| `nb3-layers.js mask-edit <base.png> <mask.png> --prompt "..." -o <out.png>` | Pixel-locked face/expression swap (`blink`, `drop`) | `annotations: [{ type: "image_metadata", reference_type: "base_image" \| "mask" }]` (white = editable, black = frozen) |
| `nb3-layers.js svg-layers --prompt "..." --out-dir <dir>` | Layered SVG graphics & badges | `generation_config.image_config: { task: "svg_layering" }`, saves `image/svg+xml` as `.svg` and flattened `image/png` as `_preview.png` |

### Expression Swaps for 2D Headbop Animations
1. Take `head_face.png` from Pass 2.
2. Generate `head_blink.png` and `head_excited.png` via `mask-edit` (white mask over eyes/mouth only, jawline & hair frozen).
3. Pass `blinkExpressionSrc` and `dropExpressionSrc` to `<PuppetRig2D>`.

---

## 5. Fallback When `GEMINI_API_KEY` Is Not Set (`image-generator` Subagent)

If `process.env.GEMINI_API_KEY` is absent, delegate layer generation to Antigravity's built-in `image-generator` subagent:
1. Request **Clean Background** (foreground removed and seamlessly inpainted at identical framing/aspect ratio) and **Isolated Character / Parts** on solid chroma key (`#00FF00` or pure `#FFFFFF` when character has no green).
2. Run `nb3-layers.js chroma-key <in.png> -o <out.png> --color "#00ff00" --tolerance 42`, then `inspect-layers --clean-fringe --manifest ...`.
3. Inspect every layer AND a neutral recomposite via `read_file` before animating.

---

## 6. Hybrid Generative Video & Audio Companions

- **3D Camera Moves / Organic Acting (`gemini-omni-1.2-flash`):** Use for perspective turnarounds or organic acting beyond 2D puppet rigging; normalize to project CFR via `master-ffmpeg` before splicing into Remotion.
- **Custom Beat-Synced Soundtrack (`lyria-3.5`):** Generate audio at target BPM, then feed into `rudex-edit-cli.js analyze-audio`.
