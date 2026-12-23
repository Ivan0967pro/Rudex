#!/usr/bin/env node
"use strict";

// No application imports, subprocesses or requests. Works in a checkout or plugin.
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const base = path.resolve(__dirname, "../../..");
const topics = [
  ["pc", "Окна и мышь", "пк экран клик мышь снимок uia ocr windows desktop компьютер paint", "rudex-pc", "pc-engine/src/CommandRouter.cs", "rudex-pc-cycle", "Один исполнитель на окно. После действия проверь элемент или кадр."],
  ["phone", "Android и ТВ", "телефон андроид тв adb адб android tv эмулятор", "rudex-phone", "phone-engine/rudex-phone.js", "rudex-phone", "Проверь serial устройства, затем запроси info с detail=brief."],
  ["ssh", "Серверы", "vps впс сервер хост linux удалённый ssh деплой", "rudex-ssh", "ssh-engine/rudex-ssh.js", "rudex-ssh", "Для одного рабочего пространства есть штатный SSH. Для нескольких целей укажи список hosts."],
  ["codex", "Второе мнение", "кодекс codex консультация вместе ревью напарник", "rudex-codex", "../rudex-codex/scripts/bridge.js", "rudex-partner", "Studio → Агент → Codex → Проверить CLI. Включай по запросу."],
  ["voice", "Диктовка", "голос речь микрофон диктовка звук stt термины", "rudex", "resources/rudex-optimizer.js", "rudex-partner", "Проверь автозамену IT-терминов. Для голосового диалога используй Gemini Live."],
  ["agent", "Инструкции агента", "агент хук правила роли профили live edits hooks swarm", "rudex", "scripts/rudex-hook.js", "rudex-partner", "Проверь профиль чата и наследование ограничений. Держи оба matcher в install.js и i18n-main.js синхронными."],
  ["studio", "Панель Studio", "студия панель интерфейс меню виджет ui настройки навигация", "rudex", "resources/studio-panel.js", "rudex-next", "Ctrl+Alt+P. Стили рядом в studio-styles.js."],
  ["theme", "Темы и обои", "тема темы оформление стили обои css theme", "rudex", "resources/theme-engine.js", "rudex-next", "Проверь светлый и тёмный фон, контраст и настройки движения."],
  ["language", "Язык интерфейса", "язык локализация перевод русский русификация i18n ru", "rudex", "resources/dictionary-ru.json", "rudex", "Ctrl+Alt+L. Для переменных строк используй dynamic-rules-ru.js."],
  ["monitor", "Скорость и квоты", "tps токены скорость квоты контекст расход монитор", "rudex", "resources/telemetry-engine.js", "rudex", "Отделяй локальное измерение скорости от квот провайдера."],
  ["edit", "Монтаж", "анимация монтаж видео бит edits ffmpeg remotion", "rudex-edit", "../rudex-edit/scripts/rudex-edit-cli.js", "rudex-edit", "Проверь, что модуль включён. Сначала короткий фрагмент, затем полный рендер."],
  ["setup", "Установка и восстановление", "восстановление установка диагностика патч статус обновление ремонт перезапуск перезагрузить рестарт install update recovery restart relaunch resume", "rudex", "scripts/install.js", "rudex", "Начни с --status или --dry-run. Для перезапуска с возвратом в чат используй install.js --install --relaunch --delay 5 --resume-chat auto (см. references/maintenance.md)."],
  ["mcp", "Подключение инструментов", "инструменты mcp подключения плагины транспорт", "rudex", "scripts/mcp-stdio.js", "rudex-partner", "Проверь --health. Наличие записи ещё не проверяет работоспособность сервера."]
];

function routes(query = "") {
  const keys = query.toLowerCase().split(/[^\p{L}\d]+/u).filter(s => s.length > 1);
  return topics.map(([id, title, words, skill, file, suite, tip]) => {
    const tokens = (id + " " + title + " " + words).toLowerCase().split(" ");
    const score = keys.reduce((n, k) => n + (tokens.includes(k) ? 4 :
      k.length >= 4 && tokens.some(t => t.length >= 4 && t.slice(0,4) === k.slice(0,4)) ? 1 : 0), 0);
    return { id, title, score, tip, skill: "skills/" + skill + "/SKILL.md",
      source: path.posix.join("skills/rudex", file), tests: "tests/" + suite + ".test.js" };
  }).filter(r => !query || r.score).sort((a,b) => b.score - a.score);
}

function health(home = os.homedir()) {
  const config = path.join(home, ".gemini", "config");
  const dir = path.join(config, "plugins", "rudex");
  const warnings = [];
  function read(file, label) {
    try {
      const o = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
      if (!o || Array.isArray(o) || typeof o !== "object") throw Error();
      return o;
    } catch (e) {
      if (e.code !== "ENOENT") warnings.push(label + " недоступен или повреждён");
      return {};
    }
  }
  const version = obj => obj.name === "rudex" && /^\d+\.\d+\.\d+$/.test(obj.version) ? obj.version : null;
  const source = version(read(path.join(base, "plugin.json"), "plugin.json"));
  const installed = version(read(path.join(dir, "plugin.json"), "Rudex plugin.json"));
  const local = read(path.join(dir, "mcp_config.json"), "Rudex MCP").mcpServers || {};
  const global = read(path.join(config, "mcp_config.json"), "Global MCP").mcpServers || {};
  const servers = {};
  for (const id of ["pc","phone","ssh","codex"]) {
    const key = "rudex_" + id;
    if (id === "codex" && global[key]) warnings.push("Внешняя запись rudex_codex не управляется переключателем Rudex");
    const entries = [local[id], local[key], id !== "codex" && global[key]].filter(Boolean);
    if (entries.length > 1) warnings.push(key + " указан несколько раз");
    servers[key] = !entries.length ? "нет записи" : entries.every(v => v.disabled === true) ? "отключён" :
      entries.some(v => v.disabled !== true && [v.command,v.url,v.serverUrl].some(s => typeof s === "string" && s.trim())) ?
        "настроен" : "неполная запись";
  }
  if (source && installed && source !== installed) warnings.push("Версия исходников отличается от установленного плагина");
  return { source, installed, servers, warnings, liveProbe: false };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const query = args.filter(a => a !== "--json" && a !== "--health").join(" ").trim();
  const data = args.includes("--health") ? health() : routes(query);
  if (!Array.isArray(data) || args.includes("--json")) console.log(JSON.stringify(data, null, 2));
  else if (!data.length) { console.error("Тема не найдена. Запусти guide.js без параметров для списка."); process.exitCode = 2; }
  else {
    for (const t of data) console.log(query ?
      [t.title, t.tip, t.skill, t.source, t.tests + " (в исходниках)"].join("\n  ") + "\n" :
      t.id.padEnd(10) + t.title);
    if (!query) console.log("\nУкажи тему, например guide.js голос. Для локальной проверки добавь --health.");
  }
}
module.exports = { routes, health };
