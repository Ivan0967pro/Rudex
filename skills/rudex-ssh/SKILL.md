---
name: rudex-ssh
description: >-
  Use rudex_ssh to check attached VPS hosts, run scoped admin tasks and compare
  or transfer remote files. Управление ВПС и серверами по SSH. Keep local work local.
---

# Rudex SSH Fleet

Use native workspace tools for local files, builds and tests. Use the
`rudex_ssh` MCP server for attached VPS hosts. If tool schemas are lazy-loaded,
read the relevant `<appDataDir>/mcp/rudex_ssh/<ToolName>.json` once.

## Pick the target and check

- Reuse the attached roster in context or call `ssh_hosts` with `action: "list"`.
  Send an explicit `host` ID or `hosts` array. Use the requested subset. A
  status call with neither targets all attached hosts.
- For “сервер отвечает?” use `ssh_hosts` with
  `{"action":"status","hosts":["stage","prod"],"detail":"brief"}` and the
  actual IDs. This probes the SSH shell. It says nothing about app health.
  Omit `detail` for OS, load, memory, uptime and disk.
- On `AMBIGUOUS_HOST`, use the candidates to clarify. On `HOST_CHANGED` or
  `HOST_NOT_FOUND`, refresh the roster and verify the intended destination
  before selecting it again. Never substitute another attached server.
- In voice mode, repeat the selected label when similar names could be
  confused. For example, “Слышу «прод». Ты имеешь в виду основной сервер
  или тестовый?” Report each result by host, using its badge and ID when
  badges overlap. Keep credentials, private links and configuration secrets
  out of replies and speech.

## Group related work

Use a single `ssh_exec` call for related tasks. Separate MCP calls may run
serially. Adapt these examples to the selected hosts.

```json
{"hosts":["stage","prod"],"command":"df -h /"}
```

```json
{"host":"stage","commands":["uptime","free -m"],"continue_on_error":false}
```

```json
{"tasks":[{"host":"stage","command":"uptime"},{"host":"prod","command":"df -h /"}]}
```

- `commands` run sequentially in isolated subshells in one round-trip.
  Directory and variable changes do not persist. Use POSIX `sh` syntax by
  default. Select `shell: "bash"` only where available and needed.
- Keep output focused. The default inline budget is about 8,500 bytes,
  shared across tasks. `CMD_TIMEOUT` can include partial output. If a batch
  partially completes or returns `SSH_DISCONNECTED_INFLIGHT`, inspect the
  unfinished tasks before any retry. Never repeat successful writes.
- Prefer `ssh_file` for read, stat, list, grep, diff and edits. For example,
  `{"action":"diff","host":"stage","path":"/etc/nginx/nginx.conf","other_host":"prod"}`.
  Edits include a SHA-256 race check. Use `backup: true` for risky changes,
  validate syntax before a reload and verify one host before wider rollout.
- `ssh_transfer` streams between explicitly chosen endpoints through the local
  process with SHA-256 verification. Check source, destination and overwrite
  intent first. Use `"local"` only for requested local transfers or comparisons.

## Limits

Respect `READ_ONLY_BLOCKED`. For `CONFIRM_DANGEROUS_REQUIRED`, pause the
change and ask about the exact host and action before setting
`confirm_dangerous: true`. Do not bypass these decisions through another tool.
If the server is absent, check **Rudex Studio → Агент → Серверы (VPS)**
and the attached list. Runtime authentication is handled by OpenSSH.
Never read private keys or request passwords in chat.
