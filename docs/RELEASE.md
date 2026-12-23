# Правило публикации обновлений Rudex на Git / GitHub

Когда пользователь просит залить / отправить / выпустить обновление Rudex на Git или GitHub:

1. **Не ограничивайся одним `git push origin main`!** Встроенный автообновитель Rudex (`updater-core.js`) в первую очередь проверяет `GitHub Releases` (`/releases/latest`) с архивом `rudex-v<версия>.zip` и контрольной суммой `SHA256SUMS.txt`.
2. Убедись, что версия обновлена синхронно в `plugin.json`, `README.md`, `README.en.md`, `install.ps1`, `install.sh`, `uninstall.sh`, `Install-Rudex.cmd`, `Uninstall-Rudex.cmd`, `skills/rudex/resources/studio-panel.js`, `skills/rudex/scripts/i18n-main.js`, `skills/rudex/scripts/install.js`, `skills/rudex/scripts/zip-builder.js` и `tests/rudex.test.js`.
3. Прогони все наборы автотестов (`node --test tests/rudex.test.js tests/rudex-ssh.test.js tests/rudex-phone.test.js tests/rudex-pc-unix.test.js tests/rudex-edit.test.js tests/rudex-next.test.js tests/chrome-devtools-launcher.test.js tests/rudex-wave0-regressions.test.js tests/rudex-partner.test.js tests/rudex-pc-cycle.test.js` — для TypeScript-тестов `rudex-edit` требуется Node >= 22.18) и опубликуй полноценный релиз единой командой:
   ```bash
   node skills/rudex/scripts/release.js
   ```
4. После публикации убедись, что `git status -sb` чист (`HEAD === origin/main`), а релиз `v<версия>` помечен `Latest` на GitHub и проходит `checkRemoteRelease({ bypassCache: true })`.
5. В коммитах, подготовленных с участием Gemini в Google Antigravity, добавляй в конец сообщения трейлеры `Co-authored-by: Gemini <gemini@google.com>` и `Co-authored-by: Google Antigravity <antigravity@google.com>`.
