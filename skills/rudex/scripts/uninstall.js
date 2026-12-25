#!/usr/bin/env node
"use strict";

// Disable Electron's virtual ASAR fs wrapper when run via ELECTRON_RUN_AS_NODE=1
process.noAsar = true;

const fs = require("fs");
const path = require("path");
const os = require("os");
const {
  detectAntigravity,
  getUserDataDir,
  findBackups,
  hasValidAsarHeader,
  hashFileSha256,
  acquireInstallLock,
  releaseInstallLock,
  scheduleDetachedRelaunch,
} = require("./install.js");

const STALE_RESOURCE_ARTIFACT_RE = /^(?:app\.(rudex|ru)-(outdated|prev|removed)-|\.rudex-staging-|app\.asar(?:\.[^\\/]+)?\.rudex-(?:tmp|restore))/;

function startsWithAsarPicklePrefix(filePath) {
  let fd = null;
  try {
    if (!filePath || !fs.existsSync(filePath)) return false;
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size < 4) return false;
    const buf = Buffer.allocUnsafe(4);
    fd = fs.openSync(filePath, "r");
    const n = fs.readSync(fd, buf, 0, 4, 0);
    return n === 4 && buf.readUInt32LE(0) === 4;
  } catch (_e) {
    return false;
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_c) {}
    }
  }
}

const WATCHER_FILE_PATTERNS = [
  /^rudex-post-app-update(?:-[^\\/]+)?\.(?:sh|lock|cmd|log|js|vbs)$/i,
  /^rudex-post-upd-[^\\/]+$/i,
  /^rudex-live-cleanup-[^\\/]+\.js$/i,
  /^rudex-on-exit-activate(?:-[^\\/]+)?\.(?:sh|lock|cmd|log|js|vbs)$/i,
  /^rudex-recovery-toast-[^\\/]+\.js$/i,
  /^rudex-activate-[^\\/]+\.cmd$/i,
  /^rudex-update-restart-[^\\/]+\.(?:cmd|js)$/i,
  /^rudex-restart-[^\\/]+\.js$/i,
  /^rudex-bg-[^\\/]+\.js$/i,
];

function cleanWatcherArtifactsInDir(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isFile() && !ent.isSymbolicLink()) continue;
      if (WATCHER_FILE_PATTERNS.some((re) => re.test(ent.name))) {
        safeRemove(path.join(dirPath, ent.name));
      }
    }
  } catch (_e) {}
}

const RETRYABLE_RM_CODES = new Set(["EBUSY", "EPERM", "ENOTEMPTY", "EMFILE", "EACCES"]);

function sleepSyncShort(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(1, ms | 0));
  } catch (_e) {
    const end = Date.now() + Math.max(1, ms | 0);
    while (Date.now() < end) {}
  }
}

function safeRemove(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) return false;
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      fs.rmSync(targetPath, { recursive: true, force: true });
      if (!fs.existsSync(targetPath)) return true;
    } catch (err) {
      lastErr = err;
      const code = err && err.code ? String(err.code) : "";
      if (attempt < 3 && RETRYABLE_RM_CODES.has(code)) {
        sleepSyncShort(60 * (attempt + 1));
        continue;
      }
      break;
    }
  }
  // Windows lock fallback: rename-aside so canonical plugins/rudex (or locked file) is vacated immediately
  const lastCode = lastErr && lastErr.code ? String(lastErr.code) : "";
  if (fs.existsSync(targetPath) && (!lastCode || RETRYABLE_RM_CODES.has(lastCode))) {
    const asidePath = `${targetPath}.rudex-removed-${process.pid}-${Date.now()}`;
    try {
      fs.renameSync(targetPath, asidePath);
      try { fs.rmSync(asidePath, { recursive: true, force: true }); } catch (_rmAside) {}
      if (!fs.existsSync(targetPath)) return true;
    } catch (_rnErr) {}
  }
  console.warn(`Warning: failed to remove ${targetPath}:`, lastErr && lastErr.message ? lastErr.message : lastErr);
  return false;
}

function rewriteChromeDevtoolsLauncherEntry(entry, platformArg) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const launcherRe = /(?:^|[\\/])chrome-devtools-launcher\.mjs$/i;
  const cmd = String(entry.command || "").trim();
  const args = Array.isArray(entry.args) ? entry.args.map((a) => String(a)) : [];
  let launcherArgIdx = -1;
  if (launcherRe.test(cmd)) {
    launcherArgIdx = -2;
  } else {
    launcherArgIdx = args.findIndex((a) => launcherRe.test(a.trim().replace(/^["']|["']$/g, "")));
  }
  if (launcherArgIdx === -1) return null;
  const rawTail = launcherArgIdx === -2 ? args : args.slice(launcherArgIdx + 1);
  const preservedFlags = rawTail.filter((a) => a !== "--force-npx" && a !== "--launcher-info");
  const effPlatform = platformArg || process.platform;
  const rewritten = Object.assign({}, entry);
  if (effPlatform === "win32") {
    rewritten.command = "cmd.exe";
    rewritten.args = ["/d", "/c", "npx", "-y", "chrome-devtools-mcp@latest", ...preservedFlags];
  } else {
    rewritten.command = "npx";
    rewritten.args = ["-y", "chrome-devtools-mcp@latest", ...preservedFlags];
  }
  return rewritten;
}

function stripRudexMcpEntries(mcpJsonPath, opts) {
  try {
    if (!mcpJsonPath || !fs.existsSync(mcpJsonPath)) return false;
    const raw = fs.readFileSync(mcpJsonPath, "utf8").replace(/^\uFEFF/, "");
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
    const servers = obj.mcpServers;
    if (!servers || typeof servers !== "object" || Array.isArray(servers)) return false;
    const effPlatform = (opts && opts.platform) || process.platform;
    let dirty = false;
    for (const key of Object.keys(servers)) {
      const kLow = String(key).toLowerCase();
      const entry = servers[key];
      const cmdStr = entry && typeof entry === "object"
        ? `${String(entry.command || "")} ${Array.isArray(entry.args) ? entry.args.join(" ") : ""}`.toLowerCase()
        : "";
      const rewrittenCdt = rewriteChromeDevtoolsLauncherEntry(entry, effPlatform);
      if (rewrittenCdt) {
        servers[key] = rewrittenCdt;
        dirty = true;
        continue;
      }
      if (
        kLow === "rudex_pc" ||
        kLow === "rudex-pc" ||
        kLow === "rudex_ssh" ||
        kLow === "rudex-ssh" ||
        kLow === "rudex_phone" ||
        kLow === "rudex-phone" ||
        kLow === "rudex_codex" ||
        kLow === "rudex-codex" ||
        kLow === "winpilot" ||
        kLow === "winpilot_winpilot-desktop" ||
        /rudex-pc\.exe|rudex-pc-unix\.js|pc-engine[\\/]pc-runner\.sh|rudex-ssh\.js|ssh-engine[\\/]ssh-runner\.(?:sh|cmd)|rudex-phone\.js|phone-engine[\\/]phone-runner\.(?:sh|cmd)|rudex-codex[\\/]scripts[\\/]bridge\.js/.test(cmdStr)
      ) {
        delete servers[key];
        dirty = true;
      }
    }
    if (!dirty) return false;
    if (opts && opts.dryRun) return true;
    const isSym = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch (_e) { return false; } };
    if (isSym(mcpJsonPath) || isSym(path.dirname(mcpJsonPath))) return false;
    const tmpPath = `${mcpJsonPath}.rudex-tmp-${process.pid}-${Date.now()}-${require("crypto").randomBytes(4).toString("hex")}`;
    const serialized = JSON.stringify(obj, null, 2) + "\n";
    try {
      fs.writeFileSync(tmpPath, serialized, { encoding: "utf8", mode: 0o600, flag: "wx" });
      if (process.platform !== "win32") {
        try { fs.chmodSync(tmpPath, 0o600); } catch (_cm) {}
      }
      if (isSym(mcpJsonPath)) {
        try { fs.unlinkSync(tmpPath); } catch (_u) {}
        return false;
      }
      fs.renameSync(tmpPath, mcpJsonPath);
    } catch (_rn) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_u) {}
      return false;
    }
    if (process.platform !== "win32") {
      try { fs.chmodSync(mcpJsonPath, 0o600); } catch (_cm) {}
    }
    return true;
  } catch (_e) {
    return false;
  }
}

function restoreAsarAtomic(backupPath, asarPath) {
  const tmpPath = `${asarPath}.rudex-restore-${process.pid}-${Date.now()}.tmp`;
  try {
    const expectedSize = fs.statSync(backupPath).size;
    if (expectedSize <= 0) {
      throw new Error(`Backup archive is empty: ${backupPath}`);
    }
    fs.copyFileSync(backupPath, tmpPath);
    if (fs.statSync(tmpPath).size !== expectedSize) {
      throw new Error(`Truncated temp copy while restoring stock app.asar`);
    }
    try {
      fs.renameSync(tmpPath, asarPath);
    } catch {
      fs.copyFileSync(tmpPath, asarPath);
      try { fs.unlinkSync(tmpPath); } catch {}
    }
    const finalSize = fs.statSync(asarPath).size;
    if (finalSize !== expectedSize) {
      throw new Error(`Restored app.asar size mismatch (expected ${expectedSize}, got ${finalSize})`);
    }
    return { ok: true, expectedSize };
  } catch (err) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    console.warn(`Warning: failed to restore stock app.asar:`, err && err.message ? err.message : err);
    return { ok: false, expectedSize: 0 };
  }
}

function runUninstall(options = {}) {
  const effEnv = options.env || process.env;
  const effPlatform = options.platform || process.platform;
  const effHome = options.homeDir
    || (effEnv && (effPlatform === "win32" ? (effEnv.USERPROFILE || effEnv.HOME) : (effEnv.HOME || effEnv.USERPROFILE)))
    || os.homedir();
  const effTmp = options.tmpDir || os.tmpdir();
  const info = options.resourcesDir
    ? (() => {
        const rDir = path.resolve(options.resourcesDir);
        return {
          found: fs.existsSync(rDir),
          resourcesDir: rDir,
          asarPath: path.join(rDir, "app.asar"),
          appDir: path.join(rDir, "app"),
          backups: findBackups(rDir),
        };
      })()
    : detectAntigravity({ env: effEnv, platform: effPlatform, skipPathLookup: Boolean(options.skipPathLookup) });
  const userDataDir = options.userDataDir || getUserDataDir(effEnv, effPlatform);
  const envCfgDir = !options.homeDir && effEnv && typeof effEnv.RUDEX_AGY_CONFIG_DIR === "string"
    ? effEnv.RUDEX_AGY_CONFIG_DIR.trim()
    : "";
  const geminiConfigDir = envCfgDir ? path.resolve(envCfgDir) : path.join(effHome, ".gemini", "config");
  const pluginsBase = path.join(geminiConfigDir, "plugins");
  const shouldRemovePlugin = options.keepPlugin === true
    ? false
    : (typeof options.removePlugin === "boolean" ? options.removePlugin : true);
  const isDryRun = Boolean(options.dryRun);
  const voiceFlagKeys = ["enable-audio-transcription", "enable-dictation-rework", "__rudexVoiceStt", "streamingAudioFeature"];
  const runtimeFlags = [
    path.join(userDataDir, "agy_studio_persona_active.flag"),
    path.join(userDataDir, "agy_studio_thinking_ru.flag"),
    path.join(userDataDir, "agy_studio_agent_profile.flag"),
    path.join(userDataDir, "agy_studio_tool_policy.flag"),
    path.join(userDataDir, "agy_studio_smart_check.flag"),
    path.join(userDataDir, "agy_studio_creative_paint.flag"),
    path.join(userDataDir, "agy_studio_perf_agent.flag"),
    path.join(userDataDir, "agy_studio_ssh_fleet.flag"),
    path.join(userDataDir, "rudex_pc_config.json"),
    path.join(userDataDir, "rudex_ssh_config.json"),
    path.join(userDataDir, "rudex_ssh_chat_targets.json"),
    path.join(userDataDir, "rudex_phone_config.json"),
    path.join(userDataDir, "rudex_resume_chat.json"),
    path.join(userDataDir, "studio_phone_anchors.json"),
    path.join(userDataDir, "studio_ssh_anchors.json"),
    path.join(userDataDir, "rudex_os_summon.json"),
    path.join(userDataDir, "rudex_os_summon_agent.json"),
    path.join(userDataDir, "rudex_auto_repatch.json"),
    path.join(userDataDir, "rudex_repatch_state.json"),
    path.join(userDataDir, "rudex_oob_update_cache.json"),
    path.join(userDataDir, "rudex_recovery_notify_state.json"),
    path.join(userDataDir, "studio_os_anchors.json"),
    path.join(userDataDir, "studio_persona_anchors.json"),
    path.join(userDataDir, "studio_agent_anchors.json"),
    path.join(userDataDir, "studio_smart_check_anchors.json"),
    path.join(userDataDir, "studio_creative_paint_anchors.json"),
    path.join(userDataDir, "studio_thinking_anchors.json"),
    path.join(userDataDir, "studio_deep_stop_anchors.json"),
    path.join(userDataDir, "studio_wait_stop_anchors.json"),
    path.join(userDataDir, "studio_live_edits", "pending.flag"),
    path.join(userDataDir, "rudex-quota-notify.js"),
    path.join(userDataDir, "rudex-quota-notify-payload.json"),
    path.join(userDataDir, "rudex-quota-notify.sh"),
  ];
  const ruleFiles = [
    path.join(pluginsBase, "rudex", "rules", "AGENTS.md"),
    path.join(pluginsBase, "rudex", "rules", "rudex-pc.md"),
    path.join(pluginsBase, "rudex", "hooks.json"),
    path.join(pluginsBase, "rudex", "mcp_config.json"),
    path.join(pluginsBase, "antigravity-ru", "rules", "AGENTS.md"),
    path.join(pluginsBase, "antigravity-ru", "hooks.json"),
    path.join(pluginsBase, "antigravity-ru", "mcp_config.json"),
    path.join(geminiConfigDir, "rules", "antigravity-ru-persona.md"),
    path.join(effHome, ".gemini", "antigravity", "mcp", "rudex_pc"),
    path.join(effHome, ".gemini", "antigravity", "mcp", "rudex_ssh"),
    path.join(effHome, ".gemini", "antigravity", "mcp", "rudex_phone"),
    path.join(effHome, ".gemini", "antigravity", "mcp", "rudex_codex"),
    path.join(effHome, ".gemini", "antigravity", "mcp", "winpilot_winpilot-desktop"),
  ];
  if (isDryRun) {
    const actions = [];
    const note = (msg) => {
      actions.push(msg);
      console.log(`[dry-run] ${msg}`);
    };
    const scanWatchers = (dirPath) => {
      if (!dirPath || !fs.existsSync(dirPath)) return;
      try {
        for (const ent of fs.readdirSync(dirPath, { withFileTypes: true })) {
          if ((ent.isFile() || ent.isSymbolicLink()) && WATCHER_FILE_PATTERNS.some((re) => re.test(ent.name))) {
            note(`Would remove watcher artifact: ${path.join(dirPath, ent.name)}`);
          }
        }
      } catch (_e) {}
    };
    if (info.found) {
      const backups = findBackups(info.resourcesDir);
      if (!fs.existsSync(info.asarPath) && backups.length > 0) {
        note(`Would verify and restore stock app.asar from backup ${backups[0].name} -> ${info.asarPath}`);
      } else if (fs.existsSync(info.asarPath)) {
        note(`Would keep verified stock app.asar: ${info.asarPath}`);
      }
      if (fs.existsSync(info.appDir)) note(`Would remove patched app dir: ${info.appDir}`);
      try {
        for (const name of fs.readdirSync(info.resourcesDir)) {
          if (STALE_RESOURCE_ARTIFACT_RE.test(name)) {
            note(`Would remove stale artifact: ${path.join(info.resourcesDir, name)}`);
          }
        }
      } catch (_e) {}
      for (const b of backups) note(`Would remove backup: ${b.name}`);
    } else {
      note("Antigravity installation directory not detected; would clean flags & rules only.");
    }
    if (!options.resourcesOnly) {
      scanWatchers(effTmp);
      scanWatchers(userDataDir);
      scanWatchers(path.join(userDataDir, "rudex-watchers"));
      try {
        if (fs.existsSync(effTmp)) {
          for (const ent of fs.readdirSync(effTmp, { withFileTypes: true })) {
            if (ent.isDirectory() && /^(?:rudex-act-|rudex-post-upd-)/.test(ent.name)) {
              scanWatchers(path.join(effTmp, ent.name));
            }
          }
        }
      } catch (_e) {}
      const desktopCmd = path.join(effHome, "Desktop", "Rudex-Apply-Restart.cmd");
      if (fs.existsSync(desktopCmd)) note(`Would remove desktop restart shortcut: ${desktopCmd}`);
      if (!options.skipProcessKill) {
        note("Would stop lingering Rudex watcher, dictation, PC engine, and rudex-ssh/rudex-phone helper processes.");
        note("Would remove offline quota-reset scheduled task/unit if registered.");
      }
      for (const f of runtimeFlags) {
        if (fs.existsSync(f)) note(`Would remove runtime flag: ${f}`);
      }
      try {
        const appStoragePath = path.join(userDataDir, "app_storage.json");
        if (fs.existsSync(appStoragePath)) {
          const storageObj = JSON.parse(fs.readFileSync(appStoragePath, "utf8"));
          const rawOverrides = storageObj && typeof storageObj === "object" && !Array.isArray(storageObj)
            ? storageObj["jetski.developer.customFlagOverrides"]
            : "";
          if (typeof rawOverrides === "string") {
            const parsedFlags = JSON.parse(rawOverrides);
            if (parsedFlags && typeof parsedFlags === "object" && !Array.isArray(parsedFlags) && voiceFlagKeys.some((k) => Object.prototype.hasOwnProperty.call(parsedFlags, k))) {
              note(`Would clean voice flag override in ${appStoragePath}`);
            }
          }
        }
      } catch (_e) {}
      for (const r of ruleFiles) {
        if (fs.existsSync(r)) note(`Would remove persona rule/cache: ${r}`);
      }
      for (const mcpFile of [
        path.join(effHome, ".gemini", "antigravity", "mcp_config.json"),
        path.join(geminiConfigDir, "mcp_config.json"),
      ]) {
        if (stripRudexMcpEntries(mcpFile, { platform: effPlatform, dryRun: true })) {
          note(`Would clean Rudex MCP entries in ${mcpFile}`);
        }
      }
      if (shouldRemovePlugin) {
        for (const name of ["rudex", "antigravity-ru"]) {
          const p = path.join(pluginsBase, name);
          if (fs.existsSync(p)) note(`Would remove plugin: ${p}`);
        }
        for (const extraDir of [
          path.join(effHome, ".gemini", "antigravity", "plugin_data", "rudex"),
          path.join(effHome, ".gemini", "antigravity", "plugin_data", "antigravity-ru"),
        ]) {
          if (fs.existsSync(extraDir)) note(`Would remove plugin data: ${extraDir}`);
        }
      } else {
        const legacyDir = path.join(pluginsBase, "antigravity-ru");
        if (fs.existsSync(legacyDir)) note(`Would remove legacy plugin: ${legacyDir}`);
      }
      if (userDataDir && fs.existsSync(userDataDir)) {
        note(`Would write uninstall tombstone: ${path.join(userDataDir, "rudex_uninstalled.flag")}`);
      }
    }
    if (actions.length === 0) note("No Rudex files or runtime artifacts detected to remove.");
    console.log("STATUS=DRY_RUN_OK");
    return { ok: true, dryRun: true, restored: false, actions };
  }
  const writeUninstallTombstones = (reason) => {
    const payload = JSON.stringify({ uninstalledAt: new Date().toISOString(), reason: reason || "uninstall" }) + "\n";
    const rudexPluginDir = path.join(pluginsBase, "rudex");
    if (fs.existsSync(rudexPluginDir)) {
      try {
        fs.writeFileSync(path.join(rudexPluginDir, ".rudex-uninstalled"), payload, "utf8");
      } catch (_te) {}
    }
    if (userDataDir && fs.existsSync(userDataDir)) {
      try {
        fs.writeFileSync(path.join(userDataDir, "rudex_uninstalled.flag"), payload, "utf8");
      } catch (_ue) {}
    }
  };
  // Write tombstone upfront (when not resourcesOnly) to close any mid-uninstall auto-repatch race window
  if (!options.resourcesOnly) {
    writeUninstallTombstones(shouldRemovePlugin ? "uninstall-starting-full" : "uninstall-starting-keep-plugin");
  }

  let restored = false;
  let hadResourceError = false;
  if (info.found) {
    const getFileSizeSafe = (p) => {
      try {
        return fs.existsSync(p) ? fs.statSync(p).size : 0;
      } catch {
        return 0;
      }
    };
    const hasStaleArtifacts = (() => {
      try {
        return fs.existsSync(info.resourcesDir) && fs.readdirSync(info.resourcesDir).some((n) => STALE_RESOURCE_ARTIFACT_RE.test(n));
      } catch {
        return false;
      }
    })();
    const needsResourceWork = fs.existsSync(info.appDir) || info.backups.length > 0 || hasStaleArtifacts;

    if (needsResourceWork) {
      let lockHandle = null;
      try {
        lockHandle = acquireInstallLock(info.resourcesDir, {
          waitMs: typeof options.lockWaitMs === "number" ? options.lockWaitMs : 10000,
          staleMs: typeof options.lockStaleMs === "number" ? options.lockStaleMs : 5 * 60 * 1000,
        });
      } catch (lockErr) {
        hadResourceError = true;
        console.warn(
          `Warning: failed to acquire install lock in ${info.resourcesDir}:`,
          lockErr && lockErr.message ? lockErr.message : lockErr
        );
      }

      if (lockHandle) {
        let metaBakPath = "";
        const metaPath = path.join(info.appDir, "rudex-patch-meta.json");
        const restoreDisarmedMeta = () => {
          if (!metaBakPath) return;
          try {
            if (fs.existsSync(metaBakPath) && !fs.existsSync(metaPath)) {
              fs.renameSync(metaBakPath, metaPath);
            }
          } catch (_rmErr) {}
          metaBakPath = "";
        };

        try {
          const backups = findBackups(info.resourcesDir);
          // Read patch metadata first (preferring backupAsarSize over sourceAsarSize).
          // Verify chosenBackup size & ASAR header BEFORE touching app.asar or disarming metaPath!
          let patchMeta = null;
          try {
            if (fs.existsSync(metaPath)) {
              patchMeta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
            }
          } catch (_me) {}
          const expectedMetaSize = (() => {
            if (typeof options.expectedAsarSize === "number" && options.expectedAsarSize > 0) {
              return options.expectedAsarSize;
            }
            if (
              patchMeta &&
              (!info.appVersion || !patchMeta.appVersion || info.appVersion === patchMeta.appVersion)
            ) {
              if (typeof patchMeta.backupAsarSize === "number" && patchMeta.backupAsarSize > 0) {
                return patchMeta.backupAsarSize;
              }
              if (typeof patchMeta.sourceAsarSize === "number" && patchMeta.sourceAsarSize > 0) {
                return patchMeta.sourceAsarSize;
              }
            }
            return 0;
          })();

          // Pick matching backup by recorded backupAsarName / expectedMetaSize, falling back to newest semver backup
          const preferredName =
            patchMeta && typeof patchMeta.backupAsarName === "string" ? patchMeta.backupAsarName.trim() : "";
          const chosenBackup =
            (preferredName &&
              backups.find(
                (b) => b.name === preferredName && (expectedMetaSize <= 0 || getFileSizeSafe(b.path) === expectedMetaSize)
              )) ||
            (expectedMetaSize > 0 && backups.find((b) => getFileSizeSafe(b.path) === expectedMetaSize)) ||
            backups[0] ||
            null;
          const backupSize = chosenBackup ? getFileSizeSafe(chosenBackup.path) : 0;
          const backupIsRealAsar = Boolean(
            chosenBackup && typeof hasValidAsarHeader === "function" && hasValidAsarHeader(chosenBackup.path)
          );

          const MAX_ASAR_HASH_BYTES = 256 * 1024 * 1024;
          const expectedSourceHash =
            patchMeta &&
            (!info.appVersion || !patchMeta.appVersion || info.appVersion === patchMeta.appVersion) &&
            typeof patchMeta.sourceAsarHash === "string" &&
            /^[a-f0-9]{64}$/i.test(patchMeta.sourceAsarHash.trim())
              ? patchMeta.sourceAsarHash.trim().toLowerCase()
              : "";
          const backupHashMismatch = Boolean(
            chosenBackup &&
            expectedSourceHash &&
            backupSize > 0 &&
            backupSize <= MAX_ASAR_HASH_BYTES &&
            typeof hashFileSha256 === "function" &&
            String(hashFileSha256(chosenBackup.path) || "").toLowerCase() !== expectedSourceHash
          );

          const existingAsarSize = getFileSizeSafe(info.asarPath);
          const existingIsRealAsar = Boolean(
            existingAsarSize > 0 && typeof hasValidAsarHeader === "function" && hasValidAsarHeader(info.asarPath)
          );
          const hasValidAsar =
            existingAsarSize > 0 &&
            (expectedMetaSize > 0 ? existingAsarSize === expectedMetaSize : existingIsRealAsar) &&
            (!backupIsRealAsar || existingIsRealAsar);

          const requireAsarHeader = Boolean(
            options.requireAsarHeader ||
              existingIsRealAsar ||
              backupSize >= 64 * 1024 ||
              (chosenBackup && startsWithAsarPicklePrefix(chosenBackup.path)) ||
              (patchMeta && (patchMeta.unpackedCount > 0 || (typeof patchMeta.sourceAsarHash === "string" && patchMeta.sourceAsarHash.length > 0)))
          );

          let expectedAsarSize = expectedMetaSize;
          let preCheckPassed = hasValidAsar;

          if (!hasValidAsar && chosenBackup) {
            if (backupSize <= 0) {
              console.warn(`Warning: backup "${chosenBackup.name}" is empty; refusing to overwrite app.asar or remove patch metadata.`);
              hadResourceError = true;
            } else if (expectedMetaSize > 0 && backupSize !== expectedMetaSize) {
              console.warn(
                `Warning: backup "${chosenBackup.name}" size (${backupSize}) does not match expected ASAR size (${expectedMetaSize}); refusing to overwrite app.asar or remove patch metadata.`
              );
              hadResourceError = true;
            } else if (requireAsarHeader && !backupIsRealAsar) {
              console.warn(
                `Warning: backup "${chosenBackup.name}" failed ASAR header verification; refusing to overwrite app.asar or remove patch metadata.`
              );
              hadResourceError = true;
            } else if (backupHashMismatch) {
              console.warn(
                `Warning: backup "${chosenBackup.name}" SHA-256 does not match recorded sourceAsarHash; refusing to overwrite app.asar or remove patch metadata.`
              );
              hadResourceError = true;
            } else {
              preCheckPassed = true;
              expectedAsarSize = expectedMetaSize > 0 ? expectedMetaSize : backupSize;
              // Temporarily rename metaPath to disarm live background watchers during atomic restore;
              // restore it immediately if restoreAsarAtomic or post-restore verification fails.
              if (fs.existsSync(metaPath)) {
                const candidateBak = `${metaPath}.rudex-disarm-${process.pid}-${Date.now()}`;
                try {
                  fs.renameSync(metaPath, candidateBak);
                  metaBakPath = candidateBak;
                } catch (_rnErr) {
                  metaBakPath = "";
                }
              }
              const resRestore = restoreAsarAtomic(chosenBackup.path, info.asarPath);
              restored = resRestore.ok;
              if (!restored) {
                hadResourceError = true;
                restoreDisarmedMeta();
              }
            }
          }

          // Remove patched appDir and backups only when pre-checks passed AND stock app.asar is verified on disk
          const curAsarSize = getFileSizeSafe(info.asarPath);
          const headerOk = (!backupIsRealAsar && !requireAsarHeader && expectedAsarSize > 0) || hasValidAsarHeader(info.asarPath);
          const restoredHashOk =
            !restored ||
            !expectedSourceHash ||
            curAsarSize > MAX_ASAR_HASH_BYTES ||
            typeof hashFileSha256 !== "function" ||
            String(hashFileSha256(info.asarPath) || "").toLowerCase() === expectedSourceHash;
          const asarVerified =
            preCheckPassed &&
            !hadResourceError &&
            curAsarSize > 0 &&
            headerOk &&
            restoredHashOk &&
            (expectedAsarSize > 0 ? curAsarSize === expectedAsarSize : true);
          if (asarVerified) {
            if (metaBakPath) {
              safeRemove(metaBakPath);
              metaBakPath = "";
            }
            if (fs.existsSync(info.appDir)) {
              if (safeRemove(info.appDir)) console.log(`Removed patched app dir: ${info.appDir}`);
              else hadResourceError = true;
            }
            const appDirRemovedCleanly = !hadResourceError && !fs.existsSync(info.appDir);
            if (fs.existsSync(info.resourcesDir)) {
              for (const name of fs.readdirSync(info.resourcesDir)) {
                if (STALE_RESOURCE_ARTIFACT_RE.test(name)) {
                  if (safeRemove(path.join(info.resourcesDir, name))) console.log(`Removed stale artifact: ${name}`);
                }
              }
              if (appDirRemovedCleanly) {
                for (const b of backups) {
                  if (safeRemove(b.path)) console.log(`Removed backup: ${b.name}`);
                  else hadResourceError = true;
                }
              } else {
                console.warn("Preserved app.asar.orig backup(s) because patched resources/app could not be fully removed.");
              }
            }
          } else {
            restoreDisarmedMeta();
            if (fs.existsSync(info.appDir)) {
              hadResourceError = true;
              console.warn(
                `Skipped removing resources/app because stock app.asar could not be verified` +
                (expectedAsarSize > 0 ? ` (expected ${expectedAsarSize} bytes, got ${curAsarSize})` : "") + "."
              );
            }
          }
          if (restored) console.log(`Restored stock app.asar: ${info.asarPath}`);
        } finally {
          restoreDisarmedMeta();
          releaseInstallLock(lockHandle);
        }
      }
    }
  } else {
    console.warn("Antigravity installation directory not detected; cleaning flags & rules only.");
  }

  if (options.resourcesOnly) {
    console.log(hadResourceError ? "STATUS=ERROR" : "STATUS=RESOURCES_RESTORED");
    return { ok: !hadResourceError, restored };
  }

  // Disarm ALL pending passive on-exit activators, post-update watchers, and restart scripts across tmpDir, userDataDir & Desktop
  cleanWatcherArtifactsInDir(effTmp);
  cleanWatcherArtifactsInDir(userDataDir);
  const privateWatchersDir = path.join(userDataDir, "rudex-watchers");
  cleanWatcherArtifactsInDir(privateWatchersDir);
  try {
    if (fs.existsSync(privateWatchersDir) && fs.readdirSync(privateWatchersDir).length === 0) {
      fs.rmdirSync(privateWatchersDir);
    }
  } catch (_e) {}
  // Also prune any empty private rudex-act-* temp watcher dirs created in effTmp
  try {
    if (fs.existsSync(effTmp)) {
      for (const ent of fs.readdirSync(effTmp, { withFileTypes: true })) {
        if (ent.isDirectory() && /^(?:rudex-act-|rudex-post-upd-)/.test(ent.name)) {
          const d = path.join(effTmp, ent.name);
          cleanWatcherArtifactsInDir(d);
          try {
            if (fs.readdirSync(d).length === 0) fs.rmdirSync(d);
          } catch (_re) {}
        }
      }
    }
  } catch (_e) {}
  safeRemove(path.join(effHome, "Desktop", "Rudex-Apply-Restart.cmd"));

  // Stop any running local watcher processes, Sherpa-ONNX dictation server & Rudex PC Engine silently (NEVER Antigravity.exe)
  if (!options.skipProcessKill) {
    try {
      const { spawnSync } = require("child_process");
      if (effPlatform === "win32") {
        // Terminate lingering WSH watcher processes & Rudex SSH/Phone Node MCP helpers in one PowerShell call (faster uninstall)
        try {
          spawnSync(
            "powershell",
            [
              "-NoProfile",
              "-NonInteractive",
              "-Command",
              "Get-CimInstance Win32_Process -Filter \"Name='wscript.exe' OR Name='cscript.exe' OR Name='node.exe' OR Name='Antigravity.exe'\" -ErrorAction SilentlyContinue | Where-Object { (($_.Name -eq 'wscript.exe' -or $_.Name -eq 'cscript.exe') -and $_.CommandLine -match 'rudex-(on-exit-activate|post-app-update)') -or ($_.Name -eq 'node.exe' -and $_.CommandLine -match '(?:^|[\\s\\x22\\x27\\\\/])rudex-(ssh|phone)\\.js(?:$|[\\s\\x22\\x27])') -or ($_.Name -eq 'Antigravity.exe' -and $_.CommandLine -notmatch '--type=' -and $_.CommandLine -match '(?:^|\\s)--mcp(?:$|\\s)' -and $_.CommandLine -match '(?:^|[\\s\\x22\\x27\\\\/])rudex-(ssh|phone)\\.js(?:$|[\\s\\x22\\x27])') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
            ],
            { stdio: "ignore", windowsHide: true, timeout: 4000 }
          );
        } catch (_wk) {}
        const pcBin = path.join(pluginsBase, "rudex", "skills", "rudex", "pc-engine", "bin", "rudex-pc.exe");
        if (fs.existsSync(pcBin)) {
          try { spawnSync(pcBin, ["--stop-daemon"], { stdio: "ignore", windowsHide: true, timeout: 1500 }); } catch (_sd) {}
        }
        spawnSync("taskkill", ["/F", "/IM", "sherpa-onnx-online-websocket-server.exe"], { stdio: "ignore", windowsHide: true, timeout: 4000 });
        spawnSync("taskkill", ["/F", "/IM", "rudex-pc.exe"], { stdio: "ignore", windowsHide: true, timeout: 4000 });
      } else {
        spawnSync("pkill", ["-f", "[r]udex-on-exit-activate"], { stdio: "ignore", timeout: 3000 });
        spawnSync("pkill", ["-f", "[r]udex-post-app-update"], { stdio: "ignore", timeout: 3000 });
        spawnSync("pkill", ["-f", "[s]herpa-onnx-online-websocket-server"], { stdio: "ignore", timeout: 4000 });
        spawnSync("pkill", ["-f", "[r]udex-pc-unix\\.js"], { stdio: "ignore", timeout: 4000 });
        spawnSync("pkill", ["-f", "[r]udex-ssh\\.js"], { stdio: "ignore", timeout: 4000 });
        spawnSync("pkill", ["-f", "[r]udex-phone\\.js"], { stdio: "ignore", timeout: 4000 });
      }
    } catch (_e) {}
  }

  // Clean transient persona, agent-profile, tool-policy, PC control, pending live-edit flags, auto-repatch & offline quota alerts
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
          for (const k of voiceFlagKeys) {
            if (Object.prototype.hasOwnProperty.call(parsedFlags, k)) {
              delete parsedFlags[k];
              dirty = true;
            }
          }
          if (dirty) {
            storageObj[key] = Object.keys(parsedFlags).length > 0 ? JSON.stringify(parsedFlags) : "{}";
            const tmpPath = `${appStoragePath}.rudex-tmp-${process.pid}-${Date.now()}`;
            const serialized = JSON.stringify(storageObj);
            try {
              fs.writeFileSync(tmpPath, serialized, "utf8");
              fs.renameSync(tmpPath, appStoragePath);
            } catch (_rnErr) {
              try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
              fs.writeFileSync(appStoragePath, serialized, "utf8");
            }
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
          try { spawnSync("launchctl", ["unload", plistPath], { stdio: "ignore", timeout: 3000 }); } catch (_e) {}
          safeRemove(plistPath);
        }
      } catch (_e) {}
    } else {
      try {
        const { spawnSync } = require("child_process");
        spawnSync("systemctl", ["--user", "stop", "rudex-quota-notify.timer", "rudex-quota-notify.service"], { stdio: "ignore", timeout: 3000 });
      } catch (_e) {}
    }
  }

  // Clean active persona rule files, hooks.json (prevents SessionStart auto-repatch after uninstall!), MCP config & cached MCP schemas
  for (const r of ruleFiles) {
    if (safeRemove(r)) console.log(`Removed persona rule: ${r}`);
  }
  for (const mcpFile of [
    path.join(effHome, ".gemini", "antigravity", "mcp_config.json"),
    path.join(geminiConfigDir, "mcp_config.json"),
  ]) {
    if (stripRudexMcpEntries(mcpFile, { platform: effPlatform })) console.log(`Cleaned Rudex MCP entries in ${mcpFile}`);
  }

  // Default uninstall performs full removal (UI + plugins/rudex + plugin_data/rudex + mcp/rudex_pc).
  // Pass --keep-plugin (or keepPlugin: true / removePlugin: false) for UI-only rollback.
  if (shouldRemovePlugin) {
    let rudexStillExists = false;
    for (const name of ["rudex", "antigravity-ru"]) {
      const p = path.join(pluginsBase, name);
      if (fs.existsSync(p)) {
        if (safeRemove(p)) console.log(`Removed plugin: ${p}`);
        else if (name === "rudex") {
          hadResourceError = true;
          rudexStillExists = true;
        }
      }
    }
    for (const extraDir of [
      path.join(effHome, ".gemini", "antigravity", "plugin_data", "rudex"),
      path.join(effHome, ".gemini", "antigravity", "plugin_data", "antigravity-ru"),
    ]) {
      if (safeRemove(extraDir)) console.log(`Removed plugin data: ${extraDir}`);
    }
    // Always write userData tombstone (and plugin tombstone if rudex dir remained locked) so in-memory hooks/watchers abort cleanly
    writeUninstallTombstones(rudexStillExists ? "uninstall-locked-plugin" : "uninstall-full");
  } else {
    if (safeRemove(path.join(pluginsBase, "antigravity-ru"))) {
      console.log("Removed legacy plugin: antigravity-ru");
    }
    // Write tombstones so a cached in-memory SessionStart hook (runAutoRepatchGuard) never self-repatches after UI-only uninstall
    writeUninstallTombstones("uninstall-keep-plugin");
  }

  if (hadResourceError) {
    console.log("STATUS=ERROR");
    return { ok: false, restored };
  }
  console.log("STATUS=RESTORED_ENGLISH");
  return { ok: true, restored };
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const allowedFlags = new Set(["--keep-plugin", "--remove-plugin", "--resources-only", "--relaunch", "--dry-run"]);
  let delaySec = 5;
  for (let i = 0; i < argv.length; i += 1) {
    const tok = String(argv[i] || "");
    if (!tok) continue;
    if (allowedFlags.has(tok)) continue;
    if (tok === "--delay") {
      const next = argv[i + 1];
      const parsed = next !== undefined ? Number(next) : NaN;
      if (next === undefined || String(next).startsWith("--") || !Number.isFinite(parsed) || parsed < 0) {
        console.error(`Invalid or missing value for --delay.`);
        console.log("STATUS=ERROR");
        process.exit(1);
      }
      delaySec = parsed;
      i += 1;
      continue;
    }
    if (tok.startsWith("--delay=")) {
      const rawVal = tok.slice("--delay=".length);
      const parsed = rawVal !== "" ? Number(rawVal) : NaN;
      if (!Number.isFinite(parsed) || parsed < 0) {
        console.error(`Invalid value for --delay: ${rawVal}`);
        console.log("STATUS=ERROR");
        process.exit(1);
      }
      delaySec = parsed;
      continue;
    }
    if (tok.startsWith("--")) {
      console.error(`Unknown option: ${tok}. Allowed options: --keep-plugin, --remove-plugin, --resources-only, --relaunch, --delay <sec>, --dry-run`);
      console.log("STATUS=ERROR");
      process.exit(1);
    }
  }
  const args = new Set(argv);
  const keepPlugin = args.has("--keep-plugin");
  const wantRelaunch = args.has("--relaunch");
  const dryRun = args.has("--dry-run");
  // --remove-plugin is accepted as a backwards-compatible no-op alias (full removal is now the default)
  const removePlugin = !keepPlugin;
  const res = runUninstall({
    removePlugin,
    keepPlugin,
    resourcesOnly: args.has("--resources-only"),
    dryRun,
  });
  if (res && res.ok === false) {
    process.exit(1);
  }
  if (dryRun) {
    if (wantRelaunch) {
      console.log(`[dry-run] Would schedule detached relaunch (delay ${delaySec}s).`);
    }
    process.exit(0);
  }
  if (wantRelaunch && typeof scheduleDetachedRelaunch === "function") {
    const rel = scheduleDetachedRelaunch({ delaySec });
    if (rel && rel.ok) {
      console.log(`RELAUNCH_SCHEDULED=1 DELAY_SEC=${rel.delaySec || delaySec}`);
    } else {
      console.warn(`RELAUNCH_SCHEDULED=0 ERROR=${(rel && rel.error) || "UNKNOWN"}`);
    }
  }
}

module.exports = { runUninstall, safeRemove, stripRudexMcpEntries, rewriteChromeDevtoolsLauncherEntry };
