---
name: rudex
description: >-
  Installs, updates, checks, or uninstalls Rudex (Russian UI, themes, 1-click
  saved presets, stock-compatible voice dictation, live edits, exact
  quota monitor, and cross-platform background PC Control on Windows/macOS/Linux)
  in the local Google Antigravity desktop application. Use ONLY when the user
  explicitly asks to install, reinstall, update, check, or remove Rudex or the
  Russian UI localization.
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
- **Check installation status:**
  ```bash
  node skills/rudex/scripts/install.js --check
  ```
- **Uninstall cleanly:**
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
- `STATUS=ERROR`: Inspect stderr and report the exact cause.

## Key Features Included

- **Russian UI & Thinking Translator:** Instant RU/EN toggle (`Ctrl+Alt+L`), Studio panel (`Ctrl+Alt+P`), live thinking/work-log translation.
- **Enhanced Voice Dictation:** Enables Antigravity speech-to-text (`dictation_stt`) by default with explicit RU/EN `languageCodes`, Windows WASAPI latency fix, 40 ms DSP AudioWorklet, and live recording timer (can switch to stock `native` or local `audio_clip` anytime).
- **Themes, Widgets, Live Edits & Workshop:** Custom themes, quota capsule, chat drafts/history, inline live edits, and AGY Workshop.
- **Cross-Platform Background PC Control (`rudex-pc`):** Windows (`rudex-pc.exe`), macOS & Linux (`rudex-pc-unix.js`) lazy MCP server (`ServerName: "rudex_pc"`: `desktop_windows`, `desktop_observe`, `desktop_run`, `desktop_paint`; load `<appDataDir>/mcp/rudex_pc/<ToolName>.json` via `read_file` before calling). Enabled by default in background mode (zero mouse/focus hijack) for desktop automation and live E2E verification of local GUI apps; toggle anytime in **Rudex Studio → Управление ПК**.
