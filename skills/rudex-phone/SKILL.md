---
name: rudex-phone
description: >-
  Use rudex_phone for requested Android phone, Android TV and emulator tasks
  over USB or Wi-Fi. Supports screen inspection, app control and file transfer.
---

# Rudex Phone

Choose a route that fits the request. A quick fact may need just one query.
For a UI task, think of the one thing the user expects to see. Look for that
at the point it matters. Any reliable observation can work.

- **Open an app.** A usable page without the reported error is a good check.
  A launch result, HTTP 200 or login can coexist with a blocking dialog.
- **Play a video.** A player frame supports “opened”. Advancing playback in
  that app or the viewer's confirmation supports “playing”. Skip playback
  tests when the user only asked to open the app.
- **Investigate a failure.** If the user still sees the error, start there.
  Look for a new signal before repeating a test. Keep cause and observation
  separate. A successful workaround alone doesn't identify the cause.

## Pick what helps

Use the persistent `rudex_phone` MCP connection for the selected device.
Read the relevant schema once from `<appDataDir>/mcp/rudex_phone/<ToolName>.json`
if the host hasn't loaded it. Keep the same serial once selected.

- `phone_devices` offers `list`, `info` (model, connectivity, display, focus),
  `connect`, `disconnect`, `pair`, `tcpip`, `warmup`, `mdns` and `adb_binaries`.
  Wireless debugging uses separate pairing and connection ports.
- `phone_observe` is read-only. `auto` tries UI nodes, then requests an image
  if UI is unavailable. `ui` returns nodes only, `screen` requests an image,
  `both` requests both. For an animated TV surface, a frame often helps.
- `phone_run` accepts structured `steps` or a compact `script`. Examples below
  are independent. Batch predictable steps. An unexpected dialog or uncertain
  focus is a useful point to look again. Known deeplinks are optional.
- `phone_file` supports `stat`, `ls`, `pull`, `push` and `rm`. Use for requested
  file operations. Keep private artifacts local.

```json
{"steps":[{"action":"open","package":"org.example.tv"}],"post_observe":"auto"}
```

```json
{"script":"key RIGHT; key OK","post_observe":"screen"}
```

On TV, D-pad keys work well with visible focus. `open` supports TV launchers.
For a visible target in a scaled image use `coord_space: "image"` (zero-based).
In `norm1000`, 1000 maps to the last pixel. Refresh after rotation. For Unicode
input check the active IME (ADBKeyboard) or clipboard support before typing.
The DSL splits on semicolons. A shell step uses `{"action":"shell","command":"date"}`
when writable and relevant. Limit long logs to the useful lines.

## When evidence is missing

`ok` describes actions. `post_observe_ok` describes the observation call.
Even a successful call may return zero nodes. Check what actually arrived.
Only the latest observation in a batch can attach an image. An unchanged
frame may be skipped with `only_if_changed`.

If a capture fails (`SCREENCAP_INVALID`) and UI is empty (`idle_timeout`),
avoid guessed taps or repeating a toggle. Try an independent app signal
or ask one specific question if the viewer is the only one who can tell.
Report the part you verified. Example in Russian for a Russian user:

> Вход прошёл. Экран пока не вижу. На телевизоре ещё висит окно ошибки?

## Scope and permissions

Only act within the user's request. For troubleshooting, prefer reversible
trials, keep the baseline, isolate one change and undo ineffective trials.
A temporary test doesn't imply permission to change startup or always-on
settings. Explain any changes left in place.

Respect `PHONE_DISABLED`, `READ_ONLY_BLOCKED` and protected content.
On `CONFIRM_DANGEROUS_REQUIRED`, pause the change, including equivalent
ways to do it. Ask before setting `confirm_dangerous: true` or performing
an irreversible action. Keep pairing codes, private links and tokens out
of replies. Access and session hints are configurable in Rudex Studio.
