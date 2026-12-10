---
name: rudex
description: >-
  Installs, updates, checks, or uninstalls Rudex (Russian UI, themes, voice,
  live edits, quota monitor, background PC Control) in local Google
  Antigravity. Use ONLY when the user explicitly asks to install, update,
  check, or remove Rudex / Russian UI.
---

# Rudex for Google Antigravity

## Fast Uninstall (1-Step)

When the user asks to **remove / uninstall Rudex** (or the Rudex skill / Russian UI) from Antigravity, do **NOT** search the filesystem, read plugin files, inspect `resources/app`, manually edit `mcp_config.json` / `hooks.json`, delete folders by hand, or kill `Antigravity` synchronously. Run **one** command immediately using the canonical absolute path (`uninstall.js` already restores stock `app.asar`, cleans runtime/voice flags, rewrites `chrome-devtools` in `mcp_config.json`, removes `rudex_pc`/`rudex_ssh`/`rudex_phone` entries and cached schemas, stops Rudex helper processes safely, removes `plugins/rudex` + `plugin_data/rudex`, and writes uninstall tombstones):

- **Windows (PowerShell):**
  ```powershell
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\uninstall.js"
  ```
- **macOS / Linux:**
  ```bash
  node "$HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/uninstall.js"
  ```
- Optional flags (append only when the user asks):
  - `--keep-plugin` — revert UI/patches to English while keeping the plugin files.
  - `--relaunch --delay 5` — schedule a safe detached restart **from memory** right after removal finishes (use only as the final tool call if the user asked to restart Antigravity too).
- Once stdout reports `STATUS=RESTORED_ENGLISH` (or `STATUS=RESOURCES_RESTORED`), **stop immediately** with no extra follow-up verification commands and tell the user in 1–2 sentences that Rudex is removed (and to restart Antigravity once if `--relaunch` was not requested). Investigate further only if `STATUS=ERROR` or the file path does not exist.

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
- **Enhanced Voice Dictation:** Always uses stock Antigravity `native` dictation (`voiceSchemaV4`) with zero host flag overrides; 5 independent opt-in helpers (verbatim anti-rewrite/censorship guard, fast finalize, language hints, recording timer pill, and IT-term auto-cleanup) stay clickable in Rudex Studio and default to off.
- **Themes, Widgets, Live Edits & Diagnostic Snapshot:** 19 themes, Claude/Codex/OpenCode UI styles, wallpapers, Element Inspector («Прицел»), Split View-aware HUD widgets for TPS and quotas, chat drafts/history, inline Live Edits, AGY Workshop, and 1-click sanitized JSON diagnostic snapshot export/copy in **Settings → Language & System**.
- **Cross-Platform Optional MCP Bridges:** Background PC Control (`rudex_pc`), persistent Android ADB control (`rudex_phone`, toggleable under **ПК и ADB**), and multi-VPS SSH fleet management (`rudex_ssh`, with password/askpass, `RDXVPS1:` pairing, and SSH key onboarding). Load `<appDataDir>/mcp/<server>/<ToolName>.json` via `read_file` before calling.
