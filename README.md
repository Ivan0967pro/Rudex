<div align="center">
  <img src="assets/logo.svg" alt="Rudex" width="76" height="76" />
  <h1>Rudex</h1>
  <p><strong>Русский</strong> · <a href="README.en.md">English</a></p>
  <p><strong>Студия кастомизации и расширений для Google Antigravity 2.0: перевод RU ↔ EN, 26 тем и своё окно Studio, дополнения на лету, виджеты TPS и квот, черновики, аннотатор, Codex и opt-in модули ПК, Android (ADB), VPS и Монтаж.</strong></p>

  <p>
    <img src="https://img.shields.io/badge/version-6.8.0-d97757?style=flat-square" alt="Version 6.8.0" height="20" />
    <a href="https://github.com/Ivan0967pro/Rudex/actions/workflows/ci.yml"><img src="https://github.com/Ivan0967pro/Rudex/actions/workflows/ci.yml/badge.svg?style=flat-square" alt="CI" height="20" /></a>
    <img src="https://img.shields.io/badge/OS-Windows%20%7C%20macOS%20%7C%20Linux-2f855a?style=flat-square" alt="Windows | macOS | Linux" height="20" />
    <img src="https://img.shields.io/badge/Antigravity-2.0-262624?style=flat-square" alt="Google Antigravity 2.0" height="20" />
    <img src="https://img.shields.io/badge/locale-RU%20%E2%86%94%20EN-788c5d?style=flat-square" alt="RU / EN" height="20" />
    <img src="https://img.shields.io/badge/license-MIT-9e9b91?style=flat-square" alt="MIT License" height="20" />
  </p>

  <p>
    <a href="#установка">Установка</a> ·
    <a href="#возможности">Возможности</a> ·
    <a href="#скриншоты">Скриншоты</a> ·
    <a href="#горячие-клавиши">Клавиши</a> ·
    <a href="#удаление-и-cli">CLI и удаление</a> ·
    <a href="#faq-и-безопасность">Безопасность</a> ·
    <a href="#что-нового-в-v680">Что нового (v6.8.0)</a>
  </p>
</div>

---

**[Карта проекта](docs/START.md)** · [Архитектура](docs/ARCHITECTURE.md) · [Безопасность](SECURITY.ru.md) · [Codex](skills/rudex-codex/SKILL.md) · [ПК](skills/rudex-pc/SKILL.md) · [Android (ADB)](skills/rudex-phone/SKILL.md) · [VPS (SSH)](skills/rudex-ssh/SKILL.md)

## Установка

### Windows 10 / 11 (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Ivan0967pro/Rudex/main/install.ps1 | iex
```

### macOS и Linux (Bash)

```bash
curl -fsSL https://raw.githubusercontent.com/Ivan0967pro/Rudex/main/install.sh | bash
```

**Требования:** Google Antigravity 2.0 (Windows 10/11, macOS или Linux) и Node.js `>= 18.19` *(рекомендуется `20.6+`)*.

> **По умолчанию `0` MCP-серверов (строгий opt-in):** на чистой установке `rudex_pc`, `rudex_phone`, `rudex_ssh`, `rudex_codex` и `rudex-edit` выключены и включаются вручную в **Rudex Studio → Агент → Модули** (флаг `--ui-only` принудительно отключает их и при обновлении).

---

## Возможности

Все настройки открываются в **Rudex Studio** (`Ctrl+Alt+P` / `Cmd+Alt+P`), а каждый модуль включается отдельно.

- **Язык `RU ↔ EN` и мысли агента** — переключение интерфейса на лету (`Ctrl+Alt+L`), словарь на **4 159** записей + **513** динамических правил и системный Electron (меню, трей, диалоги). По желанию включается перевод `Thinking` и шагов `Работал …` без траты токенов модели (Google Translate с маскировкой секретов или локальный **LibreTranslate** `127.0.0.1`).
- **26 тем, стили UI, обои и окно Studio** — 26 тёмных и светлых палитр (включая `Antigravity Белая`, `Claude Code`, `Codex`, `OpenCode`, `liquid-glass`, `obsidian-glass`), 4 смешиваемых стиля UI с живым предпросмотром, 6 слотов шрифтов и 8 пар, фото/GIF/видео-обои + 13 градиентов, снег и осенние листья с выбором FPS. Окно самой **Rudex Studio** настраивается отдельно: 8 стилей окна, 4 раскладки, прозрачность, затемнение фона, размытие до `32px`, радиус от `0px`, плотность и ширина сайдбара.
- **Инспектор элементов («Прицел»)** — по `Ctrl+Alt+E` кликните на любой блок и измените цвет, фон, прозрачность, рамку, шрифт, отступы, позицию или скройте/переименуйте его; аварийный сброс — `Ctrl+Alt+Shift+R`.
- **Виджеты TPS и реальных квот** — компактный индикатор в шапке (`inline-header`) или плавающее окно со скоростью ответа (`TPS`), графиком и счётчиком других окон (`+N`), плюс карточка реальных 5-часовых и недельных квот `Gemini` и `Claude / GPT` напрямую из RPC с таймером сброса.
- **Дополнения на лету, черновики и аннотатор** — **Live Edits** позволяют дописать правку, кинуть файл, скриншот или голосовое, не останавливая текущий ход агента. Черновики с вложениями сохраняются отдельно на каждый чат, последние 20 отправок лежат в истории, чат выгружается в ZIP, а по `Ctrl+Alt+S` открывается встроенный аннотатор скриншотов.
- **Агент, профили и Мастерская AGY** — тумблеры инструментов, изолированный характер чата, профили, режимы `cautious` / `readonly` и визуальный редактор `Rules`, `Skills`, `MCP` и `Hooks`.
- **Опциональные модули (`Агент → Модули`)** — раздельные вкладки со сворачиваемыми описаниями возможностей:
  - **Серверы (VPS)** (`rudex-ssh`) — мульти-VPS флот в одном окне: параллельные команды, постоянный пул OpenSSH, ProxyJump, diff/правка конфигов и передача `VPS ↔ VPS` со сжатием; вход по ключу, паролю (автонастройка Ed25519 без сохранения пароля), коду `RDXVPS1:` или импорту `~/.ssh/config`.
  - **ПК** (`rudex-pc`) — фоновое управление окнами, приложениями, буфером обмена и громкостью, UIA3/OCR, `desktop_paint` и CLI `rudex-motion.js` (Windows — нативный C#-движок, macOS/Linux — preview).
  - **Android (ADB)** (`rudex-phone`) — постоянный smartsocket-движок по USB/Wi-Fi для смартфонов, Android TV и эмуляторов: снимки, компактное UI-дерево (`@eN`), пакетные действия, файлы и режим `RO`.
  - **Codex** (`rudex-codex`) — второе мнение и аудит через `gpt-6.3-astra` в отдельном сохраняемом чате на задачу (`medium`/`high`, read-only, проверка по журналу, передача проверенных фрагментов файлов).
  - **Монтаж** (`rudex-edit`) — анализ битов и дропов, 2D-анимация персонажа (`S8 / Remotion`), параллакс, мастеринг FFmpeg и экспорт в CapCut / After Effects.
- **Чистый голос, слепок и безопасный откат** — диктовка остаётся на штатном движке Antigravity (`native`) с 5 независимыми опциями поверх; 1-клик экспорт очищенного JSON-слепка для баг-репортов (без чатов, ключей и IP); автовосстановление после обновлений Antigravity, автономный Центр восстановления вне `app.asar` и полный откат до стокового `app.asar`.

<details>
<summary><strong>Подробности: диагностический слепок для баг-репорта</strong></summary>

1. Откройте **Rudex Studio → Настройки → Система и язык**.
2. Нажмите **«Скачать слепок»** (`.json`) или **«Копировать JSON»** и приложите к [Issue](https://github.com/Ivan0967pro/Rudex/issues).

В слепок (`rudex-diagnostic-snapshot`) попадают только метаданные версии, геометрия окна, отличия настроек от дефолтов, координаты виджетов/панелей, аудит `elementOverrides`, CSS-токены и хвост лога. Тексты/названия чатов, черновики, медиа/base64, SSH-хосты/IP/ключи, серийники Android, email и токены (`Bearer`, JWT, `sk-`, `gh*`, `AIza`, `ya29`, `xox*`, `AKIA`) автоматически исключаются и маскируются.

</details>

---

## Скриншоты

Реальные снимки **Rudex Studio** *(личные данные скрыты; `docs/screenshots/` не входит в релизный ZIP)*.

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Оформление → Стиль UI</strong><br /><br />
      <img src="docs/screenshots/studio-appearance.png" alt="Rudex Studio: Оформление — Стиль UI" />
    </td>
    <td width="50%" align="center">
      <strong>Оформление → Текст и макет</strong><br /><br />
      <img src="docs/screenshots/studio-typography.png" alt="Rudex Studio: Оформление — Текст и макет" />
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <strong>Виджеты → Лимиты и квоты</strong><br /><br />
      <img src="docs/screenshots/studio-monitor.png" alt="Rudex Studio: Виджеты — Лимиты и квоты" />
    </td>
    <td width="50%" align="center">
      <strong>Агент и модули</strong><br /><br />
      <img src="docs/screenshots/studio-persona.png" alt="Rudex Studio: Агент и модули" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <strong>Настройки → Система и язык</strong><br /><br />
      <img src="docs/screenshots/studio-export-quotas.png" alt="Rudex Studio: Настройки — Система и язык" width="76%" />
    </td>
  </tr>
</table>

---

## Горячие клавиши

| Сочетание | Действие |
| :--- | :--- |
| `Ctrl + Alt + P` | Открыть / закрыть Rudex Studio |
| `Ctrl + Alt + L` | Переключить язык (`RU ↔ EN`) |
| `Ctrl + Alt + E` | Включить / выключить Инспектор элементов |
| `Ctrl + Alt + Shift + R` | Сбросить все правки Инспектора |
| `Ctrl + Alt + S` | Открыть аннотатор скриншотов |
| `Ctrl + Alt + A` | Открыть Пульт агента |
| `Ctrl + Alt + Q` | Показать / скрыть виджет лимитов |
| `Ctrl + Alt + H` | Режим Zen UI |
| `Ctrl + Alt + T` / `D` | Переключить тему / светлый-тёмный режим |
| `Ctrl + Alt + W` | Переключить обои (`+ Shift` — вкл/выкл) |
| `Ctrl + Alt + V` | Запустить / остановить диктовку |
| `Ctrl + +` / `−` / `0` | Масштаб интерфейса (`Ctrl + колесо` — зум обоев) |

<sub>На macOS вместо `Ctrl` используется `Cmd` (`⌘`). Все сочетания переназначаются в **Настройки → Клавиши** (поддерживаются и одиночные клавиши вроде `PageUp` / `F1–F24`).</sub>

---

## Удаление и CLI

```bash
git clone https://github.com/Ivan0967pro/Rudex.git
cd Rudex
node skills/rudex/scripts/install.js --dry-run
```

- **Windows:** установка — [Install-Rudex.cmd](Install-Rudex.cmd) или `powershell -ExecutionPolicy Bypass -File .\install.ps1 -RestartApp`; удаление — [Uninstall-Rudex.cmd](Uninstall-Rudex.cmd) или `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Uninstall -RestartApp`.
- **macOS / Linux:** установка — `chmod +x install.sh uninstall.sh && ./install.sh`; удаление — `./uninstall.sh`.
- **Флаги `install.js`:** `--dry-run`, `--ui-only`, `--status`, `--plugin-only`, `--recovery-ui`, `--relaunch [--delay 5] [--resume-chat auto]`.
- **Флаги `uninstall.js`:** `--dry-run`, `--keep-plugin` *(откатить только `app.asar`, сохранив плагин)*.

---

## Платформы

| Модуль | Windows 10/11 | macOS | Linux |
| :--- | :---: | :---: | :---: |
| Русификация (`RU ↔ EN`), Rudex Studio, 26 тем и обои | Полная | Полная | Полная |
| Виджеты, лимиты, Live Edits, черновики, аннотатор, ZIP | Полная | Полная | Полная |
| `rudex-phone` (Android ADB), `rudex-ssh` (VPS), `rudex-codex`, `rudex-edit` | Полная | Полная | Полная |
| `rudex-pc` (управление ПК) | Полная | Preview | Preview |

<sub>На macOS / Linux используется [rudex-pc-unix.js](skills/rudex/pc-engine/rudex-pc-unix.js) (*preview*).</sub>

---

## FAQ и безопасность

Подробнее о модели угроз, хостах, `hooks.json` и проверке `SHA-256` — в [SECURITY.ru.md](SECURITY.ru.md) и [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

<details>
<summary><strong>Сеть и автообновления</strong></summary>

Телеметрии нет — все метрики TPS локальны. Перевод мыслей, офлайн-уведомления и Google Fonts выключены по умолчанию. Проверка релизов обращается только к метаданным `Ivan0967pro/Rudex` на GitHub; архивы проверяются по `SHA256SUMS.txt` с allowlist хостов и защитой от Zip-Slip / zip-бомб / symlink.

В **Настройки → Система и язык → Обновления Rudex** можно добровольно включить «Автообновление Rudex при простое» (выкл. по умолчанию): ставит только проверенный по SHA-256 стабильный релиз после 5 минут без ввода, 90 секунд без активных агентов и подтверждения простоя от каждого открытого окна (без черновиков и открытой Studio). Применяется со следующего обычного запуска.

</details>

<details>
<summary><strong>Предупреждение SmartScreen для <code>rudex-pc.exe</code></strong></summary>

`skills/rudex/pc-engine/bin/rudex-pc.exe` не имеет платной подписи Authenticode и запускается только на Windows, если вы сами включите модуль **ПК**. Его можно пересобрать из открытых C#-исходников скриптом [build.ps1](skills/rudex/pc-engine/src/build.ps1).

</details>

<details>
<summary><strong>Как работает удаление и откат</strong></summary>

Перед патчингом сохраняется оригинальный `app.asar.orig-<версия>`. Удаление восстанавливает стоковый `app.asar`, очищает записи Rudex в `mcp_config.json`, удаляет плагин/флаги и ставит `rudex_uninstalled.flag`, чтобы автовосстановление не срабатывало.

</details>

---

## Что нового в v6.8.0

- **26 тем, белая палитра Antigravity и чистый выбор слоёв** — каталог расширен с 19 до 26 тем в светлых/тёмных парах (`Antigravity Белая` / `Тёмная`, `Mint`, `Clay`, `Sakura`, `Iris`, `Deep Ocean` и др.) с проверкой контраста и до 30 профилей настроек; в **Оформлении** исправлены чипы (`Тема:` / `Стиль UI:`), точные счётчики фильтров и возвращён живой предпросмотр `Стиль UI`.
- **Прокачанная кастомизация окна Rudex Studio** — 8 стилей окна (добавлена `Antigravity · Белая`, адаптивные стили подстраиваются под все 26 тем), живой мини-предпросмотр, прозрачность (`55–100%`), затемнение фона, размытие до `32px` (снят лимит `18px`), скругление от `0px`, плотность, ширина сайдбара, изолированный акцент окна, шрифт, стиль шапки и режим анимаций.
- **Переработанный раздел «Агент и модули»** — раздельные строки для разделов и `МОДУЛИ`, независимые вкладки **ПК** и **Android (ADB)**, единые сворачиваемые блоки возможностей со стрелочкой для всех 5 модулей и улучшенный мост **Gemini ↔ Codex** (`gpt-6.3-astra`, сохраняемый чат на задачу, проверяемые фрагменты файлов, список последних чатов в Studio).
- **Безопасное автообновление при простое и новые плашки** — опциональное автообновление по простою всех окон, пошаговый прогресс-бар в плашках, сохранение отключённого `SKILL.md.disabled` при обновлениях и полная очистка при удалении.
- **Измеримые ускорения и аудит надёжности (394/395 тестов)** — `dom-translator` ускорен до **34.7×** (`exactMap`-first + кэш предков), кэш-хиты `telemetry-engine` в **15.7×** (`0 qsa/tick`), `verifyJsFilesSyntax` в **8.8×**, `theme-engine` в **3×** меньше `gbcr`, `zip-builder` до **3.1×** (Slim ZIP `< 2 MiB`), `saveStudioChats` в **1.87×**; закрыты P0-баги перезапуска (`ELECTRON_RUN_AS_NODE` и защита нового `app.asar`), утечки JSON-секретов в диагностике, баги закрытия/черновиков Studio, телеметрии «Других окон» и всех MCP-модулей (включая пересобранный `rudex-pc.exe`).

<details>
<summary><strong>История предыдущих релизов — полный список на GitHub Releases</strong></summary>

Полные заметки по каждой версии доступны на странице **[GitHub Releases](https://github.com/Ivan0967pro/Rudex/releases)**.

- **v6.7.0 — v6.7.1** — поддержка Antigravity `v2.43.0`, handover-перезапуск, фикс узкого Split View, фикс лагов Windows 11 и мерцания меню «Инструменты», модуль `rudex-codex` и `guide.js`.
- **v6.6.0 — v6.6.2** — автономный Центр восстановления вне `app.asar`, обход 403 GitHub API, контекст Gemini 4 `512K`, 5-волновой аудит безопасности и ускорений, одиночные хоткеи (`PageUp`/`F1–F24`) и фикс `• 0 TPS`.
- **v6.5.0** — живые квоты с нативным спиннером, «Скачать чат» в меню `⋮` и модуль видеомонтажа `rudex-edit`.
- **v6.4.0 — v6.4.8** — мульти-VPS SSH-флот (`rudex-ssh`), Android ADB (`rudex-phone`), строгий `0 MCP` по умолчанию, диагностический слепок JSON, `SECURITY.md` и кроссплатформенный CI.
- **v4.4.0 — v6.3.3** — Rudex Studio, Canvas2D-эффекты (снег/листья), 4 стиля UI, реальные квоты RPC, Live Edits, черновики, аннотатор, Мастерская AGY, перевод мыслей и macOS/Linux.

</details>

---

## Контрибьюторы и благодарности

- **[Ivan0967pro](https://github.com/Ivan0967pro)** — идея, архитектура и развитие Rudex.
- **[Max (@lenentwin)](https://github.com/lenentwin)** — автор [lenentwin/edit-skill](https://github.com/lenentwin/edit-skill) (MIT): принципы видеомонтажа, 7-слойная композиция, Beatmap v2, GLSL-шейдеры и Remotion-компоненты, адаптированные в `rudex-edit` (см. [THIRD_PARTY_NOTICES.md](skills/rudex-edit/THIRD_PARTY_NOTICES.md)).

---

<sub>Лицензия [MIT](LICENSE) · Идея и руководство: [Ivan0967pro](https://github.com/Ivan0967pro) · Модуль монтажа: [lenentwin](https://github.com/lenentwin) · Код и аудит с <strong>Gemini</strong> (Google Antigravity). Независимый open-source проект, не связанный с Google LLC.</sub>
