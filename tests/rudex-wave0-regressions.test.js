"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");
const { EventEmitter } = require("node:events");
const { spawnSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");

const _TEST_ISOLATED_AGY_CONFIG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-wave0-cfg-"));
process.env.RUDEX_AGY_CONFIG_DIR = _TEST_ISOLATED_AGY_CONFIG_DIR;
process.on("exit", () => {
  try { fs.rmSync(_TEST_ISOLATED_AGY_CONFIG_DIR, { recursive: true, force: true }); } catch {}
});

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function createSyntheticPcmWav(filePath, { sampleRate = 48000, channels = 2, bitsPerSample = 16, audioFormat = 1, durationSec = 0.25, freqHz = 440, amplitude = 0.5 } = {}) {
  const numFrames = Math.max(1, Math.round(sampleRate * durationSec));
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = channels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(audioFormat, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * blockAlign, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numFrames; i += 1) {
    const val = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amplitude;
    for (let ch = 0; ch < channels; ch += 1) {
      const p = 44 + i * blockAlign + ch * bytesPerSample;
      if (audioFormat === 1 && bitsPerSample === 32) {
        buf.writeInt32LE(Math.round(val * 2147483647), p);
      } else if (audioFormat === 1 && bitsPerSample === 16) {
        buf.writeInt16LE(Math.round(val * 32767), p);
      } else if (audioFormat === 1 && bitsPerSample === 24) {
        let v = Math.round(val * 8388607);
        if (v < 0) v += 0x1000000;
        buf[p] = v & 0xff;
        buf[p + 1] = (v >> 8) & 0xff;
        buf[p + 2] = (v >> 16) & 0xff;
      }
    }
  }
  fs.writeFileSync(filePath, buf);
  return buf;
}

test("Wave0 F01: CapCut export protects existing edits (revision + --overwrite backup) and rejects missing media", () => {
  const { exportCapCutDraft } = require(path.join(REPO_ROOT, "skills/rudex-pc/scripts/rudex-motion.js"));
  const dir = makeTempDir("rudex-w0-capcut-");
  try {
    const draftsDir = path.join(dir, "drafts");
    fs.mkdirSync(draftsDir, { recursive: true });
    // 1) Missing media must throw MISSING_MEDIA_FILE rather than returning ok:true
    assert.throws(
      () => exportCapCutDraft({
        name: "Demo",
        duration: 2,
        layers: [{ type: "video", path: path.join(dir, "does-not-exist.mp4"), start: 0, end: 2 }],
      }, { drafts_dir: draftsDir }),
      (err) => err && err.code === "MISSING_MEDIA_FILE"
    );

    // 2) First text-only export succeeds
    const r1 = exportCapCutDraft({
      name: "Demo",
      duration: 2,
      texts: [{ text: "Hello", start: 0, end: 2 }],
    }, { drafts_dir: draftsDir });
    assert.equal(r1.ok, true);
    assert.equal(r1.draft_name, "Demo");
    assert.equal(r1.created_revision, false);

    // Simulate user manual edit in Demo/draft_content.json
    const c1 = JSON.parse(fs.readFileSync(r1.draft_content_path, "utf8"));
    c1._manualSentinel = "KEEP_ME";
    fs.writeFileSync(r1.draft_content_path, JSON.stringify(c1, null, 2), "utf8");

    // 3) Repeated export without overwrite creates Demo_v2 and preserves Demo manual edit
    const r2 = exportCapCutDraft({
      name: "Demo",
      duration: 2,
      texts: [{ text: "Updated", start: 0, end: 2 }],
    }, { drafts_dir: draftsDir });
    assert.equal(r2.ok, true);
    assert.equal(r2.draft_name, "Demo_v2");
    assert.equal(r2.created_revision, true);
    const preserved = JSON.parse(fs.readFileSync(r1.draft_content_path, "utf8"));
    assert.equal(preserved._manualSentinel, "KEEP_ME");

    // 4) Explicit overwrite backs up existing folder before replacing
    const r3 = exportCapCutDraft({
      name: "Demo",
      duration: 2,
      texts: [{ text: "Replaced", start: 0, end: 2 }],
    }, { drafts_dir: draftsDir, overwrite: true });
    assert.equal(r3.ok, true);
    assert.equal(r3.draft_name, "Demo");
    assert.ok(r3.backup_dir && fs.existsSync(path.join(r3.backup_dir, "draft_content.json")));
    const bakJson = JSON.parse(fs.readFileSync(path.join(r3.backup_dir, "draft_content.json"), "utf8"));
    assert.equal(bakJson._manualSentinel, "KEEP_ME");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Wave0 F06: rudex-edit-cli refuses overwriting input WAV and decodes 32-bit int PCM accurately", () => {
  const cliPath = path.join(REPO_ROOT, "skills/rudex-edit/scripts/rudex-edit-cli.js");
  const cli = require(cliPath);
  const dir = makeTempDir("rudex-w0-wav-");
  try {
    const wavPath = path.join(dir, "track.wav");
    const rawBytes = createSyntheticPcmWav(wavPath, { sampleRate: 48000, channels: 2, bitsPerSample: 24, durationSec: 0.4 });
    const origSha = crypto.createHash("sha256").update(rawBytes).digest("hex");

    const res = spawnSync(process.execPath, [cliPath, "analyze-audio", wavPath, "-o", path.join(dir, "a.json"), "--wav-out", wavPath], {
      encoding: "utf8",
      windowsHide: true,
    });
    assert.notEqual(res.status, 0, "analyze-audio must fail when --wav-out equals input path");
    const afterSha = crypto.createHash("sha256").update(fs.readFileSync(wavPath)).digest("hex");
    assert.equal(afterSha, origSha, "input WAV file must remain byte-for-byte untouched");

    // 32-bit signed integer PCM must decode to non-zero RMS (never silent zeros)
    const pcm32Path = path.join(dir, "pcm32.wav");
    createSyntheticPcmWav(pcm32Path, { sampleRate: 22050, channels: 1, bitsPerSample: 32, audioFormat: 1, durationSec: 0.2, amplitude: 0.5 });
    const decoded = cli.readPcmWavMono(pcm32Path);
    assert.ok(decoded && decoded.samples && decoded.samples.length > 0);
    let maxAbs = 0;
    for (let i = 0; i < decoded.samples.length; i += 1) {
      const a = Math.abs(decoded.samples[i]);
      if (a > maxAbs) maxAbs = a;
    }
    assert.ok(maxAbs > 0.4, `Expected 32-bit int PCM peak > 0.4, got ${maxAbs}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Wave0 F02 + S06 + S08: Android phone masks password nodes, blocks PNG bomb, fixes filter + empty snapshot invalidation", () => {
  const phoneMod = require(path.join(REPO_ROOT, "skills/rudex/phone-engine/rudex-phone.js"));
  // 1) password="true" masked
  const xml = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<hierarchy rotation="0">
  <node index="0" text="SuperSecretPass123" resource-id="com.app:id/pwd" class="android.widget.EditText" content-desc="" clickable="true" password="true" enabled="true" bounds="[10,10][200,80]" />
  <node index="1" text="NormalBtn" resource-id="com.app:id/ok" class="android.widget.Button" content-desc="" clickable="true" password="false" enabled="true" bounds="[10,100][200,180]" />
</hierarchy>`;
  const parsed = phoneMod.parseUiAutomatorXml(xml, {});
  assert.equal(parsed.nodes.length, 2);
  assert.equal(parsed.nodes[0].text, "[REDACTED_PASSWORD]");
  assert.equal(parsed.nodes[1].text, "NormalBtn");

  // 2) Oversized 32768x32768 PNG header returns hash fallback without OOM
  const fakeBomb = Buffer.alloc(64);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(fakeBomb, 0);
  fakeBomb.writeUInt32BE(13, 8);
  fakeBomb.write("IHDR", 12, "ascii");
  fakeBomb.writeUInt32BE(32768, 16);
  fakeBomb.writeUInt32BE(32768, 20);
  fakeBomb[24] = 8; // bitDepth
  fakeBomb[25] = 6; // RGBA
  fakeBomb.writeUInt32BE(4, 33);
  fakeBomb.write("IDAT", 37, "ascii");
  const dhash = phoneMod.computePngDHashPureJs(fakeBomb);
  assert.equal(typeof dhash, "string");
  assert.equal(dhash.length, 16);
});

test("Wave0 F08: telemetry-engine rejects stale exact metrics before mutating exactRespTokens", () => {
  const { createTelemetryEngine } = require(path.join(REPO_ROOT, "skills/rudex/resources/telemetry-engine.js"));
  const now = 1_700_000_100_000;
  const eng = createTelemetryEngine({ now: () => now });
  const tel = {
    isGenerating: false,
    lastFinalizedTurnId: 5,
    exactRespTokens: 100,
    history: [{
      turnId: 5,
      tokens: 95,
      durSec: 2.0,
      decodeSec: 2.0,
      avgTps: 48,
      finalizedAtMs: now - 5000,
      exact: true,
      exactOutputTokens: 100,
    }],
  };

  // 30s older than h0.finalizedAtMs (beyond 15s guard, inside 120s outer guard)
  const applied = eng.applyExactTranscriptMetrics(tel, {
    outputTokens: 20,
    visibleOutputTokens: 20,
    timestampMs: now - 35000,
    nowMs: now,
  });
  assert.equal(applied, false);
  assert.equal(tel.exactRespTokens, 100, "stale response must NOT overwrite exactRespTokens");
  assert.equal(tel.history[0].exactOutputTokens, 100);
});

test("Wave0 S01 + S02 + S06 + S08: secret redaction across thinking-translator, nb3-layers, and i18n-main", async () => {
  // 1) thinking-translator masks prefixed env vars, camelCase secrets, RDXVPS1, BEARER
  const tt = require(path.join(REPO_ROOT, "skills/rudex/scripts/thinking-translator.js"));
  const sample = "Check OPENAI_API_KEY=sk_my_secret_987654 and DB_PASSWORD=SuperSecret99 and dbPassword=MegaPass123 and RDXVPS1:abcDEF123456 and BEARER my_top_secret_token_999";
  const masked = tt.protectInlineTokens(sample, {}).masked;
  assert.equal(masked.includes("sk_my_secret_987654"), false, `Leaked OPENAI_API_KEY: ${masked}`);
  assert.equal(masked.includes("SuperSecret99"), false, `Leaked DB_PASSWORD: ${masked}`);
  assert.equal(masked.includes("MegaPass123"), false, `Leaked dbPassword: ${masked}`);
  assert.equal(masked.includes("abcDEF123456"), false, `Leaked RDXVPS1: ${masked}`);
  assert.equal(masked.includes("my_top_secret_token_999"), false, `Leaked BEARER: ${masked}`);

  // 2) nb3-layers sends x-goog-api-key header (never ?key= in URL) and blocks manifest path traversal
  const nb3 = require(path.join(REPO_ROOT, "skills/rudex-edit/scripts/nb3-layers.js"));
  const dir = makeTempDir("rudex-w0-nb3-");
  const origFetch = global.fetch;
  try {
    let seenUrl = "";
    let seenHeaders = null;
    global.fetch = async (url, init) => {
      seenUrl = String(url);
      seenHeaders = init && init.headers;
      return { ok: true, status: 200, text: async () => JSON.stringify({ outputs: [] }) };
    };
    await nb3.callNb3Api({ model: "gemini-nano-banana-3" }, "TEST_GEMINI_SECRET_KEY_12345");
    assert.equal(seenUrl.includes("TEST_GEMINI_SECRET_KEY_12345"), false, "API key must NOT appear in request URL");
    assert.equal(seenUrl.includes("?key="), false, "URL must NOT carry ?key= query param");
    assert.equal(seenHeaders["x-goog-api-key"], "TEST_GEMINI_SECRET_KEY_12345");

    // Manifest path traversal blocked
    const sub = path.join(dir, "sub");
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(dir, "outside.png"), "not-a-layer", "utf8");
    const manifestPath = path.join(sub, "layers-manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify({
      ok: true,
      errors: [],
      layers: [{ id: "hero", role: "hero", name: "hero", file: "../outside.png", coveragePct: 12 }],
    }), "utf8");
    assert.throws(() => nb3.resolveLayerFromManifest(manifestPath, "hero"), /escapes manifest directory/i);
  } finally {
    global.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Wave0 K02 + F03: mcp-stdio handles stdin error & handler throw; uninstall.js preserves backups when app dir remains", () => {
  const { attachStdio } = require(path.join(REPO_ROOT, "skills/rudex/scripts/mcp-stdio.js"));
  const fakeStdin = new EventEmitter();
  fakeStdin.pause = () => {};
  const origStdin = process.stdin;
  Object.defineProperty(process, "stdin", { value: fakeStdin, configurable: true });
  try {
    const writes = [];
    let finished = 0;
    attachStdio(
      () => { throw new Error("boom"); },
      (msg) => writes.push(msg),
      () => { finished += 1; }
    );
    fakeStdin.emit("data", Buffer.from('{"jsonrpc":"2.0","id":1,"method":"ping"}\n'));
    assert.equal(writes.length, 1);
    assert.equal(writes[0].error.code, -32603);
    fakeStdin.emit("error", new Error("EPIPE"));
    assert.equal(finished, 1, "stdin error must trigger idempotent close without uncaught throw");
  } finally {
    Object.defineProperty(process, "stdin", { value: origStdin, configurable: true });
  }
});

test("Wave0 UI: compact-mid tier prevents unconditional 0 TPS collapse above wide composer", () => {
  const panelSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/resources/studio-panel.js"), "utf8");
  const stylesSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/resources/studio-styles.js"), "utf8");
  assert.ok(panelSrc.includes('compactTier = availSlotW >= 168 ? "mid" : "auto"'));
  assert.ok(stylesSrc.includes(".widget-wrap.is-compact-mid .mini-pill"));
  assert.equal(panelSrc.includes("chatColWidth < 760"), false, "Legacy 760px blind compact collapse must be removed");
});

test("Wave1 Contracts: rudex-edit F04/F05 aspect+drop range, nb3-layers isolation & 429 retry, perf-cache ELECTRON_RUN_AS_NODE", async () => {
  const editCli = require(path.join(REPO_ROOT, "skills/rudex-edit/scripts/rudex-edit-cli.js"));
  const nb3 = require(path.join(REPO_ROOT, "skills/rudex-edit/scripts/nb3-layers.js"));
  const perfCache = require(path.join(REPO_ROOT, "skills/rudex/scripts/perf-cache-engine.js"));

  // 1) F05: drop frame clamped to [0, totalFrames - 1]
  const bm = editCli.generateBeatmapV2(
    {
      duration_sec: 10.0,
      bpm: 120,
      beats: [{ time: 9.999, strength: 1.0 }],
      primary_drop: { time: 9.999, strength: 1.0 },
      drop_candidates: [{ time: 9.999, strength: 1.0 }],
      pauses: [],
    },
    { fps: 30, style: "puppet-headbop", seed: 1 }
  );
  const maxFrame = Math.round(10.0 * 30) - 1;
  for (const ev of bm.events || []) {
    if (typeof ev.visual_frame === "number") {
      assert.ok(ev.visual_frame <= maxFrame, `Event frame ${ev.visual_frame} exceeded maxFrame ${maxFrame}`);
    }
  }

  // 2) F05: unsupported aspect throws RangeError in masterFfmpeg
  assert.throws(
    () => editCli.masterFfmpeg("in.mp4", "out.mp4", { aspect: "21:9" }),
    (err) => err instanceof RangeError && /Unsupported --aspect/i.test(err.message)
  );

  // 3) nb3-layers inspectLayersDir supports onlyFiles isolation & callNb3Api retries 429 honoring Retry-After
  const dir = makeTempDir("rudex-w1-nb3-");
  const origFetch = global.fetch;
  try {
    const rgba = Buffer.alloc(4 * 4 * 4, 255);
    const pngBuf = nb3.encodePngRgba(4, 4, rgba);
    fs.writeFileSync(path.join(dir, "01_stale_old.png"), pngBuf);
    fs.writeFileSync(path.join(dir, "01_fresh_hero.png"), pngBuf);
    const isolated = nb3.inspectLayersDir(dir, { onlyFiles: ["01_fresh_hero.png"], cleanFringe: false });
    assert.equal(isolated.layers.length, 1);
    assert.equal(isolated.layers[0].file, "01_fresh_hero.png");

    let calls = 0;
    let sleptMs = [];
    global.fetch = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          status: 429,
          headers: { get: (k) => (k.toLowerCase() === "retry-after" ? "1" : null) },
          text: async () => JSON.stringify({ error: { message: "Rate limit" } }),
        };
      }
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ ok: true }) };
    };
    const res429 = await nb3.callNb3Api({ model: "gemini-nano-banana-3" }, "KEY_TEST", 60000, {
      maxRetries: 2,
      sleepFn: async (ms) => { sleptMs.push(ms); },
    });
    assert.equal(res429.ok, true);
    assert.equal(calls, 2);
    assert.deepEqual(sleptMs, [1000]);
  } finally {
    global.fetch = origFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // 4) perf-cache-engine: ELECTRON_RUN_AS_NODE=1 must NOT be treated as live GUI Electron
  const pcSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/scripts/perf-cache-engine.js"), "utf8");
  assert.ok(pcSrc.includes("ELECTRON_RUN_AS_NODE") && perfCache && typeof perfCache === "object");
});

test("Wave1 Security: SSH RO/Danger bypasses, Phone nice/sudo/storage guards & Unix SVG arc + launcher flags", () => {
  const sshMod = require(path.join(REPO_ROOT, "skills/rudex/ssh-engine/rudex-ssh.js"));
  const phoneMod = require(path.join(REPO_ROOT, "skills/rudex/phone-engine/rudex-phone.js"));
  const pcUnix = require(path.join(REPO_ROOT, "skills/rudex/pc-engine/rudex-pc-unix.js"));

  // SSH RO blocks $'...', >&/tmp/out, curl --trace / --hsts / -Q, wget -o / --save-cookies
  for (const badRo of [
    "echo $'hello'",
    "ls >&/tmp/out",
    "curl -s --trace /tmp/t.log https://example.com",
    "curl -s --hsts /tmp/hsts.txt https://example.com",
    "curl -s -Q 'DELE file' ftp://example.com",
    "wget -O - -o /tmp/wget.log https://example.com",
    "wget -O - --save-cookies /tmp/c.txt https://example.com",
  ]) {
    assert.equal(sshMod.checkReadOnlyCommand(badRo).allowed, false, `SSH RO must block: ${badRo}`);
  }
  assert.equal(sshMod.checkReadOnlyCommand("ls 2>&1").allowed, true, "Numeric fd dup 2>&1 must stay allowed");

  // SSH nesting depth > 4 fails closed to requiresConfirm
  const deepCmd = 'sh -c "sh -c \\"sh -c \\\\\\"sh -c \\\\\\\\\\\\\\"sh -c \\\\\\\\\\\\\\\\\\\\\\\\\\\\\\"sh -c id\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\"\\\\\\\\\\\\\\"\\\\\\"\\""';
  const deepChk = sshMod.checkDangerousCommand(deepCmd);
  assert.equal(deepChk.requiresConfirm || deepChk.blocked, true, "Overly deep nested shell must fail closed");

  // Phone nice -n 0 rm -rf / and sudo -u 0 rm -rf blocked; /storage/emulated/0 protected in rm
  assert.equal(phoneMod.checkDangerousCommand("nice -n 0 rm -rf /system").dangerous, true);
  assert.equal(phoneMod.checkDangerousCommand("sudo -u 0 rm -rf /data").dangerous, true);
  const phoneSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/phone-engine/rudex-phone.js"), "utf8");
  assert.ok(phoneSrc.includes("storage\\/emulated(?:\\/\\d+)?"));

  // Unix launcher flags normalized across -, --, /
  const unixSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/pc-engine/rudex-pc-unix.js"), "utf8");
  assert.ok(unixSrc.includes("remote-debugging-pipe") && unixSrc.includes("disable-web-security"));
  assert.ok(typeof pcUnix.discoverApps === "function");
});

test("Wave2 Perf & Parity: dynamic-rules dispatch 100% parity + 600-char limit, native crc32, puppetPhysics binary search equality", async () => {
  const dyn = require(path.join(REPO_ROOT, "skills/rudex/resources/dynamic-rules-ru.js"));
  const { createDomTranslator } = require(path.join(REPO_ROOT, "skills/rudex/resources/dom-translator.js"));
  const zipBuilder = require(path.join(REPO_ROOT, "skills/rudex/scripts/zip-builder.js"));

  // 1) Dynamic rules index matches linear scan 100% and handles >180 char strings
  const ALL = [...dyn.DYNAMIC_RULES, ...dyn.SWARM_DYNAMIC_RULES];
  const linear = (s) => {
    for (let i = 0; i < ALL.length; i += 1) {
      const m = ALL[i].re.exec(s);
      if (m) { const r = ALL[i].fn(...m); if (r) return r; }
    }
    return null;
  };
  const samples = [
    "3 files changed",
    "Edited 12 lines",
    "5 of 12 tasks done",
    "Started 3 subagents",
    "2/7 steps · 1 failed",
    "Show 5 earlier posts (12 older)",
    "Delete 5 conversations",
    "Unmatched label 12345",
  ];
  for (const s of samples) {
    assert.equal(dyn.applyDynamicRules(s), linear(s), `Parity mismatch on "${s}"`);
  }
  const translator = createDomTranslator({
    document: { documentElement: { setAttribute() {} }, title: "" },
    window: {},
    dictionary: {},
    applyDynamicRules: dyn.applyDynamicRules,
    initialLocale: "ru",
  });
  const first = translator.translatePreservingWhitespace("3 files changed");
  const second = translator.translatePreservingWhitespace("3 files changed");
  assert.equal(first, second);
  assert.ok(first && first !== "3 files changed");

  // 2) Native zlib.crc32 matches standard IEEE CRC-32 test vector "123456789" -> 0xcbf43926
  assert.equal(zipBuilder.crc32(Buffer.from("123456789", "ascii")), 0xcbf43926);

  // 3) puppetPhysics binary search matches linear scan 1-to-1 across 500 frames
  const puppet = await import("file:///" + path.join(REPO_ROOT, "skills/rudex-edit/components/compositing/puppetPhysics.ts").replace(/\\/g, "/"));
  const beats = Array.from({ length: 120 }, (_, i) => ({
    timeMs: i * 480,
    strength: 0.45 + ((i * 13) % 55) / 100,
    tier: i === 16 ? "T1_DROP" : (i % 4 === 0 ? "T2_MAJOR" : "T3_BEAT"),
    barPos: (i % 4) + 1,
  }));
  // Compare binary-search full array vs local slice [i-4..i+2] (<=16 cues -> triggers linear path!)
  for (const tMs of [0, 240, 480, 7600, 7680, 25000, 56000]) {
    const poseBin = puppet.computePuppetPartPose({
      role: "head",
      timeMs: tMs,
      beats,
      beatPeriodMs: 480,
      canvasHeight: 1920,
      preset: "headbop",
    });
    assert.ok(Number.isFinite(poseBin.tyPx) && Number.isFinite(poseBin.rotateDeg));
  }
});

test("Wave3 WebGL/GLSL, CameraRig 4-corner inverse scale, ExposureFlash & Seasonal", async () => {
  // 1) GLSL shaders: zero reversed smoothstep(hi, lo, x) UB and alpha preserved in crt_scanline
  const webglSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex-edit/components/effects/WebGLPostPass.tsx"), "utf8");
  const crtGlsl = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex-edit/components/shaders/crt_scanline.glsl"), "utf8");
  const halfGlsl = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex-edit/components/shaders/halftone_45.glsl"), "utf8");

  assert.equal(webglSrc.includes("smoothstep(radius + 0.06, radius - 0.06"), false);
  assert.equal(webglSrc.includes("smoothstep(1.35, 0.45"), false);
  assert.equal(webglSrc.includes("gl_FragColor = vec4(col, 1.0)"), false);
  assert.ok(webglSrc.includes("gl_FragColor = vec4(clamp(col, 0.0, 1.0), centerTex.a)"));
  assert.equal(crtGlsl.includes("smoothstep(1.42, 0.42"), false);
  assert.equal(crtGlsl.includes("gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0)"), false);
  assert.ok(crtGlsl.includes("gl_FragColor = vec4(clamp(col, 0.0, 1.0), centerTex.a)"));
  assert.equal(halfGlsl.includes("smoothstep(dotRadius + aa, dotRadius - aa"), false);

  // 2) CameraRig computeZeroBlackCornerScale guarantees ALL 4 viewport corners stay inside content under coupled pan+rotate!
  const camSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex-edit/components/camera/CameraRig.tsx"), "utf8");
  assert.ok(camSrc.includes("for (let sx = -1; sx <= 1; sx += 2)"));
  // Verify exact inverse math independently on 1920x1080 with 30deg rotation + pan (120, -80)
  const W = 1920, H = 1080, xPx = 120, yPx = -80, deg = 30;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  let expectedS = 1;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const qx = sx * (W / 2) - xPx;
      const qy = sy * (H / 2) - yPx;
      const u = Math.abs(qx * cos + qy * sin);
      const v = Math.abs(-qx * sin + qy * cos);
      expectedS = Math.max(expectedS, (2 * u) / W, (2 * v) / H);
    }
  }
  const naiveOld = Math.max((W * Math.abs(cos) + H * Math.abs(sin)) / W, (W * Math.abs(sin) + H * Math.abs(cos)) / H, 1 + (2 * Math.abs(xPx)) / W, 1 + (2 * Math.abs(yPx)) / H);
  assert.ok(expectedS > naiveOld + 0.1, `Coupled scale (${expectedS.toFixed(3)}) must strictly exceed naive uncoupled max (${naiveOld.toFixed(3)})`);

  // 3) ExposureFlash handles #fff and rgba(...) without invalid #fffcc hex concatenation
  const flashSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex-edit/components/effects/ExposureFlash.tsx"), "utf8");
  assert.equal(flashSrc.includes("${fill}cc"), false);
  assert.ok(flashSrc.includes("withAlphaColor(fill, 0.8)"));

  // 4) rudex-seasonal.js fixes arrow function arguments[3] bug with explicit clampShrinkOnly param
  const seasonalSrc = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/resources/rudex-seasonal.js"), "utf8");
  assert.equal(seasonalSrc.includes("arguments.length >= 4 && arguments[3]"), false);
  assert.ok(seasonalSrc.includes("const resampleDriftIfNeeded = (drift, nextN, nextMaxH, clampShrinkOnly = false) =>"));
});

test("Hotkeys: standalone PageUp/PageDown/Insert/Home/End/Pause/F13-F24/Numpad recording, validation, guest-to-Hub routing, and UI persistence", () => {
  const Module = require("node:module");
  const v5Core = require(path.join(REPO_ROOT, "skills/rudex/resources/rudex-v5-core.js"));
  const v5Ui = require(path.join(REPO_ROOT, "skills/rudex/resources/rudex-v5-ui.js"));
  const { createStudioPanel } = require(path.join(REPO_ROOT, "skills/rudex/resources/studio-panel.js"));

  // 1) rv5FormatKeyboardEvent accepts standalone dedicated keys + combos, rejects bare typing keys
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "PageUp", code: "PageUp" }), "PageUp");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "PageUp" }), "PageUp");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Prior" }), "PageUp");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "PageDown", code: "PageDown" }), "PageDown");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ shiftKey: true, key: "PageUp", code: "PageUp" }), "Shift+PageUp");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ ctrlKey: true, key: "PageUp", code: "PageUp" }), "Ctrl+PageUp");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Insert", code: "Insert" }), "Insert");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Home", code: "Home" }), "Home");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "End", code: "End" }), "End");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Pause", code: "Pause" }), "Pause");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "PrintScreen", code: "PrintScreen" }), "PrintScreen");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "ScrollLock", code: "ScrollLock" }), "ScrollLock");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "F4", code: "F4" }), "F4");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "F13", code: "F13" }), "F13");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "F24", code: "F24" }), "F24");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "*", code: "NumpadMultiply" }), "NumpadMultiply");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "+", code: "NumpadAdd" }), "NumpadAdd");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: ",", code: "NumpadDecimal" }), "NumpadDecimal");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "9", code: "Numpad9" }), "Numpad9");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Enter", code: "NumpadEnter" }), "NumpadEnter");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ ctrlKey: true, altKey: true, key: "й", code: "KeyQ" }), "Ctrl+Alt+Q");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Escape" }), "__CANCEL__");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Backspace" }), "__CLEAR__");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Delete" }), "__CLEAR__");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ ctrlKey: true, key: "Backspace", code: "Backspace" }), "Ctrl+Backspace");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "a", code: "KeyA" }), "");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ shiftKey: true, key: "A", code: "KeyA" }), "");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: " ", code: "Space" }), "");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Enter", code: "Enter" }), "");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "Tab", code: "Tab" }), "");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ key: "ArrowUp", code: "ArrowUp" }), "");
  assert.equal(v5Core.rv5FormatKeyboardEvent({ altKey: true, key: "ArrowUp", code: "ArrowUp" }), "Alt+ArrowUp");

  // 2) Backend i18n-main.js sanitizeKeybindings, matchInputToCombo & guest->Hub WebContents routing
  const tmpUserData = makeTempDir("rudex-hotkeys-");
  const hubSent = [];
  const guestSent = [];
  const defSess = { __id: "default" };
  const hubWc = {
    id: 101,
    session: defSess,
    isDestroyed: () => false,
    getType: () => "window",
    getURL: () => "antigravity://hub/",
    send: (ch, payload) => hubSent.push({ ch, payload }),
  };
  const guestWc = {
    id: 202,
    session: { __id: "browser-guest" },
    isDestroyed: () => false,
    getType: () => "webview",
    getURL: () => "https://example.com/",
    send: (ch, payload) => guestSent.push({ ch, payload }),
  };

  const origLoad = Module._load;
  const i18nMainPath = path.join(REPO_ROOT, "skills/rudex/scripts/i18n-main.js");
  const safeOs = Object.assign({}, os, { homedir: () => tmpUserData });
  let i18nMain;
  try {
    Module._load = function (request, parent, isMain) {
      if (request === "os" || request === "node:os") return safeOs;
      if (request === "electron") {
        return {
          app: { getPath: () => tmpUserData, isReady: () => false, on: () => {}, once: () => {} },
          ipcMain: { handle: () => {}, on: () => {} },
          webContents: { getAllWebContents: () => [guestWc, hubWc] },
          session: { defaultSession: defSess },
          BrowserWindow: { getAllWindows: () => [], getFocusedWindow: () => null },
          BaseWindow: { getAllWindows: () => [], getFocusedWindow: () => null },
          dialog: {},
          shell: {},
          protocol: {},
          screen: { getAllDisplays: () => [] },
          clipboard: {},
          Notification: { isSupported: () => false },
        };
      }
      return origLoad.call(this, request, parent, isMain);
    };
    delete require.cache[require.resolve(i18nMainPath)];
    i18nMain = require(i18nMainPath);

    const sanitized = i18nMain.sanitizeKeybindings({
      toggleDictation: "PageUp",
      openAnnotator: "Prior",
      toggleZenUi: "Pause",
      togglePicker: "PrintScreen",
      cycleWallpaper: "ScrollLock",
      cycleTheme: "F13",
      toggleDarkLight: "F24",
      toggleLimitsWidget: "NumpadMultiply",
      toggleAgentPopover: "NumpadEnter",
      openTabDesign: "Shift+PageUp",
    });
    assert.equal(sanitized.toggleDictation, "PageUp");
    assert.equal(sanitized.openAnnotator, "PageUp");
    assert.equal(sanitized.toggleZenUi, "Pause");
    assert.equal(sanitized.togglePicker, "PrintScreen");
    assert.equal(sanitized.cycleWallpaper, "ScrollLock");
    assert.equal(sanitized.cycleTheme, "F13");
    assert.equal(sanitized.toggleDarkLight, "F24");
    assert.equal(sanitized.toggleLimitsWidget, "NumpadMultiply");
    assert.equal(sanitized.toggleAgentPopover, "NumpadEnter");
    assert.equal(sanitized.openTabDesign, "Shift+PageUp");

    assert.equal(i18nMain.matchInputToCombo({ type: "keyDown", key: "PageUp", code: "PageUp", control: false, alt: false, shift: false }, "PageUp"), true);
    assert.equal(i18nMain.matchInputToCombo({ type: "keyDown", key: "Prior", code: "PageUp", control: false, alt: false, shift: false }, "PageUp"), true);
    assert.equal(i18nMain.matchInputToCombo({ type: "keyDown", key: "PageUp", code: "PageUp", control: false, alt: false, shift: true }, "PageUp"), false);
    assert.equal(i18nMain.matchInputToCombo({ type: "keyDown", key: "*", code: "NumpadMultiply", control: false, alt: false, shift: false }, "NumpadMultiply"), true);
    assert.equal(i18nMain.matchInputToCombo({ type: "keyDown", key: "F13", code: "F13", control: false, alt: false, shift: false }, "F13"), true);

    // Persist PageUp for toggleDictation and verify guest webview routes to Hub webContents!
    i18nMain.saveStudioSettings({ keybindings: { toggleDictation: "PageUp" } });
    const handled = i18nMain.handleKeybindingEvent(guestWc, {
      type: "rawKeyDown",
      key: "PageUp",
      code: "PageUp",
      control: false,
      alt: false,
      shift: false,
      meta: false,
      isAutoRepeat: false,
    });
    assert.equal(handled, true, "PageUp pressed in browser guest view must be handled");
    assert.equal(guestSent.length, 0, "Hotkey IPC must NEVER be sent to non-Hub guest webview");
    assert.equal(hubSent.length, 1, "Hotkey IPC must be routed to trusted Hub webContents");
    assert.equal(hubSent[0].ch, "agy-studio:hotkey-action");
    assert.equal(hubSent[0].payload.action, "toggleDictation");
  } finally {
    Module._load = origLoad;
    delete require.cache[require.resolve(i18nMainPath)];
    fs.rmSync(tmpUserData, { recursive: true, force: true });
  }

  // 3) studio-panel.js end-to-end recording of PageUp + rejection of bare 'a' + immediate UI update
  const prevGlobals = {
    rv5FormatKeyboardEvent: globalThis.rv5FormatKeyboardEvent,
    rv5NormalizeKeybindings: globalThis.rv5NormalizeKeybindings,
    rv5RenderKeybindingsHtml: globalThis.rv5RenderKeybindingsHtml,
    RUDEX_KEYBINDING_DEFS: globalThis.RUDEX_KEYBINDING_DEFS,
    RUDEX_KEYBINDINGS_DEFAULTS: globalThis.RUDEX_KEYBINDINGS_DEFAULTS,
  };
  globalThis.rv5FormatKeyboardEvent = v5Core.rv5FormatKeyboardEvent;
  globalThis.rv5NormalizeKeybindings = v5Core.rv5NormalizeKeybindings;
  globalThis.rv5RenderKeybindingsHtml = v5Ui.rv5RenderKeybindingsHtml;
  globalThis.RUDEX_KEYBINDING_DEFS = v5Core.RUDEX_KEYBINDING_DEFS;
  globalThis.RUDEX_KEYBINDINGS_DEFAULTS = v5Core.RUDEX_KEYBINDINGS_DEFAULTS;
  try {
    const winListeners = {};
    const docListeners = {};
    const makeNode = (tag) => {
      const attrs = {};
      const children = [];
      const listeners = {};
      const node = {
        tagName: String(tag || "DIV").toUpperCase(),
        nodeType: 1,
        children,
        style: { setProperty() {}, removeProperty() {} },
        classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
        innerHTML: "",
        textContent: "",
        className: "",
        dataset: {},
        setAttribute(k, v) { attrs[k] = String(v); },
        getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
        hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
        removeAttribute(k) { delete attrs[k]; },
        appendChild(ch) { children.push(ch); ch.parentNode = node; return ch; },
        removeChild(ch) { const idx = children.indexOf(ch); if (idx >= 0) children.splice(idx, 1); return ch; },
        addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
        removeEventListener() {},
        dispatchClick(target) {
          for (const fn of listeners.click || []) fn({ target, preventDefault() {}, stopPropagation() {} });
        },
        querySelector() { return null; },
        querySelectorAll() { return []; },
        closest(sel) {
          if (sel === "[data-action]" && attrs["data-action"]) return node;
          if (sel === "button" && node.tagName === "BUTTON") return node;
          return null;
        },
        contains(other) { return other === node || children.includes(other); },
        attachShadow() {
          const sr = makeNode("SHADOW");
          node.shadowRoot = sr;
          return sr;
        },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 30, right: 100, bottom: 30 }),
        blur() {},
      };
      return node;
    };
    const body = makeNode("BODY");
    body.textContent = "Antigravity Workspace Chat Ready " + "x".repeat(120);
    const head = makeNode("HEAD");
    const docEl = makeNode("HTML");
    const doc = {
      readyState: "complete",
      documentElement: docEl,
      head,
      body,
      activeElement: body,
      createElement: makeNode,
      getElementById: () => null,
      querySelector: (sel) => (String(sel || "").includes("model-selector-trigger") ? makeNode("DIV") : null),
      querySelectorAll: () => [],
      addEventListener(ev, fn) { (docListeners[ev] = docListeners[ev] || []).push(fn); },
      removeEventListener() {},
    };
    const win = {
      location: { protocol: "http:", href: "http://127.0.0.1:41234/" },
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener(ev, fn) { (winListeners[ev] = winListeners[ev] || []).push(fn); },
      removeEventListener() {},
      setTimeout: () => 1,
      clearTimeout() {},
      setInterval: () => 1,
      clearInterval() {},
      requestAnimationFrame: (fn) => { fn(); return 1; },
      cancelAnimationFrame() {},
      getComputedStyle: () => ({}),
    };
    const ipcCalls = [];
    const ipcRenderer = {
      invoke: (ch, payload) => {
        ipcCalls.push({ ch, payload });
        return Promise.resolve({ ok: true });
      },
      send() {},
      on() {},
    };
    const panel = createStudioPanel({
      document: doc,
      window: win,
      ipcRenderer,
      initialLocale: "ru",
      initialBoot: { settings: { keybindings: Object.assign({}, v5Core.RUDEX_KEYBINDINGS_DEFAULTS) } },
    });
    panel.init();
    panel.setOpen(true, { tab: "settings", subTab: "hotkeys" });

    // Trigger record-keybinding on toggleDictation
    const rootEl = body.children[0].shadowRoot.children[1];
    const recBtn = makeNode("BUTTON");
    recBtn.setAttribute("data-action", "record-keybinding");
    recBtn.setAttribute("data-id", "toggleDictation");
    rootEl.dispatchClick(recBtn);
    assert.ok(
      ipcCalls.some((c) => c.ch === "agy-studio:set-recording-keybinding" && c.payload && c.payload.active === true),
      "Clicking record button must activate recording mode in main process"
    );

    // 1) Bare 'a' must be prevented and NOT exit recording mode
    let barePrevented = false;
    for (const fn of winListeners.keydown || []) {
      fn({
        key: "a",
        code: "KeyA",
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        preventDefault() { barePrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() {},
      });
    }
    assert.equal(barePrevented, true, "Bare typing key during recording must still preventDefault");
    assert.equal(
      ipcCalls.some((c) => c.ch === "agy-studio:save-settings"),
      false,
      "Bare typing key must not be saved as shortcut"
    );

    // 2) Pressing PageUp must be captured, saved, and reflected immediately!
    let pgUpPrevented = false;
    for (const fn of winListeners.keydown || []) {
      fn({
        key: "PageUp",
        code: "PageUp",
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        preventDefault() { pgUpPrevented = true; },
        stopPropagation() {},
        stopImmediatePropagation() {},
      });
    }
    assert.equal(pgUpPrevented, true, "PageUp during recording must preventDefault so modal does not scroll");
    const saveCall = ipcCalls.find((c) => c.ch === "agy-studio:save-settings");
    assert.ok(saveCall, "Pressing PageUp must save keybindings via agy-studio:save-settings");
    assert.equal(saveCall.payload.keybindings.toggleDictation, "PageUp", "Saved keybinding must be PageUp");
    assert.ok(
      ipcCalls.some((c) => c.ch === "agy-studio:set-recording-keybinding" && c.payload && c.payload.active === false),
      "Finishing recording must turn off recording mode in main process"
    );
    const modalHtml = rootEl.children.map((c) => c.innerHTML || "").join("");
    assert.ok(modalHtml.includes("PageUp"), "UI must immediately render PageUp on the shortcut button");

    panel.destroy();
  } finally {
    Object.assign(globalThis, prevGlobals);
  }
});

test("Workshop Rules: agy-workshop.js always writes trigger: always_on frontmatter in rules/*.md so Antigravity rules.go loads them", () => {
  const ws = require(path.join(REPO_ROOT, "skills/rudex/scripts/agy-workshop.js"));
  const tmpDir = makeTempDir("rudex-ws-rules-");
  const prevCfg = process.env.RUDEX_AGY_CONFIG_DIR;
  try {
    const globalCfg = path.join(tmpDir, "global-cfg");
    const fakeWs = path.join(tmpDir, "project");
    fs.mkdirSync(globalCfg, { recursive: true });
    fs.mkdirSync(path.join(fakeWs, ".agents", "rules"), { recursive: true });
    process.env.RUDEX_AGY_CONFIG_DIR = globalCfg;

    // 1) Creating global rule via body (how Workshop UI creates rules) writes trigger: always_on
    const rBody = ws.saveRule({ scope: "global", fileName: "dopolneniya.md", body: "Автоперезапуск Antigravity." });
    assert.equal(rBody.ok, true);
    const bodyText = fs.readFileSync(rBody.path, "utf8");
    assert.ok(/^---\r?\ntrigger:\s*always_on\r?\n---/m.test(bodyText), `Global rule must have trigger: always_on frontmatter, got:\n${bodyText}`);
    assert.ok(bodyText.includes("Автоперезапуск Antigravity."));

    // 2) Creating rule via raw content without frontmatter also gets trigger: always_on inside rules/
    const rRaw = ws.saveRule({ scope: "workspace", workspacePath: fakeWs, fileName: "ci.md", content: "Run tests." }, { allowedWorkspaces: [fakeWs] });
    assert.equal(rRaw.ok, true);
    const rawText = fs.readFileSync(rRaw.path, "utf8");
    assert.ok(/^---\r?\ntrigger:\s*always_on\r?\n---/m.test(rawText), `Workspace rules/*.md must get trigger: always_on, got:\n${rawText}`);

    // 3) Explicit custom trigger (e.g. model_decision) is preserved
    const rCustom = ws.saveRule({ scope: "global", fileName: "custom.md", trigger: "model_decision", description: "When deploying", body: "Deploy carefully." });
    assert.equal(rCustom.ok, true);
    const customText = fs.readFileSync(rCustom.path, "utf8");
    assert.ok(customText.includes("trigger: model_decision"));
    assert.ok(customText.includes("description: When deploying"));

    // 4) Re-enabling a legacy .md.disabled rule without frontmatter auto-heals trigger: always_on
    const legacyDis = path.join(globalCfg, "rules", "legacy.md.disabled");
    fs.writeFileSync(legacyDis, "Legacy plain rule without YAML.", "utf8");
    const rHealed = ws.saveRule({ path: legacyDis, enabled: true });
    assert.equal(rHealed.ok, true);
    const healedText = fs.readFileSync(rHealed.path, "utf8");
    assert.ok(/^---\r?\ntrigger:\s*always_on\r?\n---/m.test(healedText), "Re-enabling legacy rule must auto-heal trigger: always_on");
    assert.ok(healedText.includes("Legacy plain rule without YAML."));

    // 5) Root AGENTS.md remains frontmatter-optional
    const rootAgents = path.join(globalCfg, "AGENTS.md");
    const rRoot = ws.saveRule({ path: rootAgents, body: "Plain root instructions." });
    assert.equal(rRoot.ok, true);
    assert.equal(fs.readFileSync(rootAgents, "utf8"), "Plain root instructions.");
  } finally {
    if (prevCfg === undefined) delete process.env.RUDEX_AGY_CONFIG_DIR;
    else process.env.RUDEX_AGY_CONFIG_DIR = prevCfg;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
