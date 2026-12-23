<div align="center">
  <img src="assets/logo.svg" alt="Rudex" width="76" height="76" />
  <h1>Rudex</h1>
  <p><a href="README.md">Русский</a> · <strong>English</strong></p>
  <p><strong>All-in-one UI Studio, Live Edits, real Quota/TPS widgets, per-chat drafts, screenshot annotator, optional RU/EN localization, and opt-in MCP suite (PC, Android ADB, Multi-VPS SSH) for Google Antigravity 2.0.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/version-6.7.1-d97757?style=flat-square" alt="Version 6.7.1" height="20" />
    <a href="https://github.com/Ivan0967pro/Rudex/actions/workflows/ci.yml"><img src="https://github.com/Ivan0967pro/Rudex/actions/workflows/ci.yml/badge.svg?style=flat-square" alt="CI" height="20" /></a>
    <img src="https://img.shields.io/badge/OS-Windows%20%7C%20macOS%20%7C%20Linux-2f855a?style=flat-square" alt="Windows | macOS | Linux" height="20" />
    <img src="https://img.shields.io/badge/Antigravity-2.0-262624?style=flat-square" alt="Google Antigravity 2.0" height="20" />
    <img src="https://img.shields.io/badge/MCP-0%20enabled%20by%20default-4a6fa5?style=flat-square" alt="0 MCP enabled by default" height="20" />
    <img src="https://img.shields.io/badge/license-MIT-9e9b91?style=flat-square" alt="MIT License" height="20" />
  </p>

  <p>
    <a href="#highlights">Highlights</a> ·
    <a href="#installation">Install</a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#feature-overview">Overview</a> ·
    <a href="#full-feature-list">All Features</a> ·
    <a href="#shortcuts">Shortcuts</a> ·
    <a href="#cli--uninstall">CLI &amp; Uninstall</a> ·
    <a href="SECURITY.md">Security</a> ·
    <a href="docs/ARCHITECTURE.md">Architecture</a> ·
    <a href="#whats-new-in-v671">v6.7.1</a> · <a href="#whats-new-in-v670">v6.7.0</a> · <a href="#whats-new-in-v662">v6.6.2</a> · <a href="#whats-new-in-v661">v6.6.1</a> · <a href="#whats-new-in-v660">v6.6.0</a>
  </p>
</div>

---

**[Project map](docs/START.md)** · [Codex](skills/rudex-codex/SKILL.md) · [Desktop](skills/rudex-pc/SKILL.md) · [Android](skills/rudex-phone/SKILL.md) · [SSH](skills/rudex-ssh/SKILL.md)

## Highlights

- **[Live Edits](#1-live-edits-mid-turn-supplements)** — send follow-up text, files, screenshots, or voice notes *while* the agent is working without hitting Stop or losing the turn.
- **[Real Quota & TPS Widgets](#2-real-quota--tps-widgets)** — live 5-hour and weekly quotas for Gemini and Claude/GPT straight from Antigravity RPC, plus a floating/header TPS badge with multi-window tracking (`+N`).
- **[Themes, UI Styles & Wallpapers](#3-themes-ui-styles-wallpapers--effects)** — 19 themes (incl. `liquid-glass`), mix-and-match `Antigravity` / `Claude Code` / `Codex` / `OpenCode` styles, custom fonts, image/GIF/video wallpapers, and optional snow/leaves.
- **[Visual Element Inspector](#4-visual-element-inspector)** — click any UI block (`Ctrl+Alt+E`) to tweak color, opacity, padding, border radius, font, position, label, or hide it completely.
- **[Per-Chat Drafts & Screenshot Annotator](#5-per-chat-drafts-history--screenshot-annotator)** — persistent drafts with files/images per chat, 20-item send history, 1-click ZIP chat export, and a built-in annotator (`Ctrl+Alt+S`).
- **[Opt-In MCP Suite: PC, Android ADB & Multi-VPS SSH](#6-opt-in-mcp-suite-pc-android-adb--multi-vps-ssh)** — **`0` servers enabled on fresh install**; toggle desktop automation, persistent Android/TV ADB, or parallel Multi-VPS SSH whenever you need them.
- **[Optional RU ↔ EN Localization & Thinking Translator](#7-ru--en-localization--zero-token-thinking-translator)** — auto-matches your OS locale on first launch (`en` everywhere except `ru*`), instant `Ctrl+Alt+L` toggle, and optional zero-token translation of `Thinking` blocks.
- **[Clean Voice Input & One-Command Rollback](#8-clean-voice-input--safe-rollback)** — leaves native Antigravity streaming dictation untouched by default (5 independent opt-in tweaks), auto-repatches after IDE updates, and rolls back cleanly to stock.
- **[Privacy-Redacted Diagnostic Snapshot](#bug-report-snapshot)** — 1-click JSON export of layout/config diffs (zero chat text, secrets, IPs, or SSH hosts) for instant bug triage.

---

## Installation

> **Zero MCP servers out of the box (strict opt-in):** fresh installs leave `rudex_pc`, `rudex_phone`, `rudex_ssh`, and `rudex_codex` disabled (`enabled: false`, no `mcp_config.json` written). UI language defaults to **English** on non-Russian systems automatically. Pass `node skills/rudex/scripts/install.js --ui-only` to force all MCP bridges off even when upgrading. See [SECURITY.md](SECURITY.md) for threat model, network hosts, decoded `hooks.json` loader, and `SHA-256` verification.

### Windows 10 / 11 (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Ivan0967pro/Rudex/main/install.ps1 | iex
```

### macOS & Linux (Bash)

```bash
curl -fsSL https://raw.githubusercontent.com/Ivan0967pro/Rudex/main/install.sh | bash
```

**Requirements:** Google Antigravity 2.0 (Windows 10/11, macOS, or Linux) and Node.js `>= 18.19` *(recommended `20.6+`)*.

---

## Screenshots

Unedited captures of **Rudex Studio `v6.4.6`** *(personal data redacted; `docs/screenshots/` is excluded from the release ZIP)*.

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Appearance → UI Style</strong><br /><br />
      <img src="docs/screenshots/studio-appearance.png" alt="Rudex Studio: Appearance — UI Style" />
    </td>
    <td width="50%" align="center">
      <strong>Appearance → Typography &amp; Layout</strong><br /><br />
      <img src="docs/screenshots/studio-typography.png" alt="Rudex Studio: Appearance — Typography and Layout" />
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <strong>Widgets → Limits &amp; Quotas</strong><br /><br />
      <img src="docs/screenshots/studio-monitor.png" alt="Rudex Studio: Widgets — Limits and Quotas" />
    </td>
    <td width="50%" align="center">
      <strong>Agent → PC &amp; ADB (Opt-In MCP)</strong><br /><br />
      <img src="docs/screenshots/studio-persona.png" alt="Rudex Studio: Agent — PC and ADB" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <strong>Settings → System &amp; Language</strong><br /><br />
      <img src="docs/screenshots/studio-export-quotas.png" alt="Rudex Studio: Settings — System and Language" width="76%" />
    </td>
  </tr>
</table>

---

## Feature Overview

### 1. Live Edits (Mid-Turn Supplements)
Forgot an important constraint right after hitting Enter? Send text, files, screenshots, or voice dictation while the agent is still generating — Rudex atomically queues and injects your supplement on the next step without cancelling the active run. If you cancel the turn, unsent supplement text returns straight to the composer.

### 2. Real Quota & TPS Widgets
A lightweight pill docks directly inside the top header (`inline-header`), pins top-center, or floats anywhere while automatically dodging the composer, sidebars, popovers, and Split View. It shows live status, local tokens/sec (`TPS`), sparkline, and other running Antigravity windows (`+N`). The dedicated Limits card displays actual 5-hour and weekly quotas for `Gemini` and `Claude / GPT`, reset countdowns, and current-chat usage read directly from Antigravity's local RPC.

### 3. Themes, UI Styles, Wallpapers & Effects
Everything configures inside **Rudex Studio** (`Ctrl+Alt+P`) with live preview and Undo/Redo before saving: 19 themes (including `liquid-glass`, `obsidian-glass`, `tokyo-night`, dark & light presets), 4 UI styles (`Antigravity`, `Claude Code`, `Codex`, `OpenCode`) mixable per region, corner radii down to sharp `0px`, 6 font slots with 8 curated pairings, photo/GIF/video wallpapers or 13 gradients (with automatic cutout for the embedded browser view), plus optional Canvas2D snow and autumn leaves with configurable FPS cap.

### 4. Visual Element Inspector
Press `Ctrl+Alt+E`, hover, and click any UI element to customize text color, background, opacity, border, radius, font, spacing, shadow, drag/pixel offset, label rename, or visibility. Pause all rules or reset safely at any time with `Ctrl+Alt+Shift+R`.

### 5. Per-Chat Drafts, History & Screenshot Annotator
Drafts — including attached files and screenshots — persist to disk separately for every chat (and for the New Chat composer) across restarts. Recall any of your last 20 sent messages (with attachments) in 1 click, export any chat to **ZIP** (attachments, artifacts, thinking, quota summary), or annotate screenshots on the spot via `Ctrl+Alt+S` (arrows, freehand pen, boxes, highlighter, text, pixel/blur redaction, zoom).

### 6. Opt-In MCP Suite: PC, Android ADB & Multi-VPS SSH
Three optional MCP bridges (**all disabled by default**; enable individually in **Rudex Studio → Agent**):
- **`rudex-pc`** — background-first window, app, process, clipboard, audio, UIA3/OCR, and `desktop_paint` automation (full native C# engine on Windows; pure-Node `rudex-pc-unix.js` preview on macOS/Linux), plus the optional `rudex-motion.js` CLI (audio beat/BPM detection, CapCut Desktop draft & After Effects `.jsx` export).
- **`rudex-phone`** — persistent Android / Android TV / emulator ADB bridge over USB and Wi-Fi (native TCP smartsocket + shell pool, compact UI tree, downscaled inline screenshots, batched scripts, file sync) with a `readOnly` toggle.
- **`rudex-ssh`** — manage multiple VPS servers inside one chat via system OpenSSH (parallel multi-host `ssh_exec`, exact-match file edit/diff, two-phase streaming `vps → vps` transfers with pre-rename `SHA-256`, per-host Read-Only). Supports 3 onboarding flows: one-shot password-to-Ed25519 setup (passwords are never saved), short `RDXVPS1:` pairing token with `known_hosts` verification, or SSH key / command import.

### 7. RU ↔ EN Localization & Zero-Token Thinking Translator
First launch follows your OS/Electron locale (`en` for all non-Russian locales, `ru` for `ru*`), switchable live with `Ctrl+Alt+L` — covering 4,159 dictionary entries, 513 dynamic rules, and native Electron menus/tray/dialogs/notifications. An optional toggle translates agent `Thinking` blocks without spending model tokens, backed by Google Translate (with pre-send secret masking) or local **LibreTranslate** (`127.0.0.1`).

### 8. Clean Voice Input & Safe Rollback
Voice dictation stays locked to native Antigravity (`native`) with zero audio-graph interference unless you enable one of 5 opt-in tweaks (BCP-47 language hint, verbatim mode, fast finalize, recording timer pill, IT-term auto-replace). Before patching, Rudex backs up the untouched `resources/app.asar.orig-<version>`, checks every patched script with `vm.Script`, survives official Antigravity updates via `versionGuard` and background recovery hooks, and fully restores stock state on uninstall.

---

## Full Feature List

Open **Rudex Studio** with `Ctrl+Alt+P` (`Cmd+Alt+P` on macOS). Every module is independent.

<details>
<summary><strong>Click to expand all 12 categories</strong></summary>

- **Appearance, Themes & Fonts:** 19 themes, custom color overrides (background, sidebar, cards, borders, text, accent), 4 mixable UI styles (`Antigravity`, `Claude Code`, `Codex`, `OpenCode`), 6 corner radius presets (`0px` sharp → `pill`/`editorial`), blur/opacity/border controls, 6 font slots, 8 font pairings, optional Google Fonts *(off by default)*, independent app/studio/widget scaling, custom greeting & composer placeholder, hide 11 built-in UI blocks, Zen UI (`Ctrl+Alt+H`), named profiles, JSON import/export, Undo/Redo.
- **Wallpapers & Visual Effects:** Image, GIF, and video wallpapers with recent galleries, 13 built-in gradients (`linear`/`radial`/`mesh`), crop/rotate/flip/zoom (`Ctrl + wheel`), video speed, opacity/blur/brightness/contrast/saturation/vignette, automatic `WebContentsView` browser cutout, Canvas2D snow (4 palettes) and autumn leaves (5 shapes, 4 palettes) with FPS limit (`Auto 30/60`, `30`, `60`, `max`) and background-window pause.
- **Element Inspector (`Ctrl+Alt+E`):** Target any DOM block for color, background/opacity, border, radius, typography, padding/margin, alignment, shadow, drag/pixel offset, rename, or hide; pause all or emergency reset (`Ctrl+Alt+Shift+R`).
- **Widgets & Quotas:** Mini status/TPS pill with 6 skins (`glass`, `claude`, `island`, `minimal`, `solid`, `neon`), `inline-header` / top-center / free positioning, smart collision avoidance (including Split View), multi-window indicator (`+N`), RPC-backed 5h & weekly quota card (`Gemini`, `Claude / GPT`) with docked/embedded/floating modes and 1-click UI integration.
- **Chat, Drafts & Screenshots:** Mid-turn Live Edits (text, files, screenshots, voice), per-chat & New Chat persistent drafts, 20-item send history with attachments, full ZIP chat export, built-in screenshot annotator (`Ctrl+Alt+S`) with Undo/Redo, clickable task-done and quota-reset desktop notifications *(when-closed notifications off by default)*.
- **Voice Input:** Locked native Antigravity streaming engine (`native`) with 5 opt-in options *(all off by default)*: BCP-47 language preference, verbatim mode, fast finalize, recording timer indicator, and IT-term replacement.
- **Agent & AGY Workshop:** Per-chat Agent Console (`Ctrl+Alt+A`) and isolated chat persona, reusable profiles, `cautious` / `readonly` `PreToolUse` policy modes, visual viewer/editor for **Rules**, **Skills**, **MCP**, and **Hooks**.
- **PC Control (`rudex-pc`, opt-in):** Background window/app/process/clipboard/volume control, Windows UIA3/OCR and background capture (`allowHostShell: false` by default), `desktop_paint`, optional `rudex-motion.js` CLI, preview Unix backend `rudex-pc-unix.js`.
- **Android ADB (`rudex-phone`, opt-in):** Loopback (`127.0.0.1:5037`) TCP smartsocket over USB/Wi-Fi, persistent shell pool, compact UI tree with `@eN` TTL cache, inline JPEG/PNG screenshots, batched DSL scripts, octal-checked file transfer, `readOnly` mode.
- **Multi-VPS SSH (`rudex-ssh`, opt-in):** Parallel `ssh_exec`, persistent OpenSSH pooling, safe read/write/edit/diff/grep in `ssh_file`, two-phase `vps → vps` transfer with pre-rename `SHA-256`, per-host/global Read-Only & danger guards, secret redaction, 3 onboarding modes.
- **Localization & Translation:** Auto OS locale detection (`agy_locale.json`), instant `RU ↔ EN` switch (`Ctrl+Alt+L`), 4,159 entries + 513 dynamic rules, Electron shell translation, opt-in zero-token translation of `Thinking` and progress labels (Google Translate with redaction or local LibreTranslate).
- **Lifecycle & Diagnostics:** 1-command cross-OS install/uninstall, `--dry-run` preview on both installer and uninstaller, `--ui-only` mode, `SHA256SUMS.txt`-verified in-app updates, post-update auto-repatch & `versionGuard`, tombstone flag (`rudex_uninstalled.flag`), and privacy-redacted JSON diagnostic snapshot.

</details>

---

## Bug-Report Snapshot

1. Open **Rudex Studio → Settings → System & Language**.
2. Click **Download Snapshot** (`.json`) or **Copy JSON**.
3. Attach the JSON and a screenshot to an [Issue](https://github.com/Ivan0967pro/Rudex/issues).

Includes only version/patch metadata, OS/window geometry (`scaleFactor`, `zoomFactor`, `nativeDark`), `changedFromDefaults`, wallpaper metadata (no files), widget/panel coordinates, Split View & sidebar visibility checks, `elementOverrides` matches, CSS `:root` tokens, and short error tails. Never includes chat text/titles, drafts, media/base64 payloads, SSH hosts/IPs/keys, Android serials, emails, or tokens (`Bearer`, JWT, `sk-`, `gh*`, `AIza`, `ya29`, `xox*`, `AKIA`).

---

## Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + Alt + P` | Toggle Rudex Studio |
| `Ctrl + Alt + L` | Switch UI language (`EN ↔ RU`) |
| `Ctrl + Alt + E` | Toggle Element Inspector |
| `Ctrl + Alt + Shift + R` | Reset all Element Inspector overrides |
| `Ctrl + Alt + S` | Open screenshot annotator |
| `Ctrl + Alt + A` | Open Agent Console |
| `Ctrl + Alt + Q` | Show / hide Quota widget |
| `Ctrl + Alt + H` | Toggle Zen UI |
| `Ctrl + Alt + T` / `D` | Cycle theme / toggle light & dark |
| `Ctrl + Alt + W` | Cycle wallpaper (`+ Shift` toggle on/off) |
| `Ctrl + Alt + V` | Start / stop voice dictation |
| `Ctrl + +` / `−` / `0` | UI zoom (`Ctrl + wheel` zooms wallpaper) |

<sub>On macOS, replace `Ctrl` with `Cmd` (`⌘`). All bindings are customizable in **Settings → Shortcuts**.</sub>

---

## CLI & Uninstall

```bash
git clone https://github.com/Ivan0967pro/Rudex.git
cd Rudex
node skills/rudex/scripts/install.js --dry-run
```

- **UI-only install (forces all 3 MCP bridges off):** `node skills/rudex/scripts/install.js --ui-only`
- **Windows:** install via [Install-Rudex.cmd](Install-Rudex.cmd) or `powershell -ExecutionPolicy Bypass -File .\install.ps1 -RestartApp`; uninstall via [Uninstall-Rudex.cmd](Uninstall-Rudex.cmd) or `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall -RestartApp`.
- **macOS / Linux:** install via `chmod +x install.sh uninstall.sh && ./install.sh`; uninstall via `./uninstall.sh`.
- **Installer flags:** `--dry-run`, `--ui-only`, `--status` / `--check`, `--plugin-only`, `--relaunch [--delay 5] [--resume-chat auto]`.
- **Uninstaller flags:** `--dry-run`, `--keep-plugin` (`-KeepPlugin` in `install.ps1`) to revert only `app.asar` while keeping the plugin files.

---

## Platform Support

| Module | Windows 10/11 | macOS | Linux |
| :--- | :---: | :---: | :---: |
| Rudex Studio & `EN ↔ RU` localization | Full | Full | Full |
| Themes, UI styles, wallpapers, fonts, effects | Full | Full | Full |
| Quota/TPS widgets, Live Edits, per-chat drafts | Full | Full | Full |
| Screenshot annotator, ZIP export, diagnostic snapshot | Full | Full | Full |
| `rudex-phone` (Android ADB) & `rudex-ssh` (Multi-VPS) | Full | Full | Full |
| `rudex-pc` (desktop automation) | Full | Preview | Preview |

<sub>macOS and Linux use pure-Node [rudex-pc-unix.js](skills/rudex/pc-engine/rudex-pc-unix.js) (*preview/experimental*).</sub>

---

## Security & FAQ

Full threat model, allowlisted external hosts, all 17 patched `resources/app/dist/` files, verbatim decoded `hooks.json` loader, and `SHA-256` rebuild instructions live in **[SECURITY.md](SECURITY.md)** *(and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md))*.

<details>
<summary><strong>Default network behavior</strong></summary>

Zero telemetry or analytics — TPS metrics stay completely local. Thinking translation, closed-app quota notifications, and Google Fonts are all off by default. Update checks query GitHub release metadata for `Ivan0967pro/Rudex` only; release ZIP downloads are user-initiated and verified against `SHA256SUMS.txt` with HTTPS host allowlisting and Zip-Slip / zip-bomb / symlink guards.

</details>

<details>
<summary><strong>Why Windows SmartScreen may warn about <code>rudex-pc.exe</code></strong></summary>

`rudex-pc.exe` and `Interop.UIAutomationClient.dll` are unsigned and only ever run on Windows if you manually enable `rudex_pc`. You can rebuild `rudex-pc.exe` locally from the 17 open C# source files using [build.ps1](skills/rudex/pc-engine/src/build.ps1) and compare its `SHA-256` against the public [CI workflow](.github/workflows/ci.yml).

</details>

<details>
<summary><strong>How rollback works</strong></summary>

Before touching anything, the installer preserves `app.asar.orig-<version>`. Running uninstall restores stock `app.asar`, removes `resources/app`, clears Rudex entries in `mcp_config.json`, removes the plugin, and writes `rudex_uninstalled.flag` so auto-repatch stays off.

</details>

---

## What's New in v6.7.1

- **Smooth UI on Windows 11 (`theme-engine.js`)** — replaced global `:has()` and tag-bucket `[class~="..."]` selectors with O(1) class rules and `data-rudex-win-ctrl-wrap`, plus cached light-mode surface scans.
- **Zero redundant relayouts (`studio-panel.js`)** — filtered no-op `ResizeObserver`, `MutationObserver`, and `syncTheme()` loops during streaming and vertical chat growth.
- **Smooth seasonal overlay (`rudex-seasonal.js`)** — `observedHClip` now re-measures horizontal overhang only when pane width actually changes.
- **Zero-flicker Tools popover** — toggling Subagents and other switches patches the open popover in place without replaying `rxPopIn`, locks popover position, and stops compact-button oscillation.

## What's New in v6.7.0

- **Seamless Antigravity post-update recovery (v2.43.0+)** — automatic one-shot handover restart after NSIS/Squirrel updates plus fixed Windows Toast notifications (`electron.app.Antigravity` / `-STA` / fallback).
- **Antigravity v2.43.0 compatibility & all 19 themes** — split `Settings → Usage` support, WCV backdrop sync with zero black boxes across theme/wallpaper switches, File Viewer / CSV / sandboxed iframe guards, `BaseWindow`+`WebContentsView` support, and full MCP annotations for Auto mode.
- **Narrow / split-pane layout fix** — fixed left-side chat & composer clipping behind the sidebar (`rudex-seasonal.js` horizontal clamping + composer footer shrinking across all 4 UI styles and 19 themes).
- **Clean composer without Tab predictions** — completely removed Tab next-message suggestions (per-chat drafts and last-20 history preserved), plus fixed Reset All defaults and Studio contrast.
- **Studio → Agent → Codex, `guide.js` & cross-OS engines** — opt-in Codex link (`codex_consult` / `codex_queue`), `guide.js` search + `--health`, faster PC/Android/SSH status checks, clean `rudex_ssh` teardown with zero leftover processes, and improved IT-term dictation cleanup.

## What's New in v6.6.2

- **Standalone Update & Recovery Center (`rudex-recovery.js`)**: runs 100% outside `app.asar` and Studio UI (local `127.0.0.1` web UI with token/Host/Origin guards, plus `install.js --self-update` / `--recovery-ui`) so users can always see GitHub updates and apply SHA-256 verified hotfixes even if an Antigravity update breaks the UI completely.
- **Native OS notifications & zero-race activation after host updates (verified on Antigravity 2.42.0)**: after an Antigravity update stages a patch, Rudex fires a clickable native OS notification with a 1-click restart button, `install.js --relaunch` atomically retires stock `app.asar`, and `rudex-hook.js` surfaces staged patches and GitHub updates instead of returning silently.
- **Isolated preload failsafe pill & GitHub API 403 fallback (`install.js`, `updater-core.js`)**: a zero-dependency failsafe recovery badge activates only if `studio-panel.js` throws or fails to mount; `checkRemoteRelease` bypasses unauthenticated GitHub API rate limits via verified web redirect + `SHA256SUMS.txt`.
- **Gemini 4 512K context window & quota family icons (`rudex-optimizer.js`, `rudex-v5-core.js`, `studio-panel.js`)**: recognizes 512K context for Gemini 4 (Neon/Carbon/Hydrogen), strips reasoning effort suffixes (`xhigh`/`Medium`) from context cache keys, and adds Gemini and Claude/GPT brand icons across quota and limits widgets.

## What's New in v6.6.1

- **Hotfix for Antigravity 2.41.3**: after the Antigravity update the Rudex UI patch was lost (the stock `app.asar` was restored). Rudex now re-applies the patch for the new host version automatically (17 files verified, syntax-checked) and activates it on the next restart.

- **Auto-recovery after host updates**: a SessionStart hook detects a stock `app.asar` and re-installs the patch in the background.
- **Safe activation**: the patched `app` directory is used on the next launch; use `install.js --install --relaunch --resume-chat auto` to restart and return to the same chat.
- **Verified on 2.41.3**: dry-run passes with 17 patched files, 0 warnings, and a vm.Script syntax check.

## What's New in v6.6.0

Five-wave audit & modernization release covering data safety, secret hardening, measured performance speedups, HUD widget polish, WebGL/GLSL fixes, and 3-OS CI:

- **Data Safety & Zero False `ok: true` (`rudex-motion.js`, `rudex-edit-cli.js`, `rudex-phone.js`, `uninstall.js`, `telemetry-engine.js`, `nb3-layers.js`):** CapCut export now pre-validates all media paths (`MISSING_MEDIA_FILE`) and protects existing drafts via `_v2`/`_v3` revisions (or full folder backups on `--overwrite`); `analyze-audio` blocks overwriting the source WAV and decodes 32-bit int PCM accurately; `validate-render` catches out-of-range cut frames before clamping and `master-ffmpeg` supports all 6 `--aspect` ratios; Android ADB filters full hierarchies before `maxNodes`, invalidates stale `@eN` refs even with `filter`, and tracks rotated `physicalSize`; `uninstall.js` preserves `app.asar.orig-*` backups if `resources/app` fails to delete; fixed stale `exactRespTokens` overwrite in `telemetry-engine.js`.
- **Security & Guard Hardening (`NativeWin32.cs`, `Uia3Engine.cs`, `CommandRouter.cs`, `rudex-ssh.js`, `rudex-phone.js`, `rudex-hook.js`, `thinking-translator.js`, `i18n-main.js`, `install.ps1`, `install.sh`):** moved Gemini API key from `?key=` to `x-goog-api-key` header + `maxOutputLength` on `zlib.inflateSync` + manifest containment; guarded Windows password-manager clipboards, UIA3 `CurrentIsPassword`, and Android `password="true"` nodes; closed SSH RO/Danger bypasses (`$'...'`, `>&/path`, `curl`/`wget`, `depth > 4`, `grep` ENOENT/EACCES), Android `nice -n`/`sudo -u` & `/storage/emulated/0`, and direct `mcp_*` write-path args in `rudex-hook.js`; added bounded download streams & `$activatorPath` validation in `install.ps1` plus `--ui-only` & env parity in `install.sh`.
- **Measured Performance Speedups (`dom-translator.js`, `dynamic-rules-ru.js`, `zip-builder.js`, `updater-core.js`, `puppetPhysics.ts`, `theme-engine.js`, `rudex-annotator.js`, `PaintStudioEngine.cs`, `rudex-pc-unix.js`):** prefix-indexed 512 dynamic i18n rules (**4.56×**), positive LRU cache (**18.24×**), and raised dynamic cutoff 180→600 chars; native `zlib.crc32` (**8.45×**); binary-searched `PuppetRig2D` cue window; hoisted `sidebarSyncTimer`, offscreen annotator stroke cache, Paint sRGB LUT + separable 7×7 dilation + `simBmp` reuse, and pixel-hashed `RecognizeBitmapCached` during OCR wait polling.
- **HUD `• 0 TPS` Fix, WebGL/GLSL, CameraRig & 3-OS CI (`studio-panel.js`, `studio-styles.js`, `WebGLPostPass.tsx`, `crt_scanline.glsl`, `halftone_45.glsl`, `CameraRig.tsx`, `ExposureFlash.tsx`, `rudex-seasonal.js`, `.github/workflows/ci.yml`):** added intermediate `.is-compact-mid` tier so the HUD pill keeps TPS, RU toggle, and Studio gear visible in narrow/Split View windows; removed the raw Gemini brief builder from **Agent → Edit**; fixed `crt_scanline` alpha preservation, all 4 reversed `smoothstep` UB calls, WebGL resource disposal, exact 4-corner inverse `computeZeroBlackCornerScale`, W3C SVG `'A'`/`'a'` arcs in Paint, `arguments[3]` in `rudex-seasonal.js`, and added `macos-latest` CI + `rudex-wave0-regressions.test.js`.
- **Hotkeys (`PageUp` & Standalone Keys) and AGY Workshop Rules (`rudex-v5-core.js`, `studio-panel.js`, `i18n-main.js`, `electron-shell.js`, `agy-workshop.js`):** enabled recording and binding standalone dedicated keys (`PageUp`, `PageDown`, `Insert`, `Home`, `End`, `Pause`, `PrintScreen`, `ScrollLock`, `F1–F24`, `Numpad*`) with instant toast feedback and scroll prevention during capture; added `resolveHotkeyTargetWebContents` to route shortcuts pressed inside embedded browser tabs/guest `WebContentsView`s to the main Hub, plus `rawKeyDown` and deduplicated renderer fallback; AGY Workshop now always writes `trigger: always_on` YAML frontmatter in `rules/*.md` so Antigravity loads custom rules cleanly without `CORTEX_MEMORY_TRIGGER_UNSPECIFIED`.

<details>
<summary><strong>Previous releases (v4.4.0 — v6.5.0)</strong></summary>

- **v6.5.0** — autonomous direct live quota refreshes with Antigravity's native loading spinner, “Download chat” inside sidebar & header `⋮` menus, opt-in video editing studio (`rudex-edit`), restored new-chat context indicator on Antigravity `2.41.1`, Android TV `SCREENCAP_INVALID` auto-fallback, and 1px coordinate clamping.

- **v6.4.8** — cache-bypassing live quota auto-refresh (`forceRefresh: true`), anti-stale upward quota jump guard, persistent Quick Start dismissal, and DePatch SSH Host preservation on Rudex updates.

- **v6.4.7** — live quota refreshes during long agent runs, Live Edit cancel-and-restore with attachments, UI/scroll/seasonal lag fixes, SVG palette previews for 19 themes, 4–6× faster shared `mcp-stdio.js`, and full Antigravity `v2.40.0` + PowerShell 5.1 `install.ps1` fix.

- **v6.4.6** — bilingual `README` & `SECURITY` storefront (`RU` + `EN`), pure-Node WAV decoding fix without `ffmpeg` (`rudex-motion.js`), and green cross-OS CI.

- **v6.4.5** — strict opt-in MCP defaults (`0` servers enabled on fresh install for `rudex_pc`, `rudex_phone`, `rudex_ssh`), `install.js --ui-only` flag, `SECURITY.md`, `docs/ARCHITECTURE.md`, and public GitHub Actions CI.
- **v6.4.4** — agent-contract & security audit across all bridges (`229/229` tests): two-phase streaming `vps → vps` with pre-rename `SHA-256` and stricter RO/danger guards in `rudex-ssh`, API `31+` `SELECT_ALL` and strict octal `phone_file.mode` in `rudex-phone`, compact `desktop_observe` defaults with recursive inline image hoisting in `rudex-pc`, restored hook fast-exit & tightened `readonly` lazy `call_mcp_tool`, `uninstall.js --dry-run`, and optional guard for stock `wcvBrowserRegistry.js` tab-close crash.
- **v6.4.3** — 3-round blind audit stabilization: append mode & locked DPR backing scale in the annotator, voice/draft/quota fixes, rebuilt `rudex-pc.exe`, `askpass.exe`, pre-deploy `verifyJsFilesSyntax()`, and `install.sh` `%2F` query fix.
- **v6.4.2** — locked native Antigravity voice mode (`native`) with 5 independent opt-in tweaks and isolated audio path.
- **v6.4.1** — Split View TPS widget fix, customization/Inspector polish, privacy-redacted JSON diagnostic snapshot, screenshot persistence in drafts, and 1-step `uninstall.js --relaunch`.
- **v6.4.0** — Multi-VPS SSH fleet (`rudex-ssh`) with 3 onboarding flows, Android ADB bridge (`rudex-phone`), faster `rudex-pc`, `versionGuard`, and delayed `--relaunch --resume-chat`.
- **v4.4.0 — v6.3.3** — Canvas2D seasonal effects, 6-tab Studio, 19 themes, 4 UI styles, multi-window TPS, `SHA-256` release verification, live RPC quotas, ZIP export, per-chat drafts, Live Edits, Agent Console, AGY Workshop, zero-token thinking translator, and macOS/Linux support.

</details>

---

## Contributors & Credits

- **[Ivan0967pro](https://github.com/Ivan0967pro)** — creator, direction, and maintenance of Rudex.
- **[Max (@lenentwin)](https://github.com/lenentwin)** — author of [lenentwin/edit-skill](https://github.com/lenentwin/edit-skill) (MIT): video editing craft principles, 7-layer compositing architecture, Beatmap v2 spec, GLSL shaders, and core Remotion components adapted into `rudex-edit` (see [THIRD_PARTY_NOTICES.md](skills/rudex-edit/THIRD_PARTY_NOTICES.md)).

---

<sub>[MIT License](LICENSE) · Idea & direction: [Ivan0967pro](https://github.com/Ivan0967pro) · Video editing module credits: [lenentwin](https://github.com/lenentwin) · Code & audits with <strong>Gemini</strong> (Google Antigravity). Independent open-source project, not affiliated with Google LLC.</sub>
