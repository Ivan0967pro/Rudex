"use strict";

/**
 * Rudex 5.0 Screenshot Pencil Annotator (browser-safe, zero Node imports).
 * Lets the user draw freehand pencil strokes, arrows, boxes, highlights, text notes,
 * or redaction masks on a screenshot (clipboard, current Antigravity window, chat image,
 * or local file) and paste/attach/send it directly into chat.
 */

const RUDEX_ANNOTATOR_COLOR_LABELS = {
  "#ef4444": { ru: "Красный", en: "Red" },
  "#d97757": { ru: "Терракотовый", en: "Terracotta" },
  "#facc15": { ru: "Жёлтый", en: "Yellow" },
  "#22c55e": { ru: "Зелёный", en: "Green" },
  "#38bdf8": { ru: "Голубой", en: "Sky blue" },
  "#ffffff": { ru: "Белый", en: "White" },
};

const RUDEX_ANNOTATOR_COLORS = Object.keys(RUDEX_ANNOTATOR_COLOR_LABELS);

const RUDEX_ANN_ICON_PATHS = {
  pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  arrow: '<line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/>',
  rect: '<rect x="4" y="4" width="16" height="16" rx="2"/>',
  highlight: '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
  text: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
  blur: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  clipboard: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
};

function annIconSvg(name, size) {
  const s = size || 13;
  const p = RUDEX_ANN_ICON_PATHS[name] || RUDEX_ANN_ICON_PATHS.pencil;
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

const RUDEX_ANNOTATOR_TOOLS = [
  { id: "pencil", iconKey: "pencil", labelRu: "Карандаш", labelEn: "Pencil" },
  { id: "arrow", iconKey: "arrow", labelRu: "Стрелка", labelEn: "Arrow" },
  { id: "rect", iconKey: "rect", labelRu: "Рамка", labelEn: "Box" },
  { id: "highlight", iconKey: "highlight", labelRu: "Маркер", labelEn: "Highlight" },
  { id: "text", iconKey: "text", labelRu: "Текст", labelEn: "Text" },
  { id: "blur", iconKey: "blur", labelRu: "Скрыть", labelEn: "Redact" },
];

const RUDEX_ANNOTATOR_SIZES = [
  { id: "s", label: "S", width: 2.5 },
  { id: "m", label: "M", width: 4.5 },
  { id: "l", label: "L", width: 8.5 },
];

function annEscapeHtml(str) {
  if (typeof rv5EscapeHtml === "function") return rv5EscapeHtml(str);
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function annDrawStroke(ctx, item) {
  if (!ctx || !item) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const w = Number(item.width) || 4;

  if (item.tool === "pencil" || item.tool === "highlight") {
    const pts = Array.isArray(item.points) ? item.points : [];
    if (pts.length === 0) { ctx.restore(); return; }
    ctx.strokeStyle = item.color || "#ef4444";
    ctx.lineWidth = item.tool === "highlight" ? w * 3.4 : w;
    ctx.globalAlpha = item.tool === "highlight" ? 0.34 : 1;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    if (pts.length === 1) {
      ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
    } else {
      for (let i = 1; i < pts.length - 1; i += 1) {
        const mx = (pts[i].x + pts[i + 1].x) / 2;
        const my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
    }
    ctx.stroke();
  } else if (item.tool === "rect") {
    const x = Math.min(item.x1, item.x2);
    const y = Math.min(item.y1, item.y2);
    const rw = Math.abs(item.x2 - item.x1);
    const rh = Math.abs(item.y2 - item.y1);
    ctx.strokeStyle = item.color || "#ef4444";
    ctx.lineWidth = w;
    ctx.strokeRect(x, y, rw, rh);
  } else if (item.tool === "blur") {
    const x = Math.min(item.x1, item.x2);
    const y = Math.min(item.y1, item.y2);
    const rw = Math.abs(item.x2 - item.x1);
    const rh = Math.abs(item.y2 - item.y1);
    ctx.fillStyle = "#18181b";
    ctx.fillRect(x, y, rw, rh);
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, rw, rh);
  } else if (item.tool === "arrow") {
    const dx = item.x2 - item.x1;
    const dy = item.y2 - item.y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) { ctx.restore(); return; }
    const ang = Math.atan2(dy, dx);
    const headLen = Math.max(12, w * 3.8);
    const shaftPull = len > 0 ? Math.min(len, headLen * 0.65) : 0;
    const sx2 = item.x2 - shaftPull * Math.cos(ang);
    const sy2 = item.y2 - shaftPull * Math.sin(ang);
    ctx.strokeStyle = item.color || "#ef4444";
    ctx.fillStyle = item.color || "#ef4444";
    ctx.lineWidth = w;
    if (len > shaftPull) {
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(sx2, sy2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(item.x2, item.y2);
    ctx.lineTo(item.x2 - headLen * Math.cos(ang - Math.PI / 6), item.y2 - headLen * Math.sin(ang - Math.PI / 6));
    ctx.lineTo(item.x2 - headLen * Math.cos(ang + Math.PI / 6), item.y2 - headLen * Math.sin(ang + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  } else if (item.tool === "text" && item.text) {
    const fs = Math.max(14, Math.round(w * 4.2));
    ctx.font = `600 ${fs}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const padX = Math.max(6, Math.round(fs * 0.36));
    const padY = Math.max(4, Math.round(fs * 0.22));
    const asc = Math.ceil(fs * 0.96);
    const desc = Math.ceil(fs * 0.28);
    const lineH = Math.ceil(fs * 1.26);
    const canvasW = ctx.canvas && ctx.canvas.width > 0 ? ctx.canvas.width : 0;
    const canvasH = ctx.canvas && ctx.canvas.height > 0 ? ctx.canvas.height : 0;
    const maxLineW = canvasW > 0 ? Math.max(120, canvasW - padX * 2 - 8) : Infinity;
    const rawParagraphs = String(item.text).split(/\r?\n/);
    const lines = [];
    for (let pi = 0; pi < rawParagraphs.length; pi += 1) {
      const words = rawParagraphs[pi].split(/(\s+)/);
      let cur = "";
      for (let wi = 0; wi < words.length; wi += 1) {
        const part = words[wi];
        if (!part) continue;
        const next = cur ? cur + part : part.trimStart();
        if (cur && ctx.measureText(next).width > maxLineW) {
          lines.push(cur.trimEnd());
          cur = part.trimStart();
          while (cur && ctx.measureText(cur).width > maxLineW && cur.length > 1) {
            let cut = Math.max(1, Math.floor((cur.length * maxLineW) / Math.max(1, ctx.measureText(cur).width)));
            while (cut > 1 && ctx.measureText(cur.slice(0, cut)).width > maxLineW) cut -= 1;
            lines.push(cur.slice(0, cut));
            cur = cur.slice(cut);
          }
        } else {
          cur = next;
        }
      }
      if (cur || lines.length === 0) lines.push(cur.trimEnd());
    }
    let tw = 0;
    for (let li = 0; li < lines.length; li += 1) {
      tw = Math.max(tw, Math.ceil(ctx.measureText(lines[li]).width));
    }
    const boxH = asc + desc + (lines.length - 1) * lineH + padY * 2;
    const minX = padX + 2;
    const maxX = canvasW > tw + padX * 2 + 4 ? canvasW - tw - padX - 2 : minX;
    const drawX = canvasW > 0 ? Math.max(minX, Math.min(maxX, item.x)) : item.x;
    const minY = asc + padY + 2;
    const maxY = canvasH > boxH + 4 ? canvasH - (boxH - asc - padY) - 2 : Infinity;
    const drawY = Math.max(minY, Math.min(maxY, item.y));
    ctx.fillStyle = "rgba(15, 15, 18, 0.84)";
    ctx.fillRect(drawX - padX, drawY - asc - padY, tw + padX * 2, boxH);
    ctx.fillStyle = item.color || "#ef4444";
    for (let li = 0; li < lines.length; li += 1) {
      ctx.fillText(lines[li], drawX, drawY + li * lineH);
    }
  }
  ctx.restore();
}

function annDataUrlToBlob(dataUrl) {
  try {
    const parts = String(dataUrl || "").split(",");
    if (parts.length < 2) return null;
    const mimeMatch = /:([^;]+);/.exec(parts[0]);
    const mime = mimeMatch ? mimeMatch[1] : "image/png";
    const binStr = atob(parts[1]);
    const len = binStr.length;
    const u8 = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) u8[i] = binStr.charCodeAt(i);
    return new Blob([u8], { type: mime });
  } catch (_e) {
    return null;
  }
}

function createScreenshotAnnotator(options) {
  const opts = options && typeof options === "object" ? options : {};
  const mountEl = opts.mountEl || null;
  const doc = opts.doc || opts.document || (typeof document !== "undefined" ? document : null);
  const win = opts.win || opts.window || (typeof window !== "undefined" ? window : null);
  const invokeIpc = typeof opts.invokeIpc === "function" ? opts.invokeIpc : () => Promise.resolve(null);
  const getLocale = typeof opts.getLocale === "function" ? opts.getLocale : () => "ru";
  const isGenerating = typeof opts.isGenerating === "function" ? opts.isGenerating : () => false;
  const onSendLiveEdit = typeof opts.onSendLiveEdit === "function" ? opts.onSendLiveEdit : null;
  const onExportedImage = typeof opts.onExportedImage === "function" ? opts.onExportedImage : null;
  const onNotify = typeof opts.onNotify === "function" ? opts.onNotify : null;
  const onVisibilityChange = typeof opts.onVisibilityChange === "function" ? opts.onVisibilityChange : null;
  const insertAttachment = typeof opts.insertAttachment === "function" ? opts.insertAttachment : null;
  let activeInsertAttachment = insertAttachment;
  const isMac = Boolean(
    win && win.navigator && /Mac|iPhone|iPad|iPod/i.test(String(win.navigator.platform || win.navigator.userAgent || ""))
  );
  const modKey = isMac ? "⌘" : "Ctrl+";

  const st = {
    open: false,
    tool: "pencil",
    color: "#ef4444",
    sizeId: "m",
    noteText: "",
    statusMsg: "",
    baseImage: null,
    strokes: [],
    strokesRev: 0,
    undoStack: [],
    redoStack: [],
    drawing: null,
    pendingTextPos: null,
    loading: false,
    attaching: false,
    copying: false,
    captureSeq: 0,
    sourceCtx: null,
    zoom: 1,
    natW: 0,
    natH: 0,
    backingScale: 0,
  };

  let canvasEl = null;
  let stageEl = null;
  let fileInputEl = null;
  let drawRafId = 0;
  let fitRafId = 0;
  let captureTimerId = null;
  let attachTimerId = null;
  let destroyed = false;
  let spaceHeld = false;
  let panState = null;
  let panListenersAttached = false;

  function canPanStage() {
    if (!st.baseImage || !stageEl) return false;
    return Boolean(
      st.zoom > 1 ||
      (typeof stageEl.scrollWidth === "number" && typeof stageEl.clientWidth === "number" && stageEl.scrollWidth > stageEl.clientWidth) ||
      (typeof stageEl.scrollHeight === "number" && typeof stageEl.clientHeight === "number" && stageEl.scrollHeight > stageEl.clientHeight)
    );
  }

  function syncStagePanCursor() {
    if (!stageEl || !stageEl.style) return;
    if (panState) stageEl.style.cursor = "grabbing";
    else if (spaceHeld && canPanStage()) stageEl.style.cursor = "grab";
    else stageEl.style.cursor = "";
  }

  const onPanWindowKeyup = (ev) => {
    if (ev && (ev.code === "Space" || ev.key === " ")) {
      spaceHeld = false;
      syncStagePanCursor();
    }
  };

  const onPanWindowBlur = () => {
    spaceHeld = false;
    panState = null;
    syncStagePanCursor();
  };

  function attachPanWindowListeners() {
    if (panListenersAttached || !win || typeof win.addEventListener !== "function") return;
    panListenersAttached = true;
    try {
      win.addEventListener("keyup", onPanWindowKeyup, true);
      win.addEventListener("blur", onPanWindowBlur);
    } catch (_e) {}
  }

  function detachPanWindowListeners() {
    if (!panListenersAttached || !win || typeof win.removeEventListener !== "function") return;
    panListenersAttached = false;
    try {
      win.removeEventListener("keyup", onPanWindowKeyup, true);
      win.removeEventListener("blur", onPanWindowBlur);
    } catch (_e) {}
  }

  function cancelDrawRaf() {
    if (drawRafId && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(drawRafId); } catch (_e) {}
    }
    drawRafId = 0;
  }

  function cancelFitRaf() {
    if (fitRafId && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(fitRafId); } catch (_e) {}
    }
    fitRafId = 0;
  }

  function clearPendingTimers() {
    if (captureTimerId !== null && win && typeof win.clearTimeout === "function") {
      try { win.clearTimeout(captureTimerId); } catch (_e) {}
    }
    captureTimerId = null;
    if (attachTimerId !== null && win && typeof win.clearTimeout === "function") {
      try { win.clearTimeout(attachTimerId); } catch (_e) {}
    }
    attachTimerId = null;
  }

  function setHostAnnotatorOpenAttr(isOpenFlag) {
    try {
      const root = doc && doc.documentElement;
      if (!root) return;
      if (isOpenFlag && typeof root.setAttribute === "function") {
        root.setAttribute("data-rudex-annotator-open", "1");
      } else if (!isOpenFlag && typeof root.removeAttribute === "function") {
        root.removeAttribute("data-rudex-annotator-open");
        if (win && typeof win.dispatchEvent === "function") {
          const EvCtor = typeof win.Event === "function" ? win.Event : (typeof Event === "function" ? Event : null);
          if (EvCtor) win.dispatchEvent(new EvCtor("rudex:seasonal-wake"));
        }
      }
    } catch (_e) {}
  }

  function syncActionButtonsDisabled() {
    if (!mountEl || typeof mountEl.querySelector !== "function") return;
    const hasImg = Boolean(st.baseImage);
    const attachBtn = mountEl.querySelector('[data-ann-act="attach"]');
    const copyBtn = mountEl.querySelector('[data-ann-act="copy"]');
    if (attachBtn) attachBtn.disabled = !hasImg || st.attaching;
    if (copyBtn) copyBtn.disabled = !hasImg || st.copying;
  }

  function scheduleRedrawCanvas() {
    if (win && typeof win.requestAnimationFrame === "function") {
      if (drawRafId) return;
      drawRafId = win.requestAnimationFrame(() => {
        drawRafId = 0;
        redrawCanvas();
      });
    } else {
      redrawCanvas();
    }
  }

  function releaseCanvasBuffer(el) {
    if (!el) return;
    try {
      el.width = 0;
      el.height = 0;
    } catch (_e) {}
  }

  function isRu() {
    return getLocale() !== "en";
  }

  function currentStrokeWidth() {
    const found = RUDEX_ANNOTATOR_SIZES.find((s) => s.id === st.sizeId);
    const base = found ? found.width : 4.5;
    // Scale stroke thickness slightly with high-res canvas so strokes feel consistent regardless of image resolution
    const refScale = canvasEl && canvasEl.width > 0 ? Math.max(0.85, Math.min(3.6, canvasEl.width / 1200)) : 1;
    return Math.round(base * refScale * 10) / 10;
  }

  function computeBackingScale(natW, natH) {
    // Preserve native full resolution up to 3840px (4K); on HiDPI displays apply bounded <=2x backing scale for small crops
    const maxDim = 3840;
    const longest = Math.max(natW, natH);
    const rawDpr = win && typeof win.devicePixelRatio === "number" && Number.isFinite(win.devicePixelRatio)
      ? win.devicePixelRatio
      : 1;
    const hiDpr = Math.max(1, Math.min(2, rawDpr));
    return longest > maxDim
      ? (maxDim / longest)
      : (longest > 0 && longest < 1200 && hiDpr > 1 ? Math.min(hiDpr, maxDim / longest) : 1);
  }

  function fitCanvasDisplay() {
    if (!canvasEl || !st.baseImage) return;
    const longestNat = Math.max(st.natW || 0, st.natH || 0);
    const dispScale = longestNat > 3840 ? (3840 / longestNat) : 1;
    const cw = st.natW > 0 ? Math.max(1, Math.round(st.natW * dispScale)) : (canvasEl.width || 1280);
    const ch = st.natH > 0 ? Math.max(1, Math.round(st.natH * dispScale)) : (canvasEl.height || 720);
    let availW = 0;
    let availH = 0;
    if (stageEl && typeof stageEl.getBoundingClientRect === "function") {
      const sr = stageEl.getBoundingClientRect();
      if (sr && sr.width > 80 && sr.height > 80) {
        availW = sr.width - 44;
        availH = sr.height - 44;
      }
    }
    if (!availW || !availH) {
      const vw = (win && win.innerWidth) || 1280;
      const vh = (win && win.innerHeight) || 800;
      availW = Math.max(360, Math.min(1480, Math.round(vw * 0.90)) - 44);
      availH = Math.max(260, Math.min(920, Math.round(vh * 0.88)) - 148);
    }
    // Always fill the available stage generously (upscaling small previews up to 3.5x so they are crisp & easy to draw on)
    // Preserve exact aspect ratio for ultra-wide / ultra-tall captures instead of clamping W and H independently.
    const fitScale = Math.min(availW / cw, availH / ch, 3.5);
    const effScale = fitScale * st.zoom;
    const dispW = Math.max(1, Math.round(cw * effScale));
    const dispH = Math.max(1, Math.round(ch * effScale));
    if (canvasEl.style) {
      canvasEl.style.width = `${dispW}px`;
      canvasEl.style.height = `${dispH}px`;
    }
    const zLbl = mountEl ? mountEl.querySelector('[data-ann-role="zoomLabel"]') : null;
    if (zLbl) zLbl.textContent = `${Math.round(st.zoom * 100)}%`;
    const zOut = mountEl ? mountEl.querySelector('[data-ann-act="zoom-out"]') : null;
    const zIn = mountEl ? mountEl.querySelector('[data-ann-act="zoom-in"]') : null;
    if (zOut) zOut.disabled = st.zoom <= 0.5;
    if (zIn) zIn.disabled = st.zoom >= 4;
  }

  function applyZoom(nextZoom) {
    if (!st.baseImage) return;
    const clamped = Math.max(0.5, Math.min(4, Math.round(nextZoom * 100) / 100));
    if (clamped === st.zoom) return;
    let relX = 0.5;
    let relY = 0.5;
    const hasScroll = Boolean(stageEl && stageEl.scrollWidth > stageEl.clientWidth || (stageEl && stageEl.scrollHeight > stageEl.clientHeight));
    if (stageEl && hasScroll) {
      relX = (stageEl.scrollLeft + stageEl.clientWidth / 2) / Math.max(1, stageEl.scrollWidth);
      relY = (stageEl.scrollTop + stageEl.clientHeight / 2) / Math.max(1, stageEl.scrollHeight);
    }
    st.zoom = clamped;
    fitCanvasDisplay();
    if (stageEl && (stageEl.scrollWidth > stageEl.clientWidth || stageEl.scrollHeight > stageEl.clientHeight)) {
      stageEl.scrollLeft = Math.max(0, Math.round(relX * stageEl.scrollWidth - stageEl.clientWidth / 2));
      stageEl.scrollTop = Math.max(0, Math.round(relY * stageEl.scrollHeight - stageEl.clientHeight / 2));
    }
  }

  let committedLayerCanvas = null;
  let committedLayerKey = "";

  function invalidateCommittedLayer() {
    committedLayerKey = "";
  }

  function releaseCommittedLayer() {
    committedLayerKey = "";
    releaseCanvasBuffer(committedLayerCanvas);
    committedLayerCanvas = null;
  }

  function redrawCanvas() {
    if (!canvasEl || !st.baseImage) return;
    const img = st.baseImage;
    const natW = img.naturalWidth || img.width || 960;
    const natH = img.naturalHeight || img.height || 540;
    st.natW = natW;
    st.natH = natH;
    // Lock backing-canvas scale per loaded image so mid-edit DPR changes never shrink strokes or blur redaction masks
    if (!(st.backingScale > 0)) {
      st.backingScale = computeBackingScale(natW, natH);
    }
    const scale = st.backingScale;
    const cw = Math.max(1, Math.round(natW * scale));
    const ch = Math.max(1, Math.round(natH * scale));
    if (canvasEl.width !== cw || canvasEl.height !== ch) {
      canvasEl.width = cw;
      canvasEl.height = ch;
      invalidateCommittedLayer();
    }
    const ctx = canvasEl.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = "high"; } catch (_e) {}
    // Offscreen committed-stroke layer cache: while live-dragging a stroke, blit committed base+strokes in 1 drawImage
    const layerKey = `${st.captureSeq}:${cw}x${ch}:${st.strokesRev}:${st.strokes.length}`;
    const canOffscreen = Boolean(doc && typeof doc.createElement === "function" && typeof ctx.drawImage === "function");
    if (canOffscreen) {
      if (!committedLayerCanvas) {
        committedLayerCanvas = doc.createElement("canvas");
      }
      if (committedLayerCanvas && (committedLayerCanvas.width !== cw || committedLayerCanvas.height !== ch)) {
        committedLayerCanvas.width = cw;
        committedLayerCanvas.height = ch;
        committedLayerKey = "";
      }
      const cctx = committedLayerCanvas && typeof committedLayerCanvas.getContext === "function"
        ? committedLayerCanvas.getContext("2d")
        : null;
      if (cctx) {
        if (committedLayerKey !== layerKey) {
          cctx.imageSmoothingEnabled = true;
          try { cctx.imageSmoothingQuality = "high"; } catch (_e) {}
          cctx.clearRect(0, 0, cw, ch);
          cctx.drawImage(img, 0, 0, cw, ch);
          for (let i = 0; i < st.strokes.length; i += 1) {
            annDrawStroke(cctx, st.strokes[i]);
          }
          committedLayerKey = layerKey;
        }
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(committedLayerCanvas, 0, 0, cw, ch);
      } else {
        ctx.clearRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        for (let i = 0; i < st.strokes.length; i += 1) {
          annDrawStroke(ctx, st.strokes[i]);
        }
      }
    } else {
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      for (let i = 0; i < st.strokes.length; i += 1) {
        annDrawStroke(ctx, st.strokes[i]);
      }
    }
    if (st.drawing) {
      annDrawStroke(ctx, st.drawing);
    }
    if (st.pendingTextPos && !st._exporting && typeof ctx.arc === "function") {
      const mR = Math.max(5, Math.round(currentStrokeWidth() * 1.6));
      ctx.save();
      ctx.strokeStyle = st.color || "#ef4444";
      ctx.lineWidth = Math.max(2, Math.round(mR * 0.35));
      ctx.beginPath();
      ctx.arc(st.pendingTextPos.x, st.pendingTextPos.y, mR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function exportPngDataUrl() {
    if (!canvasEl || !st.baseImage) return "";
    cancelDrawRaf();
    st._exporting = true;
    try {
      redrawCanvas();
    } finally {
      st._exporting = false;
    }
    try {
      const png = canvasEl.toDataURL("image/png");
      if (typeof png === "string" && png.startsWith("data:image/")) return png;
    } catch (_e) {}
    // Security: NEVER fall back to unredacted st.baseDataUrl because blur/redaction masks would be stripped!
    return "";
  }

  function loadImageDataUrl(dataUrl) {
    if (!dataUrl || typeof dataUrl !== "string") return;
    const seq = ++st.captureSeq;
    st.loading = true;
    st.statusMsg = "";
    render();
    const ImgCtor = (win && win.Image) || (typeof Image !== "undefined" ? Image : null);
    if (!ImgCtor) {
      st.loading = false;
      render();
      return;
    }
    const img = new ImgCtor();
    img.onload = () => {
      if (!st.open || seq !== st.captureSeq) return;
      st.loading = false;
      st.baseImage = img;
      st.natW = img.naturalWidth || img.width || 0;
      st.natH = img.naturalHeight || img.height || 0;
      st.backingScale = computeBackingScale(st.natW || 960, st.natH || 540);
      st.zoom = 1;
      st.strokes = [];
      st.strokesRev += 1;
      st.undoStack = [];
      st.redoStack = [];
      st.drawing = null;
      st.pendingTextPos = null;
      render();
    };
    img.onerror = () => {
      if (!st.open || seq !== st.captureSeq) return;
      st.loading = false;
      st.statusMsg = isRu() ? "Не удалось загрузить изображение" : "Failed to load image";
      render();
    };
    img.src = dataUrl;
  }

  function captureCleanWindow() {
    const seq = ++st.captureSeq;
    st.loading = true;
    // Temporarily hide annotator backdrop so we capture Antigravity cleanly beneath it
    if (mountEl) mountEl.style.visibility = "hidden";
    const runCap = () => {
      if (!st.open || seq !== st.captureSeq) {
        if (mountEl) mountEl.style.visibility = "";
        return;
      }
      Promise.resolve(invokeIpc("agy-studio:capture-window-screenshot"))
        .catch(() => null)
        .then((res) => {
          if (mountEl) mountEl.style.visibility = "";
          if (!st.open || seq !== st.captureSeq) return;
          st.loading = false;
          if (res && res.ok && res.dataUrl) {
            loadImageDataUrl(res.dataUrl);
          } else {
            st.statusMsg = isRu() ? `Снимок окна недоступен — вставьте ${modKey}V или выберите файл` : `Window capture unavailable — paste ${modKey}V or choose a file`;
            render();
          }
        });
    };
    clearPendingTimers();
    if (win && typeof win.setTimeout === "function") {
      captureTimerId = win.setTimeout(() => {
        captureTimerId = null;
        runCap();
      }, 65);
    } else {
      runCap();
    }
  }

  function loadFromClipboard() {
    const seq = ++st.captureSeq;
    st.loading = true;
    render();
    return Promise.resolve(invokeIpc("agy-studio:read-clipboard-image"))
      .catch(() => null)
      .then((res) => {
        if (!st.open || seq !== st.captureSeq) return false;
        st.loading = false;
        if (res && res.ok && res.dataUrl) {
          loadImageDataUrl(res.dataUrl);
          return true;
        }
        st.statusMsg = isRu() ? "В буфере обмена нет картинки" : "No image in clipboard";
        render();
        return false;
      });
  }

  function findComposerAttachmentDataUrl() {
    if (!doc || typeof rv5FindNativeComposer !== "function") return "";
    const { container } = rv5FindNativeComposer(doc);
    if (!container || typeof container.querySelectorAll !== "function") return "";
    const imgs = container.querySelectorAll("img");
    for (let i = imgs.length - 1; i >= 0; i -= 1) {
      const src = imgs[i] && imgs[i].src ? String(imgs[i].src) : "";
      if (src.startsWith("data:image/") || src.startsWith("blob:")) return src;
    }
    return "";
  }

  function open(openOpts) {
    if (destroyed) return;
    const o = openOpts && typeof openOpts === "object" ? openOpts : {};
    clearPendingTimers();
    activeInsertAttachment = typeof o.insertAttachment === "function" ? o.insertAttachment : insertAttachment;
    spaceHeld = false;
    panState = null;
    st.open = true;
    attachPanWindowListeners();
    setHostAnnotatorOpenAttr(true);
    try { if (onVisibilityChange) onVisibilityChange(true); } catch (_e) {}
    st.noteText = String(o.noteText || "");
    st.statusMsg = "";
    st.pendingTextPos = null;
    st.zoom = 1;
    st.sourceCtx = o.sourceImgEl
      ? {
          sourceImgEl: o.sourceImgEl,
          thumbWrapper: o.thumbWrapper || null,
          dialogEl: o.dialogEl || null,
          fromLightbox: Boolean(o.fromLightbox),
        }
      : null;
    render();

    if (o.dataUrl) {
      loadImageDataUrl(o.dataUrl);
      return;
    }
    // Auto-source priority: 1) Clipboard image -> 2) Composer attached image -> 3) Live Antigravity window capture
    const openSeq = ++st.captureSeq;
    Promise.resolve(invokeIpc("agy-studio:read-clipboard-image"))
      .catch(() => null)
      .then((res) => {
        if (!st.open || openSeq !== st.captureSeq) return;
        if (res && res.ok && res.dataUrl) {
          loadImageDataUrl(res.dataUrl);
          return;
        }
        const compImg = findComposerAttachmentDataUrl();
        if (compImg) {
          loadImageDataUrl(compImg);
          return;
        }
        captureCleanWindow();
      });
  }

  function close() {
    cancelDrawRaf();
    cancelFitRaf();
    clearPendingTimers();
    detachPanWindowListeners();
    spaceHeld = false;
    panState = null;
    activeInsertAttachment = insertAttachment;
    st.captureSeq += 1;
    const wasOpen = st.open;
    st.open = false;
    if (wasOpen) setHostAnnotatorOpenAttr(false);
    try { if (onVisibilityChange) onVisibilityChange(false); } catch (_e) {}
    st.loading = false;
    st.attaching = false;
    st.copying = false;
    if (mountEl) mountEl.style.visibility = "";
    st.drawing = null;
    st.pendingTextPos = null;
    st.sourceCtx = null;
    st.baseImage = null;
    st.natW = 0;
    st.natH = 0;
    st.backingScale = 0;
    st.strokes = [];
    st.strokesRev += 1;
    st.undoStack = [];
    st.redoStack = [];
    st.zoom = 1;
    releaseCommittedLayer();
    releaseCanvasBuffer(canvasEl);
    canvasEl = null;
    stageEl = null;
    fileInputEl = null;
    if (mountEl) mountEl.innerHTML = "";
  }

  function isOpen() {
    return st.open;
  }

  function canvasCoordsFromEvent(e) {
    if (!canvasEl || typeof canvasEl.getBoundingClientRect !== "function") return { x: 0, y: 0 };
    const r = canvasEl.getBoundingClientRect();
    if (!r.width || !r.height) return { x: 0, y: 0 };
    const rawX = ((e.clientX - r.left) / r.width) * canvasEl.width;
    const rawY = ((e.clientY - r.top) / r.height) * canvasEl.height;
    return {
      x: Math.max(0, Math.min(canvasEl.width, rawX)),
      y: Math.max(0, Math.min(canvasEl.height, rawY)),
    };
  }

  function countComposerAttachments(scopeEl) {
    if (!scopeEl || typeof scopeEl.querySelectorAll !== "function") return { imgs: 0, chips: 0 };
    try {
      const imgs = scopeEl.querySelectorAll("img").length;
      const chips = scopeEl.querySelectorAll('[data-testid="input-attachment-remove"], [data-testid="input-attachment-open"]').length;
      return { imgs, chips };
    } catch (_e) {
      return { imgs: 0, chips: 0 };
    }
  }

  function waitBriefMs(ms) {
    if (!win || typeof win.setTimeout !== "function") return Promise.resolve();
    return new Promise((resolve) => {
      win.setTimeout(resolve, ms);
    });
  }

  async function pasteImageIntoNativeComposer(dataUrl, noteText) {
    const fileName = `rudex-edit-${Date.now()}.png`;
    const cleanNote = typeof noteText === "string" ? noteText.trim() : "";
    if (typeof activeInsertAttachment === "function") {
      try {
        const insRes = await activeInsertAttachment({
          name: fileName,
          type: "image/png",
          dataUrl,
          noteText: cleanNote,
          mode: "append",
        });
        const inserted = insRes === true || (
          Boolean(insRes) &&
          typeof insRes === "object" &&
          insRes.alreadyPresent !== true &&
          (typeof insRes.inserted === "number" ? insRes.inserted > 0 : insRes.ok === true)
        );
        if (inserted === true) {
          return true;
        }
      } catch (_ie) {}
    }
    let pasted = false;
    if (doc && typeof rv5FindNativeComposer === "function") {
      const { container, editable } = rv5FindNativeComposer(doc);
      if (editable) {
        try {
          if (typeof editable.focus === "function") editable.focus();
          const scopeEl = container || editable.parentElement || editable;
          const prevCounts = countComposerAttachments(scopeEl);
          const didGrow = () => {
            const nextCounts = countComposerAttachments(scopeEl);
            return nextCounts.imgs > prevCounts.imgs || nextCounts.chips > prevCounts.chips;
          };
          const blob = annDataUrlToBlob(dataUrl);
          if (blob && typeof DataTransfer !== "undefined" && typeof File !== "undefined") {
            const dt = new DataTransfer();
            dt.items.add(new File([blob], fileName, { type: "image/png" }));
            const PasteEvt = (win && win.ClipboardEvent) || (typeof ClipboardEvent !== "undefined" ? ClipboardEvent : null);
            if (PasteEvt) {
              const evt = new PasteEvt("paste", { bubbles: true, cancelable: true, clipboardData: dt });
              editable.dispatchEvent(evt);
              // Require actual DOM attachment/image count growth — never trust cross-world evt.defaultPrevented alone!
              pasted = didGrow();
              if (!pasted && win && typeof win.setTimeout === "function") {
                await waitBriefMs(60);
                pasted = didGrow();
              }
              if (!pasted && win && typeof win.setTimeout === "function") {
                await waitBriefMs(120);
                pasted = didGrow();
              }
            }
          }
          const isLexical = Boolean(editable.getAttribute && editable.getAttribute("data-lexical-editor") === "true");
          if (pasted && cleanNote && typeof rv5ReadEditableText === "function" && !rv5ReadEditableText(editable) && !isLexical) {
            if (editable.tagName === "TEXTAREA") {
              const proto = win && win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : null;
              const desc = proto ? Object.getOwnPropertyDescriptor(proto, "value") : null;
              if (desc && typeof desc.set === "function") desc.set.call(editable, cleanNote);
              else editable.value = cleanNote;
            } else {
              editable.textContent = cleanNote;
            }
            editable.dispatchEvent(new ((win && win.Event) || Event)("input", { bubbles: true }));
          }
        } catch (_e) {}
      }
    }
    return pasted;
  }

  function closeNativeLightboxIfAny(srcCtx) {
    if (!srcCtx || !srcCtx.fromLightbox || !srcCtx.dialogEl) return;
    try {
      const dlg = srcCtx.dialogEl;
      if (typeof dlg.querySelector === "function") {
        const closeBtn = dlg.querySelector('button[aria-label*="Close"], button[aria-label*="close"], button[aria-label*="Закрыть"], button[data-slot="dialog-close"]');
        if (closeBtn && !closeBtn.hasAttribute("data-rudex-img-edit-btn") && typeof closeBtn.click === "function") {
          closeBtn.click();
          return;
        }
      }
      if (doc && typeof doc.dispatchEvent === "function") {
        const KeyEvt = (win && win.KeyboardEvent) || (typeof KeyboardEvent !== "undefined" ? KeyboardEvent : null);
        if (KeyEvt) dlg.dispatchEvent(new KeyEvt("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      }
    } catch (_e) {}
  }

  function removeOriginalThumbIfAny(srcCtx) {
    if (!srcCtx || !srcCtx.thumbWrapper) return;
    try {
      const scopes = [srcCtx.thumbWrapper, srcCtx.thumbWrapper.parentElement];
      for (let s = 0; s < scopes.length; s += 1) {
        const box = scopes[s];
        if (!box || typeof box.querySelectorAll !== "function") continue;
        // Never step up to a shared gallery row containing multiple <img> thumbnails — otherwise we could delete the wrong screenshot!
        if (s > 0 && box.querySelectorAll("img").length > 1) continue;
        // Prefer Antigravity's explicit remove button testid so we NEVER click input-attachment-open!
        const explicitRemove = typeof box.querySelector === "function"
          ? box.querySelector('[data-testid="input-attachment-remove"]')
          : null;
        if (explicitRemove && !explicitRemove.hasAttribute("data-rudex-img-edit-btn") && typeof explicitRemove.click === "function") {
          explicitRemove.click();
          return;
        }
        const btns = box.querySelectorAll("button");
        for (let i = 0; i < btns.length; i += 1) {
          const b = btns[i];
          if (!b || b.hasAttribute("data-rudex-img-edit-btn")) continue;
          const tid = String((b.getAttribute && b.getAttribute("data-testid")) || "").toLowerCase();
          if (tid === "input-attachment-open") continue;
          // Never click a preview/lightbox trigger button that wraps the <img> itself
          if (srcCtx.sourceImgEl && typeof b.contains === "function" && b.contains(srcCtx.sourceImgEl)) continue;
          if (typeof b.querySelector === "function" && b.querySelector("img")) continue;
          const lbl = String((b.getAttribute && (b.getAttribute("aria-label") || b.getAttribute("title"))) || b.textContent || "").toLowerCase();
          if (tid === "input-attachment-remove" || /remove|delete|close|удал|убра|закры|×|✕/.test(lbl) || (btns.length === 1 && !/^open\b|^откры/i.test(lbl))) {
            if (typeof b.click === "function") b.click();
            return;
          }
        }
      }
    } catch (_e) {}
  }

  function flushOpenPendingTextSilent() {
    if (!st.pendingTextPos || !mountEl || typeof mountEl.querySelector !== "function") return;
    const inp = mountEl.querySelector('[data-ann-role="textOverlayInput"]');
    const txt = inp ? String(inp.value || "").trim() : "";
    if (txt) {
      pushStrokeSnapshot();
      st.strokes.push({
        tool: "text",
        color: st.color,
        width: currentStrokeWidth(),
        x: st.pendingTextPos.x,
        y: st.pendingTextPos.y,
        text: txt,
      });
    }
    st.pendingTextPos = null;
  }

  function handleAttachToChat() {
    if (st.attaching) return;
    flushOpenPendingTextSilent();
    const dataUrl = exportPngDataUrl();
    if (!dataUrl) {
      const errMsg = isRu()
        ? "Не удалось экспортировать изображение с правками (оригинал не отправлен ради безопасности)"
        : "Failed to export annotated image (original withheld to protect redactions)";
      st.statusMsg = errMsg;
      if (onNotify) onNotify(errMsg);
      render();
      return;
    }
    if (onExportedImage) {
      try { onExportedImage(dataUrl); } catch (_e) {}
    }
    st.attaching = true;
    syncActionButtonsDisabled();
    const seq = st.captureSeq;
    const note = st.noteText.trim();
    const srcCtx = st.sourceCtx;
    const finishAttach = async () => {
      if (!st.open || seq !== st.captureSeq) {
        st.attaching = false;
        return;
      }
      const failMsg = isRu() ? "Не удалось вставить или скопировать скрин" : "Failed to attach or copy image";
      const inserted = (await pasteImageIntoNativeComposer(dataUrl, note)) === true;
      if (!st.open || seq !== st.captureSeq) {
        st.attaching = false;
        return;
      }
      let clipOk = false;
      if (inserted !== true) {
        const res = await Promise.resolve(invokeIpc("agy-studio:write-clipboard-image", { dataUrl }))
          .catch(() => ({ ok: false }));
        if (!st.open || seq !== st.captureSeq) {
          st.attaching = false;
          return;
        }
        clipOk = Boolean(res && res.ok);
      }
      if (inserted !== true && !clipOk) {
        st.attaching = false;
        st.statusMsg = failMsg;
        if (onNotify) onNotify(failMsg);
        render();
        return;
      }
      // Only delete the original screenshot thumbnail when paste/insert ACTUALLY succeeded!
      if (inserted === true) {
        removeOriginalThumbIfAny(srcCtx);
      }
      if (onNotify) {
        onNotify(
          inserted === true
            ? (isRu() ? "Скрин с правками вставлен в чат" : "Annotated image attached to chat")
            : (isRu() ? `Скопировано в буфер обмена — нажмите ${modKey}V` : `Copied to clipboard — press ${modKey}V`)
        );
      }
      st.attaching = false;
      close();
    };
    closeNativeLightboxIfAny(srcCtx);
    if (srcCtx && srcCtx.fromLightbox && win && typeof win.setTimeout === "function") {
      attachTimerId = win.setTimeout(() => {
        attachTimerId = null;
        finishAttach();
      }, 45);
    } else {
      finishAttach();
    }
  }

  function updateStatusMsgInPlace(msg) {
    st.statusMsg = msg ? String(msg) : "";
    if (!mountEl || typeof mountEl.querySelector !== "function") return;
    const el = mountEl.querySelector('[data-ann-role="statusMsg"]');
    if (!el) return;
    el.textContent = st.statusMsg;
    if (typeof el.setAttribute === "function") el.setAttribute("title", st.statusMsg);
    if (el.style) el.style.display = st.statusMsg ? "" : "none";
  }

  function handleCopyOnly() {
    if (st.copying) return;
    flushOpenPendingTextSilent();
    const dataUrl = exportPngDataUrl();
    if (!dataUrl) {
      const errMsg = isRu()
        ? "Не удалось экспортировать изображение с правками"
        : "Failed to export annotated image";
      updateStatusMsgInPlace(errMsg);
      if (onNotify) onNotify(errMsg);
      return;
    }
    st.copying = true;
    syncActionButtonsDisabled();
    const seq = st.captureSeq;
    Promise.resolve(invokeIpc("agy-studio:write-clipboard-image", { dataUrl }))
      .catch(() => ({ ok: false }))
      .then((res) => {
        st.copying = false;
        if (!st.open || seq !== st.captureSeq) return;
        syncActionButtonsDisabled();
        const msg = res && res.ok
          ? (isRu() ? `Скопировано в буфер обмена — нажмите ${modKey}V` : `Copied to clipboard — press ${modKey}V`)
          : (isRu() ? "Ошибка копирования" : "Copy failed");
        updateStatusMsgInPlace(msg);
      });
  }

  function handleSendLive() {
    flushOpenPendingTextSilent();
    const dataUrl = exportPngDataUrl();
    if (!dataUrl) {
      const errMsg = isRu()
        ? "Не удалось экспортировать изображение с правками (оригинал не отправлен)"
        : "Failed to export annotated image (original withheld)";
      st.statusMsg = errMsg;
      if (onNotify) onNotify(errMsg);
      render();
      return;
    }
    if (!onSendLiveEdit) return;
    if (onExportedImage) {
      try { onExportedImage(dataUrl); } catch (_e) {}
    }
    onSendLiveEdit({ dataUrl, text: st.noteText.trim() });
    close();
  }

  function pushStrokeSnapshot() {
    st.undoStack.push(st.strokes.slice());
    if (st.undoStack.length > 60) st.undoStack.shift();
    st.redoStack = [];
    st.strokesRev += 1;
  }

  function canUndo() {
    return st.undoStack.length > 0 || st.strokes.length > 0;
  }

  function undo() {
    if (!canUndo()) return;
    cancelDrawRaf();
    st.redoStack.push(st.strokes.slice());
    if (st.redoStack.length > 60) st.redoStack.shift();
    if (st.undoStack.length > 0) {
      st.strokes = st.undoStack.pop();
    } else {
      st.strokes.pop();
    }
    st.strokesRev += 1;
    invalidateCommittedLayer();
    redrawCanvas();
    updateUndoRedoButtons();
  }

  function redo() {
    if (st.redoStack.length === 0) return;
    cancelDrawRaf();
    st.undoStack.push(st.strokes.slice());
    if (st.undoStack.length > 60) st.undoStack.shift();
    const next = st.redoStack.pop();
    st.strokes = Array.isArray(next) ? next : st.strokes.concat([next]);
    st.strokesRev += 1;
    invalidateCommittedLayer();
    redrawCanvas();
    updateUndoRedoButtons();
  }

  function clearStrokes() {
    if (st.strokes.length === 0) return;
    cancelDrawRaf();
    pushStrokeSnapshot();
    st.strokes = [];
    invalidateCommittedLayer();
    redrawCanvas();
    updateUndoRedoButtons();
  }

  function updateUndoRedoButtons() {
    if (!mountEl) return;
    const u = mountEl.querySelector('[data-ann-act="undo"]');
    const r = mountEl.querySelector('[data-ann-act="redo"]');
    const c = mountEl.querySelector('[data-ann-act="clear"]');
    if (u) u.disabled = !canUndo();
    if (r) r.disabled = st.redoStack.length === 0;
    if (c) c.disabled = st.strokes.length === 0;
  }

  const MAX_IMAGE_FILE_BYTES = 25 * 1024 * 1024;
  function readImageBlobSafely(blob) {
    if (!st.open || !blob || typeof FileReader === "undefined") return false;
    const size = Number(blob.size) || 0;
    if (size > MAX_IMAGE_FILE_BYTES) {
      const msg = isRu() ? "Файл слишком большой (макс. 25 МБ)" : "Image file is too large (max 25 MB)";
      updateStatusMsgInPlace(msg);
      if (onNotify) onNotify(msg);
      return true;
    }
    const seq = ++st.captureSeq;
    const reader = new FileReader();
    reader.onload = () => {
      if (!st.open || seq !== st.captureSeq) return;
      if (typeof reader.result === "string") loadImageDataUrl(reader.result);
    };
    reader.onerror = () => {
      if (!st.open || seq !== st.captureSeq) return;
      const msg = isRu() ? "Не удалось прочитать файл" : "Failed to read file";
      updateStatusMsgInPlace(msg);
      if (!mountEl || !mountEl.querySelector('[data-ann-role="statusMsg"]')) render();
    };
    reader.readAsDataURL(blob);
    return true;
  }

  function syncTextOverlayBarInPlace(shouldFocus) {
    if (!mountEl || typeof mountEl.querySelector !== "function") return false;
    const bar = mountEl.querySelector('[data-ann-role="textOverlayBar"]');
    if (!bar) return false;
    const open = Boolean(st.pendingTextPos);
    if (bar.style) bar.style.display = open ? "flex" : "none";
    const inp = mountEl.querySelector('[data-ann-role="textOverlayInput"]');
    if (inp) {
      inp.value = "";
      if (open && shouldFocus && typeof inp.focus === "function") inp.focus();
    }
    redrawCanvas();
    updateUndoRedoButtons();
    return true;
  }

  function commitPendingText(val) {
    const txt = String(val || "").trim();
    if (txt && st.pendingTextPos) {
      pushStrokeSnapshot();
      st.strokes.push({
        tool: "text",
        color: st.color,
        width: currentStrokeWidth(),
        x: st.pendingTextPos.x,
        y: st.pendingTextPos.y,
        text: txt,
      });
    }
    st.pendingTextPos = null;
    if (!syncTextOverlayBarInPlace(false)) render();
  }

  function attachCanvasEvents() {
    if (!canvasEl) return;
    canvasEl.addEventListener("pointerdown", (e) => {
      if (spaceHeld || panState) return;
      if (typeof e.button === "number" && e.button !== 0) return;
      if (!st.baseImage) return;
      const pt = canvasCoordsFromEvent(e);
      if (st.tool === "text") {
        flushOpenPendingTextSilent();
        st.pendingTextPos = pt;
        if (!syncTextOverlayBarInPlace(true)) {
          render();
          const inp = mountEl && mountEl.querySelector('[data-ann-role="textOverlayInput"]');
          if (inp && typeof inp.focus === "function") inp.focus();
        }
        return;
      }
      if (typeof canvasEl.setPointerCapture === "function" && e.pointerId !== undefined) {
        try { canvasEl.setPointerCapture(e.pointerId); } catch (_err) {}
      }
      if (st.tool === "pencil" || st.tool === "highlight") {
        st.drawing = { tool: st.tool, color: st.color, width: currentStrokeWidth(), points: [pt] };
      } else {
        st.drawing = { tool: st.tool, color: st.color, width: currentStrokeWidth(), x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      }
      redrawCanvas();
    });

    canvasEl.addEventListener("pointermove", (e) => {
      if (!st.drawing) return;
      const pt = canvasCoordsFromEvent(e);
      if (st.drawing.points) {
        const prev = st.drawing.points[st.drawing.points.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.5) {
          st.drawing.points.push(pt);
        }
      } else {
        st.drawing.x2 = pt.x;
        st.drawing.y2 = pt.y;
      }
      scheduleRedrawCanvas();
    });

    const finishStroke = (e) => {
      if (canvasEl && e && e.pointerId !== undefined && typeof canvasEl.releasePointerCapture === "function") {
        try {
          if (typeof canvasEl.hasPointerCapture !== "function" || canvasEl.hasPointerCapture(e.pointerId)) {
            canvasEl.releasePointerCapture(e.pointerId);
          }
        } catch (_err) {}
      }
      if (!st.drawing) return;
      cancelDrawRaf();
      const d = st.drawing;
      st.drawing = null;
      const isZeroShape = !d.points && Math.hypot((d.x2 || 0) - (d.x1 || 0), (d.y2 || 0) - (d.y1 || 0)) < 3;
      if (!isZeroShape) {
        pushStrokeSnapshot();
        st.strokes.push(d);
      }
      redrawCanvas();
      updateUndoRedoButtons();
    };
    canvasEl.addEventListener("pointerup", finishStroke);
    canvasEl.addEventListener("pointercancel", finishStroke);
  }

  function render() {
    if (!mountEl) return;
    cancelDrawRaf();
    cancelFitRaf();
    panState = null;
    if (st.drawing) {
      const pendingStroke = st.drawing;
      st.drawing = null;
      if (st.open) {
        const isZeroShape = !pendingStroke.points && Math.hypot((pendingStroke.x2 || 0) - (pendingStroke.x1 || 0), (pendingStroke.y2 || 0) - (pendingStroke.y1 || 0)) < 3;
        const isTinyFreehand = Array.isArray(pendingStroke.points) && pendingStroke.points.length < 2;
        if (!isZeroShape && !isTinyFreehand) {
          pushStrokeSnapshot();
          st.strokes.push(pendingStroke);
        }
      }
    }
    if (canvasEl) releaseCanvasBuffer(canvasEl);
    if (!st.open) {
      canvasEl = null;
      mountEl.innerHTML = "";
      return;
    }
    const ru = isRu();
    const dimText = st.natW > 0 && st.natH > 0 ? `${st.natW}×${st.natH}` : "";
    mountEl.innerHTML = `
      <div class="rx-annotator-backdrop" data-ann-act="backdrop">
        <div class="rx-annotator-shell" role="dialog" aria-modal="true" aria-label="${ru ? "Правки на скриншоте" : "Screenshot Annotator"}">
          <div class="rx-ann-toolbar">
            <div class="rx-ann-seg" style="flex-wrap:wrap;max-width:100%">
              ${RUDEX_ANNOTATOR_TOOLS.map((tl, idx) => {
                const lbl = ru ? tl.labelRu : tl.labelEn;
                const active = st.tool === tl.id;
                return `
                <button type="button" class="rx-ann-tool-btn${active ? " is-active" : ""}" data-ann-tool="${tl.id}" aria-pressed="${active ? "true" : "false"}" style="white-space:nowrap;flex-shrink:0" title="${annEscapeHtml(`${lbl} (${idx + 1})`)}">
                  ${annIconSvg(tl.iconKey, 13)}
                  <span>${annEscapeHtml(lbl)}</span>
                </button>
              `;
              }).join("")}
            </div>

            <div class="rx-ann-group" style="flex-wrap:wrap;min-width:0;max-width:100%">
              ${RUDEX_ANNOTATOR_COLORS.map((col) => {
                const cMeta = RUDEX_ANNOTATOR_COLOR_LABELS[col];
                const cLabel = cMeta ? (ru ? cMeta.ru : cMeta.en) : col;
                const active = st.color === col;
                return `
                <button type="button" class="rx-ann-color${active ? " is-active" : ""}" data-ann-color="${col}" style="background:${col};flex-shrink:0" aria-label="${annEscapeHtml(cLabel)}" aria-pressed="${active ? "true" : "false"}" title="${annEscapeHtml(cLabel)}"></button>
              `;
              }).join("")}
              <span class="rx-ann-sep" aria-hidden="true"></span>
              <div class="rx-ann-seg">
                ${RUDEX_ANNOTATOR_SIZES.map((sz) => {
                  const px = sz.id === "s" ? 5 : (sz.id === "l" ? 11 : 8);
                  const active = st.sizeId === sz.id;
                  const sTitle = ru ? `Толщина ${sz.label}` : `Stroke ${sz.label}`;
                  return `<button type="button" class="rx-ann-tool-btn${active ? " is-active" : ""}" data-ann-size="${sz.id}" aria-label="${sTitle}" aria-pressed="${active ? "true" : "false"}" title="${sTitle}" style="width:28px;padding:0;flex-shrink:0"><span class="rx-ann-dot-sz" style="width:${px}px;height:${px}px"></span></button>`;
                }).join("")}
              </div>
              <span class="rx-ann-sep" aria-hidden="true"></span>
              <div class="rx-ann-seg">
                <button type="button" class="rx-ann-tool-btn" data-ann-act="undo" ${!canUndo() ? "disabled" : ""} style="width:28px;padding:0;flex-shrink:0" aria-label="${ru ? "Отменить" : "Undo"}" title="${ru ? "Отменить" : "Undo"} (${modKey}Z)">${annIconSvg("undo", 13)}</button>
                <button type="button" class="rx-ann-tool-btn" data-ann-act="redo" ${st.redoStack.length === 0 ? "disabled" : ""} style="width:28px;padding:0;flex-shrink:0" aria-label="${ru ? "Повторить" : "Redo"}" title="${ru ? "Повторить" : "Redo"} (${isMac ? "⇧⌘Z" : "Ctrl+Y"})">${annIconSvg("redo", 13)}</button>
                <button type="button" class="rx-ann-tool-btn" data-ann-act="clear" ${st.strokes.length === 0 ? "disabled" : ""} style="width:28px;padding:0;flex-shrink:0" aria-label="${ru ? "Очистить штрихи" : "Clear drawing"}" title="${ru ? "Очистить штрихи" : "Clear drawing"}">${annIconSvg("trash", 13)}</button>
              </div>
            </div>

            <div class="rx-ann-group" style="flex-wrap:wrap;min-width:0;max-width:100%;margin-left:auto">
              ${!(st.sourceCtx && st.sourceCtx.sourceImgEl && st.baseImage) ? `
                <button type="button" class="btn btn-sm" style="white-space:nowrap;flex-shrink:0" data-ann-act="capture" title="${ru ? "Снять текущее окно Antigravity" : "Capture window"}">${annIconSvg("camera", 13)}<span>${ru ? "Снимок" : "Capture"}</span></button>
                <button type="button" class="btn btn-sm" style="white-space:nowrap;flex-shrink:0" data-ann-act="clipboard" title="${ru ? `Вставить картинку из буфера обмена (${modKey}V)` : `From clipboard (${modKey}V)`}">${annIconSvg("clipboard", 13)}<span>${ru ? "Буфер" : "Paste"}</span></button>
                <button type="button" class="btn btn-sm" style="white-space:nowrap;flex-shrink:0" data-ann-act="pick-file" title="${ru ? "Открыть изображение с диска" : "Open image file"}">${annIconSvg("folder", 13)}<span>${ru ? "Файл" : "File"}</span></button>
              ` : ""}
              <button type="button" class="icon-btn" style="flex-shrink:0" data-ann-act="close" aria-label="${ru ? "Закрыть" : "Close"}" title="${ru ? "Закрыть (Esc)" : "Close (Esc)"}">${annIconSvg("close", 13)}</button>
              <input type="file" accept="image/*" style="display:none" data-ann-role="fileInput"/>
            </div>
          </div>

          <div class="rx-ann-stage" data-ann-role="stage">
            ${st.baseImage ? `
              <div class="rx-ann-canvas-wrap">
                <canvas class="rx-ann-canvas" data-ann-role="canvas"></canvas>
              </div>
            ` : `
              <div class="rx-ann-empty" style="margin:auto">
                <div>${st.loading ? (ru ? "Загружаю скриншот…" : "Loading screenshot…") : (ru ? `Нажмите ${modKey}V, «Снимок» или выберите файл, чтобы рисовать правки карандашом.` : `Press ${modKey}V, click Capture, or pick a file to start drawing.`)}</div>
              </div>
            `}
          </div>

          <div data-ann-role="textOverlayBar" style="display:${st.pendingTextPos ? "flex" : "none"};align-items:center;gap:8px;padding:9px 16px;border-top:1px solid var(--rx-border);background:color-mix(in srgb, var(--rx-surface) 96%, transparent)">
            <span style="font-size:11.5px;font-weight:550;color:var(--rx-muted);flex-shrink:0;white-space:nowrap">${ru ? "Подпись на скрин:" : "Text label:"}</span>
            <input type="text" maxlength="300" class="text-input" style="flex:1;min-width:0;border-radius:999px;padding:6px 13px" data-ann-role="textOverlayInput" placeholder="${ru ? "Введите текст и нажмите Enter…" : "Type text and press Enter…"}"/>
            <button type="button" class="btn btn-sm btn-primary" style="flex-shrink:0" data-ann-act="commit-text">${ru ? "Добавить" : "Add"}</button>
            <button type="button" class="btn btn-sm btn-ghost" style="flex-shrink:0;width:26px;height:26px;padding:0" data-ann-act="cancel-text" aria-label="${ru ? "Отмена" : "Cancel"}" title="Esc">${annIconSvg("close", 12)}</button>
          </div>

          <div class="rx-ann-footer">
            <div class="rx-ann-group" style="flex-wrap:wrap;min-width:0">
              <div class="rx-ann-zoom-bar">
                <button type="button" class="rx-ann-tool-btn" data-ann-act="zoom-out" ${!st.baseImage || st.zoom <= 0.5 ? "disabled" : ""} style="width:26px;height:24px;padding:0;line-height:1;font-size:14px" aria-label="${ru ? "Уменьшить" : "Zoom out"}" title="${ru ? `Уменьшить (${modKey}−)` : `Zoom out (${modKey}−)`}">−</button>
                <button type="button" class="rx-ann-tool-btn" data-ann-act="zoom-reset" data-ann-role="zoomLabel" ${st.baseImage ? "" : "disabled"} style="min-width:48px;height:24px;padding:0 6px;font-variant-numeric:tabular-nums" title="${ru ? `По размеру окна (${modKey}0)` : `Fit to window (${modKey}0)`}">${Math.round(st.zoom * 100)}%</button>
                <button type="button" class="rx-ann-tool-btn" data-ann-act="zoom-in" ${!st.baseImage || st.zoom >= 4 ? "disabled" : ""} style="width:26px;height:24px;padding:0;line-height:1;font-size:14px" aria-label="${ru ? "Увеличить" : "Zoom in"}" title="${ru ? `Увеличить (${modKey}+)` : `Zoom in (${modKey}+)`}">+</button>
              </div>
              ${dimText ? `<span class="rx-ann-dims" style="white-space:nowrap">${annEscapeHtml(dimText)}</span>` : ""}
            </div>
            <span data-ann-role="statusMsg" style="${st.statusMsg ? "" : "display:none;"}font-size:11.5px;color:var(--rx-accent);flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${annEscapeHtml(st.statusMsg)}">${annEscapeHtml(st.statusMsg)}</span>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;margin-left:auto">
              <button type="button" class="btn btn-sm" style="white-space:nowrap" data-ann-act="copy" ${st.baseImage && !st.copying ? "" : "disabled"} title="${ru ? `Копировать (${modKey}C)` : `Copy (${modKey}C)`}">${annIconSvg("clipboard", 12)}<span>${ru ? "Копировать" : "Copy"}</span></button>
              <button type="button" class="btn btn-sm btn-primary" style="white-space:nowrap" data-ann-act="attach" ${st.baseImage && !st.attaching ? "" : "disabled"} title="${ru ? `Вставить в чат (${modKey}Enter)` : `Attach to chat (${modKey}Enter)`}">${annIconSvg("check", 12)}<span>${ru ? "Готово · Вставить в чат" : "Done · Attach"}</span></button>
            </div>
          </div>
        </div>
      </div>
    `;

    canvasEl = mountEl.querySelector('[data-ann-role="canvas"]');
    stageEl = mountEl.querySelector('[data-ann-role="stage"]');
    fileInputEl = mountEl.querySelector('[data-ann-role="fileInput"]');
    if (canvasEl) {
      redrawCanvas();
      fitCanvasDisplay();
      attachCanvasEvents();
      if (win && typeof win.requestAnimationFrame === "function") {
        fitRafId = win.requestAnimationFrame(() => {
          fitRafId = 0;
          if (st.open) fitCanvasDisplay();
        });
      }
    }
    if (stageEl && typeof stageEl.addEventListener === "function") {
      const boundStage = stageEl;
      boundStage.addEventListener("wheel", (ev) => {
        if (!st.baseImage || !ev) return;
        if (!(ev.ctrlKey || ev.metaKey)) return;
        if (typeof ev.preventDefault === "function") ev.preventDefault();
        const delta = (ev.deltaY || 0) < 0 ? 0.15 : -0.15;
        applyZoom(st.zoom + delta);
      }, { passive: false });
      boundStage.addEventListener("pointerdown", (ev) => {
        if (!ev || !canPanStage()) return;
        const isMiddle = ev.button === 1;
        const isSpaceDrag = spaceHeld && (ev.button === 0 || ev.button === undefined);
        if (!isMiddle && !isSpaceDrag) return;
        if (typeof ev.preventDefault === "function") ev.preventDefault();
        panState = {
          pointerId: ev.pointerId,
          startX: Number(ev.clientX) || 0,
          startY: Number(ev.clientY) || 0,
          scrollLeft: Number(boundStage.scrollLeft) || 0,
          scrollTop: Number(boundStage.scrollTop) || 0,
        };
        if (typeof boundStage.setPointerCapture === "function" && ev.pointerId !== undefined) {
          try { boundStage.setPointerCapture(ev.pointerId); } catch (_pe) {}
        }
        syncStagePanCursor();
      });
      boundStage.addEventListener("pointermove", (ev) => {
        if (!panState || !ev) return;
        const dx = (Number(ev.clientX) || 0) - panState.startX;
        const dy = (Number(ev.clientY) || 0) - panState.startY;
        boundStage.scrollLeft = panState.scrollLeft - dx;
        boundStage.scrollTop = panState.scrollTop - dy;
      });
      const finishPan = (ev) => {
        if (!panState) return;
        if (ev && ev.pointerId !== undefined && typeof boundStage.releasePointerCapture === "function") {
          try {
            if (typeof boundStage.hasPointerCapture !== "function" || boundStage.hasPointerCapture(ev.pointerId)) {
              boundStage.releasePointerCapture(ev.pointerId);
            }
          } catch (_pe) {}
        }
        panState = null;
        syncStagePanCursor();
      };
      boundStage.addEventListener("pointerup", finishPan);
      boundStage.addEventListener("pointercancel", finishPan);
    }
    if (fileInputEl) {
      const boundInput = fileInputEl;
      boundInput.addEventListener("change", () => {
        const f = boundInput.files && boundInput.files[0];
        boundInput.value = "";
        readImageBlobSafely(f);
      });
    }
  }

  function syncToolbarSelectionInPlace() {
    if (!mountEl || typeof mountEl.querySelectorAll !== "function") return false;
    const tBtns = mountEl.querySelectorAll("[data-ann-tool]");
    for (let i = 0; i < tBtns.length; i += 1) {
      const on = tBtns[i].getAttribute("data-ann-tool") === st.tool;
      if (tBtns[i].classList) tBtns[i].classList.toggle("is-active", on);
      if (typeof tBtns[i].setAttribute === "function") tBtns[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    const cBtns = mountEl.querySelectorAll("[data-ann-color]");
    for (let i = 0; i < cBtns.length; i += 1) {
      const on = cBtns[i].getAttribute("data-ann-color") === st.color;
      if (cBtns[i].classList) cBtns[i].classList.toggle("is-active", on);
      if (typeof cBtns[i].setAttribute === "function") cBtns[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    const sBtns = mountEl.querySelectorAll("[data-ann-size]");
    for (let i = 0; i < sBtns.length; i += 1) {
      const on = sBtns[i].getAttribute("data-ann-size") === st.sizeId;
      if (sBtns[i].classList) sBtns[i].classList.toggle("is-active", on);
      if (typeof sBtns[i].setAttribute === "function") sBtns[i].setAttribute("aria-pressed", on ? "true" : "false");
    }
    return tBtns.length > 0;
  }

  function selectTool(toolId) {
    if (!toolId) return;
    const hadPendingText = Boolean(st.pendingTextPos);
    if (hadPendingText) {
      flushOpenPendingTextSilent();
      redrawCanvas();
    }
    st.tool = toolId;
    st.pendingTextPos = null;
    const barOk = !hadPendingText || syncTextOverlayBarInPlace(false);
    if (!barOk || !syncToolbarSelectionInPlace()) render();
  }

  function handleClick(e) {
    if (!st.open || !e || !e.target || typeof e.target.closest !== "function") return;
    const toolBtn = e.target.closest("[data-ann-tool]");
    if (toolBtn) {
      selectTool(toolBtn.getAttribute("data-ann-tool") || "pencil");
      return;
    }
    const colBtn = e.target.closest("[data-ann-color]");
    if (colBtn) {
      st.color = colBtn.getAttribute("data-ann-color") || "#ef4444";
      if (!syncToolbarSelectionInPlace()) render();
      else if (st.pendingTextPos) redrawCanvas();
      return;
    }
    const szBtn = e.target.closest("[data-ann-size]");
    if (szBtn) {
      st.sizeId = szBtn.getAttribute("data-ann-size") || "m";
      if (!syncToolbarSelectionInPlace()) render();
      else if (st.pendingTextPos) redrawCanvas();
      return;
    }
    const actEl = e.target.closest("[data-ann-act]");
    if (!actEl) return;
    const act = actEl.getAttribute("data-ann-act");
    if (act === "backdrop") {
      if (e.target === actEl) close();
    } else if (act === "close") close();
    else if (act === "undo") undo();
    else if (act === "redo") redo();
    else if (act === "clear") clearStrokes();
    else if (act === "zoom-in") applyZoom(st.zoom + 0.25);
    else if (act === "zoom-out") applyZoom(st.zoom - 0.25);
    else if (act === "zoom-reset") applyZoom(1);
    else if (act === "capture") captureCleanWindow();
    else if (act === "clipboard") loadFromClipboard();
    else if (act === "pick-file" && fileInputEl) fileInputEl.click();
    else if (act === "copy") handleCopyOnly();
    else if (act === "attach") handleAttachToChat();
    else if (act === "send-live") handleSendLive();
    else if (act === "commit-text") {
      const inp = mountEl && mountEl.querySelector('[data-ann-role="textOverlayInput"]');
      commitPendingText(inp ? inp.value : "");
    } else if (act === "cancel-text") {
      st.pendingTextPos = null;
      if (!syncTextOverlayBarInPlace(false)) render();
    }
  }

  function handleInput(e) {
    if (!st.open || !e || !e.target || typeof e.target.getAttribute !== "function") return;
    if (e.target.getAttribute("data-ann-role") === "noteInput") {
      st.noteText = e.target.value || "";
    }
  }

  function getEventAnnRole(e) {
    const rawTarget = (e && typeof e.composedPath === "function" && e.composedPath()[0]) || (e && e.target);
    return rawTarget && typeof rawTarget.getAttribute === "function" ? (rawTarget.getAttribute("data-ann-role") || "") : "";
  }

  function handleKeydown(e) {
    if (!st.open || !e) return false;
    const role = getEventAnnRole(e);
    if (role === "textOverlayInput") {
      if (e.key === "Enter") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        const inp = (typeof e.composedPath === "function" && e.composedPath()[0]) || e.target;
        commitPendingText(inp ? inp.value : "");
        return true;
      }
      if (e.key === "Escape") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        if (typeof e.stopPropagation === "function") e.stopPropagation();
        st.pendingTextPos = null;
        if (!syncTextOverlayBarInPlace(false)) render();
        return true;
      }
      if (e.key !== "Tab") {
        if (typeof e.stopPropagation === "function") e.stopPropagation();
        return true;
      }
    }
    if (e.key === "Tab" && mountEl && typeof mountEl.querySelector === "function") {
      const shell = mountEl.querySelector(".rx-annotator-shell");
      if (shell && typeof shell.querySelectorAll === "function") {
        const textBar = shell.querySelector('[data-ann-role="textOverlayBar"]');
        const textBarHidden = Boolean(textBar && textBar.style && textBar.style.display === "none");
        const candidates = Array.from(shell.querySelectorAll('button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter((el) => {
          if (!el || (el.style && el.style.display === "none")) return false;
          if (textBarHidden && textBar && typeof textBar.contains === "function" && textBar.contains(el)) return false;
          return true;
        });
        if (candidates.length > 0) {
          const rootNode = typeof shell.getRootNode === "function" ? shell.getRootNode() : doc;
          const activeEl = (rootNode && rootNode.activeElement) || (doc && doc.activeElement) || null;
          const curIdx = candidates.indexOf(activeEl);
          const nextIdx = e.shiftKey
            ? (curIdx <= 0 ? candidates.length - 1 : curIdx - 1)
            : (curIdx < 0 || curIdx >= candidates.length - 1 ? 0 : curIdx + 1);
          if (typeof e.preventDefault === "function") e.preventDefault();
          if (typeof e.stopPropagation === "function") e.stopPropagation();
          if (typeof candidates[nextIdx].focus === "function") candidates[nextIdx].focus();
          return true;
        }
      }
    }
    if (e.key === "Escape") {
      if (typeof e.preventDefault === "function") e.preventDefault();
      if (typeof e.stopPropagation === "function") e.stopPropagation();
      close();
      return true;
    }
    const keyLow = String(e.key || "").toLowerCase();
    const isUndoKey = e.code === "KeyZ" || keyLow === "z" || keyLow === "я";
    const isRedoKey = e.code === "KeyY" || keyLow === "y" || keyLow === "н";
    if ((e.ctrlKey || e.metaKey) && !e.altKey && isUndoKey) {
      if (role === "noteInput") return false;
      if (typeof e.preventDefault === "function") e.preventDefault();
      if (typeof e.stopPropagation === "function") e.stopPropagation();
      if (e.shiftKey) redo();
      else undo();
      return true;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && isRedoKey) {
      if (role === "noteInput") return false;
      if (typeof e.preventDefault === "function") e.preventDefault();
      if (typeof e.stopPropagation === "function") e.stopPropagation();
      redo();
      return true;
    }
    const rawTarget = (typeof e.composedPath === "function" && e.composedPath()[0]) || e.target;
    const rawTag = rawTarget && rawTarget.tagName ? String(rawTarget.tagName).toUpperCase() : "";
    const inTextField = role === "noteInput" || rawTag === "INPUT" || rawTag === "TEXTAREA";
    const isCopyKey = e.code === "KeyC" || keyLow === "c" || keyLow === "с";
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && isCopyKey && !inTextField && st.baseImage) {
      const selStr = win && typeof win.getSelection === "function" ? String(win.getSelection() || "") : "";
      if (!selStr) {
        if (typeof e.preventDefault === "function") e.preventDefault();
        if (typeof e.stopPropagation === "function") e.stopPropagation();
        handleCopyOnly();
        return true;
      }
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === "Enter" && st.baseImage) {
      if (typeof e.preventDefault === "function") e.preventDefault();
      if (typeof e.stopPropagation === "function") e.stopPropagation();
      handleAttachToChat();
      return true;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && st.baseImage) {
      if (e.code === "Equal" || e.code === "NumpadAdd" || e.key === "+" || e.key === "=") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        applyZoom(st.zoom + 0.25);
        return true;
      }
      if (e.code === "Minus" || e.code === "NumpadSubtract" || e.key === "-") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        applyZoom(st.zoom - 0.25);
        return true;
      }
      if (e.code === "Digit0" || e.code === "Numpad0") {
        if (typeof e.preventDefault === "function") e.preventDefault();
        applyZoom(1);
        return true;
      }
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !inTextField) {
      const isButtonTarget =
        rawTag === "BUTTON" ||
        Boolean(rawTarget && typeof rawTarget.getAttribute === "function" && rawTarget.getAttribute("role") === "button") ||
        Boolean(rawTarget && typeof rawTarget.closest === "function" && rawTarget.closest('button, [role="button"]'));
      if (!isButtonTarget && (e.code === "Space" || e.key === " ")) {
        spaceHeld = true;
        syncStagePanCursor();
        if (typeof e.preventDefault === "function") e.preventDefault();
        if (typeof e.stopPropagation === "function") e.stopPropagation();
        return true;
      }
      const codeToolMap = {
        Digit1: "pencil",
        Digit2: "arrow",
        Digit3: "rect",
        Digit4: "highlight",
        Digit5: "text",
        Digit6: "blur",
        KeyP: "pencil",
        KeyB: "pencil",
        KeyA: "arrow",
        KeyR: "rect",
        KeyH: "highlight",
        KeyM: "highlight",
        KeyT: "text",
        KeyX: "blur",
      };
      const keyToolMap = {
        "1": "pencil",
        "2": "arrow",
        "3": "rect",
        "4": "highlight",
        "5": "text",
        "6": "blur",
        p: "pencil",
        "з": "pencil",
        b: "pencil",
        "и": "pencil",
        a: "arrow",
        "ф": "arrow",
        r: "rect",
        "к": "rect",
        h: "highlight",
        "р": "highlight",
        m: "highlight",
        "ь": "highlight",
        t: "text",
        "е": "text",
        x: "blur",
        "ч": "blur",
      };
      const mappedTool = (e.code && codeToolMap[e.code]) || (keyLow && keyToolMap[keyLow]) || "";
      if (mappedTool) {
        if (typeof e.preventDefault === "function") e.preventDefault();
        selectTool(mappedTool);
        return true;
      }
    }
    const isSystemShortcut =
      e.key === "F11" ||
      e.key === "F12" ||
      e.code === "F11" ||
      e.code === "F12" ||
      (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "F4" || e.code === "F4")) ||
      (isMac && e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && (e.code === "KeyQ" || e.code === "KeyW" || e.code === "KeyH" || e.code === "KeyM" || keyLow === "q" || keyLow === "w" || keyLow === "h" || keyLow === "m")) ||
      ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === "KeyR" || keyLow === "r")) ||
      ((e.ctrlKey || e.metaKey) && !e.altKey && e.shiftKey && (e.code === "KeyI" || e.code === "KeyR" || keyLow === "i" || keyLow === "r")) ||
      (typeof opts.isPassthroughShortcut === "function" && Boolean(opts.isPassthroughShortcut(e)));
    if (isSystemShortcut) return false;
    const isPasteKey = (e.ctrlKey || e.metaKey) && !e.altKey && (e.code === "KeyV" || keyLow === "v" || keyLow === "м");
    if (typeof e.stopPropagation === "function") e.stopPropagation();
    if (!inTextField && !isPasteKey && typeof e.preventDefault === "function") e.preventDefault();
    return true;
  }

  function handlePaste(e) {
    if (!st.open || !e || !e.clipboardData) return false;
    const role = getEventAnnRole(e);
    if (role === "textOverlayInput") return false;
    const items = e.clipboardData.items;
    if (!items) return false;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i] && items[i].type && items[i].type.startsWith("image/")) {
        const blob = items[i].getAsFile();
        if (readImageBlobSafely(blob)) {
          if (typeof e.preventDefault === "function") e.preventDefault();
          return true;
        }
      }
    }
    return false;
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    close();
    if (mountEl && typeof mountEl.removeEventListener === "function") {
      try {
        mountEl.removeEventListener("click", handleClick);
        mountEl.removeEventListener("input", handleInput);
      } catch (_e) {}
    }
  }

  if (mountEl && typeof mountEl.addEventListener === "function") {
    mountEl.addEventListener("click", handleClick);
    mountEl.addEventListener("input", handleInput);
  }

  return {
    open,
    close,
    destroy,
    isOpen,
    undo,
    redo,
    clearStrokes,
    loadImageDataUrl,
    handleKeydown,
    handlePaste,
    fitCanvasDisplay,
    getState: () => st,
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    RUDEX_ANNOTATOR_COLORS,
    RUDEX_ANNOTATOR_TOOLS,
    RUDEX_ANNOTATOR_SIZES,
    annDrawStroke,
    createScreenshotAnnotator,
  };
}
