"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const core = require("../skills/rudex/scripts/updater-core");
const { THEME_PRESETS, teRelativeLuminance } = require("../skills/rudex/resources/theme-engine");
const root = path.resolve(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, "skills/rudex", f), "utf8");
const remote = {
  source: "release", version: "9.0.0", sha256: "a".repeat(64),
  archiveUrl: "https://github.com/" + core.REPO_OWNER + "/" + core.REPO_NAME + "/releases/download/v9.0.0/rudex-v9.0.0.zip",
};
const enabled = { autoInstallUpdates: true };
const installed = { version: "8.9.9" };
test("Idle installation needs explicit consent, known inactivity and a newer verified stable release", () => {
  const ok = (settings, release, seconds, count, age) => core.isIdleRelease(settings, installed, release, seconds, {count,since: 100000-age}, 100000);
  assert.equal(ok(enabled,remote,300,0,90000), true);
  for (const settings of [{}, { autoInstallUpdates: "true" }, {...enabled,autoCheckUpdates:false}]) {
    assert.equal(ok(settings,remote,300,0,90000), false);
  }
  for (const changes of [{version:"8.9.9"}, {version:"9.0.0-beta"}, {sha256:""}, {source:"branch"},
      {archiveUrl:remote.archiveUrl.replace("github.com","example.org")}, {archiveUrl:remote.archiveUrl+"?ref=test"}]) {
    assert.equal(ok(enabled,{...remote,...changes},300,0,90000), false);
  }
  for (const args of [[299,0,90000],[300,1,100000],[300,0,89999],[300,null,100000],[NaN,0,90000]]) {
    assert.equal(ok(enabled,remote,...args),false);
  }
  assert.equal(core.isIdleRelease(enabled, installed, remote, 600, undefined),false);
});

// Run the actual main-process coordinator with a virtual clock and two isolated
// hub windows. The only installer is a stub. No network or relaunch.
function coordinator() {
  const src = read("scripts/i18n-main.js");
  const block = src.slice(src.indexOf("let idleUpdateTimer ="),src.indexOf("function runUpdateCheck("));
  const status = { available:true, status:"available", remote, updateKey:"key" };
  const ctx = {
    path, settings: {...enabled}, cache:{}, count:0, idle:600, tomb:false, active:true,
    updateStatusState:status, updateInstallInflight:null, updateCheckInflight:null, pluginRemovedLive:false,
    __RUDEX_AGENT_ACTIVITY__:{count:0,since:Date.now()-120000},
    isRudexPluginInstalled:()=>!ctx.pluginRemovedLive && !ctx.__RUDEX_DISABLED__,
    getInstalledRudexMeta:()=>installed, getPluginsBaseDir:()=>"/sandbox",
    resolvePostUpdateTombstones:()=>({udTomb:"flag"}), fs:{existsSync:f=>f==="flag"?ctx.tomb:ctx.active},
    listLiveWindowTelemetry:()=>[], loadUpdateCache:()=>ctx.cache, saveUpdateCache:()=>{},
    loadStudioSettings:()=>ctx.settings, require:id=>id==="electron"?{powerMonitor:{getSystemIdleTime:()=>ctx.idle}}:require(id),
    getHubZoomTargets:()=>ctx.targets, isTrustedBroadcastWebContents:w=>w.trusted,
    isAllowUnverifiedBranchConfigured:()=>true, broadcastUpdateStatus:()=>{}, getPublicUpdateState:()=>status,
    sanitizePendingWhatsNew:x=>x, process:{resourcesPath:"/sandbox"},
    loadUpdaterCore:()=>({...core,installUpdateFromZip:async opts=>{
      assert.equal(opts.allowUnverifiedBranch,false);
      assert.equal(opts.onExitActivate,true);
      opts.onProgress("verifying");
      ctx.during?.();
      if (!(await opts.beforeInstall())) throw Error("RUDEX_UPDATE_DEFERRED");
      ctx.count++;
      return {status:"ACTIVATED"};
    }}),
    clearTimeout, setTimeout:(fn,delay)=>{
      if (delay===30000) {ctx.fire=fn;return {};}
      assert.equal(delay,2500);
      return setTimeout(fn,15);
    }
  };
  ctx.targets=[0,1].map(()=>({trusted:true,idle:true,send(channel,id){
    assert.equal(channel,"agy-studio:probe-idle");
    if (this.skip) return;
    ctx.reply(this,{id, idle:this.idle});
  }}));
  vm.runInNewContext(block+"\nthis.schedule=scheduleIdleUpdate;this.reply=(w,r)=>idleUpdateProbe?.report(w,r);",ctx);
  ctx.schedule(remote);
  return ctx;
}
test("Idle coordinator defers on missing answers, drafts, new jobs, snooze, disable or removal", async () => {
  for (const mutate of [
    c=>c.targets[1].idle=false, c=>c.targets[1].skip=true, c=>c.targets[1].trusted=false,
    c=>c.targets=[], c=>c.cache={dismissedKey:"key",dismissedUntil:Date.now()+10000},
    c=>c.active=false, c=>c.tomb=true, c=>c.pluginRemovedLive=true, c=>c.__RUDEX_DISABLED__=true,
    c=>c.__RUDEX_AGENT_ACTIVITY__={count:1,since:0}, c=>c.settings={}, c=>c.idle=2,
  ]) {
    for (const phase of ["before","during"]) {
      const c=coordinator();
      if (phase==="before") mutate(c);
      else c.during=()=>mutate(c);
      await c.fire();
      assert.equal(c.count,0,phase+String(mutate));
      assert.equal(c.updateStatusState.status,"available",phase+String(mutate));
    }
  }
  const c=coordinator();
  await c.fire();
  assert.equal(c.count,1);
  assert.equal(c.updateStatusState.status,"pending-restart");
  assert.equal(c.updateStatusState.available,false);
});

test("An in-place update preserves the disabled main skill and re-enabling it is reversible", t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rudex-toggle-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const pluginsBase=path.join(dir,"plugins"), userDataDir=path.join(dir,"profile");
  const file=path.join(pluginsBase,"rudex","skills","rudex","SKILL.md");
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.mkdirSync(userDataDir);
  fs.writeFileSync(file+".disabled","old instructions");
  const sync=()=>require("../skills/rudex/scripts/install").syncPluginToGlobalConfig(root,{pluginsBase,userDataDir,skipProcessCleanup:true,uiOnly:true});
  sync();
  assert.equal(fs.existsSync(file),false);
  assert.equal(fs.readFileSync(file+".disabled","utf8"),read("SKILL.md"));
  fs.renameSync(file+".disabled",file);
  sync();
  assert.equal(fs.existsSync(file),true);
  assert.equal(fs.existsSync(file+".disabled"),false);
});

test("Palette pairs are reciprocal and primary and secondary text stay legible on all three surfaces",()=>{
  const all=new Map(THEME_PRESETS.map(p=>[p.id,p]));
  assert.equal(all.get("antigravity-light").vars.canvasBg,"#ffffff");
  assert.equal(all.size,26);
  for(const p of all.values()){
    if(p.pairId){
      assert.equal(all.get(p.pairId).pairId,p.id);
      assert.notEqual(all.get(p.pairId).mode,p.mode);
    }
    const v=p.vars;
    for(const bg of [v.canvasBg,v.cardBg,v.sidebarBg])for(const fg of [v.fgColor,v.mutedColor]){
      const a=teRelativeLuminance(bg),b=teRelativeLuminance(fg);
      assert.ok((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)>=4.5,[p.id,bg,fg].join(" "));
    }
  }
  assert.match(read("resources/studio-styles.js"),/\.modal-sticky-subtabs \.subtab-btn\.is-active\s*\{[^}]*transition:\s*none/);
});

test("Uninstall cleanly removes Rudex plugin, disabled skills, rudex_codex MCP, runtime flags and restores stock app.asar", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-uninstall-e2e-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const homeDir = path.join(dir, "home");
  const resDir = path.join(dir, "resources");
  const userDataDir = path.join(dir, "userData");
  const cfgDir = path.join(homeDir, ".gemini", "config");
  const pluginsBase = path.join(cfgDir, "plugins");
  const rudexPlugin = path.join(pluginsBase, "rudex");
  const agyMcpDir = path.join(homeDir, ".gemini", "antigravity");

  fs.mkdirSync(path.join(resDir, "app"), { recursive: true });
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(path.join(rudexPlugin, "skills", "rudex"), { recursive: true });
  fs.mkdirSync(path.join(agyMcpDir, "mcp", "rudex_codex"), { recursive: true });
  fs.mkdirSync(path.join(agyMcpDir, "plugin_data", "rudex"), { recursive: true });

  // Fake stock backup ASAR + patched resources/app
  const stockContent = Buffer.from("STOCK_ASAR_PAYLOAD_FOR_UNINSTALL_TEST");
  fs.writeFileSync(path.join(resDir, "app.asar.orig-2.43.1"), stockContent);
  fs.writeFileSync(path.join(resDir, "app", "rudex-patch-meta.json"), JSON.stringify({
    version: "6.8.0",
    backupAsarName: "app.asar.orig-2.43.1",
    backupAsarSize: stockContent.length,
  }));
  fs.writeFileSync(path.join(rudexPlugin, "plugin.json"), JSON.stringify({ name: "rudex", version: "6.8.0" }));
  fs.writeFileSync(path.join(rudexPlugin, "skills", "rudex", "SKILL.md.disabled"), "# disabled");
  fs.writeFileSync(path.join(rudexPlugin, "hooks.json"), "{}");
  fs.writeFileSync(path.join(userDataDir, "studio_wait_stop_anchors.json"), "{}");
  fs.writeFileSync(path.join(agyMcpDir, "mcp_config.json"), JSON.stringify({
    mcpServers: {
      rudex_codex: { command: "node", args: ["custom-wrapper.js"] },
      keep_me: { command: "node", args: ["other.js"] },
    },
  }));

  const { runUninstall } = require("../skills/rudex/scripts/uninstall");
  const res = runUninstall({
    homeDir,
    resourcesDir: resDir,
    userDataDir,
    tmpDir: path.join(dir, "tmp"),
    skipProcessKill: true,
    skipPathLookup: true,
  });
  assert.equal(res.ok, true);
  assert.equal(res.restored, true);
  assert.deepEqual(fs.readFileSync(path.join(resDir, "app.asar")), stockContent);
  assert.equal(fs.existsSync(path.join(resDir, "app")), false);
  assert.equal(fs.existsSync(path.join(resDir, "app.asar.orig-2.43.1")), false);
  assert.equal(fs.existsSync(rudexPlugin), false);
  assert.equal(fs.existsSync(path.join(agyMcpDir, "mcp", "rudex_codex")), false);
  assert.equal(fs.existsSync(path.join(agyMcpDir, "plugin_data", "rudex")), false);
  assert.equal(fs.existsSync(path.join(userDataDir, "studio_wait_stop_anchors.json")), false);
  assert.equal(fs.existsSync(path.join(userDataDir, "rudex_uninstalled.flag")), true);
  const cleanedMcp = JSON.parse(fs.readFileSync(path.join(agyMcpDir, "mcp_config.json"), "utf8"));
  assert.equal("rudex_codex" in cleanedMcp.mcpServers, false);
  assert.equal("keep_me" in cleanedMcp.mcpServers, true);
});

test("Agent hub separates section tabs from Modules row, splits PC and Android (ADB), and collapses module capabilities behind disclosures", () => {
  const v5Core = require("../skills/rudex/resources/rudex-v5-core");
  const v5Ui = require("../skills/rudex/resources/rudex-v5-ui");
  const spSrc = read("resources/studio-panel.js");
  const cssSrc = read("resources/studio-styles.js");

  // Two-tier Agent nav: primary sections separate from Modules row; PC and Android (ADB) are distinct tabs
  assert.match(spSrc, /class="modal-sticky-subtabs is-agent-nav"[\s\S]*class="subtab-row is-primary"[\s\S]*class="subtab-row is-modules"/);
  assert.match(spSrc, /id: "pc-control", label: isRu \? "ПК" : "PC"/);
  assert.match(spSrc, /id: "phone-control", label: "Android \(ADB\)"/);
  assert.match(spSrc, /key === "phone" \? "phone-control" : "pc-control"/);
  assert.match(cssSrc, /\.modal-sticky-subtabs\.is-agent-nav \.subtab-row\.is-modules/);
  assert.match(cssSrc, /\.rx-cap-details > summary/);

  const prev = {
    rv5EscapeHtml: global.rv5EscapeHtml,
    rv5NormalizePcControl: global.rv5NormalizePcControl,
    rv5NormalizePhoneControl: global.rv5NormalizePhoneControl,
    rv5NormalizeSshFleet: global.rv5NormalizeSshFleet,
    rv5NormalizeVideoEdit: global.rv5NormalizeVideoEdit,
    rv5UiIcon: global.rv5UiIcon,
  };
  Object.assign(global, v5Core);
  try {
    const pcHtml = v5Ui.rv5RenderPcControlTabHtml({ isRu: true, platform: "win32", pcControl: { enabled: false } });
    assert.equal(pcHtml.includes('data-action="phone-toggle-field"'), false, "PC tab must not embed Android ADB toggle");
    assert.match(pcHtml, /<details class="rx-details rx-cap-details" data-disc="pcCapabilities">/);
    assert.match(pcHtml, /Возможности управления ПК/);

    const phoneHtml = v5Ui.rv5RenderPhoneControlTabHtml({ isRu: true, phoneControl: { enabled: true }, phoneStatus: { ok: true } });
    assert.match(phoneHtml, /data-action="phone-toggle-field"/);
    assert.match(phoneHtml, /<details class="rx-details rx-cap-details" data-disc="phoneCapabilities">/);
    assert.match(phoneHtml, /Возможности управления Android \(ADB\)/);

    const sshHtml = v5Ui.rv5RenderSshFleetTabHtml({ isRu: true, sshFleet: { enabled: true, hosts: [] }, sshUi: {} });
    assert.match(sshHtml, /<details class="rx-details rx-cap-details" data-disc="sshCapabilities">/);
    assert.match(sshHtml, /Возможности серверов \(VPS\)/);

    const codexHtml = v5Ui.rv5RenderCodexLinkTabHtml({ isRu: true, codexLink: true, codexStatus: { registered: true, cli: true } });
    assert.match(codexHtml, /<details class="rx-details rx-cap-details" data-disc="codexCapabilities">/);
    assert.match(codexHtml, /Возможности связи с Codex/);

    const videoHtml = v5Ui.rv5RenderVideoEditTabHtml({ isRu: true, videoEdit: { enabled: false } });
    assert.match(videoHtml, /<details class="rx-details rx-cap-details" data-disc="videoEditCapabilities">/);
    assert.match(videoHtml, /Возможности монтажа и анимации/);

    const pcOpened = v5Ui.rv5RenderPcControlTabHtml({ isRu: true, platform: "win32", pcControl: { enabled: false }, openDisclosures: { pcCapabilities: true } });
    assert.match(pcOpened, /<details class="rx-details rx-cap-details" data-disc="pcCapabilities" open>/);
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete global[k];
      else global[k] = v;
    }
  }
});

test("Phase 2 regressions: studioUi contract clamps, diagnostic secret redaction, relaunch env cleanup & dynamic-rules fixes", () => {
  const Module = require("module");
  const origLoad = Module._load;
  const fakeUd = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-p2-reg-"));
  let im;
  try {
    Module._load = function (req) {
      if (req === "electron") {
        return {
          app: { getPath: () => fakeUd, getLocale: () => "ru-RU", getSystemLocale: () => "ru-RU", isPackaged: false, whenReady: () => Promise.resolve() },
          ipcMain: { handle: () => {}, on: () => {} },
          BrowserWindow: { getAllWindows: () => [] },
          clipboard: { readImage: () => null },
          webContents: { fromId: () => null },
          dialog: {},
          shell: {},
          nativeImage: {},
          Notification: function () {},
        };
      }
      return origLoad.apply(this, arguments);
    };
    const imPath = path.join(root, "skills/rudex/scripts/i18n-main.js");
    delete require.cache[require.resolve(imPath)];
    im = require(imPath);
  } finally {
    Module._load = origLoad;
    fs.rmSync(fakeUd, { recursive: true, force: true });
  }

  // 1) studioUi: 8 window themes (incl. antigravity-light) & field clamps
  const expectedThemes = [
    "obsidian", "frosted", "antigravity-light", "claude-dark",
    "claude-light", "minimal-mono", "aurora", "neon-cyber",
  ];
  for (const wt of expectedThemes) {
    assert.equal(im.sanitizeStudioUi({ windowTheme: wt }).windowTheme, wt);
  }
  assert.equal(im.sanitizeStudioUi({ windowTheme: "unknown-theme" }).windowTheme, "obsidian");
  const clampedLow = im.sanitizeStudioUi({
    studioOpacity: 10,
    studioBackdropDim: -5,
    studioRadius: -3,
    studioBlur: -4,
    studioDensity: "bogus",
    studioSidebarWidth: 100,
    studioAccentMode: "bogus",
    studioAccentColor: "not-a-hex",
    studioFontMode: "bogus",
    studioHeaderStyle: "bogus",
    studioMotion: "bogus",
  });
  assert.equal(clampedLow.studioOpacity, 55);
  assert.equal(clampedLow.studioBackdropDim, 0);
  assert.equal(clampedLow.studioRadius, 0);
  assert.equal(clampedLow.studioBlur, 0);
  assert.equal(clampedLow.studioDensity, "comfortable");
  assert.equal(clampedLow.studioSidebarWidth, 180);
  assert.equal(clampedLow.studioAccentMode, "theme");
  assert.equal(clampedLow.studioAccentColor, "");
  assert.equal(clampedLow.studioFontMode, "theme");
  assert.equal(clampedLow.studioHeaderStyle, "solid");
  assert.equal(clampedLow.studioMotion, "full");

  const clampedHigh = im.sanitizeStudioUi({
    studioOpacity: 150,
    studioBackdropDim: 99,
    studioRadius: 99,
    studioBlur: 99,
    studioDensity: "compact",
    studioSidebarWidth: 999,
    studioAccentMode: "custom",
    studioAccentColor: "#11aaee",
    studioFontMode: "mono",
    studioHeaderStyle: "translucent",
    studioMotion: "reduced",
  });
  assert.equal(clampedHigh.studioOpacity, 100);
  assert.equal(clampedHigh.studioBackdropDim, 70);
  assert.equal(clampedHigh.studioRadius, 28);
  assert.equal(clampedHigh.studioBlur, 32);
  assert.equal(clampedHigh.studioDensity, "compact");
  assert.equal(clampedHigh.studioSidebarWidth, 260);
  assert.equal(clampedHigh.studioAccentMode, "custom");
  assert.equal(clampedHigh.studioAccentColor, "#11aaee");
  assert.equal(clampedHigh.studioFontMode, "mono");
  assert.equal(clampedHigh.studioHeaderStyle, "translucent");
  assert.equal(clampedHigh.studioMotion, "reduced");

  // 2) Diagnostic secret redaction (JSON-stringified secrets + forbidden keys sshHost/remoteAddr/proxy)
  const rawLeak = JSON.stringify({ password: "supersecret123", apiKey: "custom-key-xyz", sshHost: "prod.example.com" });
  const redactedStr = im.redactDiagnosticString(rawLeak);
  assert.equal(redactedStr.includes("supersecret123"), false, `Leaked password: ${redactedStr}`);
  assert.equal(redactedStr.includes("custom-key-xyz"), false, `Leaked apiKey: ${redactedStr}`);
  const snap = im.buildDiagnosticSnapshot({
    settings: { sshHost: "prod.example.com", remoteAddr: "10.0.0.9:22", proxy: "http://proxy.internal:8080", locale: "ru" },
    includeLogs: false,
  });
  const snapJson = JSON.stringify(snap);
  assert.equal(snapJson.includes("prod.example.com"), false, `Leaked sshHost: ${snapJson}`);
  assert.equal(snapJson.includes("10.0.0.9:22"), false, `Leaked remoteAddr: ${snapJson}`);
  assert.equal(snapJson.includes("proxy.internal"), false, `Leaked proxy: ${snapJson}`);

  // 3) Relaunch wrappers unset ELECTRON_RUN_AS_NODE & ELECTRON_NO_ASAR
  const tmpWrap = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-wrap-"));
  try {
    const { writeApplyRestartCmd } = require("../skills/rudex/scripts/install");
    const cmdOut = path.join(tmpWrap, "restart.cmd");
    if (process.platform === "win32") {
      writeApplyRestartCmd({ exePath: "C:\\Antigravity\\Antigravity.exe", resourcesDir: "C:\\Antigravity\\resources" }, { outPath: cmdOut, removeAsar: false });
      const cmdTxt = fs.readFileSync(cmdOut, "utf8");
      assert.match(cmdTxt, /set "ELECTRON_RUN_AS_NODE="/i);
      assert.match(cmdTxt, /set "ELECTRON_NO_ASAR="/i);
    }
    const instSrc = read("scripts/install.js");
    assert.match(instSrc, /env -u ELECTRON_RUN_AS_NODE -u ELECTRON_NO_ASAR/);
    const updSrc = read("scripts/updater-core.js");
    assert.match(updSrc, /set "ELECTRON_RUN_AS_NODE="/i);
    assert.match(updSrc, /set "ELECTRON_NO_ASAR="/i);
    assert.match(updSrc, /procEnv\.Remove\('ELECTRON_RUN_AS_NODE'\)/);
    assert.match(updSrc, /procEnv2\.Remove\('ELECTRON_NO_ASAR'\)/);
    if (process.platform === "win32") {
      const wshOut = path.join(tmpWrap, "updater-restart.js");
      const wshRes = core.writeUpdaterRestartWsh("C:\\Antigravity\\Antigravity.exe", {
        outPath: wshOut,
        resourcesDir: "C:\\Antigravity\\resources",
        removeAsar: false,
      });
      assert.ok(wshRes && fs.existsSync(wshRes));
      const wshTxt = fs.readFileSync(wshRes, "utf8");
      assert.match(wshTxt, /procEnv\.Remove\('ELECTRON_RUN_AS_NODE'\)/);
      assert.match(wshTxt, /procEnv2\.Remove\('ELECTRON_NO_ASAR'\)/);
    }
  } finally {
    fs.rmSync(tmpWrap, { recursive: true, force: true });
  }

  // 4) dynamic-rules-ru.js Phase 2 fixes (count remains 496)
  const dyn = require("../skills/rudex/resources/dynamic-rules-ru");
  assert.equal(dyn.DYNAMIC_RULES.length, 496);
  assert.equal(dyn.applyDynamicRules("5h limit remaining, resets in 3h 20m"), "Остаток лимита (5 ч), сбросится через 3 ч 20 мин");
  assert.equal(dyn.applyDynamicRules("1d 2h 3m"), "1 д 2 ч 3 мин");
  assert.equal(dyn.applyDynamicRules("1m 5s left"), "Осталось 1 мин 5 с");
  assert.equal(
    dyn.applyDynamicRules("You have 1 conversations in progress. Updating will interrupt them, and they will automatically resume once the update completes."),
    "У вас сейчас 1 активный чат. Обновление временно прервёт его, и он автоматически возобновится после завершения."
  );
});
