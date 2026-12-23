---
name: rudex-project
description: >-
  Навигация и разработка в исходниках Rudex. Показывает, где менять Studio,
  голос, MCP и хуки.
---

# Разработка Rudex

Запускай из корня репозитория `node skills/rudex/scripts/guide.js "тема"`. Для общей картины открой [карту](../../../docs/START.md). Меняй исходники в проекте. Синхронизация установленной копии и публикация требуют соответствующей задачи.

Для локальной установки и перезапуска Antigravity с возвратом в текущий чат **всегда** используй штатный отложенный перезапуск последним вызовом после проверок (не пиши вручную `Start-Process`, `wscript`, `.cmd` или `taskkill` — job object терминала их прибивает):

```powershell
node skills/rudex/scripts/install.js --install --relaunch --delay 5 --resume-chat auto
```

Детали флагов, блокировки файлов и восстановления — в [обслуживании](../../../skills/rudex/references/maintenance.md).
