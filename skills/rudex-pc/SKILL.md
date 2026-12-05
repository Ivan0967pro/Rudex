---
name: rudex-pc
description: >-
  Controls and inspects desktop applications across Windows, macOS, and Linux via
  the rudex_pc MCP server: smart-finds and launches apps/games/launchers (Start Menu,
  macOS /Applications, Linux .desktop, Steam, Prism/Modrinth, .exe tools) in the
  background without stealing mouse focus, observes/screenshots/OCRs windows, drives
  UI actions, routes personal Chrome/YouTube tasks in the background via
  chrome-devtools, and renders off-screen artwork in Paint/PNG. Activate BOTH when
  the user asks to open/control desktop apps, games, personal Chrome/YouTube,
  windows, processes, audio/clipboard, or Paint, AND proactively whenever building,
  debugging, patching, or verifying a local desktop GUI app (Python/Tkinter/PyQt,
  Electron, C#/WinForms/WPF, Qt, Tauri, native .exe tools) so you verify the live
  GUI window yourself instead of asking the user to test manually. Do NOT use for
  pure CLI/backend code edits (use edit_file/run_command) or anonymous web/localhost
  browser pages (use browser subagent).
---

# Rudex PC — Background-First Desktop Automation & Live GUI Verification (Windows · macOS · Linux)

> [!IMPORTANT]
> - **When to use `rudex_pc`:** (1) User asks to launch/control desktop apps, games, personal Chrome/YouTube, windows, processes, clipboard/audio, or MS Paint; **(2) You built, patched, or are debugging a local desktop GUI app (`.exe`, Python/Tkinter, Electron, Qt, WinForms/WPF, Tauri) and need to launch, screenshot, inspect UIA/OCR, or E2E-test its live window yourself** instead of guessing from CLI output or asking the user to click manually.
> - **Zero mouse/focus hijack by default:** Keep `background: true` (default) so the user's cursor and active window are never disturbed. Pass `background: false` (always with `hwnd` or `window`) ONLY when unfocused Electron/Canvas/3D-game input requires foreground focus or the user explicitly asks to show/watch a window.
> - **Lazy MCP schema rule:** Before your first `call_mcp_tool` with `ServerName: "rudex_pc"`, call `read_file` once on `<appDataDir>/mcp/rudex_pc/<ToolName>.json` (e.g. `desktop_windows.json`, `desktop_observe.json`, `desktop_run.json`, `desktop_paint.json`) to load its exact schema.

## Smart Task Routing & Fastest-Layer Priority (Zero Mouse Hijack)

Always pick the **fastest, lowest-friction layer** from top to bottom — **never** use mouse/GUI clicks for something a shell or file tool does in 10ms:

1. **Files, folders, renaming, moving, configs, archives, CLI tasks:**
   - Always use native `run_command` / `read_file` / `edit_file` / `write_file` (never click around File Explorer to rename a folder!).
2. **User's Personal Browser / YouTube ("открой YouTube и включи видео", "найди в моих рекомендациях видос про…", "в моём Chrome"):**
   - **First choice — `chrome-devtools` MCP (`--autoConnect`) in background:** operates directly inside the user's **real signed-in Chrome** (with their YouTube recommendations, cookies & adblock) **even while Chrome is minimized behind Telegram — 0% mouse/focus hijack!**
     - Use `new_page({ url: "https://www.youtube.com", background: true })` (or `list_pages` + `select_page`), then `take_snapshot` / `evaluate_script` to scan or scroll their personal feed, and `click` the matching video — never steals Telegram focus!
   - **Fallback if `chrome-devtools` cannot connect** (remote debugging isn't enabled in Chrome yet):
     - For a specific video/song/site: find the direct `https://www.youtube.com/watch?v=...` URL via `search_web` and launch it silently in the user's browser via `desktop_windows({ action: "launch", target: "<direct_url>", background: true })` (zero blind mouse clicks!).
     - For personal feed / logged-in pages (like *"мои рекомендации YouTube"*): briefly tell the user to open `chrome://inspect/#remote-debugging` in Chrome and toggle **Allow remote debugging for this browser instance** (1 click) so you can control their personal Chrome 100% in the background without touching their mouse.
3. **Anonymous Web Research / Checking Public Pages / Testing `localhost`:**
   - Use the built-in `browser` subagent (or `search_web`) so you don't clutter the user's personal Chrome tabs.
4. **Desktop GUI Apps Under Development/Test & Installed Apps/Games (`DePatch`, Tkinter/Qt/Electron/WinForms `.exe`, `Minecraft` → `Prism Launcher`, `Steam`, `Telegram`, `Paint`):**
   - Use `rudex_pc` (`desktop_windows` `launch` / `list` / `find_app`, `desktop_observe`, `desktop_run`, `desktop_paint`) with `background: true` (default) so newly launched windows stay tucked quietly behind the user's active window (`background_style: "behind"` default, or `"minimized"` if requested) while you inspect UIA/OCR/screenshots and click UIA controls in the background.
5. **Foreground Input Fallback (`background: false` with `hwnd` / `window`):**
   - **Last resort ONLY** when background UIA3/`PostMessage` cannot drive the target (e.g., typing/clicking inside an unfocused Electron/Chromium/custom-canvas widget with no UIA `Value`/`Invoke` pattern, 3D/DirectInput games, or when the user asks to show/fullscreen/watch live actions). Always bind `hwnd` or `window` so `rudex_pc` focuses that exact window and blocks input if another window occludes the target point.

## Background-First Architecture (Zero Mouse Hijack by Default)

- `desktop_observe` reads any window in the background via UIA3 + `PrintWindow` (even when covered by another window) without focusing it.
- `desktop_run` defaults to `background: true` (from user config): uses UIA3 patterns (`Invoke`, `Value`, `Toggle`, `Select`, `Expand`) and Win32 `PostMessage` clicks/typing/scrolling directly to the target window **without moving the user's mouse or stealing focus**. Pass `background: false` only if an app (e.g. a 3D game or non-UIA Chromium widget) explicitly requires physical foreground input.
- `desktop_paint` defaults to `mode: "background"`: renders the full painterly artwork or semantic vector drawing off-screen (~1s) and opens the finished artwork directly in Microsoft Paint **without ever touching the user's mouse**. Pass `mode: "live_strokes"` only if the user explicitly asks to watch physical animated brush strokes.

## Available MCP Tools (`ServerName: "rudex_pc"`)

1. **`desktop_run`** — Execute a semicolon-separated GUI DSL script with optional target binding (`window`/`hwnd`), `background` (default `true`, strictly zero mouse/focus hijack), and `after` verification in one call:
   - Parameters: `{ script, window?: string, hwnd?: number, background?: boolean, after?: "none"|"observe"|"colors"|"ocr"|"som"|"scan"|"screenshot"|"diff"|"snapshot", after_wait_ms?: number }`
   - Common verbs:
     - `switch "<window>"`, `open <app|path|url>`, `explorer <path>`, `select_file <path>`, `fill_dialog "<path>"`
     - `click_name "<label>"`, `click_id <id>`, `scroll_into_view <id>`, `click_ocr "<text>"`, `click x y`, `double_click x y`, `right_click x y`, `drag x1 y1 x2 y2`
     - `type "<text>" [clear] [enter]`, `keys "<text>" [enter]`, `hotkey Ctrl+L`, `scroll -8 [h|x y]`
     - `goto "<url>"`, `new_tab "<url>"`, `media <play|pause|next|prev|mute|vol_up|vol_down>`, `volume <0..100|+N|-N>`, `mute [on|off|toggle]`
     - `wait "<win>" [ms]`, `wait_ocr "<text>" [ms]`, `wait_settle [ms]`
   - In background mode (`background: true`), foreground-only physical actions (`drag`, `move`, `hold`, `game_click`, etc.) are safely refused with an actionable hint instead of hijacking the user's cursor.
2. **`desktop_observe`** — Inspect a window (including unfocused/covered windows) or system state via `view`:
   - `view: "uia"` (default): fast UIA3 element list with `[1..N]` IDs and coordinates (`window`, `hwnd`, `mode`, `filter`, `diff`, `sample_colors`, `max_elements`).
   - `view: "ocr"`: native WinRT RU/EN OCR with `[O1..On]` clickable IDs (`lang: "ru"|"en-US"`, optional `x, y, width, height`).
   - `view: "screenshot"`: clean JPEG screenshot by default (`som: false`, `grid: false`, `inline: false`). Pass `som: true` / `grid: true` only when coordinate overlays are needed; read the returned `path` via `read_file`.
   - `view: "crop"`: clean 1:1 zoomed region (`x, y, width, height`, background-safe when `hwnd` or `window` is passed; `grid: false` by default).
   - `view: "context"`: active window, open Explorer folders, clipboard, and Chrome CDP (`9222`) availability.
   - `view: "clipboard"`: full clipboard text, file list, or saved PNG path for clipboard images.
   - `view: "audio"`: master volume percentage and mute state.
   - `view: "system"`: RAM, CPU cores, battery, fixed drives, and monitors with per-monitor DPI.
   - `view: "snapshot"`: visible windows list + active window UIA + preview.
3. **`desktop_windows`** — Smart app/game launcher + windows, displays, clipboard, audio & processes manager:
   - `{ action: "list"|"find_app"|"launch"|"processes"|"kill_process"|"focus"|"minimize"|"maximize"|"restore"|"close"|"move"|"snap"|"monitors"|"clipboard"|"audio", window?, hwnd?, pid?, target?, args?, limit?, background?, background_style?: "behind"|"minimized", side?: "left"|"right"|"top"|"bottom"|"top-left"|"top-right"|"bottom-left"|"bottom-right"|"center"|"maximize", monitor?: number, text?: string, clear?: boolean, volume?: number, mute?: boolean, toggle_mute?: boolean }`
   - Prefer `desktop_windows({ action: "launch", target: "<app or game name>" })` to open any Windows app/game: it resolves Start Menu shortcuts, `%LOCALAPPDATA%\Programs`, Registry, Steam libraries, and alternative launchers (e.g., `"Minecraft"` → `Prism Launcher` / `Modrinth` / `MultiMC` / `CurseForge` / `Minecraft Launcher`). Use `action: "find_app"` to inspect candidates first.
4. **`desktop_paint`** — Draw or paint in Windows 11 Microsoft Paint:
   - `{ action: "paint"|"status"|"preview"|"inspect"|"clear"|"setup"|"draw", mode?: "auto"|"background"|"live_strokes", image_path?, style?, detail?, palette_size?, width?, height?, open_in_paint?, clear?, commands? }`
   - For MS Paint workflows, read [paint-studio.md](references/paint-studio.md).
5. **`desktop_shell`** *(disabled by default; only exposed when the user explicitly sets `"allowHostShell": true` in `%APPDATA%\Antigravity\rudex_pc_config.json`)* — Run unsandboxed Windows PowerShell commands outside the IDE sandbox when requested.

## Best Practices

- Load `<appDataDir>/mcp/rudex_pc/<ToolName>.json` via `read_file` once before calling `call_mcp_tool` (`ServerName: "rudex_pc"`).
- Prefer `desktop_observe` (`view: "uia"` or `"ocr"`) before clicking, or chain actions + verification in one call via `desktop_run` with `after: "observe"|"ocr"|"screenshot"`, `wait "<win>"`, `wait_ocr "<text>"`, or `wait_settle` — **never** spin `Start-Sleep` loops in `run_command` to wait on GUI windows.
- **Never send stale raw `click x y` to live/messaging apps (e.g. Telegram, Discord):** the user may switch chats while you work. Prefer `click_ocr "<text>"` or `click_name "<label>"` (which safely fails instead of clicking a wrong chat/message), or re-verify the window with `desktop_observe` immediately before clicking.
- Leave `inline: false`, `som: false`, and `grid: false` (defaults) for `screenshot`/`crop` unless you specifically need an overlay — read the returned `path` directly with `read_file`.
- Keep `background: true` (default) so the user can keep using their mouse freely while you work in a target window; only pass `background: false` (with `hwnd`/`window` bound!) if the user asked to show/fullscreen it or an Electron/Canvas/game surface ignored background input.
- Always verify live GUI state after changes before declaring completion; never ask the user to manually open/click a local desktop GUI app you can verify yourself via `rudex_pc`.
- If `rudex_pc` returns that PC Control is disabled, ask the user to enable it in **Rudex Studio → Управление ПК** (takes effect immediately; if `rudex_pc` is not mounted at all, enable it and restart Antigravity).
