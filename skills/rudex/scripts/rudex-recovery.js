#!/usr/bin/env node
"use strict";

/**
 * Rudex Standalone Out-of-Band Recovery & Update Center
 *
 * Lives 100% outside Antigravity's app.asar (~/.gemini/config/plugins/rudex/skills/rudex/scripts/rudex-recovery.js).
 * Even if an Antigravity update wipes resources/app or breaks Studio UI completely,
 * this module independently:
 *   1. Inspects patch & host status (active / staged / broken / inactive / plugin-only / uninstalled)
 *   2. Checks GitHub Releases via updater-core.js (with SHA-256 verification + zero-rate-limit web fallback)
 *   3. Shows clickable native OS notifications (Windows WinRT Toast with action buttons, macOS osascript, Linux notify-send)
 *   4. Serves a self-contained local Update & Recovery web UI on 127.0.0.1 (token + Host + Origin protected)
 *   5. Executes headless --self-update, --repatch, --relaunch, and safe English rollback.
 */

process.noAsar = true;

const fs = require("fs");
const path = require("path");
const os = require("os");
const http = require("http");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");

const updaterCore = require("./updater-core.js");

const SCRIPTS_DIR = __dirname;
const PLUGIN_ROOT = path.resolve(SCRIPTS_DIR, "..", "..", "..");
const INSTALL_JS_PATH = path.join(SCRIPTS_DIR, "install.js");
const UNINSTALL_JS_PATH = path.join(SCRIPTS_DIR, "uninstall.js");

const OOB_UPDATE_CACHE_FILE = "rudex_oob_update_cache.json";
const RECOVERY_NOTIFY_STATE_FILE = "rudex_recovery_notify_state.json";
const OOB_CHECK_TTL_MS = 30 * 60 * 1000;
const NOTIFY_DEDUPE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_POST_BODY_BYTES = 16 * 1024;
const DEFAULT_UI_IDLE_MS = 10 * 60 * 1000;

let _installModCache = null;
function getInstallMod() {
  if (!_installModCache) {
    _installModCache = require(INSTALL_JS_PATH);
  }
  return _installModCache;
}

function readJsonSafe(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeJsonAtomicSafe(filePath, data) {
  if (!filePath) return false;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
    try {
      fs.renameSync(tmp, filePath);
    } catch {
      try { fs.copyFileSync(tmp, filePath); } catch {}
      try { fs.unlinkSync(tmp); } catch {}
    }
    return true;
  } catch {
    return false;
  }
}

function resolveUserDataDir(opts = {}) {
  if (opts && opts.userDataDir) return path.resolve(opts.userDataDir);
  const envUd = process.env.AGY_STUDIO_USER_DATA || process.env.AGY_STUDIO_USER_DATA_DIR || process.env.ANTIGRAVITY_USER_DATA_DIR;
  if (envUd && String(envUd).trim()) {
    return path.resolve(String(envUd).trim());
  }
  try {
    const inst = getInstallMod();
    if (inst && typeof inst.getUserDataDir === "function") return inst.getUserDataDir();
  } catch {}
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Antigravity");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Antigravity");
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "Antigravity");
}

function resolvePluginDir(opts = {}) {
  if (opts && opts.pluginDir) return path.resolve(opts.pluginDir);
  if (process.env.RUDEX_PLUGIN_DIR && process.env.RUDEX_PLUGIN_DIR.trim()) {
    return path.resolve(process.env.RUDEX_PLUGIN_DIR.trim());
  }
  if (fs.existsSync(path.join(PLUGIN_ROOT, "plugin.json"))) {
    return PLUGIN_ROOT;
  }
  const cfgBase = process.env.RUDEX_AGY_CONFIG_DIR && process.env.RUDEX_AGY_CONFIG_DIR.trim()
    ? path.resolve(process.env.RUDEX_AGY_CONFIG_DIR.trim())
    : path.join(os.homedir(), ".gemini", "config");
  return path.join(cfgBase, "plugins", "rudex");
}

function resolveActiveLocale(userDataDir) {
  const locObj = readJsonSafe(path.join(userDataDir, "agy_locale.json"));
  if (locObj && (locObj.locale === "ru" || locObj.locale === "en")) return locObj.locale;
  try {
    const osLoc = String(Intl.DateTimeFormat().resolvedOptions().locale || "");
    return /^ru(?:[-_.]|$)/i.test(osLoc) ? "ru" : "en";
  } catch {
    return "en";
  }
}

function escHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getRecoveryStatus(opts = {}) {
  const userDataDir = resolveUserDataDir(opts);
  const pluginDir = resolvePluginDir(opts);
  const locale = resolveActiveLocale(userDataDir);

  let info = opts.appInfo || null;
  if (!info) {
    try {
      const inst = getInstallMod();
      info = inst.detectAntigravity();
    } catch {
      info = { found: false };
    }
  }

  const pkg = readJsonSafe(path.join(pluginDir, "plugin.json")) || {};
  const installMeta = readJsonSafe(path.join(pluginDir, ".rudex-install-meta.json")) || {};
  const repatchState = readJsonSafe(path.join(userDataDir, "rudex_repatch_state.json")) || null;
  const oobCache = readJsonSafe(path.join(userDataDir, OOB_UPDATE_CACHE_FILE)) || null;
  const installedVersion = String(pkg.version || installMeta.version || "").trim().replace(/^v/i, "");

  const hasTombstone =
    fs.existsSync(path.join(pluginDir, ".rudex-uninstalled")) ||
    fs.existsSync(path.join(userDataDir, "rudex_uninstalled.flag"));
  const isPluginOnly = String(installMeta.mode || "").trim().toLowerCase() === "plugin-only";

  const resourcesDir = (info && info.resourcesDir) || "";
  const asarPath = (info && info.asarPath) || (resourcesDir ? path.join(resourcesDir, "app.asar") : "");
  const appDir = (info && info.appDir) || (resourcesDir ? path.join(resourcesDir, "app") : "");
  const asarPresent = Boolean(asarPath && fs.existsSync(asarPath));
  const appDirPresent = Boolean(appDir && fs.existsSync(appDir));
  const patchMeta = appDirPresent ? readJsonSafe(path.join(appDir, "rudex-patch-meta.json")) : null;

  let asarSig = "";
  if (asarPresent) {
    try {
      const st = fs.statSync(asarPath);
      asarSig = `${(info && info.appVersion) || "unknown"}:${st.size || 0}:${Math.floor((st.mtimeMs || 0) / 1000)}`;
    } catch {}
  }

  let state = "inactive";
  let stateDetail = "";
  if (hasTombstone) {
    state = "uninstalled";
    stateDetail = "Uninstall tombstone present";
  } else if (isPluginOnly) {
    state = "plugin-only";
    stateDetail = "Installed in plugin-only mode";
  } else if (!info || !info.found) {
    state = "not-found";
    stateDetail = "Antigravity installation not detected";
  } else if (!asarPresent && appDirPresent && patchMeta) {
    state = "active";
    stateDetail = `Rudex v${patchMeta.version || installedVersion} active for Antigravity ${info.appVersion || ""}`;
  } else if (asarPresent) {
    const repStatus = String((repatchState && repatchState.status) || "").toLowerCase();
    const metaMatchesAsar = Boolean(
      patchMeta &&
      ((asarSig && patchMeta.sourceAsarSig === asarSig) ||
        (info.appVersion && patchMeta.appVersion === info.appVersion && (repStatus === "staged" || repStatus === "handover")))
    );
    if (metaMatchesAsar || ((repStatus === "staged" || repStatus === "handover") && appDirPresent && patchMeta)) {
      state = "staged";
      stateDetail = `Patch for Antigravity ${info.appVersion || ""} is staged and ready to activate on restart`;
    } else if (repStatus === "failed" || repStatus === "eacces" || repStatus === "unsupported") {
      state = "broken";
      stateDetail = String((repatchState && repatchState.error) || repStatus);
    } else {
      state = "inactive";
      stateDetail = "Stock app.asar is active (Rudex UI not loaded)";
    }
  }

  const remote = oobCache && oobCache.remote && typeof oobCache.remote === "object" ? oobCache.remote : null;
  let updateAvailable = false;
  if (remote && remote.version && installedVersion) {
    try {
      const avail = updaterCore.evaluateUpdateAvailability({ version: installedVersion }, remote);
      updateAvailable = Boolean(avail && avail.available);
    } catch {
      updateAvailable = updaterCore.compareSemver(remote.version, installedVersion) > 0;
    }
  }

  return {
    ok: true,
    state,
    stateDetail,
    locale,
    appFound: Boolean(info && info.found),
    appVersion: (info && info.appVersion) || "",
    shellVersion: (info && info.shellVersion) || "",
    resourcesDir,
    exePath: (info && info.exePath) || "",
    appBundlePath: (info && info.appBundlePath) || "",
    asarPresent,
    appDirPresent,
    installedVersion,
    patchVersion: (patchMeta && patchMeta.version) || "",
    patchAppVersion: (patchMeta && patchMeta.appVersion) || "",
    repatchState,
    updateAvailable,
    remoteVersion: (remote && remote.version) || "",
    remoteTag: (remote && remote.tagName) || "",
    remoteSha256: (remote && remote.sha256) || "",
    remoteHtmlUrl: (remote && remote.htmlUrl) || "",
    remoteHighlights: (remote && Array.isArray(remote.highlights) ? remote.highlights : []),
    remoteCheckedAt: (oobCache && Number(oobCache.checkedAt)) || 0,
    remoteError: (oobCache && oobCache.error) || "",
    pluginDir,
    userDataDir,
  };
}

function readNotifyState(userDataDir) {
  const st = readJsonSafe(path.join(userDataDir, RECOVERY_NOTIFY_STATE_FILE));
  return st && typeof st === "object" && st.keys && typeof st.keys === "object" ? st : { keys: {} };
}

function isNotifyKeyFresh(userDataDir, dedupeKey, now = Date.now()) {
  if (!dedupeKey) return false;
  const st = readNotifyState(userDataDir);
  const ts = Number(st.keys[dedupeKey]) || 0;
  return ts > 0 && now - ts < NOTIFY_DEDUPE_TTL_MS;
}

function markNotifyKeySent(userDataDir, dedupeKey, now = Date.now()) {
  if (!dedupeKey) return;
  const st = readNotifyState(userDataDir);
  const nextKeys = {};
  for (const [k, v] of Object.entries(st.keys)) {
    const t = Number(v) || 0;
    if (t > 0 && now - t < 7 * 24 * 60 * 60 * 1000) nextKeys[k] = t;
  }
  nextKeys[dedupeKey] = now;
  writeJsonAtomicSafe(path.join(userDataDir, RECOVERY_NOTIFY_STATE_FILE), { keys: nextKeys, updatedAt: now });
}

/**
 * Pure-ASCII Windows WSH JScript that displays a native WinRT Toast notification
 * with interactive action buttons ("Restart & restore Rudex" / "Update Center")
 * and zero console flash, zero taskkill, and clean self-deletion.
 */
function buildRecoveryToastWsh(opts = {}) {
  const title = String(opts.title || "Rudex").slice(0, 120);
  const body = String(opts.body || "").slice(0, 320);
  const kind = String(opts.kind || "staged");
  const isRu = opts.isRu !== false;
  const runnerExe = String(opts.runnerExe || process.execPath || "node");
  const installJs = String(opts.installJs || INSTALL_JS_PATH);
  const recoveryJs = String(opts.recoveryJs || __filename);
  const resDir = String(opts.resourcesDir || "");
  const udDir = String(opts.userDataDir || "");
  const pluginDir = String(opts.pluginDir || "");
  const aumid = String(opts.aumid || "electron.app.Antigravity");

  const isHandoverInfo = kind === "handover";
  const btn1Text = isHandoverInfo
    ? ""
    : (kind === "staged"
      ? (isRu ? "Перезапустить и вернуть Rudex" : "Restart & restore Rudex")
      : (isRu ? "Открыть Центр обновлений" : "Open Update Center"));
  const btn1Arg = isHandoverInfo ? "" : (kind === "staged" ? "relaunch" : "open-ui");
  const btn2Text = kind === "staged"
    ? (isRu ? "Центр обновлений" : "Update Center")
    : "";
  const btn2Arg = kind === "staged" ? "open-ui" : "";
  const defaultBodyAction = kind === "staged" ? "relaunch" : "open-ui";
  const waitTimeoutSec = isHandoverInfo ? 0 : 90;

  const wshEsc = updaterCore.wshEscapeJsString;
  const psScript = [
    "$ErrorActionPreference = 'SilentlyContinue';",
    "$tTitle = [string]$env:RUDEX_REC_TITLE;",
    "$tBody = [string]$env:RUDEX_REC_BODY;",
    "$b1Txt = [string]$env:RUDEX_REC_BTN1_TEXT;",
    "$b1Arg = [string]$env:RUDEX_REC_BTN1_ARG;",
    "$b2Txt = [string]$env:RUDEX_REC_BTN2_TEXT;",
    "$b2Arg = [string]$env:RUDEX_REC_BTN2_ARG;",
    "$defAct = [string]$env:RUDEX_REC_DEF_ACT;",
    "$waitSec = [int]$env:RUDEX_REC_WAIT_SEC;",
    "$aumid = [string]$env:RUDEX_REC_AUMID;",
    "$esc = { param($s) [System.Security.SecurityElement]::Escape([string]$s) };",
    "$runAction = { param($actName)",
    "  $act = if ($actName) { [string]$actName } else { $defAct };",
    "  if (-not $act) { $act = 'open-ui' }",
    "  $runner = [string]$env:RUDEX_REC_RUNNER;",
    "  if (-not $runner) { $runner = 'node' }",
    "  if ($runner -match 'node(\\.exe)?$') { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue; Remove-Item Env:ELECTRON_NO_ASAR -ErrorAction SilentlyContinue } else { $env:ELECTRON_RUN_AS_NODE = '1'; $env:ELECTRON_NO_ASAR = '1' }",
    "  if ($act -eq 'relaunch' -and $env:RUDEX_REC_INSTALL_JS -and (Test-Path -LiteralPath $env:RUDEX_REC_INSTALL_JS)) {",
    "    Start-Process -FilePath $runner -ArgumentList ('\"' + $env:RUDEX_REC_INSTALL_JS + '\" --relaunch --delay 2') -WindowStyle Hidden;",
    "  } elseif ($env:RUDEX_REC_RECOVERY_JS -and (Test-Path -LiteralPath $env:RUDEX_REC_RECOVERY_JS)) {",
    "    Start-Process -FilePath $runner -ArgumentList ('\"' + $env:RUDEX_REC_RECOVERY_JS + '\" --ui') -WindowStyle Hidden;",
    "  }",
    "};",
    "$shown = $false;",
    "try {",
    "  $null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime];",
    "  $null = [Windows.UI.Notifications.ToastActivatedEventArgs, Windows.UI.Notifications, ContentType = WindowsRuntime];",
    "  $null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime];",
    "  $actXml = '';",
    "  if ($b1Txt) {",
    "    $actXml += '<action content=\"' + (& $esc $b1Txt) + '\" arguments=\"' + (& $esc $b1Arg) + '\"/>';",
    "  }",
    "  if ($b2Txt) {",
    "    $actXml += '<action content=\"' + (& $esc $b2Txt) + '\" arguments=\"' + (& $esc $b2Arg) + '\"/>';",
    "  }",
    "  $actionsNode = if ($actXml) { '<actions>' + $actXml + '</actions>' } else { '' };",
    "  $durAttr = if ($waitSec -gt 0) { ' duration=\"long\"' } else { '' };",
    "  $xmlStr = '<toast' + $durAttr + '><visual><binding template=\"ToastGeneric\"><text>' + (& $esc $tTitle) + '</text><text>' + (& $esc $tBody) + '</text></binding></visual>' + $actionsNode + '</toast>';",
    "  $doc = New-Object Windows.Data.Xml.Dom.XmlDocument;",
    "  $doc.LoadXml($xmlStr);",
    "  $toast = New-Object Windows.UI.Notifications.ToastNotification $doc;",
    "  if ($waitSec -gt 0) {",
    "    $null = Register-ObjectEvent -InputObject $toast -EventName Activated -SourceIdentifier 'RudexRecoveryToast';",
    "  }",
    "  $psAumid = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';",
    "  $candIds = @();",
    "  if ($aumid) { $candIds += $aumid }",
    "  if ($aumid -ne 'electron.app.Antigravity') { $candIds += 'electron.app.Antigravity' }",
    "  $candIds += $psAumid;",
    "  foreach ($id in $candIds) {",
    "    if (-not $id) { continue }",
    "    try {",
    "      $hasAgyLnk = ($id -eq 'electron.app.Antigravity') -and ((Test-Path -LiteralPath (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs\\Antigravity.lnk')) -or (Test-Path -LiteralPath (Join-Path $env:ProgramData 'Microsoft\\Windows\\Start Menu\\Programs\\Antigravity.lnk')));",
    "      $isKnown = ($id -eq $psAumid) -or $hasAgyLnk -or (Test-Path -LiteralPath ('HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings\\' + $id)) -or (Test-Path -LiteralPath ('HKCU:\\Software\\Classes\\AppUserModelId\\' + $id));",
    "      if (-not $isKnown) { continue }",
    "      $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id);",
    "      if ($id -ne $psAumid -and $notifier.Setting -ne [Windows.UI.Notifications.NotificationSetting]::Enabled) { continue }",
    "      $notifier.Show($toast);",
    "      $shown = $true; break;",
    "    } catch {}",
    "  }",
    "  if ($shown -and $waitSec -gt 0) {",
    "    $ev = Wait-Event -SourceIdentifier 'RudexRecoveryToast' -Timeout $waitSec;",
    "    if ($ev) {",
    "      $act = '';",
    "      try { $ta = [Windows.UI.Notifications.ToastActivatedEventArgs]$ev.SourceEventArgs; $act = [string]$ta.Arguments } catch {}",
    "      if (-not $act) { try { $act = [string]$ev.SourceEventArgs.Arguments } catch {} }",
    "      Remove-Event -EventIdentifier $ev.EventIdentifier -ErrorAction SilentlyContinue;",
    "      & $runAction $act;",
    "    }",
    "  }",
    "  if ($waitSec -gt 0) { Unregister-Event -SourceIdentifier 'RudexRecoveryToast' -ErrorAction SilentlyContinue; }",
    "} catch {}",
    "if (-not $shown) {",
    "  try {",
    "    Add-Type -AssemblyName System.Windows.Forms;",
    "    Add-Type -AssemblyName System.Drawing;",
    "    $ni = New-Object System.Windows.Forms.NotifyIcon;",
    "    $ni.Icon = [System.Drawing.SystemIcons]::Information;",
    "    $ni.BalloonTipTitle = $tTitle;",
    "    $ni.BalloonTipText = $tBody;",
    "    $ni.Visible = $true;",
    "    if ($waitSec -gt 0) {",
    "      $null = Register-ObjectEvent -InputObject $ni -EventName BalloonTipClicked -SourceIdentifier 'RudexRecoveryBalloon';",
    "    }",
    "    $ni.ShowBalloonTip(15000);",
    "    if ($waitSec -gt 0) {",
    "      $bev = Wait-Event -SourceIdentifier 'RudexRecoveryBalloon' -Timeout 25;",
    "      if ($bev) { Remove-Event -EventIdentifier $bev.EventIdentifier -ErrorAction SilentlyContinue; & $runAction $defAct; }",
    "      Unregister-Event -SourceIdentifier 'RudexRecoveryBalloon' -ErrorAction SilentlyContinue;",
    "    } else {",
    "      Start-Sleep -Seconds 6;",
    "    }",
    "    $ni.Visible = $false; $ni.Dispose();",
    "  } catch {}",
    "}",
  ].join(" ");
  const b64 = Buffer.from(psScript, "utf16le").toString("base64");

  const lines = [
    "var fso = new ActiveXObject('Scripting.FileSystemObject');",
    "var sh = new ActiveXObject('WScript.Shell');",
    "try {",
    "  var env = sh.Environment('Process');",
    `  env('RUDEX_REC_TITLE') = ${wshEsc(title)};`,
    `  env('RUDEX_REC_BODY') = ${wshEsc(body)};`,
    `  env('RUDEX_REC_BTN1_TEXT') = ${wshEsc(btn1Text)};`,
    `  env('RUDEX_REC_BTN1_ARG') = ${wshEsc(btn1Arg)};`,
    `  env('RUDEX_REC_BTN2_TEXT') = ${wshEsc(btn2Text)};`,
    `  env('RUDEX_REC_BTN2_ARG') = ${wshEsc(btn2Arg)};`,
    `  env('RUDEX_REC_DEF_ACT') = ${wshEsc(defaultBodyAction)};`,
    `  env('RUDEX_REC_WAIT_SEC') = '${waitTimeoutSec}';`,
    `  env('RUDEX_REC_AUMID') = ${wshEsc(aumid)};`,
    `  env('RUDEX_REC_RUNNER') = ${wshEsc(runnerExe)};`,
    `  env('RUDEX_REC_INSTALL_JS') = ${wshEsc(installJs)};`,
    `  env('RUDEX_REC_RECOVERY_JS') = ${wshEsc(recoveryJs)};`,
    `  if (${wshEsc(resDir)}) env('ANTIGRAVITY_RESOURCES_DIR') = ${wshEsc(resDir)};`,
    `  if (${wshEsc(udDir)}) env('AGY_STUDIO_USER_DATA') = ${wshEsc(udDir)};`,
    `  if (${wshEsc(pluginDir)}) env('RUDEX_PLUGIN_DIR') = ${wshEsc(pluginDir)};`,
    `  sh.Run('powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -STA -EncodedCommand ${b64}', 0, true);`,
    "} catch (e) {",
    "} finally {",
    "  try { fso.DeleteFile(WScript.ScriptFullName, true); } catch (e2) {}",
    "}",
    "",
  ];
  return lines.join("\r\n");
}

function buildNotificationCopy(opts = {}) {
  const kind = String(opts.kind || "staged");
  const isRu = opts.isRu !== false;
  const appVer = String(opts.appVersion || "").trim();
  const remVer = String(opts.remoteVersion || "").trim().replace(/^v/i, "");
  const instVer = String(opts.installedVersion || "").trim().replace(/^v/i, "");

  if (kind === "handover") {
    return isRu
      ? {
          title: `Rudex · Активируем патч для Antigravity ${appVer ? `v${appVer}` : ""}`.trim(),
          body: `Обновление Antigravity установлено. Перезапускаем окно на пару секунд, чтобы сразу вернуть интерфейс Rudex.`,
        }
      : {
          title: `Rudex · Activating patch for Antigravity ${appVer ? `v${appVer}` : ""}`.trim(),
          body: `Antigravity update installed. Restarting briefly to restore the Rudex interface automatically.`,
        };
  }
  if (kind === "update-available") {
    return isRu
      ? {
          title: `Rudex · Доступно обновление v${remVer || "new"}`,
          body: `На GitHub вышел Rudex v${remVer || "new"}${instVer ? ` (сейчас v${instVer})` : ""}. Нажмите, чтобы открыть автономный Центр обновлений и установить его.`,
        }
      : {
          title: `Rudex · Update v${remVer || "new"} available`,
          body: `Rudex v${remVer || "new"} is available on GitHub${instVer ? ` (installed v${instVer})` : ""}. Click to open the standalone Update Center.`,
        };
  }
  if (kind === "broken") {
    if (remVer) {
      return isRu
        ? {
            title: `Rudex · Есть фикс v${remVer} под Antigravity ${appVer ? `v${appVer}` : ""}`.trim(),
            body: `После обновления Antigravity патч не применился, но на GitHub уже есть Rudex v${remVer}. Нажмите, чтобы открыть Центр обновлений.`,
          }
        : {
            title: `Rudex · Hotfix v${remVer} ready for Antigravity ${appVer ? `v${appVer}` : ""}`.trim(),
            body: `Antigravity updated and the UI patch needs an update. Rudex v${remVer} is available on GitHub — click to open Update Center.`,
          };
    }
    return isRu
      ? {
          title: `Rudex · Требуется обновление под Antigravity ${appVer ? `v${appVer}` : ""}`.trim(),
          body: `После обновления Antigravity визуальный патч не смог примениться. Автономный Центр обновлений сообщит, как только выйдет фикс на GitHub.`,
        }
      : {
          title: `Rudex · Update needed for Antigravity ${appVer ? `v${appVer}` : ""}`.trim(),
          body: `The UI patch could not be applied after the Antigravity update. Open the standalone Update Center to check GitHub for a fix.`,
        };
  }
  return isRu
    ? {
        title: `Rudex · Патч для Antigravity ${appVer ? `v${appVer}` : ""} готов`.trim(),
        body: `После обновления Antigravity патч Rudex уже пересобран. Нажмите «Перезапустить и вернуть Rudex» или перезапустите приложение вручную.`,
      }
    : {
        title: `Rudex · Patch for Antigravity ${appVer ? `v${appVer}` : ""} ready`.trim(),
        body: `Rudex re-patched cleanly after the Antigravity update. Click "Restart & restore Rudex" or restart the app manually.`,
      };
}

function showRecoveryNotification(opts = {}) {
  if (
    !opts.forceInTest &&
    (process.env.RUDEX_SKIP_RECOVERY_NOTIFY === "1" || Boolean(process.env.NODE_TEST_CONTEXT))
  ) {
    return { ok: false, skipped: "test_or_disabled" };
  }
  const userDataDir = resolveUserDataDir(opts);
  const pluginDir = resolvePluginDir(opts);
  const dedupeKey = String(opts.dedupeKey || "");
  if (dedupeKey && !opts.ignoreDedupe && isNotifyKeyFresh(userDataDir, dedupeKey)) {
    return { ok: false, skipped: "deduped" };
  }

  const isRu = typeof opts.isRu === "boolean" ? opts.isRu : resolveActiveLocale(userDataDir) === "ru";
  const copy = buildNotificationCopy(Object.assign({}, opts, { isRu }));
  const title = opts.title || copy.title;
  const body = opts.body || copy.body;

  if (process.platform === "win32") {
    try {
      const watchDir = path.join(userDataDir, "rudex-watchers");
      fs.mkdirSync(watchDir, { recursive: true });
      const tok = `${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
      const wshPath = path.join(watchDir, `rudex-recovery-toast-${tok}.js`);
      const wshSrc = buildRecoveryToastWsh({
        title,
        body,
        kind: opts.kind || "staged",
        isRu,
        runnerExe: opts.runnerExe || (opts.exePath && fs.existsSync(opts.exePath) ? opts.exePath : process.execPath),
        installJs: opts.installJs || path.join(pluginDir, "skills", "rudex", "scripts", "install.js"),
        recoveryJs: opts.recoveryJs || path.join(pluginDir, "skills", "rudex", "scripts", "rudex-recovery.js"),
        resourcesDir: opts.resourcesDir || "",
        userDataDir,
        pluginDir,
      });
      fs.writeFileSync(wshPath, wshSrc, { encoding: "ascii", flag: "wx" });
      const spawned = updaterCore.spawnSilentWindowsWsh(wshPath);
      if (spawned) {
        if (dedupeKey) markNotifyKeySent(userDataDir, dedupeKey);
        return { ok: true, platform: "win32", title, body };
      }
      try { fs.unlinkSync(wshPath); } catch {}
      return { ok: false, error: "wsh_spawn_failed" };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  if (process.platform === "darwin") {
    try {
      const child = spawn(
        "osascript",
        [
          "-e",
          "on run argv",
          "-e",
          "display notification (item 1 of argv) with title (item 2 of argv)",
          "-e",
          "end run",
          "--",
          body,
          title,
        ],
        { detached: true, stdio: "ignore" }
      );
      if (child && typeof child.on === "function") child.on("error", () => {});
      if (child && typeof child.unref === "function") child.unref();
      if (dedupeKey) markNotifyKeySent(userDataDir, dedupeKey);
      return { ok: true, platform: "darwin", title, body };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  try {
    const child = spawn("notify-send", ["-a", "Rudex", "--", title, body], { detached: true, stdio: "ignore" });
    if (child && typeof child.on === "function") child.on("error", () => {});
    if (child && typeof child.unref === "function") child.unref();
    if (dedupeKey) markNotifyKeySent(userDataDir, dedupeKey);
    return { ok: true, platform: "linux", title, body };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

async function checkOobUpdate(opts = {}) {
  const userDataDir = resolveUserDataDir(opts);
  const pluginDir = resolvePluginDir(opts);
  const cachePath = path.join(userDataDir, OOB_UPDATE_CACHE_FILE);
  const prevCache = readJsonSafe(cachePath) || {};
  const now = Date.now();
  const ttlMs = typeof opts.ttlMs === "number" ? opts.ttlMs : OOB_CHECK_TTL_MS;

  const pkg = readJsonSafe(path.join(pluginDir, "plugin.json")) || {};
  const installedVersion = String(opts.installedVersion || pkg.version || "").trim().replace(/^v/i, "");

  if (
    !opts.bypassCache &&
    prevCache &&
    prevCache.remote &&
    Number(prevCache.checkedAt) > 0 &&
    now - Number(prevCache.checkedAt) < ttlMs
  ) {
    const avail = installedVersion && prevCache.remote.version
      ? updaterCore.evaluateUpdateAvailability({ version: installedVersion }, prevCache.remote)
      : { available: false };
    return {
      ok: true,
      cached: true,
      installedVersion,
      updateAvailable: Boolean(avail && avail.available),
      remote: prevCache.remote,
    };
  }

  const checkFn = typeof opts.checkRemoteReleaseFn === "function"
    ? opts.checkRemoteReleaseFn
    : updaterCore.checkRemoteRelease;

  const res = await checkFn({
    bypassCache: Boolean(opts.bypassCache),
    prevEtag: opts.bypassCache ? "" : String(prevCache.etag || ""),
    prevRemote: prevCache.remote || null,
    timeoutMs: typeof opts.timeoutMs === "number" ? opts.timeoutMs : 12000,
    releaseApiUrl: opts.releaseApiUrl,
    webReleaseLatestUrl: opts.webReleaseLatestUrl,
    webReleaseDownloadBaseUrl: opts.webReleaseDownloadBaseUrl,
  });

  if (!res || !res.ok || !res.remote) {
    const errMsg = (res && res.error) || "Failed to check remote release";
    writeJsonAtomicSafe(cachePath, Object.assign({}, prevCache, {
      checkedAt: now,
      error: errMsg,
    }));
    return {
      ok: false,
      cached: false,
      installedVersion,
      updateAvailable: false,
      remote: prevCache.remote || null,
      error: errMsg,
      rateLimited: Boolean(res && res.rateLimited),
    };
  }

  const remote = res.remote;
  const avail = installedVersion && remote.version
    ? updaterCore.evaluateUpdateAvailability({ version: installedVersion }, remote)
    : { available: false };
  const updateAvailable = Boolean(avail && avail.available);

  const nextCache = {
    checkedAt: now,
    etag: String(res.etag || prevCache.etag || ""),
    installedVersion,
    updateAvailable,
    remote,
    error: "",
    hookNotifiedVersion: String(prevCache.hookNotifiedVersion || ""),
  };
  writeJsonAtomicSafe(cachePath, nextCache);

  if (opts.notifyIfAvailable && updateAvailable && remote.version) {
    showRecoveryNotification({
      kind: "update-available",
      dedupeKey: `update:${remote.version}`,
      installedVersion,
      remoteVersion: remote.version,
      userDataDir,
      pluginDir,
      forceInTest: Boolean(opts.forceInTest),
    });
  }

  return {
    ok: true,
    cached: false,
    installedVersion,
    updateAvailable,
    remote,
  };
}

async function applySelfUpdate(opts = {}) {
  const userDataDir = resolveUserDataDir(opts);
  const pluginDir = resolvePluginDir(opts);
  const statusBefore = getRecoveryStatus({ userDataDir, pluginDir });

  let remote = opts.remote || null;
  if (!remote) {
    const chk = await checkOobUpdate({
      userDataDir,
      pluginDir,
      bypassCache: true,
      checkRemoteReleaseFn: opts.checkRemoteReleaseFn,
      releaseApiUrl: opts.releaseApiUrl,
      webReleaseLatestUrl: opts.webReleaseLatestUrl,
      webReleaseDownloadBaseUrl: opts.webReleaseDownloadBaseUrl,
    });
    if (!chk.ok || !chk.remote) {
      return { ok: false, error: chk.error || "Unable to fetch latest Rudex release" };
    }
    remote = chk.remote;
  }

  if (!remote.archiveUrl) {
    return { ok: false, error: "Remote release missing archiveUrl" };
  }
  const requireChecksum = opts.requireChecksum !== false;
  if (requireChecksum && !/^[0-9a-f]{64}$/i.test(String(remote.sha256 || ""))) {
    return { ok: false, error: "Remote release missing verified SHA-256 checksum" };
  }

  const installFn = typeof opts.installUpdateFromZipFn === "function"
    ? opts.installUpdateFromZipFn
    : updaterCore.installUpdateFromZip;

  const res = await installFn({
    remote,
    archiveUrl: remote.archiveUrl,
    expectedSha256: remote.sha256 || "",
    requireChecksum,
    resourcesDir: opts.resourcesDir || statusBefore.resourcesDir || undefined,
    onProgress: typeof opts.onProgress === "function" ? opts.onProgress : undefined,
  });

  const cachePath = path.join(userDataDir, OOB_UPDATE_CACHE_FILE);
  const prevCache = readJsonSafe(cachePath) || {};
  writeJsonAtomicSafe(cachePath, Object.assign({}, prevCache, {
    checkedAt: Date.now(),
    installedVersion: String(remote.version || "").replace(/^v/i, ""),
    updateAvailable: false,
    remote,
    error: "",
  }));

  let relaunchResult = null;
  if (opts.relaunch) {
    try {
      const inst = getInstallMod();
      relaunchResult = inst.scheduleDetachedRelaunch({
        delaySec: Number(opts.delaySec) || 2,
        resumeChat: opts.resumeChat || "",
        exePath: (res && res.exePath) || statusBefore.exePath || "",
        appBundlePath: statusBefore.appBundlePath || "",
        activatorPath: (res && res.activatorPath) || "",
      });
    } catch (rErr) {
      relaunchResult = { ok: false, error: rErr && rErr.message ? rErr.message : String(rErr) };
    }
  }

  return {
    ok: true,
    version: remote.version,
    status: (res && res.status) || "ACTIVATED",
    activatorPath: (res && res.activatorPath) || "",
    relaunch: relaunchResult,
  };
}

function openUrlInBrowser(urlStr) {
  try {
    if (!/^http:\/\/127\.0\.0\.1:\d+\/\?token=[0-9a-f]{32,128}$/i.test(String(urlStr || ""))) return false;
    if (process.platform === "win32") {
      const child = spawn("cmd.exe", ["/d", "/c", "start", "", urlStr], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      if (child && typeof child.on === "function") child.on("error", () => {});
      if (child && typeof child.unref === "function") child.unref();
      return true;
    }
    const opener = process.platform === "darwin" ? "open" : "xdg-open";
    const child = spawn(opener, [urlStr], { detached: true, stdio: "ignore" });
    if (child && typeof child.on === "function") child.on("error", () => {});
    if (child && typeof child.unref === "function") child.unref();
    return true;
  } catch {
    return false;
  }
}

function buildRecoveryHtml({ token, status, isRu }) {
  const ru = Boolean(isRu);
  const title = ru ? "Rudex · Автономный центр обновлений и восстановления" : "Rudex · Standalone Update & Recovery Center";
  const subtitle = ru
    ? "Работает полностью независимо от app.asar и интерфейса Antigravity — доступен даже если обновление хоста сломало UI."
    : "Runs completely outside Antigravity's app.asar and Studio UI — stays available even if a host update breaks the interface.";

  const stateLabels = {
    active: ru ? ["Активен", "ok"] : ["Active", "ok"],
    staged: ru ? ["Патч готов — нужен 1 перезапуск", "warn"] : ["Patch staged — 1 restart needed", "warn"],
    broken: ru ? ["Сбой патча после обновления хоста", "err"] : ["Patch failed after host update", "err"],
    inactive: ru ? ["UI неактивен (работает стоковый app.asar)", "warn"] : ["UI inactive (stock app.asar running)", "warn"],
    "plugin-only": ru ? ["Режим только-плагин (UI отключён)", "muted"] : ["Plugin-only mode", "muted"],
    uninstalled: ru ? ["Удалён (установлен флаг удаления)", "muted"] : ["Uninstalled (tombstone active)", "muted"],
    "not-found": ru ? ["Antigravity не найден", "err"] : ["Antigravity not found", "err"],
  };
  const [stLabel, stTone] = stateLabels[status.state] || [status.state, "muted"];

  const initJson = JSON.stringify({
    token,
    isRu: ru,
    status,
  }).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

  return `<!doctype html>
<html lang="${ru ? "ru" : "en"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)}</title>
<style>
  :root {
    --bg: #0f1117; --card: #171a23; --card2: #1d212d; --border: #2a3040;
    --fg: #eef1f7; --muted: #9aa3b5; --accent: #d97757; --accent2: #e88b6d;
    --ok: #34d399; --warn: #fbbf24; --err: #f87171;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 28px 18px 40px; background: var(--bg); color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
  }
  .wrap { max-width: 720px; margin: 0 auto; }
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
  h1 { margin: 0 0 6px; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
  .sub { margin: 0; font-size: 13px; color: var(--muted); }
  .pill {
    display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px;
    border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap;
    border: 1px solid var(--border); background: var(--card2);
  }
  .pill.ok { color: var(--ok); border-color: rgba(52,211,153,.35); background: rgba(52,211,153,.1); }
  .pill.warn { color: var(--warn); border-color: rgba(251,191,36,.35); background: rgba(251,191,36,.1); }
  .pill.err { color: var(--err); border-color: rgba(248,113,113,.35); background: rgba(248,113,113,.1); }
  .pill.muted { color: var(--muted); }
  .card {
    background: var(--card); border: 1px solid var(--border); border-radius: 14px;
    padding: 16px 18px; margin-bottom: 14px;
  }
  .card h2 { margin: 0 0 10px; font-size: 14px; font-weight: 650; color: var(--fg); display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
  .kv { background: var(--card2); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; }
  .kv .k { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .kv .v { font-size: 14px; font-weight: 650; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  button {
    appearance: none; border: 1px solid var(--border); background: var(--card2); color: var(--fg);
    border-radius: 9px; padding: 9px 14px; font-size: 13px; font-weight: 600; cursor: pointer;
    transition: background .15s, border-color .15s, opacity .15s;
  }
  button:hover:not(:disabled) { border-color: #465069; background: #252b3b; }
  button.primary { background: var(--accent); border-color: var(--accent); color: #111; }
  button.primary:hover:not(:disabled) { background: var(--accent2); border-color: var(--accent2); }
  button.danger { border-color: rgba(248,113,113,.4); color: var(--err); }
  button:disabled { opacity: .5; cursor: not-allowed; }
  .hl-list { margin: 10px 0 0; padding-left: 18px; font-size: 13px; color: var(--muted); }
  .hl-list li { margin-bottom: 4px; }
  .hl-list b { color: var(--fg); }
  .log {
    background: #0b0d12; border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px;
    color: #cbd5e1; white-space: pre-wrap; max-height: 200px; overflow-y: auto; margin-top: 10px;
  }
  .meta-line { font-size: 12px; color: var(--muted); margin-top: 8px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="head">
    <div>
      <h1>${escHtml(title)}</h1>
      <p class="sub">${escHtml(subtitle)}</p>
    </div>
    <span id="statePill" class="pill ${escHtml(stTone)}">${escHtml(stLabel)}</span>
  </div>

  <div class="card">
    <h2>${ru ? "Состояние установки" : "Installation Status"}</h2>
    <div class="grid">
      <div class="kv"><div class="k">Antigravity</div><div class="v" id="kvHost">${escHtml(status.appVersion || "—")}</div></div>
      <div class="kv"><div class="k">${ru ? "Установлен Rudex" : "Installed Rudex"}</div><div class="v" id="kvInst">v${escHtml(status.installedVersion || "—")}</div></div>
      <div class="kv"><div class="k">${ru ? "Патч в resources/app" : "Patched resources/app"}</div><div class="v" id="kvPatch">${escHtml(status.patchVersion ? `v${status.patchVersion} (${status.patchAppVersion || "?"})` : (ru ? "Нет" : "None"))}</div></div>
      <div class="kv"><div class="k">${ru ? "Последний на GitHub" : "Latest on GitHub"}</div><div class="v" id="kvRemote">${escHtml(status.remoteVersion ? `v${status.remoteVersion}` : "—")}</div></div>
    </div>
    <div class="meta-line" id="detailLine">${escHtml(status.stateDetail || "")}</div>
  </div>

  <div class="card">
    <h2>
      <span>${ru ? "Обновления Rudex (GitHub Releases · SHA-256)" : "Rudex Updates (GitHub Releases · SHA-256)"}</span>
      <span id="updBadge" class="pill ${status.updateAvailable ? "ok" : "muted"}">${status.updateAvailable ? (ru ? `Новая v${escHtml(status.remoteVersion)}` : `New v${escHtml(status.remoteVersion)}`) : (ru ? "Проверено" : "Checked")}</span>
    </h2>
    <div id="updMeta" class="meta-line"></div>
    <ul id="hlList" class="hl-list"></ul>
    <div class="btns">
      <button id="btnCheck">${ru ? "Проверить обновления на GitHub" : "Check GitHub for updates"}</button>
      <button id="btnInstallUpd" class="primary" ${status.updateAvailable ? "" : "style=\"display:none\""}>${ru ? `Установить Rudex v${escHtml(status.remoteVersion || "")} и перезапустить` : `Install Rudex v${escHtml(status.remoteVersion || "")} & restart`}</button>
    </div>
  </div>

  <div class="card">
    <h2>${ru ? "Восстановление интерфейса" : "UI Recovery Actions"}</h2>
    <div class="btns">
      <button id="btnRelaunch" class="primary">${ru ? "Перезапустить Antigravity и активировать Rudex" : "Restart Antigravity & activate Rudex"}</button>
      <button id="btnRepatch">${ru ? "Переустановить патч под текущий Antigravity" : "Re-patch current Antigravity"}</button>
      <button id="btnRollback" class="danger">${ru ? "Откатить к английскому UI (оставить плагин)" : "Restore stock English UI (keep plugin)"}</button>
    </div>
    <div id="logBox" class="log">${ru ? "Готов к работе." : "Ready."}</div>
  </div>
</div>
<script>
(() => {
  const BOOT = ${initJson};
  const TOK = BOOT.token;
  const RU = BOOT.isRu;
  let busy = false;
  const $ = (id) => document.getElementById(id);
  const log = (msg) => {
    const box = $("logBox");
    box.textContent = (box.textContent ? box.textContent + "\\n" : "") + "[" + new Date().toLocaleTimeString() + "] " + msg;
    box.scrollTop = box.scrollHeight;
  };
  const setBusy = (v) => {
    busy = v;
    for (const id of ["btnCheck", "btnInstallUpd", "btnRelaunch", "btnRepatch", "btnRollback"]) {
      const el = $(id);
      if (el) el.disabled = v;
    }
  };
  const api = async (url, method, body) => {
    const res = await fetch(url, {
      method: method || "GET",
      headers: Object.assign({ "X-Rudex-Token": TOK }, body ? { "Content-Type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({ ok: false, error: "Invalid JSON" }));
    if (!res.ok && data.ok !== false) data.ok = false;
    return data;
  };
  const renderStatus = (st) => {
    if (!st) return;
    $("kvHost").textContent = st.appVersion || "—";
    $("kvInst").textContent = st.installedVersion ? "v" + st.installedVersion : "—";
    $("kvPatch").textContent = st.patchVersion ? ("v" + st.patchVersion + " (" + (st.patchAppVersion || "?") + ")") : (RU ? "Нет" : "None");
    $("kvRemote").textContent = st.remoteVersion ? "v" + st.remoteVersion : "—";
    $("detailLine").textContent = st.stateDetail || "";
    const labels = {
      active: RU ? ["Активен", "ok"] : ["Active", "ok"],
      staged: RU ? ["Патч готов — нужен 1 перезапуск", "warn"] : ["Patch staged — 1 restart needed", "warn"],
      broken: RU ? ["Сбой патча после обновления хоста", "err"] : ["Patch failed after host update", "err"],
      inactive: RU ? ["UI неактивен (стоковый app.asar)", "warn"] : ["UI inactive (stock app.asar)", "warn"],
      "plugin-only": RU ? ["Режим только-плагин", "muted"] : ["Plugin-only mode", "muted"],
      uninstalled: RU ? ["Удалён", "muted"] : ["Uninstalled", "muted"],
      "not-found": RU ? ["Antigravity не найден", "err"] : ["Antigravity not found", "err"],
    };
    const [lbl, tone] = labels[st.state] || [st.state, "muted"];
    const pill = $("statePill");
    pill.textContent = lbl;
    pill.className = "pill " + tone;

    const badge = $("updBadge");
    const btnUpd = $("btnInstallUpd");
    if (st.updateAvailable && st.remoteVersion) {
      badge.textContent = (RU ? "Доступна v" : "Available v") + st.remoteVersion;
      badge.className = "pill ok";
      btnUpd.style.display = "";
      btnUpd.textContent = RU ? ("Установить Rudex v" + st.remoteVersion + " и перезапустить") : ("Install Rudex v" + st.remoteVersion + " & restart");
    } else {
      badge.textContent = st.remoteVersion ? (RU ? "Актуальная версия" : "Up to date") : (RU ? "Не проверялось" : "Not checked");
      badge.className = "pill muted";
      btnUpd.style.display = "none";
    }
    const metaParts = [];
    if (st.remoteSha256) metaParts.push("SHA-256: " + st.remoteSha256.slice(0, 16) + "…");
    if (st.remoteError) metaParts.push((RU ? "Ошибка проверки: " : "Check error: ") + st.remoteError);
    $("updMeta").textContent = metaParts.join(" · ");

    const ul = $("hlList");
    ul.innerHTML = "";
    const hls = Array.isArray(st.remoteHighlights) ? st.remoteHighlights : [];
    for (const h of hls) {
      const li = document.createElement("li");
      const b = document.createElement("b");
      b.textContent = h.title || "";
      li.appendChild(b);
      if (h.desc) li.appendChild(document.createTextNode(": " + h.desc));
      ul.appendChild(li);
    }
  };

  renderStatus(BOOT.status);

  $("btnCheck").addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    log(RU ? "Проверяем GitHub Releases…" : "Checking GitHub Releases…");
    try {
      const r = await api("/api/check-update", "POST", {});
      if (r.status) renderStatus(r.status);
      if (r.ok) {
        log(r.updateAvailable ? (RU ? "Найдено обновление v" + r.remote.version + "!" : "Update v" + r.remote.version + " found!") : (RU ? "Установлена актуальная версия." : "Already up to date."));
      } else {
        log((RU ? "Ошибка: " : "Error: ") + (r.error || "failed"));
      }
    } finally { setBusy(false); }
  });

  $("btnInstallUpd").addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    log(RU ? "Скачиваем и проверяем SHA-256 обновления Rudex…" : "Downloading and verifying SHA-256 of Rudex update…");
    try {
      const r = await api("/api/install-update", "POST", { relaunch: true });
      if (r.statusObj) renderStatus(r.statusObj);
      if (r.ok) log(RU ? "Обновление v" + r.version + " установлено! Antigravity перезапускается…" : "Updated to v" + r.version + "! Antigravity is restarting…");
      else log((RU ? "Ошибка обновления: " : "Update failed: ") + (r.error || "unknown"));
    } finally { setBusy(false); }
  });

  $("btnRelaunch").addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    log(RU ? "Запускаем безопасный перезапуск Antigravity…" : "Scheduling clean Antigravity restart…");
    try {
      const r = await api("/api/relaunch", "POST", {});
      if (r.ok) log(RU ? "Перезапуск запланирован (через 2 сек)!" : "Restart scheduled (in 2s)!");
      else log((RU ? "Ошибка: " : "Error: ") + (r.error || "failed"));
    } finally { setBusy(false); }
  });

  $("btnRepatch").addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    log(RU ? "Переустанавливаем патч Rudex для текущей версии Antigravity…" : "Re-patching Rudex for current Antigravity…");
    try {
      const r = await api("/api/repatch", "POST", { relaunch: true });
      if (r.statusObj) renderStatus(r.statusObj);
      if (r.ok) log((RU ? "Готово (" + r.installStatus + "). Antigravity перезапускается…" : "Done (" + r.installStatus + "). Restarting Antigravity…"));
      else log((RU ? "Ошибка: " : "Error: ") + (r.error || "failed"));
    } finally { setBusy(false); }
  });

  $("btnRollback").addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    log(RU ? "Восстанавливаем стоковый английский интерфейс…" : "Restoring stock English UI…");
    try {
      const r = await api("/api/restore-english", "POST", { relaunch: true });
      if (r.statusObj) renderStatus(r.statusObj);
      if (r.ok) log(RU ? "Стоковый интерфейс восстановлен, перезапускаем…" : "Stock UI restored, restarting…");
      else log((RU ? "Ошибка: " : "Error: ") + (r.error || "failed"));
    } finally { setBusy(false); }
  });

  // Auto-check GitHub on open if cache is stale or missing
  if (!BOOT.status.remoteCheckedAt || (Date.now() - BOOT.status.remoteCheckedAt > 30 * 60 * 1000)) {
    $("btnCheck").click();
  }
})();
</script>
</body>
</html>`;
}

function constantTimeTokenEquals(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (!sa || !sb || sa.length !== sb.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(sa, "utf8"), Buffer.from(sb, "utf8"));
  } catch {
    return false;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_POST_BODY_BYTES) {
        req.destroy();
        reject(new Error("BODY_TOO_LARGE"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolve(parsed && typeof parsed === "object" ? parsed : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

function startRecoveryServer(opts = {}) {
  const userDataDir = resolveUserDataDir(opts);
  const pluginDir = resolvePluginDir(opts);
  const token = String(opts.token || crypto.randomBytes(24).toString("hex"));
  const idleTimeoutMs = typeof opts.idleTimeoutMs === "number" ? opts.idleTimeoutMs : DEFAULT_UI_IDLE_MS;
  const listenPort = typeof opts.port === "number" ? opts.port : 0;

  let actualPort = listenPort;
  let idleTimer = null;
  let opInFlight = "";
  const buildChildEnv = (extra) => {
    const e = Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: "1", ELECTRON_NO_ASAR: "1" }, extra || {});
    if (userDataDir) e.AGY_STUDIO_USER_DATA = userDataDir;
    if (pluginDir) e.RUDEX_PLUGIN_DIR = pluginDir;
    if (opts.appInfo && opts.appInfo.resourcesDir) e.ANTIGRAVITY_RESOURCES_DIR = opts.appInfo.resourcesDir;
    return e;
  };

  const sendJson = (res, code, obj) => {
    const buf = Buffer.from(JSON.stringify(obj), "utf8");
    res.writeHead(code, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(buf.length),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(buf);
  };

  const server = http.createServer(async (req, res) => {
    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      if (idleTimeoutMs > 0) {
        idleTimer = setTimeout(() => {
          try { server.close(); } catch {}
        }, idleTimeoutMs);
        if (typeof idleTimer.unref === "function") idleTimer.unref();
      }
    };
    resetIdle();

    // Strict Host header validation (DNS rebinding guard)
    const hostHdr = String((req.headers && req.headers.host) || "").trim().toLowerCase();
    const expectedHost1 = `127.0.0.1:${actualPort}`;
    const expectedHost2 = `localhost:${actualPort}`;
    if (hostHdr !== expectedHost1 && hostHdr !== expectedHost2) {
      sendJson(res, 403, { ok: false, error: "FORBIDDEN_HOST" });
      return;
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || "/", `http://${expectedHost1}`);
    } catch {
      sendJson(res, 400, { ok: false, error: "BAD_URL" });
      return;
    }

    const pathname = parsedUrl.pathname;
    const method = String(req.method || "GET").toUpperCase();

    if (method === "GET" && pathname === "/") {
      const qTok = parsedUrl.searchParams.get("token") || "";
      if (!constantTimeTokenEquals(qTok, token)) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
        res.end("Forbidden: missing or invalid token");
        return;
      }
      const st = getRecoveryStatus({ userDataDir, pluginDir, appInfo: opts.appInfo });
      const html = buildRecoveryHtml({ token, status: st, isRu: st.locale === "ru" });
      const buf = Buffer.from(html, "utf8");
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": String(buf.length),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'",
      });
      res.end(buf);
      return;
    }

    // All /api/* endpoints require X-Rudex-Token header (and matching Origin if present on POST)
    const hdrTok = String((req.headers && req.headers["x-rudex-token"]) || "");
    if (!constantTimeTokenEquals(hdrTok, token)) {
      sendJson(res, 403, { ok: false, error: "FORBIDDEN_TOKEN" });
      return;
    }
    if (method === "POST") {
      const origin = String((req.headers && req.headers.origin) || "").trim().toLowerCase();
      if (origin && origin !== `http://${expectedHost1}` && origin !== `http://${expectedHost2}`) {
        sendJson(res, 403, { ok: false, error: "FORBIDDEN_ORIGIN" });
        return;
      }
    }

    try {
      if (method === "GET" && pathname === "/api/status") {
        sendJson(res, 200, getRecoveryStatus({ userDataDir, pluginDir, appInfo: opts.appInfo }));
        return;
      }
      if (method === "POST" && pathname === "/api/check-update") {
        await readJsonBody(req);
        const chk = await checkOobUpdate({
          userDataDir,
          pluginDir,
          bypassCache: true,
          checkRemoteReleaseFn: opts.checkRemoteReleaseFn,
          releaseApiUrl: opts.releaseApiUrl,
          webReleaseLatestUrl: opts.webReleaseLatestUrl,
          webReleaseDownloadBaseUrl: opts.webReleaseDownloadBaseUrl,
        });
        const statusObj = getRecoveryStatus({ userDataDir, pluginDir, appInfo: opts.appInfo });
        sendJson(res, 200, Object.assign({}, chk, { status: statusObj }));
        return;
      }
      if (method === "POST" && pathname === "/api/install-update") {
        if (opInFlight) { sendJson(res, 409, { ok: false, error: "OPERATION_IN_PROGRESS", op: opInFlight }); return; }
        opInFlight = "install-update";
        try {
          const body = await readJsonBody(req);
          const r = await applySelfUpdate({
            userDataDir,
            pluginDir,
            relaunch: Boolean(body && body.relaunch),
            delaySec: 2,
            checkRemoteReleaseFn: opts.checkRemoteReleaseFn,
            installUpdateFromZipFn: opts.installUpdateFromZipFn,
            releaseApiUrl: opts.releaseApiUrl,
            webReleaseLatestUrl: opts.webReleaseLatestUrl,
            webReleaseDownloadBaseUrl: opts.webReleaseDownloadBaseUrl,
          });
          const statusObj = getRecoveryStatus({ userDataDir, pluginDir, appInfo: opts.appInfo });
          sendJson(res, 200, Object.assign({}, r, { statusObj }));
        } finally {
          opInFlight = "";
        }
        return;
      }
      if (method === "POST" && pathname === "/api/repatch") {
        if (opInFlight) { sendJson(res, 409, { ok: false, error: "OPERATION_IN_PROGRESS", op: opInFlight }); return; }
        opInFlight = "repatch";
        try {
          const body = await readJsonBody(req);
          const repatchFlags = {
            force: Boolean(body && body.force === true),
            relaunch: Boolean(body && body.relaunch),
          };
          const instArgs = [INSTALL_JS_PATH, "--sync-plugin", "--clear-tombstone"];
          if (repatchFlags.force) instArgs.push("--force");
          if (repatchFlags.relaunch) instArgs.push("--relaunch", "--delay", "2");
          const r = spawnSync(process.execPath, instArgs, {
            encoding: "utf8",
            windowsHide: true,
            env: buildChildEnv(),
            timeout: 120000,
          });
          const outText = String(r && r.stdout || "");
          const statusMatch = /^STATUS=(.+)$/m.exec(outText);
          const installStatus = statusMatch ? statusMatch[1].trim() : "";
          const statusObj = getRecoveryStatus({ userDataDir, pluginDir, appInfo: opts.appInfo });
          sendJson(res, r && r.status === 0 ? 200 : 500, {
            ok: Boolean(r && r.status === 0),
            installStatus,
            error: r && r.status === 0 ? "" : String((r && (r.stderr || r.stdout)) || "repatch_failed").slice(0, 400),
            statusObj,
          });
        } finally {
          opInFlight = "";
        }
        return;
      }
      if (method === "POST" && pathname === "/api/relaunch") {
        if (opInFlight) { sendJson(res, 409, { ok: false, error: "OPERATION_IN_PROGRESS", op: opInFlight }); return; }
        opInFlight = "relaunch";
        try {
          await readJsonBody(req);
          const inst = getInstallMod();
          const st = getRecoveryStatus({ userDataDir, pluginDir, appInfo: opts.appInfo });
          let activatorPath = "";
          if (st.state === "staged" && st.asarPresent && st.appDirPresent) {
            activatorPath = inst.writeApplyRestartCmd(
              { resourcesDir: st.resourcesDir, exePath: st.exePath, appDir: path.join(st.resourcesDir, "app"), asarPath: path.join(st.resourcesDir, "app.asar") },
              { outPath: path.join(os.tmpdir(), `rudex-activate-${Date.now()}.cmd`), removeAsar: true }
            ) || "";
          }
          const rel = inst.scheduleDetachedRelaunch({
            delaySec: 2,
            exePath: st.exePath,
            appBundlePath: st.appBundlePath,
            activatorPath,
            userDataDir,
            appInfo: opts.appInfo,
          });
          sendJson(res, 200, rel);
        } finally {
          opInFlight = "";
        }
        return;
      }
      if (method === "POST" && pathname === "/api/restore-english") {
        if (opInFlight) { sendJson(res, 409, { ok: false, error: "OPERATION_IN_PROGRESS", op: opInFlight }); return; }
        opInFlight = "restore-english";
        try {
          const body = await readJsonBody(req);
          const uninstArgs = [UNINSTALL_JS_PATH, "--keep-plugin"];
          if (body && body.relaunch) uninstArgs.push("--relaunch", "--delay", "2");
          const r = spawnSync(process.execPath, uninstArgs, {
            encoding: "utf8",
            windowsHide: true,
            env: buildChildEnv(),
            timeout: 30000,
          });
          const statusObj = getRecoveryStatus({ userDataDir, pluginDir, appInfo: opts.appInfo });
          sendJson(res, 200, {
            ok: r.status === 0,
            stdout: String(r.stdout || "").slice(0, 1000),
            error: r.status === 0 ? "" : String(r.stderr || r.stdout || "uninstall_failed").slice(0, 400),
            statusObj,
          });
        } finally {
          opInFlight = "";
        }
        return;
      }
      if (method === "POST" && pathname === "/api/shutdown") {
        sendJson(res, 200, { ok: true });
        setTimeout(() => {
          try { server.close(); } catch {}
        }, 50);
        return;
      }
      sendJson(res, 404, { ok: false, error: "NOT_FOUND" });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err && err.message ? err.message : String(err) });
    }
  });

  server.on("close", () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, "127.0.0.1", () => {
      const addr = server.address();
      actualPort = addr && typeof addr === "object" ? addr.port : listenPort;
      if (idleTimeoutMs > 0) {
        idleTimer = setTimeout(() => {
          try { server.close(); } catch {}
        }, idleTimeoutMs);
        if (typeof idleTimer.unref === "function") idleTimer.unref();
      }
      const url = `http://127.0.0.1:${actualPort}/?token=${token}`;
      if (opts.openBrowser !== false) {
        openUrlInBrowser(url);
      }
      resolve({ server, port: actualPort, token, url });
    });
  });
}

function readCliOpt(argv, flag) {
  const pref = `${flag}=`;
  for (let i = 0; i < argv.length; i += 1) {
    const tok = String(argv[i] || "");
    if (tok.startsWith(pref)) return tok.slice(pref.length);
    if (tok === flag && i + 1 < argv.length && !String(argv[i + 1]).startsWith("--")) {
      return String(argv[i + 1]);
    }
  }
  return "";
}

async function runCli() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const userDataDir = resolveUserDataDir();
  const pluginDir = resolvePluginDir();

  if (args.has("--status")) {
    console.log(JSON.stringify(getRecoveryStatus({ userDataDir, pluginDir }), null, 2));
    return;
  }

  if (args.has("--check-bg")) {
    const res = await checkOobUpdate({
      userDataDir,
      pluginDir,
      bypassCache: args.has("--force"),
      notifyIfAvailable: true,
    });
    console.log(`OOB_CHECK_OK=${res.ok ? 1 : 0} UPDATE_AVAILABLE=${res.updateAvailable ? 1 : 0}${res.remote && res.remote.version ? ` REMOTE_VERSION=${res.remote.version}` : ""}`);
    return;
  }

  if (args.has("--notify-handover")) {
    const appVersion = readCliOpt(argv, "--app-version");
    const sig = readCliOpt(argv, "--sig");
    const st = getRecoveryStatus({ userDataDir, pluginDir });
    showRecoveryNotification({
      kind: "handover",
      dedupeKey: sig ? `handover:${sig}` : `handover:${appVersion || st.appVersion}`,
      appVersion: appVersion || st.appVersion,
      installedVersion: st.installedVersion,
      resourcesDir: st.resourcesDir,
      exePath: st.exePath,
      userDataDir,
      pluginDir,
    });
    return;
  }

  if (args.has("--notify-staged")) {
    const appVersion = readCliOpt(argv, "--app-version");
    const sig = readCliOpt(argv, "--sig");
    const st = getRecoveryStatus({ userDataDir, pluginDir });
    showRecoveryNotification({
      kind: "staged",
      dedupeKey: sig ? `staged:${sig}` : `staged:${appVersion || st.appVersion}`,
      appVersion: appVersion || st.appVersion,
      installedVersion: st.installedVersion,
      resourcesDir: st.resourcesDir,
      exePath: st.exePath,
      userDataDir,
      pluginDir,
    });
    // Opportunistically refresh stale OOB GitHub update cache in the background too
    try {
      await checkOobUpdate({ userDataDir, pluginDir, bypassCache: false, notifyIfAvailable: true });
    } catch {}
    return;
  }

  if (args.has("--notify-broken")) {
    const appVersion = readCliOpt(argv, "--app-version");
    const sig = readCliOpt(argv, "--sig");
    const st = getRecoveryStatus({ userDataDir, pluginDir });
    let remoteVersion = "";
    try {
      const chk = await checkOobUpdate({ userDataDir, pluginDir, bypassCache: true, notifyIfAvailable: false });
      if (chk && chk.ok && chk.updateAvailable && chk.remote && chk.remote.version) {
        remoteVersion = chk.remote.version;
      }
    } catch {}
    showRecoveryNotification({
      kind: "broken",
      dedupeKey: sig ? `broken:${sig}:${remoteVersion || "none"}` : `broken:${appVersion || st.appVersion}:${remoteVersion || "none"}`,
      appVersion: appVersion || st.appVersion,
      installedVersion: st.installedVersion,
      remoteVersion,
      resourcesDir: st.resourcesDir,
      exePath: st.exePath,
      userDataDir,
      pluginDir,
    });
    return;
  }

  if (args.has("--self-update")) {
    const res = await applySelfUpdate({
      userDataDir,
      pluginDir,
      relaunch: args.has("--relaunch"),
      delaySec: Number(readCliOpt(argv, "--delay")) || 5,
      resumeChat: readCliOpt(argv, "--resume-chat") || (args.has("--resume-chat") ? "auto" : ""),
    });
    if (!res.ok) {
      console.error(`STATUS=SELF_UPDATE_ERROR ${res.error || ""}`);
      process.exit(1);
    }
    console.log(`SELF_UPDATED_VERSION=${res.version}`);
    console.log(`STATUS=${res.status}`);
    if (res.relaunch && res.relaunch.ok) {
      console.log(`RESTART_SCHEDULED=1 DELAY=${res.relaunch.delaySec}${res.relaunch.pid ? ` PID=${res.relaunch.pid}` : ""}${res.relaunch.resumeChat ? ` RESUME_CHAT=${res.relaunch.resumeChat}` : ""}`);
    }
    return;
  }

  if (args.has("--ui") || argv.length === 0) {
    const srv = await startRecoveryServer({
      userDataDir,
      pluginDir,
      openBrowser: !args.has("--no-open"),
      port: Number(readCliOpt(argv, "--port")) || 0,
    });
    console.log(`RECOVERY_UI_URL=${srv.url}`);
    return;
  }

  console.log("Usage: node rudex-recovery.js [--ui | --status | --check-bg | --notify-handover | --notify-staged | --notify-broken | --self-update [--relaunch]]");
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error("STATUS=RECOVERY_ERROR");
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}

module.exports = {
  OOB_UPDATE_CACHE_FILE,
  RECOVERY_NOTIFY_STATE_FILE,
  OOB_CHECK_TTL_MS,
  getRecoveryStatus,
  checkOobUpdate,
  buildNotificationCopy,
  buildRecoveryToastWsh,
  showRecoveryNotification,
  applySelfUpdate,
  buildRecoveryHtml,
  startRecoveryServer,
};
