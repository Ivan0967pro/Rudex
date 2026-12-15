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
> - **Android phones / TVs / emulators:** prefer **`rudex_phone` (ADB MCP)** when available. Only use `rudex_pc` for mirrored windows (`Phone Link` / `scrcpy`), with `view: "ocr"` + `background: false` (SDL/WinUI drops background `PostMessage`).
> - **Zero hijack by default:** keep `background: true` (default). Pass **`background: false`** (always bound to `hwnd`/`window`) for **modifier hotkeys (`Ctrl+S`/`Ctrl+C`/`Ctrl+L`/`Alt+Tab`), `drag`, `move`, `hold`**, or when an unfocused Electron/Canvas/game/mirrored window ignores background `PostMessage` (watch for `bg_hint` in result).
> - **Lazy MCP schema rule:** read `<appDataDir>/mcp/rudex_pc/<ToolName>.json` once via `read_file` before your first `call_mcp_tool` to `ServerName: "rudex_pc"`.

## Verify progress

After a partial batch, use the completed step count and a fresh observation to resume from the first unfinished action. A settled picture alone cannot confirm success. Check the expected window or text. On Unix, internal visual waits keep the coordinate scale of your last explicit screenshot.

## High-Speed Token-Efficient Loop

1. **Observe compact once:** call `desktop_observe({ window: "<app>" })` (`format: "compact"` is now default; pass `format: "full"` for verbose lines) to get ultra-compact lines (`e1 Btn Save 420,180` — **~25–35% fewer wire bytes/tokens** than `full`, no quote/`WxH` bloat, cached 300ms; pass `fresh: true` to force live UIA3 walk). If `total_elements == 0`, check the returned `is_minimized`/`window_rect`/`hint` instead of retrying blindly.
2. **Batch + wait + assert in ONE call:** chain actions with `@eN` refs in a single `desktop_run` (`click @e3; type @e4 "hello" enter; wait 150; wait_settle 2000; expect_text "Saved"`). Note: `wait <ms>` sleeps; `wait_window "<title>" [ms]` waits for a window.
   - **Avoid premature `wait_change` on SPA spinners:** `wait_change` returns early (~76ms) when a loading spinner (`"Загрузка данных..."`) paints. Use **`wait_settle [ms]`**, **`wait_text_gone "Загрузка" [ms]`**, or **`expect_text "<target>" [ms]`** for async pages/SPAs!
   - When a batch ends in `wait_change`/`wait_settle`/`wait`/`sleep`, `after_wait_ms` is skipped automatically (no double-wait). If a later step fails after an earlier step mutated state, `after: "observe"` is still returned on the error (`partial_after_verify: true`).
   - On Windows, `@eN` refs resolve O(1) when unoccluded (`ElementFromPointBuildCache`) via native UIA3 patterns (`Invoke`/`Value`/`Toggle`/`SelectionItem`/`ExpandCollapse`/`ScrollItem`) before background `PostMessage`. On any miss, inspect top-3 fuzzy `suggestions` (`@eN`, role, rect, score).
3. **Inline & diff screenshots (1 round-trip, no extra `read_file`):**
   - `inline: true` is now default on `view: "screenshot"` / `"crop"`, returning the image directly in the tool response (skips temp disk write unless `save_to_disk: true` or `path` is given; pass `inline: false` to save without inlining). Tune payload size with `max_width` (default `1280` on Windows, e.g. `1024`) and `quality` (default `78` on Windows, e.g. `60`).
   - Re-check screenshots with `only_if_changed: true` (and optional `since_hash` from prior `frame_hash`, 64-bit dHash). If Hamming distance `<= 2`, encoding is skipped (`{ changed: false, frame_hash }`).
4. **Escalate to vision only when needed:**
   - Dense/unlabeled UI: `desktop_observe({ view: "screenshot", annotated: true, inline: true })` (or `som: true`) draws collision-free `e1`/`e2` pill badges *(Windows-only; strict per-HWND cache, 8s TTL)*.
   - Tiny text/controls: `desktop_observe({ zoom_rect: [x, y, w, h], inline: true })` returns a native 1:1 full-detail crop + `origin`.
   - Normalized/scaled clicks: pass `coord_space: "norm1000"` (`0..1000`), `"image"` (last capture pixel space), `"window"`, or `"screen"` (default).
   - Fast clipboard metadata without saving PNGs: `desktop_observe({ view: "clipboard", save_image: false })` (image saves are sequence-number deduplicated when enabled).

## When to Use `rudex_pc` & Optional References

- **Personal Chrome / YouTube (explicit user request):** **prefer `chrome-devtools` MCP** (`--autoConnect`, CDP port `9222` — check `chrome_remote_debugging_ready` in `view: "context"`).
  - **Chrome 144+ hidden consent prompt recovery:** if `chrome-devtools` `list_pages` hangs/times out when Chrome is covered behind Antigravity, Chrome is waiting for the user to click **Allow** on its in-browser remote-debugging prompt! Bring Chrome forward briefly or ask the user to click **Allow**, then retry `chrome-devtools` instead of abandoning CDP for slow GUI clicking.
  - Fallback only if remote debugging is off: find the URL via `search_web` and launch quietly (`desktop_windows({ action: "launch", target: "<url>", background: true, background_style: "behind" })`), or have the user enable `chrome://inspect/#remote-debugging`.
- **MS Paint / graphics editors (`desktop_paint`):** load [paint-studio.md](references/paint-studio.md) only when needed.
- **CapCut / After Effects export & beat probe (`scripts/rudex-motion.js`):** load [motion-studio.md](references/motion-studio.md) only when exporting drafts/JSX or running the standalone `analyze-audio` utility. If rudex-edit is active, use its beatmap for the edit. Avoid a second independent tempo estimate. Inspect the exported draft against the confirmed musical cues.

## Available MCP Tools (`ServerName: "rudex_pc"`)

> **Platform note:** Full UIA3 background control is native on **Windows**. **macOS / Linux** support is *preview/experimental*: background input is limited (Linux X11 supports targeted background `type`/`hotkey` via `xdotool`; macOS and Wayland require `background: false`; macOS requires Accessibility & Screen Recording permissions).

- **`desktop_observe`** *(read-only, idempotent)* — `view: "uia"|"ocr"|"screenshot"|"crop"|"context"|"snapshot"|"clipboard"|"audio"|"system"`. Supports `format: "compact"|"full"` *(default `"compact"`)*, `fresh`, `max_width`, `quality`, `zoom_rect: [x,y,w,h]`, `only_if_changed: true`, `since_hash`, `inline` *(default `true` on `screenshot`/`crop`)*, `save_to_disk`, `path`. *Windows-only:* `engine`, `auto_ocr_fallback`, `include_items`, `annotated`/`som`, `grid`, `diff`, `sample_colors`, `save_image` (clipboard PNG).
- **`desktop_run`** *(destructive)* — Batched DSL (`script`) or JSON (`actions`), `background: true` default, `coord_space` (`screen`|`window`|`image`|`norm1000`), optional `after` verify (`observe`|`diff`|`ocr`|`som`|`screenshot`|`snapshot`; *Windows-only:* `colors`|`scan`). Verbs: `open`/`launch`, `goto`/`new_tab` *(strict `http:`/`https:`/`about:blank` only)*, `switch`/`focus`, `read`, `click`, `dblclick`, `rclick`, `hover`, `type`/`keys`, `hotkey`/`key`, `drag`, `scroll`, `click_name`, `click_ocr`, `wait <ms>`/`sleep`, `wait_window`, `wait_change`, `wait_settle`, `wait_text_gone`, `wait_ocr`, `expect_text`, `expect_element`, `expect_window`, `media`, `volume`, `mute`. *Windows UIA3 verbs:* `toggle`, `select`, `scroll_into_view`, `fill_dialog`, `click_id`. *(Requires `background: false`: modifier `hotkey`, `drag`, `move`, `hold`.)*
- **`desktop_windows`** *(destructive)* — App resolver & launcher (`find_app`, `launch` with `background: true`), window control (`list`, `focus`, `minimize`, `maximize`, `restore` — reports `still_minimized: true` on Windows if app ignored background restore, `close`, `move`), `processes`, `kill_process`, `clipboard`, `audio`. *Windows-only:* `background_style` (`"behind"|"minimized"`), `clipboard.files`, `snap`, `monitors`.
- **`desktop_paint`** *(destructive)* — MS Paint & desktop editor helper (`paint`, `open`, `composite`, `draw`, `preview`, `status`, `inspect`, `clear`, `setup`; defaults to `mode: "background"`).
- **`desktop_shell`** *(Windows-only, opt-in when `"allowHostShell": true`, destructive)* — Unsandboxed Windows host shell.

## Operational Safeguards

- **Never send stale raw `click x y` to live messaging apps (Telegram, Discord):** always bind `window`/`hwnd` and prefer `@eN` refs, `click_ocr "<text>"`, or `click_name "<label>"`, or re-verify immediately before clicking.
- **Never poll with blind `sleep 2000` or `Start-Sleep`:** use `wait_settle [ms]`, `wait_text_gone`, `wait_ocr`, `wait_change [ms]`, or `expect_*` assertions.
- **Ask user confirmation before destructive `kill_process` calls**, and **never** attempt to kill `Antigravity` (or its host/language-server processes).
- If `rudex_pc` reports PC Control is disabled, ask the user to enable it in **Rudex Studio → Агент → ПК и ADB**.
