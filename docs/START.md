# Rudex · карта проекта

[Обзор](../README.md) · [Архитектура](ARCHITECTURE.md) · [Обслуживание](../skills/rudex/references/maintenance.md) · [Выпуск](RELEASE.md)

## С чего начать

Карта описывает полный проект. В компактном установочном архиве отсутствуют исходники C#, тесты и проектная папка `.agent`. Для разработки открой архив проекта. В полном проекте смотри `docs/AUDIT.md` для исходного аудита и `docs/LIVE.md` для первого сравнения версий.

| Хочу | Где открыть | Как понять, что получилось |
|---|---|---|
| Спросить Codex из Antigravity | [Диалог и передача в чат](../skills/rudex-codex/SKILL.md) · [Адаптер](../skills/rudex-codex/scripts/bridge.js) | `doctor` показывает команды. В ответе на вопрос есть `reply`. В MCP поле `dialog` связывает реплики. |
| Ускорить проверку окна в Windows | [Режим Live](FREEFALL.md) · [Поток команд](../skills/rudex/pc-engine/live-stream.js) | В схеме `desktop_run` есть `after=live`. Для явной проверки ищи `live_status=matched`. |
| Нажать на кнопку в Windows | [ПК](../skills/rudex-pc/SKILL.md) · [Исполнитель](../skills/rudex/pc-engine/src/CommandRouter.cs) · [Кадр](../skills/rudex/pc-engine/src/ScreenCapture.cs) | Свежий элемент или текст подтверждает нужный экран. Проверь `after_error` и `timed_out`. |
| Узнать, что на телефоне или ТВ | [ADB](../skills/rudex-phone/SKILL.md) · [Движок](../skills/rudex/phone-engine/rudex-phone.js) | `phone_devices` с `action=info`, `detail=brief` и конкретным `serial` возвращает активное приложение. Для проверки экрана нужен `phone_observe`. |
| Проверить несколько VPS | [SSH](../skills/rudex-ssh/SKILL.md) · [Движок](../skills/rudex/ssh-engine/rudex-ssh.js) | `ssh_hosts` с `action=status`, `detail=brief` и явными `hosts` проверяет отклик оболочки. Работу сервисов проверяй отдельно. |
| Настроить язык и Studio | [Основной скилл](../skills/rudex/SKILL.md) · [Панель](../skills/rudex/resources/studio-panel.js) · [Словарь](../skills/rudex/resources/dictionary-ru.json) | `Ctrl+Alt+P` открывает Studio, `Ctrl+Alt+L` переключает язык в установленной версии. |
| Настроить голос | [Диктовка](../skills/rudex/resources/rudex-optimizer.js) · [Тесты](../tests/rudex-partner.test.js) | Включи автозамену IT-терминов для диктовки и проверь «эй ди би» в черновике. Для разговора используй штатный голосовой режим. |
| Изменить инструкции агента | [Профили и события](../skills/rudex/scripts/rudex-hook.js) · [События плагина](../hooks.json) · [Маршрут проекта](../.agent/skills/rudex-project/SKILL.md) | Проверь родительский и дочерний чат, прямую и отложенную формы вызова MCP. |
| Найти стили и виджеты | [Темы](../skills/rudex/resources/theme-engine.js) · [CSS](../skills/rudex/resources/studio-styles.js) · [TPS](../skills/rudex/resources/telemetry-engine.js) | Сравни обе темы, узкое и широкое окно, видимость при вводе и записи голоса. |
| Смонтировать видео | [Монтаж](../skills/rudex-edit/SKILL.md) · [CLI](../skills/rudex-edit/scripts/rudex-edit-cli.js) | Проверь короткий фрагмент, затем полный рендер и отчёт о техническом качестве. |
| Установить локально и перезапустить | [Обслуживание](../skills/rudex/references/maintenance.md) · [Установщик](../skills/rudex/scripts/install.js) | `node skills/rudex/scripts/install.js --install --relaunch --delay 5 --resume-chat auto` последним вызовом после тестов. |

## Команды из корня проекта

```powershell
node skills/rudex/scripts/guide.js
node skills/rudex/scripts/guide.js "голос"
node skills/rudex/scripts/guide.js "окна" --json
node skills/rudex/scripts/guide.js --health
node skills/rudex-codex/scripts/bridge.js doctor
node --test tests/rudex-partner.test.js tests/rudex-pc-cycle.test.js
```

`--health` проверяет стандартные файлы установленного плагина и глобальную конфигурацию MCP. Проектные исключения, активную сессию, учётную запись и доступность устройств он не проверяет. `source` относится к файлам, из которых запущена команда. `installed` относится к копии в профиле. Если `installed` пусто, изменение исходников не включит панель в запущенной программе.

## Совместная работа через Rudex

В установленном Rudex открой **Studio → Агент → Codex**, включи связь, нажми **Проверить CLI** и обнови список MCP. Попробуй такой запрос

> Попроси Codex предложить три проверки на случай, когда окно сдвинулось после клика. Передай только этот вопрос. Сверь ответ с кодом и выбери одну проверку.

Команда `doctor` работает без вызова модели. [Модуль Codex](../skills/rudex-codex/SKILL.md) возвращает ответ и ссылку на отдельный чат Astra через `codex_consult`. Для новой задачи передай `workspace`, `task`, `message` и `newTask: true`. Для уточнений указывай ту же папку и задачу, заменив `newTask` на полученный `dialog`. Для передачи сообщения в выбранный чат используй предпросмотр `codex_queue`. Ответ из очереди не возвращается автоматически. Отключение находится в той же вкладке.

## Проверка правок

Изменения C# требуют сборки [Windows-движка](../skills/rudex/pc-engine/src/build.ps1). Сравнивай скомпилированный файл со свежими исходниками. Для проверки совместимости UI используй `node skills/rudex/scripts/install.js --dry-run`. Для локальной установки с перезапуском и возвратом в чат используй `node skills/rudex/scripts/install.js --install --relaunch --delay 5 --resume-chat auto` последним вызовом (не запускай ручные `Start-Process`/`taskkill`). Для разработки плагина без активации UI достаточно проверки исходников и тестов. Перед публикацией пройди [весь список выпуска](RELEASE.md).
