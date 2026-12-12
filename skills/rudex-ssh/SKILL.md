---
name: rudex-ssh
description: >-
  Multi-VPS SSH fleet management inside a single Antigravity chat via rudex_ssh MCP
  (Windows/macOS/Linux): switch freely between attached remote servers (e.g. prod, staging, eu),
  run commands concurrently across hosts, read/edit/diff remote files, and stream files
  directly between VPS servers. Use ONLY for attached remote VPS/SSH tasks; never
  replace native tools for the current local workspace.
---

# Rudex SSH Fleet — Multi-VPS in One Chat (`rudex_ssh`)

> [!IMPORTANT]
> **Strict Supplement Rule — Never Override Native Local Tools:**
> - **Current local workspace files, git, builds, tests:** keep using native `run_command` / `read_file` / `edit_file` / `write_file`.
> - **Remote attached VPS servers (`prod`, `staging`, `eu`, etc.):** use `call_mcp_tool` with `ServerName: "rudex_ssh"`.
> - **Lazy MCP schema rule:** read `<appDataDir>/mcp/rudex_ssh/<ToolName>.json` once via `read_file` before your first call to that tool if schemas are lazy-loaded.
> - **Never invent credentials or read private keys:** runtime authentication uses system OpenSSH (`~/.ssh/config`, `IdentityFile`, `~/.ssh/rudex/` managed keys, `ProxyJump`, `ssh-agent`). Servers can be onboarded in **Rudex Studio → Агент → Серверы (VPS)** via login+password (one-time `SSH_ASKPASS` key install; passwords are never stored), guided `RDXVPS1:` pairing token, or SSH key import/path.

## Verify progress

Use a single status request for the relevant attached hosts. Report each host separately. In warmup results, `skipped` counts hosts for which no worker was opened. If a batch partially completes, verify the state of unfinished tasks before any retry and never repeat successful writes.

## Autonomous Multi-VPS Switching Workflow

When the user connects multiple VPS hosts in **Rudex Studio → Агент → Серверы (VPS)** and writes a combined request (for example: *«почини сервис на prod и проверь баг с БД на staging»*):

1. **Discover hosts only if missing from prompt context:** if the `[Rudex Multi-VPS Fleet]` roster is already in context, jump straight to action; otherwise call `ssh_hosts({ action: "list" })`.
2. **Switch seamlessly without asking permission:** pass `host` (by short `id`, `sshHost`, label, or alias such as `"prod"`, `"staging"`, `"eu"`) explicitly on every call. Never silently guess if `AMBIGUOUS_HOST` is returned — ask the user using the returned `candidates`.
3. **True concurrency & batching inside ONE `ssh_exec` call (IMPORTANT):**
   - Antigravity runs sibling `call_mcp_tool` calls **serially** — **NEVER** rely on separate `call_mcp_tool` calls in one turn for simultaneous execution (e.g. cross-host `tcpdump` + probe will NOT overlap!).
   - Same command on several servers: `ssh_exec({ hosts: ["prod", "staging", "eu"], command: "df -h / && uptime" })` or `hosts: "all"`.
   - Multiple sequential checks on one host in **1 SSH RTT**: `ssh_exec({ host: "staging", commands: ["uptime", "free -m", "df -h /", "systemctl is-active postgresql"] })` (`continue_on_error: false` stops on first failure). Each `commands[]` step runs in an isolated subshell (`cd` and variables do not persist across steps).
   - Different subtasks across different servers simultaneously in **1 MCP call** (supports `delay_ms` for staggered capture+probe!):
     `ssh_exec({ tasks: [{ id: "cap", host: "eu", command: "timeout 6 tcpdump -c 20 -ni any port 443" }, { id: "probe", host: "prod", delay_ms: 800, command: "curl -sI --max-time 3 https://example.com" }] })`.
   - **Default shell is POSIX `/bin/sh` (`dash` on Debian/Ubuntu)** — NOT `bash`! Avoid `set -o pipefail` / `[[ ]]` / arrays under default `shell: "sh"`, or pass **`shell: "bash"`** explicitly when bashisms are needed.
   - **Inline output budget:** `ssh_exec` defaults to **~8,500 bytes** total (auto-divided across multi-host/`tasks` calls) to avoid disk spill & extra `read_file` turns. Pass `max_output_bytes: 65536` explicitly when full logs are required. On `CMD_TIMEOUT`, partial `stdout`/`stderr` tail is returned (`partial: true`).
4. **Always attribute outputs with `[BADGE]`:** label every finding, diff, log snippet, and fix with `[PROD]`, `[STAGING]`, `[EU]` so servers are never confused.
5. **Prefer `ssh_file` over inline `cat`/`sed`:** `ssh_file` avoids shell quoting bugs, transfers UTF-8 cleanly, preserves file modes, checks SHA-256 races on `edit`, and supports `backup: true` before risky config edits (`nginx.conf`, `sshd_config`, `.service`, `.env`).
6. **Compare & move files across VPS effortlessly:**
   - Diff configs: `ssh_file({ action: "diff", host: "staging", path: "/etc/nginx/nginx.conf", other_host: "eu" })` (supports `"local"` on either side).
   - Copy directly between servers: `ssh_transfer({ from_host: "prod", from_path: "/tmp/dump.sql", to_host: "staging", to_path: "/tmp/dump.sql", compress: true })` (streams via local Node.js with SHA-256 verification — works even when VPS A and VPS B cannot SSH to each other).

## Available MCP Tools (`ServerName: "rudex_ssh"`)

- **`ssh_hosts`** *(read-only by default)* — `action: "list" | "status" | "ping" | "warmup" | "use" | "discover" | "history" | "disconnect"`. `status`/`ping` checks latency, OS, load, RAM, and `/` disk across one or all hosts in parallel; `warmup` pre-connects persistent workers.
- **`ssh_exec`** — Run `command`, single-RTT `commands: [...]` (`continue_on_error`; isolated subshell per step), or truly parallel multi-host `tasks: [{ host, command, cwd?, shell?, delay_ms?, timeout_ms? }]` on single `host` or `hosts: [...] | "all"`. Optional `shell: "sh"|"bash"` (default `"sh"`), `cwd`, `env`, `timeout_ms`, `max_output_bytes` (default ~8,500B inline-safe; pass `65536` for full), `transport: "auto"|"pool"|"oneshot"`, `confirm_dangerous`. Uses single-burst zero-temp-file persistent pooled sessions with per-host FIFO queueing; returns partial output on `CMD_TIMEOUT`; never auto-retries mutating commands dropped mid-flight (`SSH_DISCONNECTED_INFLIGHT` — run a read-only check before retrying).
- **`ssh_file`** — `action: "read" | "write" | "edit" | "list" | "stat" | "grep" | "diff" | "mkdir" | "delete"`. `read` uses 1-pass transfer with automatic remote gzip (>8 KiB) and server-side line slicing for `start_line`/`end_line` (works at any offset past 64 KiB). `write`/`edit` reuse warm pooled connections for files `<= 512 KiB` (with gzip >4 KiB, atomic temp+`mv`, SHA-256 race check, optional `backup: true`).
- **`ssh_transfer`** — Stream files `local <-> vps` or `vps A <-> vps B` with `compress: true | false | "auto"` (auto skips <16 KiB & already-compressed extensions), `backup: true` (remote destination only), and end-to-end SHA-256 verification including compressed `vps->vps` (`max_bytes` default 50 MiB, hard cap 250 MiB).

## Safety Rules

- **Respect Read-Only (`RO`) locks:** never try to circumvent a `READ_ONLY_BLOCKED` error; report the inspection findings and note which server is locked to Read-Only in Rudex Studio.
- **Dangerous commands (`CONFIRM_DANGEROUS_REQUIRED`):** when `reboot`, `shutdown`, firewall flush/reset, stopping `sshd`, `DROP DATABASE`, `TRUNCATE TABLE`, `docker system prune -a`, or recursive delete is needed, **ask the user first** naming the exact `[HOST]` and command before setting `confirm_dangerous: true`.
- **Protect SSH & firewall access:** when editing `/etc/ssh/sshd_config`, nginx, or firewall rules, pass `backup: true`, validate syntax (`sshd -t`, `nginx -t`) before reloading, and never run changes blindly across all servers at once — verify on one host first when possible.
- **No secret leaks:** never dump private keys (`~/.ssh/id_*`), full `.env` passwords, or tokens verbatim into chat replies.
- **MCP restart fallback:** if `call_mcp_tool` / `rudex_ssh` temporarily disappears after an IDE restart, run `%USERPROFILE%\.gemini\config\plugins\rudex\skills\rudex\ssh-engine\ssh-runner.cmd --direct status|probe|discover` (Windows) or `~/.gemini/config/plugins/rudex/skills/rudex/ssh-engine/ssh-runner.sh --direct status|probe|discover` (macOS/Linux) via `run_command` to verify OpenSSH & host health.
