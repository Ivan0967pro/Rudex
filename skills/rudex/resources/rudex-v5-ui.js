"use strict";

/**
 * Rudex 5.0 UI Builders & Native Host Integrations (browser-safe, zero Node imports).
 * Styled strictly with studio-styles.js editorial primitives (.card, .row-item, .rx-details, .color-box).
 */

function rv5UiIcon(name, size) {
  if (typeof rv5IconSvg === "function") return rv5IconSvg(name, size);
  return "";
}

function rv5FontSelectOptions(selectedVal, group, systemFonts, isRu, allowInherit) {
  const fonts = typeof FONT_PRESETS !== "undefined" ? FONT_PRESETS : { ui: [], mono: [] };
  const primary = group === "mono" ? (fonts.mono || []) : (fonts.ui || []);
  const alt = group === "mono" ? (fonts.ui || []) : (fonts.mono || []);
  const opts = [];
  if (allowInherit) {
    opts.push(`<option value="inherit"${selectedVal === "inherit" ? " selected" : ""}>${isRu ? "Как интерфейс (авто)" : "Inherit UI font"}</option>`);
  }
  const seen = new Set();
  for (let i = 0; i < primary.length; i += 1) {
    const f = primary[i];
    if (!f || seen.has(f.id)) continue;
    seen.add(f.id);
    opts.push(`<option value="${rv5EscapeHtml(f.id)}"${selectedVal === f.id ? " selected" : ""}>${rv5EscapeHtml(isRu ? f.label : (f.labelEn || f.label))}</option>`);
  }
  if (allowInherit) {
    for (let i = 0; i < alt.length; i += 1) {
      const f = alt[i];
      if (!f || f.id === "system" || seen.has(f.id)) continue;
      seen.add(f.id);
      opts.push(`<option value="${rv5EscapeHtml(f.id)}"${selectedVal === f.id ? " selected" : ""}>${rv5EscapeHtml(isRu ? f.label : (f.labelEn || f.label))}</option>`);
    }
  }
  opts.push(`<option value="custom"${selectedVal === "custom" ? " selected" : ""}>${isRu ? "Свой системный шрифт…" : "Custom system font…"}</option>`);
  return opts.join("");
}

function rv5RenderSystemFontDatalist(systemFonts) {
  const list = Array.isArray(systemFonts) ? systemFonts : [];
  if (list.length === 0) return "";
  return `<datalist id="rudex-sys-fonts-list">${list.map((f) => `<option value="${rv5EscapeHtml(f)}"></option>`).join("")}</datalist>`;
}

/**
 * Detailed 4-slot typography section (Interface / My Input & Messages / Agent Replies & Thinking / Code).
 */
function rv5RenderDetailedTypographyHtml(draft, systemFonts, isRu, openDisclosures) {
  const openDisc = openDisclosures && typeof openDisclosures === "object" ? openDisclosures : {};
  const ty = (draft && draft.typography) || {};
  const customInput = (field, val) => `
    <input type="text" class="text-input" style="margin-top:5px" list="rudex-sys-fonts-list" data-app-field="typography.${field}" value="${rv5EscapeHtml(val || "")}" placeholder="${isRu ? "Например: Segoe UI, Cascadia Code, Arial…" : "e.g. Segoe UI, Cascadia Code, Arial…"}"/>
  `;
  return `
    ${rv5RenderSystemFontDatalist(systemFonts)}
    <details class="rx-details" data-disc="typoSlots"${openDisc.typoSlots ? " open" : ""}>
      <summary>${isRu ? "Раздельные шрифты по зонам (6 слотов)" : "Per-Zone Fonts (6 slots)"}</summary>
      <div class="rx-details-body">
        <div class="control-grid-2">
          <div class="section-group">
            <span class="section-label">${isRu ? "1. Интерфейс (меню, панель ввода)" : "1. Interface (menus, toolbar)"}</span>
            <select class="select-input" data-app-field="typography.uiFont">
              ${rv5FontSelectOptions(ty.uiFont || "system", "ui", systemFonts, isRu, false)}
            </select>
            ${ty.uiFont === "custom" ? customInput("uiFontCustom", ty.uiFontCustom) : ""}
          </div>
          <div class="slider-box">
            <div class="slider-head"><span>${isRu ? "Размер UI" : "UI Size"}</span><b class="num" data-live-app-val="typography.uiFontSize">${ty.uiFontSize >= 11 ? ty.uiFontSize + "px" : (isRu ? "Авто" : "Auto")}</b></div>
            <input type="range" class="range-input" min="10" max="20" step="1" data-app-field="typography.uiFontSize" value="${ty.uiFontSize >= 11 ? ty.uiFontSize : 10}"/>
          </div>
        </div>

        <div class="control-grid-2">
          <div class="section-group">
            <span class="section-label">${isRu ? "2. Твой текст (поле ввода)" : "2. Your Input Text"}</span>
            <select class="select-input" data-app-field="typography.inputFont">
              ${rv5FontSelectOptions(ty.inputFont || "inherit", "ui", systemFonts, isRu, true)}
            </select>
            ${ty.inputFont === "custom" ? customInput("inputFontCustom", ty.inputFontCustom) : ""}
          </div>
          <div class="slider-box">
            <div class="slider-head"><span>${isRu ? "Размер ввода" : "Input Size"}</span><b class="num" data-live-app-val="typography.inputFontSize">${ty.inputFontSize >= 12 ? ty.inputFontSize + "px" : (isRu ? "Как чат" : "Default")}</b></div>
            <input type="range" class="range-input" min="11" max="22" step="1" data-app-field="typography.inputFontSize" value="${ty.inputFontSize >= 12 ? ty.inputFontSize : 11}"/>
          </div>
        </div>

        <div class="control-grid-2">
          <div class="section-group">
            <span class="section-label">${isRu ? "3. Ответы агента" : "3. Agent Responses"}</span>
            <select class="select-input" data-app-field="typography.agentFont">
              ${rv5FontSelectOptions(ty.agentFont || "inherit", "ui", systemFonts, isRu, true)}
            </select>
            ${ty.agentFont === "custom" ? customInput("agentFontCustom", ty.agentFontCustom) : ""}
          </div>
          <div class="slider-box">
            <div class="slider-head"><span>${isRu ? "Размер агента" : "Agent Size"}</span><b class="num" data-live-app-val="typography.agentFontSize">${ty.agentFontSize >= 12 ? ty.agentFontSize + "px" : (isRu ? "Как чат" : "Default")}</b></div>
            <input type="range" class="range-input" min="11" max="22" step="1" data-app-field="typography.agentFontSize" value="${ty.agentFontSize >= 12 ? ty.agentFontSize : 11}"/>
          </div>
        </div>

        <div class="control-grid-2">
          <div class="section-group">
            <span class="section-label">${isRu ? "4. Мои сообщения (пузырь)" : "4. My Messages"}</span>
            <select class="select-input" data-app-field="typography.userMsgFont">
              ${rv5FontSelectOptions(ty.userMsgFont || "inherit", "ui", systemFonts, isRu, true)}
            </select>
            ${ty.userMsgFont === "custom" ? customInput("userMsgFontCustom", ty.userMsgFontCustom) : ""}
          </div>
          <div class="section-group">
            <span class="section-label">${isRu ? "5. Мысли агента" : "5. Agent Thoughts"}</span>
            <select class="select-input" data-app-field="typography.thinkingFont">
              ${rv5FontSelectOptions(ty.thinkingFont || "inherit", "ui", systemFonts, isRu, true)}
            </select>
            ${ty.thinkingFont === "custom" ? customInput("thinkingFontCustom", ty.thinkingFontCustom) : ""}
          </div>
        </div>

        <div class="control-grid-2">
          <div class="section-group">
            <span class="section-label">${isRu ? "6. Код и терминал" : "6. Code & Terminal"}</span>
            <select class="select-input" data-app-field="typography.monoFont">
              ${rv5FontSelectOptions(ty.monoFont || "system", "mono", systemFonts, isRu, false)}
            </select>
            ${ty.monoFont === "custom" ? customInput("monoFontCustom", ty.monoFontCustom) : ""}
          </div>
          <div class="slider-box">
            <div class="slider-head"><span>${isRu ? "Размер кода" : "Code Size"}</span><b class="num" data-live-app-val="typography.codeFontSize">${ty.codeFontSize >= 11 ? ty.codeFontSize + "px" : (isRu ? "Авто" : "Auto")}</b></div>
            <input type="range" class="range-input" min="10" max="20" step="1" data-app-field="typography.codeFontSize" value="${ty.codeFontSize >= 11 ? ty.codeFontSize : 10}"/>
          </div>
        </div>
      </div>
    </details>
  `;
}

/**
 * Block Border Clarity section (Airy / Crisp default / Contrast).
 */
function rv5RenderBorderPresetSectionHtml(draft, isRu) {
  const bp = draft && draft.borderPreset ? draft.borderPreset : "crisp";
  const presets = [
    { id: "airy", label: isRu ? "Воздушные" : "Airy" },
    { id: "crisp", label: isRu ? "Чёткие (рек.)" : "Crisp (default)" },
    { id: "contrast", label: isRu ? "Контрастные" : "Contrast" },
  ];
  return `
    <div class="section-group">
      <span class="section-label">${isRu ? "Чёткость границ и обводки блоков" : "Block Border Clarity & Outlines"}</span>
      <div class="subtab-bar is-segmented">
        ${presets.map((p) => `
          <button type="button" class="subtab-btn${bp === p.id ? " is-active" : ""}" data-action="set-border-preset" data-val="${p.id}">${rv5EscapeHtml(p.label)}</button>
        `).join("")}
      </div>
      <span class="row-desc">${isRu ? "Аккуратно отделяет сообщения, шаги агента, код и поле ввода для удобного чтения." : "Cleanly frames messages, steps, code blocks and composer for effortless scanning."}</span>
    </div>
  `;
}

/**
 * Element Constructor & Custom Renaming subtab (Picker + Zone Map + Overrides + Labels).
 */
function rv5RenderElementsBuilderHtml(ctx) {
  const { draft, customLabels, isRu, pickerActive, newLabelMatch, newLabelText, hiddenElementsHtml, pendingConfirmKey } = ctx;
  const overrides = Array.isArray(draft && draft.elementOverrides) ? draft.elementOverrides : [];
  const labels = Array.isArray(customLabels) ? customLabels : [];
  const paused = Boolean(draft && draft.overridesPaused);
  const confirmClearOv = pendingConfirmKey === "clear-all-overrides";

  return `
    <div class="section-group">
      <div class="card">
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Прицел и выделение области" : "Live Element & Region Picker"}</span>
            <span class="row-desc">${isRu ? "Клик — 1 элемент, протяжка рамкой — сразу несколько окон синхронно. Настройка положения, размеров, цветов, прозрачности и скрытия." : "Click 1 element or drag a box to edit multiple windows synchronously — position, size, colors, opacity and visibility."}</span>
          </div>
          <div style="display:flex;gap:5px;flex-shrink:0">
            <button type="button" class="btn btn-sm btn-primary" data-action="start-element-picker">${pickerActive ? (isRu ? "Стоп" : "Stop") : `${rv5UiIcon("crosshair", 12)}<span>${isRu ? "Выбрать" : "Pick"}</span>`}</button>
            <button type="button" class="btn btn-sm" data-action="start-region-picker" title="${isRu ? "Выделить область рамкой (сразу 2+ окна)" : "Drag region to select 2+ windows"}">▢ ${isRu ? "Область" : "Region"}</button>
          </div>
        </div>
        ${overrides.length > 0 ? `
          <div class="row-item">
            <span class="row-desc">${isRu ? "Временно отключить правки элементов (Ctrl+Alt+Shift+R)" : "Temporarily pause all element overrides"}</span>
            <button type="button" class="btn btn-sm${paused ? " btn-primary" : ""}" data-action="toggle-overrides-paused">${paused ? (isRu ? "Возобновить" : "Resume") : (isRu ? "Пауза" : "Pause")}</button>
          </div>
        ` : ""}
      </div>
    </div>

    ${hiddenElementsHtml || ""}

    <div class="section-group">
      <span class="section-label">${isRu ? "Быстрая настройка по зонам" : "Quick Edit by Zone"}</span>
      <div class="rx-zone-grid">
        ${RUDEX_UI_ZONES.map((z) => {
          const hasOv = overrides.some((o) => o.zone === z.id || o.selector === z.selector);
          return `
            <button type="button" class="rx-zone-btn${hasOv ? " is-active" : ""}" data-action="edit-ui-zone" data-zone-id="${rv5EscapeHtml(z.id)}">
              <span>${rv5EscapeHtml(isRu ? z.nameRu : z.nameEn)}</span>
              <span style="opacity:.55;font-size:11px">${hasOv ? "●" : "→"}</span>
            </button>
          `;
        }).join("")}
      </div>
    </div>

    <div class="section-group">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <span class="section-label">${isRu ? `Мои правки стилей (${overrides.length})` : `Style Overrides (${overrides.length})`}</span>
        ${overrides.length > 0 ? (confirmClearOv
          ? `<span class="rx-inline-confirm-row"><button type="button" class="btn btn-sm btn-danger" data-action="clear-all-overrides" data-confirmed="1">${isRu ? "Точно сбросить" : "Confirm clear"}</button><button type="button" class="btn btn-sm btn-ghost" data-action="cancel-inline-confirm">${isRu ? "Отмена" : "Cancel"}</button></span>`
          : `<button type="button" class="btn btn-sm btn-ghost" data-action="clear-all-overrides">${isRu ? "Сбросить все" : "Clear all"}</button>`) : ""}
      </div>
      ${overrides.length === 0
        ? `<div class="empty-msg">${isRu ? "Пока нет правок. Нажмите «Выбрать» или выберите любую зону выше." : "No overrides yet. Click Pick or select a zone above."}</div>`
        : `<div class="card">${overrides.map((ov) => `
            <div class="row-item">
              <div class="row-info" style="min-width:0">
                <span class="row-title">${rv5EscapeHtml(ov.name || ov.selector)}</span>
                <span class="row-desc" style="font-family:var(--rx-font-mono);font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${rv5EscapeHtml(ov.selector)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:4px;flex-shrink:0">
                <button type="button" class="btn btn-sm" data-action="toggle-override-item" data-id="${rv5EscapeHtml(ov.id)}" title="${ov.enabled !== false ? (isRu ? "Скрыть правку" : "Disable") : (isRu ? "Включить правку" : "Enable")}">${rv5UiIcon(ov.enabled !== false ? "eye" : "eyeOff", 12)}</button>
                <button type="button" class="btn btn-sm" data-action="edit-override-item" data-id="${rv5EscapeHtml(ov.id)}" title="${isRu ? "Редактировать" : "Edit"}">${rv5UiIcon("edit", 12)}</button>
                <button type="button" class="btn btn-sm" data-action="delete-override-item" data-id="${rv5EscapeHtml(ov.id)}" title="${isRu ? "Удалить" : "Delete"}">${rv5UiIcon("close", 12)}</button>
              </div>
            </div>
          `).join("")}</div>`
      }
    </div>

    <div class="section-group">
      <span class="section-label">${isRu ? `Переименование элементов (${labels.length})` : `Custom Element Labels (${labels.length})`}</span>
      <div class="card card-pad" style="display:flex;flex-direction:column;gap:8px">
        <div class="control-grid-2">
          <input type="text" class="text-input" data-role="newLabelMatch" value="${rv5EscapeHtml(newLabelMatch || "")}" placeholder="${isRu ? "Было (напр. Новый чат)" : "Original (e.g. New chat)"}"/>
          <input type="text" class="text-input" data-role="newLabelText" value="${rv5EscapeHtml(newLabelText || "")}" placeholder="${isRu ? "Станет (напр. Новая задача)" : "New label"}"/>
        </div>
        <div style="display:flex;justify-content:flex-end">
          <button type="button" class="btn btn-sm btn-primary" data-action="add-custom-label">${isRu ? "+ Переименовать" : "+ Add Rename"}</button>
        </div>
        ${labels.length > 0 ? labels.map((lb) => `
          <div class="row-item" style="padding:7px 0">
            <span class="row-title" style="font-size:12px"><b>${rv5EscapeHtml(lb.match)}</b> → ${rv5EscapeHtml(lb.label)}</span>
            <div style="display:flex;gap:4px">
              <button type="button" class="btn btn-sm" data-action="toggle-custom-label" data-id="${rv5EscapeHtml(lb.id)}" title="${lb.enabled !== false ? (isRu ? "Отключить" : "Disable") : (isRu ? "Включить" : "Enable")}">${rv5UiIcon(lb.enabled !== false ? "check" : "eyeOff", 12)}</button>
              <button type="button" class="btn btn-sm" data-action="delete-custom-label" data-id="${rv5EscapeHtml(lb.id)}" title="${isRu ? "Удалить" : "Delete"}">${rv5UiIcon("close", 12)}</button>
            </div>
          </div>
        `).join("") : ""}
      </div>
    </div>
  `;
}

/**
 * Floating Mini-Inspector Card when an element is selected in Live Picker or Zone Map.
 */
function rv5BuildElementInspectorHtml(sel, draft, customLabels, systemFonts, isRu, opts) {
  if (!sel || !sel.selector) return "";
  const drawerOpen = Boolean(opts && opts.drawerOpen);
  const ovs = Array.isArray(draft && draft.elementOverrides) ? draft.elementOverrides : [];
  const existing = ovs.find((o) => o.id === sel.overrideId || o.selector === sel.selector) || {
    id: sel.overrideId || ("ov-" + Date.now()),
    name: sel.name || sel.selector,
    selector: sel.selector,
    zone: sel.zone || "",
    scope: sel.scope || "exact",
    enabled: true,
    styles: {},
  };
  const st = existing.styles || {};
  const cmp = sel.computed && typeof sel.computed === "object" ? sel.computed : {};
  const origTrimLow = sel.renameable && sel.origText ? String(sel.origText).trim().toLowerCase() : "";
  const existingLabel = origTrimLow
    ? (customLabels || []).find((l) => l && typeof l.match === "string" && l.match.trim().toLowerCase() === origTrimLow)
    : null;

  const isCustomNum = (prop, allowZero, allowNeg) => {
    let v = st[prop];
    if ((prop === "paddingY" || prop === "paddingX") && (v === "" || v === null || v === undefined || Number(v) < 0)) {
      v = st.padding;
    }
    if (v === "" || v === null || v === undefined) return false;
    const n = Number(v);
    if (!Number.isFinite(n)) return false;
    if (allowNeg) return n !== 0;
    return allowZero ? n >= 0 : n > 0;
  };
  const numSlider = (prop, label, unit, min, max, fallbackDef, allowZero, allowNeg, stepVal) => {
    const step = stepVal || 1;
    const isFloat = step < 1;
    const fmt = (n) => (isFloat ? Math.round(Number(n) * 100) / 100 : Math.round(Number(n)));
    const custom = isCustomNum(prop, allowZero, allowNeg);
    let rawCmp = cmp[prop];
    if ((prop === "paddingY" || prop === "paddingX") && !Number.isFinite(Number(rawCmp))) {
      rawCmp = cmp.padding;
    }
    const baseVal = Number.isFinite(Number(rawCmp)) ? fmt(rawCmp) : fallbackDef;
    let effectiveVal = st[prop];
    if ((prop === "paddingY" || prop === "paddingX") && (effectiveVal === "" || effectiveVal === null || effectiveVal === undefined || Number(effectiveVal) < 0)) {
      effectiveVal = st.padding;
    }
    const val = custom ? fmt(effectiveVal) : baseVal;
    const clampedRange = Math.max(min, Math.min(max, val));
    return `
      <div class="rx-insp-slider-item${custom ? " is-custom" : ""}" data-insp-wrap="${prop}">
        <div class="rx-insp-slider-head">
          <span>${rv5EscapeHtml(label)}</span>
          <div style="display:flex;align-items:center;gap:4px">
            <span class="rx-insp-hex" data-insp-badge="${prop}">${custom ? (isRu ? "изменено" : "custom") : (isRu ? `сейчас ${baseVal}${unit}` : `now ${baseVal}${unit}`)}</span>
            ${custom ? `<button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-clear-style" data-prop="${prop}" title="${isRu ? "Сбросить по умолчанию" : "Reset to default"}">↺</button>` : ""}
          </div>
        </div>
        <div class="rx-insp-slider-row">
          <input type="range" class="range-input" min="${min}" max="${max}" step="${step}" data-insp-range="${prop}" value="${clampedRange}"/>
          <input type="number" class="text-input rx-insp-num" min="${min}" max="${max}" step="${step}" data-insp-num="${prop}" value="${val}"/>
          <span class="rx-insp-unit">${unit}</span>
        </div>
      </div>
    `;
  };

  const curColor = st.color || cmp.color || "#faf9f5";
  const curBg = st.bgColor || cmp.bgColor || "#262624";
  const curBorder = st.borderColor || cmp.borderColor || "#d97757";
  const hasBgOpVal = st.bgOpacity !== "" && st.bgOpacity !== null && st.bgOpacity !== undefined && Number.isFinite(Number(st.bgOpacity));
  const hasCustomBgOp = hasBgOpVal && Number(st.bgOpacity) < 100;
  const curBgOp = (st.bgColor || hasCustomBgOp) && hasBgOpVal
    ? Math.round(Number(st.bgOpacity))
    : (Number.isFinite(Number(cmp.bgOpacity)) ? Math.round(Number(cmp.bgOpacity)) : 100);
  const hasAnyOverride = ovs.some((o) => o.id === existing.id || o.selector === sel.selector) || Boolean(existingLabel);
  const groupTargets = Array.isArray(sel.groupTargets) ? sel.groupTargets : [];
  const isGroup = groupTargets.length >= 2;
  const matchCount = Number.isFinite(Number(sel.matchCount)) && Number(sel.matchCount) > 0 ? Math.round(Number(sel.matchCount)) : (isGroup ? groupTargets.length : 1);
  const canParent = !isGroup && Boolean(sel.canSelectParent);
  const canChild = !isGroup && Boolean(sel.canSelectChild);
  const nudgeStep = [1, 4, 16, 40].includes(Number(opts && opts.nudgeStep)) ? Number(opts.nudgeStep) : 4;
  const dragMoveActive = Boolean(opts && opts.dragMoveActive);
  const curAlign = st.align === "left" || st.align === "center" || st.align === "right" ? st.align : "";
  const warnMultiExact = !isGroup && sel.scope === "exact" && matchCount > 1;
  const matchBadgeText = isGroup
    ? (isRu ? `Синхронно: ${groupTargets.length}` : `Sync: ${groupTargets.length}`)
    : (isRu ? `${matchCount} эл.` : `${matchCount} match${matchCount === 1 ? "" : "es"}`);

  const openDisc = opts && opts.openDisclosures && typeof opts.openDisclosures === "object" ? opts.openDisclosures : {};
  const isCtxTarget = Boolean(
    sel.zone === "context-trigger" ||
    sel.zone === "context-popover" ||
    /context-usage|model-quota|quota-progress/.test(String(sel.selector || ""))
  );
  const hasCtxColorOv = Boolean(st.accentColor || st.barColor || st.barSecondaryColor || st.barTrackColor || st.ringColor);
  const inspColorsOpen = openDisc.inspColors !== false;
  const inspGlassCtxOpen = openDisc.inspGlassCtx !== undefined ? Boolean(openDisc.inspGlassCtx) : (isCtxTarget || hasCtxColorOv);
  const inspLayoutOpen = Boolean(openDisc.inspLayout || dragMoveActive);
  const inspTypoOpen = Boolean(openDisc.inspTypo);
  const curShadow = st.shadow === "none" || st.shadow === "soft" || st.shadow === "medium" || st.shadow === "deep" ? st.shadow : "";
  const colorBoxRow = (prop, label, fallbackHex) => {
    const val = st[prop] || fallbackHex;
    return `
      <div class="color-box">
        <span>${rv5EscapeHtml(label)}</span>
        <div class="rx-color-row">
          <input type="color" class="color-input" data-insp-style="${prop}" value="${rv5EscapeHtml(val)}"/>
          <input type="text" class="text-input rx-insp-hex-input" data-insp-hex-input="${prop}" value="${rv5EscapeHtml(st[prop] || "")}" placeholder="${rv5EscapeHtml(fallbackHex)}" maxlength="9" spellcheck="false" autocomplete="off"/>
          ${st[prop] ? `<button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-clear-style" data-prop="${prop}" title="${isRu ? "Сбросить цвет" : "Reset color"}">↺</button>` : ""}
        </div>
      </div>
    `;
  };

  const flippedLeft = Boolean(opts && opts.flippedLeft);
  const customLeft = opts && typeof opts.customLeft === "number" && Number.isFinite(opts.customLeft) ? Math.round(opts.customLeft) : null;
  const customTop = opts && typeof opts.customTop === "number" && Number.isFinite(opts.customTop) ? Math.round(opts.customTop) : null;
  const hasCustomPos = customLeft !== null && customTop !== null;
  const cardStyle = hasCustomPos ? ` style="left:${customLeft}px;top:${customTop}px;right:auto"` : "";

  return `
    <div class="rx-inspector-card${drawerOpen && !hasCustomPos && !flippedLeft ? " is-drawer-open" : ""}${flippedLeft && !hasCustomPos ? " is-flipped-left" : ""}${hasCustomPos ? " is-custom-pos" : ""}" data-role="elementInspectorCard"${drawerOpen ? ' data-inspector-drawer-open="1"' : ""}${cardStyle}>
      <div class="rx-insp-header-drag" data-inspector-drag-handle="1" style="display:flex;align-items:center;justify-content:space-between;gap:8px" title="${isRu ? "Перетащите за заголовок, чтобы сдвинуть карточку" : "Drag header to reposition inspector"}">
        <div style="flex:1 1 auto;min-width:0">
          <div style="display:flex;align-items:center;gap:6px;min-width:0">
            <div style="font-weight:650;font-size:13px;color:var(--rx-fg-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${rv5EscapeHtml(existing.name || sel.name)}</div>
            <span class="rx-insp-match-badge${warnMultiExact ? " is-warn" : ""}" data-role="inspectorMatchBadge" style="flex-shrink:0">${rv5EscapeHtml(matchBadgeText)}</span>
          </div>
          <div style="font-size:10.5px;color:var(--rx-muted);font-family:var(--rx-font-mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${rv5EscapeHtml(sel.selector)}">${rv5EscapeHtml(sel.selector)}</div>
        </div>
        <div style="display:flex;align-items:center;gap:3px;flex-shrink:0">
          <button type="button" class="btn btn-sm btn-ghost rx-insp-tree-btn" data-action="inspector-flip-side" title="${isRu ? "Перекинуть влево / вправо" : "Flip left / right"}">⇄</button>
          <button type="button" class="btn btn-sm btn-ghost rx-insp-tree-btn" data-action="inspector-select-parent"${canParent ? "" : " disabled"} title="${isRu ? "Родительский блок (шире)" : "Select parent block"}">↑</button>
          <button type="button" class="btn btn-sm btn-ghost rx-insp-tree-btn" data-action="inspector-select-child"${canChild ? "" : " disabled"} title="${isRu ? "Вложенный элемент (уже)" : "Return to child element"}">↓</button>
          <button type="button" class="btn btn-sm btn-ghost rx-insp-tree-btn" data-action="inspector-add-element" title="${isRu ? "Добавить ещё элемент (синхронная настройка)" : "Add element to sync group"}">+</button>
          <button type="button" class="btn btn-sm btn-ghost rx-insp-tree-btn" data-action="start-region-picker" title="${isRu ? "Выделить область рамкой (2+ окна сразу)" : "Drag region to select multiple windows"}">▢</button>
          <button type="button" class="btn btn-sm btn-ghost" data-action="start-element-picker" title="${isRu ? "Выбрать другой элемент" : "Pick another element"}">${rv5UiIcon("crosshair", 12)}</button>
          <button type="button" class="icon-btn" data-action="close-element-inspector" title="${isRu ? "Закрыть" : "Close"}">${rv5UiIcon("close", 13)}</button>
        </div>
      </div>

      ${isGroup ? `
        <div class="rx-insp-group-bar" data-role="inspectorGroupBar">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <span class="rx-insp-sec-title" style="margin:0">${isRu ? "Выбранная область (синхронно)" : "Selected group (synced)"}</span>
            <button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-add-element">+ ${isRu ? "Добавить" : "Add"}</button>
          </div>
          <div class="rx-insp-group-chips">
            ${groupTargets.map((gt, gi) => `
              <span class="rx-insp-chip" title="${rv5EscapeHtml(gt.selector || "")}">
                <span class="rx-insp-chip-lbl">${gi + 1}. ${rv5EscapeHtml(gt.name || gt.selector || "")}</span>
                <button type="button" class="rx-insp-chip-x" data-action="inspector-remove-group-target" data-idx="${gi}" title="${isRu ? "Убрать из группы" : "Remove from group"}">×</button>
              </span>
            `).join("")}
          </div>
        </div>
      ` : ""}

      ${!isGroup && sel.canToggleScope ? `
        <div class="subtab-bar is-segmented">
          <button type="button" class="subtab-btn${sel.scope !== "similar" ? " is-active" : ""}" data-action="inspector-set-scope" data-val="exact">${isRu ? "Этот элемент" : "This element"}</button>
          <button type="button" class="subtab-btn${sel.scope === "similar" ? " is-active" : ""}" data-action="inspector-set-scope" data-val="similar">${isRu ? "Все похожие" : "All similar"}</button>
        </div>
      ` : ""}

      ${sel.renameable && sel.origText ? `
        <div class="section-group">
          <span class="section-label">${isRu ? "Переименовать" : "Rename Label"}</span>
          <div style="display:flex;gap:6px">
            <input type="text" class="text-input" data-role="inspectorRenameInput" value="${rv5EscapeHtml(existingLabel ? existingLabel.label : (sel.currentText || sel.origText))}" placeholder="${rv5EscapeHtml(sel.origText)}"/>
            <button type="button" class="btn btn-sm btn-primary" data-action="inspector-save-rename">${isRu ? "Ок" : "Set"}</button>
            ${existingLabel ? `<button type="button" class="btn btn-sm btn-ghost" data-action="inspector-clear-rename" title="${isRu ? "Вернуть исходное название" : "Restore original label"}">↺</button>` : ""}
          </div>
        </div>
      ` : ""}

      <details class="rx-details" data-disc="inspColors"${inspColorsOpen ? " open" : ""}>
        <summary>${isRu ? "Цвета, форма и видимость" : "Colors, Shape & Visibility"}</summary>
        <div class="rx-details-body">
          <div class="control-grid-2">
            <div class="color-box">
              <span>${isRu ? "Текст" : "Text"}</span>
              <div class="rx-color-row">
                <input type="color" class="color-input" data-insp-style="color" value="${rv5EscapeHtml(curColor)}"/>
                <input type="text" class="text-input rx-insp-hex-input" data-insp-hex-input="color" value="${rv5EscapeHtml(curColor)}" placeholder="#rrggbb" maxlength="9" spellcheck="false" autocomplete="off"/>
                ${st.color ? `<button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-clear-style" data-prop="color" title="${isRu ? "Сбросить цвет" : "Reset color"}">↺</button>` : ""}
              </div>
            </div>
            <div class="color-box">
              <span>${isRu ? "Фон" : "Background"}</span>
              <div class="rx-color-row">
                <input type="color" class="color-input" data-insp-style="bgColor" value="${rv5EscapeHtml(curBg)}"/>
                <input type="text" class="text-input rx-insp-hex-input" data-insp-hex-input="bgColor" value="${rv5EscapeHtml(curBg)}" placeholder="#rrggbb" maxlength="9" spellcheck="false" autocomplete="off"/>
                ${st.bgColor ? `<button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-clear-style" data-prop="bgColor" title="${isRu ? "Сбросить фон" : "Reset bg"}">↺</button>` : ""}
              </div>
            </div>
          </div>

          <div class="color-box">
            <span>${isRu ? "Цвет рамки" : "Border Color"}</span>
            <div class="rx-color-row">
              <input type="color" class="color-input" data-insp-style="borderColor" value="${rv5EscapeHtml(curBorder)}"/>
              <input type="text" class="text-input rx-insp-hex-input" data-insp-hex-input="borderColor" value="${rv5EscapeHtml(curBorder)}" placeholder="#rrggbb" maxlength="9" spellcheck="false" autocomplete="off"/>
              ${st.borderColor ? `<button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-clear-style" data-prop="borderColor" title="${isRu ? "Сбросить цвет рамки" : "Reset border color"}">↺</button>` : ""}
            </div>
          </div>

          <div class="rx-insp-slider-item${st.bgColor || hasCustomBgOp ? " is-custom" : ""}" data-insp-wrap="bgOpacity">
            <div class="rx-insp-slider-head">
              <span>${isRu ? "Прозрачность фона (без иконок)" : "Background Opacity (keep icons)"}</span>
              <div style="display:flex;align-items:center;gap:4px">
                <span class="rx-insp-hex" data-insp-badge="bgOpacity">${curBgOp}%</span>
                ${hasCustomBgOp ? `<button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-clear-style" data-prop="bgOpacity" title="${isRu ? "Сбросить прозрачность фона" : "Reset background opacity"}">↺</button>` : ""}
              </div>
            </div>
            <div class="rx-insp-slider-row">
              <input type="range" class="range-input" min="0" max="100" step="1" data-insp-range="bgOpacity" value="${curBgOp}"/>
              <input type="number" class="text-input rx-insp-num" min="0" max="100" step="1" data-insp-num="bgOpacity" value="${curBgOp}"/>
              <span class="rx-insp-unit">%</span>
            </div>
          </div>

          <div class="rx-insp-slider-grid">
            ${numSlider("borderRadius", isRu ? "Скругление" : "Radius", "px", 0, 48, 8, true)}
            ${numSlider("borderWidth", isRu ? "Рамка" : "Border", "px", 0, 6, 1, true)}
            ${numSlider("backdropBlur", isRu ? "Размытие (Blur)" : "Backdrop Blur", "px", 0, 40, 0, true)}
            ${numSlider("scale", isRu ? "Масштаб" : "Scale", "×", 0.75, 1.35, 1, false, false, 0.05)}
          </div>
          ${numSlider("opacity", isRu ? "Непрозрачность (весь элемент)" : "Element Opacity (all)", "%", 0, 100, 100, true)}

          <div class="section-group">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <span class="section-label">${isRu ? "Тень (Shadow)" : "Drop Shadow"}</span>
              ${curShadow ? `<button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-clear-style" data-prop="shadow" title="${isRu ? "Сбросить тень" : "Reset shadow"}">↺</button>` : ""}
            </div>
            <div class="subtab-bar is-segmented">
              <button type="button" class="subtab-btn${curShadow === "" ? " is-active" : ""}" data-action="inspector-set-shadow" data-val="">${isRu ? "Авто" : "Auto"}</button>
              <button type="button" class="subtab-btn${curShadow === "none" ? " is-active" : ""}" data-action="inspector-set-shadow" data-val="none">${isRu ? "Нет" : "None"}</button>
              <button type="button" class="subtab-btn${curShadow === "soft" ? " is-active" : ""}" data-action="inspector-set-shadow" data-val="soft">${isRu ? "Мягк." : "Soft"}</button>
              <button type="button" class="subtab-btn${curShadow === "medium" ? " is-active" : ""}" data-action="inspector-set-shadow" data-val="medium">${isRu ? "Средн." : "Med"}</button>
              <button type="button" class="subtab-btn${curShadow === "deep" ? " is-active" : ""}" data-action="inspector-set-shadow" data-val="deep">${isRu ? "Глуб." : "Deep"}</button>
            </div>
          </div>

          <div class="card">
            <div class="row-item">
              <span class="row-title">${isRu ? "Скрыть элемент" : "Hide element"}</span>
              <button type="button" class="switch${st.hidden ? " is-on" : ""}" role="switch" aria-checked="${st.hidden ? "true" : "false"}" data-action="inspector-toggle-hidden" aria-label="${rv5EscapeHtml(isRu ? "Скрыть элемент" : "Hide element")}"><span class="switch-thumb"></span></button>
            </div>
          </div>
        </div>
      </details>

      <details class="rx-details" data-disc="inspGlassCtx"${inspGlassCtxOpen ? " open" : ""}>
        <summary>${isRu ? "Акцент, шкалы и кольца (Контекст / Квоты)" : "Accent, Bars & Rings (Context / Quota)"}</summary>
        <div class="rx-details-body">
          ${colorBoxRow("accentColor", isRu ? "Акцент / фокус" : "Accent / Focus", "#2f71e3")}
          ${colorBoxRow("ringColor", isRu ? "Кольцо прогресса (SVG)" : "Progress Ring (SVG)", "#4ade80")}
          <div class="control-grid-2">
            ${colorBoxRow("barColor", isRu ? "Шкала: инструкции" : "Bar: Instructions", "#e4e4e7")}
            ${colorBoxRow("barSecondaryColor", isRu ? "Шкала: чат" : "Bar: Chat", "#71717a")}
          </div>
          ${colorBoxRow("barTrackColor", isRu ? "Трек шкалы (фон)" : "Bar Track", "#27272a")}
        </div>
      </details>

      <details class="rx-details" data-disc="inspLayout"${inspLayoutOpen ? " open" : ""}>
        <summary>${isRu ? "Позиция и размер" : "Position & Dimensions"}</summary>
        <div class="rx-details-body">
          <div class="rx-insp-pos-box" data-role="inspectorPositionBox">
            <div class="rx-insp-pos-top">
              <div class="rx-insp-dpad" aria-label="${isRu ? "Сдвиг элемента" : "Move element"}">
                <span></span>
                <button type="button" class="rx-insp-dpad-btn" data-action="inspector-nudge-offset" data-axis="offsetY" data-delta="${-nudgeStep}" title="${isRu ? `Поднять вверх на ${nudgeStep}px` : `Move up ${nudgeStep}px`}">↑</button>
                <span></span>
                <button type="button" class="rx-insp-dpad-btn" data-action="inspector-nudge-offset" data-axis="offsetX" data-delta="${-nudgeStep}" title="${isRu ? `Сдвинуть влево на ${nudgeStep}px` : `Move left ${nudgeStep}px`}">←</button>
                <button type="button" class="rx-insp-dpad-btn is-zero" data-action="inspector-nudge-offset" data-axis="reset" data-delta="0" title="${isRu ? "Вернуть на место (0, 0)" : "Reset position (0, 0)"}">0</button>
                <button type="button" class="rx-insp-dpad-btn" data-action="inspector-nudge-offset" data-axis="offsetX" data-delta="${nudgeStep}" title="${isRu ? `Сдвинуть вправо на ${nudgeStep}px` : `Move right ${nudgeStep}px`}">→</button>
                <span></span>
                <button type="button" class="rx-insp-dpad-btn" data-action="inspector-nudge-offset" data-axis="offsetY" data-delta="${nudgeStep}" title="${isRu ? `Опустить вниз на ${nudgeStep}px` : `Move down ${nudgeStep}px`}">↓</button>
                <span></span>
              </div>
              <div class="rx-insp-pos-meta">
                <span style="font-size:10.5px;color:var(--rx-muted)">${isRu ? "Шаг сдвига:" : "Move step:"}</span>
                <div class="rx-insp-step-pills">
                  ${[1, 4, 16, 40].map((sp) => `<button type="button" class="rx-insp-step-pill${nudgeStep === sp ? " is-active" : ""}" data-action="inspector-set-nudge-step" data-val="${sp}">${sp}px</button>`).join("")}
                </div>
                <button type="button" class="btn btn-sm rx-insp-drag-btn${dragMoveActive ? " is-active" : ""}" data-action="inspector-toggle-drag-move">${dragMoveActive ? (isRu ? "Перетаскивание активно (Esc — стоп)" : "Dragging active (Esc to stop)") : (isRu ? "Двигать мышкой на экране" : "Drag on screen")}</button>
              </div>
            </div>
            <div class="rx-insp-slider-grid">
              ${numSlider("offsetX", isRu ? "Влево / Вправо (X)" : "Left / Right (X)", "px", -800, 800, 0, true, true)}
              ${numSlider("offsetY", isRu ? "Вверх / Вниз (Y)" : "Up / Down (Y)", "px", -800, 800, 0, true, true)}
            </div>
            <div class="subtab-bar is-segmented" data-role="inspectorAlignBar">
              <button type="button" class="subtab-btn${!curAlign ? " is-active" : ""}" data-action="inspector-set-align" data-val="">${isRu ? "Авто" : "Auto"}</button>
              <button type="button" class="subtab-btn${curAlign === "left" ? " is-active" : ""}" data-action="inspector-set-align" data-val="left">${isRu ? "Слева" : "Left"}</button>
              <button type="button" class="subtab-btn${curAlign === "center" ? " is-active" : ""}" data-action="inspector-set-align" data-val="center">${isRu ? "Центр" : "Center"}</button>
              <button type="button" class="subtab-btn${curAlign === "right" ? " is-active" : ""}" data-action="inspector-set-align" data-val="right">${isRu ? "Справа" : "Right"}</button>
            </div>
          </div>
          <div class="rx-insp-slider-grid">
            ${numSlider("width", isRu ? "Ширина" : "Width", "px", 24, 1600, 320, false)}
            ${numSlider("minHeight", isRu ? "Мин. высота" : "Min Height", "px", 16, 600, 36, false)}
          </div>
        </div>
      </details>

      <details class="rx-details" data-disc="inspTypo"${inspTypoOpen ? " open" : ""}>
        <summary>${isRu ? "Шрифт и отступы" : "Font & Padding"}</summary>
        <div class="rx-details-body">
          <div class="section-group">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <span class="section-label">${isRu ? "Шрифт" : "Font"}</span>
              ${st.fontFamily ? `<button type="button" class="btn btn-sm btn-ghost rx-insp-reset-btn" data-action="inspector-clear-style" data-prop="fontFamily">↺</button>` : ""}
            </div>
            <select class="select-input" data-insp-style="fontFamily">
              <option value="">${isRu ? "По умолчанию (из темы)" : "Default (from theme)"}</option>
              ${rv5FontSelectOptions(st.fontFamily || "", "ui", systemFonts, isRu, false)}
            </select>
            ${st.fontFamily === "custom" ? `<input type="text" class="text-input" list="rudex-sys-fonts-list" data-insp-style="fontFamilyCustom" data-insp-live-text="1" value="${rv5EscapeHtml(st.fontFamilyCustom || "")}" placeholder="${isRu ? "Имя системного шрифта…" : "System font name…"}"/>` : ""}
          </div>
          <div class="rx-insp-slider-grid">
            ${numSlider("fontSize", isRu ? "Размер шрифта" : "Font Size", "px", 8, 48, 14, false)}
            ${numSlider("fontWeight", isRu ? "Жирность" : "Font Weight", "", 300, 900, 400, false, false, 100)}
            ${numSlider("lineHeight", isRu ? "Межстрочный" : "Line Height", "", 1.0, 2.2, 1.45, false, false, 0.05)}
            ${numSlider("paddingY", isRu ? "Отступ ↕" : "Padding Y", "px", 0, 64, 8, true)}
            ${numSlider("paddingX", isRu ? "Отступ ↔" : "Padding X", "px", 0, 64, 8, true)}
          </div>
        </div>
      </details>

      <div class="rx-insp-footer">
        <button type="button" class="btn btn-sm${hasAnyOverride ? " btn-danger" : ""}" data-action="inspector-reset-element">↺ ${isRu ? "Сбросить по умолчанию" : "Reset to Default"}</button>
        <button type="button" class="btn btn-sm btn-primary" data-action="close-element-inspector">${isRu ? "Готово" : "Done"}</button>
      </div>
    </div>
  `;
}

/**
 * Tab 1: Clean Agent Hub — Simple Auto-by-default Toggles + New-Chat Default + Inline Live Edits + Persona.
 */
function rv5RenderAgentHubTabHtml(ctx) {
  if (ctx.agentSubTab === "codex-link") return rv5RenderCodexLinkTabHtml(ctx);
  const { agentProfile, defaultProfile, customPresets, liveEditInline, optimization, personaHtml, pcControlHtml, phoneControlHtml, sshFleetHtml, videoEditHtml, isRu, newAgentPresetName, agentSubTab, chatBadgeLabel, openDisclosures, pinnedSkillsDraft } = ctx;
  const openDisc = openDisclosures && typeof openDisclosures === "object" ? openDisclosures : {};
  const opt = optimization && typeof optimization === "object" ? optimization : {};
  const ap = rv5NormalizeAgentProfile(agentProfile);
  const le = Object.assign({}, RUDEX_LIVE_EDIT_DEFAULTS, liveEditInline || {});
  const isDefaultForNew = Boolean(defaultProfile && defaultProfile.applyToNewChats && defaultProfile.enabled);
  const activeCount = ap.enabled ? rv5CountActiveAgentFeatures(ap) : 0;
  const sub = agentSubTab || "all";

  const seg = (field, cur, items) => `
    <div class="subtab-bar is-segmented" style="max-width:260px;flex-shrink:0">
      ${items.map((it) => `
        <button type="button" class="subtab-btn${(ap.enabled ? cur : "auto") === it.id ? " is-active" : ""}" data-action="set-agent-field" data-field="${field}" data-val="${it.id}">${rv5EscapeHtml(it.label)}</button>
      `).join("")}
    </div>
  `;

  const scopeBanner = chatBadgeLabel ? `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 11px;border-radius:8px;background:var(--rx-surface);border:1px solid var(--rx-border)">
      <span class="status-chip" data-live="chatBadge" style="min-width:0;overflow:hidden;text-overflow:ellipsis">${rv5EscapeHtml(chatBadgeLabel)}</span>
      ${activeCount > 0
        ? `<button type="button" class="btn btn-sm btn-ghost" data-action="reset-agent-auto">${isRu ? `Сбросить (${activeCount})` : `Reset (${activeCount})`}</button>`
        : `<span class="nav-badge">${isRu ? "Режим: Авто" : "Mode: Auto"}</span>`}
    </div>
  ` : "";

  const quickProfilesStrip = `
    <div class="section-group">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span class="section-label">${isRu ? "Быстрые профили агента" : "Quick Agent Profiles"}</span>
        <button type="button" class="btn btn-sm btn-ghost" style="padding:2px 7px;font-size:11px" data-action="set-agent-subtab" data-val="presets">${isRu ? "Все профили →" : "Manage →"}</button>
      </div>
      <div class="rx-preset-strip">
        ${RUDEX_AGENT_PRESETS.map((p) => {
          const sel = (ap.enabled ? ap.presetId : "default") === p.id;
          return `<button type="button" class="rx-preset-chip${sel ? " is-selected" : ""}" data-action="apply-agent-preset" data-id="${rv5EscapeHtml(p.id)}" title="${rv5EscapeHtml(isRu ? p.descRu : p.descEn)}">${p.iconKey ? rv5UiIcon(p.iconKey, 12) : ""}<span>${rv5EscapeHtml(isRu ? p.nameRu : p.nameEn)}</span></button>`;
        }).join("")}
        ${(customPresets || []).slice(0, 4).map((cp) => {
          const sel = ap.enabled && ap.presetId === cp.id;
          return `<button type="button" class="rx-preset-chip${sel ? " is-selected" : ""}" data-action="apply-custom-agent-preset" data-id="${rv5EscapeHtml(cp.id)}"><span>${rv5EscapeHtml(cp.name)}</span></button>`;
        }).join("")}
      </div>
    </div>
  `;

  const toolsSectionHtml = `
    ${scopeBanner}
    ${quickProfilesStrip}
    <div class="section-group">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span class="section-label">${isRu ? "Тумблеры инструментов агента (по умолчанию — Авто)" : "Agent Tool Toggles (Auto by default)"}</span>
        ${!chatBadgeLabel ? (activeCount > 0 ? `<button type="button" class="btn btn-sm btn-ghost" data-action="reset-agent-auto">${isRu ? "Сбросить в Авто" : "Reset to Auto"}</button>` : `<span class="nav-badge">${isRu ? "Агент решает сам" : "Auto"}</span>`) : ""}
      </div>
      <div class="card">
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Субагенты" : "Subagents"}</span>
            <span class="row-desc">${isRu ? "Параллельный поиск и делегирование подзадач" : "Parallel search & subtask delegation"}</span>
          </div>
          ${seg("subagents", ap.subagents, [
            { id: "off", label: isRu ? "Выкл" : "Off" },
            { id: "auto", label: isRu ? "Авто" : "Auto" },
            { id: "parallel", label: isRu ? "Вкл" : "On" },
          ])}
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Веб-поиск" : "Web Search"}</span>
            <span class="row-desc">${isRu ? "Проверка свежей документации и фактов в сети" : "Verify fresh docs & facts online"}</span>
          </div>
          ${seg("webSearch", ap.webSearch, [
            { id: "off", label: isRu ? "Выкл" : "Off" },
            { id: "auto", label: isRu ? "Авто" : "Auto" },
            { id: "always", label: isRu ? "Вкл" : "On" },
          ])}
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Актуальный год в веб-поиске" : "Fresh Year in Web Search"}</span>
            <span class="row-desc">${isRu ? "Обновляет устаревший год в запросах, чувствительных к свежести данных (если вы не указали конкретный год)." : "Refreshes stale recent years in recency-sensitive web searches (unless you explicitly asked for a specific year)."}</span>
          </div>
          <button type="button" class="switch${opt.webSearchFreshness === true ? " is-on" : ""}" role="switch" aria-checked="${opt.webSearchFreshness === true ? "true" : "false"}" data-action="toggle-opt" data-key="webSearchFreshness" aria-label="${rv5EscapeHtml(isRu ? "Актуальный год в веб-поиске" : "Fresh Year in Web Search")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Браузер и проверка UI" : "Browser & UI Check"}</span>
            <span class="row-desc">${isRu ? "Открывать и проверять интерфейс в браузере" : "Open and visually inspect UI in browser"}</span>
          </div>
          ${seg("browser", ap.browser, [
            { id: "off", label: isRu ? "Выкл" : "Off" },
            { id: "auto", label: isRu ? "Авто" : "Auto" },
            { id: "verify", label: isRu ? "Вкл" : "On" },
          ])}
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "План перед правками" : "Plan First"}</span>
            <span class="row-desc">${isRu ? "Составлять чеклист шагов перед изменениями" : "Build a step checklist before editing"}</span>
          </div>
          ${seg("planFirst", ap.planFirst, [
            { id: "skip", label: isRu ? "Выкл" : "Off" },
            { id: "auto", label: isRu ? "Авто" : "Auto" },
            { id: "strict", label: isRu ? "Вкл" : "On" },
          ])}
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Автопроверка тестами и сборкой" : "Auto-verify with tests & build"}</span>
            <span class="row-desc">${isRu ? "Прогонять проверки после правок автоматически" : "Run checks automatically after changes"}</span>
          </div>
          <button type="button" class="switch${ap.enabled && ap.autoVerify ? " is-on" : ""}" role="switch" aria-checked="${ap.enabled && ap.autoVerify ? "true" : "false"}" data-action="toggle-agent-bool" data-field="autoVerify" aria-label="${rv5EscapeHtml(isRu ? "Автопроверка тестами и сборкой" : "Auto-verify with tests & build")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Режим «До конца»" : "Finish Thoroughly"}</span>
            <span class="row-desc">${isRu ? "Доводить задачу до результата без лишних пауз" : "Complete tasks end-to-end with fewer pauses"}</span>
          </div>
          <button type="button" class="switch${ap.enabled && ap.deepMode ? " is-on" : ""}" role="switch" aria-checked="${ap.enabled && ap.deepMode ? "true" : "false"}" data-action="toggle-agent-bool" data-field="deepMode" aria-label="${rv5EscapeHtml(isRu ? "Режим «До конца»" : "Finish Thoroughly")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Только чтение (без правок файлов)" : "Read-Only (no file edits)"}</span>
            <span class="row-desc">${isRu ? "Агент анализирует и предлагает решения, не трогая код" : "Analyze and advise without editing files"}</span>
          </div>
          <button type="button" class="switch${ap.enabled && ap.safetyMode === "readonly" ? " is-on" : ""}" role="switch" aria-checked="${ap.enabled && ap.safetyMode === "readonly" ? "true" : "false"}" data-action="quick-toggle-agent" data-key="readonly" aria-label="${rv5EscapeHtml(isRu ? "Только чтение (без правок файлов)" : "Read-Only (no file edits)")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Применять по умолчанию в новых чатах" : "Use as default for new chats"}</span>
            <span class="row-desc">${isRu ? "Новые чаты стартуют с этими тумблерами сразу" : "New chats inherit these toggles automatically"}</span>
          </div>
          <button type="button" class="switch${isDefaultForNew ? " is-on" : ""}" role="switch" aria-checked="${isDefaultForNew ? "true" : "false"}" data-action="toggle-agent-default-new" aria-label="${rv5EscapeHtml(isRu ? "Применять по умолчанию в новых чатах" : "Use as default for new chats")}"><span class="switch-thumb"></span></button>
        </div>
      </div>
    </div>

    <div class="section-group">
      <span class="section-label">${isRu ? "Правки на лету и панель над вводом" : "Live Mid-Turn Edits & Composer Bar"}</span>
      <div class="card">
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Отправлять правки прямо из поля ввода без остановки" : "Send edits inline while agent is running"}</span>
            <span class="row-desc">${isRu ? "Печатай правку в обычный чат во время генерации — агент учтёт её на следующем шаге." : "Type into the normal composer while generating — delivered without interrupting."}</span>
          </div>
          <button type="button" class="switch${le.enabled ? " is-on" : ""}" role="switch" aria-checked="${le.enabled ? "true" : "false"}" data-action="toggle-live-inline" data-field="enabled" aria-label="${rv5EscapeHtml(isRu ? "Отправлять правки прямо из поля ввода" : "Send edits inline while agent is running")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Кнопка «Инструменты», контекстное окно и панель ввода" : "«Tools» Button, Context Meter & Composer Bar"}</span>
            <span class="row-desc">${isRu ? "Показ, расположение, зазор над вводом и индикатор контекста настраиваются в «Экран и ввод»." : "Visibility, placement, vertical gap, and model context window meter live under Screen & Composer."}</span>
          </div>
          <button type="button" class="btn btn-sm" style="flex-shrink:0" data-action="jump-search-hit" data-tab="widgets" data-widget-sub="composer">${isRu ? "Экран и ввод ↗" : "Screen & Composer ↗"}</button>
        </div>
      </div>

      <details class="rx-details" data-disc="liveEditStyle"${openDisc.liveEditStyle ? " open" : ""}>
        <summary>${isRu ? "Оформление и отправка правок на лету" : "Live-Edit Chat Display & Trigger"}</summary>
        <div class="rx-details-body">
          <div class="card">
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Показывать дополнения красиво прямо в ленте чата" : "Show live edits inside chat timeline"}</span>
                <span class="row-desc">${isRu ? "Отправленная на лету правка появляется как сообщение в чате со статусом доставки («В очереди» → «Учтено»)." : "Renders mid-turn edits neatly inside the chat feed with live delivery status."}</span>
              </div>
              <button type="button" class="switch${le.showInChat !== false ? " is-on" : ""}" role="switch" aria-checked="${le.showInChat !== false ? "true" : "false"}" data-action="toggle-live-inline" data-field="showInChat" aria-label="${rv5EscapeHtml(isRu ? "Показывать правки на лету в ленте чата" : "Show live edits inside chat timeline")}"><span class="switch-thumb"></span></button>
            </div>
            ${le.showInChat !== false ? `
              <div class="row-item">
                <div class="row-info">
                  <span class="row-title">${isRu ? "Стиль дополнений в чате" : "Chat bubble style"}</span>
                </div>
                <div class="subtab-bar is-segmented" style="max-width:270px;flex-shrink:0">
                  ${[
                    { id: "native", label: isRu ? "Как сообщение" : "Native" },
                    { id: "accent", label: isRu ? "С акцентом" : "Accent" },
                    { id: "subtle", label: isRu ? "Компактно" : "Subtle" },
                  ].map((st) => `
                    <button type="button" class="subtab-btn${(le.chatBubbleStyle || "native") === st.id ? " is-active" : ""}" data-action="set-live-inline-field" data-field="chatBubbleStyle" data-val="${st.id}">${rv5EscapeHtml(st.label)}</button>
                  `).join("")}
                </div>
              </div>
              <div class="row-item">
                <div class="row-info">
                  <span class="row-title">${isRu ? "Где показывать дополнение" : "Bubble placement"}</span>
                </div>
                <div class="subtab-bar is-segmented" style="max-width:270px;flex-shrink:0">
                  ${[
                    { id: "after-user", label: isRu ? "Рядом с моим сообщ." : "By my message" },
                    { id: "after-agent", label: isRu ? "Под ответом агента" : "After reply" },
                  ].map((pos) => `
                    <button type="button" class="subtab-btn${(le.chatBubblePos || "after-user") === pos.id ? " is-active" : ""}" data-action="set-live-inline-field" data-field="chatBubblePos" data-val="${pos.id}">${rv5EscapeHtml(pos.label)}</button>
                  `).join("")}
                </div>
              </div>
              <div class="row-item">
                <div class="row-info">
                  <span class="row-title">${isRu ? "Подпись «Учтено агентом»" : "Show \"Applied by agent\" label"}</span>
                  <span class="row-desc">${isRu ? "Показывать зелёный статус доставки под отправленным дополнением в чате." : "Show the green delivery label under applied live edits in chat."}</span>
                </div>
                <button type="button" class="switch${le.showDeliveredBadge !== false ? " is-on" : ""}" role="switch" aria-checked="${le.showDeliveredBadge !== false ? "true" : "false"}" data-action="toggle-live-inline" data-field="showDeliveredBadge" aria-label="${rv5EscapeHtml(isRu ? "Подпись «Учтено агентом»" : "Show Applied by agent label")}"><span class="switch-thumb"></span></button>
              </div>
            ` : ""}
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Показывать мини-полоску очереди над полем ввода" : "Show compact queue strip above composer"}</span>
                <span class="row-desc">${isRu ? "Дополнительная строчка над вводом (по умолчанию выключена, если правки видны в чате)." : "Optional compact bar above input (off by default when shown in chat)."}</span>
              </div>
              <button type="button" class="switch${le.showQueueStrip ? " is-on" : ""}" role="switch" aria-checked="${le.showQueueStrip ? "true" : "false"}" data-action="toggle-live-inline" data-field="showQueueStrip" aria-label="${rv5EscapeHtml(isRu ? "Показывать мини-полоску очереди над полем ввода" : "Show compact queue strip above composer")}"><span class="switch-thumb"></span></button>
            </div>
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Отправка правки во время генерации" : "Inline live-edit trigger"}</span>
                <span class="row-desc">${isRu ? "Без лишних кнопок — просто отправьте сообщение из обычного поля ввода." : "No extra buttons — just submit normally from the chat composer."}</span>
              </div>
              <select class="select-input" style="width:auto" data-live-inline-field="sendKey">
                <option value="enter"${le.sendKey !== "ctrl+enter" ? " selected" : ""}>${isRu ? "Enter и кнопка отправки" : "Enter & Send button"}</option>
                <option value="ctrl+enter"${le.sendKey === "ctrl+enter" ? " selected" : ""}>Ctrl + Enter</option>
              </select>
            </div>
          </div>
        </div>
      </details>
    </div>

    <div class="section-group">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span class="section-label">${isRu ? "Экспериментальные функции агента (по умолчанию ВЫКЛ)" : "Experimental Agent Features (OFF by default)"}</span>
        <span class="nav-badge">${isRu ? "0 токенов в покое" : "0 idle tokens"}</span>
      </div>
      <div class="card">
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Умная проверка слепых зон (UI / 3D / ПК / Git)" : "Smart Blind-Spot Self-Check (UI / 3D / PC / Git)"}</span>
            <span class="row-desc">${isRu ? "По умолчанию выключена (чистые инструкции Google). При включении добавляет 1 кэшируемую подсказку (~75 токенов, 0 лишних шагов) только в задачах с вёрсткой/скриншотами, 3D-ракурсами (+X/-X) и GitHub-релизами." : "Off by default (100% stock Google prompts). When on, adds a single cached ~75-token check (0 extra turns) only on UI/screenshot, 3D multi-angle, and GitHub Release tasks."}</span>
          </div>
          <button type="button" class="switch${opt.smartSelfCheck === true ? " is-on" : ""}" role="switch" aria-checked="${opt.smartSelfCheck === true ? "true" : "false"}" data-action="toggle-opt" data-key="smartSelfCheck" aria-label="${rv5EscapeHtml(isRu ? "Умная проверка слепых зон" : "Smart Blind-Spot Self-Check")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Защита личного Chrome от локальных превью (localhost)" : "Protect Personal Chrome from localhost Previews"}</span>
            <span class="row-desc">${isRu ? "Не даёт агенту открывать localhost / file:// во вкладках личного Chrome через chrome-devtools, направляя превью во встроенный изолированный браузер." : "Prevents opening localhost / file:// previews in your personal Chrome via chrome-devtools, routing them to the built-in isolated browser subagent."}</span>
          </div>
          <button type="button" class="switch${opt.protectPersonalChrome === true ? " is-on" : ""}" role="switch" aria-checked="${opt.protectPersonalChrome === true ? "true" : "false"}" data-action="toggle-opt" data-key="protectPersonalChrome" aria-label="${rv5EscapeHtml(isRu ? "Защита личного Chrome от localhost" : "Protect Personal Chrome from localhost")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Свободная стилизация (арт)" : "Free Stylization (Art)"}</span>
            <span class="row-desc">${isRu ? "По умолчанию выкл (0 токенов). При включении в художественных чатах добавляет нейтральный творческий контекст для выразительных стилей, дарк-фэнтези и иллюстраций, не навязывая конкретные инструменты." : "Off by default (0 tokens). On art prompts, adds a neutral creative context for expressive illustration styles, dark fantasy, and stylization without forcing specific tools."}</span>
          </div>
          <button type="button" class="switch${opt.creativePaintMode === true ? " is-on" : ""}" role="switch" aria-checked="${opt.creativePaintMode === true ? "true" : "false"}" data-action="toggle-opt" data-key="creativePaintMode" aria-label="${rv5EscapeHtml(isRu ? "Свободная стилизация (арт)" : "Free Stylization (Art)")}"><span class="switch-thumb"></span></button>
        </div>
      </div>
    </div>
  `;

  const presetsSectionHtml = `
    <div class="section-group">
      <span class="section-label">${isRu ? "Готовые и сохранённые пресеты тумблеров" : "Built-in & Custom Toggle Presets"}</span>
      <div class="card card-pad" style="display:flex;flex-direction:column;gap:10px">
        <div class="rx-preset-strip">
          ${RUDEX_AGENT_PRESETS.map((p) => {
            const sel = (ap.enabled ? ap.presetId : "default") === p.id;
            return `<button type="button" class="rx-preset-chip${sel ? " is-selected" : ""}" data-action="apply-agent-preset" data-id="${rv5EscapeHtml(p.id)}" title="${rv5EscapeHtml(isRu ? p.descRu : p.descEn)}">${p.iconKey ? rv5UiIcon(p.iconKey, 12) : ""}<span>${rv5EscapeHtml(isRu ? p.nameRu : p.nameEn)}</span></button>`;
          }).join("")}
          ${(customPresets || []).map((cp) => {
            const sel = ap.enabled && ap.presetId === cp.id;
            return `<span class="rx-preset-chip${sel ? " is-selected" : ""}" role="button" tabindex="0" data-action="apply-custom-agent-preset" data-id="${rv5EscapeHtml(cp.id)}"><span>${rv5EscapeHtml(cp.name)}</span><button type="button" class="preset-del-btn" data-action="delete-custom-agent-preset" data-id="${rv5EscapeHtml(cp.id)}">${rv5UiIcon("close", 10)}</button></span>`;
          }).join("")}
        </div>
        <div class="preset-add-row">
          <input type="text" class="text-input" data-role="newAgentPresetName" value="${rv5EscapeHtml(newAgentPresetName || "")}" placeholder="${isRu ? "Название своего пресета…" : "Save current toggles as…"}"/>
          <button type="button" class="btn btn-sm btn-primary" data-action="save-custom-agent-preset">${isRu ? "+ Сохранить" : "+ Save"}</button>
        </div>
      </div>
    </div>
  `;

  const personaSectionHtml = `
    <div class="section-group">
      <span class="section-label">${isRu ? "Подробность ответов" : "Response Length"}</span>
      <div class="subtab-bar is-segmented">
        ${[
          { id: "short", label: isRu ? "Кратко" : "Short" },
          { id: "balanced", label: isRu ? "Баланс" : "Balanced" },
          { id: "detailed", label: isRu ? "Подробно" : "Detailed" },
        ].map((it) => `
          <button type="button" class="subtab-btn${(ap.enabled ? ap.conciseness : "balanced") === it.id ? " is-active" : ""}" data-action="set-agent-field" data-field="conciseness" data-val="${it.id}">${rv5EscapeHtml(it.label)}</button>
        `).join("")}
      </div>
    </div>
    <div class="section-group">
      <span class="section-label">${isRu ? "Приоритетные скиллы (через запятую, Enter — сохранить)" : "Pinned Skills (comma-separated, press Enter to save)"}</span>
      <input type="text" class="text-input" data-agent-list="pinnedSkills" value="${rv5EscapeHtml(typeof pinnedSkillsDraft === "string" ? pinnedSkillsDraft : (ap.pinnedSkills || []).join(", "))}" placeholder="rudex, chrome-devtools, ..."/>
    </div>
    <div style="border-top:1px solid var(--rx-border);padding-top:10px">
      ${personaHtml || ""}
    </div>
  `;

  if (sub === "tools") return toolsSectionHtml;
  if (sub === "persona") return personaSectionHtml;
  if (sub === "presets") return presetsSectionHtml;
  if (sub === "ssh-fleet") return sshFleetHtml || "";
  if (sub === "pc-control") return pcControlHtml || "";
  if (sub === "phone-control") return phoneControlHtml || "";
  if (sub === "video-edit") return videoEditHtml || "";

  return `
    ${toolsSectionHtml}
    <details class="rx-details" data-disc="agentPresets"${openDisc.agentPresets ? " open" : ""}>
      <summary>${isRu ? "Сохранённые пресеты тумблеров" : "Saved Toggle Presets"}</summary>
      <div class="rx-details-body">${presetsSectionHtml}</div>
    </details>
    <details class="rx-details" data-disc="agentPersona"${openDisc.agentPersona ? " open" : ""}>
      <summary>${isRu ? "Характер чата, краткость и скиллы" : "Chat Persona, Length & Skills"}</summary>
      <div class="rx-details-body">${personaSectionHtml}</div>
    </details>
  `;
}

/**
 * Tab 3: Limits & Screen Hub (Live Preview + Standalone "Only Limits" widget + Monitor/Export).
 */
function rv5RenderLimitsTabHtml(ctx) {
  const { limitsWidget, quotaSummary, quotaAutomation, quotaAlerts, activeChatKey, activeChatTitle, activeModelName, systemFonts, monitorHtml, exportHtml, quotaUsageHtml, isRu, isLight, openDisclosures, studioUi } = ctx;
  const openDisc = openDisclosures && typeof openDisclosures === "object" ? openDisclosures : {};
  const lw = rv5NormalizeLimitsWidget(limitsWidget);
  const qa = typeof rv5NormalizeQuotaAutomation === "function"
    ? rv5NormalizeQuotaAutomation(quotaAutomation)
    : Object.assign({ notifyOnReset: true, notifyWhenClosed: false, notifySound: true, autoContinueEnabled: false, autoContinueScope: "all", autoContinueChatKeys: [], autoContinueCurrentKey: "", autoContinuePrompt: "", autoContinueRetryFirst: true }, quotaAutomation || {});
  const waitingMap = (quotaAlerts && quotaAlerts.waitingChats && typeof quotaAlerts.waitingChats === "object") ? quotaAlerts.waitingChats : {};
  const waitingList = Object.values(waitingMap).filter(Boolean);
  const curKey = typeof activeChatKey === "string" && activeChatKey && activeChatKey !== "__new__" ? activeChatKey : "";
  const curTitle = String(activeChatTitle || "").trim() || (isRu ? "Текущий чат" : "Current chat");
  const curIsArmed = Boolean(curKey && waitingMap[curKey]);
  const selectedSet = new Set(qa.autoContinueChatKeys || []);
  const knownChats = [];
  const seenChatKeys = new Set();
  if (curKey) {
    seenChatKeys.add(curKey);
    knownChats.push({ chatKey: curKey, title: curTitle, isCurrent: true });
  }
  const qRows = (quotaSummary && Array.isArray(quotaSummary.chats)) ? quotaSummary.chats : [];
  for (let i = 0; i < qRows.length && knownChats.length < 14; i += 1) {
    const r = qRows[i];
    if (!r || !r.chatKey || seenChatKeys.has(r.chatKey)) continue;
    seenChatKeys.add(r.chatKey);
    knownChats.push({ chatKey: r.chatKey, title: r.title || r.chatKey.slice(0, 12), isCurrent: false });
  }
  for (let i = 0; i < (qa.autoContinueChatKeys || []).length; i += 1) {
    const k = qa.autoContinueChatKeys[i];
    if (!k || seenChatKeys.has(k)) continue;
    seenChatKeys.add(k);
    knownChats.push({ chatKey: k, title: k.slice(0, 14), isCurrent: false });
  }
  const defaultContinuePrompt = isRu
    ? "Лимиты восстановились. Продолжи выполнение незавершённой задачи с того места, на котором остановился."
    : "Limits have been restored. Please continue completing the unfinished task from where you left off.";
  const isDockedUi = Boolean(lw.pinned && lw.position !== "floating");
  const layouts = [
    { id: "pill", label: isRu ? "Пилюля" : "Pill" },
    { id: "bars", label: isRu ? "Полоски" : "Bars" },
    { id: "card", label: isRu ? "Карточка" : "Card" },
    { id: "inline-header", label: isRu ? "В шапке" : "Header" },
  ];
  const positions = [
    { id: "inline-header", label: isRu ? "В шапке (UI)" : "Header bar" },
    { id: "top-left", label: isRu ? "Левый верх" : "Top left" },
    { id: "top-center", label: isRu ? "Сверху по центру" : "Top center" },
    { id: "top-right", label: isRu ? "Правый верх" : "Top right" },
    { id: "bottom-right", label: isRu ? "Правый низ" : "Bottom right" },
    { id: "bottom-left", label: isRu ? "Левый низ" : "Bottom left" },
  ];
  const stylePresets = [
    { id: "auto", label: isRu ? "В тон теме" : "Auto Theme" },
    { id: "glass", label: isRu ? "Стекло" : "Glass" },
    { id: "minimal", label: isRu ? "Невесомый" : "Minimal" },
    { id: "solid", label: isRu ? "Плотный" : "Solid" },
    { id: "island", label: isRu ? "Монолит" : "Dark Island" },
    { id: "neon", label: isRu ? "Контур" : "Accent Ring" },
  ];
  const familyModes = [
    { id: "both", label: isRu ? "Все" : "All" },
    { id: "gemini", label: "Gemini" },
    { id: "claudeGpt", label: "Claude / GPT" },
    { id: "active", label: isRu ? "Активная" : "Active" },
  ];
  const resetFormats = [
    { id: "full", label: isRu ? "Полный (5 дн 14 ч)" : "Full (5d 14h)" },
    { id: "short", label: isRu ? "Короткий (5д 14ч)" : "Short (5d 14h)" },
    { id: "compact", label: isRu ? "Компакт (5д)" : "Compact (5d)" },
  ];
  const resetPositions = [
    { id: "header", label: isRu ? "В заголовке" : "Header" },
    { id: "inline", label: isRu ? "У полосы" : "Inline" },
    { id: "below", label: isRu ? "Снизу" : "Below" },
  ];
  const hasCustomColors = Boolean(lw.bgColor || lw.textColor || lw.borderColor);
  const defBgHex = isLight ? "#fbfaf6" : "#16171b";
  const defFgHex = isLight ? "#141413" : "#f4f4f6";
  const defBrdHex = isLight ? "#d9d5c9" : "#2e3038";

  const previewHtml = typeof rv5BuildLimitsWidgetHtml === "function"
    ? rv5BuildLimitsWidgetHtml(lw, quotaSummary, activeModelName || "", isRu, true)
    : "";
  const syncedAccount = quotaSummary && typeof quotaSummary.accountEmail === "string" && quotaSummary.accountEmail.trim()
    ? quotaSummary.accountEmail.trim()
    : "";

  return `
    ${rv5RenderSystemFontDatalist(systemFonts)}
    <div class="section-group">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="section-label">${isRu ? "Предпросмотр окна лимитов" : "Limits Window Preview"}</span>
          <span class="${lw.enabled ? "badge-active" : "nav-badge"}">${isRu ? (lw.enabled ? "Показан на экране" : "Скрыт — включите ниже") : (lw.enabled ? "Visible on screen" : "Hidden — enable below")}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          ${syncedAccount ? `<span class="nav-badge" title="${rv5EscapeHtml(syncedAccount)}">${rv5EscapeHtml(syncedAccount)}</span>` : ""}
          <span class="nav-badge">${isRu ? "Автосинхронизация" : "Auto-sync"}</span>
          <button type="button" class="btn btn-sm btn-ghost" data-action="sync-limits-now">${rv5UiIcon("refresh", 12)}<span>${isRu ? "Обновить" : "Refresh"}</span></button>
        </div>
      </div>
      <div class="preview-stage" data-role="limitsPreviewStage" style="min-height:92px">${previewHtml}</div>
    </div>

    <div class="section-group">
      <div class="card">
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Вывести лимиты Antigravity в интерфейс" : "Show Antigravity Limits in UI"}</span>
            <span class="row-desc">${isRu ? "Только реальные квоты из Antigravity (Неделя / 5ч и таймер сброса) без локальных догадок." : "Strictly real quotas from Antigravity (Weekly / 5h and reset timer) with zero local guesses."}</span>
          </div>
          <button type="button" class="switch${lw.enabled ? " is-on" : ""}" role="switch" aria-checked="${lw.enabled ? "true" : "false"}" data-action="toggle-limits-bool" data-field="enabled" aria-label="${rv5EscapeHtml(isRu ? "Вывести лимиты Antigravity в интерфейс" : "Show Antigravity Limits in UI")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Режим «Только лимиты» (скрыть TPS-виджет)" : "Limits-Only Mode (hide TPS widget)"}</span>
            <span class="row-desc">${isRu ? "Оставляет на экране только окошко лимитов без лишней телеметрии." : "Shows only the clean limits window without TPS widgets."}</span>
          </div>
          <button type="button" class="switch${lw.onlyLimitsMode ? " is-on" : ""}" role="switch" aria-checked="${lw.onlyLimitsMode ? "true" : "false"}" data-action="toggle-limits-bool" data-field="onlyLimitsMode" aria-label="${rv5EscapeHtml(isRu ? "Режим «Только лимиты»" : "Limits-Only Mode")}"><span class="switch-thumb"></span></button>
        </div>
      </div>
    </div>

    ${(() => {
      const limitsControlsHtml = `
      <div class="section-group">
        <span class="section-label">${isRu ? "Режим окна лимитов" : "Window Mode"}</span>
        <div class="segmented-2">
          <button type="button" class="choice-card${isDockedUi ? " is-selected" : ""}" data-action="set-limits-window-mode" data-val="docked">
            <span class="choice-title"><span>${isRu ? "Часть интерфейса (закреплён)" : "Docked UI (pinned)"}</span></span>
            <span class="choice-desc">${isRu ? "Встроен в выбранный угол или шапку в стиле темы" : "Embedded cleanly into corner or header"}</span>
          </button>
          <button type="button" class="choice-card${!isDockedUi ? " is-selected" : ""}" data-action="set-limits-window-mode" data-val="floating">
            <span class="choice-title"><span>${isRu ? "Плавающее окно" : "Floating Window"}</span></span>
            <span class="choice-desc">${isRu ? "Свободно перетаскивается мышкой в любое место экрана" : "Drag freely anywhere on the screen"}</span>
          </button>
        </div>
      </div>

      <div class="section-group">
        <span class="section-label">${isRu ? "Расположение по углам и в интерфейсе" : "Standard Corner & UI Slot"}</span>
        <div class="dock-grid">
          ${positions.map((p) => `
            <button type="button" class="dock-btn${lw.position === p.id ? " is-selected" : ""}" data-action="set-limits-position" data-val="${p.id}">${rv5EscapeHtml(p.label)}</button>
          `).join("")}
        </div>
      </div>

      <div class="section-group">
        <span class="section-label">${isRu ? "Формат окошка лимитов" : "Limits Window Format"}</span>
        <div class="subtab-bar is-segmented">
          ${layouts.map((l) => `
            <button type="button" class="subtab-btn${lw.layout === l.id ? " is-active" : ""}" data-action="set-limits-field" data-field="layout" data-val="${l.id}">${rv5EscapeHtml(l.label)}</button>
          `).join("")}
        </div>
      </div>

      <div class="section-group">
        <span class="section-label">${isRu ? "Какие модели показывать" : "Visible Model Families"}</span>
        <div class="subtab-bar is-segmented">
          ${familyModes.map((fm) => `
            <button type="button" class="subtab-btn${lw.families === fm.id ? " is-active" : ""}" data-action="set-limits-field" data-field="families" data-val="${fm.id}">${rv5EscapeHtml(fm.label)}</button>
          `).join("")}
        </div>
      </div>

      <div class="section-group">
        <span class="section-label">${isRu ? "Стиль и дизайн окна лимитов" : "Limits Card Style"}</span>
        <div class="token-chips">
          ${stylePresets.map((sp) => `
            <button type="button" class="btn btn-sm${(lw.stylePreset || "auto") === sp.id ? " btn-primary" : ""}" data-action="set-limits-field" data-field="stylePreset" data-val="${sp.id}">${rv5EscapeHtml(sp.label)}</button>
          `).join("")}
        </div>
      </div>

      <div class="section-group">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span class="section-label">${isRu ? "Показатели на виджете лимитов" : "Visible Limits Indicators"}</span>
          ${lw.layout === "pill" || lw.layout === "inline-header" || lw.position === "inline-header" ? `<span class="nav-badge">${isRu ? "Таймер виден в «Полосках» и «Карточке»" : "Timer shown in Bars & Card"}</span>` : ""}
        </div>
        <div class="card">
          <div class="row-item"><span class="row-title">${isRu ? "Показывать недельный лимит" : "Show Weekly limit"}</span><button type="button" class="switch${lw.showWeekly ? " is-on" : ""}" role="switch" aria-checked="${lw.showWeekly ? "true" : "false"}" data-action="toggle-limits-bool" data-field="showWeekly" aria-label="${rv5EscapeHtml(isRu ? "Показывать недельный лимит" : "Show Weekly limit")}"><span class="switch-thumb"></span></button></div>
          <div class="row-item"><span class="row-title">${isRu ? "Показывать лимит 5ч" : "Show 5h limit"}</span><button type="button" class="switch${lw.show5h ? " is-on" : ""}" role="switch" aria-checked="${lw.show5h ? "true" : "false"}" data-action="toggle-limits-bool" data-field="show5h" aria-label="${rv5EscapeHtml(isRu ? "Показывать лимит 5ч" : "Show 5h limit")}"><span class="switch-thumb"></span></button></div>
          <div class="row-item"><span class="row-title">${isRu ? "Значок модели (Gemini / Claude)" : "Model icon (Gemini / Claude)"}</span><button type="button" class="switch${lw.showFamilyIcon !== false ? " is-on" : ""}" role="switch" aria-checked="${lw.showFamilyIcon !== false ? "true" : "false"}" data-action="toggle-limits-bool" data-field="showFamilyIcon" aria-label="${rv5EscapeHtml(isRu ? "Значок модели (Gemini / Claude)" : "Model icon (Gemini / Claude)")}"><span class="switch-thumb"></span></button></div>
          <div class="row-item">
            <div class="row-info">
              <span class="row-title">${isRu ? "Показывать таймер до обновления лимитов" : "Show time until limit reset"}</span>
              <span class="row-desc">${isRu ? "Отображает оставшиеся дни, часы и минуты рядом с полосами." : "Displays remaining days, hours, and minutes next to quota bars."}</span>
            </div>
            <button type="button" class="switch${lw.showResetTimer ? " is-on" : ""}" role="switch" aria-checked="${lw.showResetTimer ? "true" : "false"}" data-action="toggle-limits-bool" data-field="showResetTimer" aria-label="${rv5EscapeHtml(isRu ? "Показывать таймер до обновления лимитов" : "Show time until limit reset")}"><span class="switch-thumb"></span></button>
          </div>
          ${lw.showResetTimer ? `
            <div class="row-item opt-row-stack">
              <span class="row-title">${isRu ? "Формат времени" : "Time Format"}</span>
              <div class="subtab-bar is-segmented">
                ${resetFormats.map((rf) => `
                  <button type="button" class="subtab-btn${(lw.resetFormat || "short") === rf.id ? " is-active" : ""}" data-action="set-limits-field" data-field="resetFormat" data-val="${rf.id}">${rv5EscapeHtml(rf.label)}</button>
                `).join("")}
              </div>
            </div>
            <div class="row-item opt-row-stack">
              <span class="row-title">${isRu ? "Расположение таймера" : "Timer Placement"}</span>
              <div class="subtab-bar is-segmented">
                ${resetPositions.map((rp) => `
                  <button type="button" class="subtab-btn${(lw.resetPosition || "header") === rp.id ? " is-active" : ""}" data-action="set-limits-field" data-field="resetPosition" data-val="${rp.id}">${rv5EscapeHtml(rp.label)}</button>
                `).join("")}
              </div>
            </div>
          ` : ""}
        </div>
      </div>

      <details class="rx-details" data-disc="limitsStyle"${openDisc.limitsStyle ? " open" : ""}>
        <summary>${isRu ? "Размер, шрифт, цвета и поля отображения" : "Size, Font, Colors & Display Fields"}</summary>
        <div class="rx-details-body">
          <div class="card">
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Изменение размера удержанием (в закреплённом режиме)" : "Hold-to-Resize When Pinned"}</span>
                <span class="row-desc">${isRu ? "Удерживайте ~0.5 с и потяните закреплённое окно лимитов для смены ширины/масштаба (двойной клик — сброс). Выключите, чтобы зафиксировать размер." : "Hold ~0.5s and drag the pinned limits window to resize (double-click resets). Turn off to lock size."}</span>
              </div>
              <button type="button" class="switch${lw.pinnedResizeEnabled !== false ? " is-on" : ""}" role="switch" aria-checked="${lw.pinnedResizeEnabled !== false ? "true" : "false"}" data-action="toggle-limits-bool" data-field="pinnedResizeEnabled" aria-label="${rv5EscapeHtml(isRu ? "Изменение размера удержанием" : "Hold-to-Resize When Pinned")}"><span class="switch-thumb"></span></button>
            </div>
          </div>

          <div class="section-group">
            <span class="section-label">${isRu ? "Шрифт окна" : "Widget Font"}</span>
            <select class="select-input" data-limits-field="fontFamily">
              ${rv5FontSelectOptions(lw.fontFamily || "inherit", "ui", systemFonts, isRu, true)}
            </select>
            ${lw.fontFamily === "custom" ? `<input type="text" class="text-input" style="margin-top:5px" list="rudex-sys-fonts-list" data-limits-field="fontFamilyCustom" data-limits-live-text="1" value="${rv5EscapeHtml(lw.fontFamilyCustom || "")}" placeholder="JetBrains Mono, Segoe UI…"/>` : ""}
          </div>

          <div class="control-grid-2">
            <div class="slider-box">
              <div class="slider-head"><span>${isRu ? "Размер шрифта" : "Font Size"}</span><b class="num" data-live-lim-val="fontSize">${lw.fontSize}px</b></div>
              <input type="range" class="range-input" min="10" max="22" step="1" data-limits-field="fontSize" value="${lw.fontSize}"/>
            </div>
            <div class="slider-box">
              <div class="slider-head"><span>${isRu ? "Масштаб окна" : "Scale"}</span><b class="num" data-live-lim-val="scale">${lw.scale}%</b></div>
              <input type="range" class="range-input" min="70" max="160" step="5" data-limits-field="scale" value="${lw.scale}"/>
            </div>
            <div class="slider-box" style="${lw.layout === "pill" || lw.layout === "inline-header" || lw.position === "inline-header" ? "opacity:0.48;pointer-events:none" : ""}"${lw.layout === "pill" || lw.layout === "inline-header" || lw.position === "inline-header" ? ' aria-disabled="true"' : ""}>
              <div class="slider-head"><span>${isRu ? "Ширина карточки" : "Card Width"}</span><b class="num" data-live-lim-val="width">${Number(lw.width) >= 180 ? `${lw.width}px` : (isRu ? "Авто" : "Auto")}</b></div>
              <input type="range" class="range-input" min="175" max="420" step="5" data-limits-field="width" value="${Number(lw.width) >= 180 ? lw.width : 175}"${lw.layout === "pill" || lw.layout === "inline-header" || lw.position === "inline-header" ? " disabled" : ""}/>
            </div>
            <div class="slider-box">
              <div class="slider-head"><span>${isRu ? "Скругление углов" : "Radius"}</span><b class="num" data-live-lim-val="borderRadius">${lw.borderRadius}px</b></div>
              <input type="range" class="range-input" min="0" max="28" step="1" data-limits-field="borderRadius" value="${lw.borderRadius}"/>
            </div>
            <div class="slider-box">
              <div class="slider-head"><span>${isRu ? "Непрозрачность фона" : "Background Opacity"}</span><b class="num" data-live-lim-val="bgOpacity">${lw.bgOpacity}%</b></div>
              <input type="range" class="range-input" min="20" max="100" step="2" data-limits-field="bgOpacity" value="${lw.bgOpacity}"/>
            </div>
            <div class="slider-box">
              <div class="slider-head"><span>${isRu ? "Размытие фона (Blur)" : "Backdrop Blur"}</span><b class="num" data-live-lim-val="blur">${lw.blur}px</b></div>
              <input type="range" class="range-input" min="0" max="32" step="1" data-limits-field="blur" value="${lw.blur}"/>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:2px">
            <span class="section-label">${isRu ? "Цвета" : "Colors"} · ${hasCustomColors ? (isRu ? "свои" : "custom") : (isRu ? "авто в тон теме" : "auto follow theme")}</span>
            ${hasCustomColors ? `<button type="button" class="btn btn-sm" data-action="reset-limits-colors">↺ ${isRu ? "В тон теме" : "Follow Theme"}</button>` : ""}
          </div>
          <div class="control-grid-3">
            <label class="color-box"><span>${isRu ? "Фон" : "Bg"}</span><input type="color" class="color-input" data-limits-field="bgColor" value="${rv5EscapeHtml(lw.bgColor || defBgHex)}"/></label>
            <label class="color-box"><span>${isRu ? "Текст" : "Text"}</span><input type="color" class="color-input" data-limits-field="textColor" value="${rv5EscapeHtml(lw.textColor || defFgHex)}"/></label>
            <label class="color-box"><span>${isRu ? "Рамка" : "Border"}</span><input type="color" class="color-input" data-limits-field="borderColor" value="${rv5EscapeHtml(lw.borderColor || defBrdHex)}"/></label>
          </div>

          <div class="card">
            <div class="row-item">
              <span class="row-title">${isRu ? "Формат процентов" : "Percentage display"}</span>
              <div class="subtab-bar is-segmented" style="max-width:240px;flex-shrink:0">
                <button type="button" class="subtab-btn${lw.displayMode !== "used" ? " is-active" : ""}" data-action="set-limits-field" data-field="displayMode" data-val="remaining">${isRu ? "Осталось %" : "Remaining %"}</button>
                <button type="button" class="subtab-btn${lw.displayMode === "used" ? " is-active" : ""}" data-action="set-limits-field" data-field="displayMode" data-val="used">${isRu ? "Потрачено %" : "Used %"}</button>
              </div>
            </div>
            <div class="row-item"><span class="row-title">${isRu ? "Авто-светофор (зелёный → жёлтый → красный)" : "Auto traffic-light colors"}</span><button type="button" class="switch${lw.trafficLight ? " is-on" : ""}" role="switch" aria-checked="${lw.trafficLight ? "true" : "false"}" data-action="toggle-limits-bool" data-field="trafficLight" aria-label="${rv5EscapeHtml(isRu ? "Авто-светофор" : "Auto traffic-light colors")}"><span class="switch-thumb"></span></button></div>
            ${!lw.trafficLight ? `
              <div class="row-item">
                <span class="row-title">${isRu ? "Цвет полосы прогресса" : "Progress bar color"}</span>
                <input type="color" class="color-input" data-limits-field="barColor" value="${rv5EscapeHtml(lw.barColor || "#d97757")}"/>
              </div>
            ` : ""}
          </div>
        </div>
      </details>`;
      const bodyMarkup = lw.enabled
        ? limitsControlsHtml
        : limitsControlsHtml.replace(/<(button|input|select)(\b(?![^>]*\bdisabled\b)[^>]*)>/gi, "<$1 disabled$2>");
      return `<div style="display:flex;flex-direction:column;gap:14px;${lw.enabled ? "" : "opacity:0.55;pointer-events:none"}"${lw.enabled ? "" : ' aria-disabled="true" inert'}>${bodyMarkup}</div>`;
    })()}

    <details class="rx-details" data-disc="limitsAutoContinue"${(openDisc.limitsAutoContinue !== undefined ? openDisc.limitsAutoContinue : qa.autoContinueEnabled) ? " open" : ""}>
      <summary>${isRu ? "Уведомления о сбросе и автопродолжение чата" : "Limit Reset Alerts & Auto-Continue"}</summary>
      <div class="rx-details-body">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span class="section-label">${isRu ? "Уведомления и автопродолжение" : "Alerts & Auto-Continue"}</span>
          <button type="button" class="btn btn-sm btn-ghost" data-action="test-quota-notification">${rv5UiIcon("bell", 12)}<span>${isRu ? "Тест уведомления" : "Test alert"}</span></button>
        </div>
        <div class="card">
          <div class="row-item">
            <div class="row-info">
              <span class="row-title">${isRu ? "Уведомлять на рабочий стол, когда лимиты обновятся" : "Desktop notification when limits restore"}</span>
              <span class="row-desc">${isRu ? "Кликабельное системное уведомление — нажатие сразу открывает Antigravity (вкл. по умолчанию)." : "Clickable desktop toast — clicking opens & focuses Antigravity (on by default)."}</span>
            </div>
            <button type="button" class="switch${qa.notifyOnReset ? " is-on" : ""}" role="switch" aria-checked="${qa.notifyOnReset ? "true" : "false"}" data-action="toggle-quota-auto-bool" data-field="notifyOnReset" aria-label="${rv5EscapeHtml(isRu ? "Уведомлять на рабочий стол при обновлении лимитов" : "Desktop notification when limits restore")}"><span class="switch-thumb"></span></button>
          </div>
          ${qa.notifyOnReset ? `
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Присылать уведомление, даже если Antigravity закрыт" : "Notify even when Antigravity is closed"}</span>
                <span class="row-desc">${isRu ? "Выкл. по умолчанию. Работает через локальный планировщик системы без всплывающих окон." : "Off by default. Uses your OS local scheduler with zero popup windows."}</span>
              </div>
              <button type="button" class="switch${qa.notifyWhenClosed ? " is-on" : ""}" role="switch" aria-checked="${qa.notifyWhenClosed ? "true" : "false"}" data-action="toggle-quota-auto-bool" data-field="notifyWhenClosed" aria-label="${rv5EscapeHtml(isRu ? "Уведомлять, даже если Antigravity закрыт" : "Notify even when Antigravity is closed")}"><span class="switch-thumb"></span></button>
            </div>
          ` : ""}
          <div class="row-item">
            <div class="row-info">
              <span class="row-title">${isRu ? "Автопродолжение чата после восстановления лимитов" : "Auto-continue chat when limits restore"}</span>
              <span class="row-desc">${isRu ? "Если агент остановился из-за лимита, он автоматически продолжит работу после сброса (выкл. по умолчанию)." : "If the agent stopped due to a quota limit, automatically resume once limits reset (off by default)."}</span>
            </div>
            <button type="button" class="switch${qa.autoContinueEnabled ? " is-on" : ""}" role="switch" aria-checked="${qa.autoContinueEnabled ? "true" : "false"}" data-action="toggle-quota-auto-bool" data-field="autoContinueEnabled" aria-label="${rv5EscapeHtml(isRu ? "Автопродолжение чата после восстановления лимитов" : "Auto-continue chat when limits restore")}"><span class="switch-thumb"></span></button>
          </div>
        </div>

        ${qa.autoContinueEnabled ? `
          <div class="card card-pad" style="display:flex;flex-direction:column;gap:10px">
            <div class="section-group" style="gap:5px">
              <span class="section-label">${isRu ? "Для каких чатов работает автопродолжение" : "Auto-Continue Scope"}</span>
              <div class="subtab-bar is-segmented">
                <button type="button" class="subtab-btn${qa.autoContinueScope === "all" ? " is-active" : ""}" data-action="set-quota-auto-scope" data-val="all">${isRu ? "Все чаты" : "All chats"}</button>
                <button type="button" class="subtab-btn${qa.autoContinueScope === "selected" ? " is-active" : ""}" data-action="set-quota-auto-scope" data-val="selected">${isRu ? "Выбранные" : "Selected"}</button>
                <button type="button" class="subtab-btn${qa.autoContinueScope === "current" ? " is-active" : ""}" data-action="set-quota-auto-scope" data-val="current">${isRu ? "Текущий чат" : "Current chat"}</button>
              </div>
            </div>

            ${qa.autoContinueScope === "selected" ? `
              <div class="section-group" style="gap:5px">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
                  <span class="section-label">${isRu ? "Выбранные чаты" : "Selected Chats"} (${selectedSet.size})</span>
                  ${curKey && !selectedSet.has(curKey) ? `<button type="button" class="btn btn-sm" data-action="add-current-chat-auto-continue">${isRu ? "+ Добавить текущий" : "+ Add current"}</button>` : ""}
                </div>
                ${knownChats.length > 0 ? `
                  <div class="rx-ac-chat-list">
                    ${knownChats.map((ch) => {
                      const checked = selectedSet.has(ch.chatKey);
                      return `
                        <div class="rx-ac-chat-row">
                          <span class="rx-ac-chat-name" title="${rv5EscapeHtml(ch.title)}">${rv5EscapeHtml(ch.title)}${ch.isCurrent ? ` <span class="nav-badge" style="margin-left:4px">${isRu ? "текущий" : "active"}</span>` : ""}</span>
                          <button type="button" class="switch${checked ? " is-on" : ""}" role="switch" aria-checked="${checked ? "true" : "false"}" data-action="toggle-quota-auto-chat" data-chat-key="${rv5EscapeHtml(ch.chatKey)}" aria-label="${rv5EscapeHtml(ch.title || ch.chatKey)}"><span class="switch-thumb"></span></button>
                        </div>
                      `;
                    }).join("")}
                  </div>
                ` : `<span class="row-desc">${isRu ? "Откройте нужный чат и нажмите «+ Добавить текущий»." : "Open a chat and click «+ Add current»."}</span>`}
              </div>
            ` : ""}

            ${qa.autoContinueScope === "current" ? `
              <div class="row-desc">${curKey
                ? (isRu ? `Привязано к чату: «${rv5EscapeHtml(curTitle)}»` : `Targeted chat: "${rv5EscapeHtml(curTitle)}"`)
                : (isRu ? "Откройте нужный чат — автопродолжение применится к нему." : "Open any chat — auto-continue will target it.")}</div>
            ` : ""}

            <div class="section-group" style="gap:5px">
              <span class="section-label">${isRu ? "Сообщение для автопродолжения" : "Auto-Continue Prompt"}</span>
              <input type="text" class="text-input" data-quota-auto-field="autoContinuePrompt" value="${rv5EscapeHtml(qa.autoContinuePrompt || "")}" placeholder="${rv5EscapeHtml(defaultContinuePrompt)}"/>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <span class="row-title" style="font-size:12px">${isRu ? "Сначала нажимать родную кнопку «Повторить»" : "Click native «Retry» button first if shown"}</span>
              <button type="button" class="switch${qa.autoContinueRetryFirst ? " is-on" : ""}" role="switch" aria-checked="${qa.autoContinueRetryFirst ? "true" : "false"}" data-action="toggle-quota-auto-bool" data-field="autoContinueRetryFirst" aria-label="${rv5EscapeHtml(isRu ? "Сначала нажимать кнопку «Повторить»" : "Click native Retry button first")}"><span class="switch-thumb"></span></button>
            </div>

            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;border-top:1px solid var(--rx-border)">
              <span class="row-desc">${waitingList.length > 0
                ? (isRu ? `В очереди ожидания лимита: ${waitingList.length}` : `Waiting for limit reset: ${waitingList.length}`)
                : (isRu ? "Сработает автоматически при ошибке лимита или по кнопке справа." : "Triggers automatically on limit error or via the manual arm button.")}</span>
              ${curKey ? (curIsArmed
                ? `<button type="button" class="btn btn-sm btn-danger" data-action="disarm-auto-continue" data-chat-key="${rv5EscapeHtml(curKey)}">${rv5UiIcon("close", 11)}<span>${isRu ? "Отменить для чата" : "Cancel for chat"}</span></button>`
                : `<button type="button" class="btn btn-sm btn-primary" data-action="arm-current-auto-continue">${rv5UiIcon("clock", 12)}<span>${isRu ? "Ждать лимит для этого чата" : "Arm for this chat"}</span></button>`) : ""}
            </div>

            ${waitingList.length > 0 ? `
              <div class="rx-ac-chat-list">
                ${waitingList.map((w) => `
                  <div class="rx-ac-chat-row">
                    <span class="rx-ac-chat-name" style="display:inline-flex;align-items:center;gap:5px">${rv5UiIcon("clock", 11)}<span>${rv5EscapeHtml(w.title || w.chatKey.slice(0, 12))} · ${rv5EscapeHtml(w.family === "gemini" ? "Gemini" : (w.family === "claudeGpt" ? "Claude/GPT" : (isRu ? "Любой" : "Any")))}</span></span>
                    <button type="button" class="btn btn-sm btn-ghost" style="padding:2px 6px" data-action="disarm-auto-continue" data-chat-key="${rv5EscapeHtml(w.chatKey)}" title="${isRu ? "Убрать из очереди" : "Remove"}">${rv5UiIcon("close", 11)}</button>
                  </div>
                `).join("")}
              </div>
            ` : ""}
          </div>
        ` : ""}
      </div>
    </details>

    ${quotaUsageHtml ? `<div class="section-group" style="margin-top:6px">${quotaUsageHtml}</div>` : ""}

    ${monitorHtml || exportHtml ? `
      <details class="rx-details" data-disc="limitsMonitor"${openDisc.limitsMonitor ? " open" : ""}>
        <summary>${isRu ? "Монитор скорости (TPS) и Экспорт в ZIP" : "Speed Monitor (TPS) & ZIP Export"}</summary>
        <div class="rx-details-body">
          ${monitorHtml || ""}
          ${exportHtml ? `<div style="border-top:1px solid var(--rx-border);padding-top:10px">${exportHtml}</div>` : ""}
        </div>
      </details>
    ` : ""}
  `;
}

/**
 * Interactive Keybinding Editor section.
 */
function rv5RenderKeybindingsHtml(keybindings, recordingId, isRu, kbOpts) {
  const kb = rv5NormalizeKeybindings(keybindings);
  const globalSummonEnabled = Boolean(kbOpts && kbOpts.globalSummonEnabled);
  const groups = [
    { id: "menu", title: isRu ? "Меню и навигация" : "Menu & Navigation" },
    { id: "design", title: isRu ? "Дизайн, темы и обои" : "Design, Themes & Wallpapers" },
    { id: "widgets", title: isRu ? "Виджеты, лимиты и скрины" : "Widgets, Limits & Screenshots" },
    { id: "agent", title: isRu ? "Агент и тумблеры" : "Agent & Toggles" },
  ];
  return `
    <div class="section-group">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span class="row-desc">${isRu ? "Кликните на клавишу и нажмите комбинацию (Ctrl/Alt + клавиша) или отдельную клавишу (PageUp, PageDown, Insert, Home, End, Pause, F1–F12, Numpad). Backspace — убрать, Esc — отмена." : "Click a shortcut and press a combo (Ctrl/Alt + key) or standalone key (PageUp, PageDown, Insert, Home, End, Pause, F1–F12, Numpad). Backspace clears, Esc cancels."}</span>
        <button type="button" class="btn btn-sm" data-action="reset-all-keybindings">${isRu ? "Сбросить" : "Reset All"}</button>
      </div>
      ${groups.map((g) => {
        const defs = RUDEX_KEYBINDING_DEFS.filter((d) => {
          if (d.group !== g.id) return false;
          if (!globalSummonEnabled && (d.id === "summonOsContext" || d.id === "summonOsVoice")) return false;
          return true;
        });
        return `
          <div class="section-group" style="margin-top:6px">
            <span class="section-label">${rv5EscapeHtml(g.title)}</span>
            <div class="card">
              ${defs.map((d) => {
                const isRec = recordingId === d.id;
                const val = kb[d.id] || "";
                return `
                  <div class="row-item">
                    <span class="row-title">${rv5EscapeHtml(isRu ? d.nameRu : d.nameEn)}</span>
                    <div style="display:flex;align-items:center;gap:4px;flex-shrink:0">
                      <button type="button" class="rx-kb-btn${isRec ? " is-recording" : ""}" data-action="record-keybinding" data-id="${rv5EscapeHtml(d.id)}">
                        ${isRec ? (isRu ? "Нажмите клавиши…" : "Press keys…") : (val ? rv5EscapeHtml(val) : (isRu ? "Не задано" : "Not set"))}
                      </button>
                      ${val ? `<button type="button" class="btn btn-sm btn-ghost" data-action="clear-keybinding" data-id="${rv5EscapeHtml(d.id)}" title="${isRu ? "Отключить" : "Clear"}">${rv5UiIcon("close", 11)}</button>` : ""}
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

/**
 * AGY Customization Workshop (Visual Rules, Skills, MCP Servers, Plugins & Hooks manager).
 */
function rv5RenderWorkshopHtml(wsState, isRu, pinnedSkills, opts) {
  const hideSubTabs = Boolean(opts && opts.hideSubTabs);
  const pendingConfirmKey = String((opts && opts.pendingConfirmKey) || "");
  const openDisc = opts && opts.openDisclosures && typeof opts.openDisclosures === "object" ? opts.openDisclosures : {};
  const data = wsState && wsState.data ? wsState.data : null;
  const scope = (wsState && wsState.scope) || "global";
  const sub = (wsState && wsState.sub) || "rules";
  const loading = Boolean(wsState && wsState.loading);
  const pinnedSet = new Set(Array.isArray(pinnedSkills) ? pinnedSkills : []);
  const filterScope = (arr) => (arr || []).filter((it) => scope === "all" || it.scope === scope || (scope === "global" && it.scope === "plugin"));
  const fmtScopeBadge = (raw) => {
    const s = String(raw || "").trim();
    const low = s.toLowerCase();
    const isWs = low === "workspace" || low === "project" || low === "проект";
    const isGlob = low === "global" || low === "глобально";
    const isPlug = low === "plugin" || low === "плагин";
    if (!isRu) return isWs ? "Project" : (isGlob ? "Global" : (isPlug ? "Plugin" : s));
    if (isWs) return "Проект";
    if (isGlob) return "Глобально";
    if (isPlug) return "Плагин";
    return s;
  };

  const rules = filterScope(data && data.rules);
  const skills = filterScope(data && data.skills);
  const mcps = filterScope(data && data.mcpServers);
  const plugins = (data && data.plugins) || [];
  const hooks = filterScope(data && data.hooks);
  const draft = (wsState && wsState.draft) || {};

  let contentHtml = "";
  if (loading && !data) {
    contentHtml = `<div class="empty-msg">${isRu ? "Сканирую кастомизации Antigravity…" : "Scanning Antigravity customizations…"}</div>`;
  } else if (sub === "rules") {
    const ruleFormOpen = Boolean(openDisc.wsCreateRule || draft.ruleFileName || draft.ruleBody);
    contentHtml = `
      <details class="rx-details" data-disc="wsCreateRule"${ruleFormOpen ? " open" : ""}>
        <summary>${isRu ? "+ Создать новое правило (Rules)" : "+ New Rule"}</summary>
        <div class="rx-details-body">
          <input type="text" class="text-input" data-ws-draft="ruleFileName" value="${rv5EscapeHtml(draft.ruleFileName || "")}" placeholder="${isRu ? "Имя файла, напр. code-style.md" : "File name, e.g. code-style.md"}"/>
          <textarea class="editor-box" style="min-height:74px" data-ws-draft="ruleBody" placeholder="${isRu ? "Напишите правило в свободной форме…" : "Write your guideline…"}">${rv5EscapeHtml(draft.ruleBody || "")}</textarea>
          <div style="display:flex;justify-content:flex-end">
            <button type="button" class="btn btn-sm btn-primary" data-action="ws-save-rule">${isRu ? "Создать правило" : "Create Rule"}</button>
          </div>
        </div>
      </details>
      ${rules.length === 0 ? `<div class="empty-msg">${isRu ? "Правил в этой области пока нет." : "No rules found."}</div>` : rules.map((r) => `
        <div class="rx-ws-card">
          <div class="rx-ws-head">
            <div style="min-width:0">
              <div class="row-title">${rv5EscapeHtml(r.name)} <span class="nav-badge">${rv5EscapeHtml(fmtScopeBadge(r.scope))}</span></div>
              <div class="row-desc" style="font-size:10.5px;font-family:var(--rx-font-mono);overflow:hidden;text-overflow:ellipsis">${rv5EscapeHtml(r.path)}</div>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0">
              <button type="button" class="switch${r.enabled ? " is-on" : ""}" role="switch" aria-checked="${r.enabled ? "true" : "false"}" data-action="ws-toggle-rule" data-path="${rv5EscapeHtml(r.path)}" data-enabled="${r.enabled ? "1" : "0"}" aria-label="${rv5EscapeHtml((isRu ? "Правило: " : "Rule: ") + (r.name || r.path || ""))}"><span class="switch-thumb"></span></button>
              <button type="button" class="btn btn-sm" data-action="ws-open-path" data-path="${rv5EscapeHtml(r.path)}" title="${isRu ? "Открыть файл" : "Reveal"}">${rv5UiIcon("arrowUpRight", 12)}</button>
              ${pendingConfirmKey === `ws-delete-rule:${r.path}`
                ? `<span class="rx-inline-confirm-row"><button type="button" class="btn btn-sm btn-danger" data-action="ws-delete-rule" data-path="${rv5EscapeHtml(r.path)}" data-confirmed="1">${isRu ? "Удалить?" : "Delete?"}</button><button type="button" class="btn btn-sm btn-ghost" data-action="cancel-inline-confirm">${isRu ? "Нет" : "No"}</button></span>`
                : `<button type="button" class="btn btn-sm" data-action="ws-delete-rule" data-path="${rv5EscapeHtml(r.path)}" title="${isRu ? "Удалить" : "Delete"}">${rv5UiIcon("close", 12)}</button>`}
            </div>
          </div>
          <div class="row-desc" style="font-size:11.5px;white-space:pre-wrap;max-height:56px;overflow:hidden">${rv5EscapeHtml((r.body || r.content || "").trim().slice(0, 220))}</div>
        </div>
      `).join("")}
    `;
  } else if (sub === "skills") {
    const skillFormOpen = Boolean(openDisc.wsCreateSkill || draft.skillName || draft.skillDesc || draft.skillBody);
    contentHtml = `
      <details class="rx-details" data-disc="wsCreateSkill"${skillFormOpen ? " open" : ""}>
        <summary>${isRu ? "+ Создать новый скилл (без ручного YAML)" : "+ Skill Creator"}</summary>
        <div class="rx-details-body">
          <div class="control-grid-2">
            <input type="text" class="text-input" data-ws-draft="skillName" value="${rv5EscapeHtml(draft.skillName || "")}" placeholder="${isRu ? "Название скилла" : "Skill name"}"/>
            <input type="text" class="text-input" data-ws-draft="skillDesc" value="${rv5EscapeHtml(draft.skillDesc || "")}" placeholder="${isRu ? "Когда запускать скилл?" : "When to trigger?"}"/>
          </div>
          <textarea class="editor-box" style="min-height:74px" data-ws-draft="skillBody" placeholder="${isRu ? "Инструкция скилла…" : "Skill instructions…"}">${rv5EscapeHtml(draft.skillBody || "")}</textarea>
          <div style="display:flex;justify-content:flex-end">
            <button type="button" class="btn btn-sm btn-primary" data-action="ws-save-skill">${isRu ? "Создать скилл" : "Create Skill"}</button>
          </div>
        </div>
      </details>
      ${skills.length === 0 ? `<div class="empty-msg">${isRu ? "Скиллы не найдены." : "No skills found."}</div>` : skills.map((sk) => {
        const isPinned = pinnedSet.has(sk.name);
        return `
        <div class="rx-ws-card">
          <div class="rx-ws-head">
            <div style="min-width:0">
              <div class="row-title">${rv5EscapeHtml(sk.name)} <span class="nav-badge">${rv5EscapeHtml(sk.plugin || fmtScopeBadge(sk.scope))}</span>${isPinned ? ` <span class="badge-active">${rv5UiIcon("starFilled", 10)}<span>${isRu ? "Закреплён" : "Pinned"}</span></span>` : ""}</div>
              <div class="row-desc">${rv5EscapeHtml(sk.description || sk.path)}</div>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0">
              <button type="button" class="btn btn-sm${isPinned ? " btn-primary" : ""}" data-action="ws-pin-skill" data-name="${rv5EscapeHtml(sk.name)}" title="${isPinned ? (isRu ? "Открепить от агента" : "Unpin from Agent") : (isRu ? "Прикрепить к агенту" : "Pin to Agent")}">${rv5UiIcon(isPinned ? "starFilled" : "star", 12)}</button>
              <button type="button" class="btn btn-sm" data-action="ws-open-path" data-path="${rv5EscapeHtml(sk.dir || sk.path)}" title="${isRu ? "Открыть папку" : "Reveal"}">${rv5UiIcon("arrowUpRight", 12)}</button>
            </div>
          </div>
        </div>
      `;
      }).join("")}
    `;
  } else if (sub === "mcp") {
    const mcpFormOpen = Boolean(openDisc.wsCreateMcp || draft.mcpName || draft.mcpCommand || draft.mcpUrl);
    contentHtml = `
      <details class="rx-details" data-disc="wsCreateMcp"${mcpFormOpen ? " open" : ""}>
        <summary>${isRu ? "+ Добавить MCP-сервер" : "+ Add MCP Server"}</summary>
        <div class="rx-details-body">
          <div class="control-grid-2">
            <input type="text" class="text-input" data-ws-draft="mcpName" value="${rv5EscapeHtml(draft.mcpName || "")}" placeholder="${isRu ? "Имя (напр. github)" : "Name"}"/>
            <input type="text" class="text-input" data-ws-draft="mcpCommand" value="${rv5EscapeHtml(draft.mcpCommand || "")}" placeholder="${isRu ? "Команда (npx, uvx…)" : "Command"}"/>
          </div>
          <div class="control-grid-2">
            <input type="text" class="text-input" data-ws-draft="mcpArgs" value="${rv5EscapeHtml(draft.mcpArgs || "")}" placeholder="${isRu ? "Аргументы через пробел" : "Args"}"/>
            <input type="text" class="text-input" data-ws-draft="mcpUrl" value="${rv5EscapeHtml(draft.mcpUrl || "")}" placeholder="${isRu ? "Или HTTP/SSE URL" : "Or URL"}"/>
          </div>
          <div style="display:flex;justify-content:flex-end">
            <button type="button" class="btn btn-sm btn-primary" data-action="ws-save-mcp">${isRu ? "Сохранить MCP" : "Save MCP"}</button>
          </div>
        </div>
      </details>
      ${mcps.length === 0 ? `<div class="empty-msg">${isRu ? "MCP-серверы не настроены." : "No MCP servers configured."}</div>` : mcps.map((m) => `
        <div class="rx-ws-card">
          <div class="rx-ws-head">
            <div style="min-width:0">
              <div class="row-title">${rv5EscapeHtml(m.name)} <span class="nav-badge">${rv5EscapeHtml(fmtScopeBadge(m.scope))}</span></div>
              <div class="row-desc" style="font-family:var(--rx-font-mono);font-size:11px">${rv5EscapeHtml(m.url || [m.command].concat(m.args || []).join(" "))}</div>
            </div>
            <div style="display:flex;gap:5px;flex-shrink:0;align-items:center">
              ${m.scope === "plugin"
                ? `<span class="nav-badge" title="${isRu ? "Управляется плагином" : "Managed by plugin"}">${isRu ? "Плагин" : "Plugin"}</span>${m.path ? `<button type="button" class="btn btn-sm" data-action="ws-open-path" data-path="${rv5EscapeHtml(m.path)}" title="${isRu ? "Открыть конфиг плагина" : "Open plugin config"}">${rv5UiIcon("arrowUpRight", 12)}</button>` : ""}`
                : `<button type="button" class="switch${!m.disabled ? " is-on" : ""}" role="switch" aria-checked="${!m.disabled ? "true" : "false"}" data-action="ws-toggle-mcp" data-name="${rv5EscapeHtml(m.name)}" data-scope="${rv5EscapeHtml(m.scope)}" data-disabled="${m.disabled ? "1" : "0"}" aria-label="${rv5EscapeHtml("MCP: " + (m.name || ""))}"><span class="switch-thumb"></span></button>
              ${pendingConfirmKey === `ws-delete-mcp:${m.scope || "global"}:${m.name}`
                ? `<span class="rx-inline-confirm-row"><button type="button" class="btn btn-sm btn-danger" data-action="ws-delete-mcp" data-name="${rv5EscapeHtml(m.name)}" data-scope="${rv5EscapeHtml(m.scope)}" data-confirmed="1">${isRu ? "Удалить?" : "Delete?"}</button><button type="button" class="btn btn-sm btn-ghost" data-action="cancel-inline-confirm">${isRu ? "Нет" : "No"}</button></span>`
                : `<button type="button" class="btn btn-sm" data-action="ws-delete-mcp" data-name="${rv5EscapeHtml(m.name)}" data-scope="${rv5EscapeHtml(m.scope)}" title="${isRu ? "Удалить" : "Delete"}">${rv5UiIcon("close", 12)}</button>`}`}
            </div>
          </div>
        </div>
      `).join("")}
    `;
  } else {
    contentHtml = `
      <span class="section-label">${isRu ? `Плагины (${plugins.length})` : `Plugins (${plugins.length})`}</span>
      ${plugins.map((p) => `
        <div class="rx-ws-card">
          <div class="rx-ws-head">
            <div><div class="row-title">${rv5EscapeHtml(p.name)} ${p.version ? `<span class="nav-badge">v${rv5EscapeHtml(p.version)}</span>` : ""}</div><div class="row-desc">${rv5EscapeHtml(p.description || p.dir)}</div></div>
            <button type="button" class="btn btn-sm" data-action="ws-open-path" data-path="${rv5EscapeHtml(p.dir)}" title="${isRu ? "Открыть папку" : "Reveal"}">${rv5UiIcon("arrowUpRight", 12)}</button>
          </div>
        </div>
      `).join("")}
      <span class="section-label" style="margin-top:6px">${isRu ? `Активные хуки (${hooks.length})` : `Active Hooks (${hooks.length})`}</span>
      ${hooks.map((h) => `
        <div class="rx-ws-card">
          <div class="rx-ws-head">
            <div><div class="row-title">${rv5EscapeHtml(h.name)} <span class="nav-badge">${rv5EscapeHtml(fmtScopeBadge(h.source))}</span></div><div class="row-desc">${rv5EscapeHtml((h.events || []).join(" · "))}</div></div>
            <button type="button" class="btn btn-sm" data-action="ws-open-path" data-path="${rv5EscapeHtml(h.path)}" title="${isRu ? "Открыть файл" : "Reveal"}">${rv5UiIcon("arrowUpRight", 12)}</button>
          </div>
        </div>
      `).join("")}
    `;
  }

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
      <div class="subtab-bar is-segmented" style="margin:0">
        <button type="button" class="subtab-btn${scope === "global" ? " is-active" : ""}" data-action="ws-set-scope" data-val="global">${isRu ? "Глобально" : "Global"}</button>
        <button type="button" class="subtab-btn${scope === "workspace" ? " is-active" : ""}" data-action="ws-set-scope" data-val="workspace">${isRu ? "Проект" : "Project"}</button>
        <button type="button" class="subtab-btn${scope === "all" ? " is-active" : ""}" data-action="ws-set-scope" data-val="all">${isRu ? "Всё" : "All"}</button>
      </div>
      <button type="button" class="btn btn-sm" data-action="ws-refresh">${rv5UiIcon("refresh", 12)}<span>${isRu ? "Обновить" : "Refresh"}</span></button>
    </div>
    ${hideSubTabs ? "" : `
      <div class="subtab-bar">
        <button type="button" class="subtab-btn${sub === "rules" ? " is-active" : ""}" data-action="ws-set-sub" data-val="rules">${isRu ? "Правила" : "Rules"} (${rules.length})</button>
        <button type="button" class="subtab-btn${sub === "skills" ? " is-active" : ""}" data-action="ws-set-sub" data-val="skills">${isRu ? "Скиллы" : "Skills"} (${skills.length})</button>
        <button type="button" class="subtab-btn${sub === "mcp" ? " is-active" : ""}" data-action="ws-set-sub" data-val="mcp">MCP (${mcps.length})</button>
        <button type="button" class="subtab-btn${sub === "hooks" ? " is-active" : ""}" data-action="ws-set-sub" data-val="hooks">${isRu ? "Плагины и Хуки" : "Plugins & Hooks"}</button>
      </div>
    `}
    ${contentHtml}
  `;
}

/**
 * Slim, unobtrusive Chat Dock directly above native Antigravity composer:
 * - Left: Simple Agent Toggles chip ("Инструменты · Авто ▾" or active toggle names)
 * - No extra "Screen" or "Live edit" clutter buttons (live edits work via native Enter/Send,
 *   and screenshot pencil editing opens directly from any opened screenshot / attached thumbnail).
 * - Queue capsule auto-hides delivered items after 4 seconds (plus manual ✕ dismiss)
 */
function rv5BuildChatDockHtml(ctx) {
  const { agentProfile, defaultProfile, personaEnabled, canQuickEnablePersona, voiceInputMode, sshFleetInfo, sshPopoverOpen, liveEdits, dismissedIds, liveEditInline, popoverOpen, contextPopoverOpen, contextInfo, waitingEntry, isRu, inlineTriggerMounted, toolsButtonVisible } = ctx;
  const hasPersona = Boolean(personaEnabled);
  const ap = rv5NormalizeAgentProfile(agentProfile);
  const le = Object.assign({}, RUDEX_LIVE_EDIT_DEFAULTS, liveEditInline || {});
  const dismissed = dismissedIds || new Set();

  const pendingItems = (liveEdits || []).filter((it) => it && it.status === "pending");
  const recentDelivered = (liveEdits || []).filter(
    (it) => it && it.status === "delivered" && !dismissed.has(it.id) && Date.now() - (it.deliveredAt || 0) < 4000
  ).slice(-1);
  const showStrip = Boolean(le.showQueueStrip);
  const queueItems = showStrip ? pendingItems.concat(recentDelivered) : [];

  const dockPlacement = le.dockPlacement || "inline";
  const allowToolsBtn = toolsButtonVisible !== false && le.showChatDock !== false;
  const showFloatingChip = allowToolsBtn && !(inlineTriggerMounted && (dockPlacement === "inline" || dockPlacement === "compact-icon"));
  const sfBar = sshFleetInfo && typeof sshFleetInfo === "object" && sshFleetInfo.enabled === true ? sshFleetInfo : null;
  const showSshPill = Boolean(sfBar && sfBar.showComposerBar === true);
  const showCtx = le.showContextMeter === true;
  const hasWaiting = Boolean(waitingEntry && waitingEntry.chatKey);
  if (!showFloatingChip && !showSshPill && !showCtx && !hasWaiting && queueItems.length === 0 && !popoverOpen && !contextPopoverOpen && !sshPopoverOpen) return "";

  let sshPillHtml = "";
  let sshPopHtml = "";
  if (showSshPill || sshPopoverOpen) {
    const sfAll = sfBar && Array.isArray(sfBar.allHosts) ? sfBar.allHosts : (sfBar && Array.isArray(sfBar.hosts) ? sfBar.hosts : []);
    const sfAttached = sfAll.filter((h) => h && h.attached !== false);
    const curTarget = String((sfBar && sfBar.activeTarget) || "auto").toLowerCase();
    const curHostObj = sfAttached.find((h) => String(h.id || "").toLowerCase() === curTarget) || null;
    const sshTermIco = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2"/><path d="M4.6 6.2L6.8 8 4.6 9.8M8 10h3.2"/></svg>`;
    const sshPcIco = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.8" y="2.6" width="12.4" height="8.4" rx="1.6"/><path d="M5.5 13.4h5M8 11v2.4"/></svg>`;
    const chevIco = `<svg class="rx-agent-chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.25L8 9.75l3.5-3.5"/></svg>`;
    let pillIco = sshTermIco;
    let pillLabel = isRu ? "SSH-хост" : "SSH Host";
    let pillActive = false;
    let pillExtraBadges = "";
    if (sfAttached.length > 0) {
      if (curTarget === "off") {
        pillIco = sshTermIco;
        pillLabel = isRu ? "VPS · Выкл" : "VPS · Off";
        pillActive = false;
      } else if (curTarget === "local") {
        pillIco = sshPcIco;
        pillLabel = isRu ? "Этот компьютер" : "This computer";
      } else if (curHostObj) {
        pillIco = sshTermIco;
        pillLabel = `${curHostObj.badge || curHostObj.id} · ${curHostObj.label || curHostObj.id}`;
        pillActive = true;
        if (curHostObj.readOnly) pillExtraBadges = `<span class="rx-ssh-pill-tag is-ro">RO</span>`;
      } else {
        pillIco = sshTermIco;
        pillLabel = isRu ? `SSH · ${sfAttached.length} VPS` : `SSH · ${sfAttached.length} VPS`;
        pillActive = true;
        pillExtraBadges = `<span class="rx-ssh-pill-tag">${rv5EscapeHtml(sfAttached.slice(0, 3).map((h) => h.badge || h.id).join("·"))}${sfAttached.length > 3 ? `+${sfAttached.length - 3}` : ""}</span>`;
      }
    }
    const pillTip = sfAttached.length > 0
      ? (curTarget === "off"
          ? (isRu ? "VPS-инструменты выключены для этого чата · Клик — включить или выбрать хост" : "VPS tools are disabled for this chat · Click to enable or choose a host")
          : (isRu
              ? `Мульти-VPS (${sfAttached.length} в окне) · Цель чата: ${curTarget === "auto" ? "Авто (агент переключается сам)" : curTarget}. Клик — открыть список SSH-хостов`
              : `Multi-VPS (${sfAttached.length} attached) · Chat target: ${curTarget}. Click to open SSH hosts`))
      : (isRu ? "SSH-хост и Мульти-VPS · Клик для подключения серверов" : "SSH Host & Multi-VPS · Click to connect servers");

    if (showSshPill) {
      sshPillHtml = `
        <button type="button" class="rx-ssh-pill${pillActive ? " is-active" : ""}${sshPopoverOpen ? " is-open" : ""}" data-action="toggle-ssh-popover" title="${rv5EscapeHtml(pillTip)}">
          ${sfAttached.length > 0 && curTarget !== "local" && curTarget !== "off" ? '<span class="rx-ssh-dot" aria-hidden="true"></span>' : ""}
          ${pillIco}
          <span class="rx-ssh-pill-lbl">${rv5EscapeHtml(pillLabel)}</span>
          ${pillExtraBadges}
          ${chevIco}
        </button>
      `;
    }

    if (sshPopoverOpen) {
      const searchVal = String((sfBar && sfBar.searchQuery) || "");
      const searchLow = searchVal.trim().toLowerCase();
      const matchQ = (hay) => !searchLow || String(hay || "").toLowerCase().includes(searchLow);
      const recentList = sfBar && Array.isArray(sfBar.recentHosts) ? sfBar.recentHosts : [];
      const configList = sfBar && Array.isArray(sfBar.configHosts) ? sfBar.configHosts : [];
      const configuredSshSet = new Set(sfAll.map((h) => String(h.sshHost || "").toLowerCase()));
      const seenDisc = new Set();
      const quickEntries = [];
      for (let i = 0; i < recentList.length; i += 1) {
        const r = recentList[i];
        const key = String((r && r.sshHost) || "").toLowerCase();
        if (!key || seenDisc.has(key)) continue;
        seenDisc.add(key);
        quickEntries.push(Object.assign({}, r, { isRecent: true, alreadyConfigured: configuredSshSet.has(key) }));
      }
      for (let i = 0; i < configList.length; i += 1) {
        const cItem = configList[i];
        const key = String((cItem && cItem.sshHost) || "").toLowerCase();
        if (!key || seenDisc.has(key)) continue;
        seenDisc.add(key);
        quickEntries.push(Object.assign({}, cItem, { isRecent: false, alreadyConfigured: configuredSshSet.has(key) }));
      }
      const clockIco = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.6 8a5.4 5.4 0 1 0 1.4-3.6L2.4 5.8"/><path d="M2.4 3.2v2.6H5"/><path d="M8 5.2V8l2 1.2"/></svg>`;
      const searchIco = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.2" cy="7.2" r="4.6"/><path d="M10.8 10.8L14 14"/></svg>`;
      const extIco = `<svg width="11.5" height="11.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3.5h6v6M12.5 3.5L6 10"/><path d="M10.5 10.5v2h-7v-7h2"/></svg>`;
      const checkIco = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4l3 3 6.6-6.6"/></svg>`;
      const loadingDisc = Boolean(sfBar && sfBar.discoverLoading && quickEntries.length === 0);

      sshPopHtml = `
        <div class="rx-ssh-popover" data-role="sshQuickPopover">
          <div class="rx-ssh-pop-search-wrap">
            ${searchIco}
            <input type="text" class="rx-ssh-pop-search" data-role="sshPopSearch" value="${rv5EscapeHtml(searchVal)}" placeholder="${rv5EscapeHtml(isRu ? "Поиск хостов…" : "Search hosts…")}" aria-label="${rv5EscapeHtml(isRu ? "Поиск SSH-хостов" : "Search SSH hosts")}"/>
          </div>
          <div class="rx-ssh-pop-body">
            ${sfAll.length > 0 ? `
              <div class="rx-ssh-pop-sec">${rv5EscapeHtml(isRu ? `Мульти-VPS в окне (${sfAttached.length}/${sfAll.length})` : `Multi-VPS in window (${sfAttached.length}/${sfAll.length})`)}</div>
              <button type="button" class="rx-ssh-pop-item${curTarget === "auto" ? " is-selected" : ""}" data-action="ssh-set-chat-target" data-val="auto" data-ssh-search-item="${rv5EscapeHtml("авто auto все all multi")}"${matchQ("авто auto все all multi") ? "" : ' style="display:none"'}>
                <span class="rx-ssh-pop-item-main">
                  ${sshTermIco}
                  <span class="rx-ssh-pop-item-txt">${rv5EscapeHtml(isRu ? `Авто (все ${sfAttached.length} VPS)` : `Auto (all ${sfAttached.length} VPS)`)}</span>
                </span>
                ${curTarget === "auto" ? `<span class="rx-ssh-pop-chk">${checkIco}</span>` : ""}
              </button>
              <button type="button" class="rx-ssh-pop-item${curTarget === "local" ? " is-selected" : ""}" data-action="ssh-set-chat-target" data-val="local" data-ssh-search-item="${rv5EscapeHtml("этот компьютер локально local this computer")}"${matchQ("этот компьютер локально local this computer") ? "" : ' style="display:none"'}>
                <span class="rx-ssh-pop-item-main">
                  ${sshPcIco}
                  <span class="rx-ssh-pop-item-txt">${isRu ? "Этот компьютер" : "This computer"}</span>
                </span>
                ${curTarget === "local" ? `<span class="rx-ssh-pop-chk">${checkIco}</span>` : ""}
              </button>
              <button type="button" class="rx-ssh-pop-item${curTarget === "off" ? " is-selected" : ""}" data-action="ssh-set-chat-target" data-val="off" data-ssh-search-item="${rv5EscapeHtml("выкл выключить отключить off disable none")}"${matchQ("выкл выключить отключить off disable none") ? "" : ' style="display:none"'}>
                <span class="rx-ssh-pop-item-main">
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.6"/><path d="M4.2 11.8l7.6-7.6"/></svg>
                  <span class="rx-ssh-pop-item-txt">${isRu ? "Выключить VPS в этом чате" : "Disable VPS in this chat"}</span>
                </span>
                ${curTarget === "off" ? `<span class="rx-ssh-pop-chk">${checkIco}</span>` : ""}
              </button>
              ${sfAll.map((h) => {
                const isAtt = h.attached !== false;
                const isSel = isAtt && curTarget === String(h.id || "").toLowerCase();
                const searchHay = `${h.id} ${h.label} ${h.badge} ${h.sshHost} ${(h.aliases || []).join(" ")} ${h.role || ""}`;
                return `
                  <div class="rx-ssh-pop-row${isSel ? " is-selected" : ""}${isAtt ? "" : " is-detached"}" data-ssh-search-item="${rv5EscapeHtml(searchHay)}"${matchQ(searchHay) ? "" : ' style="display:none"'}>
                    <button type="button" class="rx-ssh-pop-row-btn" data-action="${isAtt ? "ssh-set-chat-target" : "ssh-toggle-host-attached"}" data-val="${rv5EscapeHtml(h.id)}" data-id="${rv5EscapeHtml(h.id)}" title="${rv5EscapeHtml(`${h.label} (${h.sshHost})${h.role ? ` — ${h.role}` : ""}`)}">
                      <span class="rx-ssh-pop-badge">${rv5EscapeHtml(h.badge || h.id)}</span>
                      <span class="rx-ssh-pop-row-info">
                        <span class="rx-ssh-pop-item-txt">${rv5EscapeHtml(h.label || h.id)}</span>
                        ${h.sshHost && h.sshHost !== h.label ? `<span class="rx-ssh-pop-sub">${rv5EscapeHtml(h.sshHost)}</span>` : ""}
                      </span>
                      ${h.readOnly ? '<span class="rx-ssh-pill-tag is-ro">RO</span>' : ""}
                      ${isSel ? `<span class="rx-ssh-pop-chk">${checkIco}</span>` : ""}
                    </button>
                    <button type="button" class="rx-ssh-pop-act${isAtt ? " is-on" : ""}" data-action="ssh-toggle-host-attached" data-id="${rv5EscapeHtml(h.id)}" title="${rv5EscapeHtml(isAtt ? (isRu ? "Отключить из этого окна" : "Detach from window") : (isRu ? "Подключить в это окно" : "Attach to window"))}">${isAtt ? "●" : "○"}</button>
                    <button type="button" class="rx-ssh-pop-act" data-action="ssh-open-native-window" data-host="${rv5EscapeHtml(h.sshHost)}" title="${rv5EscapeHtml(isRu ? `Открыть отдельное SSH-окно (${h.sshHost})` : `Open native SSH window (${h.sshHost})`)}">${extIco}</button>
                  </div>
                `;
              }).join("")}
            ` : ""}

            ${(quickEntries.length > 0 || loadingDisc) ? `
              ${sfAll.length > 0 ? '<div class="rx-pop-divider" style="margin:4px 0"></div>' : ""}
              <div class="rx-ssh-pop-sec">${isRu ? "Недавние" : "Recent"}</div>
              ${loadingDisc ? `<div class="rx-ssh-pop-empty">${isRu ? "Загрузка хостов…" : "Loading hosts…"}</div>` : quickEntries.map((q) => {
                const hay = `${q.sshHost} ${q.hostName || ""} ${q.user || ""} ${q.suggestedBadge || ""}`;
                return `
                  <div class="rx-ssh-pop-row" data-ssh-search-item="${rv5EscapeHtml(hay)}"${matchQ(hay) ? "" : ' style="display:none"'}>
                    <button type="button" class="rx-ssh-pop-row-btn" data-action="ssh-open-native-window" data-host="${rv5EscapeHtml(q.sshHost)}" title="${rv5EscapeHtml(isRu ? `Открыть SSH-окно: ${q.sshHost}` : `Open SSH window: ${q.sshHost}`)}">
                      <span class="rx-ssh-pop-ico">${q.isRecent ? clockIco : sshTermIco}</span>
                      <span class="rx-ssh-pop-row-info">
                        <span class="rx-ssh-pop-item-txt">${rv5EscapeHtml(q.sshHost)}</span>
                        ${q.hostName && q.hostName !== q.sshHost ? `<span class="rx-ssh-pop-sub">${rv5EscapeHtml((q.user ? `${q.user}@` : "") + q.hostName)}</span>` : ""}
                      </span>
                    </button>
                    ${q.alreadyConfigured
                      ? `<span class="rx-ssh-pill-tag" title="${rv5EscapeHtml(isRu ? "Уже в Мульти-VPS" : "Already in Multi-VPS")}">VPS</span>`
                      : `<button type="button" class="rx-ssh-pop-add-mini" data-action="ssh-quick-attach" data-host="${rv5EscapeHtml(q.sshHost)}" title="${rv5EscapeHtml(isRu ? "Подключить этот сервер в Мульти-VPS этого окна" : "Attach to this window's Multi-VPS fleet")}">${isRu ? "+ В окно" : "+ Attach"}</button>`}
                  </div>
                `;
              }).join("")}
            ` : (sfAll.length === 0 ? `<div class="rx-ssh-pop-empty">${isRu ? "Нет недавних SSH-хостов" : "No recent SSH hosts"}</div>` : "")}
          </div>
          <div class="rx-pop-divider" style="margin:2px 0"></div>
          <div class="rx-ssh-pop-foot">
            <button type="button" class="rx-ssh-pop-item" data-action="ssh-open-add-modal">
              <span class="rx-ssh-pop-item-main">
                <span style="font-size:15px;line-height:1;width:13px;text-align:center">+</span>
                <span class="rx-ssh-pop-item-txt">${isRu ? "Подключиться к SSH-хосту…" : "Connect to SSH host…"}</span>
              </span>
            </button>
            <button type="button" class="rx-ssh-pop-act" data-action="open-ssh-tab" title="${rv5EscapeHtml(isRu ? "Открыть настройки Мульти-VPS в Rudex Studio" : "Open Multi-VPS settings in Rudex Studio")}" style="padding:0 8px;width:auto;font-size:11px">${isRu ? "Настройки ↗" : "Settings ↗"}</button>
          </div>
        </div>
      `;
    }
  }

  let ctxPillHtml = "";
  let ctxPopHtml = "";
  if (showCtx) {
    const ci = contextInfo && typeof contextInfo === "object" ? contextInfo : {};
    const rawModel = String(ci.modelName || "").trim();
    const resolved = typeof rv5ResolveModelContextWindow === "function"
      ? rv5ResolveModelContextWindow(rawModel)
      : { maxTokens: 200000, windowLabel: "200K", shortModel: rawModel.slice(0, 18) };
    const fmtTok = typeof rv5FormatContextTokens === "function" ? rv5FormatContextTokens : (v) => String(v);
    const usedTokens = Math.max(0, Math.round(Number(ci.usedTokens) || 0));
    const maxTokens = Math.max(1000, resolved.maxTokens);
    const rawPct = (usedTokens / maxTokens) * 100;
    const pctClamped = Math.max(0, Math.min(100, rawPct));
    const pctDisp = pctClamped > 0 && pctClamped < 1 ? "<1%" : `${Math.round(pctClamped)}%`;
    const pctExact = `${pctClamped.toFixed(pctClamped >= 10 ? 0 : 1)}%`;
    const sevCls = pctClamped >= 85 ? " is-crit" : (pctClamped >= 60 ? " is-warn" : "");
    const approx = !ci.exact && usedTokens > 0 ? "~" : "";
    const usedStr = `${approx}${fmtTok(usedTokens)}`;
    const remTokens = Math.max(0, maxTokens - usedTokens);
    const chatLabel = ci.isNewChat
      ? (isRu ? "Новый чат" : "New chat")
      : (String(ci.chatTitle || "").trim() || (isRu ? "Текущий чат" : "Current chat"));
    const tip = isRu
      ? `Контекст чата «${chatLabel}»: ${usedStr} / ${resolved.windowLabel} (${pctExact}) · Модель: ${rawModel || "не определена"}`
      : `Chat "${chatLabel}" context: ${usedStr} / ${resolved.windowLabel} (${pctExact}) · Model: ${rawModel || "unknown"}`;

    ctxPillHtml = `
      <div class="rx-dock-right">
        <button type="button" class="rx-ctx-pill${sevCls}" data-action="toggle-context-popover" title="${rv5EscapeHtml(tip)}">
          <span class="rx-ctx-bar"><span class="rx-ctx-fill" style="width:${pctClamped.toFixed(1)}%"></span></span>
          ${resolved.shortModel ? `<span class="rx-ctx-model">${rv5EscapeHtml(resolved.shortModel)}</span>` : ""}
          <span class="rx-ctx-nums">${rv5EscapeHtml(usedStr)} / ${rv5EscapeHtml(resolved.windowLabel)}</span>
          <span class="rx-ctx-pct">${rv5EscapeHtml(pctDisp)}</span>
        </button>
      </div>
    `;

    if (contextPopoverOpen) {
      ctxPopHtml = `
        <div class="rx-ctx-popover" data-role="contextWindowPopover">
          <div style="font-size:12px;font-weight:560;color:var(--rx-theme-muted, var(--rx-muted))">${isRu ? "Контекстное окно модели" : "Model Context Window"}</div>
          <div style="display:flex;align-items:baseline;justify-content:space-between;gap:8px">
            <strong style="font-size:13.5px;font-weight:620;color:var(--rx-theme-fg-strong, var(--rx-fg-strong))">${rv5EscapeHtml(pctExact)} ${isRu ? "занято" : "used"}</strong>
            <span style="font-size:11.5px;color:var(--rx-theme-muted, var(--rx-muted))">${rv5EscapeHtml(usedStr)} ${isRu ? "из" : "of"} ${rv5EscapeHtml(resolved.windowLabel)} ${isRu ? "токенов" : "tokens"}</span>
          </div>
          <div class="rx-ctx-pop-track"><div class="rx-ctx-pop-fill${sevCls}" style="width:${pctClamped.toFixed(1)}%"></div></div>
          <div class="rx-ctx-pop-grid rx-ctx-pop-legend">
            <div class="rx-ctx-pop-row"><span style="display:inline-flex;align-items:center;gap:6px"><i class="rx-ctx-pop-dot${sevCls}" style="background:${pctClamped >= 85 ? "var(--rx-danger, #ef4444)" : (pctClamped >= 60 ? "var(--rx-warning, #f59e0b)" : "var(--rx-theme-fg-strong, #f4f4f6)")}"></i>${isRu ? "Занято" : "Used"}</span><b>${rv5EscapeHtml(usedStr)} / ${rv5EscapeHtml(resolved.windowLabel)}</b></div>
            <div class="rx-ctx-pop-row"><span style="display:inline-flex;align-items:center;gap:6px"><i class="rx-ctx-pop-dot" style="background:color-mix(in srgb, var(--rx-theme-fg-strong, #fff) 24%, transparent)"></i>${isRu ? "Свободно" : "Free"}</span><b>${rv5EscapeHtml(fmtTok(remTokens))} ${isRu ? "ток." : "tok"}</b></div>
          </div>
          <div class="rx-pop-divider" style="margin:2px 0"></div>
          <div class="rx-ctx-pop-grid">
            <div class="rx-ctx-pop-row"><span>${isRu ? "Чат" : "Chat"}</span><b title="${rv5EscapeHtml(chatLabel)}">${rv5EscapeHtml(chatLabel)}</b></div>
            <div class="rx-ctx-pop-row"><span>${isRu ? "Модель" : "Model"}</span><b title="${rv5EscapeHtml(rawModel || "—")}">${rv5EscapeHtml(rawModel || (isRu ? "Не определена" : "Unknown"))}</b></div>
            <div class="rx-ctx-pop-row"><span>${isRu ? "Источник" : "Source"}</span><b>${ci.exact ? (isRu ? "Точно (лог чата)" : "Exact (transcript)") : (isRu ? "Оценка по чату" : "Chat estimate")}</b></div>
          </div>
        </div>
      `;
    }
  }

  const baseTags = typeof rv5SummarizeActiveToggles === "function" ? rv5SummarizeActiveToggles(ap, isRu) : [];
  const activeTags = hasPersona
    ? [isRu ? "Персона" : "Persona"].concat(baseTags)
    : baseTags;
  const isCustomActive = Boolean((ap.enabled && baseTags.length > 0) || hasPersona);
  let chipLabel = isRu ? "Инструменты · Авто" : "Tools · Auto";
  if (isCustomActive) {
    chipLabel = activeTags.length <= 2
      ? activeTags.join(" · ")
      : `${activeTags.slice(0, 2).join(" · ")} +${activeTags.length - 2}`;
  }

  const isDefaultNew = Boolean(defaultProfile && defaultProfile.applyToNewChats && defaultProfile.enabled);

  const triLabel = (val, onTxt, offTxt) => {
    const eff = ap.enabled ? val : "auto";
    if (eff === onTxt) return { text: isRu ? "Вкл" : "On", cls: "is-on" };
    if (eff === offTxt) return { text: isRu ? "Выкл" : "Off", cls: "is-off" };
    return { text: isRu ? "Авто" : "Auto", cls: "" };
  };
  const boolLabel = (flag) => (ap.enabled && flag ? { text: isRu ? "Вкл" : "On", cls: "is-on" } : { text: isRu ? "Авто" : "Auto", cls: "" });

  const subSt = triLabel(ap.subagents, "parallel", "off");
  const webSt = triLabel(ap.webSearch, "always", "off");
  const brwSt = triLabel(ap.browser, "verify", "off");
  const plnSt = triLabel(ap.planFirst, "strict", "skip");
  const verSt = boolLabel(ap.autoVerify);
  const deepSt = boolLabel(ap.deepMode);
  const roSt = ap.enabled && ap.safetyMode === "readonly" ? { text: isRu ? "Вкл" : "On", cls: "is-on" } : { text: isRu ? "Выкл" : "Off", cls: "is-muted-off" };

  const popIco = (paths) => `<span class="rx-pop-row-ico" aria-hidden="true"><svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">${paths}</svg></span>`;
  const hideDockRowForInlinePop = Boolean(popoverOpen && !showFloatingChip);
  return `
    ${popoverOpen ? `
      <div class="rx-agent-popover${showFloatingChip && dockPlacement === "above-right" ? " is-align-right" : ""}" data-role="agentQuickPopover">
        <div class="rx-pop-head">
          <span class="rx-pop-title">${isRu ? "Инструменты агента" : "Agent Tools"}</span>
          <div class="rx-pop-head-actions">
            ${(ap.enabled && baseTags.length > 0) ? `<button type="button" class="rx-pop-head-btn" data-action="reset-agent-auto">${isRu ? "Сброс" : "Reset"}</button>` : ""}
            <button type="button" class="rx-pop-head-btn" data-action="open-agent-full">${isRu ? "Настройки ↗" : "Settings ↗"}</button>
          </div>
        </div>
        <div class="rx-pop-toggles">
          ${hasPersona ? `
            <div class="rx-pop-row is-persona-active">
              <span class="rx-pop-row-lbl">${popIco('<circle cx="8" cy="5.2" r="2.6"/><path d="M3 13.4c.7-2.4 2.6-3.6 5-3.6s4.3 1.2 5 3.6"/>')}<span>${isRu ? "Персона активна в чате" : "Persona active in chat"}</span></span>
              <div class="rx-pop-row-ctrl">
                <button type="button" class="rx-pop-edit-btn" data-action="open-persona-tab" title="${isRu ? "Открыть настройки характера" : "Open Persona settings"}">↗</button>
                <button type="button" class="rx-pop-pill is-on" data-action="quick-disable-persona">${isRu ? "Выключить" : "Disable"}</button>
              </div>
            </div>
          ` : `
            <div class="rx-pop-row">
              <span class="rx-pop-row-lbl">${popIco('<circle cx="8" cy="5.2" r="2.6"/><path d="M3 13.4c.7-2.4 2.6-3.6 5-3.6s4.3 1.2 5 3.6"/>')}<span>${isRu ? "Характер чата" : "Chat Persona"}</span></span>
              <div class="rx-pop-row-ctrl">
                <button type="button" class="rx-pop-edit-btn" data-action="open-persona-tab" title="${isRu ? "Открыть настройки характера" : "Open Persona settings"}">↗</button>
                ${canQuickEnablePersona
                  ? `<button type="button" class="rx-pop-pill is-muted-off" data-action="quick-enable-persona" title="${isRu ? "Включить сохранённый характер для этого чата" : "Enable saved persona for this chat"}">${isRu ? "Выкл" : "Off"}</button>`
                  : `<button type="button" class="rx-pop-pill is-muted-off" data-action="open-persona-tab" title="${isRu ? "Выбрать характер чата" : "Configure chat persona"}">${isRu ? "Выкл" : "Off"}</button>`}
              </div>
            </div>
          `}
          <div class="rx-pop-group">${isRu ? "Инструменты" : "Tools"}</div>
          <div class="rx-pop-row"><span class="rx-pop-row-lbl">${popIco('<circle cx="5" cy="5" r="2"/><circle cx="11.5" cy="6" r="1.7"/><circle cx="7.5" cy="11.5" r="1.9"/><path d="M6.8 5.4l3 .4M5.9 6.8l1 3"/>')}<span>${isRu ? "Субагенты" : "Subagents"}</span></span><button type="button" class="rx-pop-pill ${subSt.cls}" data-action="quick-toggle-agent" data-key="subagents" aria-label="${isRu ? "Субагенты" : "Subagents"} · ${subSt.text}">${subSt.text}</button></div>
          <div class="rx-pop-row"><span class="rx-pop-row-lbl">${popIco('<circle cx="8" cy="8" r="5.5"/><path d="M2.5 8h11M8 2.5c1.8 1.9 1.8 9.1 0 11M8 2.5c-1.8 1.9-1.8 9.1 0 11"/>')}<span>${isRu ? "Веб-поиск" : "Web Search"}</span></span><button type="button" class="rx-pop-pill ${webSt.cls}" data-action="quick-toggle-agent" data-key="webSearch" aria-label="${isRu ? "Веб-поиск" : "Web Search"} · ${webSt.text}">${webSt.text}</button></div>
          <div class="rx-pop-row"><span class="rx-pop-row-lbl">${popIco('<rect x="2.2" y="3" width="11.6" height="10" rx="2"/><path d="M2.2 6h11.6"/>')}<span>${isRu ? "Браузер (UI)" : "Browser"}</span></span><button type="button" class="rx-pop-pill ${brwSt.cls}" data-action="quick-toggle-agent" data-key="browser" aria-label="${isRu ? "Браузер (UI)" : "Browser"} · ${brwSt.text}">${brwSt.text}</button></div>
          <div class="rx-pop-group">${isRu ? "Режим работы" : "Workflow"}</div>
          <div class="rx-pop-row"><span class="rx-pop-row-lbl">${popIco('<path d="M5.5 4.2h7.5M5.5 8h7.5M5.5 11.8h5"/><circle cx="3.2" cy="4.2" r=".7" fill="currentColor"/><circle cx="3.2" cy="8" r=".7" fill="currentColor"/><circle cx="3.2" cy="11.8" r=".7" fill="currentColor"/>')}<span>${isRu ? "План перед правками" : "Plan First"}</span></span><button type="button" class="rx-pop-pill ${plnSt.cls}" data-action="quick-toggle-agent" data-key="planFirst" aria-label="${isRu ? "План перед правками" : "Plan First"} · ${plnSt.text}">${plnSt.text}</button></div>
          <div class="rx-pop-row"><span class="rx-pop-row-lbl">${popIco('<path d="M3.2 8.4l3 3 6.6-6.6"/>')}<span>${isRu ? "Автопроверка тестами" : "Auto-Tests"}</span></span><button type="button" class="rx-pop-pill ${verSt.cls}" data-action="quick-toggle-agent" data-key="autoVerify" aria-label="${isRu ? "Автопроверка тестами" : "Auto-Tests"} · ${verSt.text}">${verSt.text}</button></div>
          <div class="rx-pop-row"><span class="rx-pop-row-lbl">${popIco('<path d="M8.8 2.2L4 9h4l-.8 4.8L12 7H8l.8-4.8z"/>')}<span>${isRu ? "Режим «До конца»" : "Finish Deep"}</span></span><button type="button" class="rx-pop-pill ${deepSt.cls}" data-action="quick-toggle-agent" data-key="deepMode" aria-label="${isRu ? "Режим «До конца»" : "Finish Deep"} · ${deepSt.text}">${deepSt.text}</button></div>
          <div class="rx-pop-row"><span class="rx-pop-row-lbl">${popIco('<rect x="3.5" y="7" width="9" height="6.2" rx="1.6"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/>')}<span>${isRu ? "Только чтение" : "Read-Only"}</span></span><button type="button" class="rx-pop-pill ${roSt.cls}" data-action="quick-toggle-agent" data-key="readonly" aria-label="${isRu ? "Только чтение" : "Read-Only"} · ${roSt.text}">${roSt.text}</button></div>
          ${(() => {
            const sf = sshFleetInfo && typeof sshFleetInfo === "object" ? sshFleetInfo : null;
            if (!sf || sf.enabled !== true) return "";
            const sfHosts = Array.isArray(sf.hosts) ? sf.hosts : [];
            const curT = String(sf.activeTarget || "auto").toLowerCase();
            if (sfHosts.length === 0) {
              return `
                <div class="rx-pop-divider"></div>
                <div class="rx-pop-row">
                  <span class="rx-pop-row-lbl">${popIco('<rect x="2.2" y="2.6" width="11.6" height="4.2" rx="1.2"/><rect x="2.2" y="9.2" width="11.6" height="4.2" rx="1.2"/><circle cx="4.6" cy="4.7" r=".6" fill="currentColor"/><circle cx="4.6" cy="11.3" r=".6" fill="currentColor"/>')}<span>${isRu ? "Серверы (VPS)" : "Servers (VPS)"}</span></span>
                  <div class="rx-pop-row-ctrl">
                    <button type="button" class="rx-pop-edit-btn" data-action="open-ssh-tab" title="${isRu ? "Открыть раздел Серверы (VPS)" : "Open Servers (VPS)"}">↗</button>
                    <button type="button" class="rx-pop-pill" data-action="ssh-open-add-modal" title="${isRu ? "Добавить VPS в это окно" : "Add VPS to this window"}">${isRu ? "+ Добавить" : "+ Add"}</button>
                  </div>
                </div>
              `;
            }
            const isVpsOff = curT === "off";
            return `
              <div class="rx-pop-divider"></div>
              <div style="display:flex;flex-direction:column;gap:5px;padding:3px 2px 2px">
                <div class="rx-pop-row" style="padding:0">
                  <span class="rx-pop-row-lbl">${popIco('<rect x="2.2" y="2.6" width="11.6" height="4.2" rx="1.2"/><rect x="2.2" y="9.2" width="11.6" height="4.2" rx="1.2"/><circle cx="4.6" cy="4.7" r=".6" fill="currentColor"/><circle cx="4.6" cy="11.3" r=".6" fill="currentColor"/>')}<span>${isRu ? `VPS (${sfHosts.length})` : `VPS (${sfHosts.length})`}</span></span>
                  <div class="rx-pop-row-ctrl">
                    <button type="button" class="rx-pop-edit-btn" data-action="ssh-open-add-modal" title="${isRu ? "Добавить новый VPS" : "Add new VPS"}">+</button>
                    <button type="button" class="rx-pop-edit-btn" data-action="open-ssh-tab" title="${isRu ? "Настроить серверы (VPS)" : "Configure VPS servers"}">↗</button>
                    <button type="button" class="rx-pop-pill${isVpsOff ? " is-muted-off" : " is-on"}" data-action="ssh-set-chat-target" data-val="${isVpsOff ? "auto" : "off"}" title="${rv5EscapeHtml(isVpsOff ? (isRu ? "Включить VPS-инструменты для этого чата" : "Enable VPS tools for this chat") : (isRu ? "Выключить VPS-инструменты для этого чата" : "Disable VPS tools for this chat"))}">${isVpsOff ? (isRu ? "Выкл" : "Off") : (isRu ? "Вкл" : "On")}</button>
                  </div>
                </div>
                ${isVpsOff ? "" : `
                <div style="display:flex;flex-wrap:wrap;gap:4px">
                  <button type="button" class="rx-pop-pill${curT === "auto" ? " is-on" : ""}" style="padding:2px 7px;font-size:11px" data-action="ssh-set-chat-target" data-val="auto" title="${isRu ? "Агент сам переключается между всеми VPS по смыслу задачи" : "Agent auto-switches across all attached VPS hosts"}">${isRu ? "Авто" : "Auto"}</button>
                  <button type="button" class="rx-pop-pill${curT === "local" ? " is-on" : ""}" style="padding:2px 7px;font-size:11px" data-action="ssh-set-chat-target" data-val="local" title="${isRu ? "Фокус на локальной машине (VPS только при явном упоминании)" : "Focus local machine unless VPS explicitly named"}">${isRu ? "Лок." : "Local"}</button>
                  ${sfHosts.slice(0, 6).map((h) => {
                    const sel = curT === String(h.id || "").toLowerCase();
                    const roTag = h.readOnly ? " · RO" : "";
                    return `<button type="button" class="rx-pop-pill${sel ? " is-on" : ""}" style="padding:2px 7px;font-size:11px" data-action="ssh-set-chat-target" data-val="${rv5EscapeHtml(h.id)}" title="${rv5EscapeHtml(`${h.label}${roTag}${h.role ? ` — ${h.role}` : ""}`)}">${rv5EscapeHtml(h.badge || h.id)}${h.readOnly ? '<span style="opacity:.65;font-size:9.5px;margin-left:2px">RO</span>' : ""}</button>`;
                  }).join("")}
                </div>
                `}
              </div>
            `;
          })()}
        </div>
        <div class="rx-pop-divider"></div>
        <div class="rx-pop-foot-row">
          <span>${isRu ? "По умолчанию для новых чатов" : "Default for new chats"}</span>
          <button type="button" class="switch${isDefaultNew ? " is-on" : ""}" role="switch" aria-checked="${isDefaultNew ? "true" : "false"}" data-action="toggle-agent-default-new" aria-label="${rv5EscapeHtml(isRu ? "По умолчанию для новых чатов" : "Default for new chats")}"><span class="switch-thumb"></span></button>
        </div>
        <div class="rx-pop-divider"></div>
        <button type="button" class="rx-pop-hide-btn" data-action="hide-tools-chip">${isRu ? "Скрыть кнопку «Инструменты»" : "Hide «Tools» button"}</button>
      </div>
    ` : ""}

    ${ctxPopHtml}
    ${sshPopHtml}

    ${(!hideDockRowForInlinePop && queueItems.length > 0) ? `
      <div class="rx-live-queue-strip">
        ${queueItems.map((it) => `
          <div class="rx-lq-item">
            <span class="rx-lq-badge${it.status === "delivered" ? " is-done" : ""}">${it.status === "delivered" ? (isRu ? "Учтено" : "Applied") : (isRu ? "В очереди" : "Queued")}</span>
            <span class="rx-lq-text">${rv5EscapeHtml(it.text || (isRu ? "Скриншот с правкой" : "Annotated screenshot"))}</span>
            ${it.status === "pending"
              ? `<button type="button" class="rx-lim-btn" data-action="cancel-live-edit" data-id="${rv5EscapeHtml(it.id)}" title="${isRu ? "Отменить правку" : "Cancel edit"}">${rv5UiIcon("close", 11)}</button>`
              : `<button type="button" class="rx-lim-btn" data-action="dismiss-live-edit-toast" data-id="${rv5EscapeHtml(it.id)}" title="${isRu ? "Скрыть" : "Dismiss"}">${rv5UiIcon("close", 11)}</button>`}
          </div>
        `).join("")}
      </div>
    ` : ""}

    ${(!hideDockRowForInlinePop && (showFloatingChip || showSshPill || showCtx || hasWaiting)) ? `
      <div class="rx-chat-dock-row${dockPlacement === "above-right" && !showSshPill && !showCtx && !hasWaiting ? " is-align-right" : ""}">
        ${showSshPill ? sshPillHtml : ""}
        ${showFloatingChip ? `
          <button type="button" class="rx-agent-chip${isCustomActive ? " is-active" : ""}${dockPlacement === "compact-icon" ? " is-compact-icon" : ""}" data-action="toggle-agent-popover" title="${rv5EscapeHtml(chipLabel)}">
            <svg class="rx-agent-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5h3M9.5 4.5h4M2.5 11.5h6M12.5 11.5h1"/><circle cx="7.5" cy="4.5" r="1.75"/><circle cx="10.5" cy="11.5" r="1.75"/></svg>
            ${dockPlacement === "compact-icon" ? "" : `<span>${rv5EscapeHtml(chipLabel)}</span><svg class="rx-agent-chev" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.25L8 9.75l3.5-3.5"/></svg>`}
          </button>
        ` : ""}
        ${hasWaiting ? `
          <span class="rx-ac-pill" title="${rv5EscapeHtml(isRu ? "Чат автоматически продолжится, когда лимиты восстановятся" : "Chat will auto-continue once limits restore")}">
            ${rv5UiIcon("clock", 11)}<span>${isRu ? "Автопродолжение после лимита" : "Auto-continue armed"}</span>
            <button type="button" class="rx-ac-cancel" data-action="disarm-auto-continue" data-chat-key="${rv5EscapeHtml(waitingEntry.chatKey)}" title="${isRu ? "Отменить" : "Cancel"}">${rv5UiIcon("close", 10)}</button>
          </span>
        ` : ""}
        ${ctxPillHtml}
      </div>
    ` : ""}
  `;
}

/**
 * Contextually injects pencil edit triggers ONLY where screenshots already live:
 * 1) Inside any opened image preview / lightbox dialog ("✎ Редактировать")
 * 2) Subtle corner "✎" badge on attached image thumbnails inside the native composer
 */
function rv5InjectImageEditTriggers(doc, isRu, onEditImage) {
  if (!doc || typeof doc.querySelectorAll !== "function" || typeof onEditImage !== "function") return;
  const win = doc.defaultView || (typeof window !== "undefined" ? window : null);
  try {
    // 1. Opened screenshot preview / lightbox modal (strictly real image lightboxes, excluding settings/form dialogs)
    const dialogs = doc.querySelectorAll('[role="dialog"], [role="alertdialog"]');
    const isNonLightboxDialog = (dlgNode) => {
      if (!dlgNode || typeof dlgNode.querySelector !== "function") return false;
      if (dlgNode.querySelector('nav, aside, [role="tablist"], [role="switch"], input, select, textarea, iframe, table, [data-testid*="file-viewer" i]')) return true;
      if (typeof dlgNode.querySelectorAll === "function") {
        const btns = dlgNode.querySelectorAll("button");
        let nativeBtnCount = 0;
        for (let bi = 0; btns && bi < btns.length; bi += 1) {
          const b = btns[bi];
          if (b && (!b.getAttribute || !b.getAttribute("data-rudex-img-edit-btn"))) nativeBtnCount += 1;
        }
        if (nativeBtnCount > 6) return true;
      }
      return false;
    };
    const isLargeDialogImg = (im) => {
      if (!im || (im.closest && im.closest("#rudex-studio-host"))) return false;
      const src = String(im.getAttribute ? (im.getAttribute("src") || "") : (im.src || ""));
      if (!src) return false;
      if (im.complete === true && typeof im.naturalWidth === "number" && im.naturalWidth === 0) return false;
      if (typeof im.getBoundingClientRect !== "function") return false;
      const rect = im.getBoundingClientRect();
      if (!rect) return false;
      const w = Number(rect.width) || 0;
      const h = Number(rect.height) || 0;
      return w >= 120 && h >= 80;
    };
    const findTargetDialogImg = (dlgNode) => {
      const imgs = dlgNode && dlgNode.querySelectorAll ? dlgNode.querySelectorAll("img") : [];
      for (let j = 0; imgs && j < imgs.length; j += 1) {
        if (isLargeDialogImg(imgs[j])) return imgs[j];
      }
      return null;
    };
    const removeStaleLbBtn = (btnNode) => {
      if (btnNode && btnNode.parentNode) {
        try { btnNode.parentNode.removeChild(btnNode); } catch (_e) {}
      }
    };
    for (let i = 0; i < dialogs.length; i += 1) {
      const dlg = dialogs[i];
      if (!dlg || (dlg.closest && dlg.closest("#rudex-studio-host"))) continue;
      const existingLbBtn = dlg.querySelector ? dlg.querySelector('[data-rudex-img-edit-btn="lightbox"]') : null;
      if (isNonLightboxDialog(dlg)) {
        removeStaleLbBtn(existingLbBtn);
        continue;
      }
      // Skip outer wrapper dialog if a nested dialog already holds a large image (prevents duplicate stacked buttons)
      let hasInnerImgDialog = false;
      for (let di = 0; di < dialogs.length; di += 1) {
        if (di === i) continue;
        const inner = dialogs[di];
        if (inner && typeof dlg.contains === "function" && dlg.contains(inner) && !isNonLightboxDialog(inner) && findTargetDialogImg(inner)) {
          hasInnerImgDialog = true;
          break;
        }
      }
      if (hasInnerImgDialog) {
        removeStaleLbBtn(existingLbBtn);
        continue;
      }
      const targetImg = findTargetDialogImg(dlg);
      if (!targetImg) {
        removeStaleLbBtn(existingLbBtn);
        continue;
      }
      if (existingLbBtn) {
        const wantTxt = isRu ? "Редактировать" : "Edit";
        if (existingLbBtn.getAttribute("data-rudex-lbl") !== wantTxt) {
          existingLbBtn.setAttribute("data-rudex-lbl", wantTxt);
          existingLbBtn.innerHTML = `${rv5UiIcon("edit", 12)}<span>${rv5EscapeHtml(wantTxt)}</span>`;
          existingLbBtn.title = isRu ? "Нарисовать правки карандашом" : "Draw edits on screenshot";
        }
        continue;
      }
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.setAttribute("data-rudex-img-edit-btn", "lightbox");
      btn.setAttribute("data-rudex-ignore", "1");
      btn.title = isRu ? "Нарисовать правки карандашом" : "Draw edits on screenshot";
      btn.style.cssText = "position:fixed;bottom:26px;left:50%;transform:translateX(-50%);z-index:2147483500;display:inline-flex;align-items:center;gap:7px;padding:8px 16px;border-radius:999px;border:1px solid rgba(255,255,255,0.14);background:rgba(19,19,23,0.88);color:#f4f4f6;font-size:12.5px;font-weight:560;letter-spacing:-0.005em;cursor:pointer;box-shadow:0 14px 36px -6px rgba(0,0,0,0.58),inset 0 1px 0 rgba(255,255,255,0.10);backdrop-filter:blur(22px) saturate(160%);-webkit-backdrop-filter:blur(22px) saturate(160%);transition:background-color 0.14s ease,border-color 0.14s ease,transform 0.14s ease;";
      btn.addEventListener("mouseenter", () => {
        btn.style.background = "rgba(30,30,36,0.94)";
        btn.style.borderColor = "rgba(255,255,255,0.24)";
        btn.style.transform = "translateX(-50%) translateY(-1px)";
      });
      btn.addEventListener("mouseleave", () => {
        btn.style.background = "rgba(19,19,23,0.88)";
        btn.style.borderColor = "rgba(255,255,255,0.14)";
        btn.style.transform = "translateX(-50%)";
      });
      const lbTxt = isRu ? "Редактировать" : "Edit";
      btn.setAttribute("data-rudex-lbl", lbTxt);
      btn.innerHTML = `${rv5UiIcon("edit", 12)}<span>${rv5EscapeHtml(lbTxt)}</span>`;
      btn.addEventListener("click", (ev) => {
        if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
        if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
        let bestImg = targetImg;
        let bestArea = 0;
        const liveImgs = dlg.querySelectorAll ? dlg.querySelectorAll("img") : [];
        for (let k = 0; liveImgs && k < liveImgs.length; k += 1) {
          const cand = liveImgs[k];
          if (!cand || (cand.closest && cand.closest("#rudex-studio-host"))) continue;
          const cSrc = String(cand.getAttribute ? (cand.getAttribute("src") || "") : (cand.src || ""));
          if (!cSrc) continue;
          const nw = Number(cand.naturalWidth) || 0;
          const nh = Number(cand.naturalHeight) || 0;
          const cr = typeof cand.getBoundingClientRect === "function" ? cand.getBoundingClientRect() : null;
          const area = (nw > 0 && nh > 0) ? (nw * nh) : ((cr ? Number(cr.width) || 0 : Number(cand.width) || 0) * (cr ? Number(cr.height) || 0 : Number(cand.height) || 0));
          if (area >= bestArea) {
            bestArea = area;
            bestImg = cand;
          }
        }
        onEditImage({ imgEl: bestImg || targetImg, fromLightbox: true, dialogEl: dlg });
      });
      dlg.appendChild(btn);
    }

    // 2. Attached image thumbnails inside native composer
    const comp = typeof rv5FindNativeComposer === "function" ? rv5FindNativeComposer(doc).container : doc.querySelector('[data-rudex-theme-composer="1"], [data-testid="composer"], form');
    if (comp && typeof comp.querySelectorAll === "function") {
      const thumbs = comp.querySelectorAll("img");
      for (let i = 0; i < thumbs.length; i += 1) {
        const im = thumbs[i];
        if (!im || (im.closest && im.closest('#rudex-studio-host, [data-rudex-comp-toolbar="1"], .agy-composer-footer, [data-testid="model-selector-trigger"], [role="menuitem"]'))) continue;
        const src = String(im.getAttribute ? (im.getAttribute("src") || "") : (im.src || ""));
        if (!src) continue;
        const rect = typeof im.getBoundingClientRect === "function" ? im.getBoundingClientRect() : null;
        if (rect && rect.width > 0 && rect.height > 0 && (rect.width < 18 || rect.height < 18)) continue;
        let wrap = im.parentElement;
        if (!wrap || wrap === comp || wrap === doc.body) continue;
        // Avoid nesting <button> inside <button> (e.g. Antigravity's input-attachment-open wrapper)
        if (String(wrap.tagName || "").toUpperCase() === "BUTTON" && wrap.parentElement && wrap.parentElement !== comp && wrap.parentElement !== doc.body) {
          const parentImgs = typeof wrap.parentElement.querySelectorAll === "function" ? wrap.parentElement.querySelectorAll("img") : null;
          if (!parentImgs || parentImgs.length <= 1) wrap = wrap.parentElement;
        }
        if (wrap.querySelector && wrap.querySelector('[data-rudex-img-edit-btn="thumb"]')) continue;
        try {
          const cs = win && typeof win.getComputedStyle === "function" ? win.getComputedStyle(wrap) : null;
          if (cs && cs.position === "static" && wrap.style) wrap.style.position = "relative";
        } catch (_e) {}
        const tBtn = doc.createElement("button");
        tBtn.type = "button";
        tBtn.setAttribute("data-rudex-img-edit-btn", "thumb");
        tBtn.setAttribute("data-rudex-ignore", "1");
        tBtn.title = isRu ? "Редактировать скрин карандашом" : "Annotate screenshot";
        tBtn.style.cssText = "position:absolute;left:3px;bottom:3px;z-index:12;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;border:1px solid rgba(255,255,255,0.18);background:rgba(19,19,23,0.84);color:#f4f4f6;font-size:10px;line-height:1;padding:0;cursor:pointer;opacity:0.78;backdrop-filter:blur(10px);box-shadow:0 2px 6px rgba(0,0,0,0.35);transition:opacity 0.13s ease,background-color 0.13s ease;";
        tBtn.innerHTML = rv5UiIcon("edit", 10);
        tBtn.addEventListener("mouseenter", () => { tBtn.style.opacity = "1"; });
        tBtn.addEventListener("mouseleave", () => { tBtn.style.opacity = "0.74"; });
        tBtn.addEventListener("click", (ev) => {
          if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
          if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
          const liveIm = (wrap && typeof wrap.querySelector === "function" && wrap.querySelector("img")) || im;
          onEditImage({ imgEl: liveIm, fromLightbox: false, thumbWrapper: wrap });
        });
        wrap.appendChild(tBtn);
      }
    }
  } catch (_e) {}
}

/**
 * Safely injects a clean, native-looking "Rudex Studio" entry inside Antigravity's Settings navigation
 * and a quick button inside Antigravity's native "Customization" screen.
 */
function rv5InjectNativeSettingsEntries(doc, isRu, onOpenTab) {
  if (!doc || typeof doc.querySelectorAll !== "function") return;
  try {
    // 1. Native Settings sidebar/dialog navigation — inject AT MOST ONCE into the deepest settings nav list
    const existingEntries = doc.querySelectorAll('[data-rudex-native-entry="settings"]');
    if (existingEntries && existingEntries.length > 1) {
      for (let k = 1; k < existingEntries.length; k += 1) {
        if (existingEntries[k] && existingEntries[k].parentNode) {
          existingEntries[k].parentNode.removeChild(existingEntries[k]);
        }
      }
    }
    if (!existingEntries || existingEntries.length === 0) {
      const candidates = doc.querySelectorAll('nav, [role="tablist"], [role="dialog"] aside, [role="dialog"] div, main aside');
      const matchesNav = (el) => {
        if (!el || (el.closest && el.closest("#rudex-studio-host"))) return false;
        const items = el.querySelectorAll("button, a, [role='tab']");
        if (items.length < 2 || items.length > 28) return false;
        const txt = (el.textContent || "").toLowerCase();
        if (txt.length > 950) return false;
        const hasCoreA = txt.includes("модели") || txt.includes("models") || txt.includes("использование") || txt.includes("usage") || txt.includes("браузер") || txt.includes("browser") || txt.includes("горячие клавиши") || txt.includes("keybindings");
        const hasCoreB = txt.includes("основные") || txt.includes("общие") || txt.includes("general") || txt.includes("внешний вид") || txt.includes("оформление") || txt.includes("appearance") || txt.includes("уведомления") || txt.includes("notifications");
        return hasCoreA && hasCoreB;
      };
      // Pick the deepest / tightest matching container (avoids outer sidebar wrappers & footer profile/feedback sections)
      const matchedNavs = [];
      for (let i = 0; i < candidates.length; i += 1) {
        if (matchesNav(candidates[i])) matchedNavs.push(candidates[i]);
      }
      let bestNav = null;
      let bestScore = Infinity;
      for (let i = 0; i < matchedNavs.length; i += 1) {
        const nav = matchedNavs[i];
        // Skip if a child inside nav already matches the settings nav list
        let hasChildMatch = false;
        for (let j = 0; j < matchedNavs.length; j += 1) {
          if (i !== j && typeof nav.contains === "function" && nav.contains(matchedNavs[j])) {
            hasChildMatch = true;
            break;
          }
        }
        if (hasChildMatch) continue;
        const score = (nav.textContent || "").length;
        if (score < bestScore) {
          bestScore = score;
          bestNav = nav;
        }
      }
      if (bestNav) {
        const items = bestNav.querySelectorAll("button, a, [role='tab']");
        const sampleBtn = items[0];
        const btn = doc.createElement("button");
        btn.type = "button";
        btn.setAttribute("data-rudex-native-entry", "settings");
        btn.setAttribute("data-rudex-ignore", "1");
        if (sampleBtn && sampleBtn.className) {
          btn.className = sampleBtn.className.replace(/\b(?:bg-|border|ring|outline)[^\s]*/g, "").replace(/\s{2,}/g, " ").trim();
        }
        btn.style.cssText = "display:flex;align-items:center;gap:8px;width:100%;padding:7px 12px;margin-top:2px;border-radius:999px;border:none;outline:none;box-shadow:none;background:transparent;color:inherit;cursor:pointer;font-size:13px;font-weight:500;text-align:left;transition:background-color 0.13s ease;-webkit-app-region:no-drag;app-region:no-drag;";
        btn.innerHTML = `<span style="display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:6px;background:color-mix(in srgb, currentColor 12%, transparent);border:1px solid color-mix(in srgb, currentColor 18%, transparent);color:inherit;font-size:10.5px;font-weight:650;letter-spacing:-0.02em;flex-shrink:0">R</span><span>Rudex</span>`;
        btn.addEventListener("mouseenter", () => { btn.style.background = "color-mix(in srgb, currentColor 7%, transparent)"; });
        btn.addEventListener("mouseleave", () => { btn.style.background = "transparent"; });
        btn.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          try {
            const parentDlg = btn.closest && btn.closest('[role="dialog"]');
            if (parentDlg && typeof parentDlg.querySelector === "function") {
              const closeBtn = parentDlg.querySelector('button[aria-label*="Close" i], button[aria-label*="Закры" i], button[data-slot="dialog-close"]');
              if (closeBtn && typeof closeBtn.click === "function") closeBtn.click();
            }
          } catch (_e) {}
          if (typeof onOpenTab === "function") onOpenTab("appearance");
        });
        bestNav.appendChild(btn);
      }
    }

    // 2. Native Customization page header ("Кастомизация" / "Customization")
    const headings = doc.querySelectorAll("main h1, main h2, header h1, header h2");
    for (let i = 0; i < headings.length; i += 1) {
      const h = headings[i];
      if (!h || (h.closest && h.closest("#rudex-studio-host"))) continue;
      const hTxt = (h.textContent || "").trim().toLowerCase();
      if (hTxt !== "кастомизация" && hTxt !== "customization" && hTxt !== "customizations") continue;
      const parent = h.parentElement;
      if (!parent) continue;
      const wantWsTxt = isRu ? "Открыть настройки Rudex" : "Open Rudex Settings";
      const existingWsBtn = parent.querySelector('[data-rudex-native-entry="workshop"]');
      if (existingWsBtn) {
        if (existingWsBtn.textContent !== wantWsTxt) existingWsBtn.textContent = wantWsTxt;
        continue;
      }
      const btn = doc.createElement("button");
      btn.type = "button";
      btn.setAttribute("data-rudex-native-entry", "workshop");
      btn.setAttribute("data-rudex-ignore", "1");
      btn.style.cssText = "margin-left:12px;padding:5px 13px;border-radius:999px;border:1px solid color-mix(in srgb, currentColor 20%, transparent);background:color-mix(in srgb, currentColor 5%, transparent);color:inherit;cursor:pointer;font-size:12px;font-weight:540;transition:background-color 0.13s ease,border-color 0.13s ease;-webkit-app-region:no-drag;app-region:no-drag;";
      btn.addEventListener("mouseenter", () => { btn.style.background = "color-mix(in srgb, currentColor 10%, transparent)"; });
      btn.addEventListener("mouseleave", () => { btn.style.background = "color-mix(in srgb, currentColor 5%, transparent)"; });
      btn.textContent = wantWsTxt;
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof onOpenTab === "function") onOpenTab("workshop");
      });
      parent.appendChild(btn);
    }
  } catch (_e) {}
}

/**
 * Renders live mid-turn user supplements anchored directly to the exact conversation turn
 * where each supplement was sent — so they stay in place inside the chat history and NEVER
 * float or stick permanently at the bottom of later messages.
 */
function rv5SyncLiveChatBubbles(doc, ctx) {
  if (!doc || typeof doc.querySelectorAll !== "function") return;
  const { liveEdits, liveEditInline, dismissedIds, isRu, isLight, accentColor, onCancel, onDismiss } = ctx || {};
  const le = Object.assign({}, RUDEX_LIVE_EDIT_DEFAULTS, liveEditInline || {});
  const styleId = "rudex-live-chat-style";
  const slotAttr = "data-rudex-live-slot";

  // Clean up any legacy monolithic bottom container if present
  const legacyMount = typeof doc.getElementById === "function" ? doc.getElementById("rudex-live-chat-bubbles") : null;
  if (legacyMount && legacyMount.parentNode) legacyMount.parentNode.removeChild(legacyMount);

  const removeAllSlots = () => {
    const oldSlots = doc.querySelectorAll(`[${slotAttr}]`);
    for (let i = 0; oldSlots && i < oldSlots.length; i += 1) {
      if (oldSlots[i] && oldSlots[i].parentNode) oldSlots[i].parentNode.removeChild(oldSlots[i]);
    }
  };

  const dismissed = dismissedIds || new Set();
  const visibleItems = le.enabled && le.showInChat !== false
    ? (liveEdits || []).filter((it) => {
        if (!it || dismissed.has(it.id)) return false;
        if (it.status === "expired" || it.status === "cancelled" || it.superseded === true) return false;
        if (it.status === "pending") return true;
        // Require at least one explicit turn anchor so legacy unanchored edits never attach to random turns
        if (typeof it.anchorUserText === "string" && it.anchorUserText.trim().length > 0) return true;
        if (typeof it.anchorStepIndex === "number" && it.anchorStepIndex >= 0) return true;
        if (typeof it.anchorUserCount === "number" && it.anchorUserCount > 0) return true;
        if (typeof it.anchorRespIdx === "number" && it.anchorRespIdx >= 0) return true;
        return false;
      }).slice(-10)
    : [];

  if (visibleItems.length === 0) {
    removeAllSlots();
    return;
  }

  // Inject lightweight stylesheet once (defense-in-depth hex check on accentColor)
  const acc = typeof accentColor === "string" && /^#[0-9a-f]{6}$/i.test(accentColor.trim()) ? accentColor.trim() : "#d97757";
  const styleText = `
@keyframes rudexLivePulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.84); } }
[${slotAttr}] {
  position: relative;
  z-index: 1;
  clear: both;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  width: 100%;
  max-width: var(--rudex-chat-max-w, 768px);
  margin: 12px auto 16px auto;
  padding: 0 4px;
  box-sizing: border-box;
  pointer-events: auto;
}
[${slotAttr}] .rx-cb-item {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  max-width: min(82%, 580px);
}
[${slotAttr}][data-align="left"] {
  align-items: flex-start;
}
[${slotAttr}][data-align="left"] .rx-cb-item {
  align-items: flex-start;
}
[${slotAttr}][data-align="full"] {
  align-items: stretch;
}
[${slotAttr}][data-align="full"] .rx-cb-item {
  align-items: stretch;
  max-width: 100%;
  width: 100%;
}
[${slotAttr}][data-align="full"] .rx-cb-imgs,
[${slotAttr}][data-align="full"] .rx-cb-files,
[${slotAttr}][data-align="left"] .rx-cb-imgs,
[${slotAttr}][data-align="left"] .rx-cb-files {
  justify-content: flex-start;
}
[${slotAttr}] .rx-cb-bubble {
  padding: 10px 14px;
  border-radius: 16px;
  font-size: 13.5px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  transition: border-color 0.18s ease, background-color 0.18s ease;
}
[${slotAttr}][data-theme="dark"] .rx-cb-bubble.is-native {
  background: var(--rx-cb-bg, var(--card, #202124)) !important;
  color: var(--rx-cb-fg, var(--foreground, #f4f3ee)) !important;
  border: var(--rx-cb-border, 1px solid var(--border, rgba(255, 255, 255, 0.14))) !important;
  border-left: var(--rx-cb-border-left, var(--rx-cb-border, 1px solid var(--border, rgba(255, 255, 255, 0.14)))) !important;
  border-radius: var(--rx-cb-radius, 14px) !important;
  box-shadow: var(--rx-cb-shadow, 0 2px 10px rgba(0, 0, 0, 0.24));
}
[${slotAttr}][data-theme="light"] .rx-cb-bubble.is-native {
  background: var(--rx-cb-bg, var(--card, #ffffff)) !important;
  color: var(--rx-cb-fg, var(--foreground, #141413)) !important;
  border: var(--rx-cb-border, 1px solid var(--border, rgba(20, 20, 19, 0.16))) !important;
  border-left: var(--rx-cb-border-left, var(--rx-cb-border, 1px solid var(--border, rgba(20, 20, 19, 0.16)))) !important;
  border-radius: var(--rx-cb-radius, 16px) !important;
  box-shadow: var(--rx-cb-shadow, 0 1px 4px rgba(15, 23, 42, 0.06));
}
[${slotAttr}] .rx-cb-bubble.is-accent {
  background: color-mix(in srgb, ${acc} ${isLight ? "14%" : "12%"}, ${isLight ? "#ffffff" : "#222120"}) !important;
  color: ${isLight ? "#141413" : "#faf9f5"} !important;
  border: 1px solid color-mix(in srgb, ${acc} ${isLight ? "52%" : "44%"}, transparent) !important;
}
[${slotAttr}] .rx-cb-bubble.is-subtle {
  padding: 6px 11px;
  border-radius: 11px;
  font-size: 12.5px;
  background: ${isLight ? "rgba(20, 20, 19, 0.065)" : "rgba(255, 255, 255, 0.05)"} !important;
  color: ${isLight ? "#1b1a18" : "#d8d6cf"} !important;
  border: 1px dashed ${isLight ? "rgba(20, 20, 19, 0.24)" : "rgba(255, 255, 255, 0.16)"} !important;
}
[${slotAttr}] .rx-cb-imgs {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  margin-bottom: 4px;
}
[${slotAttr}] .rx-cb-img {
  width: 64px;
  height: 64px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid rgba(128,128,128,0.28);
}
[${slotAttr}] .rx-cb-files {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 5px;
  margin-bottom: 3px;
}
[${slotAttr}] .rx-cb-file-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 7px;
  font-size: 11.5px;
  background: ${isLight ? "rgba(20, 20, 19, 0.075)" : "rgba(255, 255, 255, 0.08)"} !important;
  color: ${isLight ? "#141413" : "#e8e6df"} !important;
  border: 1px solid ${isLight ? "rgba(20, 20, 19, 0.18)" : "rgba(255, 255, 255, 0.14)"} !important;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
[${slotAttr}] .rx-cb-audio-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 10px;
  font-size: 11.5px;
  background: ${isLight ? "rgba(20, 20, 19, 0.065)" : "rgba(255, 255, 255, 0.075)"} !important;
  color: ${isLight ? "#141413" : "#f4f4f6"} !important;
  border: 1px solid ${isLight ? "rgba(20, 20, 19, 0.16)" : "rgba(255, 255, 255, 0.12)"} !important;
  max-width: 100%;
}
[${slotAttr}] .rx-cb-audio {
  height: 28px;
  max-width: 230px;
  border-radius: 999px;
}
[${slotAttr}] .rx-cb-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px;
  font-size: 11px;
  color: ${isLight ? "rgba(20, 20, 19, 0.68)" : "rgba(250, 249, 245, 0.56)"} !important;
}
[${slotAttr}] .rx-cb-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${acc};
  animation: rudexLivePulse 1.3s ease-in-out infinite;
  display: inline-block;
}
[${slotAttr}] .rx-cb-done {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  color: ${isLight ? "#15803d" : "#34d399"} !important;
  font-weight: 600;
}
[${slotAttr}] .rx-cb-act {
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.7;
  cursor: pointer;
  font-size: 11px;
  padding: 1px 5px;
  border-radius: 4px;
}
[${slotAttr}] .rx-cb-act:hover {
  opacity: 1;
  background: rgba(128,128,128,0.16);
}
`;
  let styleEl = typeof doc.getElementById === "function" ? doc.getElementById(styleId) : null;
  if (!styleEl && doc.head) {
    styleEl = doc.createElement("style");
    styleEl.id = styleId;
    doc.head.appendChild(styleEl);
  }
  if (styleEl && styleEl.textContent !== styleText) {
    styleEl.textContent = styleText;
  }

  // Collect visible agent-response & user-message turns inside the active chat
  const rawResps = doc.querySelectorAll('[data-testid="agent-response"]');
  const resps = [];
  for (let i = 0; rawResps && i < rawResps.length; i += 1) {
    const r = rawResps[i];
    if (!r || (r.closest && r.closest("#rudex-studio-host"))) continue;
    resps.push(r);
  }
  const rawUsers = doc.querySelectorAll('[data-testid="user-message"], [data-testid="user-message-bubble"], [data-testid="user-message-content"]');
  const users = [];
  for (let i = 0; rawUsers && i < rawUsers.length; i += 1) {
    const u = rawUsers[i];
    if (!u || (u.closest && u.closest("#rudex-studio-host"))) continue;
    const tid = u.getAttribute ? String(u.getAttribute("data-testid") || "") : "";
    if (tid === "user-message-bubble" && u.closest && u.closest('[data-testid="user-message"]')) continue;
    if (tid === "user-message-content" && u.closest && u.closest('[data-testid="user-message"], [data-testid="user-message-bubble"]')) continue;
    users.push(u);
  }

  const win = doc.defaultView || (typeof window !== "undefined" ? window : null);

  // Climb from a user-message bubble out of any horizontal flex-row, grid, or sticky header wrapper around ONLY the user message.
  // NEVER climb out of a virtualized row (position:absolute / data-index) or a turn container holding agent steps/responses!
  const resolveBlockAnchor = (el) => {
    if (!el) return null;
    let cur = el;
    let depth = 0;
    while (cur && cur.parentElement && depth < 6) {
      const parent = cur.parentElement;
      if (parent === doc.body || parent === doc.documentElement || parent.tagName === "MAIN") break;
      if (typeof parent.hasAttribute === "function") {
        if (
          parent.hasAttribute("data-index") ||
          parent.hasAttribute("data-item-index") ||
          parent.hasAttribute("data-virtual-index") ||
          parent.getAttribute("data-testid") === "conversation-turn" ||
          parent.getAttribute("data-testid") === "turn"
        ) {
          break;
        }
      }
      // Stop before climbing into a container that holds an agent-response, agent steps/thinking/tools, or multiple user messages
      if (typeof parent.querySelectorAll === "function") {
        const hasResp = Boolean(parent.querySelector && parent.querySelector('[data-testid="agent-response"]'));
        if (hasResp) break;
        const multiUsers = parent.querySelectorAll('[data-testid="user-message"], [data-testid="user-message-content"]');
        let distinctOtherUser = false;
        for (let mi = 0; multiUsers && mi < multiUsers.length; mi += 1) {
          const mu = multiUsers[mi];
          if (mu && mu !== cur && !(typeof cur.contains === "function" && cur.contains(mu)) && !(typeof mu.contains === "function" && mu.contains(cur))) {
            distinctOtherUser = true;
            break;
          }
        }
        if (distinctOtherUser) break;
        const agentArtifacts = parent.querySelectorAll('[data-markdown-root], .markdown-body, .prose, [data-testid*="thought"], [data-testid*="tool"], [data-testid*="step"]');
        let hasExternalAgentNode = false;
        for (let ai = 0; agentArtifacts && ai < agentArtifacts.length; ai += 1) {
          const an = agentArtifacts[ai];
          if (an && an !== cur && !(typeof cur.contains === "function" && cur.contains(an))) {
            hasExternalAgentNode = true;
            break;
          }
        }
        if (hasExternalAgentNode) break;
      }
      let mustClimb = false;
      try {
        const pcs = win && typeof win.getComputedStyle === "function" ? win.getComputedStyle(parent) : null;
        if (pcs) {
          const disp = String(pcs.display || "").toLowerCase();
          const fdir = String(pcs.flexDirection || "").toLowerCase();
          const pos = String(pcs.position || "").toLowerCase();
          // Never climb out of a position:absolute virtualizer row into the scroll track
          if (pos === "absolute") break;
          if ((disp.includes("flex") && fdir !== "column" && fdir !== "column-reverse") || disp.includes("grid") || disp.startsWith("inline")) {
            mustClimb = true;
          } else if (pos === "sticky") {
            mustClimb = true;
          }
        }
      } catch (_e) {}
      if (mustClimb) {
        cur = parent;
        depth += 1;
        continue;
      }
      break;
    }
    return cur;
  };

  // Group visible live edits by their exact turn anchor element (matched by user message text so virtualized DOM never shifts old edits onto new messages)
  const normAnchorTxt = (s) => String(s || "")
    .replace(/^(?:you said|вы сказали)\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120)
    .toLowerCase();
  const extractUserNodeText = (u) => {
    if (!u) return "";
    if (typeof u.querySelector === "function") {
      const cNode = u.querySelector('[data-testid="user-message-content"]');
      if (cNode) return normAnchorTxt(cNode.textContent);
    }
    return normAnchorTxt(u.textContent);
  };
  const extractUserStepIndex = (u) => {
    if (!u || typeof u.getAttribute !== "function") return -1;
    const direct = u.getAttribute("data-step-index");
    if (direct !== null && direct !== "" && Number.isFinite(Number(direct))) return Number(direct);
    if (typeof u.closest === "function") {
      const wrap = u.closest('[data-testid="user-message"][data-step-index]');
      if (wrap) {
        const sv = wrap.getAttribute("data-step-index");
        if (sv !== null && sv !== "" && Number.isFinite(Number(sv))) return Number(sv);
      }
    }
    return -1;
  };
  const userTexts = users.map(extractUserNodeText);
  const userStepIndices = users.map(extractUserStepIndex);
  const findMatchedUserIdx = (targetText, targetStepIdx) => {
    if (typeof targetStepIdx === "number" && targetStepIdx >= 0) {
      for (let j = userStepIndices.length - 1; j >= 0; j -= 1) {
        if (userStepIndices[j] === targetStepIdx) return j;
      }
    }
    const needle = normAnchorTxt(targetText);
    if (!needle) return -1;
    for (let j = userTexts.length - 1; j >= 0; j -= 1) {
      const hay = userTexts[j];
      if (!hay) continue;
      if (hay === needle) return j;
      const minLen = Math.min(hay.length, needle.length);
      if (minLen >= 16 && (hay.startsWith(needle) || needle.startsWith(hay))) return j;
    }
    return -1;
  };
  const findFollowingResp = (userNode, fallbackIdx) => {
    if (userNode && typeof userNode.compareDocumentPosition === "function") {
      for (let r = 0; r < resps.length; r += 1) {
        if (resps[r] && (userNode.compareDocumentPosition(resps[r]) & 4)) {
          return resps[r];
        }
      }
    }
    return resps[fallbackIdx] || null;
  };
  const preferAgent = le.chatBubblePos === "after-agent";
  const groups = new Map(); // key -> { anchorEl, refBubbleEl, items: [] }
  for (let i = 0; i < visibleItems.length; i += 1) {
    const it = visibleItems[i];
    let anchorEl = null;
    let refBubbleEl = null;
    let slotKey = "";
    const stepIdx = typeof it.anchorStepIndex === "number" && it.anchorStepIndex >= 0 ? it.anchorStepIndex : -1;
    const matchedUserIdx = findMatchedUserIdx(it.anchorUserText, stepIdx);
    const hasTextAnchor = typeof it.anchorUserText === "string" && it.anchorUserText.trim().length > 0;
    const rIdx = typeof it.anchorRespIdx === "number" && it.anchorRespIdx >= 0 ? it.anchorRespIdx : -1;
    const uCount = typeof it.anchorUserCount === "number" && it.anchorUserCount > 0 ? it.anchorUserCount : -1;

    if (matchedUserIdx >= 0 && users[matchedUserIdx]) {
      const uNode = users[matchedUserIdx];
      refBubbleEl = (typeof uNode.querySelector === "function" && uNode.querySelector('[data-testid="user-message-bubble"]')) || uNode;
      const nextResp = findFollowingResp(uNode, rIdx >= 0 ? rIdx : matchedUserIdx);
      if (preferAgent && nextResp) {
        anchorEl = nextResp;
        slotKey = `resp-${matchedUserIdx}`;
      } else {
        anchorEl = resolveBlockAnchor(uNode);
        slotKey = `user-${matchedUserIdx}`;
      }
    } else if (hasTextAnchor) {
      // Anchored user message is currently unmounted (virtualized off-screen, edited, or cancelled).
      // NEVER teleport an "after-user" bubble onto resps[rIdx] (which in virtual scroll often belongs to a later bottom turn!).
      // In "after-agent" mode, only keep visible on a single-turn view with zero later user messages mounted.
      if (preferAgent && it.status !== "pending" && users.length === 0 && rIdx === 0 && resps.length === 1 && resps[0]) {
        anchorEl = resps[0];
        slotKey = "resp-0";
      } else {
        continue;
      }
    } else if (uCount > 0 && uCount - 1 < users.length && users[uCount - 1] && !userTexts[uCount - 1]) {
      // Genuine voice-memo or image-only user turn (empty text on both anchor and matched DOM user message): pin strictly by user-turn index!
      const uIdx = uCount - 1;
      const candidateUser = users[uIdx];
      refBubbleEl = (typeof candidateUser.querySelector === "function" && candidateUser.querySelector('[data-testid="user-message-bubble"]')) || candidateUser;
      const nextResp = findFollowingResp(candidateUser, rIdx >= 0 ? rIdx : uIdx);
      if (preferAgent && nextResp) {
        anchorEl = nextResp;
        slotKey = `resp-${uIdx}`;
      } else {
        anchorEl = resolveBlockAnchor(candidateUser);
        slotKey = `user-${uIdx}`;
      }
    } else if (it.status === "pending" && Date.now() - (Number(it.createdAt) || 0) < 600000) {
      // Active pending supplement on a voice/image-only turn (or when scrolled past own message with zero user nodes mounted)
      const canUseLastUser = users.length > 0 && (uCount <= 0 || users.length === uCount);
      if (canUseLastUser) refBubbleEl = users[users.length - 1];
      if ((preferAgent || !canUseLastUser) && resps.length > 0 && (preferAgent || users.length === 0)) {
        anchorEl = resps[resps.length - 1];
        slotKey = `resp-${resps.length - 1}`;
      } else if (canUseLastUser) {
        anchorEl = resolveBlockAnchor(users[users.length - 1]);
        slotKey = `user-${users.length - 1}`;
      }
    } else if (preferAgent && rIdx >= 0 && users.length === 0 && resps.length === 1 && rIdx === 0 && resps[0]) {
      anchorEl = resps[0];
      slotKey = "resp-0";
    }
    if (!anchorEl) continue;
    if (!groups.has(slotKey)) groups.set(slotKey, { anchorEl, refBubbleEl, items: [] });
    groups.get(slotKey).items.push(it);
  }

  // Helper: sample exact visual styling of the live native user bubble so live-edit bubbles match 1-to-1 in every theme & UI style
  const isNonTransparentBg = (val) => {
    const s = String(val || "").trim().toLowerCase();
    if (!s || s === "transparent" || s === "none") return false;
    const m = /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/.exec(s);
    if (m && parseFloat(m[1]) <= 0.02) return false;
    return true;
  };
  const findStyledBubbleNode = (el) => {
    if (!el || !win || typeof win.getComputedStyle !== "function") return null;
    let cur = el;
    for (let depth = 0; cur && depth < 4; depth += 1) {
      if (cur === doc.body || cur === doc.documentElement) break;
      try {
        const cs = win.getComputedStyle(cur);
        if (cs && isNonTransparentBg(cs.backgroundColor)) return { el: cur, cs };
      } catch (_e) {}
      cur = cur.parentElement;
    }
    return null;
  };

  // Remove slots that are no longer needed
  const existingSlots = doc.querySelectorAll(`[${slotAttr}]`);
  const slotByKey = new Map();
  for (let i = 0; existingSlots && i < existingSlots.length; i += 1) {
    const sl = existingSlots[i];
    const k = sl && sl.getAttribute ? sl.getAttribute(slotAttr) : "";
    if (!k || !groups.has(k)) {
      if (sl && sl.parentNode) sl.parentNode.removeChild(sl);
    } else {
      slotByKey.set(k, sl);
    }
  }

  const styleVariant = le.chatBubbleStyle === "accent" || le.chatBubbleStyle === "subtle" ? le.chatBubbleStyle : "native";
  const showDeliveredBadge = le.showDeliveredBadge !== false;
  groups.forEach((grp, slotKey) => {
    let slot = slotByKey.get(slotKey);
    if (!slot) {
      slot = doc.createElement("div");
      slot.setAttribute(slotAttr, slotKey);
      slot.setAttribute("data-rudex-ignore", "1");
      slot.setAttribute("data-rudex-live-bubbles", "1");
    }
    // Mount immediately after the exact anchored turn block (and re-seat if React inserted siblings between anchor & slot!)
    const hostParent = grp.anchorEl.parentNode;
    if (hostParent && (slot.parentNode !== hostParent || grp.anchorEl.nextSibling !== slot)) {
      if (typeof hostParent.insertBefore === "function") {
        let refNode = grp.anchorEl.nextSibling || null;
        if (!refNode && hostParent.childNodes) {
          const idx = Array.prototype.indexOf.call(hostParent.childNodes, grp.anchorEl);
          if (idx >= 0 && idx + 1 < hostParent.childNodes.length) refNode = hostParent.childNodes[idx + 1];
        }
        if (refNode !== slot) {
          hostParent.insertBefore(slot, refNode);
        }
      } else if (slot.parentNode !== hostParent && typeof grp.anchorEl.appendChild === "function") {
        grp.anchorEl.appendChild(slot);
      }
    }
    slot.setAttribute("data-theme", isLight ? "light" : "dark");

    // Sync exact color, border, radius and alignment from the live user message bubble above this slot
    const refSample = findStyledBubbleNode(grp.refBubbleEl || (users.length > 0 ? users[users.length - 1] : null));
    if (slot.style && typeof slot.style.setProperty === "function") {
      const setVar = (name, val) => {
        if (val) slot.style.setProperty(name, val);
        else if (typeof slot.style.removeProperty === "function") slot.style.removeProperty(name);
      };
      if (refSample && refSample.cs) {
        const cs = refSample.cs;
        setVar("--rx-cb-bg", isNonTransparentBg(cs.backgroundColor) ? cs.backgroundColor : "");
        setVar("--rx-cb-fg", cs.color && cs.color !== "rgba(0, 0, 0, 0)" ? cs.color : "");
        const btw = parseFloat(cs.borderTopWidth || "0");
        const bts = cs.borderTopStyle && cs.borderTopStyle !== "none" ? cs.borderTopStyle : "solid";
        const btc = cs.borderTopColor || "";
        setVar("--rx-cb-border", btw > 0 && btc ? `${cs.borderTopWidth} ${bts} ${btc}` : "none");
        const blw = parseFloat(cs.borderLeftWidth || "0");
        const bls = cs.borderLeftStyle && cs.borderLeftStyle !== "none" ? cs.borderLeftStyle : "solid";
        const blc = cs.borderLeftColor || "";
        setVar("--rx-cb-border-left", blw > 0 && blc ? `${cs.borderLeftWidth} ${bls} ${blc}` : (btw > 0 && btc ? `${cs.borderTopWidth} ${bts} ${btc}` : "none"));
        setVar("--rx-cb-radius", cs.borderRadius && cs.borderRadius !== "0px" ? cs.borderRadius : "");
        setVar("--rx-cb-shadow", cs.boxShadow && cs.boxShadow !== "none" ? cs.boxShadow : "none");

        // Match alignment (OpenCode full-width or left-aligned chat styles)
        let alignVal = "right";
        try {
          if (typeof refSample.el.getBoundingClientRect === "function" && typeof slot.getBoundingClientRect === "function") {
            const rr = refSample.el.getBoundingClientRect();
            const sr = slot.getBoundingClientRect();
            if (rr && sr && sr.width > 240 && rr.width > 0) {
              if (rr.width >= sr.width * 0.9) alignVal = "full";
              else if (rr.left - sr.left <= 24 && sr.right - rr.right >= 64) alignVal = "left";
            }
          }
        } catch (_e) {}
        slot.setAttribute("data-align", alignVal);
      } else {
        setVar("--rx-cb-bg", "");
        setVar("--rx-cb-fg", "");
        setVar("--rx-cb-border", "");
        setVar("--rx-cb-border-left", "");
        setVar("--rx-cb-radius", "");
        setVar("--rx-cb-shadow", "");
        slot.setAttribute("data-align", "right");
      }
    }

    const nextHtml = grp.items.map((it) => {
      const isDone = it.status === "delivered" || it.status === "applied";
      const rawImgs = Array.isArray(it.images) ? it.images.filter(Boolean) : [];
      const isSafeImgDataUrl = (u) => {
        if (typeof u !== "string") return false;
        const s = u.trim();
        if (/^data:image\/(?:png|jpe?g|webp|gif|bmp|avif);base64,/i.test(s)) return true;
        if (/^(?:agy|rudex)-media:\/\/local\/[a-zA-Z0-9._-]+$/i.test(s) && !s.includes("..")) return true;
        return false;
      };
      const previewImgs = rawImgs.filter((im) => isSafeImgDataUrl(im.previewDataUrl || im.dataUrl));
      const fallbackImgChips = rawImgs.filter((im) => !isSafeImgDataUrl(im.previewDataUrl || im.dataUrl));
      const rawFiles = Array.isArray(it.files) ? it.files.filter(Boolean) : [];
      const textVal = String(it.text || "").trim();
      const imgHtml = previewImgs.length > 0
        ? `<div class="rx-cb-imgs">${previewImgs.map((im) => `<img class="rx-cb-img" src="${rv5EscapeHtml(im.previewDataUrl || im.dataUrl)}" alt=""/>`).join("")}</div>`
        : "";
      const fileChipsHtml = (fallbackImgChips.length > 0 || rawFiles.length > 0)
        ? `<div class="rx-cb-files">${fallbackImgChips.map((im) => `<span class="rx-cb-file-chip">${rv5UiIcon("image", 11)}<span>${rv5EscapeHtml(im.name || "screenshot.png")}</span></span>`).join("")}${rawFiles.map((fl) => {
          const mimeStr = String((fl && fl.mime) || "").toLowerCase();
          const nameStr = String((fl && fl.name) || "file");
          const isAudio = mimeStr.startsWith("audio/") || /\.(?:webm|ogg|opus|wav|mp3|m4a|flac)$/i.test(nameStr);
          if (isAudio) {
            const audioSrc = String((fl && (fl.previewDataUrl || fl.dataUrl)) || "").trim();
            if (audioSrc && /^data:audio\/(?:webm|ogg|opus|wav|x-wav|mpeg|mp3|mp4|m4a|x-m4a|aac|flac)(?:\s*;\s*codecs\s*=\s*"?[a-zA-Z0-9.,_-]+"?)?\s*;base64,[A-Za-z0-9+/=\s]+$/i.test(audioSrc)) {
              return `<span class="rx-cb-audio-wrap"><span>🎙 ${rv5EscapeHtml(isRu ? "Голосовое" : "Voice")}</span><audio class="rx-cb-audio" controls preload="metadata" src="${rv5EscapeHtml(audioSrc)}"></audio></span>`;
            }
            return `<span class="rx-cb-file-chip"><span>🎙 ${rv5EscapeHtml(isRu ? "Голосовое" : "Voice")} · ${rv5EscapeHtml(nameStr)}</span></span>`;
          }
          return `<span class="rx-cb-file-chip">${rv5UiIcon("file", 11)}<span>${rv5EscapeHtml(nameStr)}</span></span>`;
        }).join("")}</div>`
        : "";
      const metaHtml = !isDone
        ? `<div class="rx-cb-meta"><span class="rx-cb-dot"></span><span>${isRu ? "Дополнение · в очереди" : "Live edit · queued"}</span><button type="button" class="rx-cb-act" data-rx-cb-act="cancel" data-id="${rv5EscapeHtml(it.id)}">${isRu ? "Отменить" : "Cancel"}</button></div>`
        : (showDeliveredBadge
            ? `<div class="rx-cb-meta"><span class="rx-cb-done">${rv5UiIcon("check", 11)}<span>${isRu ? "Учтено агентом" : "Applied by agent"}</span></span></div>`
            : "");
      return `
        <div class="rx-cb-item" data-live-id="${rv5EscapeHtml(it.id)}">
          ${imgHtml}
          ${fileChipsHtml}
          ${textVal ? `<div class="rx-cb-bubble is-${styleVariant}">${rv5EscapeHtml(textVal)}</div>` : ""}
          ${metaHtml}
        </div>
      `;
    }).join("");

    if (slot._rxLastHtml !== nextHtml) {
      slot.innerHTML = nextHtml;
      slot._rxLastHtml = nextHtml;
    }
    slot._rxOnCancel = onCancel;
    slot._rxOnDismiss = onDismiss;
    if (!slot._rxBoundClick) {
      slot._rxBoundClick = true;
      slot.addEventListener("click", (ev) => {
        const t = ev && ev.target && typeof ev.target.closest === "function" ? ev.target.closest("[data-rx-cb-act]") : null;
        if (!t) return;
        if (typeof ev.preventDefault === "function") ev.preventDefault();
        if (typeof ev.stopPropagation === "function") ev.stopPropagation();
        const act = t.getAttribute("data-rx-cb-act");
        const id = t.getAttribute("data-id");
        if (act === "cancel" && typeof slot._rxOnCancel === "function" && id) slot._rxOnCancel(id);
        else if (act === "dismiss" && typeof slot._rxOnDismiss === "function" && id) slot._rxOnDismiss(id);
      });
    }
  });
}

function rv5FormatBytesShort(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function rv5FormatHistTime(ts, isRu) {
  const d = new Date(Number(ts) || 0);
  if (!ts || Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleString(isRu ? "ru-RU" : "en-US", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (_e) {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

/**
 * Renders Settings -> Input History & Auto-Saved Composer Drafts subtab.
 */
function rv5RenderInputHistoryHtml(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const isRu = c.isRu !== false;
  const draftsOn = c.composerDraftsEnabled !== false;
  const historyOn = c.inputHistoryEnabled !== false;
  const draftCount = Number(c.draftCount) || 0;
  const items = Array.isArray(c.items) ? c.items : [];
  const searchQuery = String(c.searchQuery || "").trim().toLowerCase();
  const pendingConfirmKey = String(c.pendingConfirmKey || "");
  const getHistChatLabel = (it) => (it && it.chatTitle) || (it && it.chatKey === "__new__" ? (isRu ? "Новый чат" : "New chat") : (isRu ? "Чат" : "Chat"));
  const getHistSearchHay = (it) => {
    const atts = Array.isArray(it && it.attachments) ? it.attachments : [];
    return [String((it && it.text) || ""), String(getHistChatLabel(it) || "")].concat(atts.map((a) => String((a && a.name) || ""))).join(" ").toLowerCase();
  };
  const filteredItems = searchQuery
    ? items.filter((it) => getHistSearchHay(it).includes(searchQuery))
    : items;
  const loading = Boolean(c.loading);
  const confirmClearDrafts = pendingConfirmKey === "clear-all-drafts";
  const confirmClearHist = pendingConfirmKey === "clear-input-history";

  return `
    <div class="section-group">
      <span class="section-label">${isRu ? "Черновики и история ввода" : "Composer Drafts & Input History"}</span>
      <div class="card">
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "Автосохранение черновиков (текст и файлы)" : "Auto-save chat drafts (text & files)"}</span>
            <span class="row-desc">${isRu
              ? "Бессрочно сохраняет введённый текст и прикреплённые файлы отдельно для каждого чата и Нового чата. Моментально восстанавливает их после перезапуска или принудительного закрытия Antigravity."
              : "Permanently preserves typed text & attached files per chat (including New Chat) and restores them instantaneously after restarts or forced close."}</span>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
            ${draftCount > 0 ? (confirmClearDrafts
              ? `<span class="rx-inline-confirm-row"><button type="button" class="btn btn-sm btn-danger" data-action="clear-all-drafts" data-confirmed="1">${isRu ? "Точно очистить" : "Confirm clear"}</button><button type="button" class="btn btn-sm btn-ghost" data-action="cancel-inline-confirm">${isRu ? "Отмена" : "Cancel"}</button></span>`
              : `<button type="button" class="btn btn-sm btn-ghost" data-action="clear-all-drafts" title="${isRu ? "Очистить сохранённые черновики" : "Clear saved drafts"}">${isRu ? `Очистить (${draftCount})` : `Clear (${draftCount})`}</button>`) : ""}
            <button type="button" class="switch${draftsOn ? " is-on" : ""}" role="switch" aria-checked="${draftsOn ? "true" : "false"}" data-action="toggle-composer-drafts" aria-label="${rv5EscapeHtml(isRu ? "Автосохранение черновиков" : "Auto-save chat drafts")}"><span class="switch-thumb"></span></button>
          </div>
        </div>
        <div class="row-item">
          <div class="row-info">
            <span class="row-title">${isRu ? "История последних 20 сообщений и файлов" : "Keep history of last 20 messages & files"}</span>
            <span class="row-desc">${isRu
              ? "Запоминает последние 20 отправленных сообщений вместе со скриншотами и файлами для быстрого копирования."
              : "Stores your last 20 sent messages along with screenshots & files for one-click copy or reuse."}</span>
          </div>
          <button type="button" class="switch${historyOn ? " is-on" : ""}" role="switch" aria-checked="${historyOn ? "true" : "false"}" data-action="toggle-input-history" aria-label="${rv5EscapeHtml(isRu ? "История последних 20 сообщений" : "Keep history of last 20 messages")}"><span class="switch-thumb"></span></button>
        </div>
      </div>
    </div>

    <div class="section-group">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <span class="section-label" data-role="historyCount" data-total="${items.length}">${isRu ? `Последние сообщения (${filteredItems.length} / ${items.length})` : `Recent messages (${filteredItems.length} / ${items.length})`}</span>
        <div style="display:flex;gap:6px;align-items:center">
          <input type="text" class="text-input" style="width:170px;padding:4px 8px;font-size:11.5px" data-role="historySearch" value="${rv5EscapeHtml(c.searchQuery || "")}" placeholder="${isRu ? "Фильтр по тексту…" : "Filter messages…"}"/>
          <button type="button" class="btn btn-sm btn-ghost" data-action="refresh-input-history">${isRu ? "Обновить" : "Refresh"}</button>
          ${items.length > 0 ? (confirmClearHist
            ? `<span class="rx-inline-confirm-row"><button type="button" class="btn btn-sm btn-danger" data-action="clear-input-history" data-confirmed="1">${isRu ? "Точно очистить" : "Confirm clear"}</button><button type="button" class="btn btn-sm btn-ghost" data-action="cancel-inline-confirm">${isRu ? "Отмена" : "Cancel"}</button></span>`
            : `<button type="button" class="btn btn-sm btn-danger" data-action="clear-input-history">${isRu ? "Очистить всё" : "Clear all"}</button>`) : ""}
        </div>
      </div>

      ${loading && items.length === 0 ? `<div class="empty-msg">${isRu ? "Загрузка истории…" : "Loading history…"}</div>` : ""}

      ${!loading && items.length === 0 ? `
        <div class="empty-msg">${historyOn
          ? (isRu ? "История пока пуста — отправленные вами сообщения и прикреплённые файлы появятся здесь автоматически." : "No messages recorded yet — your sent prompts & attachments will appear here automatically.")
          : (isRu ? "Запись истории отключена. Включите тумблер выше, чтобы сохранять последние 20 сообщений." : "Input history is paused. Enable the toggle above to record your last 20 messages.")}</div>
      ` : ""}

      ${items.length > 0 ? `
        <div class="empty-msg" data-role="historyFilterEmpty" style="${filteredItems.length === 0 ? "" : "display:none"}">${isRu ? "По этому запросу ничего не найдено." : "No messages match your filter."}</div>
        <div class="rx-hist-list" data-role="historyList">
          ${items.map((it) => {
            const atts = Array.isArray(it.attachments) ? it.attachments : [];
            const hasText = Boolean(it.text && String(it.text).trim());
            const chatLabel = getHistChatLabel(it);
            const timeLabel = rv5FormatHistTime(it.createdAt, isRu);
            const searchHay = getHistSearchHay(it);
            const isMatch = !searchQuery || searchHay.includes(searchQuery);
            return `
              <div class="rx-hist-card" data-history-id="${rv5EscapeHtml(it.id)}" data-hist-search="${rv5EscapeHtml(searchHay)}"${isMatch ? "" : ' style="display:none"'}>
                <div class="rx-hist-head">
                  <div class="rx-hist-meta">
                    <span class="rx-hist-chat" title="${rv5EscapeHtml(chatLabel)}">${rv5EscapeHtml(chatLabel)}</span>
                    ${it.source === "live-edit" ? `<span class="rx-hist-badge">${isRu ? "На лету" : "Live"}</span>` : ""}
                    ${timeLabel ? `<span>· ${rv5EscapeHtml(timeLabel)}</span>` : ""}
                  </div>
                  <div class="rx-hist-actions">
                    ${hasText ? `<button type="button" class="btn btn-sm" data-action="copy-history-text" data-id="${rv5EscapeHtml(it.id)}">${rv5UiIcon("copy", 12)}<span>${isRu ? "Текст" : "Copy"}</span></button>` : ""}
                    <button type="button" class="btn btn-sm btn-ghost" data-action="insert-history-item" data-id="${rv5EscapeHtml(it.id)}" title="${isRu ? "Вставить текст и файлы в поле ввода" : "Insert text & files into composer"}">↩ ${isRu ? "В чат" : "Insert"}</button>
                    <button type="button" class="icon-btn" data-action="delete-history-item" data-id="${rv5EscapeHtml(it.id)}" title="${isRu ? "Удалить" : "Delete"}">${rv5UiIcon("close", 12)}</button>
                  </div>
                </div>
                ${hasText ? `<pre class="rx-hist-text">${rv5EscapeHtml(it.text)}</pre>` : ""}
                ${atts.length > 0 ? `
                  <div class="rx-hist-atts">
                    ${atts.map((att) => `
                      <div class="rx-hist-att">
                        ${typeof att.previewDataUrl === "string" && /^data:image\/(?:png|jpe?g|webp|gif|bmp|avif);base64,/i.test(att.previewDataUrl.trim())
                          ? `<img class="rx-hist-thumb" src="${rv5EscapeHtml(att.previewDataUrl)}" alt=""/>`
                          : `<span class="rx-hist-file-ico">${rv5UiIcon(att.isImage ? "image" : "file", 15)}</span>`}
                        <div class="rx-hist-att-info">
                          <span class="rx-hist-att-name" title="${rv5EscapeHtml(att.name)}">${rv5EscapeHtml(att.name)}</span>
                          <span class="rx-hist-att-size">${rv5EscapeHtml(rv5FormatBytesShort(att.sizeBytes))}</span>
                        </div>
                        ${att.exists !== false ? `
                          <button type="button" class="btn btn-sm" data-action="copy-history-file" data-file="${rv5EscapeHtml(att.fileName)}" data-name="${rv5EscapeHtml(att.name)}" data-mime="${rv5EscapeHtml(att.mime)}" data-is-img="${att.isImage ? "1" : "0"}" title="${isRu ? "Скопировать в буфер обмена (Ctrl+V)" : "Copy to clipboard (Ctrl+V)"}">${rv5UiIcon("copy", 12)}<span>${isRu ? "Копир." : "Copy"}</span></button>
                          <button type="button" class="icon-btn" data-action="reveal-history-file" data-file="${rv5EscapeHtml(att.fileName)}" title="${isRu ? "Показать в папке" : "Reveal in folder"}">${rv5UiIcon("folder", 12)}</button>
                        ` : `<span class="rx-hist-att-size">${isRu ? "удалён" : "missing"}</span>`}
                      </div>
                    `).join("")}
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}
    </div>
  `;
}

function rv5EscapeFallback(val) {
  if (typeof rv5EscapeHtml === "function") return rv5EscapeHtml(val);
  return String(val == null ? "" : val).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function rv5RenderCapabilitiesDisclosure(opts) {
  const o = opts && typeof opts === "object" ? opts : {};
  const items = Array.isArray(o.items) ? o.items : [];
  const openDisc = o.openDisclosures && typeof o.openDisclosures === "object" ? o.openDisclosures : {};
  const isOpen = Boolean(o.discKey && openDisc[o.discKey]);
  const footerHtml = typeof o.footerHtml === "string" ? o.footerHtml : "";
  return `
    <div class="section-group rx-capabilities">
      <details class="rx-details rx-cap-details" data-disc="${rv5EscapeFallback(o.discKey || "")}"${isOpen ? " open" : ""}>
        <summary>
          <span class="rx-cap-summary-main">
            <span class="rx-cap-summary-title">${rv5EscapeFallback(o.title || "")}</span>
            ${items.length > 0 ? `<span class="rx-cap-count">${items.length}</span>` : ""}
          </span>
        </summary>
        <div class="rx-details-body">
          <div class="card">
            ${items.map((cap) => `
              <div class="row-item">
                <div class="row-info">
                  <span class="row-title">${rv5EscapeFallback(cap.title)}</span>
                  <span class="row-desc">${rv5EscapeFallback(cap.desc)}</span>
                </div>
              </div>
            `).join("")}
          </div>
          ${footerHtml}
        </div>
      </details>
    </div>
  `;
}

function rv5RenderPcControlTabHtml(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const isRu = c.isRu !== false;
  const platRaw = String(c.platform || (c.isWindows === false ? "darwin" : "win32")).toLowerCase();
  const osLabel = platRaw.includes("mac") || platRaw === "darwin"
    ? "macOS"
    : (platRaw.includes("linux") ? "Linux" : "Windows");
  const pc = typeof rv5NormalizePcControl === "function"
    ? rv5NormalizePcControl(c.pcControl)
    : Object.assign({
        enabled: false,
        backgroundMode: true,
        zeroTurnTelemetry: false,
        allowHostShell: false,
        hudEnabled: false,
        cursorMode: "snappy",
        selfHealSynonyms: true,
        selfHealOcr: true,
        globalSummonEnabled: false,
      }, c.pcControl || {});

  const pcChecking = pc.enabled && !c.pcStatus;
  const pcErr = pc.enabled && c.pcStatus && c.pcStatus.ok === false ? String(c.pcStatus.error || "UNAVAILABLE") : "";
  const statusBadge = !pc.enabled
    ? `<span class="nav-badge">${isRu ? "Выключено" : "Off"}</span>`
    : (pcChecking
        ? `<span class="nav-badge">${rv5EscapeFallback(isRu ? `Проверка… · ${osLabel}` : `Checking… · ${osLabel}`)}</span>`
        : (pcErr
            ? `<span class="nav-badge" style="color:var(--rx-warning);border-color:var(--rx-warning)">${rv5EscapeFallback(isRu ? `Требует проверки · ${osLabel}` : `Check engine · ${osLabel}`)}</span>`
            : `<span class="badge-active">${rv5EscapeFallback(isRu ? `Активно · ${osLabel}` : `Active · ${osLabel}`)}</span>`));

  const caps = isRu
    ? [
        {
          title: "Запуск и управление приложениями в фоне",
          desc: "Открывает, сворачивает, раскладывает и нажимает кнопки в установленных программах и играх (Telegram, Discord, Steam, Spotify, Minecraft, Блокнот, Проводник и др.) позади вашего активного окна — без перехвата мыши, клавиатуры и фокуса. Вы спокойно продолжаете работать, пока агент решает задачу в нужном окне. Например: «Открой Spotify и поставь на паузу» или «Запусти игру из Steam».",
        },
        {
          title: "Зрение по окнам, UIA и распознавание текста (OCR)",
          desc: "Делает чёткие скриншоты конкретного окна (даже если оно перекрыто другими), находит реальные кнопки, поля ввода и вкладки через дерево элементов ОС (UIA), читает текст через OCR и проверяет стабилизацию кадра — подтверждая, что клик или ввод действительно сработали, а не сорвались по таймауту.",
        },
        {
          title: "Живая проверка настольных программ и игр",
          desc: "Сам открывает собранное вами приложение на Windows, macOS или Linux, проходит экран за экраном, заполняет формы, дожидается обновления интерфейса и делает скриншот результата для отчёта — без ручного тестирования.",
        },
        {
          title: "Окна, громкость, буфер обмена и личный браузер",
          desc: "Раскладывает окна рядом, меняет их размер и переключает фокус, читает или записывает буфер обмена, управляет системной громкостью и — по явной просьбе «в моём браузере» — работает в вашем уже открытом Chrome или YouTube без диалогов DevTools.",
        },
        {
          title: "Рисование в MS Paint и графических редакторах",
          desc: "Управляет кистями, формами, заливкой, пером с нажимом, штриховкой, слоями и SVG-контурами прямо на холсте MS Paint и других настольных редакторов. Например: «Нарисуй закат в MS Paint» — плавно и без навязчивых окон.",
        },
        {
          title: "Аудио-анализ и связка с CapCut / After Effects",
          desc: "По запросу анализирует аудиодорожку (темп BPM, биты, дропы, громкость) и готовит редактируемые проекты для CapCut и Adobe After Effects (.jsx) — полностью молчит в обычных чатах и дополняет модуль «Монтаж».",
        },
        {
          title: "Приватность, безопасность и 0 лишних токенов",
          desc: "Подключается только по явной просьбе поработать с ПК — в обычных задачах с кодом тратит 0 лишних токенов. Автоматически маскирует поля паролей на скриншотах и в UIA, защищает окно Antigravity от случайного закрытия и никогда не подменяет встроенный терминал, браузер или генерацию картинок.",
        },
      ]
    : [
        {
          title: "Launch & Control Apps in the Background",
          desc: "Opens, resizes, arranges, and clicks controls inside installed apps and games (Telegram, Discord, Steam, Spotify, Minecraft, Explorer, etc.) behind your active window — without stealing your mouse, keyboard, or focus. Example: “Open Spotify and pause playback” or “Launch my Steam game.”",
        },
        {
          title: "Window Vision, Native UIA & OCR Verification",
          desc: "Captures crisp target-window screenshots (even when behind other windows), locates real buttons, inputs, and tabs via OS accessibility trees (UIA), reads text with OCR, and checks frame stabilization to confirm every click or keystroke actually took effect.",
        },
        {
          title: "Live Desktop App & Game Testing",
          desc: "Opens your local build across Windows, macOS, and Linux, clicks through screens, fills forms, waits for visual updates, and captures verification screenshots quietly in the background.",
        },
        {
          title: "Windows, Audio, Clipboard & Personal Browser",
          desc: "Organizes open windows (snap, resize, restore), reads or writes the clipboard, adjusts system volume, and — when explicitly asked (“in my browser”) — interacts with your already open Chrome or YouTube session without DevTools prompts.",
        },
        {
          title: "Drawing in MS Paint & Desktop Editors",
          desc: "Drives brushes, shapes, fills, pressure-sensitive ink curves, hatching, layers, and SVG paths right on MS Paint canvases and desktop editors. Example: “Draw a sunset in MS Paint.”",
        },
        {
          title: "Beat-Synced CapCut & After Effects Bridge",
          desc: "On request, analyzes audio tracks (BPM, beats, drops, loudness) and prepares editable CapCut drafts or Adobe After Effects (.jsx) scripts while staying silent during normal chats.",
        },
        {
          title: "Private, Safe & Zero Overhead",
          desc: "Activates only when you explicitly ask for desktop actions — adding 0 token overhead to regular coding or chat tasks. Automatically masks password fields, protects the host Antigravity window from accidental closing, and never overrides native terminal, browser, or image-generation tools.",
        },
      ];

  return `
    <div class="section-group">
      <div class="card rx-engine-card" data-engine="monitor">
        <div class="row-item">
          <span class="rx-engine-icon" aria-hidden="true">${typeof iconSvg === "function" ? iconSvg("monitor", 21) : ""}</span>
          <div class="row-info">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="row-title">${isRu ? "Продвинутое управление ПК" : "Advanced PC Control"}</span>
              ${statusBadge}
            </div>
            <span class="row-desc">${isRu
              ? "Выключено по умолчанию. Позволяет агенту работать с приложениями, окнами, буфером обмена и звуком. Когда приложение поддерживает это, агент работает в фоновом режиме без перехвата мыши. Этот режим никогда не заменяет терминал или браузер."
              : "Off by default. Lets the agent work with desktop apps, windows, the clipboard and audio. Where supported, the agent works in the background without moving your pointer. Strictly supplements native agent tools."}</span>
          </div>
          <button type="button" class="switch${pc.enabled ? " is-on" : ""}" role="switch" aria-checked="${pc.enabled ? "true" : "false"}" data-action="pc-toggle-field" data-field="enabled" aria-label="${rv5EscapeFallback(isRu ? "Продвинутое управление ПК" : "Advanced PC Control")}"><span class="switch-thumb"></span></button>
        </div>
        ${pcErr ? `
          <div class="row-item">
            <div class="row-info">
              <span class="row-title" style="color:var(--rx-warning)">${isRu ? "Движок Rudex PC сейчас недоступен" : "Rudex PC engine is currently unavailable"}</span>
              <span class="row-desc">${rv5EscapeFallback(isRu ? `Код: ${pcErr}. Проверьте установку плагина Rudex или перезапустите Antigravity.` : `Code: ${pcErr}. Verify your Rudex plugin installation or restart Antigravity.`)}</span>
            </div>
            <button type="button" class="btn btn-sm" style="flex-shrink:0" data-action="pc-refresh-status">${typeof rv5UiIcon === "function" ? rv5UiIcon("refresh", 12) : ""}<span>${isRu ? "Повторить" : "Retry"}</span></button>
          </div>
        ` : ""}
      </div>
    </div>

    ${rv5RenderCapabilitiesDisclosure({
      discKey: "pcCapabilities",
      title: isRu ? "Возможности управления ПК" : "Desktop capabilities",
      items: caps,
      openDisclosures: c.openDisclosures,
    })}
  `;
}

function rv5RenderPhoneControlTabHtml(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const isRu = c.isRu !== false;
  const phone = typeof rv5NormalizePhoneControl === "function"
    ? rv5NormalizePhoneControl(c.phoneControl)
    : {
        enabled: Boolean(c.phoneControl && c.phoneControl.enabled === true),
        readOnly: Boolean(c.phoneControl && c.phoneControl.readOnly === true),
        autoInjectHint: !(c.phoneControl && c.phoneControl.autoInjectHint === false),
      };
  const phoneSt = c.phoneStatus && typeof c.phoneStatus === "object" ? c.phoneStatus : null;
  const phoneErr = phone.enabled && phoneSt && phoneSt.ok === false
    ? String(phoneSt.error || "UNAVAILABLE")
    : "";
  const phoneAdbMissing = Boolean(phone.enabled && phoneSt && phoneSt.ok === true && phoneSt.adbFound === false);
  const phoneBadge = !phone.enabled
    ? `<span class="nav-badge">${isRu ? "Выключено" : "Off"}</span>`
    : (phoneErr
        ? `<span class="nav-badge" style="color:var(--rx-warning);border-color:var(--rx-warning)">${rv5EscapeFallback(isRu ? "Требует проверки · ADB" : "Check engine · ADB")}</span>`
        : (phoneAdbMissing
            ? `<span class="nav-badge" style="color:var(--rx-warning);border-color:var(--rx-warning)">${rv5EscapeFallback(isRu ? "ADB не найден" : "ADB not found")}</span>`
            : `<span class="badge-active">${rv5EscapeFallback(isRu ? "Активно · ADB" : "Active · ADB")}</span>`));

  const phoneCaps = isRu
    ? [
        {
          title: "Смартфоны, Android TV и эмуляторы по USB и Wi-Fi",
          desc: "Подключается к физическим телефонам, приставкам Android TV и локальным эмуляторам через постоянный smartsocket-движок rudex_phone — без медленного холодного запуска adb на каждый шаг.",
        },
        {
          title: "Экран, дерево интерфейса и быстрые ссылки @eN",
          desc: "Снимает экран с учётом реального поворота дисплея, разбирает компактное UI-дерево с короткими якорями @eN и делает быстрые проверки состояния приложений без лишнего расхода контекста.",
        },
        {
          title: "Пакетные действия и навигация",
          desc: "Выполняет цепочки тапов, свайпов, прокрутки, ввода текста, нажатий системных кнопок, запуска и остановки приложений за один вызов, а также свободно переключается между несколькими устройствами.",
        },
        {
          title: "Файлы, логи logcat и диагностика приложений",
          desc: "Передаёт файлы между ПК и устройством, просматривает каталоги, уведомления, установленные пакеты и свежие логи logcat — удобно для отладки мобильных сборок.",
        },
        {
          title: "Режим «Только чтение (RO)» и мгновенная остановка",
          desc: "В режиме RO агент может только смотреть список устройств, экран, UI-дерево и файлы — любые нажатия, ввод и записи заблокированы. Выключение тумблера сразу останавливает хуки и движок.",
        },
      ]
    : [
        {
          title: "Phones, Android TV & Emulators over USB or Wi-Fi",
          desc: "Connects to physical phones, Android TV boxes, and emulators via the persistent rudex_phone smartsocket engine — avoiding cold adb startup on every step.",
        },
        {
          title: "Screen Capture, Compact UI Tree & @eN Anchors",
          desc: "Captures rotation-aware screenshots, extracts filtered UI hierarchies with compact @eN refs, and runs quick app status checks with minimal context usage.",
        },
        {
          title: "Batched Actions & Multi-Device Control",
          desc: "Runs multi-step taps, swipes, scrolling, text input, hardware keys, app launch/stop scripts in a single call, and switches cleanly across multiple connected devices.",
        },
        {
          title: "File Transfers, Notifications & Logcat Diagnostics",
          desc: "Pushes and pulls files, lists device directories, inspects notifications, installed packages, and recent logcat output for fast mobile debugging.",
        },
        {
          title: "Read-Only Lock (RO) & Instant Cutoff",
          desc: "In RO mode, the agent can only inspect devices, screens, UI trees, and file listings — all taps, text entry, and writes are blocked. Turning the toggle off halts hooks and the engine immediately.",
        },
      ];

  return `
    <div class="section-group">
      <div class="card rx-engine-card" data-engine="handset">
        <div class="row-item">
          <span class="rx-engine-icon" aria-hidden="true">${typeof iconSvg === "function" ? iconSvg("handset", 21) : ""}</span>
          <div class="row-info">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="row-title">${isRu ? "Улучшенное управление Android (ADB)" : "Enhanced Android Control (ADB)"}</span>
              ${phoneBadge}
            </div>
            <span class="row-desc">${isRu
              ? "Постоянный ADB-движок для Android-смартфонов, ТВ и эмуляторов (rudex_phone: экраны, UI-дерево, пакетные действия и передача файлов). При выключении хуки и движок останавливают работу сразу; список MCP-сервера обновится после перезапуска Antigravity."
              : "Persistent ADB engine for Android phones, TVs, and emulators (rudex_phone: screenshots, UI tree, batched actions, and file transfers). Turning it off takes effect immediately in hooks and the engine; MCP server registration updates on reload."}</span>
            ${phone.enabled && phoneSt && phoneSt.adbVersion ? `<span class="row-desc" style="opacity:.75;font-family:var(--rx-font-mono);font-size:11px">${rv5EscapeFallback(phoneSt.adbVersion)}</span>` : ""}
          </div>
          <button type="button" class="switch${phone.enabled ? " is-on" : ""}" role="switch" aria-checked="${phone.enabled ? "true" : "false"}" data-action="phone-toggle-field" data-field="enabled" aria-label="${rv5EscapeFallback(isRu ? "Улучшенное управление Android (ADB)" : "Enhanced Android Control (ADB)")}"><span class="switch-thumb"></span></button>
        </div>
        ${phoneAdbMissing ? `
          <div class="row-item">
            <div class="row-info">
              <span class="row-title" style="color:var(--rx-warning)">${isRu ? "Утилита adb не найдена в PATH / Android SDK" : "adb binary not found in PATH / Android SDK"}</span>
              <span class="row-desc">${isRu ? "Установите Android Platform Tools (или добавьте adb в PATH) и нажмите «Проверить»." : "Install Android Platform Tools (or add adb to PATH) and click Refresh."}</span>
            </div>
            <button type="button" class="btn btn-sm" style="flex-shrink:0" data-action="phone-refresh-status">${typeof rv5UiIcon === "function" ? rv5UiIcon("refresh", 12) : ""}<span>${isRu ? "Проверить" : "Refresh"}</span></button>
          </div>
        ` : ""}
        ${phone.enabled ? `
          <div class="row-item">
            <div class="row-info">
              <span class="row-title">${isRu ? "Только чтение (RO)" : "Read-Only mode"}</span>
              <span class="row-desc">${isRu
                ? "Разрешает только просмотр устройств, экрана, UI-дерева и списка файлов без нажатий, ввода и записи."
                : "Allows listing devices, observing the screen/UI tree, and inspecting files without taps, input, or writes."}</span>
            </div>
            <button type="button" class="switch${phone.readOnly ? " is-on" : ""}" role="switch" aria-checked="${phone.readOnly ? "true" : "false"}" data-action="phone-toggle-field" data-field="readOnly" aria-label="${rv5EscapeFallback(isRu ? "Режим только чтение для ADB" : "ADB read-only mode")}"><span class="switch-thumb"></span></button>
          </div>
          <div class="row-item">
            <div class="row-info">
              <span class="row-title">${isRu ? "Подсказка [Rudex Phone] в новых чатах" : "Auto-inject [Rudex Phone] hint in new chats"}</span>
              <span class="row-desc">${isRu
                ? "Добавляет короткую системную подсказку использовать rudex_phone MCP вместо ручных команд adb."
                : "Adds a brief session hint directing Android tasks to rudex_phone MCP instead of shell adb invocations."}</span>
            </div>
            <button type="button" class="switch${phone.autoInjectHint ? " is-on" : ""}" role="switch" aria-checked="${phone.autoInjectHint ? "true" : "false"}" data-action="phone-toggle-field" data-field="autoInjectHint" aria-label="${rv5EscapeFallback(isRu ? "Подсказка Rudex Phone в новых чатах" : "Auto-inject Rudex Phone hint")}"><span class="switch-thumb"></span></button>
          </div>
        ` : ""}
        ${c.phoneNeedsRestartHint ? `
          <div class="row-item" style="background:color-mix(in srgb, var(--rx-accent) 10%, transparent)">
            <div class="row-info">
              <span class="row-desc">${isRu
                ? "Хуки и движок rudex_phone уже обновлены. Перезапустите Antigravity, чтобы синхронизировать регистрацию MCP-сервера."
                : "Hooks and rudex_phone runtime are already updated. Reload Antigravity to sync MCP server registration."}</span>
            </div>
          </div>
        ` : ""}
        ${phoneErr ? `
          <div class="row-item">
            <div class="row-info">
              <span class="row-title" style="color:var(--rx-warning)">${isRu ? "Движок Rudex Phone (ADB) недоступен" : "Rudex Phone (ADB) engine unavailable"}</span>
              <span class="row-desc">${rv5EscapeFallback(phoneErr)}</span>
            </div>
            <button type="button" class="btn btn-sm" style="flex-shrink:0" data-action="phone-refresh-status">${typeof rv5UiIcon === "function" ? rv5UiIcon("refresh", 12) : ""}<span>${isRu ? "Повторить" : "Retry"}</span></button>
          </div>
        ` : ""}
      </div>
    </div>

    ${rv5RenderCapabilitiesDisclosure({
      discKey: "phoneCapabilities",
      title: isRu ? "Возможности управления Android (ADB)" : "Android (ADB) capabilities",
      items: phoneCaps,
      openDisclosures: c.openDisclosures,
    })}
  `;
}

function rv5RenderSshFleetTabHtml(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const isRu = c.isRu !== false;
  const sf = typeof rv5NormalizeSshFleet === "function"
    ? rv5NormalizeSshFleet(c.sshFleet)
    : Object.assign({
        enabled: false,
        defaultHost: "auto",
        autoInjectRoster: true,
        strictHostKeyChecking: "accept-new",
        blockDangerous: true,
        readOnlyAll: false,
        connectTimeoutSec: 8,
        commandTimeoutMs: 30000,
        persistentPool: true,
        hosts: [],
      }, c.sshFleet || {});
  const ui = c.sshUi && typeof c.sshUi === "object" ? c.sshUi : {};
  const pendingConfirmKey = String(c.pendingConfirmKey || "");
  const st = ui.status && typeof ui.status === "object" ? ui.status : null;
  const probes = ui.probes && typeof ui.probes === "object" ? ui.probes : {};
  const probingIds = ui.probingIds && typeof ui.probingIds === "object" ? ui.probingIds : {};
  const openDisc = c.openDisclosures && typeof c.openDisclosures === "object" ? c.openDisclosures : {};
  const hosts = Array.isArray(sf.hosts) ? sf.hosts : [];
  const attached = hosts.filter((h) => h.attached !== false);
  const sshMissing = Boolean(st && st.ok === false);

  const statusBadge = !sf.enabled
    ? `<span class="nav-badge">${isRu ? "Выключено · 0 токенов" : "Off · 0 tokens"}</span>`
    : (sshMissing
        ? `<span class="nav-badge" style="color:var(--rx-warning);border-color:var(--rx-warning)">${rv5EscapeHtml(isRu ? "OpenSSH не найден" : "OpenSSH missing")}</span>`
        : (attached.length > 0
            ? `<span class="badge-active">${rv5EscapeHtml(isRu ? `Подключено: ${attached.length} VPS` : `Attached: ${attached.length} VPS`)}</span>`
            : `<span class="nav-badge">${isRu ? "Вкл · добавьте VPS" : "On · add a VPS"}</span>`));

  const draft = ui.draft && typeof ui.draft === "object" ? ui.draft : {};
  const isEditing = Boolean(ui.editingId);
  const addMode = isEditing
    ? "key"
    : (ui.addMode === "pair" || ui.addMode === "key" ? ui.addMode : "password");
  const isBusy = Boolean(ui.busy);
  const busyAttr = isBusy ? " disabled" : "";
  const pair = ui.pair && typeof ui.pair === "object" ? ui.pair : {};
  const pairParsed = pair.parsed && typeof pair.parsed === "object" && pair.parsed.ok ? pair.parsed : null;
  const pairTokenVal = draft.pairToken !== undefined ? String(draft.pairToken || "") : String(pair.rawToken || "");
  const hostKeyConflict = (pair.conflict && typeof pair.conflict === "object" ? pair.conflict : null) ||
    (ui.hostKeyConflict && typeof ui.hostKeyConflict === "object" ? ui.hostKeyConflict : null);
  const keyMode = isEditing ? "path" : (draft.keyMode === "path" ? "path" : "paste");
  const installKeyOn = draft.installKey !== false;
  const advOpen = Boolean(isEditing || openDisc.sshAdvanced);
  const statusBannerHtml = [
    isBusy && ui.busyLabel
      ? `<div class="rx-ssh-status is-busy" style="font-size:11.5px;padding:7px 10px;border-radius:8px;border:1px solid var(--rx-border)">${rv5EscapeHtml(ui.busyLabel)}</div>`
      : "",
    ui.error
      ? `<div class="rx-ssh-status is-err" style="font-size:11.5px;padding:7px 10px;border-radius:8px;border:1px solid var(--rx-danger, #e5534b);color:var(--rx-danger, #e5534b)">${rv5EscapeHtml(ui.error)}</div>`
      : "",
    ui.notice
      ? `<div class="rx-ssh-status is-ok" style="font-size:11.5px;padding:7px 10px;border-radius:8px;border:1px solid var(--rx-success, #22c55e);color:var(--rx-success, #22c55e)">${rv5EscapeHtml(ui.notice)}</div>`
      : "",
  ].filter(Boolean).join("");
  const advancedFieldsHtml = `
    <details class="rx-details" data-disc="sshAdvanced"${advOpen ? " open" : ""}>
      <summary>${isRu ? "Дополнительно (ID, название, бейдж, прозвища, ProxyJump, RO)" : "Advanced (ID, label, badge, aliases, ProxyJump, RO)"}</summary>
      <div class="rx-details-body" style="display:flex;flex-direction:column;gap:8px;padding-top:8px">
        <div class="rx-ssh-grid-3" style="display:grid;grid-template-columns:1fr 1fr 90px;gap:8px">
          <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
            <span style="opacity:.75">${isRu ? "Короткий ID (авто)" : "Short ID (auto)"}</span>
            <input type="text" class="text-input" data-ssh-draft="id" value="${rv5EscapeHtml(draft.id || "")}" placeholder="ru / fi / de"/>
          </label>
          <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
            <span style="opacity:.75">${isRu ? "Название" : "Display label"}</span>
            <input type="text" class="text-input" data-ssh-draft="label" value="${rv5EscapeHtml(draft.label || "")}" placeholder="${isRu ? "Финка / RU Основной" : "Finland / RU Main"}"/>
          </label>
          <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
            <span style="opacity:.75">${isRu ? "Бейдж" : "Badge"}</span>
            <input type="text" class="text-input" data-ssh-draft="badge" maxlength="4" value="${rv5EscapeHtml(draft.badge || "")}" placeholder="FI"/>
          </label>
        </div>
        <div class="rx-ssh-grid-2" style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
            <span style="opacity:.75">${isRu ? "Прозвища для агента (через запятую)" : "Natural nicknames (comma-separated)"}</span>
            <input type="text" class="text-input" data-ssh-draft="aliases" value="${rv5EscapeHtml(draft.aliases || "")}" placeholder="${isRu ? "финка, финляндия, finland" : "finland, hel, db-node"}"/>
          </label>
          <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
            <span style="opacity:.75">${isRu ? "Рабочая папка (опц.)" : "Default working dir (opt.)"}</span>
            <input type="text" class="text-input" data-ssh-draft="defaultCwd" value="${rv5EscapeHtml(draft.defaultCwd || "")}" placeholder="/opt/bot"/>
          </label>
        </div>
        <div class="rx-ssh-grid-2" style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
            <span style="opacity:.75">${isRu ? "Роль / подсказка для агента" : "Role / hint for agent"}</span>
            <input type="text" class="text-input" data-ssh-draft="role" value="${rv5EscapeHtml(draft.role || "")}" placeholder="${isRu ? "Telegram-бот, nginx, PostgreSQL" : "Telegram bot, nginx, PostgreSQL"}"/>
          </label>
          <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
            <span style="opacity:.75">${isRu ? "ProxyJump (опц.)" : "ProxyJump bastion (opt.)"}</span>
            <input type="text" class="text-input" data-ssh-draft="proxyJump" value="${rv5EscapeHtml(draft.proxyJump || "")}" placeholder="vps-ru"/>
          </label>
        </div>
        <label style="display:inline-flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;padding-top:2px">
          <button type="button" class="switch${draft.readOnly ? " is-on" : ""}" role="switch" aria-checked="${draft.readOnly ? "true" : "false"}" data-action="ssh-draft-toggle-ro" aria-label="${rv5EscapeHtml(isRu ? "Только чтение (RO)" : "Read-Only lock")}"><span class="switch-thumb"></span></button>
          <span>${isRu ? "Только чтение (RO — запретить правки и опасные команды)" : "Read-Only lock (block edits & mutating commands)"}</span>
        </label>
      </div>
    </details>
  `;
  const hostPortGridHtml = (hostLabel, hostPlaceholder) => `
    <div class="rx-ssh-grid-host" style="display:grid;grid-template-columns:2fr 1fr 84px;gap:8px">
      <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
        <span style="opacity:.75">${rv5EscapeHtml(hostLabel)}</span>
        <input type="text" class="text-input" data-ssh-draft="sshHost" value="${rv5EscapeHtml(draft.sshHost || "")}" placeholder="${rv5EscapeHtml(hostPlaceholder)}"/>
      </label>
      <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
        <span style="opacity:.75">${isRu ? "Логин" : "User"}</span>
        <input type="text" class="text-input" data-ssh-draft="user" value="${rv5EscapeHtml(draft.user || "")}" placeholder="root"/>
      </label>
      <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
        <span style="opacity:.75">${isRu ? "Порт" : "Port"}</span>
        <input type="number" class="text-input" min="1" max="65535" data-ssh-draft="port" value="${rv5EscapeHtml(draft.port ? String(draft.port) : "")}" placeholder="22"/>
      </label>
    </div>
  `;
  let modeBodyHtml = "";
  let primaryBtnHtml = "";
  if (addMode === "password") {
    modeBodyHtml = `
      ${hostPortGridHtml(isRu ? "IP-адрес или домен *" : "IP address or host *", "185.12.34.56")}
      <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
        <span style="opacity:.75">${isRu ? "Пароль SSH *" : "SSH password *"}</span>
        <div class="rx-ssh-pass-wrap" style="display:flex;align-items:center;gap:6px">
          <input type="${ui.showPassword ? "text" : "password"}" class="text-input" style="flex:1" autocomplete="new-password" data-ssh-draft="password" value="" placeholder="${isRu ? "Введите пароль от VPS" : "Enter VPS password"}"/>
          <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-toggle-show-password" aria-label="${rv5EscapeHtml(ui.showPassword ? (isRu ? "Скрыть пароль" : "Hide password") : (isRu ? "Показать пароль" : "Show password"))}">${rv5UiIcon(ui.showPassword ? "eyeOff" : "eye", 13)}</button>
        </div>
      </label>
      <label style="display:inline-flex;align-items:flex-start;gap:8px;font-size:12px;cursor:pointer">
        <button type="button" class="switch${installKeyOn ? " is-on" : ""}" style="flex-shrink:0;margin-top:1px" role="switch" aria-checked="${installKeyOn ? "true" : "false"}" data-action="ssh-draft-toggle-install-key" aria-label="${rv5EscapeHtml(isRu ? "Автоматически установить SSH-ключ" : "Install SSH key automatically")}"><span class="switch-thumb"></span></button>
        <span>${isRu
          ? "Установить SSH-ключ автоматически (рекомендуется) — пароль используется один раз через SSH_ASKPASS и никогда не сохраняется на диск."
          : "Install an SSH key automatically (recommended) — password is used once via SSH_ASKPASS and never saved to disk."}</span>
      </label>
      ${advancedFieldsHtml}
    `;
    primaryBtnHtml = `<button type="button" class="btn btn-sm btn-primary" data-action="ssh-submit-password"${busyAttr}>${isBusy
      ? (isRu ? "Подключение…" : "Connecting…")
      : (installKeyOn
          ? (isRu ? "Подключить и установить ключ" : "Connect & install key")
          : (isRu ? "Проверить подключение" : "Verify connection"))}</button>`;
  } else if (addMode === "pair") {
    const pairSummaryParts = pairParsed ? [
      (pairParsed.user ? `${pairParsed.user}@` : "") + (pairParsed.sshHost || (isRu ? "<укажите IP>" : "<enter IP>")) + (pairParsed.port && pairParsed.port !== 22 ? `:${pairParsed.port}` : ""),
      pairParsed.os || "",
      pairParsed.hostKeyFingerprint ? pairParsed.hostKeyFingerprint : "",
    ].filter(Boolean) : [];
    modeBodyHtml = `
      <div class="rx-ssh-step" style="display:flex;flex-direction:column;gap:6px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600">
            <span class="rx-ssh-step-num">1</span>
            <span>${isRu ? "Выполните команду в консоли VPS" : "Run this command in your VPS console"}</span>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-pair-generate"${pair.loading || isBusy ? " disabled" : ""}>${rv5UiIcon("refresh", 12)}<span>${pair.command ? (isRu ? "Обновить" : "Regenerate") : (isRu ? "Сгенерировать команду" : "Generate command")}</span></button>
        </div>
        <span class="row-desc" style="font-size:11px">${isRu
          ? "Приватный Ed25519-ключ остаётся только на этом компьютере — на сервер добавляется лишь публичный ключ."
          : "Your private Ed25519 key stays strictly on this computer — only the public key is authorized on the VPS."}</span>
        ${(pair.keyFingerprint || pair.fingerprint) ? `<span class="row-desc" style="font-size:10.5px;font-family:monospace;opacity:.75">${rv5EscapeHtml(pair.keyFingerprint || pair.fingerprint)}</span>` : ""}
        ${pair.error ? `<div class="rx-ssh-status is-err" style="font-size:11.5px">${rv5EscapeHtml(pair.error)}</div>` : ""}
        ${pair.loading
          ? `<div class="rx-ssh-status is-busy" style="font-size:11.5px">${isRu ? "Подготавливаю ключ и команду…" : "Preparing key and pairing command…"}</div>`
          : (pair.command ? `
              <div class="rx-ssh-code-box" style="display:flex;flex-direction:column;gap:6px">
                <pre style="margin:0;white-space:pre-wrap;word-break:break-all;font-size:11px;font-family:monospace;user-select:all">${rv5EscapeHtml(pair.command)}</pre>
                <div style="display:flex;justify-content:flex-end">
                  <button type="button" class="btn btn-sm" data-action="ssh-pair-copy">${rv5UiIcon(pair.copied ? "check" : "copy", 12)}<span>${pair.copied ? (isRu ? "Скопировано" : "Copied") : (isRu ? "Копировать команду" : "Copy command")}</span></button>
                </div>
              </div>
            ` : "")}
      </div>
      <div class="rx-ssh-step" style="display:flex;flex-direction:column;gap:6px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600">
            <span class="rx-ssh-step-num">2</span>
            <span>${isRu ? "Вставьте ответный код с VPS (RDXVPS1:…)" : "Paste the pairing token printed by your VPS (RDXVPS1:…)"}</span>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-pair-parse"${busyAttr}>${isRu ? "Проверить код" : "Parse token"}</button>
        </div>
        <textarea class="text-input rx-ssh-textarea" rows="3" data-ssh-draft="pairToken" placeholder="RDXVPS1:...">${rv5EscapeHtml(pairTokenVal)}</textarea>
        ${pairParsed ? `
          <div class="rx-ssh-status is-ok" style="font-size:11.5px">${rv5EscapeHtml((isRu ? "Распознано: " : "Detected: ") + pairSummaryParts.join(" · "))}</div>
          ${pairParsed.needsHost ? `<span class="row-desc" style="color:var(--rx-warning);font-size:11.5px">${isRu ? "VPS не смог определить внешний IP автоматически — укажите адрес вручную:" : "The VPS could not detect its public IP automatically — enter the host/IP below:"}</span>` : ""}
          ${hostPortGridHtml(pairParsed.needsHost ? (isRu ? "IP-адрес или домен *" : "IP address or host *") : (isRu ? "IP / домен (при необходимости)" : "Host / IP override (opt.)"), pairParsed.sshHost || "185.12.34.56")}
        ` : ""}
        ${hostKeyConflict ? `
          <div class="rx-ssh-status is-err" style="display:flex;flex-direction:column;gap:6px;font-size:11.5px">
            <span>${rv5EscapeHtml(hostKeyConflict.message || (isRu ? "Отпечаток ключа хоста отличается от сохранённого в known_hosts:" : "Host key fingerprint differs from your known_hosts entry:"))}</span>
            ${hostKeyConflict.existingFingerprint ? `<code style="font-size:10.5px;word-break:break-all">${rv5EscapeHtml((isRu ? "Было: " : "Existing: ") + hostKeyConflict.existingFingerprint)}</code>` : ""}
            ${hostKeyConflict.newFingerprint ? `<code style="font-size:10.5px;word-break:break-all">${rv5EscapeHtml((isRu ? "Стало: " : "New: ") + hostKeyConflict.newFingerprint)}</code>` : ""}
            <div><button type="button" class="btn btn-sm" data-action="ssh-pair-complete-replace" data-replace="1"${busyAttr}>${isRu ? "Обновить ключ и подключить" : "Trust new key & connect"}</button></div>
          </div>
        ` : ""}
      </div>
      ${advancedFieldsHtml}
    `;
    primaryBtnHtml = `<button type="button" class="btn btn-sm btn-primary" data-action="ssh-pair-complete"${busyAttr}>${isBusy
      ? (isRu ? "Связывание…" : "Connecting…")
      : (isRu ? "Связать и сохранить" : "Connect & save")}</button>`;
  } else {
    modeBodyHtml = `
      ${!isEditing ? `
        <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
          <span style="opacity:.75">${isRu ? "Быстрая вставка команды SSH (опц.)" : "Quick-paste SSH command (opt.)"}</span>
          <div style="display:flex;align-items:center;gap:6px">
            <input type="text" class="text-input" style="flex:1;font-family:monospace;font-size:11.5px" data-ssh-draft="quickCommand" value="${rv5EscapeHtml(draft.quickCommand || "")}" placeholder="ssh root@185.12.34.56 -p 2222"/>
            <button type="button" class="btn btn-sm" data-action="ssh-parse-quick-cmd"${busyAttr}>${isRu ? "Заполнить" : "Parse"}</button>
          </div>
        </label>
      ` : ""}
      ${hostPortGridHtml(isRu ? "SSH-хост (алиас из ~/.ssh/config или IP/домен) *" : "SSH host (~/.ssh/config alias or IP/domain) *", "vps-fi / 185.12.34.56")}
      ${!isEditing ? `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span style="font-size:11.5px;opacity:.75">${isRu ? "Приватный SSH-ключ" : "Private SSH key"}</span>
          <div class="subtab-bar is-segmented" style="margin:0">
            <button type="button" class="subtab-btn${keyMode === "paste" ? " is-active" : ""}" data-action="ssh-set-key-mode" data-val="paste">${isRu ? "Вставить ключ" : "Paste key"}</button>
            <button type="button" class="subtab-btn${keyMode === "path" ? " is-active" : ""}" data-action="ssh-set-key-mode" data-val="path">${isRu ? "Файл ключа" : "Key file"}</button>
          </div>
        </div>
      ` : ""}
      ${keyMode === "paste" ? `
        <div style="display:flex;flex-direction:column;gap:3px">
          <textarea class="text-input rx-ssh-textarea" rows="4" data-ssh-draft="privateKey" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----&#10;...&#10;-----END OPENSSH PRIVATE KEY-----"></textarea>
          <span class="row-desc" style="font-size:11px">${isRu ? "Ключ сохранится локально в ~/.ssh/rudex/ с ограниченными правами доступа." : "Saved locally under ~/.ssh/rudex/ with restricted file permissions."}</span>
        </div>
      ` : `
        <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px">
          <span style="opacity:.75">${isRu ? "Путь к SSH-ключу IdentityFile (опц.)" : "IdentityFile path (opt.)"}</span>
          <div style="display:flex;align-items:center;gap:6px">
            <input type="text" class="text-input" style="flex:1" data-ssh-draft="identityFile" value="${rv5EscapeHtml(draft.identityFile || "")}" placeholder="~/.ssh/id_ed25519"/>
            <button type="button" class="btn btn-sm" data-action="ssh-pick-key-file"${busyAttr}>${isRu ? "Выбрать…" : "Browse…"}</button>
          </div>
        </label>
      `}
      ${advancedFieldsHtml}
    `;
    primaryBtnHtml = `${!isEditing && ui.canSaveOffline ? `<button type="button" class="btn btn-sm" data-action="ssh-save-key-offline"${busyAttr}>${isRu ? "Сохранить без проверки" : "Save offline"}</button>` : ""}<button type="button" class="btn btn-sm btn-primary" data-action="ssh-save-host"${busyAttr}>${isBusy
      ? (isRu ? "Проверка…" : "Saving…")
      : (isEditing ? (isRu ? "Сохранить" : "Save") : (isRu ? "+ Подключить VPS" : "+ Attach VPS"))}</button>`;
  }
  const formHtml = ui.formOpen ? `
    <div class="section-group">
      <div class="card card-pad rx-ssh-form-card" style="display:flex;flex-direction:column;gap:10px;border-color:var(--rx-accent)">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <strong style="font-size:13px">${isEditing
            ? (isRu ? `Редактировать сервер (${rv5EscapeHtml(ui.editingId)})` : `Edit server (${rv5EscapeHtml(ui.editingId)})`)
            : (isRu ? "Новый VPS-сервер" : "Add VPS server")}</strong>
          <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-cancel-form">${isRu ? "Отмена" : "Cancel"}</button>
        </div>
        ${!isEditing ? `
          <div class="subtab-bar is-segmented rx-ssh-mode-tabs" role="tablist" aria-label="${rv5EscapeHtml(isRu ? "Способ подключения VPS" : "VPS connection method")}">
            <button type="button" role="tab" aria-selected="${addMode === "password" ? "true" : "false"}" class="subtab-btn${addMode === "password" ? " is-active" : ""}" data-action="ssh-set-add-mode" data-val="password">${isRu ? "Логин и пароль" : "Login & Password"}</button>
            <button type="button" role="tab" aria-selected="${addMode === "pair" ? "true" : "false"}" class="subtab-btn${addMode === "pair" ? " is-active" : ""}" data-action="ssh-set-add-mode" data-val="pair">${isRu ? "Быстрый SSH (код)" : "Quick SSH (code)"}</button>
            <button type="button" role="tab" aria-selected="${addMode === "key" ? "true" : "false"}" class="subtab-btn${addMode === "key" ? " is-active" : ""}" data-action="ssh-set-add-mode" data-val="key">${isRu ? "SSH-ключ" : "SSH Key"}</button>
          </div>
        ` : ""}
        ${statusBannerHtml}
        ${modeBodyHtml}
        <div class="rx-ssh-form-foot" style="display:flex;align-items:center;justify-content:flex-end;gap:8px;padding-top:2px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-cancel-form">${isRu ? "Отмена" : "Cancel"}</button>
          ${primaryBtnHtml}
        </div>
      </div>
    </div>
  ` : "";

  const disc = ui.discovered && typeof ui.discovered === "object" ? ui.discovered : null;
  const discHosts = disc && Array.isArray(disc.hosts) ? disc.hosts : [];
  const newDiscCount = discHosts.filter((d) => !d.alreadyConfigured).length;
  const discoverHtml = ui.discoverOpen ? `
    <div class="section-group">
      <div class="card card-pad" style="display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px">
            <strong style="font-size:12.5px">${isRu ? "Хосты из ~/.ssh/config" : "Hosts from ~/.ssh/config"}</strong>
            ${disc ? `<span class="nav-badge">${discHosts.length}</span>` : ""}
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            ${newDiscCount > 0 ? `<button type="button" class="btn btn-sm btn-primary" data-action="ssh-import-all">${rv5EscapeHtml(isRu ? `Подключить все (${newDiscCount})` : `Import all (${newDiscCount})`)}</button>` : ""}
            <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-close-discover">${isRu ? "Скрыть" : "Close"}</button>
          </div>
        </div>
        ${ui.discoverLoading
          ? `<span class="row-desc">${isRu ? "Сканирую ~/.ssh/config…" : "Scanning ~/.ssh/config…"}</span>`
          : (discHosts.length === 0
              ? `<span class="row-desc">${rv5EscapeHtml(isRu
                  ? `Не найдено конкретных записей Host (${disc && disc.configPath ? disc.configPath : "~/.ssh/config"}). Можно добавить VPS вручную кнопкой «+ Добавить VPS».`
                  : `No concrete Host entries found in ${disc && disc.configPath ? disc.configPath : "~/.ssh/config"}. Use "+ Add VPS" to add one manually.`)}</span>`
              : discHosts.map((d) => `
                  <div class="row-item" style="padding:7px 2px">
                    <div class="row-info">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                        <span class="nav-badge" style="font-weight:600">${rv5EscapeHtml(d.suggestedBadge || "VPS")}</span>
                        <span class="row-title">${rv5EscapeHtml(d.sshHost)}</span>
                        ${d.hostName && d.hostName !== d.sshHost ? `<span class="row-desc" style="font-family:monospace">${rv5EscapeHtml((d.user ? `${d.user}@` : "") + d.hostName + (d.port && d.port !== 22 ? `:${d.port}` : ""))}</span>` : ""}
                        ${d.proxyJump ? `<span class="nav-badge">via ${rv5EscapeHtml(d.proxyJump)}</span>` : ""}
                      </div>
                      ${Array.isArray(d.suggestedAliases) && d.suggestedAliases.length > 0 ? `<span class="row-desc">${rv5EscapeHtml(isRu ? `Прозвища: ${d.suggestedAliases.join(", ")}` : `Aliases: ${d.suggestedAliases.join(", ")}`)}</span>` : ""}
                    </div>
                    ${d.alreadyConfigured
                      ? `<span class="badge-active">${isRu ? "Добавлен" : "Added"}</span>`
                      : `<button type="button" class="btn btn-sm" data-action="ssh-import-host" data-host="${rv5EscapeHtml(d.sshHost)}">${isRu ? "+ Подключить" : "+ Import"}</button>`}
                  </div>
                `).join(""))}
      </div>
    </div>
  ` : "";

  const openWinSet = new Set((disc && Array.isArray(disc.openWindows) ? disc.openWindows : []).map((w) => String(w || "").toLowerCase()));
  const configuredSet = new Set(hosts.map((h) => String(h.sshHost || "").toLowerCase()));
  const autoDetectedUnadded = [];
  if (disc && !ui.discoverOpen) {
    const seenAuto = new Set();
    const mergedPool = (Array.isArray(disc.recentHosts) ? disc.recentHosts : []).concat(Array.isArray(disc.hosts) ? disc.hosts : []);
    for (let ai = 0; ai < mergedPool.length; ai += 1) {
      const it = mergedPool[ai];
      const key = String((it && it.sshHost) || "").toLowerCase();
      if (!key || seenAuto.has(key) || configuredSet.has(key)) continue;
      seenAuto.add(key);
      autoDetectedUnadded.push(it);
    }
  }
  const autoDetectBannerHtml = autoDetectedUnadded.length > 0 ? `
    <div class="card" style="margin-bottom:8px;border-color:color-mix(in srgb, var(--rx-accent) 32%, var(--rx-border))">
      <div class="row-item" style="padding-bottom:6px">
        <div class="row-info">
          <span class="row-title" style="font-size:12px">${rv5EscapeHtml(isRu ? `Обнаружены SSH-хосты в Antigravity / ~/.ssh/config (${autoDetectedUnadded.length})` : `Detected SSH hosts in Antigravity / ~/.ssh/config (${autoDetectedUnadded.length})`)}</span>
          <span class="row-desc">${isRu ? "Нажмите «+ В окно», чтобы агент в этом локальном окне мог работать с сервером вместе с остальными VPS." : "Click «+ Attach» so the agent in this local window can access this server alongside your other VPSes."}</span>
        </div>
      </div>
      ${autoDetectedUnadded.slice(0, 6).map((d) => {
        const isOpenW = Boolean(d.isOpenWindow || openWinSet.has(String(d.sshHost || "").toLowerCase()));
        return `
          <div class="row-item" style="padding:7px 14px">
            <div class="row-info">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="nav-badge" style="font-weight:600">${rv5EscapeHtml(d.suggestedBadge || "VPS")}</span>
                <span class="row-title">${rv5EscapeHtml(d.sshHost)}</span>
                ${isOpenW ? `<span class="badge-active" style="font-size:10.5px">${isRu ? "Открыто SSH-окно" : "SSH window open"}</span>` : `<span class="nav-badge" style="font-size:10.5px">${d.source === "recent" ? (isRu ? "Недавний" : "Recent") : "~/.ssh/config"}</span>`}
              </div>
            </div>
            <button type="button" class="btn btn-sm btn-primary" style="flex-shrink:0" data-action="ssh-quick-attach" data-host="${rv5EscapeHtml(d.sshHost)}">${isRu ? "+ В окно" : "+ Attach"}</button>
          </div>
        `;
      }).join("")}
    </div>
  ` : "";

  const hostCardsHtml = hosts.length === 0
    ? `${autoDetectBannerHtml}
      <div class="card card-pad" style="display:flex;flex-direction:column;gap:6px">
        <span class="row-title">${isRu ? "Пока нет подключённых VPS" : "No VPS servers added yet"}</span>
        <span class="row-desc">${isRu
          ? "Нажмите «+ Добавить VPS» или «Импорт из ~/.ssh/config». Отдельное окно «Antigravity (SSH: …)» работает только с 1 сервером и изолировано самим Antigravity (без UI Rudex) — а здесь вы подключаете сразу 2–3 VPS в одно локальное окно."
          : "Click \"+ Add VPS\" or \"Import ~/.ssh/config\". Native \"Antigravity (SSH: …)\" windows are single-host and isolated by Antigravity itself — here you attach multiple VPS servers into one local window."}</span>
      </div>
    `
    : `${autoDetectBannerHtml}<div class="card">${hosts.map((h) => {
        const isOpenWin = openWinSet.has(String(h.sshHost || "").toLowerCase());
        const pr = probes[h.id];
        const isProbing = Boolean(probingIds[h.id] || ui.probingAll);
        const effRo = Boolean(sf.readOnlyAll || h.readOnly);
        const isDef = sf.defaultHost === h.id;
        const connLine = [
          h.user && !h.sshHost.includes("@") ? `${h.user}@${h.sshHost}` : h.sshHost,
          h.port ? `:${h.port}` : "",
          h.proxyJump ? ` (via ${h.proxyJump})` : "",
        ].join("");
        let probeLine = "";
        if (isProbing) {
          probeLine = `<span class="nav-badge">${isRu ? "Пинг…" : "Pinging…"}</span>`;
        } else if (pr) {
          if (pr.ok) {
            const parts = [`${pr.latencyMs} ms`];
            if (pr.os) parts.push(pr.os);
            if (pr.load) parts.push(`load ${pr.load}`);
            if (pr.memory) parts.push(`RAM ${pr.memory}`);
            if (pr.disk) parts.push(`Disk ${pr.disk}`);
            probeLine = `<span class="badge-active" style="font-size:10.5px">${rv5EscapeHtml(parts.join(" · "))}</span>`;
          } else {
            probeLine = `<span class="nav-badge" style="color:var(--rx-warning);border-color:var(--rx-warning);font-size:10.5px" title="${rv5EscapeHtml(pr.error || "")}">${rv5EscapeHtml(isRu ? `Ошибка: ${(pr.error || "нет связи").slice(0, 60)}` : `Error: ${(pr.error || "unreachable").slice(0, 60)}`)}</span>`;
          }
        }
        return `
          <div class="row-item" style="align-items:flex-start;${h.attached === false ? "opacity:0.56" : ""}">
            <div class="row-info" style="gap:4px">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="nav-badge" style="font-weight:700;letter-spacing:.3px">${rv5EscapeHtml(h.badge || h.id.toUpperCase())}</span>
                <span class="row-title">${rv5EscapeHtml(h.label)}</span>
                <code style="font-size:11px;opacity:.75">${rv5EscapeHtml(connLine)}</code>
                ${effRo ? `<span class="nav-badge" style="color:var(--rx-warning);border-color:var(--rx-warning)">RO</span>` : `<span class="nav-badge">RW</span>`}
                ${isDef ? `<span class="badge-active">${isRu ? "По умолч." : "Default"}</span>` : ""}
                ${isOpenWin ? `<span class="badge-active" style="font-size:10px">${isRu ? "Окно SSH открыто" : "SSH window open"}</span>` : ""}
              </div>
              ${(h.role || h.defaultCwd) ? `<span class="row-desc">${rv5EscapeHtml([h.defaultCwd ? `cwd: ${h.defaultCwd}` : "", h.role].filter(Boolean).join(" · "))}</span>` : ""}
              ${Array.isArray(h.aliases) && h.aliases.length > 0 ? `<span class="row-desc" style="opacity:.78">${rv5EscapeHtml(isRu ? `Прозвища: ${h.aliases.join(", ")}` : `Aliases: ${h.aliases.join(", ")}`)}</span>` : ""}
              ${probeLine ? `<div style="margin-top:2px">${probeLine}</div>` : ""}
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:4px">
                <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-probe-host" data-id="${rv5EscapeHtml(h.id)}"${isProbing ? " disabled" : ""}>${isRu ? "Проверить" : "Ping"}</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-open-native-window" data-host="${rv5EscapeHtml(h.sshHost)}" title="${isRu ? "Открыть отдельное нативное SSH-окно Antigravity" : "Open separate native SSH window"}">${isRu ? "Окно ↗" : "Window ↗"}</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-toggle-host-ro" data-id="${rv5EscapeHtml(h.id)}" title="${isRu ? "Переключить защиту «Только чтение»" : "Toggle Read-Only protection"}">${h.readOnly ? (isRu ? "Снять RO" : "Set RW") : (isRu ? "Сделать RO" : "Set RO")}</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-set-default-host" data-id="${rv5EscapeHtml(isDef ? "auto" : h.id)}">${isDef ? (isRu ? "Сбросить в Авто" : "Reset to Auto") : (isRu ? "Основной" : "Make default")}</button>
                <button type="button" class="btn btn-sm btn-ghost" data-action="ssh-edit-host" data-id="${rv5EscapeHtml(h.id)}">${isRu ? "Изменить" : "Edit"}</button>
                ${pendingConfirmKey === `ssh-delete-host:${h.id}`
                  ? `<span class="rx-inline-confirm-row"><button type="button" class="btn btn-sm btn-danger" data-action="ssh-delete-host" data-id="${rv5EscapeHtml(h.id)}" data-confirmed="1">${isRu ? "Точно удалить" : "Confirm delete"}</button><button type="button" class="btn btn-sm btn-ghost" data-action="cancel-inline-confirm">${isRu ? "Нет" : "No"}</button></span>`
                  : `<button type="button" class="btn btn-sm btn-ghost" style="color:var(--rx-danger, #e5534b)" data-action="ssh-delete-host" data-id="${rv5EscapeHtml(h.id)}">${isRu ? "Удалить" : "Delete"}</button>`}
              </div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0">
              <button type="button" class="switch${h.attached !== false ? " is-on" : ""}" role="switch" aria-checked="${h.attached !== false ? "true" : "false"}" data-action="ssh-toggle-host-attached" data-id="${rv5EscapeHtml(h.id)}" aria-label="${rv5EscapeHtml(isRu ? `Подключить сервер ${h.label}` : `Attach server ${h.label}`)}" title="${isRu ? "Подключить / отключить сервер в этом окне" : "Attach / detach server in this window"}"><span class="switch-thumb"></span></button>
              <span style="font-size:10px;opacity:.65">${h.attached !== false ? (isRu ? "В окне" : "Active") : (isRu ? "Скрыт" : "Off")}</span>
            </div>
          </div>
        `;
      }).join("")}</div>`;

  return `
    <div class="section-group">
      <div class="card rx-engine-card" data-engine="servers">
        <div class="row-item">
          <span class="rx-engine-icon" aria-hidden="true">${typeof iconSvg === "function" ? iconSvg("servers", 21) : ""}</span>
          <div class="row-info">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="row-title">${isRu ? "Мульти-VPS (SSH-флот в одном окне)" : "Multi-VPS (SSH Fleet in One Window)"}</span>
              ${statusBadge}
            </div>
            <span class="row-desc">${isRu
              ? "Подключите сразу несколько VPS (например, RU, Финку и Германию) в одно окно Antigravity — по логину и паролю с автоустановкой ключа, коду быстрого сопряжения (RDXVPS1) или SSH-ключу. Работает через системный OpenSSH; пароли никогда не сохраняются на диск, а приватные ключи хранятся локально в ~/.ssh/rudex/."
              : "Attach multiple VPS servers (e.g. RU, FI, DE) to a single Antigravity window — via login & password with automatic key setup, a quick pairing code (RDXVPS1), or an SSH key. Powered by system OpenSSH; passwords are never saved to disk and private keys remain strictly local under ~/.ssh/rudex/."}</span>
            ${st && st.sshVersion ? `<span class="row-desc" style="opacity:.72;font-family:monospace;font-size:11px">${rv5EscapeHtml(st.sshVersion)}</span>` : ""}
          </div>
          <button type="button" class="switch${sf.enabled ? " is-on" : ""}" role="switch" aria-checked="${sf.enabled ? "true" : "false"}" data-action="ssh-toggle-enabled" aria-label="${rv5EscapeHtml(isRu ? "Мульти-VPS (SSH-флот)" : "Multi-VPS SSH Fleet")}"><span class="switch-thumb"></span></button>
        </div>
        ${ui.needsRestartHint && sf.enabled ? `
          <div class="row-item" style="background:color-mix(in srgb, var(--rx-accent) 10%, transparent)">
            <div class="row-info">
              <span class="row-title" style="font-size:12px">${isRu ? "После первого включения перезапустите Antigravity" : "Restart Antigravity once after enabling"}</span>
              <span class="row-desc">${isRu ? "Это зарегистрирует MCP-сервер rudex_ssh. Дальше добавление, удаление и переключение серверов работают мгновенно без перезапуска." : "This loads the rudex_ssh MCP server. Adding, removing, or switching servers afterwards applies live with no restart."}</span>
            </div>
          </div>
        ` : ""}
        ${sshMissing ? `
          <div class="row-item">
            <div class="row-info">
              <span class="row-title" style="color:var(--rx-warning)">${isRu ? "Клиент OpenSSH не найден в системе" : "OpenSSH client not found"}</span>
              <span class="row-desc">${rv5EscapeHtml(st.error || (isRu ? "Установите встроенный клиент OpenSSH (ssh) и нажмите «Повторить»." : "Install system OpenSSH client (ssh) and retry."))}</span>
            </div>
            <button type="button" class="btn btn-sm" data-action="ssh-refresh-status">${isRu ? "Повторить" : "Retry"}</button>
          </div>
        ` : ""}
      </div>
    </div>

    <div class="section-group">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <span class="section-label">${rv5EscapeHtml(isRu ? `Подключённые серверы (${attached.length}/${hosts.length})` : `Servers (${attached.length}/${hosts.length})`)}</span>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm btn-primary" data-action="ssh-toggle-add-form">${isRu ? "+ Добавить VPS" : "+ Add VPS"}</button>
          <button type="button" class="btn btn-sm" data-action="ssh-discover-config">${isRu ? "Импорт из ~/.ssh/config" : "Import ~/.ssh/config"}</button>
          ${attached.length > 0 ? `<button type="button" class="btn btn-sm btn-ghost" data-action="ssh-probe-all"${ui.probingAll ? " disabled" : ""}>${ui.probingAll ? (isRu ? "Проверка…" : "Probing…") : (isRu ? "Проверить все" : "Ping all")}</button>` : ""}
        </div>
      </div>
      ${formHtml}
      ${discoverHtml}
      ${hostCardsHtml}
    </div>

    <div class="section-group">
      <details class="rx-details" data-disc="sshSecurity"${openDisc.sshSecurity ? " open" : ""}>
        <summary>${isRu ? "Безопасность, пул соединений и контекст чата" : "Security, Connection Pool & Chat Context"}</summary>
        <div class="rx-details-body">
          <div class="card">
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Показывать плашку «SSH-хост» над полем ввода во всех чатах" : "Show «SSH Host» pill above composer in all chats"}</span>
                <span class="row-desc">${isRu ? "По умолчанию выкл (переключатель и «+ Добавить» доступны внутри кнопки «Инструменты» без лишнего шума над полем ввода)." : "Off by default (quick switcher & «+ Add» live inside the «Tools» popover with zero clutter above the composer)."}</span>
              </div>
              <button type="button" class="switch${sf.showComposerBar === true ? " is-on" : ""}" role="switch" aria-checked="${sf.showComposerBar === true ? "true" : "false"}" data-action="ssh-toggle-field" data-field="showComposerBar" aria-label="${rv5EscapeHtml(isRu ? "Показывать плашку SSH-хост над полем ввода" : "Show SSH Host pill above composer")}"><span class="switch-thumb"></span></button>
            </div>
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Авто-передача списка VPS агенту" : "Auto-share VPS roster with agent"}</span>
                <span class="row-desc">${isRu ? "1 раз в начале чата добавляет компактный список подключённых серверов, прозвищ и ролей (~45 токенов, кэшируется). Агент сразу понимает «на RU» и «на финке» без лишних вопросов." : "Injects a compact attached-host roster once per chat (~45 cached tokens) so the agent immediately knows aliases, paths, and roles."}</span>
              </div>
              <button type="button" class="switch${sf.autoInjectRoster !== false ? " is-on" : ""}" role="switch" aria-checked="${sf.autoInjectRoster !== false ? "true" : "false"}" data-action="ssh-toggle-field" data-field="autoInjectRoster" aria-label="${rv5EscapeHtml(isRu ? "Авто-передача списка VPS агенту" : "Auto-share VPS roster with agent")}"><span class="switch-thumb"></span></button>
            </div>
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Постоянный пул SSH-соединений (быстрые команды)" : "Persistent SSH worker pool (fast exec)"}</span>
                <span class="row-desc">${isRu ? "Держит живую SSH-сессию на каждый VPS — повторные команды выполняются за миллисекунды даже на Windows (где нет ControlMaster). На macOS/Linux также включается ControlMaster." : "Keeps warm SSH workers per server for low-latency repeated commands on Windows, macOS, and Linux (plus ControlMaster on POSIX)."}</span>
              </div>
              <button type="button" class="switch${sf.persistentPool !== false ? " is-on" : ""}" role="switch" aria-checked="${sf.persistentPool !== false ? "true" : "false"}" data-action="ssh-toggle-field" data-field="persistentPool" aria-label="${rv5EscapeHtml(isRu ? "Постоянный пул SSH-соединений" : "Persistent SSH worker pool")}"><span class="switch-thumb"></span></button>
            </div>
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Защита от опасных команд" : "Dangerous command guard"}</span>
                <span class="row-desc">${isRu ? "Жёстко блокирует rm -rf /, mkfs, dd по дискам и требует явного подтверждения для reboot, сброса фаервола, остановки sshd и DROP DATABASE." : "Hard-blocks catastrophic commands (rm -rf /, mkfs, raw dd) and requires explicit confirmation for reboot, firewall flush, stopping sshd, and DROP DATABASE."}</span>
              </div>
              <button type="button" class="switch${sf.blockDangerous !== false ? " is-on" : ""}" role="switch" aria-checked="${sf.blockDangerous !== false ? "true" : "false"}" data-action="ssh-toggle-field" data-field="blockDangerous" aria-label="${rv5EscapeHtml(isRu ? "Защита от опасных команд" : "Dangerous command guard")}"><span class="switch-thumb"></span></button>
            </div>
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Глобальный режим «Только чтение» (все VPS)" : "Global Read-Only lock (all VPS)"}</span>
                <span class="row-desc">${isRu ? "Временно запрещает любые записи, правки и мутирующие команды на всех подключённых серверах." : "Temporarily blocks writes, edits, and mutating commands across every attached server."}</span>
              </div>
              <button type="button" class="switch${sf.readOnlyAll ? " is-on" : ""}" role="switch" aria-checked="${sf.readOnlyAll ? "true" : "false"}" data-action="ssh-toggle-field" data-field="readOnlyAll" aria-label="${rv5EscapeHtml(isRu ? "Глобальный режим «Только чтение»" : "Global Read-Only lock")}"><span class="switch-thumb"></span></button>
            </div>
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Проверка ключей хоста (StrictHostKeyChecking)" : "Host key verification (StrictHostKeyChecking)"}</span>
                <span class="row-desc">${isRu ? "«accept-new» принимает первый ключ нового сервера и блокирует подмену; «yes» требует заранее записанный ключ в known_hosts." : "\"accept-new\" trusts on first connect and blocks changes; \"yes\" requires pre-existing known_hosts entries."}</span>
              </div>
              <select class="select-input" style="width:auto" data-ssh-select="strictHostKeyChecking">
                <option value="accept-new"${sf.strictHostKeyChecking !== "yes" ? " selected" : ""}>accept-new</option>
                <option value="yes"${sf.strictHostKeyChecking === "yes" ? " selected" : ""}>yes (${isRu ? "строгий" : "strict"})</option>
              </select>
            </div>
            <div class="row-item">
              <div class="row-info">
                <span class="row-title">${isRu ? "Таймаут подключения (сек)" : "Connect timeout (sec)"}</span>
              </div>
              <select class="select-input" style="width:auto" data-ssh-select="connectTimeoutSec">
                ${[5, 8, 12, 20, 30].map((sec) => `<option value="${sec}"${sf.connectTimeoutSec === sec ? " selected" : ""}>${sec}s</option>`).join("")}
              </select>
            </div>
          </div>
        </div>
      </details>
    </div>

    ${rv5RenderCapabilitiesDisclosure({
      discKey: "sshCapabilities",
      title: isRu ? "Возможности серверов (VPS)" : "VPS server capabilities",
      openDisclosures: openDisc,
      items: isRu
        ? [
            {
              title: "Мульти-VPS флот в одном окне",
              desc: "Подключайте сразу несколько серверов и свободно переключайтесь между ними в одном чате по коротким прозвищам («на RU», «на финке», «на Германии») без лишних уточнений.",
            },
            {
              title: "Параллельные команды и быстрая диагностика",
              desc: "Запускает проверки диска, RAM, Docker, логов и сервисов сразу на нескольких серверах параллельно за один вызов и маркирует вывод бейджами хостов.",
            },
            {
              title: "Постоянный пул SSH и ProxyJump",
              desc: "Держит прогретые SSH-соединения (быстрые команды за миллисекунды на Windows, macOS и Linux + ControlMaster на POSIX) и поддерживает вход через бастион (ProxyJump).",
            },
            {
              title: "Файлы, сравнение конфигов (diff) и VPS ↔ VPS",
              desc: "Читает и аккуратно правит конфиги, сравнивает файлы между разными серверами и переносит данные напрямую с одного VPS на другой со сжатием.",
            },
            {
              title: "Простое подключение и импорт",
              desc: "Добавляйте хосты по SSH-ключу, паролю с автоустановкой ключа, коду быстрого сопряжения (RDXVPS1) или в один клик импортируйте готовые профили из ~/.ssh/config.",
            },
            {
              title: "Защита от опасных команд и режим RO",
              desc: "Пароли никогда не пишутся на диск, приватные ключи хранятся локально в ~/.ssh/rudex/. Блокирует разрушительные команды, поддерживает StrictHostKeyChecking и режим «Только чтение» глобально или на выбранном хосте.",
            },
          ]
        : [
            {
              title: "Multi-VPS Fleet in a Single Window",
              desc: "Attach multiple servers at once and switch freely between them in one chat using natural aliases (“on RU”, “on Finland”, “on Germany”) without extra prompts.",
            },
            {
              title: "Parallel Commands & Fleet Diagnostics",
              desc: "Checks disk, RAM, Docker, logs, and services across multiple hosts in parallel in a single tool call, prefixing every output with its host badge.",
            },
            {
              title: "Persistent SSH Pool & ProxyJump",
              desc: "Keeps warm SSH sessions for millisecond follow-up commands on Windows, macOS, and Linux (plus ControlMaster on POSIX) with full ProxyJump bastion support.",
            },
            {
              title: "Remote Files, Cross-Host Diff & VPS ↔ VPS Transfer",
              desc: "Reads and patches configs safely, compares files across servers, and streams transfers directly from one VPS to another with compression.",
            },
            {
              title: "Fast Onboarding & ~/.ssh/config Import",
              desc: "Connect via SSH key, password with automatic key installation, RDXVPS1 quick-pairing code, or one-click import from your existing ~/.ssh/config.",
            },
            {
              title: "Dangerous Command Guard & Read-Only Mode",
              desc: "Passwords are never saved to disk and private keys stay locally in ~/.ssh/rudex/. Blocks catastrophic commands, enforces StrictHostKeyChecking, and supports global or per-host Read-Only locks.",
            },
          ],
      footerHtml: `
        <div class="rx-cap-examples">
          <span class="rx-cap-examples-title">${isRu ? "Примеры запросов в одном чате" : "Example Single-Chat Prompts"}</span>
          <span class="row-desc">${isRu
            ? "• «Почини мне бота на RU и посмотри, что за баг с базой данных на финке»"
            : "• \"Fix the bot on RU and check what is wrong with the database on Finland\""}</span>
          <span class="row-desc">${isRu
            ? "• «Сравни /etc/nginx/nginx.conf на финке и Германии и синхронизируй»"
            : "• \"Diff /etc/nginx/nginx.conf between FI and DE and sync the fix\""}</span>
          <span class="row-desc">${isRu
            ? "• «Проверь на всех трёх серверах место на диске, RAM и статус docker»"
            : "• \"Check disk space, RAM, and docker status on all three servers in parallel\""}</span>
          <span class="row-desc">${isRu
            ? "• «Перекинь /tmp/backup.sql с RU напрямую на Германию со сжатием»"
            : "• \"Stream /tmp/backup.sql from RU directly to DE with compression\""}</span>
        </div>
      `,
    })}
  `;
}

function rv5RenderCodexLinkTabHtml(ctx) {
  const t = (ru, en) => ctx.isRu ? ru : en;
  const on = ctx.codexLink === true, st = ctx.codexStatus;
  const title = t("Связь с Codex", "Connect to Codex");
  const label = value => String(value || "").replace(/[&<>"']/g, "");
  const last = on && st && st.last;
  const chatActions = id => `<div style="display:flex;flex-wrap:wrap;gap:6px">
    <button type="button" class="btn btn-sm" data-action="open-codex-chat" data-thread="${label(id)}">${t("Открыть в Codex","Open in Codex")}</button>
    <button type="button" class="btn btn-sm" data-action="copy-codex-link" data-thread="${label(id)}">${t("Скопировать ссылку","Copy link")}</button>
  </div>`;
  const recent = on && Array.isArray(st?.recent) ? st.recent : [];
  const older = recent.filter(c=>c.thread!==last?.thread).map(c=>`<div class="row-item opt-row-stack">
    <span class="row-desc">${label(c.folder)} · ${label(new Date(c.updated).toLocaleString(ctx.isRu?"ru-RU":"en-US"))} · ${t("Ходов","Turns")} ${label(c.turns)}</span>
    ${chatActions(c.thread)}
  </div>`).join("");
  const receipt = last ? `<div class="row-item opt-row-stack">
      <div class="row-info">
        <span class="row-title">${t("Последнее обращение Rudex", "Latest Rudex request")} · ${label(new Date(last.updated).toLocaleString(ctx.isRu ? "ru-RU" : "en-US"))}</span>
        <span class="row-desc">${t("Запрошено", "Requested")} · ${label(last.requestedModel)} / ${label(last.requestedEffort)}</span>
        <span class="row-desc" role="status">${last.verification === "unverified"
          ? t("Модель и уровень не подтверждены", "Model and effort unverified")
          : (last.verification === "mismatch" ? t("Расхождение", "Mismatch") : t("По журналу Codex", "Codex turn log")) +
            " · " + label(last.observedModel) + " / " + label(last.observedEffort)}</span>
      </div>
      ${chatActions(last.thread)}
    </div>` : "";
  const status = ctx.codexSaving ? t("Сохранение…","Saving…")
    : !on ? t("Выключено", "Off")
    : ctx.codexChecking ? t("Проверка…", "Checking…")
    : !st || !st.registered ? t("Регистрация MCP не подтверждена. Проверь установку плагина Rudex.", "MCP registration unconfirmed. Check the Rudex installation.")
    : st.cli === false ? t("Не удалось проверить Codex CLI. Проверь установку и PATH.", "Could not verify Codex CLI. Check installation and PATH.")
    : st.cli === true ? t("MCP настроен · CLI найден · вход не проверялся", "MCP configured · CLI found · login untested")
    : t("MCP настроен · CLI ещё не проверен", "MCP configured · CLI not checked yet");
  const codexCaps = ctx.isRu
    ? [
        {
          title: "Второе мнение и совместный аудит",
          desc: "По вашей просьбе Gemini советуется с Codex (gpt-6.3-astra) по плану, архитектуре, сложным регрессиям и коду. Gemini ведёт правки и тесты, а Codex ищет риски и проверяет решения.",
        },
        {
          title: "Отдельный сохраняемый чат на задачу",
          desc: "Каждая новая задача получает свой чат Codex, привязанный к открытой папке проекта. Уточнения продолжают тот же диалог по dialog / UUID даже после перезапуска Antigravity.",
        },
        {
          title: "Адаптивный effort и проверка по журналу",
          desc: "Для точечных вопросов выбирается medium, для сложного аудита и нескольких подсистем — high. Studio отдельно показывает запрошенную модель и подтверждение из локального журнала Codex.",
        },
        {
          title: "Передача проверяемых фрагментов файлов",
          desc: "Gemini может приложить до 8 фрагментов исходников текущего проекта — мост сверяет точные строки с диском перед отправкой, что стабильно работает и на Windows без запуска команд из Codex CLI.",
        },
        {
          title: "Быстрый доступ к чатам и заметки в очередь",
          desc: "В Studio сохраняются ссылки на последние 8 диалогов с кнопками открытия и копирования codex://threads/…, а через codex_queue можно передать заметку в указанный UUID-чат после вашего подтверждения.",
        },
        {
          title: "Режим только чтения и контроль лимитов",
          desc: "Запускается только по явной просьбе, строго в read-only без веб-поиска и без изменения файлов. Не передавайте секреты, личные данные и полные логи; отключение тумблера сразу закрывает новые вызовы.",
        },
      ]
    : [
        {
          title: "Second Opinion & Joint Code Audit",
          desc: "On request, Gemini consults Codex (gpt-6.3-astra) on plans, architecture, tricky regressions, and code reviews. Gemini owns edits and tests while Codex reviews in read-only mode.",
        },
        {
          title: "Dedicated Resumable Thread per Task",
          desc: "Each task creates a persistent Codex thread bound to the active workspace folder, so follow-ups continue the same conversation by dialog / UUID even after a restart.",
        },
        {
          title: "Adaptive Effort & Turn-Log Verification",
          desc: "Uses medium effort for focused questions and high for complex audits. Studio displays both the requested model/effort and the values confirmed in Codex’s local turn log.",
        },
        {
          title: "Verified Project File Excerpts",
          desc: "Gemini can pass up to 8 source excerpts from the open project — the bridge verifies exact lines against disk before sending, working cleanly on Windows without shell commands inside Codex CLI.",
        },
        {
          title: "Recent Threads & Confirmed Queue Notes",
          desc: "Studio keeps links to the last 8 dialogs with one-click Open / Copy codex://threads/… actions, and codex_queue can enqueue a note into a specific thread UUID after explicit confirmation.",
        },
        {
          title: "Read-Only Safety & Quota Control",
          desc: "Invoked only when explicitly requested, strictly read-only with web search disabled. Omit secrets and full logs; toggling the switch off immediately blocks new calls.",
        },
      ];
  return `<div class="section-group rx-edit">
    <div class="card rx-engine-card" data-engine="codex">
      <div class="row-item">
        <span class="rx-engine-icon" aria-hidden="true">${typeof iconSvg === "function" ? iconSvg("spark", 21) : ""}</span>
        <div class="row-info"><span class="row-title">${title}</span>
          <span class="row-desc" role="status">${status}</span></div>
        <button type="button" class="switch${on ? " is-on" : ""}" role="switch" aria-checked="${on}" aria-label="${title}" data-action="codex-link-toggle" ${ctx.codexSaving ? "disabled" : ""}><span class="switch-thumb"></span></button>
      </div>
      <div class="row-item"><span class="row-desc">${t("Для каждой задачи агент создаёт отдельный чат. Уточнения остаются в нём. Gemini может передать проверенные фрагменты проекта. Текст сохраняется в истории Codex и расходует лимит. Исключите секреты.", "Each task gets a chat with follow-ups. Gemini can supply verified project excerpts. Shared text is saved in Codex history and uses quota. Omit secrets.")}</span></div>
      <div class="row-item"><div class="row-info"><span class="row-title">gpt-6.3-astra</span>
        <span class="row-desc">${t("Только чтение. Для отдельных вопросов используется medium, для сложных задач и аудита — high. Откройте чат по ссылке из ответа.", "Read-only. Focused questions use medium, complex tasks and audits use high. Open the chat with the link in the reply.")}</span></div></div>
      ${receipt}
      ${older ? `<details data-disc="codexOlderChats"${ctx.openDisclosures && ctx.openDisclosures.codexOlderChats ? " open" : ""}><summary style="cursor:pointer;padding:12px">${t("Предыдущие чаты","Previous chats")}</summary>${older}</details>` : ""}
      ${on ? `<div class="row-item"><div class="row-info">
        <span class="row-title">${t("«Попроси Codex проверить мой план»", "“Ask Codex to review my plan”")}</span>
        <span class="row-desc">${t("Обнови список MCP или открой новый чат. Проверка CLI не отправляет вопрос.", "Refresh MCP or open a new chat. The CLI check sends no prompt.")}</span>
        </div><button type="button" class="subtab-btn" data-action="codex-link-check" ${ctx.codexChecking || ctx.codexSaving ? "disabled" : ""}>${t("Проверить CLI", "Check CLI")}</button></div>` : ""}
    </div></div>
    ${rv5RenderCapabilitiesDisclosure({
      discKey: "codexCapabilities",
      title: t("Возможности связи с Codex", "Codex collaboration capabilities"),
      items: codexCaps,
      openDisclosures: ctx.openDisclosures,
    })}`;
}

function rv5RenderVideoEditTabHtml(ctx) {
  const c = ctx && typeof ctx === "object" ? ctx : {};
  const isRu = c.isRu !== false;
  const ve = typeof rv5NormalizeVideoEdit === "function"
    ? rv5NormalizeVideoEdit(c.videoEdit)
    : {
        enabled: Boolean(c.videoEdit && c.videoEdit.enabled === true),
        enableNb3Layers: !(c.videoEdit && c.videoEdit.enableNb3Layers === false),
      };
  const st = c.videoEditStatus && typeof c.videoEditStatus === "object" ? c.videoEditStatus : null;
  const noTools = st && (st.ok === false || st.cliReady === false || st.hasNode === false ||
    st.hasFfmpeg === false || st.hasFfprobe === false || st.templateReady === false || st.skillActive === false);
  const label = (ru, en) => (isRu ? ru : en);
  const status = !ve.enabled ? label("Выключено · 0 токенов", "Off · 0 tokens")
    : !st ? label("Статус не проверен", "Not checked")
    : noTools ? label("Требует проверки", "Check setup")
    : label("Активно · rudex-edit", "Active · rudex-edit");
  const check = (val, name) => `<span class="rx-edit-dep" data-ready="${val === true ? "yes" : val === false ? "no" : "unknown"}">${name} ${val === true ? "✓" : val === false ? "✗" : "·"}</span>`;
  const codecs = st && st.hasFfmpeg && st.hasFfprobe;
  const videoCaps = isRu
    ? [
        {
          title: "Анализ битов, дропов и ритма трека",
          desc: "Определяет темп BPM, сильные доли, основной дроп и смену ритма, синхронизируя склейки и акценты точно по музыке.",
        },
        {
          title: "2D-анимация персонажа, параллакс и типографика",
          desc: "Собирает сцены в S8 / Remotion с плавной иерархической физикой персонажа, многослойным параллаксом, шейдерами и кинетической типографикой.",
        },
        {
          title: "Мастеринг FFmpeg и проверка рендера",
          desc: "Автоматически валидирует готовый рендер (чёрные кадры, тишина, склейки, соотношение сторон) и выводит чистый мастер-файл через FFmpeg.",
        },
        {
          title: "Экспорт в CapCut и After Effects",
          desc: "Генерирует редактируемые черновики CapCut с защитой существующих ревизий и скрипты Adobe After Effects (.jsx). Просто опишите задачу в чате и прикрепите материалы.",
        },
      ]
    : [
        {
          title: "Beat, Drop & Tempo Analysis",
          desc: "Detects BPM, beat grids, primary drops, and tempo shifts so cuts and motion accents land tightly on the music.",
        },
        {
          title: "2D Puppet Animation, Parallax & Kinetic Type",
          desc: "Builds S8 / Remotion scenes with smooth parent-child puppet physics, multi-layer parallax, shaders, and kinetic typography.",
        },
        {
          title: "FFmpeg Mastering & Render QA",
          desc: "Validates rendered outputs for black frames, silence, cut alignment, and aspect ratios before mastering with FFmpeg.",
        },
        {
          title: "CapCut & After Effects Export",
          desc: "Generates editable CapCut drafts (preserving existing revisions) and Adobe After Effects (.jsx) scripts. Describe the edit in chat and attach your media.",
        },
      ];
  return `
    <div class="section-group rx-edit">
      <div class="card rx-engine-card" data-engine="video-edit">
        <div class="row-item">
          <span class="rx-engine-icon" aria-hidden="true">${typeof iconSvg === "function" ? iconSvg("film", 21) : ""}</span>
          <div class="row-info">
            <span class="row-title">${label("Монтаж и анимация", "Video editing & animation")}</span>
            <span role="status" class="row-desc">${status}</span>
          </div>
          <button type="button" class="switch${ve.enabled ? " is-on" : ""}" role="switch" aria-checked="${ve.enabled}" data-action="video-edit-toggle-field" data-field="enabled" aria-label="${label("Монтаж и анимация", "Video editing & animation")}"><span class="switch-thumb"></span></button>
        </div>
        ${c.videoEditNeedsRestartHint ? `<div class="row-item"><span class="row-desc">${label("Открой новый чат, чтобы применить изменение.", "Open a new chat to apply the change.")}</span></div>` : ""}
        <div class="rx-edit-status">
          <div class="rx-deps">
            ${check(st && st.hasNode, "Node.js")}
            ${codecs ? check(true, "FFmpeg + FFprobe") : check(st && st.hasFfmpeg, "FFmpeg") + check(st && st.hasFfprobe, "FFprobe")}
            ${check(st && st.cliReady, "CLI")}${check(st && st.templateReady, "S8")}
            ${ve.enabled ? check(st && st.skillActive, "SKILL.md") : ""}
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-action="video-edit-refresh-status">${label("Проверить", "Check setup")}</button>
          <span class="row-desc">${label("Для S8 установи зависимости Remotion в папке проекта. ", "Install the Remotion dependencies in your S8 project. ")}${st && st.hasGeminiApiKey ? label("Ключ Nano Banana 3 обнаружен.", "Nano Banana 3 key detected.") : label("Для готовых слоёв ключ Google не нужен.", "Pre-split layers work without a Google key.")}</span>
        </div>
      </div>
    </div>
    ${rv5RenderCapabilitiesDisclosure({
      discKey: "videoEditCapabilities",
      title: label("Возможности монтажа и анимации", "Video editing & animation capabilities"),
      items: videoCaps,
      openDisclosures: c.openDisclosures,
    })}
  `;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    rv5FontSelectOptions,
    rv5RenderDetailedTypographyHtml,
    rv5RenderBorderPresetSectionHtml,
    rv5RenderElementsBuilderHtml,
    rv5BuildElementInspectorHtml,
    rv5RenderAgentHubTabHtml,
    rv5RenderLimitsTabHtml,
    rv5RenderKeybindingsHtml,
    rv5RenderWorkshopHtml,
    rv5RenderPcControlTabHtml,
    rv5RenderPhoneControlTabHtml,
    rv5RenderSshFleetTabHtml,
    rv5RenderCodexLinkTabHtml,
    rv5RenderVideoEditTabHtml,
    rv5RenderInputHistoryHtml,
    rv5BuildChatDockHtml,
    rv5InjectImageEditTriggers,
    rv5SyncLiveChatBubbles,
    rv5InjectNativeSettingsEntries,
  };
}
