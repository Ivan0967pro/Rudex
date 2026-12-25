"use strict";

/**
 * Rudex 5.0 Core Module (browser-safe, zero Node imports):
 * - Agent Feature Toggles (all default to Auto; optional quick presets)
 * - Configurable Keybinding definitions & recorder formatter
 * - Standalone "Only Limits" screen widget renderer & styling
 * - Visual UI Zones map & Live Element Picker (smart stable selector + floating inspector)
 * - Native Composer Inline "Send Live Edit" + Quick Agent Popover bridge
 * - Extra Shadow DOM CSS strictly aligned with studio-styles.js editorial design tokens
 */

const RV5_ICON_PATHS = {
  crosshair: '<circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  eye: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  starFilled: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="currentColor"/>',
  sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
  auto: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>',
  arrowUpRight: '<line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/>',
  refresh: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/>',
};

function rv5IconSvg(name, size) {
  const s = size || 13;
  const p = RV5_ICON_PATHS[name] || RV5_ICON_PATHS.gear;
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

const RUDEX_AGENT_PRESETS = [
  {
    id: "default",
    iconKey: "auto",
    icon: "",
    nameRu: "Авто (по умолчанию)",
    nameEn: "Auto (default)",
    descRu: "Все тумблеры в Авто — агент сам выбирает инструменты по задаче",
    descEn: "All toggles on Auto — agent decides per task",
    profile: {
      presetId: "default",
      presetLabel: "Авто",
      enabled: false,
      subagents: "auto",
      webSearch: "auto",
      browser: "auto",
      planFirst: "auto",
      autoVerify: false,
      deepMode: false,
      conciseness: "balanced",
      safetyMode: "normal",
    },
  },
  {
    id: "all-tools",
    iconKey: "sparkles",
    icon: "",
    nameRu: "Все инструменты",
    nameEn: "All Tools",
    descRu: "Субагенты параллельно, веб-поиск, план, автопроверка и режим «До конца»",
    descEn: "Parallel subagents, web search, plan checklist, auto-tests & finish thoroughly",
    profile: {
      presetId: "all-tools",
      presetLabel: "Все инструменты",
      enabled: true,
      subagents: "parallel",
      webSearch: "always",
      browser: "auto",
      planFirst: "strict",
      autoVerify: true,
      deepMode: true,
      conciseness: "balanced",
      safetyMode: "normal",
    },
  },
  {
    id: "fast-fix",
    iconKey: "bolt",
    icon: "",
    nameRu: "Быстрый ответ",
    nameEn: "Quick Answer",
    descRu: "Без субагентов и длинных планов — точечное действие и краткий ответ",
    descEn: "No subagents or long plans — direct fix and concise reply",
    profile: {
      presetId: "fast-fix",
      presetLabel: "Быстрый ответ",
      enabled: true,
      subagents: "off",
      webSearch: "auto",
      browser: "off",
      planFirst: "skip",
      autoVerify: false,
      deepMode: false,
      conciseness: "short",
      safetyMode: "normal",
    },
  },
  {
    id: "architect-ro",
    iconKey: "lock",
    icon: "",
    nameRu: "Только чтение",
    nameEn: "Read-Only",
    descRu: "Без изменения файлов и команд — только разбор кода, план и советы",
    descEn: "No file edits or shell commands — pure analysis and planning",
    profile: {
      presetId: "architect-ro",
      presetLabel: "Только чтение",
      enabled: true,
      subagents: "parallel",
      webSearch: "auto",
      browser: "auto",
      planFirst: "strict",
      autoVerify: false,
      deepMode: false,
      conciseness: "detailed",
      safetyMode: "readonly",
    },
  },
  {
    id: "frontend-ui",
    iconKey: "monitor",
    icon: "",
    nameRu: "Проверка UI",
    nameEn: "UI Check",
    descRu: "Браузерный агент и визуальная проверка вёрстки после правок",
    descEn: "Browser agent + visual layout verification after edits",
    profile: {
      presetId: "frontend-ui",
      presetLabel: "Проверка UI",
      enabled: true,
      subagents: "auto",
      webSearch: "auto",
      browser: "verify",
      planFirst: "auto",
      autoVerify: true,
      deepMode: false,
      conciseness: "balanced",
      safetyMode: "normal",
    },
  },
];

const RUDEX_UI_ZONES = [
  { id: "header", nameRu: "Верхняя шапка", nameEn: "Top Header", selector: 'header:not(#rudex-studio-host *), [data-rudex-bg-header="1"]', area: "top" },
  { id: "sidebar", nameRu: "Боковая панель", nameEn: "Left Sidebar", selector: 'aside:not(#rudex-studio-host *), [data-testid="sidebar"], [data-rudex-bg-sidebar="1"]', area: "left" },
  { id: "sidebar-panels", nameRu: "Блоки боковой панели", nameEn: "Sidebar Panels", selector: ':where(aside, [data-testid="sidebar"], [data-rudex-bg-sidebar="1"]) :where([data-rudex-sidebar-surface="panel"], section, [data-slot="sidebar-group"])', area: "left-panel" },
  { id: "sidebar-items", nameRu: "Пункты и чаты сайдбара", nameEn: "Sidebar Items & Chats", selector: ':where(aside, [data-testid="sidebar"], [data-rudex-bg-sidebar="1"]) :where(a, button, [role="listitem"], [role="treeitem"], [data-rudex-sidebar-surface="item"])', area: "left-list" },
  { id: "sidebar-active", nameRu: "Активный пункт сайдбара", nameEn: "Active Sidebar Item", selector: ':where(aside, [data-testid="sidebar"], [data-rudex-bg-sidebar="1"]) :where([aria-current="page"], [aria-current="true"], [aria-selected="true"], [data-active="true"], [data-selected="true"], [data-state="active"], [data-rudex-sidebar-surface="active"])', area: "left-active" },
  { id: "user-bubble", nameRu: "Мои сообщения", nameEn: "User Messages", selector: '[data-testid="user-message-bubble"], [data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *)', area: "chat-user" },
  { id: "agent-reply", nameRu: "Ответы агента", nameEn: "Agent Replies", selector: '[data-testid="agent-response"]', area: "chat-agent" },
  { id: "thinking", nameRu: "Мысли и шаги агента", nameEn: "Agent Thoughts & Steps", selector: 'main :where([data-testid*="thought"], [data-testid*="thinking"], [data-rudex-zone="steps"], [data-rudex-zone="thinking"]):not([data-testid="agent-response"])', area: "chat-steps" },
  { id: "code", nameRu: "Блоки кода", nameEn: "Code Blocks", selector: ':where([data-testid="agent-response"], [data-markdown-root], main) pre:not(#rudex-studio-host *)', area: "chat-code" },
  { id: "composer", nameRu: "Поле ввода (Композер)", nameEn: "Input Composer", selector: '[data-rudex-theme-composer="1"]', area: "bottom" },
  { id: "composer-bar", nameRu: "Нижняя строка ввода", nameEn: "Composer Toolbar", selector: '[data-rudex-theme-composer="1"] :where(button, [role="button"])', area: "bottom-bar" },
  { id: "context-trigger", nameRu: "Индикатор контекста", nameEn: "Context Indicator", selector: 'button[data-testid="context-usage-indicator"]', area: "bottom-ctx" },
  { id: "context-popover", nameRu: "Окно контекста и квоты", nameEn: "Context Window & Quota", selector: '[data-popover-popup]:has([data-testid="context-usage-panel"])', area: "overlay-ctx" },
  { id: "dividers", nameRu: "Линии и разделители", nameEn: "Lines & Dividers", selector: ':where(hr, [role="separator"], [data-slot="separator"]):not(#rudex-studio-host):not(#rudex-studio-host *)', area: "dividers" },
  { id: "buttons", nameRu: "Кнопки интерфейса", nameEn: "UI Buttons", selector: ':where(main, header, aside) button:not(#rudex-studio-host *):not([role="switch"]):not([data-rudex-comp-send="1"])', area: "buttons" },
  { id: "overlays", nameRu: "Меню и всплывающие окна", nameEn: "Menus & Tooltips", selector: ':where([role="menu"], [role="listbox"], [role="tooltip"], [role="dialog"]):not(#rudex-studio-host):not(#rudex-studio-host *)', area: "overlay" },
];

const RUDEX_KEYBINDING_DEFS = [
  { id: "toggleStudio", group: "menu", nameRu: "Открыть / закрыть окно Rudex", nameEn: "Open / close Rudex window", def: "Ctrl+Alt+P" },
  { id: "toggleZenUi", group: "menu", nameRu: "Скрыть / показать все элементы Rudex (Дзен)", nameEn: "Hide / show all Rudex UI (Zen)", def: "Ctrl+Alt+H" },
  { id: "toggleLocale", group: "menu", nameRu: "Переключить язык (RU ↔ EN)", nameEn: "Toggle language (RU ↔ EN)", def: "Ctrl+Alt+L" },
  { id: "openTabAgent", group: "menu", nameRu: "Открыть раздел «Агент»", nameEn: "Open Agent tab", def: "" },
  { id: "openTabSshFleet", group: "menu", nameRu: "Открыть раздел «Серверы (VPS)»", nameEn: "Open Servers (VPS) tab", def: "" },
  { id: "openTabPcControl", group: "menu", nameRu: "Открыть раздел «Управление ПК»", nameEn: "Open PC Control tab", def: "" },
  { id: "openTabDesign", group: "menu", nameRu: "Открыть раздел «Оформление»", nameEn: "Open Appearance tab", def: "" },
  { id: "openTabLimits", group: "menu", nameRu: "Открыть раздел «Лимиты»", nameEn: "Open Limits tab", def: "" },
  { id: "openTabWorkshop", group: "menu", nameRu: "Открыть «Мастерскую AGY»", nameEn: "Open AGY Workshop", def: "" },
  { id: "togglePicker", group: "design", nameRu: "Включить / выключить «Прицел» (элементы)", nameEn: "Toggle Element Picker", def: "Ctrl+Alt+E" },
  { id: "cycleWallpaper", group: "design", nameRu: "Сменить обои (следующие / градиент)", nameEn: "Cycle wallpaper / gradient", def: "Ctrl+Alt+W" },
  { id: "toggleWallpaper", group: "design", nameRu: "Включить / выключить обои", nameEn: "Toggle wallpaper on/off", def: "Ctrl+Alt+Shift+W" },
  { id: "cycleTheme", group: "design", nameRu: "Переключить тему (следующая)", nameEn: "Cycle theme preset", def: "Ctrl+Alt+T" },
  { id: "toggleDarkLight", group: "design", nameRu: "Тёмная ↔ Светлая тема Claude Code", nameEn: "Toggle Dark ↔ Light Claude theme", def: "Ctrl+Alt+D" },
  { id: "emergencyResetOverrides", group: "design", nameRu: "Пауза / возобновление правок элементов", nameEn: "Pause / resume element overrides", def: "Ctrl+Alt+Shift+R" },
  { id: "toggleLimitsWidget", group: "widgets", nameRu: "Показать / скрыть виджет лимитов", nameEn: "Show / hide Limits widget", def: "Ctrl+Alt+Q" },
  { id: "openAnnotator", group: "widgets", nameRu: "Правки на скриншоте карандашом", nameEn: "Screenshot Pencil Annotator", def: "Ctrl+Alt+S" },
  { id: "toggleDictation", group: "agent", nameRu: "Старт / стоп голосового ввода (диктовки)", nameEn: "Start / stop voice dictation", def: "Ctrl+Alt+V" },
  { id: "summonOsContext", group: "agent", nameRu: "Захватить окно / выделение ОС в чат (Rudex PC)", nameEn: "Capture OS window / selection to chat (Rudex PC)", def: "Ctrl+Alt+Space" },
  { id: "summonOsVoice", group: "agent", nameRu: "Захватить окно ОС + голосовой ввод", nameEn: "Capture OS window + voice dictation", def: "Ctrl+Alt+Shift+Space" },
  { id: "toggleAgentPopover", group: "agent", nameRu: "Открыть быстрые тумблеры агента", nameEn: "Toggle Quick Agent Toggles", def: "Ctrl+Alt+A" },
  { id: "cycleAgentPreset", group: "agent", nameRu: "Переключить профиль агента", nameEn: "Cycle Agent Profile", def: "Ctrl+Alt+Shift+A" },
];

const RUDEX_LIMITS_DEFAULTS = {
  enabled: false,
  onlyLimitsMode: false,
  layout: "bars",
  position: "top-right",
  floatX: null,
  floatY: null,
  pinned: true,
  width: 0,
  fontFamily: "inherit",
  fontFamilyCustom: "",
  fontSize: 12,
  bgColor: "",
  bgOpacity: 90,
  textColor: "",
  borderColor: "",
  borderRadius: 11,
  blur: 14,
  scale: 100,
  trafficLight: true,
  barColor: "",
  families: "both",
  show5h: true,
  showWeekly: true,
  showFamilyIcon: true,
  showResetTimer: true,
  resetFormat: "short",
  resetPosition: "header",
  stylePreset: "auto",
  pinnedResizeEnabled: true,
  displayMode: "remaining",
};

const RUDEX_KEYBINDINGS_DEFAULTS = (() => {
  const m = {};
  for (let i = 0; i < RUDEX_KEYBINDING_DEFS.length; i += 1) {
    m[RUDEX_KEYBINDING_DEFS[i].id] = RUDEX_KEYBINDING_DEFS[i].def;
  }
  return m;
})();

const RUDEX_LIVE_EDIT_DEFAULTS = {
  enabled: true,
  sendKey: "enter",
  urgentIntercept: false,
  showChatDock: true,
  dockPlacement: "inline", // "inline" | "above-left" | "above-right" | "compact-icon"
  dockOffsetY: 6,
  showImageEditBtn: true,
  showContextMeter: false,
  showInChat: true,
  showDeliveredBadge: true,
  showQueueStrip: false,
  chatBubbleStyle: "native",
  chatBubblePos: "after-user",
};

const RUDEX_PC_CONTROL_DEFAULTS = {
  enabled: false,
  backgroundMode: true,
  zeroTurnTelemetry: false,
  allowHostShell: false,
  hudEnabled: false,
  cursorMode: "snappy",
  selfHealSynonyms: true,
  selfHealOcr: true,
  globalSummonEnabled: false,
};

function rv5NormalizePcControl(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const cm = src.cursorMode === "snappy" || src.cursorMode === "human" || src.cursorMode === "turbo" || src.cursorMode === "smart" ? src.cursorMode : "snappy";
  return {
    enabled: src.enabled === true,
    backgroundMode: true,
    zeroTurnTelemetry: src.zeroTurnTelemetry === true,
    allowHostShell: src.allowHostShell === true,
    hudEnabled: false,
    cursorMode: cm,
    selfHealSynonyms: src.selfHealSynonyms !== false,
    selfHealOcr: src.selfHealOcr !== false,
    globalSummonEnabled: false,
  };
}

const RUDEX_PHONE_CONTROL_DEFAULTS = {
  enabled: false,
  readOnly: false,
  autoInjectHint: true,
};

function rv5NormalizePhoneControl(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    enabled: src.enabled === true,
    readOnly: src.readOnly === true,
    autoInjectHint: src.autoInjectHint !== false,
  };
}

const RUDEX_VIDEO_EDIT_DEFAULTS = {
  enabled: false,
  enableNb3Layers: true,
};

function rv5NormalizeVideoEdit(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    enabled: src.enabled === true,
    enableNb3Layers: src.enableNb3Layers !== false,
  };
}

const RUDEX_SSH_FLEET_DEFAULTS = {
  enabled: false,
  showComposerBar: false,
  defaultHost: "auto",
  autoInjectRoster: true,
  strictHostKeyChecking: "accept-new",
  blockDangerous: true,
  readOnlyAll: false,
  connectTimeoutSec: 8,
  commandTimeoutMs: 30000,
  persistentPool: true,
  autoWarmup: true,
  hosts: [],
};

function rv5SuggestSshHostMeta(rawName) {
  const src = String(rawName || "").trim();
  const presets = [
    { re: /(?:^|[-_.\s])(ru|rus|russia|msk|moscow|spb)(?:$|[-_.\s0-9])/i, badge: "RU", aliases: ["ru", "ру", "рф", "россия"] },
    { re: /(?:^|[-_.\s])(fi|fin|finland|hel|helsinki|finka)(?:$|[-_.\s0-9])/i, badge: "FI", aliases: ["fi", "финка", "финляндия", "finland"] },
    { re: /(?:^|[-_.\s])(de|ger|germany|fra|frankfurt|ber|berlin|hetzner)(?:$|[-_.\s0-9])/i, badge: "DE", aliases: ["de", "германия", "germany", "fra"] },
    { re: /(?:^|[-_.\s])(nl|nld|netherlands|ams|amsterdam)(?:$|[-_.\s0-9])/i, badge: "NL", aliases: ["nl", "нидерланды", "ams"] },
    { re: /(?:^|[-_.\s])(us|usa|nyc|lax|sfo|ash)(?:$|[-_.\s0-9])/i, badge: "US", aliases: ["us", "сша", "usa"] },
    { re: /(?:^|[-_.\s])(uk|gb|lon|london)(?:$|[-_.\s0-9])/i, badge: "UK", aliases: ["uk", "лондон", "london"] },
    { re: /(?:^|[-_.\s])(fr|par|paris|france)(?:$|[-_.\s0-9])/i, badge: "FR", aliases: ["fr", "франция", "paris"] },
    { re: /(?:^|[-_.\s])(pl|waw|warsaw|poland)(?:$|[-_.\s0-9])/i, badge: "PL", aliases: ["pl", "польша", "poland"] },
    { re: /(?:^|[-_.\s])(se|sto|stockholm|sweden)(?:$|[-_.\s0-9])/i, badge: "SE", aliases: ["se", "швеция", "sweden"] },
    { re: /(?:^|[-_.\s])(tr|ist|istanbul|turkey)(?:$|[-_.\s0-9])/i, badge: "TR", aliases: ["tr", "турция", "turkey"] },
    { re: /(?:^|[-_.\s])(kz|ala|almaty|astana|kazakhstan)(?:$|[-_.\s0-9])/i, badge: "KZ", aliases: ["kz", "казахстан"] },
    { re: /(?:^|[-_.\s])(sg|sin|singapore)(?:$|[-_.\s0-9])/i, badge: "SG", aliases: ["sg", "сингапур"] },
    { re: /(?:^|[-_.\s])(jp|tok|tokyo|japan)(?:$|[-_.\s0-9])/i, badge: "JP", aliases: ["jp", "япония", "tokyo"] },
  ];
  for (let i = 0; i < presets.length; i += 1) {
    if (presets[i].re.test(src)) return { badge: presets[i].badge, aliases: presets[i].aliases.slice() };
  }
  if (/^(?:[^@]+@)?(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?$/.test(src) || /^\[?[0-9a-fA-F:]+\]?$/.test(src)) {
    return { badge: "VPS", aliases: [] };
  }
  const letters = src.replace(/[^A-Za-z0-9]/g, "").slice(0, 3).toUpperCase();
  return { badge: (letters && !/^\d+$/.test(letters)) ? letters : "VPS", aliases: [] };
}

function rv5SlugSshHostId(raw, idx) {
  const tr = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
    и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
    с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
    ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  };
  const low = String(raw || "").trim().toLowerCase();
  let out = "";
  for (let i = 0; i < low.length; i += 1) {
    const ch = low[i];
    if (Object.prototype.hasOwnProperty.call(tr, ch)) out += tr[ch];
    else if (/[a-z0-9_-]/.test(ch)) out += ch;
    else out += "-";
  }
  out = out.replace(/-+/g, "-").replace(/^[-_]+|[-_]+$/g, "").slice(0, 32);
  if (!out || out === "auto" || out === "local" || out === "all") return `vps-${Number(idx || 1)}`;
  return out;
}

function rv5NormalizeSshHost(raw, idx) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const clean = (v, n) => (typeof v === "string" ? v.replace(/[\r\n\x00-\x1f\x7f]+/g, " ").trim().slice(0, n) : "");
  const safeTok = (v, allowComma) => {
    const s = clean(v, 255);
    if (!s || s.startsWith("-")) return "";
    if (allowComma) {
      const parts = s.split(",").map((p) => p.trim());
      return parts.length > 0 && parts.length <= 4 && parts.every((p) => p && !p.startsWith("-") && /^[A-Za-z0-9._:@\[\]-]+$/.test(p)) ? s : "";
    }
    return /^[A-Za-z0-9._:@\[\]-]+$/.test(s) ? s : "";
  };
  const sshHost = safeTok(src.sshHost || src.host || "", false);
  const hostName = safeTok(src.hostName || "", false);
  if (!sshHost && !hostName) return null;
  const user = safeTok(src.user || "", false).slice(0, 64);
  const pn = Number(src.port);
  const port = Number.isInteger(pn) && pn >= 1 && pn <= 65535 ? pn : 0;
  const rawIdFile = clean(src.identityFile || "", 512);
  const identityFile = rawIdFile && !rawIdFile.startsWith("-") ? rawIdFile : "";
  const proxyJump = safeTok(src.proxyJump || "", true);
  const id = rv5SlugSshHostId(clean(src.id || "", 40) || sshHost || hostName, idx || 1);
  const label = clean(src.label || "", 60) || sshHost || hostName || id.toUpperCase();
  const sug = rv5SuggestSshHostMeta(`${id} ${label} ${sshHost}`);
  const badgeRaw = clean(src.badge || "", 6).toUpperCase().replace(/[^A-ZА-ЯЁ0-9_-]/g, "");
  const badge = (badgeRaw || sug.badge || "VPS").slice(0, 4);
  const rawAliases = Array.isArray(src.aliases) ? src.aliases : (typeof src.aliases === "string" ? src.aliases.split(/[,;\n]+/) : []);
  const seen = new Set();
  const aliases = [];
  for (let i = 0; i < rawAliases.length && aliases.length < 16; i += 1) {
    const a = clean(rawAliases[i], 40).toLowerCase();
    if (!a || a === "auto" || a === "local" || a === "all" || seen.has(a)) continue;
    seen.add(a);
    aliases.push(a);
  }
  return {
    id,
    label,
    badge,
    sshHost: sshHost || hostName,
    hostName,
    user,
    port,
    identityFile,
    proxyJump,
    aliases,
    defaultCwd: clean(src.defaultCwd || "", 260),
    role: clean(src.role || "", 180),
    attached: src.attached !== false,
    readOnly: src.readOnly === true,
  };
}

function rv5NormalizeSshFleet(raw) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const hosts = [];
  const used = new Set();
  const rawList = Array.isArray(src.hosts) ? src.hosts : [];
  for (let i = 0; i < rawList.length && hosts.length < 32; i += 1) {
    const h = rv5NormalizeSshHost(rawList[i], i + 1);
    if (!h) continue;
    let uid = h.id;
    let suf = 2;
    while (used.has(uid)) {
      uid = `${h.id.slice(0, 28)}-${suf}`;
      suf += 1;
    }
    h.id = uid;
    used.add(uid);
    hosts.push(h);
  }
  const strict = String(src.strictHostKeyChecking || "accept-new").trim().toLowerCase() === "yes" ? "yes" : "accept-new";
  const defRaw = typeof src.defaultHost === "string" ? src.defaultHost.trim().toLowerCase().slice(0, 40) : "auto";
  const ct = Number(src.connectTimeoutSec);
  const cmdt = Number(src.commandTimeoutMs);
  return {
    enabled: src.enabled === true,
    showComposerBar: src.showComposerBar === true,
    defaultHost: (defRaw === "auto" || defRaw === "local" || used.has(defRaw)) ? defRaw : "auto",
    autoInjectRoster: src.autoInjectRoster !== false,
    strictHostKeyChecking: strict,
    blockDangerous: src.blockDangerous !== false,
    readOnlyAll: src.readOnlyAll === true,
    connectTimeoutSec: Number.isFinite(ct) ? Math.max(2, Math.min(30, Math.round(ct))) : 8,
    commandTimeoutMs: Number.isFinite(cmdt) ? Math.max(1000, Math.min(300000, Math.round(cmdt))) : 30000,
    persistentPool: src.persistentPool !== false,
    autoWarmup: src.autoWarmup !== false,
    hosts,
  };
}

const RUDEX_QUOTA_AUTOMATION_DEFAULTS = {
  notifyOnReset: true,
  notifyWhenClosed: false,
  notifySound: true,
  autoContinueEnabled: false,
  autoContinueScope: "all",
  autoContinueChatKeys: [],
  autoContinueCurrentKey: "",
  autoContinuePrompt: "",
  autoContinueRetryFirst: true,
};

function rv5NormalizeQuotaAutomation(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const validScopes = { all: 1, selected: 1, current: 1 };
  return {
    notifyOnReset: src.notifyOnReset !== false,
    notifyWhenClosed: src.notifyWhenClosed === true,
    notifySound: src.notifySound !== false,
    autoContinueEnabled: Boolean(src.autoContinueEnabled),
    autoContinueScope: validScopes[src.autoContinueScope] ? src.autoContinueScope : "all",
    autoContinueChatKeys: Array.isArray(src.autoContinueChatKeys) ? src.autoContinueChatKeys.filter((k) => typeof k === "string" && k.trim()).slice(0, 40) : [],
    autoContinueCurrentKey: typeof src.autoContinueCurrentKey === "string" ? src.autoContinueCurrentKey.trim() : "",
    autoContinuePrompt: typeof src.autoContinuePrompt === "string" ? src.autoContinuePrompt.slice(0, 500) : "",
    autoContinueRetryFirst: src.autoContinueRetryFirst !== false,
  };
}

function rv5FormatContextTokens(n) {
  const num = Math.max(0, Math.round(Number(n) || 0));
  if (num >= 1000000) {
    const m = num / 1000000;
    return `${m >= 10 ? Math.round(m) : m.toFixed(m % 1 === 0 ? 0 : 1)}M`;
  }
  if (num >= 1000) {
    const k = num / 1000;
    return `${k >= 100 ? Math.round(k) : k.toFixed(k % 1 === 0 ? 0 : 1)}K`;
  }
  return String(num);
}

function rv5ResolveModelContextWindow(rawModelName) {
  const name = String(rawModelName || "").trim();
  const low = name.toLowerCase();
  let maxTokens = 200000;
  let explicit = false;

  const mMatch = /\b([12])m\b/i.exec(low);
  const kMatch = /\b(\d{2,4})k\b/i.exec(low);
  if (mMatch) {
    maxTokens = parseInt(mMatch[1], 10) * 1000000;
    explicit = true;
  } else if (kMatch) {
    const kv = parseInt(kMatch[1], 10);
    if (kv >= 32 && kv <= 4096) {
      maxTokens = kv * 1000;
      explicit = true;
    }
  }

  if (!explicit) {
    if (/gemini[\s-]*4(?![.\d])/.test(low)) {
      // Gemini 4 Neon / Carbon / Hydrogen: server reports 512K context window
      maxTokens = 512000;
    } else if (/gemini/.test(low)) {
      maxTokens = /1\.5\s*pro/.test(low) ? 2000000 : 1000000;
    } else if (/claude|opus|sonnet|haiku/.test(low)) {
      maxTokens = 200000;
    } else if (/gpt-?4\.1/.test(low)) {
      maxTokens = 1000000;
    } else if (/gpt-?5|codex/.test(low)) {
      maxTokens = 400000;
    } else if (/\bo[134](?:\b|-)/.test(low)) {
      maxTokens = 200000;
    } else if (/grok/.test(low)) {
      maxTokens = 256000;
    } else if (/gpt-?4|chatgpt|deepseek|qwen|llama|mistral/.test(low)) {
      maxTokens = 128000;
    }
  }

  let shortModel = name
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+(?:сверхвысокий|высокий|средний|низкий|авто|xhigh|extra\s*high|high|medium|low|minimal|thinking|fast)(?=$|[^a-zA-Zа-яА-ЯёЁ0-9_])/gi, "")
    .replace(/^claude\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (shortModel.length > 20) shortModel = shortModel.slice(0, 19).trim() + "…";

  return {
    maxTokens,
    windowLabel: rv5FormatContextTokens(maxTokens),
    shortModel,
  };
}

const RUDEX_AGENT_PROFILE_DEFAULTS = {
  presetId: "default",
  presetLabel: "",
  enabled: false,
  applyToNewChats: false,
  subagents: "auto",
  webSearch: "auto",
  browser: "auto",
  planFirst: "auto",
  autoVerify: false,
  deepMode: false,
  conciseness: "balanced",
  safetyMode: "normal",
  pinnedSkills: [],
  disabledTools: [],
};

function rv5EscapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const RV5_CODE_PUNCT_MAP = {
  BracketLeft: "[",
  BracketRight: "]",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backslash: "\\",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  Space: "Space",
};

const RV5_STANDALONE_KEYS_MAP = {
  pageup: "PageUp",
  prior: "PageUp",
  pagedown: "PageDown",
  next: "PageDown",
  home: "Home",
  end: "End",
  insert: "Insert",
  ins: "Insert",
  pause: "Pause",
  printscreen: "PrintScreen",
  scrolllock: "ScrollLock",
  numpadadd: "NumpadAdd",
  numpadsubtract: "NumpadSubtract",
  numpadmultiply: "NumpadMultiply",
  numpaddivide: "NumpadDivide",
  numpaddecimal: "NumpadDecimal",
  numpadenter: "NumpadEnter",
};

const RV5_PURE_MODIFIER_KEYS = new Set([
  "Control",
  "Alt",
  "Shift",
  "Meta",
  "AltGraph",
  "Dead",
  "CapsLock",
  "NumLock",
]);

function rv5FormatKeyboardEvent(ev, opts) {
  if (!ev) return "";
  const key = String(ev.key || "");
  const code = String(ev.code || "");
  if (RV5_PURE_MODIFIER_KEYS.has(key)) return "";
  const plat = (opts && typeof opts.platform === "string" && opts.platform)
    || (typeof navigator !== "undefined" && navigator && /Mac|iPhone|iPad|iPod/i.test(String(navigator.platform || navigator.userAgent || "")) ? "darwin" : "");
  const isDarwin = plat === "darwin";
  const hasCtrl = isDarwin ? Boolean(ev.ctrlKey) : Boolean(ev.ctrlKey || ev.metaKey);
  const hasMeta = isDarwin ? Boolean(ev.metaKey) : false;
  const hasAlt = Boolean(ev.altKey);
  const hasShift = Boolean(ev.shiftKey);
  if (key === "Escape" || code === "Escape") return "__CANCEL__";
  if (!hasCtrl && !hasMeta && !hasAlt && !hasShift && (key === "Backspace" || key === "Delete" || code === "Backspace" || code === "Delete")) {
    return "__CLEAR__";
  }

  let main = "";
  let isStandaloneKey = false;
  const codeLow = code.toLowerCase();
  const keyLow = key.toLowerCase();
  const fnCodeMatch = /^F([1-9]|1\d|2[0-4])$/i.exec(code);
  const fnKeyMatch = /^F([1-9]|1\d|2[0-4])$/i.exec(key);
  const numpadDigitMatch = /^Numpad([0-9])$/.exec(code);

  if (fnCodeMatch) {
    main = "F" + fnCodeMatch[1];
    isStandaloneKey = true;
  } else if (fnKeyMatch) {
    main = "F" + fnKeyMatch[1];
    isStandaloneKey = true;
  } else if (numpadDigitMatch) {
    main = "Numpad" + numpadDigitMatch[1];
    isStandaloneKey = true;
  } else if (Object.prototype.hasOwnProperty.call(RV5_STANDALONE_KEYS_MAP, codeLow)) {
    main = RV5_STANDALONE_KEYS_MAP[codeLow];
    isStandaloneKey = true;
  } else if (Object.prototype.hasOwnProperty.call(RV5_STANDALONE_KEYS_MAP, keyLow)) {
    main = RV5_STANDALONE_KEYS_MAP[keyLow];
    isStandaloneKey = true;
  } else if (/^Key([A-Z])$/.test(code)) {
    main = code.slice(3);
  } else if (/^Digit(\d)$/.test(code)) {
    main = code.slice(5);
  } else if (RV5_CODE_PUNCT_MAP[code]) {
    main = RV5_CODE_PUNCT_MAP[code];
  } else if (key === " " || code === "Space") {
    main = "Space";
  } else if (key === "+") {
    main = "Plus";
  } else if (key === "Backspace" || code === "Backspace") {
    main = "Backspace";
  } else if (key === "Delete" || code === "Delete") {
    main = "Delete";
  } else if (key === "Enter" || code === "Enter") {
    main = "Enter";
  } else if (key === "Tab" || code === "Tab") {
    main = "Tab";
  } else if (/^Arrow(Up|Down|Left|Right)$/.test(code)) {
    main = code;
  } else if (/^Arrow(Up|Down|Left|Right)$/.test(key)) {
    main = key;
  } else if (key.length === 1 && /^[A-Za-z0-9\[\];',./\\`\-=]$/.test(key)) {
    main = key.toUpperCase();
  } else {
    return "";
  }

  if (!isStandaloneKey && typeof ev.getModifierState === "function" && ev.getModifierState("AltGraph")) {
    return "";
  }
  // Prevent binding bare typing keys or bare Shift+<letter> (would hijack typing!),
  // while allowing standalone dedicated keys (PageUp, PageDown, Home, End, Insert, Pause, PrintScreen, ScrollLock, F1-F24, Numpad*).
  if (!hasCtrl && !hasMeta && !hasAlt && !isStandaloneKey) return "";
  const parts = [];
  if (hasCtrl) parts.push("Ctrl");
  if (hasMeta) parts.push("Cmd");
  if (hasAlt) parts.push("Alt");
  if (hasShift) parts.push("Shift");
  parts.push(main);
  return parts.join("+");
}

function rv5ClampFinite(val, min, max, fallback) {
  if (val === "" || val === null || val === undefined) return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function rv5NormalizeLimitsWidget(raw) {
  const merged = Object.assign({}, RUDEX_LIMITS_DEFAULTS, raw && typeof raw === "object" ? raw : {});
  if (merged.position === "sidebar-bottom") merged.position = "top-right";
  if (["pill", "bars", "card", "inline-header"].indexOf(merged.layout) < 0) merged.layout = RUDEX_LIMITS_DEFAULTS.layout;
  if (["both", "gemini", "claudeGpt", "active"].indexOf(merged.families) < 0) merged.families = RUDEX_LIMITS_DEFAULTS.families;
  if (merged.displayMode !== "used" && merged.displayMode !== "remaining") merged.displayMode = RUDEX_LIMITS_DEFAULTS.displayMode || "remaining";
  if (merged.resetFormat !== "full" && merged.resetFormat !== "compact") merged.resetFormat = "short";
  if (merged.resetPosition !== "inline" && merged.resetPosition !== "below") merged.resetPosition = "header";
  if (["auto", "glass", "minimal", "solid", "island", "neon"].indexOf(merged.stylePreset) < 0) merged.stylePreset = "auto";
  merged.pinnedResizeEnabled = merged.pinnedResizeEnabled !== false;
  merged.showFamilyIcon = merged.showFamilyIcon !== false;
  const rawW = Number(merged.width);
  merged.width = Number.isFinite(rawW) && rawW >= 180 ? Math.round(rv5ClampFinite(rawW, 180, 420, 0)) : 0;
  merged.fontSize = Math.round(rv5ClampFinite(merged.fontSize, 10, 22, RUDEX_LIMITS_DEFAULTS.fontSize));
  merged.bgOpacity = Math.round(rv5ClampFinite(merged.bgOpacity, 20, 100, RUDEX_LIMITS_DEFAULTS.bgOpacity));
  merged.borderRadius = Math.round(rv5ClampFinite(merged.borderRadius, 0, 28, RUDEX_LIMITS_DEFAULTS.borderRadius));
  merged.blur = Math.round(rv5ClampFinite(merged.blur, 0, 32, RUDEX_LIMITS_DEFAULTS.blur));
  merged.scale = Math.round(rv5ClampFinite(merged.scale, 70, 160, RUDEX_LIMITS_DEFAULTS.scale));
  const fx = rv5ClampFinite(merged.floatX, -4000, 16000, NaN);
  const fy = rv5ClampFinite(merged.floatY, -4000, 16000, NaN);
  merged.floatX = Number.isFinite(fx) ? Math.round(fx) : null;
  merged.floatY = Number.isFinite(fy) ? Math.round(fy) : null;
  return merged;
}

function rv5NormalizeKeybindings(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (let i = 0; i < RUDEX_KEYBINDING_DEFS.length; i += 1) {
    const d = RUDEX_KEYBINDING_DEFS[i];
    out[d.id] = Object.prototype.hasOwnProperty.call(src, d.id) ? String(src[d.id] || "") : d.def;
  }
  return out;
}

function rv5NormalizeAgentProfile(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const merged = Object.assign({}, RUDEX_AGENT_PROFILE_DEFAULTS, src, {
    pinnedSkills: Array.isArray(src.pinnedSkills) ? src.pinnedSkills.slice() : [],
    disabledTools: Array.isArray(src.disabledTools) ? src.disabledTools.slice() : [],
  });
  // Migrate legacy "turbo" id cleanly to "all-tools"
  if (merged.presetId === "turbo") {
    merged.presetId = "all-tools";
    if (merged.presetLabel === "Полный турбо" || merged.presetLabel === "Full Turbo") {
      merged.presetLabel = "Все инструменты";
    }
  }
  return merged;
}

function rv5CountActiveAgentFeatures(prof) {
  if (!prof) return 0;
  let n = 0;
  if (prof.subagents && prof.subagents !== "auto") n += 1;
  if (prof.webSearch && prof.webSearch !== "auto") n += 1;
  if (prof.browser && prof.browser !== "auto") n += 1;
  if (prof.planFirst && prof.planFirst !== "auto") n += 1;
  if (prof.autoVerify) n += 1;
  if (prof.deepMode) n += 1;
  if (prof.conciseness && prof.conciseness !== "balanced") n += 1;
  if (prof.safetyMode && prof.safetyMode !== "normal") n += 1;
  if (Array.isArray(prof.pinnedSkills) && prof.pinnedSkills.length > 0) n += 1;
  if (Array.isArray(prof.disabledTools) && prof.disabledTools.length > 0) n += 1;
  return n;
}

function rv5SummarizeActiveToggles(prof, isRu) {
  if (!prof || !prof.enabled) return [];
  const tags = [];
  if (prof.subagents === "parallel") tags.push(isRu ? "Субагенты" : "Subagents");
  else if (prof.subagents === "off") tags.push(isRu ? "Без субагентов" : "No subagents");
  if (prof.webSearch === "always") tags.push(isRu ? "Веб" : "Web");
  else if (prof.webSearch === "off") tags.push(isRu ? "Офлайн" : "Offline");
  if (prof.browser === "verify") tags.push(isRu ? "Браузер" : "Browser");
  else if (prof.browser === "off") tags.push(isRu ? "Без браузера" : "No browser");
  if (prof.planFirst === "strict") tags.push(isRu ? "План" : "Plan");
  else if (prof.planFirst === "skip") tags.push(isRu ? "Без плана" : "Skip plan");
  if (prof.autoVerify) tags.push(isRu ? "Тесты" : "Tests");
  if (prof.deepMode) tags.push(isRu ? "До конца" : "Deep");
  if (prof.safetyMode === "readonly") tags.push(isRu ? "Только чтение" : "Read-Only");
  else if (prof.safetyMode === "cautious") tags.push(isRu ? "Осторожный" : "Cautious");
  if (prof.conciseness === "short") tags.push(isRu ? "Кратко" : "Short");
  else if (prof.conciseness === "detailed") tags.push(isRu ? "Подробно" : "Detailed");
  if (Array.isArray(prof.pinnedSkills) && prof.pinnedSkills.length > 0) {
    tags.push(isRu ? `Скиллы (${prof.pinnedSkills.length})` : `Skills (${prof.pinnedSkills.length})`);
  }
  if (Array.isArray(prof.disabledTools) && prof.disabledTools.length > 0) {
    tags.push(isRu ? `Фильтр (${prof.disabledTools.length})` : `Filter (${prof.disabledTools.length})`);
  }
  return tags;
}

function rv5GetTrafficColor(remPct, fallbackAccent) {
  if (typeof remPct !== "number" || !Number.isFinite(remPct)) return fallbackAccent || "var(--rx-accent)";
  if (remPct < 10) return "var(--rx-danger, #ef4444)";
  if (remPct < 25) return "var(--rx-warning, #f59e0b)";
  return "var(--rx-success, #22c55e)";
}

function rv5HexToRgba(hex, pct) {
  if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex.trim())) return "";
  const h = hex.trim().slice(1);
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const a = Math.max(0.15, Math.min(1, (Number.isFinite(Number(pct)) ? Number(pct) : 88) / 100));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * Render standalone "Only Limits" screen widget HTML.
 * Pass isPreview=true inside Settings tab to render sample preview cleanly.
 */
function rv5FamilyIconSvg(famId, size) {
  const s = Number(size) > 0 ? Number(size) : 12;
  if (famId === "claudeGpt") {
    // Claude-style 8-ray burst (brand orange)
    return `<svg class="rx-lim-fam-ico is-claude" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><g stroke="#d97757" stroke-width="2.6" stroke-linecap="round"><path d="M12 2.5v6M12 15.5v6M2.5 12h6M15.5 12h6M5.3 5.3l4.2 4.2M14.5 14.5l4.2 4.2M18.7 5.3l-4.2 4.2M9.5 14.5l-4.2 4.2"/></g></svg>`;
  }
  // Gemini 4-point sparkle (brand blue→violet gradient)
  return `<svg class="rx-lim-fam-ico is-gemini" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="rxLimGemGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f8cff"/><stop offset="1" stop-color="#a56bff"/></linearGradient></defs><path fill="url(#rxLimGemGrad)" d="M12 1.5c.6 5.7 4.8 9.9 10.5 10.5-5.7.6-9.9 4.8-10.5 10.5C11.4 16.8 7.2 12.6 1.5 12 7.2 11.4 11.4 7.2 12 1.5z"/></svg>`;
}

function rv5BuildLimitsWidgetHtml(cfgRaw, quotaSummary, activeModelName, isRu, isPreview) {
  const cfg = rv5NormalizeLimitsWidget(cfgRaw);
  const qs = quotaSummary && typeof quotaSummary === "object" ? quotaSummary : {};
  const fams = qs.families && typeof qs.families === "object" ? qs.families : {};
  const hasReal = Boolean(
    (fams.gemini && (Number.isFinite(fams.gemini.fiveHourRem) || Number.isFinite(fams.gemini.weeklyRem))) ||
    (fams.claudeGpt && (Number.isFinite(fams.claudeGpt.fiveHourRem) || Number.isFinite(fams.claudeGpt.weeklyRem)))
  );
  const gem = hasReal
    ? (fams.gemini || {})
    : (isPreview ? { fiveHourRem: 82, weeklyRem: 64, fiveHourReset: isRu ? "3 ч 15 мин" : "3h 15m", weeklyReset: isRu ? "5 д 14 ч" : "5d 14h" } : {});
  const cl = hasReal
    ? (fams.claudeGpt || {})
    : (isPreview ? { fiveHourRem: 38, weeklyRem: 71, fiveHourReset: isRu ? "1 ч 40 мин" : "1h 40m", weeklyReset: isRu ? "6 д 2 ч" : "6d 2h" } : {});
  const modelLow = String(activeModelName || "").toLowerCase();
  const activeFam = /claude|gpt|sonnet|opus|haiku|anthropic|openai|chatgpt|\bo[134](?:\b|-)/.test(modelLow)
    ? "claudeGpt"
    : "gemini";

  const rows = [];
  if (cfg.families === "both" || cfg.families === "gemini" || (cfg.families === "active" && activeFam === "gemini")) {
    rows.push({ id: "gemini", label: "Gemini", data: gem });
  }
  if (cfg.families === "both" || cfg.families === "claudeGpt" || (cfg.families === "active" && activeFam === "claudeGpt")) {
    rows.push({ id: "claudeGpt", label: "Claude / GPT", data: cl });
  }

  const fmtVal = (rem) => {
    if (typeof rem !== "number" || !Number.isFinite(rem)) return "—";
    const v = cfg.displayMode === "used" ? Math.max(0, Math.min(100, Math.round(100 - rem))) : Math.max(0, Math.min(100, Math.round(rem)));
    return `${v}%`;
  };
  const barPct = (rem) => {
    if (typeof rem !== "number" || !Number.isFinite(rem)) return 0;
    return cfg.displayMode === "used" ? Math.max(0, Math.min(100, 100 - rem)) : Math.max(0, Math.min(100, rem));
  };
  const safeHex = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : "");
  const safeBarColor = safeHex(cfg.barColor);
  const safeBgColor = safeHex(cfg.bgColor);
  const safeTextColor = safeHex(cfg.textColor);
  const safeBorderColor = safeHex(cfg.borderColor);
  const barCol = (rem) => rv5EscapeHtml(cfg.trafficLight ? rv5GetTrafficColor(rem, safeBarColor || "var(--rx-accent)") : (safeBarColor || "var(--rx-accent)"));

  const fontStack = cfg.fontFamily && cfg.fontFamily !== "inherit" && typeof teResolveFontStack === "function"
    ? teResolveFontStack("ui", cfg.fontFamily, cfg.fontFamilyCustom)
    : "";
  const isDockedUi = Boolean(cfg.pinned && cfg.position !== "floating");
  const modeCls = isDockedUi ? " is-docked-ui" : " is-floating-ui";
  const safeWidth = Math.round(rv5ClampFinite(cfg.width, 0, 960, 0));
  const safeFontSize = Math.round(rv5ClampFinite(cfg.fontSize, 8, 32, RUDEX_LIMITS_DEFAULTS.fontSize));
  const safeBorderRadius = Math.round(rv5ClampFinite(cfg.borderRadius, 0, 48, RUDEX_LIMITS_DEFAULTS.borderRadius));
  const safeBlur = Math.round(rv5ClampFinite(cfg.blur, 0, 60, RUDEX_LIMITS_DEFAULTS.blur));
  const safeScale = Math.round(rv5ClampFinite(cfg.scale, 50, 200, RUDEX_LIMITS_DEFAULTS.scale));
  const widthCss = safeWidth >= 180 && cfg.layout !== "pill" && cfg.layout !== "inline-header" && cfg.position !== "inline-header"
    ? `width:${safeWidth}px;min-width:${safeWidth}px;max-width:${safeWidth}px;`
    : "";
  const bgOpPct = Math.round(rv5ClampFinite(cfg.bgOpacity, 20, 100, 90));
  const bgCss = safeBgColor
    ? `background:${rv5HexToRgba(safeBgColor, bgOpPct)};`
    : `background:color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) ${bgOpPct}%, transparent);`;
  const customCls = `${safeBgColor ? " has-custom-bg" : ""}${safeTextColor ? " has-custom-fg" : ""}${safeBorderColor ? " has-custom-border" : ""}`;
  const customVars = [
    fontStack ? `font-family:${fontStack};` : "",
    `font-size:${safeFontSize}px;`,
    widthCss,
    bgCss,
    safeTextColor ? `color:${safeTextColor};` : "",
    safeBorderColor ? `border-color:${safeBorderColor};` : "",
    `border-radius:${safeBorderRadius}px;`,
    safeBlur > 0 ? `backdrop-filter:blur(${safeBlur}px) saturate(135%);-webkit-backdrop-filter:blur(${safeBlur}px) saturate(135%);` : "backdrop-filter:none;-webkit-backdrop-filter:none;",
    safeScale !== 100 ? `zoom:${(safeScale / 100).toFixed(2)};` : "",
  ].filter(Boolean).join("");

  const label5h = isRu ? "5ч" : "5h";
  const labelWk = isRu ? "Нед" : "Wk";
  const hasAnyValues = rows.some((r) => Number.isFinite(r.data.fiveHourRem) || Number.isFinite(r.data.weeklyRem));
  const latestQuotaTs = Math.max(Number(gem.updatedAt) || 0, Number(cl.updatedAt) || 0);
  let freshnessSuffix = "";
  if (hasReal && latestQuotaTs > 0 && !isPreview) {
    const ageMin = Math.max(0, Math.floor((Date.now() - latestQuotaTs) / 60000));
    freshnessSuffix = ageMin < 1
      ? (isRu ? " · обновлено только что" : " · updated just now")
      : (ageMin < 60
        ? (isRu ? ` · обновлено ${ageMin} мин назад` : ` · updated ${ageMin}m ago`)
        : (isRu ? ` · обновлено ${Math.floor(ageMin / 60)} ч назад` : ` · updated ${Math.floor(ageMin / 60)}h ago`));
  }
  const accountEmail = typeof qs.accountEmail === "string" && qs.accountEmail.trim() ? qs.accountEmail.trim() : "";
  const accountSuffix = accountEmail && !isPreview ? ` · ${accountEmail}` : "";
  const titleHint = (isRu ? "Лимиты Antigravity" : "Antigravity Limits") + accountSuffix + freshnessSuffix;
  const pinTitle = isDockedUi
    ? (isRu ? "Открепить (плавающее окно)" : "Undock (floating window)")
    : (isRu ? "Закрепить как часть интерфейса" : "Dock into UI");
  const refreshIconSvg = rv5IconSvg("refresh", 12);
  const pinIconSvg = rv5IconSvg("pin", 12);
  const gearIconSvg = rv5IconSvg("gear", 12);
  const clockIconSvg = rv5IconSvg("clock", 10);
  const formatResetDuration = (rawStr) => {
    const s = String(rawStr || "").trim();
    if (!s) return "";
    if (cfg.resetFormat === "full") {
      return isRu
        ? s
            .replace(/(\d+)\s*(?:день|дн(?:я|ей)?\.?|д\.?|days?|d)(?=$|[\s.,·|/])/gi, "$1 дн")
            .replace(/(\d+)\s*(?:час(?:а|ов)?\.?|ч\.?|hours?|hrs?|h)(?=$|[\s.,·|/])/gi, "$1 ч")
            .replace(/(\d+)\s*(?:мин(?:ут[уы]?)?\.?|м\.?|minutes?|mins?|m)(?=$|[\s.,·|/])/gi, "$1 мин")
            .replace(/\s+/g, " ")
            .trim()
        : s
            .replace(/(\d+)\s*(?:days?|d)(?=$|[\s.,·|/])/gi, "$1d")
            .replace(/(\d+)\s*(?:hours?|hrs?|h)(?=$|[\s.,·|/])/gi, "$1h")
            .replace(/(\d+)\s*(?:minutes?|mins?|m)(?=$|[\s.,·|/])/gi, "$1m")
            .replace(/\s+/g, " ")
            .trim();
    }
    const compact = s
      .replace(/(\d+)\s*(?:день|дн(?:я|ей)?\.?|д\.?|days?|d)(?=$|[\s.,·|/])/gi, isRu ? "$1д" : "$1d")
      .replace(/(\d+)\s*(?:час(?:а|ов)?\.?|ч\.?|hours?|hrs?|h)(?=$|[\s.,·|/])/gi, isRu ? "$1ч" : "$1h")
      .replace(/(\d+)\s*(?:мин(?:ут[уы]?)?\.?|м\.?|minutes?|mins?|m)(?=$|[\s.,·|/])/gi, isRu ? "$1м" : "$1m")
      .replace(/\s+/g, " ")
      .trim();
    if (cfg.resetFormat === "short") return compact;
    // "compact" keeps only the leading most-significant unit (e.g. "6д 22ч" -> "6д", "4ч 45м" -> "4ч")
    const firstTok = compact.split(/\s+/)[0] || compact;
    return firstTok;
  };
  const stylePreset = cfg.stylePreset || "auto";
  const styleCls = ` is-style-${rv5EscapeHtml(stylePreset)}`;
  const canPinnedResize = Boolean(!isPreview && isDockedUi && cfg.pinnedResizeEnabled !== false);
  const resizeGripHtml = !canPinnedResize
    ? ""
    : `<span class="rx-lim-resize-grip" data-limits-resize="1" title="${rv5EscapeHtml(isRu ? "Зажмите (0.45с) и потяните для изменения размера · двойной клик — сброс" : "Hold (0.45s) & drag to resize · double-click to reset")}"></span>`;
  const resizeHudHtml = isPreview ? "" : `<span class="rx-lim-resize-hud" data-role="limitsResizeHud"></span>`;

  const isPillMode = cfg.layout === "pill" || cfg.layout === "inline-header" || cfg.position === "inline-header";
  const effLayForStruct = isPillMode ? (cfg.position === "inline-header" ? "inline-header" : cfg.layout) : cfg.layout;
  const rowStructParts = rows.map((r) => {
    const d = r.data;
    const has5 = typeof d.fiveHourRem === "number" && Number.isFinite(d.fiveHourRem);
    const hasW = typeof d.weeklyRem === "number" && Number.isFinite(d.weeklyRem);
    const sw = cfg.showWeekly && (hasW || !has5) ? 1 : 0;
    const s5 = cfg.show5h && (has5 || !hasW) ? 1 : 0;
    const rw = !isPillMode && cfg.showResetTimer && d.weeklyReset ? 1 : 0;
    const r5 = !isPillMode && cfg.showResetTimer && d.fiveHourReset ? 1 : 0;
    return `${r.id}:${sw}${s5}${rw}${r5}`;
  }).join(",");
  const structKey = `${effLayForStruct}|${stylePreset}|${cfg.pinned ? 1 : 0}|${isDockedUi ? 1 : 0}|${canPinnedResize ? 1 : 0}|${isPreview ? 1 : 0}|${hasReal ? 1 : 0}|${hasAnyValues ? 1 : 0}|${isRu ? 1 : 0}|${cfg.resetPosition || "header"}|${cfg.showFamilyIcon !== false ? 1 : 0}|${customVars}|${activeFam}|${rowStructParts}`;

  const viewLabel = isPillMode ? (isRu ? "Развернуть лимиты" : "Expand limits") : (isRu ? "Свернуть лимиты" : "Collapse limits");
  const gearLabel = isRu ? "Настройки виджета лимитов" : "Limits widget settings";
  const actions = isPreview ? "" : `
    <div class="rx-lim-acts">
      <button type="button" class="rx-lim-btn rx-view-toggle" data-action="toggle-limits-view" aria-expanded="${!isPillMode}" aria-label="${viewLabel}" title="${viewLabel}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${isPillMode ? "M15 3h6v6m0-6-7 7M9 21H3v-6m0 6 7-7" : "M21 3l-7 7m0-6v6h6M3 21l7-7m0 6v-6H4"}"/></svg>
      </button>
      <button type="button" class="rx-lim-btn" data-action="sync-limits-now" title="${isRu ? "Обновить лимиты из Antigravity" : "Refresh limits from Antigravity"}">${refreshIconSvg}</button>
      <button type="button" class="rx-lim-btn${isDockedUi ? " is-pinned" : ""}" data-action="toggle-limits-pin" aria-pressed="${isDockedUi}" title="${rv5EscapeHtml(pinTitle)}">${pinIconSvg}</button>
      <button type="button" class="rx-lim-btn rx-widget-gear" data-action="open-limits-widget-settings" aria-label="${gearLabel}" title="${gearLabel}">${gearIconSvg}</button>
    </div>`;

  if (isPillMode) {
    const effLay = cfg.position === "inline-header" ? "inline-header" : cfg.layout;
    const chunks = rows.map((r) => {
      const parts = [];
      const has5 = typeof r.data.fiveHourRem === "number" && Number.isFinite(r.data.fiveHourRem);
      const hasW = typeof r.data.weeklyRem === "number" && Number.isFinite(r.data.weeklyRem);
      const showWPill = cfg.showWeekly && (hasW || !has5);
      const show5Pill = cfg.show5h && (has5 || !hasW);
      if (showWPill) {
        const c = barCol(r.data.weeklyRem);
        parts.push(`<span class="rx-lim-kv"><i class="rx-lim-dot" data-lim-dot="${r.id}-wk" style="background:${c}"></i>${labelWk} <b data-lim-val="${r.id}-wk">${fmtVal(r.data.weeklyRem)}</b></span>`);
      }
      if (show5Pill) {
        const c = barCol(r.data.fiveHourRem);
        parts.push(`<span class="rx-lim-kv"><i class="rx-lim-dot" data-lim-dot="${r.id}-5h" style="background:${c}"></i>${label5h} <b data-lim-val="${r.id}-5h">${fmtVal(r.data.fiveHourRem)}</b></span>`);
      }
      const famTip = (isRu ? "Семейство моделей: " : "Model family: ") + r.label + (r.id === activeFam ? (isRu ? " (выбрано сейчас)" : " (currently selected)") : "");
      return `<span class="rx-lim-fam${r.id === activeFam ? " is-active-fam" : ""}" title="${rv5EscapeHtml(famTip)}">${cfg.showFamilyIcon !== false ? rv5FamilyIconSvg(r.id, 12) : ""}<strong>${rv5EscapeHtml(r.label)}</strong> ${parts.join(" · ")}</span>`;
    }).join('<span class="rx-lim-sep">|</span>');
    return `
      <div class="rx-limits-box is-${rv5EscapeHtml(effLay)}${styleCls}${customCls}${cfg.pinned ? " is-pinned" : ""}${modeCls}" data-role="limitsWidgetBox" data-lim-struct="${rv5EscapeHtml(structKey)}" style="${rv5EscapeHtml(customVars)}" title="${rv5EscapeHtml(titleHint)}">
        ${isPreview || isDockedUi ? "" : `<span class="rx-lim-drag" data-limits-drag="1" title="${isRu ? "Перетащить" : "Drag"}">⋮⋮</span>`}
        ${chunks}
        ${actions}
        ${effLay !== "inline-header" ? resizeGripHtml : ""}
        ${resizeHudHtml}
      </div>
    `;
  }

  return `
    <div class="rx-limits-box is-${rv5EscapeHtml(cfg.layout)}${styleCls}${customCls}${cfg.pinned ? " is-pinned" : ""}${modeCls}" data-role="limitsWidgetBox" data-lim-struct="${rv5EscapeHtml(structKey)}" style="${rv5EscapeHtml(customVars)}" title="${rv5EscapeHtml(titleHint)}">
      <div class="rx-lim-head" ${isPreview || isDockedUi ? "" : 'data-limits-drag="1"'}>
        <span class="rx-lim-title">${isPreview || isDockedUi ? "" : '<span class="rx-lim-drag">⋮⋮</span> '}${isRu ? "Лимиты Antigravity" : "Antigravity Limits"}${isPreview && !hasReal ? ` <em style="font-style:normal;opacity:.55;font-weight:400;font-size:.85em">(${isRu ? "пример" : "sample"})</em>` : ""}</span>
        ${actions}
      </div>
      <div class="rx-lim-body">
        ${rows.map((r) => {
          const d = r.data;
          const reset5 = cfg.showResetTimer && d.fiveHourReset ? formatResetDuration(d.fiveHourReset) : "";
          const resetW = cfg.showResetTimer && d.weeklyReset ? formatResetDuration(d.weeklyReset) : "";
          const has5 = typeof d.fiveHourRem === "number" && Number.isFinite(d.fiveHourRem);
          const hasW = typeof d.weeklyRem === "number" && Number.isFinite(d.weeklyRem);
          const showWRow = cfg.showWeekly && (hasW || !has5);
          const show5Row = cfg.show5h && (has5 || !hasW);
          const combinedReset = resetW && !reset5 ? `${labelWk} ${resetW}` : (!resetW && reset5 ? `${label5h} ${reset5}` : (resetW && reset5 ? `${resetW} · ${reset5}` : ""));
          const rPos = cfg.resetPosition || "header";
          return `
            <div class="rx-lim-row">
              <div class="rx-lim-row-top">
                <span class="rx-lim-name${r.id === activeFam ? " is-active-fam" : ""}" title="${rv5EscapeHtml(r.id === activeFam ? (isRu ? "Выбрано сейчас" : "Currently selected") : r.label)}">${cfg.showFamilyIcon !== false ? rv5FamilyIconSvg(r.id, 12) : ""}<span>${rv5EscapeHtml(r.label)}</span></span>
                ${rPos === "header" && combinedReset ? `<span class="rx-lim-reset">${clockIconSvg}<span data-lim-reset="${r.id}-comb">${rv5EscapeHtml(combinedReset)}</span></span>` : ""}
              </div>
              ${showWRow ? `
                <div class="rx-lim-bar-line${rPos === "inline" && resetW ? " has-inline-reset" : ""}">
                  <span class="rx-lim-lbl">${labelWk}</span>
                  <div class="rx-lim-track"><div class="rx-lim-fill" data-lim-fill="${r.id}-wk" style="width:${barPct(d.weeklyRem)}%;background:${barCol(d.weeklyRem)}"></div></div>
                  ${rPos === "inline" && resetW ? `<span class="rx-lim-reset-inline" data-lim-reset="${r.id}-wk">${rv5EscapeHtml(resetW)}</span>` : ""}
                  <span class="rx-lim-pct" data-lim-val="${r.id}-wk">${fmtVal(d.weeklyRem)}</span>
                </div>
              ` : ""}
              ${show5Row ? `
                <div class="rx-lim-bar-line${rPos === "inline" && reset5 ? " has-inline-reset" : ""}">
                  <span class="rx-lim-lbl">${label5h}</span>
                  <div class="rx-lim-track"><div class="rx-lim-fill" data-lim-fill="${r.id}-5h" style="width:${barPct(d.fiveHourRem)}%;background:${barCol(d.fiveHourRem)}"></div></div>
                  ${rPos === "inline" && reset5 ? `<span class="rx-lim-reset-inline" data-lim-reset="${r.id}-5h">${rv5EscapeHtml(reset5)}</span>` : ""}
                  <span class="rx-lim-pct" data-lim-val="${r.id}-5h">${fmtVal(d.fiveHourRem)}</span>
                </div>
              ` : ""}
              ${rPos === "below" && combinedReset ? `<div class="rx-lim-reset-below">${clockIconSvg}<span data-lim-reset="${r.id}-comb">${rv5EscapeHtml(combinedReset)}</span></div>` : ""}
            </div>
          `;
        }).join("")}
        ${!hasAnyValues && !isPreview ? `<div class="rx-lim-tip">${isRu ? "Синхронизируется автоматически при открытии Настройки → Использование" : "Auto-syncs when opening Settings → Usage"}</div>` : ""}
      </div>
      ${resizeGripHtml}
      ${resizeHudHtml}
    </div>
  `;
}

/**
 * Patch existing Limits widget DOM in place when structural mode hasn't changed.
 * Returns true if patched in place (preserving CSS transitions & hover states), false if caller should fall back to innerHTML.
 */
function rv5PatchLimitsWidgetDom(mountEl, cfgRaw, quotaSummary, activeModelName, isRu, isPreview) {
  if (!mountEl || typeof mountEl.querySelector !== "function") return false;
  const box = mountEl.querySelector('[data-role="limitsWidgetBox"]');
  if (!box || typeof box.getAttribute !== "function") return false;
  const prevStruct = box.getAttribute("data-lim-struct") || "";
  if (!prevStruct) return false;
  const cfg = rv5NormalizeLimitsWidget(cfgRaw);
  const qs = quotaSummary && typeof quotaSummary === "object" ? quotaSummary : {};
  const fams = qs.families && typeof qs.families === "object" ? qs.families : {};
  const hasReal = Boolean(
    (fams.gemini && (Number.isFinite(fams.gemini.fiveHourRem) || Number.isFinite(fams.gemini.weeklyRem))) ||
    (fams.claudeGpt && (Number.isFinite(fams.claudeGpt.fiveHourRem) || Number.isFinite(fams.claudeGpt.weeklyRem)))
  );
  const gem = hasReal
    ? (fams.gemini || {})
    : (isPreview ? { fiveHourRem: 82, weeklyRem: 64, fiveHourReset: isRu ? "3 ч 15 мин" : "3h 15m", weeklyReset: isRu ? "5 д 14 ч" : "5d 14h" } : {});
  const cl = hasReal
    ? (fams.claudeGpt || {})
    : (isPreview ? { fiveHourRem: 38, weeklyRem: 71, fiveHourReset: isRu ? "1 ч 40 мин" : "1h 40m", weeklyReset: isRu ? "6 д 2 ч" : "6d 2h" } : {});
  const modelLow = String(activeModelName || "").toLowerCase();
  const activeFam = /claude|gpt|sonnet|opus|haiku|anthropic|openai|chatgpt|\bo[134](?:\b|-)/.test(modelLow) ? "claudeGpt" : "gemini";
  const rows = [];
  if (cfg.families === "both" || cfg.families === "gemini" || (cfg.families === "active" && activeFam === "gemini")) {
    rows.push({ id: "gemini", data: gem });
  }
  if (cfg.families === "both" || cfg.families === "claudeGpt" || (cfg.families === "active" && activeFam === "claudeGpt")) {
    rows.push({ id: "claudeGpt", data: cl });
  }
  const safeHex = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : "");
  const safeBarColor = safeHex(cfg.barColor);
  const safeBgColor = safeHex(cfg.bgColor);
  const safeTextColor = safeHex(cfg.textColor);
  const safeBorderColor = safeHex(cfg.borderColor);
  const fontStack = cfg.fontFamily && cfg.fontFamily !== "inherit" && typeof teResolveFontStack === "function"
    ? teResolveFontStack("ui", cfg.fontFamily, cfg.fontFamilyCustom)
    : "";
  const isDockedUi = Boolean(cfg.pinned && cfg.position !== "floating");
  const canPinnedResize = Boolean(!isPreview && isDockedUi && cfg.pinnedResizeEnabled !== false);
  const widthCss = Number(cfg.width) >= 180 && cfg.layout !== "pill" && cfg.layout !== "inline-header" && cfg.position !== "inline-header"
    ? `width:${Math.round(cfg.width)}px;min-width:${Math.round(cfg.width)}px;max-width:${Math.round(cfg.width)}px;`
    : "";
  const bgOpPct = Number.isFinite(Number(cfg.bgOpacity)) ? Math.max(20, Math.min(100, Math.round(Number(cfg.bgOpacity)))) : 90;
  const bgCss = safeBgColor
    ? `background:${rv5HexToRgba(safeBgColor, cfg.bgOpacity)};`
    : `background:color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) ${bgOpPct}%, transparent);`;
  const customVars = [
    fontStack ? `font-family:${fontStack};` : "",
    `font-size:${cfg.fontSize}px;`,
    widthCss,
    bgCss,
    safeTextColor ? `color:${safeTextColor};` : "",
    safeBorderColor ? `border-color:${safeBorderColor};` : "",
    `border-radius:${cfg.borderRadius}px;`,
    cfg.blur > 0 ? `backdrop-filter:blur(${cfg.blur}px) saturate(135%);-webkit-backdrop-filter:blur(${cfg.blur}px) saturate(135%);` : "backdrop-filter:none;-webkit-backdrop-filter:none;",
    cfg.scale !== 100 ? `zoom:${(cfg.scale / 100).toFixed(2)};` : "",
  ].filter(Boolean).join("");
  const isPillMode = cfg.layout === "pill" || cfg.layout === "inline-header" || cfg.position === "inline-header";
  const effLayForStruct = isPillMode ? (cfg.position === "inline-header" ? "inline-header" : cfg.layout) : cfg.layout;
  const hasAnyValues = rows.some((r) => Number.isFinite(r.data.fiveHourRem) || Number.isFinite(r.data.weeklyRem));
  const rowStructParts = rows.map((r) => {
    const d = r.data;
    const has5 = typeof d.fiveHourRem === "number" && Number.isFinite(d.fiveHourRem);
    const hasW = typeof d.weeklyRem === "number" && Number.isFinite(d.weeklyRem);
    const sw = cfg.showWeekly && (hasW || !has5) ? 1 : 0;
    const s5 = cfg.show5h && (has5 || !hasW) ? 1 : 0;
    const rw = !isPillMode && cfg.showResetTimer && d.weeklyReset ? 1 : 0;
    const r5 = !isPillMode && cfg.showResetTimer && d.fiveHourReset ? 1 : 0;
    return `${r.id}:${sw}${s5}${rw}${r5}`;
  }).join(",");
  const nextStruct = `${effLayForStruct}|${cfg.stylePreset || "auto"}|${cfg.pinned ? 1 : 0}|${isDockedUi ? 1 : 0}|${canPinnedResize ? 1 : 0}|${isPreview ? 1 : 0}|${hasReal ? 1 : 0}|${hasAnyValues ? 1 : 0}|${isRu ? 1 : 0}|${cfg.resetPosition || "header"}|${cfg.showFamilyIcon !== false ? 1 : 0}|${customVars}|${activeFam}|${rowStructParts}`;
  if (prevStruct !== nextStruct) return false;

  const fmtVal = (rem) => {
    if (typeof rem !== "number" || !Number.isFinite(rem)) return "—";
    const v = cfg.displayMode === "used" ? Math.max(0, Math.min(100, Math.round(100 - rem))) : Math.max(0, Math.min(100, Math.round(rem)));
    return `${v}%`;
  };
  const barPct = (rem) => {
    if (typeof rem !== "number" || !Number.isFinite(rem)) return 0;
    return cfg.displayMode === "used" ? Math.max(0, Math.min(100, 100 - rem)) : Math.max(0, Math.min(100, rem));
  };
  const barColRaw = (rem) => (cfg.trafficLight ? rv5GetTrafficColor(rem, safeBarColor || "var(--rx-accent)") : (safeBarColor || "var(--rx-accent)"));
  const label5h = isRu ? "5ч" : "5h";
  const labelWk = isRu ? "Нед" : "Wk";
  const formatResetDuration = (rawStr) => {
    const s = String(rawStr || "").trim();
    if (!s) return "";
    if (cfg.resetFormat === "full") {
      return isRu
        ? s.replace(/(\d+)\s*(?:день|дн(?:я|ей)?\.?|д\.?|days?|d)(?=$|[\s.,·|/])/gi, "$1 дн").replace(/(\d+)\s*(?:час(?:а|ов)?\.?|ч\.?|hours?|hrs?|h)(?=$|[\s.,·|/])/gi, "$1 ч").replace(/(\d+)\s*(?:мин(?:ут[уы]?)?\.?|м\.?|minutes?|mins?|m)(?=$|[\s.,·|/])/gi, "$1 мин").replace(/\s+/g, " ").trim()
        : s.replace(/(\d+)\s*(?:days?|d)(?=$|[\s.,·|/])/gi, "$1d").replace(/(\d+)\s*(?:hours?|hrs?|h)(?=$|[\s.,·|/])/gi, "$1h").replace(/(\d+)\s*(?:minutes?|mins?|m)(?=$|[\s.,·|/])/gi, "$1m").replace(/\s+/g, " ").trim();
    }
    const compact = s
      .replace(/(\d+)\s*(?:день|дн(?:я|ей)?\.?|д\.?|days?|d)(?=$|[\s.,·|/])/gi, isRu ? "$1д" : "$1d")
      .replace(/(\d+)\s*(?:час(?:а|ов)?\.?|ч\.?|hours?|hrs?|h)(?=$|[\s.,·|/])/gi, isRu ? "$1ч" : "$1h")
      .replace(/(\d+)\s*(?:мин(?:ут[уы]?)?\.?|м\.?|minutes?|mins?|m)(?=$|[\s.,·|/])/gi, isRu ? "$1м" : "$1m")
      .replace(/\s+/g, " ").trim();
    return cfg.resetFormat === "short" ? compact : (compact.split(/\s+/)[0] || compact);
  };
  const latestQuotaTs = Math.max(Number(gem.updatedAt) || 0, Number(cl.updatedAt) || 0);
  let freshnessSuffix = "";
  if (hasReal && latestQuotaTs > 0 && !isPreview) {
    const ageMin = Math.max(0, Math.floor((Date.now() - latestQuotaTs) / 60000));
    freshnessSuffix = ageMin < 1
      ? (isRu ? " · обновлено только что" : " · updated just now")
      : (ageMin < 60
        ? (isRu ? ` · обновлено ${ageMin} мин назад` : ` · updated ${ageMin}m ago`)
        : (isRu ? ` · обновлено ${Math.floor(ageMin / 60)} ч назад` : ` · updated ${Math.floor(ageMin / 60)}h ago`));
  }
  const accountEmail = typeof qs.accountEmail === "string" && qs.accountEmail.trim() ? qs.accountEmail.trim() : "";
  const titleHint = (isRu ? "Лимиты Antigravity" : "Antigravity Limits") + (accountEmail && !isPreview ? ` · ${accountEmail}` : "") + freshnessSuffix;
  if (typeof box.setAttribute === "function" && box.getAttribute("title") !== titleHint) {
    box.setAttribute("title", titleHint);
  }
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    const d = r.data;
    const wkValEl = box.querySelector(`[data-lim-val="${r.id}-wk"]`);
    if (wkValEl) {
      const nv = fmtVal(d.weeklyRem);
      if (wkValEl.textContent !== nv) wkValEl.textContent = nv;
    }
    const h5ValEl = box.querySelector(`[data-lim-val="${r.id}-5h"]`);
    if (h5ValEl) {
      const nv = fmtVal(d.fiveHourRem);
      if (h5ValEl.textContent !== nv) h5ValEl.textContent = nv;
    }
    const wkCol = barColRaw(d.weeklyRem);
    const h5Col = barColRaw(d.fiveHourRem);
    const wkDot = box.querySelector(`[data-lim-dot="${r.id}-wk"]`);
    if (wkDot && wkDot.style && wkDot.style.background !== wkCol) wkDot.style.background = wkCol;
    const h5Dot = box.querySelector(`[data-lim-dot="${r.id}-5h"]`);
    if (h5Dot && h5Dot.style && h5Dot.style.background !== h5Col) h5Dot.style.background = h5Col;
    const wkFill = box.querySelector(`[data-lim-fill="${r.id}-wk"]`);
    if (wkFill && wkFill.style) {
      const nw = `${barPct(d.weeklyRem)}%`;
      if (wkFill.style.width !== nw) wkFill.style.width = nw;
      if (wkFill.style.background !== wkCol) wkFill.style.background = wkCol;
    }
    const h5Fill = box.querySelector(`[data-lim-fill="${r.id}-5h"]`);
    if (h5Fill && h5Fill.style) {
      const nw = `${barPct(d.fiveHourRem)}%`;
      if (h5Fill.style.width !== nw) h5Fill.style.width = nw;
      if (h5Fill.style.background !== h5Col) h5Fill.style.background = h5Col;
    }
    if (!isPillMode && cfg.showResetTimer) {
      const rw = d.weeklyReset ? formatResetDuration(d.weeklyReset) : "";
      const r5 = d.fiveHourReset ? formatResetDuration(d.fiveHourReset) : "";
      const comb = rw && !r5 ? `${labelWk} ${rw}` : (!rw && r5 ? `${label5h} ${r5}` : (rw && r5 ? `${rw} · ${r5}` : ""));
      const combEl = box.querySelector(`[data-lim-reset="${r.id}-comb"]`);
      if (combEl && combEl.textContent !== comb) combEl.textContent = comb;
      const rwEl = box.querySelector(`[data-lim-reset="${r.id}-wk"]`);
      if (rwEl && rwEl.textContent !== rw) rwEl.textContent = rw;
      const r5El = box.querySelector(`[data-lim-reset="${r.id}-5h"]`);
      if (r5El && r5El.textContent !== r5) r5El.textContent = r5;
    }
  }
  return true;
}

/**
 * Build smart, React-safe CSS selector for any element clicked in Element Picker.
 */
function rv5BuildSmartSelector(el, scope, rootDoc) {
  if (!el || el.nodeType !== 1) return "";
  const safeAttrVal = (v) => String(v || "").replace(/["\\;{}<>\r\n]/g, "").trim();
  const ownerDoc = rootDoc || el.ownerDocument || (typeof document !== "undefined" ? document : null);
  const canVerifyUnique = Boolean(
    scope !== "similar" &&
    ownerDoc &&
    typeof ownerDoc.querySelectorAll === "function" &&
    ownerDoc.body &&
    typeof ownerDoc.body.contains === "function" &&
    ownerDoc.body.contains(el)
  );
  const isUniqueSelectorFor = (sel, targetEl) => {
    if (!canVerifyUnique) return true;
    if (!sel) return false;
    try {
      const list = ownerDoc.querySelectorAll(sel);
      return Boolean(list && list.length === 1 && list[0] === targetEl);
    } catch (_e) {
      return false;
    }
  };
  const isUniqueMatch = (sel) => isUniqueSelectorFor(sel, el);
  const tag = (el.tagName || "div").toLowerCase();
  if (
    el.getAttribute("data-rudex-theme-composer") === "1" ||
    el.getAttribute("data-rudex-comp-input-row") === "1" ||
    el.getAttribute("data-rudex-comp-editor") === "1" ||
    el.getAttribute("data-rudex-comp-editor-wrap") === "1" ||
    (typeof el.closest === "function" && el.closest('[data-rudex-theme-composer="1"]') && (tag === "textarea" || el.getAttribute("contenteditable") === "true" || el.getAttribute("role") === "textbox"))
  ) {
    return '[data-rudex-theme-composer="1"]';
  }
  const testId = typeof el.getAttribute === "function" ? safeAttrVal(el.getAttribute("data-testid")) : "";
  if (testId === "context-usage-indicator" || (typeof el.closest === "function" && el.closest('button[data-testid="context-usage-indicator"]'))) {
    return 'button[data-testid="context-usage-indicator"]';
  }
  if (
    typeof el.hasAttribute === "function" &&
    el.hasAttribute("data-popover-popup") &&
    typeof el.querySelector === "function" &&
    el.querySelector('[data-testid="context-usage-panel"]')
  ) {
    return '[data-popover-popup]:has([data-testid="context-usage-panel"])';
  }
  if (testId === "context-usage-panel" || testId === "model-quota-panel" || testId === "quota-progress-circle") {
    return `[data-testid="${testId}"]`;
  }
  if (testId) {
    const sel = `[data-testid="${testId}"]`;
    if (scope === "similar" || isUniqueMatch(sel)) return sel;
  }
  const zone = typeof el.getAttribute === "function" ? safeAttrVal(el.getAttribute("data-rudex-zone")) : "";
  if (zone) {
    const sel = `[data-rudex-zone="${zone}"]`;
    if (scope === "similar" || isUniqueMatch(sel)) return sel;
  }
  if (typeof el.getAttribute === "function" && el.getAttribute("data-rudex-bg-sidebar") === "1") {
    const sel = '[data-rudex-bg-sidebar="1"]';
    if (scope === "similar" || isUniqueMatch(sel)) return sel;
  }
  if (typeof el.getAttribute === "function" && el.getAttribute("data-rudex-bg-header") === "1") {
    const sel = '[data-rudex-bg-header="1"]';
    if (scope === "similar" || isUniqueMatch(sel)) return sel;
  }
  const aria = typeof el.getAttribute === "function" ? safeAttrVal(el.getAttribute("aria-label")) : "";
  // Avoid translated Cyrillic aria-labels so selectors survive RU <-> EN switching cleanly
  if (scope !== "similar" && aria && aria.length <= 64 && /^[\x20-\x7E]+$/.test(aria)) {
    const sel = `${tag}[aria-label="${aria}"]`;
    if (isUniqueMatch(sel)) return sel;
  }
  const role = typeof el.getAttribute === "function" ? safeAttrVal(el.getAttribute("role")) : "";
  const sideSurf = typeof el.getAttribute === "function" ? safeAttrVal(el.getAttribute("data-rudex-sidebar-surface")) : "";
  const slotAttr = typeof el.getAttribute === "function" ? safeAttrVal(el.getAttribute("data-slot")) : "";
  if (scope === "similar") {
    if (sideSurf) return `[data-rudex-sidebar-surface="${sideSurf}"]:not(#rudex-studio-host *)`;
    if (slotAttr) return `[data-slot="${slotAttr}"]:not(#rudex-studio-host *)`;
    if (role) return `${tag}[role="${role}"]:not(#rudex-studio-host *)`;
    const parent = el.parentElement;
    const pTest = parent && typeof parent.getAttribute === "function" ? safeAttrVal(parent.getAttribute("data-testid")) : "";
    if (pTest) return `[data-testid="${pTest}"] > ${tag}`;
    if (tag === "aside" || tag === "header" || tag === "nav" || tag === "pre" || tag === "blockquote") {
      return `${tag}:not(#rudex-studio-host *)`;
    }
  }
  const segs = [];
  let cur = el;
  let depth = 0;
  let anchored = false;
  while (cur && cur.nodeType === 1 && depth < 40) {
    const t = (cur.tagName || "div").toLowerCase();
    if (t === "body" || t === "html") {
      if (t === "body" && segs.length > 0 && !anchored) {
        segs.unshift("body");
        anchored = true;
      }
      break;
    }
    const tryAnchor = (anchorSel) => {
      if (scope === "similar") {
        segs.unshift(anchorSel);
        anchored = true;
        return true;
      }
      const cand = segs.length > 0 ? `${anchorSel} > ${segs.join(" > ")}` : anchorSel;
      if (isUniqueSelectorFor(anchorSel, cur) || isUniqueSelectorFor(cand, el)) {
        segs.unshift(anchorSel);
        anchored = true;
        return true;
      }
      return false;
    };
    const tid = typeof cur.getAttribute === "function" ? safeAttrVal(cur.getAttribute("data-testid")) : "";
    if (tid && tryAnchor(`[data-testid="${tid}"]`)) break;
    if (depth > 0 && typeof cur.getAttribute === "function") {
      if (cur.getAttribute("data-rudex-bg-sidebar") === "1" && tryAnchor('[data-rudex-bg-sidebar="1"]')) break;
      if (cur.getAttribute("data-rudex-bg-header") === "1" && tryAnchor('[data-rudex-bg-header="1"]')) break;
      if (cur.getAttribute("data-rudex-theme-composer") === "1" && tryAnchor('[data-rudex-theme-composer="1"]')) break;
      const cSlot = safeAttrVal(cur.getAttribute("data-slot"));
      if (cSlot && cSlot.length <= 42 && tryAnchor(`[data-slot="${cSlot}"]`)) break;
    }
    if (cur.id && /^[a-zA-Z][a-zA-Z0-9_-]{1,40}$/.test(cur.id) && !cur.id.startsWith("radix-")) {
      if (tryAnchor(`#${cur.id}`)) break;
    }
    if (depth > 0 && (t === "main" || t === "aside" || t === "header" || t === "nav")) {
      if (tryAnchor(t)) break;
    }
    let idx = 1;
    if (cur.previousElementSibling) {
      let sib = cur.previousElementSibling;
      while (sib) {
        if ((sib.tagName || "").toLowerCase() === t) idx += 1;
        sib = sib.previousElementSibling;
      }
    } else if (cur.parentElement && cur.parentElement.children) {
      const ch = cur.parentElement.children;
      for (let ci = 0; ci < ch.length; ci += 1) {
        if (ch[ci] === cur) break;
        if (ch[ci] && (ch[ci].tagName || "").toLowerCase() === t) idx += 1;
      }
    }
    segs.unshift(scope === "similar" && depth === 0 ? t : `${t}:nth-of-type(${idx})`);
    cur = cur.parentElement;
    depth += 1;
  }
  return segs.join(" > ") || `${tag}:not(#rudex-studio-host *)`;
}

function rv5DescribeElementFriendly(el, isRu, origText) {
  if (!el || el.nodeType !== 1) return isRu ? "Элемент" : "Element";
  const tid = typeof el.getAttribute === "function" ? (el.getAttribute("data-testid") || "") : "";
  const sideSurf = typeof el.getAttribute === "function" ? (el.getAttribute("data-rudex-sidebar-surface") || "") : "";
  const tag = (el.tagName || "").toLowerCase();
  if (tid === "context-usage-indicator" || (typeof el.closest === "function" && el.closest('button[data-testid="context-usage-indicator"]'))) {
    return isRu ? "Индикатор контекста" : "Context Indicator";
  }
  if (
    typeof el.hasAttribute === "function" &&
    el.hasAttribute("data-popover-popup") &&
    typeof el.querySelector === "function" &&
    el.querySelector('[data-testid="context-usage-panel"]')
  ) {
    return isRu ? "Окно контекста и квоты" : "Context Window & Quota";
  }
  if (tid === "context-usage-panel") return isRu ? "Секция контекста" : "Context Usage Panel";
  if (tid === "model-quota-panel") return isRu ? "Секция квот моделей" : "Model Quota Panel";
  if (tid === "quota-progress-circle") return isRu ? "Кольцо прогресса квоты" : "Quota Progress Ring";
  if (tid === "user-message-bubble" || tid === "user-message-content") return isRu ? "Сообщение пользователя" : "User Message";
  if (tid === "agent-response") return isRu ? "Ответ агента" : "Agent Response";
  if (tid === "sidebar" || tag === "aside" || el.getAttribute("data-rudex-bg-sidebar") === "1") return isRu ? "Боковая панель" : "Sidebar";
  if (sideSurf === "panel") return isRu ? "Блок боковой панели" : "Sidebar Panel";
  if (sideSurf === "active") return isRu ? "Активный пункт сайдбара" : "Active Sidebar Item";
  if (sideSurf === "item") return isRu ? "Строка сайдбара" : "Sidebar Row";
  if (tag === "header" || el.getAttribute("data-rudex-bg-header") === "1") return isRu ? "Верхняя шапка" : "Top Header";
  if (
    el.getAttribute("data-rudex-theme-composer") === "1" ||
    el.getAttribute("data-rudex-comp-input-row") === "1" ||
    el.getAttribute("data-rudex-comp-editor") === "1" ||
    el.getAttribute("data-rudex-comp-editor-wrap") === "1" ||
    tid === "composer"
  ) return isRu ? "Поле ввода (Композер)" : "Input Composer";
  if (tid.includes("thought") || tid.includes("thinking")) return isRu ? "Блок мыслей агента" : "Agent Thinking Block";
  if (tag === "pre" || tag === "code") return isRu ? "Блок кода" : "Code Block";
  const txt = String(origText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 28);
  if (tag === "button" || el.getAttribute("role") === "button") {
    return txt ? (isRu ? `Кнопка «${txt}»` : `Button "${txt}"`) : (isRu ? "Кнопка" : "Button");
  }
  if (tag === "a") return txt ? (isRu ? `Пункт «${txt}»` : `Link "${txt}"`) : (isRu ? "Ссылка" : "Link");
  if (tag === "textarea" || tag === "input") return isRu ? "Поле текста" : "Text Input";
  return txt ? `${tag} · «${txt}»` : (tid || tag);
}

function rv5IsRenameSafeElement(el) {
  if (!el || el.nodeType !== 1) return false;
  let cur = el;
  let d = 0;
  while (cur && cur.nodeType === 1 && d < 12) {
    const tid = typeof cur.getAttribute === "function" ? cur.getAttribute("data-testid") : "";
    if (tid === "user-message-content" || tid === "user-message-bubble" || tid === "agent-response") return false;
    if (typeof cur.getAttribute === "function" && cur.getAttribute("data-markdown-root") !== null) return false;
    const tag = (cur.tagName || "").toUpperCase();
    if (tag === "CODE" || tag === "PRE" || tag === "TEXTAREA") return false;
    cur = cur.parentElement;
    d += 1;
  }
  return true;
}

/**
 * Find the native Antigravity chat composer container and editable element.
 */
let _rv5ComposerCacheDoc = null;
let _rv5ComposerCacheActiveEl = null;
let _rv5ComposerCacheAt = 0;
let _rv5ComposerCacheVal = null;
const RV5_COMPOSER_CACHE_TTL_MS = 900;
const RV5_BLOCK_TEXT_TAGS = new Set(["P", "DIV", "LI", "BLOCKQUOTE", "PRE", "H1", "H2", "H3", "H4", "H5", "H6", "TR"]);

function rv5IsNativeComposerContainer(cont) {
  if (!cont || (cont.nodeType !== 1 && typeof cont.tagName !== "string")) return false;
  if (cont.id === "antigravity.agentSidePanelInputBox") return true;
  if (cont.classList && (cont.classList.contains("surface-composer") || cont.classList.contains("composer-container"))) return true;
  if (typeof cont.getAttribute === "function") {
    if (cont.getAttribute("data-rudex-theme-composer") === "1") return true;
    const tid = cont.getAttribute("data-testid");
    if (tid === "composer" || tid === "agent-input-box") return true;
  }
  if (typeof cont.closest === "function") {
    try {
      if (cont.closest('#antigravity\\.agentSidePanelInputBox, .surface-composer, [data-rudex-theme-composer="1"], [data-testid="composer"], [data-testid="agent-input-box"], .composer-container')) {
        return true;
      }
    } catch (_e) {}
  }
  if (typeof cont.querySelector === "function") {
    try {
      return Boolean(cont.querySelector(
        '.agy-send-button, [data-testid="send-button"], [data-testid="input-send-button"], [data-testid="send-button-loading"], [data-testid="send-button-pending"], [data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"], [data-testid="model-selector-trigger"], [data-testid="chat-composer-mic"], [data-rudex-comp-mic="1"], [data-rudex-comp-voice="1"], [data-rudex-inline-tools="1"], .agy-composer-footer'
      ));
    } catch (_e) {}
  }
  return false;
}

function rv5FindNativeComposer(doc) {
  if (!doc || typeof doc.querySelector !== "function") return { container: null, editable: null };
  const activeEl = doc.activeElement;
  const nowMs = Date.now();
  if (
    _rv5ComposerCacheDoc === doc &&
    _rv5ComposerCacheActiveEl === activeEl &&
    _rv5ComposerCacheVal &&
    _rv5ComposerCacheVal.container &&
    _rv5ComposerCacheVal.editable &&
    _rv5ComposerCacheVal.container.isConnected === true &&
    _rv5ComposerCacheVal.editable.isConnected === true &&
    (nowMs - _rv5ComposerCacheAt) < RV5_COMPOSER_CACHE_TTL_MS
  ) {
    const cEd = _rv5ComposerCacheVal.editable;
    const edHidden = typeof cEd.hasAttribute === "function" && (cEd.hasAttribute("hidden") || cEd.getAttribute("aria-hidden") === "true");
    if (!edHidden) return _rv5ComposerCacheVal;
  }
  const rememberComposer = (res) => {
    if (res && res.container && res.editable && res.container.isConnected === true && res.editable.isConnected === true) {
      _rv5ComposerCacheDoc = doc;
      _rv5ComposerCacheActiveEl = activeEl;
      _rv5ComposerCacheAt = nowMs;
      _rv5ComposerCacheVal = res;
    } else if (_rv5ComposerCacheDoc === doc) {
      _rv5ComposerCacheVal = null;
    }
    return res;
  };
  const isSkippedEditable = (c) => {
    if (!c) return true;
    if (typeof c.closest === "function" && c.closest('#rudex-studio-host, [data-testid="user-message-content"], [data-testid="agent-response"], .monaco-editor, [role="dialog"], [role="alertdialog"], [data-testid*="automation" i], [data-testid*="plugin" i], [data-testid*="marketplace" i]')) return true;
    const cls = typeof c.className === "string" ? c.className : "";
    if (/\b(?:inputarea|ime-text-area)\b/.test(cls)) return true;
    return false;
  };
  const ownerDoc = (doc && doc.ownerDocument) || doc;
  const winRef = (ownerDoc && ownerDoc.defaultView) || (typeof window !== "undefined" ? window : null);
  const bodyRef = ownerDoc ? ownerDoc.body : null;
  const isNodeVisiblyRendered = (el) => {
    if (!el) return false;
    try {
      let cur = el;
      for (let d = 0; cur && cur.nodeType === 1 && cur !== bodyRef && d < 10; d += 1) {
        if (typeof cur.hasAttribute === "function" && (cur.hasAttribute("hidden") || cur.getAttribute("aria-hidden") === "true")) {
          return false;
        }
        if (winRef && typeof winRef.getComputedStyle === "function") {
          const cs = winRef.getComputedStyle(cur);
          if (cs) {
            if (cs.display === "none" || cs.visibility === "hidden") return false;
            const op = parseFloat(cs.opacity);
            if (Number.isFinite(op) && op <= 0.05) return false;
            if (d === 0 && cs.pointerEvents === "none") return false;
          }
        }
        cur = cur.parentElement;
      }
    } catch (_e) {}
    return true;
  };
  const isVisibleRect = (el) => {
    if (!el || typeof el.getBoundingClientRect !== "function") return true;
    const r = el.getBoundingClientRect();
    if (!r) return true;
    if (!(r.width > 0 && r.height > 0)) return false;
    if (!isNodeVisiblyRendered(el)) return false;
    const vw = Number(winRef && winRef.innerWidth) || 0;
    const vh = Number(winRef && winRef.innerHeight) || 0;
    if (vw > 100 && vh > 100) {
      if (r.right <= 4 || r.left >= vw - 4 || r.bottom <= 4 || r.top >= vh + 40) return false;
    }
    return true;
  };
  const walkToComposerContainer = (editableNode) => {
    if (!editableNode) return null;
    if (typeof editableNode.closest === "function") {
      let exactNative = null;
      try {
        exactNative = editableNode.closest('#antigravity\\.agentSidePanelInputBox, .surface-composer');
      } catch (_nErr) {
        exactNative = editableNode.closest(".surface-composer");
      }
      if (exactNative) return exactNative;
      const direct = editableNode.closest('[data-rudex-theme-composer="1"], form, [data-testid="composer"], .composer-container');
      if (direct) return direct;
    }
    let cur = editableNode.parentElement;
    let best = editableNode.parentElement;
    let d = 0;
    while (cur && cur.nodeType === 1 && cur !== doc.body && cur.tagName !== "MAIN" && d < 6) {
      if (typeof cur.querySelector === "function") {
        if (cur.querySelector('[data-testid="agent-response"], [data-testid="user-message-content"]')) break;
        if (cur.querySelector('.agy-send-button, [data-testid="send-button"], [data-testid="send-button-loading"], [data-testid="send-button-pending"], [data-testid="model-selector-trigger"], button[type="submit"], [data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"]')) {
          best = cur;
          break;
        }
      }
      cur = cur.parentElement;
      d += 1;
    }
    return best;
  };

  // 1) Prefer the composer that currently holds focus (only when anchored to a real composer container so main-pane Automation/Plugin textboxes are never hijacked)
  if (activeEl && typeof activeEl.closest === "function") {
    const activeEd = activeEl.closest('textarea, [contenteditable="true"], [role="textbox"]');
    if (activeEd && !isSkippedEditable(activeEd)) {
      const activeCont = walkToComposerContainer(activeEd);
      if (activeCont && rv5IsNativeComposerContainer(activeCont) && isVisibleRect(activeCont)) {
        return rememberComposer({ container: activeCont, editable: activeEd });
      }
    }
    let activeComp = null;
    try {
      activeComp = activeEl.closest('#antigravity\\.agentSidePanelInputBox, .surface-composer') || activeEl.closest('[data-rudex-theme-composer="1"]');
    } catch (_cErr) {
      activeComp = activeEl.closest(".surface-composer") || activeEl.closest('[data-rudex-theme-composer="1"]');
    }
    if (activeComp && isVisibleRect(activeComp) && typeof activeComp.querySelector === "function") {
      const edInside = activeComp.querySelector('textarea, [contenteditable="true"], [role="textbox"]');
      if (edInside && !isSkippedEditable(edInside)) {
        return rememberComposer({ container: activeComp, editable: edInside });
      }
    }
  }

  // 2) Scan native Antigravity & tagged composers, scoring visible on-screen main composers above narrow side/subagent panes
  let container = null;
  let editable = null;
  if (typeof doc.querySelectorAll === "function") {
    let tagged = null;
    try {
      tagged = doc.querySelectorAll('#antigravity\\.agentSidePanelInputBox, .surface-composer, [data-rudex-theme-composer="1"]');
    } catch (_selErr) {
      tagged = doc.querySelectorAll('[data-rudex-theme-composer="1"]');
    }
    let fallbackTagged = null;
    let fallbackContOnly = null;
    let bestVisible = null;
    let bestScore = -Infinity;
    const vw = Number(winRef && winRef.innerWidth) || 0;
    for (let i = tagged.length - 1; i >= 0; i -= 1) {
      let candCont = tagged[i];
      if (!candCont || typeof candCont.querySelector !== "function") continue;
      if (
        candCont.id !== "antigravity.agentSidePanelInputBox" &&
        !(candCont.classList && candCont.classList.contains("surface-composer")) &&
        typeof candCont.closest === "function"
      ) {
        try {
          const outerNative = candCont.closest('#antigravity\\.agentSidePanelInputBox, .surface-composer');
          if (outerNative) candCont = outerNative;
        } catch (_oErr) {}
      }
      if (!fallbackContOnly) fallbackContOnly = candCont;
      const candEd = candCont.querySelector('textarea, [contenteditable="true"], [role="textbox"]');
      if (!candEd || isSkippedEditable(candEd)) continue;
      if (!fallbackTagged) fallbackTagged = { container: candCont, editable: candEd };
      if (isVisibleRect(candCont) && isVisibleRect(candEd)) {
        const cr = typeof candCont.getBoundingClientRect === "function" ? candCont.getBoundingClientRect() : null;
        const w = cr && cr.width > 0 ? cr.width : 400;
        const isRightSideNarrow = Boolean(vw > 400 && cr && cr.left > vw * 0.65 && w < 420);
        const hasMainFooter = Boolean(candCont.querySelector(".agy-composer-footer"));
        const hasModelOrPerm = Boolean(candCont.querySelector('[data-testid="model-selector-trigger"], [data-testid="permissions-selector-trigger"], [data-testid="autonomous-mode-inline"]'));
        const isSubagentComp = Boolean(
          candCont.querySelector('[title="Subagent"], [title="Субагент"]') ||
          /message subagent|напишите субагенту/i.test(String(candCont.textContent || ""))
        );
        const hasToolsBtn = Boolean(candCont.querySelector('[data-rudex-inline-tools="1"]'));
        const leftBias = cr && Number.isFinite(cr.left) ? -Math.round(cr.left * 0.05) : 0;
        const score = w + (isRightSideNarrow ? -2000 : 1200) + (hasMainFooter ? 600 : 0) + (hasModelOrPerm ? 900 : 0) + (isSubagentComp ? -1500 : 0) + (hasToolsBtn ? 250 : 0) + leftBias;
        if (score > bestScore) {
          bestScore = score;
          bestVisible = { container: candCont, editable: candEd };
        }
      }
    }
    if (bestVisible) {
      container = bestVisible.container;
      editable = bestVisible.editable;
    } else if (!editable && fallbackTagged) {
      container = fallbackTagged.container;
      editable = fallbackTagged.editable;
    } else if (!container && fallbackContOnly) {
      container = fallbackContOnly;
    }
  } else {
    container = doc.querySelector('#antigravity\\.agentSidePanelInputBox, .surface-composer, [data-rudex-theme-composer="1"]') || doc.querySelector('[data-rudex-theme-composer="1"]');
    editable = container ? container.querySelector('textarea, [contenteditable="true"], [role="textbox"]') : null;
  }

  // 3) Fallback scan across main/form and then whole document for untagged chat composers
  if (!editable && typeof doc.querySelectorAll === "function") {
    const primaryCands = doc.querySelectorAll('main textarea, main [contenteditable="true"], form textarea, form [contenteditable="true"]');
    const allCands = primaryCands && primaryCands.length > 0
      ? primaryCands
      : doc.querySelectorAll('textarea, [contenteditable="true"], [role="textbox"]');
    let fallbackUn = null;
    for (let i = allCands.length - 1; i >= 0; i -= 1) {
      const c = allCands[i];
      if (isSkippedEditable(c)) continue;
      const cont = walkToComposerContainer(c);
      if (!fallbackUn) fallbackUn = { container: cont, editable: c };
      if (isVisibleRect(c)) {
        editable = c;
        container = cont;
        break;
      }
    }
    if (!editable && fallbackUn) {
      editable = fallbackUn.editable;
      container = fallbackUn.container;
    }
  }
  return rememberComposer({ container, editable });
}

function rv5CollectEditableTextLayoutFree(node, state) {
  if (!node) return;
  if (node.nodeType === 3) {
    const val = node.nodeValue;
    if (val) {
      state.parts.push(val);
      state.lastChar = val.charCodeAt(val.length - 1);
    }
    return;
  }
  const isEl = node.nodeType === 1 || (node.nodeType == null && typeof node.tagName === "string");
  if (!isEl && node.nodeType !== 11) return;
  const tag = isEl ? String(node.tagName || "").toUpperCase() : "";
  if (tag === "BR") {
    state.parts.push("\n");
    state.lastChar = 10;
    return;
  }
  if (tag && RV5_BLOCK_TEXT_TAGS.has(tag) && state.parts.length > 0 && state.lastChar !== 10) {
    state.parts.push("\n");
    state.lastChar = 10;
  }
  const children = node.childNodes;
  if (children && typeof children.length === "number" && children.length > 0) {
    for (let i = 0; i < children.length; i += 1) {
      rv5CollectEditableTextLayoutFree(children[i], state);
    }
  } else if (typeof node.textContent === "string" && node.textContent) {
    state.parts.push(node.textContent);
    state.lastChar = node.textContent.charCodeAt(node.textContent.length - 1);
  }
}

function rv5ReadEditableText(editable) {
  if (!editable) return "";
  if (editable.tagName === "TEXTAREA" || editable.tagName === "INPUT") {
    return String(editable.value || "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
  }
  const children = editable.childNodes;
  if (children && typeof children.length === "number" && children.length > 0) {
    if (children.length === 1 && children[0] && children[0].nodeType === 3) {
      return String(children[0].nodeValue || "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
    }
    const acc = { parts: [], lastChar: 0 };
    for (let i = 0; i < children.length; i += 1) {
      rv5CollectEditableTextLayoutFree(children[i], acc);
    }
    return acc.parts.join("").replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
  }
  if (typeof editable.textContent === "string") {
    return editable.textContent.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
  }
  // Plain-object unit-test stubs without childNodes/textContent (never reached on real DOM Nodes)
  return typeof editable.innerText === "string"
    ? editable.innerText.replace(/[\u200B-\u200D\uFEFF]/g, "").trim()
    : "";
}

function rv5ClearEditableText(editable, win, opts) {
  if (!editable) return;
  const skipRawFallback = Boolean(opts && opts.skipRawTextFallback);
  try {
    if (editable.tagName === "TEXTAREA" || editable.tagName === "INPUT") {
      const proto = editable.tagName === "TEXTAREA"
        ? (win && win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : null)
        : (win && win.HTMLInputElement ? win.HTMLInputElement.prototype : null);
      const desc = proto ? Object.getOwnPropertyDescriptor(proto, "value") : null;
      if (desc && typeof desc.set === "function") desc.set.call(editable, "");
      else editable.value = "";
      editable.dispatchEvent(new ((win && win.Event) || Event)("input", { bubbles: true }));
    } else {
      const ownerDoc = editable.ownerDocument || (win && win.document) || null;
      const isLexical = Boolean(editable.getAttribute && editable.getAttribute("data-lexical-editor") === "true");
      if (typeof editable.focus === "function") editable.focus();
      let clearedViaExec = false;
      const hasExecCmd = Boolean(ownerDoc && typeof ownerDoc.execCommand === "function");
      try {
        const sel = win && typeof win.getSelection === "function" ? win.getSelection() : null;
        if (sel && ownerDoc && typeof ownerDoc.createRange === "function") {
          const range = ownerDoc.createRange();
          range.selectNodeContents(editable);
          sel.removeAllRanges();
          sel.addRange(range);
          try {
            const Evt = (win && win.Event) || (typeof Event !== "undefined" ? Event : null);
            if (Evt && typeof ownerDoc.dispatchEvent === "function") {
              ownerDoc.dispatchEvent(new Evt("selectionchange"));
            }
          } catch (_se) {}
        } else if (hasExecCmd) {
          ownerDoc.execCommand("selectAll", false, null);
        }
        // NEVER dispatch synthetic beforeinput("deleteContentBackward") on Lexical or browsers with execCommand:
        // Lexical ignores DOM selection until async selectionchange commits, causing 1-char-per-pass truncation!
        if (hasExecCmd && !isLexical) {
          if (rv5ReadEditableText(editable).length > 0) {
            ownerDoc.execCommand("selectAll", false, null);
            const canDelete = !sel || sel.isCollapsed !== true;
            if (canDelete) ownerDoc.execCommand("delete", false, null);
          }
        }
        clearedViaExec = rv5ReadEditableText(editable).length === 0;
      } catch (_ex) {}
      if (!clearedViaExec && !isLexical && (!skipRawFallback || !hasExecCmd)) {
        editable.textContent = "";
        const InpEvt2 = (win && win.InputEvent) || (typeof InputEvent !== "undefined" ? InputEvent : null);
        if (InpEvt2) {
          try { editable.dispatchEvent(new InpEvt2("input", { inputType: "deleteContentBackward", bubbles: true })); } catch (_e) {}
        }
        try { editable.dispatchEvent(new ((win && win.Event) || Event)("input", { bubbles: true })); } catch (_e) {}
      }
    }
  } catch (_e) {}
}

/**
 * Extra CSS injected inside Rudex Studio shadow root for v5 components.
 * Uses strictly the exact tokens from studio-styles.js (--rx-surface, --rx-surface-2,
 * --rx-bg, --rx-glass-strong, --rx-fg, --rx-fg-strong, --rx-muted, --rx-border, --rx-border-strong, --rx-accent).
 */
function rv5BuildExtraShadowCss() {
  return `
/* === RUDEX 5.0 EDITORIAL SHADOW UI === */
.rx-zen-hidden { display: none !important; }

/* Standalone Limits Widget (strictly below .modal-backdrop 2147483200 so it dims cleanly behind Studio modal) */
.rx-limits-mount {
  position: fixed;
  z-index: 41;
  pointer-events: auto;
  -webkit-app-region: no-drag;
  app-region: no-drag;
  user-select: none;
  max-width: calc(100vw - 24px);
  transition: opacity 0.14s ease;
}
.rx-limits-mount.is-overlay-hidden {
  opacity: 0 !important;
  pointer-events: none !important;
}
.rx-limits-mount.is-dragging,
.rx-limits-mount.is-dragging *,
.rx-inspector-card.is-dragging,
.rx-inspector-card.is-dragging * {
  transition: none !important;
  animation: none !important;
  user-select: none !important;
}
.rx-limits-mount.is-dragging,
.rx-inspector-card.is-dragging {
  will-change: transform, left, top;
}
.rx-limits-mount.pos-top-right { top: 76px; right: 18px; }
.rx-limits-mount.pos-top-center { top: 76px; left: 50%; }
.rx-limits-mount.pos-top-left { top: 76px; left: 268px; }
.rx-limits-mount.pos-bottom-right { bottom: 14px; right: 18px; }
.rx-limits-mount.pos-bottom-left { bottom: 14px; left: 268px; }
.rx-limits-mount.is-dragging { z-index: 81; }
.rx-limits-mount.pos-inline-header { top: 9px; right: 204px; max-width: calc(100vw - 380px); z-index: 81; }
.rx-limits-box {
  position: relative;
  box-sizing: border-box;
  max-width: 100%;
  overflow: hidden;
  background-color: color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) 94%, transparent);
  background-image: var(--rx-widget-bg-grad, linear-gradient(180deg, rgba(255, 255, 255, 0.042) 0%, rgba(255, 255, 255, 0.008) 42%, rgba(0, 0, 0, 0.08) 100%));
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  border: 1px solid var(--rx-theme-border-strong, var(--rx-border-strong));
  box-shadow: inset 0 1px 0 var(--rx-card-sheen, rgba(255, 255, 255, 0.085)), var(--rx-widget-shadow);
  font-family: var(--rx-font-ui);
  transition: border-color 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;
}
.rx-limits-mount.is-resize-holding .rx-limits-box {
  border-color: color-mix(in srgb, var(--rx-accent) 65%, var(--rx-theme-border-strong, var(--rx-border-strong))) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--rx-accent) 24%, transparent) !important;
}
.rx-limits-mount.is-resizing .rx-limits-box {
  transition: none !important;
  border-color: var(--rx-accent) !important;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--rx-accent) 34%, transparent) !important;
}
.rx-lim-resize-hud {
  display: none;
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--rx-accent);
  color: var(--rx-accent-fg, #fff);
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
  z-index: 6;
}
.rx-limits-mount.is-resizing .rx-lim-resize-hud { display: inline-flex; align-items: center; }
.rx-limits-box.is-style-minimal:not(.has-custom-bg) { background: transparent !important; }
.rx-limits-box.is-style-minimal:not(.has-custom-border) { border-color: color-mix(in srgb, var(--rx-theme-border-strong, var(--rx-border-strong)) 55%, transparent) !important; }
.rx-limits-box.is-style-minimal {
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
.rx-limits-box.is-style-glass:not(.has-custom-bg) { background: color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) 72%, transparent) !important; }
.rx-limits-box.is-style-glass:not(.has-custom-border) { border-color: color-mix(in srgb, var(--rx-theme-fg-strong, var(--rx-fg-strong)) 16%, transparent) !important; }
.rx-limits-box.is-style-glass {
  backdrop-filter: blur(20px) saturate(170%) !important;
  -webkit-backdrop-filter: blur(20px) saturate(170%) !important;
}
.rx-limits-box.is-style-solid:not(.has-custom-bg) { background: var(--rx-theme-surface, var(--rx-surface)) !important; }
.rx-limits-box.is-style-solid {
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
.rx-limits-box.is-style-island:not(.has-custom-bg) { background: #09090c !important; }
.rx-limits-box.is-style-island:not(.has-custom-fg) { color: #f4f4f6 !important; }
.rx-limits-box.is-style-island:not(.has-custom-border) { border-color: rgba(255, 255, 255, 0.14) !important; }
.rx-limits-box.is-style-island {
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48) !important;
}
.rx-limits-box.is-style-neon:not(.has-custom-bg) { background: rgba(8, 10, 20, 0.90) !important; }
.rx-limits-box.is-style-neon:not(.has-custom-fg) { color: #eef2ff !important; }
.rx-limits-box.is-style-neon:not(.has-custom-border) { border-color: color-mix(in srgb, var(--rx-accent) 68%, transparent) !important; }
.rx-limits-box.is-style-neon {
  box-shadow: 0 0 18px color-mix(in srgb, var(--rx-accent) 26%, transparent), 0 8px 22px rgba(0, 0, 0, 0.45) !important;
}
.rx-lim-bar-line.has-inline-reset {
  grid-template-columns: minmax(30px, auto) minmax(48px, 1fr) auto minmax(38px, auto);
}
.rx-lim-reset-inline {
  font-size: 0.78em;
  opacity: 0.62;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.rx-lim-reset-below {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.78em;
  opacity: 0.62;
  margin-top: 1px;
}
@keyframes rx-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
.rx-lim-btn.is-spinning svg { animation: rx-spin 0.65s linear infinite; }
.rx-lim-resize-grip {
  position: absolute;
  right: 2px;
  bottom: 2px;
  width: 10px;
  height: 10px;
  cursor: nwse-resize;
  opacity: 0.22;
  border-radius: 3px;
  background: linear-gradient(135deg, transparent 48%, currentColor 48%, currentColor 58%, transparent 58%, transparent 74%, currentColor 74%, currentColor 84%, transparent 84%);
  transition: opacity 0.14s ease, color 0.14s ease;
  z-index: 3;
}
.rx-limits-box:hover .rx-lim-resize-grip { opacity: 0.62; }
.rx-lim-resize-grip:hover, .rx-limits-mount.is-resizing .rx-lim-resize-grip { opacity: 1; color: var(--rx-accent); }
.rx-limits-box.is-docked-ui {
  box-shadow: 0 2px 10px -2px rgba(0, 0, 0, 0.12);
}
.rx-limits-box.is-pill.is-docked-ui:has(.rx-lim-resize-grip) {
  padding-right: 15px;
}
.rx-limits-box.is-bars.is-docked-ui:has(.rx-lim-resize-grip),
.rx-limits-box.is-card.is-docked-ui:has(.rx-lim-resize-grip) {
  padding-bottom: 13px;
}
.rx-limits-box.is-floating-ui {
  box-shadow: var(--rx-widget-shadow);
}
.rx-limits-box.is-pill, .rx-limits-box.is-inline-header {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  width: fit-content;
  max-width: 100%;
  padding: 5px 10px;
  white-space: normal;
}
.rx-limits-box.is-inline-header {
  flex-wrap: nowrap;
  white-space: nowrap;
  min-height: 26px;
  height: auto;
  padding: 0 6px 0 9px;
  border-radius: 7px;
  box-shadow: none;
  background: color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) 86%, transparent);
  border-color: color-mix(in srgb, var(--rx-theme-border-strong, var(--rx-border-strong)) 78%, transparent);
}
.rx-limits-box.is-inline-header .rx-lim-btn {
  width: 20px;
  height: 20px;
  border-radius: 5px;
}
.rx-limits-box.is-bars, .rx-limits-box.is-card {
  min-width: min(216px, 100%);
  max-width: min(420px, calc(100vw - 32px));
  padding: 10px 12px;
  border-radius: min(var(--rx-widget-radius), 16px);
}
.rx-lim-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  cursor: grab;
}
.rx-limits-box.is-pinned .rx-lim-head, .rx-limits-box.is-pinned .rx-lim-drag, .rx-limits-box.is-docked-ui .rx-lim-head { cursor: default; }
.rx-limits-box.is-docked-ui .rx-lim-drag { display: none; }
.rx-lim-title { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; font-size: 0.96em; color: inherit; }
.rx-lim-acts { display: flex; align-items: center; gap: 2px; }
.rx-lim-drag { cursor: grab; opacity: 0.45; font-size: 11px; letter-spacing: -1px; }
.rx-lim-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--rx-theme-muted, var(--rx-muted));
  opacity: 0.85;
  cursor: pointer;
  padding: 0;
  border-radius: 6px;
  font-size: 11.5px;
  line-height: 1;
  flex-shrink: 0;
  transition: opacity 0.12s ease, background 0.12s ease, color 0.12s ease;
}
.rx-lim-btn svg { pointer-events: none; }
.rx-lim-btn:hover { opacity: 1; background: var(--rx-theme-hover, var(--rx-hover)); color: var(--rx-theme-fg-strong, var(--rx-fg-strong)); }
.studio-root[data-app-theme="light"] .rx-lim-btn { color: var(--rx-theme-muted, #60646c); }
.studio-root[data-app-theme="light"] .rx-lim-btn:hover { background: rgba(15, 23, 42, 0.08); color: var(--rx-theme-fg-strong, #141418); }
.studio-root[data-app-theme="dark"] .rx-lim-btn { color: var(--rx-theme-muted, #989dab); }
.studio-root[data-app-theme="dark"] .rx-lim-btn:hover { background: rgba(255, 255, 255, 0.09); color: var(--rx-theme-fg-strong, #f4f5f8); }
.rx-lim-btn.is-pinned { opacity: 1; color: var(--rx-accent); background: var(--rx-accent-soft); }
.rx-lim-btn.is-pinned:hover { color: var(--rx-accent); background: color-mix(in srgb, var(--rx-accent) 22%, transparent); }
.rx-lim-fam { display: inline-flex; align-items: center; gap: 5px; }
.rx-lim-kv { display: inline-flex; align-items: center; gap: 4px; }
.rx-lim-dot { width: 6px; height: 6px; border-radius: 999px; display: inline-block; flex-shrink: 0; }
.rx-lim-sep { opacity: 0.28; }
.rx-lim-body { display: flex; flex-direction: column; gap: 7px; }
.rx-lim-row { display: flex; flex-direction: column; gap: 3px; }
.rx-lim-row-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rx-lim-name { font-weight: 600; font-size: 0.92em; display: inline-flex; align-items: center; gap: 5px; }
.rx-lim-fam-ico { flex-shrink: 0; display: inline-block; vertical-align: middle; }
.rx-lim-fam:not(.is-active-fam) .rx-lim-fam-ico, .rx-lim-name:not(.is-active-fam) .rx-lim-fam-ico { opacity: 0.55; }
.rx-lim-reset { display: inline-flex; align-items: center; gap: 3px; font-size: 0.82em; opacity: 0.65; }
.rx-lim-bar-line { display: grid; grid-template-columns: minmax(32px, auto) minmax(64px, 1fr) minmax(44px, auto); align-items: center; gap: 6px; }
.rx-lim-lbl { font-size: 0.84em; opacity: 0.68; }
.rx-lim-track { height: 5px; border-radius: 999px; background: var(--rx-theme-border-strong, var(--rx-border-strong)); overflow: hidden; }
.studio-root[data-app-theme="light"] .rx-lim-track { background: var(--rx-theme-border-strong, rgba(15, 23, 42, 0.14)); }
.studio-root[data-app-theme="dark"] .rx-lim-track { background: var(--rx-theme-border-strong, rgba(255, 255, 255, 0.14)); }
.studio-root .rx-limits-box.is-style-island .rx-lim-btn:not(.is-pinned),
.studio-root .rx-limits-box.is-style-neon .rx-lim-btn:not(.is-pinned) {
  color: rgba(244, 244, 246, 0.72);
}
.studio-root .rx-limits-box.is-style-island .rx-lim-btn:not(.is-pinned):hover,
.studio-root .rx-limits-box.is-style-neon .rx-lim-btn:not(.is-pinned):hover {
  color: #ffffff;
  background: rgba(255, 255, 255, 0.12);
}
.studio-root .rx-limits-box.is-style-island .rx-lim-track,
.studio-root .rx-limits-box.is-style-neon .rx-lim-track {
  background: rgba(255, 255, 255, 0.16);
}
.rx-lim-fill { height: 100%; border-radius: 999px; transition: width 0.22s ease; }
.rx-lim-pct { font-variant-numeric: tabular-nums; text-align: right; font-weight: 600; font-size: 0.86em; }
.rx-lim-tip { font-size: 0.82em; opacity: 0.65; line-height: 1.35; margin-top: 2px; }

/* Slim Chat Quick Bar & Inline Live-Edit Capsule (anchored cleanly above composer, below modal backdrop) */
.rx-chat-dock {
  position: fixed;
  z-index: 42;
  display: flex;
  flex-direction: column;
  gap: 5px;
  pointer-events: none;
}
.rx-chat-dock:has(.rx-agent-popover),
.rx-chat-dock:has(.rx-ctx-popover),
.rx-chat-dock:has(.rx-ssh-popover) {
  z-index: 2147483140;
}
.rx-chat-dock.is-pop-settled .rx-agent-popover,
.rx-chat-dock.is-pop-settled .rx-ctx-popover,
.rx-chat-dock.is-pop-settled .rx-ssh-popover {
  animation: none !important;
}
.rx-chat-dock-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  pointer-events: none;
}
.rx-chat-dock-row.is-align-right {
  justify-content: flex-end;
}
.rx-dock-right {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  min-width: 0;
  flex-shrink: 0;
  pointer-events: none;
}
.rx-agent-chip, .rx-dock-tool-btn, .rx-live-send-pill, .rx-ctx-pill, .rx-ssh-pill {
  pointer-events: auto;
  -webkit-app-region: no-drag;
  app-region: no-drag;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 10px;
  border-radius: var(--rx-comp-radius, 9px);
  font-size: 12px;
  font-weight: 500;
  font-family: var(--rx-comp-font, var(--rx-font-ui));
  border: 1px solid var(--rx-comp-border, rgba(255, 255, 255, 0.085));
  background-color: var(--rx-comp-bg, #131317);
  background-image: var(--rx-comp-bg-image, linear-gradient(180deg, rgba(255, 255, 255, 0.042) 0%, rgba(255, 255, 255, 0.008) 42%, rgba(0, 0, 0, 0.08) 100%));
  color: var(--rx-comp-fg, #bcbdc6);
  backdrop-filter: blur(var(--rx-comp-blur, 20px)) saturate(160%);
  -webkit-backdrop-filter: blur(var(--rx-comp-blur, 20px)) saturate(160%);
  box-shadow: var(--rx-comp-shadow, inset 0 1px 0 rgba(255, 255, 255, 0.085), 0 8px 24px -8px rgba(0, 0, 0, 0.52));
  cursor: pointer;
  opacity: 0.98;
  transition: opacity 0.14s ease, color 0.14s ease, border-color 0.14s ease, background-color 0.14s ease, box-shadow 0.14s ease, border-radius 0.14s ease, transform 0.12s ease;
}
.rx-agent-chip.is-compact-icon {
  width: 28px;
  padding: 0;
  justify-content: center;
  border-radius: 9999px;
}
.rx-agent-popover, .rx-ctx-popover, .rx-ssh-popover, .rx-live-queue-strip, .rx-ac-pill, .rx-usage-pop, .rx-inspector-card {
  -webkit-app-region: no-drag;
  app-region: no-drag;
}
.studio-root[data-comp-style="opencode"] .rx-agent-chip {
  border-left: 2px solid var(--rx-app-accent, var(--rx-accent));
  letter-spacing: 0.01em;
}
.studio-root[data-app-theme="light"] .rx-agent-chip,
.studio-root[data-app-theme="light"] .rx-dock-tool-btn,
.studio-root[data-app-theme="light"] .rx-ctx-pill,
.studio-root[data-app-theme="light"] .rx-ssh-pill {
  border-color: var(--rx-comp-border, rgba(10, 10, 12, 0.08));
  background-color: var(--rx-comp-bg, #ffffff);
  background-image: var(--rx-comp-bg-image, linear-gradient(180deg, #ffffff 0%, #fafafa 100%));
  color: var(--rx-comp-fg, #3f3f46);
  box-shadow: var(--rx-comp-shadow, inset 0 1px 0 #ffffff, 0 8px 20px -8px rgba(16, 32, 80, 0.14), 0 1px 4px rgba(16, 32, 80, 0.05));
}
.rx-agent-chip:hover, .rx-dock-tool-btn:hover, .rx-ctx-pill:hover, .rx-ssh-pill:hover {
  opacity: 1;
  color: var(--rx-comp-fg, var(--rx-theme-fg-strong, var(--rx-fg-strong)));
  border-color: rgba(255, 255, 255, 0.15);
}
.studio-root[data-app-theme="light"] .rx-agent-chip:hover,
.studio-root[data-app-theme="light"] .rx-dock-tool-btn:hover,
.studio-root[data-app-theme="light"] .rx-ctx-pill:hover,
.studio-root[data-app-theme="light"] .rx-ssh-pill:hover {
  border-color: rgba(10, 10, 12, 0.16);
}
.rx-agent-chip.is-active {
  color: var(--rx-comp-fg, var(--rx-theme-fg-strong, var(--rx-fg-strong)));
  border-color: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 42%, transparent);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.085), 0 6px 18px -6px rgba(0, 0, 0, 0.45);
}
.studio-root[data-app-theme="light"] .rx-agent-chip.is-active {
  border-color: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 36%, transparent);
  box-shadow: inset 0 1px 0 #ffffff, 0 6px 16px -6px rgba(16, 32, 80, 0.14);
}
.rx-agent-icon {
  width: 13.5px;
  height: 13.5px;
  flex-shrink: 0;
  opacity: 0.85;
  transition: color 0.14s ease, opacity 0.14s ease;
}
.rx-agent-chip:hover .rx-agent-icon,
.rx-agent-chip.is-active .rx-agent-icon {
  opacity: 1;
}
.rx-agent-chip.is-active .rx-agent-icon {
  color: var(--rx-app-accent, var(--rx-accent));
}
.rx-agent-chev {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  opacity: 0.6;
}
.rx-agent-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--rx-comp-fg, var(--rx-theme-fg-strong, var(--rx-fg-strong))) 38%, transparent);
  flex-shrink: 0;
}
.rx-agent-chip.is-active .rx-agent-dot {
  background: var(--rx-app-accent, var(--rx-accent));
  box-shadow: 0 0 6px color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 70%, transparent);
}
.rx-ctx-pill {
  font-variant-numeric: tabular-nums;
  gap: 6px;
  padding: 0 9px;
}
.rx-ctx-pill.is-warn {
  border-color: color-mix(in srgb, var(--rx-warning, #f59e0b) 55%, var(--rx-theme-border-strong, var(--rx-border-strong)));
}
.rx-ctx-pill.is-crit {
  border-color: color-mix(in srgb, var(--rx-danger, #ef4444) 65%, var(--rx-theme-border-strong, var(--rx-border-strong)));
  background: color-mix(in srgb, var(--rx-danger, #ef4444) 14%, var(--rx-theme-surface, var(--rx-surface)));
}
.studio-root[data-app-theme="light"] .rx-ctx-pill.is-warn {
  border-color: color-mix(in srgb, var(--rx-warning, #d97706) 58%, rgba(10, 10, 12, 0.12));
  background-color: color-mix(in srgb, var(--rx-warning, #f59e0b) 10%, #ffffff);
  background-image: none;
}
.studio-root[data-app-theme="light"] .rx-ctx-pill.is-crit {
  border-color: color-mix(in srgb, var(--rx-danger, #dc2626) 65%, rgba(10, 10, 12, 0.12));
  background-color: color-mix(in srgb, var(--rx-danger, #ef4444) 12%, #ffffff);
  background-image: none;
}
.rx-ctx-bar {
  width: 34px;
  height: 5px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--rx-theme-fg-strong, var(--rx-fg-strong)) 14%, transparent);
  overflow: hidden;
  flex-shrink: 0;
}
.rx-ctx-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: var(--rx-success, #22c55e);
  transition: width 0.22s ease, background-color 0.22s ease;
}
.rx-ctx-pill.is-warn .rx-ctx-fill { background: var(--rx-warning, #f59e0b); }
.rx-ctx-pill.is-crit .rx-ctx-fill { background: var(--rx-danger, #ef4444); }
.rx-ctx-model {
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--rx-theme-muted, var(--rx-muted));
  font-weight: 500;
}
.rx-ctx-nums {
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  font-weight: 600;
}
.rx-ctx-pct {
  font-weight: 700;
  color: var(--rx-success, #22c55e);
}
.rx-ctx-pill.is-warn .rx-ctx-pct { color: var(--rx-warning, #f59e0b); }
.rx-ctx-pill.is-crit .rx-ctx-pct { color: var(--rx-danger, #ef4444); }
.studio-root[data-app-theme="light"] .rx-ctx-pct { color: #15803d; }
.studio-root[data-app-theme="light"] .rx-ctx-pill.is-warn .rx-ctx-pct { color: #b45309; }
.studio-root[data-app-theme="light"] .rx-ctx-pill.is-crit .rx-ctx-pct { color: #b91c1c; }
.rx-ctx-popover {
  pointer-events: auto;
  align-self: flex-end;
  width: 292px;
  max-width: min(100%, 92vw);
  max-height: var(--rx-pop-max-h, min(62vh, 380px));
  overflow-y: auto;
  padding: 13px 15px;
  border-radius: 16px;
  background: rgba(20, 20, 24, 0.94);
  backdrop-filter: blur(16px) saturate(155%);
  -webkit-backdrop-filter: blur(16px) saturate(155%);
  border: 1px solid rgba(255, 255, 255, 0.095);
  box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.70), 0 4px 14px -4px rgba(0, 0, 0, 0.40), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  color: var(--rx-theme-fg, var(--rx-fg));
  display: flex;
  flex-direction: column;
  gap: 9px;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  animation: rxPopIn 0.14s cubic-bezier(0.16, 1, 0.3, 1);
}
.studio-root[data-app-theme="light"] .rx-ctx-popover,
.studio-root[data-app-theme="light"] .rx-agent-popover {
  --rx-bg: var(--rx-theme-bg, #f4f5f7);
  --rx-surface: var(--rx-theme-surface, #ffffff);
  --rx-surface-2: var(--rx-theme-surface-2, #eceef2);
  --rx-fg: var(--rx-theme-fg, #262730);
  --rx-fg-strong: var(--rx-theme-fg-strong, #141418);
  --rx-muted: var(--rx-theme-muted, #60646c);
  --rx-border: var(--rx-theme-border, rgba(15, 23, 42, 0.075));
  --rx-border-strong: var(--rx-theme-border-strong, rgba(15, 23, 42, 0.13));
  --rx-hover: rgba(15, 23, 42, 0.05);
  background: color-mix(in srgb, var(--rx-theme-surface, #ffffff) 96%, transparent);
  color: var(--rx-fg);
  border-color: var(--rx-border-strong);
  box-shadow: 0 18px 46px -10px rgba(15, 23, 42, 0.18), 0 2px 8px -2px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.9);
}
.studio-root[data-app-theme="light"] .rx-agent-popover .rx-pop-row,
.studio-root[data-app-theme="light"] .rx-ctx-popover .rx-ctx-pop-row b {
  color: var(--rx-fg-strong);
}
.studio-root[data-app-theme="light"] .rx-agent-popover .rx-pop-toggles {
  background: transparent !important;
  border: none !important;
  margin: 0 !important;
  box-shadow: none !important;
}
.studio-root[data-app-theme="dark"] .rx-ctx-popover,
.studio-root[data-app-theme="dark"] .rx-agent-popover {
  --rx-bg: var(--rx-theme-bg, #141418);
  --rx-surface: var(--rx-theme-surface, #141418);
  --rx-surface-2: var(--rx-theme-surface-2, #1c1c22);
  --rx-fg: var(--rx-theme-fg, #c4c5ce);
  --rx-fg-strong: var(--rx-theme-fg-strong, #f4f5f8);
  --rx-muted: var(--rx-theme-muted, #8a8b94);
  --rx-border: var(--rx-theme-border, rgba(255, 255, 255, 0.065));
  --rx-border-strong: var(--rx-theme-border-strong, rgba(255, 255, 255, 0.09));
  --rx-hover: rgba(255, 255, 255, 0.05);
  background: color-mix(in srgb, var(--rx-theme-surface, #141418) 94%, rgba(20, 20, 24, 0.94));
  color: var(--rx-fg);
  border: 1px solid rgba(255, 255, 255, 0.09);
  box-shadow: 0 22px 54px -12px rgba(0, 0, 0, 0.72), 0 4px 14px -4px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.065);
}
.studio-root[data-app-theme="dark"] .rx-agent-popover .rx-pop-row,
.studio-root[data-app-theme="dark"] .rx-ctx-popover .rx-ctx-pop-row b {
  color: var(--rx-fg-strong);
}
.studio-root[data-app-theme="dark"] .rx-agent-popover .rx-pop-toggles {
  background: transparent !important;
  border: none !important;
  margin: 0 !important;
  box-shadow: none !important;
}
.rx-ctx-pop-track {
  height: 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--rx-theme-fg-strong, var(--rx-fg-strong)) 12%, transparent);
  overflow: hidden;
}
.rx-ctx-pop-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--rx-success, #22c55e);
  transition: width 0.22s ease;
}
.rx-ctx-pop-fill.is-warn { background: var(--rx-warning, #f59e0b); }
.rx-ctx-pop-fill.is-crit { background: var(--rx-danger, #ef4444); }
.rx-ctx-pop-grid {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 8px;
  border-radius: var(--rx-r-sm, 6px);
  background: color-mix(in srgb, var(--rx-theme-fg-strong, var(--rx-fg-strong)) 4%, transparent);
  border: 1px solid var(--rx-theme-border, var(--rx-border));
}
.rx-ctx-pop-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
}
.rx-ctx-pop-row span { color: var(--rx-theme-muted, var(--rx-muted)); }
.rx-ctx-pop-row b { color: var(--rx-theme-fg-strong, var(--rx-fg-strong)); font-weight: 600; max-width: 175px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rx-ac-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 8px 0 9px;
  border-radius: var(--rx-r-sm, 8px);
  font-size: 11px;
  font-weight: 550;
  font-family: var(--rx-font-ui);
  border: 1px solid color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 52%, var(--rx-theme-border-strong, var(--rx-border-strong)));
  background: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 15%, var(--rx-theme-surface-2, var(--rx-theme-surface, var(--rx-surface))));
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35), 0 3px 10px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}
.studio-root[data-app-theme="dark"] .rx-ac-pill {
  background: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 16%, var(--rx-theme-surface-2, #1c1c22));
  color: var(--rx-theme-fg-strong, #f4f5f8);
  border-color: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 48%, rgba(255, 255, 255, 0.14));
}
.studio-root[data-app-theme="light"] .rx-ac-pill {
  background: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 12%, var(--rx-theme-surface, #ffffff));
  color: var(--rx-theme-fg-strong, #141418);
  border-color: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 40%, rgba(15, 23, 42, 0.14));
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.85);
}
.rx-ac-cancel {
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.72;
  cursor: pointer;
  padding: 0 2px;
  font-size: 11px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
}
.rx-ac-cancel:hover { opacity: 1; color: var(--rx-danger, #ef4444); }
.rx-ac-chat-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 175px;
  overflow-y: auto;
  padding-right: 2px;
}
.rx-ac-chat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 9px;
  border-radius: var(--rx-r-sm, 6px);
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
  font-size: 11.5px;
}
.rx-ac-chat-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--rx-fg-strong);
  font-weight: 500;
}
.rx-live-send-pill {
  opacity: 1;
  background: var(--rx-app-accent, var(--rx-accent));
  color: var(--rx-app-accent-fg, var(--rx-accent-fg));
  border-color: var(--rx-app-accent, var(--rx-accent));
  font-weight: 600;
}
.rx-live-send-pill:hover {
  background: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 88%, #ffffff);
  color: var(--rx-app-accent-fg, var(--rx-accent-fg));
}
.rx-live-queue-strip {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 10px;
  border-radius: var(--rx-r-md, 10px);
  background: color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) 96%, transparent);
  border: 1px solid var(--rx-theme-border-strong, var(--rx-border-strong));
  box-shadow: var(--rx-widget-shadow), inset 0 1px 0 var(--rx-card-sheen);
  font-size: 11.5px;
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}
.studio-root[data-app-theme="dark"] .rx-live-queue-strip {
  background: color-mix(in srgb, var(--rx-theme-surface, #141418) 95%, transparent);
  border-color: var(--rx-theme-border-strong, rgba(255, 255, 255, 0.11));
  color: var(--rx-theme-fg-strong, #f4f5f8);
}
.studio-root[data-app-theme="light"] .rx-live-queue-strip {
  background: color-mix(in srgb, var(--rx-theme-surface, #ffffff) 96%, transparent);
  border-color: var(--rx-theme-border-strong, rgba(15, 23, 42, 0.13));
  color: var(--rx-theme-fg-strong, #141418);
}
.rx-lq-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rx-lq-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  color: var(--rx-theme-fg, var(--rx-fg));
}
.rx-lq-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 1.5px 6px;
  border-radius: var(--rx-r-xs, 4px);
  background: var(--rx-app-accent-soft, var(--rx-accent-soft));
  color: var(--rx-app-accent, var(--rx-accent));
  flex-shrink: 0;
}
.rx-lq-badge.is-done {
  background: var(--rx-success-soft);
  color: var(--rx-success);
}
.rx-agent-popover {
  pointer-events: auto;
  width: 292px;
  max-width: min(100%, 92vw);
  max-height: var(--rx-pop-max-h, min(78vh, 560px));
  overflow-y: auto;
  padding: 12px 10px 8px;
  border-radius: 16px;
  background: rgba(20, 20, 24, 0.94);
  backdrop-filter: blur(16px) saturate(155%);
  -webkit-backdrop-filter: blur(16px) saturate(155%);
  border: 1px solid rgba(255, 255, 255, 0.095);
  box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.70), 0 4px 14px -4px rgba(0, 0, 0, 0.40), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  color: var(--rx-theme-fg, var(--rx-fg));
  display: flex;
  flex-direction: column;
  gap: 3px;
  animation: rxPopIn 0.14s cubic-bezier(0.16, 1, 0.3, 1);
}
.rx-agent-popover > * {
  flex-shrink: 0;
}
.rx-agent-popover.is-align-right {
  align-self: flex-end;
}
.rx-ssh-pill {
  gap: 6px;
  padding: 0 9px;
  flex-shrink: 0;
}
.rx-ssh-pill.is-active, .rx-ssh-pill.is-open {
  color: var(--rx-comp-fg, var(--rx-theme-fg-strong, var(--rx-fg-strong)));
  border-color: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent)) 42%, transparent);
}
.rx-ssh-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--rx-success, #3fb950);
  flex-shrink: 0;
}
.rx-ssh-pill-lbl {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 170px;
}
.rx-ssh-pill-tag {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  padding: 1px 5px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.08);
  color: var(--rx-theme-muted, #a1a1aa);
  flex-shrink: 0;
}
.rx-ssh-pill-tag.is-ro {
  color: var(--rx-warning, #f59e0b);
  background: rgba(245, 158, 11, 0.14);
}
.studio-root[data-app-theme="light"] .rx-ssh-pill-tag {
  background: rgba(15, 23, 42, 0.07);
  color: #52525b;
}
.rx-ssh-popover {
  pointer-events: auto;
  align-self: flex-start;
  width: 312px;
  max-width: min(100%, 92vw);
  max-height: var(--rx-pop-max-h, min(72vh, 460px));
  display: flex;
  flex-direction: column;
  padding: 6px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--rx-theme-surface, #141418) 94%, rgba(20, 20, 24, 0.94));
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  border: 1px solid var(--rx-theme-border-strong, rgba(255, 255, 255, 0.10));
  box-shadow: 0 22px 54px -12px rgba(0, 0, 0, 0.78), 0 4px 14px -4px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  color: var(--rx-theme-fg, #e4e4e7);
  animation: rxPopIn 0.14s cubic-bezier(0.16, 1, 0.3, 1);
}
.studio-root[data-app-theme="light"] .rx-ssh-popover {
  --rx-bg: var(--rx-theme-bg, #f4f5f7);
  --rx-surface: var(--rx-theme-surface, #ffffff);
  --rx-surface-2: var(--rx-theme-surface-2, #eceef2);
  --rx-fg: var(--rx-theme-fg, #262730);
  --rx-fg-strong: var(--rx-theme-fg-strong, #141418);
  --rx-muted: var(--rx-theme-muted, #60646c);
  --rx-border: var(--rx-theme-border, rgba(15, 23, 42, 0.075));
  --rx-border-strong: var(--rx-theme-border-strong, rgba(15, 23, 42, 0.13));
  --rx-hover: rgba(15, 23, 42, 0.05);
  background: color-mix(in srgb, var(--rx-theme-surface, #ffffff) 96%, transparent);
  border-color: var(--rx-theme-border-strong, rgba(15, 23, 42, 0.11));
  box-shadow: 0 20px 44px -12px rgba(15, 23, 42, 0.22), 0 4px 12px -4px rgba(15, 23, 42, 0.08);
  color: var(--rx-theme-fg-strong, #18181b);
}
.studio-root[data-app-theme="dark"] .rx-ssh-popover {
  --rx-bg: var(--rx-theme-bg, #141418);
  --rx-surface: var(--rx-theme-surface, #141418);
  --rx-surface-2: var(--rx-theme-surface-2, #1c1c22);
  --rx-fg: var(--rx-theme-fg, #c4c5ce);
  --rx-fg-strong: var(--rx-theme-fg-strong, #f4f5f8);
  --rx-muted: var(--rx-theme-muted, #8a8b94);
  --rx-border: var(--rx-theme-border, rgba(255, 255, 255, 0.065));
  --rx-border-strong: var(--rx-theme-border-strong, rgba(255, 255, 255, 0.09));
  --rx-hover: rgba(255, 255, 255, 0.05);
  background: color-mix(in srgb, var(--rx-theme-surface, #141418) 94%, rgba(20, 20, 24, 0.94));
  border-color: var(--rx-theme-border-strong, rgba(255, 255, 255, 0.10));
  color: var(--rx-theme-fg, #e4e4e7);
}
.rx-ssh-pop-search-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 9px 7px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  color: var(--rx-theme-muted, #8e8e98);
  flex-shrink: 0;
}
.studio-root[data-app-theme="light"] .rx-ssh-pop-search-wrap {
  border-bottom-color: rgba(15, 23, 42, 0.08);
  color: #71717a;
}
.rx-ssh-pop-search {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: inherit;
  font-size: 12.5px;
  font-family: inherit;
}
.rx-ssh-pop-search:focus {
  color: var(--rx-theme-fg-strong, #ffffff);
}
.studio-root[data-app-theme="light"] .rx-ssh-pop-search:focus {
  color: #09090b;
}
.rx-ssh-pop-body {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0;
  min-height: 0;
}
.rx-ssh-pop-sec {
  font-size: 11px;
  font-weight: 560;
  color: var(--rx-theme-muted, #8e8e98);
  padding: 4px 9px 2px;
}
.rx-ssh-pop-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: inherit;
  font-size: 12.5px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.1s ease;
}
.rx-ssh-pop-item:hover, .rx-ssh-pop-row:hover {
  background: rgba(255, 255, 255, 0.075);
}
.studio-root[data-app-theme="light"] .rx-ssh-pop-item:hover,
.studio-root[data-app-theme="light"] .rx-ssh-pop-row:hover {
  background: rgba(15, 23, 42, 0.06);
}
.rx-ssh-pop-item.is-selected, .rx-ssh-pop-row.is-selected {
  background: color-mix(in srgb, var(--rx-accent) 14%, transparent);
}
.rx-ssh-pop-item-main {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}
.rx-ssh-pop-item-txt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 480;
}
.rx-ssh-pop-row {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 4px 2px 2px;
  border-radius: 9px;
  transition: background-color 0.1s ease;
}
.rx-ssh-pop-row.is-detached {
  opacity: 0.56;
}
.rx-ssh-pop-row-btn {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 7px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}
.rx-ssh-pop-row-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.rx-ssh-pop-sub {
  font-size: 10.5px;
  font-family: monospace;
  color: var(--rx-theme-muted, #8e8e98);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rx-ssh-pop-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--rx-theme-muted, #9a9aa6);
  flex-shrink: 0;
}
.rx-ssh-pop-badge {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.03em;
  min-width: 26px;
  text-align: center;
  padding: 2px 4px;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.09);
  flex-shrink: 0;
}
.studio-root[data-app-theme="light"] .rx-ssh-pop-badge {
  background: rgba(15, 23, 42, 0.08);
}
.rx-ssh-pop-chk {
  color: var(--rx-accent);
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}
.rx-ssh-pop-act {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--rx-theme-muted, #9a9aa6);
  cursor: pointer;
  flex-shrink: 0;
  font-size: 11px;
}
.rx-ssh-pop-act.is-on {
  color: var(--rx-success, #3fb950);
}
.rx-ssh-pop-act:hover {
  background: rgba(255, 255, 255, 0.11);
  color: var(--rx-theme-fg-strong, #fff);
}
.studio-root[data-app-theme="light"] .rx-ssh-pop-act:hover {
  background: rgba(15, 23, 42, 0.09);
  color: #09090b;
}
.rx-ssh-pop-add-mini {
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(255, 255, 255, 0.06);
  color: inherit;
  border-radius: 6px;
  padding: 2px 7px;
  font-size: 10.5px;
  font-weight: 550;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  flex-shrink: 0;
  white-space: nowrap;
}
.rx-ssh-pop-add-mini:hover {
  border-color: var(--rx-accent);
  color: var(--rx-accent);
}
.studio-root[data-app-theme="light"] .rx-ssh-pop-add-mini {
  border-color: rgba(15, 23, 42, 0.14);
  background: rgba(15, 23, 42, 0.04);
}
.rx-ssh-pop-empty {
  padding: 10px 10px;
  font-size: 12px;
  color: var(--rx-theme-muted, #8e8e98);
}
.rx-ssh-pop-foot {
  display: flex;
  align-items: center;
  gap: 2px;
  padding-top: 2px;
  flex-shrink: 0;
}
.rx-pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 8px 6px;
}
.rx-pop-title {
  font-size: 12px;
  font-weight: 560;
  color: var(--rx-theme-muted, var(--rx-muted));
  letter-spacing: -0.005em;
}
.rx-pop-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.rx-pop-head-btn {
  border: none;
  background: transparent;
  color: var(--rx-theme-muted, var(--rx-muted));
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  padding: 2.5px 8px;
  border-radius: 999px;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.rx-pop-head-btn:hover {
  background: var(--rx-hover);
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
}
.rx-pop-divider {
  height: 1px;
  margin: 5px 8px;
  background: rgba(255, 255, 255, 0.065);
  flex-shrink: 0;
}
.studio-root[data-app-theme="light"] .rx-pop-divider {
  background: rgba(15, 23, 42, 0.075);
}
.rx-pop-toggles {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  gap: 1px;
  border: none !important;
  border-radius: 0;
  margin: 0 !important;
  padding: 0;
  background: transparent !important;
  box-shadow: none !important;
  overflow: visible;
}
.rx-pop-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  gap: 8px;
  padding: 6.5px 8px;
  border-radius: 8px;
  background: transparent;
  font-size: 12.5px;
  font-weight: 460;
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  transition: background-color 0.12s ease;
}
.rx-pop-row:hover {
  background: rgba(255, 255, 255, 0.05);
}
.studio-root[data-app-theme="light"] .rx-pop-row:hover {
  background: rgba(15, 23, 42, 0.048);
}
.rx-pop-row.is-persona-active {
  background: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent, #2f71e3)) 11%, transparent);
}
.rx-pop-row-lbl {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rx-pop-row-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  color: var(--rx-theme-muted, var(--rx-muted));
  flex-shrink: 0;
  opacity: 0.85;
}
.rx-pop-row-ctrl {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.rx-pop-edit-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--rx-theme-muted, var(--rx-muted));
  font-size: 11px;
  padding: 0;
  cursor: pointer;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.rx-pop-edit-btn:hover {
  background: color-mix(in srgb, var(--rx-theme-fg-strong, #fff) 10%, transparent);
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
}
.rx-pop-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 3px 10px;
  height: 23px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: color-mix(in srgb, var(--rx-theme-fg-strong, #ffffff) 6%, transparent);
  color: var(--rx-theme-muted, var(--rx-muted));
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  line-height: 1;
  cursor: pointer;
  min-width: 68px;
  text-align: center;
  white-space: nowrap;
  transition: color 0.12s cubic-bezier(0.16, 1, 0.3, 1), background-color 0.12s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.12s cubic-bezier(0.16, 1, 0.3, 1);
}
.rx-pop-pill:hover {
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  background: color-mix(in srgb, var(--rx-theme-fg-strong, #ffffff) 11%, transparent);
}
.rx-pop-pill.is-on {
  background: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent, #2f71e3)) 16%, transparent);
  border-color: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent, #2f71e3)) 28%, transparent);
  color: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent, #2f71e3)) 76%, var(--rx-theme-fg-strong, #ffffff));
}
.rx-pop-pill.is-on:hover {
  background: color-mix(in srgb, var(--rx-app-accent, var(--rx-accent, #2f71e3)) 23%, transparent);
}
.studio-root[data-app-theme="light"] .rx-pop-pill.is-on {
  color: var(--rx-app-accent, var(--rx-accent, #2f71e3));
}
.rx-pop-pill.is-off {
  background: color-mix(in srgb, var(--rx-danger, #f87171) 12%, transparent);
  border-color: color-mix(in srgb, var(--rx-danger, #f87171) 24%, transparent);
  color: var(--rx-danger, #f87171);
}
.rx-pop-pill.is-muted-off {
  background: color-mix(in srgb, var(--rx-theme-fg-strong, #ffffff) 4.5%, transparent);
  color: var(--rx-theme-muted, var(--rx-muted));
}
.rx-pop-foot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 8px;
  font-size: 11.5px;
  color: var(--rx-theme-muted, var(--rx-muted));
}
.rx-pop-hide-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--rx-theme-muted, var(--rx-muted));
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  padding: 5px 10px;
  cursor: pointer;
  opacity: 0.78;
  transition: background-color 0.12s ease, color 0.12s ease, opacity 0.12s ease;
}
.rx-pop-hide-btn:hover {
  background: var(--rx-hover);
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  opacity: 1;
}
.rx-ctx-pop-track {
  display: flex;
  gap: 1.5px;
  height: 5px;
  width: 100%;
  border-radius: 999px;
  background: color-mix(in srgb, var(--rx-theme-fg-strong, #fff) 11%, transparent);
  overflow: hidden;
}
.rx-ctx-pop-legend {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 2px 0;
}
.rx-ctx-pop-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

/* Native-style Model Usage Popover (accessible even while agent is busy) */
.studio-root.is-auth-screen .widget-wrap,
.studio-root.is-auth-screen .rx-limits-mount,
.studio-root.is-auth-screen .rx-chat-dock,
.studio-root.is-auth-screen .rx-usage-pop-mount,
.studio-root.is-auth-screen .le-popover-mount,
.studio-root.is-auth-screen .update-toast-mount {
  display: none !important;
}
.rx-usage-pop-mount {
  position: fixed;
  z-index: 2147483150;
  pointer-events: none;
}
.rx-usage-pop {
  pointer-events: auto;
  width: 292px;
  max-width: calc(100vw - 24px);
  padding: 13px 15px;
  border-radius: 16px;
  background: rgba(20, 20, 24, 0.94);
  backdrop-filter: blur(16px) saturate(155%);
  -webkit-backdrop-filter: blur(16px) saturate(155%);
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  border: 1px solid rgba(255, 255, 255, 0.095);
  box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.70), 0 4px 14px -4px rgba(0, 0, 0, 0.40), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  font-family: var(--rx-font-ui);
  display: flex;
  flex-direction: column;
  gap: 10px;
  animation: rxPopIn 0.14s cubic-bezier(0.16, 1, 0.3, 1);
}
.studio-root[data-app-theme="dark"] .rx-usage-pop {
  --rx-bg: var(--rx-theme-bg, #141418);
  --rx-surface: var(--rx-theme-surface, #141418);
  --rx-surface-2: var(--rx-theme-surface-2, #1c1c22);
  --rx-fg: var(--rx-theme-fg, #c4c5ce);
  --rx-fg-strong: var(--rx-theme-fg-strong, #f4f5f8);
  --rx-muted: var(--rx-theme-muted, #8a8b94);
  --rx-border: var(--rx-theme-border, rgba(255, 255, 255, 0.07));
  --rx-border-strong: var(--rx-theme-border-strong, rgba(255, 255, 255, 0.11));
  --rx-hover: rgba(255, 255, 255, 0.055);
  background: color-mix(in srgb, var(--rx-theme-surface, #141418) 94%, rgba(20, 20, 24, 0.94));
  color: var(--rx-fg-strong);
  border-color: var(--rx-border-strong);
  box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.70), 0 4px 14px -4px rgba(0, 0, 0, 0.40), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
.studio-root[data-app-theme="light"] .rx-usage-pop {
  --rx-bg: var(--rx-theme-bg, #f4f5f7);
  --rx-surface: var(--rx-theme-surface, #ffffff);
  --rx-surface-2: var(--rx-theme-surface-2, #eceef2);
  --rx-fg: var(--rx-theme-fg, #262730);
  --rx-fg-strong: var(--rx-theme-fg-strong, #141418);
  --rx-muted: var(--rx-theme-muted, #60646c);
  --rx-border: var(--rx-theme-border, rgba(15, 23, 42, 0.075));
  --rx-border-strong: var(--rx-theme-border-strong, rgba(15, 23, 42, 0.13));
  --rx-hover: rgba(15, 23, 42, 0.05);
  background: color-mix(in srgb, var(--rx-theme-surface, #ffffff) 96%, transparent);
  color: var(--rx-fg);
  border-color: var(--rx-border-strong);
  box-shadow: 0 18px 46px -10px rgba(15, 23, 42, 0.18), 0 2px 8px -2px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.9);
}
.rx-usage-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 7px;
  border-bottom: 1px solid var(--rx-theme-border, var(--rx-border));
}
.rx-usage-title {
  font-size: 12px;
  font-weight: 560;
  color: var(--rx-theme-muted, var(--rx-muted));
}
.rx-usage-lock-note {
  font-size: 10.5px;
  line-height: 1.38;
  padding: 6px 10px;
  border-radius: 10px;
  background: var(--rx-theme-surface-2, var(--rx-surface-2));
  color: var(--rx-theme-muted, var(--rx-muted));
  border: 1px solid var(--rx-theme-border, var(--rx-border));
}
.rx-usage-sec {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rx-usage-sec + .rx-usage-sec {
  padding-top: 9px;
  border-top: 1px solid var(--rx-theme-border, var(--rx-border));
}
.rx-usage-sec-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
}
.rx-usage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.rx-usage-row-left {
  display: flex;
  flex-direction: column;
  gap: 1.5px;
  min-width: 0;
}
.rx-usage-lbl {
  font-size: 12px;
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
}
.rx-usage-reset {
  font-size: 11px;
  color: var(--rx-theme-muted, var(--rx-muted));
  white-space: nowrap;
}
.rx-usage-row-right {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex-shrink: 0;
  font-size: 12px;
  line-height: 1;
  font-weight: 520;
  color: var(--rx-theme-muted, var(--rx-muted));
  font-variant-numeric: tabular-nums;
}
.rx-usage-ring {
  display: block;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  transform: rotate(-90deg);
  transform-origin: 50% 50%;
}
.rx-usage-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--rx-theme-border, var(--rx-border));
}
.rx-usage-foot-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--rx-theme-border, var(--rx-border));
  background: color-mix(in srgb, var(--rx-theme-fg-strong, #fff) 5%, transparent);
  color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
  border-radius: 999px;
  padding: 4.5px 11px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
}
.rx-usage-foot-btn:hover {
  border-color: var(--rx-accent-border);
  color: var(--rx-accent);
}

/* Live Element Picker Overlay & Floating Inspector */
.rx-picker-banner {
  position: fixed;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483640;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 14px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--rx-surface) 92%, transparent);
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  color: var(--rx-fg-strong);
  border: 1px solid var(--rx-accent-border);
  box-shadow: var(--rx-shadow);
  font-size: 12px;
  pointer-events: auto;
}
.rx-picker-highlight {
  position: fixed;
  z-index: 2147483635;
  pointer-events: none;
  border: 2px solid var(--rx-accent);
  background: var(--rx-accent-soft);
  border-radius: var(--rx-r-sm, 5px);
  transition: top 0.06s ease-out, left 0.06s ease-out, width 0.06s ease-out, height 0.06s ease-out, opacity 0.08s ease-out;
  will-change: top, left, width, height;
}
.rx-picker-tag {
  position: absolute;
  top: -23px;
  left: 0;
  padding: 2px 7px;
  border-radius: var(--rx-r-xs, 4px);
  background: var(--rx-accent);
  color: var(--rx-accent-fg);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}
.rx-picker-highlight.is-tag-below .rx-picker-tag {
  top: calc(100% + 4px);
}
.rx-picker-marquee {
  position: fixed;
  z-index: 2147483638;
  pointer-events: none;
  border: 1.5px dashed var(--rx-accent);
  background: color-mix(in srgb, var(--rx-accent) 14%, transparent);
  border-radius: 4px;
}
.rx-picker-match-box {
  position: fixed;
  z-index: 2147483634;
  pointer-events: none;
  border: 1.5px dashed color-mix(in srgb, var(--rx-accent) 88%, #fff);
  background: color-mix(in srgb, var(--rx-accent) 9%, transparent);
  border-radius: 4px;
  transition: top 0.06s ease-out, left 0.06s ease-out, width 0.06s ease-out, height 0.06s ease-out;
}
.rx-picker-match-num {
  position: absolute;
  top: -1px;
  left: -1px;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 3px 0 4px 0;
  background: var(--rx-accent);
  color: var(--rx-accent-fg);
  font-size: 9.5px;
  font-weight: 700;
  line-height: 15px;
  text-align: center;
}
.rx-picker-mode-pills {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2.5px;
  border-radius: 999px;
  background: var(--rx-bg);
  border: 1px solid var(--rx-border);
}
.rx-picker-mode-btn {
  border: none;
  background: transparent;
  color: var(--rx-muted);
  font-family: inherit;
  font-size: 11px;
  font-weight: 550;
  padding: 3.5px 10px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.12s ease, color 0.12s ease;
}
.rx-picker-mode-btn:hover {
  color: var(--rx-fg-strong);
}
.rx-picker-mode-btn.is-active {
  background: var(--rx-accent);
  color: var(--rx-accent-fg);
}
.rx-insp-match-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 99px;
  font-size: 10px;
  font-weight: 600;
  background: var(--rx-accent-soft);
  color: var(--rx-accent);
  border: 1px solid var(--rx-accent-border);
  white-space: nowrap;
}
.rx-insp-match-badge.is-warn {
  background: rgba(245, 158, 11, 0.14);
  color: #f59e0b;
  border-color: rgba(245, 158, 11, 0.4);
}
.rx-insp-group-bar {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px 8px;
  border-radius: var(--rx-r-md, 9px);
  border: 1px solid var(--rx-accent-border);
  background: var(--rx-surface);
}
.rx-insp-group-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.rx-insp-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 165px;
  padding: 2px 6px;
  border-radius: 6px;
  font-size: 10.5px;
  background: var(--rx-surface-2);
  border: 1px solid var(--rx-border);
  color: var(--rx-fg);
}
.rx-insp-chip-lbl {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rx-insp-chip-x {
  border: none;
  background: transparent;
  color: var(--rx-muted);
  cursor: pointer;
  font-size: 11px;
  line-height: 1;
  padding: 0 2px;
}
.rx-insp-chip-x:hover {
  color: var(--rx-danger);
}
.rx-insp-pos-box {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 8px;
  border-radius: var(--rx-r-md, 9px);
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
}
.rx-insp-pos-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rx-insp-dpad {
  display: grid;
  grid-template-columns: repeat(3, 28px);
  grid-template-rows: repeat(3, 24px);
  gap: 3px;
  flex-shrink: 0;
}
.rx-insp-dpad-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--rx-border-strong);
  background: var(--rx-surface-2);
  color: var(--rx-fg-strong);
  border-radius: 6px;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  padding: 0;
}
.rx-insp-dpad-btn:hover {
  border-color: var(--rx-accent-border);
  color: var(--rx-accent);
}
.rx-insp-dpad-btn.is-zero {
  font-size: 10px;
  color: var(--rx-muted);
}
.rx-insp-pos-meta {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1;
  min-width: 0;
}
.rx-insp-step-pills {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-wrap: wrap;
}
.rx-insp-step-pill {
  border: 1px solid var(--rx-border);
  background: transparent;
  color: var(--rx-muted);
  border-radius: 5px;
  padding: 2px 6px;
  font-size: 10.5px;
  font-family: var(--rx-font-mono);
  cursor: pointer;
}
.rx-insp-step-pill.is-active {
  background: var(--rx-accent-soft);
  border-color: var(--rx-accent-border);
  color: var(--rx-accent);
  font-weight: 650;
}
.rx-insp-drag-btn {
  width: 100%;
  justify-content: center;
}
.rx-insp-drag-btn.is-active {
  background: var(--rx-accent) !important;
  color: var(--rx-accent-fg) !important;
  border-color: var(--rx-accent) !important;
}
.rx-inspector-card {
  position: fixed;
  right: 18px;
  top: 46px;
  width: 404px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 62px);
  overflow-y: auto;
  scrollbar-gutter: stable;
  z-index: 2147483642;
  padding: 14px 12px 14px 15px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--rx-bg) 94%, transparent);
  backdrop-filter: blur(24px) saturate(160%);
  -webkit-backdrop-filter: blur(24px) saturate(160%);
  color: var(--rx-fg);
  border: 1px solid var(--rx-border-strong);
  box-shadow: var(--rx-shadow);
  display: flex;
  flex-direction: column;
  gap: 9px;
  pointer-events: auto;
  transition: right 0.16s ease, left 0.16s ease;
}
.rx-inspector-card.is-drawer-open {
  right: calc(min(478px, 100vw - 28px) * var(--rx-studio-zoom, 1) + 28px);
}
.rx-inspector-card.is-flipped-left {
  right: auto !important;
  left: 18px !important;
}
.rx-inspector-card.is-custom-pos {
  transition: none !important;
}
.rx-insp-header-drag {
  cursor: grab;
  user-select: none;
}
.rx-insp-header-drag:active {
  cursor: grabbing;
}
@media (max-width: 960px) {
  .rx-inspector-card.is-drawer-open {
    right: auto;
    left: 14px;
    width: min(360px, calc(100vw - 28px));
  }
}
.rx-insp-sec-title {
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--rx-muted);
  margin-top: 2px;
}
.rx-insp-slider-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.rx-insp-slider-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 8px;
  border-radius: var(--rx-r-md, 9px);
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
  min-width: 0;
}
.rx-insp-slider-item.is-custom {
  border-color: var(--rx-accent-border);
}
.rx-insp-slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  font-size: 11px;
  color: var(--rx-fg);
}
.rx-insp-slider-row {
  display: flex;
  align-items: center;
  gap: 5px;
}
.rx-insp-slider-row .range-input {
  flex: 1;
  min-width: 0;
}
.rx-insp-num {
  width: 50px !important;
  padding: 2px 5px !important;
  font-size: 11.5px !important;
  font-family: var(--rx-font-mono);
  text-align: right;
  flex-shrink: 0;
}
.rx-insp-unit {
  font-size: 10px;
  color: var(--rx-muted);
  font-family: var(--rx-font-mono);
  min-width: 12px;
}
.rx-insp-reset-btn {
  padding: 1px 4px !important;
  min-height: 18px;
  font-size: 10.5px !important;
  line-height: 1;
}
.rx-insp-hex {
  font-size: 10px;
  font-family: var(--rx-font-mono);
  color: var(--rx-muted);
  white-space: nowrap;
}
.rx-insp-hex-input {
  width: 72px !important;
  min-width: 64px;
  padding: 2px 5px !important;
  font-size: 11px !important;
  font-family: var(--rx-font-mono);
  text-transform: lowercase;
  flex-shrink: 0;
}
.rx-insp-tree-btn {
  min-width: 24px;
  padding: 2px 6px !important;
  font-size: 11px !important;
  font-weight: 600;
}
.rx-insp-tree-btn:disabled {
  opacity: 0.38;
  cursor: default;
}
.rx-insp-nudge-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 8px;
  border-radius: var(--rx-r-md, 9px);
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
  font-size: 11px;
  color: var(--rx-muted);
}
.rx-insp-nudge-btns {
  display: flex;
  align-items: center;
  gap: 4px;
}
.rx-insp-nudge-btn {
  min-width: 24px;
  padding: 2px 6px !important;
  font-size: 11px !important;
  font-family: var(--rx-font-mono);
}
.rx-insp-footer {
  position: sticky;
  bottom: -12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  padding: 8px 13px 10px;
  margin: 4px -13px -12px;
  background: var(--rx-glass-strong);
  border-top: 1px solid var(--rx-border);
  z-index: 2;
}

/* Sidebar Search, Zone Map, Keybindings, Workshop */
.rx-search-wrap {
  padding: 0 2px 4px;
}
.rx-search-input {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 13px;
  border-radius: 999px;
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
  color: var(--rx-fg-strong);
  font-family: inherit;
  font-size: 12px;
  outline: none;
  transition: border-color 0.13s ease, background-color 0.13s ease;
}
.rx-search-input::placeholder { color: var(--rx-muted); }
.rx-search-input:focus { border-color: var(--rx-accent); }
.modal-shell[data-studio-layout="rail"] .rx-search-wrap,
.modal-shell[data-studio-layout="topbar"] .rx-search-wrap {
  display: none;
}

.rx-zone-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
}
.rx-zone-btn {
  text-align: left;
  padding: 9px 12px;
  border-radius: 12px;
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
  color: var(--rx-fg-strong);
  font-family: inherit;
  font-size: 12px;
  font-weight: 520;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  transition: border-color 0.13s ease, background 0.13s ease;
}
.rx-zone-btn:hover { border-color: var(--rx-border-strong); background: var(--rx-surface-2); }
.rx-zone-btn.is-active {
  border-color: var(--rx-accent);
  background: var(--rx-accent-soft);
}
.rx-kb-btn {
  min-width: 118px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--rx-border-strong);
  background: var(--rx-surface-2);
  color: var(--rx-fg-strong);
  font-family: var(--rx-font-mono);
  font-size: 11px;
  cursor: pointer;
  text-align: center;
  transition: border-color 0.13s ease, color 0.13s ease, background-color 0.13s ease;
}
.rx-kb-btn:hover { border-color: color-mix(in srgb, var(--rx-fg) 30%, transparent); }
.rx-kb-btn.is-recording {
  border-color: var(--rx-accent);
  color: var(--rx-accent);
  background: var(--rx-accent-soft);
}
.rx-preset-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.rx-preset-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
  color: var(--rx-fg-strong);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: border-color 0.12s ease, background 0.12s ease;
}
.rx-preset-chip:hover { border-color: var(--rx-border-strong); background: var(--rx-surface-2); }
.rx-preset-chip.is-selected {
  border-color: var(--rx-accent);
  background: var(--rx-accent-soft);
}
.rx-ws-card {
  padding: 10px 12px;
  border-radius: var(--rx-r-md, 9px);
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.rx-ws-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rx-color-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

/* Screenshot Pencil Annotator Overlay — Full-Viewport Studio Canvas */
.rx-annotator-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483645;
  background: rgba(6, 6, 8, 0.80);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.studio-root[data-theme="light"] .rx-annotator-backdrop,
.studio-root[data-studio-theme="claude-light"] .rx-annotator-backdrop {
  background: rgba(15, 23, 42, 0.42);
}
.rx-annotator-shell {
  width: min(94vw, 1560px);
  height: min(92vh, 980px);
  border-radius: 18px;
  background: var(--rx-shell-bg);
  border: 1px solid var(--rx-border-strong);
  box-shadow: 0 28px 86px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.07);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--rx-fg-strong);
  animation: rxModalIn 0.16s cubic-bezier(0.16, 1, 0.3, 1);
}
.studio-root[data-theme="light"] .rx-annotator-shell,
.studio-root[data-studio-theme="claude-light"] .rx-annotator-shell {
  box-shadow: 0 24px 68px rgba(15, 23, 42, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.9);
}
.rx-ann-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 16px;
  border-bottom: 1px solid var(--rx-border);
  background: color-mix(in srgb, var(--rx-sidebar-bg) 96%, transparent);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  flex-wrap: wrap;
}
.rx-ann-group {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  max-width: 100%;
}
.rx-ann-seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 999px;
  background: var(--rx-bg);
  border: 1px solid var(--rx-border);
  flex-wrap: wrap;
  max-width: 100%;
}
.rx-ann-sep {
  width: 1px;
  height: 18px;
  background: var(--rx-border);
  margin: 0 5px;
}
.rx-ann-tool-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--rx-muted);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 550;
  white-space: nowrap;
  flex-shrink: 0;
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
}
.rx-ann-tool-btn:hover:not(:disabled) { background: var(--rx-hover); color: var(--rx-fg-strong); }
.rx-ann-tool-btn:disabled { opacity: 0.35; cursor: default; }
.rx-ann-tool-btn.is-active {
  background: var(--rx-surface-2);
  border-color: var(--rx-border-strong);
  color: var(--rx-fg-strong);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 4px rgba(0, 0, 0, 0.28);
}
.rx-ann-dot-sz {
  display: inline-block;
  border-radius: 50%;
  background: currentColor;
}
.rx-ann-color {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  padding: 0;
  transition: transform 0.1s ease, border-color 0.12s ease;
}
.rx-ann-color:hover { transform: scale(1.1); }
.rx-ann-color.is-active {
  border-color: var(--rx-fg-strong);
  box-shadow: 0 0 0 2px var(--rx-bg) inset;
  transform: scale(1.08);
}
.rx-ann-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: auto;
  padding: 20px;
  background-color: var(--rx-bg);
  background-image: radial-gradient(color-mix(in srgb, var(--rx-fg) 10%, transparent) 1px, transparent 1px);
  background-size: 18px 18px;
}
.rx-ann-canvas-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin: auto;
  box-shadow: 0 18px 54px rgba(0, 0, 0, 0.55);
  border: 1px solid var(--rx-border-strong);
  border-radius: var(--rx-r-md, 9px);
  overflow: hidden;
  background: #0d0d0f;
}
.studio-root[data-theme="light"] .rx-ann-canvas-wrap,
.studio-root[data-studio-theme="claude-light"] .rx-ann-canvas-wrap {
  background: var(--rx-surface);
  box-shadow: 0 14px 42px rgba(15, 23, 42, 0.18);
}
.rx-ann-canvas {
  display: block;
  cursor: crosshair;
  touch-action: none;
}
.rx-ann-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  color: var(--rx-muted);
  font-size: 13px;
  text-align: center;
  max-width: 380px;
  margin: auto;
}
.rx-ann-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-top: 1px solid var(--rx-border);
  background: var(--rx-sidebar-bg);
  flex-wrap: wrap;
}
.rx-ann-zoom-bar {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2.5px;
  border-radius: 999px;
  border: 1px solid var(--rx-border);
  background: var(--rx-bg);
}
.rx-ann-dims {
  font-size: 11px;
  color: var(--rx-muted);
  font-family: var(--rx-font-mono);
  margin-left: 6px;
  font-variant-numeric: tabular-nums;
}
.rx-ann-note {
  flex: 1;
  min-width: 160px;
  max-width: 440px;
}

/* Input History & Composer Drafts */
.rx-hist-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rx-hist-card {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid var(--rx-border);
  background: var(--rx-surface);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 30%, transparent);
  transition: border-color 0.13s ease;
}
.rx-hist-card:hover {
  border-color: var(--rx-border-strong);
}
.rx-hist-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.rx-hist-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
  color: var(--rx-muted);
}
.rx-hist-chat {
  font-weight: 600;
  color: var(--rx-fg);
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rx-hist-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  color: var(--rx-accent);
  border: 1px solid var(--rx-accent-border);
  background: var(--rx-accent-soft);
}
.rx-hist-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.rx-hist-text {
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--rx-r-sm, 6px);
  border: 1px solid var(--rx-border);
  background: var(--rx-bg);
  color: var(--rx-fg-strong);
  font-size: 12.5px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 132px;
  overflow-y: auto;
  scrollbar-gutter: stable;
  user-select: text;
}
.rx-hist-atts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.rx-hist-att {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border-radius: var(--rx-r-sm, 6px);
  border: 1px solid var(--rx-border);
  background: var(--rx-bg);
  max-width: 100%;
}
.rx-hist-thumb {
  width: 40px;
  height: 40px;
  border-radius: var(--rx-r-sm, 6px);
  object-fit: cover;
  border: 1px solid var(--rx-border);
  flex-shrink: 0;
}
.rx-hist-file-ico {
  width: 34px;
  height: 34px;
  border-radius: var(--rx-r-sm, 6px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--rx-surface-2);
  border: 1px solid var(--rx-border);
  color: var(--rx-muted);
  flex-shrink: 0;
}
.rx-inspector-card::-webkit-scrollbar,
.rx-agent-popover::-webkit-scrollbar,
.rx-ctx-popover::-webkit-scrollbar,
.rx-hist-text::-webkit-scrollbar,
.rx-ac-chat-list::-webkit-scrollbar,
.rx-ann-stage::-webkit-scrollbar { width: 5px; height: 5px; }
.rx-inspector-card::-webkit-scrollbar-track,
.rx-agent-popover::-webkit-scrollbar-track,
.rx-ctx-popover::-webkit-scrollbar-track,
.rx-hist-text::-webkit-scrollbar-track,
.rx-ac-chat-list::-webkit-scrollbar-track,
.rx-ann-stage::-webkit-scrollbar-track { background: transparent; margin-block: 5px; }
.rx-inspector-card::-webkit-scrollbar-thumb,
.rx-agent-popover::-webkit-scrollbar-thumb,
.rx-ctx-popover::-webkit-scrollbar-thumb,
.rx-hist-text::-webkit-scrollbar-thumb,
.rx-ac-chat-list::-webkit-scrollbar-thumb,
.rx-ann-stage::-webkit-scrollbar-thumb { background: var(--rx-border-strong); border-radius: 999px; }
.rx-hist-att-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 1px;
}
.rx-hist-att-name {
  font-size: 11.5px;
  font-weight: 550;
  color: var(--rx-fg-strong);
  max-width: 170px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rx-hist-att-size {
  font-size: 10.5px;
  color: var(--rx-muted);
  font-family: var(--rx-font-mono);
}
/* Smooth widget motion guard & inline UX helpers */
.rx-limits-mount.is-resizing,
.rx-limits-mount.is-resizing * {
  transition: none !important;
  animation: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .widget-wrap, .widget-wrap *, .rx-limits-mount, .rx-limits-mount * {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
  }
}
.rx-quickstart-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 13px;
  margin-bottom: 12px;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--rx-accent) 30%, var(--rx-border));
  background: color-mix(in srgb, var(--rx-accent) 8%, var(--rx-card, var(--rx-surface)));
}
.rx-quickstart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rx-quickstart-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.rx-search-hit.is-kb-active {
  background: color-mix(in srgb, var(--rx-accent) 18%, transparent) !important;
  border-color: color-mix(in srgb, var(--rx-accent) 45%, transparent) !important;
}
.rx-search-more {
  padding: 5px 10px;
  font-size: 10.5px;
  color: var(--rx-muted);
  text-align: center;
  border-top: 1px solid color-mix(in srgb, var(--rx-border) 60%, transparent);
}
.rx-inline-confirm-row {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.rx-danger-zone {
  border-color: color-mix(in srgb, #ef4444 42%, var(--rx-border)) !important;
  background: color-mix(in srgb, #ef4444 5%, var(--rx-card, var(--rx-surface))) !important;
}
.rx-disabled-hint {
  font-size: 11.5px;
  color: var(--rx-muted);
  padding: 7px 10px;
  margin: 4px 0 8px;
  border-radius: 8px;
  border: 1px dashed color-mix(in srgb, var(--rx-border) 85%, transparent);
  background: color-mix(in srgb, var(--rx-fg) 3.5%, transparent);
}
.rx-drawer-search-wrap {
  position: relative;
  padding: 0 14px 8px;
  flex-shrink: 0;
}
.rx-drawer-search-wrap .rx-search-box {
  width: 100%;
}
.rx-drawer-search-wrap .rx-search-hits,
.rx-drawer-search-wrap .rx-search-empty {
  position: absolute;
  left: 14px;
  right: 14px;
  top: calc(100% - 4px);
  z-index: 60;
}
.rx-hk-inactive {
  opacity: 0.56;
}
`;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    rv5IconSvg,
    RUDEX_AGENT_PRESETS,
    RUDEX_UI_ZONES,
    RUDEX_KEYBINDING_DEFS,
    RUDEX_LIMITS_DEFAULTS,
    RUDEX_KEYBINDINGS_DEFAULTS,
    RUDEX_LIVE_EDIT_DEFAULTS,
    RUDEX_PC_CONTROL_DEFAULTS,
    RUDEX_PHONE_CONTROL_DEFAULTS,
    RUDEX_VIDEO_EDIT_DEFAULTS,
    RUDEX_SSH_FLEET_DEFAULTS,
    RUDEX_QUOTA_AUTOMATION_DEFAULTS,
    RUDEX_AGENT_PROFILE_DEFAULTS,
    rv5NormalizePcControl,
    rv5NormalizePhoneControl,
    rv5NormalizeVideoEdit,
    rv5SuggestSshHostMeta,
    rv5SlugSshHostId,
    rv5NormalizeSshHost,
    rv5NormalizeSshFleet,
    rv5NormalizeQuotaAutomation,
    rv5FormatContextTokens,
    rv5ResolveModelContextWindow,
    rv5EscapeHtml,
    rv5FormatKeyboardEvent,
    rv5NormalizeLimitsWidget,
    rv5NormalizeKeybindings,
    rv5NormalizeAgentProfile,
    rv5CountActiveAgentFeatures,
    rv5SummarizeActiveToggles,
    rv5BuildLimitsWidgetHtml,
    rv5PatchLimitsWidgetDom,
    rv5BuildSmartSelector,
    rv5DescribeElementFriendly,
    rv5IsRenameSafeElement,
    rv5FindNativeComposer,
    rv5ReadEditableText,
    rv5ClearEditableText,
    rv5BuildExtraShadowCss,
  };
}
