---
name: rudex
description: >-
  Installs, updates, checks, or uninstalls Rudex (Russian UI, themes, voice,
  live edits, quota monitor, background PC Control) in local Google
  Antigravity. Use ONLY when the user explicitly asks to install, update,
  check, or remove Rudex / Russian UI.
---

# Rudex for Google Antigravity

## Critical Safety Rule

**NEVER kill or terminate `Antigravity.exe` during an agent turn.** Terminating the host process aborts the active conversation before you can reply.

When `app.asar` is locked by a running Antigravity instance, `install.js` writes a standalone one-click activator script and prints `STATUS=LOCKED_NEEDS_ACTIVATOR` + `ACTIVATOR_PATH=<path>`. Give the user a 1-line command (e.g. `cmd /c "<ACTIVATOR_PATH>"`) to run in `Win+R` or PowerShell so they can restart and apply the update safely.

## Quick Commands

Run from the Rudex plugin/repository root (or resolve `install.js` relative to this skill's `scripts/` directory):

- **Install / Update:**
  ```bash
  node skills/rudex/scripts/install.js
  ```
- **Verify patch targets without modifying files:**
  ```bash
  node skills/rudex/scripts/install.js --dry-run
  ```
- **Check installation status / diagnostics / plugin-only / cache cleanup:**
  ```bash
  node skills/rudex/scripts/install.js --check
  node skills/rudex/scripts/install.js --status
  node skills/rudex/scripts/install.js --plugin-only
  node skills/rudex/scripts/install.js --diagnostics
  node skills/rudex/scripts/install.js --clean-cache
  ```
- **Uninstall cleanly (removes UI + plugin/skill + `plugin_data/rudex` by default; pass `--keep-plugin` for UI-only rollback or `--resources-only`; `--remove-plugin` kept as alias):**
  ```bash
  node skills/rudex/scripts/uninstall.js
  ```
- **Publish a verified GitHub Release (`git push` + tag + `rudex-vX.Y.Z.zip` + `SHA256SUMS.txt`):**
  ```bash
  node skills/rudex/scripts/release.js --dry-run
  node skills/rudex/scripts/release.js
  ```
  > **Important:** Rudex's built-in updater checks GitHub Releases (`/releases/latest`) first. Whenever the user asks to push or publish a Rudex update to Git/GitHub, **always** publish the full GitHub Release via `release.js` (not just `git push origin main`) and verify `gh release list` / `checkRemoteRelease`.

## Output Handling

- `STATUS=ACTIVATED`: Applied immediately. Tell the user to restart Antigravity once.
- `STATUS=LOCKED_NEEDS_ACTIVATOR`: Clicking a `file://` `.cmd` link inside Antigravity opens it in the editor instead of executing it. Read `ACTIVATOR_PATH=...` and give the user a 1-line command to paste in `Win+R` or PowerShell (e.g. `cmd /c "<ACTIVATOR_PATH>"`), plus explain that closing Antigravity and running the script removes the locked stock `app.asar` and restarts into Rudex.
- `STATUS=PLUGIN_ONLY_LEGACY_SHELL`: Legacy Antigravity shell detected without `dist/main.js`; stock `app.asar` kept untouched and only skills/hooks/MCP plugin were synced.
- `STATUS=ERROR`: Inspect stderr and report the exact cause.

## Key Features Included

- **Russian UI & Thinking Translator:** Instant RU/EN toggle (`Ctrl+Alt+L`), Studio panel (`Ctrl+Alt+P`), live thinking/work-log translation.
- **Enhanced Voice Dictation:** Enables Antigravity speech-to-text (`dictation_stt`) by default with explicit RU/EN `languageCodes`, Windows WASAPI latency fix, 40 ms DSP AudioWorklet, and live recording timer (can switch to native waveform messages `voice_memo` or stock `native` anytime).
- **Themes, Widgets, Live Edits & Workshop:** Custom themes, quota capsule, chat drafts/history, inline live edits, and AGY Workshop.
- **Cross-Platform Background PC Control (`rudex-pc`):** Windows (`rudex-pc.exe` v6.3.0), macOS & Linux (`rudex-pc-unix.js` v6.3.0, preview/experimental) lazy MCP server (`ServerName: "rudex_pc"`: `desktop_windows`, `desktop_observe`, `desktop_run`, `desktop_paint`, plus opt-in Windows-only `desktop_shell` when `allowHostShell: true`; load `<appDataDir>/mcp/rudex_pc/<ToolName>.json` via `read_file` before calling). Enabled by default in background mode (zero mouse/focus hijack) for desktop automation and live E2E verification of local GUI apps; toggle anytime in **Rudex Studio → Агент → Управление ПК**.
