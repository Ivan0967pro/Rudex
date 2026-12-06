#!/usr/bin/env node
"use strict";

// Disable Electron's virtual ASAR fs wrapper when run via ELECTRON_RUN_AS_NODE=1
process.noAsar = true;

const fs = require("fs");
const path = require("path");
const os = require("os");
const { detectAntigravity, getUserDataDir } = require("./install.js");

function safeRemove(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) return false;
  try {
    fs.rmSync(targetPath, { recursive: true, force: true });
    return true;
  } catch (err) {
    console.warn(`Warning: failed to remove ${targetPath}:`, err && err.message ? err.message : err);
    return false;
  }
}

function restoreAsarAtomic(backupPath, asarPath) {
  const tmpPath = `${asarPath}.rudex-restore-${process.pid}-${Date.now()}.tmp`;
  try {
    fs.copyFileSync(backupPath, tmpPath);
    try {
      fs.renameSync(tmpPath, asarPath);
    } catch {
      fs.copyFileSync(tmpPath, asarPath);
      try { fs.unlinkSync(tmpPath); } catch {}
    }
    return true;
  } catch (err) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    console.warn(`Warning: failed to restore stock app.asar:`, err && err.message ? err.message : err);
    return false;
  }
}

function runUninstall(options = {}) {
  const effEnv = options.env || process.env;
  const effPlatform = options.platform || process.platform;
  const effHome = options.homeDir || os.homedir();
  const effTmp = options.tmpDir || os.tmpdir();
  const info = options.resourcesDir
    ? (() => {
        const rDir = path.resolve(options.resourcesDir);
        const backups = [];
        try {
          if (fs.existsSync(rDir)) {
            for (const name of fs.readdirSync(rDir)) {
              const m = /^app\.asar\.orig-(.+)$/.exec(name);
              if (m) backups.push({ name, version: m[1], path: path.join(rDir, name) });
            }
          }
        } catch {}
        return {
          found: fs.existsSync(rDir),
          resourcesDir: rDir,
          asarPath: path.join(rDir, "app.asar"),
          appDir: path.join(rDir, "app"),
          backups,
        };
      })()
    : detectAntigravity({ env: effEnv, platform: effPlatform, skipPathLookup: Boolean(options.skipPathLookup) });
  const userDataDir = options.userDataDir || getUserDataDir(effEnv, effPlatform);
  const geminiConfigDir = path.join(effHome, ".gemini", "config");
  const pluginsBase = path.join(geminiConfigDir, "plugins");

  let restored = false;
  if (info.found) {
    // Ensure stock app.asar exists and is non-empty (restore from newest semver backup if missing or truncated)
    const hasValidAsar =
      fs.existsSync(info.asarPath) &&
      (() => {
        try {
          return fs.statSync(info.asarPath).size > 0;
        } catch {
          return false;
        }
      })();
    if (!hasValidAsar && info.backups.length > 0) {
      restored = restoreAsarAtomic(info.backups[0].path, info.asarPath);
    }

    // Remove patched appDir and backups only when stock app.asar is verified on disk
    if (fs.existsSync(info.asarPath) && fs.statSync(info.asarPath).size > 0) {
      if (fs.existsSync(info.appDir)) {
        if (safeRemove(info.appDir)) console.log(`Removed patched app dir: ${info.appDir}`);
      }
      if (fs.existsSync(info.resourcesDir)) {
        for (const name of fs.readdirSync(info.resourcesDir)) {
          if (/^(?:app\.(rudex|ru)-(outdated|prev|removed)-|\.rudex-staging-)/.test(name)) {
            if (safeRemove(path.join(info.resourcesDir, name))) console.log(`Removed stale dir: ${name}`);
          }
        }
        for (const b of info.backups) {
          if (safeRemove(b.path)) console.log(`Removed backup: ${b.name}`);
        }
      }
    } else if (fs.existsSync(info.appDir)) {
      console.warn("Skipped removing resources/app because stock app.asar could not be verified.");
    }
    if (restored) console.log(`Restored stock app.asar: ${info.asarPath}`);
  } else {
    console.warn("Antigravity installation directory not detected; cleaning flags & rules only.");
  }

  if (options.resourcesOnly) {
    console.log("STATUS=RESOURCES_RESTORED");
    return;
  }

  // Disarm any pending passive on-exit activator or post-update watcher so stock app.asar cannot be unlinked on close
  for (const actName of [
    "rudex-on-exit-activate.lock",
    "rudex-on-exit-activate.js",
    "rudex-on-exit-activate.cmd",
    "rudex-on-exit-activate.sh",
    "rudex-post-app-update.lock",
    "rudex-post-app-update.js",
    "rudex-post-app-update.cmd",
    "rudex-post-app-update.sh",
  ]) {
    safeRemove(path.join(effTmp, actName));
  }

  // Stop any running local Sherpa-ONNX dictation server & Rudex PC Engine silently before cleanup (NEVER Antigravity.exe)
  if (!options.skipProcessKill) {
    try {
      const { spawnSync } = require("child_process");
      if (effPlatform === "win32") {
        const pcBin = path.join(pluginsBase, "rudex", "skills", "rudex", "pc-engine", "bin", "rudex-pc.exe");
        if (fs.existsSync(pcBin)) {
          try { spawnSync(pcBin, ["--stop-daemon"], { stdio: "ignore", windowsHide: true, timeout: 1500 }); } catch (_sd) {}
        }
        spawnSync("taskkill", ["/F", "/IM", "sherpa-onnx-online-websocket-server.exe"], { stdio: "ignore", windowsHide: true, timeout: 4000 });
        spawnSync("taskkill", ["/F", "/IM", "rudex-pc.exe"], { stdio: "ignore", windowsHide: true, timeout: 4000 });
      } else {
        spawnSync("pkill", ["-f", "[s]herpa-onnx-online-websocket-server"], { stdio: "ignore", timeout: 4000 });
        spawnSync("pkill", ["-f", "rudex-pc-unix\\.js"], { stdio: "ignore", timeout: 4000 });
      }
    } catch (_e) {}
  }

  // Clean transient persona, agent-profile, tool-policy, PC control, pending live-edit flags, auto-repatch & offline quota alerts
  const runtimeFlags = [
    path.join(userDataDir, "agy_studio_persona_active.flag"),
    path.join(userDataDir, "agy_studio_thinking_ru.flag"),
    path.join(userDataDir, "agy_studio_agent_profile.flag"),
    path.join(userDataDir, "agy_studio_tool_policy.flag"),
    path.join(userDataDir, "agy_studio_smart_check.flag"),
    path.join(userDataDir, "agy_studio_creative_paint.flag"),
    path.join(userDataDir, "agy_studio_perf_agent.flag"),
    path.join(userDataDir, "rudex_pc_config.json"),
    path.join(userDataDir, "rudex_os_summon.json"),
    path.join(userDataDir, "rudex_os_summon_agent.json"),
    path.join(userDataDir, "rudex_auto_repatch.json"),
    path.join(userDataDir, "studio_os_anchors.json"),
    path.join(userDataDir, "studio_persona_anchors.json"),
    path.join(userDataDir, "studio_agent_anchors.json"),
    path.join(userDataDir, "studio_smart_check_anchors.json"),
    path.join(userDataDir, "studio_creative_paint_anchors.json"),
    path.join(userDataDir, "studio_thinking_anchors.json"),
    path.join(userDataDir, "studio_live_edits", "pending.flag"),
    path.join(userDataDir, "rudex-quota-notify.js"),
    path.join(userDataDir, "rudex-quota-notify-payload.json"),
    path.join(userDataDir, "rudex-quota-notify.sh"),
  ];
  for (const f of runtimeFlags) {
    if (safeRemove(f)) console.log(`Removed runtime flag: ${f}`);
  }
  // Clean Rudex's enable-audio-transcription override from Antigravity's app_storage.json while keeping all other overrides
  try {
    const appStoragePath = path.join(userDataDir, "app_storage.json");
    if (fs.existsSync(appStoragePath)) {
      const storageObj = JSON.parse(fs.readFileSync(appStoragePath, "utf8"));
      const key = "jetski.developer.customFlagOverrides";
      if (storageObj && typeof storageObj === "object" && !Array.isArray(storageObj) && typeof storageObj[key] === "string") {
        const parsedFlags = JSON.parse(storageObj[key]);
        if (parsedFlags && typeof parsedFlags === "object" && !Array.isArray(parsedFlags)) {
          let dirty = false;
          for (const k of ["enable-audio-transcription", "__rudexVoiceStt", "streamingAudioFeature"]) {
            if (Object.prototype.hasOwnProperty.call(parsedFlags, k)) {
              delete parsedFlags[k];
              dirty = true;
            }
          }
          if (dirty) {
            storageObj[key] = Object.keys(parsedFlags).length > 0 ? JSON.stringify(parsedFlags) : "{}";
            const tmpPath = `${appStoragePath}.rudex-tmp-${process.pid}-${Date.now()}`;
            fs.writeFileSync(tmpPath, JSON.stringify(storageObj), "utf8");
            fs.renameSync(tmpPath, appStoragePath);
            console.log(`Cleaned voice flag override in ${appStoragePath}`);
          }
        }
      }
    }
  } catch (_e) {}
  // Remove offline quota-reset scheduled task/unit silently across Windows, macOS, Linux
  if (!options.skipProcessKill) {
    if (effPlatform === "win32") {
      try {
        const uc = require("./updater-core.js");
        const wscript = uc && typeof uc.resolveWscriptExe === "function" ? uc.resolveWscriptExe() : "";
        if (wscript) {
          const delScript = path.join(effTmp, `rudex-del-task-${process.pid}-${Date.now()}.js`);
          const js = [
            "var fso = new ActiveXObject('Scripting.FileSystemObject');",
            "try { var s = new ActiveXObject('Schedule.Service'); s.Connect(); s.GetFolder('\\\\').DeleteTask('RudexQuotaResetNotify', 0); } catch (e) {}",
            "try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {}",
            "",
          ].join("\r\n");
          fs.writeFileSync(delScript, js, "ascii");
          uc.spawnSilentWindowsWsh(delScript);
        }
      } catch (_e) {}
    } else if (effPlatform === "darwin") {
      try {
        const { spawnSync } = require("child_process");
        const plistPath = path.join(effHome, "Library", "LaunchAgents", "com.rudex.quota-notify.plist");
        if (fs.existsSync(plistPath)) {
          try { spawnSync("launchctl", ["unload", plistPath], { stdio: "ignore" }); } catch (_e) {}
          safeRemove(plistPath);
        }
      } catch (_e) {}
    } else {
      try {
        const { spawnSync } = require("child_process");
        spawnSync("systemctl", ["--user", "stop", "rudex-quota-notify.timer", "rudex-quota-notify.service"], { stdio: "ignore" });
      } catch (_e) {}
    }
  }

  // Clean active persona rule files, hooks.json (prevents SessionStart auto-repatch after uninstall!), MCP config & cached MCP schemas
  const ruleFiles = [
    path.join(pluginsBase, "rudex", "rules", "AGENTS.md"),
    path.join(pluginsBase, "rudex", "rules", "rudex-pc.md"),
    path.join(pluginsBase, "rudex", "hooks.json"),
    path.join(pluginsBase, "rudex", "mcp_config.json"),
    path.join(pluginsBase, "antigravity-ru", "rules", "AGENTS.md"),
    path.join(pluginsBase, "antigravity-ru", "hooks.json"),
    path.join(geminiConfigDir, "rules", "antigravity-ru-persona.md"),
    path.join(effHome, ".gemini", "antigravity", "mcp", "rudex_pc"),
  ];
  for (const r of ruleFiles) {
    if (safeRemove(r)) console.log(`Removed persona rule: ${r}`);
  }

  if (options.removePlugin) {
    for (const name of ["rudex", "antigravity-ru"]) {
      const p = path.join(pluginsBase, name);
      if (safeRemove(p)) console.log(`Removed plugin: ${p}`);
    }
  } else if (safeRemove(path.join(pluginsBase, "antigravity-ru"))) {
    console.log("Removed legacy plugin: antigravity-ru");
  }

  console.log("STATUS=RESTORED_ENGLISH");
}

if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  runUninstall({
    removePlugin: args.has("--remove-plugin"),
    resourcesOnly: args.has("--resources-only"),
  });
}

module.exports = { runUninstall };
