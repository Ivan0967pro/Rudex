#!/usr/bin/env node
"use strict";

// Prevent Electron's virtual ASAR fs wrapper from intercepting paths when run via ELECTRON_RUN_AS_NODE=1
process.noAsar = true;

/**
 * Rudex PC Engine v7.3 — Cross-Platform Background-First MCP Server (macOS & Linux)
 * Zero external npm dependencies (pure Node.js built-ins: fs, path, os, zlib, child_process).
 * Implements the exact 4 MCP tools matching Windows rudex-pc.exe:
 *   - desktop_run
 *   - desktop_observe
 *   - desktop_windows
 *   - desktop_paint
 * Always background-first (zero mouse hijack) with zero intrusive HUD overlays.
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const zlib = require("zlib");
const cp = require("child_process");

const SERVER_NAME = "rudex-pc";
const SERVER_VERSION = "7.3.0";

const APP_ALIASES = {
  minecraft: ["prism launcher", "prismlauncher", "modrinth", "multimc", "curseforge", "lunar client", "badlion", "minecraft launcher", "minecraft"],
  prism: ["prism launcher", "prismlauncher"],
  chrome: ["google chrome", "google-chrome", "chromium", "chrome"],
  browser: ["google chrome", "google-chrome", "firefox", "brave", "safari", "arc", "edge"],
  telegram: ["telegram desktop", "telegram"],
  discord: ["discord", "vesktop", "webcord"],
  steam: ["steam"],
  spotify: ["spotify"],
  vscode: ["visual studio code", "code"],
  paint: ["preview", "gimp", "krita", "pinta", "kolourpaint"],
  terminal: ["terminal", "iterm", "warp", "alacritty", "kitty", "konsole", "gnome-terminal", "wezterm"],
  finder: ["finder", "nautilus", "dolphin", "thunar", "files"],
};

function sanitizeStr(v, maxLen) {
  const s = typeof v === "string" ? v.trim() : "";
  return maxLen && s.length > maxLen ? s.slice(0, maxLen) : s;
}

function escapeAppleScript(str) {
  return String(str || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function getUserDataDir(platform, envObj, homeDir) {
  const env = envObj || process.env;
  const home = homeDir || os.homedir();
  const custom = env && env.AGY_STUDIO_USER_DATA ? String(env.AGY_STUDIO_USER_DATA).trim() : "";
  if (custom) return custom;
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "Antigravity");
  if (platform === "win32") return path.join(env.APPDATA || path.join(home, "AppData", "Roaming"), "Antigravity");
  return path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "Antigravity");
}

function readPcConfig(platform, envObj, homeDir, fsMod) {
  const f = fsMod || fs;
  const cfgPath = path.join(getUserDataDir(platform, envObj, homeDir), "rudex_pc_config.json");
  const def = { enabled: true, backgroundMode: true, hudEnabled: false, allowHostShell: false };
  try {
    if (!f.existsSync(cfgPath)) return def;
    const parsed = JSON.parse(f.readFileSync(cfgPath, "utf8"));
    return {
      enabled: parsed && parsed.enabled !== false,
      backgroundMode: true,
      hudEnabled: false,
      allowHostShell: Boolean(parsed && parsed.allowHostShell === true),
    };
  } catch (_e) {
    return def;
  }
}

/**
 * Parse a Linux freedesktop .desktop entry file.
 */
function parseDesktopEntry(content, filePath) {
  const lines = String(content || "").split(/\r?\n/);
  let inDesktopEntry = false;
  let name = "";
  let genericName = "";
  let execCmd = "";
  let comment = "";
  let type = "";
  let noDisplay = false;
  let hidden = false;
  let categories = "";

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("#")) continue;
    if (raw.startsWith("[")) {
      inDesktopEntry = raw === "[Desktop Entry]";
      continue;
    }
    if (!inDesktopEntry) continue;
    const eq = raw.indexOf("=");
    if (eq <= 0) continue;
    const key = raw.slice(0, eq).trim();
    const val = raw.slice(eq + 1).trim();
    if (key === "Name" && !name) name = val;
    else if (key === "GenericName" && !genericName) genericName = val;
    else if (key === "Exec" && !execCmd) execCmd = val;
    else if (key === "Comment" && !comment) comment = val;
    else if (key === "Type") type = val;
    else if (key === "NoDisplay") noDisplay = val.toLowerCase() === "true";
    else if (key === "Hidden") hidden = val.toLowerCase() === "true";
    else if (key === "Categories") categories = val;
  }

  if (!name || !execCmd || noDisplay || hidden || (type && type !== "Application")) {
    return null;
  }

  const cleanedExec = execCmd
    .replace(/\s+%[fFuUdDnNickvm]\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    name,
    genericName,
    exec: cleanedExec,
    comment,
    categories,
    source: "desktop",
    path: filePath || "",
  };
}

/**
 * Parse a Steam appmanifest_*.acf file to discover installed Steam games cross-platform.
 */
function parseSteamAcf(content, filePath) {
  const text = String(content || "");
  const idM = /"appid"\s+"(\d+)"/i.exec(text);
  const nameM = /"name"\s+"([^"]+)"/i.exec(text);
  if (!idM || !nameM) return null;
  const appId = idM[1];
  const name = nameM[1].trim();
  if (!name || /^steamworks\s+common|^proton\b|^steam\s+linux\s+runtime/i.test(name)) return null;
  return {
    name,
    appId,
    launchUri: `steam://rungameid/${appId}`,
    source: "steam",
    path: filePath || "",
  };
}

function expandSearchQueries(rawQuery) {
  const q = sanitizeStr(rawQuery, 120).toLowerCase();
  if (!q) return [];
  const terms = [q];
  for (const [alias, list] of Object.entries(APP_ALIASES)) {
    if (q === alias || q.includes(alias)) {
      for (const item of list) {
        if (!terms.includes(item)) terms.push(item);
      }
    }
  }
  return terms;
}

function scoreAppMatch(candidateName, rawQuery, expandedTerms) {
  const nameLow = String(candidateName || "").toLowerCase();
  const q = String(rawQuery || "").toLowerCase().trim();
  if (!nameLow || !q) return 0;
  if (nameLow === q) return 100;
  if (nameLow.startsWith(q)) return 88;
  if (nameLow.includes(q)) return 76;
  for (let i = 0; i < expandedTerms.length; i += 1) {
    const t = expandedTerms[i];
    if (nameLow === t) return 92 - Math.min(20, i);
    if (nameLow.startsWith(t)) return 80 - Math.min(20, i);
    if (nameLow.includes(t)) return 68 - Math.min(20, i);
  }
  const tokens = q.split(/\s+/).filter((x) => x.length >= 2);
  if (tokens.length > 1 && tokens.every((tok) => nameLow.includes(tok))) return 64;
  return 0;
}

/**
 * Discover installed applications & Steam games on macOS or Linux.
 */
function discoverApps(query, opts) {
  const o = opts && typeof opts === "object" ? opts : {};
  const platform = o.platform || process.platform;
  const home = o.homedir || os.homedir();
  const f = o.fs || fs;
  const limit = Math.max(1, Math.min(50, Number(o.limit) || 12));
  const rawQuery = sanitizeStr(query, 120);
  const terms = expandSearchQueries(rawQuery);
  const found = [];
  const seen = new Set();

  const pushApp = (item) => {
    const key = `${String(item.name || "").toLowerCase()}|${String(item.path || item.exec || item.launchUri || "").toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    const score = rawQuery ? scoreAppMatch(item.name, rawQuery, terms) : 50;
    if (rawQuery && score <= 0) return;
    found.push(Object.assign({}, item, { score }));
  };

  if (platform === "darwin") {
    const appDirs = Array.isArray(o.appDirs)
      ? o.appDirs
      : ["/Applications", path.join(home, "Applications"), "/System/Applications", "/System/Applications/Utilities"];
    for (const dir of appDirs) {
      try {
        if (!f.existsSync(dir)) continue;
        const entries = f.readdirSync(dir);
        for (const ent of entries) {
          if (!ent.endsWith(".app")) continue;
          const appName = ent.slice(0, -4);
          pushApp({
            name: appName,
            path: path.join(dir, ent),
            source: "macos-app",
          });
        }
      } catch (_e) {}
    }
    const steamDirs = Array.isArray(o.steamDirs)
      ? o.steamDirs
      : [path.join(home, "Library", "Application Support", "Steam", "steamapps")];
    for (const sdir of steamDirs) {
      try {
        if (!f.existsSync(sdir)) continue;
        const entries = f.readdirSync(sdir);
        for (const ent of entries) {
          if (!/^appmanifest_\d+\.acf$/i.test(ent)) continue;
          const fp = path.join(sdir, ent);
          const game = parseSteamAcf(f.readFileSync(fp, "utf8"), fp);
          if (game) pushApp(game);
        }
      } catch (_e) {}
    }
  } else {
    const desktopDirs = Array.isArray(o.desktopDirs)
      ? o.desktopDirs
      : [
          path.join(home, ".local", "share", "applications"),
          "/usr/share/applications",
          "/usr/local/share/applications",
          "/var/lib/flatpak/exports/share/applications",
          path.join(home, ".local", "share", "flatpak", "exports", "share", "applications"),
          "/var/lib/snapd/desktop/applications",
        ];
    for (const dir of desktopDirs) {
      try {
        if (!f.existsSync(dir)) continue;
        const entries = f.readdirSync(dir);
        for (const ent of entries) {
          if (!ent.endsWith(".desktop")) continue;
          const fp = path.join(dir, ent);
          try {
            const parsed = parseDesktopEntry(f.readFileSync(fp, "utf8"), fp);
            if (parsed) pushApp(parsed);
          } catch (_e2) {}
        }
      } catch (_e) {}
    }
    const steamDirs = Array.isArray(o.steamDirs)
      ? o.steamDirs
      : [
          path.join(home, ".local", "share", "Steam", "steamapps"),
          path.join(home, ".steam", "steam", "steamapps"),
          path.join(home, ".var", "app", "com.valvesoftware.Steam", ".local", "share", "Steam", "steamapps"),
        ];
    for (const sdir of steamDirs) {
      try {
        if (!f.existsSync(sdir)) continue;
        const entries = f.readdirSync(sdir);
        for (const ent of entries) {
          if (!/^appmanifest_\d+\.acf$/i.test(ent)) continue;
          const fp = path.join(sdir, ent);
          const game = parseSteamAcf(f.readFileSync(fp, "utf8"), fp);
          if (game) pushApp(game);
        }
      } catch (_e) {}
    }
  }

  found.sort((a, b) => (b.score - a.score) || String(a.name).localeCompare(String(b.name)));
  return found.slice(0, limit);
}

/**
 * Parse semicolon-separated desktop_run DSL into structured steps.
 */
function parseDslScript(scriptStr) {
  const raw = String(scriptStr || "").trim();
  if (!raw) return [];
  const parts = [];
  let buf = "";
  let quote = "";
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (escaped) {
      buf += ch;
      escaped = false;
      continue;
    }
    if (ch === "\\" && quote) {
      buf += ch;
      escaped = true;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (!quote) quote = ch;
      else if (quote === ch) quote = "";
      buf += ch;
    } else if ((ch === ";" || ch === "\n") && !quote) {
      if (buf.trim()) parts.push(buf.trim());
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());

  return parts.map((line) => {
    const tokens = [];
    let tok = "";
    let q = "";
    let esc = false;
    let hasTok = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (esc) {
        tok += ch === "n" ? "\n" : (ch === "t" ? "\t" : ch);
        esc = false;
        hasTok = true;
        continue;
      }
      if (ch === "\\" && q) {
        esc = true;
        continue;
      }
      if (ch === '"' || ch === "'") {
        if (!q) { q = ch; hasTok = true; continue; }
        if (q === ch) { q = ""; hasTok = true; continue; }
      }
      if (/\s/.test(ch) && !q) {
        if (hasTok) { tokens.push(tok); tok = ""; hasTok = false; }
      } else {
        tok += ch;
        hasTok = true;
      }
    }
    if (hasTok) tokens.push(tok);
    return { op: String(tokens[0] || "").toLowerCase(), args: tokens.slice(1), raw: line };
  }).filter((s) => s.op);
}

// === Pure-Node Off-Screen PNG Rasterizer (Zero External Dependencies) ===

const NAMED_COLORS = {
  white: [255, 255, 255, 255],
  black: [0, 0, 0, 255],
  red: [239, 68, 68, 255],
  green: [34, 197, 94, 255],
  blue: [59, 130, 246, 255],
  yellow: [250, 204, 21, 255],
  orange: [249, 115, 22, 255],
  purple: [168, 85, 247, 255],
  pink: [236, 72, 153, 255],
  cyan: [6, 182, 212, 255],
  gray: [148, 163, 184, 255],
  grey: [148, 163, 184, 255],
  brown: [146, 64, 14, 255],
  gold: [245, 158, 11, 255],
  sky: [56, 189, 248, 255],
  navy: [30, 58, 138, 255],
  transparent: [0, 0, 0, 0],
};

function normalizeColor(c, fallback) {
  if (Array.isArray(c) && c.length >= 3) {
    return [
      Math.max(0, Math.min(255, Math.round(Number(c[0]) || 0))),
      Math.max(0, Math.min(255, Math.round(Number(c[1]) || 0))),
      Math.max(0, Math.min(255, Math.round(Number(c[2]) || 0))),
      c.length >= 4 ? Math.max(0, Math.min(255, Math.round(Number(c[3]) || 255))) : 255,
    ];
  }
  const s = String(c || "").trim().toLowerCase();
  if (!s) return fallback || [255, 255, 255, 255];
  if (NAMED_COLORS[s]) return NAMED_COLORS[s].slice();
  const h6 = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (h6) {
    return [
      parseInt(h6[1].slice(0, 2), 16),
      parseInt(h6[1].slice(2, 4), 16),
      parseInt(h6[1].slice(4, 6), 16),
      h6[2] ? parseInt(h6[2], 16) : 255,
    ];
  }
  const h3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (h3) {
    return [
      parseInt(h3[1][0] + h3[1][0], 16),
      parseInt(h3[1][1] + h3[1][1], 16),
      parseInt(h3[1][2] + h3[1][2], 16),
      255,
    ];
  }
  return fallback || [255, 255, 255, 255];
}

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0; // filter None
    rgba.copy(raw, rowOff + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function renderPureNodePng(widthRaw, heightRaw, commands, defaultBg) {
  const width = Math.max(16, Math.min(2560, Math.round(Number(widthRaw) || 800)));
  const height = Math.max(16, Math.min(2560, Math.round(Number(heightRaw) || 600)));
  const rgba = Buffer.alloc(width * height * 4);
  const bg = normalizeColor(defaultBg || "#ffffff", [255, 255, 255, 255]);

  const fillBg = (col) => {
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = col[0];
      rgba[i + 1] = col[1];
      rgba[i + 2] = col[2];
      rgba[i + 3] = col[3];
    }
  };
  fillBg(bg);

  const blendPixel = (x, y, col, alphaScale) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const idx = (iy * width + ix) * 4;
    const sa = (col[3] / 255) * (alphaScale !== undefined ? alphaScale : 1);
    if (sa <= 0) return;
    if (sa >= 0.999) {
      rgba[idx] = col[0];
      rgba[idx + 1] = col[1];
      rgba[idx + 2] = col[2];
      rgba[idx + 3] = 255;
      return;
    }
    const inv = 1 - sa;
    rgba[idx] = Math.round(col[0] * sa + rgba[idx] * inv);
    rgba[idx + 1] = Math.round(col[1] * sa + rgba[idx + 1] * inv);
    rgba[idx + 2] = Math.round(col[2] * sa + rgba[idx + 2] * inv);
    rgba[idx + 3] = 255;
  };

  const drawDisk = (cx, cy, r, col) => {
    const rad = Math.max(0.5, Number(r) || 1);
    const x0 = Math.max(0, Math.floor(cx - rad - 1));
    const x1 = Math.min(width - 1, Math.ceil(cx + rad + 1));
    const y0 = Math.max(0, Math.floor(cy - rad - 1));
    const y1 = Math.min(height - 1, Math.ceil(cy + rad + 1));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= rad - 0.5) blendPixel(x, y, col, 1);
        else if (d < rad + 0.5) blendPixel(x, y, col, rad + 0.5 - d);
      }
    }
  };

  const drawLine = (x1, y1, x2, y2, col, thickness) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 1.5));
    const rad = Math.max(0.6, (Number(thickness) || 2) / 2);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      drawDisk(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, rad, col);
    }
  };

  const drawRect = (x, y, w, h, col, filled, strokeW) => {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(width - 1, Math.round(x + w));
    const y1 = Math.min(height - 1, Math.round(y + h));
    if (filled) {
      for (let py = y0; py <= y1; py += 1) {
        for (let px = x0; px <= x1; px += 1) blendPixel(px, py, col, 1);
      }
    } else {
      const sw = Math.max(1, Number(strokeW) || 2);
      drawLine(x0, y0, x1, y0, col, sw);
      drawLine(x1, y0, x1, y1, col, sw);
      drawLine(x1, y1, x0, y1, col, sw);
      drawLine(x0, y1, x0, y0, col, sw);
    }
  };

  const fillPolygon = (pts, col) => {
    if (!Array.isArray(pts) || pts.length < 3) return;
    let minY = height;
    let maxY = 0;
    for (const p of pts) {
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(height - 1, Math.ceil(maxY));
    for (let y = y0; y <= y1; y += 1) {
      const nodes = [];
      let j = pts.length - 1;
      for (let i = 0; i < pts.length; i += 1) {
        const yi = pts[i][1];
        const yj = pts[j][1];
        if ((yi < y && yj >= y) || (yj < y && yi >= y)) {
          nodes.push(pts[i][0] + ((y - yi) / (yj - yi)) * (pts[j][0] - pts[i][0]));
        }
        j = i;
      }
      nodes.sort((a, b) => a - b);
      for (let k = 0; k + 1 < nodes.length; k += 2) {
        const sx = Math.max(0, Math.floor(nodes[k]));
        const ex = Math.min(width - 1, Math.ceil(nodes[k + 1]));
        for (let x = sx; x <= ex; x += 1) blendPixel(x, y, col, 1);
      }
    }
  };

  const floodFill = (sxRaw, syRaw, col) => {
    const sx = Math.round(sxRaw);
    const sy = Math.round(syRaw);
    if (sx < 0 || sx >= width || sy < 0 || sy >= height) return;
    const startIdx = (sy * width + sx) * 4;
    const tr = rgba[startIdx];
    const tg = rgba[startIdx + 1];
    const tb = rgba[startIdx + 2];
    if (Math.abs(tr - col[0]) <= 4 && Math.abs(tg - col[1]) <= 4 && Math.abs(tb - col[2]) <= 4) return;
    const visited = new Uint8Array(width * height);
    const stack = [sx, sy];
    const matchesTarget = (px, py) => {
      const pIdx = py * width + px;
      if (visited[pIdx]) return false;
      const off = pIdx * 4;
      return Math.abs(rgba[off] - tr) <= 18 && Math.abs(rgba[off + 1] - tg) <= 18 && Math.abs(rgba[off + 2] - tb) <= 18;
    };
    while (stack.length > 0) {
      const cy = stack.pop();
      const cx = stack.pop();
      let lx = cx;
      while (lx >= 0 && matchesTarget(lx, cy)) lx -= 1;
      lx += 1;
      let rx = cx;
      while (rx < width && matchesTarget(rx, cy)) rx += 1;
      rx -= 1;
      let spanAbove = false;
      let spanBelow = false;
      for (let x = lx; x <= rx; x += 1) {
        const pIdx = cy * width + x;
        visited[pIdx] = 1;
        blendPixel(x, cy, col, 1);
        if (cy > 0) {
          const mUp = matchesTarget(x, cy - 1);
          if (!spanAbove && mUp) { stack.push(x, cy - 1); spanAbove = true; }
          else if (spanAbove && !mUp) { spanAbove = false; }
        }
        if (cy + 1 < height) {
          const mDn = matchesTarget(x, cy + 1);
          if (!spanBelow && mDn) { stack.push(x, cy + 1); spanBelow = true; }
          else if (spanBelow && !mDn) { spanBelow = false; }
        }
      }
    }
  };

  const cmds = Array.isArray(commands) ? commands : [];
  for (let i = 0; i < cmds.length; i += 1) {
    const cmd = cmds[i];
    if (!cmd || typeof cmd !== "object") continue;
    const type = String(cmd.type || cmd.op || cmd.tool || "").toLowerCase();
    let rawColor = cmd.color || cmd.hex || cmd.fill || cmd.stroke || "#111827";
    let col;
    if (Array.isArray(cmd.rgb) && cmd.rgb.length >= 3) {
      col = [
        Math.max(0, Math.min(255, Math.round(Number(cmd.rgb[0]) || 0))),
        Math.max(0, Math.min(255, Math.round(Number(cmd.rgb[1]) || 0))),
        Math.max(0, Math.min(255, Math.round(Number(cmd.rgb[2]) || 0))),
        255,
      ];
    } else {
      col = normalizeColor(rawColor, [17, 24, 39, 255]).slice();
    }
    if (cmd.opacity !== undefined) {
      const opVal = Number(cmd.opacity);
      if (Number.isFinite(opVal)) {
        const frac = opVal > 1 ? Math.max(0, Math.min(1, opVal / 100)) : Math.max(0, Math.min(1, opVal));
        col[3] = Math.round(col[3] * frac);
      }
    }
    const sw = Number(cmd.width || cmd.thickness || cmd.size) || 3;

    if (type === "background" || type === "clear") {
      fillBg(normalizeColor(cmd.color || "#ffffff", [255, 255, 255, 255]));
    } else if (type === "fill" || type === "flood_fill") {
      floodFill(Number(cmd.x) || 0, Number(cmd.y) || 0, col);
    } else if (type === "gradient") {
      const top = normalizeColor(cmd.from || cmd.top || "#0f172a", [15, 23, 42, 255]);
      const bot = normalizeColor(cmd.to || cmd.bottom || "#1e293b", [30, 41, 59, 255]);
      for (let y = 0; y < height; y += 1) {
        const t = height > 1 ? y / (height - 1) : 0;
        const c = [
          Math.round(top[0] + (bot[0] - top[0]) * t),
          Math.round(top[1] + (bot[1] - top[1]) * t),
          Math.round(top[2] + (bot[2] - top[2]) * t),
          255,
        ];
        for (let x = 0; x < width; x += 1) blendPixel(x, y, c, 1);
      }
    } else if (type === "rect" || type === "box") {
      const filled = cmd.filled !== false && cmd.fill !== false;
      drawRect(Number(cmd.x) || 0, Number(cmd.y) || 0, Number(cmd.w || cmd.width) || 50, Number(cmd.h || cmd.height) || 50, col, filled, sw);
    } else if (type === "circle" || type === "dot") {
      const cx = Number(cmd.cx ?? cmd.x) || 0;
      const cy = Number(cmd.cy ?? cmd.y) || 0;
      const r = Number(cmd.r ?? cmd.radius) || 20;
      if (cmd.filled === false) {
        const segs = Math.max(24, Math.round(r * 2));
        for (let s = 0; s < segs; s += 1) {
          const a0 = (s / segs) * Math.PI * 2;
          const a1 = ((s + 1) / segs) * Math.PI * 2;
          drawLine(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, col, sw);
        }
      } else {
        drawDisk(cx, cy, r, col);
      }
    } else if (type === "ellipse") {
      const cx = Number(cmd.cx ?? cmd.x) || 0;
      const cy = Number(cmd.cy ?? cmd.y) || 0;
      const rx = Math.max(1, Number(cmd.rx) || 40);
      const ry = Math.max(1, Number(cmd.ry) || 25);
      const x0 = Math.max(0, Math.floor(cx - rx - 1));
      const x1 = Math.min(width - 1, Math.ceil(cx + rx + 1));
      const y0 = Math.max(0, Math.floor(cy - ry - 1));
      const y1 = Math.min(height - 1, Math.ceil(cy + ry + 1));
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const norm = ((x - cx) * (x - cx)) / (rx * rx) + ((y - cy) * (y - cy)) / (ry * ry);
          if (norm <= 1) blendPixel(x, y, col, 1);
        }
      }
    } else if (type === "line") {
      drawLine(Number(cmd.x1) || 0, Number(cmd.y1) || 0, Number(cmd.x2) || 0, Number(cmd.y2) || 0, col, sw);
    } else if (type === "polyline" || type === "brush" || type === "pencil" || type === "stroke" || type === "eraser") {
      const strokeCol = type === "eraser" ? bg : col;
      const pts = Array.isArray(cmd.points) ? cmd.points : [];
      if (pts.length === 1) {
        const a = Array.isArray(pts[0]) ? pts[0] : [pts[0].x, pts[0].y];
        drawDisk(Number(a[0]) || 0, Number(a[1]) || 0, Math.max(0.6, sw / 2), strokeCol);
      } else {
        for (let p = 0; p + 1 < pts.length; p += 1) {
          const a = Array.isArray(pts[p]) ? pts[p] : [pts[p].x, pts[p].y];
          const b = Array.isArray(pts[p + 1]) ? pts[p + 1] : [pts[p + 1].x, pts[p + 1].y];
          drawLine(Number(a[0]) || 0, Number(a[1]) || 0, Number(b[0]) || 0, Number(b[1]) || 0, strokeCol, sw);
        }
      }
    } else if (type === "polygon" || type === "triangle") {
      const pts = Array.isArray(cmd.points)
        ? cmd.points.map((p) => (Array.isArray(p) ? [Number(p[0]) || 0, Number(p[1]) || 0] : [Number(p.x) || 0, Number(p.y) || 0]))
        : [];
      if (cmd.filled !== false) fillPolygon(pts, col);
      else {
        for (let p = 0; p < pts.length; p += 1) {
          const a = pts[p];
          const b = pts[(p + 1) % pts.length];
          drawLine(a[0], a[1], b[0], b[1], col, sw);
        }
      }
    } else if (type === "star") {
      const cx = Number(cmd.cx ?? cmd.x) || width / 2;
      const cy = Number(cmd.cy ?? cmd.y) || height / 2;
      const spikes = Math.max(3, Math.round(Number(cmd.spikes || cmd.points) || 5));
      const rOut = Number(cmd.outerRadius || cmd.r) || 50;
      const rIn = Number(cmd.innerRadius) || rOut * 0.45;
      const pts = [];
      for (let k = 0; k < spikes * 2; k += 1) {
        const r = k % 2 === 0 ? rOut : rIn;
        const a = (k * Math.PI) / spikes - Math.PI / 2;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      fillPolygon(pts, col);
    }
  }

  return encodeRgbaToPng(width, height, rgba);
}

/**
 * Create a cross-platform engine instance (injectable for full macOS & Linux unit testing).
 */
function createEngine(deps) {
  const d = deps && typeof deps === "object" ? deps : {};
  const platform = d.platform || process.platform;
  const execSyncFn = d.execFileSync || cp.execFileSync;
  const spawnFn = d.spawn || cp.spawn;
  const envObj = d.env || process.env;
  const homeDir = d.homedir || os.homedir();
  const fsMod = d.fs || fs;
  const tmpDir = d.tmpdir || os.tmpdir();
  const discoverOpts = d.discoverOpts || {};

  const runCmd = (bin, args, timeoutMs) => {
    try {
      const out = execSyncFn(bin, args || [], {
        encoding: "utf8",
        timeout: timeoutMs || 8000,
        stdio: ["ignore", "pipe", "pipe"],
      });
      return { ok: true, stdout: String(out || "").trim() };
    } catch (err) {
      return {
        ok: false,
        stdout: err && err.stdout ? String(err.stdout).trim() : "",
        stderr: err && err.stderr ? String(err.stderr).trim() : (err && err.message ? err.message : String(err)),
      };
    }
  };

  const hasBin = (name) => {
    const r = runCmd("which", [name], 2000);
    return r.ok && Boolean(r.stdout);
  };

  const getPrivateShotDir = () => {
    const uid = typeof process.getuid === "function" ? String(process.getuid()) : "user";
    const dir = path.join(tmpDir, `rudex-pc-${uid}`);
    try {
      if (!fsMod.existsSync(dir)) fsMod.mkdirSync(dir, { recursive: true, mode: 0o700 });
    } catch (_e) {
      return tmpDir;
    }
    return dir;
  };

  const readLinuxClipboard = () => {
    const onWayland = Boolean(envObj && (envObj.WAYLAND_DISPLAY || String(envObj.XDG_SESSION_TYPE || "").toLowerCase() === "wayland"));
    if (onWayland && hasBin("wl-paste")) {
      return runCmd("wl-paste", ["-n"], 2000).stdout;
    }
    if (hasBin("xclip")) return runCmd("xclip", ["-o", "-selection", "clipboard"], 2000).stdout;
    if (hasBin("xsel")) return runCmd("xsel", ["--clipboard", "--output"], 2000).stdout;
    if (hasBin("wl-paste")) return runCmd("wl-paste", ["-n"], 2000).stdout;
    return "";
  };

  const listWindows = () => {
    if (platform === "darwin") {
      const jxa = [
        'ObjC.import("CoreGraphics");',
        'const opts = $.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements;',
        'const arr = ObjC.deepUnwrap($.CGWindowListCopyWindowInfo(opts, 0)) || [];',
        'const out = [];',
        'for (const w of arr) {',
        '  const b = w.kCGWindowBounds || {};',
        '  if ((w.kCGWindowLayer || 0) !== 0 || (b.Width || 0) < 40 || (b.Height || 0) < 40) continue;',
        '  out.push({ hwnd: Number(w.kCGWindowNumber || 0), pid: Number(w.kCGWindowOwnerPID || 0), process: String(w.kCGWindowOwnerName || ""), title: String(w.kCGWindowName || w.kCGWindowOwnerName || ""), x: Math.round(b.X || 0), y: Math.round(b.Y || 0), width: Math.round(b.Width || 0), height: Math.round(b.Height || 0) });',
        '}',
        'JSON.stringify(out);',
      ].join("\n");
      const r = runCmd("osascript", ["-l", "JavaScript", "-e", jxa], 6000);
      if (r.ok && r.stdout) {
        try {
          const parsed = JSON.parse(r.stdout);
          if (Array.isArray(parsed)) return { ok: true, platform, windows: parsed };
        } catch (_e) {}
      }
      // Fallback: System Events app list
      const r2 = runCmd("osascript", ["-e", 'tell application "System Events" to get {name, unix id} of every process whose background only is false'], 5000);
      return { ok: r2.ok, platform, windows: [], raw: r2.stdout || r.stderr || "" };
    }

    // Linux: wmctrl -> hyprctl -> swaymsg
    if (hasBin("wmctrl")) {
      const r = runCmd("wmctrl", ["-lpG"], 4000);
      if (r.ok) {
        const windows = [];
        for (const line of r.stdout.split(/\r?\n/)) {
          const m = /^(0x[0-9a-f]+)\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s+\S+\s*(.*)$/i.exec(line.trim());
          if (!m) continue;
          windows.push({
            hwnd: m[1],
            desktop: Number(m[2]),
            pid: Number(m[3]),
            x: Number(m[4]),
            y: Number(m[5]),
            width: Number(m[6]),
            height: Number(m[7]),
            title: (m[8] || "").trim(),
          });
        }
        return { ok: true, platform, backend: "wmctrl", windows };
      }
    }
    if (hasBin("hyprctl")) {
      const r = runCmd("hyprctl", ["clients", "-j"], 4000);
      if (r.ok && r.stdout) {
        try {
          const arr = JSON.parse(r.stdout);
          const windows = arr.map((c) => ({
            hwnd: c.address,
            pid: Number(c.pid || 0),
            process: c.class || "",
            title: c.title || c.class || "",
            x: Array.isArray(c.at) ? c.at[0] : 0,
            y: Array.isArray(c.at) ? c.at[1] : 0,
            width: Array.isArray(c.size) ? c.size[0] : 0,
            height: Array.isArray(c.size) ? c.size[1] : 0,
          }));
          return { ok: true, platform, backend: "hyprctl", windows };
        } catch (_e) {}
      }
    }
    return { ok: true, platform, windows: [], hint: "Install wmctrl or xdotool on Linux X11 (or use Hyprland/Sway) for full window listing." };
  };

  const listProcesses = (filterRaw, limitRaw) => {
    const filter = sanitizeStr(filterRaw, 80).toLowerCase();
    const limit = Math.max(1, Math.min(100, Number(limitRaw) || 35));
    const r = runCmd("ps", ["-eo", "pid=,comm=,args="], 4000);
    if (!r.ok) return { ok: false, error: r.stderr || "ps failed", processes: [] };
    const out = [];
    for (const line of r.stdout.split(/\r?\n/)) {
      const m = /^\s*(\d+)\s+(\S+)\s*(.*)$/.exec(line);
      if (!m) continue;
      const pid = Number(m[1]);
      const name = path.basename(m[2]);
      const cmdline = (m[3] || "").trim().slice(0, 160);
      if (filter && !name.toLowerCase().includes(filter) && !cmdline.toLowerCase().includes(filter)) continue;
      out.push({ pid, name, cmdline });
      if (out.length >= limit) break;
    }
    return { ok: true, platform, count: out.length, processes: out };
  };

  const safeSpawnDetached = (bin, args) => {
    try {
      const child = spawnFn(bin, args || [], { detached: true, stdio: "ignore" });
      if (child && typeof child.on === "function") {
        child.on("error", () => {});
      }
      if (child && typeof child.unref === "function") child.unref();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  };

  const sleepSyncMs = (ms) => {
    const dur = Math.max(0, Math.min(10000, Math.round(Number(ms) || 0)));
    if (dur <= 0) return;
    try {
      if (typeof SharedArrayBuffer === "function" && typeof Atomics === "object" && typeof Atomics.wait === "function") {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, dur);
        return;
      }
    } catch (_e) {}
    const end = Date.now() + dur;
    while (Date.now() < end) {}
  };

  const buildMacHotkeyAppleScript = (comboRaw) => {
    const parts = String(comboRaw || "").split(/[+\s,]+/).filter(Boolean);
    if (parts.length === 0) return "";
    const mods = [];
    let mainKey = "";
    for (let i = 0; i < parts.length; i += 1) {
      const low = parts[i].toLowerCase();
      if (low === "cmd" || low === "command" || low === "meta" || low === "super" || low === "win") mods.push("command down");
      else if (low === "ctrl" || low === "control") mods.push("control down");
      else if (low === "alt" || low === "option" || low === "opt") mods.push("option down");
      else if (low === "shift") mods.push("shift down");
      else mainKey = parts[i];
    }
    if (!mainKey) return "";
    const keyCodes = {
      enter: 36, return: 36, tab: 48, space: 49, backspace: 51, delete: 117, del: 117,
      esc: 53, escape: 53, left: 123, right: 124, down: 125, up: 126,
      home: 115, end: 119, pageup: 116, pgup: 116, pagedown: 121, pgdn: 121,
      f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
    };
    const usingClause = mods.length > 0 ? ` using {${mods.join(", ")}}` : "";
    const lowMain = mainKey.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(keyCodes, lowMain)) {
      return `tell application "System Events" to key code ${keyCodes[lowMain]}${usingClause}`;
    }
    return `tell application "System Events" to keystroke "${escapeAppleScript(lowMain)}"${usingClause}`;
  };

  const launchTarget = (targetRaw, extraArgs, background) => {
    const target = sanitizeStr(targetRaw, 300);
    if (!target) return { ok: false, error: "target is required" };
    const bg = background !== false;
    const isUrl = /^(?:https?|steam|file):\/\//i.test(target);
    let argsArr = [];
    if (Array.isArray(extraArgs)) {
      argsArr = extraArgs.map(String);
    } else if (typeof extraArgs === "string" && extraArgs.trim()) {
      const splitTokens = extraArgs.trim().match(/(?:[^\s"]+|"[^"]*")+/g) || [];
      argsArr = splitTokens.map((t) => t.replace(/^"|"$/g, ""));
    }
    const baseBin = path.basename(target).toLowerCase();
    const isShellInterp = /^(?:sh|bash|zsh|dash|ksh|fish|osascript|python|python3|perl|ruby)$/i.test(baseBin);
    if (!isUrl && isShellInterp && argsArr.length > 0) {
      const pcCfg = readPcConfig(platform, envObj, homeDir, fsMod);
      if (!pcCfg.allowHostShell) {
        return { ok: false, error: `Launching shell/script interpreter '${baseBin}' with arguments requires allowHostShell: true in rudex_pc_config.json.` };
      }
    }

    if (platform === "darwin") {
      if (isUrl) {
        const openArgs = bg ? ["-g", target] : [target];
        const r = runCmd("open", openArgs, 6000);
        return { ok: r.ok, platform, launched: target, background: bg, command: ["open"].concat(openArgs), error: r.ok ? undefined : r.stderr };
      }
      if (target.endsWith(".app") && fsMod.existsSync(target)) {
        const openArgs = (bg ? ["-g", "-a", target] : ["-a", target]).concat(argsArr.length ? ["--args"].concat(argsArr) : []);
        const r = runCmd("open", openArgs, 6000);
        return { ok: r.ok, platform, launched: target, background: bg, command: ["open"].concat(openArgs), error: r.ok ? undefined : r.stderr };
      }
      const matches = discoverApps(target, Object.assign({ platform, homedir: homeDir, fs: fsMod, limit: 5 }, discoverOpts));
      const best = matches[0] || null;
      if (best && best.launchUri) {
        const openArgs = bg ? ["-g", best.launchUri] : [best.launchUri];
        const r = runCmd("open", openArgs, 6000);
        return { ok: r.ok, platform, matched: best.name, launched: best.launchUri, background: bg, command: ["open"].concat(openArgs) };
      }
      const appSpec = best && best.path ? best.path : target;
      const openArgs = (bg ? ["-g", "-a", appSpec] : ["-a", appSpec]).concat(argsArr.length ? ["--args"].concat(argsArr) : []);
      const r = runCmd("open", openArgs, 6000);
      return { ok: r.ok, platform, matched: best ? best.name : target, launched: appSpec, background: bg, command: ["open"].concat(openArgs), error: r.ok ? undefined : r.stderr };
    }

    // Linux
    if (isUrl) {
      const sp = safeSpawnDetached("xdg-open", [target]);
      return { ok: sp.ok, platform, launched: target, background: bg, command: ["xdg-open", target], error: sp.error };
    }
    const matches = discoverApps(target, Object.assign({ platform, homedir: homeDir, fs: fsMod, limit: 5 }, discoverOpts));
    const best = matches[0] || null;
    if (best && best.launchUri) {
      const sp = safeSpawnDetached("xdg-open", [best.launchUri]);
      return { ok: sp.ok, platform, matched: best.name, launched: best.launchUri, background: bg, command: ["xdg-open", best.launchUri], error: sp.error };
    }
    if (best && best.exec) {
      const parts = best.exec.match(/(?:[^\s"]+|"[^"]*")+/g) || [best.exec];
      const bin = parts[0].replace(/^"|"$/g, "");
      const cmdArgs = parts.slice(1).map((a) => a.replace(/^"|"$/g, "")).concat(argsArr);
      const sp = safeSpawnDetached(bin, cmdArgs);
      return { ok: sp.ok, platform, matched: best.name, launched: bin, args: cmdArgs, background: bg, error: sp.error };
    }
    const sp = safeSpawnDetached(target, argsArr);
    return { ok: sp.ok, platform, matched: target, launched: target, args: argsArr, background: bg, error: sp.error };
  };

  const handleWindows = (args) => {
    const action = sanitizeStr(args.action || "list", 40).toLowerCase();
    if (action === "list") return listWindows();
    if (action === "find_app") {
      const target = sanitizeStr(args.target || args.window || "", 120);
      const items = discoverApps(target, Object.assign({ platform, homedir: homeDir, fs: fsMod, limit: Number(args.limit) || 10 }, discoverOpts));
      return { ok: true, platform, query: target, count: items.length, apps: items, matches: items };
    }
    if (action === "launch") {
      return launchTarget(args.target || args.window || "", args.args, args.background !== false);
    }
    if (action === "processes") {
      return listProcesses(args.target || args.window || "", args.limit);
    }
    if (action === "kill_process") {
      const protectedRe = /^(?:antigravity|rudex-pc|language_server|launchd|windowserver|loginwindow|systemd|init|dbus-daemon|xorg|wayland|gnome-shell|kwin)$/i;
      const pid = Number(args.pid || 0);
      const targetName = sanitizeStr(args.target || args.window || "", 120);
      if (pid > 0) {
        if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid || pid === process.ppid) {
          return { ok: false, error: "Refused to terminate protected/invalid PID." };
        }
        const psCheck = runCmd("ps", ["-p", String(pid), "-o", "comm="], 2000);
        const procName = path.basename((psCheck.stdout || "").trim());
        if (procName && (protectedRe.test(procName) || /antigravity|language_server/i.test(procName))) {
          return { ok: false, error: `Refused to terminate protected host/system process: ${procName}` };
        }
        try {
          process.kill(pid, "SIGTERM");
          return { ok: true, platform, killedPid: pid };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err) };
        }
      }
      if (targetName) {
        if (protectedRe.test(targetName) || /antigravity|language_server|rudex-pc/i.test(targetName)) {
          return { ok: false, error: `Refused to terminate protected host/system process: ${targetName}` };
        }
        const targetLow = targetName.toLowerCase();
        const listRes = listProcesses(targetName, 50);
        const killedPids = [];
        for (const p of (listRes.processes || [])) {
          if (!p || p.pid <= 1 || p.pid === process.pid || p.pid === process.ppid) continue;
          const pNameLow = String(p.name || "").toLowerCase();
          // Match strictly on process binary name, never accidental substring in another process's cmdline!
          if (!pNameLow || !pNameLow.includes(targetLow)) continue;
          if (protectedRe.test(p.name) || /antigravity|language_server|rudex-pc/i.test(p.name)) continue;
          try { process.kill(p.pid, "SIGTERM"); killedPids.push(p.pid); } catch (_e) {}
        }
        return { ok: killedPids.length > 0, platform, target: targetName, killedPids, error: killedPids.length > 0 ? undefined : `No matching terminable process found: ${targetName}` };
      }
      return { ok: false, error: "Refused to terminate protected/invalid PID." };
    }

    const winName = sanitizeStr(args.window || args.target || "", 160);
    const hwnd = sanitizeStr(args.hwnd != null ? String(args.hwnd) : "", 40);

    if (platform === "darwin") {
      const appName = escapeAppleScript(winName);
      if (action === "focus" || action === "restore") {
        const r = runCmd("osascript", ["-e", `tell application "${appName}" to activate`], 5000);
        return { ok: r.ok, platform, action, window: winName, error: r.ok ? undefined : r.stderr };
      }
      if (action === "minimize") {
        const r = runCmd("osascript", ["-e", `tell application "System Events" to set miniaturized of window 1 of process "${appName}" to true`], 5000);
        return { ok: r.ok, platform, action, window: winName, error: r.ok ? undefined : r.stderr };
      }
      if (action === "close") {
        const r = runCmd("osascript", ["-e", `tell application "${appName}" to close front window`], 5000);
        return { ok: r.ok, platform, action, window: winName, error: r.ok ? undefined : r.stderr };
      }
      if (action === "move" || action === "maximize") {
        const x = Number(args.x || 0);
        const y = Number(args.y || 28);
        const w = Number(args.width || 1280);
        const h = Number(args.height || 800);
        const script = action === "maximize"
          ? `tell application "System Events" to tell process "${appName}" to set {position, size} of window 1 to {{0, 28}, {1440, 872}}`
          : `tell application "System Events" to tell process "${appName}" to set {position, size} of window 1 to {{${x}, ${y}}, {${w}, ${h}}}`;
        const r = runCmd("osascript", ["-e", script], 5000);
        return { ok: r.ok, platform, action, window: winName, error: r.ok ? undefined : r.stderr };
      }
      return { ok: false, error: `Unsupported window action: ${action}` };
    }

    // Linux wmctrl / xdotool
    const idArg = hwnd || winName;
    if (!idArg) return { ok: false, error: "window or hwnd is required" };
    const useIdFlag = Boolean(hwnd && /^0x[0-9a-f]+$/i.test(hwnd));
    const flag = useIdFlag ? "-i" : "";
    if (action === "focus" || action === "restore") {
      const a = useIdFlag ? ["-i", "-a", idArg] : ["-a", idArg];
      const r = runCmd("wmctrl", a, 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    if (action === "close") {
      const a = useIdFlag ? ["-i", "-c", idArg] : ["-c", idArg];
      const r = runCmd("wmctrl", a, 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    if (action === "minimize") {
      const r = hasBin("xdotool")
        ? runCmd("xdotool", useIdFlag ? ["windowminimize", idArg] : ["search", "--name", idArg, "windowminimize"], 4000)
        : runCmd("wmctrl", (flag ? [flag] : []).concat(["-r", idArg, "-b", "add,hidden"]), 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    if (action === "maximize") {
      const a = (flag ? [flag] : []).concat(["-r", idArg, "-b", "add,maximized_vert,maximized_horz"]);
      const r = runCmd("wmctrl", a, 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    if (action === "move") {
      const g = `0,${Number(args.x || 0)},${Number(args.y || 0)},${Number(args.width || -1)},${Number(args.height || -1)}`;
      const a = (flag ? [flag] : []).concat(["-r", idArg, "-e", g]);
      const r = runCmd("wmctrl", a, 4000);
      return { ok: r.ok, platform, action, target: idArg, error: r.ok ? undefined : r.stderr };
    }
    return { ok: false, error: `Unsupported window action: ${action}` };
  };

  const handleObserve = (args) => {
    const view = sanitizeStr(args.view || "uia", 30).toLowerCase();
    const targetWin = sanitizeStr(args.window || "", 120);
    const hwnd = sanitizeStr(args.hwnd != null ? String(args.hwnd) : "", 40);

    if (view === "context") {
      let clipboard = "";
      let activeWindow = "";
      if (platform === "darwin") {
        clipboard = runCmd("pbpaste", [], 2000).stdout.slice(0, 2000);
        activeWindow = runCmd("osascript", ["-e", 'tell application "System Events" to get name of first process whose frontmost is true'], 3000).stdout;
      } else {
        clipboard = readLinuxClipboard().slice(0, 2000);
        if (hasBin("xdotool")) activeWindow = runCmd("xdotool", ["getactivewindow", "getwindowname"], 2000).stdout;
      }
      return { ok: true, platform, activeWindow, clipboard };
    }

    if (view === "screenshot" || view === "crop") {
      const outFile = path.join(getPrivateShotDir(), `rudex-pc-shot-${Date.now()}.png`);
      let r;
      if (platform === "darwin") {
        const capArgs = ["-x"];
        if (hwnd && /^\d+$/.test(hwnd)) capArgs.push("-l", hwnd);
        else if (view === "crop" && args.width && args.height) capArgs.push("-R", `${Number(args.x || 0)},${Number(args.y || 0)},${Number(args.width)},${Number(args.height)}`);
        capArgs.push(outFile);
        r = runCmd("screencapture", capArgs, 8000);
      } else if (hasBin("grim")) {
        const capArgs = view === "crop" && args.width && args.height
          ? ["-g", `${Number(args.x || 0)},${Number(args.y || 0)} ${Number(args.width)}x${Number(args.height)}`, outFile]
          : [outFile];
        r = runCmd("grim", capArgs, 8000);
      } else if (hasBin("import")) {
        const capArgs = ["-window", hwnd || "root", outFile];
        r = runCmd("import", capArgs, 8000);
      } else {
        r = runCmd("scrot", [outFile], 8000);
      }
      return {
        ok: r.ok && fsMod.existsSync(outFile),
        platform,
        view,
        path: outFile,
        image_path: outFile,
        error: r.ok ? undefined : r.stderr,
      };
    }

    if (view === "ocr") {
      const shot = handleObserve(Object.assign({}, args, { view: "screenshot" }));
      if (!shot.ok) return shot;
      if (hasBin("tesseract")) {
        const lang = String(args.lang || "eng").startsWith("ru") ? "rus+eng" : "eng";
        const r = runCmd("tesseract", [shot.image_path, "stdout", "-l", lang], 10000);
        return { ok: r.ok, platform, path: shot.image_path, image_path: shot.image_path, text: r.stdout, error: r.ok ? undefined : r.stderr };
      }
      return { ok: true, platform, path: shot.image_path, image_path: shot.image_path, text: "", hint: "Install tesseract for CLI OCR, or inspect image_path directly." };
    }

    if (view === "clipboard") {
      const text = platform === "darwin"
        ? runCmd("pbpaste", [], 2000).stdout
        : readLinuxClipboard();
      return { ok: true, platform, view: "clipboard", text: text || "", text_length: (text || "").length };
    }

    if (view === "audio") {
      if (platform === "darwin") {
        const r = runCmd("osascript", ["-e", "output volume of (get volume settings) & \",\" & output muted of (get volume settings)"], 2500);
        const parts = String(r.stdout || "").split(",").map((s) => s.trim());
        const vol = parseInt(parts[0], 10);
        return { ok: r.ok, platform, view: "audio", available: r.ok, volume_percent: Number.isFinite(vol) ? vol : -1, muted: parts[1] === "true" };
      }
      if (hasBin("wpctl")) {
        const r = runCmd("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"], 2000);
        const m = /([\d.]+)/.exec(r.stdout || "");
        return { ok: r.ok, platform, view: "audio", available: r.ok, volume_percent: m ? Math.round(parseFloat(m[1]) * 100) : -1, muted: /MUTED/i.test(r.stdout || "") };
      }
      return { ok: true, platform, view: "audio", available: false, volume_percent: -1, muted: false };
    }

    if (view === "system") {
      const totalMb = Math.round(os.totalmem() / (1024 * 1024));
      const availMb = Math.round(os.freemem() / (1024 * 1024));
      return {
        ok: true,
        platform,
        view: "system",
        os: `${os.type()} ${os.release()}`,
        machine: os.hostname(),
        cpu_cores: (os.cpus() || []).length || 1,
        memory_total_mb: totalMb,
        memory_avail_mb: availMb,
        memory_load_pct: totalMb > 0 ? Math.round(((totalMb - availMb) * 100) / totalMb) : 0,
        monitors: [],
      };
    }

    if (view === "snapshot") {
      const wins = listWindows();
      const ctx = handleObserve({ view: "context" });
      return { ok: true, platform, activeWindow: ctx.activeWindow, windows: wins.windows || [] };
    }

    // Default "uia" view: macOS Accessibility tree or Linux window list
    if (platform === "darwin" && targetWin) {
      const esc = escapeAppleScript(targetWin);
      const script = `tell application "System Events" to tell process "${esc}" to get {role, name, position, size} of every UI element of window 1`;
      const r = runCmd("osascript", ["-e", script], 6000);
      return { ok: r.ok, platform, view: "uia", window: targetWin, raw: r.stdout, error: r.ok ? undefined : r.stderr };
    }
    const wins = listWindows();
    return { ok: true, platform, view: "uia", windows: wins.windows || [] };
  };

  const resolveLinuxWindowId = (args, explicitWin) => {
    const expQ = sanitizeStr(explicitWin || "", 160);
    if (expQ) {
      if (/^(?:0x[0-9a-f]+|\d+)$/i.test(expQ)) return expQ;
      if (hasBin("xdotool")) {
        const sr = runCmd("xdotool", ["search", "--onlyvisible", "--name", expQ], 3000);
        if (sr.ok && sr.stdout) {
          const firstLine = sr.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
          if (firstLine) return firstLine;
        }
      }
      return "";
    }
    const rawHwnd = args && args.hwnd != null ? String(args.hwnd).trim() : "";
    if (rawHwnd && /^(?:0x[0-9a-f]+|\d+)$/i.test(rawHwnd)) return rawHwnd;
    const query = sanitizeStr((args && args.window) || "", 160);
    if (!query || !hasBin("xdotool")) return "";
    const sr = runCmd("xdotool", ["search", "--onlyvisible", "--name", query], 3000);
    if (sr.ok && sr.stdout) {
      const firstLine = sr.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (firstLine) return firstLine;
    }
    return "";
  };

  const handleRun = (args) => {
    const steps = parseDslScript(args.script || "");
    if (steps.length === 0) return { ok: false, error: "Empty script" };
    const bg = args.background !== false;
    const isWayland = platform === "linux" && String((envObj && envObj.XDG_SESSION_TYPE) || "").toLowerCase() === "wayland";
    let boundWinId = platform === "linux" ? resolveLinuxWindowId(args, "") : "";
    let boundWinName = sanitizeStr(args.window || "", 160);
    if (!bg && (boundWinName || (args && args.hwnd))) {
      handleWindows({ action: "focus", window: boundWinName, hwnd: args.hwnd });
    }
    const results = [];

    for (let i = 0; i < steps.length; i += 1) {
      const st = steps[i];
      if (st.op === "open" || st.op === "launch") {
        const target = st.args[0] || "";
        const extra = st.args.slice(1);
        results.push(Object.assign({ step: i + 1, op: st.op }, launchTarget(target, extra, bg)));
      } else if (st.op === "goto" || st.op === "new_tab") {
        results.push(Object.assign({ step: i + 1, op: st.op }, launchTarget(st.args.join(" "), [], bg)));
      } else if (st.op === "switch" || st.op === "focus") {
        const wq = st.args.join(" ");
        boundWinName = wq;
        if (bg) {
          if (platform === "linux") boundWinId = resolveLinuxWindowId(args, wq);
          results.push({ step: i + 1, op: st.op, ok: true, background: true, background_bound: true, window: wq, windowId: boundWinId || undefined });
        } else {
          results.push(Object.assign({ step: i + 1, op: st.op }, handleWindows({ action: "focus", window: wq })));
        }
      } else if (st.op === "type" || st.op === "keys") {
        const text = st.args[0] || "";
        const sendEnter = st.args.slice(1).some((x) => x.toLowerCase() === "enter");
        if (platform === "darwin") {
          if (bg) {
            results.push({ step: i + 1, op: st.op, ok: false, background: true, error: "Background mode refused global macOS System Events keystroke (would type into user's active app). Pass background: false for foreground typing." });
          } else if (/[^\x20-\x7e]/.test(text)) {
            // Non-ASCII (e.g. Cyrillic) is dropped by AppleScript keystroke — paste cleanly via pbcopy + Cmd+V
            const prevClip = runCmd("pbpaste", [], 1500);
            try {
              execSyncFn("pbcopy", [], { input: text, encoding: "utf8", timeout: 2500, stdio: ["pipe", "ignore", "pipe"] });
              const r = runCmd("osascript", ["-e", 'tell application "System Events" to keystroke "v" using {command down}' + (sendEnter ? '\ntell application "System Events" to key code 36' : "")], 5000);
              results.push({ step: i + 1, op: st.op, ok: r.ok, method: "pbcopy+cmd-v", error: r.ok ? undefined : r.stderr });
            } catch (err) {
              results.push({ step: i + 1, op: st.op, ok: false, error: err && err.message ? err.message : String(err) });
            } finally {
              if (prevClip.ok) {
                try { execSyncFn("pbcopy", [], { input: prevClip.stdout, encoding: "utf8", timeout: 1500, stdio: ["pipe", "ignore", "pipe"] }); } catch (_e) {}
              }
            }
          } else {
            const r = runCmd("osascript", ["-e", `tell application "System Events" to keystroke "${escapeAppleScript(text)}"` + (sendEnter ? "\ntell application \"System Events\" to key code 36" : "")], 5000);
            results.push({ step: i + 1, op: st.op, ok: r.ok, error: r.ok ? undefined : r.stderr });
          }
        } else {
          if (bg) {
            if (isWayland || !hasBin("xdotool") || !boundWinId) {
              results.push({ step: i + 1, op: st.op, ok: false, background: true, error: isWayland ? "Background targeted typing is unavailable on Wayland; pass background: false if foreground typing is acceptable." : "Background mode requires a target X11 window (pass window/hwnd or switch \"App\") with xdotool, or pass background: false." });
            } else {
              const r = runCmd("xdotool", ["type", "--window", boundWinId, "--clearmodifiers", text], 5000);
              if (r.ok && sendEnter) runCmd("xdotool", ["key", "--window", boundWinId, "Return"], 3000);
              results.push({ step: i + 1, op: st.op, ok: r.ok, background: true, windowId: boundWinId, error: r.ok ? undefined : r.stderr });
            }
          } else {
            const useWtype = hasBin("wtype");
            const r = useWtype
              ? runCmd("wtype", [text], 5000)
              : runCmd("xdotool", ["type", "--clearmodifiers", text], 5000);
            if (r.ok && sendEnter) {
              if (useWtype) runCmd("wtype", ["-k", "Return"], 3000);
              else if (hasBin("xdotool")) runCmd("xdotool", ["key", "Return"], 3000);
            }
            results.push({ step: i + 1, op: st.op, ok: r.ok, error: r.ok ? undefined : r.stderr });
          }
        }
      } else if (st.op === "hotkey" || st.op === "key") {
        const combo = st.args.join("+");
        if (platform === "darwin") {
          if (bg) {
            results.push({ step: i + 1, op: st.op, ok: false, background: true, combo, error: "Background mode refused global macOS System Events hotkey (would hit user's active app). Pass background: false for foreground hotkeys." });
          } else {
            const script = buildMacHotkeyAppleScript(combo);
            const r = script
              ? runCmd("osascript", ["-e", script], 4000)
              : { ok: false, stderr: `Invalid hotkey: ${combo}` };
            results.push({ step: i + 1, op: st.op, ok: r.ok, combo, script, error: r.ok ? undefined : r.stderr });
          }
        } else {
          const normCombo = combo.replace(/Ctrl/gi, "ctrl").replace(/Alt/gi, "alt").replace(/Shift/gi, "shift");
          if (bg) {
            if (isWayland || !hasBin("xdotool") || !boundWinId) {
              results.push({ step: i + 1, op: st.op, ok: false, background: true, combo, error: isWayland ? "Background targeted hotkey is unavailable on Wayland; pass background: false." : "Background mode requires a bound X11 window (pass window/hwnd or switch \"App\") with xdotool, or pass background: false." });
            } else {
              const r = runCmd("xdotool", ["key", "--window", boundWinId, normCombo], 4000);
              results.push({ step: i + 1, op: st.op, ok: r.ok, background: true, windowId: boundWinId, combo, error: r.ok ? undefined : r.stderr });
            }
          } else {
            const r = runCmd("xdotool", ["key", normCombo], 4000);
            results.push({ step: i + 1, op: st.op, ok: r.ok, combo, error: r.ok ? undefined : r.stderr });
          }
        }
      } else if (st.op === "click" || st.op === "double_click" || st.op === "right_click") {
        const x = Number(st.args[0] || 0);
        const y = Number(st.args[1] || 0);
        if (platform === "darwin") {
          if (bg) {
            results.push({ step: i + 1, op: st.op, ok: false, background: true, x, y, error: "Background mode refused physical cursor click on macOS (cliclick moves mouse). Pass background: false for foreground clicks." });
          } else {
            const r = hasBin("cliclick")
              ? runCmd("cliclick", [st.op === "double_click" ? `dc:${x},${y}` : (st.op === "right_click" ? `rc:${x},${y}` : `c:${x},${y}`)], 4000)
              : { ok: false, stderr: "Install cliclick (`brew install cliclick`) for coordinate clicks on macOS, or use chrome-devtools / AppleScript." };
            results.push({ step: i + 1, op: st.op, ok: r.ok, x, y, error: r.ok ? undefined : r.stderr });
          }
        } else {
          const btn = st.op === "right_click" ? "3" : "1";
          if (bg) {
            results.push({
              step: i + 1,
              op: st.op,
              ok: false,
              background: true,
              x,
              y,
              error: isWayland
                ? "Background targeted clicks are unavailable on Wayland; pass background: false."
                : "Background coordinate clicks (x,y) are unsupported on Linux X11 xdotool without moving the physical mouse cursor. Pass background: false for foreground coordinate clicks.",
            });
          } else {
            const xArgs = ["mousemove", String(x), String(y), "click"].concat(st.op === "double_click" ? ["--repeat", "2", btn] : [btn]);
            const r = runCmd("xdotool", xArgs, 4000);
            results.push({ step: i + 1, op: st.op, ok: r.ok, x, y, error: r.ok ? undefined : r.stderr });
          }
        }
      } else if (st.op === "media") {
        const sub = String(st.args[0] || "play").toLowerCase();
        if (platform === "darwin") {
          const keyMap = { play: "playpause", pause: "playpause", next: "next track", prev: "previous track" };
          const r = runCmd("osascript", ["-e", `tell application "Music" to ${keyMap[sub] || "playpause"}`], 3000);
          results.push({ step: i + 1, op: st.op, ok: r.ok, media: sub });
        } else {
          const map = { play: "play-pause", pause: "play-pause", next: "next", prev: "previous" };
          const r = runCmd("playerctl", [map[sub] || "play-pause"], 3000);
          results.push({ step: i + 1, op: st.op, ok: r.ok, media: sub, error: r.ok ? undefined : r.stderr });
        }
      } else if (st.op === "wait" || st.op === "wait_window" || st.op === "wait_win" || st.op === "wait_settle") {
        const firstArg = st.args[0] || "";
        const isNumericWait = st.op === "wait_settle" || !firstArg || /^\d+$/.test(firstArg);
        if (isNumericWait) {
          const waitMs = Math.max(0, Math.min(10000, Number(firstArg) || 150));
          sleepSyncMs(waitMs);
          results.push({ step: i + 1, op: st.op, ok: true, waitedMs: waitMs });
        } else {
          const qLow = firstArg.toLowerCase();
          const timeoutMs = Math.max(100, Math.min(10000, Number(st.args[1]) || 4000));
          const deadline = Date.now() + timeoutMs;
          let matchedWin = null;
          while (Date.now() <= deadline) {
            const wl = listWindows();
            const arr = (wl && Array.isArray(wl.windows)) ? wl.windows : [];
            matchedWin = arr.find((w) =>
              String(w.title || "").toLowerCase().includes(qLow) ||
              String(w.process || "").toLowerCase().includes(qLow)
            ) || null;
            if (matchedWin) break;
            if (Date.now() + 120 > deadline) break;
            sleepSyncMs(120);
          }
          results.push({
            step: i + 1,
            op: st.op,
            ok: Boolean(matchedWin),
            query: firstArg,
            window: matchedWin || undefined,
            error: matchedWin ? undefined : `Window did not appear within ${timeoutMs}ms: ${firstArg}`,
          });
        }
      } else {
        results.push({ step: i + 1, op: st.op, ok: false, error: `Unsupported DSL op on ${platform}: ${st.op}` });
      }
    }

    const out = {
      ok: results.every((r) => r.ok !== false),
      platform,
      background: bg,
      stepsExecuted: results.length,
      results,
    };
    const afterView = sanitizeStr(args.after || "", 30).toLowerCase();
    if (afterView && afterView !== "none") {
      const mappedView = afterView === "observe" || afterView === "diff" ? "uia" : afterView;
      out.after = handleObserve({ view: mappedView, window: args.window, hwnd: args.hwnd });
    }
    return out;
  };

  const handlePaint = (args) => {
    const action = sanitizeStr(args.action || "draw", 30).toLowerCase();
    if (action === "status") {
      return { ok: true, platform, mode: "background", engine: "pure-node-png", backgroundOnly: true };
    }
    const commands = Array.isArray(args.commands) ? args.commands : [];
    if ((action === "paint" || action === "preview") && args.image_path && commands.length === 0) {
      return {
        ok: false,
        platform,
        action,
        error: "Reference image painterly compilation (image_path) is only available on Windows MS Paint engine; on macOS/Linux pass vector `commands` with action: \"draw\".",
      };
    }
    const width = Math.max(64, Math.min(2560, Number(args.width) || 800));
    const height = Math.max(64, Math.min(2560, Number(args.height) || 600));
    const pngBuf = renderPureNodePng(width, height, commands, args.background || "#ffffff");

    const outDir = args.output_path
      ? path.dirname(String(args.output_path))
      : path.join(homeDir, "Pictures", "RudexPaint");
    try { fsMod.mkdirSync(outDir, { recursive: true }); } catch (_e) {}
    const outPath = args.output_path
      ? String(args.output_path)
      : path.join(outDir, `rudex-paint-${Date.now()}.png`);
    fsMod.writeFileSync(outPath, pngBuf);

    let opened = false;
    if (args.open_in_paint === true) {
      if (platform === "darwin") {
        const r = runCmd("open", ["-g", "-a", "Preview", outPath], 5000);
        opened = r.ok;
      } else {
        const sp = safeSpawnDetached("xdg-open", [outPath]);
        opened = sp.ok;
      }
    }
    return {
      ok: true,
      platform,
      mode: "background",
      action,
      width,
      height,
      bytes: pngBuf.length,
      commandsRendered: commands.length,
      path: outPath,
      image_path: outPath,
      opened_in_background: opened,
    };
  };

  const getToolsSchema = () => [
    {
      name: "desktop_run",
      description: "Execute a background-first desktop automation script (open/launch apps, URLs, switch windows, type, hotkeys, media) on macOS & Linux without stealing mouse focus.",
      inputSchema: {
        type: "object",
        properties: {
          script: { type: "string", description: "Semicolon-separated commands (e.g. 'open \"Prism Launcher\"', 'goto \"https://youtube.com\"')." },
          window: { type: "string", description: "Optional window title/name to bind for targeted background actions on Linux X11." },
          hwnd: { type: "string", description: "Optional window ID to bind for targeted background actions." },
          background: { type: "boolean", description: "Run in background without stealing mouse/focus (default true)." },
          after: { type: "string", description: "Optional post-action observation view." },
        },
        required: ["script"],
      },
    },
    {
      name: "desktop_observe",
      description: "Inspect desktop windows, Accessibility elements, clipboard context, or capture background window screenshots on macOS & Linux.",
      inputSchema: {
        type: "object",
        properties: {
          view: { type: "string", enum: ["uia", "ocr", "screenshot", "crop", "context", "snapshot", "clipboard", "audio", "system"] },
          window: { type: "string" },
          hwnd: { type: "string" },
          lang: { type: "string" },
          x: { type: "number" },
          y: { type: "number" },
          width: { type: "number" },
          height: { type: "number" },
        },
      },
    },
    {
      name: "desktop_windows",
      description: "Smart app & game launcher (macOS .app / Linux .desktop / Steam) and background window & process manager.",
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["list", "find_app", "launch", "processes", "kill_process", "focus", "minimize", "maximize", "restore", "close", "move"] },
          target: { type: "string" },
          window: { type: "string" },
          hwnd: { type: "string" },
          pid: { type: "number" },
          args: { description: "Optional launch arguments (array of strings or command-line string)." },
          limit: { type: "number" },
          x: { type: "number" },
          y: { type: "number" },
          width: { type: "number" },
          height: { type: "number" },
          background: { type: "boolean" },
        },
        required: ["action"],
      },
    },
    {
      name: "desktop_paint",
      description: "Render vector/painterly artwork off-screen to a crisp PNG in the background without moving the user's mouse.",
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["draw", "paint", "status", "clear"] },
          width: { type: "number" },
          height: { type: "number" },
          background: { type: "string" },
          output_path: { type: "string" },
          open_in_paint: { type: "boolean" },
          commands: { type: "array", items: { type: "object" } },
        },
      },
    },
  ];

  const executeTool = (name, argsObj) => {
    const cfg = readPcConfig(platform, envObj, homeDir, fsMod);
    if (!cfg.enabled) {
      return { ok: false, error: "Управление ПК (Rudex PC) отключено в настройках Rudex → Управление ПК." };
    }
    const a = argsObj && typeof argsObj === "object" ? argsObj : {};
    if (name === "desktop_windows") return handleWindows(a);
    if (name === "desktop_observe") return handleObserve(a);
    if (name === "desktop_run") return handleRun(a);
    if (name === "desktop_paint") return handlePaint(a);
    return { ok: false, error: `Unknown tool: ${name}` };
  };

  const handleMcpRequest = (msg) => {
    if (!msg || typeof msg !== "object") return null;
    const id = msg.id;
    const method = String(msg.method || "");
    if (id === undefined || (id === null && method.startsWith("notifications/"))) {
      return null;
    }
    if (method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: (msg.params && msg.params.protocolVersion) || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION, platform },
          instructions: `Rudex PC Desktop Automation (${platform}, Background-First). Use for desktop apps/games, OS windows/processes/clipboard/audio, off-screen canvas drawing, AND live verification/E2E testing of local desktop GUI apps. Keep background:true by default.`,
        },
      };
    }
    if (method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }
    if (method === "tools/list") {
      return { jsonrpc: "2.0", id, result: { tools: getToolsSchema() } };
    }
    if (method === "tools/call") {
      const p = msg.params && typeof msg.params === "object" ? msg.params : {};
      const res = executeTool(String(p.name || ""), p.arguments || {});
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(res) }],
          isError: res && res.ok === false,
        },
      };
    }
    if (id !== undefined) {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      };
    }
    return null;
  };

  return {
    platform,
    discoverApps: (q, extra) => discoverApps(q, Object.assign({ platform, homedir: homeDir, fs: fsMod }, discoverOpts, extra)),
    executeTool,
    handleMcpRequest,
    getToolsSchema,
  };
}

function startStdioMcpServer() {
  const engine = createEngine();
  let buffer = Buffer.alloc(0);
  let useContentLengthFraming = false;

  const writeMsg = (obj) => {
    const json = JSON.stringify(obj);
    if (useContentLengthFraming) {
      const len = Buffer.byteLength(json, "utf8");
      process.stdout.write(`Content-Length: ${len}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  };

  const processPayload = (rawStr) => {
    const trimmed = String(rawStr || "").trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      const reply = engine.handleMcpRequest(msg);
      if (reply) writeMsg(reply);
    } catch (err) {
      writeMsg({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: err && err.message ? err.message : "Parse error" },
      });
    }
  };

  process.stdin.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8")]);
    while (buffer.length > 0) {
      let lead = 0;
      while (lead < buffer.length && (buffer[lead] === 13 || buffer[lead] === 10)) lead += 1;
      if (lead > 0) {
        buffer = buffer.subarray(lead);
        if (buffer.length === 0) break;
      }
      const headStr = buffer.toString("utf8", 0, Math.min(buffer.length, 64));
      if (/^(?:Content-Length|Content-Type):/i.test(headStr)) {
        useContentLengthFraming = true;
        let sepIdx = buffer.indexOf("\r\n\r\n");
        let sepLen = 4;
        const lfSep = buffer.indexOf("\n\n");
        if (lfSep >= 0 && (sepIdx < 0 || lfSep < sepIdx)) {
          sepIdx = lfSep;
          sepLen = 2;
        }
        if (sepIdx < 0) {
          if (buffer.length > 65536) buffer = Buffer.alloc(0);
          break;
        }
        const hdr = buffer.toString("utf8", 0, sepIdx);
        const m = /Content-Length:\s*(\d+)/i.exec(hdr);
        if (!m) { buffer = buffer.subarray(sepIdx + sepLen); continue; }
        const bodyLen = parseInt(m[1], 10);
        if (!Number.isFinite(bodyLen) || bodyLen <= 0 || bodyLen > 16 * 1024 * 1024) {
          buffer = buffer.subarray(sepIdx + sepLen);
          continue;
        }
        const total = sepIdx + sepLen + bodyLen;
        if (buffer.length < total) break;
        const body = buffer.toString("utf8", sepIdx + sepLen, total);
        buffer = buffer.subarray(total);
        processPayload(body);
      } else {
        const nlIdx = buffer.indexOf("\n");
        if (nlIdx < 0) break;
        const line = buffer.toString("utf8", 0, nlIdx);
        buffer = buffer.subarray(nlIdx + 1);
        processPayload(line);
      }
    }
  });
  process.stdin.on("end", () => {
    process.exit(0);
  });
}

if (require.main === module) {
  startStdioMcpServer();
}

module.exports = {
  SERVER_NAME,
  SERVER_VERSION,
  APP_ALIASES,
  parseDesktopEntry,
  parseSteamAcf,
  expandSearchQueries,
  scoreAppMatch,
  discoverApps,
  parseDslScript,
  normalizeColor,
  renderPureNodePng,
  readPcConfig,
  createEngine,
};
