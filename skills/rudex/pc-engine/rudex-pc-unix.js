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

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngToRgba(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) throw new Error("Invalid PNG buffer");
  if (buf[0] !== 137 || buf[1] !== 80 || buf[2] !== 78 || buf[3] !== 71) throw new Error("Not a PNG file");
  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idatParts = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd > buf.length) break;
    if (type === "IHDR" && len >= 13) {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf[dataStart + 8];
      colorType = buf[dataStart + 9];
    } else if (type === "IDAT") {
      idatParts.push(buf.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    off = dataEnd + 4;
  }
  if (!width || !height || bitDepth !== 8) throw new Error(`Unsupported PNG format (${width}x${height}, depth=${bitDepth}, type=${colorType})`);
  const bpp = colorType === 6 ? 4 : (colorType === 2 ? 3 : (colorType === 4 ? 2 : (colorType === 0 ? 1 : 0)));
  if (!bpp) throw new Error(`Unsupported PNG colorType=${colorType}`);
  const inflated = zlib.inflateSync(Buffer.concat(idatParts));
  const stride = width * bpp;
  const recon = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowIn = y * (stride + 1);
    const filter = inflated[rowIn];
    const rowOut = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const rawByte = inflated[rowIn + 1 + x];
      const a = x >= bpp ? recon[rowOut + x - bpp] : 0;
      const b = y > 0 ? recon[rowOut - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? recon[rowOut - stride + x - bpp] : 0;
      let val = rawByte;
      if (filter === 1) val = (rawByte + a) & 0xff;
      else if (filter === 2) val = (rawByte + b) & 0xff;
      else if (filter === 3) val = (rawByte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (rawByte + paethPredictor(a, b, c)) & 0xff;
      recon[rowOut + x] = val;
    }
  }
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const di = i * 4;
    if (colorType === 6) {
      rgba[di] = recon[di];
      rgba[di + 1] = recon[di + 1];
      rgba[di + 2] = recon[di + 2];
      rgba[di + 3] = recon[di + 3];
    } else if (colorType === 2) {
      const si = i * 3;
      rgba[di] = recon[si];
      rgba[di + 1] = recon[si + 1];
      rgba[di + 2] = recon[si + 2];
      rgba[di + 3] = 255;
    } else if (colorType === 4) {
      const si = i * 2;
      rgba[di] = recon[si];
      rgba[di + 1] = recon[si];
      rgba[di + 2] = recon[si];
      rgba[di + 3] = recon[si + 1];
    } else {
      const v = recon[i];
      rgba[di] = v;
      rgba[di + 1] = v;
      rgba[di + 2] = v;
      rgba[di + 3] = 255;
    }
  }
  return { width, height, rgba };
}

function smoothStep01Js(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

function compositeRgbaLayerJs(baseRgba, bw, bh, overRgba, ow, oh, cfg) {
  const o = cfg && typeof cfg === "object" ? cfg : {};
  const blend = String(o.blend_mode || o.blend || "normal").trim().toLowerCase();
  const opacity = Math.max(0, Math.min(100, o.opacity !== undefined ? Number(o.opacity) : 100)) / 100;
  if (opacity <= 0.0001) return;

  const dstX = Math.round(Number(o.x) || 0);
  const dstY = Math.round(Number(o.y) || 0);
  const dstW = Math.max(1, Math.round(Number(o.width) || bw));
  const dstH = Math.max(1, Math.round(Number(o.height) || bh));

  let hasRegion = false;
  let rx = 0;
  let ry = 0;
  let rw = bw;
  let rh = bh;
  if (Array.isArray(o.region) && o.region.length >= 4) {
    const v0 = Number(o.region[0]);
    const v1 = Number(o.region[1]);
    const v2 = Number(o.region[2]);
    const v3 = Number(o.region[3]);
    if (Number.isFinite(v0) && Number.isFinite(v1) && Number.isFinite(v2) && Number.isFinite(v3) && v2 > 0 && v3 > 0) {
      const norm = v0 >= 0 && v1 >= 0 && v0 <= 1.05 && v1 <= 1.05 && v2 <= 1.05 && v3 <= 1.05;
      rx = norm ? v0 * bw : v0;
      ry = norm ? v1 * bh : v1;
      rw = norm ? v2 * bw : v2;
      rh = norm ? v3 * bh : v3;
      if (rw > 1 && rh > 1) hasRegion = true;
    }
  }

  const feather = Math.max(0, o.feather !== undefined ? Number(o.feather) : (hasRegion ? 18 : 0));
  const maskShape = String(o.mask_shape || "rounded").trim().toLowerCase();
  const rcx = rx + rw * 0.5;
  const rcy = ry + rh * 0.5;
  const halfW = Math.max(1, rw * 0.5);
  const halfH = Math.max(1, rh * 0.5);
  const cornerR = Math.min(Math.min(halfW, halfH) * 0.38, Math.max(10, feather * 1.4));

  const yMin = hasRegion ? Math.max(0, Math.floor(ry - feather - 2)) : Math.max(0, dstY);
  const yMax = hasRegion ? Math.min(bh - 1, Math.ceil(ry + rh + feather + 2)) : Math.min(bh - 1, dstY + dstH - 1);
  const xMin = hasRegion ? Math.max(0, Math.floor(rx - feather - 2)) : Math.max(0, dstX);
  const xMax = hasRegion ? Math.min(bw - 1, Math.ceil(rx + rw + feather + 2)) : Math.min(bw - 1, dstX + dstW - 1);

  for (let y = yMin; y <= yMax; y += 1) {
    const ly = y - dstY;
    if (ly < 0 || ly >= dstH) continue;
    const syF = ((ly + 0.5) * oh) / dstH - 0.5;
    const sy0 = Math.max(0, Math.min(oh - 1, Math.floor(syF)));
    const sy1 = Math.max(0, Math.min(oh - 1, sy0 + 1));
    const fy = Math.max(0, Math.min(1, syF - sy0));

    for (let x = xMin; x <= xMax; x += 1) {
      const lx = x - dstX;
      if (lx < 0 || lx >= dstW) continue;
      let mask = 1;
      if (hasRegion) {
        if (maskShape === "ellipse" || maskShape === "oval" || maskShape === "circle") {
          const dx = (x + 0.5 - rcx) / halfW;
          const dy = (y + 0.5 - rcy) / halfH;
          const dist = Math.hypot(dx, dy);
          const normF = feather > 0 ? (feather / Math.max(1, Math.min(halfW, halfH))) : 0;
          mask = normF <= 0.0001 ? (dist <= 1 ? 1 : 0) : smoothStep01Js((1 - dist) / normF);
        } else if (maskShape === "rect" || maskShape === "box") {
          const dIn = Math.min(Math.min(x - rx, (rx + rw) - x), Math.min(y - ry, (ry + rh) - y));
          mask = feather <= 0.0001 ? (dIn >= 0 ? 1 : 0) : smoothStep01Js(dIn / feather);
        } else {
          const qx = Math.abs(x + 0.5 - rcx) - (halfW - cornerR);
          const qy = Math.abs(y + 0.5 - rcy) - (halfH - cornerR);
          const outD = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
          const inD = Math.min(Math.max(qx, qy), 0);
          const sdf = outD + inD - cornerR;
          mask = feather <= 0.0001 ? (sdf <= 0 ? 1 : 0) : smoothStep01Js((-sdf) / feather);
        }
        if (mask <= 0.0001) continue;
      }

      const sxF = ((lx + 0.5) * ow) / dstW - 0.5;
      const sx0 = Math.max(0, Math.min(ow - 1, Math.floor(sxF)));
      const sx1 = Math.max(0, Math.min(ow - 1, sx0 + 1));
      const fx = Math.max(0, Math.min(1, sxF - sx0));

      const i00 = (sy0 * ow + sx0) * 4;
      const i10 = (sy0 * ow + sx1) * 4;
      const i01 = (sy1 * ow + sx0) * 4;
      const i11 = (sy1 * ow + sx1) * 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const orr = overRgba[i00] * w00 + overRgba[i10] * w10 + overRgba[i01] * w01 + overRgba[i11] * w11;
      const og = overRgba[i00 + 1] * w00 + overRgba[i10 + 1] * w10 + overRgba[i01 + 1] * w01 + overRgba[i11 + 1] * w11;
      const ob = overRgba[i00 + 2] * w00 + overRgba[i10 + 2] * w10 + overRgba[i01 + 2] * w01 + overRgba[i11 + 2] * w11;
      const oaRaw = overRgba[i00 + 3] * w00 + overRgba[i10 + 3] * w10 + overRgba[i01 + 3] * w01 + overRgba[i11 + 3] * w11;
      const oa = (oaRaw / 255) * opacity * mask;
      if (oa <= 0.0001) continue;

      const bo = (y * bw + x) * 4;
      const br = baseRgba[bo];
      const bg = baseRgba[bo + 1];
      const bb = baseRgba[bo + 2];

      let rr = orr;
      let rg = og;
      let rb = ob;
      if (blend === "multiply" || blend === "mul") {
        rr = (br * orr) / 255;
        rg = (bg * og) / 255;
        rb = (bb * ob) / 255;
      } else if (blend === "darken" || blend === "min") {
        rr = Math.min(br, orr);
        rg = Math.min(bg, og);
        rb = Math.min(bb, ob);
      } else if (blend === "screen" || blend === "lighten") {
        rr = 255 - ((255 - br) * (255 - orr)) / 255;
        rg = 255 - ((255 - bg) * (255 - og)) / 255;
        rb = 255 - ((255 - bb) * (255 - ob)) / 255;
      }

      const inv = 1 - oa;
      baseRgba[bo] = Math.max(0, Math.min(255, Math.round(br * inv + rr * oa)));
      baseRgba[bo + 1] = Math.max(0, Math.min(255, Math.round(bg * inv + rg * oa)));
      baseRgba[bo + 2] = Math.max(0, Math.min(255, Math.round(bb * inv + rb * oa)));
      baseRgba[bo + 3] = 255;
    }
  }
}

function subdivideCatmullRomJs(rawPts, closed, tension) {
  const clean = [];
  for (let i = 0; i < (rawPts || []).length; i += 1) {
    const p = Array.isArray(rawPts[i]) ? [Number(rawPts[i][0]) || 0, Number(rawPts[i][1]) || 0] : [Number(rawPts[i] && rawPts[i].x) || 0, Number(rawPts[i] && rawPts[i].y) || 0];
    if (clean.length === 0 || Math.hypot(p[0] - clean[clean.length - 1][0], p[1] - clean[clean.length - 1][1]) >= 0.25) {
      clean.push(p);
    }
  }
  if (clean.length <= 2) return clean;
  const out = [];
  const n = clean.length;
  const segCount = closed ? n : n - 1;
  const tau = Math.max(0.1, Math.min(1, Number(tension) || 0.48));
  for (let i = 0; i < segCount; i += 1) {
    const p0 = closed ? clean[(i - 1 + n) % n] : clean[Math.max(0, i - 1)];
    const p1 = clean[i];
    const p2 = clean[(i + 1) % n];
    const p3 = closed ? clean[(i + 2) % n] : clean[Math.min(n - 1, i + 2)];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.min(32, Math.ceil(segLen / 3)));
    const sMax = i === segCount - 1 && !closed ? steps : steps - 1;
    for (let s = 0; s <= sMax; s += 1) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const m1x = tau * (p2[0] - p0[0]);
      const m1y = tau * (p2[1] - p0[1]);
      const m2x = tau * (p3[0] - p1[0]);
      const m2y = tau * (p3[1] - p1[1]);
      out.push([
        (2 * t3 - 3 * t2 + 1) * p1[0] + (t3 - 2 * t2 + t) * m1x + (-2 * t3 + 3 * t2) * p2[0] + (t3 - t2) * m2x,
        (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1y + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2y,
      ]);
    }
  }
  return out;
}

function parseSvgPathSubpathsJs(dStr) {
  const subpaths = [];
  if (typeof dStr !== "string" || !dStr.trim()) return subpaths;
  const tokens = dStr.match(/[a-zA-Z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
  if (!tokens || tokens.length === 0) return subpaths;
  let idx = 0;
  let cmd = "M";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lcx = 0;
  let lcy = 0;
  let prevCmd = "";
  let cur = null;
  const ensureSub = () => {
    if (!cur) {
      cur = { points: [[cx, cy]], closed: false };
      subpaths.push(cur);
    }
  };
  const sampleCubic = (x0, y0, x1, y1, x2, y2, x3, y3) => {
    const steps = Math.max(6, Math.min(28, Math.ceil((Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2)) / 4)));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const mt = 1 - t;
      cur.points.push([
        mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3,
        mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3,
      ]);
    }
  };
  while (idx < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[idx])) cmd = tokens[idx++];
    if (cmd === "Z" || cmd === "z") {
      if (cur) cur.closed = true;
      cx = sx;
      cy = sy;
      cur = null;
      prevCmd = cmd;
      continue;
    }
    const rel = cmd >= "a" && cmd <= "z";
    const up = cmd.toUpperCase();
    if (up === "M") {
      if (idx + 1 >= tokens.length) break;
      cx = Number(tokens[idx++]) + (rel ? cx : 0);
      cy = Number(tokens[idx++]) + (rel ? cy : 0);
      sx = cx;
      sy = cy;
      cur = { points: [[cx, cy]], closed: false };
      subpaths.push(cur);
      prevCmd = cmd;
      cmd = rel ? "l" : "L";
    } else if (up === "L") {
      if (idx + 1 >= tokens.length) break;
      cx = Number(tokens[idx++]) + (rel ? cx : 0);
      cy = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      cur.points.push([cx, cy]);
      prevCmd = cmd;
    } else if (up === "H") {
      if (idx >= tokens.length) break;
      cx = Number(tokens[idx++]) + (rel ? cx : 0);
      ensureSub();
      cur.points.push([cx, cy]);
      prevCmd = cmd;
    } else if (up === "V") {
      if (idx >= tokens.length) break;
      cy = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      cur.points.push([cx, cy]);
      prevCmd = cmd;
    } else if (up === "C") {
      if (idx + 5 >= tokens.length) break;
      const x1 = Number(tokens[idx++]) + (rel ? cx : 0);
      const y1 = Number(tokens[idx++]) + (rel ? cy : 0);
      const x2 = Number(tokens[idx++]) + (rel ? cx : 0);
      const y2 = Number(tokens[idx++]) + (rel ? cy : 0);
      const x = Number(tokens[idx++]) + (rel ? cx : 0);
      const y = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      sampleCubic(cx, cy, x1, y1, x2, y2, x, y);
      lcx = x2;
      lcy = y2;
      cx = x;
      cy = y;
      prevCmd = cmd;
    } else if (up === "S") {
      if (idx + 3 >= tokens.length) break;
      const pu = prevCmd.toUpperCase();
      const x1 = pu === "C" || pu === "S" ? 2 * cx - lcx : cx;
      const y1 = pu === "C" || pu === "S" ? 2 * cy - lcy : cy;
      const x2 = Number(tokens[idx++]) + (rel ? cx : 0);
      const y2 = Number(tokens[idx++]) + (rel ? cy : 0);
      const x = Number(tokens[idx++]) + (rel ? cx : 0);
      const y = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      sampleCubic(cx, cy, x1, y1, x2, y2, x, y);
      lcx = x2;
      lcy = y2;
      cx = x;
      cy = y;
      prevCmd = cmd;
    } else if (up === "Q" || up === "T") {
      let qx = cx;
      let qy = cy;
      if (up === "Q") {
        if (idx + 3 >= tokens.length) break;
        qx = Number(tokens[idx++]) + (rel ? cx : 0);
        qy = Number(tokens[idx++]) + (rel ? cy : 0);
      } else {
        if (idx + 1 >= tokens.length) break;
        const pu = prevCmd.toUpperCase();
        qx = pu === "Q" || pu === "T" ? 2 * cx - lcx : cx;
        qy = pu === "Q" || pu === "T" ? 2 * cy - lcy : cy;
      }
      const x = Number(tokens[idx++]) + (rel ? cx : 0);
      const y = Number(tokens[idx++]) + (rel ? cy : 0);
      ensureSub();
      sampleCubic(cx, cy, cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), x, y);
      lcx = qx;
      lcy = qy;
      cx = x;
      cy = y;
      prevCmd = cmd;
    } else {
      idx += 1;
    }
  }
  return subpaths;
}

function renderPureNodePng(widthRaw, heightRaw, commands, defaultBg, finishMode, baseImage) {
  const hasBase = Boolean(baseImage && baseImage.rgba && baseImage.width > 0 && baseImage.height > 0);
  const width = hasBase ? baseImage.width : Math.max(16, Math.min(2560, Math.round(Number(widthRaw) || 800)));
  const height = hasBase ? baseImage.height : Math.max(16, Math.min(2560, Math.round(Number(heightRaw) || 600)));
  const rgba = hasBase ? Buffer.from(baseImage.rgba) : Buffer.alloc(width * height * 4);
  const isHandDrawn = /^(?:hand_drawn|sketchbook|warm|organic)$/i.test(String(finishMode || ""));
  const bg = normalizeColor(defaultBg || (isHandDrawn ? "#faf6ef" : "#ffffff"), [255, 255, 255, 255]);

  const fillBg = (col) => {
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = col[0];
      rgba[i + 1] = col[1];
      rgba[i + 2] = col[2];
      rgba[i + 3] = col[3];
    }
  };
  if (!hasBase) {
    fillBg(bg);
    if (isHandDrawn) {
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const hv = ((y * 374761393 + x * 668265263) ^ ((y * 374761393) >>> 13)) | 0;
          const delta = (((hv >>> 24) & 7) - 3);
          const idx = (y * width + x) * 4;
          rgba[idx] = Math.max(0, Math.min(255, rgba[idx] + delta));
          rgba[idx + 1] = Math.max(0, Math.min(255, rgba[idx + 1] + delta));
          rgba[idx + 2] = Math.max(0, Math.min(255, rgba[idx + 2] + delta - 1));
        }
      }
    }
  }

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

    const drawTaperedPoly = (pts, strokeCol, maxW, tStart, tEnd) => {
      if (!pts || pts.length === 0) return;
      if (pts.length === 1) {
        drawDisk(pts[0][0], pts[0][1], Math.max(0.5, maxW / 2), strokeCol);
        return;
      }
      const dists = [0];
      for (let k = 1; k < pts.length; k += 1) {
        dists.push(dists[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      }
      const tot = dists[dists.length - 1] || 1;
      for (let k = 0; k + 1 < pts.length; k += 1) {
        const segLen = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
        const steps = Math.max(1, Math.ceil(segLen * 1.6));
        for (let s = 0; s <= steps; s += 1) {
          const u = s / steps;
          const t = (dists[k] + segLen * u) / tot;
          let ws = 1;
          if (tStart > 0 && t < tStart) ws = Math.min(ws, 0.14 + 0.86 * Math.sin((t / tStart) * Math.PI * 0.5));
          if (tEnd > 0 && t > 1 - tEnd) ws = Math.min(ws, 0.08 + 0.92 * Math.sin(Math.max(0, (1 - t) / tEnd) * Math.PI * 0.5));
          drawDisk(pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u, Math.max(0.35, (maxW * 0.5) * ws), strokeCol);
        }
      }
    };

    const stampSoftOval = (cx, cy, rx, ry, angDeg, sCol) => {
      const rad = (-angDeg * Math.PI) / 180;
      const ca = Math.cos(rad);
      const sa = Math.sin(rad);
      const bound = Math.ceil(Math.max(rx, ry)) + 2;
      const x0 = Math.max(0, Math.floor(cx - bound));
      const x1 = Math.min(width - 1, Math.ceil(cx + bound));
      const y0 = Math.max(0, Math.floor(cy - bound));
      const y1 = Math.min(height - 1, Math.ceil(cy + bound));
      for (let py = y0; py <= y1; py += 1) {
        for (let px = x0; px <= x1; px += 1) {
          const dx = px - cx;
          const dy = py - cy;
          const lx = (dx * ca - dy * sa) / Math.max(1, rx);
          const ly = (dx * sa + dy * ca) / Math.max(1, ry);
          const d2 = lx * lx + ly * ly;
          if (d2 < 1) {
            const falloff = (1 - d2) * (1 - d2);
            blendPixel(px, py, sCol, falloff);
          }
        }
      }
    };

    const maybeFlipPts = (pts) => {
      if (!cmd.flip_x) return pts;
      const mx = cmd.mirror_x !== undefined ? Number(cmd.mirror_x) : width / 2;
      return pts.map((p) => [2 * mx - p[0], p[1]]);
    };

    const fillColorOpt = typeof cmd.fill === "string" && cmd.fill.trim() && cmd.fill !== "none"
      ? (() => {
          const fc = normalizeColor(cmd.fill, col).slice();
          fc[3] = col[3];
          return fc;
        })()
      : null;
    const strokeColorOpt = typeof cmd.stroke === "string" && cmd.stroke.trim() && cmd.stroke !== "none"
      ? (() => {
          const sc = normalizeColor(cmd.stroke, col).slice();
          sc[3] = col[3];
          return sc;
        })()
      : null;
    const wantTaper = Boolean(cmd.taper || type === "ink" || type === "pen" || type === "calligraphy" || type === "taper");
    const tStart = cmd.taper_start !== undefined ? Number(cmd.taper_start) : (wantTaper ? 0.22 : 0);
    const tEnd = cmd.taper_end !== undefined ? Number(cmd.taper_end) : (wantTaper ? 0.38 : 0);

    if (type === "background" || type === "clear") {
      fillBg(normalizeColor(cmd.color || "#ffffff", [255, 255, 255, 255]));
    } else if (type === "fill" || type === "flood_fill" || type === "bucket") {
      floodFill(Number(cmd.x) || 0, Number(cmd.y) || 0, col);
    } else if (type === "airbrush" || type === "blush" || type === "soft_brush" || type === "glow") {
      const defR = Math.max(4, Number(cmd.r ?? cmd.radius) || (sw >= 8 ? sw : 28));
      const rx = Math.max(2, Number(cmd.rx) || defR);
      const ry = Math.max(2, Number(cmd.ry) || (type === "blush" ? defR * 0.52 : defR));
      const ang = Number(cmd.angle) || 0;
      const abCol = col.slice();
      if (cmd.opacity === undefined) abCol[3] = 95;
      const pts = Array.isArray(cmd.points) && cmd.points.length > 0 ? subdivideCatmullRomJs(cmd.points, false, 0.45) : null;
      if (!pts) {
        stampSoftOval(Number(cmd.cx ?? cmd.x) || width / 2, Number(cmd.cy ?? cmd.y) || height / 2, rx, ry, ang, abCol);
      } else {
        const step = Math.max(2.5, Math.min(rx, ry) * 0.4);
        const sweepCol = [abCol[0], abCol[1], abCol[2], Math.max(4, Math.round(abCol[3] * 0.45))];
        let acc = step;
        for (let p = 0; p < pts.length; p += 1) {
          if (p > 0) acc += Math.hypot(pts[p][0] - pts[p - 1][0], pts[p][1] - pts[p - 1][1]);
          if (acc >= step || p === pts.length - 1) {
            stampSoftOval(pts[p][0], pts[p][1], rx, ry, ang, sweepCol);
            acc = 0;
          }
        }
      }
    } else if (type === "hatch") {
      const hcx = Number(cmd.cx ?? cmd.x) || width / 2;
      const hcy = Number(cmd.cy ?? cmd.y) || height / 2;
      const hrx = Math.max(4, Number(cmd.rx) || (Number(cmd.w) || 46) / 2);
      const hry = Math.max(4, Number(cmd.ry) || (Number(cmd.h) || 24) / 2);
      const ang = ((Number(cmd.angle) || -28) * Math.PI) / 180;
      const spacing = Math.max(2.5, Number(cmd.spacing) || 6.5);
      const diag = Math.hypot(hrx, hry);
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const nx = -dy;
      const ny = dx;
      for (let off = -diag; off <= diag; off += spacing) {
        const mx = hcx + nx * off;
        const my = hcy + ny * off;
        const clipped = [];
        for (let s = -diag; s <= diag; s += 1.5) {
          const px = mx + dx * s;
          const py = my + dy * s;
          if (((px - hcx) * (px - hcx)) / (hrx * hrx) + ((py - hcy) * (py - hcy)) / (hry * hry) <= 1) {
            clipped.push([px, py]);
          }
        }
        if (clipped.length >= 2) drawTaperedPoly([clipped[0], clipped[clipped.length - 1]], col, Number(cmd.size) || 1.8, 0.35, 0.35);
      }
    } else if (type === "svg_path" || type === "path") {
      const subs = parseSvgPathSubpathsJs(String(cmd.d || cmd.path || ""));
      const tx = Number(cmd.tx ?? cmd.dx) || 0;
      const ty = Number(cmd.ty ?? cmd.dy) || 0;
      const scX = Number(cmd.scale_x ?? cmd.scale) || 1;
      const scY = Number(cmd.scale_y ?? cmd.scale) || 1;
      for (const sp of subs) {
        let pts = sp.points.map((p) => [p[0] * scX + tx, p[1] * scY + ty]);
        pts = maybeFlipPts(pts);
        if ((fillColorOpt || cmd.filled) && pts.length >= 3) fillPolygon(pts, fillColorOpt || col);
        const doStroke = !fillColorOpt || Boolean(strokeColorOpt || cmd.color);
        if (doStroke && pts.length >= 2) {
          const sCol = strokeColorOpt || col;
          const strokePts = sp.closed ? pts.concat([pts[0]]) : pts;
          if (wantTaper) drawTaperedPoly(strokePts, sCol, sw, sp.closed ? 0 : tStart, sp.closed ? 0 : tEnd);
          else {
            for (let p = 0; p + 1 < strokePts.length; p += 1) {
              drawLine(strokePts[p][0], strokePts[p][1], strokePts[p + 1][0], strokePts[p + 1][1], sCol, sw);
            }
          }
        }
      }
    } else if (type === "ink" || type === "pen" || type === "calligraphy" || type === "taper" || type === "curve" || type === "spline" || type === "bezier" || type === "shape" || type === "closed_curve") {
      const isClosed = Boolean(cmd.closed || type === "shape" || type === "closed_curve");
      let pts = subdivideCatmullRomJs(cmd.points || [], isClosed, cmd.tension);
      pts = maybeFlipPts(pts);
      if ((fillColorOpt || (isClosed && cmd.filled !== false && !strokeColorOpt)) && pts.length >= 3) {
        fillPolygon(pts, fillColorOpt || col);
      }
      const doStroke = !fillColorOpt || Boolean(strokeColorOpt || cmd.color);
      if (doStroke && pts.length >= 1) {
        const sCol = strokeColorOpt || col;
        const strokePts = isClosed && pts.length >= 2 ? pts.concat([pts[0]]) : pts;
        if (wantTaper) drawTaperedPoly(strokePts, sCol, sw, isClosed ? 0 : tStart, isClosed ? 0 : tEnd);
        else {
          for (let p = 0; p + 1 < strokePts.length; p += 1) {
            drawLine(strokePts[p][0], strokePts[p][1], strokePts[p + 1][0], strokePts[p + 1][1], sCol, sw);
          }
        }
      }
    } else if (type === "arc") {
      const cx = Number(cmd.cx ?? cmd.x) || 0;
      const cy = Number(cmd.cy ?? cmd.y) || 0;
      const rx = Math.max(1, Number(cmd.rx ?? cmd.r ?? cmd.radius) || 30);
      const ry = Math.max(1, Number(cmd.ry ?? cmd.r ?? cmd.radius) || 30);
      const a0 = ((Number(cmd.start_angle) || 0) * Math.PI) / 180;
      const swp = ((Number(cmd.sweep_angle) || 180) * Math.PI) / 180;
      const steps = Math.max(12, Math.ceil(Math.max(rx, ry) * Math.abs(swp)));
      const pts = [];
      for (let s = 0; s <= steps; s += 1) {
        const a = a0 + (swp * s) / steps;
        pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
      }
      drawTaperedPoly(maybeFlipPts(pts), strokeColorOpt || col, sw, tStart, tEnd);
    } else if (type === "heart") {
      const cx = Number(cmd.cx ?? cmd.x) || width / 2;
      const cy = Number(cmd.cy ?? cmd.y) || height / 2;
      const r = Math.max(2, Number(cmd.r ?? cmd.size) || 16);
      const pts = [];
      for (let s = 0; s <= 40; s += 1) {
        const t = (s / 40) * Math.PI * 2;
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
        pts.push([cx + (hx / 16) * r, cy + (hy / 16) * r]);
      }
      fillPolygon(pts, fillColorOpt || col);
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
      const rx = Math.max(1, Number(cmd.rx ?? cmd.r) || 40);
      const ry = Math.max(1, Number(cmd.ry ?? cmd.r) || 25);
      const ang = (-(Number(cmd.angle) || 0) * Math.PI) / 180;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const bound = Math.ceil(Math.max(rx, ry)) + 2;
      const doFill = Boolean(fillColorOpt || cmd.filled !== false);
      if (doFill) {
        const fCol = fillColorOpt || col;
        const x0 = Math.max(0, Math.floor(cx - bound));
        const x1 = Math.min(width - 1, Math.ceil(cx + bound));
        const y0 = Math.max(0, Math.floor(cy - bound));
        const y1 = Math.min(height - 1, Math.ceil(cy + bound));
        for (let y = y0; y <= y1; y += 1) {
          for (let x = x0; x <= x1; x += 1) {
            const dx = x - cx;
            const dy = y - cy;
            const lx = (dx * ca - dy * sa) / rx;
            const ly = (dx * sa + dy * ca) / ry;
            if (lx * lx + ly * ly <= 1) blendPixel(x, y, fCol, 1);
          }
        }
      }
      if (!doFill || strokeColorOpt) {
        const sCol = strokeColorOpt || col;
        const segs = Math.max(28, Math.round(Math.max(rx, ry) * 2));
        const caFwd = Math.cos(-ang);
        const saFwd = Math.sin(-ang);
        for (let s = 0; s < segs; s += 1) {
          const a0 = (s / segs) * Math.PI * 2;
          const a1 = ((s + 1) / segs) * Math.PI * 2;
          const xA = Math.cos(a0) * rx;
          const yA = Math.sin(a0) * ry;
          const xB = Math.cos(a1) * rx;
          const yB = Math.sin(a1) * ry;
          drawLine(cx + xA * caFwd - yA * saFwd, cy + xA * saFwd + yA * caFwd, cx + xB * caFwd - yB * saFwd, cy + xB * saFwd + yB * caFwd, sCol, sw);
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

  const writeLinuxClipboard = (textVal) => {
    const val = String(textVal || "");
    const onWayland = Boolean(envObj && (envObj.WAYLAND_DISPLAY || String(envObj.XDG_SESSION_TYPE || "").toLowerCase() === "wayland"));
    const tryBin = (bin, binArgs) => {
      try {
        execSyncFn(bin, binArgs, { input: val, encoding: "utf8", timeout: 2500, stdio: ["pipe", "ignore", "pipe"] });
        return true;
      } catch (_e) {
        return false;
      }
    };
    if (onWayland && hasBin("wl-copy") && tryBin("wl-copy", [])) return true;
    if (hasBin("xclip") && tryBin("xclip", ["-selection", "clipboard"])) return true;
    if (hasBin("xsel") && tryBin("xsel", ["--clipboard", "--input"])) return true;
    if (hasBin("wl-copy") && tryBin("wl-copy", [])) return true;
    return false;
  };

  const handleClipboardAction = (args) => {
    if (args.clear === true || typeof args.text === "string") {
      const nextText = args.clear === true ? "" : String(args.text);
      let ok = false;
      if (platform === "darwin") {
        try {
          execSyncFn("pbcopy", [], { input: nextText, encoding: "utf8", timeout: 2500, stdio: ["pipe", "ignore", "pipe"] });
          ok = true;
        } catch (_e) { ok = false; }
      } else {
        ok = writeLinuxClipboard(nextText);
      }
      return { ok, platform, action: "clipboard", cleared: args.clear === true, text_length: nextText.length, error: ok ? undefined : "Clipboard write utility not available." };
    }
    const text = platform === "darwin" ? runCmd("pbpaste", [], 2000).stdout : readLinuxClipboard();
    return { ok: true, platform, action: "clipboard", text: text || "", text_length: (text || "").length };
  };

  const handleAudioAction = (args) => {
    const hasVol = args.volume !== undefined && args.volume !== null;
    const hasMute = args.mute !== undefined && args.mute !== null;
    const toggleMute = args.toggle_mute === true || String(args.mute || "").trim().toLowerCase() === "toggle";
    if (platform === "darwin") {
      if (hasVol) {
        const vol = Math.max(0, Math.min(100, Math.round(Number(args.volume) || 0)));
        runCmd("osascript", ["-e", `set volume output volume ${vol}`], 2500);
      }
      if (toggleMute) {
        runCmd("osascript", ["-e", "set volume output muted (not (output muted of (get volume settings)))"], 2500);
      } else if (hasMute) {
        runCmd("osascript", ["-e", `set volume output muted ${args.mute ? "true" : "false"}`], 2500);
      }
      const r = runCmd("osascript", ["-e", "output volume of (get volume settings) & \",\" & output muted of (get volume settings)"], 2500);
      const parts = String(r.stdout || "").split(",").map((s) => s.trim());
      const vol = parseInt(parts[0], 10);
      return { ok: r.ok, platform, action: "audio", available: r.ok, volume_percent: Number.isFinite(vol) ? vol : -1, muted: parts[1] === "true" };
    }
    if (hasBin("wpctl")) {
      if (hasVol) {
        const vol = Math.max(0, Math.min(100, Math.round(Number(args.volume) || 0)));
        runCmd("wpctl", ["set-volume", "@DEFAULT_AUDIO_SINK@", `${vol}%`], 2000);
      }
      if (toggleMute) runCmd("wpctl", ["set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"], 2000);
      else if (hasMute) runCmd("wpctl", ["set-mute", "@DEFAULT_AUDIO_SINK@", args.mute ? "1" : "0"], 2000);
      const r = runCmd("wpctl", ["get-volume", "@DEFAULT_AUDIO_SINK@"], 2000);
      const m = /([\d.]+)/.exec(r.stdout || "");
      return { ok: r.ok, platform, action: "audio", available: r.ok, volume_percent: m ? Math.round(parseFloat(m[1]) * 100) : -1, muted: /MUTED/i.test(r.stdout || "") };
    }
    if (hasBin("pactl")) {
      if (hasVol) {
        const vol = Math.max(0, Math.min(100, Math.round(Number(args.volume) || 0)));
        runCmd("pactl", ["set-sink-volume", "@DEFAULT_SINK@", `${vol}%`], 2000);
      }
      if (toggleMute) runCmd("pactl", ["set-sink-mute", "@DEFAULT_SINK@", "toggle"], 2000);
      else if (hasMute) runCmd("pactl", ["set-sink-mute", "@DEFAULT_SINK@", args.mute ? "1" : "0"], 2000);
      return { ok: true, platform, action: "audio", available: true };
    }
    return { ok: false, platform, action: "audio", available: false, error: "Audio control requires wpctl or pactl on Linux." };
  };

  const handleWindows = (args) => {
    const action = sanitizeStr(args.action || "list", 40).toLowerCase();
    if (action === "list") return listWindows();
    if (action === "clipboard") return handleClipboardAction(args);
    if (action === "audio") return handleAudioAction(args);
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
      } else if (st.op === "volume" || st.op === "vol") {
        const rawVol = String(st.args[0] || "50").trim();
        const isDelta = rawVol.startsWith("+") || rawVol.startsWith("-");
        let targetVol = Number(rawVol);
        if (isDelta) {
          const cur = handleAudioAction({});
          const base = Number.isFinite(cur.volume_percent) && cur.volume_percent >= 0 ? cur.volume_percent : 50;
          targetVol = base + (Number(rawVol) || 0);
        }
        results.push(Object.assign({ step: i + 1, op: st.op }, handleAudioAction({ volume: Math.max(0, Math.min(100, Math.round(targetVol))) })));
      } else if (st.op === "mute") {
        const mMode = String(st.args[0] || "toggle").toLowerCase();
        const muteArg = mMode === "on" || mMode === "true" || mMode === "1" ? true : (mMode === "off" || mMode === "false" || mMode === "0" || mMode === "unmute" ? false : "toggle");
        results.push(Object.assign({ step: i + 1, op: st.op }, handleAudioAction(muteArg === "toggle" ? { toggle_mute: true } : { mute: muteArg })));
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

  const openImageInAppUnix = (filePath, shouldOpen, targetApp) => {
    if (!shouldOpen || !filePath) return { opened: false, app: "" };
    const cleanApp = sanitizeStr(targetApp || "", 120);
    if (platform === "darwin") {
      const appName = cleanApp && !/^(?:paint|mspaint|ms paint)$/i.test(cleanApp) ? cleanApp : "Preview";
      const r = runCmd("open", ["-g", "-a", appName, filePath], 5000);
      if (r.ok) return { opened: true, app: appName };
      if (appName !== "Preview") {
        const fb = runCmd("open", ["-g", "-a", "Preview", filePath], 5000);
        return { opened: fb.ok, app: fb.ok ? "Preview" : "" };
      }
      return { opened: false, app: "" };
    }
    if (cleanApp && !/^(?:paint|mspaint|ms paint)$/i.test(cleanApp) && hasBin(cleanApp)) {
      const sp = safeSpawnDetached(cleanApp, [filePath]);
      if (sp.ok) return { opened: true, app: cleanApp };
    }
    const sp = safeSpawnDetached("xdg-open", [filePath]);
    return { opened: sp.ok, app: sp.ok ? "xdg-open" : "" };
  };

  const loadImageRgbaUnix = (imgPath) => {
    const raw = fsMod.readFileSync(imgPath);
    if (raw.length >= 8 && raw[0] === 137 && raw[1] === 80 && raw[2] === 78 && raw[3] === 71) {
      return decodePngToRgba(raw);
    }
    const tmpPng = path.join(os.tmpdir(), `rudex-conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`);
    try {
      let ok = false;
      if (platform === "darwin") {
        ok = runCmd("sips", ["-s", "format", "png", imgPath, "--out", tmpPng], 8000).ok;
      } else {
        if (hasBin("python3")) {
          ok = runCmd("python3", ["-c", "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGBA').save(sys.argv[2])", imgPath, tmpPng], 8000).ok;
        }
        if (!ok && hasBin("convert")) ok = runCmd("convert", [imgPath, tmpPng], 8000).ok;
        if (!ok && hasBin("ffmpeg")) ok = runCmd("ffmpeg", ["-y", "-i", imgPath, tmpPng], 8000).ok;
      }
      if (!ok || !fsMod.existsSync(tmpPng)) throw new Error(`Cannot decode non-PNG image on ${platform}: ${imgPath}`);
      return decodePngToRgba(fsMod.readFileSync(tmpPng));
    } finally {
      try { if (fsMod.existsSync(tmpPng)) fsMod.unlinkSync(tmpPng); } catch (_e) {}
    }
  };

  const handlePaint = (args) => {
    const action = sanitizeStr(args.action || "paint", 30).toLowerCase();
    const targetApp = sanitizeStr(args.target_app || args.app || "", 120);
    if (action === "status") {
      return { ok: true, platform, mode: "background", zero_cursor_hijack: true, engine: "pure-node-png", backgroundOnly: true };
    }
    if (action === "clear" || action === "inspect" || action === "calibrate" || action === "setup") {
      const cw = Math.max(64, Math.min(2560, Number(args.width) || 1280));
      const ch = Math.max(64, Math.min(2560, Number(args.height) || 760));
      const resObj = {
        ok: true,
        platform,
        action,
        mode: "background",
        zero_cursor_hijack: true,
        cleared: action === "clear",
        canvas_rect: [0, 0, cw, ch],
      };
      if (action === "clear" && args.output_path) {
        const outPath = String(args.output_path);
        try { fsMod.mkdirSync(path.dirname(outPath), { recursive: true }); } catch (_e) {}
        const blankPng = renderPureNodePng(cw, ch, [], args.background_color || args.background || "#ffffff", "clean", null);
        fsMod.writeFileSync(outPath, blankPng);
        resObj.path = outPath;
        resObj.result_path = outPath;
        resObj.paint_file = outPath;
        resObj.bytes = blankPng.length;
      }
      return resObj;
    }
    if (action === "open") {
      const openTarget = String(args.image_path || args.result_path || args.path || "");
      if (!openTarget || !fsMod.existsSync(openTarget)) {
        return { ok: false, platform, action, error: `Image file not found: ${openTarget}` };
      }
      const openRes = openImageInAppUnix(openTarget, args.open_in_paint !== false, targetApp);
      return { ok: true, platform, mode: "background", zero_cursor_hijack: true, action, path: openTarget, result_path: openTarget, paint_file: openTarget, opened_in_paint: openRes.opened, opened_in_background: openRes.opened, opened_app: openRes.app };
    }
    if (action === "composite" || action === "layer" || action === "merge" || ((action === "paint" || action === "render" || action === "preview") && (args.image_path || args.base_image_path || Array.isArray(args.layers)))) {
      const basePath = String(args.base_image_path || args.base_path || "");
      const layerList = Array.isArray(args.layers) && args.layers.length > 0
        ? args.layers.filter((x) => x && typeof x === "object")
        : (args.image_path ? [args] : []);
      if (!basePath && layerList.length === 0) {
        return { ok: false, platform, action, error: "desktop_paint requires image_path, base_image_path, or layers." };
      }
      try {
        let baseImg = null;
        if (basePath) {
          if (!fsMod.existsSync(basePath)) return { ok: false, platform, action, error: `base_image_path not found: ${basePath}` };
          baseImg = loadImageRgbaUnix(basePath);
        } else {
          const firstPath = String(layerList[0].image_path || layerList[0].path || "");
          if (!firstPath || !fsMod.existsSync(firstPath)) return { ok: false, platform, action, error: `image_path not found: ${firstPath}` };
          const probe = loadImageRgbaUnix(firstPath);
          const cw = Math.max(16, Math.round(Number(args.width) || probe.width));
          const ch = Math.max(16, Math.round(Number(args.height) || probe.height));
          const rgba = Buffer.alloc(cw * ch * 4);
          const bgCol = normalizeColor(args.background_color || "#ffffff", [255, 255, 255, 255]);
          for (let i = 0; i < cw * ch; i += 1) {
            rgba[i * 4] = bgCol[0];
            rgba[i * 4 + 1] = bgCol[1];
            rgba[i * 4 + 2] = bgCol[2];
            rgba[i * 4 + 3] = 255;
          }
          baseImg = { width: cw, height: ch, rgba };
        }
        let composited = 0;
        for (let i = 0; i < layerList.length; i += 1) {
          const lcfg = layerList[i];
          const lp = String(lcfg.image_path || lcfg.overlay_path || lcfg.path || "");
          if (!lp || !fsMod.existsSync(lp)) return { ok: false, platform, action, error: `Layer image_path not found: ${lp}` };
          const over = loadImageRgbaUnix(lp);
          compositeRgbaLayerJs(baseImg.rgba, baseImg.width, baseImg.height, over.rgba, over.width, over.height, lcfg);
          composited += 1;
        }
        const pngBuf = encodeRgbaToPng(baseImg.width, baseImg.height, baseImg.rgba);
        const outDir = args.output_path ? path.dirname(String(args.output_path)) : path.join(homeDir, "Pictures", "RudexPaint");
        try { fsMod.mkdirSync(outDir, { recursive: true }); } catch (_e) {}
        const outPath = args.output_path ? String(args.output_path) : path.join(outDir, `rudex-paint-${action}-${Date.now()}.png`);
        fsMod.writeFileSync(outPath, pngBuf);
        const shouldOpen = action === "preview" ? false : (args.open_in_paint !== false);
        const openRes = openImageInAppUnix(outPath, shouldOpen, targetApp);
        return {
          ok: true,
          platform,
          mode: "background",
          zero_cursor_hijack: true,
          status: "completed",
          action,
          layers_composited: composited,
          composited_onto_base: Boolean(basePath),
          width: baseImg.width,
          height: baseImg.height,
          bytes: pngBuf.length,
          path: outPath,
          result_path: outPath,
          paint_file: outPath,
          image_path: outPath,
          opened_in_paint: openRes.opened,
          opened_in_background: openRes.opened,
          opened_app: openRes.app,
        };
      } catch (err) {
        return { ok: false, platform, action, error: err && err.message ? err.message : String(err) };
      }
    }
    let commands = Array.isArray(args.commands) ? args.commands : [];
    if ((!commands || commands.length === 0) && args.commands_file) {
      const cmdFile = String(args.commands_file);
      if (!fsMod.existsSync(cmdFile)) {
        return { ok: false, platform, action, error: `commands_file not found: ${cmdFile}` };
      }
      try {
        const parsed = JSON.parse(fsMod.readFileSync(cmdFile, "utf8").replace(/^\uFEFF/, ""));
        commands = Array.isArray(parsed) ? parsed : (Array.isArray(parsed && parsed.commands) ? parsed.commands : []);
      } catch (err) {
        return { ok: false, platform, action, error: `Invalid JSON in commands_file (${cmdFile}): ${err && err.message ? err.message : String(err)}` };
      }
    }
    if ((!commands || commands.length === 0) && typeof args.commands_json === "string" && args.commands_json.trim()) {
      try {
        const parsed = JSON.parse(args.commands_json.replace(/^\uFEFF/, ""));
        commands = Array.isArray(parsed) ? parsed : (Array.isArray(parsed && parsed.commands) ? parsed.commands : []);
      } catch (err) {
        return { ok: false, platform, action, error: `Invalid JSON in commands_json: ${err && err.message ? err.message : String(err)}` };
      }
    }
    if (!commands || commands.length === 0) {
      return {
        ok: false,
        platform,
        action,
        error: "desktop_paint action='draw' received 0 drawing commands. Write your JSON array of commands to a .json file with write_file and pass commands_file: '<path>' (or pass a non-empty commands array / commands_json string).",
      };
    }
    let baseImgForDraw = null;
    if (args.clear === false && args.image_path) {
      const baseDrawPath = String(args.image_path);
      if (!fsMod.existsSync(baseDrawPath)) {
        return { ok: false, platform, action, error: `image_path not found for clear=false draw: ${baseDrawPath}` };
      }
      try {
        baseImgForDraw = loadImageRgbaUnix(baseDrawPath);
      } catch (err) {
        return { ok: false, platform, action, error: err && err.message ? err.message : String(err) };
      }
    }
    const width = baseImgForDraw ? baseImgForDraw.width : Math.max(64, Math.min(2560, Number(args.width) || 1280));
    const height = baseImgForDraw ? baseImgForDraw.height : Math.max(64, Math.min(2560, Number(args.height) || 760));
    const pngBuf = renderPureNodePng(width, height, commands, args.background_color || args.background || "", args.finish || "clean", baseImgForDraw);

    const outDir = args.output_path
      ? path.dirname(String(args.output_path))
      : path.join(homeDir, "Pictures", "RudexPaint");
    try { fsMod.mkdirSync(outDir, { recursive: true }); } catch (_e) {}
    const outPath = args.output_path
      ? String(args.output_path)
      : path.join(outDir, `rudex-paint-${Date.now()}.png`);
    fsMod.writeFileSync(outPath, pngBuf);

    const openRes = openImageInAppUnix(outPath, args.open_in_paint === true, targetApp);
    return {
      ok: true,
      platform,
      mode: "background",
      zero_cursor_hijack: true,
      action,
      finish: args.finish || "clean",
      width,
      height,
      bytes: pngBuf.length,
      commandsRendered: commands.length,
      path: outPath,
      result_path: outPath,
      paint_file: outPath,
      image_path: outPath,
      opened_in_paint: openRes.opened,
      opened_in_background: openRes.opened,
      opened_app: openRes.app,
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
      description: "Smart app & game launcher (macOS .app / Linux .desktop / Steam) and background window, process, clipboard, and audio manager.",
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["list", "find_app", "launch", "processes", "kill_process", "focus", "minimize", "maximize", "restore", "close", "move", "clipboard", "audio"] },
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
          text: { type: "string" },
          clear: { type: "boolean" },
          volume: { type: "number" },
          mute: { type: "boolean" },
          toggle_mute: { type: "boolean" },
          background: { type: "boolean" },
        },
        required: ["action"],
      },
    },
    {
      name: "desktop_paint",
      description: "Desktop graphics editor & off-screen compositing helper (macOS/Linux): open an image quietly in Preview/target_app (open/paint), composite layers/regions with feather & blend modes (composite), or render vector commands to PNG (draw). Use only for desktop editors or compositing.",
      inputSchema: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["paint", "composite", "open", "draw", "preview", "status", "clear"] },
          width: { type: "number" },
          height: { type: "number" },
          background_color: { type: "string" },
          background: { type: "string" },
          clear: { type: "boolean" },
          finish: { type: "string" },
          image_path: { type: "string" },
          base_image_path: { type: "string" },
          layers: { type: "array", items: { type: "object" } },
          region: { type: "array", items: { type: "number" } },
          feather: { type: "number" },
          mask_shape: { type: "string" },
          blend_mode: { type: "string" },
          opacity: { type: "number" },
          target_app: { type: "string" },
          output_path: { type: "string" },
          open_in_paint: { type: "boolean" },
          commands_file: { type: "string" },
          commands_json: { type: "string" },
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
          instructions: `Rudex PC Desktop Automation (${platform}, Background-First). Supplement ONLY for desktop apps/games, OS windows/processes/clipboard/audio, desktop graphics editors, and live verification/E2E testing of local desktop GUI apps. Never replace native CLI/code/browser/image-generator/custom-animation workflows. Keep background:true by default.`,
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
