---
name: rudex
description: >-
  Installs, updates, checks, or uninstalls Rudex (Russian UI, themes, voice,
  live edits, quota monitor, background PC Control) in local Google
  Antigravity. Use ONLY when the user explicitly asks to install, update,
  check, or remove Rudex / Russian UI.
---

# Rudex for Google Antigravity

## Restart Handling

**Never kill `Antigravity` synchronously in the middle of work** (while installing, editing, or verifying) — doing so terminates the host process immediately and aborts the active command before the reply is sent.

Always finish all file changes, installation, and verification first:

- **If the user asked to restart Antigravity (or you need a reload to finish applying updates they requested):** as the **final tool call** right before your brief closing reply (after edits, installation, and verification are done), use the built-in detached delayed relauncher (cross-platform Windows / macOS / Linux; waits 5 s by default so your reply flushes before exit):
  ```bash
  # Restart standalone
  node skills/rudex/scripts/install.js --relaunch --delay 5
  # Install + restart in one step (also handles STATUS=LOCKED_NEEDS_ACTIVATOR automatically)
  node skills/rudex/scripts/install.js --install --relaunch --delay 5
  ```
- **Returning straight to the same chat (agent's discretion):** append `--resume-chat auto` (reads `ANTIGRAVITY_CONVERSATION_ID`, or pass an explicit UUID `--resume-chat <id>`) whenever reopening this active thread makes sense (for example, continuing a task or reporting results right after reload). Omit `--resume-chat` if starting on the default screen is cleaner. It writes a single-use, short-lived (2 min TTL) resume marker and automatically cancels if the user clicks or types first.
- **If the user did NOT ask to restart:** leave the running window open and tell them how to apply the restart when ready (for `STATUS=LOCKED_NEEDS_ACTIVATOR`, print a 1-line command such as `cmd /c "<ACTIVATOR_PATH>"`).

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

- `STATUS=ACTIVATED`: Applied immediately. If the user requested a restart, trigger the detached delayed restart described above as the last tool call; otherwise tell the user to restart Antigravity once.
- `STATUS=LOCKED_NEEDS_ACTIVATOR`: If the user requested a restart, run `cmd.exe /c "<ACTIVATOR_PATH>"` via a detached 4–6 s delayed helper as the last tool call. Otherwise note that clicking a `file://` `.cmd` link inside Antigravity opens it in the editor instead of executing it, give the user a 1-line command to paste in `Win+R` or PowerShell (e.g. `cmd /c "<ACTIVATOR_PATH>"`), and explain that closing Antigravity and running the script removes the locked stock `app.asar` and restarts into Rudex.
- `STATUS=PLUGIN_ONLY_LEGACY_SHELL`: Legacy Antigravity shell detected without `dist/main.js`; stock `app.asar` kept untouched and only skills/hooks/MCP plugin were synced.
- `STATUS=ERROR`: Inspect stderr and report the exact cause.

## Key Features Included

- **Russian UI & Thinking Translator:** Instant RU/EN toggle (`Ctrl+Alt+L`), Studio panel (`Ctrl+Alt+P`), live thinking/work-log translation.
- **Enhanced Voice Dictation:** Enables Antigravity speech-to-text (`dictation_stt`) by default with explicit RU/EN `languageCodes`, Windows WASAPI latency fix, 40 ms DSP AudioWorklet, and live recording timer (can switch to native waveform messages `voice_memo` or stock `native` anytime).
- **Themes, Widgets, Live Edits & Workshop:** Custom themes, quota capsule, chat drafts/history, inline live edits, and AGY Workshop.
- **Cross-Platform Background PC Control (`rudex-pc`):** Windows (`rudex-pc.exe` v6.3.0), macOS & Linux (`rudex-pc-unix.js` v6.3.0, preview/experimental) lazy MCP server (`ServerName: "rudex_pc"`: `desktop_windows`, `desktop_observe`, `desktop_run`, `desktop_paint`, plus opt-in Windows-only `desktop_shell` when `allowHostShell: true`; load `<appDataDir>/mcp/rudex_pc/<ToolName>.json` via `read_file` before calling). Enabled by default in background mode (zero mouse/focus hijack) for desktop automation and live E2E verification of local GUI apps; toggle anytime in **Rudex Studio → Агент → ПК и ADB**.
