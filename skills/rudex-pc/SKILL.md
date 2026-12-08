---
name: rudex-pc
description: >-
  Background-first desktop control & live GUI verification (Windows/macOS/Linux)
  via rudex_pc MCP: apps/games, UIA3/OCR/SoM screenshots, windows/clipboard/audio,
  MS Paint/editors, and optional CapCut/AE export. Use ONLY for desktop apps, Paint,
  explicit personal Chrome/YouTube, CapCut/AE export, or local desktop GUI tests.
  Never use for CLI/code tasks, standalone image generation, custom 2D/3D
  animations/video code, or localhost/file:// web previews.
---

# Rudex PC — Background-First Desktop Automation (Windows · macOS · Linux)

> [!IMPORTANT]
> **Strict Supplement Rule — Never Override Native Capabilities:**
> - **Files, code, git, builds, scripts, media (`ffmpeg`, Python, Node, WebGL/Canvas):** use native `run_command` / `read_file` / `edit_file` / `write_file`.
> - **Standalone art/images in chat:** use the built-in `image-generator` subagent directly. Only call `desktop_paint` when targeting **MS Paint** / another desktop editor (`target_app`), live brush strokes, or fast zero-dep region/layer compositing.
> - **2D/3D animations, shaders, video edits:** write real custom code freely; never downgrade to rigid templates.
> - **Public web research & `localhost`/`127.0.0.1`/`file://` previews:** use the built-in `browser` subagent or `search_web`. Use `chrome-devtools` MCP **ONLY** when the user explicitly asks to act inside their personal Chrome profile (e.g. YouTube, logged-in tabs).
> - **Zero hijack by default:** keep `background: true` (default). Pass `background: false` (always with `hwnd`/`window` bound) ONLY if an unfocused Electron/Canvas/game ignores background input or the user asks to watch.
> - **Lazy MCP schema rule:** read `<appDataDir>/mcp/rudex_pc/<ToolName>.json` once via `read_file` before your first `call_mcp_tool` to `ServerName: "rudex_pc"`.

## High-Speed Token-Efficient Loop

1. **Observe compact once:** call `desktop_observe({ window: "<app>", format: "compact" })` to get ultra-compact lines (`e1 [button] "Save" (420,180 84x32)`) — **60–80% fewer tokens** than full trees or screenshots, using single-IPC UIA3 `CacheRequest` batching.
2. **Batch + wait + assert in ONE call:** chain actions with `@eN` refs in a single `desktop_run` (`click @e3; type @e4 "hello" enter; wait_change 2000; expect_text "Saved"`). On Windows, refs resolve in `<1ms` via native UIA3 patterns (`Invoke`/`Value`/`Toggle`/`SelectionItem`/`ExpandCollapse`/`ScrollItem`) before background `PostMessage` fallback. On macOS, `view: "uia"` traverses Accessibility via JXA (`@eN` refs); on Linux, it lists windows (`degraded: "windows_only"`, no AT-SPI tree yet — use `ocr`/`screenshot` inside windows). On any miss, inspect the returned **top-3 fuzzy `suggestions` (`@eN`, role, rect, score)** instead of blindly re-observing.
3. **Skip unchanged screenshots:** re-check `view: "screenshot"` with `only_if_changed: true` (and optional `since_hash` from prior `frame_hash`, 64-bit dHash). If Hamming distance `<= 2`, encoding is skipped (`{ changed: false, frame_hash }`).
4. **Escalate to vision only when needed:**
   - Dense/unlabeled UI: `desktop_observe({ view: "screenshot", annotated: true })` (or `som: true`) draws collision-free `e1`/`e2` pill badges + bounding boxes *(Windows-only; macOS/Linux return `annotated: false` with a clean screenshot)*.
   - Tiny text/controls: `desktop_observe({ zoom_rect: [x, y, w, h] })` returns a native 1:1 full-detail crop + `origin` mapping.
   - Normalized/scaled clicks: pass `coord_space: "norm1000"` (`0..1000` grid), `"image"` (last capture pixel space), `"window"`, or `"screen"` (default).

## When to Use `rudex_pc` & Optional References

- **Personal Chrome / YouTube (explicit user request):** prefer `chrome-devtools` MCP (`--autoConnect`, `background: true`). Fallback if remote debugging is off: find the URL via `search_web` and launch quietly (`desktop_windows({ action: "launch", target: "<url>", background: true, background_style: "behind" })`), or have the user enable `chrome://inspect/#remote-debugging`.
- **MS Paint / graphics editors (`desktop_paint`):** load [paint-studio.md](references/paint-studio.md) only when needed.
- **CapCut / After Effects export & beat probe (`scripts/rudex-motion.js`):** load [motion-studio.md](references/motion-studio.md) only when exporting drafts/JSX or running `analyze-audio`.

## Available MCP Tools (`ServerName: "rudex_pc"`)

> **Platform note:** Full UIA3 background control is native on **Windows**. **macOS / Linux** support is *preview/experimental*: background input is limited (Linux X11 supports targeted background `type`/`hotkey` via `xdotool`; macOS and Wayland require `background: false` for clicks/typing/hotkeys; GNOME/KDE Wayland restrict capture/input outside `xdg-desktop-portal`; macOS requires Accessibility & Screen Recording permissions).

- **`desktop_observe`** *(read-only, idempotent)* — `view: "uia"|"ocr"|"screenshot"|"crop"|"context"|"clipboard"|"audio"|"system"|"snapshot"`. Supports `format: "compact"`, `zoom_rect: [x,y,w,h]`, `only_if_changed: true`, `since_hash`. *Windows-only options:* `annotated`/`som` badge overlay, `grid`, `inline`, `diff`, `sample_colors`.
- **`desktop_run`** *(destructive)* — Batched DSL (`script`) or JSON (`actions`), `background: true` default, `coord_space` (`screen`|`window`|`image`|`norm1000`), optional `after` verify (`colors`/`scan` are Windows-only). Cross-platform verbs: `open`/`launch`, `goto`/`new_tab` *(strict `http:`/`https:`/`about:blank` only)*, `switch`/`focus`, `read`, `click`, `dblclick`, `rclick`, `hover`, `type`/`keys`, `hotkey`/`key`, `drag`, `scroll`, `click_name`, `click_ocr`, `wait`/`sleep`, `wait_window`, `wait_change`, `wait_settle`, `wait_ocr`, `expect_text`, `expect_element`, `expect_window`, `media`, `volume`, `mute`. *Windows-only UIA3 verbs:* `toggle`, `select`, `scroll_into_view`, `fill_dialog`, `click_id`.
- **`desktop_windows`** *(destructive)* — App resolver & launcher (`find_app`, `launch` with `background: true`, `background_style: "behind"|"minimized"` across Start Menu/Registry/Steam/Prism/Modrinth/macOS `.app`/Linux `.desktop`), window control (`list`, `focus`, `minimize`, `maximize`, `restore`, `close`, `move`, `snap`), `processes`, `kill_process`, `monitors`, `clipboard`, `audio` *(Windows-only: `snap`, `monitors`, `background_style`, clipboard `files`; Linux Wayland window actions support Hyprland/Sway)*.
- **`desktop_paint`** *(destructive)* — MS Paint & desktop editor helper (`paint`, `open`, `composite`, `draw`, `preview`, `status`, `inspect`, `clear`, `setup`; defaults to `mode: "background"`). *Windows-only:* `paint` CIELAB stroke transfer (`style`/`detail`/`palette_size`), `mode: "live_strokes"`, `finish: "painterly"`, and MS Paint calibration (`inspect`/`setup` are stubs on macOS/Linux).
- **`desktop_shell`** *(Windows-only, opt-in when `"allowHostShell": true` in `rudex_pc_config.json`, destructive)* — Unsandboxed Windows host shell (on macOS/Linux, `allowHostShell` only lifts the interpreter/script block in `launch` and `desktop_paint`).

## Operational Safeguards

- **Never send stale raw `click x y` to live messaging apps (Telegram, Discord):** always bind `window`/`hwnd` and prefer `@eN` refs, `click_ocr "<text>"`, or `click_name "<label>"`, or re-verify immediately before clicking.
- **Never poll with blind `sleep 2000` or `Start-Sleep`:** use `wait_change [ms]`, `wait_ocr`, `wait_settle`, or `expect_*` assertions.
- If `rudex_pc` reports PC Control is disabled, ask the user to enable it in **Rudex Studio → Агент → Управление ПК**.
