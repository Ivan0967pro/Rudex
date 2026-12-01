---
name: rudex-pc
description: >-
  Controls desktop applications across Windows, macOS, and Linux: smart-finds
  and launches installed apps/games/launchers (Start Menu, macOS /Applications,
  Linux .desktop, Steam, Minecraft/Prism/Modrinth, etc.) in the background
  without stealing the mouse, routes personal browser/YouTube tasks into the
  user's real Chrome in the background via chrome-devtools, manages windows and
  processes, and renders off-screen artwork in Paint/PNG via the rudex_pc MCP
  server. Use ONLY when the user explicitly asks to open/launch or interact with
  desktop apps/games, their personal browser/YouTube (my recommendations, play
  video for me), GUI windows, processes, mouse/keyboard actions, or draw in
  Paint. Do NOT use for coding, file edits, terminal commands (use run_command),
  or anonymous web research/localhost testing (use the built-in browser subagent).
---

# Rudex PC — Cross-Platform Background-First Desktop & Personal Browser Automation (Windows · macOS · Linux)

> [!IMPORTANT]
> Only use `rudex_pc` tools when the user explicitly asks to launch/control desktop apps, games, windows, processes, or MS Paint on their PC. Never use it for normal coding tasks or file edits.
> **NEVER steal the user's physical mouse or foreground focus** unless the user explicitly asks to show/fullscreen a window or watch live physical cursor actions!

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
4. **Windows Desktop Apps, Games & Launchers (`Minecraft` → `Prism Launcher`, `Steam`, `Telegram`, `Discord`, `Paint`):**
   - Use `rudex_pc` (`desktop_windows` `launch` / `find_app`, `desktop_observe`, `desktop_run`, `desktop_paint`) with `background: true` (default) so newly launched windows stay tucked quietly behind the user's active window (`background_style: "behind"` default, or `"minimized"` if requested) instead of jumping over Telegram.
5. **Physical Mouse / Keyboard (`background: false` or `desktop_windows({ action: "focus" })`):**
   - **Last resort ONLY** when no command, CDP, or background UIA3 layer can reach the target (e.g., walking/playing inside Minecraft or a 3D/DirectInput game, or when the user explicitly asks to show/fullscreen a window or watch live brush strokes).

## Background-First Architecture (Zero Mouse Hijack by Default)

- `desktop_observe` reads any window in the background via UIA3 + `PrintWindow` (even when covered by another window) without focusing it.
- `desktop_run` defaults to `background: true` (from user config): uses UIA3 patterns (`Invoke`, `Value`, `Toggle`, `Select`, `Expand`) and Win32 `PostMessage` clicks/typing/scrolling directly to the target window **without moving the user's mouse or stealing focus**. Pass `background: false` only if an app (e.g. a 3D game or non-UIA Chromium widget) explicitly requires physical foreground input.
- `desktop_paint` defaults to `mode: "background"`: renders the full painterly artwork or semantic vector drawing off-screen (~1s) and opens the finished artwork directly in Microsoft Paint **without ever touching the user's mouse**. Pass `mode: "live_strokes"` only if the user explicitly asks to watch physical animated brush strokes.

## Available MCP Tools (`ServerName: "rudex_pc"`)

1. **`desktop_run`** — Execute a semicolon-separated GUI DSL script with optional `background` and `after` verification in the same call:
   - Parameters: `{ script, background?: boolean, after?: "none"|"observe"|"colors"|"ocr"|"som"|"scan"|"screenshot"|"diff"|"snapshot", after_wait_ms?: number, hud?: boolean }`
   - Common verbs:
     - `switch "<window>"`, `open <app|path|url>`, `explorer <path>`, `select_file <path>`
     - `click_name "<label>"`, `click_id <id>`, `click_ocr "<text>"`, `click x y`, `double_click x y`, `right_click x y`, `drag x1 y1 x2 y2`
     - `type "<text>" [clear] [enter]`, `keys "<text>" [enter]`, `hotkey Ctrl+L`, `scroll -8`
     - `goto "<url>"`, `new_tab "<url>"`, `media <play|pause|next|prev|mute|vol_up|vol_down>`
     - `wait "<win>" [ms]`, `wait_ocr "<text>" [ms]`, `wait_settle [ms]`
2. **`desktop_observe`** — Inspect a window (including unfocused/covered windows) or screen region via `view`:
   - `view: "uia"` (default): fast UIA3 element list with `[1..N]` IDs and coordinates (`window`, `hwnd`, `mode`, `filter`, `diff`, `sample_colors`, `max_elements`).
   - `view: "ocr"`: native WinRT RU/EN OCR with `[O1..On]` clickable IDs (`lang: "ru"|"en-US"`, optional `x, y, width, height`).
   - `view: "screenshot"`: JPEG screenshot with optional Set-of-Mark badges (`som`, `grid`, `full_screen`, `inline`).
   - `view: "crop"`: 1:1 zoomed region (`x, y, width, height`).
   - `view: "context"`: active window, open Explorer folders, clipboard.
   - `view: "snapshot"`: visible windows list + active window UIA + preview.
3. **`desktop_windows`** — Smart app/game launcher + windows & processes manager:
   - `{ action: "list"|"find_app"|"launch"|"processes"|"kill_process"|"focus"|"minimize"|"maximize"|"restore"|"close"|"move", window?, hwnd?, pid?, target?, args?, limit?, background?, background_style?: "behind"|"minimized" }`
   - Prefer `desktop_windows({ action: "launch", target: "<app or game name>" })` to open any Windows app/game: it automatically resolves Start Menu shortcuts, `%LOCALAPPDATA%\Programs`, Registry, Steam libraries, and alternative launchers (e.g., `"Minecraft"` → `Prism Launcher` / `Modrinth` / `MultiMC` / `CurseForge` / `Minecraft Launcher`). Use `action: "find_app"` to inspect candidates first.
4. **`desktop_paint`** — Draw or paint in Windows 11 Microsoft Paint:
   - `{ action: "paint"|"status"|"preview"|"inspect"|"clear"|"setup"|"draw", mode?: "auto"|"background"|"live_strokes", image_path?, style?, detail?, palette_size?, width?, height?, open_in_paint?, clear?, commands? }`
   - For detailed MS Paint workflows, read [paint-studio.md](references/paint-studio.md).
5. **`desktop_shell`** *(optional, only exposed when the user explicitly enables Host PowerShell in Rudex Studio → Управление ПК)* — Run unsandboxed Windows PowerShell commands outside the IDE sandbox when requested.

## Best Practices

- Prefer `desktop_observe` (`view: "uia"` or `"ocr"`) before clicking blindly, or chain actions with `desktop_run` + `after: "observe"`.
- Keep `background: true` (default) so the user can keep using their mouse freely while you work in a target window; only pass `background: false` or call `desktop_windows({ action: "focus" })` if the user asked to show/fullscreen it or background input had no effect.
- Always check the result of each step before declaring completion; do not invent element coordinates.
- If `rudex_pc` returns that PC Control is disabled, ask the user to enable it in **Rudex Studio → Управление ПК** (re-enabling takes effect immediately once the server is running; if `rudex_pc` is not listed at all, enable it and restart Antigravity).
