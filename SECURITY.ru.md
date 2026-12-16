# Безопасность и прозрачность Rudex

> [English](SECURITY.md) · **Русский**

Этот документ описывает модель угроз, сетевые обращения, локальные файлы, механизм патчинга Antigravity, бинарные компоненты и способы независимой проверки Rudex.

---

## 1. Строгий opt-in для MCP-мостов (`0` серверов из коробки)

Начиная с **`v6.4.5`**, все три MCP-моста с системным доступом **выключены по умолчанию** при чистой установке:

| MCP-сервер | Область доступа | По умолчанию (новая установка) | Дополнительная защита |
|---|---|---|---|
| `rudex_pc` | Окна, UI Automation, мышь/клавиатура, буфер обмена | **Выключен** (`enabled: false`) | `allowHostShell: false` по умолчанию (`desktop_shell` отключён), denylist интерпретаторов и опасных флагов Chromium/Electron, ACL на Named Pipe (Windows), рекурсивная проверка симлинков/junction |
| `rudex_phone` | Android / TV / эмуляторы по ADB | **Выключен** (`enabled: false`) | Режим `readOnly`, только loopback ADB (`127.0.0.1:5037`), блок опасных shell-команд, строгая восьмеричная строка `mode`, редактирование токенов/VPN URI, TTL `60 с` на `@eN` |
| `rudex_ssh` | Подключённые VPS по системному OpenSSH | **Выключен** (`enabled: false`) | Пароли не сохраняются (одноразовый `SSH_ASKPASS` с ACL или pairing-токен `RDXVPS1:`), `StrictHostKeyChecking` ограничен `yes`/`accept-new`, per-host и глобальный Read-Only, подтверждение опасных команд, 2-фазный `vps → vps` с pre-rename SHA-256 |

- Если все 3 моста выключены, файл `~/.gemini/config/plugins/rudex/mcp_config.json` **не создаётся**.
- Включить или выключить любой мост (или перевести в Read-Only) можно в **Rudex Studio → Агент**.
- Существующие пользовательские конфиги (`agy_studio_settings.json`, где явно записано `enabled: true`) при обновлении сохраняются.
- Для принудительного отключения всех трёх MCP-мостов при установке (только локализация, темы, обои, виджеты, Live Edits и голос) предусмотрен флаг:
  ```bash
  node skills/rudex/scripts/install.js --ui-only
  ```

---

## 2. Все внешние сетевые обращения

Rudex **не содержит** внешней аналитики, рекламы, трекинга или скрытых серверов. Телеметрия TPS (`skills/rudex/resources/telemetry-engine.js`) работает полностью локально в окне IDE.

| Хост / назначение | Когда вызывается | Ограничения |
|---|---|---|
| `github.com`, `api.github.com`, `codeload.github.com`, `raw.githubusercontent.com` | Установка/обновление, проверка `releases/latest` (Atom fallback) | Строгий allowlist, привязка к репозиторию `Ivan0967pro/Rudex`, запрет HTTP-даунгрейда и path traversal |
| `release-assets.githubusercontent.com`, `objects.githubusercontent.com` | Редирект скачивания `rudex-v<версия>.zip` и `SHA256SUMS.txt` | Только HTTPS, проверка SHA-256 архива, снятие заголовков при кросс-доменном редиректе |
| `clients5.google.com` | **Только** если вручную включён перевод мыслей агента | HTTPS без редиректов/даунгрейда, лимит ответа `2 MB`, предварительное маскирование секретов, токенов, PEM/PGP, путей и блоков кода |
| `generativelanguage.googleapis.com` | **Только** если пользователь вручную запускает `nb3-layers.js` с ключом `GEMINI_API_KEY` | Только HTTPS, ключ передаётся в заголовке `x-goog-api-key` (никогда в URL), ограниченный ретрай только на `429`/`503` |
| `fonts.googleapis.com`, `fonts.gstatic.com` | **Только** если пользователь вручную выбирает веб-шрифт Google в Типографике Studio | Обычная HTTPS-загрузка шрифта в окне IDE; системные/локальные шрифты не делают сетевых запросов |
| Внешний IP-echo внутри одноразового pairing-скрипта | **Только** если пользователь вручную запускает на своём VPS сгенерированную команду pairing-онбординга `RDXVPS1:` | Запускается вручную пользователем на сервере, не вызывается в фоне из Antigravity |
| Локальный loopback (`127.0.0.1` / `localhost` / `[::1]`) | Чтение локального языка/квот, локальный прокси переводчика, ADB smartsocket `127.0.0.1:5037` | Проверка через `new URL()` с запретом userinfo и non-loopback хостов |

---

## 3. Патчинг `app.asar`, предпросмотр (`--dry-run`) и откат

У Google Antigravity 2.0 пока нет официального API для локализации интерфейса, кастомных тем/обоев, HUD-виджетов и встроенных Live Edits, поэтому установщик распаковывает `resources/app.asar` в `resources/app` и сохраняет нетронутый оригинал рядом как `resources/app.asar.orig-<версия>`.

- **Затрагиваемые файлы внутри `resources/app/dist/` (16 основных + 1 опциональный):**
  `main.js`, `preload.js`, `i18nMain.js` *(добавляемый модуль Rudex)*, `customScheme.js`, `tray.js`, `updater.js`, `menu.js`, `ipcHandlers.js`, `provisionSplash.js`, `ideInstall/wizardHtml.js`, `remote/disconnectedPage.js`, `remote/sshPrompts.js`, `deviceChooser.js`, `webviewPopupSecurity.js`, `webauthn.js`, `remote/remoteManager.js`, а также опциональный нуль-чек в `wcvBrowserRegistry.js` *(обход стокового `TypeError: isDestroyed` при закрытии вкладки браузера; пропускается без предупреждений, если исправлено в новой версии Antigravity)*.
- **Проверка до выкладки:** патч собирается во временную директорию `stagingDir`, все пропатченные JS-файлы проходят синтаксическую проверку `vm.Script`, и только после успеха обновляется `resources/app`.
- **Защита обновлений IDE (`versionGuard`):** при официальном обновлении Antigravity проверяется заголовок ASAR и SHA-256 бэкапа; битый архив не используется для удаления рабочей папки.
- **Предпросмотр без изменений на диске:**
  ```bash
  node skills/rudex/scripts/install.js --dry-run
  node skills/rudex/scripts/uninstall.js --dry-run
  ```
- **Полный откат к оригинальному английскому Antigravity:**
  ```bash
  node skills/rudex/scripts/uninstall.js
  ```
  Восстанавливает стоковый `app.asar`, удаляет `resources/app`, снимает переопределения флагов, очищает MCP-записи/хуки/кэш схем Rudex и записывает tombstone-флаг (`rudex_uninstalled.flag`), предотвращая повторный автопатч.

---

## 4. Почему в `hooks.json` используется `node --import=data:text/javascript,...`

Antigravity запускает команды из стокового [hooks.json](hooks.json) **из рабочей директории текущего проекта пользователя** (а не из папки плагина), на Windows под `cmd /c` (где кавычки `"` и `'` ломаются при экранировании), и без единого кросс-платформенного синтаксиса домашнего каталога (`%USERPROFILE%` vs `$HOME`). Чтобы хук работал без кавычек и никогда не загружал код из недоверенного `process.cwd()`, в стоковом `hooks.json` используется URL-кодированный ESM-загрузчик.

**Точный декодированный код этой строки:**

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

- Стоковый `hooks.json` регистрирует **только** `SessionStart`, `PreInvocation` и `Stop` (`PreToolUse` добавляется установщиком/ядром **только** при включении политик ограничений или проверки свежести поиска, и при деплое заменяется на прямой запуск с привязанным путём).
- Проверить соответствие в одну команду:
  ```bash
  node -e 'const h=require("./hooks.json"); console.log(decodeURIComponent(h["rudex-studio"].SessionStart[0].command));'
  ```

---

## 5. Бинарные файлы в `skills/rudex/pc-engine/bin/`

В репозитории находятся только два скомпилированных файла (используются исключительно на Windows и **только** при ручном включении `rudex_pc`):

1. **`rudex-pc.exe`** — собирается из 17 открытых исходных файлов `skills/rudex/pc-engine/src/*.cs` встроенным в Windows компилятором .NET Framework `csc.exe` (без сторонних SDK). Примечание: .NET Framework `csc.exe` записывает метку времени/MVID в PE-заголовок, поэтому локальная пересборка воспроизводит исходники и IL, но может отличаться по SHA-256; [CI](.github/workflows/ci.yml) собирает бинарник с нуля на каждом коммите и логирует хэши до/после сборки:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File skills/rudex/pc-engine/src/build.ps1
   Get-FileHash skills/rudex/pc-engine/bin/rudex-pc.exe -Algorithm SHA256
   ```
2. **`Interop.UIAutomationClient.dll`** — стандартная COM interop-сборка (RCW-обёртка) к системной библиотеке Windows `UIAutomationCore.dll` для доступа к UI Automation 3 из .NET Framework. В дорожной карте — замена на встроенные `[ComImport]`-объявления в `.cs`, чтобы убрать последние бинарники из git.

На **macOS** и **Linux** оба файла не выполняются — вместо них используется открытый Node.js-модуль `skills/rudex/pc-engine/rudex-pc-unix.js`.

---

## 6. Локальные данные и диагностический слепок

- Настройки, черновики и история хранятся локально в каталоге `userData` Antigravity (на Windows — `%APPDATA%\Antigravity\agy_studio_*.json`).
- В режиме диагностического слепка (`Rudex Studio → Настройки → Система и язык`) перед выгрузкой автоматически вырезаются токены (вкл. `RDXVPS1:`, `Bearer`, API-ключи, JWT), `scheme://userinfo@`, PEM-блоки, пути пользователей, `data:`-URL, имена медиафайлов, строковые значения селекторов и данные SSH-хостов.

---

## 7. Сообщить об уязвимости

Если вы нашли проблему безопасности, пожалуйста, не публикуйте рабочий эксплойт публично — откройте private security advisory во вкладке **Security → Advisories** репозитория [Ivan0967pro/Rudex](https://github.com/Ivan0967pro/Rudex) (или создайте Issue без чувствительных деталей, чтобы связаться с мейнтейнером).
