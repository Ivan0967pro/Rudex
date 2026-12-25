<div align="center">
  <img src="assets/logo.svg" alt="Rudex" width="76" height="76" />
  <h1>Rudex</h1>
  <p><a href="README.md">Русский</a> · <strong>English</strong></p>
  <p><strong>All-in-one customization studio &amp; extensions for Google Antigravity 2.0: 26 themes, customizable Studio window, Live Edits, real Quota/TPS widgets, per-chat drafts, screenshot annotator, optional RU ↔ EN localization, Codex link, and opt-in PC, Android (ADB), Multi-VPS SSH &amp; Video Edit modules.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/version-6.8.0-d97757?style=flat-square" alt="Version 6.8.0" height="20" />
    <a href="https://github.com/Ivan0967pro/Rudex/actions/workflows/ci.yml"><img src="https://github.com/Ivan0967pro/Rudex/actions/workflows/ci.yml/badge.svg?style=flat-square" alt="CI" height="20" /></a>
    <img src="https://img.shields.io/badge/OS-Windows%20%7C%20macOS%20%7C%20Linux-2f855a?style=flat-square" alt="Windows | macOS | Linux" height="20" />
    <img src="https://img.shields.io/badge/Antigravity-2.0-262624?style=flat-square" alt="Google Antigravity 2.0" height="20" />
    <img src="https://img.shields.io/badge/MCP-0%20enabled%20by%20default-4a6fa5?style=flat-square" alt="0 MCP enabled by default" height="20" />
    <img src="https://img.shields.io/badge/license-MIT-9e9b91?style=flat-square" alt="MIT License" height="20" />
  </p>

  <p>
    <a href="#installation">Install</a> ·
    <a href="#features">Features</a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#shortcuts">Shortcuts</a> ·
    <a href="#cli--uninstall">CLI &amp; Uninstall</a> ·
    <a href="#security--faq">Security</a> ·
    <a href="#whats-new-in-v680">What's New (v6.8.0)</a>
  </p>
</div>

---

**[Project map](docs/START.md)** · [Architecture](docs/ARCHITECTURE.md) · [Security](SECURITY.md) · [Codex](skills/rudex-codex/SKILL.md) · [Desktop](skills/rudex-pc/SKILL.md) · [Android (ADB)](skills/rudex-phone/SKILL.md) · [VPS (SSH)](skills/rudex-ssh/SKILL.md)

## Installation

### Windows 10 / 11 (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Ivan0967pro/Rudex/main/install.ps1 | iex
```

### macOS & Linux (Bash)

```bash
curl -fsSL https://raw.githubusercontent.com/Ivan0967pro/Rudex/main/install.sh | bash
```

**Requirements:** Google Antigravity 2.0 (Windows 10/11, macOS, or Linux) and Node.js `>= 18.19` *(recommended `20.6+`)*.

> **Zero MCP servers out of the box (strict opt-in):** fresh installs keep `rudex_pc`, `rudex_phone`, `rudex_ssh`, `rudex_codex`, and `rudex-edit` disabled (`enabled: false`). UI language defaults to **English** on non-Russian systems automatically. Pass `--ui-only` to force all MCP bridges off even when upgrading.

---

## Features

Everything lives inside **Rudex Studio** (`Ctrl+Alt+P` / `Cmd+Alt+P`), and every module can be enabled or disabled independently.

- **26 Themes, UI Styles, Wallpapers & Studio Window** — 26 dark & light palettes (including `Antigravity White`, `Claude Code`, `Codex`, `OpenCode`, `liquid-glass`, `obsidian-glass`), 4 mixable UI styles with live preview, 6 font slots & 8 curated pairings, photo/GIF/video wallpapers + 13 gradients, and optional Canvas2D snow/autumn leaves with FPS cap. The **Rudex Studio window** itself has 8 themes, 4 layouts, live preview, opacity, backdrop dim, blur up to `32px`, radius down to `0px`, density, sidebar width, and independent accent controls.
- **Visual Element Inspector (`Ctrl+Alt+E`)** — click any UI block to edit color, background, opacity, border, radius, font, padding, position, label, or visibility; emergency reset via `Ctrl+Alt+Shift+R`.
- **Real Quota & TPS Widgets** — lightweight status/TPS pill in `inline-header` or floating mode with sparkline and multi-window indicator (`+N`), plus a dedicated RPC-backed Limits card for 5-hour and weekly `Gemini` and `Claude / GPT` quotas with reset countdowns.
- **Live Edits, Per-Chat Drafts & Annotator** — send mid-turn text, files, screenshots, or voice notes without stopping the agent. Drafts with attachments persist per chat across restarts, the last 20 prompts stay in 1-click history, any chat exports to ZIP, and `Ctrl+Alt+S` opens the built-in screenshot annotator.
- **Agent Hub & AGY Workshop** — tool toggles, isolated per-chat persona, reusable profiles, `cautious` / `readonly` `PreToolUse` policies, and a visual editor for `Rules`, `Skills`, `MCP`, and `Hooks`.
- **Opt-In Modules (`Agent → Modules`)** — dedicated tabs with collapsible capability disclosures:
  - **Servers (VPS)** (`rudex-ssh`) — Multi-VPS fleet in one window: parallel `ssh_exec`, persistent OpenSSH pool, ProxyJump, safe file edit/diff, and streaming `VPS ↔ VPS` transfers; onboard via key, one-shot password-to-Ed25519 (passwords never saved), `RDXVPS1:` pairing code, or `~/.ssh/config` import.
  - **PC** (`rudex-pc`) — background window, app, process, clipboard, audio, UIA3/OCR, and `desktop_paint` automation (native C# engine on Windows; pure-Node preview on macOS/Linux) plus `rudex-motion.js`.
  - **Android (ADB)** (`rudex-phone`) — persistent USB/Wi-Fi smartsocket ADB engine for phones, Android TV, and emulators: rotation-aware screenshots, compact UI tree (`@eN`), batched actions, file transfers, and `RO` mode.
  - **Codex** (`rudex-codex`) — opt-in second opinion & code audit via `gpt-6.3-astra` in a dedicated resumable thread per task (`medium`/`high`, read-only, turn-log verification, verified file excerpts).
  - **Video Edit** (`rudex-edit`) — beat/drop analysis, 2D puppet animation (`S8 / Remotion`), parallax, FFmpeg mastering, and CapCut / After Effects exports.
- **Optional RU ↔ EN Localization, Clean Voice & Safe Rollback** — auto-matches OS locale (`en` outside `ru*`), instant `Ctrl+Alt+L` switch (4,159 entries + 513 dynamic rules), opt-in zero-token `Thinking` translation (Google Translate with redaction or local LibreTranslate), untouched native Antigravity dictation (`native` + 5 opt-in tweaks), standalone Recovery Center outside `app.asar`, and clean 1-command rollback.

<details>
<summary><strong>Details: privacy-redacted bug-report snapshot</strong></summary>

1. Open **Rudex Studio → Settings → System & Language**.
2. Click **Download Snapshot** (`.json`) or **Copy JSON** and attach it to an [Issue](https://github.com/Ivan0967pro/Rudex/issues).

Contains only version/patch metadata, window geometry, `changedFromDefaults`, widget/panel coordinates, `elementOverrides` audit, CSS tokens, and short error tails. Chat text/titles, drafts, media/base64, SSH hosts/IPs/keys, Android serials, emails, and tokens (`Bearer`, JWT, `sk-`, `gh*`, `AIza`, `ya29`, `xox*`, `AKIA`) are stripped and redacted.

</details>

---

## Screenshots

Unedited captures of **Rudex Studio** *(personal data redacted; `docs/screenshots/` is excluded from the release ZIP)*.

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
      <strong>Agent &amp; Modules</strong><br /><br />
      <img src="docs/screenshots/studio-persona.png" alt="Rudex Studio: Agent and Modules" />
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

<sub>On macOS, replace `Ctrl` with `Cmd` (`⌘`). Customize any binding (including single keys like `PageUp` / `F1–F24`) in **Settings → Shortcuts**.</sub>

---

## CLI & Uninstall

```bash
git clone https://github.com/Ivan0967pro/Rudex.git
cd Rudex
node skills/rudex/scripts/install.js --dry-run
```

- **Windows:** install via [Install-Rudex.cmd](Install-Rudex.cmd) or `powershell -ExecutionPolicy Bypass -File .\install.ps1 -RestartApp`; uninstall via [Uninstall-Rudex.cmd](Uninstall-Rudex.cmd) or `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall -RestartApp`.
- **macOS / Linux:** install via `chmod +x install.sh uninstall.sh && ./install.sh`; uninstall via `./uninstall.sh`.
- **Installer flags:** `--dry-run`, `--ui-only`, `--status`, `--plugin-only`, `--recovery-ui`, `--relaunch [--delay 5] [--resume-chat auto]`.
- **Uninstaller flags:** `--dry-run`, `--keep-plugin` *(revert only `app.asar`, keeping plugin files)*.

---

## Platform Support

| Module | Windows 10/11 | macOS | Linux |
| :--- | :---: | :---: | :---: |
| Rudex Studio, `EN ↔ RU` localization, 26 themes &amp; wallpapers | Full | Full | Full |
| Quota/TPS widgets, Live Edits, drafts, annotator &amp; ZIP export | Full | Full | Full |
| `rudex-phone` (Android ADB), `rudex-ssh` (VPS), `rudex-codex`, `rudex-edit` | Full | Full | Full |
| `rudex-pc` (desktop automation) | Full | Preview | Preview |

<sub>macOS and Linux use pure-Node [rudex-pc-unix.js](skills/rudex/pc-engine/rudex-pc-unix.js) (*preview*).</sub>

---

## Security & FAQ

Full threat model, allowlisted hosts, decoded `hooks.json` loader, and `SHA-256` verification details live in **[SECURITY.md](SECURITY.md)** and **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

<details>
<summary><strong>Network behavior &amp; idle auto-updates</strong></summary>

Zero telemetry or analytics — TPS metrics stay local. Thinking translation, closed-app quota notifications, and Google Fonts are off by default. Update checks query `Ivan0967pro/Rudex` release metadata on GitHub only; archives are verified against `SHA256SUMS.txt` with HTTPS host allowlisting and Zip-Slip / zip-bomb / symlink guards.

Under **Settings → System and language → Rudex updates**, optional idle auto-updates (OFF by default) stage verified stable releases only after 5 minutes of inactivity, 90 seconds with no active agents, and idle confirmation from every open window (no drafts or open Studio). Changes activate on the next normal launch.

</details>

<details>
<summary><strong>Why Windows SmartScreen may warn about <code>rudex-pc.exe</code></strong></summary>

`rudex-pc.exe` is unsigned and only runs on Windows if you manually enable **PC**. You can rebuild it locally from the open C# sources via [build.ps1](skills/rudex/pc-engine/src/build.ps1) and compare its `SHA-256` with the public [CI workflow](.github/workflows/ci.yml).

</details>

<details>
<summary><strong>How rollback works</strong></summary>

Before patching, the installer saves `app.asar.orig-<version>`. Uninstalling restores stock `app.asar`, removes `resources/app`, strips Rudex entries from `mcp_config.json`, removes plugin files/flags, and writes `rudex_uninstalled.flag` so auto-repatch stays disabled.

</details>

---

## What's New in v6.8.0

- **26 themes, White Antigravity palette & clear layer chips** — expanded from 19 to 26 presets in light/dark pairs (`Antigravity White` / `Dark`, `Mint`, `Clay`, `Sakura`, `Iris`, `Deep Ocean`, and more) with contrast checks and up to 30 saved settings presets; fixed labeled `Theme:` / `UI Style:` chips, exact filter counts, and restored the live UI Style preview stage.
- **Upgraded Rudex Studio window customization** — 8 Studio window styles (including `Antigravity White`, with adaptive styles syncing to all 26 themes), compact live mini-preview, opacity (`55–100%`), backdrop dim, uncapped blur (`0–32px`), sharp-to-rounded radius (`0–28px`), density, sidebar width, scoped window accent, font mode, header style, and motion toggle.
- **Redesigned Agent & Modules hub** — separated core section tabs from the `Modules` row, split **PC** and **Android (ADB)** into dedicated tabs, added collapsible capability disclosures across all 5 modules, and upgraded **Gemini ↔ Codex** collaboration (`gpt-6.3-astra`, resumable task threads, verified project file excerpts, recent dialogs in Studio).
- **Opt-in idle auto-updates & refreshed toasts** — safe idle auto-installer across all open windows, stepped update progress bar, preserved `SKILL.md.disabled` across in-place updates, and complete uninstall cleanup.
- **Measured speedups & full reliability audit (394/395 tests)** — `dom-translator` up to **34.7×** faster (`exactMap`-first + ancestor memoization), `telemetry-engine` cache hits **15.7×** faster (`0 qsa/tick`), `verifyJsFilesSyntax` **8.8×** faster, `theme-engine` **3×** fewer `gbcr` calls, `zip-builder` up to **3.1×** faster (Slim ZIP `< 2 MiB`), `saveStudioChats` **1.87×** faster; fixed P0 relaunch bugs (`ELECTRON_RUN_AS_NODE` leak & stale-meta `app.asar` deletion guard), JSON secret redaction in diagnostics, Studio closing/draft/preset bugs, multi-window telemetry, and MCP module fixes (including rebuilt `rudex-pc.exe`).

<details>
<summary><strong>Release history — see full notes on GitHub Releases</strong></summary>

Full changelogs for every release live on **[GitHub Releases](https://github.com/Ivan0967pro/Rudex/releases)**.

- **v6.7.0 — v6.7.1** — Antigravity `v2.43.0` support, post-update handover, narrow Split View fix, Windows 11 UI lag & Tools popover flicker fixes, `rudex-codex` bridge, and `guide.js`.
- **v6.6.0 — v6.6.2** — standalone Recovery Center outside `app.asar`, GitHub API 403 fallback, Gemini 4 `512K` context, 5-wave security & performance audit, standalone hotkeys (`PageUp`/`F1–F24`), and `• 0 TPS` fix.
- **v6.5.0** — autonomous live quota refresh with native spinner, “Download chat” in `⋮` menus, and `rudex-edit` video editing module.
- **v6.4.0 — v6.4.8** — Multi-VPS SSH fleet (`rudex-ssh`), Android ADB (`rudex-phone`), strict `0 MCP` defaults, diagnostic JSON snapshot, `SECURITY.md`, and cross-OS CI.
- **v4.4.0 — v6.3.3** — Rudex Studio, Canvas2D seasonal effects, 4 UI styles, live RPC quotas, Live Edits, per-chat drafts, screenshot annotator, AGY Workshop, zero-token thinking translator, and macOS/Linux support.

</details>

---

## Contributors & Credits

- **[Ivan0967pro](https://github.com/Ivan0967pro)** — creator, direction, and maintenance of Rudex.
- **[Max (@lenentwin)](https://github.com/lenentwin)** — author of [lenentwin/edit-skill](https://github.com/lenentwin/edit-skill) (MIT): video editing craft principles, 7-layer compositing architecture, Beatmap v2 spec, GLSL shaders, and core Remotion components adapted into `rudex-edit` (see [THIRD_PARTY_NOTICES.md](skills/rudex-edit/THIRD_PARTY_NOTICES.md)).

---

<sub>[MIT License](LICENSE) · Idea & direction: [Ivan0967pro](https://github.com/Ivan0967pro) · Video editing module credits: [lenentwin](https://github.com/lenentwin) · Code & audits with <strong>Gemini</strong> (Google Antigravity). Independent open-source project, not affiliated with Google LLC.</sub>
