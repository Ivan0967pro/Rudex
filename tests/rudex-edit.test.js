"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { spawnSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");
const _TEST_ISOLATED_AGY_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-edit-cfg-"));
process.env.RUDEX_AGY_CONFIG_DIR = _TEST_ISOLATED_AGY_CONFIG_DIR;
process.on("exit", () => {
  try { fs.rmSync(_TEST_ISOLATED_AGY_CONFIG_DIR, { recursive: true, force: true }); } catch {}
});
const EDIT_SKILL_DIR = path.join(REPO_ROOT, "skills", "rudex-edit");
const NB3_SCRIPT = path.join(EDIT_SKILL_DIR, "scripts", "nb3-layers.js");
const CLI_SCRIPT = path.join(EDIT_SKILL_DIR, "scripts", "rudex-edit-cli.js");
const PUPPET_PHYSICS_TS = path.join(EDIT_SKILL_DIR, "components", "compositing", "puppetPhysics.ts");

const nb3 = require(NB3_SCRIPT);
const editCli = require(CLI_SCRIPT);
const installMod = require(path.join(REPO_ROOT, "skills", "rudex", "scripts", "install.js"));
const v5Core = require(path.join(REPO_ROOT, "skills", "rudex", "resources", "rudex-v5-core.js"));
const v5Ui = require(path.join(REPO_ROOT, "skills", "rudex", "resources", "rudex-v5-ui.js"));

function hasFfmpeg() {
  const r = spawnSync("ffmpeg", ["-version"], { stdio: "ignore", windowsHide: true });
  return !r.error && r.status === 0;
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function synthesizeKickTrack(bpm, durationSec, pauseRangeSec) {
  const sr = editCli.SAMPLE_RATE;
  const total = Math.floor(durationSec * sr);
  const samples = new Float32Array(total);
  const periodSec = 60 / bpm;

  for (let t = 0.05; t < durationSec - 0.1; t += periodSec) {
    if (pauseRangeSec && t >= pauseRangeSec[0] && t <= pauseRangeSec[1]) continue;
    const startIdx = Math.floor(t * sr);
    const kickLen = Math.floor(0.11 * sr);
    const isDrop = pauseRangeSec && t > pauseRangeSec[1];
    const amp = isDrop ? 0.95 : 0.45;
    for (let k = 0; k < kickLen && startIdx + k < total; k += 1) {
      const dt = k / sr;
      const env = Math.exp(-dt * 28);
      const freq = 140 * Math.exp(-dt * 18) + 46;
      const val = Math.sin(2 * Math.PI * freq * dt) * env * amp;
      samples[startIdx + k] += val;
    }
  }

  if (pauseRangeSec) {
    const p0 = Math.floor(pauseRangeSec[0] * sr);
    const p1 = Math.min(total, Math.floor(pauseRangeSec[1] * sr));
    for (let i = p0; i < p1; i += 1) samples[i] = 0;
  }

  return samples;
}

function synthesizeIntroAccentPlusMainDropTrack(durationSec = 16.0, introAccentSec = 2.0, mainDropSec = 9.2) {
  const sr = editCli.SAMPLE_RATE;
  const total = Math.floor(durationSec * sr);
  const samples = new Float32Array(total);
  const periodSec = 60 / 120; // 0.5s

  for (let t = 0.2; t < durationSec - 0.1; t += periodSec) {
    const startIdx = Math.floor(t * sr);
    const isMainDrop = t >= mainDropSec - 0.05;
    const isIntroAccent = Math.abs(t - introAccentSec) < 0.15;
    const amp = isMainDrop ? 0.92 : (isIntroAccent ? 0.52 : 0.18);
    const kickLen = Math.floor((isMainDrop ? 0.24 : 0.09) * sr);
    for (let k = 0; k < kickLen && startIdx + k < total; k += 1) {
      const dt = k / sr;
      const env = Math.exp(-dt * (isMainDrop ? 9 : 26));
      const freq = isMainDrop ? (120 * Math.exp(-dt * 14) + 48) : 220;
      samples[startIdx + k] += Math.sin(2 * Math.PI * freq * dt) * env * amp;
    }
  }
  return samples;
}

function synthesizeTempoSwitchTrack(bpm1, bpm2, switchSec, durationSec) {
  const sr = editCli.SAMPLE_RATE;
  const total = Math.floor(durationSec * sr);
  const samples = new Float32Array(total);

  const addKick = (tSec, amp) => {
    const startIdx = Math.floor(tSec * sr);
    const kickLen = Math.floor(0.11 * sr);
    for (let k = 0; k < kickLen && startIdx + k < total; k += 1) {
      const dt = k / sr;
      const env = Math.exp(-dt * 26);
      const freq = 140 * Math.exp(-dt * 18) + 48;
      samples[startIdx + k] += Math.sin(2 * Math.PI * freq * dt) * env * amp;
    }
  };

  for (let t = 0.05; t < switchSec - 0.05; t += 60 / bpm1) addKick(t, 0.72);
  for (let t = switchSec; t < durationSec - 0.1; t += 60 / bpm2) addKick(t, 0.85);
  return samples;
}

test("rudex-edit skill structure, notices, references, shaders, puppetPhysics & S8 starter template exist", () => {
  const required = [
    "SKILL.md",
    "THIRD_PARTY_NOTICES.md",
    "references/nano-banana-3-layers.md",
    "references/editing-craft-and-styles.md",
    "references/beat-sync-and-qa.md",
    "references/engines-remotion-three-puppet.md",
    "scripts/nb3-layers.js",
    "scripts/rudex-edit-cli.js",
    "components/index.ts",
    "components/compositing/puppetPhysics.ts",
    "components/compositing/PuppetRig2D.tsx",
    "components/compositing/LayeredStage.tsx",
    "components/audio-reactive/BeatSyncProvider.tsx",
    "components/effects/WebGLPostPass.tsx",
    "components/shaders/radial_zoom_blur.glsl",
    "components/shaders/liquid_warp.glsl",
    "components/shaders/edge_chromatic.glsl",
    "components/shaders/halftone_45.glsl",
    "components/shaders/crt_scanline.glsl",
    "templates/s8-starter/package.json",
    "templates/s8-starter/tsconfig.json",
    "templates/s8-starter/README.md",
    "templates/s8-starter/src/index.ts",
    "templates/s8-starter/src/Root.tsx",
    "templates/s8-starter/src/PuppetHeadbopScene.tsx",
  ];
  for (const rel of required) {
    const full = path.join(EDIT_SKILL_DIR, rel);
    assert.ok(fs.existsSync(full), `Missing ${rel}`);
    assert.ok(fs.statSync(full).size > 70, `Unexpectedly tiny file: ${rel}`);
  }
  const skillMd = fs.readFileSync(path.join(EDIT_SKILL_DIR, "SKILL.md"), "utf8");
  assert.match(skillMd, /^---\r?\nname:\s*rudex-edit\b/);
  assert.match(skillMd, /PuppetRig2D/);
  assert.match(skillMd, /decompose-recursive/);
  assert.match(skillMd, /--from-manifest/);
  assert.match(skillMd, /draftNoFx/);
});

test("nb3-layers pure-Node PNG RGBA codec, fringe cleanup, clippedEdges, chroma-key & auto-pivot manifest", () => {
  const dir = makeTempDir("rudex-nb3-test-");
  try {
    const w = 64;
    const h = 64;

    // 1. head_face.png with sparse alpha<16 fringe dust + opaque central region (not touching border)
    const headRgba = Buffer.alloc(w * h * 4, 0);
    for (let x = 0; x < 10; x += 1) {
      const o = x * 4;
      headRgba[o] = 240; headRgba[o + 1] = 240; headRgba[o + 2] = 240; headRgba[o + 3] = 9;
    }
    for (let y = 10; y <= 33; y += 1) {
      for (let x = 20; x <= 43; x += 1) {
        const o = (y * w + x) * 4;
        headRgba[o] = 255; headRgba[o + 1] = 210; headRgba[o + 2] = 190; headRgba[o + 3] = 255;
      }
    }
    fs.writeFileSync(path.join(dir, "02_head_face.png"), nb3.encodePngRgba(w, h, headRgba));

    // 2. arm_right.png touching the right edge (x = 63) -> MUST report clippedEdges: ["right"]!
    const armRgba = Buffer.alloc(w * h * 4, 0);
    for (let y = 14; y <= 36; y += 1) {
      for (let x = 44; x <= 63; x += 1) {
        const o = (y * w + x) * 4;
        armRgba[o] = 245; armRgba[o + 1] = 200; armRgba[o + 2] = 180; armRgba[o + 3] = 255;
      }
    }
    fs.writeFileSync(path.join(dir, "03_arm_right.png"), nb3.encodePngRgba(w, h, armRgba));

    // 3. hair_back.png (not touching border)
    const hairRgba = Buffer.alloc(w * h * 4, 0);
    for (let y = 6; y <= 52; y += 1) {
      for (let x = 14; x <= 49; x += 1) {
        const o = (y * w + x) * 4;
        hairRgba[o] = 220; hairRgba[o + 1] = 60; hairRgba[o + 2] = 160; hairRgba[o + 3] = 255;
      }
    }
    fs.writeFileSync(path.join(dir, "01_hair_back.png"), nb3.encodePngRgba(w, h, hairRgba));

    const manifestPath = path.join(dir, "layers-manifest.json");
    const manifest = nb3.inspectLayersDir(dir, {
      cleanFringe: true,
      fringeThreshold: 16,
      manifestPath,
    });

    assert.equal(manifest.schema_version, "rudex_layers_v2");
    assert.equal(manifest.ok, true);
    assert.equal(manifest.canvas.width, w);
    assert.equal(manifest.canvas.height, h);
    assert.equal(manifest.layers.length, 3);
    assert.ok(fs.existsSync(manifestPath));

    // Verify z-order: hair_back (10) < arm_right (35) < head_face (40)
    assert.equal(manifest.layers[0].role, "hair_back");
    assert.equal(manifest.layers[1].role, "arm_right");
    assert.equal(manifest.layers[2].role, "head");

    // Verify clippedEdges detection on arm_right
    assert.deepEqual(manifest.layers[1].clippedEdges, ["right"]);
    assert.deepEqual(manifest.layers[2].clippedEdges, []);
    assert.ok(
      manifest.warnings.some((wMsg) => wMsg.includes("03_arm_right.png") && wMsg.includes("right")),
      `Expected clipped edge warning for 03_arm_right.png, got: ${JSON.stringify(manifest.warnings)}`
    );

    const headEntry = manifest.layers[2];
    assert.equal(headEntry.fringePixelsFound, 10);
    assert.equal(headEntry.fringePixelsCleaned, 10);
    assert.deepEqual(headEntry.bbox, { x: 20, y: 10, width: 24, height: 24 });
    assert.ok(headEntry.pivot[0] > 0.48 && headEntry.pivot[0] < 0.52);
    assert.ok(headEntry.pivot[1] > 0.42 && headEntry.pivot[1] < 0.54);

    // Re-inspecting cleaned file should report 0 remaining fringe pixels
    const reinspect = nb3.inspectPngBuffer(fs.readFileSync(path.join(dir, "02_head_face.png")), { cleanFringe: false });
    assert.equal(reinspect.fringePixelsFound, 0);

    // Chroma-key fallback on green-screen opaque PNG
    const greenRgba = Buffer.alloc(32 * 32 * 4);
    for (let y = 0; y < 32; y += 1) {
      for (let x = 0; x < 32; x += 1) {
        const o = (y * 32 + x) * 4;
        const inSubject = x >= 8 && x < 24 && y >= 8 && y < 24;
        greenRgba[o] = inSubject ? 220 : 0;
        greenRgba[o + 1] = inSubject ? 40 : 255;
        greenRgba[o + 2] = inSubject ? 80 : 0;
        greenRgba[o + 3] = 255;
      }
    }
    const keyed = nb3.chromaKeyPngBuffer(nb3.encodePngRgba(32, 32, greenRgba), { color: "#00ff00", tolerance: 42 });
    assert.equal(keyed.keyedPixels, 32 * 32 - 16 * 16);
    const decodedKeyed = nb3.decodePngRgba(keyed.pngBuffer);
    assert.equal(decodedKeyed.rgba[3], 0);
    assert.equal(decodedKeyed.rgba[(16 * 32 + 16) * 4 + 3], 255);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("nb3-layers enforces v1beta response_format schema, model_output extraction, manifest handoff & strict layer count", async () => {
  // 1. Decompose payload schema
  const payload = nb3.buildNb3InteractionPayload({
    prompt: "Split layers",
    images: [{ base64: "AAAA", mimeType: "image/png" }],
    imageSize: "2K",
    aspectRatio: "9:16",
    thinkingLevel: "high",
    background: "transparent",
  });
  assert.equal(payload.model, "gemini-nano-banana-3");
  assert.equal(payload.response_format.type, "image");
  assert.equal(payload.response_format.mime_type, "image/png");
  assert.equal(payload.response_format.image_size, "2K");
  assert.equal(payload.response_format.aspect_ratio, "9:16");
  assert.equal(payload.response_format.background, "transparent");
  assert.equal(payload.generation_config.thinking_level, "high");
  assert.equal(payload.generation_config.image_config, undefined);
  assert.equal(payload.generation_config.max_output_tokens, undefined);

  // 2. Upscale payload: image-only input, task="upscale", NO aspect_ratio!
  const upPayload = nb3.buildNb3InteractionPayload({
    images: [{ base64: "BBBB", mimeType: "image/png" }],
    imageSize: "4K",
    aspectRatio: "16:9",
    task: "upscale",
  });
  assert.equal(upPayload.input.length, 1);
  assert.equal(upPayload.input[0].type, "image");
  assert.equal(upPayload.generation_config.image_config.task, "upscale");
  assert.equal(upPayload.response_format.image_size, "4K");
  assert.equal(upPayload.response_format.aspect_ratio, undefined);

  // 3. Mask-edit payload uses reference_type (NOT label)
  const maskPayload = nb3.buildNb3InteractionPayload({
    prompt: "Close eyes",
    images: [
      { base64: "BASE", mimeType: "image/png", referenceType: "base_image" },
      { base64: "MASK", mimeType: "image/png", referenceType: "mask" },
    ],
  });
  assert.equal(maskPayload.input[0].annotations[0].reference_type, "base_image");
  assert.equal(maskPayload.input[1].annotations[0].reference_type, "mask");
  assert.equal(maskPayload.input[0].annotations[0].label, undefined);

  // 4. Invalid thinking_level ("low") sanitized
  const sanitized = nb3.buildNb3InteractionPayload({ prompt: "x", thinkingLevel: "low" });
  assert.equal(sanitized.generation_config.thinking_level, "high");

  // 5. extractImagesFromNb3Response ignores user_input and reads ONLY model_output
  const fakeResponse = {
    steps: [
      {
        type: "user_input",
        content: [{ type: "image", data: "USER_INPUT_ECHO_MUST_BE_IGNORED", mime_type: "image/png" }],
      },
      {
        type: "model_output",
        content: [
          { type: "image", data: "MODEL_LAYER_1", mime_type: "image/png" },
          { type: "image", data: "MODEL_LAYER_2", mime_type: "image/png" },
        ],
      },
    ],
  };
  const extracted = nb3.extractImagesFromNb3Response(fakeResponse);
  assert.equal(extracted.length, 2);
  assert.equal(extracted[0].base64, "MODEL_LAYER_1");
  assert.equal(extracted[1].base64, "MODEL_LAYER_2");

  // 6. Strict layer count failure + Pass-1 -> Pass-2 --from-manifest handoff + SVG output saving
  const dir = makeTempDir("rudex-nb3-pipe-");
  try {
    const tinyPng = nb3.encodePngRgba(8, 8, Buffer.alloc(8 * 8 * 4, 255));
    const tinyB64 = tinyPng.toString("base64");
    const srcPath = path.join(dir, "source.png");
    fs.writeFileSync(srcPath, tinyPng);

    // 6a. Fails when fewer layers returned than requested (3 instead of 4)
    await assert.rejects(
      () =>
        nb3.runDecomposePipeline({
          inputPath: srcPath,
          outDir: path.join(dir, "partial_fail"),
          names: ["bg", "mid", "character_full", "fg"],
          apiCaller: async () => ({
            steps: [
              {
                type: "model_output",
                content: [
                  { type: "image", data: tinyB64, mime_type: "image/png" },
                  { type: "image", data: tinyB64, mime_type: "image/png" },
                  { type: "image", data: tinyB64, mime_type: "image/png" },
                ],
              },
            ],
          }),
        }),
      /Layer count mismatch.*requested 4.*got 3/
    );

    // 6b. Pass 1 writes 03_character_full.png + layers-manifest.json; resolveLayerFromManifest finds it by role "hero"
    const pass1Dir = path.join(dir, "pass1");
    const pass1 = await nb3.runDecomposePipeline({
      inputPath: srcPath,
      outDir: pass1Dir,
      names: ["background_clean", "midground_props", "character_full", "foreground_fx"],
      apiCaller: async () => ({
        steps: [
          {
            type: "model_output",
            content: [
              { type: "image", data: tinyB64, mime_type: "image/png" },
              { type: "image", data: tinyB64, mime_type: "image/png" },
              { type: "image", data: tinyB64, mime_type: "image/png" },
              { type: "image", data: tinyB64, mime_type: "image/png" },
            ],
          },
        ],
      }),
    });
    assert.equal(pass1.saved.length, 4);
    assert.ok(fs.existsSync(pass1.manifestPath));
    const resolvedHero = nb3.resolveLayerFromManifest(pass1.manifestPath, "hero");
    assert.equal(path.basename(resolvedHero.filePath), "03_character_full.png");

    // 6c. SVG output saves .svg + _preview.png cleanly
    const svgOut = path.join(dir, "svg_out");
    const svgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"></svg>', "utf8").toString("base64");
    const savedSvg = nb3.saveSvgLayerOutputs(
      [
        { base64: svgB64, mimeType: "image/svg+xml" },
        { base64: tinyB64, mimeType: "image/png" },
      ],
      svgOut,
      "badge"
    );
    assert.ok(savedSvg.some((p) => String(p.file || p).endsWith(".svg")));
    assert.ok(savedSvg.some((p) => String(p.file || p).endsWith("_preview.png")));
    assert.ok(fs.existsSync(path.join(svgOut, "01_layered.svg")));
    assert.ok(fs.existsSync(path.join(svgOut, "01_preview.png")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PuppetRig2D puppetPhysics implements true parent->child matrix hierarchy, C1-smooth motion, FPS-invariance & clippedEdges safety", async () => {
  const phys = await import(pathToFileURL(PUPPET_PHYSICS_TS).href);

  const manifestLayers = [
    { id: "hair_back", name: "hair_back", file: "hair_back.png", role: "hair_back", pivot: [0.5, 0.25], zIndex: 10 },
    { id: "torso", name: "torso", file: "torso.png", role: "torso", pivot: [0.5, 0.75], zIndex: 30 },
    { id: "head", name: "head", file: "head.png", role: "head", pivot: [0.5, 0.42], zIndex: 40 },
    { id: "hair_front", name: "hair_front", file: "hair_front.png", role: "hair_front", pivot: [0.5, 0.30], zIndex: 50 },
    { id: "arm_right", name: "arm_right", file: "arm_right.png", role: "arm_right", pivot: [0.65, 0.50], zIndex: 35, clippedEdges: ["right"] },
  ];

  // 1. Exact hierarchical parent -> child inheritance test:
  // Rotate torso +15 deg with ZERO local child transforms -> head, hair_front, hair_back MUST rotate around torso pivot!
  const W = 1080;
  const H = 1920;
  const zeroPose = { txPx: 0, tyPx: 0, rotateDeg: 0, scaleX: 1, scaleY: 1 };
  const solvedRot = phys.solvePuppetHierarchy({
    layers: manifestLayers,
    canvasWidth: W,
    canvasHeight: H,
    timeMs: 0,
    beatPeriodMs: 500,
    poseOverrides: {
      torso: { txPx: 12, tyPx: 20, rotateDeg: 15, scaleX: 1, scaleY: 1 },
      head: zeroPose,
      hair_front: zeroPose,
      hair_back: zeroPose,
      arm_right: zeroPose,
    },
  });

  // Draw order preserves hair_back (zIndex 10) BEFORE torso (zIndex 30) while inheriting head -> torso world matrix!
  assert.equal(solvedRot[0].id, "hair_back");
  assert.equal(solvedRot[0].parentId, "head");
  const torso = solvedRot.find((l) => l.id === "torso");
  const head = solvedRot.find((l) => l.id === "head");
  const hairFront = solvedRot.find((l) => l.id === "hair_front");
  const hairBack = solvedRot.find((l) => l.id === "hair_back");

  assert.equal(head.parentId, "torso");
  assert.equal(hairFront.parentId, "head");

  const expectedHeadPivot = phys.applyMat2DPoint(torso.worldMatrix, head.pivotPx[0], head.pivotPx[1]);
  const expectedHairBackPivot = phys.applyMat2DPoint(torso.worldMatrix, hairBack.pivotPx[0], hairBack.pivotPx[1]);
  assert.ok(Math.hypot(head.worldPivotPx[0] - expectedHeadPivot[0], head.worldPivotPx[1] - expectedHeadPivot[1]) < 0.01);
  assert.ok(Math.hypot(hairBack.worldPivotPx[0] - expectedHairBackPivot[0], hairBack.worldPivotPx[1] - expectedHairBackPivot[1]) < 0.01);
  // Head pivot is above torso pivot -> rotating torso +15 deg clockwise MUST move head significantly to the right (+X > 150px)!
  assert.ok(head.worldPivotPx[0] - head.pivotPx[0] > 150, `Expected head to swing right with torso, deltaX=${head.worldPivotPx[0] - head.pivotPx[0]}`);

  // 2. Zero single-frame jump across beat transition at 1920p / 60fps (regression test for the old 41px jump!)
  const beats = [
    { timeMs: 500, strength: 0.9, tier: "T2_MAJOR", barPos: 1 },
    { timeMs: 1000, strength: 0.95, tier: "T1_DROP", barPos: 1 },
    { timeMs: 1500, strength: 0.75, tier: "T3_BEAT", barPos: 2 },
  ];
  let prevHeadY = null;
  let maxHeadStepPx = 0;
  for (let frame = 20; frame <= 85; frame += 1) {
    const timeMs = (frame / 60) * 1000;
    const solved = phys.solvePuppetHierarchy({
      layers: manifestLayers,
      canvasWidth: W,
      canvasHeight: H,
      timeMs,
      beats,
      beatPeriodMs: 500,
    });
    const hLayer = solved.find((l) => l.id === "head");
    if (prevHeadY !== null) {
      const step = Math.abs(hLayer.worldPivotPx[1] - prevHeadY);
      if (step > maxHeadStepPx) maxHeadStepPx = step;
    }
    prevHeadY = hLayer.worldPivotPx[1];
  }
  assert.ok(
    maxHeadStepPx < 12.0,
    `Head vertical single-frame step at 1920p/60fps must be smooth (<12px), got ${maxHeadStepPx.toFixed(2)}px`
  );

  // 3. Beat strength scaling: weak beat (0.2) vs strong beat (0.95)
  const weakPose = phys.computePuppetPartPose({
    role: "head",
    timeMs: 1014,
    beats: [{ timeMs: 1000, strength: 0.2, tier: "T3_BEAT", barPos: 2 }],
    beatPeriodMs: 500,
    canvasHeight: H,
  });
  const strongPose = phys.computePuppetPartPose({
    role: "head",
    timeMs: 1014,
    beats: [{ timeMs: 1000, strength: 0.95, tier: "T1_DROP", barPos: 1 }],
    beatPeriodMs: 500,
    canvasHeight: H,
  });
  assert.ok(
    Math.abs(strongPose.tyPx) > Math.abs(weakPose.tyPx) * 1.5,
    `Expected strong beat pose (${strongPose.tyPx}) > 1.5x weak beat (${weakPose.tyPx})`
  );

  // 4. FPS invariance: frame 30@30fps, frame 60@60fps, frame 120@120fps all equal timeMs=1000ms -> identical worldMatrix!
  const s30 = phys.solvePuppetHierarchy({ layers: manifestLayers, canvasWidth: W, canvasHeight: H, timeMs: (30 / 30) * 1000, beats, beatPeriodMs: 500 });
  const s60 = phys.solvePuppetHierarchy({ layers: manifestLayers, canvasWidth: W, canvasHeight: H, timeMs: (60 / 60) * 1000, beats, beatPeriodMs: 500 });
  const s120 = phys.solvePuppetHierarchy({ layers: manifestLayers, canvasWidth: W, canvasHeight: H, timeMs: (120 / 120) * 1000, beats, beatPeriodMs: 500 });
  assert.deepEqual(s30.map((l) => l.worldMatrix), s60.map((l) => l.worldMatrix));
  assert.deepEqual(s60.map((l) => l.worldMatrix), s120.map((l) => l.worldMatrix));

  // 5. Clipped edge drift protection
  const clippedPose = phys.computePuppetPartPose({
    role: "torso",
    timeMs: 1250,
    beats,
    beatPeriodMs: 500,
    canvasHeight: H,
    clippedEdges: ["right", "left"],
    allowClippedDrift: false,
  });
  assert.equal(clippedPose.txPx, 0);
});

test("rudex-edit-cli audio DSP detects 128 BPM, confirmed sustained primary_drop (not quiet intro accent), piecewise tempo switch, S8 single-shot & schools A-E", () => {
  const dir = makeTempDir("rudex-edit-dsp-");
  try {
    // 1. Standard 128 BPM track with pause + post-pause drop
    const samples = synthesizeKickTrack(128, 12.0, [4.2, 4.55]);
    const wavPath = path.join(dir, "synth_128bpm.wav");
    editCli.writePcm16Wav(wavPath, samples, editCli.SAMPLE_RATE);

    const readBack = editCli.readPcmWavMono(wavPath);
    assert.ok(readBack && readBack.samples.length > editCli.SAMPLE_RATE * 11);

    const analysis = editCli.analyzeSamples(readBack.samples, readBack.sampleRate, 60);
    assert.ok(Math.abs(analysis.tempo.bpm - 128) <= 3.0, `Expected ~128 BPM, got ${analysis.tempo.bpm}`);
    assert.ok(analysis.beats.length >= 20);
    assert.ok(analysis.pauses.length >= 1);
    assert.ok(analysis.primary_drop && Math.abs(analysis.primary_drop.time - 4.6) <= 0.5);

    // 2. Quiet intro accent at 2.0s + sustained bass drop at 9.2s -> primary_drop MUST pick ~9.2s, NOT 2.0s!
    const dropSamples = synthesizeIntroAccentPlusMainDropTrack(16.0, 2.0, 9.2);
    const dropAnalysis = editCli.analyzeSamples(dropSamples, editCli.SAMPLE_RATE, 60);
    assert.ok(dropAnalysis.primary_drop, "Expected confirmed primary_drop");
    assert.ok(
      Math.abs(dropAnalysis.primary_drop.time - 9.2) <= 0.35,
      `Expected primary_drop near 9.2s (not 2.0s intro accent!), got ${dropAnalysis.primary_drop.time}s`
    );

    // Manual --drop-sec override works deterministically
    const manualAnalysis = editCli.analyzeSamples(dropSamples, editCli.SAMPLE_RATE, 60, { manualDropSec: 9.19 });
    assert.equal(manualAnalysis.primary_drop.time, 9.19);
    assert.equal(manualAnalysis.primary_drop.cue, "manual_override");

    // 3. Piecewise tempo switch at 1/3 duration (4.0s of 12.0s, 140 BPM -> 96 BPM)
    const switchSamples = synthesizeTempoSwitchTrack(140, 96, 4.0, 12.0);
    const switchAnalysis = editCli.analyzeSamples(switchSamples, editCli.SAMPLE_RATE, 60);
    assert.equal(switchAnalysis.tempo.sync_mode, "tempo_switch_piecewise");
    assert.equal(switchAnalysis.tempo.tempo_segments.length, 2);
    assert.ok(
      Math.abs(switchAnalysis.tempo.tempo_segments[0].end_sec - 4.0) <= 1.25,
      `Expected adaptive split near 4.0s (1/3 of 12s), got ${switchAnalysis.tempo.tempo_segments[0].end_sec}s`
    );

    // 4. S8 puppet-headbop defaults to single_shot: true (0 cuts!), and allowCuts: true enables cuts
    const bmS8 = editCli.generateBeatmapV2(analysis, { fps: 60, style: "puppet-headbop", school: "A", seed: 77 });
    const bmS8Dup = editCli.generateBeatmapV2(analysis, { fps: 60, style: "puppet-headbop", school: "A", seed: 77 });
    assert.deepEqual(bmS8, bmS8Dup, "Beatmap generation must be 100% deterministic");
    assert.equal(bmS8.choreography_config.single_shot, true);
    assert.equal(bmS8.events.filter((e) => e.action === "cut").length, 0, "S8 puppet-headbop must default to 0 cuts");
    assert.ok(bmS8.events.filter((e) => e.action === "intra_shot_hit").length > 10);

    const bmS8Cuts = editCli.generateBeatmapV2(analysis, { fps: 60, style: "puppet-headbop", school: "A", seed: 77, allowCuts: true });
    assert.equal(bmS8Cuts.choreography_config.single_shot, false);
    assert.ok(bmS8Cuts.events.filter((e) => e.action === "cut").length > 0);

    // Guardrail 5 & 2 on multi-shot style
    const bmKinetic = editCli.generateBeatmapV2(analysis, { fps: 60, style: "kinetic-flow", school: "B", seed: 42 });
    for (const ev of bmKinetic.events) {
      if (ev.action !== "cut") continue;
      for (const p of bmKinetic.pauses) {
        assert.equal(ev.audio_time >= p.start_sec + 0.03 && ev.audio_time <= p.end_sec - 0.03, false);
      }
    }
    assert.equal(bmKinetic.events.filter((e) => e.section === "intro" && e.fx.flash_intensity > 0).length, 0);

    // 5. All 5 timing schools A-E succeed with distinct labels; unsupported school throws error!
    const seenSchools = new Set();
    for (const sc of ["A", "B", "C", "D", "E"]) {
      const bm = editCli.generateBeatmapV2(analysis, { fps: 60, style: "kinetic-flow", school: sc, seed: 42 });
      seenSchools.add(bm.choreography_config.timing_school);
    }
    assert.equal(seenSchools.size, 5, "Expected 5 distinct timing schools A-E");
    assert.throws(
      () => editCli.generateBeatmapV2(analysis, { fps: 60, style: "kinetic-flow", school: "Z" }),
      /Unsupported timing school/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rudex-edit-cli validate-render rejects all-black video, handles 0-cut key_poses_qa.jpg & verifies cuts", (t) => {
  if (!hasFfmpeg()) {
    t.skip("ffmpeg not installed in PATH");
    return;
  }
  const dir = makeTempDir("rudex-edit-qa-");
  try {
    // 1. Completely black 2s video WITH valid audio MUST FAIL QA (regression for old ok: true bug!)
    const blackVid = path.join(dir, "all_black.mp4");
    const genBlack = spawnSync(
      "ffmpeg",
      [
        "-y", "-v", "error",
        "-f", "lavfi", "-i", "color=c=black:s=320x180:r=30:d=2.0",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=2.0",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", blackVid,
      ],
      { windowsHide: true }
    );
    assert.equal(genBlack.status, 0);
    const blackQa = editCli.validateRender(blackVid, { outDir: path.join(dir, "qa_black") });
    assert.equal(blackQa.report.ok, false, "All-black video MUST fail validateRender");
    assert.equal(blackQa.report.technical_ok, false);
    assert.ok(blackQa.report.black_ratio >= 0.9, `Expected black_ratio >= 0.9, got ${blackQa.report.black_ratio}`);
    assert.ok(blackQa.report.issues.some((i) => /black/i.test(i)), `Expected black issue in ${JSON.stringify(blackQa.report.issues)}`);

    // 2. Normal video with 2 cuts -> ok: true, sampled_cuts: 2, cut_verify.jpg present
    const vidPath = path.join(dir, "sample.mp4");
    const gen = spawnSync(
      "ffmpeg",
      [
        "-y", "-v", "error",
        "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=2.5",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=2.5",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", vidPath,
      ],
      { windowsHide: true }
    );
    assert.equal(gen.status, 0);

    const bmCutsPath = path.join(dir, "beatmap_cuts.json");
    fs.writeFileSync(bmCutsPath, JSON.stringify({
      schema_version: "beatmap_v2",
      events: [
        { event_id: 1, action: "cut", visual_frame: 15 },
        { event_id: 2, action: "cut", visual_frame: 45 },
      ],
    }));

    const { report, reportPath } = editCli.validateRender(vidPath, { beatmapPath: bmCutsPath, outDir: path.join(dir, "qa_cuts") });
    assert.ok(fs.existsSync(reportPath));
    assert.equal(report.ok, true, `Unexpected QA issues: ${JSON.stringify(report.issues)}`);
    assert.equal(report.technical_ok, true);
    assert.equal(report.visual_qa_required, true);
    assert.equal(report.video.is_cfr, true);
    assert.equal(report.video.pix_fmt, "yuv420p");
    assert.equal(report.sampled_cuts, 2);
    assert.ok(report.sheets.overview && fs.existsSync(report.sheets.overview));
    assert.ok(report.sheets.cut_verify && fs.existsSync(report.sheets.cut_verify));

    // 3. 0-cut S8 scene -> ok: true, sampled_cuts: 0, key_poses_qa.jpg generated, cut_verify: null
    const bmZeroPath = path.join(dir, "beatmap_zero.json");
    fs.writeFileSync(bmZeroPath, JSON.stringify({
      schema_version: "beatmap_v2",
      primary_drop: { time: 1.2 },
      events: [
        { event_id: 1, action: "intra_shot_hit", visual_frame: 15 },
        { event_id: 2, action: "intra_shot_hit", visual_frame: 36 },
      ],
    }));
    const zeroQa = editCli.validateRender(vidPath, { beatmapPath: bmZeroPath, outDir: path.join(dir, "qa_zero") });
    assert.equal(zeroQa.report.ok, true, `Unexpected QA issues: ${JSON.stringify(zeroQa.report.issues)}`);
    assert.equal(zeroQa.report.sampled_cuts, 0);
    assert.equal(zeroQa.report.sheets.cut_verify, null);
    assert.ok(zeroQa.report.sheets.key_poses && fs.existsSync(zeroQa.report.sheets.key_poses), "Expected key_poses_qa.jpg for 0-cut scene");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Rudex Studio videoEdit toggle defaults OFF (SKILL.md.disabled) and switches cleanly via install.js & i18n-main", () => {
  assert.deepEqual(v5Core.RUDEX_VIDEO_EDIT_DEFAULTS, { enabled: false, enableNb3Layers: true });
  assert.deepEqual(v5Core.rv5NormalizeVideoEdit({}), { enabled: false, enableNb3Layers: true });
  assert.deepEqual(v5Core.rv5NormalizeVideoEdit({ enabled: true }), { enabled: true, enableNb3Layers: true });

  const prevEsc = global.rv5EscapeHtml;
  const prevNorm = global.rv5NormalizeVideoEdit;
  const prevUiIcon = global.rv5UiIcon;
  global.rv5EscapeHtml = v5Core.rv5EscapeHtml;
  global.rv5NormalizeVideoEdit = v5Core.rv5NormalizeVideoEdit;
  global.rv5UiIcon = () => "";
  try {
    const htmlOff = v5Ui.rv5RenderVideoEditTabHtml({ isRu: true, videoEdit: { enabled: false } });
    assert.match(htmlOff, /data-action="video-edit-toggle-field"/);
    assert.match(htmlOff, /0 токенов/);

    const htmlOn = v5Ui.rv5RenderVideoEditTabHtml({
      isRu: true,
      videoEdit: { enabled: true },
      videoEditStatus: { ok: true, hasNode: true, hasFfmpeg: true, hasFfprobe: true, cliReady: true, hasGeminiApiKey: false },
    });
    assert.match(htmlOn, /Активно · rudex-edit/);
    assert.match(htmlOn, /FFmpeg \+ FFprobe ✓/);
  } finally {
    if (prevEsc === undefined) delete global.rv5EscapeHtml; else global.rv5EscapeHtml = prevEsc;
    if (prevNorm === undefined) delete global.rv5NormalizeVideoEdit; else global.rv5NormalizeVideoEdit = prevNorm;
    if (prevUiIcon === undefined) delete global.rv5UiIcon; else global.rv5UiIcon = prevUiIcon;
  }

  const tmpBase = makeTempDir("rudex-edit-install-");
  try {
    const pluginsBase = path.join(tmpBase, "plugins");
    const userDataDir = path.join(tmpBase, "userData");
    fs.mkdirSync(userDataDir, { recursive: true });

    installMod.syncPluginToGlobalConfig(REPO_ROOT, {
      pluginsBase,
      userDataDir,
      skipDetect: true,
      skipProcessCleanup: true,
    });
    const skillDir = path.join(pluginsBase, "rudex", "skills", "rudex-edit");
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md")), false, "Fresh install must keep rudex-edit disabled");
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md.disabled")), true, "Fresh install must keep SKILL.md.disabled");

    fs.writeFileSync(
      path.join(userDataDir, "agy_studio_settings.json"),
      JSON.stringify({ videoEdit: { enabled: true, enableNb3Layers: true } }, null, 2)
    );
    installMod.syncPluginToGlobalConfig(REPO_ROOT, {
      pluginsBase,
      userDataDir,
      skipDetect: true,
      skipProcessCleanup: true,
    });
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md")), true, "Enabled videoEdit must activate SKILL.md");
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md.disabled")), false);

    installMod.syncPluginToGlobalConfig(REPO_ROOT, {
      pluginsBase,
      userDataDir,
      uiOnly: true,
      skipDetect: true,
      skipProcessCleanup: true,
    });
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md")), false, "--ui-only must disable rudex-edit");
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md.disabled")), true);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test("i18n-main syncVideoEditRuntime flips SKILL.md <-> SKILL.md.disabled and getVideoEditStatus reports readiness", () => {
  const tmpBase = makeTempDir("rudex-edit-i18n-");
  try {
    const pluginsBase = path.join(tmpBase, "plugins");
    const userDataDir = path.join(tmpBase, "userData");
    fs.mkdirSync(userDataDir, { recursive: true });
    installMod.syncPluginToGlobalConfig(REPO_ROOT, {
      pluginsBase,
      userDataDir,
      skipDetect: true,
      skipProcessCleanup: true,
    });
    const pluginRoot = path.join(pluginsBase, "rudex");
    const skillDir = path.join(pluginRoot, "skills", "rudex-edit");

    const Module = require("module");
    const origLoad = Module._load;
    const i18nPath = path.join(REPO_ROOT, "skills", "rudex", "scripts", "i18n-main.js");
    delete require.cache[require.resolve(i18nPath)];
    Module._load = function (request, parent, isMain) {
      if (request === "electron") {
        return {
          app: { getPath: () => userDataDir, whenReady: () => Promise.resolve(), on: () => {}, isReady: () => true },
          ipcMain: { handle: () => {}, on: () => {}, removeHandler: () => {} },
          BrowserWindow: { getAllWindows: () => [] },
          shell: {},
          dialog: {},
          clipboard: {},
          protocol: { handle: () => {} },
          net: {},
          Notification: class {},
        };
      }
      return origLoad.apply(this, arguments);
    };
    let i18n;
    try {
      i18n = require(i18nPath);
    } finally {
      Module._load = origLoad;
    }

    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md.disabled")), true);
    assert.equal(i18n.syncVideoEditRuntime({ videoEdit: { enabled: true } }, { pluginRoot }), true);
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md")), true);
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md.disabled")), false);

    const stOn = i18n.getVideoEditStatus({ pluginRoot, settings: { videoEdit: { enabled: true } } });
    assert.equal(stOn.ok, true);
    assert.equal(stOn.enabled, true);
    assert.equal(stOn.skillActive, true);
    assert.equal(stOn.cliReady, true);

    assert.equal(i18n.syncVideoEditRuntime({ videoEdit: { enabled: false } }, { pluginRoot }), true);
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md")), false);
    assert.equal(fs.existsSync(path.join(skillDir, "SKILL.md.disabled")), true);
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }
});

test("v6.7.0 engine audit: masterFfmpeg rejects missing input and same-path overwrite; CapCut checks missing audio_path", (t) => {
  const editCli = require(path.join(REPO_ROOT, "skills", "rudex-edit", "scripts", "rudex-edit-cli.js"));
  const motion = require(path.join(REPO_ROOT, "skills", "rudex-pc", "scripts", "rudex-motion.js"));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-edit-v670-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const fakeVid = path.join(tmp, "clip.mp4");
  assert.throws(() => editCli.masterFfmpeg(fakeVid, path.join(tmp, "out.mp4")), /Input video not found/);
  fs.writeFileSync(fakeVid, "fake-mp4");
  assert.throws(() => editCli.masterFfmpeg(fakeVid, fakeVid), /Refusing to overwrite input video file/);

  assert.throws(
    () => motion.exportCapCutDraft({
      title: "missing-audio",
      width: 1080,
      height: 1920,
      fps: 30,
      duration_ms: 1000,
      audio_path: path.join(tmp, "does-not-exist.wav"),
      layers: [],
    }, { outputDir: path.join(tmp, "capcut-out") }),
    (err) => err && err.code === "MISSING_MEDIA_FILE"
  );
});
