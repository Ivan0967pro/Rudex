"use strict";

function buildStudioStyles() {
  return `
    :host {
      all: initial;
      font-family: var(--rx-font-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif);
    }
    .studio-root, .studio-root *, .studio-root *::before, .studio-root *::after {
      box-sizing: border-box;
    }

    .studio-root {
      --rx-font-ui: -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif;
      --rx-font-mono: ui-monospace, "Cascadia Code", "JetBrains Mono", Consolas, monospace;
      --rx-mono: var(--rx-font-mono);

      /* Dynamic theme bridge (matches Antigravity 44.9 Onyx by default; overridden by syncTheme when a theme preset is active) */
      --rx-theme-bg: #070708;
      --rx-theme-sidebar: #0d0d11;
      --rx-theme-surface: #131317;
      --rx-theme-surface-2: #1c1c22;
      --rx-theme-fg: #c4c5ce;
      --rx-theme-fg-strong: #f4f4f6;
      --rx-theme-muted: #8a8b94;
      --rx-theme-border: rgba(255, 255, 255, 0.075);
      --rx-theme-border-strong: rgba(255, 255, 255, 0.115);
      --rx-legacy-slate: #16171b;
      --rx-legacy-surface: #1d1f25;

      /* Active surface tokens */
      --rx-bg: var(--rx-theme-bg);
      --rx-surface: var(--rx-theme-surface);
      --rx-surface-2: var(--rx-theme-surface-2);
      --rx-glass: color-mix(in srgb, var(--rx-surface) 92%, transparent);
      --rx-glass-strong: color-mix(in srgb, var(--rx-bg) 96%, transparent);
      --rx-fg: var(--rx-theme-fg);
      --rx-fg-strong: var(--rx-theme-fg-strong);
      --rx-muted: var(--rx-theme-muted);
      --rx-border: var(--rx-theme-border);
      --rx-border-strong: var(--rx-theme-border-strong);
      --rx-hover: rgba(255, 255, 255, 0.055);
      --rx-accent: #2f71e3;
      --rx-accent-fg: #ffffff;
      --rx-accent-soft: color-mix(in srgb, var(--rx-accent) 14%, transparent);
      --rx-accent-border: color-mix(in srgb, var(--rx-accent) 36%, transparent);
      --rx-success: #4ade80;
      --rx-success-soft: rgba(74, 222, 128, 0.12);
      --rx-warning: #f59e0b;
      --rx-warning-soft: rgba(245, 158, 11, 0.13);
      --rx-danger: #f87171;
      --rx-danger-soft: rgba(248, 113, 113, 0.12);
      --rx-shadow: 0 28px 72px -12px rgba(0, 0, 0, 0.74), 0 4px 16px -4px rgba(0, 0, 0, 0.45), 0 0 0 1px var(--rx-border), inset 0 1px 0 rgba(255, 255, 255, 0.06);
      --rx-widget-shadow: 0 18px 44px -12px rgba(0, 0, 0, 0.66), 0 2px 10px -2px rgba(0, 0, 0, 0.42);
      --rx-widget-bg-grad: linear-gradient(180deg, rgba(255, 255, 255, 0.042) 0%, rgba(255, 255, 255, 0.008) 42%, rgba(0, 0, 0, 0.08) 100%);
      --rx-spark-idle: rgba(255, 255, 255, 0.16);
      --rx-studio-radius: 14px;
      --rx-r-xs: min(6px, var(--rx-studio-radius));
      --rx-r-sm: min(var(--rx-studio-radius), clamp(0px, calc(var(--rx-studio-radius) * 0.56), 12px));
      --rx-r-md: min(var(--rx-studio-radius), clamp(0px, calc(var(--rx-studio-radius) * 0.78), 16px));
      --rx-r-lg: min(var(--rx-studio-radius), clamp(0px, calc(var(--rx-studio-radius) * 0.89), 20px));
      --rx-r-pill: 999px;
      --rx-studio-blur: 18px;
      --rx-studio-opacity: 96%;
      --rx-studio-backdrop-dim: 0.38;
      --rx-studio-sidebar-w: 216px;
      --rx-studio-zoom: 1;
      --rx-widget-opacity: 0.94;
      --rx-widget-radius: 999px;
      --rx-widget-zoom: 1;
      --rx-widget-preview-zoom: 1;
      --rx-widget-font-family: var(--rx-font-ui);
      --rx-widget-font-size: 12px;
      --rx-card-sheen: rgba(255, 255, 255, 0.085);
      --rx-toast-shadow: 0 12px 32px -10px rgba(0, 0, 0, 0.56), 0 2px 8px rgba(0, 0, 0, 0.28), inset 0 1px 0 var(--rx-card-sheen);
      --rx-shell-bg: var(--rx-bg);
      --rx-sidebar-bg: var(--rx-theme-sidebar);
      --rx-main-bg: var(--rx-bg);
      --rx-shell-glow: none;
      --rx-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
      --rx-ease-spring: cubic-bezier(0.2, 0.9, 0.28, 1);

      color-scheme: dark;
      font-family: var(--rx-font-ui);
      color: var(--rx-fg);
      font-size: 13px;
      line-height: 1.48;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }

    .studio-root[data-theme="light"] {
      color-scheme: light;
      --rx-theme-bg: #f6f6f8;
      --rx-theme-sidebar: #efeff3;
      --rx-theme-surface: #ffffff;
      --rx-theme-surface-2: #ececf1;
      --rx-theme-fg: #34343b;
      --rx-theme-fg-strong: #111114;
      --rx-theme-muted: #5b5c66;
      --rx-theme-border: rgba(15, 23, 42, 0.08);
      --rx-theme-border-strong: rgba(15, 23, 42, 0.13);
      --rx-hover: rgba(15, 23, 42, 0.048);
      --rx-success: #15803d;
      --rx-success-soft: rgba(21, 128, 61, 0.11);
      --rx-warning: #854d0e;
      --rx-warning-soft: rgba(133, 77, 14, 0.10);
      --rx-danger: #b91c1c;
      --rx-danger-soft: rgba(185, 28, 28, 0.10);
      --rx-shadow: 0 24px 60px -12px rgba(15, 23, 42, 0.18), 0 4px 14px -4px rgba(15, 23, 42, 0.08), 0 0 0 1px var(--rx-border), inset 0 1px 0 rgba(255, 255, 255, 0.85);
      --rx-widget-shadow: 0 14px 36px -12px rgba(15, 23, 42, 0.18), 0 2px 8px -2px rgba(15, 23, 42, 0.07);
      --rx-widget-bg-grad: linear-gradient(180deg, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.06) 100%);
      --rx-spark-idle: rgba(10, 10, 12, 0.16);
      --rx-card-sheen: rgba(255, 255, 255, 0.72);
      --rx-toast-shadow: 0 12px 30px -10px rgba(15, 23, 42, 0.20), 0 2px 8px rgba(15, 23, 42, 0.09), inset 0 1px 0 rgba(255, 255, 255, 0.88);
    }

    /* === Studio Window Themes === */
    .studio-root[data-studio-theme="obsidian"] {
      --rx-shell-bg: color-mix(in srgb, var(--rx-theme-bg) var(--rx-studio-opacity), transparent);
      --rx-sidebar-bg: color-mix(in srgb, var(--rx-theme-sidebar) var(--rx-studio-opacity), transparent);
      --rx-main-bg: color-mix(in srgb, var(--rx-theme-bg) var(--rx-studio-opacity), transparent);
    }
    .studio-root[data-studio-theme="obsidian"] .modal-shell {
      background: var(--rx-shell-bg);
      box-shadow: var(--rx-shadow);
    }

    /* Antigravity White (Pure white canvas, cool gray surfaces, sky-blue ink accent) */
    .studio-root[data-studio-theme="antigravity-light"] {
      color-scheme: light;
      --rx-bg: #ffffff;
      --rx-sidebar-bg: color-mix(in srgb, #f1f4f8 var(--rx-studio-opacity), transparent);
      --rx-main-bg: color-mix(in srgb, #ffffff var(--rx-studio-opacity), transparent);
      --rx-shell-bg: color-mix(in srgb, #ffffff var(--rx-studio-opacity), transparent);
      --rx-surface: #f7f9fc;
      --rx-surface-2: #edf1f7;
      --rx-glass: rgba(247, 249, 252, 0.94);
      --rx-glass-strong: color-mix(in srgb, #ffffff var(--rx-studio-opacity), transparent);
      --rx-fg: #3a4252;
      --rx-fg-strong: #20242c;
      --rx-muted: #565f70;
      --rx-border: rgba(32, 36, 44, 0.10);
      --rx-border-strong: rgba(32, 36, 44, 0.16);
      --rx-hover: rgba(32, 36, 44, 0.048);
      --rx-success: #15803d;
      --rx-success-soft: rgba(21, 128, 61, 0.11);
      --rx-warning: #854d0e;
      --rx-warning-soft: rgba(133, 77, 14, 0.10);
      --rx-danger: #b91c1c;
      --rx-danger-soft: rgba(185, 28, 28, 0.10);
      --rx-shadow: 0 24px 60px -12px rgba(15, 23, 42, 0.16), 0 4px 14px -4px rgba(15, 23, 42, 0.08), 0 0 0 1px rgba(32, 36, 44, 0.10);
      --rx-widget-shadow: 0 14px 36px -12px rgba(15, 23, 42, 0.16), 0 2px 8px -2px rgba(15, 23, 42, 0.06);
      --rx-widget-bg-grad: linear-gradient(180deg, rgba(255, 255, 255, 0.45) 0%, rgba(255, 255, 255, 0.08) 100%);
      --rx-spark-idle: rgba(32, 36, 44, 0.16);
      --rx-card-sheen: rgba(255, 255, 255, 0.85);
      --rx-toast-shadow: 0 12px 30px -10px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.90);
      --rx-shell-glow: none;
    }

    /* Claude Code Dark (Anthropic Editorial Charcoal & Terracotta) */
    .studio-root[data-studio-theme="claude-dark"] {
      color-scheme: dark;
      --rx-bg: #1f1e1d;
      --rx-sidebar-bg: color-mix(in srgb, #181716 var(--rx-studio-opacity), transparent);
      --rx-main-bg: color-mix(in srgb, #1f1e1d var(--rx-studio-opacity), transparent);
      --rx-shell-bg: color-mix(in srgb, #1f1e1d var(--rx-studio-opacity), transparent);
      --rx-surface: #262624;
      --rx-surface-2: #30302e;
      --rx-glass: rgba(38, 38, 36, 0.94);
      --rx-glass-strong: color-mix(in srgb, #1c1b1a var(--rx-studio-opacity), transparent);
      --rx-fg: #dcd9d0;
      --rx-fg-strong: #faf9f5;
      --rx-muted: #9e9b91;
      --rx-border: rgba(250, 249, 245, 0.08);
      --rx-border-strong: rgba(250, 249, 245, 0.15);
      --rx-hover: rgba(250, 249, 245, 0.055);
      --rx-success: #8fba6a;
      --rx-success-soft: rgba(143, 186, 106, 0.13);
      --rx-warning: #e89b76;
      --rx-warning-soft: rgba(232, 155, 118, 0.14);
      --rx-danger: #e06c65;
      --rx-danger-soft: rgba(224, 108, 101, 0.14);
      --rx-shadow: 0 26px 68px -12px rgba(0, 0, 0, 0.66), 0 0 0 1px rgba(250, 249, 245, 0.09);
      --rx-card-sheen: rgba(250, 249, 245, 0.08);
      --rx-spark-idle: rgba(250, 249, 245, 0.16);
      --rx-toast-shadow: 0 14px 34px -10px rgba(0, 0, 0, 0.62), 0 2px 8px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(250, 249, 245, 0.08);
      --rx-shell-glow: none;
    }

    /* Claude Code Light (Anthropic Warm Parchment & Charcoal Ink) */
    .studio-root[data-studio-theme="claude-light"] {
      color-scheme: light;
      --rx-bg: #f5f3ec;
      --rx-sidebar-bg: color-mix(in srgb, #ebe8de var(--rx-studio-opacity), transparent);
      --rx-main-bg: color-mix(in srgb, #f5f3ec var(--rx-studio-opacity), transparent);
      --rx-shell-bg: color-mix(in srgb, #f5f3ec var(--rx-studio-opacity), transparent);
      --rx-surface: #fbfaf6;
      --rx-surface-2: #e7e4d8;
      --rx-glass: rgba(251, 250, 246, 0.94);
      --rx-glass-strong: color-mix(in srgb, #f5f3ec var(--rx-studio-opacity), transparent);
      --rx-fg: #3b3a36;
      --rx-fg-strong: #141413;
      --rx-muted: #5d5b53;
      --rx-border: rgba(20, 20, 19, 0.09);
      --rx-border-strong: rgba(20, 20, 19, 0.16);
      --rx-hover: rgba(20, 20, 19, 0.048);
      --rx-success: #3f6212;
      --rx-success-soft: rgba(63, 98, 18, 0.12);
      --rx-warning: #9a4a1c;
      --rx-warning-soft: rgba(154, 74, 28, 0.12);
      --rx-danger: #b42d28;
      --rx-danger-soft: rgba(180, 45, 40, 0.11);
      --rx-shadow: 0 24px 58px -12px rgba(20, 20, 19, 0.18), 0 0 0 1px rgba(20, 20, 19, 0.10);
      --rx-widget-shadow: 0 12px 32px -12px rgba(20, 20, 19, 0.18), 0 2px 6px -2px rgba(20, 20, 19, 0.06);
      --rx-widget-bg-grad: linear-gradient(180deg, rgba(255, 255, 255, 0.45) 0%, rgba(255, 255, 255, 0.08) 100%);
      --rx-spark-idle: rgba(20, 20, 19, 0.18);
      --rx-card-sheen: rgba(255, 255, 255, 0.78);
      --rx-toast-shadow: 0 12px 30px -10px rgba(20, 20, 19, 0.18), 0 2px 8px rgba(20, 20, 19, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.88);
      --rx-shell-glow: none;
    }

    .studio-root[data-studio-theme="frosted"] {
      --rx-shell-bg: color-mix(in srgb, var(--rx-theme-bg) min(var(--rx-studio-opacity), 80%), transparent);
      --rx-sidebar-bg: color-mix(in srgb, var(--rx-theme-sidebar) min(var(--rx-studio-opacity), 72%), transparent);
      --rx-main-bg: color-mix(in srgb, var(--rx-theme-bg) min(var(--rx-studio-opacity), 62%), transparent);
      --rx-surface: color-mix(in srgb, var(--rx-theme-surface) 74%, transparent);
      --rx-surface-2: color-mix(in srgb, var(--rx-theme-surface-2) 82%, transparent);
      --rx-card-sheen: rgba(255, 255, 255, 0.12);
    }
    .studio-root[data-studio-theme="frosted"][data-theme="light"] {
      --rx-card-sheen: rgba(255, 255, 255, 0.78);
    }
    .studio-root[data-studio-theme="frosted"] .modal-shell {
      backdrop-filter: blur(var(--rx-studio-blur)) saturate(160%);
      -webkit-backdrop-filter: blur(var(--rx-studio-blur)) saturate(160%);
      box-shadow: var(--rx-shadow), inset 0 1px 0 var(--rx-card-sheen);
    }

    .studio-root[data-studio-theme="neon-cyber"] {
      --rx-bg: color-mix(in srgb, var(--rx-accent) 4%, var(--rx-theme-bg));
      --rx-surface: color-mix(in srgb, var(--rx-accent) 6%, var(--rx-theme-surface));
      --rx-surface-2: color-mix(in srgb, var(--rx-accent) 10%, var(--rx-theme-surface-2));
      --rx-shell-bg: color-mix(in srgb, var(--rx-bg) var(--rx-studio-opacity), transparent);
      --rx-sidebar-bg: color-mix(in srgb, color-mix(in srgb, var(--rx-accent) 6%, var(--rx-theme-sidebar)) var(--rx-studio-opacity), transparent);
      --rx-main-bg: color-mix(in srgb, var(--rx-bg) var(--rx-studio-opacity), transparent);
      --rx-border: color-mix(in srgb, var(--rx-accent) 24%, var(--rx-theme-border));
      --rx-border-strong: color-mix(in srgb, var(--rx-accent) 40%, var(--rx-theme-border-strong));
      --rx-card-sheen: rgba(255, 255, 255, 0.09);
      --rx-spark-idle: rgba(255, 255, 255, 0.18);
      --rx-toast-shadow: 0 14px 36px -10px rgba(0, 0, 0, 0.62), 0 0 0 1px color-mix(in srgb, var(--rx-accent) 24%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.10);
    }
    .studio-root[data-studio-theme="neon-cyber"][data-theme="light"] {
      --rx-bg: color-mix(in srgb, var(--rx-accent) 3%, var(--rx-theme-bg));
      --rx-surface: color-mix(in srgb, var(--rx-accent) 4%, var(--rx-theme-surface));
      --rx-surface-2: color-mix(in srgb, var(--rx-accent) 8%, var(--rx-theme-surface-2));
      --rx-shell-bg: color-mix(in srgb, var(--rx-bg) var(--rx-studio-opacity), transparent);
      --rx-sidebar-bg: color-mix(in srgb, color-mix(in srgb, var(--rx-accent) 5%, var(--rx-theme-sidebar)) var(--rx-studio-opacity), transparent);
      --rx-main-bg: color-mix(in srgb, var(--rx-bg) var(--rx-studio-opacity), transparent);
      --rx-border: color-mix(in srgb, var(--rx-accent) 24%, rgba(15, 23, 42, 0.08));
      --rx-border-strong: color-mix(in srgb, var(--rx-accent) 36%, rgba(15, 23, 42, 0.14));
      --rx-card-sheen: rgba(255, 255, 255, 0.80);
      --rx-spark-idle: rgba(15, 23, 42, 0.18);
      --rx-toast-shadow: 0 12px 30px -10px rgba(15, 23, 42, 0.20), 0 0 0 1px color-mix(in srgb, var(--rx-accent) 22%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.88);
    }
    .studio-root[data-studio-theme="neon-cyber"] .modal-shell {
      border-color: color-mix(in srgb, var(--rx-accent) 44%, transparent);
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.62), 0 0 0 1px color-mix(in srgb, var(--rx-accent) 30%, transparent);
    }
    .studio-root[data-studio-theme="neon-cyber"][data-theme="light"] .modal-shell {
      box-shadow: 0 18px 46px rgba(15, 23, 42, 0.16), 0 0 0 1px color-mix(in srgb, var(--rx-accent) 28%, transparent);
    }

    .studio-root[data-studio-theme="minimal-mono"] {
      --rx-shell-glow: none;
      --rx-shell-bg: color-mix(in srgb, var(--rx-theme-bg) var(--rx-studio-opacity), transparent);
      --rx-sidebar-bg: color-mix(in srgb, var(--rx-theme-bg) var(--rx-studio-opacity), transparent);
      --rx-main-bg: color-mix(in srgb, var(--rx-theme-bg) var(--rx-studio-opacity), transparent);
      --rx-card-sheen: rgba(255, 255, 255, 0.06);
    }
    .studio-root[data-studio-theme="minimal-mono"][data-theme="light"] {
      --rx-card-sheen: rgba(255, 255, 255, 0.72);
    }
    .studio-root[data-studio-theme="minimal-mono"] .modal-shell {
      box-shadow: var(--rx-shadow);
      border-color: var(--rx-border-strong);
    }

    .studio-root[data-studio-theme="aurora"] {
      --rx-bg: color-mix(in srgb, var(--rx-accent) 3%, var(--rx-theme-bg));
      --rx-surface: color-mix(in srgb, var(--rx-accent) 3%, var(--rx-theme-surface));
      --rx-surface-2: color-mix(in srgb, var(--rx-accent) 5%, var(--rx-theme-surface-2));
      --rx-shell-bg: color-mix(in srgb, var(--rx-bg) var(--rx-studio-opacity), transparent);
      --rx-sidebar-bg: color-mix(in srgb, color-mix(in srgb, var(--rx-accent) 7%, var(--rx-theme-sidebar)) var(--rx-studio-opacity), transparent);
      --rx-main-bg: transparent;
      --rx-shell-glow: radial-gradient(520px circle at 12% 0%, color-mix(in srgb, var(--rx-accent) 12%, transparent), transparent 62%);
      --rx-card-sheen: rgba(255, 255, 255, 0.10);
    }
    .studio-root[data-studio-theme="aurora"][data-theme="light"] {
      --rx-bg: color-mix(in srgb, var(--rx-accent) 2.5%, var(--rx-theme-bg));
      --rx-surface: var(--rx-theme-surface);
      --rx-surface-2: color-mix(in srgb, var(--rx-accent) 4%, var(--rx-theme-surface-2));
      --rx-shell-bg: color-mix(in srgb, var(--rx-bg) var(--rx-studio-opacity), transparent);
      --rx-sidebar-bg: color-mix(in srgb, color-mix(in srgb, var(--rx-accent) 5%, var(--rx-theme-sidebar)) var(--rx-studio-opacity), transparent);
      --rx-shell-glow: radial-gradient(520px circle at 12% 0%, color-mix(in srgb, var(--rx-accent) 9%, transparent), transparent 62%);
      --rx-card-sheen: rgba(255, 255, 255, 0.80);
    }
    .studio-root[data-studio-theme="aurora"] .modal-shell {
      backdrop-filter: blur(var(--rx-studio-blur)) saturate(145%);
      -webkit-backdrop-filter: blur(var(--rx-studio-blur)) saturate(145%);
    }
    .studio-root[data-studio-translucent="1"] .modal-shell,
    .modal-shell[data-studio-translucent="1"] {
      backdrop-filter: blur(var(--rx-studio-blur)) saturate(140%);
      -webkit-backdrop-filter: blur(var(--rx-studio-blur)) saturate(140%);
    }

    .num { font-variant-numeric: tabular-nums; }

    .studio-root button:focus-visible,
    .studio-root input:focus-visible,
    .studio-root textarea:focus-visible,
    .studio-root select:focus-visible,
    .studio-root [role="button"]:focus-visible {
      outline: 2px solid var(--rx-accent);
      outline-offset: 2px;
    }

    @keyframes rxWidgetIn {
      from { opacity: 0; transform: translate3d(0, 3px, 0) scale(0.986); }
      to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    }
    @keyframes rxWidgetExpand {
      from { opacity: 0.72; transform: scale(0.968); }
      to { opacity: 1; transform: scale(1); }
    }
    @keyframes rxWidgetPopIn {
      from { opacity: 0; transform: translate3d(0, -4px, 0) scale(0.972); }
      to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    }
    @keyframes rxModalIn {
      from { opacity: 0.92; transform: translate3d(0, 5px, 0) scale(0.988); }
      to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    }
    @keyframes rxPopIn {
      from { opacity: 0; transform: translate3d(0, 4px, 0) scale(0.972); }
      to { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
    }
    @keyframes rxToastIn {
      from { opacity: 0; transform: translate3d(-50%, -8px, 0) scale(0.96); }
      to { opacity: 1; transform: translate3d(-50%, 0, 0) scale(1); }
    }
    @keyframes rxDrawerIn {
      from { opacity: 0.94; transform: translate3d(8px, 0, 0); }
      to { opacity: 1; transform: translate3d(0, 0, 0); }
    }
    @keyframes rxPulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.42; }
    }

    /* === Floating Widget (GPU-composited animations, zero layout-property transitions) === */
    .widget-wrap {
      position: fixed;
      z-index: 80;
      pointer-events: auto;
      -webkit-app-region: no-drag;
      app-region: no-drag;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      font-family: var(--rx-font-ui);
      width: max-content;
      max-width: calc(100vw - 16px);
      max-height: calc(100vh - 16px);
      transform-origin: center center;
      /* Transition opacity only on outer mount so WAAPI/FLIP transform glides never double-animate or invert */
      transition: opacity 0.18s var(--rx-ease-out);
    }
    .widget-wrap.is-hidden { display: none; }
    .widget-wrap.dock-bottom-right { right: 18px; bottom: 14px; transform-origin: bottom right; }
    .widget-wrap.dock-top-right { right: 18px; top: 76px; transform-origin: top right; }
    .widget-wrap.dock-top-center { left: 50%; top: 76px; transform: translate3d(-50%, 0, 0); transform-origin: top center; }
    .widget-wrap.dock-top-center.has-explicit-left { transform: none; }
    .widget-wrap.dock-top-left { left: 268px; top: 76px; transform-origin: top left; }
    .widget-wrap.dock-middle-right { right: 18px; top: 50%; transform: translate3d(0, -50%, 0); transform-origin: right center; }
    .widget-wrap.dock-middle-right.has-explicit-top { transform: none; }
    .widget-wrap.dock-bottom-left { left: 268px; bottom: 14px; transform-origin: bottom left; }
    .widget-wrap.dock-inline-header { right: 204px; top: 9px; transform-origin: top right; }
    .widget-wrap.is-header-popover { transform-origin: top right; }
    .widget-wrap.dock-bottom-right .mini-pill,
    .widget-wrap.dock-bottom-right .med-card { transform-origin: bottom right; }
    .widget-wrap.dock-top-right .mini-pill,
    .widget-wrap.dock-top-right .med-card,
    .widget-wrap.dock-inline-header .mini-pill,
    .widget-wrap.is-header-popover .med-card { transform-origin: top right; }
    .widget-wrap.dock-top-center .mini-pill,
    .widget-wrap.dock-top-center .med-card { transform-origin: top center; }
    .widget-wrap.dock-top-left .mini-pill,
    .widget-wrap.dock-top-left .med-card { transform-origin: top left; }
    .widget-wrap.dock-middle-right .mini-pill,
    .widget-wrap.dock-middle-right .med-card { transform-origin: right center; }
    .widget-wrap.dock-bottom-left .mini-pill,
    .widget-wrap.dock-bottom-left .med-card { transform-origin: bottom left; }
    .studio-root .rx-limits-mount {
      transition: opacity 0.18s var(--rx-ease-out);
      transform-origin: center center;
    }
    .studio-root .rx-limits-mount.pos-top-right,
    .studio-root .rx-limits-mount.pos-inline-header { transform-origin: top right; }
    .studio-root .rx-limits-mount.pos-top-center { transform-origin: top center; }
    .studio-root .rx-limits-mount.pos-top-left { transform-origin: top left; }
    .studio-root .rx-limits-mount.pos-bottom-right { transform-origin: bottom right; }
    .studio-root .rx-limits-mount.pos-bottom-left { transform-origin: bottom left; }
    .studio-root .rx-limits-box {
      transform-origin: inherit;
      backface-visibility: hidden;
      transition: transform 0.18s var(--rx-ease-out), opacity 0.16s var(--rx-ease-out), border-color 0.16s var(--rx-ease-out), box-shadow 0.18s var(--rx-ease-out), background-color 0.16s var(--rx-ease-out);
    }
    /* Transient GPU promotion strictly during active FLIP glide / slot transition; suppress child keyframes to prevent double-jump */
    .widget-wrap.is-gliding,
    .widget-wrap.is-slot-transition,
    .studio-root .rx-limits-mount.is-gliding,
    .studio-root .rx-limits-mount.is-slot-transition {
      will-change: transform;
    }
    .widget-wrap.is-gliding .mini-pill,
    .widget-wrap.is-gliding .med-card,
    .widget-wrap[data-rx-gliding="1"] .mini-pill,
    .widget-wrap[data-rx-gliding="1"] .med-card,
    .widget-wrap[data-rx-settled="1"] .mini-pill,
    .widget-wrap[data-rx-settled="1"] .med-card,
    .widget-wrap.is-slot-transition .mini-pill,
    .widget-wrap.is-slot-transition .med-card,
    .widget-wrap.is-no-anim .mini-pill,
    .widget-wrap.is-no-anim .med-card,
    .studio-root .rx-limits-mount.is-gliding .rx-limits-box,
    .studio-root .rx-limits-mount[data-rx-gliding="1"] .rx-limits-box,
    .studio-root .rx-limits-mount[data-rx-settled="1"] .rx-limits-box,
    .studio-root .rx-limits-mount.is-slot-transition .rx-limits-box,
    .studio-root .rx-limits-mount.is-no-anim .rx-limits-box {
      animation: none !important;
    }
    .widget-wrap.is-dragging,
    .studio-root .rx-limits-mount.is-dragging,
    .studio-root .rx-inspector-card.is-dragging {
      opacity: 0.94;
      will-change: transform !important;
      contain: layout style;
      cursor: grabbing !important;
    }
    .widget-wrap.is-resizing,
    .studio-root .rx-limits-mount.is-resizing {
      contain: layout style;
    }
    .widget-wrap.is-dragging,
    .widget-wrap.is-dragging *,
    .widget-wrap.is-resize-holding,
    .widget-wrap.is-resizing,
    .widget-wrap.is-resizing *,
    .studio-root .rx-limits-mount.is-dragging,
    .studio-root .rx-limits-mount.is-dragging *,
    .studio-root .rx-limits-mount.is-resize-holding,
    .studio-root .rx-limits-mount.is-resizing,
    .studio-root .rx-limits-mount.is-resizing *,
    .studio-root .rx-inspector-card.is-dragging,
    .studio-root .rx-inspector-card.is-dragging *,
    .studio-root .wp-stage-canvas.is-dragging,
    .studio-root .wp-stage-canvas.is-dragging *,
    .modal-shell.is-resizing,
    .modal-shell.is-resizing * {
      transition: none !important;
      animation: none !important;
      user-select: none !important;
      -webkit-user-select: none !important;
    }

    .mini-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: max(32px, calc(var(--rx-widget-font-size, 12px) + 16px));
      line-height: 1;
      max-width: min(580px, calc((100vw - 24px) / var(--rx-widget-zoom)));
      padding: 0 6px 0 11px;
      border-radius: var(--rx-widget-radius);
      background-color: color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) calc(var(--rx-widget-opacity) * 100%), transparent);
      background-image: var(--rx-widget-bg-grad);
      backdrop-filter: blur(24px) saturate(160%);
      -webkit-backdrop-filter: blur(24px) saturate(160%);
      border: 1px solid var(--rx-theme-border-strong, var(--rx-border-strong));
      box-shadow: inset 0 1px 0 var(--rx-card-sheen), var(--rx-widget-shadow);
      color: var(--rx-theme-fg, var(--rx-fg));
      font-family: var(--rx-widget-font-family, var(--rx-font-ui));
      font-size: var(--rx-widget-font-size, 12px);
      font-weight: 500;
      cursor: pointer;
      backface-visibility: hidden;
      animation: rxWidgetIn 0.16s var(--rx-ease-out);
      transition: transform 0.16s var(--rx-ease-out), opacity 0.16s var(--rx-ease-out), border-color 0.15s var(--rx-ease-out), box-shadow 0.18s var(--rx-ease-out), background-color 0.15s var(--rx-ease-out);
    }
    .widget-wrap.is-docked-ui .mini-pill,
    .widget-wrap.is-docked-ui .med-card {
      box-shadow: 0 2px 10px -2px rgba(0, 0, 0, 0.14);
    }
    .widget-wrap.is-gliding:not([data-rx-morph="1"]) .mini-pill,
    .widget-wrap.is-gliding:not([data-rx-morph="1"]) .med-card,
    .widget-wrap[data-rx-gliding="1"]:not([data-rx-morph="1"]) .mini-pill,
    .widget-wrap[data-rx-gliding="1"]:not([data-rx-morph="1"]) .med-card {
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
    .widget-wrap.dock-inline-header .mini-pill {
      height: max(27px, calc(var(--rx-widget-font-size, 12px) + 13px));
      line-height: 1;
      padding: 0 6px 0 10px;
      gap: 6px;
      border-radius: var(--rx-widget-radius, 999px);
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 55%, transparent);
      background-color: color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) calc(var(--rx-widget-opacity, 0.94) * 91.5%), transparent);
      background-image: none;
      backdrop-filter: blur(12px) saturate(135%);
      -webkit-backdrop-filter: blur(12px) saturate(135%);
      border-color: color-mix(in srgb, var(--rx-theme-border-strong, var(--rx-border-strong)) 75%, transparent);
      font-variant-numeric: tabular-nums;
      animation: none;
    }
    :host-context(html[data-rudex-dictating="1"]) .widget-wrap.dock-inline-header .mini-pill {
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
    .widget-wrap.dock-inline-header .mini-pill:hover {
      background-color: var(--rx-theme-surface, var(--rx-surface));
      border-color: var(--rx-theme-border-strong, var(--rx-border-strong));
    }
    .widget-wrap.dock-inline-header .mini-pill .icon-btn {
      width: 20px;
      height: 20px;
      border-radius: 999px;
    }
    .widget-wrap.dock-inline-header.is-locked .icon-btn[data-action="toggle-pin"] {
      display: none;
    }
    .widget-wrap.is-header-popover .med-card {
      border-radius: 16px;
      box-shadow: 0 20px 52px -10px rgba(0, 0, 0, 0.58), 0 0 0 1px color-mix(in srgb, var(--rx-border-strong) 85%, transparent), inset 0 1px 0 var(--rx-card-sheen);
      animation: rxWidgetPopIn 0.19s var(--rx-ease-out);
    }
    .widget-wrap.is-compact-soft .mini-pill,
    .widget-wrap.is-compact-mid .mini-pill {
      height: max(27px, calc(var(--rx-widget-font-size, 12px) + 13px));
      padding: 0 7px 0 9px;
      gap: 5px;
      border-radius: var(--rx-widget-radius, 999px);
    }
    .widget-wrap.is-compact-soft .mini-pill .drag-grip,
    .widget-wrap.is-compact-soft .mini-pill [data-live="statusText"],
    .widget-wrap.is-compact-soft .mini-pill .status-chip + .pill-sep,
    .widget-wrap.is-compact-soft .mini-pill .model-badge,
    .widget-wrap.is-compact-soft .mini-pill .mini-export-btn,
    .widget-wrap.is-compact-soft .mini-pill .pill-sep:has(+ .model-badge),
    .widget-wrap.is-compact-soft .mini-pill .pill-sep:has(+ .mini-export-btn),
    .widget-wrap.is-compact-soft .mini-pill > .drag-grip + .model-badge + .pill-sep,
    .widget-wrap.is-compact-soft .mini-pill > .drag-grip + .mini-export-btn + .pill-sep,
    .widget-wrap.is-compact-soft .mini-pill .status-chip + .pill-sep + .model-badge + .pill-sep {
      display: none;
    }
    .widget-wrap.is-compact-mid .mini-pill .drag-grip,
    .widget-wrap.is-compact-mid .mini-pill [data-live="statusText"],
    .widget-wrap.is-compact-mid .mini-pill .status-chip + .pill-sep,
    .widget-wrap.is-compact-mid .mini-pill .metric-chip.is-muted,
    .widget-wrap.is-compact-mid .mini-pill .model-badge,
    .widget-wrap.is-compact-mid .mini-pill .mini-export-btn,
    .widget-wrap.is-compact-mid .mini-pill .pill-sep:has(+ .metric-chip.is-muted),
    .widget-wrap.is-compact-mid .mini-pill .pill-sep:has(+ .model-badge),
    .widget-wrap.is-compact-mid .mini-pill .pill-sep:has(+ .mini-export-btn),
    .widget-wrap.is-compact-mid .mini-pill > .drag-grip + .metric-chip.is-muted + .pill-sep,
    .widget-wrap.is-compact-mid .mini-pill > .drag-grip + .model-badge + .pill-sep,
    .widget-wrap.is-compact-mid .mini-pill > .drag-grip + .mini-export-btn + .pill-sep {
      display: none;
    }
    .widget-wrap.is-compact-auto .mini-pill {
      box-sizing: border-box;
      height: max(27px, calc(var(--rx-widget-font-size, 12px) + 13px));
      padding: 0 9px;
      gap: 5px;
      border-radius: var(--rx-widget-radius, 999px);
      container: rudex-mini / inline-size;
      width: var(--rx-auto-max-w, 132px);
      max-width: min(var(--rx-auto-max-w, 132px), calc(100% / var(--rx-widget-zoom, 1)));
      overflow: hidden;
    }
    .studio-root .widget-wrap.is-compact-auto .mini-pill .metric-chip {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .widget-wrap.is-compact-auto .mini-pill .drag-grip,
    .widget-wrap.is-compact-auto .mini-pill .pill-sep,
    .widget-wrap.is-compact-auto .mini-pill [data-live="statusText"],
    .widget-wrap.is-compact-auto .mini-pill .lang-pill-btn,
    .widget-wrap.is-compact-auto .mini-pill .metric-chip.is-muted,
    .widget-wrap.is-compact-auto .mini-pill .model-badge,
    .widget-wrap.is-compact-auto .mini-pill .mini-export-btn,
    .widget-wrap.is-compact-auto .mini-pill .rx-other-win-badge,
    .widget-wrap.is-compact-auto .mini-pill [data-action="toggle-pin"] {
      display: none;
    }
    .widget-wrap.is-compact-auto .mini-pill:focus-within,
    .widget-wrap.is-compact-auto .mini-pill:hover {
      max-width: min(var(--rx-auto-max-w, 132px), calc((100vw - 24px) / var(--rx-widget-zoom, 1)));
      box-shadow: 0 8px 24px -4px rgba(0, 0, 0, 0.36), inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 60%, transparent);
    }
    .widget-wrap.is-compact-auto .mini-pill:hover .lang-pill-btn,
    .widget-wrap.is-compact-auto .mini-pill:focus-within .lang-pill-btn {
      display: inline-flex;
    }
    .widget-wrap.is-compact-auto .mini-pill {
      padding-inline: 5px 3px;
      gap: 3px;
    }
    .widget-wrap.is-compact-auto .mini-pill .status-chip { flex-shrink: 1; overflow: hidden; min-width: 0; }
    .widget-wrap.is-compact-auto .mini-pill .pill-actions { padding: 0; margin: 0 0 0 auto; border: 0; gap: 4px; }
    @container rudex-mini (max-width: 103px) {
      .studio-root .widget-wrap.is-compact-auto .mini-pill :is(.status-chip,.lang-pill-btn) { display:none }
      .widget-wrap.is-compact-auto .mini-pill [data-live="tpsUnit"] { display:none }
    }
    @container rudex-mini (max-width: 82px) {
      .widget-wrap.is-compact-auto .mini-pill .metric-chip { display:none }
      .widget-wrap.is-compact-auto .mini-pill .pill-actions { margin-inline:auto; gap:3px }
    }
    .rx-other-win-badge {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 6px;
      height: 17px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--rx-accent) 18%, transparent);
      border: 1px solid color-mix(in srgb, var(--rx-accent) 36%, transparent);
      color: var(--rx-fg-strong);
      font-size: 10px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      flex-shrink: 0;
    }
    .rx-other-win-badge.is-empty { display: none; }
    .rx-other-win-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--rx-accent);
      animation: rxPulse 1.35s ease-in-out infinite;
    }
    .med-other-wins {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 8px 10px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--rx-theme-bg, var(--rx-bg)) 72%, transparent);
      border: 1px solid var(--rx-theme-border, var(--rx-border));
    }
    .med-other-wins.is-empty { display: none; }
    .med-other-wins-title {
      font-size: 10px;
      font-weight: 600;
      color: var(--rx-theme-muted, var(--rx-muted));
      letter-spacing: 0.01em;
    }
    .med-other-win-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      width: 100%;
      padding: 4px 6px;
      border: none;
      border-radius: 7px;
      background: transparent;
      color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
      font-family: inherit;
      font-size: 11px;
      cursor: pointer;
      text-align: left;
      transition: background-color 0.12s ease;
    }
    .med-other-win-row:hover {
      background: var(--rx-hover);
    }
    .med-other-win-left {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      flex: 1;
    }
    .med-other-win-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 520;
    }
    .med-other-win-meta {
      font-size: 10.5px;
      color: var(--rx-theme-muted, var(--rx-muted));
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .med-other-win-dot {
      width: 5.5px;
      height: 5.5px;
      border-radius: 50%;
      background: var(--rx-theme-muted, var(--rx-muted));
      flex-shrink: 0;
    }
    .med-other-win-dot.is-live {
      background: var(--rx-success);
      animation: rxPulse 1.3s ease-in-out infinite;
    }
    .preview-stage .mini-pill,
    .preview-stage .med-card {
      zoom: var(--rx-widget-preview-zoom);
      animation: none !important;
      cursor: default;
    }
    .widget-wrap .mini-pill,
    .widget-wrap .med-card {
      zoom: var(--rx-widget-zoom);
    }
    .widget-wrap [data-drag-handle="1"] { cursor: grab; }
    .widget-wrap.is-locked .mini-pill,
    .widget-wrap.is-locked .med-card { cursor: default; }
    .widget-wrap.is-dragging .mini-pill,
    .widget-wrap.is-dragging .med-card { cursor: grabbing; }
    .widget-wrap.is-resize-holding .mini-pill,
    .widget-wrap.is-resize-holding .med-card {
      border-color: color-mix(in srgb, var(--rx-accent) 62%, var(--rx-border-strong));
    }
    .widget-wrap.is-resizing .mini-pill,
    .widget-wrap.is-resizing .med-card {
      cursor: nwse-resize;
      border-color: var(--rx-accent) !important;
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--rx-accent) 36%, transparent), var(--rx-widget-shadow) !important;
    }
    .widget-wrap.is-resizing.dock-bottom-left .mini-pill,
    .widget-wrap.is-resizing.dock-bottom-left .med-card,
    .widget-wrap.is-resizing.dock-top-right .mini-pill,
    .widget-wrap.is-resizing.dock-top-right .med-card { cursor: nesw-resize; }
    .mini-pill:hover { border-color: color-mix(in srgb, var(--rx-fg) 26%, transparent); }

    .resize-hud-badge {
      position: absolute;
      top: -28px;
      right: 0;
      display: none;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 6px;
      background: var(--rx-accent);
      color: var(--rx-accent-fg);
      font-family: var(--rx-font-mono);
      font-size: 10.5px;
      font-weight: 600;
      line-height: 1.3;
      pointer-events: none;
      z-index: 30;
      white-space: nowrap;
    }
    .widget-wrap.is-resizing .resize-hud-badge,
    .modal-shell.is-resizing .resize-hud-badge { display: inline-flex; }
    .widget-wrap.dock-inline-header .resize-hud-badge {
      top: calc(100% + 6px);
      bottom: auto;
    }
    .modal-shell .resize-hud-badge {
      top: auto;
      bottom: 14px;
      right: 26px;
    }
    .modal-shell:has(.drawer-sticky-footer) .resize-hud-badge {
      bottom: 54px;
      right: 20px;
    }

    .pill-actions {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      gap: 1px;
      padding-left: 4px;
      margin-left: 1px;
      border-left: 1px solid var(--rx-border);
      flex-shrink: 0;
    }

    /* === Widget Themes === */
    [data-widget-theme="glass"] .mini-pill,
    [data-widget-theme="glass"] .med-card {
      background-color: color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) calc(var(--rx-widget-opacity) * 94%), transparent);
      background-image: var(--rx-widget-bg-grad);
      border-color: var(--rx-theme-border-strong, var(--rx-border-strong));
      color: var(--rx-theme-fg, var(--rx-fg));
      box-shadow: inset 0 1px 0 var(--rx-card-sheen), var(--rx-widget-shadow);
    }

    /* Claude Code Widget Theme */
    [data-widget-theme="claude"] .mini-pill,
    [data-widget-theme="claude"] .med-card {
      background: color-mix(in srgb, #242321 calc(var(--rx-widget-opacity) * 100%), transparent);
      border-color: rgba(250, 249, 245, 0.14);
      color: #e6e3da;
      box-shadow: 0 14px 36px -8px rgba(0, 0, 0, 0.55);
    }
    [data-widget-theme="claude"] .med-tps-num,
    [data-widget-theme="claude"] .med-stat-val,
    [data-widget-theme="claude"] .med-phase,
    [data-widget-theme="claude"] .status-chip,
    [data-widget-theme="claude"] .metric-chip b { color: #faf9f5; }
    [data-widget-theme="claude"] .med-tps-unit { color: var(--rx-accent, #d97757); }
    [data-widget-theme="claude"] .lang-pill-btn {
      background: #30302e;
      border-color: rgba(250, 249, 245, 0.14);
      color: #faf9f5;
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .mini-pill,
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .med-card,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .mini-pill,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .med-card,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .mini-pill,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .med-card,
    .studio-root[data-studio-theme="antigravity-light"] .preview-stage[data-widget-theme="claude"] .mini-pill,
    .studio-root[data-studio-theme="antigravity-light"] .preview-stage[data-widget-theme="claude"] .med-card {
      background: color-mix(in srgb, var(--rx-theme-surface, #faf9f5) calc(var(--rx-widget-opacity) * 100%), transparent);
      border-color: var(--rx-theme-border-strong, rgba(20, 20, 19, 0.16));
      color: var(--rx-theme-fg, #3b3a36);
      box-shadow: 0 8px 24px -6px rgba(20, 20, 19, 0.13);
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .med-tps-num,
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .med-stat-val,
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .med-phase,
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .status-chip,
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .metric-chip b,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .med-tps-num,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .med-stat-val,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .med-phase,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .status-chip,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .metric-chip b,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .med-tps-num,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .med-stat-val,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .med-phase,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .status-chip,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .metric-chip b { color: var(--rx-theme-fg-strong, #141413); }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .med-tps-unit,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .med-tps-unit,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .med-tps-unit { color: var(--rx-accent, #c15f3c); }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .preview-stage[data-widget-theme="claude"] .lang-pill-btn,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="claude"] .lang-pill-btn,
    .studio-root[data-studio-theme="claude-light"] .preview-stage[data-widget-theme="claude"] .lang-pill-btn {
      background: var(--rx-theme-surface-2, #ebe8de);
      border-color: var(--rx-theme-border-strong, rgba(20, 20, 19, 0.16));
      color: var(--rx-theme-fg-strong, #141413);
    }
    .studio-root[data-app-theme="light"] .widget-wrap,
    .studio-root[data-app-theme="light"] .rx-limits-mount,
    .studio-root[data-app-theme="light"] .rx-chat-dock,
    .studio-root[data-app-theme="light"] .rx-usage-pop-mount {
      --rx-accent: var(--rx-app-accent, #2563eb);
      --rx-accent-fg: var(--rx-app-accent-fg, #ffffff);
      --rx-accent-soft: var(--rx-app-accent-soft, rgba(37, 99, 235, 0.14));
      --rx-accent-border: var(--rx-app-accent-border, rgba(37, 99, 235, 0.34));
      --rx-ink-accent: color-mix(in srgb, var(--rx-app-accent, #2563eb) 72%, var(--rx-theme-fg-strong, #111114));
      --rx-bg: var(--rx-theme-bg, #f6f6f8);
      --rx-surface: var(--rx-theme-surface, #ffffff);
      --rx-surface-2: var(--rx-theme-surface-2, #f1f1f4);
      --rx-fg: var(--rx-theme-fg, #34343b);
      --rx-fg-strong: var(--rx-theme-fg-strong, #111114);
      --rx-muted: var(--rx-theme-muted, #6e6f78);
      --rx-border: var(--rx-theme-border, rgba(10, 10, 12, 0.08));
      --rx-border-strong: var(--rx-theme-border-strong, rgba(10, 10, 12, 0.12));
      --rx-hover: rgba(15, 23, 42, 0.055);
      --rx-card-sheen: rgba(255, 255, 255, 0.72);
      --rx-widget-bg-grad: linear-gradient(180deg, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.06) 100%);
      --rx-widget-shadow: 0 12px 32px -12px rgba(16, 32, 80, 0.18), 0 2px 6px -2px rgba(16, 32, 80, 0.06);
      --rx-spark-idle: rgba(10, 10, 12, 0.16);
    }
    .studio-root[data-app-theme="light"]:not([data-has-theme-palette="1"]) .widget-wrap,
    .studio-root[data-app-theme="light"]:not([data-has-theme-palette="1"]) .rx-limits-mount,
    .studio-root[data-app-theme="light"]:not([data-has-theme-palette="1"]) .rx-chat-dock,
    .studio-root[data-app-theme="light"]:not([data-has-theme-palette="1"]) .rx-usage-pop-mount {
      --rx-theme-bg: #f6f6f8;
      --rx-theme-surface: #ffffff;
      --rx-theme-surface-2: #f1f1f4;
      --rx-theme-fg: #34343b;
      --rx-theme-fg-strong: #111114;
      --rx-theme-muted: #6e6f78;
      --rx-theme-border: rgba(10, 10, 12, 0.08);
      --rx-theme-border-strong: rgba(10, 10, 12, 0.12);
    }
    .studio-root[data-app-theme="dark"] .widget-wrap,
    .studio-root[data-app-theme="dark"] .rx-limits-mount,
    .studio-root[data-app-theme="dark"] .rx-chat-dock,
    .studio-root[data-app-theme="dark"] .rx-usage-pop-mount {
      --rx-accent: var(--rx-app-accent, #3b82f6);
      --rx-accent-fg: var(--rx-app-accent-fg, #ffffff);
      --rx-accent-soft: var(--rx-app-accent-soft, rgba(59, 130, 246, 0.16));
      --rx-accent-border: var(--rx-app-accent-border, rgba(59, 130, 246, 0.36));
      --rx-ink-accent: color-mix(in srgb, var(--rx-app-accent, #3b82f6) 68%, var(--rx-theme-fg-strong, #f4f4f6));
      --rx-bg: var(--rx-theme-bg, #070708);
      --rx-surface: var(--rx-theme-surface, #131317);
      --rx-surface-2: var(--rx-theme-surface-2, #1c1c22);
      --rx-fg: var(--rx-theme-fg, #c4c5ce);
      --rx-fg-strong: var(--rx-theme-fg-strong, #f4f4f6);
      --rx-muted: var(--rx-theme-muted, #8a8b94);
      --rx-border: var(--rx-theme-border, rgba(255, 255, 255, 0.075));
      --rx-border-strong: var(--rx-theme-border-strong, rgba(255, 255, 255, 0.115));
      --rx-hover: rgba(255, 255, 255, 0.06);
      --rx-card-sheen: rgba(255, 255, 255, 0.085);
      --rx-widget-bg-grad: linear-gradient(180deg, rgba(255, 255, 255, 0.042) 0%, rgba(255, 255, 255, 0.008) 42%, rgba(0, 0, 0, 0.08) 100%);
      --rx-widget-shadow: 0 18px 44px -12px rgba(0, 0, 0, 0.66), 0 2px 10px -2px rgba(0, 0, 0, 0.42);
      --rx-spark-idle: rgba(255, 255, 255, 0.16);
    }
    .studio-root[data-app-theme="dark"]:not([data-has-theme-palette="1"]) .widget-wrap,
    .studio-root[data-app-theme="dark"]:not([data-has-theme-palette="1"]) .rx-limits-mount,
    .studio-root[data-app-theme="dark"]:not([data-has-theme-palette="1"]) .rx-chat-dock,
    .studio-root[data-app-theme="dark"]:not([data-has-theme-palette="1"]) .rx-usage-pop-mount {
      --rx-theme-bg: #070708;
      --rx-theme-surface: #131317;
      --rx-theme-surface-2: #1c1c22;
      --rx-theme-fg: #c4c5ce;
      --rx-theme-fg-strong: #f4f4f6;
      --rx-theme-muted: #8a8b94;
      --rx-theme-border: rgba(255, 255, 255, 0.075);
      --rx-theme-border-strong: rgba(255, 255, 255, 0.115);
    }
    .studio-root[data-app-theme="light"] .widget-wrap .med-header,
    .studio-root[data-app-theme="light"] .widget-wrap .med-telemetry-stage,
    .studio-root[data-app-theme="light"] .widget-wrap .med-stats-grid,
    .studio-root[data-app-theme="light"] .widget-wrap .med-stat-tile,
    .studio-root[data-app-theme="light"] .widget-wrap .med-quota-card,
    .studio-root[data-app-theme="light"] .widget-wrap .med-export-row,
    .studio-root[data-app-theme="light"] .widget-wrap .pill-actions { border-color: var(--rx-theme-border, rgba(10, 10, 12, 0.08)); }
    .studio-root[data-app-theme="light"] .widget-wrap .pill-sep { background: var(--rx-theme-border-strong, rgba(10, 10, 12, 0.12)); }
    .studio-root[data-app-theme="light"] .widget-wrap .med-quota-card { background: rgba(10, 10, 12, 0.024); }
    .studio-root[data-app-theme="light"] .widget-wrap .med-stat-label,
    .studio-root[data-app-theme="light"] .widget-wrap .med-quota-card,
    .studio-root[data-app-theme="light"] .widget-wrap .med-model-tag,
    .studio-root[data-app-theme="light"] .widget-wrap .med-peak-pill,
    .studio-root[data-app-theme="light"] .widget-wrap:not([data-widget-theme="claude"]) .med-tps-unit,
    .studio-root[data-app-theme="light"] .widget-wrap .icon-btn,
    .studio-root[data-app-theme="light"] .widget-wrap .metric-chip.is-muted { color: var(--rx-theme-muted, #6e6f78); }
    .studio-root[data-app-theme="light"] .widget-wrap .med-tps-num,
    .studio-root[data-app-theme="light"] .widget-wrap .med-stat-val,
    .studio-root[data-app-theme="light"] .widget-wrap .med-phase,
    .studio-root[data-app-theme="light"] .widget-wrap .model-badge,
    .studio-root[data-app-theme="light"] .widget-wrap .med-export-btn,
    .studio-root[data-app-theme="light"] .widget-wrap .mini-export-btn,
    .studio-root[data-app-theme="light"] .widget-wrap .icon-btn:hover,
    .studio-root[data-app-theme="light"] .widget-wrap .med-persona-pill,
    .studio-root[data-app-theme="light"] .widget-wrap .med-peak-pill b,
    .studio-root[data-app-theme="light"] .widget-wrap .status-chip,
    .studio-root[data-app-theme="light"] .widget-wrap .metric-chip,
    .studio-root[data-app-theme="light"] .widget-wrap .metric-chip b { color: var(--rx-theme-fg-strong, #111114); }
    .studio-root[data-app-theme="light"] .widget-wrap:not([data-widget-theme="island"]):not([data-widget-theme="neon"]) .med-quota-val { color: var(--rx-theme-fg-strong, #111114) !important; }
    .studio-root[data-app-theme="light"] .widget-wrap .med-card.is-live .med-tps-unit,
    .studio-root[data-app-theme="dark"] .widget-wrap .med-card.is-live .med-tps-unit { color: var(--rx-accent); }
    .studio-root[data-app-theme="light"] .widget-wrap .icon-btn.is-pinned,
    .studio-root[data-app-theme="dark"] .widget-wrap .icon-btn.is-pinned { color: var(--rx-accent) !important; background: var(--rx-accent-soft) !important; }
    .studio-root[data-app-theme="light"] .widget-wrap .lang-pill-btn {
      background: rgba(10, 10, 12, 0.045);
      border-color: var(--rx-theme-border-strong, rgba(10, 10, 12, 0.12));
      color: var(--rx-theme-fg-strong, #111114);
    }
    .studio-root[data-app-theme="dark"] .widget-wrap .med-tps-num,
    .studio-root[data-app-theme="dark"] .widget-wrap .med-stat-val,
    .studio-root[data-app-theme="dark"] .widget-wrap .med-phase,
    .studio-root[data-app-theme="dark"] .widget-wrap .model-badge,
    .studio-root[data-app-theme="dark"] .widget-wrap .med-export-btn,
    .studio-root[data-app-theme="dark"] .widget-wrap .mini-export-btn,
    .studio-root[data-app-theme="dark"] .widget-wrap .status-chip,
    .studio-root[data-app-theme="dark"] .widget-wrap .metric-chip,
    .studio-root[data-app-theme="dark"] .widget-wrap .metric-chip b { color: var(--rx-theme-fg-strong, #f4f4f6); }
    .studio-root[data-app-theme="dark"] .widget-wrap .med-stat-label,
    .studio-root[data-app-theme="dark"] .widget-wrap .med-model-tag,
    .studio-root[data-app-theme="dark"] .widget-wrap .med-peak-pill,
    .studio-root[data-app-theme="dark"] .widget-wrap:not([data-widget-theme="claude"]) .med-tps-unit,
    .studio-root[data-app-theme="dark"] .widget-wrap .icon-btn,
    .studio-root[data-app-theme="dark"] .widget-wrap .metric-chip.is-muted { color: var(--rx-theme-muted, #87888f); }
    .studio-root[data-app-theme="dark"] .widget-wrap .pill-sep { background: var(--rx-theme-border-strong, rgba(255, 255, 255, 0.10)); }

    /* Dynamic Island (always dark high-contrast surface even on light app themes) */
    [data-widget-theme="island"] .mini-pill,
    [data-widget-theme="island"] .med-card {
      background: color-mix(in srgb, #08080a calc(var(--rx-widget-opacity, 1) * 100%), transparent) !important;
      border-color: rgba(255, 255, 255, 0.14) !important;
      color: #e5e7ef !important;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.64);
    }
    [data-widget-theme="island"] .med-tps-num,
    [data-widget-theme="island"] .med-stat-val,
    [data-widget-theme="island"] .med-phase,
    [data-widget-theme="island"] .model-badge,
    [data-widget-theme="island"] .med-export-btn,
    [data-widget-theme="island"] .mini-export-btn,
    [data-widget-theme="island"] .status-chip,
    [data-widget-theme="island"] .med-persona-pill,
    [data-widget-theme="island"] .med-peak-pill b,
    [data-widget-theme="island"] .icon-btn:hover { color: #ffffff !important; }
    [data-widget-theme="island"] .pill-sep { background: rgba(255, 255, 255, 0.16) !important; }
    [data-widget-theme="island"] .metric-chip,
    [data-widget-theme="island"] .metric-chip b,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="island"] .med-quota-val,
    [data-widget-theme="island"] .med-quota-val { color: #f4f5f8 !important; }
    [data-widget-theme="island"] .metric-chip.is-muted,
    [data-widget-theme="island"] .med-stat-label,
    [data-widget-theme="island"] .med-quota-card,
    [data-widget-theme="island"] .med-model-tag,
    [data-widget-theme="island"] .med-peak-pill,
    [data-widget-theme="island"] .icon-btn { color: #a1a1aa !important; }
    [data-widget-theme="island"] .icon-btn.is-pinned { color: var(--rx-accent) !important; background: var(--rx-accent-soft) !important; }
    [data-widget-theme="island"] .lang-pill-btn {
      background: rgba(255, 255, 255, 0.10) !important;
      border-color: rgba(255, 255, 255, 0.16) !important;
      color: #ffffff !important;
    }
    [data-widget-theme="island"] .med-quota-card { background: rgba(255, 255, 255, 0.03) !important; }
    [data-widget-theme="island"] .med-header,
    [data-widget-theme="island"] .med-telemetry-stage,
    [data-widget-theme="island"] .med-stats-grid,
    [data-widget-theme="island"] .med-stat-tile,
    [data-widget-theme="island"] .med-quota-card,
    [data-widget-theme="island"] .med-export-row,
    [data-widget-theme="island"] .pill-actions,
    [data-widget-theme="island"] .pill-sep { border-color: rgba(255, 255, 255, 0.09) !important; }

    /* Neon HUD (always dark high-contrast surface even on light app themes) */
    [data-widget-theme="neon"] .mini-pill,
    [data-widget-theme="neon"] .med-card {
      background: color-mix(in srgb, #090b14 calc(var(--rx-widget-opacity) * 96%), transparent) !important;
      border-color: color-mix(in srgb, var(--rx-accent) 52%, transparent) !important;
      color: #e5e7ef !important;
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--rx-accent) 22%, transparent), var(--rx-widget-shadow);
    }
    [data-widget-theme="neon"] .metric-chip,
    [data-widget-theme="neon"] .metric-chip b,
    [data-widget-theme="neon"] .med-tps-num,
    [data-widget-theme="neon"] .med-stat-val,
    [data-widget-theme="neon"] .med-phase,
    [data-widget-theme="neon"] .model-badge,
    [data-widget-theme="neon"] .med-export-btn,
    [data-widget-theme="neon"] .mini-export-btn,
    [data-widget-theme="neon"] .status-chip,
    [data-widget-theme="neon"] .med-persona-pill,
    [data-widget-theme="neon"] .med-peak-pill b,
    .studio-root[data-app-theme="light"] .widget-wrap[data-widget-theme="neon"] .med-quota-val,
    [data-widget-theme="neon"] .med-quota-val,
    [data-widget-theme="neon"] .icon-btn:hover { color: #ffffff !important; }
    [data-widget-theme="neon"] .pill-sep { background: rgba(255, 255, 255, 0.16) !important; }
    [data-widget-theme="neon"] .metric-chip.is-muted,
    [data-widget-theme="neon"] .med-stat-label,
    [data-widget-theme="neon"] .med-quota-card,
    [data-widget-theme="neon"] .med-model-tag,
    [data-widget-theme="neon"] .med-peak-pill,
    [data-widget-theme="neon"] .icon-btn { color: #a1a1aa !important; }
    [data-widget-theme="neon"] .icon-btn.is-pinned { color: var(--rx-accent) !important; background: var(--rx-accent-soft) !important; }
    [data-widget-theme="neon"] .lang-pill-btn {
      background: rgba(255, 255, 255, 0.10) !important;
      border-color: color-mix(in srgb, var(--rx-accent) 36%, rgba(255, 255, 255, 0.14)) !important;
      color: #ffffff !important;
    }
    [data-widget-theme="neon"] .med-quota-card { background: rgba(255, 255, 255, 0.03) !important; }
    [data-widget-theme="neon"] .med-header,
    [data-widget-theme="neon"] .med-telemetry-stage,
    [data-widget-theme="neon"] .med-stats-grid,
    [data-widget-theme="neon"] .med-stat-tile,
    [data-widget-theme="neon"] .med-quota-card,
    [data-widget-theme="neon"] .med-export-row,
    [data-widget-theme="neon"] .pill-actions,
    [data-widget-theme="neon"] .pill-sep { border-color: rgba(255, 255, 255, 0.10) !important; }

    /* Minimal */
    [data-widget-theme="minimal"] .mini-pill,
    [data-widget-theme="minimal"] .med-card {
      background: color-mix(in srgb, var(--rx-theme-bg, var(--rx-bg)) calc(var(--rx-widget-opacity, 0.94) * 87%), transparent);
      border-color: var(--rx-theme-border-strong, var(--rx-border));
      color: var(--rx-theme-fg, var(--rx-fg));
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
    }

    /* Solid Contrast */
    [data-widget-theme="solid"] .mini-pill,
    [data-widget-theme="solid"] .med-card {
      background: var(--rx-theme-surface, var(--rx-surface));
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      border-color: var(--rx-theme-border-strong, var(--rx-border-strong));
      color: var(--rx-theme-fg, var(--rx-fg));
      box-shadow: var(--rx-widget-shadow);
    }

    .drag-grip {
      display: inline-flex;
      align-items: center;
      color: var(--rx-muted);
      opacity: 0.45;
      flex-shrink: 0;
    }
    .widget-wrap.is-locked .drag-grip { display: none; }

    .pill-sep {
      width: 1px;
      height: 12px;
      background: var(--rx-border-strong);
      flex-shrink: 0;
    }
    .status-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--rx-fg-strong);
      font-weight: 550;
      white-space: nowrap;
    }
    .status-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--rx-success);
      flex-shrink: 0;
    }
    .status-dot.is-live {
      background: var(--rx-accent);
      animation: rxPulse 1.3s ease-in-out infinite;
    }

    .metric-chip {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      white-space: nowrap;
      color: var(--rx-theme-fg, var(--rx-fg));
      font-variant-numeric: tabular-nums;
    }
    .mini-pill .metric-chip.num:not(.is-muted) {
      min-inline-size: 6.2ch;
      justify-content: center;
      align-items: baseline;
      gap: .32em;
      line-height: 1.2;
      font-variant-numeric: lining-nums tabular-nums;
    }
    .mini-pill .metric-chip.num :is([data-live="tps"],[data-live="tpsUnit"]) {
      font-family: inherit;
      font-size: inherit;
      line-height: inherit;
      font-variant-numeric: inherit;
      letter-spacing: normal;
      padding: 0;
      margin: 0;
    }
    @keyframes rxQuotaSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .tps-quota-loader {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 0;
      height: 12px;
      margin-left: 0;
      opacity: 0;
      overflow: hidden;
      pointer-events: none;
      flex-shrink: 0;
      color: var(--rx-muted);
      transition: width 160ms ease, margin-left 160ms ease, opacity 160ms ease;
    }
    .tps-quota-loader.is-loading {
      width: 12px;
      margin-left: 4px;
      opacity: 0.9;
    }
    .tps-quota-loader svg {
      width: 12px;
      height: 12px;
      flex-shrink: 0;
      fill: currentColor;
    }
    .tps-quota-loader.is-loading svg {
      animation: rxQuotaSpin 0.85s linear infinite;
    }

    @media (prefers-reduced-motion: reduce) {
      .tps-quota-loader.is-loading svg { animation: none; opacity: 0.55; }
    }
    .metric-chip b { font-weight: 600; color: var(--rx-fg-strong); }
    .metric-chip.is-muted { color: var(--rx-muted); }
    .metric-chip.is-muted b { color: var(--rx-fg); font-weight: 550; }

    .model-badge {
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: 1px 6px;
      border-radius: 5px;
      background: var(--rx-theme-surface-2, var(--rx-surface-2));
      border: 1px solid var(--rx-theme-border, var(--rx-border));
      color: var(--rx-theme-muted, var(--rx-muted));
      font-size: 10.5px;
      font-weight: 500;
    }

    .lang-pill-btn {
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-surface);
      color: var(--rx-fg);
      border-radius: 6px;
      padding: 2px 6px;
      font-family: var(--rx-font-mono);
      font-size: 10px;
      font-weight: 600;
      line-height: 1.1;
      letter-spacing: 0.04em;
      cursor: pointer;
      flex-shrink: 0;
      transition: border-color 0.14s var(--rx-ease-out), background-color 0.14s var(--rx-ease-out), color 0.14s var(--rx-ease-out), transform 0.1s var(--rx-ease-out);
    }
    .lang-pill-btn:active { transform: scale(0.96); }
    .lang-pill-btn:hover {
      border-color: var(--rx-accent-border);
      background-color: var(--rx-hover);
      color: var(--rx-fg-strong);
    }

    .icon-btn {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: var(--rx-muted);
      cursor: pointer;
      padding: 0;
      flex-shrink: 0;
      transition: background-color 0.14s var(--rx-ease-out), color 0.14s var(--rx-ease-out), transform 0.1s var(--rx-ease-out);
    }
    .icon-btn svg { pointer-events: none; }
    .icon-btn:active { transform: scale(0.93); }
    .icon-btn:hover { background: var(--rx-hover); color: var(--rx-fg-strong); }
    .icon-btn.is-primary { color: var(--rx-fg); }
    .icon-btn.is-primary:hover { color: var(--rx-fg-strong); }
    .icon-btn.is-pinned { color: var(--rx-accent); background: var(--rx-accent-soft); }
    .icon-btn.is-pinned:hover { color: var(--rx-accent); background: color-mix(in srgb, var(--rx-accent) 22%, transparent); }

    .le-dot-ind {
      position: absolute;
      top: 3px;
      right: 3px;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--rx-warning);
    }

    /* === Medium Card (M) — Native Antigravity Onyx Glass Surface === */
    .med-card {
      width: 276px;
      max-width: calc((100vw - 24px) / var(--rx-widget-zoom));
      max-height: calc((100vh - 24px) / var(--rx-widget-zoom));
      display: flex;
      flex-direction: column;
      border-radius: min(var(--rx-widget-radius), 16px);
      background-color: color-mix(in srgb, var(--rx-theme-surface, var(--rx-surface)) calc(var(--rx-widget-opacity) * 100%), transparent);
      background-image: var(--rx-widget-bg-grad);
      backdrop-filter: blur(24px) saturate(160%);
      -webkit-backdrop-filter: blur(24px) saturate(160%);
      border: 1px solid var(--rx-theme-border-strong, var(--rx-border-strong));
      box-shadow: inset 0 1px 0 var(--rx-card-sheen), var(--rx-widget-shadow);
      font-family: var(--rx-widget-font-family, var(--rx-font-ui));
      font-size: var(--rx-widget-font-size, 12px);
      overflow: hidden;
      cursor: grab;
      backface-visibility: hidden;
      animation: rxWidgetExpand 0.18s var(--rx-ease-out);
      transition: transform 0.18s var(--rx-ease-out), opacity 0.16s var(--rx-ease-out), border-color 0.16s var(--rx-ease-out), box-shadow 0.18s var(--rx-ease-out), background-color 0.16s var(--rx-ease-out);
    }
    .med-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 8px 12px;
      border-bottom: 1px solid var(--rx-border);
      flex-shrink: 0;
    }
    .med-head-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .med-status-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .med-phase {
      font-size: 11.5px;
      font-weight: 550;
      color: var(--rx-fg-strong);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .med-head-actions {
      display: flex;
      align-items: center;
      gap: 3px;
      flex-shrink: 0;
    }
    .med-head-actions .icon-btn {
      width: 22px;
      height: 22px;
      border-radius: 5px;
    }
    .med-body {
      display: flex;
      flex-direction: column;
      padding: 0;
      gap: 0;
      min-height: 0;
      flex: 1 1 auto;
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
    }
    .med-telemetry-stage {
      padding: 11px 12px;
      border-radius: 0;
      background: transparent;
      border: none;
      border-bottom: 1px solid var(--rx-border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .med-tps-col {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .med-tps-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .med-tps-hero {
      display: flex;
      align-items: baseline;
      gap: 5px;
    }
    .med-tps-num {
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.03em;
      color: var(--rx-fg-strong);
      line-height: 1;
    }
    .med-tps-unit {
      font-size: 10.5px;
      font-weight: 550;
      color: var(--rx-muted);
    }
    .med-card.is-live .med-tps-unit {
      color: var(--rx-accent);
    }
    .med-peak,
    .med-peak-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      color: var(--rx-muted);
    }
    .med-peak b,
    .med-peak-pill b { color: var(--rx-fg-strong); font-weight: 600; }

    .med-spark-box {
      width: 112px;
      height: 28px;
      flex-shrink: 0;
      border-radius: 0;
      background: transparent;
      border: none;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: flex-end;
    }
    .med-stats-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0;
      border-top: none;
      border-bottom: 1px solid var(--rx-border);
    }
    .med-stat-tile {
      padding: 8px 12px;
      border-radius: 0;
      background: transparent;
      border: none;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .med-stat-tile + .med-stat-tile {
      border-left: 1px solid var(--rx-border);
    }
    .med-stat-label { font-size: 10px; color: var(--rx-muted); letter-spacing: 0.01em; }
    .med-stat-val { font-size: 12.5px; font-weight: 600; color: var(--rx-fg-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    .med-quota-row,
    .med-quota-card {
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-size: 10.5px;
      color: var(--rx-muted);
      padding: 8px 12px;
      border-radius: 0;
      background: rgba(255, 255, 255, 0.022);
      border: none;
      border-bottom: 1px solid var(--rx-border);
    }
    .med-quota-line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .med-quota-chat-right {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .med-quota-reset-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 17px;
      height: 17px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: var(--rx-muted);
      cursor: pointer;
      padding: 0;
      opacity: 0.72;
      transition: opacity 0.14s var(--rx-ease-out), background-color 0.14s var(--rx-ease-out), color 0.14s var(--rx-ease-out);
    }
    .med-quota-reset-btn:hover {
      opacity: 1;
      background: var(--rx-hover);
      color: var(--rx-fg-strong);
    }
    .med-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-top: none;
      background: transparent !important;
      font-size: 10.5px;
    }
    .med-model-tag {
      color: var(--rx-muted);
      flex: 0 1 auto;
      min-width: 56px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
    }
    .med-persona-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: 1px solid var(--rx-theme-border-strong, var(--rx-border-strong));
      background: var(--rx-theme-surface, var(--rx-surface));
      color: var(--rx-theme-fg, var(--rx-fg));
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 10px;
      font-weight: 500;
      cursor: pointer;
      max-width: 155px;
      flex-shrink: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      transition: border-color 0.14s var(--rx-ease-out), background-color 0.14s var(--rx-ease-out), color 0.14s var(--rx-ease-out);
    }
    .med-persona-pill:hover {
      border-color: var(--rx-accent-border);
      background: var(--rx-hover);
      color: var(--rx-theme-fg-strong, var(--rx-fg-strong));
    }
    .med-export-row {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      border-top: none;
      border-bottom: 1px solid var(--rx-border);
      background: transparent;
    }
    .med-export-btn {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 6px;
      border: 1px solid color-mix(in srgb, var(--rx-accent) 36%, var(--rx-border));
      background: color-mix(in srgb, var(--rx-accent) 12%, transparent);
      color: var(--rx-fg-strong);
      font-family: inherit;
      font-size: 11px;
      font-weight: 550;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: background-color 0.14s var(--rx-ease-out), border-color 0.14s var(--rx-ease-out), transform 0.1s var(--rx-ease-out);
    }
    .med-export-btn:active:not(:disabled) { transform: scale(0.98); }
    .med-export-btn:hover:not(:disabled) {
      background: color-mix(in srgb, var(--rx-accent) 22%, transparent);
      border-color: var(--rx-accent);
    }
    .med-export-btn:disabled { opacity: 0.6; cursor: default; }
    .med-export-btn.is-done {
      border-color: var(--rx-success);
      color: var(--rx-success);
      background: color-mix(in srgb, var(--rx-success) 12%, transparent);
    }
    .mini-export-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: 999px;
      border: 1px solid color-mix(in srgb, var(--rx-accent) 34%, var(--rx-border));
      background: color-mix(in srgb, var(--rx-accent) 12%, transparent);
      color: var(--rx-fg-strong);
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 550;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 0.14s var(--rx-ease-out), border-color 0.14s var(--rx-ease-out), transform 0.1s var(--rx-ease-out);
    }
    .mini-export-btn:active:not(:disabled) { transform: scale(0.96); }
    .mini-export-btn {
      position: relative;
      z-index: 2;
    }
    .mini-export-btn:hover:not(:disabled) {
      background-color: color-mix(in srgb, var(--rx-accent) 22%, transparent);
      border-color: var(--rx-accent);
    }
    .mini-export-btn:disabled { opacity: 0.62; cursor: default; }
    .widget-wrap.is-overlay-hidden,
    .rx-limits-mount.is-overlay-hidden {
      opacity: 0 !important;
      pointer-events: none !important;
    }
    .widget-wrap.is-overlay-hidden .mini-pill,
    .widget-wrap.is-overlay-hidden .med-card,
    .studio-root .rx-limits-mount.is-overlay-hidden .rx-limits-box {
      transform: translate3d(0, -3px, 0) scale(0.972);
    }

    /* === Settings Modal & Floating Appearance Drawer === */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147483200;
      background: rgba(5, 5, 7, var(--rx-studio-backdrop-dim, 0.38));
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      overflow: hidden;
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .modal-backdrop:not(.is-appearance-live),
    .studio-root[data-studio-theme="claude-light"] .modal-backdrop:not(.is-appearance-live),
    .studio-root[data-studio-theme="antigravity-light"] .modal-backdrop:not(.is-appearance-live) {
      background: rgba(15, 23, 42, var(--rx-studio-backdrop-dim, 0.28));
    }
    .modal-backdrop.is-opening {
      will-change: opacity;
    }
    .modal-backdrop:not(.is-appearance-live) {
      -webkit-app-region: no-drag;
      app-region: no-drag;
    }
    .modal-backdrop.is-appearance-live {
      background: transparent;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      justify-content: flex-end;
      align-items: stretch;
      padding: var(--rx-drawer-top-offset, 74px) 14px 14px;
      pointer-events: none;
    }

    .modal-shell {
      position: relative;
      pointer-events: auto;
      contain: layout style paint;
      zoom: var(--rx-studio-zoom);
      width: min(980px, calc((100vw - 40px) / var(--rx-studio-zoom)));
      height: min(690px, calc((100vh - 44px) / var(--rx-studio-zoom)));
      max-width: calc((100vw - 40px) / var(--rx-studio-zoom));
      max-height: calc((100vh - 44px) / var(--rx-studio-zoom));
      border-radius: var(--rx-studio-radius);
      background: var(--rx-shell-bg);
      background-image: var(--rx-shell-glow);
      border: 1px solid var(--rx-border-strong);
      box-shadow: var(--rx-shadow);
      display: flex;
      overflow: hidden;
      animation: rxModalIn 0.16s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .modal-shell.is-appearance-live {
      pointer-events: auto;
      width: min(478px, calc((100vw - 28px) / var(--rx-studio-zoom)));
      height: calc((100vh - var(--rx-drawer-top-offset, 74px) - 14px) / var(--rx-studio-zoom));
      max-width: calc((100vw - 28px) / var(--rx-studio-zoom));
      max-height: calc((100vh - var(--rx-drawer-top-offset, 74px) - 14px) / var(--rx-studio-zoom));
      border-radius: var(--rx-studio-radius);
      background: color-mix(in srgb, var(--rx-bg) var(--rx-studio-opacity), transparent);
      background-image: var(--rx-shell-glow);
      backdrop-filter: blur(var(--rx-studio-blur));
      -webkit-backdrop-filter: blur(var(--rx-studio-blur));
      animation: rxDrawerIn 0.15s ease-out;
    }
    .modal-shell.is-appearance-live:not(.is-opening) {
      -webkit-app-region: no-drag;
      app-region: no-drag;
    }
    .modal-shell.is-opening {
      will-change: transform, opacity;
    }
    .modal-shell.is-resize-holding {
      border-color: color-mix(in srgb, var(--rx-accent) 62%, var(--rx-border-strong));
    }
    .modal-shell.is-resizing {
      border-color: var(--rx-accent) !important;
      animation: none;
      cursor: nwse-resize;
    }
    .modal-shell.is-no-anim {
      animation: none !important;
    }
    .modal-resize-grip {
      position: absolute;
      right: 2px;
      bottom: 2px;
      width: 14px;
      height: 14px;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 2px;
      cursor: nwse-resize;
      color: var(--rx-muted);
      opacity: 0.4;
      z-index: 25;
      user-select: none;
      -webkit-user-select: none;
    }
    .modal-shell[data-studio-layout="floating-glass"] .modal-resize-grip {
      right: 12px;
      bottom: 12px;
    }
    .modal-resize-grip:hover { opacity: 0.85; color: var(--rx-accent); }
    .modal-shell.is-resizing .modal-resize-grip { cursor: nwse-resize; opacity: 1; color: var(--rx-accent); }

    /* === Sidebar (Calm Antigravity Onyx Chrome) === */
    .modal-sidebar {
      width: var(--rx-studio-sidebar-w, 216px);
      flex-shrink: 0;
      background: var(--rx-sidebar-bg);
      border-right: 1px solid var(--rx-border);
      display: flex;
      flex-direction: column;
      padding: 16px 12px 12px;
      gap: 10px;
    }
    .sidebar-brand {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 2px 6px 10px;
      margin-bottom: 0;
      border-bottom: none;
    }
    .brand-title-wrap {
      display: inline-flex;
      align-items: center;
      gap: 9px;
    }
    .brand-logo-dot {
      width: 24px;
      height: 24px;
      border-radius: 7px;
      background: color-mix(in srgb, var(--rx-accent) 16%, var(--rx-surface-2));
      border: 1px solid color-mix(in srgb, var(--rx-accent) 30%, var(--rx-border-strong));
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--rx-fg-strong);
      flex-shrink: 0;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.10);
    }
    .brand-title {
      font-size: 14px;
      font-weight: 650;
      letter-spacing: -0.02em;
      color: var(--rx-fg-strong);
    }
    .brand-ver {
      font-family: var(--rx-font-mono);
      font-size: 9.5px;
      font-weight: 600;
      color: var(--rx-muted);
      background: var(--rx-surface-2);
      border: 1px solid var(--rx-border);
      padding: 1.5px 7px;
      border-radius: 999px;
      letter-spacing: 0.01em;
    }

    .nav-list {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex: 1;
      overflow-y: auto;
      min-height: 0;
    }
    .nav-group-label {
      font-size: 11px;
      font-weight: 550;
      letter-spacing: 0.01em;
      text-transform: none;
      color: var(--rx-muted);
      opacity: 0.90;
      padding: 11px 12px 4px;
      user-select: none;
    }
    .nav-group-label:first-child { padding-top: 2px; }
    .rx-search-box {
      position: relative;
      display: flex;
      align-items: center;
    }
    .rx-search-box .rx-search-input,
    .studio-root .rx-search-box .rx-search-input {
      padding: 7px 30px 7px 13px;
      border-radius: 999px;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      font-size: 12px;
      transition: border-color 0.14s ease, background-color 0.14s ease, box-shadow 0.14s ease;
    }
    .studio-root .rx-search-box .rx-search-input:focus {
      background: var(--rx-surface-2);
      border-color: var(--rx-accent-border);
      box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--rx-accent) 18%, transparent);
    }
    .rx-search-clear {
      position: absolute;
      right: 7px;
      top: 50%;
      transform: translateY(-50%);
      width: 18px;
      height: 18px;
      border: none;
      border-radius: 999px;
      background: transparent;
      color: var(--rx-muted);
      font-size: 11px;
      cursor: pointer;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 0;
    }
    .rx-search-clear.is-shown { display: inline-flex; }
    .rx-search-clear:hover { background: var(--rx-hover); color: var(--rx-fg-strong); }
    .rx-search-hits {
      display: flex;
      flex-direction: column;
      gap: 3px;
      margin-top: 6px;
      max-height: 210px;
      overflow-y: auto;
    }
    .rx-search-empty {
      font-size: 11px;
      color: var(--rx-muted);
      padding: 5px 7px;
      border-radius: 6px;
      background: var(--rx-surface);
      border: 1px dashed var(--rx-border);
    }
    .modal-shell[data-studio-layout="rail"] .nav-group-label,
    .modal-shell[data-studio-layout="rail"] .rx-search-wrap,
    .modal-shell[data-studio-layout="topbar"] .nav-group-label,
    .modal-shell[data-studio-layout="topbar"] .rx-search-wrap {
      display: none;
    }
    .modal-header-search {
      display: none;
      position: relative;
      width: 176px;
      max-width: 44%;
      min-width: 112px;
      flex-shrink: 1;
    }
    .modal-shell[data-studio-layout="rail"] .modal-header-search,
    .modal-shell[data-studio-layout="topbar"] .modal-header-search {
      display: block;
    }
    .modal-header-search .rx-search-hits,
    .modal-header-search .rx-search-empty {
      position: absolute;
      top: calc(100% + 4px);
      right: 0;
      width: 260px;
      padding: 6px;
      border-radius: var(--rx-r-lg);
      background: var(--rx-shell-bg);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid var(--rx-border-strong);
      box-shadow: var(--rx-shadow);
      z-index: 40;
    }
    .modal-header-search .rx-search-empty {
      width: 210px;
      padding: 9px 12px;
      text-align: center;
    }
    .modal-sticky-subtabs {
      position: relative;
      padding: 0 22px;
      background: var(--rx-main-bg);
      border-bottom: 1px solid var(--rx-border);
      flex-shrink: 0;
    }
    .modal-shell.is-appearance-live .modal-sticky-subtabs {
      padding: 2px 14px 0;
      background: transparent;
    }
    .modal-sticky-subtabs .subtab-bar {
      border-bottom: none;
      overflow-x: auto;
      flex-wrap: nowrap;
      scrollbar-width: none;
      gap: 4px;
      padding: 6px 18px 6px 2px;
      scroll-padding-inline: 14px;
      -webkit-mask-image: linear-gradient(to right, #000 0%, #000 calc(100% - 18px), transparent 100%);
      mask-image: linear-gradient(to right, #000 0%, #000 calc(100% - 18px), transparent 100%);
    }
    .modal-sticky-subtabs .subtab-bar.is-segmented {
      padding: 3px;
      -webkit-mask-image: none;
      mask-image: none;
    }
    .modal-shell.is-appearance-live .modal-sticky-subtabs .subtab-btn {
      font-size: 11.5px;
      padding: 5px 9px;
    }
    .rx-search-hit-btn {
      justify-content: space-between;
      text-align: left;
      font-size: 11px;
      padding: 5.5px 8px;
      width: 100%;
      gap: 8px;
    }
    .rx-search-hit-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .rx-search-hit-path {
      font-size: 9.5px;
      color: var(--rx-muted);
      flex-shrink: 0;
      white-space: nowrap;
    }
    .opt-jump-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      padding: 6px 8px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
    }
    .opt-jump-pill {
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--rx-border);
      background: var(--rx-bg);
      color: var(--rx-fg);
      font-family: inherit;
      font-size: 11px;
      font-weight: 550;
      cursor: pointer;
      transition: border-color 0.14s ease, background 0.14s ease, color 0.14s ease;
    }
    .opt-jump-pill:hover {
      border-color: var(--rx-accent-border);
      background: var(--rx-accent-soft);
      color: var(--rx-fg-strong);
    }
    .rx-floating-toast {
      position: fixed;
      left: 50%;
      top: 14px;
      transform: translateX(-50%);
      z-index: 2147483210;
      pointer-events: none;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      max-width: min(460px, calc(100vw - 32px));
      padding: 7px 14px 7px 9px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--rx-shell-bg, var(--rx-surface)) 94%, var(--rx-surface));
      border: 1px solid color-mix(in srgb, var(--rx-success) 32%, var(--rx-border-strong));
      box-shadow: var(--rx-toast-shadow);
      backdrop-filter: blur(16px) saturate(155%);
      -webkit-backdrop-filter: blur(16px) saturate(155%);
      font-size: 12px;
      font-weight: 550;
      line-height: 1.35;
      letter-spacing: -0.01em;
      color: var(--rx-fg-strong);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      animation: rxToastIn 0.18s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .rx-floating-toast::before {
      content: "";
      flex-shrink: 0;
      width: 18px;
      height: 18px;
      border-radius: 999px;
      background-color: color-mix(in srgb, var(--rx-success) 18%, transparent);
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M3.5 8.2L6.6 11.2L12.6 4.8' stroke='%2322c55e' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: center;
      background-size: 12px 12px;
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rx-success) 34%, transparent);
    }
    .rx-floating-toast.is-err {
      border-color: color-mix(in srgb, var(--rx-danger) 42%, var(--rx-border-strong));
    }
    .rx-floating-toast.is-err::before {
      background-color: color-mix(in srgb, var(--rx-danger) 18%, transparent);
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='M8 4.4V8.8M8 11.4H8.01' stroke='%23ef4444' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E");
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rx-danger) 36%, transparent);
    }
    .rx-floating-toast:empty { display: none; }
    .studio-root .rx-ann-color[data-ann-color="#ffffff"]:not(.is-active) {
      box-shadow: inset 0 0 0 1.5px rgba(15, 23, 42, 0.32);
    }
    .suite-quick-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 6px;
    }
    .modal-shell.is-appearance-live .suite-quick-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .theme-filter-pills {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 999px;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
    }
    .theme-filter-pill {
      border: none;
      background: transparent;
      color: var(--rx-muted);
      font-family: inherit;
      font-size: 11px;
      font-weight: 550;
      padding: 3.5px 10px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
    }
    .theme-filter-pill:hover { color: var(--rx-fg-strong); }
    .theme-filter-pill.is-active {
      background: var(--rx-surface-2);
      color: var(--rx-fg-strong);
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 60%, transparent), 0 1px 3px rgba(0, 0, 0, 0.24);
    }
    .nav-item {
      position: relative;
      display: flex;
      align-items: center;
      gap: 9px;
      width: 100%;
      padding: 8px 12px;
      border-radius: 999px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--rx-muted);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
      transition: background 0.13s ease, color 0.13s ease, border-color 0.13s ease;
    }
    .nav-item:hover { background: var(--rx-hover); color: var(--rx-fg-strong); }
    .nav-item.is-active {
      background: var(--rx-surface-2);
      border-color: var(--rx-border);
      color: var(--rx-fg-strong);
      font-weight: 600;
    }
    .nav-item.is-active::before {
      display: none;
    }
    .nav-ic { display: inline-flex; align-items: center; flex-shrink: 0; opacity: 0.78; }
    .nav-item.is-active .nav-ic { opacity: 1; color: var(--rx-fg-strong); }
    .nav-label { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .nav-dot { width: 5.5px; height: 5.5px; border-radius: 50%; background: var(--rx-success); flex-shrink: 0; }
    .nav-badge {
      font-size: 10px;
      font-weight: 550;
      padding: 1.5px 7px;
      border-radius: 999px;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      color: var(--rx-muted);
      white-space: nowrap;
    }
    .badge-active {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10.5px;
      font-weight: 550;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--rx-success-soft);
      border: 1px solid color-mix(in srgb, var(--rx-success) 26%, transparent);
      color: var(--rx-success);
      white-space: nowrap;
    }

    .sidebar-foot {
      padding: 10px 4px 2px;
      border-top: 1px solid var(--rx-border);
      display: flex;
      flex-direction: column;
      gap: 7px;
      font-size: 11px;
      color: var(--rx-muted);
      min-width: 0;
    }
    .sidebar-foot-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-width: 0;
    }
    .sidebar-foot-row .kbd {
      max-width: 96px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex-shrink: 1;
    }
    .sidebar-quick-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .sidebar-reset-btn {
      width: 100%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 6px 8px;
      border-radius: 7px;
      border: 1px solid var(--rx-border);
      background: transparent;
      color: var(--rx-muted);
      font-size: 11px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }
    .sidebar-reset-btn:hover {
      background: var(--rx-hover);
      color: var(--rx-fg-strong);
      border-color: var(--rx-border-strong);
    }
    .sidebar-reset-confirm {
      display: flex;
      align-items: center;
      gap: 4px;
      width: 100%;
    }
    .sidebar-reset-confirm .btn {
      padding: 4px 6px;
      font-size: 11px;
      min-width: 0;
    }

    .modal-main {
      flex: 1;
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background: var(--rx-main-bg);
      container-type: inline-size;
      container-name: studio-main;
    }
    .modal-shell.is-appearance-live .modal-main { background: transparent; }

    /* === Studio Window Layouts === */
    .modal-shell[data-studio-layout="rail"] .modal-sidebar {
      width: 74px;
      padding: 14px 4px;
      align-items: center;
    }
    .modal-shell[data-studio-layout="rail"] .sidebar-brand {
      justify-content: center;
      padding: 2px 0 12px;
    }
    .modal-shell[data-studio-layout="rail"] .brand-title,
    .modal-shell[data-studio-layout="rail"] .brand-ver,
    .modal-shell[data-studio-layout="rail"] .sidebar-foot-hint,
    .modal-shell[data-studio-layout="rail"] .nav-dot,
    .modal-shell[data-studio-layout="rail"] .sidebar-foot .kbd {
      display: none;
    }
    .modal-shell[data-studio-layout="rail"] .nav-list { width: 100%; align-items: stretch; }
    .modal-shell[data-studio-layout="rail"] .nav-item {
      width: 100%;
      min-width: 0;
      flex-direction: column;
      justify-content: center;
      gap: 3px;
      padding: 7px 2px;
      text-align: center;
    }
    .modal-shell[data-studio-layout="rail"] .nav-label {
      font-size: 10px;
      line-height: 1.18;
      letter-spacing: -0.02em;
      width: 100%;
      max-width: 100%;
      padding: 0 1px;
      flex: 0 0 auto;
      text-align: center;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .modal-shell[data-studio-layout="rail"] .nav-badge { position: absolute; top: 3px; right: 3px; padding: 0 4px; font-size: 9px; }
    .modal-shell[data-studio-layout="rail"] .sidebar-foot { width: 100%; align-items: center; padding: 8px 2px 2px; }
    .modal-shell[data-studio-layout="rail"] .sidebar-foot-row { flex-direction: column; align-items: center; gap: 6px; }
    .modal-shell[data-studio-layout="rail"] .sidebar-quick-actions { flex-direction: column; gap: 4px; }
    .modal-shell[data-studio-layout="rail"] .sidebar-reset-label { display: none; }
    .modal-shell[data-studio-layout="rail"] .sidebar-reset-btn { width: 34px; height: 28px; padding: 0; }
    .modal-shell[data-studio-layout="rail"] .sidebar-reset-confirm { flex-direction: column; gap: 3px; width: 64px; }
    .modal-shell[data-studio-layout="rail"] .sidebar-reset-confirm .btn {
      width: 100%;
      min-width: 0;
      padding: 3px 3px;
      font-size: 10px;
      letter-spacing: -0.015em;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .modal-shell[data-studio-layout="topbar"] { flex-direction: column; }
    .modal-shell[data-studio-layout="topbar"] .modal-sidebar {
      width: 100%;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      border-right: none;
      border-bottom: 1px solid var(--rx-border);
      padding: 9px 16px;
      gap: 12px;
    }
    .modal-shell[data-studio-layout="topbar"] .sidebar-brand {
      padding: 0;
      margin: 0;
      border-bottom: none;
      gap: 8px;
      flex-shrink: 0;
    }
    .modal-shell[data-studio-layout="topbar"] .nav-list {
      flex-direction: row;
      align-items: center;
      justify-content: safe center;
      gap: 3px;
      overflow-x: auto;
      flex: 1 1 auto;
      min-width: 0;
      padding-inline: 10px;
      scroll-padding-inline: 12px;
      scrollbar-width: none;
      -webkit-mask-image: linear-gradient(to right, transparent 0%, #000 12px, #000 calc(100% - 12px), transparent 100%);
      mask-image: linear-gradient(to right, transparent 0%, #000 12px, #000 calc(100% - 12px), transparent 100%);
    }
    .modal-shell[data-studio-layout="topbar"] .nav-list::-webkit-scrollbar { display: none; }
    .modal-shell[data-studio-layout="topbar"] .nav-item {
      width: auto;
      padding: 6px 11px;
      flex-shrink: 0;
    }
    .modal-shell[data-studio-layout="topbar"] .nav-item.is-active::before {
      left: 8px;
      right: 8px;
      top: auto;
      bottom: 0;
      width: auto;
      height: 2px;
    }
    .modal-shell[data-studio-layout="topbar"] .sidebar-foot {
      border-top: none;
      padding: 0;
      flex-direction: row;
      align-items: center;
      flex-shrink: 0;
    }
    .modal-shell[data-studio-layout="topbar"] .sidebar-foot-hint,
    .modal-shell[data-studio-layout="topbar"] .sidebar-foot .kbd { display: none; }
    .modal-shell[data-studio-layout="topbar"] .sidebar-reset-label { display: none; }
    .modal-shell[data-studio-layout="topbar"] .sidebar-reset-btn { width: 28px; height: 28px; padding: 0; }

    .modal-shell[data-studio-layout="floating-glass"] {
      padding: 10px;
      gap: 10px;
      background: color-mix(in srgb, var(--rx-bg) 56%, transparent);
      backdrop-filter: blur(var(--rx-studio-blur));
      -webkit-backdrop-filter: blur(var(--rx-studio-blur));
    }
    .modal-shell[data-studio-layout="floating-glass"] .modal-sidebar,
    .modal-shell[data-studio-layout="floating-glass"] .modal-main {
      border: 1px solid var(--rx-border-strong);
      border-radius: max(8px, calc(var(--rx-studio-radius) - 4px));
      overflow: hidden;
    }
    .modal-shell[data-studio-layout="floating-glass"] .modal-main {
      background: color-mix(in srgb, var(--rx-bg) 88%, transparent);
    }

    /* === Header & Body === */
    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 18px 26px 14px;
      border-bottom: 1px solid var(--rx-border);
      flex-shrink: 0;
    }
    .modal-header-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .modal-shell.is-appearance-live .modal-header { padding: 14px 18px; }
    .modal-header > :first-child {
      min-width: 0;
      flex: 1 1 auto;
    }
    .modal-title {
      font-size: 17px;
      font-weight: 600;
      letter-spacing: -0.025em;
      color: var(--rx-fg-strong);
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .modal-sub {
      font-size: 12px;
      color: var(--rx-muted);
      margin: 2px 0 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .modal-body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      scrollbar-gutter: stable;
      padding: 18px 26px 26px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .modal-main:not(:has(.drawer-sticky-footer)) .modal-body {
      padding-bottom: 26px;
    }
    .modal-body > *,
    .section-group > *,
    .rx-details-body > *,
    .persona-stack > * {
      flex-shrink: 0;
    }
    .modal-shell.is-appearance-live .modal-body {
      padding: 14px 16px 20px;
      gap: 14px;
    }
    .modal-body::-webkit-scrollbar,
    .nav-list::-webkit-scrollbar,
    .le-feed::-webkit-scrollbar { width: 5px; height: 5px; }
    .modal-body::-webkit-scrollbar-track,
    .nav-list::-webkit-scrollbar-track,
    .le-feed::-webkit-scrollbar-track { background: transparent; }
    .modal-body::-webkit-scrollbar-track { margin-bottom: 20px; }
    .modal-shell:has(.drawer-sticky-footer) .modal-body::-webkit-scrollbar-track { margin-bottom: 4px; }
    .modal-body::-webkit-scrollbar-thumb,
    .nav-list::-webkit-scrollbar-thumb,
    .le-feed::-webkit-scrollbar-thumb { background: var(--rx-border-strong); border-radius: 999px; }

    /* === Sub-tabs (Single-Row Scrollable Pill Tabs + Segmented Option) === */
    .subtab-bar {
      display: flex;
      align-items: center;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      gap: 4px;
      padding: 6px 0;
      border-bottom: 1px solid var(--rx-border);
      flex-shrink: 0;
    }
    .subtab-bar::-webkit-scrollbar { display: none; }
    .subtab-btn {
      position: relative;
      border: 1px solid transparent;
      border-radius: 999px;
      background: transparent;
      color: var(--rx-muted);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      padding: 5.5px 12px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: color 0.13s ease, background-color 0.13s ease, border-color 0.13s ease, box-shadow 0.13s ease;
    }
    .modal-shell.is-appearance-live .subtab-btn {
      padding: 5px 10px;
    }
    .subtab-btn:hover { color: var(--rx-fg-strong); background: var(--rx-hover); }
    .subtab-btn.is-active {
      color: var(--rx-fg-strong);
      font-weight: 600;
      background: var(--rx-surface-2);
      border-color: var(--rx-border-strong);
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 55%, transparent);
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .subtab-btn.is-active,
    .studio-root[data-studio-theme="claude-light"] .subtab-btn.is-active,
    .studio-root[data-studio-theme="antigravity-light"] .subtab-btn.is-active {
      background: #ffffff;
      border-color: color-mix(in srgb, var(--rx-accent) 28%, var(--rx-border-strong));
      color: var(--rx-fg-strong);
      box-shadow: 0 1px 3px rgba(20, 20, 19, 0.10), 0 0 0 1px rgba(20, 20, 19, 0.04);
    }
    .subtab-btn.is-active::after {
      display: none;
    }

    .subtab-bar.is-segmented {
      flex-wrap: nowrap;
      overflow-x: visible;
      gap: 2px;
      padding: 3px;
      border-radius: 999px;
      background: var(--rx-bg);
      border: 1px solid var(--rx-border);
    }
    .subtab-bar.is-segmented .subtab-btn {
      flex: 1 1 auto;
      min-width: 0;
      padding: 5px 12px;
      border-radius: 999px;
      font-size: 11.5px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .subtab-bar.is-segmented .subtab-btn.is-active {
      background: var(--rx-surface-2);
      border-color: transparent;
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 65%, transparent), 0 1px 4px rgba(0, 0, 0, 0.28);
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .subtab-bar.is-segmented .subtab-btn.is-active,
    .studio-root[data-studio-theme="claude-light"] .subtab-bar.is-segmented .subtab-btn.is-active,
    .studio-root[data-studio-theme="antigravity-light"] .subtab-bar.is-segmented .subtab-btn.is-active {
      background: #ffffff;
      border-color: rgba(20, 20, 19, 0.08);
      box-shadow: 0 1px 3px rgba(20, 20, 19, 0.12);
    }
    .subtab-bar.is-segmented .subtab-btn.is-active::after { display: none; }
    .modal-shell.is-appearance-live .subtab-bar.is-segmented .subtab-btn {
      font-size: 11px;
      padding: 5px 7px;
    }
    @container studio-main (max-width: 360px) {
      .subtab-bar.is-segmented {
        flex-wrap: wrap;
        border-radius: 14px;
      }
      .subtab-bar.is-segmented .subtab-btn {
        flex: 1 1 calc(50% - 4px);
      }
    }

    /* === Primitives (Antigravity 44.9 Onyx Grouped Cards & Pill Controls) === */
    .section-group { display: flex; flex-direction: column; gap: 9px; flex-shrink: 0; }
    .section-label {
      font-size: 11.5px;
      font-weight: 550;
      letter-spacing: 0.005em;
      text-transform: none;
      color: var(--rx-muted);
      padding-left: 2px;
    }
    .card {
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 38%, transparent);
      overflow: hidden;
      flex-shrink: 0;
    }
    .card-pad { padding: 14px 16px; }

    .row-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 12px 16px;
    }
    .row-item + .row-item { border-top: 1px solid var(--rx-border); }
    .row-info { display: flex; flex-direction: column; gap: 2.5px; min-width: 0; }
    .row-title { font-size: 13px; font-weight: 520; color: var(--rx-fg-strong); letter-spacing: -0.006em; }
    .row-desc { font-size: 11.5px; color: var(--rx-muted); line-height: 1.42; }

    /* Tactile Antigravity Pill Switch */
    .switch {
      position: relative;
      width: 36px;
      height: 20px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--rx-fg) 16%, var(--rx-surface-2));
      border: 1px solid var(--rx-border-strong);
      cursor: pointer;
      flex-shrink: 0;
      padding: 0;
      transition: background 0.16s ease, border-color 0.16s ease;
    }
    .switch-thumb {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--rx-fg-strong);
      opacity: 0.85;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
      transition: transform 0.17s cubic-bezier(0.22, 1, 0.36, 1), background 0.16s ease, opacity 0.16s ease;
    }
    .switch.is-on {
      background: var(--rx-accent);
      border-color: var(--rx-accent);
    }
    .switch.is-on .switch-thumb {
      transform: translateX(16px);
      background: var(--rx-accent-fg);
      opacity: 1;
    }
    .switch:disabled, .switch.is-disabled {
      opacity: 0.62;
      cursor: not-allowed;
    }
    .row-item.is-disabled,
    .row-item[data-disabled="1"],
    .card.is-disabled,
    .rx-disabled-group.is-disabled {
      opacity: 0.64;
    }
    .rx-disabled-group.is-disabled {
      pointer-events: none;
    }
    .is-disabled .is-disabled,
    .is-disabled :is(.switch:disabled, .switch.is-disabled, .btn:disabled) {
      opacity: 1;
    }
    .rx-instant-save-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10.5px;
      font-weight: 550;
      line-height: 1.25;
      padding: 2px 8px;
      border-radius: 999px;
      color: var(--rx-muted);
      background: var(--rx-surface-2);
      border: 1px solid var(--rx-border-strong);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .row-item.is-disabled .row-title,
    .row-item[data-disabled="1"] .row-title {
      color: var(--rx-fg);
    }

    /* Tactile Antigravity Pill Buttons */
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-surface-2);
      color: var(--rx-fg-strong);
      font-family: inherit;
      font-size: 12px;
      font-weight: 550;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.13s ease, border-color 0.13s ease, color 0.13s ease, opacity 0.13s ease, transform 0.1s ease;
    }
    .btn:hover:not(:disabled) {
      background: color-mix(in srgb, var(--rx-fg) 8%, var(--rx-surface-2));
      border-color: color-mix(in srgb, var(--rx-fg) 24%, transparent);
    }
    .btn:active:not(:disabled) { transform: scale(0.985); }
    .btn:disabled { opacity: 0.62; cursor: not-allowed; }
    .btn-primary {
      background: var(--rx-accent);
      border-color: var(--rx-accent);
      color: var(--rx-accent-fg);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
    }
    .btn-primary:hover:not(:disabled) {
      background: color-mix(in srgb, var(--rx-accent) 88%, #ffffff);
      border-color: color-mix(in srgb, var(--rx-accent) 88%, #ffffff);
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .btn-primary:hover:not(:disabled),
    .studio-root[data-studio-theme="claude-light"] .btn-primary:hover:not(:disabled),
    .studio-root[data-studio-theme="antigravity-light"] .btn-primary:hover:not(:disabled) {
      background: color-mix(in srgb, var(--rx-accent) 88%, #000000);
      border-color: color-mix(in srgb, var(--rx-accent) 88%, #000000);
    }
    .btn-sm { padding: 5px 11px; font-size: 11.5px; border-radius: 999px; }
    .btn-ghost { background: transparent; border-color: transparent; color: var(--rx-muted); }
    .btn-ghost:hover:not(:disabled) { background: var(--rx-hover); color: var(--rx-fg-strong); border-color: transparent; }
    .btn-danger {
      background: var(--rx-danger-soft);
      border-color: color-mix(in srgb, var(--rx-danger) 36%, transparent);
      color: var(--rx-danger);
    }
    .btn-danger:hover:not(:disabled) {
      background: color-mix(in srgb, var(--rx-danger) 20%, transparent);
      border-color: color-mix(in srgb, var(--rx-danger) 58%, transparent);
      color: var(--rx-danger);
    }

    .text-input, .select-input {
      width: 100%;
      border-radius: 10px;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-bg);
      color: var(--rx-fg-strong);
      padding: 7.5px 12px;
      font-size: 12px;
      font-family: inherit;
      outline: none;
      min-width: 0;
      transition: border-color 0.13s ease, box-shadow 0.13s ease, background-color 0.13s ease;
    }
    .select-input {
      -webkit-appearance: none;
      appearance: none;
      border-radius: 999px;
      padding: 6.5px 30px 6.5px 13px;
      background-color: var(--rx-surface-2);
      cursor: pointer;
      color-scheme: dark;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%239aa0b0' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 10px center;
      background-size: 12px 12px;
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .select-input,
    .studio-root[data-studio-theme="claude-light"] .select-input,
    .studio-root[data-studio-theme="antigravity-light"] .select-input {
      color-scheme: light;
    }
    .studio-root[data-studio-theme="claude-dark"] .select-input {
      color-scheme: dark;
    }
    .select-input option {
      background: var(--rx-surface);
      color: var(--rx-fg-strong);
    }
    .studio-root[data-studio-theme="frosted"] .select-input option {
      background: var(--rx-theme-surface);
      color: var(--rx-theme-fg-strong);
    }
    .text-input:focus, .select-input:focus {
      border-color: var(--rx-accent);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--rx-accent) 20%, transparent);
    }

    .kbd {
      display: inline-flex;
      align-items: center;
      padding: 2px 6px;
      border-radius: var(--rx-r-xs);
      background: var(--rx-surface-2);
      border: 1px solid var(--rx-border);
      color: var(--rx-fg);
      font-family: var(--rx-font-mono);
      font-size: 10.5px;
      white-space: nowrap;
    }

    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      min-width: 0;
      padding: 3.5px 10px;
      border-radius: 999px;
      background: var(--rx-surface-2);
      border: 1px solid var(--rx-border);
      font-size: 11.5px;
      color: var(--rx-fg-strong);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .status-pill-text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }

    .hint-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 12px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      font-size: 11.5px;
      color: var(--rx-muted);
      flex-shrink: 0;
    }
    .empty-msg {
      padding: 18px 14px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px dashed var(--rx-border-strong);
      text-align: center;
      font-size: 12px;
      color: var(--rx-muted);
      flex-shrink: 0;
    }

    .scale-stepper {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .scale-stepper .range-input { flex: 1; min-width: 80px; }
    .scale-step-btn {
      width: 26px;
      height: 26px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-surface-2);
      color: var(--rx-fg-strong);
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
    }
    .scale-step-btn:hover { border-color: var(--rx-accent-border); background: var(--rx-hover); }
    .scale-pct-btn {
      min-width: 48px;
      height: 26px;
      padding: 0 8px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border);
      background: var(--rx-bg);
      color: var(--rx-fg-strong);
      font-family: var(--rx-font-mono);
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
    }
    .scale-pct-btn:hover { border-color: var(--rx-accent-border); }

    /* === Collapsible Disclosure === */
    .rx-details {
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      overflow: hidden;
      flex-shrink: 0;
    }
    .rx-details > summary {
      list-style: none;
      cursor: pointer;
      padding: 9px 13px;
      font-size: 12px;
      font-weight: 550;
      color: var(--rx-fg-strong);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      user-select: none;
      transition: background 0.12s ease;
    }
    .rx-details > summary > :first-child { min-width: 0; }
    .rx-details > summary:hover { background: var(--rx-hover); }
    .rx-details > summary:focus-visible { outline: 1.5px solid var(--rx-accent); outline-offset: -2px; }
    .rx-details > summary::-webkit-details-marker { display: none; }
    .rx-details > summary::after {
      content: "›";
      display: inline-block;
      line-height: 1;
      font-size: 16px;
      color: var(--rx-muted);
      flex-shrink: 0;
      transform-origin: center;
      transition: transform 0.14s ease;
    }
    .rx-details[open] > summary::after { transform: rotate(90deg); }
    .rx-details-body {
      padding: 11px 13px 13px;
      border-top: 1px solid var(--rx-border);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    /* === Monitor Tab (Unified Instrument Strip) === */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      overflow: hidden;
      flex-shrink: 0;
    }
    .kpi-card {
      padding: 13px 14px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .kpi-card + .kpi-card {
      border-left: 1px solid var(--rx-border);
    }
    .kpi-label {
      font-size: 10.5px;
      font-weight: 550;
      color: var(--rx-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .kpi-val {
      display: flex;
      align-items: baseline;
      gap: 4px;
      font-size: 21px;
      font-weight: 650;
      letter-spacing: -0.025em;
      color: var(--rx-fg-strong);
      line-height: 1.15;
      white-space: nowrap;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    @container studio-main (max-width: 580px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-card:nth-child(3) { border-left: none; border-top: 1px solid var(--rx-border); }
      .kpi-card:nth-child(4) { border-top: 1px solid var(--rx-border); }
    }
    .kpi-unit { font-size: 11px; font-weight: 550; color: var(--rx-muted); }
    .kpi-unit.is-accent { color: var(--rx-accent); }
    .kpi-sub { font-size: 10.5px; color: var(--rx-muted); }

    .spark-panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: nowrap;
      margin-bottom: 10px;
    }
    .spark-meta { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; overflow: hidden; }
    .spark-model-inline {
      font-size: 11.5px;
      color: var(--rx-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .modal-spark-box {
      height: 114px;
      border-radius: 7px;
      background: var(--rx-bg);
      border: 1px solid var(--rx-border);
      padding: 6px;
      display: flex;
      align-items: center;
    }
    .spark-card-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 10px;
      padding-top: 9px;
      border-top: 1px solid var(--rx-border);
      font-size: 11.5px;
      color: var(--rx-muted);
    }
    .spark-chat-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }
    .quota-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 10px 14px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      flex-shrink: 0;
    }

    /* === Appearance Drawer & Minimal Layer Summary === */
    .drawer-sticky-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding: 12px 26px;
      border-top: 1px solid var(--rx-border);
      background: color-mix(in srgb, var(--rx-sidebar-bg) 94%, transparent);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      flex-shrink: 0;
    }
    .drawer-sticky-footer > [data-action="reset-appearance"],
    .drawer-sticky-footer .studio-dirty-pill {
      min-width: 0;
      flex-shrink: 1;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .modal-shell.is-appearance-live .drawer-sticky-footer {
      padding: 10px 24px 10px 16px;
      background: var(--rx-glass-strong);
    }
    .layer-summary-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--rx-muted);
      flex-shrink: 0;
    }
    .layer-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      max-width: 240px;
      padding: 3.5px 8px;
      border-radius: var(--rx-r-xs);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg);
      font-family: inherit;
      font-size: 11px;
      font-weight: 520;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
      transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
    }
    .layer-pill-key {
      color: var(--rx-muted);
      font-weight: 500;
      font-size: 10.5px;
      flex-shrink: 0;
    }
    .layer-pill:hover {
      background: var(--rx-surface-2);
      border-color: var(--rx-border-strong);
      color: var(--rx-fg-strong);
    }
    .layer-pill.is-active {
      background: var(--rx-accent-soft);
      color: var(--rx-fg-strong);
      border-color: var(--rx-accent-border);
      font-weight: 580;
    }
    .layer-pill.is-active .layer-pill-key {
      color: var(--rx-fg);
    }
    .layer-sep { display: none; }
    .layer-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    /* === 1-Click Suite Quick Banner === */
    .claude-spotlight {
      padding: 8px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
    }
    .suite-quick-grid.claude-spotlight {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 6px;
    }
    .modal-shell.is-appearance-live .suite-quick-grid.claude-spotlight {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .claude-spot-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 180px;
      flex: 1;
    }
    .claude-spot-title {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--rx-fg-strong);
    }
    .claude-spot-dot {
      width: 8px;
      height: 8px;
      border-radius: 2px;
      background: var(--rx-accent);
      flex-shrink: 0;
    }
    .claude-spot-desc {
      font-size: 11px;
      color: var(--rx-muted);
      line-height: 1.35;
    }
    .claude-spot-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .claude-preset-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      gap: 6px;
      padding: 6px 10px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-bg);
      color: var(--rx-fg-strong);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 550;
      cursor: pointer;
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .claude-preset-btn:hover { border-color: var(--rx-accent); background: var(--rx-accent-soft); }
    .claude-preset-btn.is-active { border-color: var(--rx-accent); background: var(--rx-accent-soft); }
    .claude-chip-swatch {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      border: 1px solid rgba(128, 128, 128, 0.35);
      display: inline-block;
      flex-shrink: 0;
    }

    /* === Theme Grid with Rich Mini-IDE Interface Swatches === */
    .theme-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 9px;
    }
    .theme-card {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg-strong);
      font-family: inherit;
      font-size: 12px;
      font-weight: 550;
      cursor: pointer;
      text-align: left;
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 30%, transparent);
      transition: border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease, transform 0.12s ease;
    }
    .theme-card:hover {
      border-color: var(--rx-border-strong);
      background: var(--rx-surface-2);
    }
    .theme-card.is-selected {
      border-color: var(--rx-accent);
      background: color-mix(in srgb, var(--rx-accent) 10%, var(--rx-surface));
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rx-accent) 28%, transparent);
    }
    .theme-swatch-mini { display:flex; overflow:hidden; flex-shrink:0; position:relative }
    .theme-card-meta {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .theme-card-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 12.5px;
      font-weight: 560;
      color: var(--rx-fg-strong);
      letter-spacing: -0.008em;
    }
    .theme-card-tag {
      font-size: 10.5px;
      color: var(--rx-muted);
      font-weight: 450;
    }
    .theme-check {
      color: var(--rx-accent);
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }
    .modal-shell.is-appearance-live .theme-card { padding: 8px 10px; gap: 9px; }
    .modal-shell.is-appearance-live .theme-swatch-mini { width: 50px; height: 35px; }

    /* === Typography Studio Preview & Pairs === */
    .typo-preview-card {
      padding: 14px 15px;
      border-radius: var(--rx-r-md);
      background: var(--rx-bg);
      border: 1px solid var(--rx-border-strong);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .typo-preview-head {
      font-weight: 600;
      color: var(--rx-fg-strong);
      letter-spacing: -0.015em;
    }
    .typo-preview-body {
      color: var(--rx-fg);
      margin: 0;
    }
    .typo-preview-code {
      padding: 8px 10px;
      border-radius: var(--rx-r-sm);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      color: var(--rx-fg-strong);
      font-size: 11.5px;
      line-height: 1.45;
      overflow-x: auto;
      white-space: pre;
    }
    .font-pair-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
    }
    .font-pair-btn {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 8px 10px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg-strong);
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .font-pair-btn:hover { border-color: var(--rx-border-strong); background: var(--rx-surface-2); }
    .font-pair-btn.is-selected { border-color: var(--rx-accent); background: var(--rx-accent-soft); }
    .font-pair-title { font-size: 12px; font-weight: 600; color: var(--rx-fg-strong); }
    .font-pair-sub { font-size: 10.5px; color: var(--rx-muted); }

    .accent-row {
      display: flex;
      align-items: center;
      gap: 7px;
      flex-wrap: wrap;
    }
    .accent-dot-btn {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      border: 2px solid transparent;
      cursor: pointer;
      padding: 0;
      transition: transform 0.12s ease, border-color 0.12s ease;
    }
    .accent-dot-btn:hover { transform: scale(1.06); }
    .accent-dot-btn.is-selected {
      border-color: var(--rx-fg-strong);
      box-shadow: 0 0 0 2px var(--rx-bg) inset;
    }

    .control-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .export-checks > :last-child:nth-child(odd) {
      grid-column: 1 / -1;
    }
    .control-grid-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 7px;
    }
    .slider-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 9px 11px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
    }
    .slider-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: var(--rx-muted);
    }
    .slider-head b { color: var(--rx-fg-strong); font-weight: 600; font-family: var(--rx-font-mono); font-size: 11px; }
    .range-input {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 4px;
      border-radius: 999px;
      background: var(--rx-border-strong);
      accent-color: var(--rx-accent);
      cursor: pointer;
      touch-action: none;
      margin: 6px 0 3px;
      outline: none;
    }
    .range-input::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--rx-fg-strong);
      border: 2px solid var(--rx-accent);
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
      cursor: pointer;
      transition: transform 0.12s ease, box-shadow 0.12s ease;
    }
    .range-input::-webkit-slider-thumb:hover {
      transform: scale(1.14);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--rx-accent) 24%, transparent);
    }
    .range-input:focus-visible { outline: 1.5px solid var(--rx-accent); outline-offset: 4px; border-radius: 999px; }

    .color-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
      padding: 7px 11px;
      border-radius: 12px;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      font-size: 11.5px;
      color: var(--rx-muted);
    }
    .color-box > span:first-child {
      min-width: 0;
      flex: 1 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .color-box .rx-color-row {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2.5px 6px 2.5px 3.5px;
      border-radius: 999px;
      background: var(--rx-surface-2);
      border: 1px solid var(--rx-border-strong);
      flex-shrink: 0;
    }
    @container studio-main (max-width: 480px) {
      .color-box { flex-wrap: wrap; }
    }
    .color-input {
      width: 18px;
      height: 18px;
      flex-shrink: 0;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 50%;
      background: transparent;
      padding: 0;
      overflow: hidden;
      cursor: pointer;
    }
    .color-input::-webkit-color-swatch-wrapper { padding: 0; }
    .color-input::-webkit-color-swatch { border: none; border-radius: 50%; }
    .studio-root :where(button, [role="button"], .switch, .subtab-btn, .nav-item):focus-visible {
      outline: 1.5px solid var(--rx-accent);
      outline-offset: 1px;
    }
    .app-hex-input {
      width: 62px;
      flex-shrink: 0;
      padding: 1px 3px;
      border-radius: 999px;
      border: none;
      background: transparent;
      color: var(--rx-fg-strong);
      font-size: 11px;
      font-family: var(--rx-font-mono);
      text-transform: lowercase;
      outline: none;
      font-variant-numeric: tabular-nums;
      transition: color 0.12s ease;
    }
    .app-hex-input:focus {
      color: var(--rx-accent);
    }

    .grad-chips {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 7px;
    }
    .grad-chip {
      height: 36px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border-strong);
      color: #ffffff;
      font-family: inherit;
      font-size: 11px;
      font-weight: 600;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85), 0 0 8px rgba(0, 0, 0, 0.55);
      cursor: pointer;
      transition: border-color 0.12s ease;
    }
    .grad-chip.is-light-grad {
      color: #18181b;
      text-shadow: 0 1px 2px rgba(255, 255, 255, 0.72);
    }
    .grad-chip.is-selected {
      border-color: var(--rx-fg-strong);
      box-shadow: 0 0 0 2px var(--rx-accent);
    }

    .media-file-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 11px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
    }

    /* === Greeting Studio === */
    .greeting-preview-card {
      padding: 16px 15px;
      border-radius: var(--rx-r-md);
      background: var(--rx-bg);
      border: 1px solid var(--rx-border-strong);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .greeting-preview-title {
      font-size: 17px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--rx-fg-strong);
      line-height: 1.25;
      word-break: break-word;
    }
    .greeting-preview-sub {
      font-size: 12px;
      color: var(--rx-muted);
      margin-top: -6px;
    }
    .greeting-preview-composer {
      padding: 8px 10px;
      border-radius: 7px;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      font-size: 11.5px;
      color: var(--rx-muted);
    }
    .token-chips {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .token-chip {
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg);
      border-radius: 5px;
      padding: 3px 7px;
      font-size: 11px;
      font-family: var(--rx-font-mono);
      cursor: pointer;
      transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
    }
    .token-chip:hover { border-color: var(--rx-accent-border); color: var(--rx-fg-strong); }

    .profile-strip { display: flex; flex-wrap: wrap; gap: 6px; }
    .profile-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 9px;
      border-radius: 6px;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      font-size: 11.5px;
      color: var(--rx-fg-strong);
      cursor: pointer;
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .profile-chip:hover { border-color: var(--rx-accent-border); }

    /* === Widget Preview Stage (Architectural Grid, Zero 2021 Rainbow Slop) === */
    .preview-stage {
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 26px 16px;
      border-radius: var(--rx-r-md);
      background:
        radial-gradient(360px circle at 50% 0%, color-mix(in srgb, var(--rx-accent) 12%, transparent), transparent 72%),
        var(--rx-bg);
      border: 1px solid var(--rx-border-strong);
      flex-shrink: 0;
    }
    .preview-stage > * { position: relative; z-index: 1; }
    .preview-stage::before {
      content: "";
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image: radial-gradient(var(--rx-border-strong) 1px, transparent 1px);
      background-size: 16px 16px;
      opacity: 0.65;
    }

    .segmented-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .choice-card {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 10px 12px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg);
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .choice-card:hover { border-color: var(--rx-border-strong); }
    .choice-card.is-selected {
      border-color: var(--rx-accent);
      background: var(--rx-accent-soft);
    }
    .choice-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--rx-fg-strong);
    }
    .choice-desc { font-size: 11.5px; color: var(--rx-muted); line-height: 1.35; }

    .dock-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 6px;
    }
    .modal-shell.is-appearance-live .dock-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .modal-shell.is-appearance-live .choice-card {
      padding: 9px 10px;
    }
    .dock-btn {
      padding: 7px 6px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
    }
    .dock-btn:hover { border-color: var(--rx-border-strong); color: var(--rx-fg-strong); }
    .dock-btn.is-selected {
      background: var(--rx-accent-soft);
      border-color: var(--rx-accent);
      color: var(--rx-fg-strong);
      font-weight: 600;
    }

    /* === Persona Tab === */
    .persona-stack { display:flex; flex-direction:column; gap:14px; min-width:0 }
    .rx-editor-meter { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; color:var(--rx-muted); font-size:11px }
    .rx-editor-meter[data-over="true"] { color:var(--rx-danger); font-weight:650 }
    .rx-persona-progress { height:4px; background:var(--rx-border); border-radius:4px; overflow:hidden }
    .rx-persona-progress i { display:block; height:100%; min-width:0; background:var(--rx-accent); border-radius:inherit }
    .rx-persona-progress i[data-warn="true"] { background:var(--rx-warning) }
    .persona-stack .editor-box { font:400 13px/1.6 var(--rx-font-ui); padding:12px 14px; min-height:132px }
    .persona-stack .preset-card { gap:6px; min-width:0; padding:11px 12px }
    .persona-stack .rx-persona-excerpt { overflow-wrap:anywhere; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; line-height:1.5 }
    .persona-stack .action-btns { flex-wrap:wrap }
    .rx-persona-path { font-size:11px; color:var(--rx-muted) }
    .rx-persona-path summary { cursor:pointer; padding-block:5px }
    .rx-persona-path code { overflow-wrap:anywhere; user-select:text }
    .studio-root .persona-scope-bar {
      border-radius:var(--rx-r-md); padding:11px 13px; gap:7px; background:var(--rx-surface);
      border:1px solid var(--rx-border); min-width:0
    }
    .studio-root .live-edit-popover { max-height:calc(100vh - 28px); overflow:auto; border-radius:var(--rx-r-lg); background:var(--rx-shell-bg) }
    .studio-root .le-head { padding:13px 15px; background:var(--rx-surface) }
    .studio-root .le-body { padding:13px 15px }
    .studio-root .le-textarea { min-height:90px; font-size:13px; line-height:1.5 }
    .studio-root .le-actions, .studio-root .le-actions > div { flex-wrap:wrap }
    .studio-root .le-item { border-radius:var(--rx-r-sm); border:1px solid var(--rx-border); background:var(--rx-surface); padding:9px 10px }
    @media (max-width:530px) { .studio-root .persona-stack .row-item { flex-wrap:wrap; gap:9px } }

    .persona-scope-bar {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11.5px;
      color: var(--rx-muted);
    }
    .persona-scope-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
    }
    .editor-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 11px;
    }
    .editor-box {
      width: 100%;
      min-height: 154px;
      resize: vertical;
      scrollbar-gutter: stable;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-bg);
      color: var(--rx-fg-strong);
      padding: 11px 16px 14px 13px;
      font-family: var(--rx-font-mono);
      font-size: 12px;
      line-height: 1.55;
      outline: none;
    }
    .editor-box:focus { border-color: var(--rx-accent); }
    .editor-box:focus-visible { border-color: var(--rx-accent); box-shadow: 0 0 0 2px var(--rx-accent-soft); }

    .action-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .action-btns { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
    .toast-text { font-size: 11.5px; color: var(--rx-success); min-height: 16px; }
    .toast-text.is-err { color: var(--rx-danger); }

    .preset-strip { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 7px; }
    .preset-card {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 9px 11px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      cursor: pointer;
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .preset-card:hover { border-color: var(--rx-border-strong); }
    .preset-card.is-selected { border-color: var(--rx-accent); background: var(--rx-accent-soft); }
    .preset-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .preset-name { font-size: 12px; font-weight: 600; color: var(--rx-fg-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .preset-del-btn {
      border: none;
      background: transparent;
      color: var(--rx-muted);
      cursor: pointer;
      padding: 2px;
      border-radius: 4px;
      display: inline-flex;
      align-items: center;
    }
    .preset-del-btn:hover { color: var(--rx-danger); background: var(--rx-danger-soft); }
    .preset-add-row { display: flex; gap: 7px; align-items: center; }
    .preset-add-row .text-input { flex: 1; width: auto; }

    /* === 1-Click Named Rudex Settings Presets === */
    .rx-sp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
    .rx-sp-card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 11px 12px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      transition: border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
      cursor: pointer;
      text-align: left;
    }
    .rx-sp-card:hover { border-color: var(--rx-border-strong); background: var(--rx-surface-2); }
    .rx-sp-card.is-active {
      border-color: var(--rx-accent);
      background: color-mix(in srgb, var(--rx-accent) 9%, var(--rx-surface));
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--rx-accent) 26%, transparent);
    }
    .rx-sp-card-top { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .rx-sp-swatch {
      position: relative;
      width: 28px;
      height: 28px;
      border-radius: 7px;
      border: 1px solid var(--rx-border-strong);
      flex-shrink: 0;
      overflow: hidden;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 3px;
    }
    .rx-sp-swatch-dot { width: 9px; height: 9px; border-radius: 999px; border: 1.5px solid color-mix(in srgb, var(--rx-fg-strong) 26%, transparent); }
    .rx-sp-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
    .rx-sp-name-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .rx-sp-name { font-size: 12.5px; font-weight: 600; color: var(--rx-fg-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rx-sp-meta { font-size: 10.5px; color: var(--rx-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rx-sp-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-top: 6px; border-top: 1px solid var(--rx-border); }
    .rx-sp-acts { display: inline-flex; align-items: center; gap: 3px; }
    .rx-sp-quick-strip { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .rx-sp-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
      max-width: 170px;
    }
    .rx-sp-pill:hover { border-color: var(--rx-border-strong); color: var(--rx-fg-strong); background: var(--rx-surface-2); }
    .rx-sp-pill.is-active { border-color: var(--rx-accent); background: var(--rx-accent-soft); color: var(--rx-fg-strong); }
    .rx-sp-pill-dot { width: 7px; height: 7px; border-radius: 999px; flex-shrink: 0; }
    .rx-sp-pill-txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sidebar-presets-bar { display: flex; flex-direction: column; gap: 4px; margin-bottom: 6px; }
    .sidebar-presets-pills { display: flex; flex-wrap: wrap; gap: 4px; }
    .sidebar-preset-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 7px;
      border-radius: 6px;
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-muted);
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 550;
      cursor: pointer;
      max-width: 100%;
      transition: border-color 0.12s ease, color 0.12s ease, background 0.12s ease;
    }
    .sidebar-preset-chip:hover { border-color: var(--rx-border-strong); color: var(--rx-fg-strong); background: var(--rx-hover); }
    .sidebar-preset-chip.is-active { border-color: var(--rx-accent); background: var(--rx-accent-soft); color: var(--rx-fg-strong); }
    .modal-shell[data-studio-layout="rail"] .sidebar-presets-bar,
    .modal-shell[data-studio-layout="topbar"] .sidebar-presets-bar { display: none; }

    /* === Export & Quota === */
    .export-checks {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 7px;
    }
    .export-check-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: var(--rx-r-sm);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      font-size: 12px;
      color: var(--rx-fg-strong);
      cursor: pointer;
    }
    .export-check-item input { accent-color: var(--rx-accent); margin: 0; }
    .export-result-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 13px;
      border-radius: var(--rx-r-md);
      background: var(--rx-success-soft);
      border: 1px solid color-mix(in srgb, var(--rx-success) 30%, transparent);
    }

    .quota-fam-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 9px;
    }
    .quota-fam-card {
      padding: 12px 13px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .quota-fam-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .quota-bar-row { display: flex; flex-direction: column; gap: 4px; font-size: 11px; }
    .quota-bar-labels { display: flex; justify-content: space-between; color: var(--rx-muted); gap: 8px; }
    .quota-bar-labels b { color: var(--rx-fg-strong); }
    .quota-bar-track { height: 4px; border-radius: 999px; background: var(--rx-surface-2); overflow: hidden; }
    .quota-bar-fill { height: 100%; border-radius: 999px; background: var(--rx-accent); }

    .quota-table-wrap {
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      overflow-x: auto;
      flex-shrink: 0;
    }
    .quota-table-row {
      display: grid;
      grid-template-columns: minmax(120px, 1.5fr) minmax(90px, 1fr) 82px 62px 46px;
      gap: 8px;
      align-items: center;
      min-width: 470px;
      padding: 8px 13px;
      font-size: 11.5px;
    }
    .quota-table-row.is-head {
      background: var(--rx-sidebar-bg);
      color: var(--rx-muted);
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .quota-table-row + .quota-table-row { border-top: 1px solid var(--rx-border); }
    .quota-table-row.is-active { background: var(--rx-accent-soft); }
    .quota-chat-name { font-weight: 550; color: var(--rx-fg-strong); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    /* === Supplements Popover & Feed (Backwards-compat classes) === */
    .le-popover-mount {
      position: fixed;
      z-index: 2147483145;
      pointer-events: none;
    }
    .le-popover-mount > * {
      -webkit-app-region: no-drag;
      app-region: no-drag;
    }
    .live-edit-popover {
      pointer-events: auto;
      width: min(378px, calc(100vw - 24px));
      border-radius: 12px;
      background: var(--rx-glass-strong);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid var(--rx-border-strong);
      box-shadow: var(--rx-shadow);
      overflow: hidden;
      animation: rxModalIn 0.14s ease-out;
    }
    .le-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 13px;
      border-bottom: 1px solid var(--rx-border);
    }
    .le-title-col { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .le-title { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: var(--rx-fg-strong); }
    .le-sub { font-size: 11px; color: var(--rx-muted); }
    .le-body { padding: 11px 13px; display: flex; flex-direction: column; gap: 9px; }
    .le-textarea {
      width: 100%;
      min-height: 68px;
      max-height: 150px;
      resize: vertical;
      scrollbar-gutter: stable;
      border-radius: 7px;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-bg);
      color: var(--rx-fg-strong);
      padding: 9px 15px 12px 10px;
      font-family: inherit;
      font-size: 12px;
      line-height: 1.45;
      outline: none;
    }
    .le-textarea:focus { border-color: var(--rx-accent); }
    .le-textarea:focus-visible { border-color: var(--rx-accent); box-shadow: 0 0 0 2px var(--rx-accent-soft); }
    .le-thumbs { display: flex; flex-wrap: wrap; gap: 6px; }
    .le-thumb-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 7px 3px 4px;
      border-radius: 6px;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      font-size: 11px;
      color: var(--rx-fg-strong);
      max-width: 156px;
    }
    .le-thumb-img { width: 22px; height: 22px; border-radius: 4px; object-fit: cover; }
    .le-thumb-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .le-actions { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
    .le-feed { display: flex; flex-direction: column; gap: 6px; max-height: 190px; overflow-y: auto; }
    .le-item {
      padding: 8px 10px;
      border-radius: 8px;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11.5px;
    }
    .le-item-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 10.5px; color: var(--rx-muted); }
    .le-status-pill { padding: 1px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; }
    .le-status-pill.is-pending { background: var(--rx-warning-soft); color: var(--rx-warning); }
    .le-status-pill.is-delivered { background: var(--rx-success-soft); color: var(--rx-success); }
    .le-status-pill.is-expired { background: var(--rx-surface-2); color: var(--rx-muted); }

    .repo-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--rx-accent);
      text-decoration: none;
      font-size: 12px;
      font-weight: 500;
    }
    .repo-link:hover { text-decoration: underline; }

    /* === Dynamic Skill Update Notification === */
    @keyframes rxUpdateBar {
      0% { transform: translateX(-100%); }
      100% { transform: translateX(260%); }
    }
    .update-toast-mount {
      position: fixed;
      right: 18px;
      top: 76px;
      z-index: 2147483180;
      pointer-events: none;
    }
    .update-toast-mount.is-preview { z-index: 2147483500; }
    .update-toast-mount.is-bottom { top: auto; bottom: 18px; right: 18px; }
    .update-toast-mount.is-bottom-high { top: auto; bottom: 72px; right: 18px; }
    .update-toast-mount.is-left-bottom { left: 18px; right: auto; top: auto; bottom: 18px; }
    .update-toast {
      box-sizing: border-box;
      max-height: calc(100vh - 100px);
      overflow-y: auto;
      pointer-events: auto;
      -webkit-app-region: no-drag;
      app-region: no-drag;
      width: min(376px, calc(100vw - 28px));
      padding: 15px 16px;
      border-radius: 18px;
      background:
        radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, var(--rx-accent) 12%, transparent), transparent 64%),
        color-mix(in srgb, var(--rx-surface) 97%, var(--rx-bg));
      backdrop-filter: blur(32px) saturate(170%);
      -webkit-backdrop-filter: blur(32px) saturate(170%);
      border: 1px solid color-mix(in srgb, var(--rx-fg-strong) 13%, var(--rx-border-strong));
      box-shadow:
        0 24px 58px -16px rgba(0, 0, 0, 0.78),
        0 6px 20px -8px rgba(0, 0, 0, 0.42),
        inset 0 1px 0 color-mix(in srgb, #ffffff 10%, transparent);
      display: flex;
      flex-direction: column;
      gap: 11px;
      animation: rxWnSlideIn 0.26s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .update-toast,
    .studio-root[data-studio-theme="claude-light"] .update-toast,
    .studio-root[data-studio-theme="antigravity-light"] .update-toast {
      background:
        radial-gradient(120% 90% at 0% 0%, color-mix(in srgb, var(--rx-accent) 10%, transparent), transparent 64%),
        color-mix(in srgb, var(--rx-surface) 98%, #ffffff);
      box-shadow:
        0 22px 54px -16px rgba(15, 23, 42, 0.2),
        0 6px 18px -8px rgba(15, 23, 42, 0.1),
        inset 0 1px 0 rgba(255, 255, 255, 0.85);
    }
    @keyframes rxWnSlideIn {
      from { opacity: 0; transform: translateY(12px) scale(0.976); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    .update-toast-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
    .update-toast-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .update-toast-icon {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: var(--rx-accent);
      background: color-mix(in srgb, var(--rx-accent) 14%, var(--rx-surface-2));
      border: 1px solid color-mix(in srgb, var(--rx-accent) 28%, var(--rx-border));
      box-shadow: inset 0 1px 0 color-mix(in srgb, #ffffff 12%, transparent);
    }
    .update-toast-title-wrap { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .update-toast-title { font-size: 13.5px; font-weight: 680; letter-spacing: -0.012em; color: var(--rx-fg-strong); line-height: 1.25; }
    .update-toast-ver { font-size: 11.5px; color: var(--rx-muted); font-weight: 500; overflow-wrap: anywhere; }
    .update-toast-msg { font-size: 12.2px; color: color-mix(in srgb, var(--rx-fg) 82%, var(--rx-muted)); line-height: 1.48; word-break: break-word; }
    .update-toast-lead { color: var(--rx-fg-strong); font-weight: 560; margin-bottom: 5px; }
    .update-toast-sub { color: color-mix(in srgb, var(--rx-fg) 76%, var(--rx-muted)); font-size: 12px; }
    .update-toast[data-continuing="true"] { animation: none; }
    .update-toast[data-stage="error"] .update-toast-icon { color: var(--rx-danger, #df6269); }
    .update-toast-stage { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; font-size: 12.5px; line-height: 1.5; overflow-wrap: anywhere; }
    .update-toast-stage .num { flex: none; font-size: 11px; color: var(--rx-muted); }
    .update-toast-progress { display: flex; gap: 4px; height: 5px; }
    .update-toast-bar { flex: 1; position: relative; overflow: hidden; border-radius: 6px; background: color-mix(in srgb, var(--rx-fg) 14%, transparent); }
    .update-toast-bar[data-phase="done"] { background: var(--rx-accent); }
    .update-toast-bar[data-phase="now"] { background: color-mix(in srgb, var(--rx-accent) 46%, transparent); }
    .update-toast-bar[data-phase="now"]::after { content: ""; display: block; width: 50%; height: 100%; background: var(--rx-accent); animation: rxUpdateBar 1.6s ease-in-out infinite; }
    .update-toast-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding-top: 11px; border-top: 1px solid var(--rx-border); }
    .update-toast-actions .btn { min-height: 30px; padding-inline: 13px; }
    .update-toast-actions .btn:not(.btn-primary) { background: transparent; border-color: transparent; }
    .update-toast-actions .btn:not(.btn-primary):hover { background: var(--rx-surface-2); }

    @media (prefers-reduced-motion: reduce) {
      .update-toast, .update-toast-bar[data-phase="now"]::after { animation: none; }
    }
    .update-toast.is-whats-new {
      width: min(456px, calc(100vw - 32px));
      padding: 0;
      gap: 0;
      border-radius: 20px;
      overflow: hidden;
      background:
        radial-gradient(95% 120% at 12% -10%, color-mix(in srgb, var(--rx-accent) 11%, transparent), transparent 66%),
        color-mix(in srgb, var(--rx-surface) 97%, var(--rx-bg));
      border: 1px solid color-mix(in srgb, var(--rx-fg-strong) 13%, var(--rx-border-strong));
      box-shadow:
        0 30px 76px -18px rgba(0, 0, 0, 0.84),
        0 10px 28px -10px rgba(0, 0, 0, 0.46),
        inset 0 1px 0 color-mix(in srgb, #ffffff 12%, transparent);
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .update-toast.is-whats-new,
    .studio-root[data-studio-theme="claude-light"] .update-toast.is-whats-new,
    .studio-root[data-studio-theme="antigravity-light"] .update-toast.is-whats-new {
      background:
        radial-gradient(95% 120% at 12% -10%, color-mix(in srgb, var(--rx-accent) 13%, transparent), transparent 66%),
        color-mix(in srgb, var(--rx-surface) 98.5%, #ffffff);
      border-color: color-mix(in srgb, var(--rx-fg-strong) 12%, var(--rx-border));
      box-shadow:
        0 26px 68px -16px rgba(15, 23, 42, 0.22),
        0 6px 20px -8px rgba(15, 23, 42, 0.1),
        inset 0 1px 0 rgba(255, 255, 255, 0.9);
    }
    .rx-wn-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 16px 14px 18px;
      border-bottom: 1px solid color-mix(in srgb, var(--rx-fg-strong) 8%, var(--rx-border));
    }
    .rx-wn-brand {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .rx-wn-badge {
      width: 38px;
      height: 38px;
      border-radius: 12px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: var(--rx-accent);
      background:
        linear-gradient(145deg, color-mix(in srgb, var(--rx-accent) 22%, var(--rx-surface-2)), color-mix(in srgb, var(--rx-accent) 9%, var(--rx-surface-2)));
      border: 1px solid color-mix(in srgb, var(--rx-accent) 34%, var(--rx-border));
      box-shadow:
        0 6px 16px -8px color-mix(in srgb, var(--rx-accent) 55%, transparent),
        inset 0 1px 0 color-mix(in srgb, #ffffff 16%, transparent);
    }
    .rx-wn-head-copy {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .rx-wn-head-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .rx-wn-heading {
      font-size: 15.5px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--rx-fg-strong);
      line-height: 1.2;
    }
    .rx-wn-sub {
      font-size: 12px;
      color: color-mix(in srgb, var(--rx-fg) 68%, var(--rx-muted));
      line-height: 1.3;
    }
    .rx-wn-ver-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      width: fit-content;
      font-family: var(--rx-font-mono);
      font-size: 11px;
      font-weight: 650;
      line-height: 1.1;
      color: var(--rx-accent);
      background: color-mix(in srgb, var(--rx-accent) 13%, transparent);
      border: 1px solid color-mix(in srgb, var(--rx-accent) 28%, transparent);
      border-radius: 999px;
      padding: 3px 9px 3px 7px;
    }
    .rx-wn-ver-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--rx-success, #34d399);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--rx-success, #34d399) 24%, transparent);
      flex-shrink: 0;
    }
    .rx-wn-close {
      width: 30px;
      height: 30px;
      border-radius: 9px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--rx-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }
    .rx-wn-close:hover {
      background: color-mix(in srgb, var(--rx-fg-strong) 9%, transparent);
      border-color: color-mix(in srgb, var(--rx-border) 80%, transparent);
      color: var(--rx-fg-strong);
    }
    .rx-wn-list {
      list-style: none;
      margin: 0;
      padding: 13px 14px 14px;
      display: flex;
      flex-direction: column;
      gap: 9px;
      max-height: min(490px, calc(100vh - 185px));
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: color-mix(in srgb, var(--rx-fg-strong) 20%, transparent) transparent;
    }
    .rx-wn-item {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 11.5px 13px;
      border-radius: 13px;
      background: color-mix(in srgb, var(--rx-surface-2) 66%, transparent);
      border: 1px solid color-mix(in srgb, var(--rx-fg-strong) 7%, var(--rx-border));
      transition: background 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .rx-wn-item,
    .studio-root[data-studio-theme="claude-light"] .rx-wn-item,
    .studio-root[data-studio-theme="antigravity-light"] .rx-wn-item {
      background: color-mix(in srgb, var(--rx-surface-2) 72%, #ffffff);
      border-color: color-mix(in srgb, var(--rx-fg-strong) 8%, var(--rx-border));
    }
    .rx-wn-item:hover {
      background: color-mix(in srgb, var(--rx-surface-2) 92%, var(--rx-fg-strong) 3%);
      border-color: color-mix(in srgb, var(--rx-fg-strong) 14%, var(--rx-border-strong));
      transform: translateY(-0.5px);
    }
    .rx-wn-icon {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      margin-top: 1px;
      color: var(--rx-accent);
      background: color-mix(in srgb, var(--rx-accent) 13%, var(--rx-surface));
      border: 1px solid color-mix(in srgb, var(--rx-accent) 26%, var(--rx-border));
    }
    .rx-wn-icon[data-tone="amber"] {
      color: #f59e0b;
      background: color-mix(in srgb, #f59e0b 14%, var(--rx-surface));
      border-color: color-mix(in srgb, #f59e0b 28%, var(--rx-border));
    }
    .rx-wn-icon[data-tone="blue"] {
      color: #3b82f6;
      background: color-mix(in srgb, #3b82f6 14%, var(--rx-surface));
      border-color: color-mix(in srgb, #3b82f6 28%, var(--rx-border));
    }
    .rx-wn-icon[data-tone="violet"] {
      color: #a855f7;
      background: color-mix(in srgb, #a855f7 14%, var(--rx-surface));
      border-color: color-mix(in srgb, #a855f7 28%, var(--rx-border));
    }
    .rx-wn-icon[data-tone="emerald"] {
      color: #10b981;
      background: color-mix(in srgb, #10b981 14%, var(--rx-surface));
      border-color: color-mix(in srgb, #10b981 28%, var(--rx-border));
    }
    .rx-wn-icon[data-tone="rose"] {
      color: #f43f5e;
      background: color-mix(in srgb, #f43f5e 14%, var(--rx-surface));
      border-color: color-mix(in srgb, #f43f5e 28%, var(--rx-border));
    }
    .rx-wn-copy {
      display: flex;
      flex-direction: column;
      gap: 3.5px;
      min-width: 0;
      flex: 1;
    }
    .rx-wn-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .rx-wn-title {
      font-size: 13px;
      color: var(--rx-fg-strong);
      font-weight: 660;
      letter-spacing: -0.01em;
      line-height: 1.3;
    }
    .rx-wn-tag {
      font-family: var(--rx-font-mono);
      font-size: 9.8px;
      font-weight: 650;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      padding: 2px 6px;
      border-radius: 6px;
      flex-shrink: 0;
      color: color-mix(in srgb, var(--rx-fg) 76%, var(--rx-muted));
      background: color-mix(in srgb, var(--rx-fg-strong) 7%, transparent);
      border: 1px solid color-mix(in srgb, var(--rx-fg-strong) 10%, transparent);
    }
    .rx-wn-desc {
      font-size: 12.1px;
      line-height: 1.5;
      color: color-mix(in srgb, var(--rx-fg) 84%, var(--rx-muted));
    }
    .rx-wn-footer {
      flex-wrap: wrap;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px 13px 16px;
      border-top: 1px solid color-mix(in srgb, var(--rx-fg-strong) 8%, var(--rx-border));
      background: color-mix(in srgb, var(--rx-surface-2) 48%, transparent);
    }
    .rx-wn-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      font-weight: 540;
      color: color-mix(in srgb, var(--rx-fg) 74%, var(--rx-muted));
      text-decoration: none;
      padding: 6px 9px;
      margin-left: -6px;
      border-radius: 8px;
      transition: color 0.14s ease, background 0.14s ease;
    }
    .rx-wn-link:hover {
      color: var(--rx-fg-strong);
      background: color-mix(in srgb, var(--rx-fg-strong) 7%, transparent);
    }
    .rx-wn-cta {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 18px;
      border-radius: 10px;
      border: none;
      background: var(--rx-fg-strong);
      color: var(--rx-bg);
      font-family: inherit;
      font-size: 12.4px;
      font-weight: 650;
      letter-spacing: -0.008em;
      cursor: pointer;
      box-shadow: 0 4px 14px -6px rgba(0, 0, 0, 0.45);
      transition: opacity 0.14s ease, transform 0.14s ease;
    }
    .rx-wn-cta:hover { opacity: 0.9; transform: translateY(-0.5px); }
    .rx-wn-cta:active { transform: translateY(0); }
    .rx-wn-preview-list {
      list-style: none;
      margin: 0 0 10px;
      padding: 0 2px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .rx-wn-preview-list li {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      font-size: 12px;
      color: var(--rx-fg-strong);
      line-height: 1.38;
    }
    .rx-wn-preview-list li::before {
      content: "";
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--rx-accent);
      margin-top: 6px;
      flex-shrink: 0;
    }

    /* === Interactive Wallpaper Studio === */
    .wp-stage-wrap {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 118px;
      gap: 10px;
      align-items: stretch;
    }
    .modal-shell.is-appearance-live .wp-stage-wrap { grid-template-columns: 1fr; }
    .wp-stage-canvas {
      position: relative;
      height: 192px;
      border-radius: var(--rx-r-md);
      overflow: hidden;
      border: 1px solid var(--rx-border-strong);
      background: #07080c;
      cursor: grab;
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
    }
    .wp-stage-canvas.is-dragging { cursor: grabbing; }
    .wp-stage-canvas.is-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      border-style: dashed;
      background: var(--rx-surface);
    }
    .wp-stage-media { position: absolute; inset: 0; width: 100%; height: 100%; min-width: 100%; min-height: 100%; max-width: none; max-height: none; display: block; pointer-events: none; }
    .wp-stage-tint, .wp-stage-vignette, .wp-stage-scrim { position: absolute; inset: 0; pointer-events: none; }
    .wp-stage-grid {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image:
        linear-gradient(to right, rgba(255, 255, 255, 0.14) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255, 255, 255, 0.14) 1px, transparent 1px);
      background-size: 33.333% 33.333%;
      opacity: 0.24;
      transition: opacity 0.14s ease;
    }
    .wp-stage-canvas:hover .wp-stage-grid,
    .wp-stage-canvas.is-dragging .wp-stage-grid { opacity: 0.55; }
    .wp-focus-dot {
      position: absolute;
      width: 12px;
      height: 12px;
      margin: -6px 0 0 -6px;
      border-radius: 50%;
      border: 2px solid #ffffff;
      background: var(--rx-accent);
      box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.45);
      pointer-events: none;
    }
    .wp-stage-hud {
      position: absolute;
      left: 8px;
      right: 8px;
      bottom: 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      pointer-events: none;
    }
    .wp-hud-pill {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding: 3px 8px;
      border-radius: 5px;
      background: rgba(12, 12, 14, 0.80);
      backdrop-filter: blur(8px);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #f4f5f8;
      font-family: var(--rx-font-mono);
      font-size: 10px;
      font-weight: 500;
    }
    .wp-hud-btn {
      pointer-events: auto;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(12, 12, 14, 0.82);
      color: #f4f5f8;
      border-radius: 5px;
      padding: 3px 8px;
      font-size: 10.5px;
      font-weight: 550;
      cursor: pointer;
    }
    .wp-hud-btn.is-active { background: var(--rx-accent); border-color: var(--rx-accent); color: var(--rx-accent-fg); }

    .wp-side-controls {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      padding: 9px;
      border-radius: var(--rx-r-md);
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
    }
    .modal-shell.is-appearance-live .wp-side-controls {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
    }
    .wp-anchor-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
    .wp-anchor-dot {
      height: 22px;
      min-width: 24px;
      border-radius: 5px;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-bg);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .wp-anchor-dot::after { content: ""; width: 4px; height: 4px; border-radius: 50%; background: var(--rx-muted); transform: scale(1); transition: background-color 0.14s var(--rx-ease-out), transform 0.14s var(--rx-ease-out); }
    .wp-anchor-dot.is-active { background: var(--rx-accent-soft); border-color: var(--rx-accent); }
    .wp-anchor-dot.is-active::after { background: var(--rx-accent); transform: scale(1.5); }
    .wp-tool-row { display: flex; flex-wrap: wrap; gap: 4px; }
    .wp-tool-btn {
      flex: 1 1 28px;
      height: 26px;
      border-radius: 6px;
      border: 1px solid var(--rx-border);
      background: var(--rx-bg);
      color: var(--rx-fg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-size: 10.5px;
      font-weight: 550;
      padding: 0 5px;
      transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
    }
    .wp-tool-btn:hover { border-color: var(--rx-border-strong); color: var(--rx-fg-strong); }
    .wp-tool-btn.is-active { background: var(--rx-accent-soft); border-color: var(--rx-accent); color: var(--rx-fg-strong); }

    .wp-gallery-strip { display: flex; align-items: center; gap: 7px; overflow-x: auto; padding-bottom: 2px; }
    .wp-gallery-thumb {
      position: relative;
      width: 56px;
      height: 40px;
      border-radius: 6px;
      overflow: hidden;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-bg);
      cursor: pointer;
      flex-shrink: 0;
      padding: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--rx-muted);
    }
    .wp-gallery-thumb img, .wp-gallery-thumb video { width: 100%; height: 100%; object-fit: cover; display: block; }
    .wp-gallery-thumb.is-selected { border-color: var(--rx-accent); box-shadow: 0 0 0 2px var(--rx-accent-soft); }
    .wp-atmos-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }

    /* === Interactive Corners Preview & Controls === */
    .corners-preview-stage {
      display: grid;
      grid-template-columns: 76px minmax(0, 1fr);
      gap: 10px;
      padding: 12px;
      border-radius: var(--rx-r-md);
      background: var(--rx-bg);
      border: 1px solid var(--rx-border-strong);
    }
    .cp-sidebar {
      background: var(--rx-surface);
      border: 1px solid var(--rx-border);
      padding: 6px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .cp-nav-item { height: 16px; background: var(--rx-surface-2); border: 1px solid var(--rx-border); }
    .cp-nav-item.is-on { background: var(--rx-accent-soft); border-color: var(--rx-accent-border); }
    .cp-main { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
    .cp-top-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .cp-badge { padding: 2px 8px; font-size: 10px; font-weight: 600; background: var(--rx-surface); border: 1px solid var(--rx-border-strong); color: var(--rx-fg); }
    .cp-popup { padding: 3px 8px; font-size: 10px; background: var(--rx-surface-2); border: 1px solid var(--rx-border-strong); color: var(--rx-muted); }
    .cp-bubble { padding: 8px 10px; background: var(--rx-surface); border: 1px solid var(--rx-border-strong); display: flex; flex-direction: column; gap: 6px; }
    .cp-card { padding: 6px 8px; background: var(--rx-surface-2); border: 1px solid var(--rx-border); font-size: 10.5px; color: var(--rx-muted); }
    .cp-code { padding: 6px 8px; background: rgba(0, 0, 0, 0.3); border: 1px solid var(--rx-border); font-family: var(--rx-font-mono); font-size: 10px; color: var(--rx-fg); }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .cp-code,
    .studio-root[data-studio-theme="claude-light"] .cp-code,
    .studio-root[data-studio-theme="antigravity-light"] .cp-code { background: rgba(20, 20, 19, 0.06); }
    .cp-composer { padding: 6px 8px; background: var(--rx-surface); border: 1px solid var(--rx-border-strong); display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .cp-input { flex: 1; height: 22px; background: var(--rx-bg); border: 1px solid var(--rx-border); padding: 0 7px; font-size: 10px; color: var(--rx-muted); display: flex; align-items: center; }
    .cp-btn { padding: 4px 10px; background: var(--rx-accent); color: var(--rx-accent-fg); font-size: 10.5px; font-weight: 600; border: none; }

    .corner-preset-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
    .corner-preset-btn {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg-strong);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 550;
      cursor: pointer;
      text-align: left;
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .corner-preset-btn:hover { border-color: var(--rx-border-strong); }
    .corner-preset-btn.is-selected { border-color: var(--rx-accent); background: var(--rx-accent-soft); }
    .corner-swatch { width: 16px; height: 16px; border: 1.5px solid var(--rx-accent); background: var(--rx-accent-soft); flex-shrink: 0; }

    /* === Studio & Widget Design Selector Cards === */
    .design-card-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .design-card {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 9px 11px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg);
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      transition: border-color 0.12s ease, background 0.12s ease;
    }
    .design-card:hover { border-color: var(--rx-border-strong); }
    .design-card.is-selected { border-color: var(--rx-accent); background: var(--rx-accent-soft); }
    .design-thumb {
      width: 42px;
      height: 30px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border-strong);
      flex-shrink: 0;
      position: relative;
      overflow: hidden;
      display: flex;
      padding: 3px;
      gap: 3px;
    }
    .design-meta { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
    .design-title { font-size: 12px; font-weight: 600; color: var(--rx-fg-strong); }
    .design-desc { font-size: 10.5px; color: var(--rx-muted); line-height: 1.3; }

    /* === UI Style Platform Presets & Live Specimen === */
    .uistyle-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .uistyle-card {
      display: flex;
      flex-direction: column;
      gap: 9px;
      padding: 12px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
      color: var(--rx-fg);
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 30%, transparent);
      transition: border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease, transform 0.12s ease;
    }
    .uistyle-card:hover { border-color: var(--rx-border-strong); background: var(--rx-surface-2); }
    .uistyle-card.is-selected {
      border-color: var(--rx-accent);
      background: color-mix(in srgb, var(--rx-accent) 10%, var(--rx-surface));
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rx-accent) 30%, transparent);
    }
    .uistyle-mini-mock {
      width: 100%;
      height: 76px;
      border-radius: 10px;
      border: 1px solid var(--rx-border);
      background: var(--rx-bg);
      padding: 8px 9px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 5px;
      overflow: hidden;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03);
    }

    /* === Autumn Palette & Context Window Controls === */
    .rx-palette-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .rx-palette-chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid var(--rx-border);
      background: var(--rx-bg);
      color: var(--rx-fg);
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 550;
      cursor: pointer;
      transition: background 0.13s ease, border-color 0.13s ease, color 0.13s ease;
    }
    .rx-palette-chip:hover {
      background: var(--rx-surface-2);
      border-color: var(--rx-border-strong);
      color: var(--rx-fg-strong);
    }
    .rx-palette-chip.is-active {
      background: var(--rx-surface-2);
      border-color: var(--rx-accent);
      color: var(--rx-fg-strong);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--rx-accent) 28%, transparent);
    }
    .rx-palette-dots {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }
    .rx-palette-dot {
      width: 7.5px;
      height: 7.5px;
      border-radius: 50%;
      border: 1px solid rgba(128, 140, 160, 0.36);
    }
    .rx-quick-picker-row {
      display: flex;
      flex-wrap: wrap;
      gap: 7px;
    }
    .rx-ctx-mini-specimen {
      display: flex;
      flex-direction: column;
      gap: 7px;
      padding: 11px 13px;
      border-radius: 12px;
      background: var(--rx-bg);
      border: 1px solid var(--rx-border);
      font-variant-numeric: tabular-nums;
    }
    .rx-ctx-spec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11.5px;
    }
    .rx-ctx-spec-bar {
      height: 5px;
      width: 100%;
      border-radius: 999px;
      overflow: hidden;
      display: flex;
      gap: 1px;
      background: color-mix(in srgb, var(--rx-fg) 12%, transparent);
    }
    .rx-ctx-spec-legend {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 10.5px;
      color: var(--rx-muted);
    }
    .rx-ctx-spec-dot {
      display: inline-block;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      margin-right: 4px;
      vertical-align: middle;
    }
    .rx-hidden-ov-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      width: 100%;
    }
    .rx-hidden-ov-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-surface-2);
      color: var(--rx-fg-strong);
      font-size: 11px;
      font-weight: 520;
    }
    .rx-hidden-ov-show {
      border: none;
      background: var(--rx-accent-soft);
      color: var(--rx-accent);
      border-radius: 999px;
      padding: 1.5px 7px;
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
    }
    .rx-hidden-ov-show:hover {
      background: color-mix(in srgb, var(--rx-accent) 26%, transparent);
    }
    .uistyle-mock-msg {
      height: 10px;
      width: 56%;
      background: var(--rx-surface-2);
      border: 1px solid var(--rx-border-strong);
      border-radius: 6px;
      align-self: flex-end;
    }
    .uistyle-mock-agent {
      height: 7px;
      width: 74%;
      border-radius: 3px;
      background: color-mix(in srgb, var(--rx-fg) 18%, transparent);
      align-self: flex-start;
    }
    .uistyle-mock-comp {
      height: 20px;
      width: 100%;
      background: var(--rx-surface);
      border: 1px solid var(--rx-border-strong);
      border-radius: 7px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 5px;
      gap: 4px;
    }
    .uistyle-mock-model {
      height: 9px;
      width: 34px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--rx-fg) 22%, transparent);
    }
    .uistyle-mock-send {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--rx-accent);
      flex-shrink: 0;
    }
    /* Claude Code wireframe — true split Reply box + external bottom bar */
    .uistyle-mini-mock.is-claude-code { gap: 3px; padding: 5px 7px; }
    .uistyle-mini-mock.is-claude-code .uistyle-mock-msg { border-radius: 7px; width: 46%; height: 9px; background: color-mix(in srgb, #d97757 18%, var(--rx-surface-2)); border-color: color-mix(in srgb, #d97757 32%, var(--rx-border)); }
    .uistyle-mini-mock.is-claude-code .uistyle-mock-comp { height: 15px; border-radius: 7px; border-color: color-mix(in srgb, var(--rx-fg) 20%, transparent); background: var(--rx-surface); }
    .uistyle-mini-mock.is-claude-code .uistyle-mock-model { width: 22px; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--rx-fg) 22%, transparent); }
    .uistyle-mini-mock.is-claude-code .uistyle-mock-send { width: 9px; height: 9px; border-radius: 2px; background: transparent; border-right: 1.5px solid var(--rx-muted); border-bottom: 1.5px solid var(--rx-muted); }
    .uistyle-mock-extbar { display: none; align-items: center; justify-content: space-between; padding: 0 2px; height: 7px; }
    .uistyle-mini-mock.is-claude-code .uistyle-mock-extbar { display: flex; }
    .uistyle-mock-ext-l { display: inline-flex; gap: 3px; }
    .uistyle-mock-ext-dot { width: 5px; height: 5px; border-radius: 50%; background: color-mix(in srgb, var(--rx-fg) 35%, transparent); }
    .uistyle-mock-ext-r { width: 34px; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--rx-fg) 42%, transparent); }
    /* Codex wireframe */
    .uistyle-mini-mock.is-codex .uistyle-mock-msg { border-radius: 9px; width: 58%; }
    .uistyle-mini-mock.is-codex .uistyle-mock-comp { border-radius: 10px; border-width: 1.5px; box-shadow: 0 3px 8px rgba(0, 0, 0, 0.28); }
    .uistyle-mini-mock.is-codex .uistyle-mock-model { border-radius: 999px; border: 1px solid var(--rx-border-strong); background: var(--rx-surface-2); width: 38px; height: 11px; }
    .uistyle-mini-mock.is-codex .uistyle-mock-send { border-radius: 50%; background: var(--rx-fg-strong); }
    /* OpenCode wireframe */
    .uistyle-mini-mock.is-opencode .uistyle-mock-msg { width: 100%; align-self: stretch; border-radius: 3px; border-left: 2.5px solid var(--rx-accent); }
    .uistyle-mini-mock.is-opencode .uistyle-mock-agent { border-left: 2px solid color-mix(in srgb, var(--rx-accent) 60%, transparent); padding-left: 4px; border-radius: 1px; }
    .uistyle-mini-mock.is-opencode .uistyle-mock-comp { border-radius: 3px; border-left: 2.5px solid var(--rx-accent); }
    .uistyle-mini-mock.is-opencode .uistyle-mock-model { border-radius: 3px; border: 1px solid var(--rx-border-strong); border-left: 2px solid var(--rx-accent); width: 40px; height: 10px; background: transparent; }
    .uistyle-mini-mock.is-opencode .uistyle-mock-send { border-radius: 3px; }

    .uistyle-live-composer-wrap { display: flex; flex-direction: column; gap: 0; transition: background-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.14s cubic-bezier(0.16, 1, 0.3, 1), border-radius 0.14s cubic-bezier(0.16, 1, 0.3, 1); }
    .uistyle-live-input-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; transition: background-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.14s cubic-bezier(0.16, 1, 0.3, 1); }
    .uistyle-live-chevron { display: none; font-family: var(--rx-font-mono); font-weight: 700; font-size: 11px; color: var(--rx-accent); flex-shrink: 0; }
    .uistyle-live-composer-wrap.is-opencode .uistyle-live-chevron { display: inline; }
    .uistyle-live-cc-enter { display: none; font-size: 13px; color: var(--rx-muted); line-height: 1; flex-shrink: 0; }
    .uistyle-live-composer-wrap.is-claude-code .uistyle-live-cc-enter { display: inline-flex; }
    .uistyle-live-composer-wrap.is-claude-code .uistyle-live-send { display: none; }
    .uistyle-live-tools-l { display: inline-flex; align-items: center; gap: 6px; color: var(--rx-muted); font-size: 11px; }
    .uistyle-live-tools-r { display: inline-flex; align-items: center; gap: 7px; }
    .uistyle-live-mode { font-size: 10.5px; font-weight: 600; color: var(--rx-fg); }

    .uistyle-card-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .uistyle-card-name { font-size: 12px; font-weight: 650; color: var(--rx-fg-strong); }
    .uistyle-card-badge { font-size: 9.5px; font-weight: 600; padding: 1px 6px; border-radius: var(--rx-r-xs); background: var(--rx-surface-2); color: var(--rx-muted); border: 1px solid var(--rx-border); }
    .uistyle-card.is-selected .uistyle-card-badge { color: var(--rx-accent); border-color: color-mix(in srgb, var(--rx-accent) 42%, transparent); }
    .uistyle-card-desc { font-size: 10.5px; color: var(--rx-muted); line-height: 1.32; }

    .uistyle-live-stage {
      padding: 12px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-bg);
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .uistyle-live-chat {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .uistyle-live-user {
      padding: 6px 10px;
      font-size: 11px;
      color: var(--rx-fg-strong);
      background: var(--rx-surface-2);
      border: 1px solid var(--rx-border-strong);
      border-radius: 10px;
      max-width: 78%;
      align-self: flex-end;
      transition: background-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), color 0.14s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .uistyle-live-agent {
      font-size: 11px;
      color: var(--rx-fg);
      line-height: 1.48;
      padding: 2px 0;
      transition: color 0.14s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.14s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .uistyle-live-agent-meta { font-size: 9.5px; color: var(--rx-muted); margin-bottom: 2px; }
    .uistyle-live-composer {
      background: var(--rx-surface);
      border: 1px solid var(--rx-border-strong);
      border-radius: 12px;
      padding: 8px 11px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      transition: background-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.14s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .uistyle-live-placeholder {
      font-size: 11px;
      color: var(--rx-muted);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .uistyle-live-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .uistyle-live-model {
      font-size: 10.5px;
      font-weight: 550;
      color: var(--rx-fg-strong);
      padding: 2px 7px;
      border-radius: 6px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      transition: background-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), color 0.14s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .uistyle-live-send {
      width: 22px;
      height: 22px;
      border-radius: 999px;
      background: var(--rx-accent);
      color: var(--rx-accent-fg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 700;
      flex-shrink: 0;
      transition: background-color 0.14s cubic-bezier(0.16, 1, 0.3, 1), color 0.14s cubic-bezier(0.16, 1, 0.3, 1), transform 0.14s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .uistyle-zone-row {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 8px 10px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border);
      background: var(--rx-surface);
    }
    .uistyle-zone-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--rx-fg-strong);
    }
    .uistyle-zone-cur { font-size: 10px; font-weight: 550; color: var(--rx-accent); }
    .uistyle-opt-strip { display: flex; flex-wrap: wrap; gap: 4px; }
    .uistyle-opt-btn {
      padding: 4px 8px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border);
      background: var(--rx-bg);
      color: var(--rx-muted);
      font-family: inherit;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 0.12s ease, color 0.12s ease, background 0.12s ease;
    }
    .uistyle-opt-btn:hover { border-color: var(--rx-border-strong); color: var(--rx-fg-strong); }
    .uistyle-opt-btn.is-active {
      border-color: var(--rx-accent);
      background: var(--rx-accent-soft);
      color: var(--rx-fg-strong);
      font-weight: 600;
    }

    .studio-dirty-pill {
      font-size: 10.5px;
      font-weight: 550;
      padding: 2px 7px;
      border-radius: var(--rx-r-xs);
      background: var(--rx-warning-soft);
      color: var(--rx-warning);
    }

    /* === Unsaved Appearance "Save Changes" Modal Dialog, 2-Step Delete Confirm Chips, Disabled Hint & Quick Start Card === */
    @keyframes rxDirtyOverlayIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }
    .rx-dirty-modal-overlay {
      position: absolute;
      inset: 0;
      z-index: 60;
      border-radius: inherit;
      background: rgba(5, 6, 10, 0.56);
      backdrop-filter: blur(5px);
      -webkit-backdrop-filter: blur(5px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px;
      animation: rxDirtyOverlayIn 0.14s var(--rx-ease-out);
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .rx-dirty-modal-overlay,
    .studio-root[data-studio-theme="claude-light"] .rx-dirty-modal-overlay,
    .studio-root[data-studio-theme="antigravity-light"] .rx-dirty-modal-overlay {
      background: rgba(15, 23, 42, 0.28);
    }
    .rx-dirty-modal,
    .rx-dirty-confirm-bar,
    .dirty-draft-confirm-bar {
      width: min(392px, 100%);
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 16px 18px;
      border-radius: var(--rx-r-md, 14px);
      background: var(--rx-surface-elevated, var(--rx-shell-bg, var(--rx-surface)));
      border: 1px solid color-mix(in srgb, var(--rx-warning) 36%, var(--rx-border));
      box-shadow: 0 22px 48px -12px rgba(0, 0, 0, 0.68), 0 0 0 1px rgba(255, 255, 255, 0.05);
      color: var(--rx-fg-strong);
      animation: rxPopIn 0.16s var(--rx-ease-out);
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .rx-dirty-modal,
    .studio-root[data-studio-theme="claude-light"] .rx-dirty-modal,
    .studio-root[data-studio-theme="antigravity-light"] .rx-dirty-modal {
      box-shadow: 0 18px 42px -12px rgba(15, 23, 42, 0.24), 0 0 0 1px rgba(15, 23, 42, 0.06);
    }
    .modal-shell.is-appearance-live .rx-dirty-modal-overlay {
      padding: 12px;
    }
    .modal-shell.is-appearance-live .rx-dirty-modal,
    .modal-shell.is-appearance-live .rx-dirty-confirm-bar,
    .modal-shell.is-appearance-live .dirty-draft-confirm-bar {
      padding: 14px;
      gap: 9px;
    }
    .rx-dirty-modal-head {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .rx-dirty-modal-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--rx-warning);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--rx-warning) 22%, transparent);
      flex-shrink: 0;
    }
    .rx-dirty-modal-title {
      font-size: 13.5px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--rx-fg-strong);
      line-height: 1.3;
    }
    .rx-dirty-confirm-text {
      margin: 0;
      font-size: 12px;
      line-height: 1.45;
      color: var(--rx-fg-muted, var(--rx-fg));
    }
    .rx-dirty-confirm-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      flex-wrap: wrap;
      margin-top: 4px;
    }
    .rx-dirty-confirm-actions .btn {
      padding: 6px 12px;
      font-size: 11.5px;
    }

    .rx-confirm-inline,
    .rx-confirm-chip-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 3px 2px 7px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--rx-danger-soft) 88%, var(--rx-surface));
      border: 1px solid color-mix(in srgb, var(--rx-danger) 38%, transparent);
      font-size: 11px;
      color: var(--rx-fg-strong);
      white-space: nowrap;
      flex-shrink: 0;
      animation: rxPopIn 0.13s var(--rx-ease-out);
    }
    .rx-confirm-chip-label {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--rx-danger);
      padding-right: 2px;
    }
    .rx-confirm-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 3px 8px;
      border-radius: 999px;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-surface);
      color: var(--rx-fg-strong);
      font-family: inherit;
      font-size: 10.5px;
      font-weight: 600;
      line-height: 1.25;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 0.13s var(--rx-ease-out), border-color 0.13s var(--rx-ease-out), color 0.13s var(--rx-ease-out), transform 0.1s var(--rx-ease-out);
    }
    .rx-confirm-chip:active { transform: scale(0.96); }
    .rx-confirm-chip.is-danger {
      background: #b91c1c;
      border-color: #b91c1c;
      color: #ffffff;
    }
    .rx-confirm-chip.is-danger:hover {
      background: #991b1b;
      border-color: #991b1b;
    }
    .rx-confirm-chip.is-cancel:hover {
      background: var(--rx-hover);
    }

    .rx-disabled-hint-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-radius: var(--rx-r-sm);
      background: var(--rx-surface-2);
      border: 1px solid var(--rx-border);
      color: var(--rx-muted);
      font-size: 11.5px;
      line-height: 1.38;
    }

    .rx-quickstart-card {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 9px;
      padding: 12px 14px;
      border-radius: var(--rx-r-md);
      background: linear-gradient(135deg, color-mix(in srgb, var(--rx-accent) 9%, var(--rx-surface)) 0%, var(--rx-surface) 68%);
      border: 1px solid color-mix(in srgb, var(--rx-accent) 28%, var(--rx-border-strong));
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--rx-card-sheen) 45%, transparent);
      flex-shrink: 0;
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .rx-quickstart-card,
    .studio-root[data-studio-theme="claude-light"] .rx-quickstart-card,
    .studio-root[data-studio-theme="antigravity-light"] .rx-quickstart-card {
      background: linear-gradient(135deg, color-mix(in srgb, var(--rx-accent) 7%, #ffffff) 0%, var(--rx-surface) 72%);
    }

    /* === Optimization & Voice Pro Tab === */
    .opt-section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .opt-badge-exp {
      display: inline-flex;
      align-items: center;
      font-size: 10px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-surface-2);
      color: var(--rx-muted);
      letter-spacing: 0.02em;
    }
    .row-item.opt-row-stack {
      flex-direction: column;
      align-items: stretch;
      gap: 9px;
      padding: 11px 14px;
    }
    .rx-sm-pill.is-snow { border-color: rgba(147, 197, 253, 0.45); color: #93c5fd; background: rgba(147, 197, 253, 0.12); }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .rx-sm-pill.is-snow,
    .studio-root[data-studio-theme="claude-light"] .rx-sm-pill.is-snow,
    .studio-root[data-studio-theme="antigravity-light"] .rx-sm-pill.is-snow {
      border-color: rgba(2, 132, 199, 0.36);
      color: #0369a1;
      background: rgba(2, 132, 199, 0.11);
    }

    .opt-kpi-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    @container studio-main (max-width: 540px) {
      .control-grid-2, .control-grid-3, .theme-grid, .uistyle-grid, .suite-quick-grid, .suite-quick-grid.claude-spotlight, .segmented-2, .quota-fam-grid, .design-card-grid, .corner-preset-grid, .font-pair-grid, .opt-kpi-grid, .rx-sp-grid {
        grid-template-columns: 1fr;
      }
      .dock-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .opt-kpi-card {
      padding: 10px 12px;
      border-radius: var(--rx-r-sm);
      border: 1px solid var(--rx-border);
      background: var(--rx-bg);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .opt-kpi-label {
      font-size: 10.5px;
      color: var(--rx-muted);
    }
    .opt-kpi-val {
      font-size: 16px;
      font-weight: 700;
      color: var(--rx-fg-strong);
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
      margin-top: 2px;
    }
    .opt-kpi-val.is-accent { color: var(--rx-accent); }
    .opt-kpi-sub {
      font-size: 10.5px;
      color: var(--rx-muted);
      line-height: 1.3;
    }
    .opt-actions-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-top: 10px;
    }
    .opt-diag-msg {
      font-size: 11px;
      color: var(--rx-accent);
      margin-top: 8px;
      line-height: 1.35;
    }
    .opt-diag-head {
      border-bottom: 1px solid var(--rx-border);
    }

    .rx-search-hits::-webkit-scrollbar,
    .quota-table-wrap::-webkit-scrollbar,
    .editor-box::-webkit-scrollbar,
    .le-textarea::-webkit-scrollbar { width: 5px; height: 5px; }
    .rx-search-hits::-webkit-scrollbar-track,
    .quota-table-wrap::-webkit-scrollbar-track,
    .editor-box::-webkit-scrollbar-track,
    .le-textarea::-webkit-scrollbar-track { background: transparent; }
    .editor-box::-webkit-scrollbar-track,
    .le-textarea::-webkit-scrollbar-track { margin-block: 4px; }
    .rx-search-hits::-webkit-scrollbar-thumb,
    .quota-table-wrap::-webkit-scrollbar-thumb,
    .editor-box::-webkit-scrollbar-thumb,
    .le-textarea::-webkit-scrollbar-thumb { background: var(--rx-border-strong); border-radius: 999px; }
    .studio-root ::-webkit-scrollbar-corner { background: transparent; }

    /* === Multi-VPS 3-Mode Onboarding Wizard & Responsive Rows === */
    .rx-ssh-form-card {
      display: flex;
      flex-direction: column;
      gap: 11px;
      border-color: color-mix(in srgb, var(--rx-accent) 62%, var(--rx-border-strong));
    }
    .rx-ssh-form-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rx-ssh-mode-tabs {
      width: 100%;
    }
    .rx-ssh-mode-tabs .subtab-btn {
      flex: 1 1 0;
      text-align: center;
      padding: 6px 10px;
      font-size: 11.5px;
    }
    .rx-ssh-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11.5px;
      min-width: 0;
    }
    .rx-ssh-field-label {
      color: var(--rx-muted);
      font-weight: 500;
    }
    .rx-ssh-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .rx-ssh-grid-3 {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 88px;
      gap: 8px;
    }
    .rx-ssh-grid-host {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) 84px;
      gap: 8px;
    }
    .rx-ssh-grid-2 > *,
    .rx-ssh-grid-3 > *,
    .rx-ssh-grid-host > * {
      min-width: 0;
    }
    .rx-ssh-pass-wrap,
    .rx-ssh-inline-row {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .rx-ssh-pass-wrap .text-input,
    .rx-ssh-inline-row .text-input {
      flex: 1 1 auto;
      min-width: 0;
    }
    .rx-ssh-step {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 12px;
      border-radius: var(--rx-r-sm, 8px);
      background: color-mix(in srgb, var(--rx-bg) 72%, var(--rx-surface));
      border: 1px solid var(--rx-border);
    }
    .rx-ssh-step-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .rx-ssh-step-title {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      font-weight: 600;
      color: var(--rx-fg-strong);
      min-width: 0;
    }
    .rx-ssh-step-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 19px;
      height: 19px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--rx-accent) 18%, var(--rx-surface-2));
      color: var(--rx-accent);
      font-size: 11px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .rx-ssh-code-box {
      font-family: var(--rx-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
      font-size: 11px;
      line-height: 1.45;
      color: var(--rx-fg-strong);
      background: var(--rx-bg);
      border: 1px solid var(--rx-border-strong);
      border-radius: 8px;
      padding: 8px 10px;
      word-break: break-all;
      white-space: pre-wrap;
      max-height: 118px;
      overflow-y: auto;
      user-select: all;
    }
    .rx-ssh-textarea {
      font-family: var(--rx-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
      font-size: 11px;
      line-height: 1.45;
      min-height: 76px;
      resize: vertical;
    }
    .rx-ssh-status {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px 11px;
      border-radius: 8px;
      font-size: 11.5px;
      line-height: 1.42;
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-surface-2);
      color: var(--rx-fg);
      word-break: break-word;
    }
    .rx-ssh-status.is-ok {
      background: var(--rx-success-soft);
      border-color: color-mix(in srgb, var(--rx-success) 38%, transparent);
      color: var(--rx-success);
    }
    .rx-ssh-status.is-err {
      background: var(--rx-danger-soft);
      border-color: color-mix(in srgb, var(--rx-danger) 40%, transparent);
      color: var(--rx-danger);
    }
    .rx-ssh-status.is-warn {
      background: var(--rx-warning-soft);
      border-color: color-mix(in srgb, var(--rx-warning) 40%, transparent);
      color: var(--rx-warning);
    }
    .rx-ssh-status.is-busy {
      background: color-mix(in srgb, var(--rx-accent) 12%, transparent);
      border-color: color-mix(in srgb, var(--rx-accent) 36%, transparent);
      color: var(--rx-fg-strong);
    }
    .rx-ssh-toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 7px 10px;
      border-radius: 8px;
      background: color-mix(in srgb, var(--rx-bg) 56%, var(--rx-surface));
      border: 1px solid var(--rx-border);
      cursor: pointer;
    }
    .rx-ssh-form-foot {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      flex-wrap: wrap;
      padding-top: 2px;
    }
    .rx-ssh-actions {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
      margin-top: 4px;
    }
    .rx-ssh-code-box::-webkit-scrollbar { width: 5px; height: 5px; }
    .rx-ssh-code-box::-webkit-scrollbar-track { background: transparent; }
    .rx-ssh-code-box::-webkit-scrollbar-thumb { background: var(--rx-border-strong); border-radius: 999px; }
    @container studio-main (max-width: 500px) {
      .rx-ssh-mode-tabs {
        flex-wrap: wrap;
        border-radius: 12px;
      }
      .rx-ssh-mode-tabs .subtab-btn {
        flex: 1 1 auto;
      }
      .rx-ssh-grid-2,
      .rx-ssh-grid-3,
      .rx-ssh-grid-host {
        grid-template-columns: 1fr !important;
      }
    }

    @media (min-width: 701px) and (max-width: 860px) {
      .modal-backdrop { padding: 12px; }
      .modal-shell:not(.is-appearance-live):not([data-studio-layout="topbar"]):not([data-studio-layout="rail"]) .modal-sidebar {
        width: 158px;
        padding: 12px 7px 10px;
      }
      .modal-header { padding: 12px 16px 10px; }
      .modal-body { padding: 12px 16px 16px; }
      .modal-sticky-subtabs { padding: 0 16px; }
    }

    @media (max-width: 700px) {
      .modal-backdrop { padding: 8px; }
      .modal-shell {
        flex-direction: column;
        height: min(640px, calc((100vh - 16px) / var(--rx-studio-zoom)));
      }
      .modal-shell[data-studio-layout] .modal-sidebar {
        width: 100%;
        flex-direction: column;
        border-right: none;
        border-bottom: 1px solid var(--rx-border);
        padding: 8px 10px;
      }
      .modal-shell[data-studio-layout="floating-glass"] .modal-sidebar {
        border: 1px solid var(--rx-border-strong);
      }
      .modal-header { padding: 10px 12px; }
      .modal-header-search { width: 136px; }
      .modal-sub { display: none; }
      .modal-body { padding: 10px 12px 14px; gap: 12px; }
      .modal-sticky-subtabs { padding: 0 12px; }
      .modal-shell[data-studio-layout] .nav-list { flex-direction: row; overflow-x: auto; gap: 4px; width: 100%; }
      .modal-shell[data-studio-layout] .nav-group-label { display: none; }
      .modal-shell[data-studio-layout] .nav-item { width: auto; flex-direction: row; padding: 6px 10px; flex-shrink: 0; }
      .modal-shell[data-studio-layout="rail"] .nav-label { width: auto; font-size: 12px; text-align: left; }
      .modal-shell[data-studio-layout] .sidebar-foot { width: 100%; flex-direction: row; justify-content: space-between; padding: 6px 2px 0; }
      .modal-shell[data-studio-layout] .sidebar-foot .kbd { display: none; }
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-card:nth-child(3) { border-left: none; border-top: 1px solid var(--rx-border); }
      .kpi-card:nth-child(4) { border-top: 1px solid var(--rx-border); }
      .control-grid-2, .control-grid-3, .theme-grid, .uistyle-grid, .suite-quick-grid, .suite-quick-grid.claude-spotlight, .segmented-2, .quota-fam-grid, .export-checks, .design-card-grid, .corner-preset-grid, .font-pair-grid, .opt-kpi-grid, .rx-sp-grid { grid-template-columns: 1fr; }
      .dock-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }

    /* Shared Studio hierarchy. Keep original neutral Antigravity Onyx palette, user radius and widget opacity. */
    .studio-root {
      --rx-ink-accent: color-mix(in srgb, var(--rx-accent) 64%, var(--rx-fg-strong));
      --rx-panel-edge: var(--rx-border-strong);
      --rx-surface-wash: color-mix(in srgb, var(--rx-fg-strong) 2.5%, var(--rx-surface));
    }
    .studio-root .brand-logo-dot {
      width:30px; height:30px; border-radius:9px; color:var(--rx-fg-strong);
      background:linear-gradient(140deg, var(--rx-surface-2),var(--rx-bg));
      border-color:var(--rx-border-strong);
      box-shadow:inset 0 1px var(--rx-card-sheen),0 3px 8px #0001;
    }
    .studio-root .brand-title { font-weight:710; letter-spacing:-.04em; font-size:17px }
    .studio-root .brand-ver { background:transparent; color:var(--rx-muted); border-color:var(--rx-panel-edge); font-size:10px }
    .studio-root .rx-search-glyph { position:absolute; left:11px; display:flex; color:var(--rx-muted); pointer-events:none; z-index:1 }
    .studio-root .rx-search-box .rx-search-input { border-radius:var(--rx-r-sm); padding-left:32px; border-color:var(--rx-panel-edge) }
    .studio-root .rx-search-box:focus-within .rx-search-glyph { color:var(--rx-ink-accent) }
    .studio-root .nav-group-label { font-size:10px; text-transform:uppercase; font-weight:670; letter-spacing:.09em; opacity:1 }
    .studio-root .nav-item { border-radius:var(--rx-r-sm); font-size:13px; font-weight:520; gap:11px; color:var(--rx-fg) }
    .studio-root .nav-item.is-active {
      color:var(--rx-fg-strong); font-weight:640; border-color:var(--rx-border-strong);
      background:var(--rx-surface-2);
    }
    .studio-root .nav-item.is-active .nav-ic, .studio-root .nav-item:hover .nav-ic { color:var(--rx-ink-accent); opacity:1 }
    .rx-bridges { padding:0 2px 3px }
    .rx-bridges .nav-group-label { margin:0 0 8px; padding:0 8px }
    .rx-bridge-row { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px }
    .rx-bridge {
      position:relative; border:1px solid var(--rx-panel-edge); background:var(--rx-surface);
      border-radius:var(--rx-r-sm); color:var(--rx-fg); font:600 10.5px var(--rx-font-ui);
      padding:9px 3px 6px; cursor:pointer; display:grid; justify-items:center; gap:4px;
      transition:background .15s, border-color .15s, color .15s;
    }
    .rx-bridge i { position:absolute; top:6px; right:6px; width:6px; height:6px; border:1px solid var(--rx-muted); border-radius:50% }
    .rx-bridge.is-enabled i { background:var(--rx-success); border-color:var(--rx-success); box-shadow:0 0 0 3px var(--rx-success-soft) }
    .rx-bridge:hover, .rx-bridge:focus-visible { background:var(--rx-surface-2); color:var(--rx-fg-strong); border-color:var(--rx-border-strong) }
    .modal-shell:is([data-studio-layout="rail"],[data-studio-layout="topbar"]) .rx-bridges { display:none }
    @media (min-width:701px) and (max-height:570px) { .rx-bridges { display:none } }
    .studio-root .modal-header { border-color:var(--rx-border) }
    .studio-root .modal-title { font-size:20px; font-weight:665; letter-spacing:-.035em }
    .studio-root .modal-sub { color:color-mix(in srgb,var(--rx-muted) 85%,var(--rx-fg-strong)) }
    .studio-root .modal-sticky-subtabs .subtab-btn { border-radius:var(--rx-r-xs); font-weight:520 }
    .studio-root .modal-sticky-subtabs .subtab-btn.is-active {
      font-weight:640; color:var(--rx-fg-strong); border-color:var(--rx-border-strong);
      background:var(--rx-surface-2); box-shadow:none;
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .modal-sticky-subtabs .subtab-btn.is-active,
    .studio-root[data-studio-theme="claude-light"] .modal-sticky-subtabs .subtab-btn.is-active,
    .studio-root[data-studio-theme="antigravity-light"] .modal-sticky-subtabs .subtab-btn.is-active {
      background:#ffffff; border-color:color-mix(in srgb, var(--rx-accent) 28%, var(--rx-border-strong));
      box-shadow:0 1px 3px rgba(20, 20, 19, 0.10), 0 0 0 1px rgba(20, 20, 19, 0.04);
    }
    .studio-root .modal-sticky-subtabs.is-agent-nav {
      padding: 0;
      display: flex;
      flex-direction: column;
    }
    .studio-root .modal-sticky-subtabs.is-agent-nav .subtab-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 4px 22px;
      min-width: 0;
    }
    .studio-root .modal-sticky-subtabs.is-agent-nav .subtab-row.is-modules {
      border-top: 1px solid color-mix(in srgb, var(--rx-border) 72%, transparent);
      background: color-mix(in srgb, var(--rx-surface) 55%, transparent);
    }
    .studio-root .modal-sticky-subtabs.is-agent-nav .subtab-bar {
      padding: 2px 0;
      flex: 1;
      min-width: 0;
    }
    .studio-root .subtab-sep {
      width:1px; height:16px; background:var(--rx-border-strong); margin:0 4px; flex:none; opacity:.75;
    }
    .studio-root .subtab-group-tag {
      font-size:10px; font-weight:660; text-transform:uppercase; letter-spacing:.07em;
      color:var(--rx-muted); padding:2px 7px; border-radius:6px;
      background:color-mix(in srgb, var(--rx-fg-strong) 5%, transparent);
      border:1px solid color-mix(in srgb, var(--rx-border) 85%, transparent);
      white-space:nowrap; flex:none; user-select:none;
    }
    @media (max-width: 700px) {
      .studio-root .modal-sticky-subtabs.is-agent-nav .subtab-row { padding: 4px 12px; gap: 7px; }
    }
    .studio-root .rx-appearance-mode-cue {
      font-size:11px; color:var(--rx-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
    }
    @media (max-width: 580px) { .studio-root .rx-appearance-mode-cue { display:none; } }
    .studio-root .modal-body { overscroll-behavior:contain; scroll-padding-block:20px; gap:16px }
    .studio-root .section-label { color:var(--rx-fg-strong); font-size:13px; font-weight:630; letter-spacing:-.01em }
    .studio-root .row-title { font-weight:590; letter-spacing:-.01em }
    .studio-root .row-desc { line-height:1.55; color:color-mix(in srgb,var(--rx-muted) 85%,var(--rx-fg-strong)) }
    .studio-root .modal-body .card { border-color:color-mix(in srgb,var(--rx-fg-strong) 11%, transparent) }
    .studio-root .card > .row-item { transition:background-color .14s }
    .studio-root .card > .row-item:focus-within { background-color:color-mix(in srgb,var(--rx-accent) 5%,transparent) }
    .studio-root .modal-shell .btn:not(.btn-ghost) { border-radius:var(--rx-r-sm) }
    .studio-root .modal-shell .btn-primary { box-shadow:inset 0 1px 0 #ffffff2b,0 2px 6px #0001; font-weight:620 }
    .studio-root .modal-shell .btn[data-action="apply-appearance"] { padding-inline:15px; font-weight:620 }
    .studio-root .btn[data-action="apply-appearance"]:not(.btn-primary) { background:var(--rx-accent-soft); border-color:var(--rx-accent-border); color:var(--rx-fg-strong) }
    .studio-root .switch.is-on { box-shadow:inset 0 1px 2px #0002,0 0 0 2px color-mix(in srgb,var(--rx-accent) 9%, transparent) }
    .studio-root .modal-shell .rx-quickstart-card { background:var(--rx-surface-wash); border-color:var(--rx-panel-edge); gap:9px; padding:11px 14px }
    .studio-root .rx-quickstart-head { display:flex; align-items:center; justify-content:space-between; gap:8px }
    .studio-root .rx-quickstart-head .section-label { color:var(--rx-fg-strong); font-size:12px }
    .studio-root .rx-quickstart-grid { display:flex; align-items:center; flex-wrap:wrap; gap:8px }
    .studio-root .theme-filter-pills { background:var(--rx-surface); border-radius:var(--rx-r-sm); padding:3px }
    .studio-root .theme-filter-pill { border-radius:var(--rx-r-xs); padding:5px 11px; font-size:11.5px }
    .studio-root .theme-filter-pill.is-active { color:var(--rx-fg-strong); background:var(--rx-surface-2); box-shadow:inset 0 0 0 1px var(--rx-border-strong) }
    .studio-root .rx-theme-family { display:grid; gap:9px; min-width:0 }
    .studio-root .rx-theme-family + .rx-theme-family { margin-top:10px }
    .studio-root .rx-theme-heading { display:flex; align-items:center; gap:12px; font-size:12px; font-weight:600; color:var(--rx-muted) }
    .studio-root .rx-theme-heading::after { content:""; height:1px; background:var(--rx-border); flex:1 }
    .studio-root .theme-grid { gap:10px }
    .studio-root .rx-theme-family .theme-card-name { white-space:normal; overflow-wrap:anywhere; line-height:1.28 }
    .studio-root .rx-theme-family .theme-card-tag { flex-wrap:wrap; row-gap:4px; white-space:normal }
    .studio-root .rx-theme-family .theme-card { gap:10px; padding:9px 10px; border-radius:12px }
    .studio-root .rx-theme-family .theme-card.is-selected { box-shadow:inset 0 0 0 .5px var(--rx-accent); background:var(--rx-accent-soft) }
    .studio-root .theme-card { position:relative; padding:9px; gap:12px; min-width:0; border-color:var(--rx-panel-edge) }
    .studio-root .theme-card:hover { border-color:var(--rx-accent-border); background-color:var(--rx-surface-wash) }
    .studio-root .theme-card.is-selected { border-color:var(--rx-accent); background:color-mix(in srgb,var(--rx-accent) 10%,var(--rx-surface)) }
    .studio-root .theme-swatch-mini {
      width:87px; height:54px; border-radius:var(--rx-r-sm);
      background:var(--sw-bg);
      border:1px solid color-mix(in srgb, var(--sw-ink) 18%, transparent);
      box-shadow:0 2px 5px #0001;
    }
    .studio-root .theme-card-meta { gap:6px }
    .studio-root .theme-card-name { font-size:12.5px; font-weight:610 }
    .studio-root .theme-card-tag { display:flex; align-items:center; gap:8px; white-space:nowrap; overflow:hidden; color:var(--rx-muted); font-size:11px }
    .rx-theme-palette-dots { display:flex; align-items:center; flex:none }
    .rx-theme-palette-dots i { width:11px; height:11px; border-radius:50%; border:1px solid #80808070; box-shadow:0 0 0 1px var(--rx-surface) }
    .rx-theme-palette-dots i+i { margin-left:-1px }
    .studio-root .theme-card .theme-check {
      visibility:hidden; width:18px; height:18px; justify-content:center; border-radius:50%;
      background:var(--rx-accent); color:var(--rx-accent-fg); margin-right:3px;
    }
    .studio-root .theme-card.is-selected .theme-check { visibility:visible }
    .studio-root .rx-seasons.is-segmented { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; background:none; padding:0; border:0; width:100% }
    .studio-root .rx-seasons.is-segmented .subtab-btn {
      height:auto; min-width:0; display:flex; flex-wrap:wrap; gap:7px; padding:11px 5px; white-space:normal;
      border-radius:var(--rx-r-sm); border:1px solid var(--rx-border-strong); background:var(--rx-surface-2); color:var(--rx-fg);
    }
    .rx-seasons [data-val="snow"] { --season:#60baff }
    .rx-seasons [data-val="autumn"] { --season:#ed833e }
    .studio-root .rx-seasons.is-segmented .subtab-btn:not([data-val="none"]) {
      background:linear-gradient(120deg,color-mix(in srgb,var(--season) 15%, var(--rx-surface)),var(--rx-surface));
    }
    .rx-seasons svg { flex:none; color:color-mix(in srgb,var(--season,var(--rx-muted)) 73%,var(--rx-fg-strong)); transition:transform .24s var(--rx-ease-out) }
    .studio-root .rx-seasons.is-segmented .subtab-btn.is-active { color:var(--rx-fg-strong); border-color:var(--season,var(--rx-accent)); box-shadow:inset 0 0 0 1px var(--season,var(--rx-accent)) }
    /* Keep view, pin and settings in the same order in every size. */
    .studio-root .mini-pill, .studio-root .med-card, .studio-root .rx-limits-box { font-variant-numeric:tabular-nums }
    .studio-root :is(.pill-actions,.rx-lim-acts) { gap:3px; flex:none; align-items:center }
    .studio-root :is(.pill-actions,.rx-lim-acts) > :is(.icon-btn,.rx-lim-btn) {
      width:25px; height:25px; flex:none; border-radius:7px; opacity:1;
    }
    .studio-root :is(.pill-actions,.rx-lim-acts) :is(.rx-view-toggle,.rx-widget-gear) {
      border:0; background:transparent; box-shadow:none;
      color:var(--rx-theme-muted,var(--rx-muted));
    }
    .studio-root :is(.pill-actions,.rx-lim-acts) .rx-view-toggle { width:30px }
    .studio-root :is(.pill-actions,.rx-lim-acts) .rx-widget-gear { margin-inline-start:3px }
    .studio-root .mini-pill .metric-chip.num:not(.is-muted) b {
      color:var(--rx-theme-fg-strong,var(--rx-fg-strong)); font-weight:600;
    }
    .studio-root :is(.pill-actions,.rx-lim-acts) :is(.rx-view-toggle,.rx-widget-gear):hover {
      color:var(--rx-theme-fg-strong,var(--rx-fg-strong));
      background:var(--rx-theme-hover,var(--rx-hover));
    }
    .studio-root :is(.pill-actions,.rx-lim-acts) button:focus-visible { outline-offset:-2px }
    .studio-root :is(.dock-inline-header .mini-pill,.is-compact-auto .mini-pill,.rx-limits-box.is-inline-header) :is(.icon-btn,.rx-lim-btn) {
      width:21px; height:21px; border-radius:6px; margin:0;
    }
    .studio-root .med-telemetry-stage { background:linear-gradient(105deg,color-mix(in srgb,var(--rx-accent) 7%,transparent),transparent) }
    .studio-root .rx-section-head { display:flex; gap:8px; align-items:center; justify-content:space-between; flex-wrap:wrap }
    .studio-root .rx-widget-options { display:flex; flex-direction:column; gap:16px; border-top:1px solid var(--rx-border); padding-top:14px }
    .studio-root [data-section] { scroll-margin-block-start:-10px }
    .studio-root [data-section]:focus { outline:none }
    .studio-root [data-section]:focus-visible .section-label:first-child { color:var(--rx-ink-accent) }
    .studio-root .rx-weather-sliders {
      display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr));
      background:color-mix(in srgb,var(--rx-accent) 4%,transparent); border-block:1px solid var(--rx-border);
    }
    .studio-root .rx-weather-sliders .row-item { min-width:0; border:0; padding:12px }
    @media (max-width:580px) { .studio-root .rx-weather-sliders .row-item:last-child { grid-column:1 / -1 } }
    .studio-root .rx-weather-sliders .slider-head { width:100%; gap:4px; flex-wrap:wrap }
    .studio-root .rx-weather-sliders .num { color:var(--rx-ink-accent) }
    .studio-root .rx-season-panel .rx-seasons.is-segmented .subtab-btn {
      justify-content:center; padding:12px 4px; font-size:12px; font-weight:600; box-shadow:none;
    }
    .studio-root[data-theme] .rx-season-panel .rx-seasons.is-segmented .subtab-btn.is-active {
      background:color-mix(in srgb,var(--season,var(--rx-accent)) 17%,var(--rx-surface));
      border-color:color-mix(in srgb,var(--season,var(--rx-accent)) 70%,var(--rx-fg-strong));
      box-shadow:inset 0 -2px var(--season,var(--rx-accent));
    }
    .studio-root .rx-season-panel button:disabled { opacity:.48; cursor:not-allowed }
    .studio-root .rx-season-panel .rx-palette-chip[aria-pressed=true] { border-color:var(--rx-ink-accent); font-weight:600 }
    .studio-root .modal-sticky-subtabs .subtab-bar {
      scrollbar-width:thin; scrollbar-color:var(--rx-border-strong) transparent;
      mask-image:none; padding-inline-end:2px; overscroll-behavior-x:contain;
    }
    /* The active class is part of the initial markup. aria-current is synced
       after layout, so styling by that attribute replayed the transition. */
    .studio-root[data-theme] .modal-shell .modal-sticky-subtabs .subtab-btn.is-active {
      transition:none;
      color:var(--rx-ink-accent); background:var(--rx-accent-soft); font-weight:620;
      box-shadow:inset 0 -2px var(--rx-ink-accent);
    }
    .studio-root .modal-sidebar .nav-item.is-active {
      background:var(--rx-accent-soft); box-shadow:inset 3px 0 var(--rx-ink-accent); font-weight:630;
    }
    .studio-root .modal-sidebar .nav-item.is-active .nav-label { color:var(--rx-fg-strong) }
    .studio-root .rx-search-hits .rx-search-hit.is-kb-active { box-shadow:inset 3px 0 var(--rx-ink-accent) }
    .studio-root .rx-search-hit-label, .studio-root .rx-search-hit-path { overflow-wrap:anywhere; white-space:normal }
    .studio-root .rx-search-hits .rx-search-hit { text-align:left; height:auto; min-width:0; align-items:flex-start }
    .studio-root .rx-lim-title { overflow-wrap:anywhere; min-width:0 }
    .studio-root .rx-lim-head { flex-wrap:wrap }
    .studio-root .rx-lim-acts button svg { width:14px; height:14px }
    .studio-root .rx-lim-head .rx-lim-acts { margin-left:auto }
    .studio-root :is(.rx-agent-popover,.rx-ctx-popover,.rx-ssh-popover,.rx-usage-pop) {
      overscroll-behavior:contain; scrollbar-width:thin; scrollbar-color:var(--rx-theme-border-strong,var(--rx-border-strong)) transparent;
    }
    .studio-root .rx-pop-title { font-size:13px; font-weight:650; color:var(--rx-theme-fg-strong,var(--rx-fg-strong)) }
    .studio-root .rx-pop-head-btn { white-space:nowrap; min-height:26px; border-radius:7px; background:var(--rx-theme-hover,var(--rx-hover)) }
    .studio-root .rx-pop-row-lbl > span:last-child { white-space:normal; overflow-wrap:anywhere; line-height:1.35 }
    .studio-root .rx-pop-row .rx-pop-pill { min-width:62px; min-height:26px; border-radius:8px; flex:none }
    .studio-root .rx-pop-row:focus-within, .studio-root .rx-ssh-pop-row:focus-within {
      background:var(--rx-theme-hover,var(--rx-hover))
    }
    .studio-root .rx-pop-toggles .rx-pop-group {
      margin:5px 8px 0; padding-top:7px; border-top:1px solid var(--rx-theme-border,var(--rx-border));
      font-size:11px; font-weight:600; color:var(--rx-theme-muted,var(--rx-muted));
    }
    .studio-root .rx-pop-row:has(.rx-pop-pill.is-on) .rx-pop-row-ico { color:var(--rx-app-accent,var(--rx-accent)); opacity:1 }
    .studio-root .rx-pop-row .rx-pop-pill.is-off {
      background:var(--rx-theme-hover,var(--rx-hover)); border-color:var(--rx-theme-border-strong,var(--rx-border-strong));
      color:var(--rx-theme-fg,var(--rx-fg))
    }

    .studio-root .med-status-badge { border-color:var(--rx-panel-edge); color:var(--rx-fg-strong) }

    .studio-root .med-tps-num { font-weight:660; letter-spacing:-.045em }
    .studio-root .med-peak-pill b { color:var(--rx-ink-accent) }
    .studio-root .med-other-win-row { border-radius:var(--rx-r-sm) }
    .studio-root .med-other-win-row:hover { background-color:var(--rx-accent-soft) }
    .studio-root :is(button,input,select,textarea,[tabindex]):focus-visible, .studio-root .theme-card:focus {
      outline:2px solid var(--rx-ink-accent); outline-offset:2px; scroll-margin-block:14px;
    }
    .studio-root .nav-list .nav-item:focus-visible, .studio-root .subtab-bar button:focus-visible { outline-offset:-3px }
    @media (prefers-reduced-motion:no-preference) and (hover:hover) {
      .studio-root .theme-card:hover { transform:translateY(-1px) }
      .studio-root .rx-seasons .subtab-btn:hover svg { transform:rotate(14deg) scale(1.09) }
    }
    @media (max-width:700px) {
      .studio-root .modal-title { font-size:16px }
      .studio-root .theme-card { padding:7px; gap:9px }
      .studio-root .modal-shell:not(.is-appearance-live) {
        width:calc((100vw - 16px) / var(--rx-studio-zoom)); max-width:100%;
        height:min(730px,calc((100vh - 16px) / var(--rx-studio-zoom)));
        max-height:calc((100vh - 16px) / var(--rx-studio-zoom));
      }
      .studio-root .modal-shell[data-studio-layout] .modal-sidebar {
        display:grid; grid-template-columns:auto minmax(0,1fr) auto auto;
        width:100%; min-width:0; gap:5px 9px; align-items:center;
        padding:8px 10px 6px; border-right:0; overflow:visible; z-index:4;
      }
      .studio-root .modal-shell .sidebar-brand { grid-column:1; padding:0; margin:0; border:0 }
      .studio-root .modal-shell .brand-ver, .studio-root .sidebar-presets-bar { display:none }
      .studio-root .modal-shell .rx-search-wrap { position:relative; min-width:0; grid-column:2 }
      .studio-root .modal-shell .rx-search-wrap [data-role="searchHits"]:not(:empty) {
        position:absolute; inset:100% auto auto 0; width:min(310px,68vw); z-index:5;
        background:var(--rx-shell-bg); border:1px solid var(--rx-border-strong);
        border-radius:var(--rx-r-sm); padding:3px; box-shadow:var(--rx-shadow);
      }
      .studio-root .modal-shell .rx-bridges { grid-column:3; padding:0 }
      .studio-root .modal-shell .rx-bridge { display:flex; align-items:center; gap:4px; padding:7px 6px }
      .studio-root .modal-shell .rx-bridge i { position:static }
      .studio-root .modal-shell .rx-bridge-row { gap:4px }
      .studio-root .modal-shell[data-studio-layout] .sidebar-foot {
        grid-column:4; grid-row:1; padding:0; margin:0; border:0; width:auto;
      }
      .studio-root .modal-shell[data-studio-layout] .sidebar-quick-actions { flex-direction:row }
      .studio-root .modal-shell[data-studio-layout] .nav-list {
        grid-row:2; grid-column:1/-1; width:100%; min-width:0; min-height:32px;
        align-items:center; padding:0; overflow:auto hidden; scrollbar-width:thin;
      }
      .studio-root .modal-shell[data-studio-layout] .nav-item { width:auto; min-width:0; flex:none; gap:5px; padding:6px; min-height:30px }
      .studio-root .modal-shell .nav-item.is-active::before { display:none }
      .studio-root .modal-shell .rx-bridge svg { display:none }
      .studio-root .modal-shell .modal-sub { display:none }
    }
    @media (forced-colors:active) {
      .studio-root :is(.theme-card.is-selected,.nav-item.is-active,.subtab-btn.is-active,.switch.is-on) { border:2px solid Highlight }
      .studio-root .rx-bridge.is-enabled i { background:Highlight; forced-color-adjust:none }
    }

    .studio-root .rx-edit { display:flex; flex-direction:column; gap:12px; min-width:0 }
    .rx-edit .rx-edit-status { display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; padding:13px 15px; border-top:1px solid var(--rx-border) }
    .rx-edit .rx-deps { display:flex; flex-wrap:wrap; gap:5px }
    .rx-edit .rx-edit-dep { border-radius:var(--rx-r-sm); border:1px solid var(--rx-border); padding:4px 7px; color:var(--rx-fg-strong); font-size:11px; font-weight:550; line-height:1.35; background:var(--rx-surface-2) }
    .rx-edit .rx-edit-dep[data-ready=no] { color:var(--rx-fg-strong); border-color:var(--rx-warning) }
    .rx-edit .rx-edit-dep[data-ready=yes] { border-color:color-mix(in srgb,var(--rx-success) 52%,var(--rx-border)) }
    .rx-edit button:focus-visible { outline:2px solid var(--rx-ink-accent); outline-offset:2px }
    .rx-edit .row-desc { overflow-wrap:anywhere }
    .rx-edit .rx-edit-status .row-desc { flex-basis:100% }
    .studio-root .card.rx-engine-card {
      background-image:none;
      border-color:var(--rx-border);
    }
    .rx-engine-card[data-engine="handset"] { --engine-color:#30bb87 }
    .rx-engine-card[data-engine="servers"] { --engine-color:#9673e8 }
    .rx-engine-card[data-engine="codex"] { --engine-color:#e09b3e }
    .rx-engine-card[data-engine="video-edit"] { --engine-color:#c06be8 }
    .rx-engine-icon {
      display:grid; place-items:center; width:38px; height:38px; border-radius:var(--rx-r-sm); flex:none;
      background:color-mix(in srgb,var(--engine-color,var(--rx-accent)) 14%,var(--rx-surface));
      border:1px solid color-mix(in srgb,var(--engine-color,var(--rx-accent)) 32%,transparent);
      color:color-mix(in srgb,var(--engine-color,var(--rx-accent)) 66%,var(--rx-fg-strong));
    }
    .rx-engine-card .switch:focus { outline:2px solid var(--rx-ink-accent); outline-offset:3px }
    .studio-root .rx-engine-card > .row-item > .row-info { flex:1; min-width:0 }
    .studio-root .rx-cap-details > summary { padding:11px 14px; font-size:12.5px; font-weight:600 }
    .studio-root .rx-cap-summary-main { display:flex; align-items:center; gap:8px; min-width:0 }
    .studio-root .rx-cap-summary-title { overflow-wrap:anywhere }
    .studio-root .rx-cap-count {
      display:inline-flex; align-items:center; justify-content:center; min-width:20px; height:18px;
      padding:0 6px; border-radius:999px; font-size:10.5px; font-weight:620;
      color:var(--rx-muted); background:var(--rx-surface-2); border:1px solid var(--rx-border);
      font-variant-numeric:tabular-nums; flex:none;
    }
    .studio-root .rx-cap-details .rx-details-body { padding:0; gap:0 }
    .studio-root .rx-cap-details .card { border:0; border-radius:0; background:transparent; box-shadow:none }
    .studio-root .rx-capabilities .card { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr)) }
    .studio-root .rx-capabilities .row-item { align-items:flex-start; border:0; border-top:1px solid var(--rx-border); padding:14px 15px }
    .studio-root .rx-cap-details .row-item:first-child,
    .studio-root .rx-cap-details .row-item:nth-child(2) { border-top:0 }
    .studio-root .rx-capabilities .row-item:nth-child(even) { border-left:1px solid var(--rx-border) }
    .studio-root .modal-shell.is-appearance-live .rx-capabilities .row-item:nth-child(even) { border-left:0 }
    @media (max-width: 720px) {
      .studio-root .rx-capabilities .row-item:nth-child(even) { border-left:0 }
      .studio-root .rx-cap-details .row-item:nth-child(2) { border-top:1px solid var(--rx-border) }
    }
    .studio-root .rx-capabilities .row-title { font-size:12px; line-height:1.35 }
    .studio-root .rx-capabilities .row-desc { font-size:11.5px }
    .studio-root .rx-cap-examples {
      display:flex; flex-direction:column; gap:5px; padding:12px 15px 14px;
      border-top:1px solid var(--rx-border);
      background:color-mix(in srgb, var(--rx-accent) 3.5%, transparent);
    }
    .studio-root .rx-cap-examples-title {
      font-size:11.5px; font-weight:620; color:var(--rx-fg-strong); margin-bottom:2px;
    }
    .studio-root .kpi-grid { background:transparent; border:0; gap:9px; border-radius:0 }
    .studio-root .kpi-grid .kpi-card { background:var(--rx-surface); border:1px solid var(--rx-panel-edge); border-radius:var(--rx-r-md); gap:5px }
    .studio-root .kpi-card:first-child { background:var(--rx-surface); border-color:var(--rx-panel-edge) }
    .studio-root .kpi-label { font-size:11px; font-weight:530; color:var(--rx-fg) }
    .studio-root .kpi-val { font-size:23px; letter-spacing:-.03em; font-weight:630 }
    .studio-root .kpi-unit { letter-spacing:0 }
    .studio-root .kpi-unit.is-accent { color:var(--rx-ink-accent) }
    .studio-root .modal-spark-box {
      position:relative; border-color:var(--rx-panel-edge); border-radius:var(--rx-r-sm);
      background-image:linear-gradient(to right, var(--rx-border) 1px, transparent 1px),linear-gradient(to bottom,var(--rx-border) 1px, transparent 1px);
      background-size:calc(100% / 12) 25%; background-position:-1px -1px;
    }
    .modal-spark-box:has(.spark-svg.is-idle)::after {
      content:attr(data-empty-label); position:absolute; inset:0; display:grid; place-items:center;
      padding-inline:12px; text-align:center; font-size:12px; color:var(--rx-muted); pointer-events:none;
    }
    .studio-root .quota-bar-track { height:6px; background:color-mix(in srgb,var(--rx-fg-strong) 10%,var(--rx-surface)) }
    .studio-root .quota-bar-fill { background-image:linear-gradient(to right, transparent, #ffffff30) }
    .studio-root .quota-fam-card, .studio-root .quota-strip { border-color:var(--rx-panel-edge); border-radius:var(--rx-r-md) }
    .studio-root .mini-pill .status-dot.is-live { box-shadow:0 0 0 3px var(--rx-accent-soft) }
    @media (max-width:700px) {
      .studio-root .kpi-grid { grid-template-columns:repeat(2,minmax(0,1fr)) }
      .studio-root .rx-engine-icon { display:none }
    }

    /* === Studio Window Customization: Scoped Accent, Density, Font, Header, Motion & Live Mini-Preview === */
    .studio-root[style*="--rx-studio-accent"] .modal-shell,
    .modal-shell[style*="--rx-studio-accent"] {
      --rx-accent: var(--rx-studio-accent);
      --rx-accent-soft: color-mix(in srgb, var(--rx-accent) 14%, transparent);
      --rx-accent-border: color-mix(in srgb, var(--rx-accent) 36%, transparent);
      --rx-ink-accent: color-mix(in srgb, var(--rx-accent) 64%, var(--rx-fg-strong));
    }
    .studio-root .modal-shell[data-studio-font="system"] {
      --rx-font-ui: -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", Inter, system-ui, sans-serif;
      font-family: var(--rx-font-ui);
    }
    .studio-root .modal-shell[data-studio-font="mono"] {
      --rx-font-ui: var(--rx-font-mono);
      font-family: var(--rx-font-ui);
    }
    .studio-root .modal-shell[data-studio-density="compact"]:not(.is-appearance-live) .modal-header { padding: 12px 18px 10px; }
    .studio-root .modal-shell[data-studio-density="compact"]:not(.is-appearance-live) .modal-body { padding: 12px 18px 18px; gap: 11px; }
    .studio-root .modal-shell[data-studio-density="compact"] .card > .row-item { padding: 8px 11px; }
    .studio-root .modal-shell[data-studio-density="compact"] .section-group { gap: 7px; }
    .studio-root .modal-shell[data-studio-density="compact"] .nav-item { padding: 5px 8px; }
    .studio-root .modal-shell[data-studio-density="spacious"]:not(.is-appearance-live) .modal-header { padding: 22px 30px 18px; }
    .studio-root .modal-shell[data-studio-density="spacious"]:not(.is-appearance-live) .modal-body { padding: 22px 30px 30px; gap: 22px; }
    .studio-root .modal-shell[data-studio-density="spacious"] .card > .row-item { padding: 14px 18px; }
    .studio-root .modal-shell[data-studio-density="spacious"] .section-group { gap: 12px; }
    .studio-root .modal-shell[data-studio-header="translucent"] .modal-header,
    .studio-root .modal-shell[data-studio-header="translucent"] .modal-sticky-subtabs {
      background: color-mix(in srgb, var(--rx-main-bg) 72%, transparent);
      backdrop-filter: blur(min(18px, var(--rx-studio-blur)));
      -webkit-backdrop-filter: blur(min(18px, var(--rx-studio-blur)));
    }
    .studio-root .modal-shell[data-studio-header="minimal"] .modal-header {
      background: transparent;
      border-bottom-color: transparent;
      padding-bottom: 6px;
    }
    .studio-root .modal-shell[data-studio-header="minimal"] .modal-sticky-subtabs {
      background: transparent;
    }
    .studio-root .modal-shell[data-studio-motion="reduced"],
    .studio-root .modal-shell[data-studio-motion="reduced"] *,
    .studio-root .modal-shell[data-studio-motion="reduced"] *::before,
    .studio-root .modal-shell[data-studio-motion="reduced"] *::after {
      animation-duration: 0.001ms !important;
      animation-delay: 0ms !important;
      transition-duration: 0.001ms !important;
      transition-delay: 0ms !important;
      scroll-behavior: auto !important;
    }
    .studio-root .rx-studio-preview {
      position: relative;
      padding: 14px 16px;
      border-radius: var(--rx-r-md);
      border: 1px solid var(--rx-border-strong);
      background:
        radial-gradient(circle at 18% 22%, color-mix(in srgb, var(--rx-accent) 22%, transparent), transparent 56%),
        radial-gradient(circle at 84% 78%, color-mix(in srgb, var(--rx-fg) 10%, transparent), transparent 54%),
        color-mix(in srgb, var(--rx-theme-bg) 88%, var(--rx-surface-2));
      overflow: hidden;
      min-height: 126px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .rx-studio-preview,
    .studio-root[data-studio-theme="claude-light"] .rx-studio-preview,
    .studio-root[data-studio-theme="antigravity-light"] .rx-studio-preview {
      background:
        radial-gradient(circle at 18% 22%, color-mix(in srgb, var(--rx-accent) 14%, transparent), transparent 56%),
        radial-gradient(circle at 84% 78%, rgba(15, 23, 42, 0.05), transparent 54%),
        color-mix(in srgb, #e6ebf2 55%, var(--rx-surface-2));
    }
    .studio-root .rx-studio-preview::before {
      content: "";
      position: absolute;
      inset: 0;
      background: rgba(5, 5, 7, var(--rx-prev-dim, 0.38));
      pointer-events: none;
    }
    .studio-root[data-theme="light"]:not([data-studio-theme="claude-dark"]) .rx-studio-preview::before,
    .studio-root[data-studio-theme="claude-light"] .rx-studio-preview::before,
    .studio-root[data-studio-theme="antigravity-light"] .rx-studio-preview::before {
      background: rgba(15, 23, 42, calc(var(--rx-prev-dim, 0.28) * 0.42));
    }
    .studio-root .rx-studio-preview-shell {
      position: relative;
      z-index: 1;
      width: 100%;
      max-width: 440px;
      height: 92px;
      display: flex;
      overflow: hidden;
      border-radius: min(var(--rx-studio-radius), 18px);
      border: 1px solid var(--rx-border-strong);
      background: var(--rx-shell-bg);
      box-shadow: 0 12px 28px -12px rgba(0, 0, 0, 0.42);
      font-family: inherit;
    }
    .studio-root .rx-studio-preview[data-studio-layout="topbar"] .rx-studio-preview-shell { flex-direction: column; }
    .studio-root .rx-studio-preview-nav {
      display: flex;
      flex-direction: column;
      gap: 5px;
      border-right: 1px solid var(--rx-border);
      flex-shrink: 0;
      overflow: hidden;
    }
    .studio-root .rx-studio-preview[data-studio-layout="rail"] .rx-studio-preview-nav {
      align-items: center;
    }
    .studio-root .rx-studio-preview[data-studio-layout="topbar"] .rx-studio-preview-nav {
      flex-direction: row;
      align-items: center;
      border-right: none;
      gap: 6px;
    }
    .studio-root .rx-studio-preview-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .studio-root .rx-studio-preview-bar {
      display: block;
      height: 5px;
      border-radius: 999px;
      width: 100%;
      flex-shrink: 0;
    }
    .studio-root .rx-studio-preview[data-studio-layout="rail"] .rx-studio-preview-bar {
      width: 8px;
      height: 5px;
    }
    .studio-root .rx-studio-preview[data-studio-layout="topbar"] .rx-studio-preview-bar {
      width: 28px;
      height: 5px;
    }
    .studio-root .rx-studio-preview-main {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .studio-root .rx-studio-preview-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-bottom: 4px;
      border-bottom: 1px solid var(--rx-border);
      flex-shrink: 0;
    }
    .studio-root .rx-studio-preview-head > span:first-child {
      display: block;
      width: 44%;
      height: 6px;
      border-radius: 999px;
    }
    .studio-root .rx-studio-preview-pill {
      display: block;
      width: 26px;
      height: 8px;
      border-radius: 999px;
      flex-shrink: 0;
    }
    .studio-root .rx-studio-preview-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      border: 1px solid color-mix(in srgb, var(--rx-border) 75%, transparent);
      min-height: 16px;
      flex: 1;
    }
    .studio-root .rx-studio-preview-card > i {
      display: block;
      height: 4.5px;
      width: 68%;
      border-radius: 999px;
      font-style: normal;
    }
    .studio-root .rx-studio-preview-card > b {
      display: block;
      width: 16px;
      height: 8px;
      border-radius: 999px;
      flex-shrink: 0;
    }
    .studio-root .rx-studio-preview-meta {
      position: absolute;
      right: 9px;
      bottom: 6px;
      z-index: 2;
      padding: 1.5px 6px;
      border-radius: 999px;
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.01em;
      color: var(--rx-fg-strong);
      background: color-mix(in srgb, var(--rx-surface) 84%, transparent);
      border: 1px solid var(--rx-border-strong);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      pointer-events: none;
    }

    @media (prefers-reduced-motion: reduce) {
      .studio-root,
      .studio-root *, .studio-root *::before, .studio-root *::after {
        animation-duration: 0.001ms !important;
        animation-delay: 0ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.001ms !important;
        transition-delay: 0ms !important;
        scroll-behavior: auto !important;
      }
    }
  `;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { buildStudioStyles };
}
