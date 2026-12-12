---
name: rudex-phone
description: >-
  Fast persistent Android control (phones, Android TV, emulators) over USB & Wi-Fi
  via rudex_phone MCP (native ADB TCP smartsocket, persistent shell pool, compact UI
  tree + downscaled inline JPEG screenshots, zero-spawn sync file transfer). Use ONLY
  for connected Android devices/emulators; never replace native local tools.
---

# Rudex Phone — Persistent ADB Smartsocket Control (`rudex_phone`)

> [!IMPORTANT]
> **Why `rudex_phone` instead of `run_command` + `adb.exe`:**
> Ephemeral terminal commands on Windows run inside Job Objects that kill spawned `adb.exe` daemons on exit (`~2.1 s` restart waste on **every single call**!). `rudex_phone` keeps the ADB server alive persistently, speaks the native TCP smartsocket (`127.0.0.1:5037`, **`~0.3 ms`** dispatch), auto-picks the newest official `adb` binary, pools persistent shell sessions, and avoids PowerShell quoting bugs.
> - **Lazy MCP schema rule:** read `<appDataDir>/mcp/rudex_phone/<ToolName>.json` once via `read_file` before your first call to `ServerName: "rudex_phone"`.
> - **Only mutate when requested:** do not tap, swipe, unlock, install, or switch apps unprompted; once the user requests a phone task, execute the necessary steps smoothly (only pausing on `CONFIRM_DANGEROUS_REQUIRED` or irreversible actions).

## Verify progress

Keep the same explicit serial throughout a task. Inspect both the action results and `post_observe_ok`. If verification failed, request one fresh observation before deciding whether any action needs repeating. Only the most recent observation can supply the inline image.

## High-Speed Low-Turn Workflow

1. **Deeplink / Intent first (skip UI tapping!):** before opening screens or tapping menus, check if the target app exposes a URI scheme or component (`dumpsys package <pkg> | grep -A4 'Scheme:'`; note `shell` commands such as `dumpsys package` are unavailable when `readOnly: true`). Prefer `deeplink` (e.g. `myapp://open/<id>`, `myapp://action`, `https://...`) over multi-turn pixel hunting. Sensitive auth, token, and proxy/VPN URIs are automatically redacted in tool results.
2. **One-call device info:** call `phone_devices({ action: "info" })` to fetch model, Android/SDK, `wm size`, density, battery, IP/VPN state, active IME, and focused activity in **1 batched shell call** (instead of 5–8 commands). Skip `serial` when only 1 online device is attached.
3. **Use `phone_observe({ mode: "auto" })` (default):**
   - Tries compressed `uiautomator dump --compressed /dev/tty` with a fast timeout (`2500 ms`) and **explicit stderr reporting** (no silent empty dumps!).
   - Whenever `uiautomator` returns any `uia_status !== "ok"` (including `"idle_timeout"`, `"empty"`, `"error"`, or `"permission_denied"` — e.g. animated timers, media players, games, or Compose/Flutter surfaces), it **automatically falls back** to an in-memory downscaled JPEG (`max_dim: 1200`, `quality: 75`, `~88%` smaller than raw `1220×2712` PNG) returned **inline** — zero extra `read_file` turn needed!
   - Re-checking the same screen? Pass `only_if_changed: true` (64-bit dHash gate skips JPEG encode when unchanged).
4. **Batch actions + verify in ONE call (`phone_run` + `post_observe`):**
   - Chain actions in compact DSL (`script`) or structured `steps[]`. Consecutive raw-coordinate input verbs (`tap <x> <y>`, `swipe`, `long_press <x> <y>`, `key` except `SELECT_ALL`, `back`, `home`, `recents`, `wake`, `wait`/`sleep`, ASCII `type`) automatically **fuse into 1 shell round-trip** (`tap @eN` / `long_press @eN` are resolved individually and **not** fused):
     `phone_run({ script: "tap @e3; wait 350; swipe left; wait 250", post_observe: "screen", post_wait_ms: 400 })` *(here `tap @e3` runs first, then `wait 350; swipe left; wait 250` fuses into 1 round-trip)*
   - Clicking coordinates seen in a downscaled screenshot? Pass **`coord_space: "image"`** (or `"norm1000"`) so `rudex_phone` auto-scales to physical device pixels.
5. **Cyrillic / Unicode text caveat:** Android's built-in `input text` only supports ASCII (silently drops Cyrillic). `phone_run`'s `type` detects non-ASCII automatically: uses **ADBKeyboard** (`ADB_INPUT_B64`) when it is **installed AND the active IME** (if installed but inactive, returns `ADB_KEYBOARD_INACTIVE` — run `ime enable com.android.adbkeyboard/.AdbIME && ime set com.android.adbkeyboard/.AdbIME`); otherwise returns `UNICODE_INPUT_UNSUPPORTED` — use `clipboard_set` + `key PASTE` (**Android 11+ / API 30+**; some OEM ROMs restrict `cmd clipboard`).
6. **Xiaomi MIUI / HyperOS caveat:** if `input tap`/`swipe`/`type` fails with `PERMISSION_DENIED` (`INJECT_EVENTS` `SecurityException`), enable **Developer Options → «USB debugging (Security settings)»** on the phone.

## Available MCP Tools (`ServerName: "rudex_phone"`)

- **`phone_devices`** — `action: "list" | "info" | "connect" | "disconnect" | "pair" | "tcpip" | "warmup" | "mdns" | "adb_binaries"`.
- **`phone_observe`** *(read-only)* — `mode: "auto" | "ui" | "screen" | "both"`, `format: "compact" | "json" | "both"`, `filter`, `uia_timeout_ms`, `max_nodes`, `max_dim`, `quality`, `only_if_changed`, `since_hash`, `inline` (default `true`), `save_path`.
- **`phone_run`** — Batched `script` DSL or `steps[]` (`tap`, `long_press`, `tap_text`, `tap_desc`, `tap_id`, `swipe [left|right|up|down]`, `type`, `key`, `back`, `home`, `recents`, `wake`, `wait`/`sleep`, `open`, `stop`, `deeplink`, `clipboard_set`, `shell`, `observe`), `coord_space: "physical" | "image" | "norm1000"`, `stop_on_error`, `post_observe`, `post_wait_ms`, `confirm_dangerous`.
- **`phone_file`** — Native ADB `sync:` protocol (zero `adb.exe` spawn) for `action: "stat" | "ls" | "pull" | "push"` (with `mode` as a 3–4 digit octal string such as `"0644"` or `"0755"`); `action: "rm"` runs via device shell (`runShell`). Supports `local_path` or inline `content_utf8` / `content_base64`.

## Wi-Fi ADB, Android TV & Emulators

- **Wireless Debugging (Android 11+):** enable on phone → `phone_devices({ action: "pair", address: "IP:PAIR_PORT", code: "123456" })` → `phone_devices({ action: "connect", address: "IP:CONNECT_PORT" })` (or check `action: "mdns"` for auto-discovered LAN services).
- **USB → Wi-Fi switch:** `phone_devices({ action: "tcpip", port: 5555 })`, unplug USB, then `connect` to `<phone-ip>:5555`.
- **Android TV / set-top boxes & Emulators (Android Studio AVD, LDPlayer, BlueStacks, MuMuPlayer):** works identically; `open <pkg>` automatically falls back to `LEANBACK_LAUNCHER` for TV-only apps. Use `key UP|DOWN|LEFT|RIGHT|OK|BACK|HOME` for D-pad navigation, and pass `serial` explicitly when multiple devices are attached.
- **Minimal/headless Linux screenshots:** install `ffmpeg`, `python3-pil` (Pillow), or ImageMagick (`magick`/`convert`) for ~88% smaller JPEG screenshots (otherwise falls back cleanly to raw PNG + pure-JS dHash).
- **Custom ADB socket / WSL / Docker:** honors `ANDROID_ADB_SERVER_PORT` and `ADB_SERVER_SOCKET=tcp:host:port` (non-loopback `adbHost` requires explicit `allowRemoteAdbHost: true` in `rudex_phone_config.json`).
- **No ADB available (mirrored via Phone Link / scrcpy)?** Fall back to `rudex_pc` with OCR and `background: false`.

## Safety

- Respect `PHONE_DISABLED`, `READ_ONLY_BLOCKED`, and `CONFIRM_DANGEROUS_REQUIRED` (factory reset, bootloader/recovery reboot, `pm uninstall`/`clear`, raw `/dev/` writes, disabling ADB, recursive deletes outside `/data/local/tmp/`). Users can disable `rudex_phone` (or toggle read-only / session hints) in **Rudex Studio → Агент → ПК и ADB** or via `rudex_phone_config.json` (`"enabled": false`). Ask the user before setting `confirm_dangerous: true`.
- Never dump VPN private links, auth tokens, or pairing codes verbatim into chat replies.
