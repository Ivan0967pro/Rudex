# Архитектура репозитория Rudex

[Подобрать модуль по задаче](START.md) · [Проверить выпуск](RELEASE.md)

## Корень репозитория

| Файл / каталог | Назначение |
|---|---|
| `plugin.json` | Манифест плагина для Google Antigravity (версия, метаданные) |
| `hooks.json` | Стоковые хуки `SessionStart`, `PreInvocation`, `Stop` (см. декодированный загрузчик в [SECURITY.md](../SECURITY.md)) |
| `install.ps1` / `Install-Rudex.cmd` | Установщики для Windows 10/11 (CRLF, проверка доверенных GitHub URL и ZIP-лимитов) |
| `Uninstall-Rudex.cmd` | Обёртка удаления для Windows (CRLF) |
| `install.sh` / `uninstall.sh` | Установщик и деинсталлятор для macOS / Linux (LF, `#!/usr/bin/env bash`) |
| `SECURITY.md` | Модель угроз, список сетевых доменов, 17 патчащихся файлов, разбор `hooks.json` и бинарников |
| `.github/workflows/ci.yml` | CI: сборка `rudex-pc.exe` из исходников на Windows, синтаксис POSIX/Bash-скриптов на Linux/macOS, все тест-сьюты |
| `.agent/rules/release.md` | Чек-лист синхронизации версии и публикации релиза |
| `tests/` | 10 наборов автотестов на встроенном `node:test` (без внешних зависимостей; для TS-тестов `rudex-edit` нужен Node `>= 22.18`) |
| `docs/screenshots/` | Скриншоты для `README.md` (не включаются в релизный ZIP) |

## Скиллы (точки входа для ИИ-агента)

| Путь | Назначение |
|---|---|
| `skills/rudex/SKILL.md` | Установка, проверка статуса, обновление и удаление в 1 шаг |
| `skills/rudex-pc/SKILL.md` | Правила работы с `rudex_pc` (plus `references/paint-studio.md`, `references/motion-studio.md`, `scripts/rudex-motion.js`) |
| `skills/rudex-phone/SKILL.md` | Правила работы с `rudex_phone` (Android / TV / эмуляторы по ADB) |
| `skills/rudex-ssh/SKILL.md` | Правила работы с `rudex_ssh` (мульти-VPS флот по SSH) |
| `skills/rudex-edit/SKILL.md` | Опциональная студия видеомонтажа и 2D-анимации (аудио-DSP, Remotion, WebGL/GLSL, Nano Banana 3, CapCut/AE) |

В проекте дополнительно доступен [rudex-project](../.agent/skills/rudex-project/SKILL.md). Его задача — найти нужный модуль в исходниках. Установочный пакет содержит [rudex-codex](../skills/rudex-codex/SKILL.md), интеграцию для явных запросов второго мнения. Команда `node skills/rudex/scripts/guide.js --health` проверяет наличие конфигурации без обращения к устройствам.

## Ядро патчера и Electron main (`skills/rudex/scripts/`)

| Файл | Примерный объём | Ответственность |
|---|---:|---|
| `install.js` | ~4.1k строк | Распаковка `app.asar` (проверка симлинков и границ), staging-патчинг `dist/*.js`, `vm.Script`-проверка до выкладки, синк плагина/хуков/`mcp_config.json`, CLI (`--dry-run`, `--ui-only`, `--status`, `--clear-tombstone`, `--relaunch`) |
| `uninstall.js` | ~0.9k строк | Полный откат к `app.asar.orig-<версия>`, очистка флагов/хуков/MCP-записей, остановка хелперов, запись tombstone-флага, `--dry-run`, строгая валидация флагов |
| `electron-shell.js` | ~2.3k строк | Шаблоны патчей Electron-оболочки и `versionGuard` (проверка заголовка ASAR и SHA-256 при апдейте Antigravity) |
| `i18n-main.js` | ~14.7k строк | Главный runtime-модуль в процессе Electron main: доверенные IPC-обработчики (`isTrustedStudioIpcOrigin`), локальное хранилище настроек/черновиков/истории, кастомный протокол `agy-media`, управление MCP-конфигами, диагностический слепок с редакцией секретов |
| `rudex-hook.js` | ~4.3k строк | Движок хуков `SessionStart` / `PreInvocation` / `Stop` / `PreToolUse` (Live Edits очередь, персона/профиль чата, `readonly`/`cautious` политики, ростер SSH/Phone, быстрый выход при отсутствии активных флагов) |
| `hook-runner.cmd` / `hook-runner.sh` | — | Кросс-ОС обёртки запуска `rudex-hook.js` (используются на macOS и при отсутствии системного Node) |
| `thinking-translator.js` | ~1.2k строк | Опциональный перевод мыслей агента (`clients5.google.com` по HTTPS, маскирование секретов/кода, LRU-кэш) |
| `updater-core.js` | ~1.6k строк | Проверка релизов GitHub (`allowlist` + Atom fallback), SHA-256, pure-Node распаковка ZIP с защитой от Zip-Slip и zip-bomb |
| `zip-builder.js` | ~1.3k строк | Сборка потоковых ZIP32-архивов с CRC-32 и Unix `+x` битами (релиз и экспорт чатов) |
| `mcp-stdio.js` | ~150 строк | Общий инкрементальный байтовый декодер MCP stdio (NDJSON и `Content-Length`, защита от превышения 16 МБ / 64 КБ заголовка) для `pc-engine`, `phone-engine` и `ssh-engine` |
| `release.js` | ~0.7k строк | Валидация готовности релиза (`validateReleaseReadiness`), прогон тестов, упаковка `rudex-v<ver>.zip` + `SHA256SUMS.txt` и публикация в GitHub Releases |
| `agy-workshop.js` | ~1.2k строк | Вспомогательные операции Мастерской AGY (канонизация путей, `0o600` при записи конфигов) |
| `perf-cache-engine.js` | ~0.4k строк | Диагностика и очистка кэша `app_storage.json` |
| `chrome-devtools-launcher.mjs` | ~0.6k строк | Локальный резолвер кэшированного пакета `chrome-devtools-mcp` |

## UI и модули рендерера (`skills/rudex/resources/`)

| Файл | Примерный объём | Ответственность |
|---|---:|---|
| `studio-panel.js` + `studio-styles.js` | ~34k + ~4k строк | Панель Rudex Studio, CSS-стили, Live Edits, черновики/история 20 запросов, экспорт чатов в ZIP, HUD-виджеты TPS и квот (`inline-header` / Split View), UI онбординга VPS |
| `theme-engine.js` | ~11.5k строк | 19 тем, стили UI (`Claude Code` / `Codex` / `OpenCode` / `Liquid Glass`), обои/градиенты, маскирование непрозрачных панелей, валидация `elementOverrides` («Прицел») |
| `rudex-seasonal.js` | ~6.7k строк | Canvas2D-движок сезонных эффектов (снег, осенние листья) с учётом `reduced-motion` и видимости |
| `rudex-optimizer.js` | ~4.6k строк | Main-world мост для квот из RPC, voice-помощники поверх штатного `native` (`voiceSchemaV4`) |
| `dom-translator.js` + `dictionary-ru.json` | ~1.8k строк + 4 159 ключа | React-безопасный перевод DOM (`RU ↔ EN`), 495 базовых / 512 динамических правил, ShadowRoot и iframe |
| `telemetry-engine.js` | ~1.3k строк | Локальный подсчёт скорости декодирования (TPS), времени генерации и сворачиваемых блоков |
| `rudex-annotator.js` | ~1.1k строк | Аннотатор скриншотов до `3840px` PNG (`blur`, фигуры, текст, зум/пан, `Undo/Redo`, режим `append`) |
| `rudex-v5-core.js` / `rudex-v5-ui.js` | — | Общие дефолты, санитайзеры и UI-утилиты Studio |

## Опциональные MCP-мосты (`skills/rudex/{pc,phone,ssh}-engine/`)

- **`pc-engine/`:** Windows C#-движок (`src/*.cs`, 17 файлов, сборка через `src/build.ps1` → `bin/rudex-pc.exe`) + `rudex-pc-unix.js` для macOS/Linux + `pc-runner.sh`.
- **`phone-engine/`:** `rudex-phone.js` (чистый Node.js поверх ADB TCP smartsocket `127.0.0.1:5037`, пул shell, нативный `sync:`) + `phone-runner.cmd` / `phone-runner.sh`.
- **`ssh-engine/`:** `rudex-ssh.js` (чистый Node.js поверх системного OpenSSH, пул сессий, 2PC `ssh_transfer`, Read-Only и danger-гарды) + `ssh-runner.cmd` / `ssh-runner.sh`.

## Автотесты (`tests/`)

1. `tests/rudex.test.js` — ядро, локализация, темы, хуки, диагностический слепок, установщик/деинсталлятор, релизная проверка.
2. `tests/rudex-pc-unix.test.js` — macOS/Linux PC Control и проверки Windows `rudex-pc.exe`.
3. `tests/rudex-phone.test.js` — протокол ADB smartsocket, `sync:`, DSL, безопасность, редактирование секретов.
4. `tests/rudex-ssh.test.js` — пул SSH, Read-Only / danger-гарды, `ssh_file`, `ssh_transfer` (вкл. 2PC), редакция секретов.
5. `tests/chrome-devtools-launcher.test.js` — SemVer и поиск `chrome-devtools-mcp`.
6. `tests/rudex-edit.test.js` — аудио-DSP, Beatmap v2, Nano Banana 3 PNG/слои, `puppetPhysics.ts`, `validate-render`, тумблер `videoEdit`.
7. `tests/rudex-next.test.js` — рендерер Studio, виджеты, Live Edits, вкладка Монтажа, темы и локализация.
8. `tests/rudex-wave0-regressions.test.js` — регрессии сохранности данных, безопасности, ускорений и GLSL/CameraRig.
9. `tests/rudex-partner.test.js` — выбор модуля, диагностика, обмен вопросами с тестовым исполнителем, очередь, профили и голос.
10. `tests/rudex-pc-cycle.test.js` — тест Windows-сборки на искусственных кадрах и таймерах без нажатий.
