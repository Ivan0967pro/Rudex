"use strict";

const THEME_PRESETS = [
  {
    id: "native",
    nameRu: "Стандартная Antigravity",
    nameEn: "Native Antigravity",
    descRu: "Оригинальная палитра без переопределений",
    descEn: "Original palette without overrides",
    mode: "native",
    vars: {
      accentColor: "#4d8eff",
      canvasBg: "#070708",
      cardBg: "#131317",
      sidebarBg: "#0d0d11",
      fgColor: "#f1f1f4",
      mutedColor: "#9a9aa6",
      borderColor: "#26262c",
      glassOpacity: 82,
      glassBlur: 12,
      radius: 12,
    }
  },
  {
    id: "antigravity-dark",
    nameRu: "Antigravity · Тёмная",
    nameEn: "Antigravity Dark",
    descRu: "Графит и небесно-синий",
    descEn: "Graphite and sky blue",
    mode: "dark",
    vars: {
      glassOpacity: 94,
      glassBlur: 10,
      radius: 12,
      accentColor: "#83b4ff",
      canvasBg: "#101114",
      cardBg: "#1b1d21",
      sidebarBg: "#151619",
      fgColor: "#f2f4f8",
      mutedColor: "#a3a9b5",
      borderColor: "#32363f",
    },
    pairId: "antigravity-light",
  },
  {
    id: "antigravity-light",
    nameRu: "Antigravity · Белая",
    nameEn: "Antigravity White",
    descRu: "Чистый белый холст, прохладный серый и синий",
    descEn: "Pure white canvas with cool gray and blue",
    mode: "light",
    vars: {
      glassOpacity: 94,
      glassBlur: 10,
      radius: 12,
      accentColor: "#205ec3",
      canvasBg: "#ffffff",
      cardBg: "#f7f9fc",
      sidebarBg: "#f1f4f8",
      fgColor: "#20242c",
      mutedColor: "#565f70",
      borderColor: "#d8dee8",
    },
    pairId: "antigravity-dark",
  },
  {
    id: "claude-code-dark",
    nameRu: "Claude Code · Тёмная",
    nameEn: "Claude Code Dark",
    descRu: "Тёплый уголь Anthropic, мягкий крем и терракотовый акцент #D97757",
    descEn: "Anthropic warm charcoal, cream ink, and signature #D97757 terracotta",
    mode: "dark",
    badge: "Claude Code",
    vars: {
      accentColor: "#d97757",
      canvasBg: "#1f1e1d",
      cardBg: "#2b2926",
      sidebarBg: "#1a1918",
      fgColor: "#faf9f5",
      mutedColor: "#bbb6ab",
      borderColor: "#46423b",
      glassOpacity: 92,
      glassBlur: 10,
      radius: 10,
    },
    pairId: "claude-code-light",
  },
  {
    id: "claude-code-light",
    nameRu: "Claude Code · Светлая",
    nameEn: "Claude Code Light",
    descRu: "Тёплый пергамент, тёмные чернила и обожжённая глина",
    descEn: "Ivory parchment, dark ink and fired clay",
    mode: "light",
    badge: "Claude Code",
    vars: {
      accentColor: "#b15233",
      canvasBg: "#f5f3ec",
      cardBg: "#fffef9",
      sidebarBg: "#ebe8de",
      fgColor: "#1b1a18",
      mutedColor: "#645e54",
      borderColor: "#d6d0c0",
      glassOpacity: 94,
      glassBlur: 8,
      radius: 10,
    },
    pairId: "claude-code-dark",
  },
  {
    id: "codex-dark",
    nameRu: "Codex · Тёмная",
    nameEn: "Codex Dark",
    descRu: "Строгий тёмный графит OpenAI Codex с контрастным белым акцентом и чистыми карточками",
    descEn: "OpenAI Codex neutral charcoal surfaces with crisp monochrome accent and elevated cards",
    mode: "dark",
    badge: "Codex",
    vars: {
      accentColor: "#e4e4e7",
      canvasBg: "#0b0b0d",
      cardBg: "#191a1e",
      sidebarBg: "#08080a",
      fgColor: "#f4f4f5",
      mutedColor: "#abaeb9",
      borderColor: "#33353b",
      glassOpacity: 92,
      glassBlur: 10,
      radius: 14,
    },
    pairId: "codex-light",
  },
  {
    id: "codex-light",
    nameRu: "Codex · Светлая",
    nameEn: "Codex Light",
    descRu: "Чистая светлая палитра OpenAI Codex с мягкими серыми поверхностями и чёрным акцентом",
    descEn: "Clean OpenAI Codex light palette with crisp neutral surfaces and ink accent",
    mode: "light",
    badge: "Codex",
    vars: {
      accentColor: "#18181b",
      canvasBg: "#f9f9fb",
      cardBg: "#ffffff",
      sidebarBg: "#ededf0",
      fgColor: "#141417",
      mutedColor: "#595a66",
      borderColor: "#d7d8df",
      glassOpacity: 96,
      glassBlur: 8,
      radius: 14,
    },
    pairId: "codex-dark",
  },
  {
    id: "opencode-dark",
    nameRu: "OpenCode · Тёмная",
    nameEn: "OpenCode Dark",
    descRu: "Фирменная карбоновая палитра OpenCode (#0C0C0C) с тёплым янтарным акцентом #FAB283",
    descEn: "Authentic OpenCode carbon dark theme (#0C0C0C) with signature #FAB283 peach-amber accent",
    mode: "dark",
    badge: "OpenCode",
    vars: {
      accentColor: "#fab283",
      canvasBg: "#0c0c0c",
      cardBg: "#1b1b1b",
      sidebarBg: "#080808",
      fgColor: "#f0f0f0",
      mutedColor: "#a6a6a6",
      borderColor: "#363636",
      glassOpacity: 95,
      glassBlur: 6,
      radius: 6,
    },
    pairId: "opencode-light",
  },
  {
    id: "opencode-light",
    nameRu: "OpenCode · Светлая",
    nameEn: "OpenCode Light",
    descRu: "Лаконичная светлая тема OpenCode с чёткими рамками и мягким медным акцентом",
    descEn: "Crisp OpenCode light theme with sharp terminal frames and warm copper accent",
    mode: "light",
    badge: "OpenCode",
    vars: {
      accentColor: "#a84c1f",
      canvasBg: "#f4f4f4",
      cardBg: "#ffffff",
      sidebarBg: "#eaeaea",
      fgColor: "#171717",
      mutedColor: "#595959",
      borderColor: "#d2d2d2",
      glassOpacity: 96,
      glassBlur: 6,
      radius: 6,
    },
    pairId: "opencode-dark",
  },
  {
    id: "tokyo-night",
    nameRu: "Токийская ночь",
    nameEn: "Tokyo Night",
    descRu: "Неоново-синий сумрак мегаполиса с мягким контрастом",
    descEn: "Deep Tokyo twilight with luminous blue accent",
    mode: "dark",
    vars: {
      accentColor: "#85adff",
      canvasBg: "#111829",
      cardBg: "#1e2941",
      sidebarBg: "#171f33",
      fgColor: "#e7edff",
      mutedColor: "#a1b4d2",
      borderColor: "#354665",
      glassOpacity: 76,
      glassBlur: 14,
      radius: 12,
    },
    pairId: "nordic-frost",
  },
  {
    id: "nordic-frost",
    nameRu: "Скандинавский лёд",
    nameEn: "Nordic Frost",
    descRu: "Мягкие арктические поверхности без бликов и небесно-синий акцент",
    descEn: "Soft glare-free arctic light surfaces with sky blue accent",
    mode: "light",
    vars: {
      accentColor: "#136599",
      canvasBg: "#eaf1f7",
      cardBg: "#fbfdff",
      sidebarBg: "#dfe9f3",
      fgColor: "#15283d",
      mutedColor: "#435b70",
      borderColor: "#b9ccdf",
      glassOpacity: 86,
      glassBlur: 12,
      radius: 12,
    },
    pairId: "tokyo-night",
  },
  {
    id: "warm-contrast",
    nameRu: "Тёплый графит",
    nameEn: "Warm Contrast",
    descRu: "Мягкий тёмно-янтарный графит с высокой читаемостью",
    descEn: "Warm charcoal surfaces with crisp contrast",
    mode: "dark",
    vars: {
      accentColor: "#f3b35b",
      canvasBg: "#181410",
      cardBg: "#29221c",
      sidebarBg: "#201a15",
      fgColor: "#fff5e7",
      mutedColor: "#c3b29e",
      borderColor: "#493d32",
      glassOpacity: 82,
      glassBlur: 12,
      radius: 10,
    },
    pairId: "light-paper",
  },
  {
    id: "light-paper",
    nameRu: "Светлая бумага",
    nameEn: "Light Paper",
    descRu: "Мягкие бумажные поверхности без рези в глазах и чёткая типографика",
    descEn: "Soft glare-free paper surfaces with crisp ink typography",
    mode: "light",
    vars: {
      accentColor: "#8d531b",
      canvasBg: "#f8f4eb",
      cardBg: "#fffdf9",
      sidebarBg: "#efe9da",
      fgColor: "#302820",
      mutedColor: "#675c4d",
      borderColor: "#d9d0bc",
      glassOpacity: 88,
      glassBlur: 10,
      radius: 12,
    },
    pairId: "warm-contrast",
  },
  {
    id: "emerald-void",
    nameRu: "Изумрудная ночь",
    nameEn: "Emerald Void",
    descRu: "Глубокий тёмно-изумрудный тон с чистыми контрастами",
    descEn: "Deep emerald night surfaces with crisp contrast",
    mode: "dark",
    vars: {
      accentColor: "#50d7ac",
      canvasBg: "#081814",
      cardBg: "#132e26",
      sidebarBg: "#0e221c",
      fgColor: "#e8fff6",
      mutedColor: "#99c5b6",
      borderColor: "#2c5146",
      glassOpacity: 76,
      glassBlur: 14,
      radius: 12,
    },
    pairId: "mint-light",
  },
  {
    id: "mint-light",
    nameRu: "Мята",
    nameEn: "Mint",
    descRu: "Фарфор и прохладная зелень",
    descEn: "Porcelain and cool greens",
    mode: "light",
    vars: {
      glassOpacity: 94,
      glassBlur: 10,
      radius: 12,
      accentColor: "#0b7056",
      canvasBg: "#f4fbf7",
      cardBg: "#ffffff",
      sidebarBg: "#e3f3eb",
      fgColor: "#122e26",
      mutedColor: "#49675c",
      borderColor: "#c4dfd1",
    },
    pairId: "emerald-void",
  },
  {
    id: "sakura-dusk",
    nameRu: "Сумерки сакуры",
    nameEn: "Sakura Dusk",
    descRu: "Глубокий сливовый вечер и нежно-розовый акцент",
    descEn: "Velvet plum dusk with soft sakura rose accent",
    mode: "dark",
    vars: {
      accentColor: "#f29dce",
      canvasBg: "#1e1222",
      cardBg: "#321e35",
      sidebarBg: "#28192d",
      fgColor: "#fff1fb",
      mutedColor: "#c9a7c7",
      borderColor: "#543454",
      glassOpacity: 76,
      glassBlur: 15,
      radius: 14,
    },
    pairId: "sakura-light",
  },
  {
    id: "sakura-light",
    nameRu: "Сакура на рассвете",
    nameEn: "Sakura Dawn",
    descRu: "Светлый розовый и сливовый",
    descEn: "Pale pink and plum",
    mode: "light",
    vars: {
      glassOpacity: 94,
      glassBlur: 10,
      radius: 12,
      accentColor: "#9c3976",
      canvasBg: "#fff8fc",
      cardBg: "#ffffff",
      sidebarBg: "#f7eaf3",
      fgColor: "#3b2439",
      mutedColor: "#70566c",
      borderColor: "#e8cede",
    },
    pairId: "sakura-dusk",
  },
  {
    id: "midnight-neon",
    nameRu: "Полуночный неон",
    nameEn: "Midnight Neon",
    descRu: "Индиго-палитра с мягким акцентом и свечением фокуса",
    descEn: "Deep indigo glass with subtle luminous focus ring",
    mode: "dark",
    optical: true,
    vars: {
      accentColor: "#aaa0ff",
      canvasBg: "#100e24",
      cardBg: "#201d3c",
      sidebarBg: "#17152e",
      fgColor: "#f3f1ff",
      mutedColor: "#b3afcf",
      borderColor: "#403b66",
      glassOpacity: 76,
      glassBlur: 16,
      radius: 14,
    },
    pairId: "iris-light",
  },
  {
    id: "iris-light",
    nameRu: "Ирис",
    nameEn: "Iris",
    descRu: "Лавандовая дымка и фиолетовый",
    descEn: "Lavender mist and violet",
    mode: "light",
    vars: {
      glassOpacity: 94,
      glassBlur: 10,
      radius: 12,
      accentColor: "#6343b3",
      canvasBg: "#f8f7ff",
      cardBg: "#ffffff",
      sidebarBg: "#edeafb",
      fgColor: "#292144",
      mutedColor: "#5c567c",
      borderColor: "#d6cfef",
    },
    pairId: "midnight-neon",
  },
  {
    id: "crimson-noir",
    nameRu: "Бордовый нуар",
    nameEn: "Crimson Noir",
    descRu: "Тёмный винно-бордовый фон и розовый акцент",
    descEn: "Rich crimson noir backdrop with rose accent",
    mode: "dark",
    vars: {
      accentColor: "#ff8393",
      canvasBg: "#1c0c12",
      cardBg: "#321720",
      sidebarBg: "#261118",
      fgColor: "#fff1f3",
      mutedColor: "#d2a6b0",
      borderColor: "#58303a",
      glassOpacity: 78,
      glassBlur: 14,
      radius: 12,
    },
    pairId: "clay-light",
  },
  {
    id: "clay-light",
    nameRu: "Розовая глина",
    nameEn: "Rose Clay",
    descRu: "Тёплый белый и клюква",
    descEn: "Warm white and cranberry",
    mode: "light",
    vars: {
      glassOpacity: 94,
      glassBlur: 10,
      radius: 12,
      accentColor: "#a0344c",
      canvasBg: "#fff7f5",
      cardBg: "#ffffff",
      sidebarBg: "#f7e9e5",
      fgColor: "#391f24",
      mutedColor: "#74545a",
      borderColor: "#e5ccca",
    },
    pairId: "crimson-noir",
  },
  {
    id: "claude-terminal",
    nameRu: "Claude Code · Терминал",
    nameEn: "Claude Code Terminal",
    descRu: "Глубокий уголь #141413 и строгий контраст терминала CLI",
    descEn: "Deep #141413 Anthropic ink with crisp CLI terminal contrast",
    mode: "dark",
    badge: "CLI",
    vars: {
      accentColor: "#ee956e",
      canvasBg: "#141413",
      cardBg: "#22211f",
      sidebarBg: "#0f0f0e",
      fgColor: "#f0eee5",
      mutedColor: "#b1aba1",
      borderColor: "#3c3934",
      glassOpacity: 94,
      glassBlur: 8,
      radius: 8,
    }
  },
  {
    id: "deep-ocean",
    nameRu: "Глубина",
    nameEn: "Deep Ocean",
    descRu: "Глубокая морская синь и бирюза",
    descEn: "Deep marine blue and turquoise",
    mode: "dark",
    vars: {
      glassOpacity: 94,
      glassBlur: 10,
      radius: 12,
      accentColor: "#54d6ee",
      canvasBg: "#071821",
      cardBg: "#102f3c",
      sidebarBg: "#0d222e",
      fgColor: "#e6fbff",
      mutedColor: "#97becb",
      borderColor: "#265164",
    }
  },
  {
    id: "liquid-glass",
    nameRu: "Кристальный сапфир",
    nameEn: "Sapphire Glass",
    descRu: "Глубокий синий фон, полупрозрачные карточки и мягкое оптическое размытие",
    descEn: "Deep sapphire backdrop with translucent frosted glass cards and soft optical blur",
    mode: "dark",
    optical: true,
    vars: {
      accentColor: "#62b1ff",
      canvasBg: "#081326",
      cardBg: "#152b45",
      sidebarBg: "#0d1d32",
      fgColor: "#f3f8ff",
      mutedColor: "#a1bad7",
      borderColor: "#355473",
      glassOpacity: 46,
      glassBlur: 24,
      radius: 18,
    }
  },
  {
    id: "obsidian-glass",
    nameRu: "Обсидиановое стекло",
    nameEn: "Obsidian Glass",
    descRu: "Глубокий тёмный неон и матовые стеклянные карточки",
    descEn: "Deep obsidian tones with frosted glass cards",
    mode: "dark",
    optical: true,
    vars: {
      accentColor: "#a6b0d0",
      canvasBg: "#101015",
      cardBg: "#20212b",
      sidebarBg: "#16171f",
      fgColor: "#f6f6fb",
      mutedColor: "#a9abbd",
      borderColor: "#383948",
      glassOpacity: 58,
      glassBlur: 20,
      radius: 12,
    }
  },
  {
    id: "custom",
    nameRu: "Своя тема",
    nameEn: "Custom Theme",
    descRu: "Полностью ручной подбор цветов, стекла и скруглений",
    descEn: "Full manual control over colors, glass and radius",
    mode: "dark",
    vars: {
      accentColor: "#5489e8",
      canvasBg: "#101115",
      cardBg: "#1d2027",
      sidebarBg: "#15171c",
      fgColor: "#f3f4f8",
      mutedColor: "#a6acba",
      borderColor: "#343843",
      glassOpacity: 78,
      glassBlur: 12,
      radius: 12,
    }
  }
];

const GRADIENT_PRESETS = [
  { id: "antigravity", nameRu: "Antigravity", nameEn: "Antigravity", colors: ["#15151a", "#0d0d11", "#070708"], angle: 135 },
  { id: "claude-ember", nameRu: "Claude Терракота", nameEn: "Claude Ember", colors: ["#2b221d", "#1f1e1d", "#141413"], angle: 135 },
  { id: "claude-parchment", nameRu: "Claude Пергамент", nameEn: "Claude Parchment", colors: ["#faf9f5", "#f0eee6", "#e6e2d5"], angle: 145 },
  { id: "aurora", nameRu: "Аврора", nameEn: "Aurora", colors: ["#0f172a", "#1e1b4b", "#09090b"], angle: 135 },
  { id: "cosmic", nameRu: "Космос", nameEn: "Cosmic", colors: ["#090d1e", "#311042", "#0d1b2a"], angle: 125 },
  { id: "sunset", nameRu: "Закат", nameEn: "Sunset", colors: ["#1f121b", "#4a1c2d", "#171426"], angle: 145 },
  { id: "emerald", nameRu: "Изумруд", nameEn: "Emerald", colors: ["#071714", "#0d3b32", "#091015"], angle: 135 },
  { id: "cyber", nameRu: "Киберпанк", nameEn: "Cyber", colors: ["#090b1a", "#172554", "#3b0764"], angle: 120 },
  { id: "silk", nameRu: "Тёплый шёлк", nameEn: "Warm Silk", colors: ["#1a1715", "#2d241c", "#141210"], angle: 140 },
  { id: "sakura", nameRu: "Сакура", nameEn: "Sakura", colors: ["#1f1024", "#4c1d4b", "#130d1d"], angle: 130 },
  { id: "ocean", nameRu: "Глубокий океан", nameEn: "Deep Ocean", colors: ["#061320", "#0c3559", "#071824"], angle: 140 },
  { id: "amber", nameRu: "Янтарный закат", nameEn: "Amber Glow", colors: ["#1c1108", "#4d280d", "#150e0a"], angle: 135 },
  { id: "mist", nameRu: "Обсидиановый туман", nameEn: "Obsidian Mist", colors: ["#0d0f14", "#1f2433", "#0a0b0e"], angle: 150 },
];

const CORNER_PRESETS = [
  { id: "sharp", nameRu: "Острые", nameEn: "Sharp", mode: "linked", all: 0 },
  { id: "crisp", nameRu: "Чёткие", nameEn: "Crisp", mode: "linked", all: 6 },
  { id: "balanced", nameRu: "Баланс", nameEn: "Balanced", mode: "linked", all: 12 },
  { id: "soft", nameRu: "Мягкие", nameEn: "Soft", mode: "linked", all: 18 },
  { id: "pill", nameRu: "Капсулы", nameEn: "Pill", mode: "linked", all: 24 },
  {
    id: "editorial",
    nameRu: "Контраст",
    nameEn: "Editorial",
    mode: "custom",
    all: 12,
    messages: 18,
    composer: 22,
    buttons: 8,
    cards: 14,
    code: 6,
    sidebar: 8,
    overlays: 20,
    inputs: 10,
  },
];

const UI_STYLE_PRESETS = [
  {
    id: "antigravity",
    nameRu: "Antigravity",
    nameEn: "Antigravity",
    badge: "Базовый",
    badgeEn: "Default",
    descRu: "Оригинальный стиль поля ввода, чата и меню моделей Antigravity",
    descEn: "Original Antigravity composer, chat layout, and model selector",
  },
  {
    id: "claude-code",
    nameRu: "Claude Code",
    nameEn: "Claude Code",
    badge: "Anthropic",
    badgeEn: "Anthropic",
    descRu: "Редакторская строка Reply, спокойный текстовый выбор модели без рамок и компактные тёплые баблы",
    descEn: "Editorial Reply bar, quiet borderless model selector, and compact warm right bubbles",
  },
  {
    id: "codex",
    nameRu: "OpenAI Codex",
    nameEn: "OpenAI Codex",
    badge: "Codex Desktop",
    badgeEn: "Codex Desktop",
    descRu: "Объёмная командная капсула (20px), пилюльная кнопка модели и структурные карточки шагов",
    descEn: "Elevated 20px command capsule, pill model picker, and structured turn/tool cards",
  },
  {
    id: "opencode",
    nameRu: "OpenCode",
    nameEn: "OpenCode",
    badge: "SST TUI",
    badgeEn: "SST TUI",
    descRu: "Чёткий терминальный фрейм (6px), левая акцент-полоса сообщений и моноширинный бейдж моделей",
    descEn: "Crisp 6px terminal frame, left-accent session timeline bubbles, and mono model badge",
  },
];

const DEFAULT_UI_STYLE = {
  preset: "antigravity",
  composer: "antigravity",
  chat: "antigravity",
  modelSelector: "antigravity",
  composerRadius: 0,
  composerMaxWidth: 0,
  composerPadY: 0,
  composerShadow: "preset",
  userBubbleAlign: "preset",
  userBubbleMaxWidth: 0,
  chatGap: 0,
  agentAccentBar: "preset",
  modelBtnStyle: "preset",
  modelMenuDensity: "preset",
};

const FONT_PRESETS = {
  ui: [
    { id: "system", label: "Системный (Default)", labelEn: "System Default", stack: "", googleQuery: "" },
    {
      id: "chatgpt-sans",
      label: "ChatGPT (OpenAI Sans / Inter)",
      labelEn: "ChatGPT (OpenAI Sans / Inter)",
      badge: "ChatGPT",
      stack: '"OpenAI Sans", "Söhne", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      googleQuery: "family=Inter:wght@400;500;600;700",
    },
    {
      id: "opencode-mono",
      label: "OpenCode (JetBrains Mono)",
      labelEn: "OpenCode (JetBrains Mono)",
      badge: "OpenCode",
      stack: '"JetBrains Mono", "Geist Mono", "Fira Code", "Cascadia Code", Consolas, monospace',
      googleQuery: "family=JetBrains+Mono:wght@400;500;600;700",
    },
    {
      id: "claude-sans",
      label: "Claude Sans (Anthropic)",
      labelEn: "Claude Sans (Anthropic)",
      badge: "Claude",
      stack: '"Anthropic Sans", "Styrene B", "Styrene A", "Plus Jakarta Sans", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      googleQuery: "family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Inter:wght@400;500;600;700",
    },
    {
      id: "claude-serif",
      label: "Claude Editorial (Source Serif 4)",
      labelEn: "Claude Editorial (Source Serif 4)",
      badge: "Claude",
      stack: '"Anthropic Serif", "Tiempos Text", "Source Serif 4", "Lora", Georgia, Cambria, serif',
      googleQuery: "family=Source+Serif+4:ital,opsz,wght@0,8..60,400..700;1,8..60,400..600",
    },
    {
      id: "claude-lora",
      label: "Claude Reading (Lora)",
      labelEn: "Claude Reading (Lora)",
      badge: "Claude",
      stack: '"Lora", "Tiempos Text", Georgia, Cambria, serif',
      googleQuery: "family=Lora:ital,wght@0,400..700;1,400..600",
    },
    {
      id: "claude-mono-ui",
      label: "Claude Code CLI (Mono)",
      labelEn: "Claude Code CLI (Mono)",
      badge: "Claude Code",
      stack: '"Anthropic Mono", "JetBrains Mono", "Fira Code", "Cascadia Code", Consolas, monospace',
      googleQuery: "family=JetBrains+Mono:wght@400;500;600;700",
    },
    {
      id: "geist",
      label: "Cursor / Linear (Geist Sans)",
      labelEn: "Cursor / Linear (Geist Sans)",
      badge: "Cursor",
      stack: '"Geist", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      googleQuery: "family=Geist:wght@400;500;600;700&family=Inter:wght@400;500;600;700",
    },
    {
      id: "golos",
      label: "Golos Text (Кириллица Pro)",
      labelEn: "Golos Text (Cyrillic Pro)",
      badge: "RU",
      stack: '"Golos Text", "Inter", "Segoe UI", system-ui, sans-serif',
      googleQuery: "family=Golos+Text:wght@400;500;600;700",
    },
    {
      id: "onest",
      label: "Onest (Кириллица · Современный)",
      labelEn: "Onest (Modern Cyrillic)",
      badge: "RU",
      stack: '"Onest", "Inter", "Segoe UI", system-ui, sans-serif',
      googleQuery: "family=Onest:wght@400;500;600;700",
    },
    {
      id: "manrope",
      label: "Manrope (Мягкий геом.)",
      labelEn: "Manrope (Geometric)",
      stack: '"Manrope", "Inter", "Segoe UI", system-ui, sans-serif',
      googleQuery: "family=Manrope:wght@400;500;600;700",
    },
    {
      id: "plus-jakarta",
      label: "Plus Jakarta Sans",
      labelEn: "Plus Jakarta Sans",
      stack: '"Plus Jakarta Sans", "Inter", "Segoe UI", sans-serif',
      googleQuery: "family=Plus+Jakarta+Sans:wght@400;500;600;700",
    },
    { id: "segoe", label: "Segoe UI (Windows 11)", labelEn: "Segoe UI (Windows 11)", stack: '"Segoe UI Variable", "Segoe UI", system-ui, sans-serif', googleQuery: "" },
    { id: "inter", label: "Inter", labelEn: "Inter", stack: '"Inter", "Segoe UI", system-ui, sans-serif', googleQuery: "family=Inter:wght@400;500;600;700" },
    { id: "rubik", label: "Rubik", labelEn: "Rubik", stack: '"Rubik", "Segoe UI", system-ui, sans-serif', googleQuery: "family=Rubik:wght@400;500;600;700" },
    { id: "nunito", label: "Nunito (Мягкий)", labelEn: "Nunito (Rounded)", stack: '"Nunito", "Segoe UI", system-ui, sans-serif', googleQuery: "family=Nunito:wght@400;500;600;700" },
    { id: "ibm-plex", label: "IBM Plex Sans", labelEn: "IBM Plex Sans", stack: '"IBM Plex Sans", "Segoe UI", sans-serif', googleQuery: "family=IBM+Plex+Sans:wght@400;500;600;700" },
    { id: "georgia", label: "Georgia (Serif)", labelEn: "Georgia (Serif)", stack: 'Georgia, "Times New Roman", serif', googleQuery: "" },
  ],
  mono: [
    { id: "system", label: "Стандартный (Default)", labelEn: "System Mono", stack: "", googleQuery: "" },
    {
      id: "opencode-mono",
      label: "OpenCode Mono (JetBrains)",
      labelEn: "OpenCode Mono (JetBrains)",
      badge: "OpenCode",
      stack: '"JetBrains Mono", "Geist Mono", "Fira Code", Consolas, monospace',
      googleQuery: "family=JetBrains+Mono:wght@400;500;600;700",
    },
    {
      id: "claude-mono",
      label: "Claude Code Mono (JetBrains)",
      labelEn: "Claude Code Mono (JetBrains)",
      badge: "Claude Code",
      stack: '"Anthropic Mono", "JetBrains Mono", "Fira Code", "Cascadia Code", Consolas, monospace',
      googleQuery: "family=JetBrains+Mono:wght@400;500;600;700",
    },
    {
      id: "geist-mono",
      label: "Vercel / Cursor (Geist Mono)",
      labelEn: "Vercel / Cursor (Geist Mono)",
      badge: "Cursor",
      stack: '"Geist Mono", "JetBrains Mono", Consolas, monospace',
      googleQuery: "family=Geist+Mono:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600",
    },
    {
      id: "fira",
      label: "ChatGPT / Fira Code (Лигатуры)",
      labelEn: "ChatGPT / Fira Code (Ligatures)",
      badge: "ChatGPT",
      stack: '"Fira Code", "JetBrains Mono", Consolas, monospace',
      googleQuery: "family=Fira+Code:wght@400;500;600;700",
    },
    {
      id: "ibm-plex-mono",
      label: "IBM Plex Mono",
      labelEn: "IBM Plex Mono",
      stack: '"IBM Plex Mono", "JetBrains Mono", Consolas, monospace',
      googleQuery: "family=IBM+Plex+Mono:wght@400;500;600",
    },
    {
      id: "source-code-pro",
      label: "Source Code Pro (Adobe)",
      labelEn: "Source Code Pro (Adobe)",
      stack: '"Source Code Pro", Consolas, monospace',
      googleQuery: "family=Source+Code+Pro:wght@400;500;600;700",
    },
    {
      id: "space-mono",
      label: "Space Mono (Терминал)",
      labelEn: "Space Mono (Terminal)",
      stack: '"Space Mono", Consolas, monospace',
      googleQuery: "family=Space+Mono:wght@400;700",
    },
    {
      id: "ubuntu-mono",
      label: "Ubuntu Mono (Кириллица)",
      labelEn: "Ubuntu Mono (Cyrillic)",
      stack: '"Ubuntu Mono", Consolas, monospace',
      googleQuery: "family=Ubuntu+Mono:wght@400;700",
    },
    { id: "cascadia", label: "VS Code (Cascadia Code)", labelEn: "VS Code (Cascadia Code)", stack: '"Cascadia Code", Consolas, monospace', googleQuery: "" },
    { id: "jetbrains", label: "JetBrains Mono", labelEn: "JetBrains Mono", stack: '"JetBrains Mono", Consolas, monospace', googleQuery: "family=JetBrains+Mono:wght@400;500;600;700" },
    { id: "consolas", label: "Consolas", labelEn: "Consolas", stack: 'Consolas, "Courier New", monospace', googleQuery: "" },
  ],
};

const TE_DEFAULT_AUTUMN_LEAVES = {
  density: 58,
  wind: 42,
  fallHeight: 158,
  pile: true,
  pileMode: "light",
  pileAmount: 100,
  pileCursor: true,
  cornerGlow: true,
  typingGust: true,
  cursorRepel: true,
  cursorFade: false,
  cursorStrength: 100,
  pauseOnBlur: true,
  fpsMode: "auto",
  palette: "classic",
};

const TE_DEFAULT_SNOW_CONFIG = {
  pile: true,
  pileMode: "heavy",
  pileAmount: 100,
  pileCursor: true,
  cursorRepel: true,
  cursorFade: false,
  cursorStrength: 100,
  density: 58,
  wind: 35,
  fallHeight: 158,
  cornerGlow: true,
  typingGust: true,
  pauseOnBlur: true,
  fpsMode: "auto",
  palette: "classic",
  engine: "rudex", // "rudex" | "native"
};

const TE_REAL_COMP_HAS = ':has([data-testid="model-selector-trigger"], [data-testid="input-send-button"], [data-testid="send-button"], [data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"], [data-tooltip-id="input-send-button-record-tooltip"])';
const TE_TRANSP_INPUT_EXCL = ':not([class*="text-transparent"]):not([class*="text-opacity-0"]):not([class*="opacity-0"]):not([class*="color:transparent"]):not([style*="color: transparent"]):not([style*="color:transparent"]):not([data-rudex-transparent-input="1"])';

const TE_DEFAULT_HIDDEN_ELEMENTS = {
  attachPlus: false,
  modelSelector: false,
  toolsButton: false,
  turboButton: false,
  contextIndicator: false,
  micButton: false,
  sendButton: false,
  composerTopBar: false,
  sidebarSearch: false,
  sidebarAutomations: false,
  sidebarPlugins: false,
};

const TE_HIDDEN_ELEMENT_KEYS = Object.keys(TE_DEFAULT_HIDDEN_ELEMENTS);

const TE_HIDDEN_ELEMENT_SELECTORS = {
  attachPlus: [
    '[data-testid="chat-composer-attach-wrapper"]',
    '.agy-composer-footer button[aria-label="Add context"]',
    '.agy-composer-footer button[aria-label="Добавить контекст"]',
    '.surface-composer button[aria-label="Add context"]',
    '.surface-composer button[aria-label="Добавить контекст"]',
    '[data-testid="agent-input-box"] button[aria-label="Add context"]',
    '[data-testid="agent-input-box"] button[aria-label="Добавить контекст"]',
    '[data-rudex-theme-composer="1"] [data-rudex-comp-plus="1"]:not([data-testid="context-usage-indicator"])',
  ].join(", "),
  modelSelector: [
    '[data-testid="model-selector-trigger"]',
    '[data-rudex-theme-composer="1"] [data-rudex-comp-model="1"]',
  ].join(", "),
  toolsButton: '[data-rudex-inline-tools="1"]',
  turboButton: [
    '[data-testid="permissions-selector-trigger"]',
    '[data-testid="autonomous-mode-inline"]',
  ].join(", "),
  contextIndicator: '[data-testid="context-usage-indicator"]',
  micButton: [
    '[data-testid="chat-composer-mic"]',
    '[data-testid="chat-composer-dictation-finalizing"]',
    '[data-testid="aux-pane-floating-composer-mic"]',
    '[data-testid="voice-pill"]',
    '.agy-composer-footer button:is([aria-label="Record voice memo"], [aria-label="Stop recording"], [aria-label*="микрофон" i], [aria-label*="голосов" i], [aria-label*="запис" i]):not([data-testid="send-button"]):not([data-testid="input-cancel-button"]):not([data-testid="permissions-selector-trigger"]):not([data-testid="context-usage-indicator"]):not([data-testid="model-selector-trigger"]):not([data-rudex-inline-tools="1"])',
    '[data-rudex-theme-composer="1"] [data-rudex-comp-mic="1"]:not([data-testid="context-usage-indicator"])',
    '[data-rudex-theme-composer="1"] [data-rudex-comp-mic-active="1"]:not([data-testid="context-usage-indicator"])',
  ].join(", "),
  sendButton: [
    '[data-testid="chat-composer-send-wrapper"]',
    '.agy-send-button',
    '[data-testid="send-button"]',
    '[data-testid="send-button-loading"]',
    '[data-testid="send-button-pending"]',
    '[data-testid="input-send-button"]',
    '[data-testid="input-cancel-button"]',
    '[data-testid="cancel-invocation-button"]',
    '[data-rudex-theme-composer="1"] [data-rudex-comp-send="1"]',
  ].join(", "),
  composerTopBar: [
    '[data-testid="input-box-bottom-toolbar"]',
    '[data-testid="location-composer-banner"]',
    '#antigravity\\.agentSidePanelInputBox > div.relative.z-\\[1\\]:not(.surface-composer-card):not([data-testid^="holiday-"]):not([data-rudex-autumn-overlay])',
    '.surface-composer > div.relative.z-\\[1\\]:not(.surface-composer-card):not([data-testid^="holiday-"]):not([data-rudex-autumn-overlay])',
    '.surface-composer > div:not(.surface-composer-card):has([data-testid="location-selector-trigger"], [data-testid="project-selector-trigger"], [data-testid="branch-pill-trigger"])',
    '[data-rudex-theme-composer="1"] [data-rudex-comp-top-row="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay])',
  ].join(", "),
  sidebarSearch: [
    ':where([data-testid="conversation-list-sidebar"], [data-testid="sidebar"], aside, [data-rudex-bg-sidebar="1"]) :where([data-testid="sidebar-search-button"], [data-testid="search-conversations-button"], [data-testid="conversation-search-button"], [data-testid="conversation-search-input"], [data-testid="sidebar-search-input"], button:is([aria-label="Search" i], [aria-label="Search conversations" i], [aria-label="Find" i], [aria-label="Поиск" i], [aria-label="Поиск чатов" i], [aria-label="Поиск бесед" i], [title="Search" i], [title="Поиск" i]), input[type="search"]):not([data-testid="automations-button"]):not([data-testid="plugins-button"]):not([data-testid="new-conversation-button"])',
  ].join(", "),
  sidebarAutomations: [
    '[data-testid="automations-button"]',
    '[data-testid="sidebar-navigation-items"] a[href*="/automations"]',
    '[data-testid="sidebar-navigation-items"] a[href*="/scheduled"]',
  ].join(", "),
  sidebarPlugins: [
    '[data-testid="plugins-button"]',
    '[data-testid="plugins-section"]',
    '[data-testid="overview-panel-row-plugins"]',
    '[data-testid="sidebar-navigation-items"] .group\\/plugin-row',
    '[data-testid="sidebar-navigation-items"] a[href*="/customizations"]',
  ].join(", "),
};

const TE_HARD_HIDE_DECLS = [
  "display: none !important;",
  "visibility: hidden !important;",
  "opacity: 0 !important;",
  "pointer-events: none !important;",
  "user-select: none !important;",
  "width: 0 !important;",
  "height: 0 !important;",
  "min-width: 0 !important;",
  "min-height: 0 !important;",
  "overflow: hidden !important;",
  "margin: 0 !important;",
  "padding: 0 !important;",
  "border: 0 !important;",
  "clip-path: inset(50%) !important;",
];

const TE_DEFAULT_CONTEXT_WINDOW = {
  barInstructionsColor: "",
  barChatColor: "",
  barTrackColor: "",
  ringColor: "",
  accentWarnColor: "",
  bgOpacity: 100,
  blur: 20,
  radius: 14,
  compact: false,
  showUsageSection: true,
};

const DEFAULT_APPEARANCE = {
  presetId: "native",
  uiPolish: true,
  seasonalSnow: true,
  composerEffect: "snow", // "none" | "snow" | "autumn"
  autumnLeaves: Object.assign({}, TE_DEFAULT_AUTUMN_LEAVES),
  snowConfig: Object.assign({}, TE_DEFAULT_SNOW_CONFIG),
  hiddenElements: Object.assign({}, TE_DEFAULT_HIDDEN_ELEMENTS),
  nativeContextIndicator: null, // null | true | false
  contextWindow: Object.assign({}, TE_DEFAULT_CONTEXT_WINDOW),
  hideSnowDismissBtn: false,
  customAccent: false,
  accentColor: "#2f71e3",
  canvasBg: "#070708",
  cardBg: "#131317",
  customSidebarBg: false,
  sidebarBg: "#0d0d11",
  customBorderColor: false,
  borderColor: "#26262c",
  glassOpacity: 78,
  sidebarOpacity: 72,
  glassBlur: 12,
  messageCardOpacity: 74,
  messageStyle: "glass",
  borderPreset: "crisp", // "airy" | "crisp" | "contrast"
  borderStrength: 50,
  highContrastText: true,
  overridesPaused: false,
  elementOverrides: [],
  radius: 12,
  corners: {
    mode: "linked",
    all: 12,
    messages: 12,
    composer: 12,
    buttons: 10,
    cards: 12,
    code: 10,
    sidebar: 10,
    overlays: 14,
    inputs: 10,
  },
  wallpaper: {
    type: "none",
    gradientPreset: "antigravity",
    gradStyle: "linear",
    gradColors: ["#15151a", "#0d0d11", "#070708"],
    gradAngle: 135,
    gradAnimated: true,
    gradSpeed: 18,
    mediaFile: "",
    mediaUrl: "",
    mediaMime: "",
    fit: "cover",
    posX: 50,
    posY: 50,
    offsetX: 0,
    offsetY: 0,
    dim: 45,
    blur: 0,
    opacity: 85,
    brightness: 100,
    contrast: 100,
    saturate: 100,
    hue: 0,
    scale: 100,
    rotate: 0,
    flipX: false,
    flipY: false,
    vignette: 0,
    tintEnabled: false,
    tintOpacity: 35,
    tintBlend: "normal",
    playbackRate: 1,
    pauseWhenHidden: true,
  },
  typography: {
    uiFont: "system",
    monoFont: "system",
    inputFont: "inherit",
    userMsgFont: "inherit",
    agentFont: "inherit",
    thinkingFont: "inherit",
    uiFontCustom: "",
    inputFontCustom: "",
    userMsgFontCustom: "",
    agentFontCustom: "",
    thinkingFontCustom: "",
    monoFontCustom: "",
    fontSize: 14,
    uiFontSize: 0,
    inputFontSize: 0,
    agentFontSize: 0,
    codeFontSize: 0,
    lineHeight: 1.55,
    chatMaxWidth: 0,
    density: "comfortable",
  },
  uiStyle: Object.assign({}, DEFAULT_UI_STYLE),
};

const TE_HEX_RE = /^#[0-9a-fA-F]{6}$/;
const TE_SAFE_FONT_NAME_RE = /[^a-zA-Zа-яА-ЯёЁ0-9 _\-().]/g;

function teSanitizeCustomFontName(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(TE_SAFE_FONT_NAME_RE, "").trim().slice(0, 64);
}

function teFindFontAny(preferredGroup, id) {
  if (!id || id === "inherit") return { id: "inherit", stack: "", googleQuery: "" };
  if (id === "custom") return { id: "custom", stack: "", googleQuery: "" };
  const primary = FONT_PRESETS[preferredGroup] || [];
  for (let i = 0; i < primary.length; i += 1) {
    if (primary[i].id === id) return primary[i];
  }
  const altGroup = preferredGroup === "mono" ? "ui" : "mono";
  const secondary = FONT_PRESETS[altGroup] || [];
  for (let i = 0; i < secondary.length; i += 1) {
    if (secondary[i].id === id) return secondary[i];
  }
  return null;
}

function teResolveFontStack(preferredGroup, fontId, customName) {
  if (!fontId || fontId === "system" || fontId === "inherit") return "";
  if (fontId === "custom") {
    const clean = teSanitizeCustomFontName(customName);
    if (!clean) return "";
    return preferredGroup === "mono"
      ? `"${clean}", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
      : `"${clean}", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
  }
  const found = teFindFontAny(preferredGroup, fontId);
  return found && found.stack ? found.stack : "";
}

function teHasBalancedSelectorDelimiters(sel) {
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = "";
  for (let i = 0; i < sel.length; i += 1) {
    const ch = sel[i];
    if (ch === "\\" && i + 1 < sel.length) {
      i += 1;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      parenDepth += 1;
    } else if (ch === ")") {
      if (parenDepth === 0) return false;
      parenDepth -= 1;
    } else if (ch === "[") {
      bracketDepth += 1;
    } else if (ch === "]") {
      if (bracketDepth === 0) return false;
      bracketDepth -= 1;
    }
  }
  return !quote && parenDepth === 0 && bracketDepth === 0;
}

const TE_OVERRIDE_HOST_GUARD = ":not(html):not(body):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg):not(#rudex-bg *)";

function teDecodeCssPseudoEscapes(raw) {
  return String(raw || "").replace(/\\([0-9a-fA-F]{1,6})[\t\n\f\r ]?|\\(.)/g, (_full, hex, ch) => {
    if (ch !== undefined) return ch;
    const cp = parseInt(hex, 16);
    if (!Number.isFinite(cp) || cp === 0 || cp > 0x10ffff) return "\ufffd";
    try { return String.fromCodePoint(cp); } catch (_e) { return "\ufffd"; }
  });
}

function teStripBalancedBracketsAndParens(raw, onInner) {
  let out = "";
  let quote = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      out += ch + raw[i + 1];
      i += 1;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "[" || ch === "(") {
      const openCh = ch;
      const closeCh = ch === "[" ? "]" : ")";
      let fnName = "";
      if (openCh === "(") {
        const rawFnMatch = /:((?:[a-zA-Z_-]|\\[0-9a-fA-F]{1,6}[\t\n\f\r ]?|\\.)+)$/.exec(out);
        if (rawFnMatch) {
          const decodedFn = teDecodeCssPseudoEscapes(rawFnMatch[1]);
          if (/^[a-zA-Z_-]+$/.test(decodedFn)) fnName = decodedFn.toLowerCase();
        }
      }
      const kind = openCh === "[" ? "attr" : fnName;
      let depth = 1;
      let inner = "";
      let q2 = "";
      i += 1;
      while (i < raw.length && depth > 0) {
        const c2 = raw[i];
        if (c2 === "\\" && i + 1 < raw.length) {
          inner += c2 + raw[i + 1];
          i += 1;
        } else if (q2) {
          if (c2 === q2) q2 = "";
          inner += c2;
        } else if (c2 === '"' || c2 === "'") {
          q2 = c2;
          inner += c2;
        } else if (c2 === openCh) {
          depth += 1;
          inner += c2;
        } else if (c2 === closeCh) {
          depth -= 1;
          if (depth > 0) inner += c2;
        } else {
          inner += c2;
        }
        i += 1;
      }
      i -= 1;
      if (onInner && kind) onInner(kind, inner);
      out += openCh + closeCh;
      continue;
    }
    out += ch;
  }
  return out;
}

function teIsForbiddenOverrideSelector(rawSel, decodeFn, depth) {
  if ((depth || 0) > 12) return true;
  const branches = teSplitTopLevelCommas(String(rawSel || "").trim());
  if (branches.length === 0) return true;
  const decodeIdentSafe = (tok) =>
    tok.replace(/\\([0-9a-fA-F]{1,6})[\t\n\f\r ]?|\\(.)/g, (full, hex, ch) => {
      let c = ch;
      if (c === undefined) {
        const cp = parseInt(hex, 16);
        if (!Number.isFinite(cp) || cp === 0 || cp > 0x10ffff) return "\ufffd";
        try { c = String.fromCodePoint(cp); } catch (_e) { return "\ufffd"; }
      }
      return /[a-zA-Z0-9_-]/.test(c) ? c : full;
    });
  for (let bi = 0; bi < branches.length; bi += 1) {
    const branch = branches[bi].replace(/^\s*[>+~]\s*/, "").trim();
    if (!branch) return true;
    let nestedForbidden = false;
    const skeleton = teStripBalancedBracketsAndParens(branch, (kind, inner) => {
      if (nestedForbidden) return;
      if (kind === "attr") {
        const decAttr = decodeFn(inner);
        const rawAttrMatch = /^\s*([^=~|^$*\s\]]+)\s*([~|^$*]?=)\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\s\]"']+))(?:\s+[is])?\s*$/i.exec(inner);
        if (rawAttrMatch) {
          const rawName = decodeFn(rawAttrMatch[1]).replace(/^[a-zA-Z0-9_-]*\|\s*/, "").trim().toLowerCase();
          const op = rawAttrMatch[2];
          const rawVal = rawAttrMatch[3] !== undefined ? rawAttrMatch[3] : (rawAttrMatch[4] !== undefined ? rawAttrMatch[4] : (rawAttrMatch[5] || ""));
          const attrVal = decodeFn(rawVal).trim().toLowerCase();
          if (rawName === "id" && attrVal) {
            const protectedIds = ["rudex-studio-host", "rudex-studio", "rudex-bg", "agy-ru-studio-host"];
            if (/rudex-(?:studio|bg)|studio-host|agy-ru-studio/.test(attrVal)) {
              nestedForbidden = true;
            } else if (op === "=" || op === "~=") {
              if (protectedIds.includes(attrVal)) nestedForbidden = true;
            } else if (op === "|=") {
              if (protectedIds.some((pid) => pid === attrVal || pid.startsWith(attrVal + "-"))) nestedForbidden = true;
            } else if (op === "^=") {
              if (attrVal.length >= 4 && protectedIds.some((pid) => pid.startsWith(attrVal))) nestedForbidden = true;
            } else if (op === "$=") {
              if (attrVal.length >= 3 && (attrVal === "-bg" || attrVal.length >= 5) && protectedIds.some((pid) => pid.endsWith(attrVal))) nestedForbidden = true;
            } else if (op === "*=") {
              if (attrVal.length >= 5 && protectedIds.some((pid) => pid.includes(attrVal))) nestedForbidden = true;
            }
          }
        }
        if (/^\s*(?:[a-zA-Z0-9_-]*\|\s*)?id\s*(?:[~|^$*]?=)/i.test(decAttr) && /(?:rudex-studio|rudex-bg|studio-host|agy-ru-studio)/i.test(decAttr)) {
          nestedForbidden = true;
        }
      } else if (kind === "is" || kind === "where" || kind === "has" || kind === "matches" || kind === "-webkit-any" || kind === "-moz-any") {
        if (teIsForbiddenOverrideSelector(inner, decodeFn, (depth || 0) + 1)) {
          nestedForbidden = true;
        }
      }
    });
    if (nestedForbidden) return true;
    const decSkeleton = decodeIdentSafe(skeleton);
    if (/(?:^|[^a-zA-Z0-9_-])#(?:rudex-studio-host|rudex-bg)(?![a-zA-Z0-9_-])/i.test(decSkeleton)) {
      return true;
    }
    const compounds = decSkeleton.split(/[\s>+~]+/).filter(Boolean);
    const rawCompounds = skeleton.split(/[\s>+~]+/).filter(Boolean);
    if (compounds.length === 0) return true;
    const subject = compounds[compounds.length - 1];
    const rawSubject = rawCompounds[rawCompounds.length - 1] || "";
    if (/^(?:[a-zA-Z0-9_-]*\s*\|\s*)?(?:\*|\\0*2[aA]\s?)/.test(rawSubject)) {
      return true;
    }
    if (/^(?:[a-zA-Z0-9_-]*\|)?(?:html|body)(?=$|[.#:\[])/i.test(subject)) {
      return true;
    }
    if (/(?:^|[^a-zA-Z0-9_-]):root(?![a-zA-Z0-9_-])/i.test(subject)) {
      return true;
    }
    if (/(?:^|[^a-zA-Z0-9_-]):not\(\)/i.test(subject)) {
      const strippedSubject = subject
        .replace(/^(?:[a-zA-Z0-9_-]*\|)/, "")
        .replace(/:{1,2}[a-zA-Z_-]+(?:\(\))?/g, "")
        .trim();
      if (!strippedSubject || strippedSubject === "*") {
        return true;
      }
    }
  }
  return false;
}

function teAppendOverrideHostGuard(branch) {
  const m = /(\s*(?:::[a-zA-Z0-9_-]+(?:\([^()]*\))?|:(?:before|after|first-line|first-letter)(?![a-zA-Z0-9_-]))(?:::[a-zA-Z0-9_-]+(?:\([^()]*\))?|:[a-zA-Z0-9_-]+(?:\([^()]*\))?)*)$/i.exec(branch);
  return m ? `${branch.slice(0, m.index)}${TE_OVERRIDE_HOST_GUARD}${m[1]}` : `${branch}${TE_OVERRIDE_HOST_GUARD}`;
}

function teNormalizeElementOverrides(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const hex3Re = /^#([0-9a-fA-F]{3})$/;
  const rgbFnRe = /^rgba?\(\s*(?:\d{1,3}%?(?:\s*,\s*|\s+)){2}\d{1,3}%?(?:\s*(?:,|\/)\s*(?:0?\.\d+|1(?:\.0+)?|0|\d{1,3}%))?\s*\)$/i;
  const hexOrRgba = (v) => {
    if (typeof v !== "string") return "";
    const s = v.trim();
    if (TE_HEX_RE.test(s)) return s.toLowerCase();
    const m3 = hex3Re.exec(s);
    if (m3) {
      const h = m3[1].toLowerCase();
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    }
    if (rgbFnRe.test(s)) return s;
    return "";
  };
  const hasNum = (v) => v !== "" && v !== null && v !== undefined && Number.isFinite(Number(v));
  const decodeCssEscapesForCheck = (s) =>
    s.replace(/\\([0-9a-fA-F]{1,6})[\t\n\f\r ]?|\\(.)/g, (_, hex, ch) => {
      if (ch !== undefined) return ch;
      const cp = parseInt(hex, 16);
      if (!Number.isFinite(cp) || cp === 0 || cp > 0x10ffff) return "\ufffd";
      try { return String.fromCodePoint(cp); } catch (_e) { return "\ufffd"; }
    });
  for (let i = 0; i < raw.length && out.length < 80; i += 1) {
    const it = raw[i];
    if (!it || typeof it !== "object") continue;
    const selector = typeof it.selector === "string" ? it.selector.trim().slice(0, 1600) : "";
    if (!selector || /[\r\n\f\0{}<;]|\/\*/.test(selector) || /(?:^|[^\\])(?:\\\\)*\\(?:$|[\x00-\x1f\x7f])/.test(selector) || /url\s*\(|expression\s*\(|@import/i.test(selector) || /url\s*\(|expression\s*\(|@import/i.test(decodeCssEscapesForCheck(selector)) || !teHasBalancedSelectorDelimiters(selector) || teIsForbiddenOverrideSelector(selector, decodeCssEscapesForCheck, 0)) continue;
    const st = it.styles && typeof it.styles === "object" ? it.styles : {};
    const validScope = it.scope === "similar" || it.scope === "group" ? it.scope : "exact";
    const validAlign = st.align === "left" || st.align === "center" || st.align === "right" ? st.align : "";
    const validShadow =
      st.shadow === "none" || st.shadow === "soft" || st.shadow === "medium" || st.shadow === "deep"
        ? st.shadow
        : "";
    out.push({
      id: typeof it.id === "string" && it.id ? it.id.slice(0, 64) : "ov-" + i,
      name: typeof it.name === "string" ? it.name.trim().slice(0, 80) : selector.slice(0, 48),
      selector,
      zone: typeof it.zone === "string" ? it.zone.trim().slice(0, 48) : "",
      scope: validScope,
      enabled: it.enabled !== false,
      styles: {
        fontFamily: typeof st.fontFamily === "string" ? st.fontFamily.trim().slice(0, 64) : "",
        fontFamilyCustom: teSanitizeCustomFontName(st.fontFamilyCustom),
        fontSize: hasNum(st.fontSize) && Number(st.fontSize) > 0 ? Math.round(teClamp(st.fontSize, 8, 64, 0)) : 0,
        fontWeight: hasNum(st.fontWeight) && Number(st.fontWeight) > 0 ? Math.round(teClamp(st.fontWeight, 300, 900, 0)) : 0,
        lineHeight: hasNum(st.lineHeight) && Number(st.lineHeight) > 0 ? Math.round(teClamp(st.lineHeight, 1.0, 2.4, 0) * 100) / 100 : 0,
        color: hexOrRgba(st.color),
        bgColor: hexOrRgba(st.bgColor),
        bgOpacity: hasNum(st.bgOpacity) ? Math.round(teClamp(st.bgOpacity, 0, 100, 100)) : 100,
        opacity: hasNum(st.opacity) && Number(st.opacity) >= 0 ? Math.round(teClamp(st.opacity, 0, 100, -1)) : -1,
        borderColor: hexOrRgba(st.borderColor),
        borderWidth: hasNum(st.borderWidth) && Number(st.borderWidth) >= 0 ? Math.round(teClamp(st.borderWidth, 0, 8, -1)) : -1,
        borderRadius: hasNum(st.borderRadius) && Number(st.borderRadius) >= 0 ? Math.round(teClamp(st.borderRadius, 0, 64, -1)) : -1,
        padding: hasNum(st.padding) && Number(st.padding) >= 0 ? Math.round(teClamp(st.padding, 0, 64, -1)) : -1,
        paddingY: hasNum(st.paddingY) && Number(st.paddingY) >= 0 ? Math.round(teClamp(st.paddingY, 0, 64, -1)) : -1,
        paddingX: hasNum(st.paddingX) && Number(st.paddingX) >= 0 ? Math.round(teClamp(st.paddingX, 0, 64, -1)) : -1,
        offsetX: hasNum(st.offsetX) ? Math.round(teClamp(st.offsetX, -800, 800, 0)) : 0,
        offsetY: hasNum(st.offsetY) ? Math.round(teClamp(st.offsetY, -800, 800, 0)) : 0,
        align: validAlign,
        width: hasNum(st.width) && Number(st.width) > 0 ? Math.round(teClamp(st.width, 24, 1800, 0)) : 0,
        minHeight: hasNum(st.minHeight) && Number(st.minHeight) > 0 ? Math.round(teClamp(st.minHeight, 16, 800, 0)) : 0,
        backdropBlur: hasNum(st.backdropBlur) && Number(st.backdropBlur) >= 0 ? Math.round(teClamp(st.backdropBlur, 0, 40, -1)) : -1,
        shadow: validShadow,
        accentColor: hexOrRgba(st.accentColor),
        barColor: hexOrRgba(st.barColor),
        barSecondaryColor: hexOrRgba(st.barSecondaryColor),
        barTrackColor: hexOrRgba(st.barTrackColor),
        ringColor: hexOrRgba(st.ringColor),
        scale: hasNum(st.scale) && Number(st.scale) > 0 ? Math.round(teClamp(st.scale, 0.75, 1.35, 0) * 100) / 100 : 0,
        hidden: Boolean(st.hidden),
      },
    });
  }
  return out;
}

function teSplitTopLevelCommas(sel) {
  const out = [];
  let cur = "";
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote = "";
  for (let i = 0; i < sel.length; i += 1) {
    const ch = sel[i];
    if (ch === "\\" && i + 1 < sel.length) {
      cur += ch + sel[i + 1];
      i += 1;
      continue;
    }
    if (quote) {
      cur += ch;
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === "(") parenDepth += 1;
    else if (ch === ")" && parenDepth > 0) parenDepth -= 1;
    else if (ch === "[") bracketDepth += 1;
    else if (ch === "]" && bracketDepth > 0) bracketDepth -= 1;
    if (ch === "," && parenDepth === 0 && bracketDepth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function teBoostOverrideSelector(rawSel) {
  const boostPrefix = ":not(#_rx1):not(#_rx2):not(#_rx3):not(#_rx4)";
  const branches = teSplitTopLevelCommas(String(rawSel || "").trim());
  if (branches.length === 0) return rawSel;
  return branches.map((b) => {
    if (/^(?:html|:root)(?=[\s.:#[>+~]|$)/i.test(b)) {
      return b.replace(/^(html|:root)/i, `$1${boostPrefix}`);
    }
    return `html${boostPrefix} ${b}`;
  }).join(",\n");
}

function teBuildElementOverridesCss(overrides, paused, cfg) {
  if (paused || !Array.isArray(overrides) || overrides.length === 0) return "";
  const safeOverrides = teNormalizeElementOverrides(overrides);
  if (safeOverrides.length === 0) return "";
  const usCfg = cfg && cfg.uiStyle ? cfg.uiStyle : null;
  const isClaudeSplit = Boolean(usCfg && (usCfg.composer === "claude-code" || (usCfg.composer === "preset" && usCfg.preset === "claude-code")));
  const blocks = [];
  for (let i = 0; i < safeOverrides.length; i += 1) {
    const ov = safeOverrides[i];
    if (!ov || ov.enabled === false || !ov.selector) continue;
    const st = ov.styles || {};
    const splitComposerSurface = isClaudeSplit && (ov.zone === "composer" || ov.selector.trim() === '[data-rudex-theme-composer="1"]') && !st.hidden;
    const outerDecls = [];
    const surfaceDecls = [];
    const targetSurface = splitComposerSurface ? surfaceDecls : outerDecls;
    const accentHex = teValidHex(st.accentColor, "");
    const barHex = teValidHex(st.barColor, "");
    const barSecHex = teValidHex(st.barSecondaryColor, "");
    const barTrackHex = teValidHex(st.barTrackColor, "");
    const ringHex = teValidHex(st.ringColor, "");
    const hasBlurRaw = st.backdropBlur !== "" && st.backdropBlur !== null && st.backdropBlur !== undefined && Number.isFinite(Number(st.backdropBlur)) && Number(st.backdropBlur) >= 0;
    const effBlur = hasBlurRaw ? Math.round(teClamp(st.backdropBlur, 0, 40, 0)) : -1;
    const rawScale = Number(st.scale);
    const effScale = Number.isFinite(rawScale) && rawScale > 0 ? Math.round(teClamp(rawScale, 0.75, 1.35, 0) * 100) / 100 : 0;
    const shadowKey = st.shadow === "none" || st.shadow === "soft" || st.shadow === "medium" || st.shadow === "deep" ? st.shadow : "";
    const selBranches = teSplitTopLevelCommas(ov.selector);
    const guardedBranches = selBranches.map(teAppendOverrideHostGuard);
    if (st.hidden) {
      for (let hi = 0; hi < TE_HARD_HIDE_DECLS.length; hi += 1) {
        outerDecls.push(TE_HARD_HIDE_DECLS[hi]);
      }
    } else {
      const fStack = st.fontFamily ? teResolveFontStack("ui", st.fontFamily, st.fontFamilyCustom) : "";
      if (fStack) outerDecls.push(`font-family: ${fStack} !important;`);
      if (st.fontSize > 0) outerDecls.push(`font-size: ${st.fontSize}px !important;`);
      if (st.fontWeight > 0) outerDecls.push(`font-weight: ${st.fontWeight} !important;`);
      if (st.lineHeight > 0) outerDecls.push(`line-height: ${st.lineHeight} !important;`);
      if (st.color) outerDecls.push(`color: ${st.color} !important;`);
      if (accentHex) {
        outerDecls.push(
          `--primary: ${accentHex} !important;`,
          `--accent-color: ${accentHex} !important;`,
          `accent-color: ${accentHex} !important;`
        );
      }
      if (st.bgOpacity === 0) {
        // 0% bg opacity strips fill/blur/shadow, preserves child contrast
        targetSurface.push("background: transparent !important;");
        targetSurface.push("background-color: transparent !important;");
        targetSurface.push("background-image: none !important;");
        targetSurface.push("backdrop-filter: none !important;");
        targetSurface.push("-webkit-backdrop-filter: none !important;");
        targetSurface.push("box-shadow: none !important;");
      } else if (st.bgColor) {
        const bgVal = st.bgOpacity < 100
          ? (TE_HEX_RE.test(st.bgColor)
              ? teHexToRgba(st.bgColor, st.bgOpacity)
              : `color-mix(in srgb, ${st.bgColor} ${st.bgOpacity}%, transparent)`)
          : st.bgColor;
        targetSurface.push(`background: ${bgVal} !important;`);
        targetSurface.push(`background-color: ${bgVal} !important;`);
        targetSurface.push("background-image: none !important;");
      }
      if (effBlur > 0) {
        targetSurface.push(
          `backdrop-filter: blur(${effBlur}px) saturate(1.25) !important;`,
          `-webkit-backdrop-filter: blur(${effBlur}px) saturate(1.25) !important;`
        );
      } else if (effBlur === 0 && st.bgOpacity !== 0) {
        targetSurface.push(
          "backdrop-filter: none !important;",
          "-webkit-backdrop-filter: none !important;"
        );
      }
      if (st.bgOpacity !== 0) {
        if (shadowKey === "none") {
          targetSurface.push("box-shadow: none !important;");
        } else if (shadowKey === "soft") {
          targetSurface.push("box-shadow: 0 4px 16px -4px rgba(0, 0, 0, 0.22), 0 1px 3px rgba(0, 0, 0, 0.12) !important;");
        } else if (shadowKey === "medium") {
          targetSurface.push("box-shadow: 0 12px 32px -8px rgba(0, 0, 0, 0.38), 0 3px 10px -3px rgba(0, 0, 0, 0.20), inset 0 1px 0 rgba(255, 255, 255, 0.08) !important;");
        } else if (shadowKey === "deep") {
          targetSurface.push("box-shadow: 0 24px 56px -12px rgba(0, 0, 0, 0.58), 0 8px 22px -6px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.10) !important;");
        }
      }
      if (st.opacity >= 0 && st.opacity <= 100) {
        outerDecls.push(`opacity: ${(st.opacity / 100).toFixed(2)} !important;`);
      }
      if (st.borderColor && st.borderWidth >= 0) {
        targetSurface.push(st.borderWidth === 0 ? "border: none !important;" : `border: ${st.borderWidth}px solid ${st.borderColor} !important;`);
      } else if (st.borderColor) {
        targetSurface.push(`border-color: ${st.borderColor} !important;`);
      } else if (st.borderWidth === 0) {
        targetSurface.push("border: none !important;");
      } else if (st.borderWidth > 0) {
        targetSurface.push(`border-width: ${st.borderWidth}px !important; border-style: solid !important;`);
      } else if (accentHex) {
        targetSurface.push(`border-color: color-mix(in srgb, ${accentHex} 42%, transparent) !important;`);
      }
      if (st.borderRadius >= 0) targetSurface.push(`border-radius: ${st.borderRadius}px !important;`);
      if (st.paddingY >= 0 || st.paddingX >= 0) {
        if (st.padding >= 0 && (st.paddingY < 0 || st.paddingX < 0)) {
          targetSurface.push(`padding: ${st.padding}px !important;`);
        }
        if (st.paddingY >= 0) {
          targetSurface.push(`padding-top: ${st.paddingY}px !important;`, `padding-bottom: ${st.paddingY}px !important;`);
        }
        if (st.paddingX >= 0) {
          targetSurface.push(`padding-left: ${st.paddingX}px !important;`, `padding-right: ${st.paddingX}px !important;`);
        }
      } else if (st.padding >= 0) {
        targetSurface.push(`padding: ${st.padding}px !important;`);
      }
      if (st.width > 0) {
        // Auto-center dedicated chat/composer zones unless alignment set
        const shouldCenter = !st.align && (ov.zone === "composer" || ov.zone === "agent-reply" || ov.zone === "user-bubble");
        outerDecls.push(`width: ${st.width}px !important; max-width: min(100%, ${st.width}px) !important;${shouldCenter ? " margin-inline: auto !important;" : ""}`);
      }
      if (st.minHeight > 0) targetSurface.push(`min-height: ${st.minHeight}px !important;`);
      if (st.align === "left") {
        outerDecls.push("margin-left: 0 !important;", "margin-right: auto !important;", "align-self: flex-start !important;", "justify-self: start !important;");
      } else if (st.align === "center") {
        outerDecls.push("margin-inline: auto !important;", "align-self: center !important;", "justify-self: center !important;");
      } else if (st.align === "right") {
        outerDecls.push("margin-left: auto !important;", "margin-right: 0 !important;", "align-self: flex-end !important;", "justify-self: end !important;");
      }
      if (effScale >= 0.75 && effScale <= 1.35 && effScale !== 1) {
        outerDecls.push(`zoom: ${effScale} !important;`);
      }
      if ((st.offsetX && st.offsetX !== 0) || (st.offsetY && st.offsetY !== 0)) {
        outerDecls.push(`translate: ${st.offsetX || 0}px ${st.offsetY || 0}px !important;`);
        const hasInlineLeaf = selBranches.some((b) => /(?:^|[\s>+~])(?:span|a|label|small|strong|em|b|i)(?:[:.[\s]|$)/i.test(b.trim().split(/[\s>+~]+/).pop() || ""));
        if (hasInlineLeaf) {
          outerDecls.push("display: inline-block;");
        }
      }
    }
    if (outerDecls.length > 0) {
      blocks.push(`${teBoostOverrideSelector(guardedBranches.join(", "))} {\n  ${outerDecls.join("\n  ")}\n}`);
    }
    if (splitComposerSurface && surfaceDecls.length > 0) {
      const innerSel = guardedBranches
        .map((b) => `${b} [data-rudex-comp-input-row="1"]${TE_OVERRIDE_HOST_GUARD}`)
        .join(", ");
      blocks.push(`${teBoostOverrideSelector(innerSel)} {\n  ${surfaceDecls.join("\n  ")}\n}`);
    }
    if (!st.hidden && accentHex) {
      const focusSel = guardedBranches
        .map((b) => `${b}:focus-visible, ${b}:focus-within`)
        .join(", ");
      blocks.push(`${teBoostOverrideSelector(focusSel)} {\n  border-color: color-mix(in srgb, ${accentHex} 62%, transparent) !important;\n  outline-color: color-mix(in srgb, ${accentHex} 68%, transparent) !important;\n}`);
    }
    if (!st.hidden && barHex) {
      const barSel = guardedBranches
        .map((b) => `${b} [role="img"] > div:first-child${TE_OVERRIDE_HOST_GUARD}, ${b} dl > span:first-of-type${TE_OVERRIDE_HOST_GUARD}`)
        .join(", ");
      blocks.push(`${teBoostOverrideSelector(barSel)} {\n  background-color: ${barHex} !important;\n}`);
    }
    if (!st.hidden && barSecHex) {
      const barSecSel = guardedBranches
        .map((b) => `${b} [role="img"] > div:nth-child(2)${TE_OVERRIDE_HOST_GUARD}, ${b} dl > span:nth-of-type(2)${TE_OVERRIDE_HOST_GUARD}`)
        .join(", ");
      blocks.push(`${teBoostOverrideSelector(barSecSel)} {\n  background-color: ${barSecHex} !important;\n}`);
    }
    if (!st.hidden && barTrackHex) {
      const barTrackSel = guardedBranches
        .map((b) => `${b} [role="img"]${TE_OVERRIDE_HOST_GUARD}, ${b} dl > span:nth-of-type(3)${TE_OVERRIDE_HOST_GUARD}`)
        .join(", ");
      blocks.push(`${teBoostOverrideSelector(barTrackSel)} {\n  background-color: ${barTrackHex} !important;\n}`);
    }
    if (!st.hidden && ringHex) {
      const ringSel = guardedBranches
        .map((b) => `${b}:is(circle[data-testid="quota-progress-circle"]), ${b} circle[data-testid="quota-progress-circle"]${TE_OVERRIDE_HOST_GUARD}, ${b} svg circle:last-of-type:not([class*="opacity-25"])${TE_OVERRIDE_HOST_GUARD}`)
        .join(", ");
      blocks.push(`${teBoostOverrideSelector(ringSel)} {\n  stroke: ${ringHex} !important;\n}`);
    }
    if (!st.hidden && (st.fontFamily || st.fontSize > 0 || st.fontWeight > 0 || st.lineHeight > 0 || st.color)) {
      const subDecls = [];
      const fStack = st.fontFamily ? teResolveFontStack("ui", st.fontFamily, st.fontFamilyCustom) : "";
      if (fStack) subDecls.push(`font-family: ${fStack} !important;`);
      if (st.fontWeight > 0) subDecls.push(`font-weight: ${st.fontWeight} !important;`);
      if (st.lineHeight > 0) subDecls.push(`line-height: ${st.lineHeight} !important;`);
      if (st.color) subDecls.push(`color: ${st.color} !important;`);
      const svgGuard = ':not([data-testid="quota-progress-circle"]):not(circle)';
      const codeIconGuard = ':not(code):not(pre):not(code *):not(pre *):not([class*="codicon"])';
      if (subDecls.length > 0) {
        const descSel = guardedBranches
          .map((b) => `${b} :where(span, p, div, label, h1, h2, h3, h4, h5, h6, li, strong, small, button, a, svg)${codeIconGuard}${svgGuard}${TE_OVERRIDE_HOST_GUARD}`)
          .join(", ");
        blocks.push(`${teBoostOverrideSelector(descSel)} {\n  ${subDecls.join("\n  ")}\n}`);
      }
      if (st.fontSize > 0) {
        const sizeDescSel = guardedBranches
          .map((b) => `${b} :where(span, p, div, label, li, strong, small, button, a)${codeIconGuard}${TE_OVERRIDE_HOST_GUARD}`)
          .join(", ");
        blocks.push(`${teBoostOverrideSelector(sizeDescSel)} {\n  font-size: inherit !important;\n}`);
      }
    }
  }
  return blocks.join("\n");
}

function teNormalizeHiddenElements(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (let i = 0; i < TE_HIDDEN_ELEMENT_KEYS.length; i += 1) {
    const k = TE_HIDDEN_ELEMENT_KEYS[i];
    out[k] = src[k] === true;
  }
  return out;
}

function teHasHiddenElements(cfg) {
  const he = cfg && cfg.hiddenElements && typeof cfg.hiddenElements === "object" ? cfg.hiddenElements : null;
  if (!he) return false;
  for (let i = 0; i < TE_HIDDEN_ELEMENT_KEYS.length; i += 1) {
    if (he[TE_HIDDEN_ELEMENT_KEYS[i]] === true) return true;
  }
  return false;
}

function teGetActiveHiddenSelectors(cfg) {
  const list = [];
  const he = cfg && cfg.hiddenElements && typeof cfg.hiddenElements === "object" ? cfg.hiddenElements : null;
  if (he) {
    for (let i = 0; i < TE_HIDDEN_ELEMENT_KEYS.length; i += 1) {
      const k = TE_HIDDEN_ELEMENT_KEYS[i];
      if (he[k] === true && TE_HIDDEN_ELEMENT_SELECTORS[k]) {
        const branches = teSplitTopLevelCommas(TE_HIDDEN_ELEMENT_SELECTORS[k]);
        for (let b = 0; b < branches.length; b += 1) {
          if (branches[b]) list.push(branches[b]);
        }
      }
    }
  }
  if (cfg && !cfg.overridesPaused && Array.isArray(cfg.elementOverrides)) {
    for (let i = 0; i < cfg.elementOverrides.length; i += 1) {
      const ov = cfg.elementOverrides[i];
      if (!ov || ov.enabled === false || !ov.selector || !ov.styles || ov.styles.hidden !== true) continue;
      const branches = teSplitTopLevelCommas(ov.selector);
      for (let b = 0; b < branches.length; b += 1) {
        if (branches[b]) list.push(branches[b]);
      }
    }
  }
  return list;
}

function teBuildHiddenElementsCss(rawHidden) {
  const he = teNormalizeHiddenElements(rawHidden);
  const branches = [];
  for (let i = 0; i < TE_HIDDEN_ELEMENT_KEYS.length; i += 1) {
    const k = TE_HIDDEN_ELEMENT_KEYS[i];
    if (he[k] !== true) continue;
    const rawSel = TE_HIDDEN_ELEMENT_SELECTORS[k];
    if (!rawSel) continue;
    const parts = teSplitTopLevelCommas(rawSel);
    for (let p = 0; p < parts.length; p += 1) {
      branches.push(`${parts[p]}:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg)`);
    }
  }
  if (branches.length === 0) return "";
  const boosted = teBoostOverrideSelector(branches.join(", "));
  const body = TE_HARD_HIDE_DECLS.join("\n  ");
  return `${boosted} {\n  ${body}\n}\n[data-rudex-hard-hidden="1"]:not(html):not(body):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg):not(#rudex-bg *) {\n  ${body}\n}`;
}

function teClamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function teValidHex(val, fallback) {
  return typeof val === "string" && TE_HEX_RE.test(val.trim()) ? val.trim().toLowerCase() : fallback;
}

function teFindThemePreset(id) {
  for (let i = 0; i < THEME_PRESETS.length; i += 1) {
    if (THEME_PRESETS[i].id === id) return THEME_PRESETS[i];
  }
  return null;
}

function teFindGradientPreset(id) {
  for (let i = 0; i < GRADIENT_PRESETS.length; i += 1) {
    if (GRADIENT_PRESETS[i].id === id) return GRADIENT_PRESETS[i];
  }
  return null;
}

function teFindFont(group, id) {
  const list = FONT_PRESETS[group] || [];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].id === id) return list[i];
  }
  return list[0] || { id: "system", stack: "", googleQuery: "" };
}

function teBuildWebFontUrl(rawOrNormalized) {
  const cfg = rawOrNormalized && rawOrNormalized.typography ? rawOrNormalized : normalizeAppearance(rawOrNormalized);
  const ty = cfg.typography || DEFAULT_APPEARANCE.typography;
  const parts = [];
  const seen = new Set();
  const pushQuery = (q) => {
    if (!q || typeof q !== "string") return;
    const items = q.split("&");
    for (let i = 0; i < items.length; i += 1) {
      const tok = items[i].trim();
      if (tok && !seen.has(tok)) {
        seen.add(tok);
        parts.push(tok);
      }
    }
  };
  const slotDefs = [
    ["ui", ty.uiFont],
    ["mono", ty.monoFont],
    ["ui", ty.inputFont],
    ["ui", ty.userMsgFont],
    ["ui", ty.agentFont],
    ["ui", ty.thinkingFont],
  ];
  for (let i = 0; i < slotDefs.length; i += 1) {
    const f = teFindFontAny(slotDefs[i][0], slotDefs[i][1]);
    if (f && f.googleQuery) pushQuery(f.googleQuery);
  }
  const ovs = !cfg.overridesPaused && Array.isArray(cfg.elementOverrides) ? cfg.elementOverrides : [];
  for (let i = 0; i < ovs.length; i += 1) {
    const ov = ovs[i];
    if (ov && ov.enabled !== false && ov.styles && ov.styles.fontFamily) {
      const f = teFindFontAny("ui", ov.styles.fontFamily);
      if (f && f.googleQuery) pushQuery(f.googleQuery);
    }
  }
  if (parts.length === 0) return "";
  return `https://fonts.googleapis.com/css2?${parts.join("&")}&display=swap`;
}

function teHexToRgb(hex) {
  const h = teValidHex(hex, "#131316").slice(1);
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

function teHexToRgba(hex, alphaPct) {
  const { r, g, b } = teHexToRgb(hex);
  const a = Math.round(teClamp(alphaPct, 0, 100, 80)) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function teGetYiq(hex) {
  const { r, g, b } = teHexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000;
}

function teRelativeLuminance(hex) {
  const { r, g, b } = teHexToRgb(hex);
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function tePickContrastFg(bgHex, darkFg, lightFg) {
  const dk = darkFg || "#111216";
  const lt = lightFg || "#ffffff";
  const lb = teRelativeLuminance(bgHex);
  const contrastRatio = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return contrastRatio(lb, teRelativeLuminance(dk)) > contrastRatio(lb, teRelativeLuminance(lt)) ? dk : lt;
}

// Keep the preset's softer ink when it is legible. In the mid-tone gap
// use the higher-contrast black/white endpoint for small text and toggles.
function teButtonInk(bg, preferredDark = "#111216") {
  const ink = tePickContrastFg(bg, preferredDark, "#ffffff");
  const a = teRelativeLuminance(bg);
  const b = teRelativeLuminance(ink);
  if ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5) return ink;
  return tePickContrastFg(bg, "#000000", "#ffffff");
}

function teIsLightColor(hex) {
  return teGetYiq(hex) > 145;
}

function teMixHex(hexA, hexB, ratio) {
  const a = teHexToRgb(hexA);
  const b = teHexToRgb(hexB);
  const t = teClamp(ratio, 0, 1, 0.5);
  const r = Math.round(a.r + (b.r - a.r) * t);
  const g = Math.round(a.g + (b.g - a.g) * t);
  const bl = Math.round(a.b + (b.b - a.b) * t);
  const toHex = (n) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

function teValidMediaUrl(raw) {
  if (typeof raw !== "string") return "";
  const s = raw.trim();
  if (!s || s.length > 240) return "";
  const isSafeLocalFile = (filePart) => (
    Boolean(filePart) &&
    !/[\s"'<>()\\/?#]/.test(filePart) &&
    !filePart.includes("..") &&
    !/%2e|%2f|%5c/i.test(filePart)
  );
  if (s.startsWith("rudex-media://local/")) {
    const filePart = s.slice("rudex-media://local/".length);
    if (!isSafeLocalFile(filePart)) return "";
    const mapped = "agy-media://local/" + filePart;
    return mapped.length <= 240 ? mapped : "";
  }
  if (s.startsWith("agy-media://local/")) {
    const filePart = s.slice("agy-media://local/".length);
    return isSafeLocalFile(filePart) ? s : "";
  }
  if (s.startsWith("blob:") && !/^blob:file:/i.test(s) && !/[\s"'<>()\\]/.test(s)) return s;
  return "";
}

function teParseCssAlpha(rawAlpha) {
  const s = String(rawAlpha || "").trim();
  if (!s) return 1;
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return 1;
  return s.endsWith("%") ? n / 100 : n;
}

function teParseColorIsLight(rawColor) {
  const s = String(rawColor || "").trim().toLowerCase();
  if (!s || s === "transparent" || s === "none" || s === "initial" || s === "inherit") {
    return null;
  }

  const hexM = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (hexM) {
    const h = hexM[1];
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 1;
    if (h.length === 3 || h.length === 4) {
      r = parseInt(h[0] + h[0], 16);
      g = parseInt(h[1] + h[1], 16);
      b = parseInt(h[2] + h[2], 16);
      if (h.length === 4) a = parseInt(h[3] + h[3], 16) / 255;
    } else {
      r = parseInt(h.slice(0, 2), 16);
      g = parseInt(h.slice(2, 4), 16);
      b = parseInt(h.slice(4, 6), 16);
      if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255;
    }
    if (a <= 0.05) return null;
    return (r * 299 + g * 587 + b * 114) / 1000 > 145;
  }

  const rgbM = /^rgba?\(\s*([^)]+)\s*\)$/i.exec(s);
  if (rgbM) {
    const slashParts = rgbM[1].split("/");
    if (slashParts.length > 1 && teParseCssAlpha(slashParts[1]) <= 0.05) {
      return null;
    }
    const comps = slashParts[0].trim().split(/[\s,]+/);
    if (comps.length < 3) return null;
    if (slashParts.length === 1 && comps.length >= 4 && teParseCssAlpha(comps[3]) <= 0.05) {
      return null;
    }
    const parseChannel = (tok) => {
      const n = parseFloat(tok);
      if (!Number.isFinite(n)) return NaN;
      return tok.endsWith("%") ? n * 2.55 : n;
    };
    const r = parseChannel(comps[0]);
    const g = parseChannel(comps[1]);
    const b = parseChannel(comps[2]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
    return (r * 299 + g * 587 + b * 114) / 1000 > 145;
  }

  const okM = /^okl(?:ch|ab)\(\s*([^)]+)\s*\)$/i.exec(s);
  if (okM) {
    const slashParts = okM[1].split("/");
    if (slashParts.length > 1 && teParseCssAlpha(slashParts[1]) <= 0.05) {
      return null;
    }
    const comps = slashParts[0].trim().split(/[\s,]+/);
    if (!comps[0]) return null;
    const rawL = comps[0] === "none" ? 0 : parseFloat(comps[0]);
    if (!Number.isFinite(rawL)) return null;
    const L = comps[0].endsWith("%") ? rawL / 100 : rawL;
    return L > 0.65;
  }

  const csM = /^color\(\s*(?:srgb|display-p3|srgb-linear)\s+([^)]+)\s*\)$/i.exec(s);
  if (csM) {
    const slashParts = csM[1].split("/");
    if (slashParts.length > 1 && teParseCssAlpha(slashParts[1]) <= 0.05) {
      return null;
    }
    const comps = slashParts[0].trim().split(/[\s,]+/);
    if (comps.length < 3) return null;
    const parseUnit = (tok) => (tok === "none" ? 0 : (tok.endsWith("%") ? parseFloat(tok) / 100 : parseFloat(tok)));
    const r = parseUnit(comps[0]) * 255;
    const g = parseUnit(comps[1]) * 255;
    const b = parseUnit(comps[2]) * 255;
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
    return (r * 299 + g * 587 + b * 114) / 1000 > 145;
  }

  const hslM = /^hsla?\(\s*([^)]+)\s*\)$/i.exec(s);
  if (hslM) {
    const slashParts = hslM[1].split("/");
    if (slashParts.length > 1 && teParseCssAlpha(slashParts[1]) <= 0.05) {
      return null;
    }
    const comps = slashParts[0].trim().split(/[\s,]+/);
    if (comps.length < 3) return null;
    if (slashParts.length === 1 && comps.length >= 4 && teParseCssAlpha(comps[3]) <= 0.05) {
      return null;
    }
    const l = comps[2] === "none" ? 0 : parseFloat(comps[2]);
    if (!Number.isFinite(l)) return null;
    return l > 55;
  }

  return null;
}

function teHasClass(el, cls) {
  if (!el) return false;
  if (el.classList && typeof el.classList.contains === "function") {
    return el.classList.contains(cls);
  }
  if (typeof el.getAttribute === "function") {
    const raw = el.getAttribute("class");
    return typeof raw === "string" && raw.split(/\s+/).includes(cls);
  }
  return false;
}

function teGetAttr(el, name) {
  if (!el || typeof el.getAttribute !== "function") return "";
  const val = el.getAttribute(name);
  return typeof val === "string" ? val : "";
}

function teMatchExplicitThemeToken(rawVal) {
  const v = String(rawVal || "").trim().toLowerCase();
  if (!v) return null;
  if (v === "light" || /(?:^|[-_\s])light$/.test(v)) return true;
  if (v === "dark" || /(?:^|[-_\s])dark$/.test(v)) return false;
  return null;
}

function detectHostIsLight(doc, win) {
  try {
    const htmlEl = doc && doc.documentElement ? doc.documentElement : null;
    const bodyEl = doc && doc.body ? doc.body : null;

    if (htmlEl) {
      const htmlTheme = teMatchExplicitThemeToken(teGetAttr(htmlEl, "data-theme"));
      if (htmlTheme !== null) return htmlTheme;
      const htmlAgy = teMatchExplicitThemeToken(teGetAttr(htmlEl, "data-agy-theme"));
      if (htmlAgy !== null) return htmlAgy;
      if (teHasClass(htmlEl, "light")) return true;
      if (teHasClass(htmlEl, "dark")) return false;
    }

    if (bodyEl) {
      const bodyTheme = teMatchExplicitThemeToken(teGetAttr(bodyEl, "data-theme"));
      if (bodyTheme !== null) return bodyTheme;
      const bodyAgy = teMatchExplicitThemeToken(teGetAttr(bodyEl, "data-agy-theme"));
      if (bodyAgy !== null) return bodyAgy;
      if (teHasClass(bodyEl, "light") || teHasClass(bodyEl, "vscode-light")) {
        return true;
      }
      if (teHasClass(bodyEl, "dark") || teHasClass(bodyEl, "vscode-dark")) {
        return false;
      }
    }

    const targets = [htmlEl, bodyEl];
    for (let i = 0; i < targets.length; i += 1) {
      const el = targets[i];
      if (!el) continue;
      if (win && typeof win.getComputedStyle === "function") {
        const cs = win.getComputedStyle(el);
        if (cs) {
          if (typeof cs.getPropertyValue === "function") {
            const bgVar = teParseColorIsLight(cs.getPropertyValue("--background"));
            if (bgVar !== null) return bgVar;
          }
          const bgCol = teParseColorIsLight(cs.backgroundColor);
          if (bgCol !== null) return bgCol;
        }
      } else if (el.style && el.style.backgroundColor) {
        const inlineCol = teParseColorIsLight(el.style.backgroundColor);
        if (inlineCol !== null) return inlineCol;
      }
    }

    if (win && typeof win.matchMedia === "function") {
      const mq = win.matchMedia("(prefers-color-scheme: light)");
      if (mq && mq.matches) return true;
    }
  } catch (_e) {}
  return false;
}

function teNormalizeUiStyle(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const validPart = (v, fb) =>
    v === "antigravity" || v === "claude-code" || v === "codex" || v === "opencode" ? v : fb;
  const basePreset =
    src.preset === "antigravity" || src.preset === "claude-code" || src.preset === "codex" || src.preset === "opencode"
      ? src.preset
      : "antigravity";
  const composer = validPart(src.composer, basePreset);
  const chat = validPart(src.chat, basePreset);
  const modelSelector = validPart(src.modelSelector, basePreset);
  const preset = composer === chat && chat === modelSelector ? composer : "custom";

  const normZeroOrRange = (val, min, max) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(teClamp(n, min, max, 0));
  };
  const composerShadow =
    src.composerShadow === "none" || src.composerShadow === "soft" || src.composerShadow === "elevated"
      ? src.composerShadow
      : "preset";
  const userBubbleAlign =
    src.userBubbleAlign === "right" || src.userBubbleAlign === "left" || src.userBubbleAlign === "full"
      ? src.userBubbleAlign
      : "preset";
  const agentAccentBar =
    src.agentAccentBar === "on" || src.agentAccentBar === "off"
      ? src.agentAccentBar
      : "preset";
  const modelBtnStyle =
    src.modelBtnStyle === "ghost" ||
    src.modelBtnStyle === "pill" ||
    src.modelBtnStyle === "bordered" ||
    src.modelBtnStyle === "mono"
      ? src.modelBtnStyle
      : "preset";
  const modelMenuDensity =
    src.modelMenuDensity === "compact" || src.modelMenuDensity === "comfortable"
      ? src.modelMenuDensity
      : "preset";

  return {
    preset,
    composer,
    chat,
    modelSelector,
    composerRadius: normZeroOrRange(src.composerRadius, 4, 32),
    composerMaxWidth: normZeroOrRange(src.composerMaxWidth, 560, 1120),
    composerPadY: normZeroOrRange(src.composerPadY, 6, 24),
    composerShadow,
    userBubbleAlign,
    userBubbleMaxWidth: normZeroOrRange(src.userBubbleMaxWidth, 45, 100),
    chatGap: normZeroOrRange(src.chatGap, 4, 28),
    agentAccentBar,
    modelBtnStyle,
    modelMenuDensity,
  };
}

function teHasCustomUiStyle(cfg) {
  const us = cfg && cfg.uiStyle ? cfg.uiStyle : DEFAULT_UI_STYLE;
  return (
    us.composer !== "antigravity" ||
    us.chat !== "antigravity" ||
    us.modelSelector !== "antigravity" ||
    us.composerRadius > 0 ||
    us.composerMaxWidth > 0 ||
    us.composerPadY > 0 ||
    us.composerShadow !== "preset" ||
    us.userBubbleAlign !== "preset" ||
    us.userBubbleMaxWidth > 0 ||
    us.chatGap > 0 ||
    us.agentAccentBar !== "preset" ||
    us.modelBtnStyle !== "preset" ||
    us.modelMenuDensity !== "preset"
  );
}

function teBuildUiStyleCss(cfg, vars, isLight, hasThemeOverride, hasWallpaper, effectiveBlurPxArg) {
  const us = teNormalizeUiStyle(cfg && cfg.uiStyle);
  if (!teHasCustomUiStyle({ uiStyle: us })) return "";

  const effectiveBlurPx = typeof effectiveBlurPxArg === "number" && Number.isFinite(effectiveBlurPxArg)
    ? Math.max(0, Math.round(effectiveBlurPxArg))
    : Math.max(0, Math.round(teClamp(cfg && cfg.glassBlur, 0, 36, 12)));
  const rules = [];
  const fgCol = hasThemeOverride ? vars.fgColor : (isLight ? "#111114" : "#f4f4f6");
  const mutedCol = hasThemeOverride ? vars.mutedColor : (isLight ? "#6e6f78" : "#87888f");
  const noBorders = Boolean(cfg && Number(cfg.borderStrength) === 0);
  const hasCustomBorderColor = Boolean(cfg && cfg.customBorderColor && vars && vars.borderColor);
  const customCorners = teHasCustomCorners(cfg) ? teResolveCornerRadii(cfg) : null;
  const btnRad = (def) => (customCorners ? customCorners.buttons : def);
  const overlayRad = (def) => (customCorners ? customCorners.overlays : def);
  const menuItemRad = (def) => (customCorners ? customCorners.buttons : def);
  const hairline = noBorders
    ? "transparent"
    : (hasCustomBorderColor ? vars.borderColor : (isLight ? "rgba(10, 10, 12, 0.08)" : "rgba(255, 255, 255, 0.085)"));
  const strongBrd = noBorders
    ? "transparent"
    : (hasCustomBorderColor ? vars.borderColor : (isLight ? "rgba(10, 10, 12, 0.14)" : "rgba(255, 255, 255, 0.12)"));
  const hoverBg = isLight ? "rgba(10, 10, 12, 0.05)" : "rgba(255, 255, 255, 0.075)";
  const surfaceSoft = hasThemeOverride
    ? teMixHex(vars.cardBg, isLight ? vars.fgColor : "#ffffff", isLight ? 0.045 : 0.06)
    : (isLight ? "#f4f4f6" : "#16161b");
  const pillHoverBg = hasThemeOverride
    ? teMixHex(surfaceSoft, isLight ? "#000000" : "#ffffff", isLight ? 0.05 : 0.07)
    : (isLight ? "#eaeaf0" : "#1f1f24");

  const resolveStyleAccent = (styleId) => {
    if (hasThemeOverride || cfg.customAccent) return vars.accentColor;
    if (styleId === "opencode") return isLight ? "#c96a38" : "#fab283";
    if (styleId === "codex") return isLight ? "#111114" : "#f4f4f6";
    // Intentional: claude-code composer on native theme inherits Antigravity blue (must not leak #d97757 onto native preset)
    return isLight ? "#2f75c3" : "#2f71e3";
  };

  const composerAccent = resolveStyleAccent(us.composer);
  const chatAccent = resolveStyleAccent(us.chat);
  const modelAccent = resolveStyleAccent(us.modelSelector);
  const compAccentFg = teButtonInk(composerAccent);
  const isGlassPreset = Boolean(cfg && (cfg.presetId === "liquid-glass" || cfg.presetId === "obsidian-glass" || cfg.presetId === "midnight-neon"));

  // === 1. COMPOSER (Message Input — True Structural Platform Layouts) ===
  const editorExcl = ":not(.monaco-editor):not(.monaco-editor *):not(.xterm):not(.xterm *)";
  const compFallbackExcl = `${editorExcl}:not([role="dialog"] *):not([role="alertdialog"] *)`;
  const compSel = `[data-rudex-theme-composer="1"],
form:has(textarea)${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"]))${compFallbackExcl},
form:has([contenteditable="true"])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"]))${compFallbackExcl},
[data-testid="composer"]:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"]))${editorExcl},
.composer-container:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"]))${editorExcl}`;

  const compDecls = [];
  const compFocusDecls = [];
  const compBlocks = [];

  const resolveShadowCss = (mode, defaultMode) => {
    const eff = mode === "preset" ? defaultMode : mode;
    if (eff === "none") return "none";
    if (eff === "soft") {
      return isLight
        ? "0 2px 12px rgba(24, 24, 27, 0.07)"
        : "0 2px 16px rgba(0, 0, 0, 0.24)";
    }
    if (eff === "elevated") {
      return isLight
        ? "0 10px 30px -6px rgba(15, 23, 42, 0.13), 0 1px 3px rgba(15, 23, 42, 0.05)"
        : "0 14px 36px -6px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.04)";
    }
    return "";
  };

  const cornerComposerRad = teHasCustomCorners(cfg) ? teResolveCornerRadii(cfg).composer : null;

  if (us.composer === "claude-code") {
    // Authentic Claude Code 2026 Split Layout:
    // Top: crisp bordered Reply box (single-line or clean multiline scroll) with return arrow (↵) inside right edge
    // Bottom (outside box, on canvas): + & mic on left, quiet borderless Model + Mode text on right
    const cRad = us.composerRadius > 0 ? us.composerRadius : (cornerComposerRad !== null ? cornerComposerRad : 14);
    const padY = us.composerPadY >= 6 ? us.composerPadY : 9;
    const tyInputSz = cfg && cfg.typography && Number(cfg.typography.inputFontSize) > 0 ? Number(cfg.typography.inputFontSize) : 0;
    const linePx = tyInputSz > 16 ? Math.round(tyInputSz * 1.5) : 24;
    const boxH = padY * 2 + 2 + linePx;
    const idleArrowBottom = Math.max(9, Math.round((padY * 2 + linePx - 16) / 2));
    const sendFallbackTop = Math.max(6, Math.round((boxH - 28) / 2));
    const baseCardHex = hasThemeOverride ? vars.cardBg : (isLight ? "#ffffff" : "#131317");
    const canvasYiq = hasThemeOverride ? teGetYiq(vars.canvasBg) : (isLight ? 245 : 10);
    const cardYiq = teGetYiq(baseCardHex);
    const liftedCardHex = hasThemeOverride && Math.abs(cardYiq - canvasYiq) < 14
      ? teMixHex(baseCardHex, isLight ? "#000000" : "#ffffff", isLight ? 0.03 : 0.045)
      : baseCardHex;
    const cBg = hasWallpaper
      ? teHexToRgba(liftedCardHex, Math.min(94, Math.max(78, (cfg && cfg.glassOpacity) || 86)))
      : (isGlassPreset ? teHexToRgba(liftedCardHex, Math.min(82, Math.max(52, (cfg && cfg.glassOpacity) || 64))) : liftedCardHex);
    const stripBg = hasWallpaper
      ? teHexToRgba(liftedCardHex, Math.min(90, Math.max(74, ((cfg && cfg.glassOpacity) || 86) - 6)))
      : "transparent";
    const stripBrd = isLight ? "rgba(10, 10, 12, 0.10)" : "rgba(255, 255, 255, 0.095)";
    const stripBlurPx = hasWallpaper ? Math.max(10, effectiveBlurPx || 12) : 0;
    const toolbarIconCol = hasWallpaper
      ? `color-mix(in srgb, ${fgCol} ${isLight ? "76%" : "82%"}, ${mutedCol})`
      : mutedCol;
    const cBrd = noBorders
      ? "transparent"
      : (hasCustomBorderColor
          ? vars.borderColor
          : (hasThemeOverride
              ? `color-mix(in srgb, ${fgCol} ${isLight ? "14%" : "15%"}, ${vars.borderColor})`
              : (isLight ? "rgba(10, 10, 12, 0.12)" : "rgba(255, 255, 255, 0.095)")));
    const effShadow = resolveShadowCss(us.composerShadow, "none");
    const ccSendIconMask = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='9 10 4 15 9 20'/%3E%3Cpath d='M20 4v7a4 4 0 0 1-4 4H4'/%3E%3C/svg%3E")`;
    const ccVoiceAuto = 'button:where([aria-label*="voice mode" i], [aria-label*="live voice" i], [aria-label*="голосов" i], [title*="voice mode" i], [title*="голосов" i], [data-testid*="voice" i]):not([data-rudex-comp-mic-active="1"]):not([aria-pressed="true"]):not([hidden]):not(.hidden):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg)';
    const ccSendAuto = 'button:where([type="submit"], .agy-send-button, [data-testid="send-button"], [data-testid="send-button-loading"], [data-testid="input-send-button"], [data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"], [aria-label*="send" i], [aria-label*="отправ" i]):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]):not([data-rudex-comp-plus="1"]):not([aria-label*="voice" i]):not([aria-label*="голосов" i]):not(#rudex-studio-host):not(#rudex-studio-host *)';

    compDecls.push(
      `position: relative !important;`,
      `background: transparent !important;`,
      `background-color: transparent !important;`,
      `background-image: none !important;`,
      `border: none !important;`,
      `box-shadow: none !important;`,
      `padding: 0 !important;`,
      `border-radius: 0 !important;`,
      `backdrop-filter: none !important;`,
      `-webkit-backdrop-filter: none !important;`,
      `overflow: visible !important;`
    );
    if (us.composerMaxWidth >= 560) {
      compDecls.push(`max-width: min(100%, ${us.composerMaxWidth}px) !important;`, `width: 100%;`, `margin-inline: auto !important;`);
    }

    compBlocks.push(`
[data-rudex-theme-composer="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg),
[data-rudex-theme-composer="1"] [data-rudex-comp-stack="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  display: flex !important;
  flex-direction: column !important;
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  padding: 0 !important;
  margin-top: 0 !important;
  margin-bottom: 0 !important;
  min-height: 0 !important;
  gap: 0 !important;
  border-radius: ${cRad}px !important;
  box-sizing: border-box !important;
  overflow: visible !important;
}
:where(div, form, section):has(> [data-rudex-theme-composer="1"]):not(main):not(body):not([data-rudex-bg-shell="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg),
[data-rudex-comp-wrap="1"]:not(main):not(body):not([data-rudex-bg-shell="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  border-radius: 0 !important;
  overflow: visible !important;
}
[data-rudex-comp-wrap="1"]:not(main):not(body):not([data-rudex-bg-shell="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  padding-bottom: 0 !important;
  margin-bottom: 0 !important;
  gap: 0 !important;
}
[data-rudex-comp-dock="1"]:not(main):not(body):not([data-rudex-bg-shell="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  padding-bottom: 8px !important;
  margin-bottom: 0 !important;
  overflow: visible !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-stack="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  position: static !important;
}
[data-rudex-theme-composer="1"] [data-testid="holiday-frost-overlay"] {
  top: var(--rudex-frost-top, 0px) !important;
  bottom: auto !important;
  height: var(--rudex-frost-h, calc(100% - 34px)) !important;
  border-radius: ${cRad}px !important;
  left: var(--rudex-frost-left, 0px) !important;
  width: var(--rudex-frost-w, 100%) !important;
  overflow: hidden !important;
  z-index: 2 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-top-row="1"]:empty,
[data-rudex-theme-composer="1"] [data-rudex-comp-top-row="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]):not(:has(button, a, img, svg, input, [role="button"])) {
  display: none !important;
  padding: 0 !important;
  margin: 0 !important;
  border: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-top-row="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]) {
  position: relative !important;
  z-index: 5 !important;
  ${hasWallpaper ? `display: inline-flex !important;
  align-items: center !important;
  width: fit-content !important;
  max-width: 100% !important;
  padding: 3px 10px !important;
  margin: 0 0 11px 0 !important;
  background-color: ${stripBg} !important;
  border: 1px solid ${stripBrd} !important;
  border-radius: ${Math.min(cRad, 10)}px !important;
  backdrop-filter: blur(${stripBlurPx}px) saturate(150%) !important;
  -webkit-backdrop-filter: blur(${stripBlurPx}px) saturate(150%) !important;` : `padding: 0 2px 2px !important;
  margin: 0 0 11px 0 !important;`}
}
${hasWallpaper ? `[data-rudex-theme-composer="1"] [data-rudex-comp-top-row="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-top-row="1"] :where(button, a, span, svg) {
  color: ${toolbarIconCol} !important;
}` : ""}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg),
[data-rudex-theme-composer="1"] textarea[data-rudex-comp-input-row="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  position: relative !important;
  width: 100% !important;
  min-height: ${boxH}px !important;
  height: auto !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  background-color: ${cBg} !important;
  border: ${noBorders ? "none" : `1px solid ${cBrd}`} !important;
  border-radius: ${cRad}px !important;
  padding: ${padY}px 4px ${padY}px 14px !important;
  box-shadow: ${effShadow && effShadow !== "none" ? effShadow : (isLight ? "0 1px 2px rgba(24, 24, 27, 0.045), inset 0 1px 0 rgba(255, 255, 255, 0.78)" : "0 1px 3px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.055)")} !important;
  overflow: visible !important;
  ${(hasWallpaper || isGlassPreset) && effectiveBlurPx > 0 ? `backdrop-filter: blur(${effectiveBlurPx}px) saturate(160%); -webkit-backdrop-filter: blur(${effectiveBlurPx}px) saturate(160%);` : ""}
  transition: border-color 0.15s ease, box-shadow 0.18s ease;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"]:focus-within:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  border-color: ${noBorders ? "transparent" : `color-mix(in srgb, ${composerAccent} ${isLight ? "46%" : "50%"}, ${cBrd})`} !important;
  box-shadow: 0 0 0 3px color-mix(in srgb, ${composerAccent} ${isLight ? "12%" : "15%"}, transparent)${effShadow && effShadow !== "none" ? `, ${effShadow}` : (isLight ? ", 0 2px 8px rgba(24, 24, 27, 0.06)" : ", 0 4px 16px rgba(0, 0, 0, 0.28)")} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"]:is(textarea, [contenteditable="true"], [role="textbox"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  padding: ${padY}px 42px ${padY}px 14px !important;
  overflow-y: auto !important;
  max-height: min(40vh, 280px) !important;
}
[data-rudex-theme-composer="1"]:not(:has([data-rudex-comp-send="1"], button[type="submit"], [data-testid="send-button"], [data-testid="input-send-button"])) [data-rudex-comp-input-row="1"]:not(textarea):not([contenteditable="true"]):not([role="textbox"])::after {
  content: "";
  position: absolute;
  right: 19px;
  bottom: ${idleArrowBottom}px;
  width: 16px;
  height: 16px;
  background-color: ${mutedCol};
  opacity: 0.48;
  pointer-events: none;
  -webkit-mask: ${ccSendIconMask} center / contain no-repeat;
  mask: ${ccSendIconMask} center / contain no-repeat;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"]:not(textarea):not([contenteditable="true"]):not([role="textbox"]) {
  display: flex !important;
  flex-direction: column !important;
  justify-content: center !important;
  align-items: stretch !important;
  gap: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-empty-slot="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]) {
  display: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-attach-row="1"] {
  padding: 0 !important;
  margin: 0 0 8px 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-editor-wrap="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where(div, section):has(:is(textarea, [contenteditable="true"], [role="textbox"])):not(#rudex-studio-host *) {
  position: relative !important;
  display: block !important;
  width: 100% !important;
  min-height: ${linePx}px !important;
  height: auto !important;
  padding: 0 !important;
  margin: 0 !important;
  border: none !important;
  box-shadow: none !important;
  box-sizing: border-box !important;
  max-height: min(40vh, 280px);
}
[data-rudex-theme-composer="1"] [data-rudex-comp-editor="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where(textarea, [contenteditable="true"], [role="textbox"]) {
  position: relative !important;
  display: block !important;
  width: 100% !important;
  min-height: ${linePx}px !important;
  max-height: min(40vh, 280px);
  overflow-y: auto !important;
  overflow-x: hidden !important;
  padding: 0 36px 0 0 !important;
  margin: 0 !important;
  border: none !important;
  box-sizing: border-box !important;
  line-height: ${linePx}px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-editor="1"]:not(textarea),
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where([contenteditable="true"], [role="textbox"]):not(textarea) {
  height: auto !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where([contenteditable="true"], [role="textbox"]) > :where(p, div) {
  margin: 0 !important;
  padding: 0 !important;
  min-height: ${linePx}px !important;
  line-height: ${linePx}px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where([contenteditable="true"], [role="textbox"], [contenteditable="true"] > p, [role="textbox"] > p)::before {
  top: 0 !important;
  left: 0 !important;
  padding: 0 !important;
  margin: 0 !important;
  line-height: ${linePx}px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder="wrap"],
[data-rudex-theme-composer="1"] [data-rudex-comp-editor-wrap="1"] > :where(div, span, p):where(.pointer-events-none, [class*="pointer-events-none"], [class*="placeholder"], .absolute, [style*="pointer-events: none"]):not(.sr-only):not([class~="sr-only"]):not([hidden]):not(.hidden):not([contenteditable="true"]):not([role="textbox"]):not(:has(button, [role="button"], img, video, svg, canvas)) {
  position: absolute !important;
  inset: 0 36px auto 0 !important;
  top: 0 !important;
  left: 0 !important;
  right: 36px !important;
  bottom: auto !important;
  transform: none !important;
  padding: 0 !important;
  margin: 0 !important;
  border: none !important;
  height: ${linePx}px !important;
  min-height: ${linePx}px !important;
  display: flex !important;
  align-items: center !important;
  line-height: ${linePx}px !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  pointer-events: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder="row"] {
  position: absolute !important;
  inset: ${padY}px 41px auto 14px !important;
  top: ${padY}px !important;
  left: 14px !important;
  right: 41px !important;
  bottom: auto !important;
  transform: none !important;
  padding: 0 !important;
  margin: 0 !important;
  border: none !important;
  height: ${linePx}px !important;
  min-height: ${linePx}px !important;
  display: flex !important;
  align-items: center !important;
  line-height: ${linePx}px !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  pointer-events: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder-inner="1"] {
  position: static !important;
  padding: 0 !important;
  margin: 0 !important;
  transform: none !important;
  line-height: ${linePx}px !important;
}
[data-rudex-theme-composer="1"]:focus-within [data-rudex-comp-input-row="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  border-color: ${noBorders ? "transparent" : `color-mix(in srgb, ${composerAccent} ${isLight ? "46%" : "50%"}, ${cBrd})`} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  position: static !important;
  width: 100% !important;
  max-width: 100% !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  transform: none !important;
  filter: none !important;
  contain: none !important;
  display: flex !important;
  align-items: center !important;
  justify-content: flex-start !important;
  gap: 4px !important;
  box-sizing: border-box !important;
  flex-shrink: 0 !important;
  min-width: 0 !important;
  overflow-x: clip !important;
  overflow-y: visible !important;
  ${hasWallpaper ? `padding: 3px 8px !important;
  margin: 5px 0 0 0 !important;
  min-height: 34px !important;
  height: 34px !important;
  background-color: ${stripBg} !important;
  background-image: none !important;
  border: 1px solid ${stripBrd} !important;
  border-radius: ${Math.min(cRad, 11)}px !important;
  box-shadow: 0 2px 10px rgba(0, 0, 0, ${isLight ? "0.08" : "0.20"}) !important;` : `padding: 4px 2px 0 !important;
  margin: 0 !important;
  height: 32px !important;
  max-height: 32px !important;
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;`}
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] > :not(#rudex-studio-host *) {
  margin-top: 0 !important;
  margin-bottom: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] [data-rudex-comp-group="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-group="1"] {
  display: contents !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where([data-rudex-comp-plus="1"], [data-rudex-comp-mic="1"], [data-rudex-comp-voice="1"]):not([hidden]):not(.hidden):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg):not([data-rudex-comp-mic-active="1"]),
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where([data-rudex-comp-plus="1"], [data-rudex-comp-mic="1"], [data-rudex-comp-voice="1"]):not([data-rudex-comp-mic-active="1"]) :where(button, [role="button"]):not([data-rudex-comp-mic-active="1"]):not([hidden]):not(.hidden):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  position: relative !important;
  top: auto !important;
  right: auto !important;
  bottom: auto !important;
  left: auto !important;
  transform: none !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  color: ${toolbarIconCol} !important;
  border-radius: ${btnRad(7)}px !important;
  width: 28px !important;
  height: 28px !important;
  min-width: 28px !important;
  min-height: 28px !important;
  padding: 0 !important;
  margin: 0 !important;
  flex-shrink: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where([data-rudex-comp-plus="1"], [data-rudex-comp-mic="1"]:not([data-rudex-comp-mic-active="1"]), [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"])):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) :where(svg, span, path, rect, circle, g) {
  color: ${toolbarIconCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) svg:not([fill="none"]):not([class*="fill-none"]),
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) svg:not([fill="none"]):not([class*="fill-none"]) :where(path, rect, circle, polygon):not([fill="none"]) {
  fill: currentColor !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) svg[fill="none"],
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) svg[fill="none"] :where(path, rect, circle, line, polyline, polygon):not([stroke="none"]) {
  stroke: currentColor !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) :where(div, span):not([class~="bg-current"]),
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] ${ccVoiceAuto} :where(div, span):not([class~="bg-current"]) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] ${ccVoiceAuto} {
  position: relative !important;
  top: auto !important;
  right: auto !important;
  bottom: auto !important;
  left: auto !important;
  transform: none !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  color: ${toolbarIconCol} !important;
  border-radius: ${btnRad(7)}px !important;
  width: 28px !important;
  height: 28px !important;
  min-width: 28px !important;
  min-height: 28px !important;
  padding: 0 !important;
  margin: 0 !important;
  flex-shrink: 0 !important;
  order: -8 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] ${ccVoiceAuto} :where(svg, span, path, rect, circle, g) {
  color: ${toolbarIconCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] ${ccVoiceAuto} svg:not([fill="none"]):not([class*="fill-none"]) :where(path, rect, circle, polygon):not([fill="none"]) {
  fill: currentColor !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] [data-rudex-comp-mic-active="1"]:not([hidden]):not(.hidden):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  position: relative !important;
  top: auto !important;
  right: auto !important;
  bottom: auto !important;
  left: auto !important;
  transform: none !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: auto !important;
  height: auto !important;
  padding: 0 !important;
  margin: 0 !important;
  flex-shrink: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where(button, [role="button"])[data-rudex-comp-mic-active="1"]:not([hidden]):not(.hidden):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  gap: 5px !important;
  width: auto !important;
  min-width: 28px !important;
  height: 28px !important;
  min-height: 28px !important;
  padding: 0 7px !important;
  border-radius: 999px !important;
  background-color: color-mix(in srgb, #22c55e 18%, transparent) !important;
  border: 1px solid color-mix(in srgb, #22c55e 52%, transparent) !important;
  color: ${isLight ? "#15803d" : "#4ade80"} !important;
  cursor: pointer !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where(button, [role="button"])[data-rudex-comp-mic-active="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) :where(svg, span) {
  color: ${isLight ? "#15803d" : "#4ade80"} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where(button, [role="button"])[data-rudex-comp-mic-active="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) [class~="bg-current"] {
  background-color: currentColor !important;
}
html[data-rudex-mic-error="1"] [data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where(button, [role="button"])[data-rudex-comp-mic-active="1"]:not([hidden]):not(.hidden):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) {
  background-color: color-mix(in srgb, #ef4444 18%, transparent) !important;
  border: 1px solid color-mix(in srgb, #ef4444 54%, transparent) !important;
  color: ${isLight ? "#dc2626" : "#f87171"} !important;
}
html[data-rudex-mic-error="1"] [data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where(button, [role="button"])[data-rudex-comp-mic-active="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg) :where(svg, span) {
  color: ${isLight ? "#dc2626" : "#f87171"} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where([data-rudex-comp-plus="1"], [data-rudex-comp-mic="1"]:not([data-rudex-comp-mic-active="1"]), [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"])):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg):hover {
  background-color: ${hoverBg} !important;
  color: ${fgCol} !important;
  cursor: pointer !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where([data-rudex-comp-plus="1"], [data-rudex-comp-mic="1"]:not([data-rudex-comp-mic-active="1"]), [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"])):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg):hover :where(button, [role="button"], svg, span, path, rect, circle, g) {
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-plus="1"] {
  order: -10 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mic="1"] {
  order: -9 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-voice="1"] {
  order: -8 !important;
}
[data-rudex-theme-composer="1"] [data-testid="model-selector-trigger"],
[data-rudex-theme-composer="1"] [data-rudex-comp-model="1"] {
  order: 20 !important;
  margin-left: auto !important;
  height: 28px !important;
  min-height: 28px !important;
  min-width: 0 !important;
  max-width: 100% !important;
  flex-shrink: 1 !important;
  line-height: 1.4 !important;
  text-box-trim: none !important;
  white-space: nowrap !important;
  overflow-x: clip !important;
  overflow-y: visible !important;
  text-overflow: ellipsis !important;
  display: inline-flex !important;
  align-items: center !important;
  box-sizing: border-box !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:has(:where(button[data-testid="context-usage-indicator"]:not([hidden]):not(.hidden):not([data-rudex-hard-hidden="1"]))) :where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"]) {
  margin-left: 0 !important;
}
html[data-rudex-ctx-indicator="off"] [data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"]) {
  margin-left: auto !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:not(:has(:where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"]))) [data-rudex-comp-mode="1"] {
  margin-left: auto !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:has(:where(button[data-testid="context-usage-indicator"]:not([hidden]):not(.hidden):not([data-rudex-hard-hidden="1"]))):not(:has(:where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"]))) [data-rudex-comp-mode="1"] {
  margin-left: 0 !important;
}
html[data-rudex-ctx-indicator="off"] [data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:not(:has(:where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"]))) [data-rudex-comp-mode="1"] {
  margin-left: auto !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:not(:has(:where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"], [data-rudex-comp-mode="1"]))) [data-rudex-inline-tools="1"] {
  margin-left: auto !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:has(:where(button[data-testid="context-usage-indicator"]:not([hidden]):not(.hidden):not([data-rudex-hard-hidden="1"]))):not(:has(:where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"], [data-rudex-comp-mode="1"]))) [data-rudex-inline-tools="1"] {
  margin-left: 0 !important;
}
html[data-rudex-ctx-indicator="off"] [data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:not(:has(:where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"], [data-rudex-comp-mode="1"]))) [data-rudex-inline-tools="1"] {
  margin-left: auto !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"] :where(button, [role="button"]) {
  order: 21 !important;
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
  color: ${fgCol} !important;
  font-family: inherit !important;
  font-weight: 600 !important;
  font-size: 12.5px !important;
  letter-spacing: -0.01em !important;
  line-height: 1 !important;
  height: 28px !important;
  min-height: 28px !important;
  display: inline-flex !important;
  align-items: center !important;
  box-sizing: border-box !important;
  border-radius: ${btnRad(7)}px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"] :where(button, [role="button"]),
[data-rudex-theme-composer="1"] button[data-rudex-comp-mode="1"] {
  padding: 0 7px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"]:hover {
  background-color: ${hoverBg} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"] {
  order: 22 !important;
  height: 28px !important;
  min-height: 28px !important;
  border-radius: ${btnRad(7)}px !important;
  border: 1px solid transparent !important;
  background: transparent !important;
  background-color: transparent !important;
  box-shadow: none !important;
  color: ${fgCol} !important;
  font-family: inherit !important;
  font-size: 12.5px !important;
  font-weight: 600 !important;
  letter-spacing: -0.01em !important;
  line-height: 1 !important;
  display: inline-flex !important;
  align-items: center !important;
  box-sizing: border-box !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"]:not([data-compact="1"]) {
  padding: 0 7px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-compact="1"] {
  width: 28px !important;
  padding: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"] span,
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"] .rx-it-label {
  font-family: inherit !important;
  font-size: inherit !important;
  font-weight: inherit !important;
  letter-spacing: inherit !important;
  line-height: 1 !important;
  color: inherit !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"]:hover,
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-open="1"] {
  background-color: ${hoverBg} !important;
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-active="1"] {
  background-color: color-mix(in srgb, ${composerAccent} 14%, transparent) !important;
  border-color: color-mix(in srgb, ${composerAccent} 34%, transparent) !important;
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not([hidden]):not(.hidden):not([data-rudex-hard-hidden="1"]) {
  order: 19 !important;
  margin: 0 0 0 auto !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: 28px !important;
  height: 28px !important;
  min-width: 28px !important;
  min-height: 28px !important;
  padding: 0 !important;
  box-sizing: border-box !important;
  flex-shrink: 0 !important;
  background-color: transparent !important;
  border-radius: ${btnRad(7)}px !important;
  border: 1px solid transparent !important;
  transition: background-color 0.12s ease, color 0.12s ease;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]) {
  color: ${toolbarIconCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"] svg {
  display: block !important;
  flex-shrink: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:hover,
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:where([data-state="open"], [aria-expanded="true"]) {
  background-color: ${hoverBg} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]):hover,
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]):where([data-state="open"], [aria-expanded="true"]) {
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not(#rudex-studio-host):not(#rudex-studio-host *),
[data-rudex-theme-composer="1"] ${ccSendAuto} {
  position: absolute !important;
  right: 13px !important;
  top: var(--rudex-cc-send-top, ${sendFallbackTop}px) !important;
  z-index: 5 !important;
  width: 28px !important;
  height: 28px !important;
  min-width: 28px !important;
  min-height: 28px !important;
  padding: 0 !important;
  margin: 0 !important;
  border-radius: ${btnRad(8)}px !important;
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  color: ${mutedCol} !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  transition: background-color 0.12s ease, color 0.12s ease;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not(#rudex-studio-host):not(#rudex-studio-host *):hover,
[data-rudex-theme-composer="1"] ${ccSendAuto}:hover {
  background-color: ${hoverBg} !important;
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-testid*="loading"]):not([data-testid*="pending"]):not([aria-busy="true"]):not(:has([class*="animate-spin"])):not(:has([role="progressbar"])):not(#rudex-studio-host):not(#rudex-studio-host *),
[data-rudex-theme-composer="1"] ${ccSendAuto}:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-testid*="loading"]):not([data-testid*="pending"]):not([aria-busy="true"]):not(:has([class*="animate-spin"])):not(:has([role="progressbar"])) {
  font-size: 0 !important;
  line-height: 0 !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-testid*="loading"]):not([data-testid*="pending"]):not([aria-busy="true"]):not(:has([class*="animate-spin"])):not(:has([role="progressbar"])):not(#rudex-studio-host):not(#rudex-studio-host *) > *,
[data-rudex-theme-composer="1"] ${ccSendAuto}:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-testid*="loading"]):not([data-testid*="pending"]):not([aria-busy="true"]):not(:has([class*="animate-spin"])):not(:has([role="progressbar"])) > * {
  display: none !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-testid*="loading"]):not([data-testid*="pending"]):not([aria-busy="true"]):not(:has([class*="animate-spin"])):not(:has([role="progressbar"])):not(#rudex-studio-host):not(#rudex-studio-host *)::after,
[data-rudex-theme-composer="1"] ${ccSendAuto}:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-testid*="loading"]):not([data-testid*="pending"]):not([aria-busy="true"]):not(:has([class*="animate-spin"])):not(:has([role="progressbar"]))::after {
  content: "";
  display: block;
  width: 16px;
  height: 16px;
  background-color: currentColor;
  -webkit-mask: ${ccSendIconMask} center / contain no-repeat;
  mask: ${ccSendIconMask} center / contain no-repeat;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:where([data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: color-mix(in srgb, ${composerAccent} 16%, transparent) !important;
  color: ${composerAccent} !important;
  border: 1px solid color-mix(in srgb, ${composerAccent} 45%, transparent) !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:where([data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where(svg, span) {
  color: ${composerAccent} !important;
}`.trim());
  } else if (us.composer === "codex") {
    // OpenAI Codex Desktop 2026: elevated 22px command card with separated footer bar & crisp monochrome send circle
    const cRad = us.composerRadius > 0 ? us.composerRadius : (cornerComposerRad !== null ? cornerComposerRad : 22);
    const padY = us.composerPadY >= 6 ? us.composerPadY : 13;
    const baseCodexBg = hasThemeOverride ? vars.cardBg : (isLight ? "#ffffff" : "#131317");
    const cBg = isGlassPreset && !hasWallpaper
      ? teHexToRgba(baseCodexBg, Math.min(82, Math.max(52, (cfg && cfg.glassOpacity) || 64)))
      : baseCodexBg;
    const cBrd = noBorders ? "transparent" : ((hasThemeOverride || hasCustomBorderColor) ? strongBrd : (isLight ? "rgba(10, 10, 12, 0.12)" : "rgba(255, 255, 255, 0.095)"));
    const footerBg = isLight ? "rgba(15, 23, 42, 0.028)" : "rgba(255, 255, 255, 0.028)";
    const codexSendBg = isLight ? "#18181b" : "#f4f4f5";
    const codexSendFg = isLight ? "#ffffff" : "#09090b";
    const codexSpecShadow = isLight
      ? "inset 0 1px 0 rgba(255, 255, 255, 0.92)"
      : "inset 0 1px 0 rgba(255, 255, 255, 0.08)";
    const effShadow = resolveShadowCss(us.composerShadow, "elevated");
    const codexBoxShadow = effShadow && effShadow !== "none" ? `${effShadow}, ${codexSpecShadow}` : "none";

    compDecls.push(
      `border-radius: ${cRad}px !important;`,
      `border: ${noBorders ? "none" : `1.5px solid ${cBrd}`} !important;`,
      `padding: 0 !important;`,
      `overflow: visible !important;`,
      `box-shadow: ${codexBoxShadow} !important;`,
      `transition: border-color 0.16s ease, box-shadow 0.2s ease;`
    );
    if (!hasWallpaper) compDecls.push(`background-color: ${cBg} !important;`);
    if (us.composerMaxWidth >= 560) {
      compDecls.push(`max-width: min(100%, ${us.composerMaxWidth}px) !important;`, `width: 100%;`, `margin-inline: auto !important;`);
    }
    compFocusDecls.push(
      `border-color: ${noBorders ? "transparent" : `color-mix(in srgb, ${fgCol} ${isLight ? "34%" : "32%"}, ${cBrd})`} !important;`,
      `box-shadow: 0 0 0 3px color-mix(in srgb, ${composerAccent} ${isLight ? "10%" : "13%"}, transparent)${effShadow && effShadow !== "none" ? `, ${effShadow}, ${codexSpecShadow}` : ""} !important;`
    );

    compBlocks.push(`
[data-rudex-theme-composer="1"] [data-rudex-comp-stack="1"] {
  gap: 0 !important;
  padding: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-top-row="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]) {
  padding: 9px 16px 6px !important;
  border-bottom: 1px solid ${hairline} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] {
  position: relative !important;
  padding: ${padY}px 6px ${Math.max(8, padY - 2)}px 18px !important;
  display: flex !important;
  flex-direction: column !important;
  justify-content: center !important;
  gap: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-empty-slot="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]) {
  display: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-attach-row="1"] {
  padding: 0 !important;
  margin: 0 0 8px 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-editor-wrap="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where(div, section):has(:is(textarea, [contenteditable="true"], [role="textbox"])):not(#rudex-studio-host *) {
  position: relative !important;
  display: block !important;
  width: 100% !important;
  min-height: 0 !important;
  height: auto !important;
  padding: 0 !important;
  margin: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-editor="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where(textarea, [contenteditable="true"], [role="textbox"]) {
  flex: 1 1 auto !important;
  width: 100% !important;
  min-width: 0 !important;
  min-height: 22px !important;
  padding: 0 12px 0 0 !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  line-height: 1.5 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where([contenteditable="true"], [role="textbox"]) > :where(p, div) {
  margin: 0 !important;
  padding: 0 !important;
  line-height: 1.5 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder="wrap"],
[data-rudex-theme-composer="1"] [data-rudex-comp-editor-wrap="1"] > :where(div, span, p):where(.pointer-events-none, [class*="pointer-events-none"], [class*="placeholder"], .absolute, [style*="pointer-events: none"]):not(.sr-only):not([class~="sr-only"]):not([hidden]):not(.hidden):not([contenteditable="true"]):not([role="textbox"]):not(:has(button, [role="button"], img, video, svg, canvas)) {
  position: absolute !important;
  inset: 0 12px auto 0 !important;
  top: 0 !important;
  left: 0 !important;
  right: 12px !important;
  bottom: auto !important;
  transform: none !important;
  padding: 0 !important;
  margin: 0 !important;
  min-height: 22px !important;
  display: flex !important;
  align-items: center !important;
  line-height: 1.5 !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  pointer-events: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder="row"] {
  position: absolute !important;
  inset: ${padY}px 18px auto 18px !important;
  top: ${padY}px !important;
  left: 18px !important;
  right: 18px !important;
  bottom: auto !important;
  transform: none !important;
  padding: 0 !important;
  margin: 0 !important;
  min-height: 22px !important;
  display: flex !important;
  align-items: center !important;
  line-height: 1.5 !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  pointer-events: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder-inner="1"] {
  position: static !important;
  padding: 0 !important;
  margin: 0 !important;
  transform: none !important;
  line-height: 1.5 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] {
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  box-sizing: border-box !important;
  padding: 8px 14px !important;
  border-top: 1px solid ${hairline} !important;
  background-color: ${footerBg} !important;
  border-radius: 0 0 ${Math.max(0, cRad - 2)}px ${Math.max(0, cRad - 2)}px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 8px !important;
  overflow-x: clip !important;
  overflow-y: visible !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"],
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"] {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  height: 28px !important;
  min-height: 28px !important;
  box-sizing: border-box !important;
  border-radius: ${btnRad(999)}px !important;
  border: ${noBorders ? "none" : `1px solid ${hairline}`} !important;
  background-color: ${surfaceSoft} !important;
  color: ${fgCol} !important;
  font-family: inherit !important;
  font-size: 12.5px !important;
  font-weight: 600 !important;
  letter-spacing: -0.01em !important;
  line-height: 1 !important;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"],
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"]:not([data-compact="1"]) {
  padding: 0 11px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-compact="1"] {
  width: 28px !important;
  padding: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"] :where(button, [role="button"], span),
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"] .rx-it-label {
  font-family: inherit !important;
  font-size: inherit !important;
  font-weight: inherit !important;
  letter-spacing: inherit !important;
  line-height: 1 !important;
  color: inherit !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"] svg:not([class*="text-"]),
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"]:not([data-active="1"]) svg {
  color: inherit !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"]:hover,
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"]:hover,
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-open="1"] {
  background-color: ${pillHoverBg} !important;
  border-color: ${strongBrd} !important;
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-active="1"] {
  background-color: color-mix(in srgb, ${composerAccent} 14%, ${surfaceSoft}) !important;
  border-color: color-mix(in srgb, ${composerAccent} 42%, ${hairline}) !important;
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where([data-rudex-comp-plus="1"], [data-rudex-comp-mic="1"]:not([data-rudex-comp-mic-active="1"]), [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"]), button[data-testid="context-usage-indicator"]) {
  border-radius: ${btnRad(999)}px !important;
  border: 1px solid transparent !important;
  transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not([hidden]):not(.hidden):not([data-rudex-hard-hidden="1"]) {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: 28px !important;
  height: 28px !important;
  min-width: 28px !important;
  min-height: 28px !important;
  padding: 0 !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  flex-shrink: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"] svg {
  display: block !important;
  flex-shrink: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] :where([data-rudex-comp-plus="1"], [data-rudex-comp-mic="1"]:not([data-rudex-comp-mic-active="1"]), [data-rudex-comp-voice="1"]:not([data-rudex-comp-mic-active="1"])):hover {
  background-color: ${pillHoverBg} !important;
  border-color: ${hairline} !important;
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:hover,
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:where([data-state="open"], [aria-expanded="true"]) {
  background-color: ${pillHoverBg} !important;
  border-color: ${hairline} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]):hover,
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]):where([data-state="open"], [aria-expanded="true"]) {
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-attach-row="1"] :where([class*="rounded-"], button, span[class*="border"]) {
  border-radius: ${btnRad(999)}px !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *),
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i], [class~="bg-primary"]):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-voice="1"] *):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic="1"] *):not([data-rudex-comp-mic-active="1"]):not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  border-radius: ${btnRad(999)}px !important;
  background-color: ${codexSendBg} !important;
  color: ${codexSendFg} !important;
  --background: ${codexSendFg} !important;
  --color-background: ${codexSendFg} !important;
  border: none !important;
  box-shadow: 0 2px 8px rgba(0, 0, 0, ${isLight ? "0.18" : "0.28"}), inset 0 1px 0 rgba(255, 255, 255, ${isLight ? "0.14" : "0.45"});
  transition: transform 0.12s ease, opacity 0.14s ease, box-shadow 0.14s ease;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not(:disabled):not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):hover,
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i]):not(:disabled):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]):hover {
  transform: scale(1.045);
  box-shadow: 0 4px 14px rgba(0, 0, 0, ${isLight ? "0.24" : "0.38"});
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:disabled:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]),
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i]):disabled:not([data-rudex-comp-voice="1"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]) {
  opacity: 0.42 !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where(svg, span, div),
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i], [class~="bg-primary"]):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-voice="1"] *):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic="1"] *):not([data-rudex-comp-mic-active="1"]):not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where(svg, span, div) {
  color: ${codexSendFg} !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where([class~="bg-background"], [class~="dark:bg-background"], [class~="bg-current"]),
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i], [class~="bg-primary"]):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-voice="1"] *):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic="1"] *):not([data-rudex-comp-mic-active="1"]):not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where([class~="bg-background"], [class~="dark:bg-background"], [class~="bg-current"]) {
  background-color: ${codexSendFg} !important;
}`.trim());
  } else if (us.composer === "opencode") {
    // OpenCode SST style: 6px frame, 3px accent rail, mono footer
    const cRad = us.composerRadius > 0 ? us.composerRadius : (cornerComposerRad !== null ? cornerComposerRad : 6);
    const padY = us.composerPadY >= 6 ? us.composerPadY : 10;
    const baseOcBg = hasThemeOverride ? vars.cardBg : (isLight ? "#f6f6f8" : "#131317");
    const cBg = isGlassPreset && !hasWallpaper
      ? teHexToRgba(baseOcBg, Math.min(82, Math.max(52, (cfg && cfg.glassOpacity) || 64)))
      : baseOcBg;
    const cBrd = noBorders ? "transparent" : ((hasThemeOverride || hasCustomBorderColor) ? vars.borderColor : (isLight ? "rgba(10, 10, 12, 0.12)" : "rgba(255, 255, 255, 0.095)"));
    const barBg = isLight ? "rgba(15, 23, 42, 0.035)" : "rgba(0, 0, 0, 0.22)";
    const effShadow = resolveShadowCss(us.composerShadow, "none");

    compDecls.push(
      `border-radius: ${cRad}px !important;`,
      `border: ${noBorders ? "none" : `1px solid ${cBrd}`} !important;`,
      `border-left: ${noBorders ? "none" : `3px solid ${composerAccent}`} !important;`,
      `padding: 0 !important;`,
      `overflow: visible !important;`,
      `box-shadow: ${effShadow || "none"} !important;`,
      `transition: border-color 0.12s ease;`
    );
    if (!hasWallpaper) compDecls.push(`background-color: ${cBg} !important;`);
    if (us.composerMaxWidth >= 560) {
      compDecls.push(`max-width: min(100%, ${us.composerMaxWidth}px) !important;`, `width: 100%;`, `margin-inline: auto !important;`);
    }
    compFocusDecls.push(
      `border-color: color-mix(in srgb, ${composerAccent} 58%, ${cBrd}) !important;`,
      `border-left-color: ${composerAccent} !important;`,
      `box-shadow: -2px 0 12px -4px color-mix(in srgb, ${composerAccent} ${isLight ? "26%" : "36%"}, transparent), 0 0 0 2px color-mix(in srgb, ${composerAccent} 18%, transparent)${effShadow && effShadow !== "none" ? `, ${effShadow}` : ""} !important;`
    );

    compBlocks.push(`
[data-rudex-theme-composer="1"] [data-rudex-comp-stack="1"] {
  gap: 0 !important;
  padding: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-top-row="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]) {
  padding: 7px 12px 5px !important;
  border-bottom: 1px solid ${hairline} !important;
  font-family: var(--font-mono, "JetBrains Mono", Consolas, monospace) !important;
  font-size: 11.5px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] {
  position: relative !important;
  min-height: 42px !important;
  padding: ${padY}px 5px ${padY}px 28px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"]:not(textarea):not([contenteditable="true"]):not([role="textbox"]) {
  display: flex !important;
  flex-direction: column !important;
  justify-content: center !important;
  gap: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-empty-slot="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]) {
  display: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-attach-row="1"] {
  padding: 0 !important;
  margin: 0 0 8px 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-editor-wrap="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where(div, section):has(:is(textarea, [contenteditable="true"], [role="textbox"])):not(#rudex-studio-host *) {
  position: relative !important;
  display: block !important;
  width: 100% !important;
  min-height: 0 !important;
  height: auto !important;
  padding: 0 !important;
  margin: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-editor="1"],
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where(textarea, [contenteditable="true"], [role="textbox"]) {
  flex: 1 1 auto !important;
  width: 100% !important;
  min-width: 0 !important;
  min-height: 22px !important;
  padding: 0 8px 0 0 !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  line-height: 1.5 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] :where([contenteditable="true"], [role="textbox"]) > :where(p, div) {
  margin: 0 !important;
  padding: 0 !important;
  line-height: 1.5 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder="wrap"],
[data-rudex-theme-composer="1"] [data-rudex-comp-editor-wrap="1"] > :where(div, span, p):where(.pointer-events-none, [class*="pointer-events-none"], [class*="placeholder"], .absolute, [style*="pointer-events: none"]):not(.sr-only):not([class~="sr-only"]):not([hidden]):not(.hidden):not([contenteditable="true"]):not([role="textbox"]):not(:has(button, [role="button"], img, video, svg, canvas)) {
  position: absolute !important;
  inset: 0 8px auto 0 !important;
  top: 0 !important;
  left: 0 !important;
  right: 8px !important;
  bottom: auto !important;
  transform: none !important;
  padding: 0 !important;
  margin: 0 !important;
  min-height: 22px !important;
  display: flex !important;
  align-items: center !important;
  line-height: 1.5 !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  pointer-events: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder="row"] {
  position: absolute !important;
  inset: ${padY}px 13px auto 28px !important;
  top: ${padY}px !important;
  left: 28px !important;
  right: 13px !important;
  bottom: auto !important;
  transform: none !important;
  padding: 0 !important;
  margin: 0 !important;
  min-height: 22px !important;
  display: flex !important;
  align-items: center !important;
  line-height: 1.5 !important;
  white-space: nowrap !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  pointer-events: none !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] [data-rudex-comp-placeholder-inner="1"] {
  position: static !important;
  padding: 0 !important;
  margin: 0 !important;
  transform: none !important;
  line-height: 1.5 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"]:not(textarea):not([contenteditable="true"]):not([role="textbox"])::before {
  content: "❯";
  position: absolute;
  left: 11px;
  top: ${padY}px;
  height: 22px;
  display: flex;
  align-items: center;
  color: ${composerAccent};
  font-family: var(--font-mono, "JetBrains Mono", Consolas, monospace);
  font-weight: 700;
  font-size: 13px;
  line-height: 1.5;
  pointer-events: none;
  user-select: none;
}
[data-rudex-theme-composer="1"]:focus-within [data-rudex-comp-input-row="1"]:not(textarea):not([contenteditable="true"]):not([role="textbox"])::before {
  text-shadow: 0 0 8px color-mix(in srgb, ${composerAccent} 48%, transparent);
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] {
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  box-sizing: border-box !important;
  padding: 6px 11px !important;
  border-top: 1px solid ${hairline} !important;
  background-color: ${barBg} !important;
  border-radius: 0 0 ${Math.max(0, cRad - 1)}px ${Math.max(0, cRad - 1)}px !important;
  display: flex !important;
  align-items: center !important;
  justify-content: space-between !important;
  gap: 6px !important;
  overflow-x: clip !important;
  overflow-y: visible !important;
  font-family: var(--font-mono, "JetBrains Mono", Consolas, monospace) !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"],
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"] {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  height: 26px !important;
  min-height: 26px !important;
  box-sizing: border-box !important;
  border-radius: ${customCorners ? customCorners.buttons : 4}px !important;
  border: 1px solid ${hairline} !important;
  background-color: ${isLight ? "rgba(15, 23, 42, 0.04)" : "rgba(255, 255, 255, 0.035)"} !important;
  color: ${fgCol} !important;
  font-size: 11px !important;
  font-weight: 500 !important;
  line-height: 1 !important;
  letter-spacing: 0.01em !important;
  font-family: var(--font-mono, "JetBrains Mono", Consolas, monospace) !important;
  transition: background-color 0.08s ease, border-color 0.08s ease, color 0.08s ease;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"],
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"]:not([data-compact="1"]) {
  padding: 0 8px !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-compact="1"] {
  width: 26px !important;
  padding: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"] :where(button, [role="button"], span),
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"] .rx-it-label {
  font-family: inherit !important;
  font-size: inherit !important;
  font-weight: inherit !important;
  letter-spacing: inherit !important;
  line-height: 1 !important;
  color: inherit !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"] svg:not([class*="text-"]),
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"]:not([data-active="1"]) svg {
  color: inherit !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-mode="1"]:hover,
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"]:hover,
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-open="1"] {
  border-color: color-mix(in srgb, ${composerAccent} 55%, ${strongBrd}) !important;
  background-color: color-mix(in srgb, ${composerAccent} ${isLight ? "10%" : "14%"}, transparent) !important;
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-inline-tools="1"][data-active="1"] {
  border-color: color-mix(in srgb, ${composerAccent} 55%, ${hairline}) !important;
  background-color: color-mix(in srgb, ${composerAccent} ${isLight ? "10%" : "14%"}, transparent) !important;
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not([hidden]):not(.hidden):not([data-rudex-hard-hidden="1"]) {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  width: 28px !important;
  height: 28px !important;
  min-width: 28px !important;
  min-height: 28px !important;
  padding: 0 !important;
  margin: 0 !important;
  box-sizing: border-box !important;
  flex-shrink: 0 !important;
  border-radius: ${customCorners ? customCorners.buttons : 4}px !important;
  border: 1px solid ${hairline} !important;
  background-color: ${isLight ? "rgba(15, 23, 42, 0.035)" : "rgba(255, 255, 255, 0.03)"} !important;
  transition: border-color 0.08s ease, background-color 0.08s ease, color 0.08s ease;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"] svg {
  display: block !important;
  flex-shrink: 0 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:hover,
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:where([data-state="open"], [aria-expanded="true"]) {
  border-color: color-mix(in srgb, ${composerAccent} 60%, ${strongBrd}) !important;
  background-color: color-mix(in srgb, ${composerAccent} ${isLight ? "11%" : "15%"}, transparent) !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]):hover,
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]):where([data-state="open"], [aria-expanded="true"]) {
  color: ${fgCol} !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"]):not([data-testid="model-selector-trigger"]):not([data-testid="context-usage-indicator"]):not([data-rudex-comp-send="1"]):not([role="switch"]):not([role="radio"]):not([class*="rounded-full"]) {
  border-radius: ${customCorners ? customCorners.buttons : 5}px !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *),
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i], [class~="bg-primary"]):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-voice="1"] *):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic="1"] *):not([data-rudex-comp-mic-active="1"]):not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  border-radius: ${customCorners ? customCorners.buttons : 5}px !important;
  background-color: ${composerAccent} !important;
  color: ${compAccentFg} !important;
  border: 1px solid color-mix(in srgb, ${composerAccent} 78%, transparent) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22);
  transition: filter 0.08s ease, transform 0.08s ease;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not(:disabled):not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):hover,
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i]):not(:disabled):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]):hover {
  filter: brightness(1.08);
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:disabled:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]),
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i]):disabled:not([data-rudex-comp-voice="1"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]) {
  opacity: 0.42 !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"])[data-rudex-comp-send="1"]:not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where(svg, span),
[data-rudex-theme-composer="1"] button:where([type="submit"], [data-testid*="send"], [aria-label*="Send" i], [aria-label*="Отправ" i], [class~="bg-primary"]):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-voice="1"] *):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic="1"] *):not([data-rudex-comp-mic-active="1"]):not([data-testid="input-cancel-button"]):not([data-testid="cancel-invocation-button"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where(svg, span) {
  color: ${compAccentFg} !important;
}`.trim());
  } else {
    // Antigravity base + optional granular overrides
    if (us.composerRadius > 0) compDecls.push(`border-radius: ${us.composerRadius}px !important;`);
    if (us.composerPadY > 0) {
      compDecls.push(`padding-top: ${us.composerPadY}px !important;`, `padding-bottom: ${us.composerPadY}px !important;`);
    }
    if (us.composerMaxWidth >= 560) {
      compDecls.push(`max-width: min(100%, ${us.composerMaxWidth}px) !important;`, `width: 100%;`, `margin-inline: auto !important;`);
    }
    const baseShadow = resolveShadowCss(us.composerShadow, "");
    if (baseShadow) compDecls.push(`box-shadow: ${baseShadow} !important;`);
  }

  if (us.composer !== "antigravity" && !hasThemeOverride && !hasWallpaper) {
    // Strip Antigravity's native inner card frame on default native theme when a custom platform composer is active
    rules.push(`
[data-rudex-theme-composer="1"] :where(textarea, [contenteditable="true"], [role="textbox"]),
[data-rudex-theme-composer="1"] :where(div, section):has(:is(textarea, [contenteditable="true"], [role="textbox"])):not([data-rudex-comp-input-row="1"]):not([data-testid^="holiday-"]) {
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  border-color: transparent !important;
  outline: none !important;
  box-shadow: none !important;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
}`.trim());
  }

  if (us.composer !== "antigravity") {
    const compThumbRad = customCorners && customCorners.base === 0 ? "0px" : "999px";
    rules.push(`
[data-rudex-theme-composer="1"]::-webkit-scrollbar,
[data-rudex-theme-composer="1"] ::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
[data-rudex-theme-composer="1"]::-webkit-scrollbar-track,
[data-rudex-theme-composer="1"] ::-webkit-scrollbar-track {
  background: transparent;
  margin-block: 4px;
}
[data-rudex-theme-composer="1"]::-webkit-scrollbar-corner,
[data-rudex-theme-composer="1"] ::-webkit-scrollbar-corner {
  background: transparent;
}
[data-rudex-theme-composer="1"]::-webkit-scrollbar-thumb,
[data-rudex-theme-composer="1"] ::-webkit-scrollbar-thumb {
  background: ${isLight ? "rgba(20, 20, 24, 0.22)" : "rgba(255, 255, 255, 0.16)"};
  border-radius: ${compThumbRad};
}
[data-rudex-theme-composer="1"]::-webkit-scrollbar-thumb:hover,
[data-rudex-theme-composer="1"] ::-webkit-scrollbar-thumb:hover {
  background: ${isLight ? "rgba(20, 20, 24, 0.36)" : "rgba(255, 255, 255, 0.28)"};
}`.trim());
  }

  if (compDecls.length > 0) {
    rules.push(`${compSel} {\n  ${compDecls.join("\n  ")}\n}`);
  }
  if (compFocusDecls.length > 0) {
    rules.push(`[data-rudex-theme-composer="1"]:focus-within {\n  ${compFocusDecls.join("\n  ")}\n}`);
  }
  for (let bi = 0; bi < compBlocks.length; bi += 1) {
    rules.push(compBlocks[bi]);
  }

  // === 2. CHAT (User Messages, Agent Responses, Steps & Code) ===
  const userBubbleSel = `[data-testid="user-message-bubble"],\n[data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *)`;
  const bubbleDecls = [];
  const bubbleWrapDecls = [];
  const agentDecls = [];
  let chatExtraCss = "";

  const effAlign = us.userBubbleAlign !== "preset"
    ? us.userBubbleAlign
    : (us.chat === "opencode" ? "full" : (us.chat === "claude-code" || us.chat === "codex" ? "right" : "preset"));

  if (us.chat === "claude-code") {
    const bBg = hasThemeOverride ? surfaceSoft : (isLight ? "#f1f1f4" : "#1a1a20");
    const bBrd = noBorders ? "transparent" : (hasThemeOverride ? hairline : (isLight ? "rgba(10, 10, 12, 0.08)" : "rgba(255, 255, 255, 0.085)"));
    bubbleDecls.push(
      `border-radius: ${customCorners ? customCorners.messages : 14}px !important;`,
      `padding: 9px 14px !important;`,
      `border: ${noBorders ? "none" : `1px solid ${bBrd}`} !important;`,
      `box-shadow: ${isLight ? "inset 0 1px 0 rgba(255, 255, 255, 0.65)" : "inset 0 1px 0 rgba(255, 255, 255, 0.045)"} !important;`
    );
    if (!hasWallpaper && !isGlassPreset) bubbleDecls.push(`background-color: ${bBg} !important;`);
    if (us.userBubbleMaxWidth <= 0) bubbleDecls.push(`max-width: min(100%, max(74%, 180px), 640px) !important;`, `width: fit-content !important;`);
    agentDecls.push(`line-height: 1.54;`, `letter-spacing: -0.006em;`);
    chatExtraCss = `
:where([data-testid="agent-response"], [data-markdown-root]) :where(h1, h2, h3):not(#rudex-studio-host *) {
  letter-spacing: -0.018em;
  font-weight: 600;
}
:where([data-testid="agent-response"], [data-markdown-root]) blockquote:not(#rudex-studio-host *) {
  border-left: 2px solid color-mix(in srgb, ${chatAccent} 60%, ${hairline}) !important;
  padding-left: 14px !important;
  color: ${mutedCol};
}
main :where([data-testid*="thought"], [data-testid*="thinking"], [data-rudex-zone="thinking"]):not(#rudex-studio-host *) {
  background-color: transparent !important;
  box-shadow: none !important;
  border: none !important;
  border-left: 1.5px solid color-mix(in srgb, ${mutedCol} 26%, transparent) !important;
  border-radius: 0 !important;
  color: ${mutedCol} !important;
  padding-left: 11px !important;
  transition: border-color 0.14s ease, color 0.14s ease;
}
main :where([data-testid*="thought"], [data-testid*="thinking"], [data-rudex-zone="thinking"]):hover:not(#rudex-studio-host *) {
  border-left-color: color-mix(in srgb, ${chatAccent} 52%, transparent) !important;
}
:where([data-testid="agent-response"], [data-markdown-root]) pre:not(#rudex-studio-host *) {
  border-radius: ${customCorners ? customCorners.code : 10}px !important;
  border: ${noBorders ? "none" : `1px solid ${hairline}`} !important;
  box-shadow: ${isLight ? "inset 0 1px 0 rgba(255, 255, 255, 0.55)" : "inset 0 1px 0 rgba(255, 255, 255, 0.04)"};
}
:where([data-testid="agent-response"], [data-markdown-root]) code:not(pre code) {
  border-radius: ${customCorners ? customCorners.inlineCode : 5}px !important;
}`;
  } else if (us.chat === "codex") {
    const bBg = hasThemeOverride ? surfaceSoft : (isLight ? "#f4f4f6" : "#1a1a20");
    const bBrd = noBorders ? "transparent" : (hasThemeOverride ? strongBrd : (isLight ? "rgba(10, 10, 12, 0.10)" : "rgba(255, 255, 255, 0.095)"));
    bubbleDecls.push(
      `border-radius: ${customCorners ? customCorners.messages : 18}px !important;`,
      `padding: 10px 16px !important;`,
      `border: ${noBorders ? "none" : `1px solid ${bBrd}`} !important;`,
      isLight
        ? `box-shadow: 0 2px 10px -2px rgba(15, 23, 42, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.85) !important;`
        : `box-shadow: 0 4px 16px -4px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.065) !important;`
    );
    if (!hasWallpaper && !isGlassPreset) bubbleDecls.push(`background-color: ${bBg} !important;`);
    if (us.userBubbleMaxWidth <= 0) bubbleDecls.push(`max-width: min(100%, max(80%, 180px), 700px) !important;`, `width: fit-content !important;`);
    agentDecls.push(`line-height: 1.56;`, `letter-spacing: -0.004em;`);
    chatExtraCss = `
main :where([data-testid*="thought"], [data-testid*="thinking"], [data-testid*="step-group"], [data-testid*="tool-call"], [data-rudex-zone="steps"], [data-rudex-zone="thinking"]):not([data-testid*="step-group"] *):not(#rudex-studio-host *) {
  border: ${noBorders ? "none" : `1px solid ${hairline}`} !important;
  box-shadow: ${isLight ? "0 1px 4px rgba(15, 23, 42, 0.04), inset 0 1px 0 rgba(255, 255, 255, 0.72)" : "0 2px 10px -4px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.04)"} !important;
  border-radius: ${customCorners ? customCorners.cards : 13}px !important;
  background-color: ${isLight ? "rgba(24, 24, 27, 0.028)" : "rgba(255, 255, 255, 0.032)"} !important;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}
main :where([data-testid*="thought"], [data-testid*="thinking"], [data-testid*="step-group"], [data-testid*="tool-call"], [data-rudex-zone="steps"], [data-rudex-zone="thinking"]):not([data-testid*="step-group"] *):hover:not(#rudex-studio-host *) {
  border-color: ${noBorders ? "transparent" : strongBrd} !important;
  background-color: ${isLight ? "rgba(24, 24, 27, 0.042)" : "rgba(255, 255, 255, 0.048)"} !important;
}
:where([data-testid="agent-response"], [data-markdown-root]) pre:not(#rudex-studio-host *) {
  border-radius: ${customCorners ? customCorners.code : 13}px !important;
  border: ${noBorders ? "none" : `1px solid ${strongBrd}`} !important;
  box-shadow: ${isLight ? "0 2px 10px rgba(15, 23, 42, 0.05)" : "0 4px 18px -6px rgba(0, 0, 0, 0.36)"};
}
:where([data-testid="agent-response"], [data-markdown-root]) code:not(pre code) {
  border-radius: ${customCorners ? customCorners.inlineCode : 6}px !important;
}`;
  } else if (us.chat === "opencode") {
    const bBg = hasThemeOverride
      ? `color-mix(in srgb, ${chatAccent} ${isLight ? "8%" : "10%"}, ${vars.cardBg})`
      : (isLight ? "#eef1f4" : "#181a1f");
    const bBrd = noBorders ? "transparent" : ((hasThemeOverride || hasCustomBorderColor) ? hairline : (isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(255, 255, 255, 0.11)"));
    bubbleDecls.push(
      `border-radius: ${customCorners ? customCorners.messages : 6}px !important;`,
      `padding: 9px 14px !important;`,
      `border: ${noBorders ? "none" : `1px solid ${bBrd}`} !important;`,
      `border-left: ${noBorders ? "none" : `3px solid ${chatAccent}`} !important;`,
      `box-shadow: none !important;`,
      `transition: border-color 0.1s ease, background-color 0.1s ease;`
    );
    if (!hasWallpaper && !isGlassPreset) bubbleDecls.push(`background-color: ${bBg} !important;`);
    agentDecls.push(`line-height: 1.54;`);
    chatExtraCss = `
[data-testid="user-message-bubble"]:hover {
  border-color: ${noBorders ? "transparent" : `color-mix(in srgb, ${chatAccent} 36%, ${bBrd})`} !important;
  border-left-color: ${noBorders ? "transparent" : chatAccent} !important;
}
main :where([data-testid*="thought"], [data-testid*="thinking"], [data-testid*="step-group"], [data-testid*="tool-call"], [data-rudex-zone="steps"], [data-rudex-zone="thinking"]):not([data-testid*="step-group"] *):not(#rudex-studio-host *) {
  border-radius: ${customCorners ? customCorners.cards : 6}px !important;
  border: ${noBorders ? "none" : `1px solid ${hairline}`} !important;
  border-left: ${noBorders ? "none" : `2px solid color-mix(in srgb, ${chatAccent} 66%, transparent)`} !important;
  box-shadow: none !important;
  background-color: ${isLight ? "rgba(15, 23, 42, 0.028)" : "rgba(255, 255, 255, 0.026)"} !important;
  transition: border-color 0.09s ease, background-color 0.09s ease;
}
main :where([data-testid*="thought"], [data-testid*="thinking"], [data-testid*="step-group"], [data-testid*="tool-call"], [data-rudex-zone="steps"], [data-rudex-zone="thinking"]):not([data-testid*="step-group"] *):hover:not(#rudex-studio-host *) {
  border-left-color: ${noBorders ? "transparent" : chatAccent} !important;
  background-color: ${isLight ? "rgba(15, 23, 42, 0.044)" : "rgba(255, 255, 255, 0.042)"} !important;
}
:where([data-testid="agent-response"], [data-markdown-root]) pre:not(#rudex-studio-host *) {
  border-radius: ${customCorners ? customCorners.code : 6}px !important;
  border: ${noBorders ? "none" : `1px solid ${strongBrd}`} !important;
  border-top: ${noBorders ? "none" : `1px solid color-mix(in srgb, ${chatAccent} 32%, ${strongBrd})`} !important;
}
:where([data-testid="agent-response"], [data-markdown-root]) code:not(pre code) {
  border-radius: ${customCorners ? customCorners.inlineCode : 4}px !important;
  border: ${noBorders ? "none" : `1px solid ${hairline}`};
}`;
  }

  if (effAlign === "right") {
    bubbleDecls.push(`margin-left: auto !important;`, `margin-right: 0 !important;`, `box-sizing: border-box !important;`);
    bubbleWrapDecls.push(`align-items: flex-end !important;`, `justify-content: flex-end !important;`, `width: 100% !important;`, `min-width: 0 !important;`, `max-width: 100% !important;`, `box-sizing: border-box !important;`);
  } else if (effAlign === "left") {
    bubbleDecls.push(`margin-left: 0 !important;`, `margin-right: auto !important;`, `box-sizing: border-box !important;`);
    bubbleWrapDecls.push(`align-items: flex-start !important;`, `justify-content: flex-start !important;`, `width: 100% !important;`, `min-width: 0 !important;`, `max-width: 100% !important;`, `box-sizing: border-box !important;`);
  } else if (effAlign === "full") {
    bubbleDecls.push(`width: 100% !important;`, `max-width: 100% !important;`, `margin-left: 0 !important;`, `margin-right: 0 !important;`, `box-sizing: border-box !important;`);
    bubbleWrapDecls.push(`align-items: stretch !important;`, `justify-content: flex-start !important;`, `width: 100% !important;`, `min-width: 0 !important;`, `max-width: 100% !important;`, `box-sizing: border-box !important;`);
  }

  if (us.userBubbleMaxWidth >= 45 && effAlign !== "full") {
    bubbleDecls.push(`max-width: min(100%, max(${us.userBubbleMaxWidth}%, 180px)) !important;`, `width: fit-content !important;`);
  }
  if (us.chatGap >= 4) {
    bubbleDecls.push(`margin-bottom: ${us.chatGap}px !important;`);
    agentDecls.push(`margin-bottom: ${us.chatGap}px !important;`);
  }

  const showAgentBar = us.agentAccentBar === "on" || (us.agentAccentBar === "preset" && us.chat === "opencode");
  if (showAgentBar) {
    agentDecls.push(
      `border-left: 2px solid color-mix(in srgb, ${chatAccent} 42%, transparent) !important;`,
      `padding-left: 14px !important;`
    );
  } else if (us.agentAccentBar === "off") {
    agentDecls.push(`border-left: none !important;`);
  }

  if (bubbleWrapDecls.length > 0) {
    rules.push(`:where(div, section, article):has(> [data-testid="user-message-bubble"]):not(:has([data-testid="agent-response"])):not(#rudex-studio-host *) {\n  ${bubbleWrapDecls.join("\n  ")}\n}`);
  }
  if (bubbleDecls.length > 0) {
    rules.push(`${userBubbleSel} {\n  ${bubbleDecls.join("\n  ")}\n}`);
    rules.push(`[data-testid="user-message-bubble"] [data-testid="user-message-content"] {\n  background: transparent !important;\n  border: none !important;\n  padding: 0 !important;\n  margin: 0 !important;\n  box-shadow: none !important;\n  max-width: 100% !important;\n  word-break: normal !important;\n  overflow-wrap: break-word !important;\n}`);
  }
  if (agentDecls.length > 0) {
    rules.push(`[data-testid="agent-response"] {\n  ${agentDecls.join("\n  ")}\n}`);
  }
  if (chatExtraCss) rules.push(chatExtraCss.trim());

  // === 3. MODEL SELECTOR (Trigger Button & Dropdown Menu) ===
  const effModelBtn = us.modelBtnStyle !== "preset"
    ? us.modelBtnStyle
    : (us.modelSelector === "claude-code" ? "ghost" : (us.modelSelector === "codex" ? "pill" : (us.modelSelector === "opencode" ? "mono" : "none")));

  if (effModelBtn === "ghost") {
    rules.push(`
[data-testid="model-selector-trigger"] {
  background-color: transparent !important;
  border: 1px solid transparent !important;
  border-radius: ${btnRad(8)}px !important;
  padding: 3px 8px !important;
  font-weight: 550 !important;
  letter-spacing: -0.01em !important;
  box-shadow: none !important;
  transition: background-color 0.12s ease, color 0.12s ease;
}
[data-testid="model-selector-trigger"]:hover,
[data-testid="model-selector-trigger"]:where([data-state="open"], [aria-expanded="true"]) {
  background-color: ${hoverBg} !important;
  color: ${fgCol} !important;
}`.trim());
  } else if (effModelBtn === "pill") {
    rules.push(`
[data-testid="model-selector-trigger"] {
  background-color: ${surfaceSoft} !important;
  border: ${noBorders ? "none" : `1px solid ${strongBrd}`} !important;
  border-radius: ${btnRad(999)}px !important;
  padding: 4px 12px !important;
  font-weight: 550 !important;
  box-shadow: 0 1px 3px rgba(0, 0, 0, ${isLight ? "0.05" : "0.22"}), inset 0 1px 0 rgba(255, 255, 255, ${isLight ? "0.7" : "0.06"}) !important;
  transition: background-color 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
}
[data-testid="model-selector-trigger"]:hover,
[data-testid="model-selector-trigger"]:where([data-state="open"], [aria-expanded="true"]) {
  border-color: ${noBorders ? "transparent" : `color-mix(in srgb, ${modelAccent} 50%, ${strongBrd})`} !important;
  background-color: ${pillHoverBg} !important;
}
[data-testid="model-selector-trigger"]:where([data-state="open"], [aria-expanded="true"]) {
  box-shadow: 0 0 0 2px color-mix(in srgb, ${modelAccent} ${isLight ? "14%" : "18%"}, transparent) !important;
}`.trim());
  } else if (effModelBtn === "bordered") {
    rules.push(`
[data-testid="model-selector-trigger"] {
  background-color: ${surfaceSoft} !important;
  border: ${noBorders ? "none" : `1px solid ${strongBrd}`} !important;
  border-radius: ${btnRad(8)}px !important;
  padding: 3px 9px !important;
  font-weight: 550 !important;
  transition: background-color 0.12s ease, border-color 0.12s ease;
}
[data-testid="model-selector-trigger"]:hover,
[data-testid="model-selector-trigger"]:where([data-state="open"], [aria-expanded="true"]) {
  border-color: ${noBorders ? "transparent" : `color-mix(in srgb, ${modelAccent} 52%, ${strongBrd})`} !important;
  background-color: ${pillHoverBg} !important;
}`.trim());
  } else if (effModelBtn === "mono") {
    rules.push(`
[data-testid="model-selector-trigger"],
[data-testid="model-selector-trigger"] * {
  font-family: var(--font-mono, "JetBrains Mono", "Cascadia Code", Consolas, monospace) !important;
}
[data-testid="model-selector-trigger"] {
  background-color: ${isLight ? "rgba(15, 23, 42, 0.045)" : "rgba(255, 255, 255, 0.045)"} !important;
  border: ${noBorders ? "none" : `1px solid ${strongBrd}`} !important;
  border-left: ${noBorders ? "none" : `2.5px solid ${modelAccent}`} !important;
  border-radius: ${btnRad(6)}px !important;
  padding: 3px 9px !important;
  font-size: 11.5px !important;
  font-weight: 550 !important;
  letter-spacing: -0.01em !important;
  transition: border-color 0.09s ease, background-color 0.09s ease;
}
[data-testid="model-selector-trigger"]:hover,
[data-testid="model-selector-trigger"]:where([data-state="open"], [aria-expanded="true"]) {
  border-color: ${noBorders ? "transparent" : `color-mix(in srgb, ${modelAccent} 62%, ${strongBrd})`} !important;
  background-color: color-mix(in srgb, ${modelAccent} ${isLight ? "10%" : "14%"}, transparent) !important;
}`.trim());
  }

  const menuSel = `:where([role="menu"], [role="listbox"], [data-popover-popup], [data-menu-popup], [data-radix-menu-content], [data-slot="dropdown-menu-content"], [data-slot="dropdown-menu-sub-content"], [data-slot="select-content"]):not(#rudex-studio-host):not(#rudex-studio-host *)`;
  const menuItemSel = `:where([role="menu"], [role="listbox"], [data-popover-popup], [data-menu-popup], [data-radix-menu-content], [data-slot="dropdown-menu-content"], [data-slot="dropdown-menu-sub-content"], [data-slot="select-content"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where([role="menuitem"], [role="option"])`;
  const ctxPopStyleSel = `[data-popover-popup]:has([data-testid="context-usage-panel"]), [data-popover-popup]:has([data-testid="model-quota-panel"])`;
  const styleSpecInset = isLight ? "inset 0 1px 0 rgba(255, 255, 255, 0.88)" : "inset 0 1px 0 rgba(255, 255, 255, 0.08)";

  if (us.modelSelector === "claude-code") {
    rules.push(`
${menuSel} {
  border-radius: ${overlayRad(13)}px !important;
  border: ${noBorders ? "none" : `1px solid ${hairline}`} !important;
  box-shadow: ${isLight ? "0 14px 36px -8px rgba(31, 30, 29, 0.13), 0 2px 8px rgba(31, 30, 29, 0.05)" : "0 18px 44px -10px rgba(0, 0, 0, 0.50), 0 4px 12px rgba(0, 0, 0, 0.28)"}, ${styleSpecInset} !important;
}
${menuSel}:not(:has([data-testid="context-usage-panel"])):not(:has([data-testid="model-quota-panel"])) {
  padding: 6px !important;
}
${menuItemSel} {
  border-radius: ${menuItemRad(8)}px !important;
  padding: 7px 10px !important;
  transition: background-color 0.11s ease, color 0.11s ease;
}
${menuItemSel}:where([data-highlighted], [aria-selected="true"], [data-state="checked"]) {
  background-color: color-mix(in srgb, ${modelAccent} ${isLight ? "12%" : "17%"}, transparent) !important;
}
${ctxPopStyleSel} {
  border-radius: ${overlayRad(14)}px !important;
}
[data-testid="context-usage-panel"] [role="img"] {
  height: 5px;
  border-radius: ${customCorners && customCorners.buttons === 0 ? 0 : 999}px;
}`.trim());
  } else if (us.modelSelector === "codex") {
    rules.push(`
${menuSel} {
  border-radius: ${overlayRad(16)}px !important;
  border: ${noBorders ? "none" : `1px solid ${strongBrd}`} !important;
  box-shadow: ${isLight ? "0 16px 40px -8px rgba(15, 23, 42, 0.15), 0 4px 12px rgba(15, 23, 42, 0.06)" : "0 20px 48px -10px rgba(0, 0, 0, 0.60), 0 6px 16px rgba(0, 0, 0, 0.34)"}, ${styleSpecInset} !important;
}
${menuSel}:not(:has([data-testid="context-usage-panel"])):not(:has([data-testid="model-quota-panel"])) {
  padding: 6px !important;
}
${menuItemSel} {
  border-radius: ${menuItemRad(10)}px !important;
  padding: 7px 11px !important;
  font-weight: 500;
  transition: background-color 0.12s ease, box-shadow 0.12s ease;
}
${menuItemSel}:where([data-highlighted], [aria-selected="true"], [data-state="checked"]) {
  background-color: ${hoverBg} !important;
  box-shadow: inset 2.5px 0 0 ${modelAccent};
}
${ctxPopStyleSel} {
  border-radius: ${overlayRad(16)}px !important;
}
[data-testid="context-usage-panel"] [role="img"] {
  height: 7px;
  border-radius: ${customCorners && customCorners.buttons === 0 ? 0 : 999}px;
}
[data-testid="context-usage-panel"] > div:nth-child(2) > span:first-child {
  font-weight: 600;
}
[data-testid="model-quota-panel"] .grid {
  border-radius: ${menuItemRad(10)}px;
}`.trim());
  } else if (us.modelSelector === "opencode") {
    rules.push(`
${menuSel} {
  border-radius: ${overlayRad(6)}px !important;
  border: ${noBorders ? "none" : `1px solid ${strongBrd}`} !important;
  border-left: ${noBorders ? "none" : `2px solid color-mix(in srgb, ${modelAccent} 72%, ${strongBrd})`} !important;
  box-shadow: ${isLight ? "0 10px 26px -6px rgba(15, 23, 42, 0.14)" : "0 16px 36px -8px rgba(0, 0, 0, 0.58)"} !important;
}
${menuSel}:not(:has([data-testid="context-usage-panel"])):not(:has([data-testid="model-quota-panel"])) {
  padding: 4px !important;
}
${menuItemSel} {
  border-radius: ${menuItemRad(4)}px !important;
  padding: 5px 8px !important;
  font-family: var(--font-mono, "JetBrains Mono", Consolas, monospace) !important;
  font-size: 12px !important;
  transition: background-color 0.08s ease;
}
${menuItemSel}:where([data-highlighted], [aria-selected="true"], [data-state="checked"]) {
  background-color: color-mix(in srgb, ${modelAccent} ${isLight ? "14%" : "18%"}, transparent) !important;
  box-shadow: inset 2px 0 0 ${modelAccent};
}
${ctxPopStyleSel} {
  border-radius: ${overlayRad(6)}px !important;
  font-family: var(--font-mono, "JetBrains Mono", Consolas, monospace) !important;
}
[data-testid="context-usage-panel"] :where(div, span, dt, dd) {
  font-family: var(--font-mono, "JetBrains Mono", Consolas, monospace) !important;
}
[data-testid="context-usage-panel"] [role="img"],
[data-testid="context-usage-panel"] [role="img"] > div {
  border-radius: ${customCorners && customCorners.buttons === 0 ? 0 : 2}px !important;
}
[data-testid="context-usage-panel"] dl > span {
  border-radius: ${customCorners && customCorners.buttons === 0 ? 0 : 2}px !important;
}
[data-testid="model-quota-panel"] .grid {
  border-radius: ${menuItemRad(4)}px !important;
}`.trim());
  }

  if (us.modelMenuDensity === "compact") {
    rules.push(`${menuItemSel} {\n  padding-top: 4px !important;\n  padding-bottom: 4px !important;\n  min-height: 26px !important;\n}`);
  } else if (us.modelMenuDensity === "comfortable") {
    rules.push(`${menuItemSel} {\n  padding-top: 8px !important;\n  padding-bottom: 8px !important;\n  min-height: 36px !important;\n}`);
  }

  return rules.join("\n");
}

function normalizeAppearance(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const preset = teFindThemePreset(src.presetId);
  const presetId = preset ? preset.id : "native";

  const wpSrc = src.wallpaper && typeof src.wallpaper === "object" ? src.wallpaper : {};
  const wpType =
    wpSrc.type === "gradient" || wpSrc.type === "image" || wpSrc.type === "video"
      ? wpSrc.type
      : "none";
  const gradPresetObj = teFindGradientPreset(wpSrc.gradientPreset) || GRADIENT_PRESETS[0];
  const rawGradColors = Array.isArray(wpSrc.gradColors) ? wpSrc.gradColors : gradPresetObj.colors;
  const gradColors = [
    teValidHex(rawGradColors[0], gradPresetObj.colors[0]),
    teValidHex(rawGradColors[1], gradPresetObj.colors[1]),
    teValidHex(rawGradColors[2], gradPresetObj.colors[2] || gradPresetObj.colors[1]),
  ];

  const tySrc = src.typography && typeof src.typography === "object" ? src.typography : {};
  const sanitizeSlotFont = (val, fallback, group) => {
    if (!val || val === "inherit") return fallback;
    if (val === "custom") return "custom";
    const found = teFindFontAny(group, val);
    return found ? found.id : fallback;
  };
  const uiFontId = sanitizeSlotFont(tySrc.uiFont, "system", "ui");
  const monoFontId = sanitizeSlotFont(tySrc.monoFont, "system", "mono");
  const inputFontId = sanitizeSlotFont(tySrc.inputFont, "inherit", "ui");
  const userMsgFontId = sanitizeSlotFont(tySrc.userMsgFont, "inherit", "ui");
  const agentFontId = sanitizeSlotFont(tySrc.agentFont, "inherit", "ui");
  const thinkingFontId = sanitizeSlotFont(tySrc.thinkingFont, "inherit", "ui");
  const rawChatW = teClamp(Math.round(Number(tySrc.chatMaxWidth) || 0), 0, 1200, 0);
  const chatMaxWidth = rawChatW > 0 && rawChatW < 680 ? 680 : rawChatW;
  const density =
    tySrc.density === "compact" || tySrc.density === "spacious" ? tySrc.density : "comfortable";

  const rawLineHeight = Number(tySrc.lineHeight);
  const lineHeight = Number.isFinite(rawLineHeight)
    ? Math.round(teClamp(rawLineHeight, 1.25, 1.9, 1.55) * 100) / 100
    : 1.55;
  const normSlotSize = (val, min, max) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(teClamp(n, min, max, 0));
  };

  const mediaFile =
    typeof wpSrc.mediaFile === "string" && /^[a-zA-Z0-9._-]{1,120}$/.test(wpSrc.mediaFile.trim())
      ? wpSrc.mediaFile.trim()
      : "";
  const mediaUrl = teValidMediaUrl(wpSrc.mediaUrl);

  const messageStyle =
    src.messageStyle === "solid" || src.messageStyle === "minimal" ? src.messageStyle : "glass";

  const isPresentNum = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
  const rawRadius = isPresentNum(src.radius)
    ? Math.round(teClamp(src.radius, 0, 28, DEFAULT_APPEARANCE.radius))
    : DEFAULT_APPEARANCE.radius;
  const cSrc = src.corners && typeof src.corners === "object" ? src.corners : {};
  const cornerMode = cSrc.mode === "custom" ? "custom" : "linked";
  const allRadius = isPresentNum(cSrc.all)
    ? Math.round(teClamp(cSrc.all, 0, 28, rawRadius))
    : rawRadius;
  const effRadius = cornerMode === "linked" ? allRadius : rawRadius;
  const normCorner = (val, max, fallback) =>
    isPresentNum(val) ? Math.round(teClamp(val, 0, max, fallback)) : fallback;

  const corners = {
    mode: cornerMode,
    all: allRadius,
    messages: normCorner(cSrc.messages, 28, allRadius),
    composer: normCorner(cSrc.composer, 28, allRadius),
    buttons: normCorner(cSrc.buttons, 28, cornerMode === "linked" ? allRadius : DEFAULT_APPEARANCE.corners.buttons),
    cards: normCorner(cSrc.cards, 28, allRadius),
    code: normCorner(cSrc.code, 24, cornerMode === "linked" ? Math.min(24, allRadius) : DEFAULT_APPEARANCE.corners.code),
    sidebar: normCorner(cSrc.sidebar, 24, cornerMode === "linked" ? Math.min(24, allRadius) : DEFAULT_APPEARANCE.corners.sidebar),
    overlays: normCorner(cSrc.overlays, 28, cornerMode === "linked" ? allRadius : DEFAULT_APPEARANCE.corners.overlays),
    inputs: normCorner(cSrc.inputs, 24, cornerMode === "linked" ? Math.min(24, allRadius) : DEFAULT_APPEARANCE.corners.inputs),
  };

  const gradStyle =
    wpSrc.gradStyle === "radial" || wpSrc.gradStyle === "mesh" ? wpSrc.gradStyle : "linear";
  const wpFit =
    wpSrc.fit === "contain" || wpSrc.fit === "fill" ? wpSrc.fit : "cover";
  const tintBlend =
    wpSrc.tintBlend === "multiply" ||
    wpSrc.tintBlend === "screen" ||
    wpSrc.tintBlend === "overlay" ||
    wpSrc.tintBlend === "soft-light"
      ? wpSrc.tintBlend
      : "normal";
  const rawRate = Number(wpSrc.playbackRate);
  const playbackRate = Number.isFinite(rawRate)
    ? Math.round(teClamp(rawRate, 0.25, 2.0, 1) * 100) / 100
    : 1;

  const snowRaw = src.seasonalSnow !== undefined ? src.seasonalSnow : src.holidaySnow;
  const composerEffect =
    src.composerEffect === "none" || src.composerEffect === "snow" || src.composerEffect === "autumn"
      ? src.composerEffect
      : (snowRaw === false ? "none" : "snow");
  const teClampOpt = (val, lo, hi, fb) => (val === null || val === undefined || val === "" ? fb : Math.round(teClamp(val, lo, hi, fb)));
  const resolvePileMode = (obj, defMode) => {
    const raw = typeof obj.pileMode === "string" ? obj.pileMode.trim().toLowerCase() : "";
    const valid = raw === "none" || raw === "light" || raw === "heavy" ? raw : "";
    if (obj.pile === false) return "none";
    return valid || defMode;
  };
  const alSrc = src.autumnLeaves && typeof src.autumnLeaves === "object" ? src.autumnLeaves : {};
  const alPalRaw = typeof alSrc.palette === "string" ? alSrc.palette.trim().toLowerCase() : "";
  const autumnPalette =
    alPalRaw === "amber" || alPalRaw === "crimson" || alPalRaw === "nordic"
      ? alPalRaw
      : "classic";
  const normFpsMode = (v) => {
    const s = typeof v === "string" || typeof v === "number" ? String(v).trim().toLowerCase() : "";
    if (s === "30" || s === "60" || s === "120" || s === "auto") return s;
    if (["max","native","unlimited","144","240"].includes(s)) return "120";
    return "auto";
  };
  const alPileMode = resolvePileMode(alSrc, TE_DEFAULT_AUTUMN_LEAVES.pileMode);
  const autumnLeaves = {
    density: teClampOpt(alSrc.density, 15, 100, TE_DEFAULT_AUTUMN_LEAVES.density),
    wind: teClampOpt(alSrc.wind, 0, 100, TE_DEFAULT_AUTUMN_LEAVES.wind),
    fallHeight: teClampOpt(alSrc.fallHeight, 80, 360, TE_DEFAULT_AUTUMN_LEAVES.fallHeight),
    pile: alPileMode !== "none",
    pileMode: alPileMode,
    pileAmount: teClampOpt(alSrc.pileAmount, 25, 250, TE_DEFAULT_AUTUMN_LEAVES.pileAmount),
    pileCursor: alSrc.pileCursor !== false,
    cornerGlow: alSrc.cornerGlow !== false,
    typingGust: alSrc.typingGust !== false,
    cursorRepel: alSrc.cursorRepel !== false,
    cursorFade: alSrc.cursorFade === true,
    cursorStrength: teClampOpt(alSrc.cursorStrength, 10, 200, TE_DEFAULT_AUTUMN_LEAVES.cursorStrength),
    pauseOnBlur: alSrc.pauseOnBlur !== false,
    fpsMode: normFpsMode(alSrc.fpsMode),
    palette: autumnPalette,
  };
  const scSrc = src.snowConfig && typeof src.snowConfig === "object" ? src.snowConfig : {};
  const scPalRaw = typeof scSrc.palette === "string" ? scSrc.palette.trim().toLowerCase() : "";
  const snowPalette =
    scPalRaw === "glacier" || scPalRaw === "aurora" || scPalRaw === "silver"
      ? scPalRaw
      : "classic";
  const scPileMode = resolvePileMode(scSrc, TE_DEFAULT_SNOW_CONFIG.pileMode);
  const snowConfig = {
    pile: scPileMode !== "none",
    pileMode: scPileMode,
    pileAmount: teClampOpt(scSrc.pileAmount, 25, 250, TE_DEFAULT_SNOW_CONFIG.pileAmount),
    pileCursor: scSrc.pileCursor !== false,
    cursorRepel: scSrc.cursorRepel !== false,
    cursorFade: scSrc.cursorFade === true,
    cursorStrength: teClampOpt(scSrc.cursorStrength, 10, 200, TE_DEFAULT_SNOW_CONFIG.cursorStrength),
    density: teClampOpt(scSrc.density, 15, 100, TE_DEFAULT_SNOW_CONFIG.density),
    wind: teClampOpt(scSrc.wind, 0, 100, TE_DEFAULT_SNOW_CONFIG.wind),
    fallHeight: teClampOpt(scSrc.fallHeight, 80, 360, TE_DEFAULT_SNOW_CONFIG.fallHeight),
    cornerGlow: scSrc.cornerGlow !== false,
    typingGust: scSrc.typingGust !== false,
    pauseOnBlur: scSrc.pauseOnBlur !== false,
    fpsMode: normFpsMode(scSrc.fpsMode),
    palette: snowPalette,
    engine: scSrc.engine === "native" ? "native" : "rudex",
  };
  const hiddenElements = teNormalizeHiddenElements(src.hiddenElements);
  const nativeContextIndicator =
    src.nativeContextIndicator === true ? true : (src.nativeContextIndicator === false ? false : null);
  const cwSrc = src.contextWindow && typeof src.contextWindow === "object" ? src.contextWindow : {};
  const optHex = (v) => teValidHex(v, "");
  const contextWindow = {
    barInstructionsColor: optHex(cwSrc.barInstructionsColor),
    barChatColor: optHex(cwSrc.barChatColor),
    barTrackColor: optHex(cwSrc.barTrackColor),
    ringColor: optHex(cwSrc.ringColor),
    accentWarnColor: optHex(cwSrc.accentWarnColor),
    bgOpacity: Math.round(teClamp(cwSrc.bgOpacity, 35, 100, TE_DEFAULT_CONTEXT_WINDOW.bgOpacity)),
    blur: Math.round(teClamp(cwSrc.blur, 0, 40, TE_DEFAULT_CONTEXT_WINDOW.blur)),
    radius: Math.round(teClamp(cwSrc.radius, 0, 28, TE_DEFAULT_CONTEXT_WINDOW.radius)),
    compact: Boolean(cwSrc.compact),
    showUsageSection: cwSrc.showUsageSection !== false,
  };

  return {
    presetId,
    uiPolish: src.uiPolish !== false,
    seasonalSnow: composerEffect === "snow",
    composerEffect,
    autumnLeaves,
    snowConfig,
    hiddenElements,
    nativeContextIndicator,
    contextWindow,
    hideSnowDismissBtn: src.hideSnowDismissBtn === true,
    customAccent: Boolean(src.customAccent),
    accentColor: teValidHex(src.accentColor, DEFAULT_APPEARANCE.accentColor),
    canvasBg: teValidHex(src.canvasBg, DEFAULT_APPEARANCE.canvasBg),
    cardBg: teValidHex(src.cardBg, DEFAULT_APPEARANCE.cardBg),
    customSidebarBg: Boolean(src.customSidebarBg),
    sidebarBg: teValidHex(src.sidebarBg, DEFAULT_APPEARANCE.sidebarBg),
    customBorderColor: Boolean(src.customBorderColor),
    borderColor: teValidHex(src.borderColor, DEFAULT_APPEARANCE.borderColor),
    glassOpacity: Math.round(teClamp(src.glassOpacity, 15, 100, DEFAULT_APPEARANCE.glassOpacity)),
    sidebarOpacity: Math.round(teClamp(src.sidebarOpacity, 15, 100, DEFAULT_APPEARANCE.sidebarOpacity)),
    glassBlur: Math.round(teClamp(src.glassBlur, 0, 36, DEFAULT_APPEARANCE.glassBlur)),
    messageCardOpacity: Math.round(teClamp(src.messageCardOpacity, 0, 96, DEFAULT_APPEARANCE.messageCardOpacity)),
    messageStyle,
    borderPreset: src.borderPreset === "airy" || src.borderPreset === "contrast" ? src.borderPreset : "crisp",
    borderStrength: Math.round(teClamp(src.borderStrength, 0, 100, DEFAULT_APPEARANCE.borderStrength)),
    highContrastText: src.highContrastText !== false,
    overridesPaused: Boolean(src.overridesPaused),
    elementOverrides: teNormalizeElementOverrides(src.elementOverrides),
    radius: effRadius,
    corners,
    wallpaper: {
      type: wpType,
      gradientPreset: gradPresetObj.id,
      gradStyle,
      gradColors,
      gradAngle: Math.round(teClamp(wpSrc.gradAngle, 0, 360, gradPresetObj.angle)),
      gradAnimated: wpSrc.gradAnimated !== false,
      gradSpeed: Math.round(teClamp(wpSrc.gradSpeed, 6, 40, DEFAULT_APPEARANCE.wallpaper.gradSpeed)),
      mediaFile: mediaUrl ? mediaFile : "",
      mediaUrl,
      mediaMime: typeof wpSrc.mediaMime === "string" ? wpSrc.mediaMime.slice(0, 60) : "",
      fit: wpFit,
      posX: Math.round(teClamp(wpSrc.posX, 0, 100, 50)),
      posY: Math.round(teClamp(wpSrc.posY, 0, 100, 50)),
      offsetX: Math.round(teClamp(wpSrc.offsetX, -50, 50, 0)),
      offsetY: Math.round(teClamp(wpSrc.offsetY, -50, 50, 0)),
      dim: Math.round(teClamp(wpSrc.dim, 0, 85, DEFAULT_APPEARANCE.wallpaper.dim)),
      blur: Math.round(teClamp(wpSrc.blur, 0, 24, DEFAULT_APPEARANCE.wallpaper.blur)),
      opacity: Math.round(teClamp(wpSrc.opacity, 15, 100, DEFAULT_APPEARANCE.wallpaper.opacity)),
      brightness: Math.round(teClamp(wpSrc.brightness, 40, 160, 100)),
      contrast: Math.round(teClamp(wpSrc.contrast, 50, 160, 100)),
      saturate: Math.round(teClamp(wpSrc.saturate, 0, 200, DEFAULT_APPEARANCE.wallpaper.saturate)),
      hue: Math.round(teClamp(wpSrc.hue, -180, 180, 0)),
      scale: Math.round(teClamp(wpSrc.scale, 50, 250, DEFAULT_APPEARANCE.wallpaper.scale)),
      rotate: Math.round(teClamp(wpSrc.rotate, -180, 180, 0)),
      flipX: Boolean(wpSrc.flipX),
      flipY: Boolean(wpSrc.flipY),
      vignette: Math.round(teClamp(wpSrc.vignette, 0, 90, 0)),
      tintEnabled: Boolean(wpSrc.tintEnabled),
      tintOpacity: Math.round(teClamp(wpSrc.tintOpacity, 0, 75, DEFAULT_APPEARANCE.wallpaper.tintOpacity)),
      tintBlend,
      playbackRate,
      pauseWhenHidden: wpSrc.pauseWhenHidden !== false,
    },
    typography: {
      uiFont: uiFontId,
      monoFont: monoFontId,
      inputFont: inputFontId,
      userMsgFont: userMsgFontId,
      agentFont: agentFontId,
      thinkingFont: thinkingFontId,
      uiFontCustom: teSanitizeCustomFontName(tySrc.uiFontCustom),
      inputFontCustom: teSanitizeCustomFontName(tySrc.inputFontCustom),
      userMsgFontCustom: teSanitizeCustomFontName(tySrc.userMsgFontCustom),
      agentFontCustom: teSanitizeCustomFontName(tySrc.agentFontCustom),
      thinkingFontCustom: teSanitizeCustomFontName(tySrc.thinkingFontCustom),
      monoFontCustom: teSanitizeCustomFontName(tySrc.monoFontCustom),
      fontSize: Math.round(teClamp(tySrc.fontSize, 12, 18, DEFAULT_APPEARANCE.typography.fontSize)),
      uiFontSize: normSlotSize(tySrc.uiFontSize, 11, 20),
      inputFontSize: normSlotSize(tySrc.inputFontSize, 12, 22),
      agentFontSize: normSlotSize(tySrc.agentFontSize, 12, 22),
      codeFontSize: normSlotSize(tySrc.codeFontSize, 11, 20),
      lineHeight,
      chatMaxWidth,
      density,
    },
    uiStyle: teNormalizeUiStyle(src.uiStyle),
  };
}

function teHasCustomCorners(cfg) {
  const c = cfg && cfg.corners ? cfg.corners : DEFAULT_APPEARANCE.corners;
  if (c.mode === "custom") return true;
  return c.all !== 12 || cfg.radius !== 12;
}

function teResolveCornerRadii(rawOrNormalized) {
  const cfg = rawOrNormalized && rawOrNormalized.corners ? rawOrNormalized : normalizeAppearance(rawOrNormalized);
  const c = cfg.corners || DEFAULT_APPEARANCE.corners;
  if (c.mode === "custom") {
    return {
      mode: "custom",
      base: c.all,
      messages: c.messages,
      composer: c.composer,
      buttons: c.buttons,
      cards: c.cards,
      code: c.code,
      inlineCode: Math.max(0, Math.min(c.code, Math.round(c.code * 0.5))),
      sidebar: c.sidebar,
      tabs: Math.max(0, c.sidebar - 2),
      overlays: c.overlays,
      menuItem: Math.max(0, Math.round(c.overlays * 0.65)),
      inputs: c.inputs,
    };
  }
  const r = c.all;
  return {
    mode: "linked",
    base: r,
    messages: r,
    composer: r,
    buttons: r,
    cards: r,
    code: r,
    inlineCode: Math.max(0, Math.min(r, Math.round(r * 0.5))),
    sidebar: r,
    tabs: Math.max(0, r - 2),
    overlays: r,
    menuItem: Math.max(0, Math.round(r * 0.7)),
    inputs: r,
  };
}

function teHasCustomTypography(cfg) {
  const ty = cfg.typography;
  return (
    ty.uiFont !== "system" ||
    ty.monoFont !== "system" ||
    ty.inputFont !== "inherit" ||
    ty.userMsgFont !== "inherit" ||
    ty.agentFont !== "inherit" ||
    ty.thinkingFont !== "inherit" ||
    ty.fontSize !== 14 ||
    ty.uiFontSize !== 0 ||
    ty.inputFontSize !== 0 ||
    ty.agentFontSize !== 0 ||
    ty.codeFontSize !== 0 ||
    ty.lineHeight !== 1.55 ||
    ty.chatMaxWidth !== 0 ||
    ty.density !== "comfortable"
  );
}

function teHasActiveWallpaper(cfg) {
  const wp = cfg.wallpaper;
  return wp.type !== "none" && (wp.type === "gradient" || Boolean(wp.mediaUrl));
}

function teHasCustomContextWindow(cfg) {
  const cw = cfg && cfg.contextWindow ? cfg.contextWindow : TE_DEFAULT_CONTEXT_WINDOW;
  return Boolean(
    cw.barInstructionsColor ||
    cw.barChatColor ||
    cw.barTrackColor ||
    cw.ringColor ||
    cw.accentWarnColor ||
    cw.bgOpacity !== TE_DEFAULT_CONTEXT_WINDOW.bgOpacity ||
    cw.blur !== TE_DEFAULT_CONTEXT_WINDOW.blur ||
    cw.radius !== TE_DEFAULT_CONTEXT_WINDOW.radius ||
    cw.compact === true ||
    cw.showUsageSection === false ||
    (cfg && cfg.nativeContextIndicator === false)
  );
}

// Returns true when appearance matches out-of-the-box DEFAULT_APPEARANCE (native preset + uiPolish + default Rudex snow).
// CSS skipped only when teNeedsThemeStyleInjection(cfg) is false.
function isAppearanceNativeDefault(raw) {
  const cfg = normalizeAppearance(raw);
  const effSnowEngine = cfg.snowConfig && cfg.snowConfig.engine === "native" ? "native" : "rudex";
  return (
    cfg.presetId === "native" &&
    !cfg.customAccent &&
    !cfg.customSidebarBg &&
    !cfg.customBorderColor &&
    cfg.uiPolish === true &&
    cfg.composerEffect === "snow" &&
    cfg.seasonalSnow !== false &&
    effSnowEngine === "rudex" &&
    cfg.hideSnowDismissBtn !== true &&
    cfg.borderPreset === "crisp" &&
    cfg.borderStrength === 50 &&
    cfg.radius === 12 &&
    !teHasCustomCorners(cfg) &&
    cfg.messageStyle === "glass" &&
    cfg.wallpaper.type === "none" &&
    !teHasCustomTypography(cfg) &&
    !teHasCustomUiStyle(cfg) &&
    !teHasCustomContextWindow(cfg) &&
    !teHasHiddenElements(cfg) &&
    (!Array.isArray(cfg.elementOverrides) || cfg.elementOverrides.length === 0)
  );
}

function teNeedsThemeStyleInjection(cfg, opts) {
  const hasThemeOverride = cfg.presetId !== "native";
  const hasAccentOverride = Boolean(cfg.customAccent);
  const hasSidebarOverride = Boolean(cfg.customSidebarBg);
  const hasBorderColorOverride = Boolean(cfg.customBorderColor);
  const hasWallpaper = teHasActiveWallpaper(cfg);
  const hasCustomTypo = teHasCustomTypography(cfg);
  const hasCornersOverride = teHasCustomCorners(cfg);
  const hasUiStyle = teHasCustomUiStyle(cfg);
  const hasContextWindowCfg = teHasCustomContextWindow(cfg);
  const hasHiddenElements = teHasHiddenElements(cfg);
  const hasElementOverrides = !cfg.overridesPaused && Array.isArray(cfg.elementOverrides) && cfg.elementOverrides.length > 0;
  const hasBorderPreset = cfg.borderPreset !== "crisp";
  const hasSurfaceOverride =
    hasCornersOverride || hasBorderPreset || cfg.radius !== 12 || cfg.borderStrength !== 50 || cfg.messageStyle !== "glass";
  const hasAutumnEffect = cfg.composerEffect === "autumn";
  const hasSeasonalSnowOff = cfg.composerEffect !== "snow" || cfg.seasonalSnow === false;
  const forceNative = Boolean(opts && opts.forceNativeSnow);
  const hasRudexSnow = !hasSeasonalSnowOff && !forceNative && (!cfg.snowConfig || cfg.snowConfig.engine !== "native");
  const hasHideSnowBtn = cfg.hideSnowDismissBtn === true;
  return Boolean(
    hasThemeOverride || hasAccentOverride || hasSidebarOverride || hasBorderColorOverride ||
    hasWallpaper || hasCustomTypo || hasSurfaceOverride || hasUiStyle || hasContextWindowCfg ||
    hasHiddenElements || hasElementOverrides || cfg.uiPolish || hasSeasonalSnowOff ||
    hasAutumnEffect || hasRudexSnow || hasHideSnowBtn
  );
}

function teResolveThemeVars(cfg) {
  const preset = teFindThemePreset(cfg.presetId) || THEME_PRESETS[0];
  if (cfg.presetId === "custom") {
    const light = teIsLightColor(cfg.canvasBg);
    return {
      mode: light ? "light" : "dark",
      accentColor: cfg.accentColor,
      canvasBg: cfg.canvasBg,
      cardBg: cfg.cardBg,
      sidebarBg: cfg.customSidebarBg ? cfg.sidebarBg : teMixHex(cfg.canvasBg, cfg.cardBg, 0.55),
      fgColor: light ? "#141418" : "#f1f2f6",
      mutedColor: light ? "#5c5c66" : "#9aa0b0",
      borderColor: cfg.customBorderColor
        ? cfg.borderColor
        : (light ? teMixHex(cfg.cardBg, "#000000", 0.12) : teMixHex(cfg.cardBg, "#ffffff", 0.12)),
      glassOpacity: cfg.glassOpacity,
      sidebarOpacity: cfg.sidebarOpacity,
      glassBlur: cfg.glassBlur,
      borderStrength: cfg.borderStrength,
      messageStyle: cfg.messageStyle,
      radius: cfg.radius,
    };
  }
  return Object.assign({}, preset.vars, {
    mode: preset.mode,
    accentColor: cfg.customAccent ? cfg.accentColor : preset.vars.accentColor,
    sidebarBg: cfg.customSidebarBg ? cfg.sidebarBg : preset.vars.sidebarBg,
    borderColor: cfg.customBorderColor ? cfg.borderColor : preset.vars.borderColor,
    glassOpacity: cfg.glassOpacity,
    sidebarOpacity: cfg.sidebarOpacity,
    glassBlur: cfg.glassBlur,
    borderStrength: cfg.borderStrength,
    messageStyle: cfg.messageStyle,
    radius: cfg.radius,
  });
}

function teBuildGradientCss(wp) {
  const c1 = teValidHex(wp.gradColors && wp.gradColors[0], "#0f172a");
  const c2 = teValidHex(wp.gradColors && wp.gradColors[1], "#1e1b4b");
  const c3 = teValidHex(wp.gradColors && wp.gradColors[2], "#09090b");
  const posX = Math.round(teClamp(wp.posX, 0, 100, 50));
  const posY = Math.round(teClamp(wp.posY, 0, 100, 50));
  if (wp.gradStyle === "radial") {
    return `radial-gradient(circle at ${posX}% ${posY}%, ${c1} 0%, ${c2} 52%, ${c3} 100%)`;
  }
  if (wp.gradStyle === "mesh") {
    return `radial-gradient(at ${Math.max(10, posX - 25)}% ${Math.max(10, posY - 25)}%, ${c1} 0px, transparent 58%), radial-gradient(at ${Math.min(90, posX + 25)}% ${Math.min(90, posY + 15)}%, ${c2} 0px, transparent 60%), radial-gradient(at 50% 90%, ${c1} 0px, ${c3} 72%)`;
  }
  return `linear-gradient(${Math.round(teClamp(wp.gradAngle, 0, 360, 135))}deg, ${c1} 0%, ${c2} 50%, ${c3} 100%)`;
}

function teBuildCornerRadiusCss(cfg, c) {
  const isCustom = c.mode === "custom";
  const base = c.base;
  const xs = base === 0 ? 0 : Math.max(2, Math.round(base * 0.35));
  const sm = base === 0 ? 0 : Math.max(3, Math.round(base * 0.6));
  const md = base === 0 ? 0 : Math.max(4, Math.round(base * 0.8));
  const lg = base;
  const xl = base === 0 ? 0 : Math.round(base * 1.25);
  const xl2 = base === 0 ? 0 : Math.round(base * 1.6);
  const xl3 = base === 0 ? 0 : Math.round(base * 2.0);
  const xl4 = base === 0 ? 0 : Math.round(base * 2.4);

  const btnPillRule = c.buttons <= 6 || isCustom
    ? `
body :where(button[class*="rounded-full"]:not(#rudex-studio-host):not(#rudex-studio-host *):not([data-rudex-comp-send="1"]):not([data-testid="context-usage-indicator"]):not([role="switch"]):not([role="radio"]):not([class*="size-4"]):not([class*="size-5"]):not([class*="size-6"]):not([class*="w-4"]):not([class*="w-5"]):not([class*="w-6"]):not([data-rudex-ignore="1"])) {
  border-radius: ${c.buttons}px !important;
}`
    : "";

  const dirRoundExcl = ':not([class*="rounded-t-"]):not([class*="rounded-b-"]):not([class*="rounded-l-"]):not([class*="rounded-r-"]):not([class*="rounded-tl-"]):not([class*="rounded-tr-"]):not([class*="rounded-bl-"]):not([class*="rounded-br-"]):not([class*="rounded-s-"]):not([class*="rounded-e-"])';
  const linkedFallbackCss = !isCustom
    ? `
:where([class*="rounded-"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(#rudex-bg):not(#rudex-bg *):not([data-rudex-ignore="1"]):not(.rounded-none):not(.rounded-full):not([class*="rounded-full"])${dirRoundExcl}:not([role="switch"]):not([role="switch"] *):not([role="radio"]):not(input[type="radio"]):not(input[type="checkbox"]):not(svg):not(svg *):not(.katex):not(.mermaid) {
  border-radius: ${base}px !important;
}
:where([class*="rounded-sm"], [class*="rounded-xs"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([class*="rounded-full"])${dirRoundExcl}:not([role="switch"]):not([role="radio"]):not(svg):not(svg *):not([data-rudex-ignore="1"]) {
  border-radius: ${sm}px !important;
}
:where([class*="rounded-md"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([class*="rounded-full"])${dirRoundExcl}:not([role="switch"]):not([role="radio"]):not(svg):not(svg *):not([data-rudex-ignore="1"]) {
  border-radius: ${md}px !important;
}
:where([class*="rounded-lg"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([class*="rounded-full"])${dirRoundExcl}:not([role="switch"]):not([role="radio"]):not(svg):not(svg *):not([data-rudex-ignore="1"]) {
  border-radius: ${lg}px !important;
}
:where([class*="rounded-xl"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([class*="rounded-full"])${dirRoundExcl}:not([role="switch"]):not([role="radio"]):not(svg):not(svg *):not([data-rudex-ignore="1"]) {
  border-radius: ${xl}px !important;
}
:where([class*="rounded-2xl"], [class*="rounded-3xl"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([class*="rounded-full"])${dirRoundExcl}:not([role="switch"]):not([role="radio"]):not(svg):not(svg *):not([data-rudex-ignore="1"]) {
  border-radius: ${xl2}px !important;
}`
    : "";

  return `
:root, html, body {
  --radius: ${base}px !important;
  --radius-xs: ${xs}px !important;
  --radius-sm: ${sm}px !important;
  --radius-md: ${md}px !important;
  --radius-lg: ${lg}px !important;
  --radius-xl: ${xl}px !important;
  --radius-2xl: ${xl2}px !important;
  --radius-3xl: ${xl3}px !important;
  --radius-4xl: ${xl4}px !important;
  --rudex-r-messages: ${c.messages}px;
  --rudex-r-composer: ${c.composer}px;
  --rudex-r-buttons: ${c.buttons}px;
  --rudex-r-cards: ${c.cards}px;
  --rudex-r-code: ${c.code}px;
  --rudex-r-sidebar: ${c.sidebar}px;
  --rudex-r-overlays: ${c.overlays}px;
  --rudex-r-inputs: ${c.inputs}px;
}
${linkedFallbackCss}
[data-testid="agent-response"],
[data-testid="user-message-bubble"],
[data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  border-radius: ${c.messages}px !important;
}
[data-rudex-theme-composer="1"],
[data-rudex-theme-composer="1"] > :where(div, form, section):has(:is(textarea, [contenteditable="true"], [role="textbox"])):not([data-rudex-comp-stack="1"]),
[data-rudex-theme-composer="1"] :where(div, form, section)[class*="rounded-"]:has(:is(textarea, [contenteditable="true"], [role="textbox"])):not([data-rudex-comp-stack="1"]):not(button):not([role="button"]),
:where(div, form, section)[class*="rounded-"]:has(> [data-rudex-theme-composer="1"]):not(main):not(body):not([data-rudex-bg-shell="1"]):not([data-rudex-comp-wrap="1"]):not(#rudex-studio-host *),
form:has(textarea)${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
form:has([contenteditable="true"])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
[data-testid="composer"]:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
.composer-container:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
div:has(> textarea[placeholder])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not(#rudex-studio-host *) {
  border-radius: ${c.composer}px !important;
}
body :where(button, [role="button"], [data-slot="button"], [data-slot="toggle"], [data-testid="model-selector-trigger"], [data-testid="send-button-loading"], [data-testid="send-button-pending"], [data-testid="input-cancel-button"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([role="switch"]):not([role="radio"]):not([class*="rounded-full"]):not([data-rudex-ignore="1"]) {
  border-radius: ${c.buttons}px !important;
}${btnPillRule}
body :where([data-slot="card"], [class*="bg-card"], details, [data-testid*="card"], [data-testid*="tool"], [data-testid*="artifact"], [data-testid="agent-response"] :where(div, section, article)[class*="border"][class*="rounded-"]):not(button):not(input):not(textarea):not(pre):not([role="dialog"]):not([role="alertdialog"]):not([role="menu"]):not([role="listbox"]):not([role="tooltip"]):not([data-testid="agent-response"]):not([data-testid="user-message-content"]):not([data-testid="user-message-bubble"]):not([data-testid="composer"]):not(aside):not(nav):not(#rudex-studio-host):not(#rudex-studio-host *) {
  border-radius: ${c.cards}px !important;
}
:where([data-testid="agent-response"], [data-markdown-root], main) :where(pre, [class*="code-block"], [data-testid*="code-block"], div:has(> pre)) {
  border-radius: ${c.code}px !important;
}
:where([data-testid="agent-response"], [data-markdown-root]) code:not(pre code) {
  border-radius: ${c.inlineCode}px !important;
}
:where(aside, nav[aria-label], [data-testid="sidebar"], [data-rudex-bg-sidebar="1"]) :where(a, button, [role="listitem"], [role="treeitem"], [role="option"], [data-conversation-id], [data-cascade-id], [data-session-id], [data-chat-id], [class*="rounded-"]):not([role="switch"]):not([role="radio"]):not([class*="rounded-full"]):not(svg):not(img),
[role="tablist"],
[data-slot="tabs-list"] {
  border-radius: ${c.sidebar}px !important;
}
[role="tab"],
[data-slot="tabs-trigger"] {
  border-radius: ${c.tabs}px !important;
}
:where([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [data-popover-popup], [data-menu-popup], [data-radix-popper-content-wrapper] > *, [data-radix-menu-content], .agy-overlay, [data-slot="dialog-content"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"], [data-slot="dropdown-menu-sub-content"], [data-slot="select-content"], [data-slot="tooltip-content"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  border-radius: ${c.overlays}px !important;
}
:where([role="menuitem"], [role="option"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  border-radius: ${c.menuItem}px !important;
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), select, [role="combobox"], [data-slot="input"], [data-slot="badge"], [class*="badge"], [class*="chip"], [class*="pill"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([role="switch"]) {
  border-radius: ${c.inputs}px !important;
}
`.trim();
}

function teBuildContextWindowCss(cfg, vars, isLight, hasThemeOverride, hasWallpaper, isGlassTheme, effectiveBorder, cRadii, hasCornersOverride, hasAccentOverride) {
  const cw = (cfg && cfg.contextWindow) || TE_DEFAULT_CONTEXT_WINDOW;
  const hideRule = `html[data-rudex-ctx-indicator="off"] [data-testid="context-usage-indicator"],
html[data-rudex-ctx-indicator="off"] [data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"]:not(#rudex-studio-host) {
  display: none !important;
}`;
  const hasExplicitCw = teHasCustomContextWindow(cfg);
  const styleModel = (cfg && cfg.uiStyle && cfg.uiStyle.modelSelector) || "antigravity";
  const applyThemeColors = hasThemeOverride || hasWallpaper || hasExplicitCw;
  if (!applyThemeColors) {
    return hideRule;
  }

  const baseCardHex = hasThemeOverride
    ? vars.cardBg
    : (isLight ? "#ffffff" : "#131317");
  const popFg = hasThemeOverride ? vars.fgColor : (isLight ? "#141417" : "#f1f1f4");
  const popMuted = hasThemeOverride ? vars.mutedColor : (isLight ? "#64656f" : "#9a9aa6");
  const popBorder = (hasThemeOverride || (cfg && cfg.customBorderColor) || (cfg && (cfg.borderStrength !== 50 || cfg.borderPreset !== "crisp")))
    ? effectiveBorder
    : (isLight ? "rgba(10, 10, 12, 0.085)" : "rgba(255, 255, 255, 0.08)");
  const defaultPopAlpha = isGlassTheme
    ? Math.min(86, Math.max(62, ((cfg && cfg.glassOpacity) || 58) + 16))
    : (hasWallpaper ? Math.min(94, Math.max(76, ((cfg && cfg.glassOpacity) || 78) + 12)) : (isLight ? 95 : 92));
  const popAlpha = cw.bgOpacity !== TE_DEFAULT_CONTEXT_WINDOW.bgOpacity ? cw.bgOpacity : defaultPopAlpha;
  const popBg = teHexToRgba(baseCardHex, popAlpha);
  const popBlurPx = cw.blur !== TE_DEFAULT_CONTEXT_WINDOW.blur
    ? cw.blur
    : (isGlassTheme ? Math.max(20, (cfg && cfg.glassBlur) || 20) : 20);
  const popBlurCss = popBlurPx > 0
    ? `backdrop-filter: blur(${popBlurPx}px) saturate(${isGlassTheme ? "195%" : "1.55"}) !important;\n  -webkit-backdrop-filter: blur(${popBlurPx}px) saturate(${isGlassTheme ? "195%" : "1.55"}) !important;`
    : `backdrop-filter: none !important;\n  -webkit-backdrop-filter: none !important;`;
  const popShadow = isLight
    ? "0 16px 40px -10px rgba(15, 23, 42, 0.14), 0 4px 12px -4px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.90)"
    : "0 20px 48px -12px rgba(0, 0, 0, 0.62), 0 6px 16px -4px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.085)";
  const hasExplicitRadius = cw.radius !== TE_DEFAULT_CONTEXT_WINDOW.radius;
  const effRadius = hasExplicitRadius ? cw.radius : (hasCornersOverride ? cRadii.overlays : 14);
  const radiusDecl = (hasExplicitRadius || hasCornersOverride || styleModel === "antigravity")
    ? `border-radius: ${effRadius}px !important;`
    : `border-radius: ${effRadius}px;`;

  const triggerHoverBg = isLight ? "rgba(10, 10, 12, 0.06)" : "rgba(255, 255, 255, 0.08)";
  const rowHoverBg = isLight ? "rgba(10, 10, 12, 0.045)" : "rgba(255, 255, 255, 0.055)";
  const warnCol = cw.accentWarnColor || (isLight ? "#b45309" : "#f59e0b");
  const defaultBarInstr = (hasThemeOverride || hasAccentOverride)
    ? `color-mix(in srgb, ${vars.accentColor} ${isLight ? "82%" : "86%"}, ${popFg})`
    : (isLight ? "rgba(20, 20, 23, 0.72)" : "rgba(241, 241, 244, 0.76)");
  const defaultBarChat = (hasThemeOverride || hasAccentOverride)
    ? `color-mix(in srgb, ${vars.accentColor} ${isLight ? "34%" : "40%"}, ${isLight ? "rgba(20, 20, 23, 0.36)" : "rgba(241, 241, 244, 0.38)"})`
    : (isLight ? "rgba(20, 20, 23, 0.34)" : "rgba(241, 241, 244, 0.38)");
  const defaultBarTrack = hasThemeOverride
    ? `color-mix(in srgb, ${popFg} ${isLight ? "10%" : "12%"}, ${baseCardHex})`
    : (isLight ? "rgba(10, 10, 12, 0.09)" : "rgba(255, 255, 255, 0.10)");
  const barInstr = cw.barInstructionsColor || defaultBarInstr;
  const barChat = cw.barChatColor || defaultBarChat;
  const barTrack = cw.barTrackColor || defaultBarTrack;

  const greenRing = isLight ? "#16a34a" : "#22c55e";
  const yellowRing = isLight ? "#ca8a04" : "#eab308";
  const redRing = isLight ? "#dc2626" : "#ef4444";

  const rules = [hideRule];
  rules.push(`
/* Native Antigravity 44.9 Context Window & Usage indicator + popover */
button[data-testid="context-usage-indicator"] {
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}
button[data-testid="context-usage-indicator"] svg {
  display: block;
  flex-shrink: 0;
}
button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]) {
  ${applyThemeColors ? `color: ${cw.ringColor || popMuted} !important;` : ""}
}
button[data-testid="context-usage-indicator"]:hover,
button[data-testid="context-usage-indicator"]:where([data-state="open"], [aria-expanded="true"]) {
  background-color: ${triggerHoverBg} !important;
}
button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]):hover,
button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]):where([data-state="open"], [aria-expanded="true"]) {
  ${applyThemeColors && !cw.ringColor ? `color: ${popFg} !important;` : ""}
}
button[data-testid="context-usage-indicator"] svg circle {
  transition: stroke-dashoffset 260ms cubic-bezier(0.22, 1, 0.36, 1), stroke 150ms ease, opacity 150ms ease;
}
button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]) svg circle:first-child {
  stroke: ${cw.ringColor ? `color-mix(in srgb, ${cw.ringColor} 28%, transparent)` : "currentColor"} !important;
  opacity: ${cw.ringColor ? "1" : "0.24"} !important;
}${cw.ringColor ? `
button[data-testid="context-usage-indicator"]:not(.text-warning):not([class~="text-warning"]) svg circle:last-child {
  stroke: ${cw.ringColor} !important;
}` : ""}
button[data-testid="context-usage-indicator"].text-warning,
button[data-testid="context-usage-indicator"][class~="text-warning"],
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"].text-warning,
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] button[data-testid="context-usage-indicator"][class~="text-warning"] {
  color: ${warnCol} !important;
}
button[data-testid="context-usage-indicator"].text-warning svg circle:first-child,
button[data-testid="context-usage-indicator"][class~="text-warning"] svg circle:first-child {
  stroke: color-mix(in srgb, ${warnCol} 28%, transparent) !important;
  opacity: 1 !important;
}
button[data-testid="context-usage-indicator"].text-warning svg circle:last-child,
button[data-testid="context-usage-indicator"][class~="text-warning"] svg circle:last-child {
  stroke: ${warnCol} !important;
}
button[data-testid="context-usage-indicator"].text-warning:hover,
button[data-testid="context-usage-indicator"][class~="text-warning"]:hover {
  background-color: color-mix(in srgb, ${warnCol} ${isLight ? "12%" : "16%"}, transparent) !important;
}
[data-popover-popup]:has([data-testid="context-usage-panel"]),
[data-popover-popup]:has([data-testid="model-quota-panel"]) {
  ${applyThemeColors ? `background-color: ${popBg} !important;` : ""}
  ${applyThemeColors ? `color: ${popFg} !important;` : ""}
  border: 1px solid ${popBorder} !important;
  ${radiusDecl}
  box-shadow: ${popShadow} !important;
  ${popBlurCss}
  overflow: hidden;
}
[data-testid="context-usage-panel"] {
  padding: ${cw.compact ? "9px 11px" : "13px 14px"} !important;
  gap: ${cw.compact ? "6px" : "8px"} !important;
  ${cw.compact ? "font-size: 12.5px !important;" : ""}
  ${applyThemeColors ? `color: ${popFg} !important;` : ""}
}
[data-testid="context-usage-panel"] > div:first-child {
  font-weight: 500;
  letter-spacing: -0.005em;
  ${applyThemeColors ? `color: ${popMuted} !important;` : ""}
}
[data-testid="context-usage-panel"] > div:nth-child(2) {
  font-variant-numeric: tabular-nums;
  ${applyThemeColors ? `color: ${popFg} !important;` : ""}
}
[data-testid="context-usage-panel"] > div:nth-child(2) > span:last-child {
  ${applyThemeColors ? `color: ${popMuted} !important;` : ""}
}
[data-testid="context-usage-panel"] [role="img"] {
  ${cw.compact ? "height: 5px !important;" : ""}
  background-color: ${barTrack} !important;
  box-shadow: inset 0 1px 1px rgba(0, 0, 0, ${isLight ? "0.08" : "0.24"});
  overflow: hidden;
}
[data-testid="context-usage-panel"] [role="img"] > div:nth-child(1) {
  background-color: ${barInstr} !important;
  transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1), background-color 140ms ease;
}
[data-testid="context-usage-panel"] [role="img"] > div:nth-child(2) {
  background-color: ${barChat} !important;
  transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1), background-color 140ms ease;
}
[data-testid="context-usage-panel"] dl {
  ${cw.compact ? "row-gap: 2px !important; column-gap: 6px !important;" : "row-gap: 4px;"}
}
[data-testid="context-usage-panel"] dl > span:nth-of-type(1) {
  background-color: ${barInstr} !important;
}
[data-testid="context-usage-panel"] dl > span:nth-of-type(2) {
  background-color: ${barChat} !important;
}
[data-testid="context-usage-panel"] dl > span:nth-of-type(3) {
  background-color: ${barTrack} !important;
  border-color: color-mix(in srgb, ${popFg} 28%, transparent) !important;
}
[data-testid="context-usage-panel"] dl :where(dt, dd) {
  ${applyThemeColors ? `color: ${popFg} !important;` : ""}
}
[data-testid="context-usage-panel"] dl dd {
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}
[data-testid="context-usage-panel"] > p {
  ${applyThemeColors ? `color: ${popMuted} !important;` : ""}
  font-size: 11.5px;
  line-height: 1.4;
}
[data-popover-popup]:has([data-testid="context-usage-panel"]) div:has(> [data-testid="model-quota-panel"]) {
  ${cw.showUsageSection === false
    ? "display: none !important;"
    : `border-top: 1px solid ${popBorder} !important;\n  padding: ${cw.compact ? "5px 4px" : "8px 6px"} !important;`}
}
[data-testid="model-quota-panel"] {
  ${cw.compact ? "font-size: 12.5px !important;" : ""}
  ${applyThemeColors ? `color: ${popFg} !important;` : ""}
}
[data-testid="model-quota-panel"] > div:first-child {
  ${applyThemeColors ? `color: ${popMuted} !important;` : ""}
  ${cw.compact ? "padding-bottom: 2px !important;" : ""}
}
[data-testid="model-quota-panel"] .grid {
  border-radius: ${cw.compact ? 7 : 9}px;
  ${cw.compact ? "padding: 3px 7px !important; column-gap: 8px !important;" : "padding: 5px 8px;"}
  transition: background-color 120ms ease;
}
[data-testid="model-quota-panel"] .grid:hover {
  background-color: ${rowHoverBg} !important;
}
[data-testid="model-quota-panel"] .grid :where(span, div) {
  font-variant-numeric: tabular-nums;
}
[data-testid="model-quota-panel"] [class~="text-warning"] {
  color: ${warnCol} !important;
}
[data-testid="model-quota-panel"] svg circle:not([data-testid="quota-progress-circle"]) {
  stroke: color-mix(in srgb, ${popFg} ${isLight ? "14%" : "16%"}, transparent);
}${cw.ringColor ? `
circle[data-testid="quota-progress-circle"]:not([class~="stroke-yellow-500"]):not([class~="stroke-amber-500"]):not([class~="stroke-red-500"]) {
  stroke: ${cw.ringColor} !important;
}` : `
circle[data-testid="quota-progress-circle"][class~="stroke-green-500"] {
  stroke: ${greenRing} !important;
}`}
circle[data-testid="quota-progress-circle"][class~="stroke-yellow-500"] {
  stroke: ${yellowRing} !important;
}
circle[data-testid="quota-progress-circle"][class~="stroke-red-500"] {
  stroke: ${redRing} !important;
}`.trim());

  return rules.join("\n");
}

function buildThemeCss(rawAppearance, options) {
  const cfg = normalizeAppearance(rawAppearance);
  const opts = options && typeof options === "object" ? options : {};
  const hasThemeOverride = cfg.presetId !== "native";
  const hasAccentOverride = Boolean(cfg.customAccent);
  const hasSidebarOverride = Boolean(cfg.customSidebarBg);
  const hasBorderColorOverride = Boolean(cfg.customBorderColor);
  const hasWallpaper = teHasActiveWallpaper(cfg);
  const hasCustomTypo = teHasCustomTypography(cfg);
  const hasCornersOverride = teHasCustomCorners(cfg);
  const hasBorderPreset = cfg.borderPreset !== "crisp";
  const hasUiStyle = teHasCustomUiStyle(cfg);
  const hasContextWindowCfg = teHasCustomContextWindow(cfg);
  const hasHiddenElements = teHasHiddenElements(cfg);
  const hasElementOverrides = !cfg.overridesPaused && Array.isArray(cfg.elementOverrides) && cfg.elementOverrides.length > 0;
  const hasSurfaceOverride =
    hasCornersOverride || hasBorderPreset || cfg.radius !== 12 || cfg.borderStrength !== 50 || cfg.messageStyle !== "glass";

  const hasAutumnEffect = cfg.composerEffect === "autumn";
  const hasSeasonalSnowOff = cfg.composerEffect !== "snow" || cfg.seasonalSnow === false;
  const hasRudexSnow = !hasSeasonalSnowOff && !opts.forceNativeSnow && (!cfg.snowConfig || cfg.snowConfig.engine !== "native");
  const hasHideSnowBtn = cfg.hideSnowDismissBtn === true;
  if (!teNeedsThemeStyleInjection(cfg, opts)) {
    return "";
  }
  const editorExcl = ":not(.monaco-editor):not(.monaco-editor *):not(.xterm):not(.xterm *)";
  const gradientStripExclusions = '#rudex-studio-host, #rudex-studio-host *, [role="dialog"], [role="alertdialog"], [role="button"], button, a, [data-testid="agent-response"], [data-testid="agent-response"] *, [data-testid="user-message-bubble"], [data-testid="user-message-bubble"] *, [data-rudex-theme-composer="1"], [data-rudex-theme-composer="1"] *, [data-rudex-bg-sidebar="1"], [data-rudex-bg-header="1"], .monaco-editor, .monaco-editor *, .xterm, .xterm *';

  const vars = teResolveThemeVars(cfg);
  const cRadii = teResolveCornerRadii(cfg);
  const ty = cfg.typography;
  const uiFontObj = teFindFont("ui", ty.uiFont);
  const monoFontObj = teFindFont("mono", ty.monoFont);
  const isLight = hasThemeOverride ? vars.mode === "light" : Boolean(opts.hostIsLight);
  const effFg = hasThemeOverride ? vars.fgColor : (isLight ? "#141417" : vars.fgColor);
  const effCanvasBg = hasThemeOverride ? vars.canvasBg : (isLight ? "#f6f7fa" : vars.canvasBg);
  const effSidebarBg = (hasThemeOverride || hasSidebarOverride) ? vars.sidebarBg : (isLight ? "#efeff3" : vars.sidebarBg);
  const effSidebarFg = hasSidebarOverride
    ? (teGetYiq(vars.sidebarBg) > 145 ? "#141417" : "#f1f1f4")
    : (hasThemeOverride ? vars.fgColor : effFg);
  const effCardFg = (cfg.presetId === "custom" && teIsLightColor(vars.cardBg) !== isLight)
    ? (teIsLightColor(vars.cardBg) ? "#141418" : "#f1f2f6")
    : effFg;
  const borderPresetMult = cfg.borderPreset === "contrast" ? 1.55 : (cfg.borderPreset === "airy" ? 0.55 : 1.0);
  const baseBorderAlpha = Math.round(teClamp(cfg.borderStrength, 0, 100, 50) * (isLight ? 0.24 : 0.22) * borderPresetMult) / 100;
  const borderAlpha = Math.min(0.52, baseBorderAlpha);
  const hairlineTintHex = teMixHex(vars.borderColor, isLight ? "#0a0a0c" : "#ffffff", isLight ? 0.28 : 0.34);
  const softThemeBorder = `color-mix(in srgb, ${hairlineTintHex} ${isLight ? "22%" : "19%"}, transparent)`;
  const dynamicBorderCol = hasBorderColorOverride
    ? (cfg.borderStrength === 0
        ? "transparent"
        : (cfg.borderStrength === 50 && cfg.borderPreset === "crisp"
            ? vars.borderColor
            : `color-mix(in srgb, ${vars.borderColor} ${Math.round(teClamp(cfg.borderStrength * 1.65 * borderPresetMult, 12, 100, 85))}%, transparent)`))
    : (isLight ? `rgba(10, 10, 12, ${borderAlpha})` : `rgba(255, 255, 255, ${borderAlpha})`);
  const isDefaultBorderMix = !hasBorderColorOverride && cfg.borderStrength === 50 && cfg.borderPreset === "crisp";
  const effectiveBorder = hasBorderColorOverride
    ? dynamicBorderCol
    : (isDefaultBorderMix ? (hasThemeOverride ? softThemeBorder : (isLight ? "rgba(10, 10, 12, 0.08)" : "rgba(255, 255, 255, 0.075)")) : dynamicBorderCol);
  const crispFloorAlpha = cfg.borderStrength === 0
    ? 0
    : Math.min(0.45, Math.max(borderAlpha, cfg.borderPreset === "airy" ? 0.06 : (cfg.borderPreset === "contrast" ? 0.24 : (isLight ? 0.10 : 0.11))));
  const crispBorderCol = crispFloorAlpha <= 0
    ? "transparent"
    : (hasBorderColorOverride
        ? effectiveBorder
        : (isDefaultBorderMix && hasThemeOverride
            ? `color-mix(in srgb, ${hairlineTintHex} ${isLight ? "27%" : "24%"}, transparent)`
            : (isLight ? `rgba(10, 10, 12, ${crispFloorAlpha})` : `rgba(255, 255, 255, ${crispFloorAlpha})`)));
  const stepBorderCol = crispFloorAlpha <= 0
    ? "transparent"
    : (hasBorderColorOverride
        ? `color-mix(in srgb, ${vars.borderColor} 72%, transparent)`
        : (isDefaultBorderMix && hasThemeOverride
            ? `color-mix(in srgb, ${hairlineTintHex} ${isLight ? "18%" : "16%"}, transparent)`
            : (isLight ? `rgba(10, 10, 12, ${Math.min(0.32, Math.round(crispFloorAlpha * 0.8 * 100) / 100)})` : `rgba(255, 255, 255, ${Math.min(0.30, Math.round(crispFloorAlpha * 0.8 * 100) / 100)})`)));
  const stepSurfaceBg = isLight ? "rgba(10, 10, 12, 0.026)" : "rgba(255, 255, 255, 0.025)";
  const overlayAmbientShadow = isLight
    ? "0 16px 40px -10px rgba(15, 23, 42, 0.14), 0 4px 12px -4px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.90)"
    : "0 20px 48px -12px rgba(0, 0, 0, 0.58), 0 6px 16px -4px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.08)";
  const overlayRadiusPx = hasCornersOverride ? cRadii.overlays : 14;
  const primaryFg = teButtonInk(vars.accentColor);
  const sidebarItemBg = isLight
    ? "rgba(15, 23, 42, 0.045)"
    : "rgba(255, 255, 255, 0.055)";
  const sidebarItemHoverBg = isLight
    ? "rgba(15, 23, 42, 0.085)"
    : "rgba(255, 255, 255, 0.095)";
  const sidebarItemActiveBg = isLight
    ? (hasWallpaper
        ? `color-mix(in srgb, ${vars.accentColor} 20%, rgba(255, 255, 255, 0.62))`
        : `color-mix(in srgb, ${vars.accentColor} 16%, color-mix(in srgb, #000000 5%, ${effSidebarBg}))`)
    : (hasWallpaper
        ? `color-mix(in srgb, ${vars.accentColor} 28%, rgba(255, 255, 255, 0.12))`
        : `color-mix(in srgb, ${vars.accentColor} 24%, color-mix(in srgb, #ffffff 10%, ${effSidebarBg}))`);
  const sidebarItemActiveRing = isLight
    ? `inset 0px 0px 0px 1px color-mix(in srgb, ${vars.accentColor} 40%, rgba(15, 23, 42, 0.10))`
    : `inset 0px 0px 0px 1px color-mix(in srgb, ${vars.accentColor} 48%, rgba(255, 255, 255, 0.16))`;
  const sideRowRad = cRadii.base === 0 ? 0 : Math.max(6, Math.min(10, cRadii.sidebar || 8));
  const sidebarActiveSel = `:where([data-rudex-bg-sidebar="1"], aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where([aria-current="page"], [aria-current="true"], [aria-selected="true"], [data-active="true"], [data-selected="true"], [data-state="active"], [data-rudex-sidebar-surface="active"], :where(a, button, li, [role="listitem"], [role="treeitem"], [role="button"]):where([class~="bg-sidebar-accent"], [class~="dark:bg-sidebar-accent"], [class~="bg-accent"], [class~="dark:bg-accent"])):not(#rudex-studio-host *):not([role="switch"]):not([role="checkbox"]):not([role="tab"]):not([data-rudex-sidebar-surface="panel"])`;
  const sidebarFlattenCss = `
:where([data-rudex-bg-sidebar="1"], aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where([data-rudex-bg-sidebar="1"], aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  border-right: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
[data-rudex-sidebar-surface="panel"] {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  border-color: ${effectiveBorder} !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
[data-rudex-sidebar-surface="item"] {
  background-color: ${sidebarItemBg} !important;
  background-image: none !important;
  border-color: ${effectiveBorder} !important;
  border-radius: ${sideRowRad}px !important;
  color: ${effSidebarFg} !important;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}
[data-rudex-sidebar-surface="item"]:hover {
  background-color: ${sidebarItemHoverBg} !important;
}
${sidebarActiveSel} {
  background-color: ${sidebarItemActiveBg} !important;
  background-image: none !important;
  color: ${effSidebarFg} !important;
  border-radius: ${sideRowRad}px !important;
  box-shadow: ${sidebarItemActiveRing} !important;
  font-weight: 500;
  transition: background-color 140ms ease, box-shadow 140ms ease, color 140ms ease;
}
${sidebarActiveSel} :where(span, p, a, svg):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-amber-"]):not([class*="text-blue-"]) {
  color: ${effSidebarFg} !important;
}
:where([data-rudex-bg-sidebar="1"], aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where(a, button, [role="listitem"], [role="treeitem"], [role="button"]):not(#rudex-studio-host *):not([role="switch"]):not([role="checkbox"]):not([class*="rounded-full"]) {
  border-radius: ${sideRowRad}px;
}
:where([data-rudex-bg-sidebar="1"], aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where(div, section, ul, ol, header, nav):where([class~="bg-black"], [class~="dark:bg-black"], [class~="bg-black/80"], [class~="bg-black/70"], [class~="bg-black/60"], [class~="bg-black/50"], [class~="bg-black/40"], [class~="bg-zinc-950"], [class~="dark:bg-zinc-950"], [class~="bg-zinc-950/90"], [class~="bg-zinc-950/80"], [class~="bg-zinc-950/60"], [class~="bg-neutral-950"], [class~="dark:bg-neutral-950"], [class~="bg-neutral-950/90"], [class~="bg-neutral-950/80"], [class~="bg-gray-950"], [class~="bg-slate-950"], [class~="bg-stone-950"]):not(#rudex-studio-host *):not([role="button"]):not([role="listitem"]):not([role="treeitem"]):not([role="switch"]):not(pre):not(code) {
  background-color: transparent !important;
  background-image: none !important;
}
:where([data-rudex-bg-sidebar="1"], aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where(a, button, li, [role="listitem"], [role="treeitem"], [role="button"]):where([class~="bg-black"], [class~="dark:bg-black"], [class~="bg-zinc-950"], [class~="dark:bg-zinc-950"], [class~="bg-zinc-900"], [class~="dark:bg-zinc-900"], [class~="bg-neutral-950"], [class~="dark:bg-neutral-950"], [class~="bg-neutral-900"], [class~="dark:bg-neutral-900"]):not(#rudex-studio-host *):not([aria-current="page"]):not([aria-current="true"]):not([aria-selected="true"]):not([data-active="true"]):not([data-selected="true"]):not([data-state="active"]):not([data-rudex-sidebar-surface="active"]):not([aria-expanded]):not([role="switch"]) {
  background-color: ${sidebarItemBg} !important;
  border-radius: ${sideRowRad}px !important;
  color: ${effSidebarFg} !important;
}
:where([data-rudex-bg-sidebar="1"], aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where(button, [role="button"], [role="treeitem"])[aria-expanded]:not(#rudex-studio-host *):not([aria-current="page"]):not([aria-current="true"]):not([data-rudex-sidebar-surface="active"]) {
  background-color: transparent !important;
  background-image: none !important;
  border-radius: ${sideRowRad}px !important;
}
:where([data-rudex-bg-sidebar="1"], aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where(button, [role="button"], [role="treeitem"])[aria-expanded]:not(#rudex-studio-host *):not([aria-current="page"]):not([aria-current="true"]):not([data-rudex-sidebar-surface="active"]):hover {
  background-color: ${sidebarItemHoverBg} !important;
}
:where([data-rudex-bg-header="1"], [data-main-content-header="true"], [data-side-panel-header], [data-testid="side-panel-header"], [data-testid="aux-pane-header"], [data-tiling-pane="top"] [data-testid="pane-title-bar"], header:not(#rudex-studio-host *)) :where(div, span, nav, a, button):where([class~="bg-black"], [class~="dark:bg-black"], [class~="bg-zinc-950"], [class~="dark:bg-zinc-950"], [class~="bg-neutral-950"], [class~="dark:bg-neutral-950"], [class~="bg-background"], [class~="dark:bg-background"], [class~="bg-sidebar"], [class~="dark:bg-sidebar"]):not(#rudex-studio-host *):not([role="switch"]):not([role="checkbox"]) {
  background-color: transparent !important;
  background-image: none !important;
}`;
  const sideHdrSel = '[data-side-panel-header], [data-testid="side-panel-header"], [data-testid="aux-pane-header"]';
  const sideHdrSelNs = '[data-side-panel-header]:not(#rudex-studio-host *),\n[data-testid="side-panel-header"]:not(#rudex-studio-host *),\n[data-testid="aux-pane-header"]:not(#rudex-studio-host *)';
  const headerBaseSel = `[data-rudex-bg-header="1"],\n[data-main-content-header="true"]:not(#rudex-studio-host *),\n${sideHdrSelNs},\n[data-tiling-pane="top"] [data-testid="pane-title-bar"]:not(#rudex-studio-host *),\nheader:not(#rudex-studio-host *):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl}`;
  const shellVarsSel = `.agy-shell,\n.agy-inset-shell,\nbody[data-agy-theme] .agy-shell,\nbody[data-agy-theme] .agy-inset-shell,\n.dark .agy-shell,\n.dark .agy-inset-shell,\n.light .agy-shell,\n.light .agy-inset-shell`;
  const themeTokenRoots = ':root, :root.dark, :root.light, :root[data-theme], :root[data-agy-theme], html, html.dark, html.light, html[data-theme], html[data-agy-theme], body, body.dark, body.light, body[data-theme], body[data-agy-theme], .dark, .light, [data-agy-theme]';
  const sidebarBaseSel = `[data-rudex-bg-sidebar="1"],\naside:not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl},\nnav[aria-label]:not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl},\n[data-testid="sidebar"],\n[data-testid="conversation-list-sidebar"]`;
  const overlayPopupSel = ':where([data-popover-popup], [data-menu-popup], [data-hover-card-popup], .agy-overlay, .agy-overlay.surface-glass, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="sheet-content"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"], [data-slot="dropdown-menu-sub-content"], [data-slot="context-menu-content"], [data-slot="select-content"], [data-slot="tooltip-content"], [data-slot="hover-card-content"], [data-radix-popper-content-wrapper] > *):not(#rudex-studio-host):not(#rudex-studio-host *)';
  const darkDeepClasses = ['.bg-black', '.dark\\:bg-black', '.bg-zinc-950', '.dark\\:bg-zinc-950', '.bg-zinc-950\\/95', '.bg-zinc-950\\/90', '.bg-zinc-950\\/80', '.bg-neutral-950', '.dark\\:bg-neutral-950', '.bg-neutral-950\\/95', '.bg-neutral-950\\/90', '.bg-neutral-950\\/80', '.bg-gray-950', '.dark\\:bg-gray-950', '.bg-slate-950', '.dark\\:bg-slate-950', '.bg-stone-950', '.dark\\:bg-stone-950'];
  const darkCardClasses = ['.bg-zinc-900', '.dark\\:bg-zinc-900', '.bg-zinc-900\\/95', '.bg-neutral-900', '.dark\\:bg-neutral-900', '.bg-neutral-900\\/95', '.bg-gray-900', '.dark\\:bg-gray-900', '.bg-slate-900', '.dark\\:bg-slate-900', '.bg-stone-900', '.dark\\:bg-stone-900'];
  const darkSecondaryClasses = ['.bg-secondary', '.dark\\:bg-secondary', '.bg-muted', '.dark\\:bg-muted', '.bg-zinc-800', '.dark\\:bg-zinc-800', '.bg-neutral-800', '.dark\\:bg-neutral-800', '.bg-gray-800', '.dark\\:bg-gray-800', '.bg-slate-800', '.dark\\:bg-slate-800', '.bg-stone-800', '.dark\\:bg-stone-800'];
  const darkClassSel = (list, excl) => list.map((c) => `${c}${excl}`).join(",\n");
  const darkDeepExcl = `:not(#rudex-studio-host):not(#rudex-studio-host *):not([role="dialog"]):not([role="alertdialog"]):not([aria-hidden="true"]):not([data-slot*="overlay"]):not([data-slot*="backdrop"]):not([data-backdrop]):not([data-base-ui-backdrop]):not([role="switch"]):not([data-rudex-bg-header="1"] *):not(header *):not(pre):not(code):not(svg):not(img)${editorExcl}`;
  const darkCardExcl = `:not([data-testid="agent-response"]):not([data-markdown-root]):not([data-slot="collapsible"]):not([data-rudex-bg-header="1"]):not([data-rudex-bg-header="1"] *):not(header):not(header *):not([role="switch"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(pre):not(code):not(svg):not(img)${editorExcl}`;
  const darkSecExcl = `:not([data-testid="agent-response"]):not([data-markdown-root]):not([data-slot="collapsible"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([role="switch"]):not(pre):not(code):not(svg):not(img)${editorExcl}`;
  const winControlsCss = (inkCol, hoverBgCol) => `
.window-controls,
[data-testid="window-controls"] {
  background-color: transparent !important;
  background-image: none !important;
}
:where(.window-controls, [data-testid="window-controls"], [data-testid="window-controls-reserve"], [data-testid="legacy-window-controls-reserve"]) :where(a, button):not(#rudex-studio-host *) {
  color: ${inkCol} !important;
  background-color: transparent !important;
  background-image: none !important;
}
:where(.window-controls, [data-testid="window-controls"], [data-testid="window-controls-reserve"], [data-testid="legacy-window-controls-reserve"]) :where(a, button):not(.close):not([aria-label="Close" i]):not([aria-label="Закрыть" i]):hover:not(#rudex-studio-host *) {
  background-color: ${hoverBgCol} !important;
}
:where(.window-controls, [data-testid="window-controls"], [data-testid="window-controls-reserve"], [data-testid="legacy-window-controls-reserve"]) :where(a.close, button.close, a[aria-label="Close" i], button[aria-label="Close" i], button[aria-label="Закрыть" i]):hover:not(#rudex-studio-host *) {
  background-color: #e81123 !important;
  color: #ffffff !important;
}`;
  const chunks = [];

  const presetMeta = teFindThemePreset(cfg.presetId);
  const isGlassTheme = Boolean(presetMeta && presetMeta.optical) || cfg.presetId === "liquid-glass" || cfg.presetId === "obsidian-glass" || cfg.presetId === "midnight-neon";
  const isClaudeTheme = cfg.presetId === "claude-code-dark" || cfg.presetId === "claude-code-light" || cfg.presetId === "claude-terminal";
  const effectiveBlurPx = Math.max(0, Math.round(teClamp(cfg.glassBlur, 0, 36, 12)));
  const opticalBlurPx = Math.min(16, effectiveBlurPx);
  const opticalGlassFilter = opticalBlurPx > 0
    ? `backdrop-filter: blur(${opticalBlurPx}px) saturate(185%) brightness(${isLight ? "1.04" : "1.07"}) contrast(1.02); -webkit-backdrop-filter: blur(${opticalBlurPx}px) saturate(185%) brightness(${isLight ? "1.04" : "1.07"}) contrast(1.02);`
    : "";
  const overlayGlassFilter = `backdrop-filter: blur(${Math.min(18, Math.max(12, effectiveBlurPx))}px) saturate(185%) brightness(${isLight ? "1.04" : "1.06"}); -webkit-backdrop-filter: blur(${Math.min(18, Math.max(12, effectiveBlurPx))}px) saturate(185%) brightness(${isLight ? "1.04" : "1.06"});`;
  const glassSheenGrad = isLight
    ? "linear-gradient(155deg, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.34) 50%, rgba(255, 255, 255, 0.52) 100%)"
    : "linear-gradient(155deg, rgba(255, 255, 255, 0.13) 0%, rgba(255, 255, 255, 0.025) 45%, rgba(255, 255, 255, 0.06) 100%)";
  const glassFresnelShadow = isLight
    ? "0 12px 30px -8px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.92), inset 0 -1px 0 rgba(15, 23, 42, 0.05)"
    : "0 14px 36px -8px rgba(0, 0, 0, 0.42), inset 0 1px 0.5px rgba(255, 255, 255, 0.28), inset 0 -1px 0 rgba(255, 255, 255, 0.07)";
  const glassSpecBorder = hasBorderColorOverride ? effectiveBorder : (isLight ? "rgba(255, 255, 255, 0.65)" : "rgba(255, 255, 255, 0.18)");

  const secondaryHex = isClaudeTheme
    ? (isLight ? "#e8e4d8" : (cfg.presetId === "claude-terminal" ? "#252422" : "#30302e"))
    : teMixHex(vars.cardBg, isLight ? vars.fgColor : "#ffffff", isLight ? 0.065 : 0.08);

  if (hasThemeOverride) {
    const cardAlpha = hasWallpaper ? Math.min(vars.glassOpacity, 88) : (isGlassTheme ? Math.min(vars.glassOpacity, 76) : Math.max(vars.glassOpacity, 90));
    const sidebarAlpha = hasWallpaper ? Math.min(vars.sidebarOpacity + 4, 94) : (isGlassTheme ? Math.min(vars.sidebarOpacity, 78) : 96);
    const cardRgba = teHexToRgba(vars.cardBg, cardAlpha);
    const sidebarRgba = teHexToRgba(vars.sidebarBg, sidebarAlpha);

    const effectiveCard = (hasWallpaper || isGlassTheme) ? cardRgba : vars.cardBg;
    const effectiveSidebar = (hasWallpaper || isGlassTheme) ? sidebarRgba : vars.sidebarBg;
    const activeItemBg = sidebarItemActiveBg;
    const hoverSurfaceBg = isLight ? teHexToRgba(vars.fgColor, 6) : "rgba(255, 255, 255, 0.065)";
    const menuHoverBg = `color-mix(in srgb, ${vars.accentColor} ${isLight ? "13%" : "18%"}, ${vars.cardBg})`;
    const switchOffTrack = isLight ? teMixHex(vars.borderColor, vars.fgColor, 0.14) : teMixHex(vars.cardBg, "#ffffff", 0.16);

    chunks.push(`
${themeTokenRoots} {
  color-scheme: ${isLight ? "light" : "dark"} !important;
  accent-color: ${vars.accentColor} !important;
  --background: ${vars.canvasBg} !important;
  --color-background: ${vars.canvasBg} !important;
  --canvas: ${vars.canvasBg} !important;
  --bg-canvas: ${vars.canvasBg} !important;
  --bg-primary: ${vars.canvasBg} !important;
  --surface-0: ${vars.canvasBg} !important;
  --foreground: ${vars.fgColor} !important;
  --color-foreground: ${vars.fgColor} !important;
  --text-primary: ${vars.fgColor} !important;
  --primary: ${vars.accentColor} !important;
  --color-primary: ${vars.accentColor} !important;
  --accent-primary: ${vars.accentColor} !important;
  --brand: ${vars.accentColor} !important;
  --primary-foreground: ${primaryFg} !important;
  --color-primary-foreground: ${primaryFg} !important;
  --ring: color-mix(in srgb, ${vars.accentColor} 42%, ${effectiveBorder}) !important;
  --color-ring: color-mix(in srgb, ${vars.accentColor} 42%, ${effectiveBorder}) !important;
  --focus-border: color-mix(in srgb, ${vars.accentColor} 45%, ${effectiveBorder}) !important;
  --link: ${vars.accentColor} !important;
  --color-link: ${vars.accentColor} !important;
  --link-foreground: ${vars.accentColor} !important;
  --secondary: ${secondaryHex} !important;
  --color-secondary: ${secondaryHex} !important;
  --bg-secondary: ${secondaryHex} !important;
  --surface-2: ${secondaryHex} !important;
  --secondary-foreground: ${vars.fgColor} !important;
  --color-secondary-foreground: ${vars.fgColor} !important;
  --accent: ${secondaryHex} !important;
  --color-accent: ${secondaryHex} !important;
  --accent-foreground: ${vars.fgColor} !important;
  --color-accent-foreground: ${vars.fgColor} !important;
  --muted: ${secondaryHex} !important;
  --color-muted: ${secondaryHex} !important;
  --muted-foreground: ${vars.mutedColor} !important;
  --color-muted-foreground: ${vars.mutedColor} !important;
  --text-secondary: ${vars.mutedColor} !important;
  --text-muted: ${vars.mutedColor} !important;
  --border: ${effectiveBorder} !important;
  --color-border: ${effectiveBorder} !important;
  --border-subtle: ${effectiveBorder} !important;
  --border-default: ${effectiveBorder} !important;
  --input: ${effectiveBorder} !important;
  --color-input: ${effectiveBorder} !important;
  --input-background: ${effectiveCard} !important;
  --bg-input: ${effectiveCard} !important;
  --bg-composer: ${effectiveCard} !important;
  --card: ${effectiveCard} !important;
  --color-card: ${effectiveCard} !important;
  --surface: ${effectiveCard} !important;
  --surface-elevated: ${effectiveCard} !important;
  --bg-surface: ${effectiveCard} !important;
  --bg-elevated: ${effectiveCard} !important;
  --surface-1: ${effectiveCard} !important;
  --card-foreground: ${effCardFg} !important;
  --color-card-foreground: ${effCardFg} !important;
  --card-border: ${effectiveBorder} !important;
  --popover: ${vars.cardBg} !important;
  --color-popover: ${vars.cardBg} !important;
  --popover-foreground: ${effCardFg} !important;
  --color-popover-foreground: ${effCardFg} !important;
  --sidebar: ${effectiveSidebar} !important;
  --sidebar-background: ${effectiveSidebar} !important;
  --bg-sidebar: ${effectiveSidebar} !important;
  --color-sidebar: ${effectiveSidebar} !important;
  --shell: ${effectiveSidebar} !important;
  --shell-canvas: ${effectiveSidebar} !important;
  --bg-shell: ${effectiveSidebar} !important;
  --bg-header: ${effectiveSidebar} !important;
  --header-background: ${effectiveSidebar} !important;
  --sidebar-foreground: ${effSidebarFg} !important;
  --color-sidebar-foreground: ${effSidebarFg} !important;
  --sidebar-border: ${effectiveBorder} !important;
  --color-sidebar-border: ${effectiveBorder} !important;
  --sidebar-accent: ${secondaryHex} !important;
  --color-sidebar-accent: ${secondaryHex} !important;
  --sidebar-accent-foreground: ${effSidebarFg} !important;
  --sidebar-primary: ${vars.accentColor} !important;
  --sidebar-secondary: ${secondaryHex} !important;
  --sidebar-panel: transparent !important;
  --sidebar-card: transparent !important;
  --sidebar-surface: ${sidebarItemBg} !important;
  --sidebar-item: ${sidebarItemBg} !important;
  --sidebar-item-hover: ${sidebarItemHoverBg} !important;
  --sidebar-item-active: ${activeItemBg} !important;
  --sidebar-muted: ${sidebarItemBg} !important;
  --color-sidebar-muted: ${sidebarItemBg} !important;
  --surface-3: ${secondaryHex} !important;
  --bg-tertiary: ${secondaryHex} !important;
  --bg-card: ${effectiveCard} !important;
  --bg-panel: ${effectiveSidebar} !important;
  --panel-background: ${effectiveSidebar} !important;
  --divider: ${effectiveBorder} !important;
  --color-divider: ${effectiveBorder} !important;
  --separator: ${effectiveBorder} !important;
  --color-separator: ${effectiveBorder} !important;
  --border-muted: ${effectiveBorder} !important;
  --border-strong: ${crispBorderCol} !important;
}
::selection {
  background-color: color-mix(in srgb, ${vars.accentColor} 28%, transparent);
  color: ${vars.fgColor};
}
::placeholder {
  color: ${vars.mutedColor} !important;
  opacity: 0.85 !important;
}
`);
    // Harmonious inline code, code blocks, File Viewer raw/CSV tables & blockquotes for ALL custom themes
    const codeInlineBg = isClaudeTheme
      ? (isLight ? "rgba(193, 95, 60, 0.11)" : "rgba(217, 119, 87, 0.14)")
      : (isLight ? `color-mix(in srgb, ${vars.accentColor} 10%, ${vars.sidebarBg})` : `color-mix(in srgb, ${vars.accentColor} 15%, ${vars.cardBg})`);
    const codeInlineFg = isClaudeTheme
      ? (isLight ? "#9e4425" : "#e89b76")
      : (isLight ? teMixHex(vars.accentColor, "#000000", 0.34) : teMixHex(vars.accentColor, "#ffffff", 0.36));
    const codeBlockBgRaw = isClaudeTheme
      ? (isLight ? "#ece9df" : (cfg.presetId === "claude-terminal" ? "#10100f" : "#191817"))
      : (isLight ? teMixHex(vars.canvasBg, vars.fgColor, 0.055) : teMixHex(vars.canvasBg, "#000000", 0.24));
    const codeBlockBg = isGlassTheme && !isLight ? teHexToRgba(codeBlockBgRaw, 68) : codeBlockBgRaw;
    chunks.push(`
[data-testid="agent-response"] code:not(pre code),
[data-markdown-root] code:not(pre code) {
  background-color: ${codeInlineBg} !important;
  color: ${codeInlineFg} !important;
  border: 1px solid color-mix(in srgb, ${vars.accentColor} 22%, transparent);
  padding: 1px 5px;
  border-radius: ${cRadii.inlineCode}px;
}
:where([data-testid="agent-response"], [data-markdown-root], [data-side-panel-body], [data-main-content-body], main) pre:not(#rudex-studio-host *)${editorExcl} {
  background-color: ${codeBlockBg} !important;
  color: ${vars.fgColor} !important;
  border: 1px solid ${effectiveBorder} !important;
}
:where([data-testid="agent-response"], [data-markdown-root], [data-side-panel-body], [data-main-content-body], main) pre:not(#rudex-studio-host *)${editorExcl} code {
  background-color: transparent !important;
  color: ${vars.fgColor}${isLight ? " !important" : ""};
}${isLight && !opts.hostIsLight ? `
:where([data-testid="agent-response"], [data-markdown-root], [data-side-panel-body], [data-main-content-body], main) pre code span[style*="color"]:not(#rudex-studio-host *)${editorExcl} {
  filter: brightness(0.52) saturate(1.35) !important;
}` : ""}
:where([data-testid="agent-response"], [data-markdown-root]) div:first-child:has(+ pre):not(#rudex-studio-host *)${editorExcl} {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
  border-color: ${effectiveBorder} !important;
}
:where([data-markdown-root], [data-side-panel-body], [data-main-content-body]) :where(table, thead, tr, th, td):not(#rudex-studio-host *)${editorExcl} {
  border-color: ${effectiveBorder} !important;
}
:where([data-markdown-root], [data-side-panel-body], [data-main-content-body]) :where(thead, thead tr, th):not(#rudex-studio-host *)${editorExcl} {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
}
[data-testid="agent-response"] blockquote,
[data-markdown-root] blockquote {
  border-left: 2px solid ${vars.accentColor} !important;
  color: ${vars.mutedColor};
}
`);
    // Unify accent utility classes, switches, tabs & dots
    // NOTE: Always use exact class-token matching [class~="..."] (never substring [class*="..."])
    // so Tailwind modifiers like hover:bg-muted, prose-code:bg-muted, [&_pre]:bg-zinc-900 never fire at rest!
    chunks.push(`
[data-testid="agent-response"] a,
[data-markdown-root] a,
main a:not(#rudex-studio-host *):not([role="button"]),
:where(a, span, button, svg):where([class~="text-blue-400"], [class~="text-blue-500"], [class~="text-blue-600"], [class~="dark:text-blue-400"], [class~="text-sky-400"], [class~="text-sky-500"], [class~="text-indigo-400"], [class~="text-indigo-500"], [class~="text-cyan-400"], [class~="text-cyan-500"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${vars.accentColor} !important;
  text-decoration-color: color-mix(in srgb, ${vars.accentColor} 45%, transparent);
}
[data-rudex-theme-accent-dot="1"],
:where(div, span, button, a):where([class~="bg-blue-500"], [class~="bg-blue-600"], [class~="dark:bg-blue-500"], [class~="dark:bg-blue-600"], [class~="bg-sky-500"], [class~="bg-indigo-500"], [class~="bg-cyan-500"]):not(#rudex-studio-host):not(#rudex-studio-host *),
:where(a, button, [role="button"]):where([class~="bg-primary"], [class~="dark:bg-primary"]):not(#rudex-studio-host):not(#rudex-studio-host *),
:where([role="switch"][data-state="checked"], [role="switch"][aria-checked="true"], [role="checkbox"][data-state="checked"], [role="checkbox"][aria-checked="true"], [data-slot="slider-range"], [data-slot="progress-indicator"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: ${vars.accentColor} !important;
  border-color: ${vars.accentColor} !important;
}
:where([role="switch"][data-state="unchecked"], [role="switch"][aria-checked="false"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: ${switchOffTrack} !important;
  border-color: ${effectiveBorder} !important;
}
:where([role="switch"] > span, [data-slot="switch-thumb"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: #ffffff !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
}
:where([role="switch"][data-state="checked"] > span, [role="switch"][aria-checked="true"] > span, [role="switch"][data-state="checked"] [data-slot="switch-thumb"], [role="switch"][aria-checked="true"] [data-slot="switch-thumb"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: ${primaryFg} !important;
}
:where(div, span, button, a, [role="button"]):where([class~="bg-blue-500"], [class~="bg-blue-600"], [class~="dark:bg-blue-500"], [class~="dark:bg-blue-600"], [class~="bg-sky-500"], [class~="bg-indigo-500"], [class~="bg-cyan-500"]):not(#rudex-studio-host):not(#rudex-studio-host *),
:where(div, span, button, a, [role="button"]):where([class~="bg-blue-500"], [class~="bg-blue-600"], [class~="dark:bg-blue-500"], [class~="dark:bg-blue-600"], [class~="bg-sky-500"], [class~="bg-indigo-500"], [class~="bg-cyan-500"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where(span, svg),
:where(a, button, [role="button"]):where([class~="bg-primary"], [class~="dark:bg-primary"]):not(#rudex-studio-host):not(#rudex-studio-host *),
:where(a, button, [role="button"]):where([class~="bg-primary"], [class~="dark:bg-primary"]):not(#rudex-studio-host):not(#rudex-studio-host *) :where(span, svg),
:where([role="checkbox"][data-state="checked"], [role="checkbox"][aria-checked="true"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${primaryFg} !important;
}
:where(div, span, button, a):where([class~="bg-blue-500/10"], [class~="bg-blue-500/15"], [class~="bg-blue-500/20"], [class~="bg-sky-500/10"], [class~="bg-sky-500/15"], [class~="bg-indigo-500/15"], [class~="bg-primary/10"], [class~="bg-primary/15"], [class~="bg-primary/20"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([data-rudex-timeline-rail="1"] *) {
  background-color: color-mix(in srgb, ${vars.accentColor} ${isLight ? "13%" : "17%"}, transparent) !important;
}
:where(div, button, input, textarea, span):where([class~="border-blue-500"], [class~="border-blue-600"], [class~="border-sky-500"], [class~="border-indigo-500"], [class~="border-primary"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([data-rudex-timeline-rail="1"] *) {
  border-color: ${vars.accentColor} !important;
}
:where(div, button, span):where([class~="border-blue-500/30"], [class~="border-blue-500/40"], [class~="border-blue-500/50"], [class~="border-primary/30"], [class~="border-primary/40"], [class~="border-primary/50"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([data-rudex-timeline-rail="1"] *) {
  border-color: color-mix(in srgb, ${vars.accentColor} 42%, transparent) !important;
}
:where([data-rudex-bg-sidebar="1"], aside, [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where(a, button, [role="listitem"], [role="treeitem"]):not(#rudex-studio-host *):not([aria-current="page"]):not([aria-current="true"]):not([aria-selected="true"]):not([data-active="true"]):not([data-selected="true"]):not([data-state="active"]):not([data-rudex-sidebar-surface="active"]):hover {
  background-color: ${hoverSurfaceBg} !important;
}
:where([role="menu"], [role="listbox"]) :where([role="menuitem"], [role="option"]):where([data-highlighted], [aria-selected="true"], :hover):not(#rudex-studio-host *) {
  background-color: ${menuHoverBg} !important;
  color: ${vars.fgColor} !important;
}
:where([role="tablist"], [data-slot="tabs-list"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: ${secondaryHex} !important;
  border: 1px solid ${effectiveBorder} !important;
}
:where([role="tab"], [data-slot="tabs-trigger"]):not([data-state="active"]):not([aria-selected="true"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${vars.mutedColor} !important;
}
:where([role="tab"], [data-slot="tabs-trigger"]):not([data-state="active"]):not([aria-selected="true"]):hover:not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${vars.fgColor} !important;
}
:where([role="tab"][data-state="active"], [role="tab"][aria-selected="true"], [data-slot="tabs-trigger"][data-state="active"], [data-slot="tabs-trigger"][aria-selected="true"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: ${vars.cardBg} !important;
  color: ${vars.fgColor} !important;
  box-shadow: inset 0 -2px 0 ${vars.accentColor};
}
[data-rudex-theme-composer="1"] button:where([class~="bg-white"], [class~="dark:bg-white"], [class~="bg-zinc-100"], [class~="bg-neutral-100"]):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-voice="1"] *):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic="1"] *):not([data-rudex-comp-mic-active="1"]):not([aria-label*="voice" i]):not([aria-label*="голосов" i]):not([title*="voice" i]):not([title*="голосов" i]):not([data-testid*="voice" i]):not(#rudex-studio-host *) {
  background-color: ${vars.accentColor} !important;
  color: ${primaryFg} !important;
  border-color: transparent !important;
}
[data-rudex-theme-composer="1"] button:where([class~="bg-white"], [class~="dark:bg-white"], [class~="bg-zinc-100"], [class~="bg-neutral-100"]):not([data-rudex-comp-voice="1"]):not([data-rudex-comp-voice="1"] *):not([data-rudex-comp-mic="1"]):not([data-rudex-comp-mic="1"] *):not([data-rudex-comp-mic-active="1"]):not([aria-label*="voice" i]):not([aria-label*="голосов" i]):not([title*="voice" i]):not([title*="голосов" i]):not([data-testid*="voice" i]) :where(svg, span) {
  color: ${primaryFg} !important;
}
/* Native Antigravity Voice Memo 30-bar waveform pills & active recording bar */
div[data-no-scroll-jump]:has(> audio),
div.w-64.h-8:has(button[aria-label="Cancel recording"]),
div.w-64.h-8:has(button[aria-label="Отменить запись"]) {
  background-color: ${teHexToRgba(secondaryHex, isLight ? 88 : 74)} !important;
  border-color: ${effectiveBorder} !important;
  color: ${vars.fgColor} !important;
  font-variant-numeric: tabular-nums;
}
div[data-no-scroll-jump]:has(> audio) > div > div[class~="bg-foreground"] {
  background-color: ${vars.accentColor} !important;
}
div[data-no-scroll-jump]:has(> audio) > div > div[class~="bg-muted-foreground"] {
  background-color: ${teHexToRgba(vars.fgColor, isLight ? 38 : 34)} !important;
}
div[data-no-scroll-jump]:has(> audio) > span {
  color: ${vars.mutedColor} !important;
  font-variant-numeric: tabular-nums;
}
`);
    if (isLight) {
      chunks.push(`
/* Light-mode contrast & dark-class neutralization over Antigravity's dark DOM */
:where(div, span, p, h1, h2, h3, h4, h5, h6, li, button, a, label, td, th, svg):where(
  [class~="text-white"], [class~="dark:text-white"],
  [class~="text-white/95"], [class~="text-white/90"], [class~="text-white/85"], [class~="text-white/80"], [class~="text-white/75"], [class~="text-white/70"], [class~="text-white/65"], [class~="dark:text-white/90"], [class~="dark:text-white/80"], [class~="dark:text-white/70"],
  [class~="text-zinc-50"], [class~="text-zinc-100"], [class~="text-zinc-200"], [class~="text-zinc-300"],
  [class~="dark:text-zinc-50"], [class~="dark:text-zinc-100"], [class~="dark:text-zinc-200"], [class~="dark:text-zinc-300"],
  [class~="text-neutral-50"], [class~="text-neutral-100"], [class~="text-neutral-200"], [class~="text-neutral-300"],
  [class~="dark:text-neutral-50"], [class~="dark:text-neutral-100"], [class~="dark:text-neutral-200"], [class~="dark:text-neutral-300"],
  [class~="text-gray-50"], [class~="text-gray-100"], [class~="text-gray-200"], [class~="text-gray-300"],
  [class~="dark:text-gray-50"], [class~="dark:text-gray-100"], [class~="dark:text-gray-200"], [class~="dark:text-gray-300"],
  [class~="text-slate-50"], [class~="text-slate-100"], [class~="text-slate-200"], [class~="text-slate-300"],
  [class~="dark:text-slate-50"], [class~="dark:text-slate-100"], [class~="dark:text-slate-200"], [class~="dark:text-slate-300"],
  [class~="text-stone-100"], [class~="text-stone-200"], [class~="text-stone-300"]
):not([class~="bg-primary"]):not([class~="bg-primary"] *):not([class~="dark:bg-primary"]):not([class~="dark:bg-primary"] *):not([class~="bg-blue-500"]):not([class~="bg-blue-500"] *):not([class~="bg-blue-600"]):not([class~="bg-blue-600"] *):not([class~="bg-red-500"]):not([class~="bg-red-500"] *):not([class~="bg-red-600"]):not([class~="bg-red-600"] *):not([class~="bg-destructive"]):not([class~="bg-destructive"] *):not([class~="bg-emerald-500"]):not([class~="bg-emerald-600"]):not([class~="bg-green-500"]):not([class~="bg-green-500"] *):not([class~="bg-green-600"]):not([data-state="checked"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${vars.fgColor} !important;
}
:where(div, span, p, li, button, label, svg):where(
  [class~="text-white/60"], [class~="text-white/55"], [class~="text-white/50"], [class~="text-white/45"], [class~="text-white/40"], [class~="text-white/30"], [class~="text-white/25"], [class~="text-white/20"], [class~="dark:text-white/60"], [class~="dark:text-white/50"], [class~="dark:text-white/40"],
  [class~="text-zinc-400"], [class~="text-zinc-500"], [class~="dark:text-zinc-400"], [class~="dark:text-zinc-500"],
  [class~="text-neutral-400"], [class~="text-neutral-500"], [class~="dark:text-neutral-400"], [class~="dark:text-neutral-500"],
  [class~="text-gray-400"], [class~="text-gray-500"], [class~="dark:text-gray-400"], [class~="dark:text-gray-500"],
  [class~="text-slate-400"], [class~="text-slate-500"], [class~="dark:text-slate-400"], [class~="dark:text-slate-500"],
  [class~="text-stone-400"], [class~="text-stone-500"]
):not([class~="bg-primary"] *):not([class~="bg-red-500"] *):not([class~="bg-destructive"] *):not([class~="bg-green-500"] *):not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${vars.mutedColor} !important;
}
:where(div, section, button, span, a, li):where(
  [class~="bg-white/5"], [class~="bg-white/10"], [class~="bg-white/15"], [class~="bg-white/20"], [class~="dark:bg-white/5"], [class~="dark:bg-white/10"], [class~="dark:bg-white/15"], [class~="dark:bg-white/20"],
  [class~="bg-zinc-950/50"], [class~="bg-zinc-950/80"], [class~="bg-zinc-900/50"], [class~="bg-zinc-900/80"], [class~="bg-zinc-900/90"], [class~="dark:bg-zinc-900/50"], [class~="dark:bg-zinc-800/50"], [class~="bg-zinc-800/50"], [class~="bg-zinc-800/80"],
  [class~="bg-neutral-950/50"], [class~="bg-neutral-950/80"], [class~="bg-neutral-900/50"], [class~="bg-neutral-900/80"], [class~="dark:bg-neutral-900/50"], [class~="bg-neutral-800/50"], [class~="bg-neutral-800/80"],
  [class~="bg-gray-900/50"], [class~="bg-gray-900/80"], [class~="bg-slate-900/50"], [class~="bg-slate-900/80"]
):not([data-testid="agent-response"]):not([data-markdown-root]):not([role="dialog"]):not([role="alertdialog"]):not([aria-hidden="true"]):not([data-slot*="overlay"]):not([data-slot*="backdrop"]):not([role="switch"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
}
[data-rudex-theme-composer="1"] button:where([data-rudex-comp-voice="1"], [aria-label*="voice mode" i], [aria-label*="голосов" i], [data-testid*="voice" i]):where([class~="bg-white"], [class~="dark:bg-white"]):not(.agy-send-button):not([data-testid^="send-button"]):not([data-testid^="holiday-"]):not([data-rudex-comp-mic-active="1"]):not(#rudex-studio-host *) {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
  border: 1px solid ${effectiveBorder} !important;
}
[data-rudex-theme-composer="1"] button:where([data-rudex-comp-voice="1"], [aria-label*="voice mode" i], [aria-label*="голосов" i], [data-testid*="voice" i]):where([class~="bg-white"], [class~="dark:bg-white"]):not(.agy-send-button):not([data-testid^="send-button"]):not([data-testid^="holiday-"]):not([data-rudex-comp-mic-active="1"]) :where(svg, span) {
  color: ${vars.fgColor} !important;
}${hasWallpaper ? `
:where([data-slot="card"], [class~="bg-card"], [class~="dark:bg-card"], [class~="bg-popover"], [class~="dark:bg-popover"], [class~="bg-zinc-900"], [class~="dark:bg-zinc-900"], [class~="bg-neutral-900"], [class~="dark:bg-neutral-900"], [class~="bg-gray-900"], [class~="bg-slate-900"]):not([data-testid="agent-response"]):not([data-markdown-root]):not([data-slot="collapsible"]):not([data-rudex-bg-header="1"]):not([data-rudex-bg-header="1"] *):not(header):not(header *):not(#rudex-studio-host):not(#rudex-studio-host *):not(pre):not(code) {
  background-color: ${cardRgba} !important;
  color: ${vars.fgColor} !important;
}
:where(div, section, button, span):where([class~="bg-secondary"], [class~="dark:bg-secondary"], [class~="bg-muted"], [class~="dark:bg-muted"], [class~="bg-zinc-800"], [class~="dark:bg-zinc-800"], [class~="bg-neutral-800"], [class~="dark:bg-neutral-800"]):not([data-testid="agent-response"]):not([data-markdown-root]):not([data-slot="collapsible"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([role="switch"]):not(pre):not(code) {
  background-color: ${teHexToRgba(secondaryHex, Math.min(92, Math.max(66, cardAlpha)))} !important;
  color: ${vars.fgColor} !important;
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea):not(#rudex-studio-host):not(#rudex-studio-host *) {
  caret-color: ${vars.accentColor} !important;
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"])${TE_TRANSP_INPUT_EXCL}, textarea${TE_TRANSP_INPUT_EXCL}):not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${vars.fgColor} !important;
}` : ""}
:where([data-rudex-bg-sidebar="1"], aside, [data-testid="sidebar"], [data-testid="conversation-list-sidebar"]) :where([class~="bg-black"], [class~="dark:bg-black"], [class~="bg-zinc-900"], [class~="bg-zinc-950"], [class~="bg-neutral-900"], [class~="bg-neutral-950"], [class~="bg-gray-900"], [class~="bg-slate-900"], [class~="bg-stone-900"]):not(#rudex-studio-host *) {
  background-color: ${activeItemBg} !important;
  color: ${vars.fgColor} !important;
}
[data-rudex-light-fix="sidebar"] {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
}
[data-rudex-light-fix="sidebar-active"] {
  background-color: ${sidebarItemActiveBg} !important;
  color: ${vars.fgColor} !important;
  box-shadow: ${sidebarItemActiveRing} !important;
  font-weight: 500;
}
[data-rudex-light-fix="sidebar"] :where(span, div, p, a, svg, label):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-rose-"]):not([class*="text-amber-"]):not([class*="text-success"]):not([class*="text-destructive"]):not([class*="text-warning"]):not([class*="text-diff"]):not([data-diff]):not([style*="color"])${editorExcl},
[data-rudex-light-fix="sidebar-active"] :where(span, div, p, a, svg, label):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-rose-"]):not([class*="text-amber-"]):not([class*="text-success"]):not([class*="text-destructive"]):not([class*="text-warning"]):not([class*="text-diff"]):not([data-diff]):not([style*="color"])${editorExcl} {
  color: ${vars.fgColor} !important;
}
[data-rudex-light-fix="header"] {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
  border-color: ${effectiveBorder} !important;
}
[data-rudex-light-fix="header"] :where(span, svg):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-rose-"]):not([class*="text-amber-"]):not([class*="text-success"]):not([class*="text-destructive"]):not([class*="text-warning"]):not([class*="text-diff"]):not([data-diff]):not([style*="color"])${editorExcl} {
  color: ${vars.fgColor} !important;
}
[data-rudex-light-fix="surface"] {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
  border-color: ${effectiveBorder} !important;
}
[data-rudex-light-fix="surface"] :where(span, p, label, svg):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-rose-"]):not([class*="text-amber-"]):not([class*="text-success"]):not([class*="text-destructive"]):not([class*="text-warning"]):not([class*="text-diff"]):not([data-diff]):not([style*="color"])${editorExcl} {
  color: ${vars.fgColor} !important;
}
[data-rudex-light-text="1"] {
  color: ${vars.fgColor} !important;
}
[data-testid="agent-response"],
[data-markdown-root],
[data-testid="agent-response"] :where(p, li, h1, h2, h3, h4, h5, h6, strong, b, em, td, th, dt, dd, span, div):where(:not(a):not(a *):not(blockquote):not(code):not(pre):not(pre *):not([class*="text-muted"]):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-rose-"]):not([class*="text-amber-"]):not([class*="text-success"]):not([class*="text-destructive"]):not([class*="text-warning"]):not([class*="text-diff"]):not([data-diff]):not([style*="color"]):not([class*="bg-primary"] *):not([data-rudex-live-slot]):not([data-rudex-live-slot] *)${editorExcl}),
[data-testid="model-selector-trigger"],
[data-rudex-theme-composer="1"] :where(button, [role="button"]):where(:not([data-rudex-comp-send="1"]):not([class~="bg-primary"]):not([class~="bg-white"]):not([class~="dark:bg-white"]):not([class~="bg-blue-500"]):not([class~="bg-blue-600"]):not([class~="bg-red-500"]):not([data-testid="input-cancel-button"])) {
  color: ${vars.fgColor} !important;
}
:where(aside, main, header, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-rudex-theme-composer="1"]) :where(div, section, button, a, input, select, textarea, hr, span):where(:not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl}:not([class~="border-transparent"]):not([class~="border-none"]):not([class~="border-0"]):not([class~="border-primary"]):not([class*="border-blue-"]):not([class*="border-red-"]):not([class*="border-rose-"]):not([class*="border-amber-"]):not([class*="border-green-"]):not([class*="border-emerald-"]):not([class*="border-destructive"]):not([role="switch"][data-state="checked"]):not([role="switch"][aria-checked="true"]):not([role="checkbox"][data-state="checked"]):not([role="checkbox"][aria-checked="true"]):not(blockquote):not(code)) {
  border-color: ${effectiveBorder} !important;
}
:where(span, div, p, a, button):where([class~="text-green-200"], [class~="text-green-300"], [class~="text-green-400"], [class~="text-green-500"], [class~="text-emerald-200"], [class~="text-emerald-300"], [class~="text-emerald-400"], [class~="text-emerald-500"], [class~="dark:text-green-200"], [class~="dark:text-green-300"], [class~="dark:text-green-400"], [class~="dark:text-green-500"], [class~="dark:text-emerald-200"], [class~="dark:text-emerald-300"], [class~="dark:text-emerald-400"], [class~="dark:text-emerald-500"]):not(#rudex-studio-host *) {
  color: #166534 !important;
}
:where(span, div, p, a, button):where([class~="text-red-200"], [class~="text-red-300"], [class~="text-red-400"], [class~="text-red-500"], [class~="text-rose-200"], [class~="text-rose-300"], [class~="text-rose-400"], [class~="text-rose-500"], [class~="dark:text-red-200"], [class~="dark:text-red-300"], [class~="dark:text-red-400"], [class~="dark:text-red-500"], [class~="dark:text-rose-200"], [class~="dark:text-rose-300"], [class~="dark:text-rose-400"], [class~="dark:text-rose-500"]):not(#rudex-studio-host *) {
  color: #b91c1c !important;
}
:where(span, div, p, a, button):where([class~="text-amber-200"], [class~="text-amber-300"], [class~="text-amber-400"], [class~="text-amber-500"], [class~="text-yellow-200"], [class~="text-yellow-300"], [class~="text-yellow-400"], [class~="text-yellow-500"], [class~="dark:text-amber-200"], [class~="dark:text-amber-300"], [class~="dark:text-amber-400"], [class~="dark:text-amber-500"], [class~="dark:text-yellow-200"], [class~="dark:text-yellow-300"], [class~="dark:text-yellow-400"], [class~="dark:text-yellow-500"]):not(#rudex-studio-host *) {
  color: #92400e !important;
}
:where(div, section, aside, span, p, button, a):where([class~="bg-amber-950"], [class~="dark:bg-amber-950"], [class~="bg-amber-950/50"], [class~="bg-amber-950/60"], [class~="bg-amber-950/80"], [class~="bg-amber-900"], [class~="dark:bg-amber-900"], [class~="bg-amber-900/30"], [class~="bg-amber-900/40"], [class~="bg-amber-900/50"], [class~="bg-yellow-950"], [class~="dark:bg-yellow-950"], [class~="bg-yellow-950/50"], [class~="bg-yellow-900"], [class~="bg-yellow-900/30"]):not(#rudex-studio-host *) {
  background-color: rgba(245, 158, 11, 0.14) !important;
  color: #78350f !important;
}
:where(div, section, aside, span, p, button, a):where([class~="bg-red-950"], [class~="dark:bg-red-950"], [class~="bg-red-950/50"], [class~="bg-red-950/80"], [class~="bg-red-900"], [class~="dark:bg-red-900"], [class~="bg-red-900/30"], [class~="bg-red-900/50"], [class~="bg-rose-950"], [class~="bg-rose-950/50"], [class~="bg-rose-900"]):not(#rudex-studio-host *) {
  background-color: rgba(239, 68, 68, 0.12) !important;
  color: #991b1b !important;
}
:where(div, section, aside, span, p, button, a):where([class~="bg-green-950"], [class~="dark:bg-green-950"], [class~="bg-green-950/50"], [class~="bg-green-900"], [class~="bg-green-900/30"], [class~="bg-emerald-950"], [class~="dark:bg-emerald-950"], [class~="bg-emerald-950/50"], [class~="bg-emerald-900"], [class~="bg-emerald-900/30"]):not(#rudex-studio-host *) {
  background-color: rgba(16, 185, 129, 0.12) !important;
  color: #166534 !important;
}
:where(div, section, aside, span, p, button, a):where([class~="bg-blue-950"], [class~="dark:bg-blue-950"], [class~="bg-blue-950/50"], [class~="bg-sky-950"], [class~="bg-sky-950/50"], [class~="bg-indigo-950"], [class~="bg-indigo-950/50"]):not(#rudex-studio-host *) {
  background-color: color-mix(in srgb, ${vars.accentColor} 12%, transparent) !important;
  color: ${vars.fgColor} !important;
}
`);
    } else if (opts.hostIsLight) {
      chunks.push(`
/* Dark-over-Light contrast & light-class neutralization when a dark theme overrides Antigravity's Light DOM */
:where(div, span, p, h1, h2, h3, h4, h5, h6, li, button, a, label, td, th, svg):where(
  [class~="text-black"], [class~="text-black/90"], [class~="text-black/80"], [class~="text-black/75"],
  [class~="text-zinc-950"], [class~="text-zinc-900"], [class~="text-zinc-800"], [class~="text-zinc-700"],
  [class~="text-neutral-950"], [class~="text-neutral-900"], [class~="text-neutral-800"], [class~="text-neutral-700"],
  [class~="text-gray-950"], [class~="text-gray-900"], [class~="text-gray-800"], [class~="text-gray-700"],
  [class~="text-slate-950"], [class~="text-slate-900"], [class~="text-slate-800"], [class~="text-slate-700"],
  [class~="text-stone-950"], [class~="text-stone-900"], [class~="text-stone-800"], [class~="text-stone-700"]
):not([class~="bg-primary"]):not([class~="bg-primary"] *):not([class~="bg-amber-300"]):not([class~="bg-yellow-300"]):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  color: ${vars.fgColor} !important;
}
:where(div, span, p, li, button, label, svg):where(
  [class~="text-black/60"], [class~="text-black/50"], [class~="text-black/40"],
  [class~="text-zinc-600"], [class~="text-neutral-600"], [class~="text-gray-600"], [class~="text-slate-600"], [class~="text-stone-600"]
):not([class~="bg-primary"] *):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  color: ${vars.mutedColor} !important;
}
:where(div, section, aside, article, button, a, li, table, th, td, span):where(
  [class~="bg-white"], [class~="bg-white/95"], [class~="bg-white/90"], [class~="bg-white/80"],
  [class~="bg-zinc-50"], [class~="bg-zinc-100"], [class~="bg-zinc-200"],
  [class~="bg-neutral-50"], [class~="bg-neutral-100"], [class~="bg-neutral-200"],
  [class~="bg-gray-50"], [class~="bg-gray-100"], [class~="bg-gray-200"],
  [class~="bg-slate-50"], [class~="bg-slate-100"], [class~="bg-slate-200"],
  [class~="bg-stone-50"], [class~="bg-stone-100"], [class~="bg-stone-200"]
):not([data-testid="agent-response"]):not([data-markdown-root]):not([data-slot="collapsible"]):not([role="switch"]):not([data-rudex-comp-send="1"]):not(#rudex-studio-host):not(#rudex-studio-host *):not(pre):not(code):not(svg):not(img)${editorExcl} {
  background-color: ${effectiveCard} !important;
  color: ${effCardFg} !important;
}
:where(div, section, aside, button, a, input, select, textarea, hr, span):where(
  [class~="border-black/10"], [class~="border-black/15"], [class~="border-black/20"],
  [class~="border-zinc-200"], [class~="border-zinc-300"],
  [class~="border-neutral-200"], [class~="border-neutral-300"],
  [class~="border-gray-200"], [class~="border-gray-300"],
  [class~="border-slate-200"], [class~="border-slate-300"]
):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  border-color: ${effectiveBorder} !important;
}
:where([data-testid="agent-response"], [data-markdown-root], [data-side-panel-body], [data-main-content-body], main) pre code span[style*="color"]:not(#rudex-studio-host *)${editorExcl} {
  filter: brightness(1.55) saturate(1.15) !important;
}
[data-rudex-dark-fix="sidebar"] {
  background-color: ${secondaryHex} !important;
  color: ${effSidebarFg} !important;
}
[data-rudex-dark-fix="sidebar-active"] {
  background-color: ${sidebarItemActiveBg} !important;
  color: ${effSidebarFg} !important;
  box-shadow: ${sidebarItemActiveRing} !important;
  font-weight: 500;
}
[data-rudex-dark-fix="sidebar"] :where(span, div, p, a, svg, label):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-rose-"]):not([class*="text-amber-"]):not([class*="text-success"]):not([class*="text-destructive"]):not([class*="text-warning"]):not([class*="text-diff"]):not([data-diff]):not([style*="color"])${editorExcl},
[data-rudex-dark-fix="sidebar-active"] :where(span, div, p, a, svg, label):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-rose-"]):not([class*="text-amber-"]):not([class*="text-success"]):not([class*="text-destructive"]):not([class*="text-warning"]):not([class*="text-diff"]):not([data-diff]):not([style*="color"])${editorExcl} {
  color: ${effSidebarFg} !important;
}
[data-rudex-dark-fix="header"] {
  background-color: ${secondaryHex} !important;
  color: ${effSidebarFg} !important;
  border-color: ${effectiveBorder} !important;
}
[data-rudex-dark-fix="surface"] {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
  border-color: ${effectiveBorder} !important;
}
[data-rudex-dark-fix="surface"] :where(span, p, label, svg):not([class*="text-green-"]):not([class*="text-emerald-"]):not([class*="text-red-"]):not([class*="text-rose-"]):not([class*="text-amber-"]):not([class*="text-success"]):not([class*="text-destructive"]):not([class*="text-warning"]):not([class*="text-diff"]):not([data-diff]):not([style*="color"])${editorExcl} {
  color: ${vars.fgColor} !important;
}
[data-rudex-dark-text="1"] {
  color: ${vars.fgColor} !important;
}
`);
    }
    // Header button & surface cleanup via sidebarFlattenCss
    if (!hasWallpaper) {
      const isGlassNoWp = isGlassTheme;
      const shellCanvasBg = isGlassNoWp ? "transparent" : vars.canvasBg;
      const cleanAgentCanvasCss = (!isGlassTheme && cfg.messageStyle !== "solid")
        ? `
[data-testid="agent-response"],
[data-testid="agent-response"] :where([data-markdown-root], div:has(> [data-markdown-root])),
[data-markdown-root] {
  background-color: transparent !important;
  background-image: none !important;
}`
        : "";
      const glassAmbientBgImage = cfg.presetId === "liquid-glass"
        ? "radial-gradient(62% 54% at 14% 12%, rgba(10, 132, 255, 0.24), transparent 72%), radial-gradient(56% 52% at 88% 18%, rgba(99, 102, 241, 0.20), transparent 74%), radial-gradient(60% 58% at 54% 92%, rgba(6, 182, 212, 0.16), transparent 76%)"
        : (cfg.presetId === "midnight-neon"
          ? "radial-gradient(58% 52% at 16% 14%, rgba(56, 189, 248, 0.17), transparent 72%), radial-gradient(52% 48% at 86% 20%, rgba(168, 85, 247, 0.14), transparent 74%), radial-gradient(56% 52% at 50% 94%, rgba(14, 165, 233, 0.11), transparent 74%)"
          : "radial-gradient(60% 54% at 18% 12%, rgba(99, 102, 241, 0.16), transparent 72%), radial-gradient(52% 48% at 84% 22%, rgba(139, 92, 246, 0.12), transparent 74%), radial-gradient(56% 52% at 52% 94%, rgba(59, 130, 246, 0.10), transparent 76%)");
      const liquidBackdropCss = isGlassNoWp
        ? `
html, body {
  background-color: ${vars.canvasBg} !important;
  background-image: ${glassAmbientBgImage} !important;
  background-size: 100% 100% !important;
  background-repeat: no-repeat !important;
  color: ${vars.fgColor} !important;
}
#root, #app {
  background-color: transparent !important;
  color: ${vars.fgColor} !important;
}`
        : `
html, body, #root, #app {
  background-color: ${vars.canvasBg} !important;
  color: ${vars.fgColor} !important;
}`;
      chunks.push(`
${liquidBackdropCss}
[data-rudex-bg-shell="1"]:not([data-state]):not([aria-hidden="true"]):not([role="dialog"]):not([role="alertdialog"]),
main:not([role="dialog"]):not([role="menu"]):not([role="listbox"]):not([role="tooltip"]),
[data-testid="chat-container"]:not([role="dialog"]),
[data-testid="conversation-view"]:not([role="dialog"]),
:where(div, section):where([class~="bg-background"], [class~="dark:bg-background"]):where(:not(aside, nav, header, button, button *, [role="button"], [role="button"] *, [data-rudex-bg-sidebar="1"], [data-rudex-bg-header="1"], [data-rudex-theme-composer="1"], [role="tab"], [role="switch"], [role="dialog"], [role="dialog"] *, [role="alertdialog"], [role="alertdialog"] *, [role="menu"], [role="menu"] *, [role="listbox"], [role="listbox"] *, [role="tooltip"], [role="tooltip"] *, [class*="badge"], [class*="chip"], [class*="pill"], [data-slot="badge"], [data-slot="button"], [data-rudex-ignore="1"])) {
  background-color: ${shellCanvasBg} !important;
  color: ${effFg};
}
html:not(#_rxo1) body [data-rudex-opaque-pane="1"],
html:not(#_rxo1) [data-rudex-opaque-pane="1"][data-rudex-opaque-pane="1"] {
  background-color: ${effCanvasBg} !important;
  background-image: none !important;
  isolation: isolate !important;
}
[data-rudex-bg-fade="1"],
[data-rudex-bg-fade="1"]::before,
[data-rudex-bg-fade="1"]::after,
[data-rudex-timeline-rail="1"],
[data-rudex-timeline-rail="1"]::before,
[data-rudex-timeline-rail="1"]::after,
:where(div, section)[class*="bg-gradient-"]:where(:not(${gradientStripExclusions})),
:where(div, section)[class*="bg-linear-"]:where(:not(${gradientStripExclusions})) {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border-color: transparent !important;
}
${sidebarBaseSel},
:where(div, aside, nav):where([class~="bg-sidebar"], [class~="dark:bg-sidebar"]):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  background-color: ${vars.sidebarBg} !important;
  border-color: ${effectiveBorder} !important;
  color: ${effSidebarFg};
}
${headerBaseSel} {
  background-color: ${vars.sidebarBg} !important;
  border-color: ${effectiveBorder} !important;
  color: ${effSidebarFg};
  z-index: 30 !important;
  isolation: isolate;
}
${shellVarsSel} {
  --shell: ${vars.sidebarBg} !important;
  --shell-canvas: ${vars.sidebarBg} !important;
}
[data-testid="window-controls-reserve"],
[data-testid="legacy-window-controls-reserve"],
[data-rudex-win-ctrl-wrap="1"] {
  background-color: ${vars.sidebarBg} !important;
  background-image: none !important;
}
${winControlsCss(effSidebarFg, sidebarItemHoverBg)}
[data-rudex-theme-composer="1"],
form:has(textarea)${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl},
form:has([contenteditable="true"])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl},
[data-testid="composer"]:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"]))${editorExcl},
.composer-container:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"]))${editorExcl},
div:has(> textarea[placeholder])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not(#rudex-studio-host *):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl},
div:has(> [contenteditable="true"])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not([data-rudex-bg-shell="1"]):not(main):not(#rudex-studio-host *):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl} {
  background-color: ${vars.cardBg} !important;
  border-color: ${effectiveBorder} !important;
  color: ${vars.fgColor} !important;
}
[data-rudex-theme-composer="1"] :where(textarea, [contenteditable="true"], [role="textbox"]):not([data-rudex-comp-input-row="1"]),
[data-rudex-theme-composer="1"] :where(form, [data-testid="composer"], .composer-container):not([data-rudex-comp-input-row="1"]),
[data-rudex-theme-composer="1"] :where(div, section):has(:is(textarea, [contenteditable="true"], [role="textbox"])):not([data-rudex-comp-input-row="1"])${(cfg.uiStyle && cfg.uiStyle.composer) !== "claude-code" ? `,
[data-rudex-theme-composer="1"] > .surface-composer-card` : ""} {
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  border-color: transparent !important;
  outline: none !important;
  box-shadow: none !important;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  color: ${vars.fgColor} !important;
  caret-color: ${vars.accentColor} !important;
}
[data-testid="user-message-bubble"],
[data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  background-color: ${vars.cardBg} !important;
  border-color: ${effectiveBorder} !important;
  color: ${vars.fgColor} !important;
}
[data-testid="user-message-bubble"] [data-testid="user-message-content"] {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  margin-bottom: 0 !important;
}
${overlayPopupSel} {
  background-color: ${teHexToRgba(vars.cardBg, isLight ? 95 : 92)} !important;
  border-color: ${effectiveBorder} !important;
  color: ${vars.fgColor};
  border-radius: ${overlayRadiusPx}px;
  box-shadow: ${overlayAmbientShadow};
  ${effectiveBlurPx > 0 ? `backdrop-filter: blur(${Math.max(14, effectiveBlurPx)}px) saturate(1.45); -webkit-backdrop-filter: blur(${Math.max(14, effectiveBlurPx)}px) saturate(1.45);` : ""}
}
:where([role="tooltip"], [data-slot="tooltip-content"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${vars.fgColor} !important;
  border-radius: ${hasCornersOverride ? Math.min(12, cRadii.overlays) : 10}px;
}
:where([data-slot="card"], [class~="bg-card"], [class~="dark:bg-card"], [class~="bg-popover"], [class~="dark:bg-popover"]):not([data-popover-popup]):not(.agy-overlay):not([data-testid="agent-response"]):not([data-markdown-root]):not([data-slot="collapsible"]):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  background-color: ${vars.cardBg} !important;
  border-color: ${effectiveBorder} !important;
  color: ${effCardFg};
}
${darkClassSel(darkDeepClasses, darkDeepExcl)} {
  background-color: ${vars.sidebarBg} !important;
  color: ${effSidebarFg} !important;
}
${darkClassSel(darkCardClasses, darkCardExcl)} {
  background-color: ${vars.cardBg} !important;
  color: ${effCardFg} !important;
}
${darkClassSel(darkSecondaryClasses, darkSecExcl)} {
  background-color: ${secondaryHex} !important;
  color: ${vars.fgColor} !important;
}
:where(hr, [role="separator"], [data-slot="separator"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([data-panel-resize-handle-id]):not([data-resize-handle]):not([data-panel-resize-handle-enabled]):not([aria-orientation="vertical"]):not([class*="cursor-col-resize"]):not([class*="cursor-ew-resize"]) {
  border-color: ${effectiveBorder} !important;
  background-color: ${effectiveBorder} !important;
}
:where([data-panel-resize-handle-id], [data-resize-handle], [data-panel-resize-handle-enabled], [role="separator"][aria-orientation="vertical"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: transparent !important;
  background-image: none !important;
  border-color: transparent !important;
  box-shadow: none !important;
}
:where([class~="divide-y"] > *, [class~="divide-x"] > *):not(#rudex-studio-host):not(#rudex-studio-host *) {
  border-color: ${effectiveBorder} !important;
}
:where(div, section, aside, header, main, form, button, input, textarea):where([class~="border-zinc-800"], [class~="border-zinc-700"], [class~="dark:border-zinc-800"], [class~="border-neutral-800"], [class~="border-neutral-700"], [class~="dark:border-neutral-800"], [class~="border-gray-800"], [class~="border-slate-800"], [class~="border-stone-800"], [class~="border-white/10"], [class~="border-white/15"], [class~="border-white/20"], [class~="border-black/10"], [class~="border-border"], [class~="border-input"], [class~="border-sidebar-border"], [class~="border-b"], [class~="border-t"], [class~="border-r"], [class~="border-l"]):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl}:not([class~="border-transparent"]):not([class~="border-none"]):not([class~="border-0"]):not([class~="border-blue-500"]):not([class~="border-primary"]):not([class*="border-red-"]):not([class*="border-green-"]):not([class*="border-emerald-"]):not([class*="border-amber-"]) {
  border-color: ${effectiveBorder};
}
${sidebarFlattenCss}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  caret-color: ${vars.accentColor} !important;
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"])${TE_TRANSP_INPUT_EXCL}, textarea${TE_TRANSP_INPUT_EXCL}):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  color: ${vars.fgColor} !important;
}${cleanAgentCanvasCss}
`);
      if (isGlassTheme && cfg.messageStyle === "glass") {
        const glassSidebarNoWp = teHexToRgba(vars.sidebarBg, Math.round(teClamp(cfg.sidebarOpacity, 15, 100, 62)));
        const glassCardNoWp = teHexToRgba(vars.cardBg, Math.round(teClamp(cfg.glassOpacity, 15, 100, 56)));
        const glassMsgNoWp = teHexToRgba(vars.cardBg, Math.round(teClamp(cfg.messageCardOpacity, 0, 96, 58)));
        const glassOverlayNoWp = isLight ? "rgba(255, 255, 255, 0.78)" : teHexToRgba(vars.cardBg, Math.min(88, Math.max(66, cfg.glassOpacity + 16)));
        chunks.push(`
${sidebarBaseSel} {
  background-color: ${glassSidebarNoWp} !important;
  background-image: ${glassSheenGrad};
  border-right: 1px solid ${glassSpecBorder};
  box-shadow: inset -1px 0 0 rgba(255, 255, 255, 0.06);
  ${opticalGlassFilter}
}
${headerBaseSel} {
  background-color: ${glassSidebarNoWp} !important;
  background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, transparent 100%);
  ${opticalGlassFilter}
}
${shellVarsSel} {
  --shell: ${glassSidebarNoWp} !important;
  --shell-canvas: ${glassSidebarNoWp} !important;
}
[data-testid="window-controls-reserve"],
[data-testid="legacy-window-controls-reserve"],
[data-rudex-win-ctrl-wrap="1"]:not([data-rudex-bg-header="1"]):not([data-main-content-header="true"]):not([data-side-panel-header]) {
  background-color: transparent !important;
  background-image: none !important;
}
:where([data-slot="card"], [class~="bg-card"], [class~="dark:bg-card"], [class~="bg-popover"], [class~="dark:bg-popover"]):not([data-popover-popup]):not(.agy-overlay):not([data-testid="agent-response"]):not([data-markdown-root]):not([data-slot="collapsible"]):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl},
${darkClassSel(darkCardClasses, darkCardExcl)} {
  background-color: ${glassCardNoWp} !important;
}
${darkClassSel(darkDeepClasses, darkDeepExcl)} {
  background-color: ${glassSidebarNoWp} !important;
}
[data-testid="agent-response"] {
  background-color: ${glassMsgNoWp} !important;
  background-image: ${glassSheenGrad};
  border: 1px solid ${glassSpecBorder} !important;
  border-radius: ${cRadii.messages}px !important;
  padding: 16px 18px !important;
  box-shadow: ${glassFresnelShadow};
}
[data-testid="user-message-bubble"],
[data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  background-color: ${glassCardNoWp} !important;
  background-image: ${glassSheenGrad};
  border: 1px solid ${glassSpecBorder} !important;
  border-radius: ${cRadii.messages}px !important;
  box-shadow: ${glassFresnelShadow};
}
[data-testid="user-message-bubble"] [data-testid="user-message-content"] {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  margin-bottom: 0 !important;
}
[data-rudex-theme-composer="1"],
form:has(textarea[placeholder])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
form:has([contenteditable="true"])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
[data-testid="composer"]:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
.composer-container:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])) {
  background-color: ${glassCardNoWp} !important;
  background-image: ${glassSheenGrad};
  border: 1px solid ${glassSpecBorder} !important;
  border-radius: ${cRadii.composer}px !important;
  box-shadow: ${glassFresnelShadow};
  ${opticalGlassFilter}
}
${overlayPopupSel} {
  background-color: ${glassOverlayNoWp} !important;
  background-image: ${glassSheenGrad};
  border: 1px solid ${glassSpecBorder};
  border-radius: ${overlayRadiusPx}px;
  box-shadow: ${glassFresnelShadow}, ${overlayAmbientShadow};
  ${overlayGlassFilter}
}
:where([role="tooltip"], [data-slot="tooltip-content"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  color: ${vars.fgColor} !important;
}
`);
      }
    }
  } else if (hasAccentOverride || hasSidebarOverride || hasBorderColorOverride || cfg.borderStrength !== 50 || hasBorderPreset) {
    const nativeVars = [];
    if (hasAccentOverride) {
      const nativeRing = `color-mix(in srgb, ${vars.accentColor} 42%, ${effectiveBorder})`;
      nativeVars.push(
        `  --primary: ${vars.accentColor} !important;`,
        `  --color-primary: ${vars.accentColor} !important;`,
        `  --accent-primary: ${vars.accentColor} !important;`,
        `  --brand: ${vars.accentColor} !important;`,
        `  --primary-foreground: ${primaryFg} !important;`,
        `  --color-primary-foreground: ${primaryFg} !important;`,
        `  --link: ${vars.accentColor} !important;`,
        `  --color-link: ${vars.accentColor} !important;`,
        `  --ring: ${nativeRing} !important;`,
        `  --color-ring: ${nativeRing} !important;`,
        `  accent-color: ${vars.accentColor} !important;`
      );
    }
    if (hasSidebarOverride) {
      nativeVars.push(
        `  --sidebar: ${vars.sidebarBg} !important;`,
        `  --sidebar-background: ${vars.sidebarBg} !important;`,
        `  --bg-sidebar: ${vars.sidebarBg} !important;`,
        `  --color-sidebar: ${vars.sidebarBg} !important;`,
        `  --shell: ${vars.sidebarBg} !important;`,
        `  --shell-canvas: ${vars.sidebarBg} !important;`,
        `  --sidebar-foreground: ${effSidebarFg} !important;`,
        `  --color-sidebar-foreground: ${effSidebarFg} !important;`,
        `  --sidebar-panel: transparent !important;`,
        `  --sidebar-card: transparent !important;`
      );
    }
    if (hasBorderColorOverride || cfg.borderStrength !== 50 || hasBorderPreset) {
      nativeVars.push(
        `  --border: ${effectiveBorder} !important;`,
        `  --color-border: ${effectiveBorder} !important;`,
        `  --card-border: ${effectiveBorder} !important;`,
        `  --sidebar-border: ${effectiveBorder} !important;`,
        `  --color-sidebar-border: ${effectiveBorder} !important;`,
        `  --divider: ${effectiveBorder} !important;`,
        `  --separator: ${effectiveBorder} !important;`
      );
    }
    chunks.push(`${themeTokenRoots} {\n${nativeVars.join("\n")}\n}`);
    if (hasSidebarOverride && !hasWallpaper) {
      chunks.push(`
${sidebarBaseSel},
:where(div, aside, nav):where([class~="bg-sidebar"], [class~="dark:bg-sidebar"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: ${vars.sidebarBg} !important;
  color: ${effSidebarFg};
  border-color: ${effectiveBorder} !important;
}
${headerBaseSel} {
  background-color: ${vars.sidebarBg} !important;
  color: ${effSidebarFg};
  border-color: ${effectiveBorder} !important;
}
${shellVarsSel} {
  --shell: ${vars.sidebarBg} !important;
  --shell-canvas: ${vars.sidebarBg} !important;
}
[data-testid="window-controls-reserve"],
[data-testid="legacy-window-controls-reserve"],
[data-rudex-win-ctrl-wrap="1"] {
  background-color: ${vars.sidebarBg} !important;
  background-image: none !important;
}
${winControlsCss(effSidebarFg, sidebarItemHoverBg)}
${sidebarFlattenCss}`);
    }
    if (hasBorderColorOverride) {
      chunks.push(`
:where(hr, [role="separator"], [data-slot="separator"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([data-panel-resize-handle-id]):not([data-resize-handle]):not([data-panel-resize-handle-enabled]):not([aria-orientation="vertical"]):not([class*="cursor-col-resize"]):not([class*="cursor-ew-resize"]) {
  border-color: ${effectiveBorder} !important;
  background-color: ${effectiveBorder} !important;
}
:where([data-panel-resize-handle-id], [data-resize-handle], [data-panel-resize-handle-enabled], [role="separator"][aria-orientation="vertical"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: transparent !important;
  background-image: none !important;
  border-color: transparent !important;
  box-shadow: none !important;
}
:where([class~="divide-y"] > *, [class~="divide-x"] > *):not(#rudex-studio-host):not(#rudex-studio-host *),
:where(div, section, aside, header, main, form, button, input, textarea):where([class~="border-zinc-800"], [class~="border-zinc-700"], [class~="dark:border-zinc-800"], [class~="border-neutral-800"], [class~="border-neutral-700"], [class~="dark:border-neutral-800"], [class~="border-white/10"], [class~="border-white/15"], [class~="border-black/10"], [class~="border-border"], [class~="border-input"], [class~="border-sidebar-border"], [class~="border-b"], [class~="border-t"], [class~="border-r"], [class~="border-l"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([class~="border-transparent"]):not([class~="border-none"]):not([class~="border-0"]):not([class~="border-blue-500"]):not([class~="border-primary"]) {
  border-color: ${effectiveBorder} !important;
}`);
    }
  }

  let msgAlpha = 0;
  if (hasWallpaper) {
    const baseGlass = hasThemeOverride ? vars.glassOpacity : cfg.glassOpacity;
    const surfaceBg = hasThemeOverride
      ? teHexToRgba(vars.cardBg, vars.glassOpacity)
      : teHexToRgba(isLight ? "#ffffff" : "#131316", cfg.glassOpacity);
    const sidebarAlpha = Math.round(teClamp(cfg.sidebarOpacity, 20, 100, 72));
    const headerAlpha = Math.min(96, Math.max(82, Math.max(sidebarAlpha - 2, baseGlass)));
    const sidebarGlassBg = (hasThemeOverride || hasSidebarOverride)
      ? teHexToRgba(vars.sidebarBg, sidebarAlpha)
      : teHexToRgba(isLight ? "#f4f5f8" : "#0e0e12", sidebarAlpha);
    const headerGlassBg = (hasThemeOverride || hasSidebarOverride)
      ? teHexToRgba(vars.sidebarBg, headerAlpha)
      : teHexToRgba(isLight ? "#f4f5f8" : "#0e0e12", headerAlpha);
    const popoverBg = hasThemeOverride
      ? teHexToRgba(vars.cardBg, Math.min(96, Math.max(78, vars.glassOpacity + 14)))
      : (isLight ? "rgba(255, 255, 255, 0.88)" : "rgba(18, 20, 28, 0.86)");
    const blurPx = effectiveBlurPx;
    const glassBlurCss = opticalGlassFilter;
    const msgStyle = cfg.messageStyle;
    const rawMsgAlpha = Math.round(teClamp(cfg.messageCardOpacity, 0, 96, 74));
    msgAlpha = msgStyle === "minimal" ? 0 : (msgStyle === "solid" ? Math.max(92, rawMsgAlpha) : rawMsgAlpha);
    const agentSurfaceBg = msgAlpha <= 0
      ? "transparent"
      : (hasThemeOverride
          ? (isLight
              ? teHexToRgba(vars.cardBg, Math.min(96, msgAlpha + 8))
              : teHexToRgba(vars.cardBg, msgAlpha))
          : (isLight
              ? teHexToRgba("#ffffff", Math.min(96, msgAlpha + 8))
              : teHexToRgba("#0c0d12", msgAlpha)));
    const userAlpha = msgStyle === "minimal" ? Math.min(80, Math.max(28, Math.round(rawMsgAlpha * 0.48))) : Math.min(96, msgAlpha + 6);
    const userSurfaceBg = msgStyle !== "minimal" && msgAlpha <= 0
      ? surfaceBg
      : (hasThemeOverride
          ? (isLight
              ? teHexToRgba(vars.cardBg, Math.min(96, userAlpha + 6))
              : teHexToRgba(vars.cardBg, userAlpha))
          : (isLight
              ? teHexToRgba("#ffffff", Math.min(96, userAlpha + 6))
              : teHexToRgba("#12141c", userAlpha)));
    const composerAlpha = Math.min(96, Math.max(82, userAlpha));
    const composerSurfaceBg = hasThemeOverride
      ? teHexToRgba(vars.cardBg, composerAlpha)
      : (isLight ? teHexToRgba("#ffffff", Math.min(96, composerAlpha + 4)) : teHexToRgba("#15151a", composerAlpha));
    const solidBorderAlpha = msgStyle === "solid" ? Math.max(borderAlpha, 0.14) : borderAlpha;
    const msgBorderCol = hasBorderColorOverride
      ? effectiveBorder
      : (isLight ? `rgba(15, 23, 42, ${solidBorderAlpha})` : `rgba(255, 255, 255, ${solidBorderAlpha})`);
    const composerBorderCol = (hasThemeOverride || hasBorderColorOverride) ? effectiveBorder : msgBorderCol;
    const msgBlurCss = msgAlpha > 0 && msgStyle !== "solid" && blurPx > 0 ? glassBlurCss : "";
    const msgShadowCss = msgAlpha > 0
      ? (msgStyle === "glass"
          ? `box-shadow: ${glassFresnelShadow};`
          : (isLight ? "box-shadow: 0 4px 20px rgba(15, 23, 42, 0.08);" : "box-shadow: 0 4px 24px rgba(0, 0, 0, 0.34);"))
      : "";
    const msgSheenCss = msgAlpha > 0 && msgStyle === "glass" ? `background-image: ${glassSheenGrad};` : "";
    const hasCardBorder = cfg.borderStrength > 0 && msgAlpha > 0 && msgStyle !== "minimal";
    const linkColWp = hasThemeOverride ? vars.accentColor : (isLight ? "#1d4ed8" : "#7cb3ff");
    const wpInlineCodeCss = isClaudeTheme
      ? ""
      : (isLight
          ? `
[data-testid="agent-response"] code:not(pre code), [data-markdown-root] code:not(pre code) {
  background-color: rgba(15, 23, 42, 0.09) !important;
  border: 1px solid rgba(15, 23, 42, 0.14);
  color: #111216 !important;
  padding: 1px 5px;
  border-radius: ${cRadii.inlineCode}px;
}`
          : `
[data-testid="agent-response"] code:not(pre code), [data-markdown-root] code:not(pre code) {
  background-color: rgba(8, 9, 14, 0.62) !important;
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #f8fafc !important;
  padding: 1px 5px;
  border-radius: ${cRadii.inlineCode}px;
}`);
    const wpTextShadowRule = msgAlpha <= 0
      ? (isLight
          ? "\n  text-shadow: 0 1px 2px rgba(255, 255, 255, 0.90), 0 0 10px rgba(255, 255, 255, 0.62);"
          : "\n  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.72), 0 0 12px rgba(0, 0, 0, 0.44);")
      : (msgAlpha < 60
          ? (isLight
              ? "\n  text-shadow: 0 1px 1px rgba(255, 255, 255, 0.56);"
              : "\n  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.42);")
          : "");
    const wpZeroOpacityScrim = msgAlpha <= 0
      ? (isLight
          ? "\n[data-testid=\"agent-response\"]:not(pre):not(code) { background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.26) 0%, rgba(255, 255, 255, 0.18) 100%) !important; padding-inline: 10px !important; }"
          : "\n[data-testid=\"agent-response\"]:not(pre):not(code) { background-image: linear-gradient(180deg, rgba(6, 7, 10, 0.34) 0%, rgba(6, 7, 10, 0.24) 100%) !important; padding-inline: 10px !important; }")
      : "";
    const msgContrastCss = cfg.highContrastText !== false
      ? (isLight
          ? `
[data-testid="agent-response"], [data-testid="user-message-content"], [data-markdown-root] {
  color: ${hasThemeOverride ? vars.fgColor : "#111216"} !important;
  --foreground: ${hasThemeOverride ? vars.fgColor : "#111216"};
  --muted-foreground: ${hasThemeOverride ? vars.mutedColor : "#3f4452"};${wpTextShadowRule}
}${wpZeroOpacityScrim}
[data-testid="agent-response"] a, [data-markdown-root] a {
  color: ${linkColWp} !important;
}${wpInlineCodeCss}
:where([data-testid="agent-response"], [data-markdown-root]) pre {
  border: 1px solid rgba(15, 23, 42, 0.14);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35);
  border-radius: ${cRadii.code}px;
  text-shadow: none;
}`
          : `
[data-testid="agent-response"], [data-testid="user-message-content"], [data-markdown-root] {
  color: ${hasThemeOverride ? vars.fgColor : "#f4f5f8"} !important;
  --foreground: ${hasThemeOverride ? vars.fgColor : "#f4f5f8"};
  --muted-foreground: ${hasThemeOverride ? vars.mutedColor : "#c4c8d4"};${wpTextShadowRule}
}${wpZeroOpacityScrim}
[data-testid="agent-response"] a, [data-markdown-root] a {
  color: ${linkColWp} !important;
}${wpInlineCodeCss}
:where([data-testid="agent-response"], [data-markdown-root]) pre {
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
  border-radius: ${cRadii.code}px;
  text-shadow: none;
}`)
      : (msgAlpha <= 0
          ? `
[data-testid="agent-response"], [data-testid="user-message-content"], [data-markdown-root] {${wpTextShadowRule}
}
:where([data-testid="agent-response"], [data-markdown-root]) pre {
  text-shadow: none;
}`
          : "");
    const fallbackBg = hasThemeOverride ? vars.canvasBg : (isLight ? "#f6f7fa" : "#09090b");

    if (cfg.wallpaper.type === "gradient") {
      chunks.push(`
@keyframes rudex-grad-flow {
  from { transform: rotate(0turn) translate3d(12%, 0, 0) rotate(0turn); }
  to { transform: rotate(1turn) translate3d(12%, 0, 0) rotate(-1turn); }
}
#rudex-bg[data-hidden="1"] [data-role="bg-gradient-flow"],
html[data-rudex-scrolling="1"] #rudex-bg [data-role="bg-gradient-flow"],
html[data-rudex-streaming="1"] #rudex-bg [data-role="bg-gradient-flow"] {
  animation-play-state: paused !important;
}
@media (prefers-reduced-motion: reduce) {
  #rudex-bg [data-role="bg-gradient-flow"] {
    animation-play-state: paused !important;
    transform: none !important;
  }
}
`);
    }

    chunks.push(`
:root, :root.dark, :root.light, :root[data-theme], :root[data-agy-theme], html, html.dark, html.light, html[data-theme], html[data-agy-theme], body, body.dark, body.light, body[data-theme], body[data-agy-theme], .dark, .light {
  --background: transparent !important;
  --color-background: transparent !important;
  --canvas: transparent !important;
  --bg-canvas: transparent !important;
  --bg-primary: transparent !important;
  --surface-0: transparent !important;
  --sidebar: ${sidebarGlassBg} !important;
  --sidebar-background: ${sidebarGlassBg} !important;
  --bg-sidebar: ${sidebarGlassBg} !important;
  --color-sidebar: ${sidebarGlassBg} !important;
  --shell: transparent !important;
  --shell-canvas: transparent !important;
  --bg-shell: transparent !important;
  --bg-header: ${headerGlassBg} !important;
  --header-background: ${headerGlassBg} !important;
  --sidebar-panel: transparent !important;
  --sidebar-card: transparent !important;
  --sidebar-surface: ${sidebarItemBg} !important;
  --sidebar-item: ${sidebarItemBg} !important;
  --sidebar-item-hover: ${sidebarItemHoverBg} !important;
  --sidebar-item-active: ${sidebarItemActiveBg} !important;
  --sidebar-accent: ${sidebarItemBg} !important;
  --color-sidebar-accent: ${sidebarItemBg} !important;
  --sidebar-border: ${effectiveBorder} !important;
  --color-sidebar-border: ${effectiveBorder} !important;
  --card: ${surfaceBg} !important;
  --color-card: ${surfaceBg} !important;
  --surface: ${surfaceBg} !important;
  --surface-elevated: ${surfaceBg} !important;
  --surface-1: ${surfaceBg} !important;
  --surface-2: ${sidebarItemBg} !important;
  --secondary: ${sidebarItemBg} !important;
  --color-secondary: ${sidebarItemBg} !important;
  --muted: ${sidebarItemBg} !important;
  --color-muted: ${sidebarItemBg} !important;
  --popover: ${popoverBg} !important;
  --color-popover: ${popoverBg} !important;
  --border: ${effectiveBorder} !important;
  --color-border: ${effectiveBorder} !important;
  --divider: ${effectiveBorder} !important;
  --separator: ${effectiveBorder} !important;
}
html:root, html:root.dark, html:root.light, html:root[data-theme], html:root[data-agy-theme] {
  --background: ${fallbackBg} !important;
  --color-background: ${fallbackBg} !important;
}
body, body.dark, body.light, body[data-theme], body[data-agy-theme], body .dark, body .light, body [data-agy-theme], #root, #app {
  --background: transparent !important;
  --color-background: transparent !important;
  --canvas: transparent !important;
  --bg-canvas: transparent !important;
  --bg-primary: transparent !important;
  --surface-0: transparent !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"]):where([class~="bg-foreground"], [class~="dark:bg-foreground"], [data-rudex-comp-voice="1"]) {
  --background: ${isLight ? "#ffffff" : "#09090b"} !important;
  --color-background: ${isLight ? "#ffffff" : "#09090b"} !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"]):where([class~="bg-white"], [class~="dark:bg-white"], [class~="bg-zinc-100"], [class~="dark:bg-zinc-100"], [class~="bg-neutral-100"], [class~="dark:bg-neutral-100"]) {
  --background: #09090b !important;
  --color-background: #09090b !important;
}
[data-rudex-theme-composer="1"] :where(button, [role="button"]):where([class~="bg-black"], [class~="dark:bg-black"], [class~="bg-zinc-900"], [class~="dark:bg-zinc-900"]) {
  --background: #ffffff !important;
  --color-background: #ffffff !important;
}
html {
  background-color: ${fallbackBg} !important;
}
body {
  background-color: transparent !important;
  background-image: none !important;
  isolation: isolate;
}
#root, #app {
  background-color: transparent !important;
  background-image: none !important;
}
#rudex-bg {
  position: fixed;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  overflow: hidden;
  transform: translate3d(0, 0, 0);
}
#rudex-bg[data-boot-hidden="1"] {
  opacity: 0 !important;
  visibility: hidden !important;
}
[data-rudex-bg-shell="1"]:not([data-state]):not([aria-hidden="true"]):not([role="dialog"]):not([role="alertdialog"]) {
  background-color: transparent !important;
  background-image: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
[data-rudex-bg-fade="1"],
[data-rudex-bg-fade="1"]::before,
[data-rudex-bg-fade="1"]::after,
:where(div, section)[class*="bg-gradient-"]:where(:not(${gradientStripExclusions})),
:where(div, section)[class*="bg-linear-"]:where(:not(${gradientStripExclusions})) {
  background-image: none !important;
  background-color: transparent !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border-color: transparent !important;
  mask-image: none !important;
  -webkit-mask-image: none !important;
}
main:not([role="dialog"]):not([role="menu"]):not([role="listbox"]):not([role="tooltip"]),
[data-testid="chat-container"]:not([role="dialog"]),
[data-testid="conversation-view"]:not([role="dialog"]),
:where(div, section):where([class~="bg-background"], [class~="dark:bg-background"]):where(:not(aside, nav, header, button, button *, [role="button"], [role="button"] *, [data-rudex-bg-sidebar="1"], [data-rudex-bg-header="1"], [data-rudex-theme-composer="1"], [role="tab"], [role="switch"], [role="dialog"], [role="dialog"] *, [role="alertdialog"], [role="alertdialog"] *, [role="menu"], [role="menu"] *, [role="listbox"], [role="listbox"] *, [role="tooltip"], [role="tooltip"] *, [class*="badge"], [class*="chip"], [class*="pill"], [data-slot="badge"], [data-slot="button"], [data-rudex-ignore="1"])),
:where(div, section).bg-black:where(:not(aside, nav, header, button, button *, [role="button"], [role="button"] *, [data-rudex-bg-sidebar="1"], [data-rudex-bg-header="1"], [data-rudex-theme-composer="1"], [role="tab"], [role="dialog"], [role="dialog"] *, [role="alertdialog"], [role="alertdialog"] *, [role="menu"], [role="menu"] *, [role="listbox"], [role="listbox"] *, [role="tooltip"], [role="tooltip"] *, [class*="badge"], [class*="chip"], [class*="pill"], [data-rudex-ignore="1"])) {
  background-color: transparent !important;
}
html:not(#_rxo1) body [data-rudex-opaque-pane="1"],
html:not(#_rxo1) [data-rudex-opaque-pane="1"][data-rudex-opaque-pane="1"] {
  background-color: ${fallbackBg} !important;
  background-image: none !important;
  isolation: isolate !important;
}
${sidebarBaseSel} {
  background-color: ${sidebarGlassBg} !important;
  border-color: ${effectiveBorder} !important;
  ${msgStyle === "glass" ? `background-image: ${glassSheenGrad}; box-shadow: inset -1px 0 0 rgba(255, 255, 255, 0.07);` : ""}
  ${glassBlurCss}
}
${sidebarFlattenCss}
:where(hr, [role="separator"], [data-slot="separator"]):not(#rudex-studio-host):not(#rudex-studio-host *):not([data-panel-resize-handle-id]):not([data-resize-handle]):not([data-panel-resize-handle-enabled]):not([aria-orientation="vertical"]):not([class*="cursor-col-resize"]):not([class*="cursor-ew-resize"]) {
  border-color: ${effectiveBorder} !important;
  background-color: ${effectiveBorder} !important;
}
:where([data-panel-resize-handle-id], [data-resize-handle], [data-panel-resize-handle-enabled], [role="separator"][aria-orientation="vertical"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  background-color: transparent !important;
  background-image: none !important;
  border-color: transparent !important;
  box-shadow: none !important;
}
:where([class~="divide-y"] > *, [class~="divide-x"] > *):not(#rudex-studio-host):not(#rudex-studio-host *),
:where(div, section, aside, header, main, form, button, input, textarea):where([class~="border-zinc-800"], [class~="border-zinc-700"], [class~="dark:border-zinc-800"], [class~="border-neutral-800"], [class~="border-neutral-700"], [class~="dark:border-neutral-800"], [class~="border-white/10"], [class~="border-white/15"], [class~="border-black/10"], [class~="border-border"], [class~="border-input"], [class~="border-sidebar-border"], [class~="border-b"], [class~="border-t"], [class~="border-r"], [class~="border-l"]):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl}:not([class~="border-transparent"]):not([class~="border-none"]):not([class~="border-0"]):not([class~="border-blue-500"]):not([class~="border-primary"]):not([class*="border-red-"]):not([class*="border-green-"]):not([class*="border-emerald-"]):not([class*="border-amber-"]) {
  border-color: ${effectiveBorder};
}
${headerBaseSel} {
  background-color: ${headerGlassBg} !important;
  border-bottom-color: ${effectiveBorder} !important;
  z-index: 30 !important;
  isolation: isolate;
  ${msgStyle === "glass" ? "background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.06) 0%, transparent 100%);" : ""}
  ${glassBlurCss}
}
${shellVarsSel} {
  --shell: transparent !important;
  --shell-canvas: transparent !important;
}
[data-testid="window-controls-reserve"],
[data-testid="legacy-window-controls-reserve"],
[data-rudex-win-ctrl-wrap="1"]:not([data-rudex-bg-header="1"]):not([data-main-content-header="true"]):not([data-side-panel-header]),
[data-testid="toggle-aux-sidebar"]:not(:hover),
[data-testid="toggle-maximize-pane"]:not(:hover) {
  background-color: transparent !important;
  background-image: none !important;
}
${winControlsCss(effSidebarFg, sidebarItemHoverBg)}
${hasThemeOverride ? `
:where([data-slot="card"], [class~="bg-card"], [class~="dark:bg-card"], [class~="bg-popover"], [class~="dark:bg-popover"]):not([data-popover-popup]):not(.agy-overlay):not([data-testid="agent-response"]):not([data-markdown-root]):not([data-slot="collapsible"]):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl},
${darkClassSel(darkCardClasses, darkCardExcl)} {
  background-color: ${surfaceBg} !important;
  border-color: ${effectiveBorder} !important;
  color: ${effFg};
}
${darkClassSel(darkDeepClasses, darkDeepExcl)} {
  background-color: ${sidebarGlassBg} !important;
  color: ${effFg};
}
${darkClassSel(darkSecondaryClasses, darkSecExcl)} {
  background-color: ${teHexToRgba(secondaryHex, Math.min(92, Math.max(66, baseGlass)))} !important;
  color: ${effFg};
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  caret-color: ${vars.accentColor} !important;
}
:where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"])${TE_TRANSP_INPUT_EXCL}, textarea${TE_TRANSP_INPUT_EXCL}):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl} {
  color: ${effFg} !important;
}` : ""}
[data-testid="agent-response"] {
  position: relative;
  z-index: 0;
  background-color: ${agentSurfaceBg} !important;
  ${msgSheenCss}
  border: ${hasCardBorder ? `1px solid ${msgBorderCol}` : "none"} !important;
  border-radius: ${cRadii.messages}px !important;
  ${msgAlpha > 0 ? "padding-inline: 14px !important;" : ""}
  ${msgShadowCss}
  ${msgAlpha <= 0 && cfg.highContrastText !== false ? `text-shadow: ${isLight ? "0 1px 2px rgba(255,255,255,0.85)" : "0 1px 3px rgba(0,0,0,0.85)"};` : ""}
}
[data-testid="user-message-bubble"],
[data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  background-color: ${userSurfaceBg} !important;
  ${msgStyle === "glass" ? `background-image: ${glassSheenGrad};` : ""}
  border: ${cfg.borderStrength > 0 ? `1px solid ${msgBorderCol}` : "none"} !important;
  border-radius: ${cRadii.messages}px !important;
  ${msgShadowCss}
}
[data-testid="user-message-bubble"] [data-testid="user-message-content"] {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  margin-bottom: 0 !important;
}
${msgContrastCss}
[data-rudex-theme-composer="1"],
form:has(textarea)${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl},
form:has([contenteditable="true"])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl},
[data-testid="composer"]:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"]))${editorExcl},
.composer-container:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"]))${editorExcl},
div:has(> textarea[placeholder])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not(#rudex-studio-host *):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl},
div:has(> [contenteditable="true"])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])):not([data-rudex-bg-shell="1"]):not(main):not(#rudex-studio-host *):not([role="dialog"] *):not([role="alertdialog"] *)${editorExcl} {
  background-color: ${composerSurfaceBg} !important;
  ${msgStyle === "glass" ? `background-image: ${glassSheenGrad}; box-shadow: ${glassFresnelShadow};` : ""}
  border: ${cfg.borderStrength > 0 ? `1px solid ${composerBorderCol}` : "none"} !important;
  border-radius: ${cRadii.composer}px !important;
  color: ${effFg} !important;
  ${msgStyle !== "solid" ? glassBlurCss : ""}
}
[data-rudex-theme-composer="1"] :where(textarea, [contenteditable="true"], [role="textbox"]):not([data-rudex-comp-input-row="1"]),
[data-rudex-theme-composer="1"] :where(form, [data-testid="composer"], .composer-container):not([data-rudex-comp-input-row="1"]),
[data-rudex-theme-composer="1"] :where(div, section):has(:is(textarea, [contenteditable="true"], [role="textbox"])):not([data-rudex-comp-input-row="1"])${(cfg.uiStyle && cfg.uiStyle.composer) !== "claude-code" ? `,
[data-rudex-theme-composer="1"] > .surface-composer-card` : ""} {
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  border-color: transparent !important;
  outline: none !important;
  box-shadow: none !important;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  color: ${effFg} !important;
  caret-color: ${vars.accentColor} !important;
}
${overlayPopupSel} {
  background-color: ${popoverBg} !important;
  border-color: ${effectiveBorder} !important;
  border-radius: ${overlayRadiusPx}px;
  color: ${effFg} !important;
  ${msgStyle === "glass" ? `background-image: ${glassSheenGrad}; border: 1px solid ${glassSpecBorder}; box-shadow: ${glassFresnelShadow}, ${overlayAmbientShadow}; ${overlayGlassFilter}` : `box-shadow: ${overlayAmbientShadow}; ${effectiveBlurPx > 0 ? `backdrop-filter: blur(${Math.max(14, effectiveBlurPx)}px) saturate(1.4); -webkit-backdrop-filter: blur(${Math.max(14, effectiveBlurPx)}px) saturate(1.4);` : ""}`}
}
`);
  } else if (hasSurfaceOverride) {
    const surfaceBg = hasThemeOverride
      ? teHexToRgba(vars.cardBg, Math.max(85, cfg.messageCardOpacity))
      : (isLight ? "rgba(255, 255, 255, 0.94)" : "rgba(22, 22, 28, 0.92)");
    const agentBg = cfg.messageStyle === "solid"
      ? surfaceBg
      : (cfg.messageStyle === "minimal" ? "transparent" : "");
    const agentBorder = cfg.messageStyle === "minimal" || cfg.borderStrength === 0 || (cfg.messageStyle === "glass" && cfg.borderStrength === 50)
      ? "none"
      : `1px solid ${effectiveBorder}`;
    const needsAgentPad = agentBorder !== "none" || (Boolean(agentBg) && agentBg !== "transparent");
    chunks.push(`
[data-testid="agent-response"] {
  border-radius: ${cRadii.messages}px !important;
  ${agentBorder !== "none" ? `border: ${agentBorder} !important;` : "border: none !important;"}
  ${needsAgentPad ? "padding: 14px 18px !important;" : ""}
  ${agentBg ? `background-color: ${agentBg} !important;` : ""}
}
[data-testid="user-message-bubble"],
[data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  border-radius: ${cRadii.messages}px !important;
  border: ${cfg.borderStrength > 0 ? `1px solid ${effectiveBorder}` : "none"} !important;
}
[data-rudex-theme-composer="1"],
form:has(textarea[placeholder])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
form:has([contenteditable="true"])${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
[data-testid="composer"]:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
.composer-container:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])) {
  border-radius: ${cRadii.composer}px !important;
  border: ${cfg.borderStrength > 0 ? `1px solid ${effectiveBorder}` : "none"} !important;
}
[data-testid="user-message-bubble"] [data-testid="user-message-content"] {
  background: transparent !important;
  background-color: transparent !important;
  border: none !important;
  box-shadow: none !important;
  margin-bottom: 0 !important;
}
`);
  }

  if (hasCornersOverride) {
    chunks.push(teBuildCornerRadiusCss(cfg, cRadii));
  }

  // Crisp structural block borders (zero layout shift)
  if ((hasThemeOverride || hasBorderColorOverride || hasBorderPreset || cfg.borderStrength !== 50) && cfg.borderStrength > 0) {
    const keepGlassChrome = Boolean((isGlassTheme || hasWallpaper) && cfg.messageStyle === "glass" && !hasBorderColorOverride && cfg.borderStrength === 50 && !hasBorderPreset);
    const blockBorderCol = keepGlassChrome ? glassSpecBorder : crispBorderCol;
    const contrastAgentCss = cfg.borderPreset === "contrast" && !hasWallpaper && cfg.messageStyle !== "minimal"
      ? `
[data-testid="agent-response"] {
  border: 1px solid ${crispBorderCol} !important;
  border-radius: ${cRadii.messages}px !important;
  padding: 12px 16px !important;
}`
      : "";
    const composerIdleShadow = isLight
      ? "0 2px 10px -3px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.80)"
      : "0 4px 16px -6px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.055)";
    const composerFocusShadow = isLight
      ? `0 0 0 3px color-mix(in srgb, ${vars.accentColor} 14%, transparent), 0 6px 20px -6px rgba(15, 23, 42, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.86)`
      : `0 0 0 3px color-mix(in srgb, ${vars.accentColor} 16%, transparent), 0 10px 28px -8px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.08)`;
    const isCcComposerStyle = (cfg.uiStyle && cfg.uiStyle.composer) === "claude-code";
    chunks.push(`
[data-testid="user-message-bubble"],
[data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  border: 1px solid ${blockBorderCol} !important;
  box-shadow: ${keepGlassChrome ? glassFresnelShadow : (isLight ? "0 1px 4px rgba(15, 23, 42, 0.055), inset 0 1px 0 rgba(255, 255, 255, 0.72)" : "0 2px 10px -2px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.045)")};
}
[data-testid="user-message-bubble"] [data-testid="user-message-content"] {
  border: none !important;
  box-shadow: none !important;
}
[data-rudex-theme-composer="1"] {
  border: 1px solid ${blockBorderCol} !important;
  outline: none !important;
  ${keepGlassChrome || isGlassTheme || isCcComposerStyle ? "" : `box-shadow: ${composerIdleShadow};`}
  transition: border-color 150ms ease, box-shadow 180ms ease;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
  --tw-ring-offset-color: transparent !important;
}${!isCcComposerStyle ? `
[data-rudex-theme-composer="1"]:focus-within {
  border-color: color-mix(in srgb, ${vars.accentColor} ${isLight ? "46%" : "44%"}, ${blockBorderCol}) !important;
  box-shadow: ${keepGlassChrome || isGlassTheme ? `${glassFresnelShadow}, 0 0 0 2.5px color-mix(in srgb, ${vars.accentColor} 22%, transparent)` : composerFocusShadow};
}
[data-rudex-theme-composer="1"].surface-composer {
  padding: 0 !important;
}
[data-rudex-theme-composer="1"] > .surface-composer-card {
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
}` : ""}
:where(div, form, section):has(> [data-rudex-theme-composer="1"]) {
  outline: none !important;
  box-shadow: none !important;
  border-color: transparent !important;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
  --tw-ring-offset-color: transparent !important;
}
[data-rudex-theme-composer="1"] *:not(button):not([role="button"]):not(a):not(select):not([role="switch"]):not([role="checkbox"]):not(svg):not(img):not([class*="badge"]):not([class*="chip"]):not([class*="pill"]) {
  outline: none !important;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
}
:where(button, [role="button"], a[href], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], select, summary, textarea:not([data-rudex-theme-composer="1"] *):not(.surface-composer *):not([data-testid="agent-input-box"] *), input:not([type="hidden"]):not([data-rudex-theme-composer="1"] *):not(.surface-composer *):not([data-testid="agent-input-box"] *)):focus-visible:not(#rudex-studio-host):not(#rudex-studio-host *):not(.no-focus-ring) {
  outline: 2px solid ${vars.accentColor} !important;
  outline-offset: 1.5px !important;
}
:where(.surface-composer [contenteditable], .surface-composer [role="textbox"], .surface-composer [role="combobox"], .surface-composer textarea, .surface-composer input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]), .surface-composer .ProseMirror, [data-testid="agent-input-box"] [contenteditable], [data-testid="agent-input-box"] [role="textbox"], [data-testid="agent-input-box"] [role="combobox"], [data-testid="agent-input-box"] textarea, [data-testid="agent-input-box"] input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]), [data-testid="agent-input-box"] .ProseMirror, [data-rudex-theme-composer="1"] [contenteditable], [data-rudex-theme-composer="1"] [role="textbox"], [data-rudex-theme-composer="1"] [role="combobox"], [data-rudex-theme-composer="1"] textarea, [data-rudex-theme-composer="1"] input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]), [data-rudex-theme-composer="1"] .ProseMirror):where(:focus, :focus-visible):not(#rudex-studio-host):not(#rudex-studio-host *) {
  outline: none !important;
  outline-offset: 0 !important;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
}
main:focus,
main:focus-visible,
[data-rudex-bg-shell="1"]:focus,
[data-rudex-bg-shell="1"]:focus-visible,
[data-testid="chat-container"]:focus,
[data-testid="chat-container"]:focus-visible,
[data-testid="conversation-view"]:focus,
[data-testid="conversation-view"]:focus-visible,
main div[tabindex="-1"]:focus:not(:focus-visible) {
  outline: none !important;
  box-shadow: none !important;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
}
[data-rudex-bg-sidebar="1"] [data-rudex-bg-sidebar="1"],
[data-rudex-bg-sidebar="1"] aside {
  border-right: none !important;
}
main :where([data-testid*="thought"], [data-testid*="thinking"], [data-testid*="step-group"], [data-testid*="tool-call"], [data-rudex-zone="steps"], [data-rudex-zone="thinking"]):not([data-testid*="step-group"] *):not(#rudex-studio-host *) {
  box-shadow: inset 0px 0px 0px 1px ${stepBorderCol};
  background-color: ${stepSurfaceBg};
  border-radius: ${cRadii.cards === 0 ? 0 : Math.max(4, Math.min(10, cRadii.cards))}px;
}
:where([data-testid="agent-response"], [data-markdown-root], main) pre:not(#rudex-studio-host *) {
  border: 1px solid ${crispBorderCol} !important;
}${contrastAgentCss}
`);
  }

  const uiStack = teResolveFontStack("ui", ty.uiFont, ty.uiFontCustom);
  const monoStack = teResolveFontStack("mono", ty.monoFont, ty.monoFontCustom);
  const inputStack = teResolveFontStack("ui", ty.inputFont, ty.inputFontCustom);
  const userMsgStack = teResolveFontStack("ui", ty.userMsgFont, ty.userMsgFontCustom);
  const agentStack = teResolveFontStack("ui", ty.agentFont, ty.agentFontCustom);
  const thinkingStack = teResolveFontStack("ui", ty.thinkingFont, ty.thinkingFontCustom);

  if (uiStack) {
    const isSerifUi = uiFontObj.id === "claude-serif" || uiFontObj.id === "claude-lora" || uiFontObj.id === "georgia";
    chunks.push(`
:root, html, body {
  --font-sans: ${uiStack} !important;
  --font-body: ${uiStack} !important;
  --default-font-family: ${uiStack} !important;
  --font-ui: ${uiStack} !important;
}
body, input:not([class*="font-mono"])${editorExcl}, textarea:not([class*="font-mono"])${editorExcl}, button${editorExcl}, button${editorExcl} :where(*:not(code):not(pre):not([class*="font-mono"]):not([class*="codicon"])), [role="button"]${editorExcl}, [role="button"]${editorExcl} :where(*:not(code):not(pre):not([class*="font-mono"]):not([class*="codicon"])), select${editorExcl}, label${editorExcl}, [role="tooltip"], [role="tooltip"] :where(*:not(code):not(pre):not([class*="font-mono"]):not([class*="codicon"])), [role="menu"]${editorExcl}, [role="menu"]${editorExcl} :where(*:not(code):not(pre):not([class*="font-mono"]):not([class*="codicon"])), [role="listbox"]${editorExcl}, [role="listbox"]${editorExcl} :where(*:not(code):not(pre):not([class*="font-mono"]):not([class*="codicon"])), [data-rudex-theme-composer="1"], [data-rudex-theme-composer="1"] :where(button, span, div, p, label):not([contenteditable="true"]):not([contenteditable="true"] *):not(code):not(pre):not([class*="font-mono"]):not([class*="codicon"]), [data-rudex-theme-composer="1"] *:not(code):not(pre):not(svg):not(svg *):not(textarea):not([contenteditable="true"]):not([contenteditable="true"] *):not([class*="font-mono"]):not([class*="codicon"]), :where([class~="font-sans"]):not(#rudex-studio-host):not(#rudex-studio-host *)${editorExcl}, [data-markdown-root], [data-testid="agent-response"], [data-testid="user-message-content"] {
  font-family: ${uiStack} !important;
  ${isSerifUi ? 'text-rendering: optimizeLegibility; font-feature-settings: "kern" 1, "liga" 1;' : ""}
}
`);
  }

  if (ty.uiFontSize > 0) {
    const uiScope = ':where(aside, nav[aria-label], [data-testid="sidebar"], [data-rudex-bg-sidebar="1"], header:not(#rudex-studio-host *), [data-rudex-bg-header="1"], [role="menu"], [role="listbox"], [role="tooltip"], [data-rudex-theme-composer="1"] button):not(#rudex-studio-host):not(#rudex-studio-host *)';
    chunks.push(`
${uiScope},
${uiScope} :where(a, button, span, div, p, label, li, [role="menuitem"], [role="option"], [role="listitem"], [role="treeitem"]):not(code):not(pre):not(code *):not(pre *):not([class*="codicon"]):not(svg)${editorExcl} {
  font-size: ${ty.uiFontSize}px !important;
}
`);
  }

  if (inputStack || ty.inputFontSize > 0) {
    chunks.push(`
[data-rudex-theme-composer="1"] :is(textarea, [contenteditable="true"], [contenteditable="true"] *:not(code):not(pre):not(code *):not(pre *)),
[data-rudex-theme-composer="1"] [data-rudex-comp-placeholder],
[data-rudex-theme-composer="1"] [data-rudex-comp-placeholder-inner="1"],
form:not(#rudex-studio-host *) :is(textarea:not([class*="font-mono"]), [contenteditable="true"]),
[data-testid="composer"] :is(textarea, [contenteditable="true"], [contenteditable="true"] *:not(code):not(pre):not(code *):not(pre *)) {
  ${inputStack ? `font-family: ${inputStack} !important;` : ""}
  ${ty.inputFontSize > 0 ? `font-size: ${ty.inputFontSize}px !important;` : ""}
}
`);
  }

  const effUserMsgStack = userMsgStack || inputStack;
  if (effUserMsgStack || ty.inputFontSize > 0) {
    chunks.push(`
[data-testid="user-message-bubble"],
[data-testid="user-message-content"],
[data-testid="user-message-content"] :where(p, span, div, li):where(:not(code):not(pre):not(code *):not(pre *)) {
  ${effUserMsgStack ? `font-family: ${effUserMsgStack} !important;` : ""}
  ${ty.inputFontSize > 0 ? `font-size: ${ty.inputFontSize}px !important;` : ""}
}
`);
  }

  if (agentStack) {
    chunks.push(`
[data-testid="agent-response"],
[data-testid="agent-response"] :where([data-markdown-root], p, li, span, div, h1, h2, h3, h4, h5, h6, td, th, blockquote):where(:not(code):not(pre):not(code *):not(pre *):not([data-testid*="thought"] *):not([data-testid*="thinking"] *):not([data-rudex-zone="thinking"] *)) {
  font-family: ${agentStack} !important;
}
`);
  }
  if (ty.agentFontSize > 0) {
    chunks.push(`
[data-testid="agent-response"],
[data-testid="agent-response"] :where([data-markdown-root], p, li, td, th, blockquote):where(:not(code):not(pre):not(code *):not(pre *):not([data-testid*="thought"] *):not([data-testid*="thinking"] *):not([data-rudex-zone="thinking"] *)) {
  font-size: ${ty.agentFontSize}px !important;
}
`);
  }

  if (thinkingStack) {
    const thinkExcl = ':not(code):not(pre):not(code *):not(pre *):not([class*="codicon"])';
    chunks.push(`
[data-testid*="thought"], [data-testid*="thought"] :where(p, span, div, li, em, strong)${thinkExcl},
[data-testid*="thinking"], [data-testid*="thinking"] :where(p, span, div, li, em, strong)${thinkExcl},
[data-rudex-zone="thinking"], [data-rudex-zone="thinking"] :where(p, span, div, li, em, strong)${thinkExcl} {
  font-family: ${thinkingStack} !important;
}
`);
  }

  if (monoStack || ty.codeFontSize > 0) {
    chunks.push(`
${monoStack ? `:root, html, body {\n  --font-mono: ${monoStack} !important;\n}\n` : ""}code${editorExcl}, code *${editorExcl}, pre${editorExcl}, pre *${editorExcl}, kbd${editorExcl}, samp${editorExcl}, [class*="font-mono"]${editorExcl}, [class*="font-mono"] *${editorExcl} {
  ${monoStack ? `font-family: ${monoStack} !important;\n  font-variant-ligatures: contextual;` : ""}
  ${ty.codeFontSize > 0 ? `font-size: ${ty.codeFontSize}px !important;` : ""}
}
`);
  }

  if (ty.fontSize !== 14) {
    const fsTargets = [];
    if (ty.agentFontSize <= 0) {
      fsTargets.push(
        '[data-markdown-root]',
        '[data-testid="agent-response"]',
        '[data-testid="agent-response"] :where([data-markdown-root], p, li, td, th, blockquote):where(:not(code):not(pre):not(code *):not(pre *):not([data-testid*="thought"] *):not([data-testid*="thinking"] *):not([data-rudex-zone="thinking"] *))'
      );
    }
    if (ty.inputFontSize <= 0) {
      fsTargets.push(
        '[data-testid="user-message-content"]',
        '[data-testid="user-message-content"] :where(p, span, div, li):where(:not(code):not(pre):not(code *):not(pre *))'
      );
    }
    if (fsTargets.length > 0) {
      chunks.push(`
${fsTargets.join(", ")} {
  font-size: ${ty.fontSize}px !important;
}
`);
    }
  }
  if (ty.lineHeight !== 1.55) {
    chunks.push(`
[data-markdown-root], [data-testid="agent-response"], [data-testid="user-message-content"] {
  line-height: ${ty.lineHeight} !important;
}
`);
  }

  if (ty.chatMaxWidth >= 680) {
    chunks.push(`
[data-testid="agent-response"], [data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  max-width: min(100%, ${ty.chatMaxWidth}px) !important;
  margin-inline: auto !important;
}
`);
  }

  if (ty.density === "compact") {
    chunks.push(`
[data-testid="agent-response"], [data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  padding-top: 6px !important;
  padding-bottom: 6px !important;
  margin-bottom: 4px !important;
}
[data-testid="user-message-bubble"] {
  margin-bottom: 4px !important;
}
`);
  } else if (ty.density === "spacious") {
    chunks.push(`
[data-testid="agent-response"], [data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  padding-top: 18px !important;
  padding-bottom: 18px !important;
  margin-bottom: 14px !important;
}
[data-testid="user-message-bubble"] {
  margin-bottom: 14px !important;
}
`);
  } else if (hasWallpaper) {
    if (msgAlpha > 0) {
      chunks.push(`
[data-testid="agent-response"], [data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  padding-top: 9px !important;
  padding-bottom: 9px !important;
  margin-bottom: 6px !important;
}
[data-testid="user-message-bubble"] {
  margin-bottom: 6px !important;
}
`);
    } else {
      chunks.push(`
[data-testid="user-message-content"]:not([data-testid="user-message-bubble"] *) {
  padding-top: 9px !important;
  padding-bottom: 9px !important;
  margin-bottom: 6px !important;
}
[data-testid="user-message-bubble"],
[data-testid="agent-response"] {
  margin-bottom: 6px !important;
}
`);
    }
  }

  if (cfg.uiPolish) {
    const thumbRad = hasCornersOverride && cRadii.base === 0 ? "0px" : "999px";
    chunks.push(`
::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-corner {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: ${isLight ? "rgba(20, 20, 24, 0.22)" : "rgba(255, 255, 255, 0.16)"};
  border-radius: ${thumbRad};
}
::-webkit-scrollbar-thumb:hover {
  background: ${isLight ? "rgba(20, 20, 24, 0.36)" : "rgba(255, 255, 255, 0.28)"};
}
[data-rudex-theme-composer="1"]::-webkit-scrollbar,
[data-rudex-theme-composer="1"] ::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
[data-rudex-theme-composer="1"]::-webkit-scrollbar-track,
[data-rudex-theme-composer="1"] ::-webkit-scrollbar-track {
  background: transparent;
  margin-block: 4px;
}
[data-rudex-theme-composer="1"]:focus-within,
.surface-composer:focus-within,
form:has(textarea[placeholder]:focus-within)${TE_REAL_COMP_HAS}:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
[data-testid="composer"]:focus-within:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])),
.composer-container:focus-within:not([data-rudex-theme-composer="1"] *):not(:has([data-rudex-theme-composer="1"])) {
  outline: none !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
}
:where(button, [role="button"], a[href], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], select, summary, textarea:not([data-rudex-theme-composer="1"] *):not(.surface-composer *):not([data-testid="agent-input-box"] *), input:not([type="hidden"]):not([data-rudex-theme-composer="1"] *):not(.surface-composer *):not([data-testid="agent-input-box"] *)):focus-visible:not(#rudex-studio-host):not(#rudex-studio-host *):not(.no-focus-ring) {
  outline: 2px solid ${vars.accentColor} !important;
  outline-offset: 1.5px !important;
}
:where(.surface-composer [contenteditable], .surface-composer [role="textbox"], .surface-composer [role="combobox"], .surface-composer textarea, .surface-composer input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]), .surface-composer .ProseMirror, [data-testid="agent-input-box"] [contenteditable], [data-testid="agent-input-box"] [role="textbox"], [data-testid="agent-input-box"] [role="combobox"], [data-testid="agent-input-box"] textarea, [data-testid="agent-input-box"] input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]), [data-testid="agent-input-box"] .ProseMirror, [data-rudex-theme-composer="1"] [contenteditable], [data-rudex-theme-composer="1"] [role="textbox"], [data-rudex-theme-composer="1"] [role="combobox"], [data-rudex-theme-composer="1"] textarea, [data-rudex-theme-composer="1"] input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]), [data-rudex-theme-composer="1"] .ProseMirror):where(:focus, :focus-visible):not(#rudex-studio-host):not(#rudex-studio-host *) {
  outline: none !important;
  outline-offset: 0 !important;
  --tw-ring-color: transparent !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
}${hasThemeOverride || hasWallpaper || hasSidebarOverride ? `
:where(aside, [data-testid="sidebar"], [data-testid="conversation-list-sidebar"], [data-rudex-bg-sidebar="1"]) :where(a, button, [role="listitem"], [role="treeitem"]):not(#rudex-studio-host *),
:where(header, [data-main-content-header="true"], ${sideHdrSel}, [data-tiling-pane="top"] [data-testid="pane-title-bar"], [data-rudex-bg-header="1"]) :where(button, [role="button"]):not(#rudex-studio-host *) {
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}` : ""}
`);
  }

  if (hasUiStyle) {
    const uiStyleCss = teBuildUiStyleCss(cfg, vars, isLight, hasThemeOverride, hasWallpaper, effectiveBlurPx);
    if (uiStyleCss) chunks.push(uiStyleCss);
  }

  if (hasThemeOverride || hasWallpaper) {
    // High-specificity (3,1,1) end-of-stylesheet overrides placed AFTER all border/bg/uiStyle rules:
    // 1) Strips dark rectangle boxes behind header breadcrumb titles & action buttons (beats (2,X,0) bg-black/bg-card rules!)
    // 2) Strips ALL timeline dot capsule borders, rings, shadows & background fills — leaves ONLY the crisp accent dot!
    const hdrInnerCleanSuffix = ':where(div, nav, section, h1, h2, h3, p, span):not([role="dialog"]):not([role="dialog"] *):not([role="menu"]):not([role="menu"] *):not([role="listbox"]):not([role="listbox"] *):not([role="tooltip"]):not([role="switch"]):not([role="checkbox"]):not([role="progressbar"]):not([role="tab"]):not([role="tab"] *):not([aria-selected="true"]):not([data-state="active"]):not([aria-pressed="true"]):not([data-slot="badge"]):not([class*="badge"]):not([class*="pill"]):not([class*="rounded-full"]):not([contenteditable="true"]):not(input):not(textarea):not(select):not([data-rudex-ignore="1"]):not(:hover)';
    const hdrBtnCleanSuffix = ':where(button, a, [role="button"]):not([class*="bg-primary"]):not([class*="bg-blue-500"]):not([class*="bg-red-"]):not([class*="bg-emerald-"]):not([role="switch"]):not([role="tab"]):not([aria-selected="true"]):not([data-state="active"]):not([aria-pressed="true"]):not([data-state="open"]):not([data-rudex-ignore="1"]):not(:hover)';
    const hdrCleanBase = `html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) :where([data-main-content-header="true"], ${sideHdrSel}, [data-tiling-pane="top"] [data-testid="pane-title-bar"])`;
    const bgHdrCleanBase = `html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) :where([data-rudex-bg-header="1"], header:not(#rudex-studio-host *))`;
    chunks.push(`
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-header-surface="clean"],
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-header-surface="clean"]::before,
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-header-surface="clean"]::after,
${bgHdrCleanBase} ${hdrInnerCleanSuffix},
${bgHdrCleanBase} ${hdrInnerCleanSuffix}::before,
${bgHdrCleanBase} ${hdrInnerCleanSuffix}::after,
${bgHdrCleanBase} ${hdrBtnCleanSuffix},
${hdrCleanBase} ${hdrInnerCleanSuffix},
${hdrCleanBase} ${hdrInnerCleanSuffix}::before,
${hdrCleanBase} ${hdrInnerCleanSuffix}::after,
${hdrCleanBase} ${hdrBtnCleanSuffix} {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  border-color: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-header-btn-fix="1"] {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  color: ${effFg} !important;
  border-color: transparent !important;
  box-shadow: none !important;
  border-radius: ${sideRowRad}px !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-header-btn-fix="1"]:hover {
  background-color: ${sidebarItemHoverBg} !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-header-btn-fix="1"] :where(svg, span) {
  color: ${effFg} !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"],
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"]::before,
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"]::after {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: 0 none transparent !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] *,
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] *::before,
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] *::after {
  border: 0 none transparent !important;
  border-width: 0 !important;
  border-color: transparent !important;
  outline: none !important;
  box-shadow: none !important;
  --tw-ring-shadow: 0 0 #0000 !important;
  --tw-ring-offset-shadow: 0 0 #0000 !important;
  --tw-shadow: 0 0 #0000 !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] :where(button, [role="button"], a[href], [tabindex]):focus-visible {
  outline: 2px solid ${vars.accentColor} !important;
  outline-offset: 2px !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] :where(button, [role="button"], a, li, div:not(:empty), span:not(:empty)),
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] :where(button, [role="button"], a, li, div:not(:empty), span:not(:empty))::before,
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] :where(button, [role="button"], a, li, div:not(:empty), span:not(:empty))::after {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] :where([data-rudex-timeline-pill="1"], :where(div, span):empty:where([class*="border"], [class*="ring"], [class*="bg-primary/"], [class*="bg-blue-500/"], [class*="bg-sky-500/"], [class*="bg-indigo-500/"], [class*="bg-accent"], [class*="bg-white/"])) {
  background: transparent !important;
  background-color: transparent !important;
  border: 0 none transparent !important;
  box-shadow: none !important;
  opacity: 0 !important;
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] :where(button, [role="button"], a, div, span):where([aria-current], [aria-selected="true"], [data-active="true"], [data-selected="true"], [data-state="active"], [class*="border-primary"], [class*="border-blue"], [class*="bg-primary/"], [class*="bg-blue-500/"], [class*="ring-"]) :where(span, div):empty:not([data-rudex-timeline-pill="1"]) {
  background-color: ${vars.accentColor} !important;
  border: 0 none transparent !important;
  box-shadow: none !important;
  opacity: 1 !important;
  transform: scale(1.18);
}
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-rudex-timeline-rail="1"] :where(button, [role="button"], a):hover :where(span, div):empty:not([data-rudex-timeline-pill="1"]) {
  opacity: 1 !important;
  transform: scale(1.15);
}
`);
  }

  if (hasThemeOverride || hasWallpaper || hasSurfaceOverride || hasUiStyle || hasCornersOverride || hasBorderPreset || cfg.borderStrength !== 50) {
    // Never draw an empty horizontal glass/bordered pill before the agent streams its first text or step
    chunks.push(`
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-testid="agent-response"]:empty,
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-testid="agent-response"]:has(> :only-child:empty),
html:not(#rudex-studio-host):not(#rudex-bg):not(#rudex-studio-theme) [data-testid="agent-response"][data-rudex-empty-response="1"] {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  border-left: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  padding: 0 !important;
  margin-top: 0 !important;
  margin-bottom: 0 !important;
  min-height: 0 !important;
}
`);
  }

  const contextWindowCss = teBuildContextWindowCss(
    cfg,
    vars,
    isLight,
    hasThemeOverride,
    hasWallpaper,
    isGlassTheme,
    effectiveBorder,
    cRadii,
    hasCornersOverride,
    hasAccentOverride
  );
  if (contextWindowCss) {
    chunks.push(contextWindowCss);
  }

  const overridesCss = teBuildElementOverridesCss(cfg.elementOverrides, cfg.overridesPaused, cfg);
  if (overridesCss) {
    chunks.push(overridesCss);
  }

  // Antigravity Holiday Snow & Frost harmony + 2-way toggle + responsive narrow-window Send button guard
  const snowDismissBg = hasThemeOverride
    ? teHexToRgba(vars.cardBg, isLight ? 94 : 88)
    : (isLight ? "rgba(255, 255, 255, 0.92)" : "rgba(24, 24, 29, 0.90)");
  const snowLightOnDarkHost = Boolean(isLight && !opts.hostIsLight);
  const activeCompPreset = (cfg.uiStyle && cfg.uiStyle.composer) || "antigravity";
  const isUnifiedOuterComposer = activeCompPreset !== "claude-code" && Boolean(
    hasThemeOverride || hasWallpaper || hasSurfaceOverride || activeCompPreset !== "antigravity"
    || hasBorderColorOverride || hasBorderPreset || cfg.borderStrength !== 50 || hasCornersOverride
  );
  const unifiedOuterComposerCss = isUnifiedOuterComposer
    ? `
[data-rudex-theme-composer="1"].surface-composer {
  position: relative !important;
  isolation: isolate !important;
  padding: 0 !important;
}
[data-rudex-theme-composer="1"] > .surface-composer-card {
  position: static !important;
  isolation: auto !important;
  border-radius: inherit !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
}
[data-rudex-theme-composer="1"].surface-composer > [data-testid="input-box-bottom-toolbar"]:not(:empty) {
  position: relative;
  z-index: 1;
  border-bottom: 1px solid ${isLight ? "rgba(15, 23, 42, 0.06)" : "rgba(255, 255, 255, 0.06)"};
}`
    : (activeCompPreset !== "claude-code" ? `
.surface-composer-card {
  isolation: isolate;
}` : "");
  const snowStyleAdjustCss = activeCompPreset === "claude-code"
    ? `
[data-rudex-theme-composer="1"] > .surface-composer-card {
  isolation: auto !important;
}
[data-rudex-theme-composer="1"] > [data-testid="holiday-snow-overlay"] {
  z-index: 4 !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"] {
  isolation: isolate;
}`
    : "";
  const snowLightFilterCss = snowLightOnDarkHost
    ? `
[data-testid="holiday-snow-overlay"] canvas,
[data-testid="holiday-frost-overlay"] canvas {
  filter: hue-rotate(195deg) saturate(2.15) brightness(0.68) drop-shadow(0 1px 1px rgba(62, 118, 182, 0.28)) !important;
}`
    : "";

  const snowDismissCss = (hasThemeOverride || hasWallpaper || activeCompPreset !== "antigravity")
    ? `
[data-testid="holiday-frost-dismiss-button"] {
  background-color: ${snowDismissBg} !important;
  border-color: ${effectiveBorder} !important;
  color: ${effFg} !important;
  backdrop-filter: blur(10px) saturate(140%) !important;
  -webkit-backdrop-filter: blur(10px) saturate(140%) !important;
  z-index: 6 !important;
}`
    : `
[data-testid="holiday-frost-dismiss-button"] {
  z-index: 6 !important;
}`;

  chunks.push(`
html[data-rudex-snow="off"] [data-testid="holiday-snow-overlay"],
html[data-rudex-snow="off"] [data-testid="holiday-frost-overlay"],
html[data-rudex-snow="off"] [data-testid="holiday-snow-ridge-hit"],
html[data-rudex-snow="off"] [data-testid="holiday-frost-dismiss-button"],
html[data-rudex-composer-effect="autumn"] [data-testid="holiday-snow-overlay"],
html[data-rudex-composer-effect="autumn"] [data-testid="holiday-frost-overlay"],
html[data-rudex-composer-effect="autumn"] [data-testid="holiday-snow-ridge-hit"],
html[data-rudex-composer-effect="autumn"] [data-testid="holiday-frost-dismiss-button"],
html[data-rudex-snow-engine="rudex"] [data-testid="holiday-snow-overlay"],
html[data-rudex-snow-engine="rudex"] [data-testid="holiday-frost-overlay"],
html[data-rudex-snow-engine="rudex"] [data-testid="holiday-snow-ridge-hit"],
html[data-rudex-snow-engine="rudex"] [data-testid="holiday-frost-dismiss-button"] {
  display: none !important;
  pointer-events: none !important;
}
html[data-rudex-hide-snow-btn="1"] [data-testid="holiday-frost-dismiss-button"],
html[data-rudex-hide-snow-btn="1"] [data-testid="holiday-snow-ridge-hit"] {
  display: none !important;
  pointer-events: none !important;
}
[data-rudex-autumn-overlay] {
  pointer-events: none !important;
}
[data-testid="input-box-bottom-toolbar"]:empty,
[data-rudex-comp-top-row="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]):empty,
[data-rudex-comp-top-row="1"]:not([data-testid="holiday-snow-overlay"]):not([data-testid="holiday-frost-overlay"]):not([data-rudex-autumn-overlay]):not(:has(button, a, img, svg, input, [role="button"])) {
  display: none !important;
  padding: 0 !important;
  margin: 0 !important;
  border: none !important;
}
.surface-composer,
#antigravity\\.agentSidePanelInputBox,
[data-rudex-theme-composer="1"] {
  overflow: visible !important;
}${unifiedOuterComposerCss}
[data-testid="holiday-snow-overlay"] {
  pointer-events: none !important;
  top: var(--rudex-snow-y, 4px) !important;
  left: var(--rudex-snow-left, 0px) !important;
  width: var(--rudex-snow-w, 100%) !important;
}
[data-testid="holiday-frost-overlay"] {
  pointer-events: none !important;
  border-radius: inherit !important;
  overflow: hidden !important;
}${snowDismissCss}${snowStyleAdjustCss}${snowLightFilterCss}
/* Split-pane & composer toolbar anti-clip guard */
:where([data-tiling-pane], [data-main-content-body="true"], [data-main-content-body], [data-testid="conversation-view"], [data-testid="chat-container"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  min-width: 0 !important;
  max-width: 100% !important;
}
:where([data-testid="agent-response"], [data-markdown-root], [data-testid="user-message-bubble"], [data-testid="changed-files-card"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  min-width: 0 !important;
  max-width: 100% !important;
  box-sizing: border-box !important;
}
:where([data-testid="agent-response"], [data-markdown-root]) code:not(pre code):not(#rudex-studio-host *) {
  overflow-wrap: anywhere;
  word-break: break-word;
}
:where([data-testid="agent-response"], [data-markdown-root]) pre:not(#rudex-studio-host *) {
  max-width: 100%;
  overflow-x: auto;
  box-sizing: border-box;
}
:where(.surface-composer, #antigravity\\.agentSidePanelInputBox, [data-rudex-theme-composer="1"], [data-rudex-comp-wrap="1"], [data-rudex-comp-dock="1"], [data-rudex-comp-stack="1"], [data-rudex-comp-editor-wrap="1"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  min-width: 0 !important;
  max-width: 100% !important;
  box-sizing: border-box !important;
}
[data-rudex-theme-composer="1"] [data-rudex-comp-input-row="1"]:not(#rudex-studio-host *),
[data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]:not(#rudex-studio-host *) {
  width: 100% !important;
  min-width: 0 !important;
  max-width: 100% !important;
  margin-left: 0 !important;
  margin-right: 0 !important;
  box-sizing: border-box !important;
}
.agy-composer-footer {
  display: flex !important;
  align-items: center !important;
  min-width: 0 !important;
  max-width: 100% !important;
  box-sizing: border-box !important;
}
.agy-composer-footer:not([data-rudex-comp-toolbar="1"]) {
  justify-content: space-between !important;
}
${activeCompPreset !== "claude-code" ? `.agy-composer-footer > div:first-child:not([data-rudex-comp-plus="1"]) {
  min-width: 0 !important;
  flex: 1 1 auto !important;
  overflow-x: clip !important;
  overflow-y: visible !important;
}
.agy-composer-footer > div:last-child {
  min-width: 0 !important;
  flex-shrink: 1 !important;
  display: flex !important;
  align-items: center !important;
}` : `.agy-composer-footer > div:first-child:not([data-rudex-comp-group="1"]):not([data-rudex-comp-plus="1"]) {
  min-width: 0 !important;
  flex: 1 1 auto !important;
  overflow-x: clip !important;
  overflow-y: visible !important;
}
.agy-composer-footer > div:last-child:not([data-rudex-comp-group="1"]) {
  flex-shrink: 0 !important;
  display: flex !important;
  align-items: center !important;
}`}
:where(.agy-composer-footer, [data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"]) :where([data-testid="model-selector-trigger"], [data-rudex-comp-model="1"], [data-rudex-comp-mode="1"]) {
  min-width: 0 !important;
  flex-shrink: 1 !important;
  max-width: 100% !important;
  line-height: 1.4 !important;
  text-box-trim: none !important;
  white-space: nowrap !important;
  overflow-x: clip !important;
  overflow-y: visible !important;
  text-overflow: ellipsis !important;
}
:where([data-testid="model-selector-trigger"], [data-rudex-theme-composer="1"] [data-rudex-comp-toolbar="1"] [data-rudex-comp-model="1"]) :where(span, div) {
  min-width: 0 !important;
  height: auto !important;
  line-height: 1.4 !important;
  text-box-trim: none !important;
  white-space: nowrap !important;
  overflow-x: clip !important;
  overflow-y: visible !important;
  text-overflow: ellipsis !important;
}
.agy-composer-footer :where([data-testid="permissions-selector-trigger"], [data-testid="autonomous-mode-inline"], button[data-testid="context-usage-indicator"]):not([data-rudex-hard-hidden="1"]) {
  flex-shrink: 0 !important;
}
:where(.agy-send-button, [data-testid="send-button"], [data-testid="send-button-loading"], [data-testid="send-button-pending"], [data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"], [data-rudex-theme-composer="1"] [data-rudex-comp-send="1"]):not([data-rudex-hard-hidden="1"]):not([hidden]) {
  flex-shrink: 0 !important;
  min-width: 28px !important;
  min-height: 28px !important;
}
:where(.agy-send-button, [data-testid="send-button"], [data-testid="send-button-loading"], [data-testid="send-button-pending"], [data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"], [data-rudex-theme-composer="1"] [data-rudex-comp-send="1"]):not([data-rudex-hard-hidden="1"]):not(:disabled):not([aria-disabled="true"]):not([hidden]) {
  pointer-events: auto !important;
  visibility: visible !important;
}
:where([role="menu"], [role="listbox"], [data-menu-popup], [data-radix-menu-content], [data-slot="dropdown-menu-content"], [data-slot="dropdown-menu-sub-content"], [data-slot="select-content"]):not(#rudex-studio-host):not(#rudex-studio-host *) {
  box-shadow: ${isLight ? "0 12px 32px -6px rgba(15, 23, 42, 0.16), 0 4px 12px -2px rgba(15, 23, 42, 0.08)" : "0 16px 40px -6px rgba(0, 0, 0, 0.72), 0 4px 14px -2px rgba(0, 0, 0, 0.48), 0 0 0 1px rgba(255, 255, 255, 0.08)"};
  border-color: ${isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(255, 255, 255, 0.14)"};
}
:where([role="menuitem"], [role="option"]):not(#rudex-studio-host *) {
  gap: 8px;
}
:where([data-slot="dropdown-menu-shortcut"], [data-slot="menubar-shortcut"], [data-slot="context-menu-shortcut"], [data-slot="command-shortcut"], [role="menuitem"] kbd, [role="option"] kbd):not(#rudex-studio-host *) {
  margin-left: auto;
  padding-left: 10px;
  flex-shrink: 0;
}
`);

  const hiddenElementsCss = teBuildHiddenElementsCss(cfg.hiddenElements);
  if (hiddenElementsCss) {
    chunks.push(hiddenElementsCss);
  }

  return chunks.join("\n").trim();
}

function createThemeEngine(options = {}) {
  const doc = options.document || (typeof document !== "undefined" ? document : null);
  const win = options.window || (typeof window !== "undefined" ? window : null);
  const resolveMediaUrl = typeof options.resolveMediaUrl === "function" ? options.resolveMediaUrl : null;

  const STYLE_ID = "rudex-studio-theme";
  const FONT_LINK_ID = "rudex-studio-fonts";
  const BG_ID = "rudex-bg";
  const HOST_ID = "rudex-studio-host";
  const IGNORE_ATTR = "data-rudex-ignore";
  const SHELL_ATTRS = [
    "data-rudex-bg-shell",
    "data-rudex-opaque-pane",
    "data-rudex-bg-sidebar",
    "data-rudex-bg-header",
    "data-rudex-bg-fade",
    "data-rudex-timeline-rail",
    "data-rudex-timeline-pill",
    "data-rudex-theme-composer",
    "data-rudex-theme-accent-dot",
    "data-rudex-light-fix",
    "data-rudex-light-text",
    "data-rudex-dark-fix",
    "data-rudex-dark-text",
    "data-rudex-header-btn-fix",
    "data-rudex-header-surface",
    "data-rudex-win-ctrl-wrap",
    "data-rudex-sidebar-surface",
    "data-rudex-comp-wrap",
    "data-rudex-comp-dock",
    "data-rudex-comp-stack",
    "data-rudex-comp-top-row",
    "data-rudex-comp-input-row",
    "data-rudex-comp-editor",
    "data-rudex-comp-editor-wrap",
    "data-rudex-comp-placeholder",
    "data-rudex-comp-placeholder-inner",
    "data-rudex-comp-attach-row",
    "data-rudex-comp-empty-slot",
    "data-rudex-comp-toolbar",
    "data-rudex-comp-group",
    "data-rudex-comp-plus",
    "data-rudex-comp-mic",
    "data-rudex-comp-mic-active",
    "data-rudex-comp-voice",
    "data-rudex-comp-model",
    "data-rudex-comp-mode",
    "data-rudex-comp-send",
    "data-rudex-empty-response",
    "data-rudex-transparent-input",
  ];
  const COMP_PART_ATTRS = [
    "data-rudex-comp-wrap",
    "data-rudex-comp-dock",
    "data-rudex-comp-stack",
    "data-rudex-comp-top-row",
    "data-rudex-comp-input-row",
    "data-rudex-comp-editor",
    "data-rudex-comp-editor-wrap",
    "data-rudex-comp-placeholder",
    "data-rudex-comp-placeholder-inner",
    "data-rudex-comp-attach-row",
    "data-rudex-comp-empty-slot",
    "data-rudex-comp-toolbar",
    "data-rudex-comp-group",
    "data-rudex-comp-plus",
    "data-rudex-comp-mic",
    "data-rudex-comp-mic-active",
    "data-rudex-comp-voice",
    "data-rudex-comp-model",
    "data-rudex-comp-mode",
    "data-rudex-comp-send",
  ];
  const SHELL_SCAN_THROTTLE_MS = 350;
  const SHELL_SKIP_TAGS = new Set(["PRE", "CODE", "BUTTON", "INPUT", "TEXTAREA", "FORM", "SVG", "IMG", "VIDEO", "CANVAS", "SCRIPT", "STYLE"]);
  const SHELL_SKIP_ROLES = new Set(["dialog", "alertdialog", "menu", "listbox", "tooltip"]);
  const SHELL_SKIP_TESTIDS = new Set(["user-message-content", "agent-response", "holiday-snow-overlay", "holiday-frost-overlay", "holiday-snow-ridge-hit", "holiday-frost-dismiss-button"]);
  const MUTATION_IGNORE_SELECTOR = '[data-markdown-root], [data-testid="agent-response"], [data-testid="user-message-content"], [data-testid="user-message-bubble"], [data-testid*="thought"], [data-testid*="thinking"], [data-testid*="step-group"], [data-testid*="tool-call"], [data-testid="holiday-snow-overlay"], [data-testid="holiday-frost-overlay"], [data-rudex-autumn-overlay], [data-browser-hole], #rudex-studio-host, #rudex-bg';
  const PROTECTED_OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [data-popover-popup], [data-menu-popup], [data-base-ui-positioner], [data-radix-popper-content-wrapper], [data-radix-focus-guard], [data-slot*="dialog"], [data-slot*="overlay"], [data-slot*="backdrop"], .agy-overlay, [data-testid="agent-response"], [data-testid="user-message-content"], [data-testid="user-message-bubble"], [data-testid="holiday-snow-overlay"], [data-testid="holiday-frost-overlay"], [data-testid="holiday-snow-ridge-hit"], [data-testid="holiday-frost-dismiss-button"], [data-rudex-autumn-overlay], [data-markdown-root], [data-browser-hole], #rudex-studio-host, #rudex-bg';

  let currentConfig = normalizeAppearance(DEFAULT_APPEARANCE);
  let styleNode = null;
  let fontLinkNode = null;
  let lastFontHref = "";
  let bgLayer = null;
  let mediaChild = null;
  let gradFlowChild = null;
  let tintChild = null;
  let vignetteChild = null;
  let scrimChild = null;
  const MAX_MEDIA_LOAD_RETRIES = 2;
  let activeVideoUrl = "";
  let failedMediaUrl = "";
  let lastAttemptedMediaSrc = "";
  let mediaRetryUrl = "";
  let mediaRetryCount = 0;
  let mediaRetryTimer = 0;
  let isEngineDestroyed = false;
  function clearMediaRetryTimer() {
    if (!mediaRetryTimer) return;
    const clearTo = (win && typeof win.clearTimeout === "function")
      ? (id) => win.clearTimeout(id)
      : (typeof clearTimeout === "function" ? (id) => clearTimeout(id) : null);
    if (clearTo) {
      try { clearTo(mediaRetryTimer); } catch (_e) {}
    }
    mediaRetryTimer = 0;
  }
  function resetMediaFailureState() {
    clearMediaRetryTimer();
    failedMediaUrl = "";
    mediaRetryUrl = "";
    mediaRetryCount = 0;
  }
  function handleWallpaperMediaFailure(targetSrc) {
    if (!targetSrc || isEngineDestroyed || failedMediaUrl === targetSrc) return;
    if (mediaRetryUrl !== targetSrc) {
      mediaRetryUrl = targetSrc;
      mediaRetryCount = 0;
    }
    failedMediaUrl = targetSrc;
    applySync(currentConfig);
    if (mediaRetryCount >= MAX_MEDIA_LOAD_RETRIES) {
      clearMediaRetryTimer();
      return;
    }
    const setTo = (win && typeof win.setTimeout === "function")
      ? (fn, ms) => win.setTimeout(fn, ms)
      : (typeof setTimeout === "function" ? (fn, ms) => setTimeout(fn, ms) : null);
    if (!setTo) return;
    mediaRetryCount += 1;
    const delayMs = mediaRetryCount * 400;
    clearMediaRetryTimer();
    mediaRetryTimer = setTo(() => {
      mediaRetryTimer = 0;
      if (isEngineDestroyed) return;
      if (resolveWallpaperSrc(currentConfig) !== targetSrc || failedMediaUrl !== targetSrc) return;
      failedMediaUrl = "";
      applySync(currentConfig);
    }, delayMs);
    if (mediaRetryTimer && typeof mediaRetryTimer.unref === "function") {
      try { mediaRetryTimer.unref(); } catch (_ue) {}
    }
  }
  let lastResolvedIsLight = false;
  let cachedHostThemeSig = "";
  let cachedHostIsLight = null;
  let videoVisEl = null;
  let videoVisHandler = null;
  let videoPauseWhenHidden = true;
  let gradVisHandler = null;
  let domReadyHandler = null;
  let shellScanTimer = null;
  let promptShellScanTimer = null;
  let promptShellFollowTimer = null;
  let compQuickScanTimer = null;
  let compQuickScanRafId = 0;
  let shellRescanTimers = [];
  let lastShellScanAt = 0;
  let sidebarSyncTimer = null;
  let shellObserver = null;
  let shellObservedTarget = null;
  let shellObservingCharData = false;
  let dictationResumeObserver = null;
  let deferredScanAfterDictation = false;
  let shellWatchersAttached = false;
  let hasPaintedShellScan = false;
  let shellResizeHandler = null;
  let wallpaperActive = false;
  let themeScanActive = false;
  let shellScanActive = false;
  let emptyRespWatchActive = false;
  let seasonalActive = false;
  let autumnEngine = null;
  let lastComposerAnchors = [];
  let activeHiddenSelectors = [];
  let hiddenShieldAttached = false;
  let hiddenShieldHandler = null;
  const shieldedNodes = new Map();
  const HIDDEN_SHIELD_EVENTS = ["pointerdown", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "keydown"];
  let bootWallpaperDeferred = Boolean(options.deferWallpaperUntilReady);
  let activeThemeIsLight = false;
  let activeHostIsLight = false;
  let activeSidebarYiq = 20;
  let lastCssText = "";
  let lastCssInputs = "";
  let lastHadThemeOverride = false;
  let prevAppliedPresetId = null;
  let prevAppliedIsLight = null;
  let prevThemeScanActive = false;
  let prevShellScanActive = false;
  let prevWallpaperActive = false;
  let prevMessageStyle = null;
  let prevUiComposer = null;
  let wcvSyncSeq = 0;
  let lastWcvSyncKey = "";
  let hostThemeObserver = null;
  let hostThemeTimer = 0;
  let pendingFastConfig = null;
  let fastRafId = 0;
  let fastThrottleTimer = 0;
  let fastSettleTimer = 0;
  let lastFastCssAt = 0;
  let hasFastCssSample = false;
  let fastDeferredFullSync = false;
  let lastFastStructSig = "";
  let lastFastWallpaperSig = "";
  let lastFastWallpaperSrc = "";
  let lastFastFontUrl = "";
  const FAST_CSS_MIN_INTERVAL_MS = 85;
  const FAST_SETTLE_DELAY_MS = 170;
  let sendAlignRafId = 0;
  let compResizeObserver = null;
  let observedCompEls = new Set();
  let isWritingInternalStyle = false;
  let isSyncingComposer = false;
  let isSyncingSidebar = false;
  let sideSurfaceMeta = typeof WeakMap === "function" ? new WeakMap() : null;
  let lightFixMeta = typeof WeakMap === "function" ? new WeakMap() : null;

  function resolveWallpaperSrc(cfg) {
    const wp = cfg && cfg.wallpaper ? cfg.wallpaper : null;
    if (!wp || (wp.type !== "image" && wp.type !== "video")) return "";
    const rawMediaUrl = wp.mediaUrl;
    return (resolveMediaUrl ? resolveMediaUrl(wp.mediaFile, rawMediaUrl) : "") || rawMediaUrl || "";
  }

  function teParseBgAlpha(bgStr) {
    const s = String(bgStr || "").trim().toLowerCase();
    if (!s || s === "transparent" || s === "none") return 0;
    const slashM = /\/\s*([\d.]+)(%?)\s*\)$/.exec(s);
    if (slashM) {
      const a = parseFloat(slashM[1]);
      if (!Number.isFinite(a)) return 0;
      return slashM[2] === "%" ? a / 100 : a;
    }
    const commaAlphaM = /^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,\s*([\d.]+)(%?)\s*\)$/.exec(s);
    if (commaAlphaM) {
      const a = parseFloat(commaAlphaM[1]);
      if (!Number.isFinite(a)) return 0;
      return commaAlphaM[2] === "%" ? a / 100 : a;
    }
    if (/^(?:rgb|hsl|oklch|oklab|lab|lch|color)\(/.test(s)) {
      return 1;
    }
    return 0;
  }

  function teIsBlueAccentColor(bgStr) {
    const s = String(bgStr || "").trim().toLowerCase();
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+%?))?/.exec(s);
    if (!m) return false;
    const r = parseFloat(m[1]);
    const g = parseFloat(m[2]);
    const b = parseFloat(m[3]);
    if (m[4] !== undefined) {
      const a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      if (!Number.isFinite(a) || a < 0.35) return false;
    }
    return b >= 135 && b > r + 40 && b >= g - 12;
  }

  function clearShellAttrsOnElement(el) {
    if (!el || typeof el.removeAttribute !== "function") return;
    for (let i = 0; i < SHELL_ATTRS.length; i += 1) {
      if (typeof el.hasAttribute !== "function" || el.hasAttribute(SHELL_ATTRS[i])) {
        el.removeAttribute(SHELL_ATTRS[i]);
      }
    }
  }

  function setExclusiveShellAttr(el, targetAttr) {
    if (!el || typeof el.setAttribute !== "function") return;
    for (let i = 0; i < SHELL_ATTRS.length; i += 1) {
      const a = SHELL_ATTRS[i];
      if (a === targetAttr) {
        if (typeof el.getAttribute !== "function" || el.getAttribute(a) !== "1") {
          el.setAttribute(a, "1");
        }
      } else if (typeof el.removeAttribute === "function") {
        if (typeof el.hasAttribute !== "function" || el.hasAttribute(a)) {
          el.removeAttribute(a);
        }
      }
    }
  }

  function clearShellRescanTimers() {
    if (win && typeof win.clearTimeout === "function") {
      for (let i = 0; i < shellRescanTimers.length; i += 1) {
        try { win.clearTimeout(shellRescanTimers[i]); } catch (_e) {}
      }
    }
    shellRescanTimers = [];
  }

  function computeCcSendTopPx(comp, inputRow, sendBtn, inpEl) {
    if (!comp || !inputRow || typeof inputRow.getBoundingClientRect !== "function") return null;
    // Measure relative to composer root unless offsetParent wraps intentionally
    const op = sendBtn && sendBtn.offsetParent ? sendBtn.offsetParent : null;
    const isOpToolbar = Boolean(op && typeof op.getAttribute === "function" && op.getAttribute("data-rudex-comp-toolbar") === "1");
    const refParent = op && !isOpToolbar && (op === comp || comp.contains(op)) ? op : comp;
    const refRect = refParent && typeof refParent.getBoundingClientRect === "function"
      ? refParent.getBoundingClientRect()
      : (typeof comp.getBoundingClientRect === "function" ? comp.getBoundingClientRect() : null);
    const ir = inputRow.getBoundingClientRect();
    const sr = sendBtn && typeof sendBtn.getBoundingClientRect === "function" ? sendBtn.getBoundingClientRect() : null;
    const sendH = sr && sr.height >= 16 && sr.height <= 40 ? sr.height : 28;
    if (!ir || !refRect || ir.height < 24) return null;
    const targetInp = inpEl || (typeof inputRow.querySelector === "function" ? inputRow.querySelector('textarea, [contenteditable="true"], [role="textbox"]') : null);
    const inpR = targetInp && typeof targetInp.getBoundingClientRect === "function" ? targetInp.getBoundingClientRect() : null;
    const minTop = Math.max(4, Math.round(ir.top - refRect.top) + 6);
    const maxTop = Math.max(minTop, Math.round(ir.bottom - refRect.top) - sendH - 8);
    // Multiline Reply box: anchor return arrow (↵) cleanly at bottom-right instead of floating halfway up the scrollbar
    const isMultiline = ir.height > 72 && (!inpR || inpR.height > 52);
    if (isMultiline) {
      return maxTop;
    }
    let centerY = ir.top + ir.height / 2;
    if (inpR && inpR.height >= 16 && inpR.height <= 52 && ir.height > inpR.height + 28) {
      centerY = inpR.top + inpR.height / 2;
    }
    const rawTop = Math.round((centerY - refRect.top) - sendH / 2);
    return Math.max(minTop, Math.min(maxTop, rawTop));
  }

  function applyCompSendTop(comp, topPx) {
    if (!comp || !comp.style || typeof comp.style.setProperty !== "function" || typeof topPx !== "number") return;
    const val = `${topPx}px`;
    if (comp.style.getPropertyValue("--rudex-cc-send-top") !== val) {
      isWritingInternalStyle = true;
      try {
        comp.style.setProperty("--rudex-cc-send-top", val);
      } finally {
        isWritingInternalStyle = false;
      }
    }
  }

  function syncFrostCanvasWithOverlay(comp) {
    if (!comp || typeof comp.querySelector !== "function" || !win || typeof win.requestAnimationFrame !== "function") return;
    if ((currentConfig && currentConfig.seasonalSnow === false) || (doc && doc.hidden === true)) return;
    try {
      const frostEl = comp.querySelector('[data-testid="holiday-frost-overlay"]');
      const frostCanvas = frostEl && typeof frostEl.querySelector === "function" ? frostEl.querySelector("canvas") : null;
      const cardEl = comp.querySelector(".surface-composer-card");
      if (!frostEl || !frostCanvas || !cardEl || !cardEl.style || typeof cardEl.style.setProperty !== "function") return;
      const fw = Number(frostEl.clientWidth) || 0;
      const fh = Number(frostEl.clientHeight) || 0;
      const cw = parseFloat(frostCanvas.style && frostCanvas.style.width) || Number(frostCanvas.clientWidth) || 0;
      const ch = parseFloat(frostCanvas.style && frostCanvas.style.height) || Number(frostCanvas.clientHeight) || 0;
      if (fw > 0 && fh > 0 && (Math.abs(fw - cw) > 1 || Math.abs(fh - ch) > 1)) {
        const syncKey = `${fw}x${fh}`;
        if (frostEl.__rudexFrostSynced === syncKey) return;
        frostEl.__rudexFrostSynced = syncKey;
        isWritingInternalStyle = true;
        try {
          cardEl.style.setProperty("padding-bottom", "4.5px", "important");
        } finally {
          isWritingInternalStyle = false;
        }
        win.requestAnimationFrame(() => {
          if (!cardEl || !cardEl.style || typeof cardEl.style.removeProperty !== "function") return;
          isWritingInternalStyle = true;
          try {
            cardEl.style.removeProperty("padding-bottom");
          } finally {
            isWritingInternalStyle = false;
          }
        });
      }
    } catch (_e) {}
  }

  function syncComposerSnowFrostVars(comp, inputRow) {
    if (!comp || !comp.style || typeof comp.style.setProperty !== "function" || typeof comp.getBoundingClientRect !== "function") return;
    if (doc && doc.hidden === true) return;
    const clearSnowVars = () => {
      if (
        comp.style.getPropertyValue("--rudex-snow-y")
        || comp.style.getPropertyValue("--rudex-snow-left")
        || comp.style.getPropertyValue("--rudex-snow-w")
        || comp.style.getPropertyValue("--rudex-frost-top")
        || comp.style.getPropertyValue("--rudex-frost-left")
        || comp.style.getPropertyValue("--rudex-frost-w")
        || comp.style.getPropertyValue("--rudex-frost-h")
      ) {
        isWritingInternalStyle = true;
        try {
          if (typeof comp.style.removeProperty === "function") {
            comp.style.removeProperty("--rudex-snow-y");
            comp.style.removeProperty("--rudex-snow-left");
            comp.style.removeProperty("--rudex-snow-w");
            comp.style.removeProperty("--rudex-frost-top");
            comp.style.removeProperty("--rudex-frost-left");
            comp.style.removeProperty("--rudex-frost-w");
            comp.style.removeProperty("--rudex-frost-h");
          }
        } finally {
          isWritingInternalStyle = false;
        }
      }
    };
    if (currentConfig && currentConfig.seasonalSnow === false) {
      clearSnowVars();
      return;
    }
    const activeComp = (currentConfig && currentConfig.uiStyle && currentConfig.uiStyle.composer) || "antigravity";
    // For Antigravity, Codex, and OpenCode composers, .surface-composer itself IS the outer bordered frame:
    // keep snow strictly flush on .surface-composer's outer top edge (default 4px -> -0.4px) and frost at inset: 0!
    // Never offset snow downward for New Chat's top scope bar or an uncollapsed beforeCard strip.
    if (activeComp !== "claude-code") {
      clearSnowVars();
      syncFrostCanvasWithOverlay(comp);
      return;
    }
    const compRect = comp.getBoundingClientRect();
    if (!compRect || compRect.height < 20) return;
    const boxEl = inputRow && typeof inputRow.getBoundingClientRect === "function"
      ? inputRow
      : ((typeof comp.querySelector === "function" && comp.querySelector(".surface-composer-card")) || comp);
    const boxRect = boxEl && typeof boxEl.getBoundingClientRect === "function" ? boxEl.getBoundingClientRect() : compRect;
    if (!boxRect || boxRect.height < 20) return;
    const ccs = win && typeof win.getComputedStyle === "function" ? (() => { try { return win.getComputedStyle(comp); } catch (_e) { return null; } })() : null;
    const compBT = ccs ? (parseFloat(ccs.borderTopWidth) || 0) : 0;
    const compBL = ccs ? (parseFloat(ccs.borderLeftWidth) || 0) : 0;
    const offsetTop = Math.max(0, Math.round(boxRect.top - compRect.top - compBT));
    const offsetLeft = Math.round(boxRect.left - compRect.left - compBL);
    const boxW = Math.max(80, Math.round(boxRect.width));
    const hasHorizInset = boxEl !== comp && (Math.abs(offsetLeft) >= 1 || Math.abs(boxW - Math.round(compRect.width)) >= 2);
    // Keep --rudex-snow-y at offsetTop + 4px for stock Antigravity holiday-snow-overlay contract
    // (rudex-seasonal.js automatically removes the +4px native offset to seat pixel-flush on cardTopDelta).
    const snowY = `${offsetTop + 4}px`;
    const snowLeft = hasHorizInset ? `${offsetLeft}px` : "0px";
    const snowW = hasHorizInset ? `${boxW}px` : "100%";
    const frostTop = `${offsetTop}px`;
    const frostH = `${Math.max(28, Math.round(boxRect.height))}px`;
    if (
      comp.style.getPropertyValue("--rudex-snow-y") !== snowY
      || comp.style.getPropertyValue("--rudex-snow-left") !== snowLeft
      || comp.style.getPropertyValue("--rudex-snow-w") !== snowW
      || comp.style.getPropertyValue("--rudex-frost-top") !== frostTop
      || comp.style.getPropertyValue("--rudex-frost-left") !== snowLeft
      || comp.style.getPropertyValue("--rudex-frost-w") !== snowW
      || comp.style.getPropertyValue("--rudex-frost-h") !== frostH
    ) {
      isWritingInternalStyle = true;
      try {
        comp.style.setProperty("--rudex-snow-y", snowY);
        comp.style.setProperty("--rudex-snow-left", snowLeft);
        comp.style.setProperty("--rudex-snow-w", snowW);
        comp.style.setProperty("--rudex-frost-top", frostTop);
        comp.style.setProperty("--rudex-frost-left", snowLeft);
        comp.style.setProperty("--rudex-frost-w", snowW);
        comp.style.setProperty("--rudex-frost-h", frostH);
      } finally {
        isWritingInternalStyle = false;
      }
    }
    syncFrostCanvasWithOverlay(comp);
  }

  function removeSyntheticComposerSnow(keepSet) {
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    try {
      const nodes = doc.querySelectorAll('[data-rudex-synth-snow="1"]');
      for (let i = 0; nodes && i < nodes.length; i += 1) {
        const sn = nodes[i];
        if (!sn) continue;
        if (keepSet && sn.parentElement && keepSet.has(sn.parentElement)) continue;
        isWritingInternalStyle = true;
        try {
          if (typeof sn.remove === "function") sn.remove();
          else if (sn.parentNode) sn.parentNode.removeChild(sn);
        } finally {
          isWritingInternalStyle = false;
        }
      }
    } catch (_e) {}
  }

  function paintSecondarySnowRidge(canvas, widthPx, rL, rR, isLight) {
    if (!canvas || typeof canvas.getContext !== "function") return;
    const cw = Math.max(80, Math.round(widthPx));
    const ch = 22;
    const dpr = Math.min(2, Math.max(1, Number(win && win.devicePixelRatio) || 1));
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    if (canvas.style) {
      // Match stock Antigravity lEd snow geometry (-101px top + 96px baseline = -5px relative to snow overlay)
      canvas.style.cssText = "position:absolute;left:0;top:-20px;width:100%;height:22px;pointer-events:none;display:block;";
    }
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cw, ch);

      // Keep secondary snow strictly inside the flat horizontal span between rounded corners (never overhang thin air!)
      const radL = Math.max(0, Number(rL) || 0);
      const radR = Math.max(0, Number(rR) || 0);
      const startX = Math.min(cw * 0.28, Math.max(radL <= 2 ? 1 : 4, Math.round(radL * 0.90)));
      const endX = Math.max(startX + 20, cw - Math.min(cw * 0.28, Math.max(radR <= 2 ? 1 : 4, Math.round(radR * 0.90))));
      const span = Math.max(20, endX - startX);
      const baseY = 16.0;
      const edgeFrac = 0.12;
      const taperAt = (u) => {
        if (u <= 0 || u >= 1) return 0;
        const e = u < edgeFrac ? u / edgeFrac : (u > 1 - edgeFrac ? (1 - u) / edgeFrac : 1);
        return e * e * (3 - 2 * e);
      };
      const ridgeHAt = (x, u) => {
        const wave =
          2.7 +
          1.35 * Math.sin(x * 0.031 + 0.7) +
          0.85 * Math.sin(x * 0.073 + 2.1) +
          0.42 * Math.cos(x * 0.145 + 0.4);
        return Math.max(0.25, wave) * taperAt(u);
      };

      const steps = Math.max(24, Math.min(96, Math.round(span / 4)));
      ctx.beginPath();
      ctx.moveTo(startX, baseY);
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const x = startX + u * span;
        ctx.lineTo(x, baseY - ridgeHAt(x, u));
      }
      for (let i = steps; i >= 0; i -= 1) {
        const u = i / steps;
        const x = startX + u * span;
        ctx.lineTo(x, baseY + 0.55 * taperAt(u));
      }
      ctx.closePath();

      if (typeof ctx.createLinearGradient === "function") {
        const grad = ctx.createLinearGradient(0, baseY - 6.5, 0, baseY + 1.2);
        if (isLight) {
          grad.addColorStop(0, "rgba(238, 246, 254, 0.97)");
          grad.addColorStop(0.65, "rgba(202, 220, 240, 0.92)");
          grad.addColorStop(1, "rgba(148, 180, 216, 0.48)");
        } else {
          grad.addColorStop(0, "rgba(248, 252, 255, 0.96)");
          grad.addColorStop(0.65, "rgba(220, 236, 252, 0.90)");
          grad.addColorStop(1, "rgba(176, 208, 238, 0.48)");
        }
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = isLight ? "rgba(218, 232, 248, 0.94)" : "rgba(244, 250, 255, 0.94)";
      }
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const x = startX + u * span;
        const ry = baseY - ridgeHAt(x, u) + 0.35;
        if (i === 0) ctx.moveTo(x, ry);
        else ctx.lineTo(x, ry);
      }
      if (typeof ctx.createLinearGradient === "function") {
        const hg = ctx.createLinearGradient(startX, 0, endX, 0);
        hg.addColorStop(0, "rgba(255, 255, 255, 0)");
        hg.addColorStop(0.10, isLight ? "rgba(88, 126, 174, 0.52)" : "rgba(255, 255, 255, 0.92)");
        hg.addColorStop(0.90, isLight ? "rgba(88, 126, 174, 0.52)" : "rgba(255, 255, 255, 0.92)");
        hg.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.strokeStyle = hg;
      } else {
        ctx.strokeStyle = isLight ? "rgba(88, 126, 174, 0.52)" : "rgba(255, 255, 255, 0.92)";
      }
      ctx.lineWidth = 0.85;
      ctx.stroke();

      const flakeCount = Math.min(14, Math.max(4, Math.floor(span / 48)));
      for (let fi = 0; fi < flakeCount; fi += 1) {
        const fu = 0.12 + ((fi + 0.5) / flakeCount) * 0.76;
        const fx = Math.round(startX + fu * span);
        const seed = Math.abs(Math.sin((fi + 1) * 12.9898) * 43758.5453) % 1;
        const fy = baseY - ridgeHAt(fx, fu) - 2.2 - seed * 4.5;
        const fr = 0.8 + seed * 0.85;
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        ctx.fillStyle = isLight
          ? `rgba(100, 136, 180, ${(0.35 + seed * 0.35).toFixed(2)})`
          : `rgba(255, 255, 255, ${(0.42 + seed * 0.42).toFixed(2)})`;
        ctx.fill();
      }
      ctx.restore();
    } catch (_e) {}
  }

  function syncSecondaryComposerSnow(composers) {
    if (!doc || typeof doc.querySelector !== "function") return;
    if ((doc.hidden === true) || (currentConfig && currentConfig.seasonalSnow === false) || (seasonalActive && autumnEngine)) {
      if ((currentConfig && currentConfig.seasonalSnow === false) || (seasonalActive && autumnEngine)) {
        removeSyntheticComposerSnow(null);
      }
      return;
    }
    if (doc.documentElement && typeof doc.documentElement.getAttribute === "function" && doc.documentElement.getAttribute("data-rudex-snow") === "off") {
      removeSyntheticComposerSnow(null);
      return;
    }
    const hasNativeSnowOverlayIn = (root) => {
      if (!root || typeof root.querySelectorAll !== "function") return false;
      const list = root.querySelectorAll('[data-testid="holiday-snow-overlay"]');
      for (let k = 0; list && k < list.length; k += 1) {
        const el = list[k];
        if (el && typeof el.getAttribute === "function" && el.getAttribute("data-rudex-synth-snow") !== "1") {
          return true;
        }
      }
      return false;
    };
    const hasNativeSnowInDoc = hasNativeSnowOverlayIn(doc);
    if (!hasNativeSnowInDoc || !Array.isArray(composers) || composers.length === 0) {
      removeSyntheticComposerSnow(null);
      return;
    }
    const validSecondarySet = new Set();
    for (let i = 0; i < composers.length; i += 1) {
      const comp = composers[i];
      if (!comp || typeof comp.querySelector !== "function" || typeof comp.getBoundingClientRect !== "function") continue;
      if (hasNativeSnowOverlayIn(comp)) continue;
      // Never inject a second snow ridge if an enclosing native composer / agent-input-box already renders real snow
      if (typeof comp.closest === "function") {
        const outerScope = comp.closest('[data-testid="agent-input-box"], .surface-composer, #antigravity\\.agentSidePanelInputBox');
        if (outerScope && hasNativeSnowOverlayIn(outerScope)) {
          continue;
        }
        if (comp.closest('.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]')) {
          continue;
        }
      }
      // Require actual composer shell, never a bare text wrapper
      const isRealComposerShell =
        comp.id === "antigravity.agentSidePanelInputBox" ||
        teHasClass(comp, "surface-composer") ||
        Boolean(comp.querySelector('.agy-composer-footer, [data-rudex-comp-toolbar="1"], button, [role="button"]'));
      if (!isRealComposerShell) continue;
      const cr = comp.getBoundingClientRect();
      if (!cr || cr.width < 120 || cr.height < 36) continue;
      validSecondarySet.add(comp);

      let snowEl = comp.querySelector('[data-rudex-synth-snow="1"]');
      let canvasEl = snowEl && typeof snowEl.querySelector === "function" ? snowEl.querySelector("canvas") : null;
      if (!snowEl && typeof doc.createElement === "function") {
        isWritingInternalStyle = true;
        try {
          const ccs = win && typeof win.getComputedStyle === "function" ? win.getComputedStyle(comp) : null;
          if (ccs && ccs.position === "static" && comp.style) {
            comp.style.position = "relative";
          }
          snowEl = doc.createElement("div");
          snowEl.setAttribute("data-testid", "holiday-snow-overlay");
          snowEl.setAttribute("data-rudex-synth-snow", "1");
          snowEl.setAttribute("data-rudex-snow", "secondary");
          snowEl.setAttribute("data-rudex-ignore", "1");
          snowEl.setAttribute("aria-hidden", "true");
          if (snowEl.style) {
            snowEl.style.cssText = "position:absolute;left:0;right:0;top:var(--rudex-snow-y, 4px);height:18px;pointer-events:none;z-index:4;overflow:visible;";
          }
          canvasEl = doc.createElement("canvas");
          canvasEl.setAttribute("aria-hidden", "true");
          snowEl.appendChild(canvasEl);
          if (comp.firstChild) comp.insertBefore(snowEl, comp.firstChild);
          else comp.appendChild(snowEl);
        } catch (_e) {
          snowEl = null;
        } finally {
          isWritingInternalStyle = false;
        }
      }
      if (snowEl && canvasEl) {
        const ccs2 = win && typeof win.getComputedStyle === "function" ? (() => { try { return win.getComputedStyle(comp); } catch (_e) { return null; } })() : null;
        const innerCard = comp.querySelector('[data-rudex-comp-input-row="1"], .surface-composer-card');
        const isSplitInner = Boolean(innerCard && typeof innerCard.getAttribute === "function" && innerCard.getAttribute("data-rudex-comp-input-row") === "1");
        const outerBg = String((ccs2 && ccs2.backgroundColor) || "").trim().toLowerCase();
        const outerBgTrans = !outerBg || outerBg === "transparent" || /^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,\s*0(?:\.0+)?%?\s*\)$/.test(outerBg) || /\/\s*0(?:\.0+)?%?\s*\)$/.test(outerBg);
        const useInner = Boolean(
          innerCard && innerCard !== comp && typeof innerCard.getBoundingClientRect === "function" &&
          (isSplitInner || (ccs2 && (parseFloat(ccs2.borderTopWidth) || 0) < 0.5 && outerBgTrans))
        );
        const refEl = useInner ? innerCard : comp;
        const refRect = useInner ? (innerCard.getBoundingClientRect() || cr) : cr;
        const rcs = refEl === comp ? ccs2 : (win && typeof win.getComputedStyle === "function" ? (() => { try { return win.getComputedStyle(refEl); } catch (_e) { return null; } })() : null);
        const wRounded = Math.round(refRect && refRect.width >= 80 ? refRect.width : cr.width);
        const hRef = Math.max(24, Math.round(refRect && refRect.height > 0 ? refRect.height : cr.height));
        const maxRad = Math.min(wRounded * 0.45, hRef * 0.5);
        const rL = Math.round(Math.min(maxRad, rcs ? (parseFloat(rcs.borderTopLeftRadius) || 0) : 12));
        const rR = Math.round(Math.min(maxRad, rcs ? (parseFloat(rcs.borderTopRightRadius) || 0) : 12));
        const isLightNow = Boolean(lastResolvedIsLight);
        const compBT = ccs2 ? (parseFloat(ccs2.borderTopWidth) || 0) : 0;
        const compBL = ccs2 ? (parseFloat(ccs2.borderLeftWidth) || 0) : 0;
        if (snowEl.style) {
          const prevWr = isWritingInternalStyle;
          isWritingInternalStyle = true;
          try {
            const setVarOrProp = (prop, cssVar, val) => {
              if (typeof snowEl.style.setProperty === "function") {
                snowEl.style.setProperty(cssVar, val);
              }
              snowEl.style[prop] = val;
            };
            const remVar = (cssVar) => {
              if (typeof snowEl.style.removeProperty === "function") {
                snowEl.style.removeProperty(cssVar);
              }
            };
            if (useInner && refRect) {
              const dxL = Math.round(refRect.left - cr.left - compBL);
              const dxT = Math.round(refRect.top - cr.top - compBT);
              setVarOrProp("left", "--rudex-snow-left", `${dxL}px`);
              snowEl.style.right = "auto";
              setVarOrProp("width", "--rudex-snow-w", `${wRounded}px`);
              setVarOrProp("top", "--rudex-snow-y", `${dxT + 4}px`);
            } else if (compBT > 0 || compBL > 0) {
              setVarOrProp("left", "--rudex-snow-left", `${-Math.round(compBL)}px`);
              snowEl.style.right = "auto";
              setVarOrProp("width", "--rudex-snow-w", `${wRounded}px`);
              setVarOrProp("top", "--rudex-snow-y", `${4 - Math.round(compBT)}px`);
            } else {
              remVar("--rudex-snow-left");
              remVar("--rudex-snow-w");
              remVar("--rudex-snow-y");
              snowEl.style.left = "0px";
              snowEl.style.right = "0px";
              snowEl.style.width = "";
              snowEl.style.top = "var(--rudex-snow-y, 4px)";
            }
          } finally {
            isWritingInternalStyle = prevWr;
          }
        }
        const paintKey = `${wRounded}:${rL}:${rR}:${isLightNow ? "l" : "d"}`;
        if (snowEl.__rudexSnowW !== paintKey) {
          snowEl.__rudexSnowW = paintKey;
          paintSecondarySnowRidge(canvasEl, wRounded, rL, rR, isLightNow);
        }
      }
    }
    removeSyntheticComposerSnow(validSecondarySet);
  }

  function syncObservedComposerResize(composers) {
    if (!win || typeof win.ResizeObserver !== "function") return;
    const nextEls = new Set();
    for (let i = 0; i < composers.length; i += 1) {
      const c = composers[i];
      if (!c) continue;
      nextEls.add(c);
      const ir = typeof c.querySelector === "function" ? c.querySelector('[data-rudex-comp-input-row="1"]') : null;
      if (ir) nextEls.add(ir);
      const tr = typeof c.querySelector === "function" ? c.querySelector('[data-rudex-comp-top-row="1"]') : null;
      if (tr) nextEls.add(tr);
    }
    if (nextEls.size === 0) {
      if (compResizeObserver) {
        try { compResizeObserver.disconnect(); } catch (_e) {}
        compResizeObserver = null;
      }
      observedCompEls.clear();
      return;
    }
    if (!compResizeObserver) {
      try {
        compResizeObserver = new win.ResizeObserver(() => {
          if ((!wallpaperActive && !themeScanActive) || !doc || typeof doc.querySelectorAll !== "function") return;
          const runAlign = () => {
            sendAlignRafId = 0;
            if ((!wallpaperActive && !themeScanActive) || !doc || typeof doc.querySelectorAll !== "function") return;
            const activeComps = doc.querySelectorAll('[data-rudex-theme-composer="1"]');
            for (let i = 0; activeComps && i < activeComps.length; i += 1) {
              const comp = activeComps[i];
              if (!comp || typeof comp.querySelector !== "function") continue;
              const inRow = comp.querySelector('[data-rudex-comp-input-row="1"]');
              if (!inRow) continue;
              const sendEl = comp.querySelector('[data-rudex-comp-send="1"]');
              const topPx = computeCcSendTopPx(comp, inRow, sendEl, null);
              if (topPx !== null) applyCompSendTop(comp, topPx);
              syncComposerSnowFrostVars(comp, inRow);
            }
          };
          if (win && typeof win.requestAnimationFrame === "function") {
            if (sendAlignRafId) return;
            sendAlignRafId = win.requestAnimationFrame(runAlign);
          } else {
            runAlign();
          }
        });
      } catch (_e) {
        compResizeObserver = null;
        return;
      }
    }
    for (const prev of observedCompEls) {
      if (!nextEls.has(prev)) {
        try { compResizeObserver.unobserve(prev); } catch (_e) {}
      }
    }
    for (const el of nextEls) {
      if (!observedCompEls.has(el)) {
        try { compResizeObserver.observe(el); } catch (_e) {}
      }
    }
    observedCompEls = nextEls;
  }

  function clearWallpaperShells() {
    clearPromptShellScanTimers();
    if (shellScanTimer && win && typeof win.clearTimeout === "function") {
      win.clearTimeout(shellScanTimer);
      shellScanTimer = null;
    }
    if (compQuickScanTimer && win && typeof win.clearTimeout === "function") {
      win.clearTimeout(compQuickScanTimer);
      compQuickScanTimer = null;
    }
    if (compQuickScanRafId && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(compQuickScanRafId); } catch (_e) {}
      compQuickScanRafId = 0;
    }
    if (sendAlignRafId && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(sendAlignRafId); } catch (_e) {}
      sendAlignRafId = 0;
    }
    if (compResizeObserver && typeof compResizeObserver.disconnect === "function") {
      try { compResizeObserver.disconnect(); } catch (_e) {}
      compResizeObserver = null;
    }
    observedCompEls.clear();
    clearShellRescanTimers();
    lastShellScanAt = 0;
    shellWatchersAttached = false;
    hasPaintedShellScan = false;
    shellObservedTarget = null;
    shellObservingCharData = false;
    deferredScanAfterDictation = false;
    if (dictationResumeObserver && typeof dictationResumeObserver.disconnect === "function") {
      try { dictationResumeObserver.disconnect(); } catch (_e) {}
      dictationResumeObserver = null;
    }
    if (sidebarSyncTimer && win && typeof win.clearTimeout === "function") {
      win.clearTimeout(sidebarSyncTimer);
      sidebarSyncTimer = null;
    }
    if (shellObserver && typeof shellObserver.disconnect === "function") {
      shellObserver.disconnect();
      shellObserver = null;
    }
    if (shellResizeHandler && win && typeof win.removeEventListener === "function") {
      win.removeEventListener("resize", shellResizeHandler);
      shellResizeHandler = null;
    }
    if (typeof WeakMap === "function") {
      sideSurfaceMeta = new WeakMap();
      lightFixMeta = new WeakMap();
    }
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    try {
      const marked = doc.querySelectorAll(
        "[data-rudex-bg-shell], [data-rudex-opaque-pane], [data-rudex-bg-sidebar], [data-rudex-bg-header], [data-rudex-bg-fade], [data-rudex-timeline-rail], [data-rudex-timeline-pill], [data-rudex-theme-composer], [data-rudex-theme-accent-dot], [data-rudex-light-fix], [data-rudex-light-text], [data-rudex-header-btn-fix], [data-rudex-header-surface], [data-rudex-win-ctrl-wrap], [data-rudex-sidebar-surface], [data-rudex-comp-wrap], [data-rudex-comp-dock], [data-rudex-comp-stack], [data-rudex-comp-top-row], [data-rudex-comp-input-row], [data-rudex-comp-editor], [data-rudex-comp-editor-wrap], [data-rudex-comp-placeholder], [data-rudex-comp-placeholder-inner], [data-rudex-comp-attach-row], [data-rudex-comp-empty-slot], [data-rudex-comp-toolbar], [data-rudex-comp-group], [data-rudex-comp-plus], [data-rudex-comp-mic], [data-rudex-comp-mic-active], [data-rudex-comp-voice], [data-rudex-comp-model], [data-rudex-comp-mode], [data-rudex-comp-send], [data-rudex-empty-response], [data-rudex-transparent-input]"
      );
      for (let i = 0; marked && i < marked.length; i += 1) {
        if (marked[i] && marked[i].style && typeof marked[i].style.removeProperty === "function") {
          marked[i].style.removeProperty("--rudex-cc-send-top");
          marked[i].style.removeProperty("--rudex-snow-y");
          marked[i].style.removeProperty("--rudex-snow-left");
          marked[i].style.removeProperty("--rudex-snow-w");
          marked[i].style.removeProperty("--rudex-frost-top");
          marked[i].style.removeProperty("--rudex-frost-left");
          marked[i].style.removeProperty("--rudex-frost-w");
          marked[i].style.removeProperty("--rudex-frost-h");
        }
        clearShellAttrsOnElement(marked[i]);
      }
    } catch (_e) {}
  }

  function healNarrowPaneScrollTrap(anchors) {
    if (!doc || !win || typeof win.getComputedStyle !== "function") return;
    try {
      const seen = new Set();
      const checkEl = (el) => {
        if (!el || el.nodeType !== 1 || seen.has(el) || el === doc.body || el === doc.documentElement) return;
        seen.add(el);
        if (typeof el.scrollLeft !== "number" || el.scrollLeft <= 0) return;
        const cs = win.getComputedStyle(el);
        const ox = cs ? String(cs.overflowX || "").toLowerCase() : "";
        if (ox === "hidden" || ox === "clip") {
          try { el.scrollLeft = 0; } catch (_e) {}
        }
      };
      if (typeof doc.querySelectorAll === "function") {
        const panes = doc.querySelectorAll('[data-tiling-pane], [data-main-content-body="true"], [data-main-content-body], [data-testid="conversation-view"], [data-testid="chat-container"]');
        for (let i = 0; panes && i < panes.length && i < 24; i += 1) checkEl(panes[i]);
      }
      const list = Array.isArray(anchors) ? anchors : lastComposerAnchors;
      for (let i = 0; list && i < list.length; i += 1) {
        let cur = list[i] && list[i].parentElement;
        for (let hop = 0; hop < 8 && cur && cur !== doc.body && cur !== doc.documentElement; hop += 1) {
          checkEl(cur);
          cur = cur.parentElement;
        }
      }
    } catch (_e) {}
  }

  function clearTransientThemeScanAttrs(clearStructural) {
    if (typeof WeakMap === "function") {
      sideSurfaceMeta = new WeakMap();
      lightFixMeta = new WeakMap();
    }
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    const transientAttrs = [
      "data-rudex-light-fix",
      "data-rudex-light-text",
      "data-rudex-dark-fix",
      "data-rudex-dark-text",
      "data-rudex-header-btn-fix",
      "data-rudex-header-surface",
      "data-rudex-win-ctrl-wrap",
      "data-rudex-sidebar-surface",
      "data-rudex-bg-fade",
      "data-rudex-opaque-pane",
      "data-rudex-theme-accent-dot",
    ];
    if (clearStructural) {
      transientAttrs.push("data-rudex-bg-shell", "data-rudex-bg-sidebar", "data-rudex-bg-header", "data-rudex-timeline-rail", "data-rudex-timeline-pill");
    }
    try {
      const sel = transientAttrs.map((a) => `[${a}]`).join(", ");
      const nodes = doc.querySelectorAll(sel);
      for (let i = 0; nodes && i < nodes.length; i += 1) {
        const el = nodes[i];
        if (!el || typeof el.removeAttribute !== "function") continue;
        for (let j = 0; j < transientAttrs.length; j += 1) {
          if (el.getAttribute(transientAttrs[j]) !== null) {
            el.removeAttribute(transientAttrs[j]);
          }
        }
      }
    } catch (_e) {}
  }

  function clearComposerOnlyShellAttrs() {
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    try {
      const comps = doc.querySelectorAll("[data-rudex-theme-composer]");
      for (let i = 0; comps && i < comps.length; i += 1) {
        const c = comps[i];
        if (!c) continue;
        if (c.style && typeof c.style.removeProperty === "function") {
          c.style.removeProperty("--rudex-cc-send-top");
          c.style.removeProperty("--rudex-snow-y");
          c.style.removeProperty("--rudex-snow-left");
          c.style.removeProperty("--rudex-snow-w");
          c.style.removeProperty("--rudex-frost-top");
          c.style.removeProperty("--rudex-frost-left");
          c.style.removeProperty("--rudex-frost-w");
          c.style.removeProperty("--rudex-frost-h");
        }
        if (typeof c.removeAttribute === "function") c.removeAttribute("data-rudex-theme-composer");
      }
      const parts = doc.querySelectorAll(
        "[data-rudex-comp-wrap], [data-rudex-comp-dock], [data-rudex-comp-stack], [data-rudex-comp-top-row], [data-rudex-comp-input-row], [data-rudex-comp-editor], [data-rudex-comp-editor-wrap], [data-rudex-comp-placeholder], [data-rudex-comp-placeholder-inner], [data-rudex-comp-attach-row], [data-rudex-comp-empty-slot], [data-rudex-comp-toolbar], [data-rudex-comp-group], [data-rudex-comp-plus], [data-rudex-comp-mic], [data-rudex-comp-mic-active], [data-rudex-comp-voice], [data-rudex-comp-model], [data-rudex-comp-mode], [data-rudex-comp-send]"
      );
      for (let i = 0; parts && i < parts.length; i += 1) {
        const p = parts[i];
        if (!p || typeof p.removeAttribute !== "function") continue;
        for (let a = 0; a < COMP_PART_ATTRS.length; a += 1) {
          if (p.hasAttribute(COMP_PART_ATTRS[a])) p.removeAttribute(COMP_PART_ATTRS[a]);
        }
      }
    } catch (_e) {}
  }

  function isNodeVisiblyShownInResp(node, stopAt) {
    let cur = node;
    let depth = 0;
    while (cur && cur !== stopAt && depth < 14) {
      if (cur.nodeType === 1) {
        const tag = String(cur.tagName || "").toUpperCase();
        if (tag === "STYLE" || tag === "SCRIPT" || tag === "NOSCRIPT" || tag === "TEMPLATE") return false;
        if (typeof cur.hasAttribute === "function") {
          if (cur.hasAttribute("hidden") || cur.getAttribute("aria-hidden") === "true") return false;
          const tid = String(cur.getAttribute("data-testid") || "").toLowerCase();
          if (tid && (tid.includes("actions") || tid.includes("toolbar"))) return false;
        }
        const cls = typeof cur.className === "string" ? cur.className : "";
        if (cls && /\b(?:sr-only|visually-hidden|hidden|invisible|opacity-0)\b/.test(cls)) return false;
        if (win && typeof win.getComputedStyle === "function") {
          const cs = win.getComputedStyle(cur);
          if (cs) {
            if (cs.display === "none" || cs.visibility === "hidden") return false;
            const op = parseFloat(cs.opacity);
            if (Number.isFinite(op) && op <= 0.02) return false;
          }
        }
        if (typeof cur.getBoundingClientRect === "function") {
          const r = cur.getBoundingClientRect();
          if (r && r.width === 0 && r.height === 0) return false;
        }
      }
      cur = cur.parentElement || cur.parentNode;
      depth += 1;
    }
    return true;
  }

  function isSingleNodeVisibleInResp(node) {
    if (!node || node.nodeType !== 1) return true;
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEMPLATE" || tag === "NOSCRIPT") return false;
    if (typeof node.hasAttribute === "function" && node.hasAttribute("hidden")) return false;
    if (typeof node.getAttribute === "function") {
      if (node.getAttribute("aria-hidden") === "true") return false;
      const tid = String(node.getAttribute("data-testid") || "").toLowerCase();
      if (tid.indexOf("actions") >= 0 || tid.indexOf("toolbar") >= 0 || tid.indexOf("feedback") >= 0) return false;
    }
    const cls = typeof node.className === "string" ? node.className : "";
    if (/\b(?:hidden|invisible|sr-only|opacity-0|pointer-events-none)\b/.test(cls)) return false;
    const st = node.style;
    if (st) {
      if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0") return false;
    }
    if (win && typeof win.getComputedStyle === "function") {
      const cs = win.getComputedStyle(node);
      if (cs) {
        if (cs.display === "none" || cs.visibility === "hidden") return false;
        const op = parseFloat(cs.opacity);
        if (Number.isFinite(op) && op <= 0.02) return false;
      }
    }
    if (typeof node.getBoundingClientRect === "function") {
      const r = node.getBoundingClientRect();
      if (r && r.width === 0 && r.height === 0) return false;
    }
    return true;
  }

  function hasVisibleTextInsideResp(node, rootEl, depth) {
    if (!node || depth > 14) return false;
    if (node.nodeType === 3) {
      const s = String(node.nodeValue || "").replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g, "");
      return s.length > 0;
    }
    if (node.nodeType === 1) {
      if (node !== rootEl && !isSingleNodeVisibleInResp(node)) return false;
      const kids = node.childNodes;
      if (kids && typeof kids.length === "number" && kids.length > 0) {
        for (let i = 0; i < kids.length; i += 1) {
          if (hasVisibleTextInsideResp(kids[i], rootEl, depth + 1)) return true;
        }
        return false;
      }
      const raw = String(node.textContent || "").replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g, "");
      return raw.length > 0;
    }
    return false;
  }

  function isAgentResponseVisuallyEmpty(el) {
    if (!el || el.nodeType !== 1) return false;
    const wasEmpty = typeof el.getAttribute === "function" && el.getAttribute("data-rudex-empty-response") === "1";
    // Zero-reflow fast path for genuinely empty containers (no text and no media/button elements)
    const rawTrimmed = String(el.textContent || "").replace(/[\s\u00A0\u200B-\u200D\uFEFF]+/g, "");
    if (!rawTrimmed) {
      const hasAnyVisual = typeof el.querySelector === "function" && Boolean(
        el.querySelector('img, video, canvas, iframe, pre, table, hr, button, [role="button"], [role="progressbar"], [data-rudex-live-slot]')
      );
      if (!hasAnyVisual) return true;
    }
    // Geometric safety net: if live rendered element has <= 4px of inner content height (pure padding pill!), treat as visually empty
    if (!wasEmpty && typeof el.getBoundingClientRect === "function" && win && typeof win.getComputedStyle === "function") {
      try {
        const er = el.getBoundingClientRect();
        if (er && er.width > 60 && er.height > 0 && er.height <= 42) {
          const ecs = win.getComputedStyle(el);
          if (ecs) {
            const padV = (parseFloat(ecs.paddingTop) || 0) + (parseFloat(ecs.paddingBottom) || 0);
            const brdV = (parseFloat(ecs.borderTopWidth) || 0) + (parseFloat(ecs.borderBottomWidth) || 0);
            if (er.height - padV - brdV <= 4) return true;
          }
        }
      } catch (_e) {}
    }
    if (rawTrimmed && hasVisibleTextInsideResp(el, el, 0)) return false;
    if (typeof el.querySelectorAll === "function") {
      try {
        const visualNodes = el.querySelectorAll('img, video, canvas, iframe, pre, table, hr, [role="progressbar"], [data-rudex-live-slot]');
        for (let i = 0; visualNodes && i < visualNodes.length; i += 1) {
          const vn = visualNodes[i];
          if (!vn || !isNodeVisiblyShownInResp(vn, el)) continue;
          return false;
        }
        const btns = el.querySelectorAll('button, [role="button"]');
        for (let i = 0; btns && i < btns.length; i += 1) {
          const b = btns[i];
          if (!b || !isNodeVisiblyShownInResp(b, el)) continue;
          if (typeof b.getBoundingClientRect === "function") {
            const br = b.getBoundingClientRect();
            if (br && (br.width < 4 || br.height < 4)) continue;
          }
          return false;
        }
      } catch (_e) {}
    }
    return true;
  }

  function syncEmptyAgentResponsesNow() {
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    let hasAnyEmpty = false;
    try {
      const nodes = doc.querySelectorAll('[data-testid="agent-response"]');
      const len = nodes ? nodes.length : 0;
      const tailStart = len > 6 ? len - 3 : 0;
      for (let i = 0; i < len; i += 1) {
        const el = nodes[i];
        if (!el || el.nodeType !== 1) continue;
        const wasEmpty = typeof el.getAttribute === "function" && el.getAttribute("data-rudex-empty-response") === "1";
        if (i < tailStart && !wasEmpty) continue;
        if (typeof el.closest === "function" && el.closest("#rudex-studio-host")) continue;
        const empty = isAgentResponseVisuallyEmpty(el);
        if (empty) hasAnyEmpty = true;
        if (empty && !wasEmpty && typeof el.setAttribute === "function") {
          el.setAttribute("data-rudex-empty-response", "1");
        } else if (!empty && wasEmpty && typeof el.removeAttribute === "function") {
          el.removeAttribute("data-rudex-empty-response");
        }
      }
      if (shellObserver && shellObservedTarget && emptyRespWatchActive && hasAnyEmpty !== shellObservingCharData) {
        applyShellObserverMode(shellObservedTarget, hasAnyEmpty, true);
      }
    } catch (_e) {}
  }

  function isHostAppShellPresent() {
    if (!doc || typeof doc.querySelector !== "function") return true;
    try {
      if (doc.querySelector('[data-testid="model-selector-trigger"], [data-testid="user-message-content"], [data-testid="agent-response"]')) {
        return true;
      }
      if (doc.querySelector('textarea, [contenteditable="true"], [data-testid="composer"]') && doc.querySelector('aside, nav, header, main, [data-testid="sidebar"]')) {
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function syncBgBootVisibility() {
    if (!bgLayer) return;
    if (bootWallpaperDeferred) {
      if (typeof bgLayer.setAttribute === "function") bgLayer.setAttribute("data-boot-hidden", "1");
      if (mediaChild && mediaChild.tagName === "VIDEO") safePauseVideo(mediaChild);
    } else {
      if (typeof bgLayer.removeAttribute === "function") bgLayer.removeAttribute("data-boot-hidden");
      if (mediaChild && mediaChild.tagName === "VIDEO" && !(videoPauseWhenHidden && doc && doc.hidden)) {
        safePlayVideo(mediaChild);
      }
    }
  }

  function setBootWallpaperDeferred(nextDeferred) {
    const next = Boolean(nextDeferred);
    if (next === bootWallpaperDeferred) {
      syncBgBootVisibility();
      return;
    }
    bootWallpaperDeferred = next;
    if (!bootWallpaperDeferred && (wallpaperActive || themeScanActive)) {
      if (!hasPaintedShellScan || (doc && typeof doc.querySelector === "function" && !doc.querySelector('[data-rudex-bg-sidebar="1"], [data-rudex-sidebar-surface]'))) {
        scanWallpaperShells();
      }
    }
    syncBgBootVisibility();
  }

  function isSkippedShellNode(el) {
    if (!el || el.nodeType !== 1) return true;
    const id = el.id || "";
    if (id === HOST_ID || id === BG_ID || id === STYLE_ID) return true;
    const tag = String(el.tagName || "").toUpperCase();
    if (SHELL_SKIP_TAGS.has(tag)) return true;
    if (teHasClass(el, "agy-overlay")) return true;
    if (typeof el.getAttribute === "function") {
      if (el.getAttribute(IGNORE_ATTR) === "1") return true;
      const role = el.getAttribute("role");
      if (role && SHELL_SKIP_ROLES.has(role)) return true;
      if (el.getAttribute("aria-modal") === "true" || el.getAttribute("aria-hidden") === "true") return true;
      const dSlot = el.getAttribute("data-slot") || "";
      if (dSlot && /dialog|overlay|backdrop|modal|popover|sheet|drawer/i.test(dSlot)) return true;
      const dState = el.getAttribute("data-state") || "";
      if (dState === "open" || dState === "closed") {
        const clsStr = typeof el.className === "string" ? el.className : "";
        if (/\b(?:fixed|inset-0|z-50)\b/.test(clsStr)) return true;
      }
      const tid = el.getAttribute("data-testid");
      if (tid && SHELL_SKIP_TESTIDS.has(tid)) return true;
      if (typeof el.hasAttribute === "function") {
        if (el.hasAttribute("data-markdown-root")) return true;
        if (el.hasAttribute("data-index")) return true;
        if (el.hasAttribute("data-radix-popper-content-wrapper")) return true;
        if (el.hasAttribute("data-browser-hole")) return true;
      } else {
        if (el.getAttribute("data-markdown-root") !== null) return true;
        if (el.getAttribute("data-index") !== null) return true;
        if (el.getAttribute("data-radix-popper-content-wrapper") !== null) return true;
        if (el.getAttribute("data-browser-hole") !== null) return true;
      }
    }
    return false;
  }

  function isInsideProtectedOverlay(el) {
    if (!el || el.nodeType !== 1) return true;
    if (isSkippedShellNode(el)) return true;
    if (typeof el.closest === "function") {
      try {
        if (el.closest(PROTECTED_OVERLAY_SELECTOR)) return true;
      } catch (_e) {}
    }
    let cur = el.parentElement || el.parentNode;
    while (cur && cur.nodeType === 1) {
      if (isSkippedShellNode(cur)) return true;
      cur = cur.parentElement || cur.parentNode;
    }
    return false;
  }

  function hasComputedBgFill(cs) {
    if (!cs) return false;
    if (teParseBgAlpha(cs.backgroundColor) >= 0.12) return true;
    if (cs.backgroundImage && cs.backgroundImage !== "none") return true;
    return false;
  }

  function isIgnoredMutationTarget(node) {
    if (!node) return false;
    let cur = node.nodeType === 1 ? node : (node.parentElement || node.parentNode);
    if (!cur || cur.nodeType !== 1) return false;
    if (typeof cur.closest === "function") {
      try {
        if (cur.closest(MUTATION_IGNORE_SELECTOR)) return true;
      } catch (_e) {}
    }
    while (cur && cur.nodeType === 1) {
      const id = cur.id || "";
      if (id === HOST_ID || id === BG_ID) return true;
      if (typeof cur.getAttribute === "function") {
        const tid = cur.getAttribute("data-testid");
        if (tid === "agent-response" || tid === "user-message-content") return true;
        if (typeof cur.hasAttribute === "function") {
          if (cur.hasAttribute("data-markdown-root")) return true;
        } else if (cur.getAttribute("data-markdown-root") !== null) {
          return true;
        }
      }
      cur = cur.parentElement || cur.parentNode;
    }
    return false;
  }

  const FLOATING_PILL_EXCL_SEL = '.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]';

  function isProtectedForThemeNode(node) {
    if (!node || node.nodeType !== 1) return true;
    const id = node.id || "";
    if (id === HOST_ID || id === BG_ID || id === STYLE_ID) return true;
    if (teHasClass(node, "agy-overlay") || teHasClass(node, "agy-floating-composer-pill")) return true;
    if (typeof node.getAttribute === "function") {
      if (node.getAttribute(IGNORE_ATTR) === "1") return true;
      const tid = String(node.getAttribute("data-testid") || "");
      if (tid.startsWith("holiday-")) return true;
      if (tid === "aux-pane-floating-composer" && node.getAttribute("data-mode") === "collapsed") return true;
      const role = node.getAttribute("role");
      if (role && SHELL_SKIP_ROLES.has(role)) return true;
    }
    if (typeof node.closest === "function") {
      try {
        if (node.closest(FLOATING_PILL_EXCL_SEL)) return true;
        if (node.closest(PROTECTED_OVERLAY_SELECTOR)) return true;
      } catch (_e) {}
    }
    return false;
  }

  const REAL_COMPOSER_CTRL_SEL =
    '[data-testid="model-selector-trigger"], [data-testid="input-send-button"], [data-testid="send-button"], [data-testid="input-cancel-button"], [data-testid="cancel-invocation-button"], [data-testid="send-button-loading"], [data-testid="send-button-pending"], [data-tooltip-id="input-send-button-record-tooltip"]';

  function isRealChatComposer(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.id === "antigravity.agentSidePanelInputBox" || teHasClass(el, "surface-composer")) return true;
    if (typeof el.getAttribute === "function" && el.getAttribute("data-testid") === "composer") return true;
    if (teHasClass(el, "composer-container")) return true;
    if (typeof el.querySelector !== "function") return false;
    try {
      return Boolean(el.querySelector(REAL_COMPOSER_CTRL_SEL));
    } catch (_e) {
      return false;
    }
  }

  function isNonComposerCard(el, inp) {
    if (inp && teHasClass(inp, "font-mono")) return true;
    if (!el || typeof el.querySelectorAll !== "function") return false;
    try {
      const markers = el.querySelectorAll('[role="radiogroup"], input[type="radio"], pre, code');
      for (let i = 0; markers && i < markers.length; i += 1) {
        const m = markers[i];
        if (!m) continue;
        // Ignore inline <code>/<pre> pasted inside the rich editable input itself
        if (inp && (m === inp || (typeof inp.contains === "function" && inp.contains(m)))) continue;
        return true;
      }
    } catch (_e) {}
    return false;
  }

  function hasUntaggedComposerInDoc() {
    if (!doc || typeof doc.querySelectorAll !== "function") return false;
    try {
      const ctrls = doc.querySelectorAll(REAL_COMPOSER_CTRL_SEL);
      if (ctrls && ctrls.length > 0) {
        for (let i = 0; i < ctrls.length && i < 30; i += 1) {
          const ctrl = ctrls[i];
          if (!ctrl || isProtectedForThemeNode(ctrl)) continue;
          if (typeof ctrl.getBoundingClientRect === "function") {
            const r = ctrl.getBoundingClientRect();
            if (!r || r.width <= 4 || r.height <= 4) continue;
          }
          if (typeof ctrl.closest === "function" && !ctrl.closest('[data-rudex-theme-composer="1"]')) {
            return true;
          }
        }
        return false;
      }
      const inputs = doc.querySelectorAll('textarea, [contenteditable="true"]');
      for (let i = 0; inputs && i < inputs.length && i < 20; i += 1) {
        const inp = inputs[i];
        if (!inp || isProtectedForThemeNode(inp)) continue;
        if (teHasClass(inp, "inputarea") || teHasClass(inp, "ime-text-area") || teHasClass(inp, "font-mono")) continue;
        if (typeof inp.closest === "function" && !inp.closest('[data-rudex-theme-composer="1"]')) {
          return true;
        }
      }
    } catch (_e) {}
    return false;
  }

  /**
   * Ultra-fast (<0.3ms) synchronous composer annotator (Pass C1 + C2 + composer attribute writes + Send alignment).
   * Invoked directly inside the MutationObserver microtask BEFORE Chromium paints the frame so
   * switching chats, typing the first character, or sending a message NEVER flashes stock Antigravity layout.
   */
  function syncComposerPartsNow(rootTargetArg, vwArg, vhArg, opts) {
    const deferWrites = Boolean(opts && opts.deferWrites === true);
    const emptyRes = { composerEls: new Set(), composerInfos: [], compPartSet: new Set(), compDesiredAttrs: new Map(), commitWrites: null };
    if ((!wallpaperActive && !themeScanActive) || !doc || !win || typeof win.getComputedStyle !== "function" || isSyncingComposer) {
      return emptyRes;
    }
    if (typeof doc.querySelectorAll !== "function") return emptyRes;
    const rootTarget = rootTargetArg || (typeof doc.querySelector === "function" && doc.querySelector("#root, #app")) || doc.body;
    if (!rootTarget) return emptyRes;
    const vw = Number(vwArg || win.innerWidth) || 0;
    const vh = Number(vhArg || win.innerHeight) || 0;
    if (vw < 100 || vh < 100) return emptyRes;

    isSyncingComposer = true;
    const composerEls = new Set();
    const composerInfos = [];
    const compPartFixes = [];
    const compPartSet = new Set();
    const compDesiredAttrs = new Map();
    const compLayoutMeta = [];
    let commitWrites = null;

    try {
      const inputs = doc.querySelectorAll('textarea, [contenteditable="true"]');
      const maxComposerW = Math.max(vw, 1280);
      const maxComposerH = Math.max(480, Math.round(vh * 0.72));
      const breakComposerH = Math.max(540, Math.round(vh * 0.78));
      const rawCandidates = [];
      for (let i = 0; inputs && i < inputs.length && i < 20; i += 1) {
        const inp = inputs[i];
        if (!inp || isProtectedForThemeNode(inp)) continue;
        if (teHasClass(inp, "inputarea") || teHasClass(inp, "ime-text-area")) continue;
        if (typeof inp.getBoundingClientRect === "function") {
          const irCheck = inp.getBoundingClientRect();
          if (irCheck && (irCheck.width < 40 || irCheck.height < 14)) continue;
        }
        let best = null;
        let bestRect = null;
        // 1) Exact native Antigravity composer root (.surface-composer / #antigravity.agentSidePanelInputBox) ALWAYS wins
        //    so inner rounded wrappers (like Lexical's `<div class="w-full rounded-lg">`) can NEVER hijack the composer root.
        if (typeof inp.closest === "function") {
          let exactNative = null;
          try {
            exactNative = inp.closest('#antigravity\\.agentSidePanelInputBox, .surface-composer');
          } catch (_ce) {
            exactNative = inp.closest(".surface-composer");
          }
          if (
            exactNative &&
            exactNative !== doc.body &&
            exactNative !== rootTarget &&
            !(typeof exactNative.matches === "function" && exactNative.matches(FLOATING_PILL_EXCL_SEL)) &&
            !isProtectedForThemeNode(exactNative)
          ) {
            let containsChatFeed = false;
            try {
              containsChatFeed = typeof exactNative.querySelector === "function" && Boolean(exactNative.querySelector('[data-testid="agent-response"], [data-testid="user-message-content"]'));
            } catch (_e) {}
            if (!containsChatFeed) {
              const nr = typeof exactNative.getBoundingClientRect === "function" ? exactNative.getBoundingClientRect() : null;
              if (!nr || (nr.width >= 150 && nr.width <= maxComposerW && nr.height >= 36)) {
                best = exactNative;
                bestRect = nr;
              }
            }
          }
        }
        // 2) Heuristic ancestor walk for non-native / synthetic composer fixtures
        let cur = best ? null : inp.parentElement;
        let depth = 0;
        let bestIsFramedCard = false;
        while (cur && cur.nodeType === 1 && depth < 9) {
          if (cur === doc.body || cur === rootTarget || isProtectedForThemeNode(cur)) break;
          if (typeof cur.hasAttribute === "function") {
            if (cur.hasAttribute("data-side-panel-composer") || teHasClass(cur, "outer-subagent-footer")) break;
            const curTid = String(cur.getAttribute("data-testid") || "");
            if (curTid === "subagent-tab-composer" || curTid === "side-question-tab-composer") break;
          }
          if (typeof cur.querySelector === "function") {
            try {
              if (cur.querySelector('[data-testid="agent-response"], [data-testid="user-message-content"]')) break;
            } catch (_e) {}
            // Never climb into a shared dock wrapper containing another independent visible input (e.g. command-approval card + composer)
            let hasOtherInput = false;
            try {
              const nestedInps = typeof cur.querySelectorAll === "function" ? cur.querySelectorAll('textarea, [contenteditable="true"]') : null;
              for (let ni = 0; nestedInps && ni < nestedInps.length; ni += 1) {
                const other = nestedInps[ni];
                if (!other || other === inp || isProtectedForThemeNode(other)) continue;
                if (teHasClass(other, "inputarea") || teHasClass(other, "ime-text-area")) continue;
                if (
                  (typeof inp.contains === "function" && inp.contains(other)) ||
                  (typeof other.contains === "function" && other.contains(inp))
                ) {
                  continue;
                }
                if (typeof other.getBoundingClientRect === "function") {
                  const or = other.getBoundingClientRect();
                  if (!or || or.width < 40 || or.height < 14) continue;
                }
                hasOtherInput = true;
                break;
              }
            } catch (_e) {}
            if (hasOtherInput) break;
          }
          if (typeof cur.getBoundingClientRect === "function") {
            const cr = cur.getBoundingClientRect();
            const alreadyComposer = typeof cur.hasAttribute === "function" && cur.hasAttribute("data-rudex-theme-composer");
            if (!alreadyComposer && cr && cr.height > breakComposerH) break;
            const isInnerPart = typeof cur.hasAttribute === "function" && cur.hasAttribute("data-rudex-comp-input-row");
            const isExactNativeComposer =
              cur.id === "antigravity.agentSidePanelInputBox" ||
              teHasClass(cur, "surface-composer");
            if (!isInnerPart && cr && cr.width >= 150 && cr.width <= maxComposerW && cr.height >= 36 && (alreadyComposer || isExactNativeComposer || cr.height <= maxComposerH)) {
              const isSemanticComposer =
                isExactNativeComposer ||
                String(cur.tagName || "").toUpperCase() === "FORM" ||
                (typeof cur.getAttribute === "function" && cur.getAttribute("data-testid") === "composer") ||
                teHasClass(cur, "composer-container");
              const ccs = win.getComputedStyle(cur);
              const bTop = ccs && ccs.borderTopWidth ? parseFloat(ccs.borderTopWidth) : 0;
              const bBot = ccs && ccs.borderBottomWidth ? parseFloat(ccs.borderBottomWidth) : 0;
              const bLeft = ccs && ccs.borderLeftWidth ? parseFloat(ccs.borderLeftWidth) : 0;
              const hasBorder = bTop > 0 && teParseBgAlpha(ccs.borderTopColor) >= 0.04;
              const radiusPx = ccs && ccs.borderTopLeftRadius ? parseFloat(ccs.borderTopLeftRadius) : 0;
              // Only treat a framed box as a complete composer card if it actually contains composer buttons/controls
              // (so a buttonless rounded wrapper around the editor like `rounded-lg` never stops the walk early).
              const curHasButtons = typeof cur.querySelector === "function" && Boolean(cur.querySelector('button, [role="button"]'));
              const isFramedCard = curHasButtons && ((Number.isFinite(radiusPx) && radiusPx >= 6) || (hasBorder && bBot > 0 && bLeft > 0));
              if (
                bestIsFramedCard &&
                !isExactNativeComposer &&
                !isSemanticComposer &&
                !alreadyComposer &&
                (!Number.isFinite(radiusPx) || radiusPx < 2) &&
                (bBot === 0 || (bestRect && cr.width > bestRect.width + 48))
              ) {
                break;
              }
              if (alreadyComposer || isSemanticComposer || hasComputedBgFill(ccs) || hasBorder || (Number.isFinite(radiusPx) && radiusPx >= 8)) {
                best = cur;
                bestRect = cr;
                if (isFramedCard) bestIsFramedCard = true;
                if (isExactNativeComposer) break;
              }
            }
          }
          cur = cur.parentElement;
          depth += 1;
        }
        if (best) {
          rawCandidates.push({ el: best, rect: bestRect, inp });
        }
      }

      let hasDocComposerCtrl = false;
      try {
        hasDocComposerCtrl = typeof doc.querySelector === "function" && Boolean(doc.querySelector(REAL_COMPOSER_CTRL_SEL));
      } catch (_e) {}
      for (let ci = 0; ci < rawCandidates.length; ci += 1) {
        const cand = rawCandidates[ci];
        const ok = hasDocComposerCtrl
          ? isRealChatComposer(cand.el)
          : !isNonComposerCard(cand.el, cand.inp);
        if (ok) {
          composerEls.add(cand.el);
          composerInfos.push(cand);
        }
      }

      // Pass C2: Semantic annotation of composer sub-parts (input row, bottom toolbar, +, mic, voice, mode, send)
      const isHardProtectedComposerOverlay = (el) => {
        if (!el || el.nodeType !== 1) return true;
        if (isProtectedForThemeNode(el)) return true;
        if (typeof el.getAttribute === "function") {
          if (el.getAttribute("data-rudex-voice-memo-bar") === "1") return true;
          if (el.hasAttribute && el.hasAttribute("data-rudex-autumn-overlay")) return true;
          if (el.getAttribute("data-rudex-autumn-overlay")) return true;
          const tid = String(el.getAttribute("data-testid") || "");
          if (tid.startsWith("holiday-")) return true;
        }
        if (typeof el.closest === "function") {
          try {
            if (el.closest('[data-testid="holiday-snow-overlay"], [data-testid="holiday-frost-overlay"], [data-rudex-autumn-overlay], [data-rudex-voice-memo-bar="1"], div[data-no-scroll-jump]')) {
              return true;
            }
          } catch (_e) {}
        }
        return false;
      };
      const isComposerOverlayNode = (el, keepA, keepB) => {
        if (isHardProtectedComposerOverlay(el)) return true;
        if (keepA && (el === keepA || (typeof el.contains === "function" && el.contains(keepA)))) return false;
        if (keepB && (el === keepB || (typeof el.contains === "function" && el.contains(keepB)))) return false;
        const cls = typeof el.className === "string" ? el.className : "";
        const hasTxt = Boolean(String(el.textContent || "").trim());
        if (!hasTxt && /\binset-0\b/.test(cls) && (/\bpointer-events-none\b/.test(cls) || (typeof el.getAttribute === "function" && el.getAttribute("aria-hidden") === "true"))) {
          return true;
        }
        return false;
      };
      const markCompPart = (el, attr, val) => {
        if (!el || el.nodeType !== 1 || isHardProtectedComposerOverlay(el)) return;
        compPartSet.add(el);
        if (!compDesiredAttrs.has(el)) compDesiredAttrs.set(el, new Set());
        compDesiredAttrs.get(el).add(attr);
        compPartFixes.push({ el, attr, val: val !== undefined ? String(val) : "1" });
      };
      const directChildUnder = (ancestor, node) => {
        let p = node;
        while (p && p.parentElement && p.parentElement !== ancestor) {
          p = p.parentElement;
        }
        return p && p.parentElement === ancestor ? p : null;
      };
      const findLcaInside = (root, a, b) => {
        if (!root || !a || !b) return null;
        const chainA = new Set();
        let p = a;
        while (p && p !== root.parentElement) {
          chainA.add(p);
          if (p === root) break;
          p = p.parentElement;
        }
        let q = b;
        while (q && q !== root.parentElement) {
          if (chainA.has(q)) return q;
          if (q === root) break;
          q = q.parentElement;
        }
        return root;
      };

      for (let ci = 0; ci < composerInfos.length; ci += 1) {
        const info = composerInfos[ci];
        const comp = info.el;
        const inp = info.inp;
        if (!comp || !inp || typeof comp.querySelectorAll !== "function") continue;
        const modelTrig = comp.querySelector('[data-testid="model-selector-trigger"]');
        const allBtns = Array.from(comp.querySelectorAll('button, [role="button"]')).filter((b) => {
          if (!b || b === inp || isHardProtectedComposerOverlay(b)) return false;
          if (typeof b.getBoundingClientRect !== "function") return true;
          const r = b.getBoundingClientRect();
          return r && r.width > 4 && r.height > 4;
        });
        let anchorBtn = modelTrig || null;
        if (!anchorBtn && allBtns.length > 0) {
          let bestB = null;
          let bestTop = -Infinity;
          let bestNonSendB = null;
          let bestNonSendTop = -Infinity;
          for (let bi = 0; bi < allBtns.length; bi += 1) {
            const b = allBtns[bi];
            const br = typeof b.getBoundingClientRect === "function" ? b.getBoundingClientRect() : null;
            const topVal = br ? br.top : 0;
            const bTid = String((b && b.getAttribute && b.getAttribute("data-testid")) || "").toLowerCase();
            const isSendCand = Boolean(
              (b && b.getAttribute && b.getAttribute("data-rudex-comp-send") === "1") ||
              bTid === "send-button" ||
              bTid === "send-button-loading" ||
              bTid === "input-cancel-button" ||
              bTid === "cancel-invocation-button"
            );
            if (!isSendCand && topVal >= bestNonSendTop) {
              bestNonSendTop = topVal;
              bestNonSendB = b;
            }
            if (topVal >= bestTop) {
              bestTop = topVal;
              bestB = b;
            }
          }
          anchorBtn = bestNonSendB || bestB;
        }
        if (!anchorBtn) continue;

        const stack = findLcaInside(comp, inp, anchorBtn);
        if (!stack) continue;
        const inputRow = directChildUnder(stack, inp);
        const toolbar = directChildUnder(stack, anchorBtn);
        if (!inputRow || !toolbar || inputRow === toolbar) continue;

        let stackAnc = stack;
        while (stackAnc && stackAnc !== comp && comp.contains(stackAnc)) {
          markCompPart(stackAnc, "data-rudex-comp-stack");
          stackAnc = stackAnc.parentElement;
        }
        markCompPart(inputRow, "data-rudex-comp-input-row");
        markCompPart(toolbar, "data-rudex-comp-toolbar");

        if (inp !== inputRow) {
          markCompPart(inp, "data-rudex-comp-editor");
          const editorWrapSet = new Set();
          let ew = inp.parentElement;
          let editorBranchChild = inp;
          while (ew && ew !== inputRow && inputRow.contains(ew)) {
            markCompPart(ew, "data-rudex-comp-editor-wrap");
            editorWrapSet.add(ew);
            editorBranchChild = ew;
            ew = ew.parentElement;
          }
          const placeholderSet = new Set();
          if (typeof inputRow.querySelectorAll === "function") {
            const innerNodes = Array.from(inputRow.querySelectorAll("div, span, p"));
            for (let pi = 0; pi < innerNodes.length && pi < 48; pi += 1) {
              const el = innerNodes[pi];
              if (!el || el === inp || editorWrapSet.has(el)) continue;
              if (typeof el.contains === "function" && (el.contains(inp) || (typeof inp.contains === "function" && inp.contains(el)))) continue;
              let insidePh = false;
              let pp = el.parentElement;
              while (pp && pp !== inputRow) {
                if (placeholderSet.has(pp)) {
                  insidePh = true;
                  break;
                }
                pp = pp.parentElement;
              }
              if (insidePh) {
                markCompPart(el, "data-rudex-comp-placeholder-inner");
                continue;
              }
              if (typeof el.querySelector === "function" && el.querySelector('button, [role="button"], input, textarea, img, video, svg, canvas, a')) {
                continue;
              }
              const eTxt = String(el.textContent || "").trim();
              if (!eTxt) continue;
              const eCls = typeof el.className === "string" ? el.className : "";
              if (/\b(?:sr-only|visually-hidden|hidden)\b/i.test(eCls)) continue;
              const ecs = typeof win.getComputedStyle === "function" ? win.getComputedStyle(el) : null;
              if (ecs && (ecs.display === "none" || ecs.visibility === "hidden" || ecs.opacity === "0")) continue;
              if (typeof el.getBoundingClientRect === "function") {
                const er = el.getBoundingClientRect();
                if (er && er.width > 0 && er.height > 0 && (er.width <= 2 || er.height <= 2)) continue;
              }
              const eTid = typeof el.getAttribute === "function" ? String(el.getAttribute("data-testid") || "") : "";
              const isPlaceholderCand =
                (ecs && (ecs.pointerEvents === "none" || ecs.position === "absolute")) ||
                /\b(?:pointer-events-none|absolute|placeholder)\b/i.test(eCls + " " + eTid) ||
                (typeof el.getAttribute === "function" && el.getAttribute("aria-hidden") === "true");
              if (isPlaceholderCand) {
                placeholderSet.add(el);
                let inWrap = false;
                let anc = el.parentElement;
                while (anc && anc !== inputRow) {
                  if (editorWrapSet.has(anc)) {
                    inWrap = true;
                    break;
                  }
                  anc = anc.parentElement;
                }
                markCompPart(el, "data-rudex-comp-placeholder", inWrap ? "wrap" : "row");
              }
            }
          }
          if (inputRow.children && inputRow.children.length > 1) {
            let seenEditorBranch = false;
            for (let si = 0; si < inputRow.children.length; si += 1) {
              const ch = inputRow.children[si];
              if (!ch || ch === editorBranchChild) {
                seenEditorBranch = true;
                continue;
              }
              if (placeholderSet.has(ch) || isComposerOverlayNode(ch, inp, anchorBtn)) continue;
              const hasMediaOrCtrl = typeof ch.querySelector === "function" && Boolean(ch.querySelector('button, [role="button"], img, video, svg, canvas, input, textarea'));
              const chTxt = String(ch.textContent || "").trim();
              if (!hasMediaOrCtrl && !chTxt) {
                markCompPart(ch, "data-rudex-comp-empty-slot");
              } else if (!seenEditorBranch) {
                markCompPart(ch, "data-rudex-comp-attach-row");
              }
            }
          }
        }

        // Normalize tight composer footer wrapper chain (depth-independent across New Chat vs Started Chat -> 0px vertical jump!)
        const dockChain = [];
        let dockAnc = comp.parentElement;
        let dockDepth = 0;
        const maxDockH = Math.max(260, Math.round(vh * 0.42));
        while (dockAnc && dockAnc.nodeType === 1 && dockDepth < 4) {
          if (dockAnc === doc.body || dockAnc === rootTarget || isProtectedForThemeNode(dockAnc)) break;
          const aTag = String(dockAnc.tagName || "").toUpperCase();
          if (aTag === "MAIN" || aTag === "BODY" || aTag === "HTML" || aTag === "ASIDE" || aTag === "HEADER" || aTag === "NAV") break;
          if (typeof dockAnc.getAttribute === "function" && dockAnc.getAttribute("data-rudex-bg-shell") === "1") break;
          const aCls = typeof dockAnc.className === "string" ? dockAnc.className : "";
          if (/\b(?:my-auto|m-auto|justify-center)\b/.test(aCls)) break;
          if (typeof dockAnc.querySelector === "function") {
            try {
              if (dockAnc.querySelector('[data-testid="agent-response"], [data-testid="user-message-content"], [data-markdown-root], h1, h2')) break;
            } catch (_e) {}
          }
          if (typeof dockAnc.getBoundingClientRect === "function") {
            const ar = dockAnc.getBoundingClientRect();
            if (ar && ar.height > maxDockH) break;
          }
          dockChain.push(dockAnc);
          dockAnc = dockAnc.parentElement;
          dockDepth += 1;
        }
        if (dockChain.length > 0) {
          for (let di = 0; di < dockChain.length - 1; di += 1) {
            markCompPart(dockChain[di], "data-rudex-comp-wrap");
          }
          markCompPart(dockChain[dockChain.length - 1], "data-rudex-comp-dock");
        }

        let branchChild = inputRow;
        let lvl = stack;
        while (lvl && (lvl === comp || comp.contains(lvl))) {
          if (lvl.children && lvl.children.length > 1) {
            let passedBranch = false;
            for (let si = 0; si < lvl.children.length; si += 1) {
              const ch = lvl.children[si];
              if (ch === branchChild) {
                passedBranch = true;
                continue;
              }
              if (!ch || ch === toolbar || ch === inputRow || isComposerOverlayNode(ch, inp, anchorBtn)) continue;
              const chHasMediaOrCtrl = typeof ch.querySelector === "function" && Boolean(ch.querySelector('button, [role="button"], a, img, video, svg, canvas, input, select'));
              const chTxt = String(ch.textContent || "").trim();
              const chCs = typeof win.getComputedStyle === "function" ? win.getComputedStyle(ch) : null;
              const chRect = typeof ch.getBoundingClientRect === "function" ? ch.getBoundingClientRect() : null;
              const chHidden = Boolean(
                (chCs && (chCs.display === "none" || chCs.visibility === "hidden")) ||
                (chRect && chRect.width > 0 && chRect.height > 0 && chRect.height <= 2)
              );
              if (chHidden || (!chTxt && !chHasMediaOrCtrl)) {
                markCompPart(ch, "data-rudex-comp-empty-slot");
              } else if (!passedBranch) {
                markCompPart(ch, "data-rudex-comp-top-row");
              }
            }
          }
          if (lvl === comp) break;
          branchChild = lvl;
          lvl = lvl.parentElement;
        }

        const barBtns = Array.from(toolbar.querySelectorAll('button, [role="button"]')).filter((b) => {
          if (!b || isHardProtectedComposerOverlay(b)) return false;
          if (typeof b.getAttribute === "function") {
            const tid = String(b.getAttribute("data-testid") || "");
            if (tid === "send-button" || tid === "send-button-loading" || tid === "input-cancel-button" || tid === "cancel-invocation-button" || teHasClass(b, "agy-send-button")) {
              return true;
            }
          }
          if (typeof b.getBoundingClientRect !== "function") return true;
          const r = b.getBoundingClientRect();
          return r && r.width > 4 && r.height > 4;
        });

        const getBtnMeta = (b) => {
          const tid = String((b && b.getAttribute && b.getAttribute("data-testid")) || "").toLowerCase();
          const al = String((b && b.getAttribute && (b.getAttribute("aria-label") || b.getAttribute("title"))) || "").toLowerCase();
          const txt = String((b && b.textContent) || "").trim();
          const cls = typeof (b && b.className) === "string" ? b.className : "";
          return { tid, al, txt, cls };
        };
        const isContextIndicatorBtn = (_b, meta) => meta.tid === "context-usage-indicator";
        const isPlusLabel = (meta) =>
          meta.tid !== "context-usage-indicator" &&
          (meta.txt === "+" || /attach|add\s*context|upload|добав[а-яё]*\s*контекст|файл|прикреп|добав/i.test(meta.tid + " " + meta.al));
        const isVoiceModeLabel = (meta) => /voice\s*mode|live\s*voice|talk|conversation|audio\s*mode|end\s+voice|start\s+voice\s+mode|голосов[а-яё]*\s*режим|разговор|живой\s*голос/i.test(meta.tid + " " + meta.al);
        const isSendActionLabel = (meta) => /\b(?:send|submit|queue|enqueue)\b|отправ|очеред/i.test(meta.tid + " " + meta.al);
        const isMicLabel = (meta) =>
          !isVoiceModeLabel(meta) &&
          !isSendActionLabel(meta) &&
          /mic|dictat|voice\s*record|record\s+voice|voice\s*memo|speech|transcrib|(?:start|stop|cancel|toggle)\s+(?:voice\s+)?record|(?:mute|unmute|switch)\s+mic|микроф|диктов|запис[а-яё]*\s*голос|голосов[а-яё]*\s*(?:ввод|сообщ|замет)|распознав|(?:начать|остановить|отменить|переключить)\s+запис/i.test(meta.tid + " " + meta.al + " " + meta.txt);
        const isExplicitAgentCancel = (b, meta) => {
          if (!b) return false;
          const tid = meta.tid;
          if (tid === "input-cancel-button" || tid === "cancel-invocation-button") return true;
          return /(?:stop|cancel)\s+(?:generat|agent|exec|stream|respond|invoc|send|task)|(?:останов|отмен|прерв)[а-яё]*\s+(?:генерац|агент|выполнен|ответ|отправ|задач)/i.test(tid + " " + meta.al);
        };
        const isRecordingActiveBtn = (b, meta) => {
          if (!b) return false;
          if (isSendActionLabel(meta)) return false;
          const ga = typeof b.getAttribute === "function" ? (k) => String(b.getAttribute(k) || "").toLowerCase() : () => "";
          if (ga("aria-pressed") === "true" || ga("data-recording") === "true") return true;
          const st = ga("data-state");
          if (st === "recording" || st === "listening") return true;
          const combined = meta.tid + " " + meta.al + " " + meta.txt;
          if (/stop\s+(?:voice\s+)?record|cancel\s+record|stop\s+transcrib|end\s+voice|listening|recording|останов[а-яё]*\s+запис|отмен[а-яё]*\s+запис|останов[а-яё]*\s+распознав|заверш[а-яё]*\s+голосов|слуша/i.test(combined)) {
            return true;
          }
          if (/\b(?:bg-red-|text-red-|bg-rose-|text-rose-|bg-destructive|text-destructive|animate-pulse|animate-ping)/i.test(meta.cls) && !isExplicitAgentCancel(b, meta)) {
            return true;
          }
          if (typeof b.querySelector === "function" && b.querySelector("canvas")) return true;
          if (/^\d{1,2}:\d{2}$/.test(meta.txt)) return true;
          return false;
        };
        const isExplicitSend = (b, meta) => {
          if (!b || b === modelTrig || isContextIndicatorBtn(b, meta)) return false;
          if (isExplicitAgentCancel(b, meta)) return true;
          if (teHasClass(b, "agy-send-button") || meta.tid === "send-button" || meta.tid === "send-button-loading" || meta.tid === "send-button-pending") return true;
          if (isSendActionLabel(meta) && !isPlusLabel(meta) && !isVoiceModeLabel(meta)) return true;
          if (isPlusLabel(meta) || isMicLabel(meta) || isVoiceModeLabel(meta) || isRecordingActiveBtn(b, meta)) return false;
          if (b.getAttribute && String(b.getAttribute("type") || "").toLowerCase() === "submit") return true;
          if (teHasClass(b, "bg-primary") && meta.txt.length <= 2) return true;
          return false;
        };

        let sendBtn = null;
        for (let bi = 0; bi < barBtns.length; bi += 1) {
          const b = barBtns[bi];
          const meta = getBtnMeta(b);
          if (isExplicitSend(b, meta)) {
            sendBtn = b;
            if (isExplicitAgentCancel(b, meta)) break;
          }
        }
        if (sendBtn) markCompPart(sendBtn, "data-rudex-comp-send");

        const modelIdx = modelTrig ? barBtns.indexOf(modelTrig) : -1;
        let plusBtn = null;
        let ctxIndicatorBtn = null;
        const micEntries = [];
        let modeBtn = null;
        const voiceEntries = [];

        for (let bi = 0; bi < barBtns.length; bi += 1) {
          const b = barBtns[bi];
          if (b === sendBtn || b === modelTrig) continue;
          if (typeof b.getAttribute === "function" && b.getAttribute("data-rudex-inline-tools") === "1") continue;
          const meta = getBtnMeta(b);
          if (isContextIndicatorBtn(b, meta)) {
            if (!ctxIndicatorBtn) ctxIndicatorBtn = b;
            continue;
          }
          const br = typeof b.getBoundingClientRect === "function" ? b.getBoundingClientRect() : null;
          const txt = meta.txt;
          const isBeforeModel = modelIdx >= 0 ? bi < modelIdx : bi === 0;
          const isRecAct = isRecordingActiveBtn(b, meta);

          if (!plusBtn && !isRecAct && !isMicLabel(meta) && !isVoiceModeLabel(meta) && (isPlusLabel(meta) || (isBeforeModel && !txt && (!br || br.width <= 44)))) {
            plusBtn = b;
            continue;
          }
          if (isMicLabel(meta) || isRecAct) {
            if (isVoiceModeLabel(meta)) {
              voiceEntries.push({ btn: b, active: isRecAct });
            } else {
              micEntries.push({ btn: b, active: isRecAct });
            }
            continue;
          }
          if (isVoiceModeLabel(meta)) {
            voiceEntries.push({ btn: b, active: isRecAct });
            continue;
          }
          if (!modeBtn && txt.length >= 2 && txt.length <= 28 && !/^\d{1,2}:\d{2}$/.test(txt)) {
            modeBtn = b;
            continue;
          }
          if (!txt) {
            if (teHasClass(b, "agy-send-button") || meta.tid === "send-button" || meta.tid === "send-button-loading" || meta.tid === "input-cancel-button") {
              continue;
            }
            const isWhiteCircle = teHasClass(b, "bg-white") || teHasClass(b, "dark:bg-white");
            if (!isWhiteCircle && micEntries.length === 0) {
              micEntries.push({ btn: b, active: false });
            } else {
              voiceEntries.push({ btn: b, active: false });
            }
          }
        }
        const getAtomicSlot = (btn) => {
          if (!btn) return null;
          let slot = btn;
          let p = btn.parentElement;
          const btnTxt = String(btn.textContent || "").trim();
          while (p && p !== toolbar && toolbar.contains(p)) {
            const subBtns = typeof p.querySelectorAll === "function" ? p.querySelectorAll('button, [role="button"]') : null;
            if (!subBtns || subBtns.length !== 1) break;
            // Never swallow a multi-child toolbar cluster containing non-button chips (e.g. Subagent badge alongside `+`)
            const pTxt = String(p.textContent || "").trim();
            if (pTxt !== btnTxt) break;
            let hasOtherVisibleChild = false;
            if (p.children && p.children.length > 1) {
              for (let ci = 0; ci < p.children.length; ci += 1) {
                const ch = p.children[ci];
                if (!ch || ch === slot || (typeof ch.contains === "function" && ch.contains(slot))) continue;
                const tag = String(ch.tagName || "").toUpperCase();
                if (tag === "INPUT" || tag === "STYLE" || tag === "SCRIPT" || tag === "SVG" || tag === "PATH") continue;
                hasOtherVisibleChild = true;
                break;
              }
            }
            if (hasOtherVisibleChild) break;
            slot = p;
            p = p.parentElement;
          }
          return slot;
        };

        const plusSlot = getAtomicSlot(plusBtn);
        const micSlots = micEntries.map((e) => ({ slot: getAtomicSlot(e.btn), btn: e.btn, active: e.active })).filter((e) => e.slot);
        const modeSlot = getAtomicSlot(modeBtn);
        const modelSlot = getAtomicSlot(modelTrig);
        const voiceSlots = voiceEntries.map((e) => ({ slot: getAtomicSlot(e.btn), btn: e.btn, active: e.active })).filter((e) => e.slot);

        if (plusSlot) markCompPart(plusSlot, "data-rudex-comp-plus");
        for (let mi = 0; mi < micSlots.length; mi += 1) {
          markCompPart(micSlots[mi].slot, "data-rudex-comp-mic");
          if (micSlots[mi].active) {
            markCompPart(micSlots[mi].slot, "data-rudex-comp-mic-active");
            if (micSlots[mi].btn !== micSlots[mi].slot) markCompPart(micSlots[mi].btn, "data-rudex-comp-mic-active");
          }
        }
        if (modeSlot) markCompPart(modeSlot, "data-rudex-comp-mode");
        if (modelSlot && modelSlot !== modelTrig) markCompPart(modelSlot, "data-rudex-comp-model");
        for (let vi = 0; vi < voiceSlots.length; vi += 1) {
          markCompPart(voiceSlots[vi].slot, "data-rudex-comp-voice");
          if (voiceSlots[vi].active) {
            markCompPart(voiceSlots[vi].slot, "data-rudex-comp-mic-active");
            if (voiceSlots[vi].btn !== voiceSlots[vi].slot) markCompPart(voiceSlots[vi].btn, "data-rudex-comp-mic-active");
          }
        }

        const slotAnchors = [plusSlot, ...micSlots.map((m) => m.slot), modeSlot, modelSlot, ...voiceSlots.map((v) => v.slot)].filter(Boolean);
        for (let ki = 0; ki < slotAnchors.length; ki += 1) {
          let p = slotAnchors[ki].parentElement;
          while (p && p !== toolbar && toolbar.contains(p)) {
            markCompPart(p, "data-rudex-comp-group");
            p = p.parentElement;
          }
        }
        if (sendBtn) {
          let p = sendBtn.parentElement;
          while (p && p !== toolbar && toolbar.contains(p)) {
            markCompPart(p, "data-rudex-comp-group");
            p = p.parentElement;
          }
        }
        if (ctxIndicatorBtn) {
          let p = ctxIndicatorBtn.parentElement;
          while (p && p !== toolbar && toolbar.contains(p)) {
            markCompPart(p, "data-rudex-comp-group");
            p = p.parentElement;
          }
        }

        compLayoutMeta.push({ comp, inputRow, sendBtn, inp });
      }

      const applyComposerMutations = () => {
        if (isSyncingComposer) return;
        isSyncingComposer = true;
        try {
      // Apply composer root tags & sub-part tags BEFORE measuring --rudex-cc-send-top so Frame #1 is 100% aligned!
      for (const compEl of composerEls) {
        setExclusiveShellAttr(compEl, "data-rudex-theme-composer");
      }
      const prevComps = doc.querySelectorAll('[data-rudex-theme-composer="1"]');
      for (let i = 0; prevComps && i < prevComps.length; i += 1) {
        const pc = prevComps[i];
        if (pc && !composerEls.has(pc)) {
          if (pc.style && typeof pc.style.removeProperty === "function") {
            isWritingInternalStyle = true;
            try {
              pc.style.removeProperty("--rudex-cc-send-top");
              pc.style.removeProperty("--rudex-snow-y");
              pc.style.removeProperty("--rudex-snow-left");
              pc.style.removeProperty("--rudex-snow-w");
              pc.style.removeProperty("--rudex-frost-top");
              pc.style.removeProperty("--rudex-frost-left");
              pc.style.removeProperty("--rudex-frost-w");
              pc.style.removeProperty("--rudex-frost-h");
            } finally { isWritingInternalStyle = false; }
          }
          if (typeof pc.removeAttribute === "function") pc.removeAttribute("data-rudex-theme-composer");
        }
      }
      const prevCompParts = doc.querySelectorAll(
        "[data-rudex-comp-wrap], [data-rudex-comp-dock], [data-rudex-comp-stack], [data-rudex-comp-top-row], [data-rudex-comp-input-row], [data-rudex-comp-editor], [data-rudex-comp-editor-wrap], [data-rudex-comp-placeholder], [data-rudex-comp-placeholder-inner], [data-rudex-comp-attach-row], [data-rudex-comp-empty-slot], [data-rudex-comp-toolbar], [data-rudex-comp-group], [data-rudex-comp-plus], [data-rudex-comp-mic], [data-rudex-comp-mic-active], [data-rudex-comp-voice], [data-rudex-comp-model], [data-rudex-comp-mode], [data-rudex-comp-send]"
      );
      for (let i = 0; prevCompParts && i < prevCompParts.length; i += 1) {
        const pc = prevCompParts[i];
        if (!pc || typeof pc.removeAttribute !== "function") continue;
        const desired = compDesiredAttrs.get(pc);
        for (let a = 0; a < COMP_PART_ATTRS.length; a += 1) {
          const attrName = COMP_PART_ATTRS[a];
          if (pc.hasAttribute(attrName) && (!desired || !desired.has(attrName))) {
            pc.removeAttribute(attrName);
          }
        }
      }
      for (let i = 0; i < compPartFixes.length; i += 1) {
        const cf = compPartFixes[i];
        if (cf && cf.el && typeof cf.el.setAttribute === "function" && cf.el.getAttribute(cf.attr) !== cf.val) {
          cf.el.setAttribute(cf.attr, cf.val);
        }
      }

      // Compute & apply exact Send arrow & Snow/Frost vertical offsets AFTER styled attributes are in place
      const alignedComps = [];
      for (let i = 0; i < compLayoutMeta.length; i += 1) {
        const lm = compLayoutMeta[i];
        const activeCompStyle = (currentConfig && currentConfig.uiStyle && currentConfig.uiStyle.composer) || "antigravity";
        if (activeCompStyle === "claude-code") {
          const topPx = computeCcSendTopPx(lm.comp, lm.inputRow, lm.sendBtn, lm.inp);
          if (topPx !== null) {
            applyCompSendTop(lm.comp, topPx);
          }
          if (lm.comp && lm.inputRow) {
            alignedComps.push(lm.comp);
          }
        } else if (lm.comp && lm.comp.style && typeof lm.comp.style.removeProperty === "function" && lm.comp.style.getPropertyValue("--rudex-cc-send-top")) {
          isWritingInternalStyle = true;
          try { lm.comp.style.removeProperty("--rudex-cc-send-top"); } finally { isWritingInternalStyle = false; }
        }
        syncComposerSnowFrostVars(lm.comp, lm.inputRow);
      }
      const composerList = Array.from(composerEls);
      lastComposerAnchors = composerList;
      syncSecondaryComposerSnow(composerList);
      syncObservedComposerResize(composerList);
      healNarrowPaneScrollTrap(composerList);
      // Tag transparent overlay <input> elements (e.g. built-in Electron browser omnibox layered over formatted URL display)
      // so theme text-color rules never double-render text on top of the visual overlay.
      try {
        const allInputs = doc.querySelectorAll("input");
        for (let i = 0; allInputs && i < allInputs.length && i < 80; i += 1) {
          const inp = allInputs[i];
          if (!inp || isProtectedForThemeNode(inp)) continue;
          const inpType = typeof inp.getAttribute === "function" ? String(inp.getAttribute("type") || "").toLowerCase() : "";
          if (inpType === "checkbox" || inpType === "radio" || inpType === "range" || inpType === "hidden" || inpType === "file" || inpType === "button" || inpType === "submit") {
            continue;
          }
          const cls = typeof inp.className === "string" ? inp.className : "";
          const styleAttr = typeof inp.getAttribute === "function" ? String(inp.getAttribute("style") || "") : "";
          let isTransp = /(?:^|\s)(?:[a-z0-9_-]+:)*text-(?:transparent|[\w-]+\/0)(?=\s|$)/i.test(cls)
            || /(?:^|\s)(?:[a-z0-9_-]+:)*opacity-0(?=\s|$)/i.test(cls)
            || /color\s*:\s*transparent/i.test(styleAttr);
          if (!isTransp && inp.parentElement && inp.parentElement.children) {
            const rawVal = String(inp.value || "").trim();
            if (rawVal.length >= 4) {
              const sibs = inp.parentElement.children;
              for (let si = 0; si < sibs.length && si < 12; si += 1) {
                const sib = sibs[si];
                if (!sib || sib === inp) continue;
                const sTag = String(sib.tagName || "").toUpperCase();
                if (sTag !== "DIV" && sTag !== "SPAN") continue;
                const sCls = typeof sib.className === "string" ? sib.className : "";
                const sAriaHidden = typeof sib.getAttribute === "function" && sib.getAttribute("aria-hidden") === "true";
                const sStyle = typeof sib.getAttribute === "function" ? String(sib.getAttribute("style") || "") : "";
                const isOverlay = sAriaHidden
                  || /\b(?:pointer-events-none|absolute)\b/.test(sCls)
                  || /pointer-events\s*:\s*none|position\s*:\s*absolute/i.test(sStyle);
                if (!isOverlay) continue;
                const sTxt = String(sib.textContent || "").trim();
                // Require substantial overlap (>=4 chars and >=40% of value length) so tiny shortcut badges (e.g. "K") never false-match
                const minLen = Math.max(4, Math.ceil(rawVal.length * 0.4));
                if (sTxt.length >= minLen && (sTxt === rawVal || rawVal.includes(sTxt) || sTxt.includes(rawVal))) {
                  isTransp = true;
                  break;
                }
              }
            }
          }
          if (isTransp) {
            if (typeof inp.getAttribute !== "function" || inp.getAttribute("data-rudex-transparent-input") !== "1") {
              if (typeof inp.setAttribute === "function") inp.setAttribute("data-rudex-transparent-input", "1");
            }
          } else if (typeof inp.hasAttribute === "function" && inp.hasAttribute("data-rudex-transparent-input")) {
            inp.removeAttribute("data-rudex-transparent-input");
          }
        }
      } catch (_e) {}
      if (seasonalActive && autumnEngine && typeof autumnEngine.syncAnchors === "function") {
        const prevWriting = isWritingInternalStyle;
        isWritingInternalStyle = true;
        try {
          autumnEngine.syncAnchors();
        } catch (_ae) {
        } finally {
          isWritingInternalStyle = prevWriting;
        }
      }
      if (activeHiddenSelectors.length > 0) {
        syncHiddenShieldNodes();
      }

      if (alignedComps.length > 0 && win && typeof win.requestAnimationFrame === "function") {
        if (sendAlignRafId && typeof win.cancelAnimationFrame === "function") {
          try { win.cancelAnimationFrame(sendAlignRafId); } catch (_e) {}
        }
        sendAlignRafId = win.requestAnimationFrame(() => {
          sendAlignRafId = 0;
          if (!wallpaperActive && !themeScanActive) return;
          for (let i = 0; i < alignedComps.length; i += 1) {
            const comp = alignedComps[i];
            if (!comp || typeof comp.querySelector !== "function") continue;
            const inRow = comp.querySelector('[data-rudex-comp-input-row="1"]');
            if (!inRow) continue;
            const sendEl = comp.querySelector('[data-rudex-comp-send="1"]');
            const topPx = computeCcSendTopPx(comp, inRow, sendEl, null);
            if (topPx !== null) applyCompSendTop(comp, topPx);
            syncComposerSnowFrostVars(comp, inRow);
          }
        });
      }
        } catch (_cwErr) {
        } finally {
          isSyncingComposer = false;
        }
      };
      if (deferWrites) {
        commitWrites = applyComposerMutations;
      } else {
        isSyncingComposer = false;
        applyComposerMutations();
      }
    } catch (_e) {
    } finally {
      isSyncingComposer = false;
    }
    return { composerEls, composerInfos, compPartSet, compDesiredAttrs, commitWrites };
  }

  function scanWallpaperShells() {
    if (emptyRespWatchActive || wallpaperActive || themeScanActive) {
      syncEmptyAgentResponsesNow();
    }
    if ((!wallpaperActive && !themeScanActive) || !doc || doc.hidden === true || !win || typeof win.getComputedStyle !== "function") return;
    const rootTarget = (typeof doc.querySelector === "function" && doc.querySelector("#root, #app")) || doc.body;
    if (!rootTarget) return;
    const vw = Number(win.innerWidth) || 0;
    const vh = Number(win.innerHeight) || 0;
    if (vw < 100 || vh < 100) return;
    if (!wallpaperActive && !shellScanActive) {
      syncComposerPartsNow(rootTarget, vw, vh);
      return;
    }
    // Allow wide resized sidebars on 1440p/4K monitors while staying strictly below Split View panes (vw * 0.42).
    const maxSidebarW = Math.max(460, Math.min(640, Math.round(vw * 0.36)));

    lastShellScanAt = Date.now();

    // Per-scan WeakMap caches eliminate duplicate forced reflows (getComputedStyle, getBoundingClientRect, closest)
    // across Passes A/B/C/D and opaque-pane stacking checks. Rebuilt fresh every scan so styles never go stale.
    const gcsCache = new WeakMap();
    const rectCache = new WeakMap();
    const closestBySel = new Map();
    const getCs = (node) => {
      if (!node || node.nodeType !== 1) return null;
      if (gcsCache.has(node)) return gcsCache.get(node);
      let cs = null;
      try { cs = win.getComputedStyle(node); } catch (_e) { cs = null; }
      gcsCache.set(node, cs);
      return cs;
    };
    const getRect = (node) => {
      if (!node || node.nodeType !== 1 || typeof node.getBoundingClientRect !== "function") return null;
      if (rectCache.has(node)) return rectCache.get(node);
      let r = null;
      try { r = node.getBoundingClientRect(); } catch (_e) { r = null; }
      rectCache.set(node, r);
      return r;
    };
    const cachedClosest = (node, sel) => {
      if (!node || node.nodeType !== 1 || typeof node.closest !== "function" || !sel) return null;
      let wm = closestBySel.get(sel);
      if (!wm) {
        wm = new WeakMap();
        closestBySel.set(sel, wm);
      }
      if (wm.has(node)) return wm.get(node);
      let res = null;
      try { res = node.closest(sel); } catch (_e) { res = null; }
      wm.set(node, res);
      return res;
    };
    const cachedSideRoots = typeof doc.querySelectorAll === "function"
      ? doc.querySelectorAll('aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"], [data-rudex-bg-sidebar="1"]')
      : null;
    const efpCache = new Map();
    const cachedEfp = (px, py) => {
      if (typeof doc.elementsFromPoint !== "function") return null;
      const key = `${px},${py}`;
      if (efpCache.has(key)) return efpCache.get(key);
      let hits = null;
      try { hits = doc.elementsFromPoint(px, py); } catch (_e) { hits = null; }
      efpCache.set(key, hits);
      return hits;
    };
    const isInsideProtectedCached = (node) => {
      if (!node || node.nodeType !== 1) return true;
      if (isSkippedShellNode(node)) return true;
      if (cachedClosest(node, PROTECTED_OVERLAY_SELECTOR)) return true;
      let cur = node.parentElement || node.parentNode;
      while (cur && cur.nodeType === 1) {
        if (isSkippedShellNode(cur)) return true;
        cur = cur.parentElement || cur.parentNode;
      }
      return false;
    };
    const isProtectedForScan = (node) => {
      if (!node || node.nodeType !== 1) return true;
      const id = node.id || "";
      if (id === HOST_ID || id === BG_ID || id === STYLE_ID) return true;
      if (typeof node.getAttribute === "function" && node.getAttribute(IGNORE_ATTR) === "1") return true;
      return Boolean(cachedClosest(node, '#rudex-studio-host, #rudex-bg, [data-rudex-ignore="1"]'));
    };

    // Phase 1 (Read-only Pass A: Pruned BFS + Pass B: elementsFromPoint hit-test + Pass C: composer, fade bars & accent dots)
    const queue = [{ el: rootTarget, depth: 0, regionDepth: 0 }];
    let head = 0;
    let visited = 0;
    const maxNodes = 480;
    const maxDepth = 20;
    const visitedSet = new Set();
    const headerElSet = new Set();
    const plans = [];
    let composerEls = new Set();
    let compPartSet = new Set();
    let compDesiredAttrs = new Map();
    let commitComposerWrites = null;
    const splitPaneCache = new WeakMap();
    const compContainerCache = new WeakMap();

    const isLikelySplitViewPaneNotSidebar = (node, nodeTag) => {
      if (!node || node.nodeType !== 1) return false;
      if (splitPaneCache.has(node)) return splitPaneCache.get(node);
      const t = nodeTag || String(node.tagName || "").toUpperCase();
      let res = false;
      if (t !== "ASIDE" && t !== "NAV") {
        const role = typeof node.getAttribute === "function" ? String(node.getAttribute("role") || "").toLowerCase() : "";
        if (role !== "navigation" && role !== "complementary") {
          if (t === "MAIN" || role === "main") {
            res = true;
          } else if (typeof node.querySelector === "function") {
            try {
              if (node.querySelector('main, [role="main"], [data-testid="agent-response"], [data-testid="user-message-content"], [data-markdown-root], textarea, [contenteditable="true"], .surface-composer, [data-browser-hole], .monaco-editor, .xterm')) {
                res = true;
              }
            } catch (_e) {}
          }
        }
      }
      splitPaneCache.set(node, res);
      return res;
    };

    const isLikelyComposerContainer = (node) => {
      if (!node || node.nodeType !== 1) return false;
      if (compContainerCache.has(node)) return compContainerCache.get(node);
      let res = false;
      if (typeof node.hasAttribute === "function" && (node.hasAttribute("data-rudex-theme-composer") || node.hasAttribute("data-rudex-comp-input-row") || node.hasAttribute("data-rudex-comp-stack"))) {
        res = true;
      } else if (typeof node.querySelector === "function") {
        try {
          if (node.querySelector('textarea, [contenteditable="true"]') && !node.querySelector('[data-testid="agent-response"], [data-testid="user-message-content"]')) {
            const nr = getRect(node);
            if (nr && nr.width <= Math.min(Math.round(vw * 0.94), 1180) && nr.height <= Math.max(540, Math.round(vh * 0.78))) {
              res = true;
            }
          }
        } catch (_e) {}
      }
      compContainerCache.set(node, res);
      return res;
    };

    const hasHeaderAncestor = (node) => {
      if (headerElSet.size === 0) return false;
      let p = node && (node.parentElement || node.parentNode);
      while (p && p.nodeType === 1) {
        if (headerElSet.has(p)) return true;
        p = p.parentElement || p.parentNode;
      }
      return false;
    };

    const isSafeHeaderBar = (node, rect, cs) => {
      if (!node || !rect) return false;
      const t = String(node.tagName || "").toUpperCase();
      if (t === "MAIN" || t === "ASIDE" || t === "NAV") return false;
      if (cs && (cs.overflowY === "auto" || cs.overflowY === "scroll")) return false;
      if (typeof node.getAttribute === "function") {
        const nRole = String(node.getAttribute("role") || "").toLowerCase();
        if (nRole === "alert" || nRole === "status") return false;
        const nTid = String(node.getAttribute("data-testid") || "").toLowerCase();
        if (nTid && /(?:trust|restricted|banner|warning|notice|notification|alert)/.test(nTid)) return false;
      }
      if (cs && cs.backgroundColor) {
        const bgInfo = parseRgbaColor(cs.backgroundColor);
        if (bgInfo && bgInfo.a >= 0.15 && bgInfo.chroma > 36) return false;
      }
      if (cachedClosest(node, '[data-main-content-body="true"], [data-main-content-body], [data-testid="conversation-view"], [data-testid="changed-files-card"], [data-side-panel-body="true"], [data-side-panel-body], [role="alert"], [role="status"], [data-testid*="trust" i], [data-testid*="restricted" i], [data-testid*="banner" i]')) {
        return false;
      }
      if (rect.width < vw * 0.42 && cachedClosest(node, 'aside, nav, [data-testid="sidebar"], [data-testid="conversation-list-sidebar"], [data-rudex-bg-sidebar="1"]')) {
        return false;
      }
      if (node.parentElement && cachedClosest(node.parentElement, '[data-main-content-header="true"], [data-side-panel-header], [data-tiling-pane="top"] [data-testid="pane-title-bar"], header')) {
        return false;
      }
      if (typeof node.querySelector === "function") {
        try {
          if (node.querySelector('[data-testid="agent-response"], [data-testid="user-message-content"], [data-main-content-body], [data-side-panel-body], [data-testid="conversation-view"], [data-testid="chat-container"], main, aside, [data-testid="sidebar"], textarea, [contenteditable="true"]')) {
            return false;
          }
        } catch (_e) {}
      }
      return true;
    };

    const isWinReserve = (el) => {
      const tid = el && el.getAttribute && el.getAttribute("data-testid");
      return tid === "window-controls-reserve" || tid === "legacy-window-controls-reserve";
    };
    const isTopPaneHdrRect = (r, minW, minLeft) =>
      Boolean(r && r.top >= -2 && r.top <= 16 && r.height >= 24 && r.height <= 68 && r.bottom <= 78 && r.width >= (minW || 160) && r.width <= vw + 4 && (!minLeft || r.left >= minLeft));
    const findOuterTopHdr = (start, minW, maxHops) => {
      let best = null, bestW = 0, anc = start;
      for (let hop = 0; anc && hop <= maxHops && anc !== doc.body && anc !== doc.documentElement && anc !== rootTarget; hop += 1) {
        if (!isSkippedShellNode(anc) && !isWinReserve(anc)) {
          const ar = getRect(anc);
          if (isTopPaneHdrRect(ar, minW, 0) && !(anc.getAttribute && anc.getAttribute("data-main-content-header") === "true")) {
            const acs = getCs(anc);
            if (isSafeHeaderBar(anc, ar, acs) && ar.width >= bestW) {
              best = { el: anc, rect: ar, cs: acs };
              bestW = ar.width;
            }
          }
        }
        anc = anc.parentElement;
      }
      return best;
    };

    const shouldMarkHeader = (node, rect, cs, hasBg) => {
      if (!isSafeHeaderBar(node, rect, cs) || hasHeaderAncestor(node)) return false;
      const hasBorderBottom = Boolean(cs && cs.borderBottomWidth && parseFloat(cs.borderBottomWidth) > 0 && teParseBgAlpha(cs.borderBottomColor) >= 0.04);
      if (hasBg) return true;
      if (!wallpaperActive) {
        if (!themeScanActive || !isTopPaneHdrRect(rect, 160, 140)) return false;
        if (hasBorderBottom) return true;
        if (node.hasAttribute && node.hasAttribute("data-side-panel-header")) return true;
        const tid = node.getAttribute && node.getAttribute("data-testid");
        if (tid === "pane-title-bar" || tid === "side-panel-header" || tid === "aux-pane-header") return true;
        try { return Boolean(node.querySelector && node.querySelector('[data-testid="toggle-aux-sidebar"], [data-testid="toggle-maximize-pane"]')); } catch (_e) { return false; }
      }
      if (typeof node.hasAttribute === "function" && node.hasAttribute("data-rudex-bg-header")) return true;
      const t = String(node.tagName || "").toUpperCase();
      if (t === "HEADER") return true;
      if (cs && (cs.position === "sticky" || cs.position === "fixed" || cs.position === "absolute")) return true;
      if (hasBorderBottom && rect.height >= 24) return true;
      if (rect.top >= -2 && rect.top <= 84 && rect.height >= 26 && rect.height <= 64 && rect.width >= vw * 0.42) {
        const hasInteractive = typeof node.querySelector === "function"
          ? Boolean(node.querySelector("button, a, [role='button'], h1, h2, h3, span"))
          : Boolean(node.textContent && String(node.textContent).trim());
        if (hasInteractive) return true;
      }
      return false;
    };

    while (head < queue.length && visited < maxNodes) {
      const item = queue[head++];
      const el = item.el;
      if (!el || el.nodeType !== 1 || visitedSet.has(el) || isSkippedShellNode(el)) continue;
      visitedSet.add(el);
      visited += 1;

      const tag = String(el.tagName || "").toUpperCase();
      let attr = "";
      let hasBg = false;
      const rect = getRect(el);
      if (rect && rect.width > 0 && rect.height > 0) {
        if (rect.left <= 16 && rect.width >= 150 && rect.width <= maxSidebarW && rect.height >= vh * 0.65 && !isLikelySplitViewPaneNotSidebar(el, tag)) {
          attr = "data-rudex-bg-sidebar";
        } else if (rect.left <= 16 && rect.width >= 180 && rect.width <= maxSidebarW && rect.height >= vh * 0.42 && isLikelySplitViewPaneNotSidebar(el, tag) && !isLikelyComposerContainer(el)) {
          attr = "data-rudex-bg-shell";
        } else if (rect.width >= vw * 0.42 && rect.height >= vh * 0.42 && !isLikelyComposerContainer(el)) {
          attr = "data-rudex-bg-shell";
        } else if ((rect.top <= 88 && rect.height >= 22 && rect.height <= 74 && rect.width >= vw * 0.35) || isTopPaneHdrRect(rect, 160, 140)) {
          attr = "data-rudex-bg-header";
        }
        if (attr) {
          const cs = getCs(el);
          const isFixedOverlay = cs && cs.position === "fixed" && tag !== "HEADER" && tag !== "ASIDE" && tag !== "NAV";
          const bgAlpha = cs ? teParseBgAlpha(cs.backgroundColor) : 0;
          const isTranslucentBackdrop = attr === "data-rudex-bg-shell" && bgAlpha > 0 && bgAlpha < 0.85 && cs && (cs.position === "fixed" || cs.position === "absolute");
          if (isFixedOverlay || isTranslucentBackdrop) {
            plans.push({ el, attr: "", hasBg: false });
          } else {
            hasBg = hasComputedBgFill(cs);
            if (attr === "data-rudex-bg-header") {
              if (shouldMarkHeader(el, rect, cs, hasBg)) {
                headerElSet.add(el);
                plans.push({ el, attr, hasBg: true });
              } else {
                plans.push({ el, attr: "", hasBg: false });
              }
            } else {
              plans.push({ el, attr, hasBg });
            }
          }
        } else {
          plans.push({ el, attr: "", hasBg: false });
        }
      }

      // Allow descending through transparent sidebar/header wrappers so inner painted bars are caught
      const isSidebarOrHeader =
        tag === "ASIDE" ||
        tag === "NAV" ||
        tag === "HEADER" ||
        attr === "data-rudex-bg-sidebar" ||
        attr === "data-rudex-bg-header";
      const nextRegionDepth = isSidebarOrHeader ? item.regionDepth + 1 : item.regionDepth;
      const shouldPruneRegion = isSidebarOrHeader && hasBg && nextRegionDepth >= 3;
      const isTooSmallSubtree = Boolean(rect && rect.width > 0 && rect.height > 0 && rect.width < vw * 0.35 && rect.height < vh * 0.35);

      if (!shouldPruneRegion && !isTooSmallSubtree && item.depth < maxDepth && el.children) {
        for (let i = 0; i < el.children.length; i += 1) {
          queue.push({ el: el.children[i], depth: item.depth + 1, regionDepth: nextRegionDepth });
        }
      }
    }

    // Pass B: Point-hit scan across main chat viewport, left sidebar, top titlebar/header, and lower chat fade zone
    const hitPointEls = [];
    const passBCenterStacks = [];
    if (typeof doc.elementsFromPoint === "function") {
      const probePoints = [
        [Math.round(vw * 0.55), Math.round(vh * 0.35)],
        [Math.round(vw * 0.62), Math.round(vh * 0.65)],
        [Math.round(vw * 0.80), Math.round(vh * 0.48)],
        [Math.round(vw * 0.32), Math.round(vh * 0.48)],
        [Math.round(vw * 0.55), Math.round(vh * 0.86)],
        [Math.round(vw * 0.88), Math.round(vh * 0.50)],
        [Math.min(110, Math.round(vw * 0.07)), Math.round(vh * 0.24)],
        [Math.min(110, Math.round(vw * 0.07)), Math.round(vh * 0.58)],
        [Math.min(110, Math.round(vw * 0.07)), Math.round(vh * 0.84)],
        [Math.round(vw * 0.50), 14],
        [Math.round(vw * 0.50), 48],
        [Math.round(vw * 0.25), 14],
        [Math.round(vw * 0.55), Math.max(90, vh - 125)],
        [Math.round(vw * 0.84), Math.max(90, vh - 115)],
      ];
      for (let pi = 0; pi < probePoints.length; pi += 1) {
        const hits = cachedEfp(probePoints[pi][0], probePoints[pi][1]);
        if (!Array.isArray(hits)) continue;
        if (pi <= 3 && hits.length >= 2) passBCenterStacks.push(hits);
        for (let hi = 0; hi < hits.length; hi += 1) {
          const hitEl = hits[hi];
          if (
            !hitEl ||
            hitEl.nodeType !== 1 ||
            hitEl === doc.documentElement ||
            hitEl === doc.body ||
            isInsideProtectedCached(hitEl)
          ) {
            continue;
          }
          // Skip React portals mounted directly under document.body outside #root/#app (e.g., Radix Dialog backdrops)
          const isBodyPortal =
            rootTarget !== doc.body &&
            doc.body &&
            typeof doc.body.contains === "function" &&
            doc.body.contains(hitEl) &&
            typeof rootTarget.contains === "function" &&
            !rootTarget.contains(hitEl);
          if (isBodyPortal) {
            continue;
          }
          hitPointEls.push(hitEl);
          if (visitedSet.has(hitEl)) continue;
          visitedSet.add(hitEl);
          const r = getRect(hitEl);
          if (!r || r.width <= 0 || r.height <= 0) continue;
          const hitCs = getCs(hitEl);
          const hitTag = String(hitEl.tagName || "").toUpperCase();
          if (hitCs && hitCs.position === "fixed" && hitTag !== "HEADER" && hitTag !== "ASIDE" && hitTag !== "NAV") {
            continue;
          }
          let hitAttr = "";
          if (r.left <= 20 && r.width >= 140 && r.width <= maxSidebarW && r.height >= vh * 0.50 && !isLikelySplitViewPaneNotSidebar(hitEl, hitTag)) {
            hitAttr = "data-rudex-bg-sidebar";
          } else if (r.left <= 20 && r.width >= 180 && r.width <= maxSidebarW && r.height >= vh * 0.42 && isLikelySplitViewPaneNotSidebar(hitEl, hitTag) && !isLikelyComposerContainer(hitEl)) {
            const hitBgAlpha = hitCs ? teParseBgAlpha(hitCs.backgroundColor) : 0;
            if (hitBgAlpha > 0 && hitBgAlpha < 0.85 && hitCs && hitCs.position === "absolute") continue;
            hitAttr = "data-rudex-bg-shell";
          } else if (r.width >= vw * 0.42 && r.height >= vh * 0.42 && !isLikelyComposerContainer(hitEl)) {
            const hitBgAlpha = hitCs ? teParseBgAlpha(hitCs.backgroundColor) : 0;
            if (hitBgAlpha > 0 && hitBgAlpha < 0.85 && hitCs && hitCs.position === "absolute") continue;
            hitAttr = "data-rudex-bg-shell";
          } else if ((r.top <= 88 && r.height >= 22 && r.height <= 74 && r.width >= vw * 0.35) || isTopPaneHdrRect(r, 160, 140)) {
            hitAttr = "data-rudex-bg-header";
          }
          if (hitAttr) {
            const cs = hitCs;
            const hitHasBg = hasComputedBgFill(cs);
            if (hitAttr === "data-rudex-bg-header") {
              const promoted = isTopPaneHdrRect(r, 160, 140) ? findOuterTopHdr(hitEl, 160, 5) : null;
              const hEl = promoted ? promoted.el : hitEl;
              const hR = promoted ? promoted.rect : r;
              const hCs = promoted ? promoted.cs : cs;
              if (!headerElSet.has(hEl) && shouldMarkHeader(hEl, hR, hCs, promoted ? hasComputedBgFill(hCs) : hitHasBg)) {
                headerElSet.add(hEl);
                plans.push({ el: hEl, attr: hitAttr, hasBg: true });
              }
            } else {
              plans.push({ el: hitEl, attr: hitAttr, hasBg: hitHasBg });
            }
          }
        }
      }
    }

    const extraFixAttrsByEl = new Map();
    const extraFixes = [];
    const recordExtraFix = (el, attr, val) => {
      if (!el || !attr) return;
      let am = extraFixAttrsByEl.get(el);
      if (!am) {
        am = new Map();
        extraFixAttrsByEl.set(el, am);
      }
      am.set(attr, val);
      extraFixes.push({ el, attr, val });
    };

    // Pass C: Semantic composer container (shared single source of truth), scroll-fade bar cleanup, and sidebar blue unread dot unification
    if ((themeScanActive || wallpaperActive) && typeof doc.querySelectorAll === "function") {
      const isProtectedForTheme = isProtectedForScan;
      const syncedComp = syncComposerPartsNow(rootTarget, vw, vh, { deferWrites: true });
      composerEls = syncedComp.composerEls;
      compPartSet = syncedComp.compPartSet || compPartSet;
      compDesiredAttrs = syncedComp.compDesiredAttrs || compDesiredAttrs;
      commitComposerWrites = syncedComp.commitWrites || null;
      const composerInfos = syncedComp.composerInfos;

      // Remove dark scroll-fade gradient bars above/around the composer so wallpaper & custom themes stay clean
      const isRelatedToComposer = (node) => {
        if (composerEls.has(node)) return true;
        for (const c of composerEls) {
          if (typeof c.contains === "function" && c.contains(node)) return true;
        }
        return false;
      };

      try {
        const fadeChecked = new Set();
        const tryMarkFade = (node, allowWrappingComposer, allowNarrowFade) => {
          if (!node || node.nodeType !== 1 || fadeChecked.has(node)) return;
          fadeChecked.add(node);
          if (node === doc.body || node === rootTarget || isProtectedForTheme(node)) return;
          if (headerElSet.has(node) || hasHeaderAncestor(node)) return;
          if (isRelatedToComposer(node)) return;
          const tag = String(node.tagName || "").toUpperCase();
          if (tag === "MAIN" || tag === "ASIDE" || tag === "NAV" || tag === "HEADER" || tag === "BUTTON" || tag === "A") return;
          if (typeof node.querySelector === "function") {
            try {
              if (node.querySelector('[data-testid="agent-response"], [data-testid="user-message-content"]')) return;
              if (!allowWrappingComposer && node.querySelector('textarea, [contenteditable="true"]')) return;
            } catch (_e) {}
          }
          const fr = getRect(node);
          if (!fr || fr.height < 6) return;
          if (fr.left <= 20 && fr.width <= maxSidebarW && fr.height >= vh * 0.50) return;
          const maxFadeH = allowWrappingComposer ? Math.min(440, Math.round(vh * 0.54)) : 180;
          if (fr.top < 58 || fr.height > maxFadeH) return;
          const fcs = getCs(node);
          if (!fcs) return;
          const alreadyFade = typeof node.hasAttribute === "function" && node.hasAttribute("data-rudex-bg-fade");
          let hasGradient = Boolean(fcs.backgroundImage && fcs.backgroundImage.indexOf("gradient(") >= 0);
          const hasMask = Boolean((fcs.maskImage && fcs.maskImage !== "none") || (fcs.webkitMaskImage && fcs.webkitMaskImage !== "none"));
          if (!hasGradient && !alreadyFade && (allowWrappingComposer || allowNarrowFade)) {
            const nodeCls = typeof node.className === "string" ? node.className : "";
            const prevPseudo = lightFixMeta ? lightFixMeta.get(node) : null;
            const skipPseudo = Boolean(prevPseudo && prevPseudo.pseudoClean && prevPseudo.pseudoCls === nodeCls);
            if (!skipPseudo) {
              try {
                const bcs = win.getComputedStyle(node, "::before");
                const acs = win.getComputedStyle(node, "::after");
                if ((bcs && bcs.backgroundImage && bcs.backgroundImage.indexOf("gradient(") >= 0) || (acs && acs.backgroundImage && acs.backgroundImage.indexOf("gradient(") >= 0)) {
                  hasGradient = true;
                } else if (lightFixMeta) {
                  lightFixMeta.set(node, Object.assign({}, prevPseudo, { pseudoClean: true, pseudoCls: nodeCls }));
                }
              } catch (_e) {}
            }
          }
          const isEmptyPointerNone = fcs.pointerEvents === "none" && (!node.children || node.children.length === 0) && !String(node.textContent || "").trim();
          const minW = (allowNarrowFade && isEmptyPointerNone && (hasGradient || hasMask) && fr.top >= vh * 0.45) ? 4 : vw * 0.28;
          if (fr.width < minW) return;
          const hasShadow = Boolean(fcs.boxShadow && fcs.boxShadow !== "none");
          const hasBackdrop = Boolean((fcs.backdropFilter && fcs.backdropFilter !== "none") || (fcs.webkitBackdropFilter && fcs.webkitBackdropFilter !== "none"));
          const isPointerNoneOverlay = (wallpaperActive || themeScanActive) && fcs.pointerEvents === "none" && (hasComputedBgFill(fcs) || hasShadow || hasBackdrop);
          const isOpaqueWrapperUnderTheme = allowWrappingComposer && (wallpaperActive || themeScanActive) && (hasComputedBgFill(fcs) || hasShadow || hasBackdrop);
          if (alreadyFade || hasGradient || hasMask || isPointerNoneOverlay || isOpaqueWrapperUnderTheme) {
            plans.push({ el: node, attr: "data-rudex-bg-fade", hasBg: true });
          }
        };

        // Check wide wrapper ancestors & their siblings above/around the composer card (e.g. full-width bottom dock with gradient fade)
        for (let ci = 0; ci < composerInfos.length; ci += 1) {
          const info = composerInfos[ci];
          let anc = info.el.parentElement;
          let up = 0;
          while (anc && anc.nodeType === 1 && up < 5) {
            if (anc === doc.body || anc === rootTarget) break;
            const ar = getRect(anc);
            if (ar && info.rect && ar.width >= Math.max(info.rect.width + 40, vw * 0.36)) {
              tryMarkFade(anc, true, false);
            }
            if (anc.children && anc.children.length > 0) {
              for (let si = 0; si < anc.children.length && si < 24; si += 1) {
                const sib = anc.children[si];
                if (!sib || sib === info.el) continue;
                tryMarkFade(sib, false, true);
                if (sib.children && sib.children.length > 0 && sib.children.length <= 6) {
                  for (let sj = 0; sj < sib.children.length; sj += 1) {
                    tryMarkFade(sib.children[sj], false, true);
                  }
                }
              }
            }
            anc = anc.parentElement;
            up += 1;
          }
          // Dynamic point probes directly above & left of the composer (catches tall composer with attached screenshots)
          if (info.rect && typeof doc.elementsFromPoint === "function") {
            const cr = info.rect;
            const probeYs = [
              Math.max(72, Math.round(cr.top - 42)),
              Math.max(72, Math.round(cr.top - 22)),
              Math.max(72, Math.round(cr.top - 8)),
              Math.max(72, Math.round(cr.top + 8)),
            ];
            const probeXs = [
              Math.max(40, Math.round(cr.left - 36)),
              Math.round(cr.left + 24),
              Math.round(cr.left + cr.width * 0.5),
            ];
            for (let py = 0; py < probeYs.length; py += 1) {
              for (let px = 0; px < probeXs.length; px += 1) {
                const chits = cachedEfp(probeXs[px], probeYs[py]);
                if (Array.isArray(chits)) {
                  for (let chi = 0; chi < chits.length && chi < 14; chi += 1) {
                    tryMarkFade(chits[chi], false, true);
                  }
                }
              }
            }
          }
        }

        for (let hi = 0; hi < hitPointEls.length; hi += 1) {
          tryMarkFade(hitPointEls[hi], false, false);
        }

        // Targeted scan for gradient / fade / pointer-events-none overlays anywhere in the chat DOM (even in long chats > 360 divs)
        try {
          const targetedFades = rootTarget.querySelectorAll('[data-rudex-bg-fade="1"], [class*="bg-gradient-"], [class*="bg-linear-"], [class*="pointer-events-none"], [class*="fade"]');
          for (let ti = 0; targetedFades && ti < targetedFades.length && ti < 160; ti += 1) {
            tryMarkFade(targetedFades[ti], false, true);
          }
        } catch (_e) {}

        // Shallow structural children of root/main/conversation-view only (avoids 360+ forced reflows on chat message divs!)
        try {
          const fadeParents = [rootTarget];
          const mainContainers = rootTarget.querySelectorAll('main, [data-testid="conversation-view"], [data-testid="chat-container"]');
          for (let mp = 0; mainContainers && mp < mainContainers.length && mp < 6; mp += 1) fadeParents.push(mainContainers[mp]);
          for (let fp = 0; fp < fadeParents.length; fp += 1) {
            const par = fadeParents[fp];
            if (!par || !par.children) continue;
            for (let fi = 0; fi < par.children.length && fi < 40; fi += 1) {
              const ch = par.children[fi];
              if (!ch || ch.nodeType !== 1) continue;
              const chTid = typeof ch.getAttribute === "function" ? (ch.getAttribute("data-testid") || "") : "";
              if (chTid === "agent-response" || chTid === "user-message-content" || chTid === "user-message-bubble") continue;
              if (typeof ch.hasAttribute === "function" && (ch.hasAttribute("data-markdown-root") || ch.hasAttribute("data-index"))) continue;
              tryMarkFade(ch, false, false);
            }
          }
        } catch (_e) {}

        // Clear narrow vertical timeline/gutter rails inside conversation-view/main (e.g. 28px x 800px rail with navigation dots)
        // so wallpaper stays clean while child indicator dots keep 100% contrast!
        try {
          const railChecked = new Set();
          const railParents = rootTarget.querySelectorAll('[data-testid="conversation-view"], [data-testid="chat-container"], main');
          for (let rpi = 0; rpi < railParents.length && rpi < 8; rpi += 1) {
            const rp = railParents[rpi];
            if (!rp || isProtectedForTheme(rp) || typeof rp.querySelectorAll !== "function") continue;
            const railCands = rp.querySelectorAll("div, aside, nav");
            for (let rci = 0; railCands && rci < railCands.length && rci < 120; rci += 1) {
              const rc = railCands[rci];
              if (!rc || railChecked.has(rc) || isProtectedForTheme(rc) || isRelatedToComposer(rc)) continue;
              railChecked.add(rc);
              if (cachedClosest(rc, 'aside, [data-testid="sidebar"], [data-rudex-bg-sidebar="1"], [data-testid="agent-response"], [data-testid="user-message-content"], [data-markdown-root], [data-index]')) continue;
              const rr = getRect(rc);
              if (!rr || rr.width < 8 || rr.width > 48 || rr.height < vh * 0.35) continue;
              const rcs = getCs(rc);
              if (!rcs) continue;
              const hasRailBg = hasComputedBgFill(rcs) || Boolean(rcs.backgroundImage && rcs.backgroundImage.indexOf("gradient(") >= 0);
              const hasRailBlur = Boolean((rcs.backdropFilter && rcs.backdropFilter !== "none") || (rcs.webkitBackdropFilter && rcs.webkitBackdropFilter !== "none"));
              const hasRailShadow = Boolean(rcs.boxShadow && rcs.boxShadow !== "none");
              const railBtns = typeof rc.querySelectorAll === "function" ? rc.querySelectorAll('button, [role="button"]') : [];
              const hasTimelineDots = Boolean(railBtns && railBtns.length >= 2);
              if (hasTimelineDots) {
                recordExtraFix(rc, "data-rudex-timeline-rail", "1");
                // Detect empty wide pills inside rail (>=14px), preserve tiny dots
                try {
                  const railNodes = rc.querySelectorAll("div, span");
                  for (let rni = 0; railNodes && rni < railNodes.length && rni < 120; rni += 1) {
                    const rn = railNodes[rni];
                    if (!rn || (rn.children && rn.children.length > 0)) continue;
                    const rnr = getRect(rn);
                    if (rnr && rnr.width >= 14 && rnr.height > 0 && rnr.height <= 26 && rnr.width > rnr.height * 1.25) {
                      recordExtraFix(rn, "data-rudex-timeline-pill", "1");
                    }
                  }
                } catch (_e) {}
              }
              if (hasRailBg || hasRailBlur || hasRailShadow) {
                plans.push({ el: rc, attr: "data-rudex-bg-fade", hasBg: true });
              }
            }
          }
        } catch (_e) {}
      } catch (_e) {}

      if (themeScanActive) {
        try {
          const sideRootSet = new Set();
          for (let i = 0; i < plans.length; i += 1) {
            if (plans[i].attr === "data-rudex-bg-sidebar" && plans[i].hasBg) {
              sideRootSet.add(plans[i].el);
            }
          }
          const domSides = cachedSideRoots;
          for (let s = 0; domSides && s < domSides.length; s += 1) {
            sideRootSet.add(domSides[s]);
          }
          const sideRoots = Array.from(sideRootSet);
          const checkedDots = new Set();
          for (let s = 0; s < sideRoots.length && s < 6; s += 1) {
            const sr = sideRoots[s];
            if (!sr || typeof sr.querySelectorAll !== "function" || isProtectedForTheme(sr)) continue;
            const cand = sr.querySelectorAll("span, div");
            for (let c = 0; cand && c < cand.length && c < 240; c += 1) {
              const node = cand[c];
              if (!node || checkedDots.has(node)) continue;
              if ((node.children && node.children.length > 0) || (node.childNodes && node.childNodes.length > 0)) continue;
              checkedDots.add(node);
              const nr = getRect(node);
              if (!nr || nr.width < 4 || nr.width > 14 || nr.height < 4 || nr.height > 14) continue;
              const alreadyDot = typeof node.hasAttribute === "function" && node.hasAttribute("data-rudex-theme-accent-dot");
              const ncs = getCs(node);
              if (alreadyDot || (ncs && teIsBlueAccentColor(ncs.backgroundColor))) {
                plans.push({ el: node, attr: "data-rudex-theme-accent-dot", hasBg: true });
              }
            }
          }
        } catch (_e) {}
      }
    }

    // Pass D: Neutralize mismatched dark header buttons & inner title/icon boxes (all custom themes & wallpapers) + light-theme dark surfaces
    if ((themeScanActive || wallpaperActive) && typeof doc.querySelectorAll === "function") {
      try {
        const isProtectedFixNode = (node) => {
          if (!node || node.nodeType !== 1) return true;
          const id = node.id || "";
          if (id === HOST_ID || id === BG_ID || id === STYLE_ID) return true;
          const tag = String(node.tagName || "").toUpperCase();
          if (tag === "IMG" || tag === "VIDEO" || tag === "CANVAS" || tag === "SVG" || tag === "PRE" || tag === "CODE" || tag === "SCRIPT" || tag === "STYLE") return true;
          if (typeof node.getAttribute === "function") {
            if (node.getAttribute(IGNORE_ATTR) === "1") return true;
            const role = node.getAttribute("role");
            if (role === "switch" || role === "checkbox") return true;
          }
          return Boolean(cachedClosest(node, '#rudex-studio-host, #rudex-bg, pre, code, [data-rudex-ignore="1"]'));
        };

        // D1. Mismatched dark/black header action buttons (e.g. right sidebar toggle [◫]) AND dark title/wrapper boxes
        // (e.g. "antigravity-ru / Chat Title" rectangle) inside the top 0..86px header band.
        // Gather via header subtrees + horizontal elementsFromPoint sweep + full fallback so long sidebars (>180 buttons) NEVER starve the top bar!
        const winCtrlWrapSet = new Set();
        const promoteTopHdr = (startEl, minW, maxHops) => {
          const found = findOuterTopHdr(startEl, minW, maxHops);
          if (!found || headerElSet.has(found.el) || isProtectedFixNode(found.el) || hasHeaderAncestor(found.el)) return;
          headerElSet.add(found.el);
          plans.push({ el: found.el, attr: "data-rudex-bg-header", hasBg: true });
        };
        try {
          for (const el of doc.querySelectorAll('[data-side-panel-header], [data-testid="side-panel-header"], [data-testid="aux-pane-header"]')) promoteTopHdr(el, 140, 0);
          for (const bEl of doc.querySelectorAll('[data-side-panel-body]')) {
            const sib = bEl.previousElementSibling || (bEl.parentElement && bEl.parentElement.firstElementSibling !== bEl ? bEl.parentElement.firstElementSibling : null);
            if (sib) promoteTopHdr(sib, 140, 0);
          }
          for (const btn of doc.querySelectorAll('[data-testid="toggle-aux-sidebar"], [data-testid="toggle-maximize-pane"]')) {
            const pEl = btn && btn.parentElement;
            if (pEl && pEl.nodeType === 1 && pEl !== doc.body && pEl !== doc.documentElement && !isProtectedFixNode(pEl)) {
              winCtrlWrapSet.add(pEl);
              recordExtraFix(pEl, "data-rudex-win-ctrl-wrap", "1");
            }
            promoteTopHdr(pEl, 140, 5);
          }
          for (const wr of doc.querySelectorAll('[data-testid="window-controls-reserve"], [data-testid="legacy-window-controls-reserve"]')) {
            promoteTopHdr(wr && wr.parentElement, 180, 3);
          }
        } catch (_wcErr) {}

        const topCandSet = new Set();
        const pushTopCand = (el) => {
          if (!el || el.nodeType !== 1 || topCandSet.has(el) || isProtectedFixNode(el)) return;
          if (el === doc.body || el === doc.documentElement || el === rootTarget || headerElSet.has(el) || winCtrlWrapSet.has(el) || isWinReserve(el)) return;
          if (el.hasAttribute && (el.hasAttribute("data-rudex-bg-header") || el.hasAttribute("data-rudex-bg-sidebar") || el.hasAttribute("data-rudex-bg-shell") || el.hasAttribute("data-rudex-win-ctrl-wrap"))) return;
          topCandSet.add(el);
        };
        const hdrRoots = rootTarget.querySelectorAll('header, [data-rudex-bg-header="1"], [data-main-content-header="true"], [data-side-panel-header], [data-testid="side-panel-header"], [data-testid="aux-pane-header"], [data-tiling-pane="top"] [data-testid="pane-title-bar"]');
        for (let hi = 0; hdrRoots && hi < hdrRoots.length && hi < 8; hi += 1) {
          const hr = hdrRoots[hi];
          if (!hr || typeof hr.querySelectorAll !== "function") continue;
          const hNodes = hr.querySelectorAll('button, [role="button"], a, div, span, nav, h1, h2, p');
          for (let j = 0; hNodes && j < hNodes.length && j < 120; j += 1) pushTopCand(hNodes[j]);
        }
        const prevHdrFixes = rootTarget.querySelectorAll('[data-rudex-header-btn-fix="1"], [data-rudex-header-surface="clean"]');
        for (let i = 0; prevHdrFixes && i < prevHdrFixes.length && i < 60; i += 1) pushTopCand(prevHdrFixes[i]);
        // Also scan children of header containers just detected in Pass A/B before Phase 2 stamps data-rudex-bg-header="1"
        for (const hEl of headerElSet) {
          if (!hEl || typeof hEl.querySelectorAll !== "function") continue;
          const hDesc = hEl.querySelectorAll('button, [role="button"], a, div, span, nav, h1, h2, p');
          for (let hi = 0; hDesc && hi < hDesc.length && hi < 120; hi += 1) pushTopCand(hDesc[hi]);
        }
        if (typeof doc.elementsFromPoint === "function") {
          const hdrYs = [16, 44];
          const hdrXs = [
            Math.min(200, Math.round(vw * 0.16)),
            Math.min(360, Math.round(vw * 0.28)),
            Math.round(vw * 0.50),
            Math.max(320, vw - 160),
            Math.max(320, vw - 72),
            Math.max(320, vw - 22),
          ];
          for (let yi = 0; yi < hdrYs.length; yi += 1) {
            for (let xi = 0; xi < hdrXs.length; xi += 1) {
              const hits = cachedEfp(hdrXs[xi], hdrYs[yi]);
              if (Array.isArray(hits)) {
                for (let hi = 0; hi < hits.length && hi < 12; hi += 1) {
                  if (yi === 0 && xi >= 3) promoteTopHdr(hits[hi], 160, 4);
                  pushTopCand(hits[hi]);
                }
              }
            }
          }
        } else {
          // Lightweight shallow fallback when elementsFromPoint is unavailable (never scans chat messages or sidebars)
          const walkShallowTop = (parent, depth) => {
            if (!parent || !parent.children || depth > 2) return;
            for (let ci = 0; ci < parent.children.length && ci < 48; ci += 1) {
              const el = parent.children[ci];
              if (!el || el.nodeType !== 1) continue;
              const etag = String(el.tagName || "").toUpperCase();
              const etid = typeof el.getAttribute === "function" ? (el.getAttribute("data-testid") || "") : "";
              if (etag === "ASIDE" || etid === "sidebar" || etid === "conversation-view" || etid === "chat-container" || etid === "agent-response" || etid === "user-message-content") continue;
              if (typeof el.hasAttribute === "function" && (el.hasAttribute("data-rudex-bg-sidebar") || el.hasAttribute("data-markdown-root") || el.hasAttribute("data-index"))) continue;
              if (!topCandSet.has(el)) pushTopCand(el);
              if (depth < 2) walkShallowTop(el, depth + 1);
            }
          };
          walkShallowTop(rootTarget, 0);
        }

        for (const node of topCandSet) {
          const br = getRect(node);
          if (!br || br.width < 14 || br.height < 14 || br.height > 56 || br.top < -2 || br.bottom > 86) continue;
          // Never strip the full-width top bar container itself
          const tag = String(node.tagName || "").toUpperCase();
          if (tag === "HEADER" || tag === "MAIN" || tag === "ASIDE" || br.width >= vw * 0.62) continue;
          if (cachedClosest(node, 'aside, [data-testid="sidebar"], [data-rudex-bg-sidebar="1"]')) continue;
          const role = typeof node.getAttribute === "function" ? (node.getAttribute("role") || "") : "";
          const isBtn = tag === "BUTTON" || tag === "A" || role === "button";
          const alreadyBtnFix = typeof node.getAttribute === "function" && node.getAttribute("data-rudex-header-btn-fix") === "1";
          const alreadySurfFix = typeof node.getAttribute === "function" && node.getAttribute("data-rudex-header-surface") === "clean";
          if (alreadyBtnFix) {
            recordExtraFix(node, "data-rudex-header-btn-fix", "1");
            continue;
          }
          if (alreadySurfFix) {
            recordExtraFix(node, "data-rudex-header-surface", "clean");
            continue;
          }
          const bcs = getCs(node);
          if (!bcs) continue;
          const bg = parseRgbaColor(bcs.backgroundColor);
          if (!bg || bg.a < 0.25 || bg.chroma > 36) continue;
          if (isBtn) {
            const isBadDarkOnLight = activeThemeIsLight && bg.yiq < 135;
            const isBadDarkOnTheme = !activeThemeIsLight && (bg.yiq < 42 || (wallpaperActive && bg.a >= 0.45 && bg.yiq < 62));
            if (isBadDarkOnLight || isBadDarkOnTheme) {
              recordExtraFix(node, "data-rudex-header-btn-fix", "1");
            }
          } else if (br.top >= 10) {
            // Non-button dark rectangle inside the header row (e.g. breadcrumb "antigravity-ru / Chat Title" or icon wrapper behind [◫])
            const isBadDarkBox = activeThemeIsLight ? bg.yiq < 135 : bg.yiq < 42;
            if (isBadDarkBox) {
              recordExtraFix(node, "data-rudex-header-surface", "clean");
            }
          }
        }

        // D2. Neutralize hardcoded opposing surfaces & invisible text:
        // (a) Light theme over dark Antigravity DOM -> data-rudex-light-fix / data-rudex-light-text
        // (b) Dark theme over light Antigravity DOM -> data-rudex-dark-fix / data-rudex-dark-text
        // Split into dedicated queues (sidebar, portals/dialogs, main cards, composer/headers) so long lists never starve dialogs or main cards!
        if (activeThemeIsLight || (!activeThemeIsLight && activeHostIsLight)) {
          const isLightPass = activeThemeIsLight;
          const fixAttr = isLightPass ? "data-rudex-light-fix" : "data-rudex-dark-fix";
          const textAttr = isLightPass ? "data-rudex-light-text" : "data-rudex-dark-text";
          const isExplicitSideAct = (node) => Boolean(node && node.getAttribute && (
            node.getAttribute("aria-current") === "page" ||
            node.getAttribute("aria-current") === "true" ||
            node.getAttribute("aria-selected") === "true" ||
            node.getAttribute("data-active") === "true" ||
            node.getAttribute("data-selected") === "true" ||
            (node.getAttribute("data-state") === "active" && node.getAttribute("role") !== "tab")
          ));
          const isOpposingSideBg = (bg) => isLightPass
            ? Boolean(bg && bg.a >= 0.35 && ((bg.yiq < 42 && bg.chroma <= 65) || (bg.yiq < 105 && bg.chroma <= 38)))
            : Boolean(bg && bg.a >= 0.35 && bg.yiq > 180 && bg.chroma <= 34);
          const isOpposingSideFg = (fg) => isLightPass
            ? Boolean(fg && fg.a >= 0.45 && fg.yiq > 165 && fg.chroma <= 34)
            : Boolean(fg && fg.a >= 0.45 && fg.yiq < 90 && fg.chroma <= 34);
          const isOpposingSurfBg = (bg) => isLightPass
            ? Boolean(bg && bg.a >= 0.42 && ((bg.yiq < 42 && bg.chroma <= 65) || (bg.yiq < 95 && bg.chroma <= 38)))
            : Boolean(bg && bg.a >= 0.42 && bg.yiq > 180 && bg.chroma <= 34);
          const isOpposingSurfFg = (fg, bg) => isLightPass
            ? Boolean(fg && fg.a >= 0.45 && fg.yiq > 210 && fg.chroma <= 30 && (!bg || bg.a < 0.35 || bg.yiq > 140))
            : Boolean(fg && fg.a >= 0.45 && fg.yiq < 90 && fg.chroma <= 34 && (!bg || bg.a < 0.35 || bg.yiq < 120));

          const sideContainers = cachedSideRoots;
          const checkedSide = new Set();
          for (let s = 0; sideContainers && s < sideContainers.length && s < 6; s += 1) {
            const sc = sideContainers[s];
            if (!sc || isProtectedFixNode(sc)) continue;
            const items = sc.querySelectorAll("div, a, button, li, section");
            for (let j = 0; items && j < items.length && j < 320; j += 1) {
              const el = items[j];
              if (!el || checkedSide.has(el) || isProtectedFixNode(el)) continue;
              checkedSide.add(el);
              if (el.getAttribute && el.getAttribute("data-rudex-bg-sidebar") === "1") continue;
              const curCls = typeof el.className === "string" ? el.className : "";
              const prevFix = typeof el.getAttribute === "function" ? el.getAttribute(fixAttr) : "";
              const prevTextFix = typeof el.getAttribute === "function" ? el.getAttribute(textAttr) : "";
              const isAct = isExplicitSideAct(el);
              if (prevFix) {
                const lfMeta = lightFixMeta ? lightFixMeta.get(el) : null;
                if (prevFix === "sidebar-active") {
                  if (isAct) {
                    recordExtraFix(el, fixAttr, "sidebar-active");
                    if (lightFixMeta) lightFixMeta.set(el, { val: "sidebar-active", cls: curCls });
                    continue;
                  }
                  if (lfMeta && lfMeta.cls !== curCls) {
                    continue;
                  }
                } else if (!lfMeta || lfMeta.cls === curCls) {
                  const nextVal = isAct ? "sidebar-active" : "sidebar";
                  recordExtraFix(el, fixAttr, nextVal);
                  if (lightFixMeta) lightFixMeta.set(el, { val: nextVal, cls: curCls });
                  continue;
                }
              }
              if (prevTextFix === "1") {
                recordExtraFix(el, textAttr, "1");
                continue;
              }
              const cs = getCs(el);
              if (!cs) continue;
              const bg = parseRgbaColor(cs.backgroundColor);
              if (isOpposingSideBg(bg)) {
                const nextVal = isAct ? "sidebar-active" : "sidebar";
                recordExtraFix(el, fixAttr, nextVal);
                if (lightFixMeta) lightFixMeta.set(el, { val: nextVal, cls: curCls });
              } else {
                const fg = parseRgbaColor(cs.color);
                if (isOpposingSideFg(fg)) {
                  recordExtraFix(el, textAttr, "1");
                }
              }
            }
          }

          const hasPlannedOrAttrCompAction = (node) => {
            let cur = node;
            while (cur && cur.nodeType === 1) {
              const planned = compDesiredAttrs.get(cur);
              if (planned && (planned.has("data-rudex-comp-send") || planned.has("data-rudex-comp-voice") || planned.has("data-rudex-comp-mic-active"))) {
                return true;
              }
              if (cur.getAttribute && (cur.getAttribute("data-rudex-comp-send") === "1" || cur.getAttribute("data-rudex-comp-voice") === "1" || cur.getAttribute("data-rudex-comp-mic-active") === "1")) {
                return true;
              }
              cur = cur.parentElement;
            }
            return false;
          };

          const surfaceSeen = new Set();
          const scanSurfaceQueue = (nodeList, cap, allowLargeCard) => {
            if (!nodeList) return;
            let scanned = 0;
            for (let k = 0; k < nodeList.length && scanned < cap; k += 1) {
              const el = nodeList[k];
              if (!el || surfaceSeen.has(el) || extraFixAttrsByEl.has(el) || isProtectedFixNode(el)) continue;
              surfaceSeen.add(el);
              if (composerEls.has(el) || headerElSet.has(el)) continue;
              if (el.getAttribute && (el.getAttribute("data-rudex-theme-composer") === "1" || el.getAttribute("data-rudex-bg-header") === "1")) continue;
              if (hasPlannedOrAttrCompAction(el)) continue;
              scanned += 1;
              const prevFix = typeof el.getAttribute === "function" ? el.getAttribute(fixAttr) : "";
              const prevTextFix = typeof el.getAttribute === "function" ? el.getAttribute(textAttr) : "";
              if (prevFix) {
                recordExtraFix(el, fixAttr, prevFix);
                continue;
              }
              if (prevTextFix === "1") {
                recordExtraFix(el, textAttr, "1");
                continue;
              }
              const curCls = typeof el.className === "string" ? el.className : "";
              const cachedClean = lightFixMeta ? lightFixMeta.get(el) : null;
              if (cachedClean && cachedClean.val === "clean" && cachedClean.cls === curCls) continue;
              if (cachedClosest(el, '.monaco-editor, .xterm, [data-browser-hole], iframe, [data-markdown-root], [data-testid="agent-response"], [data-testid="user-message-bubble"]')) continue;
              if (typeof el.querySelector === "function" && el.querySelector("img, video, canvas, iframe")) continue;
              const er = getRect(el);
              if (!er || er.width > vw * (allowLargeCard ? 0.86 : 0.72) || er.height > vh * (allowLargeCard ? 0.75 : 0.55)) continue;
              const cs = getCs(el);
              if (!cs) continue;
              const bg = parseRgbaColor(cs.backgroundColor);
              if (isOpposingSurfBg(bg)) {
                const inHdr = Boolean(cachedClosest(el, 'header, [data-rudex-bg-header="1"], [data-main-content-header="true"], [data-side-panel-header], [data-testid="pane-title-bar"]'));
                recordExtraFix(el, fixAttr, inHdr ? "header" : "surface");
              } else {
                const fg = parseRgbaColor(cs.color);
                if (isOpposingSurfFg(fg, bg)) {
                  recordExtraFix(el, textAttr, "1");
                } else if (lightFixMeta) {
                  lightFixMeta.set(el, { val: "clean", cls: curCls });
                }
              }
            }
          };

          // Queue 1: Portals, dialogs, alerts, menus, popovers, command palette (never starved!)
          scanSurfaceQueue(doc.querySelectorAll('[role="dialog"] :where(div, section, aside, button, a, span), [role="alertdialog"] :where(div, section, button, a, span), [role="menu"] :where(div, button, a, span), [role="listbox"] :where(div, button, a, span), [data-popover-popup] :where(div, section, button, a, span), [data-menu-popup] :where(div, button, a, span), [cmdk-root] :where(div, button, a, span)'), 160, true);
          // Queue 2: <main> cards, sections, Overview/Usage/Plugins/Diff cards & side-panel body
          scanSurfaceQueue(doc.querySelectorAll('main :where([data-slot="card"], section, article, aside, table, th, div[class*="rounded"], button, a), [data-side-panel-body] :where(div, section, button, a, th), [data-testid="changed-files-card"] :where(div, button, a, span)'), 200, true);
          // Queue 3: Composer & top headers
          const compAndHdrList = Array.from(doc.querySelectorAll('[data-rudex-theme-composer="1"] :where(button, a, div, span), header :where(button, a, div, span), [data-rudex-bg-header="1"] :where(button, a, div, span), [data-main-content-header="true"] :where(button, a, div, span), [data-side-panel-header] :where(button, a, div, span), [data-testid="pane-title-bar"] :where(button, a, div, span)'));
          const compSeen = new Set(compAndHdrList);
          for (const cRoot of composerEls) {
            if (!cRoot || typeof cRoot.querySelectorAll !== "function") continue;
            const cDesc = cRoot.querySelectorAll("button, a, div, span");
            for (let ci = 0; cDesc && ci < cDesc.length && compAndHdrList.length < 220; ci += 1) {
              if (cDesc[ci] && !compSeen.has(cDesc[ci])) {
                compSeen.add(cDesc[ci]);
                compAndHdrList.push(cDesc[ci]);
              }
            }
          }
          scanSurfaceQueue(compAndHdrList, 180, false);
        }
      } catch (_e) {}
    }

    // Phase 2 (Write-only): batch attribute updates after all reads finish (composer tags already written in syncComposerPartsNow)
    const hasProtectedCompAttr = (el) => {
      if (!el || typeof el.hasAttribute !== "function") return false;
      if (el.hasAttribute("data-rudex-theme-composer")) return true;
      for (let ca = 0; ca < COMP_PART_ATTRS.length; ca += 1) {
        if (el.hasAttribute(COMP_PART_ATTRS[ca])) return true;
      }
      return false;
    };
    // Protect stacked full-view overlay panes (e.g. expanded Aux / Subagent Full View) from becoming transparent over the main chat underneath
    const opaquePaneSet = new Set();
    const minPaneW = vw * 0.38;
    const minPaneH = vh * 0.38;
    try {
      const PANE_OVERLAY_EXCL_SEL = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [data-popover-popup], [data-menu-popup], [data-base-ui-positioner], [data-radix-popper-content-wrapper], [data-radix-focus-guard], [data-slot*="dialog"], [data-slot*="backdrop"], .agy-overlay, [data-testid="agent-response"], [data-testid="user-message-content"], [data-testid="user-message-bubble"], [data-testid="holiday-snow-overlay"], [data-testid="holiday-frost-overlay"], [data-testid="holiday-snow-ridge-hit"], [data-testid="holiday-frost-dismiss-button"], [data-rudex-autumn-overlay], [data-markdown-root], [data-index], [data-browser-hole], [data-rudex-ignore="1"], #rudex-studio-host, #rudex-bg';
      const isHoleNodeVisible = (hole) => {
        if (!hole || hole.nodeType !== 1) return false;
        const hcs = getCs(hole);
        if (hcs && (hcs.display === "none" || hcs.visibility === "hidden")) return false;
        const hr = getRect(hole);
        if (hr && hr.width <= 1 && hr.height <= 1) return false;
        return true;
      };
      const hasVisibleBrowserHole = (el) => {
        if (!el || el.nodeType !== 1) return false;
        if (typeof el.hasAttribute === "function" && el.hasAttribute("data-browser-hole")) return isHoleNodeVisible(el);
        if (typeof el.querySelector !== "function") return false;
        try {
          const hole = el.querySelector("[data-browser-hole]");
          return hole ? isHoleNodeVisible(hole) : false;
        } catch (_e) {
          return false;
        }
      };
      const isPaneSkipped = (el) => {
        if (!el || el.nodeType !== 1 || el === doc.body || el === doc.documentElement || el === rootTarget) return true;
        const id = el.id || "";
        if (id && (id === HOST_ID || id === BG_ID || id === STYLE_ID || id.startsWith("rudex-"))) return true;
        const t = String(el.tagName || "").toUpperCase();
        if (t === "CANVAS" || t === "SCRIPT" || t === "STYLE" || t === "LINK" || t === "META" || t === "NAV" || t === "HEADER") return true;
        if (typeof el.getAttribute === "function") {
          const tid = el.getAttribute("data-testid");
          if (el.getAttribute("aria-hidden") === "true" || el.hasAttribute("data-browser-hole") || el.getAttribute(IGNORE_ATTR) === "1") return true;
          if (tid && (tid === "sidebar" || SHELL_SKIP_TESTIDS.has(tid))) return true;
          const role = el.getAttribute("role");
          if (role && SHELL_SKIP_ROLES.has(role)) return true;
          if (t === "ASIDE") {
            if (el.getAttribute("data-rudex-bg-sidebar") === "1") return true;
            const ar = getRect(el);
            if (ar && ar.left <= 24 && ar.width > 0 && ar.width <= maxSidebarW) return true;
          }
        }
        if (cachedClosest(el, PANE_OVERLAY_EXCL_SEL)) return true;
        return false;
      };
      const hasVisibleOverlap = (rA, rB) => {
        if (!rA || !rB || rA.width < minPaneW || rA.height < minPaneH || rB.width < minPaneW || rB.height < minPaneH) return false;
        const iw = Math.min(rA.right, rB.right) - Math.max(rA.left, rB.left);
        const ih = Math.min(rA.bottom, rB.bottom) - Math.max(rA.top, rB.top);
        if (iw <= 0 || ih <= 0) return false;
        const minArea = Math.min(rA.width * rA.height, rB.width * rB.height);
        return minArea > 0 && (iw * ih) >= minArea * 0.30;
      };
      const isVisibleBranch = (el, allowPointerNoneWrap) => {
        if (isPaneSkipped(el)) return false;
        const cs = getCs(el);
        if (!cs || cs.display === "none" || cs.visibility === "hidden" || (!allowPointerNoneWrap && cs.pointerEvents === "none")) return false;
        const op = parseFloat(cs.opacity);
        if (Number.isFinite(op) && op <= 0.01) return false;
        return true;
      };
      const hasUnderlyingContent = (el) => {
        if (!el || typeof el.querySelector !== "function") return false;
        try {
          if (el.querySelector('[data-testid="agent-response"], [data-testid="user-message-content"], [data-rudex-theme-composer="1"], [data-testid="conversation-view"], [data-testid="chat-container"], main, textarea, [contenteditable="true"], h1, h2, article')) {
            return Boolean(el.textContent && String(el.textContent).trim().length > 0);
          }
        } catch (_e) {}
        return false;
      };
      const hasForegroundContent = (el) => {
        if (!el || typeof el.querySelector !== "function") return false;
        try {
          if (el.querySelector('input, textarea, [contenteditable="true"], button, a, [role="button"], [role="textbox"], [role="progressbar"], [role="status"], [aria-busy="true"], iframe, webview')) return true;
        } catch (_e) {}
        return Boolean(el.textContent && String(el.textContent).trim().length > 0);
      };
      const getDirectDivergingBranches = (topEl, botEl) => {
        const topChain = [];
        let c = topEl;
        while (c && c.nodeType === 1 && c !== doc.body && c !== doc.documentElement) {
          topChain.push(c);
          if (c === rootTarget) break;
          c = c.parentElement;
        }
        const topSet = new Set(topChain);
        let b = botEl;
        let bPrev = null;
        while (b && b.nodeType === 1) {
          if (topSet.has(b)) {
            const idx = topChain.indexOf(b);
            if (idx > 0 && bPrev) return [topChain[idx - 1], bPrev];
            return null;
          }
          bPrev = b;
          if (b === rootTarget) break;
          b = b.parentElement;
        }
        return null;
      };
      const hasCoveringOpaqueOrInteractiveChild = (el, elRect) => {
        if (!el || !elRect || !el.children || el.children.length === 0) return false;
        const pW = Number(elRect.width) || 0;
        const pH = Number(elRect.height) || 0;
        const parentArea = pW * pH;
        if (parentArea <= 0) return false;
        const aL = Number(elRect.left) || 0;
        const aT = Number(elRect.top) || 0;
        const aR = Number.isFinite(elRect.right) ? elRect.right : aL + pW;
        const aB = Number.isFinite(elRect.bottom) ? elRect.bottom : aT + pH;
        const minCover = parentArea * 0.85;
        for (let i = 0; i < el.children.length && i < 16; i += 1) {
          const ch = el.children[i];
          if (!ch || ch.nodeType !== 1 || isPaneSkipped(ch)) continue;
          const ccs = getCs(ch);
          if (!ccs || ccs.display === "none" || ccs.visibility === "hidden") continue;
          const cop = parseFloat(ccs.opacity);
          if (Number.isFinite(cop) && cop <= 0.01) continue;
          const cr = getRect(ch);
          if (!cr || cr.width <= 0 || cr.height <= 0) continue;
          const cL = Number(cr.left) || 0;
          const cT = Number(cr.top) || 0;
          const cR = Number.isFinite(cr.right) ? cr.right : cL + cr.width;
          const cB = Number.isFinite(cr.bottom) ? cr.bottom : cT + cr.height;
          const iw = Math.min(aR, cR) - Math.max(aL, cL);
          const ih = Math.min(aB, cB) - Math.max(aT, cT);
          if (iw <= 0 || ih <= 0 || (iw * ih) < minCover) continue;
          if (ccs.pointerEvents !== "none" || hasComputedBgFill(ccs)) return true;
        }
        return false;
      };
      const markOpaqueIfStacked = (aBranch, bBranch, allowPointerNoneWrap) => {
        if (!aBranch || !bBranch || aBranch === bBranch || opaquePaneSet.has(aBranch)) return false;
        if (hasVisibleBrowserHole(aBranch)) return false;
        if (!isVisibleBranch(aBranch, allowPointerNoneWrap) || !isVisibleBranch(bBranch, allowPointerNoneWrap)) return false;
        if (typeof aBranch.getBoundingClientRect !== "function" || typeof bBranch.getBoundingClientRect !== "function") return false;
        const rA = getRect(aBranch);
        if (allowPointerNoneWrap) {
          const aCs = getCs(aBranch);
          if (aCs && aCs.pointerEvents === "none" && !hasCoveringOpaqueOrInteractiveChild(aBranch, rA)) return false;
        }
        if (!hasVisibleOverlap(rA, getRect(bBranch))) return false;
        if (!hasForegroundContent(aBranch) || !hasUnderlyingContent(bBranch)) return false;
        opaquePaneSet.add(aBranch);
        recordExtraFix(aBranch, "data-rudex-opaque-pane", "1");
        return true;
      };
      if (passBCenterStacks.length > 0) {
        for (let si = 0; si < passBCenterStacks.length; si += 1) {
          const stack = passBCenterStacks[si];
          let hasTopHoleAtPoint = false;
          const filtered = [];
          for (let hi = 0; hi < stack.length && filtered.length < 64; hi += 1) {
            const node = stack[hi];
            if (!node || node.nodeType !== 1) continue;
            if (typeof node.hasAttribute === "function" && node.hasAttribute("data-browser-hole")) {
              if (!isHoleNodeVisible(node)) continue;
              if (filtered.length === 0) {
                hasTopHoleAtPoint = true;
                break;
              }
              continue;
            }
            if (isPaneSkipped(node)) continue;
            if (rootTarget !== doc.body && typeof rootTarget.contains === "function" && !rootTarget.contains(node)) continue;
            const ncs = getCs(node);
            if (!ncs || ncs.pointerEvents === "none" || ncs.display === "none" || ncs.visibility === "hidden") continue;
            filtered.push(node);
          }
          if (hasTopHoleAtPoint || filtered.length < 2) continue;
          for (let ai = 0; ai < filtered.length; ai += 1) {
            const topEl = filtered[ai];
            for (let bi = ai + 1; bi < filtered.length; bi += 1) {
              const botEl = filtered[bi];
              if (typeof topEl.contains === "function" && (topEl.contains(botEl) || botEl.contains(topEl))) continue;
              const pair = getDirectDivergingBranches(topEl, botEl);
              if (pair && !opaquePaneSet.has(pair[0]) && markOpaqueIfStacked(pair[0], pair[1], true)) {
                break;
              }
            }
          }
        }
      }
      {
        const isSiblingAbove = (cand, candCs, candIdx, sib, sibIdx) => {
          const sibCs = getCs(sib);
          const sibPos = sibCs && sibCs.position;
          const sibPositioned = sibPos === "relative" || sibPos === "absolute" || sibPos === "fixed" || sibPos === "sticky";
          const cz = parseInt(candCs.zIndex, 10);
          const cHasZ = Number.isFinite(cz);
          if (!sibPositioned) return !(cHasZ && cz < 0);
          const sz = parseInt(sibCs.zIndex, 10);
          const sHasZ = Number.isFinite(sz);
          if (cHasZ && sHasZ && cz !== sz) return cz > sz;
          if (cHasZ && !sHasZ && cz !== 0) return cz > 0;
          if (!cHasZ && sHasZ && sz !== 0) return sz < 0;
          return candIdx > sibIdx;
        };
        const fallbackCands = new Set();
        for (let pi = 0; pi < plans.length; pi += 1) {
          const cand = plans[pi] && plans[pi].el;
          if (cand && !opaquePaneSet.has(cand)) fallbackCands.add(cand);
        }
        try {
          const prevShells = doc.querySelectorAll('[data-rudex-bg-shell="1"], [data-rudex-opaque-pane="1"]');
          for (let qi = 0; prevShells && qi < prevShells.length; qi += 1) {
            if (prevShells[qi] && !opaquePaneSet.has(prevShells[qi])) fallbackCands.add(prevShells[qi]);
          }
        } catch (_qe) {}
        fallbackCands.forEach((cand) => {
          if (!cand || opaquePaneSet.has(cand) || !cand.parentElement || !cand.parentElement.children) return;
          const ccs = getCs(cand);
          if (!ccs || (ccs.position !== "absolute" && ccs.position !== "fixed")) return;
          const sibs = cand.parentElement.children;
          let candIdx = -1;
          for (let ci = 0; ci < sibs.length; ci += 1) {
            if (sibs[ci] === cand) { candIdx = ci; break; }
          }
          for (let si = 0; si < sibs.length; si += 1) {
            const sib = sibs[si];
            if (sib !== cand && isSiblingAbove(cand, ccs, candIdx, sib, si) && markOpaqueIfStacked(cand, sib, true)) break;
          }
        });
      }
    } catch (_e) {}

    if (typeof commitComposerWrites === "function") {
      commitComposerWrites();
      commitComposerWrites = null;
    }

    const planElSet = new Set();
    for (let i = 0; i < plans.length; i += 1) {
      const p = plans[i];
      if (p && p.el) planElSet.add(p.el);
      if (composerEls.has(p.el) || compPartSet.has(p.el) || hasProtectedCompAttr(p.el)) continue;
      if (opaquePaneSet.has(p.el)) {
        if (typeof p.el.removeAttribute === "function" && typeof p.el.getAttribute === "function") {
          if (p.el.getAttribute("data-rudex-bg-shell") !== null) p.el.removeAttribute("data-rudex-bg-shell");
          if (p.el.getAttribute("data-rudex-bg-fade") !== null) p.el.removeAttribute("data-rudex-bg-fade");
        }
        continue;
      }
      if (p.attr && (p.hasBg || (typeof p.el.hasAttribute === "function" && p.el.hasAttribute(p.attr)))) {
        setExclusiveShellAttr(p.el, p.attr);
      } else {
        clearShellAttrsOnElement(p.el);
      }
    }
    try {
      const stampedShells = doc.querySelectorAll('[data-rudex-bg-shell="1"]');
      for (let i = 0; stampedShells && i < stampedShells.length; i += 1) {
        const se = stampedShells[i];
        if (!se || planElSet.has(se) || typeof se.removeAttribute !== "function") continue;
        if (opaquePaneSet.has(se)) {
          se.removeAttribute("data-rudex-bg-shell");
          continue;
        }
        if (typeof se.getBoundingClientRect === "function") {
          const sr = se.getBoundingClientRect();
          if (sr && sr.width > 0 && sr.width < minPaneW && !(sr.width >= 180 && sr.height >= minPaneH && isLikelySplitViewPaneNotSidebar(se))) {
            se.removeAttribute("data-rudex-bg-shell");
          }
        }
      }
    } catch (_se) {}
    try {
      const managedAttrs = ["data-rudex-light-fix", "data-rudex-light-text", "data-rudex-header-btn-fix", "data-rudex-header-surface", "data-rudex-win-ctrl-wrap", "data-rudex-timeline-rail", "data-rudex-timeline-pill", "data-rudex-opaque-pane"];
      const prevFixes = doc.querySelectorAll("[data-rudex-light-fix], [data-rudex-light-text], [data-rudex-header-btn-fix], [data-rudex-header-surface], [data-rudex-win-ctrl-wrap], [data-rudex-timeline-rail], [data-rudex-timeline-pill], [data-rudex-opaque-pane]");
      for (let i = 0; prevFixes && i < prevFixes.length; i += 1) {
        const pf = prevFixes[i];
        if (!pf || typeof pf.removeAttribute !== "function") continue;
        const desiredMap = extraFixAttrsByEl.get(pf);
        for (let a = 0; a < managedAttrs.length; a += 1) {
          const attrName = managedAttrs[a];
          if ((!desiredMap || !desiredMap.has(attrName)) && pf.getAttribute(attrName) !== null) {
            pf.removeAttribute(attrName);
          }
        }
      }
      for (let i = 0; i < extraFixes.length; i += 1) {
        const fx = extraFixes[i];
        if (!fx || !fx.el) continue;
        if (fx.attr === "data-rudex-opaque-pane" && fx.val === "1" && typeof fx.el.removeAttribute === "function") {
          if (fx.el.getAttribute("data-rudex-bg-shell") !== null) fx.el.removeAttribute("data-rudex-bg-shell");
          if (fx.el.getAttribute("data-rudex-bg-fade") !== null) fx.el.removeAttribute("data-rudex-bg-fade");
        }
        if (typeof fx.el.setAttribute === "function" && fx.el.getAttribute(fx.attr) !== fx.val) {
          fx.el.setAttribute(fx.attr, fx.val);
        }
      }
    } catch (_e) {}

    // Pass D3: synchronous sidebar surface flattener & live active chat highlight tracker
    const sideRootsFromPlans = [];
    let phase2MutatedAny = false;
    for (let i = 0; i < plans.length; i += 1) {
      if (plans[i].attr === "data-rudex-bg-sidebar" && plans[i].el) {
        sideRootsFromPlans.push(plans[i].el);
      }
      if (plans[i].attr && plans[i].hasBg) phase2MutatedAny = true;
    }
    if (extraFixes.length > 0) phase2MutatedAny = true;
    syncSidebarSurfacesNow(sideRootsFromPlans, { rectCache, closestBySel, domSides: cachedSideRoots, gcsCache: phase2MutatedAny ? null : gcsCache });
    if (plans.length > 0 || composerEls.size > 0 || sideRootsFromPlans.length > 0 || extraFixes.length > 0) {
      hasPaintedShellScan = true;
    }
  }

  function parseRgbaColor(str) {
    const s = String(str || "").trim().toLowerCase();
    if (!s || s === "transparent" || s === "none") return null;
    let r = NaN;
    let g = NaN;
    let b = NaN;
    let a = 1;
    const parseAlpha = (rawA) => {
      if (rawA === undefined || rawA === null || rawA === "") return 1;
      return rawA.endsWith("%") ? parseFloat(rawA) / 100 : parseFloat(rawA);
    };
    const mRgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
    if (mRgb) {
      r = parseFloat(mRgb[1]);
      g = parseFloat(mRgb[2]);
      b = parseFloat(mRgb[3]);
      a = parseAlpha(mRgb[4]);
    } else {
      const mSrgb = /^color\(\s*(?:srgb|display-p3|srgb-linear)\s+(none|[\d.]+%?)\s+(none|[\d.]+%?)\s+(none|[\d.]+%?)(?:\s*\/\s*(none|[\d.]+%?))?\s*\)$/.exec(s);
      if (mSrgb) {
        const u255 = (tok) => (tok === "none" ? 0 : Math.max(0, Math.min(255, (tok.endsWith("%") ? parseFloat(tok) / 100 : parseFloat(tok)) * 255)));
        r = u255(mSrgb[1]);
        g = u255(mSrgb[2]);
        b = u255(mSrgb[3]);
        a = mSrgb[4] === "none" ? 0 : parseAlpha(mSrgb[4]);
      } else {
        // Tailwind v4 / Chromium CSS Color 4 oklch() / oklab() (including achromatic `none` hue/channels!)
        const mOklch = /^oklch\(\s*(none|[\d.]+%?)\s+(none|[\d.]+%?)\s+(none|[-\d.]+)(deg|rad|grad|turn)?(?:\s*\/\s*(none|[\d.]+%?))?\s*\)$/.exec(s);
        const mOklab = !mOklch ? /^oklab\(\s*(none|[\d.]+%?)\s+(none|[-\d.]+%?)\s+(none|[-\d.]+%?)(?:\s*\/\s*(none|[\d.]+%?))?\s*\)$/.exec(s) : null;
        if (mOklch || mOklab) {
          const m = mOklch || mOklab;
          const L = m[1] === "none" ? 0 : (m[1].endsWith("%") ? parseFloat(m[1]) / 100 : parseFloat(m[1]));
          let oa = 0;
          let ob = 0;
          if (mOklch) {
            const C = m[2] === "none" ? 0 : (m[2].endsWith("%") ? parseFloat(m[2]) * 0.004 : parseFloat(m[2]));
            const hNum = m[3] === "none" ? 0 : parseFloat(m[3]);
            const unit = m[4] || "deg";
            const Hrad = unit === "rad" ? hNum : (unit === "turn" ? hNum * Math.PI * 2 : (unit === "grad" ? (hNum * Math.PI) / 200 : (hNum * Math.PI) / 180));
            oa = C * Math.cos(Hrad);
            ob = C * Math.sin(Hrad);
            a = m[5] === "none" ? 0 : parseAlpha(m[5]);
          } else {
            oa = m[2] === "none" ? 0 : (m[2].endsWith("%") ? parseFloat(m[2]) * 0.004 : parseFloat(m[2]));
            ob = m[3] === "none" ? 0 : (m[3].endsWith("%") ? parseFloat(m[3]) * 0.004 : parseFloat(m[3]));
            a = m[4] === "none" ? 0 : parseAlpha(m[4]);
          }
          const l_ = L + 0.3963377774 * oa + 0.2158037573 * ob;
          const m_ = L - 0.1055613458 * oa - 0.0638541728 * ob;
          const s_ = L - 0.0894841775 * oa - 1.2914855480 * ob;
          const l3 = l_ * l_ * l_;
          const m3 = m_ * m_ * m_;
          const s3 = s_ * s_ * s_;
          const toSrgb = (c) => {
            const clamped = Math.max(0, Math.min(1, c));
            return Math.round((clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055) * 255);
          };
          r = toSrgb(+4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3);
          g = toSrgb(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3);
          b = toSrgb(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3);
        } else {
          const mHsl = /^hsla?\(\s*(none|[-\d.]+)(?:deg)?[,\s]+(none|[\d.]+)%[,\s]+(none|[\d.]+)%(?:\s*[,/]\s*(none|[\d.]+%?))?\s*\)$/.exec(s);
          if (!mHsl) return null;
          const h = ((mHsl[1] === "none" ? 0 : parseFloat(mHsl[1])) % 360 + 360) % 360;
          const sat = Math.max(0, Math.min(1, (mHsl[2] === "none" ? 0 : parseFloat(mHsl[2])) / 100));
          const lig = Math.max(0, Math.min(1, (mHsl[3] === "none" ? 0 : parseFloat(mHsl[3])) / 100));
          a = mHsl[4] === "none" ? 0 : parseAlpha(mHsl[4]);
          const c = (1 - Math.abs(2 * lig - 1)) * sat;
          const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
          const m0 = lig - c / 2;
          const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
          r = Math.round((r1 + m0) * 255);
          g = Math.round((g1 + m0) * 255);
          b = Math.round((b1 + m0) * 255);
        }
      }
    }
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || !Number.isFinite(a)) return null;
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    return { r, g, b, a, yiq, chroma };
  }

  /**
   * Fast synchronous sidebar surface flattener & active-chat tracker (Pass D3).
   * - Flattens nested pitch-black structural panels (e.g. dark sidebar boxes) to "panel" and opaque pitch-black static cards to "item".
   * - Tracks active chat rows live (explicit aria-current/aria-selected/data-active/data-state="active" AND React class-divergent sibling rows).
   * - NEVER freezes stale "active" or "item" tags across chat switches or hover states: removes attribute immediately (0ms) when state/class clears.
   */
  function syncSidebarSurfacesNow(extraSideRoots, sharedCache) {
    if ((!wallpaperActive && !themeScanActive) || !doc || !win || typeof win.getComputedStyle !== "function" || isSyncingSidebar) return;
    if (typeof doc.querySelectorAll !== "function") return;
    isSyncingSidebar = true;
    try {
      // Fresh per-call gcsCache ensures post-Phase-2 computed styles are never stale;
      // rectCache and closestBySel are safely reused across scanWallpaperShells -> syncSidebarSurfacesNow.
      const gcsCache = (sharedCache && sharedCache.gcsCache) || new WeakMap();
      const rectCache = (sharedCache && sharedCache.rectCache) || new WeakMap();
      const closestBySel = (sharedCache && sharedCache.closestBySel) || new Map();
      const getCs = (node) => {
        if (!node || node.nodeType !== 1) return null;
        if (gcsCache.has(node)) return gcsCache.get(node);
        let cs = null;
        try { cs = win.getComputedStyle(node); } catch (_e) { cs = null; }
        gcsCache.set(node, cs);
        return cs;
      };
      const getRect = (node) => {
        if (!node || node.nodeType !== 1 || typeof node.getBoundingClientRect !== "function") return null;
        if (rectCache.has(node)) return rectCache.get(node);
        let r = null;
        try { r = node.getBoundingClientRect(); } catch (_e) { r = null; }
        rectCache.set(node, r);
        return r;
      };
      const cachedClosest = (node, sel) => {
        if (!node || node.nodeType !== 1 || typeof node.closest !== "function" || !sel) return null;
        let wm = closestBySel.get(sel);
        if (!wm) {
          wm = new WeakMap();
          closestBySel.set(sel, wm);
        }
        if (wm.has(node)) return wm.get(node);
        let res = null;
        try { res = node.closest(sel); } catch (_e) { res = null; }
        wm.set(node, res);
        return res;
      };
      const isProtectedSideSurface = (node) => {
        if (!node || node.nodeType !== 1) return true;
        const id = node.id || "";
        if (id === HOST_ID || id === BG_ID || id === STYLE_ID) return true;
        const tag = String(node.tagName || "").toUpperCase();
        if (tag === "IMG" || tag === "VIDEO" || tag === "CANVAS" || tag === "SVG" || tag === "PRE" || tag === "CODE" || tag === "SCRIPT" || tag === "STYLE") return true;
        if (typeof node.getAttribute === "function") {
          if (node.getAttribute(IGNORE_ATTR) === "1") return true;
          const role = node.getAttribute("role");
          if (role === "switch" || role === "checkbox" || role === "tab") return true;
        }
        return Boolean(cachedClosest(node, '#rudex-studio-host, #rudex-bg, pre, code, [data-rudex-ignore="1"]'));
      };
      const isExplicitSideActive = (node) => {
        if (!node || typeof node.getAttribute !== "function") return false;
        const ac = node.getAttribute("aria-current");
        if (ac === "page" || ac === "true") return true;
        if (node.getAttribute("aria-selected") === "true") return true;
        if (node.getAttribute("data-active") === "true") return true;
        if (node.getAttribute("data-selected") === "true") return true;
        const ds = node.getAttribute("data-state");
        const role = node.getAttribute("role") || "";
        if (ds === "active" && role !== "tab") return true;
        return false;
      };
      const isNodeHovered = (node) => {
        if (!node || typeof node.matches !== "function") return false;
        try { return Boolean(node.matches(":hover")); } catch (_e) { return false; }
      };

      const sideRootSet = new Set();
      if (Array.isArray(extraSideRoots)) {
        for (let i = 0; i < extraSideRoots.length; i += 1) {
          if (extraSideRoots[i]) sideRootSet.add(extraSideRoots[i]);
        }
      }
      const domSides = (sharedCache && sharedCache.domSides) || doc.querySelectorAll('aside, nav[aria-label], [data-testid="sidebar"], [data-testid="conversation-list-sidebar"], [data-rudex-bg-sidebar="1"]');
      for (let s = 0; domSides && s < domSides.length; s += 1) {
        sideRootSet.add(domSides[s]);
      }

      const desiredSurface = new Map();
      const checked = new Set();
      const siblingGroups = new Map();

      for (const sc of sideRootSet) {
        if (!sc || isProtectedSideSurface(sc) || typeof sc.querySelectorAll !== "function") continue;
        const nodes = sc.querySelectorAll('div, section, ul, ol, li, a, button, header, nav, [role="listitem"], [role="treeitem"], [role="button"]');
        for (let j = 0; nodes && j < nodes.length && j < 340; j += 1) {
          const el = nodes[j];
          if (!el || el === sc || checked.has(el) || isProtectedSideSurface(el)) continue;
          checked.add(el);
          if (typeof el.getAttribute === "function" && el.getAttribute("data-rudex-bg-sidebar") === "1") continue;
          if (typeof el.getAttribute === "function" && el.getAttribute("data-rudex-theme-accent-dot") === "1") continue;

          const tag = String(el.tagName || "").toUpperCase();
          const role = typeof el.getAttribute === "function" ? (el.getAttribute("role") || "") : "";
          const curCls = typeof el.className === "string" ? el.className.replace(/\s+/g, " ").trim() : "";
          const isInteractiveLeaf = tag === "A" || tag === "BUTTON" || role === "button" || role === "listitem" || role === "treeitem" || role === "option";
          const hasConvAttr = typeof el.getAttribute === "function" && Boolean(
            el.getAttribute("data-conversation-id") || el.getAttribute("data-cascade-id") || el.getAttribute("data-session-id") || el.getAttribute("data-chat-id")
          );
          const rawLeafTxt = !hasConvAttr ? String(el.textContent || "").replace(/\s+/g, " ").trim() : "";
          // Avoid forced reflow getBoundingClientRect() on labeled sidebar chat rows — only measure empty/structural nodes!
          const rect = (!isInteractiveLeaf || !rawLeafTxt) ? getRect(el) : null;
          if (rect && rect.width > 0 && rect.height > 0 && rect.width <= 18 && rect.height <= 18) continue;
          const isAct = isExplicitSideActive(el);
          const prevSurf = typeof el.getAttribute === "function" ? (el.getAttribute("data-rudex-sidebar-surface") || "") : "";
          const prevMeta = sideSurfaceMeta ? sideSurfaceMeta.get(el) : null;

          // Collect candidate leaf chat rows per parent for sibling-based active detection (when no aria-current is set)
          // Strictly exclude action/navigation buttons like "+ Новый чат" / "New Chat" / "Settings" / accordions / dropdown triggers!
          const isAccordionOrPopup = typeof el.hasAttribute === "function" && (el.hasAttribute("aria-expanded") || el.hasAttribute("aria-haspopup"));
          const isStaticNavActionBtn = !hasConvAttr && /^(?:\+\s*)?(?:новый чат|new chat|new conversation|автоматизац[а-яё]*|automations?|плагин[а-яё]*|plugins?|кастомизац[а-яё]*|customiz[a-z]*|настройки|settings|проекты|projects|чаты|chats|входящие|inbox|поиск|search|архив|archive|обновлен[а-яё]*|updates?|браузер|browser|навыки|skills|агенты|agents)$/i.test(rawLeafTxt);
          if ((isInteractiveLeaf || hasConvAttr) && !isAccordionOrPopup && !isStaticNavActionBtn && el.parentElement) {
            const p = el.parentElement;
            let grp = siblingGroups.get(p);
            if (!grp) {
              grp = [];
              siblingGroups.set(p, grp);
            }
            grp.push({ el, cls: curCls, isAct, prevSurf, hasConvAttr });
          }

          // 1) Explicit active state ALWAYS wins (and NEVER sticks once isAct turns false!)
          if (isAct) {
            desiredSurface.set(el, { val: "active", cls: curCls });
            continue;
          }

          // 2) Preserve previously flattened static "panel" or "item" ONLY while className has not changed
          if (prevSurf === "panel" && (!prevMeta || prevMeta.cls === curCls)) {
            desiredSurface.set(el, { val: "panel", cls: curCls });
            continue;
          }
          const cs = getCs(el);
          if (!cs) continue;
          const isStickyHeaderRow = cs.position === "sticky";
          if (prevSurf === "item" && (!prevMeta || prevMeta.cls === curCls) && !isNodeHovered(el) && !isAccordionOrPopup && !isStickyHeaderRow) {
            desiredSurface.set(el, { val: "item", cls: curCls });
            continue;
          }
          // If prevSurf === "active" and isAct is now false: DO NOT preserve blindly!
          if (prevSurf === "active") {
            continue;
          }

          const bg = parseRgbaColor(cs.backgroundColor);
          const hasGradBg = Boolean(cs.backgroundImage && cs.backgroundImage.indexOf("gradient(") >= 0);

          let hasNestedItems = false;
          if (!isInteractiveLeaf && typeof el.querySelector === "function") {
            try {
              const subInteractive = el.querySelector('a, button, [role="button"], [role="listitem"], [role="treeitem"], ul, ol');
              const subCount = el.children ? el.children.length : 0;
              const tallEnough = !rect || rect.height === 0 || rect.height >= 48;
              if ((subInteractive && tallEnough) || subCount >= 2 || isStickyHeaderRow) {
                hasNestedItems = true;
              }
            } catch (_e) {}
          }
          const isStructuralPanel = isStickyHeaderRow || (!isInteractiveLeaf && (hasNestedItems || tag === "SECTION" || tag === "UL" || tag === "OL" || tag === "HEADER" || tag === "NAV"));

          if (isStructuralPanel) {
            const isDarkPanel = Boolean(bg && bg.a >= 0.35 && bg.chroma <= 28 && (activeThemeIsLight ? bg.yiq < 135 : bg.yiq < 72));
            const isWallpaperDarkPanel = Boolean(wallpaperActive && bg && bg.a >= 0.35 && bg.chroma <= 28 && !activeThemeIsLight && bg.yiq < 105);
            if (isDarkPanel || isWallpaperDarkPanel || hasGradBg || (isStickyHeaderRow && bg && bg.a >= 0.04)) {
              desiredSurface.set(el, { val: "panel", cls: curCls });
            }
          } else if (!isNodeHovered(el)) {
            // Flatten opaque black static cards; headers flatten to transparent
            const isPitchBlackStaticItem = Boolean(bg && bg.a >= 0.72 && bg.chroma <= 24 && (activeThemeIsLight ? bg.yiq < 105 : bg.yiq < 36));
            if (isPitchBlackStaticItem) {
              const isFolderOrSectionRow = isAccordionOrPopup || /^(?:проекты|projects|чаты|chats|рабочие области|workspaces)$/i.test(rawLeafTxt);
              desiredSurface.set(el, { val: isFolderOrSectionRow ? "panel" : "item", cls: curCls });
            }
          }
        }
      }

      // Exact unprefixed Tailwind/CSS active-state token checker:
      // NEVER matches hover:*, focus:*, group-hover:*, active:* modifiers (prevents hover flicker on "+ Новый чат" and other buttons!)
      const isUnprefixedActiveToken = (rawTok) => {
        if (!rawTok) return false;
        const tok = String(rawTok).trim();
        if (!tok) return false;
        let base = tok;
        if (tok.includes(":")) {
          if (tok.startsWith("dark:") && tok.indexOf(":", 5) === -1) {
            base = tok.slice(5);
          } else {
            return false;
          }
        }
        return (
          base === "active" ||
          base === "is-active" ||
          base === "selected" ||
          base === "is-selected" ||
          base === "current" ||
          base === "bg-sidebar-accent" ||
          base === "bg-accent" ||
          base === "bg-zinc-800" ||
          base === "bg-neutral-800" ||
          base === "bg-gray-800" ||
          base === "bg-slate-800" ||
          base === "bg-muted" ||
          base === "bg-secondary" ||
          /^bg-(?:white|zinc-800|neutral-800|gray-800|slate-800|muted|secondary|accent|sidebar-accent)\//.test(base)
        );
      };
      const hasAddedActiveToken = (clsStr, baselineSet) => {
        const toks = clsStr ? clsStr.split(/\s+/) : [];
        for (let i = 0; i < toks.length; i += 1) {
          const t = toks[i];
          if (!t || (baselineSet && baselineSet.has(t))) continue;
          if (isUnprefixedActiveToken(t)) return true;
        }
        return false;
      };

      // Sibling-based active chat detection for lists that mark the selected chat purely via React className (no aria-current).
      // Purely compares exact added unprefixed class tokens (never computed :hover backgroundColor!), so mouse movement can NEVER flicker!
      siblingGroups.forEach((grp) => {
        if (!grp || grp.length < 2) return;
        let hasExplicit = false;
        const clsCounts = new Map();
        for (let i = 0; i < grp.length; i += 1) {
          if (grp[i].isAct) { hasExplicit = true; break; }
          clsCounts.set(grp[i].cls, (clsCounts.get(grp[i].cls) || 0) + 1);
        }
        if (hasExplicit) return;
        let majorityCls = "";
        let majorityCnt = 0;
        clsCounts.forEach((cnt, clsKey) => {
          if (cnt > majorityCnt) { majorityCnt = cnt; majorityCls = clsKey; }
        });
        const candidates = [];
        if (grp.length >= 3 && majorityCnt >= 2) {
          const majTokens = new Set(majorityCls ? majorityCls.split(/\s+/) : []);
          for (let i = 0; i < grp.length; i += 1) {
            const g = grp[i];
            if (g.cls === majorityCls) continue;
            if (hasAddedActiveToken(g.cls, majTokens)) {
              candidates.push(g);
            }
          }
        } else if (grp.length === 2 && grp[0].cls !== grp[1].cls) {
          const t0 = new Set(grp[0].cls ? grp[0].cls.split(/\s+/) : []);
          const t1 = new Set(grp[1].cls ? grp[1].cls.split(/\s+/) : []);
          const a0 = hasAddedActiveToken(grp[0].cls, t1);
          const a1 = hasAddedActiveToken(grp[1].cls, t0);
          if (a0 !== a1) {
            candidates.push(a0 ? grp[0] : grp[1]);
          }
        }
        if (candidates.length === 1) {
          const winner = candidates[0];
          desiredSurface.set(winner.el, { val: "active", cls: winner.cls });
        }
      });

      // Write-only batch for data-rudex-sidebar-surface (clears stale active/item rows immediately!)
      const prevNodes = doc.querySelectorAll("[data-rudex-sidebar-surface]");
      for (let i = 0; prevNodes && i < prevNodes.length; i += 1) {
        const pf = prevNodes[i];
        if (!pf || typeof pf.removeAttribute !== "function") continue;
        if (!desiredSurface.has(pf)) {
          pf.removeAttribute("data-rudex-sidebar-surface");
          if (sideSurfaceMeta) sideSurfaceMeta.delete(pf);
        }
      }
      desiredSurface.forEach((info, el) => {
        if (el && typeof el.setAttribute === "function") {
          if (el.getAttribute("data-rudex-sidebar-surface") !== info.val) {
            el.setAttribute("data-rudex-sidebar-surface", info.val);
          }
          if (sideSurfaceMeta) sideSurfaceMeta.set(el, { val: info.val, cls: info.cls });
        }
      });
    } catch (_e) {
    } finally {
      isSyncingSidebar = false;
    }
  }

  const DICTATION_ANIM_TAGS = new Set(["SVG", "PATH", "RECT", "CIRCLE", "LINE", "POLYLINE", "POLYGON", "G", "CANVAS"]);

  function isDictationActiveInDoc() {
    if (!doc) return false;
    try {
      if (doc.documentElement && typeof doc.documentElement.getAttribute === "function" && doc.documentElement.getAttribute("data-rudex-dictating") === "1") {
        return true;
      }
      if (typeof doc.querySelectorAll !== "function") return false;
      const cands = doc.querySelectorAll(
        '[data-rudex-comp-mic-active="1"], button[aria-label="Stop recording"], button[aria-label*="stop record" i], button[aria-label*="остановить запись" i], button[data-tooltip-id="input-send-button-record-tooltip"].bg-red-500'
      );
      for (let i = 0; cands && i < cands.length; i += 1) {
        const b = cands[i];
        if (!b) continue;
        if (typeof b.getAttribute === "function") {
          if (b.getAttribute("data-rudex-comp-send") === "1") continue;
          const meta = `${b.getAttribute("data-testid") || ""} ${b.getAttribute("aria-label") || ""} ${b.getAttribute("title") || ""}`;
          if (/\b(?:send|submit|queue|enqueue)\b|отправ|очеред/i.test(meta)) continue;
        }
        return true;
      }
      return false;
    } catch (_e) {
      return false;
    }
  }

  function scheduleQuickComposerScan() {
    if (!wallpaperActive && !themeScanActive) return;
    syncComposerPartsNow();
  }

  const SHELL_OBSERVER_ATTR_FILTER = ["class", "style", "aria-label", "aria-pressed", "aria-current", "aria-selected", "data-active", "data-selected", "data-state", "type"];

  function applyShellObserverMode(target, wantCharData, isReobserve) {
    if (!shellObserver || !target) return;
    try {
      if (isReobserve && typeof shellObserver.disconnect === "function") {
        shellObserver.disconnect();
      }
      const opts = { childList: true, subtree: true, attributes: true, attributeFilter: SHELL_OBSERVER_ATTR_FILTER };
      if (wantCharData) opts.characterData = true;
      shellObserver.observe(target, opts);
      shellObservingCharData = Boolean(wantCharData);
    } catch (_e) {}
  }

  function ensureDictationResumeWatcher() {
    deferredScanAfterDictation = true;
    if (dictationResumeObserver || !doc || !doc.documentElement || !win || typeof win.MutationObserver !== "function") return;
    try {
      dictationResumeObserver = new win.MutationObserver(() => {
        if (isDictationActiveInDoc()) return;
        if (dictationResumeObserver && typeof dictationResumeObserver.disconnect === "function") {
          try { dictationResumeObserver.disconnect(); } catch (_e) {}
          dictationResumeObserver = null;
        }
        if (deferredScanAfterDictation && (wallpaperActive || themeScanActive)) {
          deferredScanAfterDictation = false;
          scheduleShellScan();
        }
      });
      dictationResumeObserver.observe(doc.documentElement, {
        attributes: true,
        attributeFilter: ["data-rudex-dictating"],
      });
    } catch (_e) {
      dictationResumeObserver = null;
    }
  }

  function scheduleDeferredComposerSync() {
    if (!wallpaperActive && !themeScanActive) return;
    if (isDictationActiveInDoc()) {
      ensureDictationResumeWatcher();
      return;
    }
    if (compQuickScanRafId || compQuickScanTimer) return;
    const run = () => {
      compQuickScanRafId = 0;
      compQuickScanTimer = null;
      if (!wallpaperActive && !themeScanActive) return;
      if (isDictationActiveInDoc()) {
        ensureDictationResumeWatcher();
        return;
      }
      syncComposerPartsNow();
    };
    if (win && typeof win.requestAnimationFrame === "function") {
      compQuickScanRafId = win.requestAnimationFrame(run);
    } else if (win && typeof win.setTimeout === "function") {
      compQuickScanTimer = win.setTimeout(run, 16);
    } else {
      syncComposerPartsNow();
    }
  }

  function scheduleShellScan() {
    if (!wallpaperActive && !themeScanActive) return;
    if (isDictationActiveInDoc()) {
      ensureDictationResumeWatcher();
      return;
    }
    if (!win || typeof win.setTimeout !== "function") {
      scanWallpaperShells();
      return;
    }
    if (shellScanTimer) return;
    const baseThrottle = SHELL_SCAN_THROTTLE_MS;
    const elapsed = Date.now() - lastShellScanAt;
    const delay = elapsed >= baseThrottle ? baseThrottle : Math.max(180, baseThrottle - elapsed);
    shellScanTimer = win.setTimeout(() => {
      shellScanTimer = null;
      if (!wallpaperActive && !themeScanActive) return;
      if (isDictationActiveInDoc()) {
        ensureDictationResumeWatcher();
        return;
      }
      const didScan = ensureShellWatchers();
      if (!didScan) scanWallpaperShells();
    }, delay);
  }

  function clearPromptShellScanTimers() {
    if (!win || typeof win.clearTimeout !== "function") {
      promptShellScanTimer = null;
      promptShellFollowTimer = null;
      return;
    }
    if (promptShellScanTimer) {
      win.clearTimeout(promptShellScanTimer);
      promptShellScanTimer = null;
    }
    if (promptShellFollowTimer) {
      win.clearTimeout(promptShellFollowTimer);
      promptShellFollowTimer = null;
    }
  }

  function schedulePromptShellScan() {
    if (!wallpaperActive && !themeScanActive) return;
    if (isDictationActiveInDoc()) {
      ensureDictationResumeWatcher();
      return;
    }
    if (!win || typeof win.setTimeout !== "function") {
      scanWallpaperShells();
      return;
    }
    if (!promptShellScanTimer) {
      promptShellScanTimer = win.setTimeout(() => {
        promptShellScanTimer = null;
        if (shellScanTimer && typeof win.clearTimeout === "function") {
          win.clearTimeout(shellScanTimer);
          shellScanTimer = null;
        }
        if (!wallpaperActive && !themeScanActive) return;
        if (isDictationActiveInDoc()) {
          ensureDictationResumeWatcher();
          return;
        }
        const didScan = ensureShellWatchers();
        if (!didScan) scanWallpaperShells();
      }, 36);
    }
    if (promptShellFollowTimer && typeof win.clearTimeout === "function") {
      win.clearTimeout(promptShellFollowTimer);
    }
    promptShellFollowTimer = win.setTimeout(() => {
      promptShellFollowTimer = null;
      if (!wallpaperActive && !themeScanActive) return;
      if (isDictationActiveInDoc()) {
        ensureDictationResumeWatcher();
        return;
      }
      scanWallpaperShells();
    }, 280);
  }

  function ensureShellWatchers() {
    if ((!wallpaperActive && !themeScanActive && !emptyRespWatchActive) || !doc || !win) return false;
    const preferredRoot = typeof doc.querySelector === "function" ? doc.querySelector("#root, #app") : null;
    const watchTarget = preferredRoot || doc.body;
    if (!watchTarget) {
      shellWatchersAttached = false;
      if (doc.readyState === "loading") scheduleDomReadyRetry();
      return false;
    }

    const isFirstAttach = !shellWatchersAttached;
    let didScan = false;
    if (!shellWatchersAttached || (preferredRoot && shellObservedTarget !== preferredRoot)) {
      if (wallpaperActive || themeScanActive) {
        scanWallpaperShells();
      } else if (emptyRespWatchActive) {
        syncEmptyAgentResponsesNow();
      }
      didScan = true;
    }

    if (isFirstAttach && (wallpaperActive || themeScanActive) && typeof win.setTimeout === "function") {
      clearShellRescanTimers();
      shellRescanTimers.push(
        win.setTimeout(() => { if (wallpaperActive || themeScanActive) scanWallpaperShells(); }, 350),
        win.setTimeout(() => { if (wallpaperActive || themeScanActive) scanWallpaperShells(); }, 1200)
      );
    }

    const hasMo = typeof win.MutationObserver === "function";
    if (hasMo) {
      if (!shellObserver || (preferredRoot && shellObservedTarget !== preferredRoot)) {
        if (sidebarSyncTimer && win && typeof win.clearTimeout === "function") {
      win.clearTimeout(sidebarSyncTimer);
      sidebarSyncTimer = null;
    }
    if (shellObserver && typeof shellObserver.disconnect === "function") {
          shellObserver.disconnect();
        }
        try {
          shellObserver = new win.MutationObserver((muts) => {
            if ((!wallpaperActive && !themeScanActive && !emptyRespWatchActive) || isWritingInternalStyle || isSyncingComposer || isSyncingSidebar) return;
            let needsComposerSync = false;
            let needsSidebarSync = false;
            let needsSidebarImmediate = false;
            let needsFullShellScan = false;
            let needsEmptyRespSync = false;
            let sawChildListOutsideEditor = false;
            let needsPromptPaneScan = false;
            const fullWatchActive = wallpaperActive || themeScanActive;
            const scheduleDebouncedSidebarSync = (fast) => {
              if (!win || typeof win.setTimeout !== "function") {
                syncSidebarSurfacesNow();
                return;
              }
              if (sidebarSyncTimer) {
                if (!fast) return;
                win.clearTimeout(sidebarSyncTimer);
                sidebarSyncTimer = null;
              }
              sidebarSyncTimer = win.setTimeout(() => {
                sidebarSyncTimer = null;
                if ((wallpaperActive || themeScanActive) && !isDictationActiveInDoc()) {
                  syncSidebarSurfacesNow();
                }
              }, fast ? 16 : 120);
            };
            const isStructuralPaneNode = (el) => {
              if (!el || el.nodeType !== 1) return false;
              const tag = String(el.tagName || "").toUpperCase();
              if (tag === "ASIDE" || tag === "MAIN") return true;
              if (tag !== "DIV" && tag !== "SECTION") return false;
              // Never misclassify virtualized chat rows / agent step cards inside the scrollable chat feed as structural chrome panes
              if (typeof el.closest === "function") {
                try {
                  if (el.closest('[data-index], [data-testid="agent-response"], [data-testid="user-message-bubble"], [data-testid*="step-group"], [data-testid*="tool-call"]')) {
                    return false;
                  }
                } catch (_sc) {}
              }
              const tid = typeof el.getAttribute === "function" ? String(el.getAttribute("data-testid") || "") : "";
              if (tid && /(?:pane|panel|overlay|drawer|modal|subagent|aux|full-?view|conversation-view)/i.test(tid)) return true;
              const cls = typeof el.className === "string" ? el.className : "";
              if (cls && /(?:^|\s)(?:fixed|inset-|h-screen|w-screen)/.test(cls)) return true;
              const stAttr = typeof el.getAttribute === "function" ? String(el.getAttribute("style") || "") : "";
              return Boolean(stAttr && /position\s*:\s*fixed/i.test(stAttr));
            };
            for (let i = 0; i < muts.length; i += 1) {
              const m = muts[i];
              if (m.type === "attributes" && (SHELL_ATTRS.indexOf(m.attributeName) >= 0 || COMP_PART_ATTRS.indexOf(m.attributeName) >= 0)) continue;
              if (m.type === "attributes" && m.attributeName === "style" && m.target && typeof m.target.hasAttribute === "function" && m.target.hasAttribute("data-rudex-theme-composer")) continue;
              if (emptyRespWatchActive || fullWatchActive) {
                if (m.type === "characterData") {
                  const pEl = m.target && (m.target.parentElement || m.target.parentNode);
                  if (pEl && typeof pEl.closest === "function") {
                    try {
                      if (pEl.closest('[data-testid="agent-response"][data-rudex-empty-response="1"]')) {
                        needsEmptyRespSync = true;
                      }
                    } catch (_e) {}
                  }
                  continue;
                }
                if (m.type === "childList") {
                  if (m.target && typeof m.target.closest === "function") {
                    try {
                      const respHost = m.target.closest('[data-testid="agent-response"]');
                      if (respHost && ((typeof respHost.getAttribute === "function" && respHost.getAttribute("data-rudex-empty-response") === "1") || (m.removedNodes && m.removedNodes.length > 0))) {
                        needsEmptyRespSync = true;
                      }
                    } catch (_e) {}
                  }
                  if (!needsEmptyRespSync && m.addedNodes && m.addedNodes.length > 0) {
                    for (let ai = 0; ai < m.addedNodes.length; ai += 1) {
                      const an = m.addedNodes[ai];
                      if (!an || an.nodeType !== 1) continue;
                      const isResp = (typeof an.getAttribute === "function" && an.getAttribute("data-testid") === "agent-response") ||
                        (typeof an.querySelector === "function" && Boolean(an.querySelector('[data-testid="agent-response"]')));
                      if (isResp) {
                        needsEmptyRespSync = true;
                        break;
                      }
                    }
                  }
                }
              } else if (m.type === "characterData") {
                continue;
              }
              if (!fullWatchActive) continue;
              if (isIgnoredMutationTarget(m.target)) continue;
              const isSideActiveAttr = m.type === "attributes" && (
                m.attributeName === "aria-current" ||
                m.attributeName === "aria-selected" ||
                m.attributeName === "data-active" ||
                m.attributeName === "data-selected" ||
                m.attributeName === "data-state"
              );
              const isStateAttr = isSideActiveAttr || (m.type === "attributes" && (m.attributeName === "aria-label" || m.attributeName === "aria-pressed" || m.attributeName === "type"));
              const tTag = m.target && m.target.tagName ? String(m.target.tagName).toUpperCase() : "";
              if (!isStateAttr && tTag && DICTATION_ANIM_TAGS.has(tTag)) continue;
              // Skip pure style/class/state mutations inside scrolling chat rows, step cards, tool calls, shimmers & spinners
              if (m.type === "attributes" && hasPaintedShellScan && m.target && typeof m.target.closest === "function") {
                try {
                  if (m.target.closest('[data-testid="agent-response"], [data-testid="user-message-bubble"], [data-index], [data-testid*="step-group"], [data-testid*="tool-call"], [role="progressbar"], .animate-spin, .animate-pulse')) {
                    if (!m.target.closest('[role="dialog"], [role="alertdialog"], [data-rudex-theme-composer="1"]')) continue;
                  }
                } catch (_se) {}
              }
              if (m.target && typeof m.target.closest === "function") {
                try {
                  // Skip Lexical text edits inside the editor node itself, but DO catch placeholder/slot mounts on editor-wrap & input-row!
                  if (m.target.closest('[contenteditable="true"], [role="textbox"], [data-rudex-comp-editor="1"]')) continue;
                  const insideComposer = Boolean(m.target.closest('[data-rudex-theme-composer="1"]'));
                  if (insideComposer) {
                    if (!isStateAttr && m.type === "attributes" && m.attributeName === "style" && m.target.closest('[data-rudex-comp-mic-active="1"], [data-rudex-comp-mic="1"], [data-rudex-comp-voice="1"]')) {
                      continue;
                    }
                    if (m.type === "childList" || isStateAttr || m.attributeName === "class") {
                      needsComposerSync = true;
                      continue;
                    }
                  }
                  const insideSidebar = Boolean(m.target.closest('aside, nav[aria-label], [data-testid="sidebar"], [data-rudex-bg-sidebar="1"]'));
                  if (insideSidebar) {
                    // Ignore Radix tooltip hover state flips (data-state="closed" <-> "delayed-open"/"instant-open") on sidebar buttons!
                    if (m.type === "attributes" && m.attributeName === "data-state") {
                      const dsVal = typeof m.target.getAttribute === "function" ? (m.target.getAttribute("data-state") || "") : "";
                      const wasAct = typeof m.target.getAttribute === "function" && m.target.getAttribute("data-rudex-sidebar-surface") === "active";
                      if (dsVal === "active" || dsVal === "inactive" || wasAct) {
                        needsSidebarSync = true;
                      }
                      continue;
                    }
                    if (isSideActiveAttr || m.attributeName === "class") {
                      needsSidebarSync = true;
                      const mCls = typeof m.target.className === "string" ? m.target.className : "";
                      if (isSideActiveAttr || !/\banimate-spin\b|\banimate-pulse\b/.test(mCls)) {
                        needsSidebarImmediate = true;
                      }
                      continue;
                    }
                    if (m.type === "childList") {
                      needsSidebarSync = true;
                    }
                  }
                } catch (_e) {}
              }
              if (m.type === "childList" && hasPaintedShellScan && m.target && typeof m.target.closest === "function") {
                try {
                  if (m.target.closest('main, [data-testid="conversation-view"], [data-testid="chat-container"]')) {
                    let onlyChatContent = true;
                    const checkList = [];
                    if (m.addedNodes && m.addedNodes.length) {
                      for (let ci = 0; ci < m.addedNodes.length; ci += 1) checkList.push(m.addedNodes[ci]);
                    }
                    if (m.removedNodes && m.removedNodes.length) {
                      for (let ci = 0; ci < m.removedNodes.length; ci += 1) checkList.push(m.removedNodes[ci]);
                    }
                    for (let ci = 0; ci < checkList.length; ci += 1) {
                      const cn = checkList[ci];
                      if (!cn || cn.nodeType !== 1) continue;
                      const cTag = String(cn.tagName || "").toUpperCase();
                      if (cTag === "HEADER" || cTag === "ASIDE" || cTag === "NAV" || cTag === "FORM" || cTag === "TEXTAREA") {
                        onlyChatContent = false;
                        break;
                      }
                      const cTid = typeof cn.getAttribute === "function" ? (cn.getAttribute("data-testid") || "") : "";
                      const isKnownChatItem =
                        cTid === "agent-response" ||
                        cTid === "user-message-bubble" ||
                        cTid === "user-message-content" ||
                        cTid.indexOf("thought") >= 0 ||
                        cTid.indexOf("thinking") >= 0 ||
                        cTid.indexOf("step-group") >= 0 ||
                        cTid.indexOf("tool-call") >= 0 ||
                        (typeof cn.hasAttribute === "function" && (cn.hasAttribute("data-markdown-root") || cn.hasAttribute("data-index")));
                      if (isKnownChatItem) continue;
                      if (typeof cn.querySelector === "function" && cn.querySelector('textarea, [contenteditable="true"], header, aside, [data-testid="sidebar"], [data-rudex-theme-composer="1"]')) {
                        onlyChatContent = false;
                        break;
                      }
                      if (!m.target.closest('[data-index], [data-testid="agent-response"], [data-markdown-root], [data-testid*="thought"], [data-testid*="step-group"]') && cTag !== "P" && cTag !== "SPAN" && cTag !== "LI" && cTag !== "PRE" && cTag !== "CODE" && cTag !== "STRONG" && cTag !== "EM") {
                        onlyChatContent = false;
                        break;
                      }
                    }
                    if (onlyChatContent) continue;
                  }
                } catch (_ce) {}
              }
              if (m.type === "childList" && ((m.addedNodes && m.addedNodes.length > 0) || (m.removedNodes && m.removedNodes.length > 0))) {
                if (m.addedNodes && m.addedNodes.length > 0) {
                  sawChildListOutsideEditor = true;
                }
                if (!needsPromptPaneScan && m.target && (typeof m.target.closest !== "function" || !m.target.closest('[data-index], [data-testid="agent-response"], [data-testid="user-message-bubble"], [data-markdown-root]'))) {
                  for (let pi = 0; m.addedNodes && pi < m.addedNodes.length; pi += 1) {
                    if (isStructuralPaneNode(m.addedNodes[pi])) { needsPromptPaneScan = true; break; }
                  }
                  for (let pi = 0; !needsPromptPaneScan && m.removedNodes && pi < m.removedNodes.length; pi += 1) {
                    const rn = m.removedNodes[pi];
                    if (rn && rn.nodeType === 1 && typeof rn.getAttribute === "function" && (rn.getAttribute("data-rudex-opaque-pane") === "1" || (typeof rn.querySelector === "function" && rn.querySelector('[data-rudex-opaque-pane="1"]')))) {
                      needsPromptPaneScan = true;
                      break;
                    }
                  }
                }
              }
              needsFullShellScan = true;
            }
            if (needsEmptyRespSync) {
              syncEmptyAgentResponsesNow();
            }
            if (!needsComposerSync && fullWatchActive && sawChildListOutsideEditor && hasUntaggedComposerInDoc()) {
              needsComposerSync = true;
            }
            if (needsComposerSync && fullWatchActive) {
              scheduleDeferredComposerSync();
            }
            if (needsSidebarSync && fullWatchActive && !isDictationActiveInDoc()) {
              if (needsSidebarImmediate) syncSidebarSurfacesNow();
              else scheduleDebouncedSidebarSync(false);
            } else if (needsSidebarSync && fullWatchActive) {
              ensureDictationResumeWatcher();
            }
            if (bootWallpaperDeferred && isHostAppShellPresent()) {
              if (fullWatchActive) scanWallpaperShells();
              bootWallpaperDeferred = false;
              syncBgBootVisibility();
            } else if (needsFullShellScan && fullWatchActive) {
              if (hasPaintedShellScan && isDictationActiveInDoc()) {
                ensureDictationResumeWatcher();
              } else {
                // On initial React app mount (before first painted shell scan) or whenever sidebar/header just mounted,
                // scan SYNCHRONOUSLY inside MutationObserver microtask so Frame 1 NEVER flashes stock Antigravity UI!
                const needImmediateBootScan = Boolean(
                  sawChildListOutsideEditor && (
                    !hasPaintedShellScan ||
                    (typeof doc.querySelector === "function" &&
                      !doc.querySelector('[data-rudex-bg-sidebar="1"], [data-rudex-sidebar-surface]') &&
                      doc.querySelector('aside, [data-testid="sidebar"], header, [data-testid="conversation-view"]'))
                  )
                );
                if (needImmediateBootScan) {
                  scanWallpaperShells();
                } else if (needsPromptPaneScan) {
                  schedulePromptShellScan();
                } else {
                  scheduleShellScan();
                }
              }
            }
          });
          const wantCharData = Boolean(
            emptyRespWatchActive &&
            typeof doc.querySelector === "function" &&
            doc.querySelector('[data-testid="agent-response"][data-rudex-empty-response="1"]')
          );
          applyShellObserverMode(watchTarget, wantCharData, false);
          shellObservedTarget = watchTarget;
        } catch (_e) {
          shellObserver = null;
          shellObservedTarget = null;
        }
      }
    }

    if (!shellResizeHandler && typeof win.addEventListener === "function") {
      shellResizeHandler = () => {
        healNarrowPaneScrollTrap();
        scheduleShellScan();
      };
      win.addEventListener("resize", shellResizeHandler);
    }

    shellWatchersAttached = !hasMo || Boolean(shellObserver);
    return didScan;
  }

  function safePlayVideo(videoEl) {
    if (!videoEl || typeof videoEl.play !== "function") return;
    try {
      const res = videoEl.play();
      if (res && typeof res.catch === "function") res.catch(() => {});
    } catch (_e) {}
  }

  function safePauseVideo(videoEl) {
    if (!videoEl || typeof videoEl.pause !== "function") return;
    try {
      videoEl.pause();
    } catch (_e) {}
  }

  function releaseVideoEl(videoEl) {
    if (!videoEl || videoEl.tagName !== "VIDEO") return;
    try {
      videoEl.onerror = null;
      videoEl.onload = null;
    } catch (_e) {}
    safePauseVideo(videoEl);
    try {
      if (typeof videoEl.removeAttribute === "function") videoEl.removeAttribute("src");
      if (typeof videoEl.load === "function") videoEl.load();
    } catch (_e) {}
  }

  function removeVideoListeners() {
    if (doc && videoVisHandler && typeof doc.removeEventListener === "function") {
      doc.removeEventListener("visibilitychange", videoVisHandler);
    }
    videoVisHandler = null;
    videoVisEl = null;
  }

  function attachVideoVisibilityOnce(videoEl) {
    if (!videoEl || videoVisEl === videoEl) return;
    removeVideoListeners();
    videoVisEl = videoEl;
    if (doc && typeof doc.addEventListener === "function") {
      videoVisHandler = () => {
        if (videoVisEl !== videoEl) return;
        if (videoPauseWhenHidden && doc.hidden) {
          safePauseVideo(videoEl);
        } else if (!bootWallpaperDeferred) {
          safePlayVideo(videoEl);
        }
      };
      doc.addEventListener("visibilitychange", videoVisHandler);
    }
  }

  function syncGradVisibilityState() {
    const hidden = Boolean(doc && doc.hidden);
    if (bgLayer && typeof bgLayer.setAttribute === "function") {
      bgLayer.setAttribute("data-hidden", hidden ? "1" : "0");
    }
    if (gradFlowChild && gradFlowChild.style) {
      gradFlowChild.style.animationPlayState = hidden ? "paused" : "";
    }
  }

  function removeGradListeners() {
    if (doc && gradVisHandler && typeof doc.removeEventListener === "function") {
      doc.removeEventListener("visibilitychange", gradVisHandler);
    }
    gradVisHandler = null;
  }

  function attachGradVisibility() {
    syncGradVisibilityState();
    if (gradVisHandler || !doc || typeof doc.addEventListener !== "function") return;
    gradVisHandler = () => syncGradVisibilityState();
    doc.addEventListener("visibilitychange", gradVisHandler);
  }

  function removeDomReadyListener() {
    if (doc && domReadyHandler && typeof doc.removeEventListener === "function") {
      doc.removeEventListener("DOMContentLoaded", domReadyHandler);
    }
    domReadyHandler = null;
  }

  function scheduleDomReadyRetry() {
    if (domReadyHandler || !doc || typeof doc.addEventListener !== "function") return;
    domReadyHandler = () => {
      removeDomReadyListener();
      applySync(currentConfig);
    };
    doc.addEventListener("DOMContentLoaded", domReadyHandler, { once: true });
  }

  function removeStyleNode() {
    if (!doc) return;
    const found = typeof doc.getElementById === "function" ? doc.getElementById(STYLE_ID) : styleNode;
    if (found && found.parentNode) {
      found.parentNode.removeChild(found);
    }
    styleNode = null;
  }

  function removeFontLinkNode() {
    if (!doc) return;
    const found = typeof doc.getElementById === "function" ? doc.getElementById(FONT_LINK_ID) : fontLinkNode;
    if (found) {
      try {
        found.onerror = null;
        found.onload = null;
      } catch (_e) {}
      if (found.parentNode) found.parentNode.removeChild(found);
    }
    fontLinkNode = null;
    lastFontHref = "";
  }

  function ensureFontLinkNode(href) {
    if (!doc || typeof doc.createElement !== "function") return;
    if (!href) {
      removeFontLinkNode();
      return;
    }
    if (href === lastFontHref && fontLinkNode && fontLinkNode.parentNode) return;
    let node = typeof doc.getElementById === "function" ? doc.getElementById(FONT_LINK_ID) : fontLinkNode;
    if (!node) {
      node = doc.createElement("link");
      node.id = FONT_LINK_ID;
      node.setAttribute("rel", "stylesheet");
      node.setAttribute("crossorigin", "anonymous");
      try { node.crossOrigin = "anonymous"; } catch (_e) {}
      node.setAttribute("referrerpolicy", "no-referrer");
      try { node.referrerPolicy = "no-referrer"; } catch (_e) {}
      node.setAttribute(IGNORE_ATTR, "1");
      node.onerror = () => {
        try { node.setAttribute("data-rudex-font-error", "1"); } catch (_e) {}
      };
      node.onload = () => {
        try { if (typeof node.removeAttribute === "function") node.removeAttribute("data-rudex-font-error"); } catch (_e) {}
      };
      const target = doc.head || doc.documentElement || doc.body;
      if (!target) return;
      target.appendChild(node);
    } else {
      try {
        if (typeof node.setAttribute === "function") {
          node.setAttribute("crossorigin", "anonymous");
          node.setAttribute("referrerpolicy", "no-referrer");
        }
        node.crossOrigin = "anonymous";
        node.referrerPolicy = "no-referrer";
        if (typeof node.removeAttribute === "function") node.removeAttribute("data-rudex-font-error");
      } catch (_e) {}
    }
    if (typeof node.setAttribute === "function") {
      node.setAttribute("href", href);
    } else {
      node.href = href;
    }
    fontLinkNode = node;
    lastFontHref = href;
  }

  function removeBgLayer() {
    removeVideoListeners();
    removeGradListeners();
    if (mediaChild) {
      try {
        mediaChild.onerror = null;
        mediaChild.onload = null;
      } catch (_e) {}
    }
    if (mediaChild && mediaChild.tagName === "VIDEO") {
      releaseVideoEl(mediaChild);
    }
    if (!doc) return;
    const found = typeof doc.getElementById === "function" ? doc.getElementById(BG_ID) : bgLayer;
    if (found && found.parentNode) {
      found.parentNode.removeChild(found);
    }
    bgLayer = null;
    mediaChild = null;
    gradFlowChild = null;
    tintChild = null;
    vignetteChild = null;
    scrimChild = null;
    activeVideoUrl = "";
  }

  function ensureStyleNode(cssText) {
    if (!doc || typeof doc.createElement !== "function") return;
    if (!cssText) {
      removeStyleNode();
      return;
    }
    let node = typeof doc.getElementById === "function" ? doc.getElementById(STYLE_ID) : styleNode;
    if (!node) {
      node = doc.createElement("style");
      node.id = STYLE_ID;
      node.setAttribute(IGNORE_ATTR, "1");
      const target = doc.head || doc.documentElement || doc.body;
      if (!target) return;
      target.appendChild(node);
    } else if (doc.head && typeof doc.head.appendChild === "function" && (node.parentNode !== doc.head || (doc.head.lastElementChild && doc.head.lastElementChild !== node))) {
      // Keep Rudex theme stylesheet at the very end of <head> so early t=0ms injection ALWAYS overrides Antigravity's later <link> stylesheets
      doc.head.appendChild(node);
    }
    if (node.textContent !== cssText) {
      node.textContent = cssText;
    }
    styleNode = node;
  }

  function ensureBgLayer(canvasBgHint) {
    if (!doc || typeof doc.createElement !== "function") return null;
    let layer = typeof doc.getElementById === "function" ? doc.getElementById(BG_ID) : bgLayer;
    if (!layer) {
      if (!doc.body && doc.readyState === "loading") {
        scheduleDomReadyRetry();
        return null;
      }
      const mountTarget = doc.body || doc.documentElement;
      if (!mountTarget) return null;
      layer = doc.createElement("div");
      layer.id = BG_ID;
      layer.setAttribute(IGNORE_ATTR, "1");
      layer.setAttribute("aria-hidden", "true");
      layer.style.position = "fixed";
      layer.style.inset = "0";
      layer.style.width = "100%";
      layer.style.height = "100%";
      layer.style.zIndex = mountTarget === doc.body ? "-1" : "0";
      layer.style.pointerEvents = "none";
      layer.style.overflow = "hidden";
      if (canvasBgHint) layer.style.backgroundColor = canvasBgHint;
      if (mountTarget.firstChild && typeof mountTarget.insertBefore === "function") {
        mountTarget.insertBefore(layer, mountTarget.firstChild);
      } else {
        mountTarget.appendChild(layer);
      }
    } else {
      if (bgLayer !== layer) {
        if (typeof layer.querySelectorAll === "function") {
          const staleVideos = layer.querySelectorAll("video");
          for (let vi = 0; staleVideos && vi < staleVideos.length; vi += 1) {
            releaseVideoEl(staleVideos[vi]);
          }
        }
        if (typeof layer.removeChild === "function") {
          while (layer.firstChild) {
            layer.removeChild(layer.firstChild);
          }
        } else {
          layer.textContent = "";
        }
        mediaChild = null;
        scrimChild = null;
      }
      if (layer.style) {
        layer.style.backgroundColor = canvasBgHint || "";
      }
    }
    bgLayer = layer;
    syncBgBootVisibility();
    return layer;
  }

  function ensureScrim(layer, dimPct, isLight) {
    if (!doc || !layer) return;
    if (!scrimChild || scrimChild.parentNode !== layer) {
      scrimChild = doc.createElement("div");
      scrimChild.setAttribute("data-role", "scrim");
      scrimChild.style.position = "absolute";
      scrimChild.style.inset = "0";
      scrimChild.style.pointerEvents = "none";
      layer.appendChild(scrimChild);
    }
    const dimAlpha = Math.round(teClamp(dimPct, 0, 85, 45)) / 100;
    scrimChild.style.backgroundColor = isLight
      ? `rgba(246, 247, 250, ${dimAlpha})`
      : `rgba(6, 7, 10, ${dimAlpha})`;
  }

  function removeTintChild() {
    if (tintChild && tintChild.parentNode) {
      tintChild.parentNode.removeChild(tintChild);
    }
    tintChild = null;
  }

  function removeVignetteChild() {
    if (vignetteChild && vignetteChild.parentNode) {
      vignetteChild.parentNode.removeChild(vignetteChild);
    }
    vignetteChild = null;
  }

  function ensureVignetteLayer(layer, wp) {
    const vig = Math.round(teClamp(wp.vignette, 0, 90, 0));
    if (!doc || !layer || vig <= 0) {
      removeVignetteChild();
      return;
    }
    if (!vignetteChild || vignetteChild.parentNode !== layer) {
      vignetteChild = doc.createElement("div");
      vignetteChild.setAttribute("data-role", "bg-vignette");
      vignetteChild.style.position = "absolute";
      vignetteChild.style.inset = "0";
      vignetteChild.style.pointerEvents = "none";
      if (scrimChild && scrimChild.parentNode === layer && typeof layer.insertBefore === "function") {
        layer.insertBefore(vignetteChild, scrimChild);
      } else {
        layer.appendChild(vignetteChild);
      }
    }
    const innerStop = Math.max(15, 65 - Math.round(vig * 0.45));
    const alpha = (vig / 100).toFixed(2);
    vignetteChild.style.backgroundImage = `radial-gradient(ellipse at center, transparent ${innerStop}%, rgba(0, 0, 0, ${alpha}) 100%)`;
  }

  function ensureTintLayer(layer, wp) {
    if (!doc || !layer || !wp.tintEnabled || wp.tintOpacity <= 0) {
      removeTintChild();
      return;
    }
    if (!tintChild || tintChild.parentNode !== layer) {
      tintChild = doc.createElement("div");
      tintChild.setAttribute("data-role", "bg-tint");
      tintChild.style.position = "absolute";
      tintChild.style.inset = "0";
      tintChild.style.pointerEvents = "none";
      if (vignetteChild && vignetteChild.parentNode === layer && typeof layer.insertBefore === "function") {
        layer.insertBefore(tintChild, vignetteChild);
      } else if (scrimChild && scrimChild.parentNode === layer && typeof layer.insertBefore === "function") {
        layer.insertBefore(tintChild, scrimChild);
      } else {
        layer.appendChild(tintChild);
      }
    }
    tintChild.style.backgroundImage = teBuildGradientCss(wp);
    tintChild.style.opacity = String(Math.round(teClamp(wp.tintOpacity, 0, 75, 35)) / 100);
    tintChild.style.mixBlendMode = wp.tintBlend || "normal";
  }

  function applyWallpaper(cfg, isLight) {
    const wp = cfg.wallpaper;
    if (wp.type === "none") {
      if (wallpaperActive) {
        wallpaperActive = false;
        if (!themeScanActive) clearWallpaperShells();
      }
      removeBgLayer();
      return;
    }
    const resolvedSrc = resolveWallpaperSrc(cfg);
    if ((wp.type === "image" || wp.type === "video") && !resolvedSrc) {
      if (wallpaperActive) {
        wallpaperActive = false;
        if (!themeScanActive) clearWallpaperShells();
      }
      removeBgLayer();
      return;
    }

    const rvBg = cfg.presetId !== "native" ? teResolveThemeVars(cfg) : null;
    const layer = ensureBgLayer(rvBg ? rvBg.canvasBg : "");
    if (!layer) return;

    wallpaperActive = true;
    ensureShellWatchers();

    const filterParts = [];
    if (wp.blur > 0) filterParts.push(`blur(${wp.blur}px)`);
    if (wp.brightness !== 100) filterParts.push(`brightness(${wp.brightness}%)`);
    if (wp.contrast !== 100) filterParts.push(`contrast(${wp.contrast}%)`);
    if (wp.saturate !== 100) filterParts.push(`saturate(${wp.saturate}%)`);
    if (wp.hue !== 0) filterParts.push(`hue-rotate(${wp.hue}deg)`);
    const filterCss = filterParts.length > 0 ? filterParts.join(" ") : "none";
    const opacityVal = String(Math.round(teClamp(wp.opacity, 15, 100, 85)) / 100);
    const baseScale = wp.scale / 100;
    const effScale = wp.blur > 0 ? (wp.scale >= 100 ? Math.max(baseScale, 1.06) : baseScale * 1.04) : baseScale;
    const posStr = `${Math.round(teClamp(wp.posX, 0, 100, 50))}% ${Math.round(teClamp(wp.posY, 0, 100, 50))}%`;
    const transformParts = [];
    if (wp.offsetX !== 0 || wp.offsetY !== 0) {
      transformParts.push(`translate3d(${wp.offsetX}%, ${wp.offsetY}%, 0)`);
    }
    if (wp.rotate !== 0) {
      transformParts.push(`rotate(${wp.rotate}deg)`);
    }
    if (wp.flipX || wp.flipY) {
      const sx = wp.flipX ? -effScale : effScale;
      const sy = wp.flipY ? -effScale : effScale;
      transformParts.push(`scale(${sx.toFixed(2)}, ${sy.toFixed(2)})`);
    } else if (Math.abs(effScale - 1) > 0.001) {
      transformParts.push(`scale(${effScale.toFixed(2)})`);
    }
    const transformCss = transformParts.length > 0 ? transformParts.join(" ") : "none";

    if (wp.type === "video") {
      removeGradListeners();
      gradFlowChild = null;
      const prevPauseWhenHidden = videoPauseWhenHidden;
      videoPauseWhenHidden = Boolean(wp.pauseWhenHidden);
      const needNewVideo = !mediaChild || mediaChild.tagName !== "VIDEO" || activeVideoUrl !== resolvedSrc;
      const shouldAutoplay = !bootWallpaperDeferred && !(videoPauseWhenHidden && doc && doc.hidden);
      if (needNewVideo) {
        removeVideoListeners();
        if (mediaChild && mediaChild.parentNode) {
          try {
            mediaChild.onerror = null;
            mediaChild.onload = null;
          } catch (_e) {}
          if (mediaChild.tagName === "VIDEO") releaseVideoEl(mediaChild);
          mediaChild.parentNode.removeChild(mediaChild);
        }
        const vid = doc.createElement("video");
        vid.setAttribute("data-role", "bg-video");
        if (shouldAutoplay) {
          vid.setAttribute("autoplay", "");
        }
        vid.setAttribute("muted", "");
        vid.setAttribute("loop", "");
        vid.setAttribute("playsinline", "");
        vid.autoplay = shouldAutoplay;
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        vid.preload = "metadata";
        const targetVideoSrc = resolvedSrc;
        vid.onerror = () => {
          if (activeVideoUrl === targetVideoSrc) {
            handleWallpaperMediaFailure(targetVideoSrc);
          }
        };
        vid.onloadeddata = () => {
          if (activeVideoUrl === targetVideoSrc && (failedMediaUrl === targetVideoSrc || mediaRetryUrl === targetVideoSrc)) {
            resetMediaFailureState();
          }
        };
        vid.src = resolvedSrc;
        vid.style.position = "absolute";
        vid.style.inset = "0";
        vid.style.width = "100%";
        vid.style.height = "100%";
        vid.style.minWidth = "100%";
        vid.style.minHeight = "100%";
        vid.style.maxWidth = "none";
        vid.style.maxHeight = "none";
        vid.style.display = "block";
        vid.style.pointerEvents = "none";
        const beforeOverlay = (tintChild && tintChild.parentNode === layer)
          ? tintChild
          : ((vignetteChild && vignetteChild.parentNode === layer)
            ? vignetteChild
            : ((scrimChild && scrimChild.parentNode === layer) ? scrimChild : null));
        if (beforeOverlay && typeof layer.insertBefore === "function") {
          layer.insertBefore(vid, beforeOverlay);
        } else {
          layer.appendChild(vid);
        }
        mediaChild = vid;
        activeVideoUrl = resolvedSrc;
        if (shouldAutoplay) {
          safePlayVideo(vid);
        }
      } else {
        mediaChild.autoplay = shouldAutoplay;
        if (shouldAutoplay) {
          if (typeof mediaChild.setAttribute === "function") mediaChild.setAttribute("autoplay", "");
          if (prevPauseWhenHidden && !videoPauseWhenHidden) {
            safePlayVideo(mediaChild);
          }
        } else {
          if (typeof mediaChild.removeAttribute === "function") mediaChild.removeAttribute("autoplay");
          if (videoPauseWhenHidden && doc && doc.hidden) {
            safePauseVideo(mediaChild);
          }
        }
      }
      mediaChild.style.objectFit = wp.fit || "cover";
      mediaChild.style.objectPosition = posStr;
      mediaChild.style.transformOrigin = posStr;
      mediaChild.style.filter = filterCss;
      mediaChild.style.opacity = opacityVal;
      mediaChild.style.transform = transformCss;
      try {
        if (Number.isFinite(wp.playbackRate)) {
          mediaChild.playbackRate = wp.playbackRate;
        }
      } catch (_e) {}
      ensureTintLayer(layer, wp);
      ensureVignetteLayer(layer, wp);
      attachVideoVisibilityOnce(mediaChild);
      ensureScrim(layer, wp.dim, isLight);
      return;
    }

    removeVideoListeners();
    activeVideoUrl = "";

    if (wp.type === "image") {
      removeGradListeners();
      gradFlowChild = null;
      if (!mediaChild || mediaChild.tagName !== "IMG") {
        if (mediaChild && mediaChild.parentNode) {
          try {
            mediaChild.onerror = null;
            mediaChild.onload = null;
          } catch (_e) {}
          if (mediaChild.tagName === "VIDEO") releaseVideoEl(mediaChild);
          mediaChild.parentNode.removeChild(mediaChild);
        }
        const img = doc.createElement("img");
        img.setAttribute("data-role", "bg-image");
        img.alt = "";
        img.style.position = "absolute";
        img.style.inset = "0";
        img.style.width = "100%";
        img.style.height = "100%";
        img.style.minWidth = "100%";
        img.style.minHeight = "100%";
        img.style.maxWidth = "none";
        img.style.maxHeight = "none";
        img.style.display = "block";
        img.style.pointerEvents = "none";
        const beforeOverlay = (tintChild && tintChild.parentNode === layer)
          ? tintChild
          : ((vignetteChild && vignetteChild.parentNode === layer)
            ? vignetteChild
            : ((scrimChild && scrimChild.parentNode === layer) ? scrimChild : null));
        if (beforeOverlay && typeof layer.insertBefore === "function") {
          layer.insertBefore(img, beforeOverlay);
        } else {
          layer.appendChild(img);
        }
        mediaChild = img;
      }
      const targetImgSrc = resolvedSrc;
      const imgRef = mediaChild;
      imgRef.onerror = () => {
        if (!imgRef || mediaChild !== imgRef) return;
        const curSrc = typeof imgRef.getAttribute === "function" ? (imgRef.getAttribute("src") || imgRef.src) : imgRef.src;
        if (curSrc === targetImgSrc) {
          handleWallpaperMediaFailure(targetImgSrc);
        }
      };
      imgRef.onload = () => {
        if (!imgRef || mediaChild !== imgRef) return;
        if (failedMediaUrl === targetImgSrc || mediaRetryUrl === targetImgSrc) {
          resetMediaFailureState();
        }
      };
      if (mediaChild.getAttribute("src") !== resolvedSrc) {
        mediaChild.setAttribute("src", resolvedSrc);
      }
      mediaChild.style.objectFit = wp.fit || "cover";
      mediaChild.style.objectPosition = posStr;
      mediaChild.style.transformOrigin = posStr;
      mediaChild.style.filter = filterCss;
      mediaChild.style.opacity = opacityVal;
      mediaChild.style.transform = transformCss;
      ensureTintLayer(layer, wp);
      ensureVignetteLayer(layer, wp);
      ensureScrim(layer, wp.dim, isLight);
      return;
    }

    removeTintChild();
    if (!mediaChild || mediaChild.getAttribute("data-role") !== "bg-gradient") {
      if (mediaChild && mediaChild.parentNode) {
        try {
          mediaChild.onerror = null;
          mediaChild.onload = null;
        } catch (_e) {}
        if (mediaChild.tagName === "VIDEO") releaseVideoEl(mediaChild);
        mediaChild.parentNode.removeChild(mediaChild);
      }
      const gradWrap = doc.createElement("div");
      gradWrap.setAttribute("data-role", "bg-gradient");
      gradWrap.style.position = "absolute";
      gradWrap.style.inset = "0";
      gradWrap.style.overflow = "hidden";
      gradWrap.style.pointerEvents = "none";

      const flowEl = doc.createElement("div");
      flowEl.setAttribute("data-role", "bg-gradient-flow");
      flowEl.style.position = "absolute";
      flowEl.style.pointerEvents = "none";
      gradWrap.appendChild(flowEl);

      const beforeOverlay = (tintChild && tintChild.parentNode === layer)
        ? tintChild
        : ((vignetteChild && vignetteChild.parentNode === layer)
          ? vignetteChild
          : ((scrimChild && scrimChild.parentNode === layer) ? scrimChild : null));
      if (beforeOverlay && typeof layer.insertBefore === "function") {
        layer.insertBefore(gradWrap, beforeOverlay);
      } else {
        layer.appendChild(gradWrap);
      }
      mediaChild = gradWrap;
      gradFlowChild = flowEl;
    } else if (!gradFlowChild || gradFlowChild.parentNode !== mediaChild) {
      const flowEl = doc.createElement("div");
      flowEl.setAttribute("data-role", "bg-gradient-flow");
      flowEl.style.position = "absolute";
      flowEl.style.pointerEvents = "none";
      mediaChild.appendChild(flowEl);
      gradFlowChild = flowEl;
    }

    mediaChild.style.filter = filterCss;
    mediaChild.style.opacity = opacityVal;
    mediaChild.style.transform = transformCss;

    gradFlowChild.style.backgroundImage = teBuildGradientCss(wp);
    if (wp.gradAnimated) {
      gradFlowChild.style.inset = "-50%";
      gradFlowChild.style.width = "200%";
      gradFlowChild.style.height = "200%";
      gradFlowChild.style.willChange = "transform";
      gradFlowChild.style.animation = `rudex-grad-flow ${wp.gradSpeed}s linear infinite`;
      attachGradVisibility();
    } else {
      removeGradListeners();
      gradFlowChild.style.inset = "0";
      gradFlowChild.style.width = "100%";
      gradFlowChild.style.height = "100%";
      gradFlowChild.style.willChange = "auto";
      gradFlowChild.style.animation = "none";
      gradFlowChild.style.animationPlayState = "";
      gradFlowChild.style.transform = "none";
    }

    ensureVignetteLayer(layer, wp);
    ensureScrim(layer, wp.dim, isLight);
  }

  function restoreShieldedNode(el, saved) {
    if (!el || !saved) return;
    try {
      if (typeof el.removeAttribute === "function") {
        el.removeAttribute("data-rudex-hard-hidden");
        if (saved.hadInert) {
          el.setAttribute("inert", saved.inertAttr);
        } else {
          el.removeAttribute("inert");
        }
        if (saved.hadAriaHidden) {
          el.setAttribute("aria-hidden", saved.ariaHidden);
        } else {
          el.removeAttribute("aria-hidden");
        }
        if (saved.hadTabIndex) {
          el.setAttribute("tabindex", saved.tabIndex);
        } else {
          el.removeAttribute("tabindex");
        }
      }
      if ("inert" in el) {
        el.inert = Boolean(saved.inertProp);
      }
    } catch (_re) {}
  }

  function clearHiddenElementsShield() {
    activeHiddenSelectors = [];
    if (hiddenShieldAttached && hiddenShieldHandler && doc && typeof doc.removeEventListener === "function") {
      for (let i = 0; i < HIDDEN_SHIELD_EVENTS.length; i += 1) {
        try { doc.removeEventListener(HIDDEN_SHIELD_EVENTS[i], hiddenShieldHandler, true); } catch (_e) {}
      }
    }
    hiddenShieldAttached = false;
    hiddenShieldHandler = null;
    if (shieldedNodes.size > 0) {
      const prevWriting = isWritingInternalStyle;
      isWritingInternalStyle = true;
      try {
        for (const [el, saved] of shieldedNodes.entries()) {
          restoreShieldedNode(el, saved);
        }
        shieldedNodes.clear();
      } finally {
        isWritingInternalStyle = prevWriting;
      }
    }
  }

  function isProtectedShieldNode(el) {
    if (!el || el.nodeType !== 1) return true;
    const tag = el.tagName ? String(el.tagName).toUpperCase() : "";
    if (tag === "HTML" || tag === "BODY") return true;
    if (el.id === HOST_ID || el.id === BG_ID || el.id === "rudex-studio-host" || el.id === "rudex-bg") return true;
    if (typeof el.closest === "function") {
      try {
        if (el.closest("#rudex-studio-host, #rudex-bg")) return true;
      } catch (_ce) {}
    }
    if (doc && typeof doc.getElementById === "function" && typeof el.contains === "function") {
      try {
        const hostEl = doc.getElementById(HOST_ID) || doc.getElementById("rudex-studio-host");
        if (hostEl && el.contains(hostEl)) return true;
        const bgEl = doc.getElementById(BG_ID) || doc.getElementById("rudex-bg");
        if (bgEl && el.contains(bgEl)) return true;
      } catch (_cne) {}
    }
    return false;
  }

  function isTargetInsideHiddenSelector(target) {
    if (isProtectedShieldNode(target)) return false;
    if (typeof target.closest === "function") {
      try {
        const hardEl = target.closest('[data-rudex-hard-hidden="1"]');
        if (hardEl && !isProtectedShieldNode(hardEl)) return true;
      } catch (_ce) {}
    } else if (typeof target.getAttribute === "function" && target.getAttribute("data-rudex-hard-hidden") === "1") {
      return true;
    }
    for (let i = 0; i < activeHiddenSelectors.length; i += 1) {
      const sel = activeHiddenSelectors[i];
      if (!sel) continue;
      try {
        if (typeof target.matches === "function" && target.matches(sel)) return true;
        const ancEl = typeof target.closest === "function" ? target.closest(sel) : null;
        if (ancEl && !isProtectedShieldNode(ancEl)) return true;
      } catch (_me) {}
    }
    return false;
  }

  function syncHiddenShieldNodes() {
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    const matched = new Set();
    for (let i = 0; i < activeHiddenSelectors.length; i += 1) {
      const sel = activeHiddenSelectors[i];
      if (!sel) continue;
      try {
        const nodes = doc.querySelectorAll(sel);
        for (let j = 0; nodes && j < nodes.length; j += 1) {
          const el = nodes[j];
          if (isProtectedShieldNode(el)) continue;
          matched.add(el);
        }
      } catch (_qe) {}
    }
    const prevWriting = isWritingInternalStyle;
    isWritingInternalStyle = true;
    try {
      for (const [prevEl, saved] of Array.from(shieldedNodes.entries())) {
        if (!matched.has(prevEl) || prevEl.isConnected === false) {
          restoreShieldedNode(prevEl, saved);
          shieldedNodes.delete(prevEl);
        }
      }
      for (const el of matched) {
        if (!shieldedNodes.has(el)) {
          const hasAttr = typeof el.hasAttribute === "function";
          const getAttr = typeof el.getAttribute === "function";
          shieldedNodes.set(el, {
            hadInert: hasAttr ? el.hasAttribute("inert") : false,
            inertAttr: getAttr ? (el.getAttribute("inert") || "") : "",
            inertProp: Boolean(el.inert),
            hadAriaHidden: hasAttr ? el.hasAttribute("aria-hidden") : false,
            ariaHidden: getAttr ? (el.getAttribute("aria-hidden") || "") : "",
            hadTabIndex: hasAttr ? el.hasAttribute("tabindex") : false,
            tabIndex: getAttr ? (el.getAttribute("tabindex") || "") : "",
          });
        }
        try {
          if (typeof el.setAttribute === "function") {
            if (el.getAttribute("data-rudex-hard-hidden") !== "1") el.setAttribute("data-rudex-hard-hidden", "1");
            if (!el.hasAttribute || !el.hasAttribute("inert")) el.setAttribute("inert", "");
            if (el.getAttribute("aria-hidden") !== "true") el.setAttribute("aria-hidden", "true");
            if (el.getAttribute("tabindex") !== "-1") el.setAttribute("tabindex", "-1");
          }
          el.inert = true;
        } catch (_se) {}
      }
    } finally {
      isWritingInternalStyle = prevWriting;
    }
  }

  function syncHiddenElementsShield(cfg) {
    const nextSelectors = teGetActiveHiddenSelectors(cfg);
    if (nextSelectors.length === 0) {
      if (hiddenShieldAttached || shieldedNodes.size > 0 || activeHiddenSelectors.length > 0) {
        clearHiddenElementsShield();
      }
      return;
    }
    activeHiddenSelectors = nextSelectors;
    syncHiddenShieldNodes();
    if (!hiddenShieldAttached && doc && typeof doc.addEventListener === "function") {
      hiddenShieldHandler = (ev) => {
        if (!ev || activeHiddenSelectors.length === 0) return;
        if (ev.type === "keydown") {
          const k = ev.key;
          if (k !== "Enter" && k !== " " && k !== "Spacebar") return;
        }
        const rawTarget = ev.target;
        const targetEl = rawTarget && rawTarget.nodeType === 1 ? rawTarget : (rawTarget && rawTarget.parentElement ? rawTarget.parentElement : null);
        if (!targetEl) return;
        if (isTargetInsideHiddenSelector(targetEl)) {
          try { if (typeof ev.preventDefault === "function") ev.preventDefault(); } catch (_e1) {}
          try { if (typeof ev.stopPropagation === "function") ev.stopPropagation(); } catch (_e2) {}
          try { if (typeof ev.stopImmediatePropagation === "function") ev.stopImmediatePropagation(); } catch (_e3) {}
        }
      };
      for (let i = 0; i < HIDDEN_SHIELD_EVENTS.length; i += 1) {
        try { doc.addEventListener(HIDDEN_SHIELD_EVENTS[i], hiddenShieldHandler, true); } catch (_ae) {}
      }
      hiddenShieldAttached = true;
    }
  }

  function resolveAutumnLeavesFactory() {
    if (typeof options.createSeasonalComposerEngine === "function") return options.createSeasonalComposerEngine;
    if (typeof options.createAutumnLeavesEngine === "function") return options.createAutumnLeavesEngine;
    if (typeof createSeasonalComposerEngine === "function") return createSeasonalComposerEngine;
    if (typeof createAutumnLeavesEngine === "function") return createAutumnLeavesEngine;
    if (win && win.__RUDEX_SEASONAL__) {
      if (typeof win.__RUDEX_SEASONAL__.createSeasonalComposerEngine === "function") {
        return win.__RUDEX_SEASONAL__.createSeasonalComposerEngine;
      }
      if (typeof win.__RUDEX_SEASONAL__.createAutumnLeavesEngine === "function") {
        return win.__RUDEX_SEASONAL__.createAutumnLeavesEngine;
      }
    }
    if (typeof globalThis !== "undefined" && globalThis.__RUDEX_SEASONAL__) {
      if (typeof globalThis.__RUDEX_SEASONAL__.createSeasonalComposerEngine === "function") {
        return globalThis.__RUDEX_SEASONAL__.createSeasonalComposerEngine;
      }
      if (typeof globalThis.__RUDEX_SEASONAL__.createAutumnLeavesEngine === "function") {
        return globalThis.__RUDEX_SEASONAL__.createAutumnLeavesEngine;
      }
    }
    return null;
  }

  function getComposerAnchors() {
    const out = [];
    const seen = new Set();
    const isCcStyle = Boolean(currentConfig && currentConfig.uiStyle && currentConfig.uiStyle.composer === "claude-code");
    const pushAnchor = (el) => {
      if (!el || seen.has(el) || el.nodeType !== 1) return;
      if (el.isConnected === false) return;
      if (typeof el.closest === "function") {
        try {
          if (el.closest('.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"], #rudex-studio-host, #rudex-bg')) {
            return;
          }
        } catch (_ce) {}
      }
      if (teHasClass(el, "agy-floating-composer-pill")) return;
      seen.add(el);
      let card = el;
      if (typeof el.querySelector === "function") {
        try {
          card = (isCcStyle && el.querySelector('[data-rudex-comp-input-row="1"]'))
            || el.querySelector(".surface-composer-card")
            || el;
        } catch (_qe) {
          card = el;
        }
      }
      out.push({ outer: el, card });
    };
    for (let i = 0; i < lastComposerAnchors.length; i += 1) {
      pushAnchor(lastComposerAnchors[i]);
    }
    if (doc && typeof doc.querySelectorAll === "function") {
      try {
        const tagged = doc.querySelectorAll('[data-rudex-theme-composer="1"], .surface-composer, #antigravity\\.agentSidePanelInputBox, [data-testid="agent-input-box"]');
        for (let i = 0; tagged && i < tagged.length; i += 1) {
          const node = tagged[i];
          if (!node) continue;
          // Prefer inner .surface-composer over outer [data-testid="agent-input-box"] wrapper to avoid duplicate canvases
          if (typeof node.getAttribute === "function" && node.getAttribute("data-testid") === "agent-input-box" && typeof node.querySelector === "function") {
            const innerSurf = node.querySelector(".surface-composer, #antigravity\\.agentSidePanelInputBox");
            if (innerSurf) {
              pushAnchor(innerSurf);
              continue;
            }
          }
          pushAnchor(node);
        }
      } catch (_qe2) {}
    }
    return out;
  }

  function syncAutumnEngine(cfg, isLight) {
    const eff = (cfg && cfg.composerEffect) || ((cfg && cfg.seasonalSnow === false) ? "none" : "snow");
    const sc = (cfg && cfg.snowConfig) || TE_DEFAULT_SNOW_CONFIG;
    const useNativeSnow = eff === "snow" && sc.engine === "native";
    const wantRudexSnow = eff === "snow" && !useNativeSnow;
    const wantAutumn = eff === "autumn";
    const wantSeasonal = wantAutumn || wantRudexSnow;
    seasonalActive = wantSeasonal;
    if (!wantSeasonal) {
      if (autumnEngine && typeof autumnEngine.apply === "function") {
        const prevWriting = isWritingInternalStyle;
        isWritingInternalStyle = true;
        try {
          autumnEngine.apply({ enabled: false });
        } catch (_ae) {
        } finally {
          isWritingInternalStyle = prevWriting;
        }
      }
      return;
    }
    if (!autumnEngine) {
      const factory = resolveAutumnLeavesFactory();
      if (typeof factory !== "function") return;
      try {
        autumnEngine = factory({ doc, win, getComposerAnchors });
      } catch (_fe) {
        autumnEngine = null;
        return;
      }
    }
    if (wantRudexSnow) {
      removeSyntheticComposerSnow(null);
    }
    if (autumnEngine && typeof autumnEngine.apply === "function") {
      const rv = teResolveThemeVars(cfg);
      const al = (cfg && cfg.autumnLeaves) || TE_DEFAULT_AUTUMN_LEAVES;
      const accentForSeasonal = cfg && cfg.customAccent && rv ? rv.accentColor : "";
      const payload = wantAutumn
        ? {
            enabled: true,
            mode: "autumn",
            isLight: Boolean(isLight),
            density: al.density,
            wind: al.wind,
            fallHeight: Number.isFinite(Number(al.fallHeight)) ? Number(al.fallHeight) : TE_DEFAULT_AUTUMN_LEAVES.fallHeight,
            pile: al.pile,
            pileMode: al.pileMode || (al.pile === false ? "none" : TE_DEFAULT_AUTUMN_LEAVES.pileMode),
            pileAmount: Number.isFinite(Number(al.pileAmount)) ? Number(al.pileAmount) : TE_DEFAULT_AUTUMN_LEAVES.pileAmount,
            pileCursor: al.pileCursor !== false,
            cornerGlow: al.cornerGlow,
            typingGust: al.typingGust,
            cursorRepel: al.cursorRepel !== false,
            cursorFade: al.cursorFade === true,
            cursorStrength: Number.isFinite(Number(al.cursorStrength)) ? Number(al.cursorStrength) : 100,
            pauseOnBlur: al.pauseOnBlur !== false,
            fpsMode: al.fpsMode || "auto",
            palette: al.palette,
            accentColor: accentForSeasonal,
            uiStyle: (cfg && cfg.uiStyle && cfg.uiStyle.composer) || "antigravity",
          }
        : {
            enabled: true,
            mode: "snow",
            isLight: Boolean(isLight),
            density: sc.density,
            wind: sc.wind,
            fallHeight: Number.isFinite(Number(sc.fallHeight)) ? Number(sc.fallHeight) : TE_DEFAULT_SNOW_CONFIG.fallHeight,
            pile: sc.pile,
            pileMode: sc.pileMode || (sc.pile === false ? "none" : TE_DEFAULT_SNOW_CONFIG.pileMode),
            pileAmount: Number.isFinite(Number(sc.pileAmount)) ? Number(sc.pileAmount) : TE_DEFAULT_SNOW_CONFIG.pileAmount,
            pileCursor: sc.pileCursor !== false,
            cornerGlow: sc.cornerGlow,
            typingGust: sc.typingGust,
            cursorRepel: sc.cursorRepel !== false,
            cursorFade: sc.cursorFade === true,
            cursorStrength: Number.isFinite(Number(sc.cursorStrength)) ? Number(sc.cursorStrength) : 100,
            pauseOnBlur: sc.pauseOnBlur !== false,
            fpsMode: sc.fpsMode || "auto",
            palette: sc.palette || "classic",
            accentColor: accentForSeasonal,
            uiStyle: (cfg && cfg.uiStyle && cfg.uiStyle.composer) || "antigravity",
          };
      const prevWriting = isWritingInternalStyle;
      isWritingInternalStyle = true;
      try {
        autumnEngine.apply(payload);
      } catch (_ae2) {
      } finally {
        isWritingInternalStyle = prevWriting;
      }
    }
  }

  function resolveExplicitHostThemeAttr() {
    const htmlEl = doc && doc.documentElement ? doc.documentElement : null;
    const bodyEl = doc && doc.body ? doc.body : null;
    if (htmlEl) {
      const htmlTheme = teMatchExplicitThemeToken(teGetAttr(htmlEl, "data-theme"));
      if (htmlTheme !== null) return htmlTheme;
      const htmlAgy = teMatchExplicitThemeToken(teGetAttr(htmlEl, "data-agy-theme"));
      if (htmlAgy !== null) return htmlAgy;
      if (teHasClass(htmlEl, "light")) return true;
      if (teHasClass(htmlEl, "dark")) return false;
    }
    if (bodyEl) {
      const bodyTheme = teMatchExplicitThemeToken(teGetAttr(bodyEl, "data-theme"));
      if (bodyTheme !== null) return bodyTheme;
      const bodyAgy = teMatchExplicitThemeToken(teGetAttr(bodyEl, "data-agy-theme"));
      if (bodyAgy !== null) return bodyAgy;
      if (teHasClass(bodyEl, "light") || teHasClass(bodyEl, "vscode-light")) return true;
      if (teHasClass(bodyEl, "dark") || teHasClass(bodyEl, "vscode-dark")) return false;
    }
    return null;
  }

  function buildHostThemeSig() {
    const htmlEl = doc && doc.documentElement ? doc.documentElement : null;
    const bodyEl = doc && doc.body ? doc.body : null;
    const hCls = htmlEl ? (teGetAttr(htmlEl, "class") || String(htmlEl.className || "")) : "";
    const hDt = htmlEl ? teGetAttr(htmlEl, "data-theme") : "";
    const hAgy = htmlEl ? teGetAttr(htmlEl, "data-agy-theme") : "";
    const hBg = htmlEl && htmlEl.style ? String(htmlEl.style.backgroundColor || "") : "";
    const hBgVar = htmlEl && htmlEl.style && typeof htmlEl.style.getPropertyValue === "function" ? String(htmlEl.style.getPropertyValue("--background") || "").trim() : "";
    const hCs = htmlEl && htmlEl.style ? String(htmlEl.style.colorScheme || "") : "";
    const bCls = bodyEl ? (teGetAttr(bodyEl, "class") || String(bodyEl.className || "")) : "";
    const bDt = bodyEl ? teGetAttr(bodyEl, "data-theme") : "";
    const bAgy = bodyEl ? teGetAttr(bodyEl, "data-agy-theme") : "";
    const bBg = bodyEl && bodyEl.style ? String(bodyEl.style.backgroundColor || "") : "";
    const bBgVar = bodyEl && bodyEl.style && typeof bodyEl.style.getPropertyValue === "function" ? String(bodyEl.style.getPropertyValue("--background") || "").trim() : "";
    const bCs = bodyEl && bodyEl.style ? String(bodyEl.style.colorScheme || "") : "";
    let mqLight = "";
    try {
      if (win && typeof win.matchMedia === "function") {
        const mq = win.matchMedia("(prefers-color-scheme: light)");
        mqLight = mq && mq.matches ? "1" : "0";
      }
    } catch (_e) {}
    return `${hCls}|${hDt}|${hAgy}|${hBg}|${hBgVar}|${hCs}|${bCls}|${bDt}|${bAgy}|${bBg}|${bBgVar}|${bCs}|${mqLight}`;
  }

  function disconnectHostThemeObserver() {
    if (hostThemeTimer && win && typeof win.clearTimeout === "function") {
      try { win.clearTimeout(hostThemeTimer); } catch (_e) {}
    }
    hostThemeTimer = 0;
    if (hostThemeObserver && typeof hostThemeObserver.disconnect === "function") {
      try { hostThemeObserver.disconnect(); } catch (_e) {}
    }
    hostThemeObserver = null;
  }

  function ensureHostThemeObserver(wantWatch) {
    if (!wantWatch) {
      disconnectHostThemeObserver();
      return;
    }
    if (hostThemeObserver || isEngineDestroyed || !doc || !win || typeof win.MutationObserver !== "function") return;
    const htmlEl = doc.documentElement;
    if (!htmlEl) return;
    try {
      const checkHostThemeChange = () => {
        hostThemeTimer = 0;
        if (isEngineDestroyed || isWritingInternalStyle) return;
        if (!currentConfig || currentConfig.presetId !== "native") return;
        const nextSig = buildHostThemeSig();
        if (nextSig === cachedHostThemeSig) return;
        cachedHostThemeSig = "";
        cachedHostIsLight = null;
        applySync(currentConfig);
      };
      hostThemeObserver = new win.MutationObserver((muts) => {
        if (isEngineDestroyed || isWritingInternalStyle) return;
        if (!currentConfig || currentConfig.presetId !== "native") return;
        const hasClassOrAttr = Array.isArray(muts) && muts.some((m) => m && m.attributeName !== "style");
        if (!hasClassOrAttr && typeof win.setTimeout === "function") {
          if (hostThemeTimer) return;
          hostThemeTimer = win.setTimeout(checkHostThemeChange, 48);
          return;
        }
        checkHostThemeChange();
      });
      const attrOpts = { attributes: true, attributeFilter: ["class", "data-theme", "data-agy-theme", "style"] };
      hostThemeObserver.observe(htmlEl, attrOpts);
      // Note: observing doc.documentElement catches root theme changes without clobbering doc.body listeners.
    } catch (_e) {
      hostThemeObserver = null;
    }
  }

  function syncWcvThemeBackdrop(nextKey, clearProp) {
    if (!doc || !doc.documentElement || !doc.documentElement.style) return;
    const st = doc.documentElement.style;
    if (clearProp) {
      if (!lastWcvSyncKey && (typeof st.getPropertyValue !== "function" || !st.getPropertyValue("--rudex-wcv-sync"))) return;
      lastWcvSyncKey = "";
      isWritingInternalStyle = true;
      try {
        if (typeof st.removeProperty === "function") st.removeProperty("--rudex-wcv-sync");
      } catch (_e) {
      } finally {
        isWritingInternalStyle = false;
      }
      return;
    }
    if (nextKey === lastWcvSyncKey) return;
    lastWcvSyncKey = nextKey;
    wcvSyncSeq += 1;
    isWritingInternalStyle = true;
    try {
      if (typeof st.setProperty === "function") {
        st.setProperty("--rudex-wcv-sync", String(wcvSyncSeq));
      }
    } catch (_e) {
    } finally {
      isWritingInternalStyle = false;
    }
  }

  function resolveEffectiveHostIsLight(_cfg) {
    // Fast path: explicit html/body light or dark attribute/class needs zero style.disabled toggle or reflow
    const explicit = resolveExplicitHostThemeAttr();
    if (explicit !== null) {
      cachedHostIsLight = explicit;
      cachedHostThemeSig = buildHostThemeSig();
      return explicit;
    }
    const sig = buildHostThemeSig();
    if (cachedHostIsLight !== null && sig === cachedHostThemeSig && lastCssText) {
      return cachedHostIsLight;
    }
    const existing = doc && typeof doc.getElementById === "function" ? doc.getElementById(STYLE_ID) : styleNode;
    let detected = false;
    if (
      existing &&
      !existing.disabled &&
      (lastHadThemeOverride || (existing.textContent && existing.textContent.trim())) &&
      typeof existing.disabled === "boolean"
    ) {
      existing.disabled = true;
      try {
        detected = detectHostIsLight(doc, win);
      } finally {
        existing.disabled = false;
      }
    } else {
      detected = detectHostIsLight(doc, win);
    }
    cachedHostThemeSig = sig;
    cachedHostIsLight = Boolean(detected);
    return cachedHostIsLight;
  }

  function fastNowMs() {
    try {
      if (win && win.performance && typeof win.performance.now === "function") {
        return win.performance.now();
      }
    } catch (_e) {}
    return Date.now();
  }

  function clearFastTimers() {
    if (fastRafId && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(fastRafId); } catch (_e) {}
    }
    fastRafId = 0;
    const clearTo = (win && typeof win.clearTimeout === "function")
      ? (id) => win.clearTimeout(id)
      : (typeof clearTimeout === "function" ? (id) => clearTimeout(id) : null);
    if (fastThrottleTimer && clearTo) {
      try { clearTo(fastThrottleTimer); } catch (_e) {}
    }
    fastThrottleTimer = 0;
    if (fastSettleTimer && clearTo) {
      try { clearTo(fastSettleTimer); } catch (_e) {}
    }
    fastSettleTimer = 0;
  }

  function buildFastWallpaperSig(cfg) {
    const wp = cfg && cfg.wallpaper ? cfg.wallpaper : null;
    if (!wp || wp.type === "none") return "none";
    const gc = Array.isArray(wp.gradColors) ? wp.gradColors.join(",") : "";
    return [
      wp.type,
      wp.gradientPreset || "",
      wp.gradStyle || "",
      gc,
      wp.gradAngle,
      wp.gradAnimated ? 1 : 0,
      wp.gradSpeed,
      wp.mediaFile || "",
      wp.mediaMime || "",
      wp.fit || "",
      wp.posX,
      wp.posY,
      wp.offsetX,
      wp.offsetY,
      wp.dim,
      wp.blur,
      wp.opacity,
      wp.brightness,
      wp.contrast,
      wp.saturate,
      wp.hue,
      wp.scale,
      wp.rotate,
      wp.flipX ? 1 : 0,
      wp.flipY ? 1 : 0,
      wp.vignette,
      wp.tintEnabled ? 1 : 0,
      wp.tintOpacity,
      wp.tintBlend || "",
      wp.playbackRate,
      wp.pauseWhenHidden ? 1 : 0,
    ].join("|");
  }

  function applySync(rawAppearance, syncOpts) {
    isEngineDestroyed = false;
    const isFastDrag = Boolean(syncOpts && syncOpts.isFastDrag);
    currentConfig = normalizeAppearance(rawAppearance);
    const resolvedSrcCheck = resolveWallpaperSrc(currentConfig);
    if (resolvedSrcCheck !== lastAttemptedMediaSrc) {
      lastAttemptedMediaSrc = resolvedSrcCheck;
      resetMediaFailureState();
    }
    const isMediaBroken = Boolean(
      (currentConfig.wallpaper.type === "image" || currentConfig.wallpaper.type === "video") &&
      resolvedSrcCheck &&
      failedMediaUrl === resolvedSrcCheck
    );
    const effectiveConfig = isMediaBroken
      ? Object.assign({}, currentConfig, {
          wallpaper: Object.assign({}, currentConfig.wallpaper, { type: "none" }),
        })
      : currentConfig;

    const hasThemeOverride = effectiveConfig.presetId !== "native";
    const hasAccentOverride = Boolean(effectiveConfig.customAccent);
    const hasSidebarOverride = Boolean(effectiveConfig.customSidebarBg);
    const hasBorderColorOverride = Boolean(effectiveConfig.customBorderColor);
    const hasWallpaper = teHasActiveWallpaper(effectiveConfig);
    const hasCustomTypo = teHasCustomTypography(effectiveConfig);
    const hasCornersOverride = teHasCustomCorners(effectiveConfig);
    const hasUiStyle = teHasCustomUiStyle(effectiveConfig);
    const hasElementOverrides = !effectiveConfig.overridesPaused && Array.isArray(effectiveConfig.elementOverrides) && effectiveConfig.elementOverrides.length > 0;
    const hasBorderPreset = effectiveConfig.borderPreset !== "crisp";
    const hasSurfaceOverride =
      hasCornersOverride || hasBorderPreset || effectiveConfig.radius !== 12 || effectiveConfig.borderStrength !== 50 || effectiveConfig.messageStyle !== "glass";
    if (!isFastDrag && prevAppliedPresetId !== null && prevAppliedPresetId !== "native" && !hasThemeOverride) {
      cachedHostThemeSig = "";
      cachedHostIsLight = null;
    }
    const hostIsLight = (isFastDrag && cachedHostIsLight !== null && lastCssText)
      ? cachedHostIsLight
      : resolveEffectiveHostIsLight(effectiveConfig);
    const isLight = hasThemeOverride
      ? teResolveThemeVars(effectiveConfig).mode === "light"
      : hostIsLight;
    lastResolvedIsLight = Boolean(isLight);

    const effComposerEffect = effectiveConfig.composerEffect || (effectiveConfig.seasonalSnow === false ? "none" : "snow");
    const effSnowCfg = effectiveConfig.snowConfig || TE_DEFAULT_SNOW_CONFIG;
    const hasSeasonalFactory = typeof resolveAutumnLeavesFactory() === "function";
    const useNativeSnow = effComposerEffect === "snow" && (effSnowCfg.engine === "native" || !hasSeasonalFactory);
    const effSnowEngine = effComposerEffect === "snow" ? (useNativeSnow ? "native" : "rudex") : "off";
    const hasAutumnEffect = effComposerEffect === "autumn";
    const hasSeasonalSnowOff = effComposerEffect !== "snow";
    const hasRudexSnow = effComposerEffect === "snow" && !useNativeSnow;
    const hasHideSnowBtn = effectiveConfig.hideSnowDismissBtn === true;
    const hasContextWindowCfg = teHasCustomContextWindow(effectiveConfig);
    const hasHiddenElements = teHasHiddenElements(effectiveConfig);
    const hiddenSig = Array.isArray(effectiveConfig.hiddenElements)
      ? effectiveConfig.hiddenElements.slice().sort().join(",")
      : (effectiveConfig.hiddenElements && typeof effectiveConfig.hiddenElements === "object"
          ? TE_HIDDEN_ELEMENT_KEYS.filter((k) => effectiveConfig.hiddenElements[k] === true).join(",")
          : "");
    const ovCount = Array.isArray(effectiveConfig.elementOverrides) ? effectiveConfig.elementOverrides.length : 0;
    const uiComposerCur = (effectiveConfig.uiStyle && effectiveConfig.uiStyle.composer) || "antigravity";
    const structSig = [
      effectiveConfig.presetId || "native",
      isLight ? 1 : 0,
      hasThemeOverride ? 1 : 0,
      hasAccentOverride ? 1 : 0,
      hasSidebarOverride ? 1 : 0,
      hasBorderColorOverride ? 1 : 0,
      hasWallpaper ? effectiveConfig.wallpaper.type : "0",
      hasCustomTypo ? 1 : 0,
      hasCornersOverride ? 1 : 0,
      hasUiStyle ? 1 : 0,
      uiComposerCur,
      effectiveConfig.messageStyle || "glass",
      effectiveConfig.borderPreset || "crisp",
      hasElementOverrides ? ovCount : 0,
      hasSurfaceOverride ? 1 : 0,
      effComposerEffect,
      effSnowEngine,
      hasHideSnowBtn ? 1 : 0,
      hasContextWindowCfg ? 1 : 0,
      hasHiddenElements ? hiddenSig : "",
      effectiveConfig.nativeContextIndicator === true ? "1" : (effectiveConfig.nativeContextIndicator === false ? "0" : ""),
    ].join("|");
    const canSkipHeavyPasses = Boolean(isFastDrag && lastCssText && structSig === lastFastStructSig);

    if (!canSkipHeavyPasses && doc && doc.documentElement && typeof doc.documentElement.setAttribute === "function") {
      try {
        doc.documentElement.setAttribute("data-rudex-composer-effect", effComposerEffect);
        if (doc.documentElement.dataset && doc.documentElement.dataset.rudexComposerEffect !== effComposerEffect) {
          doc.documentElement.dataset.rudexComposerEffect = effComposerEffect;
        }
        doc.documentElement.setAttribute("data-rudex-snow", hasSeasonalSnowOff ? "off" : "on");
        doc.documentElement.setAttribute("data-rudex-snow-engine", effSnowEngine);
        if (doc.documentElement.dataset && doc.documentElement.dataset.rudexSnowEngine !== effSnowEngine) {
          doc.documentElement.dataset.rudexSnowEngine = effSnowEngine;
        }
        doc.documentElement.setAttribute("data-rudex-hide-snow-btn", hasHideSnowBtn ? "1" : "0");
        if (hasThemeOverride) {
          doc.documentElement.setAttribute("data-rudex-theme-mode", isLight ? "light" : "dark");
        } else if (typeof doc.documentElement.removeAttribute === "function") {
          doc.documentElement.removeAttribute("data-rudex-theme-mode");
        }
        if (effectiveConfig.nativeContextIndicator === true) {
          doc.documentElement.setAttribute("data-rudex-ctx-indicator", "on");
        } else if (effectiveConfig.nativeContextIndicator === false) {
          doc.documentElement.setAttribute("data-rudex-ctx-indicator", "off");
        } else if (typeof doc.documentElement.removeAttribute === "function") {
          doc.documentElement.removeAttribute("data-rudex-ctx-indicator");
        }
      } catch (_e) {}
    }

    if (!canSkipHeavyPasses && hasSeasonalSnowOff) {
      removeSyntheticComposerSnow(null);
    }

    if (!teNeedsThemeStyleInjection(effectiveConfig, { forceNativeSnow: !hasSeasonalFactory })) {
      removeSyntheticComposerSnow(null);
      syncAutumnEngine(effectiveConfig, isLight);
      syncHiddenElementsShield(effectiveConfig);
      lastComposerAnchors = [];
      if (wallpaperActive || themeScanActive || shellScanActive || emptyRespWatchActive) {
        wallpaperActive = false;
        themeScanActive = false;
        shellScanActive = false;
        emptyRespWatchActive = false;
        clearWallpaperShells();
      }
      prevAppliedPresetId = "native";
      prevAppliedIsLight = Boolean(isLight);
      prevThemeScanActive = false;
      prevShellScanActive = false;
      prevWallpaperActive = false;
      prevMessageStyle = effectiveConfig.messageStyle;
      prevUiComposer = uiComposerCur;
      lastCssText = "";
      lastCssInputs = "";
      lastHadThemeOverride = false;
      cachedHostThemeSig = "";
      cachedHostIsLight = null;
      lastFastStructSig = "";
      lastFastWallpaperSig = "";
      lastFastWallpaperSrc = "";
      lastFastFontUrl = "";
      fastDeferredFullSync = false;
      removeStyleNode();
      removeFontLinkNode();
      removeBgLayer();
      syncWcvThemeBackdrop("", true);
      ensureHostThemeObserver(false);
      return currentConfig;
    }

    const fontUrl = teBuildWebFontUrl(effectiveConfig);
    if (!canSkipHeavyPasses || fontUrl !== lastFastFontUrl) {
      ensureFontLinkNode(fontUrl);
      lastFastFontUrl = fontUrl;
    }
    // Keep only the most recent normalized input. DOM repair, fonts, media,
    // shell discovery and seasonal state still run on a CSS cache hit.
    const cssInputs = JSON.stringify([hostIsLight, !hasSeasonalFactory, effectiveConfig]);
    const cssText = lastCssText && cssInputs === lastCssInputs
      ? lastCssText
      : buildThemeCss(effectiveConfig, { hostIsLight, forceNativeSnow: !hasSeasonalFactory });
    lastCssInputs = cssInputs;
    const existingStyle = doc && typeof doc.getElementById === "function"
      ? doc.getElementById(STYLE_ID)
      : styleNode;

    if (!cssText) {
      lastCssText = "";
      removeStyleNode();
    } else if (cssText !== lastCssText || !existingStyle || (doc.head && existingStyle.parentNode !== doc.head)) {
      lastCssText = cssText;
      ensureStyleNode(cssText);
    }

    lastHadThemeOverride = hasThemeOverride;
    shellScanActive = hasThemeOverride || hasWallpaper || hasSidebarOverride;
    themeScanActive = hasThemeOverride || hasUiStyle || hasSidebarOverride || hasBorderColorOverride || hasCornersOverride;
    emptyRespWatchActive = hasWallpaper || hasThemeOverride || hasSurfaceOverride || hasUiStyle || hasCornersOverride || hasBorderPreset || effectiveConfig.borderStrength !== 50;
    activeThemeIsLight = Boolean(isLight);
    activeHostIsLight = Boolean(hostIsLight);
    let resolvedVarsForYiq = null;
    try {
      resolvedVarsForYiq = teResolveThemeVars(effectiveConfig);
      const yiqBg = (hasThemeOverride || hasSidebarOverride)
        ? ((resolvedVarsForYiq && (resolvedVarsForYiq.sidebarBg || resolvedVarsForYiq.canvasBg)) || (isLight ? "#efeff3" : "#141416"))
        : (isLight ? "#efeff3" : "#141416");
      activeSidebarYiq = teGetYiq(yiqBg);
    } catch (_e) {
      activeSidebarYiq = isLight ? 235 : 20;
    }

    // Notify Antigravity v2.43.0's installHubSurfaceThemeAutoSync() on <html style> so Electron's
    // WCV BaseWindow/clipView/curtainView/hubWcv backdrop updates immediately across all 19 themes & native reset.
    const wcvBackdropHex = hasThemeOverride && resolvedVarsForYiq && resolvedVarsForYiq.canvasBg
      ? resolvedVarsForYiq.canvasBg
      : (hasWallpaper ? (isLight ? "#f6f7fa" : "#09090b") : "native");
    if (wcvBackdropHex === "native") {
      syncWcvThemeBackdrop("", true);
    } else {
      syncWcvThemeBackdrop(`${effectiveConfig.presetId}|${wcvBackdropHex}|${isLight ? 1 : 0}|${hasWallpaper ? 1 : 0}`, false);
    }

    const wpSig = buildFastWallpaperSig(effectiveConfig);
    if (canSkipHeavyPasses) {
      if (wpSig !== lastFastWallpaperSig || resolvedSrcCheck !== lastFastWallpaperSrc) {
        applyWallpaper(effectiveConfig, isLight);
        lastFastWallpaperSig = wpSig;
        lastFastWallpaperSrc = resolvedSrcCheck;
      } else if (bgLayer && bgLayer.style && hasThemeOverride && resolvedVarsForYiq && resolvedVarsForYiq.canvasBg) {
        bgLayer.style.backgroundColor = resolvedVarsForYiq.canvasBg;
      }
      // Defer heavy DOM scans & seasonal sprite cache rebuilds until drag settles or flushes
      fastDeferredFullSync = true;
      return currentConfig;
    }

    applyWallpaper(effectiveConfig, isLight);
    if (emptyRespWatchActive) {
      syncEmptyAgentResponsesNow();
    }
    const themeIdentityChanged = prevAppliedPresetId !== null && (prevAppliedPresetId !== effectiveConfig.presetId || prevAppliedIsLight !== Boolean(isLight));
    const wallpaperToggled = prevAppliedPresetId !== null && prevWallpaperActive !== Boolean(wallpaperActive);
    const shellModeChanged = prevAppliedPresetId !== null && (
      prevShellScanActive !== Boolean(shellScanActive) ||
      (prevMessageStyle !== null && prevMessageStyle !== effectiveConfig.messageStyle)
    );
    const needsFreshShellScan = themeIdentityChanged || wallpaperToggled || shellModeChanged;

    if (needsFreshShellScan && (prevShellScanActive || prevWallpaperActive)) {
      // Clear stale per-theme/per-mode scan attributes BEFORE re-scanning so dark<->light,
      // theme<->theme, wallpaper on<->off, and theme->native transitions NEVER inherit stale tags!
      clearTransientThemeScanAttrs(themeIdentityChanged || wallpaperToggled || !shellScanActive);
    }

    if (shellScanActive || wallpaperActive) {
      if (!ensureShellWatchers() || needsFreshShellScan) scanWallpaperShells();
      else syncComposerPartsNow();
    } else if (themeScanActive) {
      // Native palette with custom UI style / corners / border color only: keep composer tagging without shell chrome attrs
      if (prevShellScanActive || prevWallpaperActive) clearTransientThemeScanAttrs(true);
      if (!ensureShellWatchers() || prevUiComposer !== uiComposerCur) syncComposerPartsNow();
      else syncComposerPartsNow();
    } else if (emptyRespWatchActive) {
      if (prevThemeScanActive || prevShellScanActive) {
        clearWallpaperShells();
      } else {
        clearComposerOnlyShellAttrs();
      }
      ensureShellWatchers();
    } else {
      clearWallpaperShells();
    }
    ensureHostThemeObserver(!hasThemeOverride);
    prevAppliedPresetId = effectiveConfig.presetId;
    prevAppliedIsLight = Boolean(isLight);
    prevThemeScanActive = Boolean(themeScanActive);
    prevShellScanActive = Boolean(shellScanActive);
    prevWallpaperActive = Boolean(wallpaperActive);
    prevMessageStyle = effectiveConfig.messageStyle;
    prevUiComposer = uiComposerCur;
    syncAutumnEngine(effectiveConfig, isLight);
    syncHiddenElementsShield(effectiveConfig);
    lastFastStructSig = structSig;
    lastFastWallpaperSig = wpSig;
    lastFastWallpaperSrc = resolvedSrcCheck;
    fastDeferredFullSync = false;
    return currentConfig;
  }

  function apply(rawAppearance) {
    isEngineDestroyed = false;
    pendingFastConfig = null;
    clearFastTimers();
    resetMediaFailureState();
    fastDeferredFullSync = false;
    hasFastCssSample = false;
    lastFastCssAt = 0;
    return applySync(rawAppearance, { isFastDrag: false });
  }

  function scheduleFastSettle() {
    const setTo = (win && typeof win.setTimeout === "function")
      ? (fn, ms) => win.setTimeout(fn, ms)
      : (typeof setTimeout === "function" ? (fn, ms) => setTimeout(fn, ms) : null);
    const clearTo = (win && typeof win.clearTimeout === "function")
      ? (id) => win.clearTimeout(id)
      : (typeof clearTimeout === "function" ? (id) => clearTimeout(id) : null);
    if (!setTo) return;
    if (fastSettleTimer && clearTo) {
      try { clearTo(fastSettleTimer); } catch (_e) {}
      fastSettleTimer = 0;
    }
    fastSettleTimer = setTo(() => {
      fastSettleTimer = 0;
      if (pendingFastConfig !== null || fastDeferredFullSync) {
        const target = pendingFastConfig !== null ? pendingFastConfig : currentConfig;
        pendingFastConfig = null;
        if (fastRafId && win && typeof win.cancelAnimationFrame === "function") {
          try { win.cancelAnimationFrame(fastRafId); } catch (_e) {}
          fastRafId = 0;
        }
        if (fastThrottleTimer && clearTo) {
          try { clearTo(fastThrottleTimer); } catch (_e) {}
          fastThrottleTimer = 0;
        }
        fastDeferredFullSync = false;
        applySync(target, { isFastDrag: false });
        lastFastCssAt = fastNowMs();
        hasFastCssSample = true;
      }
    }, FAST_SETTLE_DELAY_MS);
  }

  function queueFastRaf() {
    if (fastRafId) return;
    fastRafId = win.requestAnimationFrame(() => {
      fastRafId = 0;
      if (pendingFastConfig !== null) {
        const nextCfg = pendingFastConfig;
        pendingFastConfig = null;
        applySync(nextCfg, { isFastDrag: true });
        lastFastCssAt = fastNowMs();
        hasFastCssSample = true;
      }
    });
  }

  function applyFast(rawAppearance) {
    pendingFastConfig = rawAppearance;
    if (!win || typeof win.requestAnimationFrame !== "function") {
      const cfgToApply = pendingFastConfig;
      pendingFastConfig = null;
      clearFastTimers();
      fastDeferredFullSync = false;
      return applySync(cfgToApply, { isFastDrag: false });
    }
    scheduleFastSettle();
    if (fastRafId || fastThrottleTimer) return currentConfig;
    const now = fastNowMs();
    const elapsed = hasFastCssSample ? (now - lastFastCssAt) : FAST_CSS_MIN_INTERVAL_MS;
    if (elapsed >= FAST_CSS_MIN_INTERVAL_MS || elapsed < 0) {
      queueFastRaf();
    } else {
      const setTo = (win && typeof win.setTimeout === "function")
        ? (fn, ms) => win.setTimeout(fn, ms)
        : (typeof setTimeout === "function" ? (fn, ms) => setTimeout(fn, ms) : null);
      if (setTo) {
        const waitMs = Math.max(1, Math.ceil(FAST_CSS_MIN_INTERVAL_MS - elapsed));
        fastThrottleTimer = setTo(() => {
          fastThrottleTimer = 0;
          if (pendingFastConfig !== null) queueFastRaf();
        }, waitMs);
      } else {
        queueFastRaf();
      }
    }
    return currentConfig;
  }

  function flushFast() {
    if (pendingFastConfig === null && !fastDeferredFullSync) {
      clearFastTimers();
      return currentConfig;
    }
    const target = pendingFastConfig !== null ? pendingFastConfig : currentConfig;
    pendingFastConfig = null;
    clearFastTimers();
    fastDeferredFullSync = false;
    const res = applySync(target, { isFastDrag: false });
    lastFastCssAt = fastNowMs();
    hasFastCssSample = true;
    return res;
  }

  function syncSeasonalNow() {
    if (!seasonalActive || !autumnEngine || typeof autumnEngine.syncAnchors !== "function") return;
    const prevWriting = isWritingInternalStyle;
    isWritingInternalStyle = true;
    try {
      autumnEngine.syncAnchors();
    } catch (_ae) {
    } finally {
      isWritingInternalStyle = prevWriting;
    }
  }

  function applySeasonalFast(rawAppearance) {
    const prevEff = currentConfig && currentConfig.composerEffect;
    const prevEng = currentConfig && currentConfig.snowConfig && currentConfig.snowConfig.engine;
    const nextNorm = normalizeAppearance(rawAppearance);
    const nextEff = nextNorm.composerEffect;
    const nextEng = nextNorm.snowConfig && nextNorm.snowConfig.engine;
    // If effect mode or snow engine switched, fall back to full applyFast so HTML attrs & CSS update
    if (prevEff !== nextEff || prevEng !== nextEng || !seasonalActive || !autumnEngine) {
      return applyFast(rawAppearance);
    }
    // Cancel any stale pending applyFast rAF/throttle so it cannot overwrite live-dragged seasonal values,
    // while keeping the deferred settle flush armed if a theme/config update was already queued.
    const hadPendingFast = pendingFastConfig !== null;
    if (hadPendingFast) {
      pendingFastConfig = nextNorm;
      fastDeferredFullSync = true;
    }
    if (fastRafId && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(fastRafId); } catch (_e) {}
      fastRafId = 0;
    }
    if (fastThrottleTimer) {
      const clearTo = (win && typeof win.clearTimeout === "function")
        ? (id) => win.clearTimeout(id)
        : (typeof clearTimeout === "function" ? (id) => clearTimeout(id) : null);
      if (clearTo) {
        try { clearTo(fastThrottleTimer); } catch (_e) {}
      }
      fastThrottleTimer = 0;
    }
    if (hadPendingFast || fastDeferredFullSync) {
      pendingFastConfig = nextNorm;
      scheduleFastSettle();
    } else {
      pendingFastConfig = null;
    }
    currentConfig = nextNorm;
    const effectiveConfig = bootWallpaperDeferred && nextNorm.wallpaper && nextNorm.wallpaper.type !== "none"
      ? Object.assign({}, nextNorm, { wallpaper: Object.assign({}, nextNorm.wallpaper, { type: "none" }) })
      : nextNorm;
    // Reuse cached lastResolvedIsLight on native preset to avoid toggling #rudex-theme-style.disabled during drag!
    const isLight = effectiveConfig.presetId === "native"
      ? Boolean(lastResolvedIsLight)
      : teResolveThemeVars(effectiveConfig).mode === "light";
    syncAutumnEngine(effectiveConfig, isLight);
    return currentConfig;
  }

  return {
    apply,
    applyFast,
    flushFast,
    applySeasonalFast,
    scanWallpaperShells,
    clearWallpaperShells,
    syncEmptyAgentResponsesNow,
    syncSeasonalNow,
    setBootWallpaperDeferred,
    isBootWallpaperDeferred: () => bootWallpaperDeferred,
    getCurrent: () => normalizeAppearance(pendingFastConfig !== null ? pendingFastConfig : currentConfig),
    destroy: () => {
      pendingFastConfig = null;
      clearFastTimers();
      clearPromptShellScanTimers();
      prevAppliedPresetId = null;
      prevAppliedIsLight = null;
      prevThemeScanActive = false;
      prevShellScanActive = false;
      prevWallpaperActive = false;
      prevMessageStyle = null;
      prevUiComposer = null;
      disconnectHostThemeObserver();
      fastDeferredFullSync = false;
      hasFastCssSample = false;
      lastFastCssAt = 0;
      lastFastStructSig = "";
      lastFastWallpaperSig = "";
      lastFastWallpaperSrc = "";
      lastFastFontUrl = "";
      removeDomReadyListener();
      wallpaperActive = false;
      themeScanActive = false;
      shellScanActive = false;
      emptyRespWatchActive = false;
      seasonalActive = false;
      lastComposerAnchors = [];
      isEngineDestroyed = true;
      bootWallpaperDeferred = false;
      resetMediaFailureState();
      lastAttemptedMediaSrc = "";
      lastCssText = "";
      lastCssInputs = "";
      lastHadThemeOverride = false;
      cachedHostThemeSig = "";
      cachedHostIsLight = null;
      if (typeof WeakMap === "function") {
        sideSurfaceMeta = new WeakMap();
        lightFixMeta = new WeakMap();
      }
      if (autumnEngine && typeof autumnEngine.destroy === "function") {
        try { autumnEngine.destroy(); } catch (_ae) {}
      }
      autumnEngine = null;
      clearHiddenElementsShield();
      clearWallpaperShells();
      removeSyntheticComposerSnow(null);
      removeStyleNode();
      removeFontLinkNode();
      removeBgLayer();
      syncWcvThemeBackdrop("", true);
      if (doc && doc.documentElement && typeof doc.documentElement.removeAttribute === "function") {
        try {
          doc.documentElement.removeAttribute("data-rudex-snow");
          doc.documentElement.removeAttribute("data-rudex-snow-engine");
          doc.documentElement.removeAttribute("data-rudex-hide-snow-btn");
          doc.documentElement.removeAttribute("data-rudex-composer-effect");
          doc.documentElement.removeAttribute("data-rudex-ctx-indicator");
          doc.documentElement.removeAttribute("data-rudex-theme-mode");
        } catch (_e) {}
      }
    },
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    THEME_PRESETS,
    GRADIENT_PRESETS,
    CORNER_PRESETS,
    UI_STYLE_PRESETS,
    DEFAULT_UI_STYLE,
    DEFAULT_AUTUMN_LEAVES: TE_DEFAULT_AUTUMN_LEAVES,
    DEFAULT_SNOW_CONFIG: TE_DEFAULT_SNOW_CONFIG,
    DEFAULT_HIDDEN_ELEMENTS: TE_DEFAULT_HIDDEN_ELEMENTS,
    TE_HIDDEN_ELEMENT_SELECTORS,
    DEFAULT_CONTEXT_WINDOW: TE_DEFAULT_CONTEXT_WINDOW,
    FONT_PRESETS,
    DEFAULT_APPEARANCE,
    normalizeAppearance,
    teButtonInk,
    teRelativeLuminance,
    teNormalizeUiStyle,
    teHasCustomUiStyle,
    teHasCustomContextWindow,
    teBuildContextWindowCss,
    teNormalizeHiddenElements,
    teHasHiddenElements,
    teGetActiveHiddenSelectors,
    teBuildHiddenElementsCss,
    teBuildUiStyleCss,
    isAppearanceNativeDefault,
    teResolveCornerRadii,
    teFindFont,
    teFindFontAny,
    teResolveFontStack,
    teNormalizeElementOverrides,
    teBuildElementOverridesCss,
    teMixHex,
    teBuildWebFontUrl,
    detectHostIsLight,
    buildThemeCss,
    createThemeEngine,
  };
}
