---
name: rudex
description: >-
  Installs, updates, checks, or uninstalls Rudex (Russian UI, themes, voice,
  live edits, quota monitor, background PC Control, Android ADB control, and
  multi-VPS SSH fleet) in local Google Antigravity. Use ONLY when the user
  explicitly asks to install, update, check, or remove Rudex / Russian UI.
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
  - `--dry-run` — preview planned uninstall actions without modifying files or stopping processes (`STATUS=DRY_RUN_OK`).
  - `--keep-plugin` — revert UI/patches to English while keeping the plugin files.
  - `--relaunch --delay 5` — schedule a safe detached restart **from memory** right after removal finishes (use only as the final tool call if the user asked to restart Antigravity too).
- Once stdout reports `STATUS=RESTORED_ENGLISH` (or `STATUS=RESOURCES_RESTORED`), **stop immediately** with no extra follow-up verification commands and tell the user in 1–2 sentences that Rudex is removed (and to restart Antigravity once if `--relaunch` was not requested). Investigate further only if `STATUS=ERROR` or the file path does not exist.

## Restart Handling

**Never kill `Antigravity` synchronously in the middle of work** (while installing, editing, or verifying) — doing so terminates the host process immediately and aborts the active command before the reply is sent.

Always finish all file changes, installation, and verification first:

- **If the user asked to restart Antigravity (or you need a reload to finish applying updates they requested):** as the **final tool call** right before your brief closing reply (after edits, installation, and verification are done), use the built-in detached delayed relauncher (cross-platform Windows / macOS / Linux; waits 5 s by default so your reply flushes before exit). Inside the Rudex repository checkout you may substitute the relative path `skills/rudex/scripts/install.js`:
  ```powershell
  # Windows (PowerShell) — restart standalone
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --relaunch --delay 5
  # Windows (PowerShell) — install + restart in one step (handles STATUS=LOCKED_NEEDS_ACTIVATOR automatically)
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --install --relaunch --delay 5
  ```
  ```bash
  # macOS / Linux — restart standalone
  node "$HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/install.js" --relaunch --delay 5
  # macOS / Linux — install + restart in one step
  node "$HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/install.js" --install --relaunch --delay 5
  ```
- **Returning straight to the same chat (agent's discretion):** append `--resume-chat auto` (reads `ANTIGRAVITY_CONVERSATION_ID`, or pass an explicit UUID `--resume-chat <id>`) whenever reopening this active thread makes sense (for example, continuing a task or reporting results right after reload). Omit `--resume-chat` if starting on the default screen is cleaner. It writes a single-use, short-lived (2 min TTL) resume marker and automatically cancels if the user clicks or types first.
- **If the user did NOT ask to restart:** leave the running window open and tell them how to apply the restart when ready (for `STATUS=LOCKED_NEEDS_ACTIVATOR`, print a 1-line command such as `cmd /c "<ACTIVATOR_PATH>"`).

## Quick Commands

Use the canonical installed paths below (`$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\...` on Windows PowerShell, `$HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/...` on macOS/Linux). Inside a local Rudex repository checkout, use the relative `skills/rudex/scripts/install.js` and `skills/rudex/scripts/uninstall.js` paths instead:

- **Install / Update:**
  ```powershell
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js"
  ```
  ```bash
  node "$HOME/.gemini/config/plugins/rudex/skills/rudex/scripts/install.js"
  ```
- **Verify patch targets without modifying files:**
  ```powershell
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --dry-run
  ```
- **Check installation status / diagnostics / plugin-only / UI-only / cache cleanup / standalone recovery & self-update** (`--check` and `--status` are aliases):
  ```powershell
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --check
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --status
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --plugin-only
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --ui-only
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --diagnostics
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --clean-cache
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --check-update
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\install.js" --self-update --relaunch --delay 5 --resume-chat auto
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\rudex-recovery.js" --ui
  ```
- **Uninstall preview or clean removal** (removes UI + plugin/skill + `plugin_data/rudex` by default; pass `--dry-run` to inspect planned actions safely, `--keep-plugin` for UI-only rollback, or `--resources-only`; `--remove-plugin` kept as alias):
  ```powershell
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\uninstall.js" --dry-run
  node "$env:USERPROFILE\.gemini\config\plugins\rudex\skills\rudex\scripts\uninstall.js"
  ```

## Output Handling

- `STATUS=ACTIVATED`: Applied immediately. If the user requested a restart, trigger the detached delayed restart described above as the last tool call; otherwise tell the user to restart Antigravity once.
- `STATUS=LOCKED_NEEDS_ACTIVATOR`: If the user requested a restart, run `cmd.exe /c "<ACTIVATOR_PATH>"` via a detached 4–6 s delayed helper as the last tool call. Otherwise note that clicking a `file://` `.cmd` link inside Antigravity opens it in the editor instead of executing it, give the user a 1-line command to paste in `Win+R` or PowerShell (e.g. `cmd /c "<ACTIVATOR_PATH>"`), and explain that closing Antigravity and running the script removes the locked stock `app.asar` and restarts into Rudex.
- `STATUS=PLUGIN_ONLY`: Completed `--plugin-only` sync of skills/hooks/MCP without modifying `app.asar`.
- `STATUS=PLUGIN_ONLY_LEGACY_SHELL`: Legacy Antigravity shell detected without `dist/main.js`; stock `app.asar` kept untouched and only skills/hooks/MCP plugin were synced.
- `STATUS=SKIPPED_UNINSTALLED`: Auto-install/repatch skipped because an uninstall tombstone is present (run with `--clear-tombstone` if the user explicitly wants to reinstall).
- `STATUS=DIAGNOSTICS_OK`: Completed `--diagnostics` (or `--clean-cache`) successfully.
- `STATUS=DRY_RUN_OK`: `uninstall.js --dry-run` completed with no files modified and no processes terminated.
- `STATUS=ERROR`: Inspect stderr and report the exact cause.

## Key Features Included

- **Russian UI & Thinking Translator:** Instant RU/EN toggle (`Ctrl+Alt+L`), Studio panel (`Ctrl+Alt+P`), live thinking/work-log translation.
- **Enhanced Voice Dictation:** Always uses stock Antigravity `native` dictation (`voiceSchemaV4`) with zero host flag overrides; 5 independent opt-in helpers (verbatim anti-rewrite/censorship guard, fast finalize, language hints, recording timer pill, and IT-term auto-cleanup) stay clickable in Rudex Studio and default to off.
- **Themes, Widgets, Live Edits & Diagnostic Snapshot:** 19 themes, Claude/Codex/OpenCode UI styles, wallpapers, Element Inspector («Прицел»), Split View-aware HUD widgets for TPS and quotas, chat drafts/history, inline Live Edits, AGY Workshop, and 1-click sanitized JSON diagnostic snapshot export/copy in **Settings → Language & System**.
- **Cross-Platform Optional MCP Bridges:** Background PC Control (`rudex_pc`), persistent Android ADB control (`rudex_phone`, toggleable under **ПК и ADB**), and multi-VPS SSH fleet management (`rudex_ssh`, with password/askpass, `RDXVPS1:` pairing, and SSH key onboarding). Load `<appDataDir>/mcp/<server>/<ToolName>.json` via `read_file` before calling.
