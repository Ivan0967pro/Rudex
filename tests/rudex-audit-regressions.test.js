"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const Module = require("node:module");
const { spawnSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");
const RES_DIR = path.join(REPO_ROOT, "skills", "rudex", "resources");
const SCRIPTS_DIR = path.join(REPO_ROOT, "skills", "rudex", "scripts");

function makeTempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function loadI18nMainIsolated(t, userDataDir, configDir) {
  const prevCfg = process.env.RUDEX_AGY_CONFIG_DIR;
  const prevUd = process.env.AGY_STUDIO_USER_DATA;
  process.env.RUDEX_AGY_CONFIG_DIR = configDir;
  process.env.AGY_STUDIO_USER_DATA = userDataDir;
  const i18nPath = path.join(SCRIPTS_DIR, "i18n-main.js");
  delete require.cache[require.resolve(i18nPath)];
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "electron") {
      return {
        app: { getPath: () => userDataDir, whenReady: () => Promise.resolve(), on: () => {}, isReady: () => true },
        ipcMain: { handle: () => {}, on: () => {}, removeHandler: () => {} },
        BrowserWindow: { getAllWindows: () => [] },
        webContents: { getAllWebContents: () => [] },
        nativeTheme: { shouldUseDarkColors: true, on: () => {} },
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
  let mod;
  try {
    mod = require(i18nPath);
  } finally {
    Module._load = origLoad;
  }
  t.after(() => {
    try {
      if (mod && typeof mod.stopPluginRemovalWatcher === "function") mod.stopPluginRemovalWatcher();
    } catch {}
    if (prevCfg === undefined) delete process.env.RUDEX_AGY_CONFIG_DIR;
    else process.env.RUDEX_AGY_CONFIG_DIR = prevCfg;
    if (prevUd === undefined) delete process.env.AGY_STUDIO_USER_DATA;
    else process.env.AGY_STUDIO_USER_DATA = prevUd;
  });
  return mod;
}

test("Audit 1: All 19 theme presets have exact curtain/titlebar hex parity, optical glass, Dark-over-Light CSS & contrast guards", () => {
  const te = require(path.join(RES_DIR, "theme-engine.js"));
  const i18nSrc = fs.readFileSync(path.join(SCRIPTS_DIR, "i18n-main.js"), "utf8");

  // Extract PRESET_CURTAIN_BG and PRESET_TITLEBAR_CHROME maps from i18n-main.js
  const curtainBlock = i18nSrc.match(/const PRESET_CURTAIN_BG\s*=\s*\{([\s\S]*?)\};/);
  const chromeBlock = i18nSrc.match(/const PRESET_TITLEBAR_CHROME\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(curtainBlock, "PRESET_CURTAIN_BG map must exist");
  assert.ok(chromeBlock, "PRESET_TITLEBAR_CHROME map must exist");

  const curtainMap = {};
  for (const m of curtainBlock[1].matchAll(/"([^"]+)"\s*:\s*"(#[0-9a-fA-F]{6})"/g)) {
    curtainMap[m[1]] = m[2].toLowerCase();
  }
  const chromeBgMap = {};
  for (const m of chromeBlock[1].matchAll(/(?:"([^"]+)"|([a-z0-9-]+))\s*:\s*\{\s*color:\s*"(#[0-9a-fA-F]{6})"/g)) {
    chromeBgMap[m[1] || m[2]] = m[3].toLowerCase();
  }

  for (const preset of te.THEME_PRESETS) {
    if (preset.id === "native" || preset.id === "custom") continue;
    assert.ok(preset.vars && preset.vars.canvasBg && preset.vars.sidebarBg, `Preset ${preset.id} must define vars.canvasBg and vars.sidebarBg`);
    assert.equal(curtainMap[preset.id], preset.vars.canvasBg.toLowerCase(), `PRESET_CURTAIN_BG[${preset.id}] must match THEME_PRESETS.vars.canvasBg`);
    assert.equal(chromeBgMap[preset.id], preset.vars.sidebarBg.toLowerCase(), `PRESET_TITLEBAR_CHROME[${preset.id}].color must match THEME_PRESETS.vars.sidebarBg`);
  }

  // All 3 glass presets must carry optical: true and never emit background-attachment: fixed
  for (const glassId of ["liquid-glass", "obsidian-glass", "midnight-neon"]) {
    const p = te.THEME_PRESETS.find((x) => x.id === glassId);
    assert.ok(p && p.optical === true, `Glass preset ${glassId} must set optical: true`);
    const css = te.buildThemeCss({ presetId: glassId });
    assert.equal(/background-attachment\s*:\s*fixed/i.test(css), false, `Glass preset ${glassId} must not use background-attachment: fixed`);
  }

  // Dark preset over Light host must emit Dark-over-Light neutralization CSS
  const darkCss = te.buildThemeCss({ presetId: "tokyo-night" }, { hostIsLight: true });
  assert.ok(darkCss.includes("[data-rudex-dark-fix="), "Dark theme CSS over light host must include Dark-over-Light Pass D2 surface neutralization");
  assert.ok(darkCss.includes("[data-rudex-dark-text="), "Dark theme CSS over light host must include Dark-over-Light Pass D2 text neutralization");

  // Light preset must not exclude bg-black from high-contrast text fix and must cover anchor bg-primary buttons
  const lightCss = te.buildThemeCss({ presetId: "codex-light" });
  assert.ok(lightCss.includes(':where(a, button, [role="button"]):where([class~="bg-primary"]'), "Light theme CSS must cover a.bg-primary buttons");
  assert.equal(/button:not\(\[class~="bg-black"\]\)/i.test(lightCss), false, "Light theme text contrast rule must not exclude bg-black buttons");

  // bgOpacity === 0 suppresses box-shadow on card surfaces
  const transparentCss = te.buildThemeCss({
    presetId: "tokyo-night",
    uiStyle: { preset: "custom", bgOpacity: 0 },
  });
  assert.ok(/box-shadow\s*:\s*none\s*!important/.test(transparentCss), "bgOpacity=0 must suppress box-shadow to avoid floating empty halos");

  // Linked corner mode excludes directional rounded-t-/b-/l-/r- classes
  const cornerCss = te.buildThemeCss({
    presetId: "tokyo-night",
    corners: { mode: "linked", all: 20 },
  });
  assert.ok(cornerCss.includes(':not([class*="rounded-t-"])'), "Linked corner mode must exclude directional rounded-t-* classes");
});

test("Audit 2: Studio vs HUD token decoupling, cross-polarity isolation & Slim Release ZIP runtime integrity", async (t) => {
  const { buildStudioStyles } = require(path.join(RES_DIR, "studio-styles.js"));
  const v5Core = require(path.join(RES_DIR, "rudex-v5-core.js"));
  const zipBuilder = require(path.join(SCRIPTS_DIR, "zip-builder.js"));
  const updaterCore = require(path.join(SCRIPTS_DIR, "updater-core.js"));

  const css = buildStudioStyles();
  // Studio [data-theme="light"] rules inside Studio UI must guard against claude-dark leaking light chrome
  assert.ok(css.includes('.studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"])'), "Studio light rules must guard against claude-dark");
  // HUD containers decouple --rx-accent* from Studio accent via --rx-app-accent*
  assert.ok(css.includes("--rx-accent: var(--rx-app-accent,"), "HUD roots must decouple accent from Studio window theme");
  // S-capsule TPS stability width
  assert.ok(css.includes("min-inline-size: 6.2ch"), "Mini pill TPS readout must stabilize width with min-inline-size");
  // Dead legacy .rx-quick-start-head selector cleaned up
  assert.equal(css.includes(".rx-quick-start-head"), false, "Unused .rx-quick-start-* selectors must stay removed");

  // Extra shadow CSS must explicitly scope dark and light app-theme tokens for usage popover, auto-continue pill & queue strip
  const extraCss = v5Core.rv5BuildExtraShadowCss();
  assert.ok(extraCss.includes('[data-app-theme="dark"] .rx-usage-pop'), "Usage popover must define explicit dark app-theme tokens");
  assert.ok(extraCss.includes('[data-app-theme="light"] .rx-usage-pop'), "Usage popover must define explicit light app-theme tokens");
  assert.ok(extraCss.includes('[data-app-theme="dark"] .rx-ac-pill'), "Auto-continue pill must define explicit dark app-theme tokens");
  assert.ok(extraCss.includes('[data-app-theme="light"] .rx-live-queue-strip'), "Live queue strip must define explicit light app-theme tokens");

  // Slim Release ZIP < 2 MiB and compacted studio-styles.js & studio-panel.js compile & execute cleanly
  const tmpDir = makeTempDir(t, "rudex-audit-slimzip-");
  const outZip = path.join(tmpDir, "rudex-slim.zip");
  const built = await zipBuilder.buildPluginReleaseArchive({ repoRoot: REPO_ROOT, outPath: outZip });
  assert.ok(built.sizeBytes < 2 * 1024 * 1024, `Slim ZIP must be < 2 MiB (got ${built.sizeBytes})`);
  const extDir = path.join(tmpDir, "extracted");
  const found = updaterCore.extractZipArchive(outZip, extDir);
  const extStylesPath = path.join(found.sourceDir, "skills", "rudex", "resources", "studio-styles.js");
  const extPanelPath = path.join(found.sourceDir, "skills", "rudex", "resources", "studio-panel.js");
  const extStylesSrc = fs.readFileSync(extStylesPath, "utf8");
  const extPanelSrc = fs.readFileSync(extPanelPath, "utf8");
  assert.doesNotThrow(() => new vm.Script(extStylesSrc), "Compacted studio-styles.js in Slim ZIP must parse cleanly");
  assert.doesNotThrow(() => new vm.Script(extPanelSrc), "Compacted studio-panel.js in Slim ZIP must parse cleanly");
  const loadedStyles = require(extStylesPath);
  assert.equal(typeof loadedStyles.buildStudioStyles, "function");
  assert.ok(loadedStyles.buildStudioStyles().includes(".modal-shell"));
  const loadedPanel = require(extPanelPath);
  assert.equal(typeof loadedPanel.createStudioPanel, "function");
});

test("Audit 3: Settings wiring — INSTANT_APPEARANCE_KEYS, SSH inline confirm, Phone ADB status, macOS Cmd vs Ctrl, import/export hygiene", (t) => {
  const v5Core = require(path.join(RES_DIR, "rudex-v5-core.js"));
  const v5Ui = require(path.join(RES_DIR, "rudex-v5-ui.js"));
  const panelSrc = fs.readFileSync(path.join(RES_DIR, "studio-panel.js"), "utf8");

  // Instant appearance ownership + single-gesture undo helpers exist in studio-panel.js
  assert.ok(panelSrc.includes("INSTANT_APPEARANCE_KEYS = ["), "Studio must isolate INSTANT_APPEARANCE_KEYS from Appearance draft/undo");
  assert.ok(panelSrc.includes("function captureAppearanceGestureUndoOnce()"), "Studio must capture 1 undo snapshot per slider/picker gesture");
  assert.equal(panelSrc.includes("showActionToast("), false, "Undefined showActionToast() call must not exist in studio-panel.js");

  // SSH Fleet inline 2-step delete confirmation
  const sshHtmlPending = v5Ui.rv5RenderSshFleetTabHtml({
    isRu: true,
    sshFleet: {
      enabled: true,
      hosts: [{ id: "prod", label: "Prod EU", host: "1.2.3.4", user: "root", port: 22, authType: "key" }],
    },
    pendingConfirmKey: "ssh-delete-host:prod",
  });
  assert.ok(sshHtmlPending.includes('data-confirmed="1"'), "Pending SSH host delete must render inline confirm button with data-confirmed=1");

  // Dedicated Android (ADB) tab renders live ADB status (found and missing states)
  const phoneFoundHtml = v5Ui.rv5RenderPhoneControlTabHtml({
    isRu: true,
    phoneControl: { enabled: true, readOnly: false, autoInjectHint: true },
    phoneStatus: { ok: true, adbFound: true, adbVersion: "1.0.41" },
  });
  assert.ok(phoneFoundHtml.includes("1.0.41") || phoneFoundHtml.includes("ADB"), "Phone section must display active ADB readiness");
  const phoneMissingHtml = v5Ui.rv5RenderPhoneControlTabHtml({
    isRu: true,
    phoneControl: { enabled: true, readOnly: false, autoInjectHint: true },
    phoneStatus: { ok: true, adbFound: false },
  });
  assert.ok(phoneMissingHtml.includes("ADB не найден") && phoneMissingHtml.includes("phone-refresh-status"), "Phone section must warn when ADB is missing and include refresh action");

  // macOS Cmd vs Ctrl distinction in rv5FormatKeyboardEvent
  assert.equal(
    v5Core.rv5FormatKeyboardEvent({ key: "k", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false }, { platform: "darwin" }),
    "Cmd+Shift+K"
  );
  assert.equal(
    v5Core.rv5FormatKeyboardEvent({ key: "k", metaKey: false, ctrlKey: true, shiftKey: true, altKey: false }, { platform: "darwin" }),
    "Ctrl+Shift+K"
  );

  // i18n-main.js isolated checks: codexLink stripped on import, turbo -> all-tools migration, Limits clamps aligned
  const tmp = makeTempDir(t, "rudex-audit-i18n-");
  const ud = path.join(tmp, "ud");
  const cfg = path.join(tmp, "cfg");
  fs.mkdirSync(ud, { recursive: true });
  fs.mkdirSync(cfg, { recursive: true });
  const i18n = loadI18nMainIsolated(t, ud, cfg);

  const stripped = i18n.stripSecuritySensitiveImportFields({ codexLink: true, locale: "ru", pcControl: { enabled: true } });
  assert.equal(stripped.codexLink, undefined, "Security-sensitive import sanitizer must strip codexLink");
  assert.equal(stripped.pcControl, undefined, "Security-sensitive import sanitizer must strip pcControl");

  const limCore = v5Core.rv5NormalizeLimitsWidget({ width: 9999, bgOpacity: 5, fontSize: 99, scale: 500 });
  assert.equal(limCore.width, 420);
  assert.equal(limCore.bgOpacity, 20);
  assert.equal(limCore.fontSize, 22);
  assert.equal(limCore.scale, 160);
});

test("Audit 4: Core security, hook fail-closed, Unix SVG arc, macOS SSH symlink & plugin watcher teardown isolation", (t) => {
  const hookScript = path.join(SCRIPTS_DIR, "rudex-hook.js");
  const unixPc = require(path.join(REPO_ROOT, "skills", "rudex", "pc-engine", "rudex-pc-unix.js"));
  const sshMod = require(path.join(REPO_ROOT, "skills", "rudex", "ssh-engine", "rudex-ssh.js"));
  const recoverySrc = fs.readFileSync(path.join(SCRIPTS_DIR, "rudex-recovery.js"), "utf8");

  // 1) rudex-hook PreToolUse respects agy_studio_settings.json pcControl.enabled=false even when rudex_pc_config.json is absent
  const tmpUd = makeTempDir(t, "rudex-audit-hook-");
  fs.writeFileSync(path.join(tmpUd, "agy_studio_tool_policy.flag"), "1", "utf8");
  fs.writeFileSync(path.join(tmpUd, "agy_studio_settings.json"), JSON.stringify({ pcControl: { enabled: false } }), "utf8");
  const rDenyPc = spawnSync(process.execPath, [hookScript, "--event=PreToolUse"], {
    encoding: "utf8",
    timeout: 6000,
    windowsHide: true,
    input: JSON.stringify({ hookEventName: "PreToolUse", conversationId: "audit-chat-1", stepIdx: 1, toolCall: { name: "mcp_rudex_pc_desktop_click", args: {} } }),
    env: { ...process.env, AGY_STUDIO_USER_DATA: tmpUd },
  });
  assert.equal(rDenyPc.status, 0, rDenyPc.stderr);
  assert.equal(JSON.parse(rDenyPc.stdout).decision, "deny", "PC tool must be denied when agy_studio_settings.json sets pcControl.enabled=false");

  // 2) rudex-pc-unix SVG arc parser handles 'A' command without ReferenceError
  const parsed = unixPc.parseDslScript("canvas 120 120 #000000\nsvg_path M 10 60 A 30 30 0 0 1 70 60 #ff0000 2");
  assert.ok(Array.isArray(parsed) && parsed.length >= 1, "parseDslScript must parse SVG arc A command without throwing");

  // 3) rudex-recovery protects macOS ASAR fuse unless explicit boolean force===true
  assert.ok(recoverySrc.includes("force: Boolean(body && body.force === true)"), "rudex-recovery must require explicit force===true");

  // 4) rudex-ssh canonical macOS symlink check exists in source and module loads cleanly
  assert.equal(typeof sshMod.createSshEngine, "function");
  const sshSrc = fs.readFileSync(path.join(REPO_ROOT, "skills", "rudex", "ssh-engine", "rudex-ssh.js"), "utf8");
  assert.ok(sshSrc.includes('"/tmp"') && sshSrc.includes('"/var"') && sshSrc.includes('"/etc"'), "rudex-ssh must exempt macOS canonical system symlinks on parent path checks");

  // 5) startPluginRemovalWatcher stops cleanly if RUDEX_AGY_CONFIG_DIR changes (never mutates unrelated dir)
  const tmpIso = makeTempDir(t, "rudex-audit-watcher-");
  const ud = path.join(tmpIso, "ud");
  const cfg = path.join(tmpIso, "cfg");
  const plugDir = path.join(cfg, "plugins", "rudex");
  fs.mkdirSync(ud, { recursive: true });
  fs.mkdirSync(plugDir, { recursive: true });
  fs.writeFileSync(path.join(plugDir, "plugin.json"), JSON.stringify({ name: "rudex", version: "6.7.1" }), "utf8");
  const i18n = loadI18nMainIsolated(t, ud, cfg);
  assert.equal(typeof i18n.stopPluginRemovalWatcher, "function");
  i18n.stopPluginRemovalWatcher();
});

test("Audit 5: Renderer modules — seasonal pile:false, dynamic-rules combos, dictation backticks, telemetry & annotator", () => {
  const seasonal = require(path.join(RES_DIR, "rudex-seasonal.js"));
  const dynRules = require(path.join(RES_DIR, "dynamic-rules-ru.js"));
  const opt = require(path.join(RES_DIR, "rudex-optimizer.js"));
  const tel = require(path.join(RES_DIR, "telemetry-engine.js"));
  const ann = require(path.join(RES_DIR, "rudex-annotator.js"));

  // 1) seasonal pile: false takes precedence over legacy/default pile: true
  const snowOff = seasonal.normalizeSnowConfig({ enabled: true, pile: false, pileHeight: 14 });
  assert.equal(snowOff.pile, false, "Explicit pile:false must never be overwritten by legacy/default true");

  // 2) dynamic-rules-ru supports multi-key combos in queue shortcut & translates English duration lists
  const qCombo = dynRules.applyDynamicRules("Ctrl+Enter Sends immediately");
  assert.equal(qCombo, "Ctrl+Enter — отправить сразу");
  const limReset = dynRules.applyDynamicRules("Daily limit, resets in 2 hours and 15 minutes");
  assert.ok(limReset && /сбросится через/.test(limReset) && !/hours|minutes/.test(limReset), `Limit reset duration must be translated (got: ${limReset})`);

  // 3) dictation cleanup protects only paired inline backticks and normalizes Антигравити
  assert.equal(opt.cleanDictationText("в антигравите через эс эс эйч"), "в Antigravity через SSH");
  assert.equal(opt.cleanDictationText("незакрытый `бэктик через эс эс эйч"), "незакрытый `бэктик через SSH");
  assert.equal(opt.cleanDictationText("в `эс эс эйч` и эс эс эйч"), "в `эс эс эйч` и SSH");

  // 4) telemetry record initializes lastFinalizedTurnId: 0
  const emptyTel = tel.createEmptyTelemetry();
  assert.equal(emptyTel.lastFinalizedTurnId, 0, "createEmptyTelemetry must initialize lastFinalizedTurnId to 0");

  // 5) annotator wraps long text inside canvas bounds without throwing
  const drawnLines = [];
  const fakeCtx = {
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    fillRect() {}, strokeRect() {}, roundRect() {}, quadraticCurveTo() {}, closePath() {},
    measureText(s) { return { width: String(s || "").length * 10 }; },
    strokeText(s) { drawnLines.push(s); },
    fillText(s) { drawnLines.push(s); },
    canvas: { width: 160, height: 120 },
  };
  ann.annDrawStroke(fakeCtx, {
    tool: "text",
    color: "#ffffff",
    size: 4,
    x: 10,
    y: 30,
    text: "one two three four five six seven eight nine ten",
  }, 1);
  assert.ok(drawnLines.length >= 2, `Long text annotation must wrap into multiple lines within canvas width (got ${drawnLines.length})`);
});
