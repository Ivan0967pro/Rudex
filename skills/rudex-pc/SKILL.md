---
name: rudex-pc
description: >-
  Background-first desktop control & live GUI verification (Windows/macOS/Linux)
  via rudex_pc MCP: apps/games, UIA/OCR/screenshots, windows/clipboard/audio, MS
  Paint/editors, and optional CapCut/AE export. Use ONLY for desktop apps, Paint,
  explicit personal Chrome/YouTube, CapCut/AE export, or local desktop GUI tests.
  Never use for CLI/code tasks, standalone image generation, custom 2D/3D
  animations/video code, or localhost/file:// web previews.
---

# Rudex PC — Background-First Desktop Automation & Live GUI Verification (Windows · macOS · Linux)

> [!IMPORTANT]
> **Strict Supplement Rule — Never Override Native Capabilities:**
> - **Files, folders, code, git, builds, scripts, media processing (`ffmpeg`, Python, Node, WebGL/Canvas):** use native `run_command` / `read_file` / `edit_file` / `write_file`.
> - **Standalone art/images in chat:** use the built-in `image-generator` subagent directly. Only call `desktop_paint` when the user actually wants to open/paint inside **MS Paint** or another desktop graphics app (`target_app`), watch live brush strokes, or needs fast zero-dependency region/layer compositing.
> - **2D/3D animations, shaders, and video edits:** write real custom code freely (WebGL2/HTML5 Canvas/Python/ffmpeg, mesh/puppet-pin deformation, shaders, `image-generator`). Never downgrade to rigid sprite-shaking templates.
> - **Public web research & `localhost`/`127.0.0.1`/`file://` previews:** use the built-in isolated `browser` subagent (or `search_web`). Use `chrome-devtools` MCP **ONLY** when the user explicitly asks to act inside their personal Chrome profile (e.g. YouTube, personal logged-in tabs).
> - **Zero mouse/focus hijack by default:** keep `background: true` (default). Pass `background: false` (always with `hwnd` or `window` bound) ONLY as a last resort when an unfocused Electron/Canvas/3D-game surface ignores background input or the user asks to watch live actions.
> - **Lazy MCP schema rule:** read `<appDataDir>/mcp/rudex_pc/<ToolName>.json` once via `read_file` before your first `call_mcp_tool` to `ServerName: "rudex_pc"`.

## When to Use `rudex_pc`

1. **Desktop apps, games & OS state** (Telegram, Steam, Minecraft/Prism Launcher, Spotify, system audio/volume, clipboard images/files, monitors, window tiling/focus).
2. **Live GUI verification of local desktop apps you built/edited** (`.exe`, Python/Tkinter, Qt, Electron, WinForms/WPF, Tauri): launch in background, inspect UIA/OCR/screenshot, and verify live behavior yourself.
3. **Personal Chrome / YouTube on explicit user request:**
   - First choice: `chrome-devtools` MCP (`--autoConnect`) in background (`new_page({ url, background: true })` / `list_pages` + `take_snapshot` / `click`) — 0% mouse/focus hijack.
   - Fallback if Chrome remote debugging is off: find the direct URL via `search_web` and open quietly via `desktop_windows({ action: "launch", target: "<url>", background: true })`, or tell the user to toggle `chrome://inspect/#remote-debugging` (1 click) for logged-in personal feeds.
4. **MS Paint / desktop graphics editors (`desktop_paint`):** read [paint-studio.md](references/paint-studio.md) only when targeting MS Paint / Krita / Photoshop / GIMP or using `desktop_paint` `composite`.
5. **Optional CapCut / After Effects export & beat helper (`scripts/rudex-motion.js`):** read [motion-studio.md](references/motion-studio.md) only when exporting a CapCut Desktop draft / After Effects `.jsx` project, or if you want a quick zero-dep CLI beat/BPM extractor (`analyze-audio`).

## Available MCP Tools (`ServerName: "rudex_pc"`)

- **`desktop_observe`** — Background window/OS inspection without stealing focus (`view: "uia"|"ocr"|"screenshot"|"crop"|"context"|"clipboard"|"audio"|"system"|"snapshot"`). Leave `inline: false`, `som: false`, `grid: false` by default and inspect returned screenshot paths via `read_file`.
- **`desktop_run`** — Semicolon-separated GUI DSL script (`background: true` default via UIA3 + Win32 `PostMessage`, plus optional `after` verification). Supports `switch`, `open`, `click_name`, `click_id`, `click_ocr`, `click`, `type`, `keys`, `hotkey`, `scroll`, `scroll_into_view`, `fill_dialog`, `media`, `volume`, `mute`, `wait`, `wait_ocr`, `wait_settle`.
- **`desktop_windows`** — Smart app/game resolver & launcher (`find_app`, `launch` with `background: true`, `background_style: "behind"|"minimized"` across Start Menu/Registry/Steam/Prism/Modrinth/macOS `.app`/Linux `.desktop`), window control (`list`, `focus`, `minimize`, `maximize`, `restore`, `close`, `move`, `snap`), `processes`, `kill_process`, `monitors`, `clipboard`, `audio`.
- **`desktop_paint`** — MS Paint & desktop editor controller (`paint`, `open`, `composite`, `draw`, `preview`, `status`, `inspect`, `clear`, `setup`; defaults to `mode: "background"`). See [paint-studio.md](references/paint-studio.md) when needed.
- **`desktop_shell`** *(opt-in only when `"allowHostShell": true` in `rudex_pc_config.json`)* — Unsandboxed Windows host shell.

## Operational Safeguards

- **Never send stale raw `click x y` to live messaging apps (Telegram, Discord):** the user may switch chats while you work. Always bind `window`/`hwnd` and prefer `click_ocr "<text>"` or `click_name "<label>"`, or re-verify the window with `desktop_observe` immediately before clicking.
- **No `Start-Sleep` polling loops in `run_command`:** use `desktop_run` `wait` / `wait_ocr` / `wait_settle` or `after` verification.
- If `rudex_pc` reports that PC Control is disabled, ask the user to enable it in **Rudex Studio → Управление ПК**.
