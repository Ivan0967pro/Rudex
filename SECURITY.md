# Rudex Security & Transparency

> **English** · [Русский](SECURITY.ru.md)

This document covers the Rudex threat model, outbound network hosts, local storage, `app.asar` patching & rollback, the decoded `hooks.json` loader, bundled Windows binaries, and how to verify everything independently.

---

## 1. Strict Opt-In for MCP Bridges (`0` Servers Out of the Box)

Starting with **`v6.4.5`**, all three system-level MCP bridges are **disabled by default** on a fresh install:

| MCP Server | Scope | Default (Fresh Install) | Additional Safeguards |
|---|---|---|---|
| `rudex_pc` | Windows, UI Automation, input, clipboard, audio | **Disabled** (`enabled: false`) | `allowHostShell: false` by default (`desktop_shell` off), interpreter & unsafe Chromium/Electron flag denylist, Named Pipe ACL (Windows), recursive symlink/junction checks |
| `rudex_phone` | Android / Android TV / emulators via ADB | **Disabled** (`enabled: false`) | `readOnly` mode, loopback-only ADB (`127.0.0.1:5037`), dangerous shell command guard, strict octal `mode` string, token/VPN URI redaction, `60 s` TTL on `@eN` refs |
| `rudex_ssh` | Attached VPS servers via system OpenSSH | **Disabled** (`enabled: false`) | Passwords are never saved (one-shot ACL-locked `SSH_ASKPASS` or `RDXVPS1:` pairing token), `StrictHostKeyChecking` restricted to `yes`/`accept-new`, per-host & global Read-Only, dangerous command confirmation, two-phase `vps → vps` commit with pre-rename `SHA-256` |

- When all three bridges are disabled, `~/.gemini/config/plugins/rudex/mcp_config.json` is **not created**.
- Enable/disable any bridge (or switch it to Read-Only) inside **Rudex Studio → Agent**.
- Existing user configs (`agy_studio_settings.json` with explicit `enabled: true`) are preserved on upgrade.
- To force all three MCP bridges off even when upgrading (UI studio, themes, widgets, Live Edits, localization, and voice only):
  ```bash
  node skills/rudex/scripts/install.js --ui-only
  ```

---

## 2. All Outbound Network Requests

Rudex contains **no** analytics, ads, tracking, or third-party telemetry servers. TPS metrics (`skills/rudex/resources/telemetry-engine.js`) are computed entirely locally inside the IDE window.

| Host / Target | When Contacted | Constraints |
|---|---|---|
| `github.com`, `api.github.com`, `codeload.github.com`, `raw.githubusercontent.com` | Install/update and `releases/latest` checks (with Atom fallback) | Strict allowlist pinned to `Ivan0967pro/Rudex`, no HTTP downgrade, path traversal rejected |
| `release-assets.githubusercontent.com`, `objects.githubusercontent.com` | Redirect targets when downloading `rudex-v<version>.zip` and `SHA256SUMS.txt` | HTTPS only, full archive `SHA-256` verification, sensitive headers stripped on cross-origin redirect |
| `clients5.google.com` | **Only** if the user manually enables `Thinking` block translation | HTTPS with no redirects/downgrade, `2 MB` response cap, pre-send masking of secrets, tokens, PEM/PGP blocks, paths, and code blocks |
| `generativelanguage.googleapis.com` | **Only** if the user manually invokes `nb3-layers.js` with `GEMINI_API_KEY` | HTTPS only, key sent via `x-goog-api-key` header (never in URL query), bounded retry only on `429`/`503` |
| `fonts.googleapis.com`, `fonts.gstatic.com` | **Only** if the user manually selects an optional Google webfont in Studio Typography | Standard HTTPS CSS/font stylesheet load inside the IDE renderer; local/system fonts make zero network requests |
| Public IP echo inside one-shot pairing script | **Only** if the user manually pastes and runs the generated `RDXVPS1:` pairing snippet on their own VPS | Never invoked in the background by Antigravity |
| Local loopback (`127.0.0.1` / `localhost` / `[::1]`) | Local locale/quota reads, optional local LibreTranslate proxy, ADB smartsocket `127.0.0.1:5037` | Validated via `new URL()` rejecting userinfo and non-loopback hosts |

---

## 3. `app.asar` Patching, Dry-Run & Rollback

Google Antigravity 2.0 does not yet provide an official extension API for full UI theming/wallpapers, custom header HUD widgets, inline Live Edits, or interface localization. The installer unpacks `resources/app.asar` into `resources/app` while preserving the untouched original beside it as `resources/app.asar.orig-<version>`.

- **Files touched under `resources/app/dist/` (16 core + 1 optional):**
  `main.js`, `preload.js`, `i18nMain.js` *(added Rudex module)*, `customScheme.js`, `tray.js`, `updater.js`, `menu.js`, `ipcHandlers.js`, `provisionSplash.js`, `ideInstall/wizardHtml.js`, `remote/disconnectedPage.js`, `remote/sshPrompts.js`, `deviceChooser.js`, `webviewPopupSecurity.js`, `webauthn.js`, `remote/remoteManager.js`, plus an optional null check in `wcvBrowserRegistry.js` *(guards against stock `TypeError: isDestroyed` when closing a browser tab; silently skipped if already fixed upstream)*.
- **Pre-deploy validation:** patches are staged into a temporary directory, every modified JS file is parsed with `vm.Script`, and `resources/app` is updated only if all checks succeed.
- **IDE update safety (`versionGuard`):** validates ASAR header and backup `SHA-256` before retiring or swapping directories so a corrupt archive never bricks the install.
- **Read-only preview (zero disk changes):**
  ```bash
  node skills/rudex/scripts/install.js --dry-run
  node skills/rudex/scripts/uninstall.js --dry-run
  ```
- **Full rollback to stock Antigravity:**
  ```bash
  node skills/rudex/scripts/uninstall.js
  ```
  Restores stock `app.asar`, deletes `resources/app`, clears flag overrides, cleans Rudex MCP entries/hooks/schema caches, and writes `rudex_uninstalled.flag` to prevent automatic re-patching.

---

## 4. Why `hooks.json` Uses `node --import=data:text/javascript,...`

Antigravity invokes commands from stock [hooks.json](hooks.json) **with `cwd` set to the user's open workspace** (not the plugin directory), under Windows `cmd /c` (where quoting with `"` and `'` breaks across escaping modes), and without a single cross-OS home-directory syntax (`%USERPROFILE%` vs `$HOME`). Using a quote-free URL-encoded ESM loader lets the hook run consistently on Windows, macOS, and Linux while **never** loading code from an untrusted `process.cwd()`.

**Exact decoded source of that command:**

```js
import { existsSync, readFileSync } from "fs";
import { resolve, join } from "path";
import { homedir } from "os";
import { createRequire } from "module";

let ok = 0;
for (const d of [process.env.PLUGIN_ROOT, join(homedir(), ".gemini/config/plugins/rudex")]) {
  if (d) {
    const f = resolve(d, "skills/rudex/scripts/rudex-hook.js");
    if (existsSync(f)) {
      try {
        createRequire(f)(f);
        ok = 1;
        break;
      } catch {
        ok = 0;
      }
    }
  }
}
if (!ok) {
  let s = "";
  try { s = readFileSync(0, "utf8"); } catch {}
  let j = null;
  try { j = JSON.parse(s); } catch {}
  const av = process.argv.map((x) => String(x).toLowerCase());
  const p =
    (j && typeof j === "object"
      ? j.hookEventName === "PreToolUse"
      : /"hookEventName"\s*:\s*"PreToolUse"/.test(s)) ||
    av.includes("--event=pretooluse") ||
    av.some((x, i) => x === "--event" && av[i + 1] === "pretooluse");
  process.stdout.write(p ? '{"decision":"allow"}' : "{}");
  process.exit(0);
}
```

- Stock `hooks.json` registers **only** `SessionStart`, `PreInvocation`, and `Stop` (`PreToolUse` is added dynamically only when policy restrictions or web-search freshness checks are enabled, and deployed hooks resolve directly to the pinned script path).
- Verify it matches verbatim in one command:
  ```bash
  node -e 'const h=require("./hooks.json"); console.log(decodeURIComponent(h["rudex-studio"].SessionStart[0].command));'
  ```

---

## 5. Binaries Under `skills/rudex/pc-engine/bin/`

The repository contains only two compiled files, used exclusively on **Windows** and **only** when `rudex_pc` is manually enabled:

1. **`rudex-pc.exe`** — compiled from 17 open C# source files in `skills/rudex/pc-engine/src/*.cs` using Windows' built-in .NET Framework `csc.exe` (no external SDK required). Note: .NET Framework `csc.exe` embeds a build timestamp/MVID into PE headers, so local rebuilds are source-reproducible (identical IL/types) rather than byte-for-byte identical in SHA-256; [GitHub Actions CI](.github/workflows/ci.yml) compiles it from scratch on every commit and logs pre/post-build hashes:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File skills/rudex/pc-engine/src/build.ps1
   Get-FileHash skills/rudex/pc-engine/bin/rudex-pc.exe -Algorithm SHA256
   ```
2. **`Interop.UIAutomationClient.dll`** — standard COM interop Runtime Callable Wrapper (RCW) targeting Windows' built-in `UIAutomationCore.dll` for UI Automation 3 access from .NET Framework. On the roadmap: replace it with inline C# `[ComImport]` declarations and move `rudex-pc.exe` out of git into CI-built release assets.

Neither file executes on **macOS** or **Linux**, which use the pure-Node script `skills/rudex/pc-engine/rudex-pc-unix.js`.

---

## 6. Local Data & Diagnostic Snapshot Redaction

- Settings, per-chat drafts, and send history live strictly locally under Antigravity's `userData` folder (e.g., `%APPDATA%\Antigravity\agy_studio_*.json` on Windows).
- Diagnostic snapshots (**Rudex Studio → Settings → System & Language**) automatically strip tokens (including `RDXVPS1:`, `Bearer`, API keys, JWTs), `scheme://userinfo@`, PEM blocks, user home paths, `data:` URLs, media filenames, selector literal values, and SSH host metadata before export.

---

## 7. Reporting a Vulnerability

Please do not publish an active exploit in public issues. Open a private advisory under **Security → Advisories** on [Ivan0967pro/Rudex](https://github.com/Ivan0967pro/Rudex) (or open a minimal Issue without sensitive details to coordinate disclosure).
