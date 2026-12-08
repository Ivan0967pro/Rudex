# Правило публикации обновлений Rudex на Git / GitHub

Когда пользователь просит залить / отправить / выпустить обновление Rudex на Git или GitHub:

1. **Не ограничивайся одним `git push origin main`!** Встроенный автообновитель Rudex (`updater-core.js`) в первую очередь проверяет `GitHub Releases` (`/releases/latest`) с архивом `rudex-v<версия>.zip` и контрольной суммой `SHA256SUMS.txt`.
2. Убедись, что версия обновлена синхронно в `plugin.json`, `README.md`, `install.ps1`, `install.sh`, `uninstall.sh`, `Install-Rudex.cmd`, `Uninstall-Rudex.cmd`, `studio-panel.js`, `i18n-main.js`, `install.js`, `zip-builder.js` и `tests/rudex.test.js`.
3. Прогони автотесты (`node --test tests/rudex.test.js`) и опубликуй полноценный релиз единой командой:
   ```bash
   node skills/rudex/scripts/release.js
   ```
4. После публикации убедись, что `git status -sb` чист (`HEAD === origin/main`), а релиз `v<версия>` помечен `Latest` на GitHub и проходит `checkRemoteRelease({ bypassCache: true })`.
