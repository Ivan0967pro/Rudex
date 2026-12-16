"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const REPO_ROOT = path.resolve(__dirname, "..");
const PC_ENGINE_DIR = path.join(REPO_ROOT, "skills", "rudex", "pc-engine");
const unixPc = require(path.join(PC_ENGINE_DIR, "rudex-pc-unix.js"));
const motion = require(path.join(REPO_ROOT, "skills", "rudex-pc", "scripts", "rudex-motion.js"));

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeTinyPng(w, h, color) {
  return unixPc.renderPureNodePng(w, h, [], color || "#224466");
}

function makeMinimalJpegSof(w, h) {
  // Minimal JPEG header containing SOI + SOF0 with (w, h) + EOI for probeJpegSize
  const buf = Buffer.alloc(15);
  buf[0] = 0xff; buf[1] = 0xd8; // SOI
  buf[2] = 0xff; buf[3] = 0xc0; // SOF0
  buf.writeUInt16BE(9, 4);      // segment length
  buf[6] = 8;                   // precision
  buf.writeUInt16BE(h, 7);      // height
  buf.writeUInt16BE(w, 9);      // width
  buf[11] = 3;                  // components
  buf[12] = 0;
  buf[13] = 0xff; buf[14] = 0xd9; // EOI
  return buf;
}

test("pc-runner.sh strict LF, no BOM, exports Homebrew/user PATH, Snap/AppImage fallbacks", () => {
  const runnerPath = path.join(PC_ENGINE_DIR, "pc-runner.sh");
  const raw = fs.readFileSync(runnerPath);
  assert.equal(raw.includes(13), false, "pc-runner.sh must use strict LF (no CR)");
  assert.equal(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf, false, "pc-runner.sh must have no UTF-8 BOM");
  const txt = raw.toString("utf8");
  assert.ok(txt.includes("/opt/homebrew/bin"), "must include Apple Silicon Homebrew PATH");
  assert.ok(txt.includes("/usr/local/bin"), "must include Intel Homebrew / local PATH");
  assert.ok(txt.includes("/opt/local/bin"), "must include MacPorts PATH");
  assert.ok(txt.includes("/home/linuxbrew/.linuxbrew/bin"), "must include Linuxbrew PATH");
  assert.ok(txt.includes("export PATH"), "must export augmented PATH");
  assert.ok(txt.includes("/snap/bin/antigravity"), "must include Snap Antigravity fallback");
  assert.ok(txt.includes("${APPIMAGE:-}"), "must include APPIMAGE fallback");

  const macPath = unixPc.augmentUnixPath("/usr/bin:/bin", "darwin", "/Users/dev", (p) =>
    p === "/opt/homebrew/bin" || p === "/usr/local/bin" || p === "/Users/dev/.local/bin"
  );
  assert.equal(macPath, "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/Users/dev/.local/bin");

  const linPath = unixPc.augmentUnixPath("/usr/bin:/bin", "linux", "/home/dev", (p) =>
    p === "/home/linuxbrew/.linuxbrew/bin" || p === "/home/dev/.local/bin"
  );
  assert.equal(linPath, "/usr/bin:/bin:/home/linuxbrew/.linuxbrew/bin:/home/dev/.local/bin");
});

test("macOS cliclick formats negative multi-monitor coordinates with '=' prefix", () => {
  assert.equal(unixPc.fmtCliclickPt(-100, -50), "=-100,=-50");
  assert.equal(unixPc.fmtCliclickPt(-10, 42), "=-10,42");
  assert.equal(unixPc.fmtCliclickPt(120, 340), "120,340");

  const calls = [];
  const eng = unixPc.createEngine({
    platform: "darwin",
    env: { AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/opt/homebrew/bin:/usr/bin" },
    execFileSync: (bin, args) => {
      calls.push([bin, args]);
      if (bin === "which") return `/opt/homebrew/bin/${args[0]}`;
      return "";
    },
  });
  const res = eng.executeTool("desktop_run", {
    script: "click -100 -50; dblclick -20 30; rclick 10 -40; hover -300 -120; scroll -50 -60 -3; drag -200 -100 -10 50",
    background: false,
  });
  assert.equal(res.ok, true);
  const cliArgs = calls.filter((c) => c[0] === "cliclick").map((c) => c[1].join(" "));
  assert.deepEqual(cliArgs, [
    "c:=-100,=-50",
    "dc:=-20,30",
    "rc:10,=-40",
    "m:=-300,=-120",
    "m:=-50,=-60",
    "dd:=-200,=-100 du:=-10,50",
  ]);
});

test("Linux X11/Wayland hotkey normalization (xdotool, wtype, ydotool fallback)", () => {
  assert.equal(unixPc.normalizeX11Hotkey("Ctrl+Enter"), "ctrl+Return");
  assert.equal(unixPc.normalizeX11Hotkey("Ctrl+Esc"), "ctrl+Escape");
  assert.equal(unixPc.normalizeX11Hotkey("Ctrl+C"), "ctrl+c");
  assert.equal(unixPc.normalizeX11Hotkey("Ctrl+Shift+C"), "ctrl+shift+c");
  assert.equal(unixPc.normalizeX11Hotkey("Cmd+PgUp"), "super+Prior");
  assert.equal(unixPc.normalizeX11Hotkey("Alt+Backspace"), "alt+BackSpace");
  assert.equal(unixPc.normalizeX11Hotkey("Del"), "Delete");
  assert.equal(unixPc.normalizeX11Hotkey("f5"), "F5");

  assert.deepEqual(unixPc.buildYdotoolHotkeyArgs("Ctrl+C"), ["key", "29:1", "46:1", "46:0", "29:0"]);
  assert.deepEqual(unixPc.buildYdotoolHotkeyArgs("Ctrl+Shift+Enter"), ["key", "29:1", "42:1", "28:1", "28:0", "42:0", "29:0"]);

  // X11 xdotool
  const xCalls = [];
  const xEng = unixPc.createEngine({
    platform: "linux",
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      xCalls.push([bin, args]);
      if (bin === "which") return `/usr/bin/${args[0]}`;
      return "";
    },
  });
  xEng.executeTool("desktop_run", { script: "hotkey Ctrl+Enter; hotkey Ctrl+C; hotkey Ctrl+Esc", background: false });
  assert.deepEqual(
    xCalls.filter((c) => c[0] === "xdotool").map((c) => c[1][c[1].length - 1]),
    ["ctrl+Return", "ctrl+c", "ctrl+Escape"]
  );

  // Wayland wtype lowercases Ctrl+C and maps PgUp
  const wCalls = [];
  const wEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      wCalls.push([bin, args]);
      if (bin === "which" && args[0] === "wtype") return "/usr/bin/wtype";
      return "";
    },
  });
  wEng.executeTool("desktop_run", { script: "hotkey Ctrl+C; hotkey Ctrl+PgUp", background: false });
  assert.deepEqual(
    wCalls.filter((c) => c[0] === "wtype").map((c) => c[1]),
    [["-M", "ctrl", "-k", "c", "-m", "ctrl"], ["-M", "ctrl", "-k", "Prior", "-m", "ctrl"]]
  );

  // Wayland ydotool fallback when wtype is absent (GNOME/KDE)
  const yCalls = [];
  const yEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      yCalls.push([bin, args]);
      if (bin === "which" && args[0] === "ydotool") return "/usr/bin/ydotool";
      return "";
    },
  });
  const yr = yEng.executeTool("desktop_run", { script: "hotkey Ctrl+C", background: false });
  assert.equal(yr.ok, true);
  assert.equal(yr.results[0].backend, "ydotool");
  assert.deepEqual(yCalls.find((c) => c[0] === "ydotool")[1], ["key", "29:1", "46:1", "46:0", "29:0"]);
});

test("Linux X11 import negative crop geometry & maim fallback", () => {
  assert.equal(unixPc.fmtImCropGeom(100, 80, -120, -50), "100x80-120-50");
  assert.equal(unixPc.fmtImCropGeom(100, 80, 10, 20), "100x80+10+20");

  const tmp = makeTmpDir("rudex-im-");
  try {
    const calls = [];
    const eng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        calls.push([bin, args]);
        if (bin === "which" && args[0] === "import") return "/usr/bin/import";
        if (bin === "import") fs.writeFileSync(args[args.length - 1], makeTinyPng(16, 16));
        return "";
      },
    });
    const r = eng.executeTool("desktop_observe", { view: "crop", x: -100, y: -50, width: 100, height: 80 });
    assert.equal(r.ok, true);
    const imp = calls.find((c) => c[0] === "import")[1];
    assert.ok(imp.includes("100x80-100-50"), `Expected signed geometry without '+-', got: ${imp.join(" ")}`);

    // maim fallback when import is missing
    const mCalls = [];
    const mEng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        mCalls.push([bin, args]);
        if (bin === "which" && args[0] === "maim") return "/usr/bin/maim";
        if (bin === "maim") fs.writeFileSync(args[args.length - 1], makeTinyPng(16, 16));
        return "";
      },
    });
    const mr = mEng.executeTool("desktop_observe", { view: "crop", x: -10, y: 20, width: 50, height: 40 });
    assert.equal(mr.ok, true);
    assert.deepEqual(mCalls.find((c) => c[0] === "maim")[1].slice(0, 3), ["-u", "-g", "50x40-10+20"]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("Linux Cyrillic typing uses clipboard paste + restore on X11 & Wayland ydotool", () => {
  let clip = "ORIGINAL_CLIP";
  const xCalls = [];
  const xEng = unixPc.createEngine({
    platform: "linux",
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args, opts) => {
      xCalls.push({ bin, args, input: opts && opts.input });
      if (bin === "which") return `/usr/bin/${args[0]}`;
      if (bin === "xclip" && args.includes("-o")) return clip;
      if (bin === "xclip") { clip = opts.input; return ""; }
      return "";
    },
  });
  const rx = xEng.executeTool("desktop_run", { script: 'type "Привет мир" enter', background: false });
  assert.equal(rx.ok, true);
  assert.equal(rx.results[0].method, "clipboard+ctrl-v");
  assert.equal(clip, "ORIGINAL_CLIP", "X11 clipboard must be restored after Cyrillic paste");
  assert.ok(xCalls.some((c) => c.bin === "xdotool" && c.args.includes("ctrl+v")));
  assert.ok(xCalls.some((c) => c.bin === "xdotool" && c.args.includes("Return")));

  // Wayland ydotool
  let wlClip = "SAVED_WL";
  const yCalls = [];
  const yEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args, opts) => {
      yCalls.push({ bin, args, input: opts && opts.input });
      if (bin === "which") return args[0] === "wtype" ? "" : `/usr/bin/${args[0]}`;
      if (bin === "wl-paste") return wlClip;
      if (bin === "wl-copy") { wlClip = opts.input; return ""; }
      return "";
    },
  });
  const ry = yEng.executeTool("desktop_run", { script: 'type "Тест"', background: false });
  assert.equal(ry.ok, true);
  assert.equal(ry.results[0].method, "clipboard+ctrl-v");
  assert.equal(wlClip, "SAVED_WL", "Wayland clipboard must be restored after Cyrillic paste");
  assert.ok(yCalls.some((c) => c.bin === "ydotool" && c.args.join(" ") === "key 29:1 47:1 47:0 29:0"));
});

test("macOS hotkeys use layout-independent ANSI key codes (incl. Cyrillic) with keystroke fallback", () => {
  const eng = unixPc.createEngine({
    platform: "darwin",
    env: { AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: () => "",
  });
  const r = eng.executeTool("desktop_run", {
    script: "hotkey Cmd+C; hotkey Cmd+L; hotkey Cmd+с; hotkey Cmd+м; hotkey Cmd+Shift+3",
    background: false,
  });
  assert.equal(r.ok, true);
  assert.ok(r.results[0].script.includes("key code 8 using {command down}"));
  assert.ok(r.results[0].script.includes('keystroke "c" using {command down}'));
  assert.ok(r.results[1].script.includes("key code 37 using {command down}"));
  assert.ok(r.results[1].script.includes('keystroke "l" using {command down}'));
  assert.ok(r.results[2].script.includes("key code 8 using {command down}"), "Cyrillic Cmd+с maps to key code 8 (c)");
  assert.ok(r.results[3].script.includes("key code 9 using {command down}"), "Cyrillic Cmd+м maps to key code 9 (v)");
  assert.ok(r.results[4].script.includes("key code 20 using {command down, shift down}"));
});

test("macOS screencapture uses -o (no shadow), screens[0] Y-flip, per-screen scale, and reports tcc_missing", () => {
  const tmp = makeTmpDir("rudex-mac-");
  try {
    const calls = [];
    const screensJson = JSON.stringify([
      { primary: true, scale: 2, x: 0, y: 0, width: 1440, height: 900, vx: 0, vy: 25, vw: 1440, vh: 875 },
      { primary: false, scale: 1, x: 1440, y: -180, width: 1920, height: 1080, vx: 1440, vy: -180, vw: 1920, vh: 1080 },
    ]);
    const eng = unixPc.createEngine({
      platform: "darwin",
      tmpdir: tmp,
      env: { AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        calls.push([bin, args]);
        if (bin === "osascript" && args.includes("JavaScript")) {
          const code = args[args.indexOf("-e") + 1] || "";
          if (code.includes("CGPreflightScreenCaptureAccess")) return JSON.stringify({ accessibility: true, screen_recording: false });
          if (code.includes("CGWindowListCopyWindowInfo")) {
            return JSON.stringify([{ hwnd: 777, pid: 55, process: "Safari", title: "Docs", x: 1500, y: 0, width: 800, height: 600 }]);
          }
          if (code.includes("NSScreen.screens")) {
            assert.ok(code.includes("arr.objectAtIndex(0).frame.size.height"), "Must use primary screen[0] height for Cocoa Y-flip");
            return screensJson;
          }
        }
        if (bin === "screencapture") {
          fs.writeFileSync(args[args.length - 1], makeTinyPng(800, 600));
        }
        return "";
      },
    });
    const shot = eng.executeTool("desktop_observe", { view: "screenshot", window: "Safari" });
    assert.equal(shot.ok, true);
    const scCall = calls.find((c) => c[0] === "screencapture")[1];
    assert.ok(scCall.includes("-o") && scCall.includes("-l") && scCall.includes("777"), `Expected -o -l 777, got: ${scCall.join(" ")}`);
    assert.deepEqual(shot.tcc_missing, ["screen_recording"]);
    assert.match(String(shot.warning || ""), /Screen Recording/i);

    // Maximize window located on external 1x monitor uses that screen's visible frame
    const maxRes = eng.executeTool("desktop_windows", { action: "maximize", hwnd: "777" });
    assert.equal(maxRes.ok, true);
    assert.deepEqual(maxRes.bounds, { x: 1440, y: -180, width: 1920, height: 1080 });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("wait 80ms / wait 0 / sleep 0 / wait -5 / wait_text_gone 0 / wait_window edge cases", () => {
  assert.equal(unixPc.parseTimeoutMs("0", 5000, 0, 30000), 0);
  assert.equal(unixPc.parseTimeoutMs("80ms", 150, 0, 10000), 80);
  assert.equal(unixPc.parseTimeoutMs("-5", 150, 0, 10000), 0);
  assert.equal(unixPc.parseTimeoutMs(undefined, 5000, 0, 30000), 5000);

  const eng = unixPc.createEngine({
    platform: "linux",
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      if (bin === "which") return `/usr/bin/${args[0]}`;
      if (bin === "wmctrl") return "0x01000001 0 100 0 0 800 600 Navigator.firefox host LoadingPage\n";
      return "";
    },
  });
  const r = eng.executeTool("desktop_run", { script: "wait 20ms; wait 0; sleep 0; wait -5" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.results.map((x) => x.waitedMs), [20, 0, 0, 0]);

  const t0 = Date.now();
  const rg = eng.executeTool("desktop_run", { script: 'wait_text_gone "LoadingPage" 0' });
  assert.equal(rg.ok, false);
  assert.ok(Date.now() - t0 < 1000, "wait_text_gone with explicit 0ms must NOT default to 5000ms!");

  const rwNum = eng.executeTool("desktop_run", { script: 'wait_window "123" 0' });
  assert.equal(rwNum.ok, false, "wait_window '123' must look for window '123', not sleep!");
  assert.equal(rwNum.results[0].query, "123");

  const rwEmpty = eng.executeTool("desktop_run", { script: 'wait_window ""' });
  assert.equal(rwEmpty.ok, false, "wait_window with empty query must return error");
});

test("max_width, quality, inline:true & save_to_disk parity + MCP image content block", () => {
  const tmp = makeTmpDir("rudex-inline-");
  try {
    const calls = [];
    const eng = unixPc.createEngine({
      platform: "darwin",
      tmpdir: tmp,
      env: { AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        calls.push([bin, args]);
        if (bin === "osascript") return "";
        if (bin === "screencapture") {
          fs.writeFileSync(args[args.length - 1], makeTinyPng(120, 60));
        } else if (bin === "sips") {
          const outIdx = args.indexOf("--out");
          fs.writeFileSync(args[outIdx + 1], makeMinimalJpegSof(64, 32));
        }
        return "";
      },
    });
    const rpc = eng.handleMcpRequest({
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: {
        name: "desktop_observe",
        arguments: { view: "screenshot", max_width: 64, quality: 65, inline: true },
      },
    });
    assert.equal(rpc.result.isError, false);
    assert.equal(rpc.result.content.length, 2, "MCP response must contain text + image blocks");
    const meta = JSON.parse(rpc.result.content[0].text);
    const imgBlock = rpc.result.content[1];
    assert.equal(meta.path, "", "inline:true without save_to_disk must unlink temp file and return empty path");
    assert.equal("_inline_image_base64" in meta, false, "internal base64 key must be stripped from text JSON");
    assert.deepEqual(meta.out_size, [64, 32]);
    assert.equal(imgBlock.type, "image");
    assert.equal(imgBlock.mimeType, "image/jpeg");
    assert.ok(Buffer.from(imgBlock.data, "base64").length === 15);
    assert.ok(calls.some((c) => c[0] === "sips" && c[1].includes("--resampleWidth") && c[1].includes("64") && c[1].includes("65")));

    // Confirm zero leftover shot files in tmp
    const left = fs.readdirSync(tmp, { recursive: true }).filter((f) => String(f).includes("rudex-pc-shot-"));
    assert.equal(left.length, 0, `Expected 0 leftover files, found: ${left.join(", ")}`);

    // With save_to_disk: true, file stays on disk
    const kept = eng.executeTool("desktop_observe", { view: "screenshot", inline: true, save_to_disk: true });
    assert.equal(kept.ok, true);
    assert.ok(kept.path && fs.existsSync(kept.path), "save_to_disk:true must keep screenshot file on disk");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("Wayland ydotool drag always releases button 0x80 even when mousemove fails", () => {
  const yCalls = [];
  const eng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      if (bin === "which" && args[0] === "ydotool") return "/usr/bin/ydotool";
      if (bin === "ydotool") {
        yCalls.push(args.join(" "));
        if (args.includes("200")) throw new Error("ETIMEDOUT moving pointer");
      }
      return "";
    },
  });
  const r = eng.executeTool("desktop_run", { script: "drag 10 20 200 300", background: false });
  assert.equal(r.ok, false);
  assert.ok(yCalls.includes("click 0x40"), "must press mouse down");
  assert.ok(yCalls.includes("click 0x80"), "must release mouse button 0x80 even after mousemove failure!");
});

test("Linux pactl runs under LC_ALL=C and listProcesses preserves spaces in comm (/proc & ps)", () => {
  const envsSeen = [];
  const eng = unixPc.createEngine({
    platform: "linux",
    env: { DISPLAY: ":0", LANG: "ru_RU.UTF-8", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args, opts) => {
      if (bin === "which" && args[0] === "pactl") return "/usr/bin/pactl";
      if (bin === "which") throw new Error("missing");
      if (bin === "pactl") {
        envsSeen.push(opts && opts.env);
        if (args[0] === "get-sink-volume") return "Volume: front-left: 32768 /  50% / -18.06 dB";
        if (args[0] === "get-sink-mute") return opts.env.LC_ALL === "C" ? "Mute: yes" : "Звук выключен: да";
      }
      if (bin === "ps") {
        return "  4321 Web Content     /usr/lib/firefox/firefox -contentproc\n  9001 chrome          /opt/google/chrome/chrome\n";
      }
      return "";
    },
  });
  const aud = eng.executeTool("desktop_observe", { view: "audio" });
  assert.equal(aud.ok, true);
  assert.equal(aud.muted, true);
  assert.equal(aud.volume_percent, 50);
  assert.ok(envsSeen.every((e) => e && e.LC_ALL === "C" && e.LANG === "C"));

  const psRes = eng.executeTool("desktop_windows", { action: "processes" });
  assert.equal(psRes.processes[0].name, "Web Content");
  assert.ok(psRes.processes[0].cmdline.startsWith("/usr/lib/firefox/firefox"));

  // /proc/<pid>/comm path with fake fs
  const fakeFs = {
    existsSync: (p) => p === "/proc",
    readdirSync: (p) => (p === "/proc" ? ["777", "self"] : []),
    readFileSync: (p) => {
      if (p === "/proc/777/comm") return "Isolated Web Co\n";
      if (p === "/proc/777/cmdline") return "/usr/lib/firefox/firefox\0-contentproc\0";
      return "";
    },
  };
  const procEng = unixPc.createEngine({
    platform: "linux",
    useProcFs: true,
    fs: fakeFs,
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: () => { throw new Error("should read /proc first"); },
  });
  const pr = procEng.executeTool("desktop_windows", { action: "processes" });
  assert.equal(pr.processes[0].name, "Isolated Web Co");
  assert.equal(pr.processes[0].cmdline, "/usr/lib/firefox/firefox -contentproc");
});

test("wmctrl -lpxG extracts process name and stays compatible with 9-col -lpG", () => {
  const eng = unixPc.createEngine({
    platform: "linux",
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      if (bin === "which") return "/usr/bin/wmctrl";
      if (bin === "wmctrl" && args[0] === "-lpxG") {
        return [
          "0x01000001  0 1234 0 0 1200 800 Navigator.firefox myhost Mozilla Firefox",
          "0x02000002  0 5678 10 20 800 600 host LegacyTitle",
        ].join("\n");
      }
      return "";
    },
  });
  const res = eng.executeTool("desktop_windows", { action: "list" });
  assert.equal(res.windows.length, 2);
  assert.equal(res.windows[0].process, "firefox");
  assert.equal(res.windows[0].title, "Mozilla Firefox");
  assert.equal(res.windows[1].title, "LegacyTitle");
});

test("safeSpawnDetached returns ok:false on missing binary & hasBin rejects directories", () => {
  const tmp = makeTmpDir("rudex-bin-");
  try {
    // Create a directory named "fakebin" inside tmp PATH
    fs.mkdirSync(path.join(tmp, "fakebin"));
    const eng = unixPc.createEngine({
      platform: "linux",
      allowFsPathScan: true,
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: tmp },
      execFileSync: (bin) => {
        if (bin === "which") throw new Error("not found");
        return "";
      },
    });
    const miss = eng.executeTool("desktop_windows", { action: "launch", target: "fakebin" });
    assert.equal(miss.ok, false, "hasBin must reject directory named fakebin and safeSpawnDetached must return ok:false");
    assert.match(String(miss.error || ""), /Executable not found/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("wait_change & wait_settle honor boundHwndRaw after switch + steps_completed excludes failures", () => {
  const tmp = makeTmpDir("rudex-wc-");
  try {
    const impTargets = [];
    let frameNum = 0;
    const eng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        if (bin === "which") return `/usr/bin/${args[0]}`;
        if (bin === "wmctrl") {
          return [
            "0x00000011 0 100 0 0 800 600 app.One host WinOne",
            "0x00000022 0 101 0 0 800 600 app.Two host WinTwo",
          ].join("\n");
        }
        if (bin === "import") {
          const wIdx = args.indexOf("-window");
          impTargets.push(args[wIdx + 1]);
          frameNum += 1;
          const col = frameNum === 1 ? "#000000" : "#ffffff";
          const png = unixPc.renderPureNodePng(18, 16, frameNum >= 2 ? [{ tool: "rect", x: 9, y: 0, width: 9, height: 16, color: "#00ff00" }] : [], col);
          fs.writeFileSync(args[args.length - 1], png);
        }
        return "";
      },
    });
    eng.executeTool("desktop_observe", { view: "uia", hwnd: "0x11" });
    const run = eng.executeTool("desktop_run", {
      hwnd: "0x11",
      script: "switch @e2; wait_change 300; wait_settle 150",
    });
    assert.equal(run.ok, true);
    assert.ok(impTargets.length >= 2);
    assert.ok(impTargets.every((t) => t === "0x22"), `Expected all captures on switched 0x22, got: ${impTargets.join(",")}`);

    // macOS where boundWinId is always "" — verifies boundHwndRaw is used instead of stale args.hwnd
    const macShotIds = [];
    let macFrame = 0;
    const macEng = unixPc.createEngine({
      platform: "darwin",
      tmpdir: tmp,
      env: { AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        if (bin === "osascript" && args.includes("JavaScript")) {
          const code = args[args.indexOf("-e") + 1] || "";
          if (code.includes("CGWindowListCopyWindowInfo")) {
            return JSON.stringify([
              { hwnd: 101, pid: 50, process: "AppOne", title: "One", x: 0, y: 0, width: 400, height: 300 },
              { hwnd: 202, pid: 51, process: "AppTwo", title: "Two", x: 0, y: 0, width: 400, height: 300 },
            ]);
          }
        }
        if (bin === "screencapture") {
          const lIdx = args.indexOf("-l");
          if (lIdx >= 0) macShotIds.push(args[lIdx + 1]);
          macFrame += 1;
          const png = unixPc.renderPureNodePng(18, 16, macFrame >= 2 ? [{ tool: "rect", x: 9, y: 0, width: 9, height: 16, color: "#00ff00" }] : [], "#111111");
          fs.writeFileSync(args[args.length - 1], png);
        }
        return "";
      },
    });
    const mRun = macEng.executeTool("desktop_run", {
      hwnd: "101",
      script: 'switch "AppTwo"; wait_change 200; wait_settle 120',
    });
    assert.equal(mRun.ok, true);
    assert.ok(macShotIds.length >= 2 && macShotIds.every((id) => id === "202"), `Expected macOS boundHwndRaw 202, got: ${macShotIds.join(",")}`);

    // steps_completed excludes failed step while attaching after
    const failRun = eng.executeTool("desktop_run", {
      script: "wait 0; toggle @e1",
      after: "uia",
    });
    assert.equal(failRun.ok, false);
    assert.equal(failRun.stepsExecuted, 2);
    assert.equal(failRun.steps_completed, 1);
    assert.ok(failRun.after && failRun.after.view === "uia");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("hyprctl resolves comma-containing titles to address & swaymsg uses fullscreen enable + resize", () => {
  const hCalls = [];
  const hEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-1", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      hCalls.push([bin, args]);
      if (bin === "which" && args[0] === "hyprctl") return "/usr/bin/hyprctl";
      if (bin === "hyprctl" && args[0] === "clients") {
        return JSON.stringify([{ address: "0xdeadbeef", pid: 42, class: "code", title: "Hello, World - Editor", at: [0, 0], size: [900, 600] }]);
      }
      return "";
    },
  });
  hEng.executeTool("desktop_windows", { action: "move", window: "Hello, World", x: 100, y: 200 });
  const mv = hCalls.find((c) => c[0] === "hyprctl" && c[1][1] === "movewindowpixel");
  assert.equal(mv[1][2], "exact 100 200,address:0xdeadbeef");

  const sCalls = [];
  const sEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-1", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      sCalls.push([bin, args]);
      if (bin === "which" && args[0] === "swaymsg") return "/usr/bin/swaymsg";
      return "";
    },
  });
  sEng.executeTool("desktop_windows", { action: "maximize", hwnd: "99" });
  sEng.executeTool("desktop_windows", { action: "move", hwnd: "99", x: 50, y: 60, width: 800, height: 500 });
  assert.ok(sCalls.some((c) => c[0] === "swaymsg" && c[1][0] === "[con_id=99] fullscreen enable"));
  assert.ok(sCalls.some((c) => c[0] === "swaymsg" && c[1][0] === "[con_id=99] resize set 800 500"));
});

test("tesseract rus+eng gracefully falls back to eng when rus.traineddata is missing", () => {
  const tmp = makeTmpDir("rudex-tess-");
  try {
    const tessLangs = [];
    const eng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        if (bin === "which") return `/usr/bin/${args[0]}`;
        if (bin === "import") fs.writeFileSync(args[args.length - 1], makeTinyPng(16, 16));
        if (bin === "tesseract") {
          const lang = args[args.indexOf("-l") + 1];
          tessLangs.push(lang);
          if (lang === "rus+eng") {
            const e = new Error("Failed loading language 'rus'");
            e.stderr = "Error opening data file /usr/share/tessdata/rus.traineddata\nFailed loading language 'rus'";
            throw e;
          }
          return "Fallback OK";
        }
        return "";
      },
    });
    const ocr = eng.executeTool("desktop_observe", { view: "ocr", lang: "ru" });
    assert.equal(ocr.ok, true);
    assert.equal(ocr.text, "Fallback OK");
    assert.equal(ocr.fallback_lang, "eng");
    assert.deepEqual(tessLangs, ["rus+eng", "eng"]);
    assert.match(String(ocr.warning || ""), /rus/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("macOS multi-window title matching via hwnd + PC-3 empty-tree hint", () => {
  const calls = [];
  const eng = unixPc.createEngine({
    platform: "darwin",
    env: { AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      calls.push([bin, args]);
      if (bin === "osascript" && args.includes("JavaScript")) {
        const code = args[args.indexOf("-e") + 1] || "";
        if (code.includes("CGWindowListCopyWindowInfo")) {
          return JSON.stringify([
            { hwnd: 101, pid: 55, process: "Google Chrome", title: "Tab One", x: 0, y: 0, width: 800, height: 600 },
            { hwnd: 202, pid: 55, process: "Google Chrome", title: "Secondary Window", x: 50, y: 50, width: 900, height: 700 },
          ]);
        }
        return JSON.stringify({ items: [], window_count: 2, is_minimized: true });
      }
      return "";
    },
  });
  const obs = eng.executeTool("desktop_observe", { view: "uia", hwnd: "202" });
  assert.equal(obs.ok, true);
  assert.equal(obs.total_elements, 0);
  assert.equal(obs.is_minimized, true);
  assert.match(String(obs.hint || ""), /minimized|restore/i);
  const jxaCall = calls.find((c) => c[0] === "osascript" && c[1].includes("--"));
  assert.equal(jxaCall[1][jxaCall[1].length - 1], "Secondary Window", "Must forward target window title to JXA");

  eng.executeTool("desktop_windows", { action: "minimize", hwnd: "202" });
  const minCall = calls[calls.length - 1][1][1];
  assert.ok(minCall.includes('first window whose name is "Secondary Window"'));
});

test("Windows rudex-pc.exe cleans up stale *.old* binaries on startup (isolated copy)", (t) => {
  if (process.platform !== "win32") { t.skip("win32 only"); return; }
  const srcBinDir = path.join(PC_ENGINE_DIR, "bin");
  const srcExe = path.join(srcBinDir, "rudex-pc.exe");
  const srcDll = path.join(srcBinDir, "Interop.UIAutomationClient.dll");
  if (!fs.existsSync(srcExe)) { t.skip("rudex-pc.exe not built"); return; }
  const tmp = makeTmpDir("rudex-oldclean-");
  try {
    const dstExe = path.join(tmp, "rudex-pc.exe");
    fs.copyFileSync(srcExe, dstExe);
    if (fs.existsSync(srcDll)) fs.copyFileSync(srcDll, path.join(tmp, "Interop.UIAutomationClient.dll"));
    const stale1 = path.join(tmp, "rudex-pc.exe.old-9999-1700000000");
    const stale2 = path.join(tmp, "Interop.UIAutomationClient.dll.old-1");
    const unrelated = path.join(tmp, "keepme.old");
    fs.writeFileSync(stale1, "old1");
    fs.writeFileSync(stale2, "old2");
    fs.writeFileSync(unrelated, "keep");
    const r = spawnSync(dstExe, ["--help"], { encoding: "utf8", timeout: 8000, windowsHide: true });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.existsSync(stale1), false, "rudex-pc.exe.old-* must be swept on startup");
    assert.equal(fs.existsSync(stale2), false, "Interop.UIAutomationClient.dll.old-* must be swept on startup");
    assert.equal(fs.existsSync(unrelated), true, "unrelated *.old files must NOT be touched");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("rudex-motion.js loads cleanly and preserves API exports", () => {
  assert.equal(typeof motion.probeMediaDimensions, "function");
  assert.equal(typeof motion.analyzeAudioFile, "function");
  assert.equal(typeof motion.exportCapCutDraft, "function");
  assert.equal(typeof motion.exportAfterEffectsJsx, "function");
});

test("#78 regressions: Linux Cyrillic clipboard non-text guard, failed-write guard, wl-paste text/plain & paste->sleep->Return order", () => {
  // 1) Failed write + non-text xclip -o failure must NOT run a wipe write("") in finally
  const writeInputs = [];
  const failEng = unixPc.createEngine({
    platform: "linux",
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args, opts) => {
      if (bin === "which") return `/usr/bin/${args[0]}`;
      if (bin === "xclip" && args.includes("-o")) throw new Error("Error: target STRING not available");
      if (bin === "xclip" || bin === "xsel") {
        writeInputs.push({ bin, input: opts && opts.input });
        throw new Error("cannot open display");
      }
      return "";
    },
  });
  const rf = failEng.executeTool("desktop_run", { script: 'type "Привет"', background: false });
  assert.equal(rf.ok, false);
  assert.equal(writeInputs.some((w) => w.input === ""), false, "Must NEVER wipe clipboard with empty string when write failed or prevClip failed");

  // 2) Successful write when prevClip failed (e.g. image/png in clipboard) must NOT overwrite with ""
  const writes2 = [];
  const imgEng = unixPc.createEngine({
    platform: "linux",
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args, opts) => {
      if (bin === "which") return `/usr/bin/${args[0]}`;
      if (bin === "xclip" && args.includes("-o")) throw new Error("image/png only");
      if (bin === "xclip") { writes2.push(opts && opts.input); return ""; }
      return "";
    },
  });
  const ri = imgEng.executeTool("desktop_run", { script: 'type "Привет"', background: false });
  assert.equal(ri.ok, true);
  assert.deepEqual(writes2, ["Привет"], "Must NOT restore '' when previous clipboard read was non-text/failed");

  // 3) Paste -> sleep (>=80ms) -> Return ordering + wl-paste uses --type text/plain
  const timestamps = {};
  const wlPasteArgs = [];
  const wlEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      if (bin === "which") return args[0] === "wtype" ? "" : `/usr/bin/${args[0]}`;
      if (bin === "wl-paste") { wlPasteArgs.push(args); return "OLD"; }
      if (bin === "ydotool" && args.join(" ") === "key 29:1 47:1 47:0 29:0") timestamps.paste = Date.now();
      if (bin === "ydotool" && args.join(" ") === "key 28:1 28:0") timestamps.enter = Date.now();
      return "";
    },
  });
  const rwl = wlEng.executeTool("desktop_run", { script: 'type "Привет" enter', background: false });
  assert.equal(rwl.ok, true);
  assert.ok(wlPasteArgs.length === 1 && wlPasteArgs[0].includes("--type") && wlPasteArgs[0].includes("text/plain"));
  assert.ok(timestamps.enter - timestamps.paste >= 80, `Expected sleep between Ctrl+V and Return, got ${timestamps.enter - timestamps.paste}ms`);
});

test("#78 regressions: pc-runner.sh preserves /snap/bin/* wrapper without readlink -f -> /usr/bin/snap", () => {
  const txt = fs.readFileSync(path.join(PC_ENGINE_DIR, "pc-runner.sh"), "utf8");
  assert.ok(txt.includes("/snap/bin/*|/var/lib/snapd/snap/bin/*"), "must skip readlink -f for Snap launcher paths");
  assert.ok(txt.includes("snap) resolved=\"$cand\""), "must keep symlink path if readlink resolves to snap binary");
});

test("#78 regressions: splitHotkeyTokens spaced '+', Ctrl++, Command+C on wtype, bare uppercase 'A' on X11", () => {
  assert.deepEqual(unixPc.buildYdotoolHotkeyArgs("Ctrl + C"), ["key", "29:1", "46:1", "46:0", "29:0"]);
  assert.equal(unixPc.normalizeX11Hotkey("Ctrl + C"), "ctrl+c");
  assert.equal(unixPc.normalizeX11Hotkey("Ctrl++"), "ctrl+plus");
  assert.equal(unixPc.normalizeX11Hotkey("Ctrl + +"), "ctrl+plus");
  assert.equal(unixPc.normalizeX11Hotkey("A"), "A", "bare uppercase A without modifiers must stay 'A'");
  assert.equal(unixPc.normalizeX11Hotkey("Ctrl+A"), "ctrl+a");

  const wCalls = [];
  const wEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      if (bin === "which" && args[0] === "wtype") return "/usr/bin/wtype";
      if (bin === "wtype") wCalls.push(args);
      return "";
    },
  });
  const rw = wEng.executeTool("desktop_run", {
    script: "hotkey Ctrl++; hotkey Command+C; hotkey Ctrl + C",
    background: false,
  });
  assert.equal(rw.ok, true);
  assert.deepEqual(wCalls, [
    ["-M", "ctrl", "-k", "plus", "-m", "ctrl"],
    ["-M", "logo", "-k", "c", "-m", "logo"],
    ["-M", "ctrl", "-k", "c", "-m", "ctrl"],
  ]);

  // Also verify unquoted DSL `hotkey Ctrl + C` on ydotool (previously glued to "Ctrl+++C" -> null!)
  const ySpaced = [];
  const yEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      if (bin === "which" && args[0] === "ydotool") return "/usr/bin/ydotool";
      if (bin === "ydotool") ySpaced.push(args);
      return "";
    },
  });
  const rys = yEng.executeTool("desktop_run", { script: 'hotkey Ctrl + C; hotkey "Ctrl + C"', background: false });
  assert.equal(rys.ok, true);
  assert.deepEqual(ySpaced, [
    ["key", "29:1", "46:1", "46:0", "29:0"],
    ["key", "29:1", "46:1", "46:0", "29:0"],
  ]);
});

test("#78 regressions: macOS screencapture -t png, sips never upscales small JPEG, cleans up 0-byte convFile", () => {
  const tmp = makeTmpDir("rudex-sips-");
  try {
    const calls = [];
    const eng = unixPc.createEngine({
      platform: "darwin",
      tmpdir: tmp,
      env: { AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        calls.push([bin, args]);
        if (bin === "screencapture") {
          // Simulate non-PNG small 200x100 JPEG output
          fs.writeFileSync(args[args.length - 1], makeMinimalJpegSof(200, 100));
        }
        return "";
      },
    });
    const r = eng.executeTool("desktop_observe", { view: "screenshot", max_width: 1280 });
    assert.equal(r.ok, true);
    const scArgs = calls.find((c) => c[0] === "screencapture")[1];
    assert.ok(scArgs.includes("-t") && scArgs[scArgs.indexOf("-t") + 1] === "png", "screencapture must pass -t png");
    assert.equal(calls.some((c) => c[0] === "sips" && c[1].includes("--resampleWidth")), false, "sips must NEVER upscale 200px image to 1280px!");

    // 0-byte failed convFile must be deleted (not leaked)
    const engZero = unixPc.createEngine({
      platform: "darwin",
      tmpdir: tmp,
      env: { AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        if (bin === "screencapture") fs.writeFileSync(args[args.length - 1], makeTinyPng(200, 100));
        if (bin === "sips") {
          const oi = args.indexOf("--out");
          fs.writeFileSync(args[oi + 1], Buffer.alloc(0)); // 0-byte partial file
        }
        return "";
      },
    });
    const rz = engZero.executeTool("desktop_observe", { view: "screenshot", quality: 70 });
    assert.equal(rz.ok, true);
    const leaked = fs.readdirSync(tmp, { recursive: true }).filter((f) => String(f).includes("-opt."));
    assert.equal(leaked.length, 0, `Expected 0 leaked -opt files, found: ${leaked.join(", ")}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("#78 regressions: hyprctl unmatched comma title refuses raw dispatch, wmctrl empty title, /proc 0-match skips ps", () => {
  const hDispatches = [];
  const hEng = unixPc.createEngine({
    platform: "linux",
    env: { WAYLAND_DISPLAY: "wayland-1", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      if (bin === "which" && args[0] === "hyprctl") return "/usr/bin/hyprctl";
      if (bin === "hyprctl" && args[0] === "clients") return JSON.stringify([{ address: "0x1", pid: 10, class: "term", title: "Other", at: [0, 0], size: [500, 400] }]);
      if (bin === "hyprctl" && args[0] === "dispatch") hDispatches.push(args);
      return "";
    },
  });
  const hr = hEng.executeTool("desktop_windows", { action: "close", window: "Foo, Bar" });
  assert.equal(hr.ok, false);
  assert.equal(hDispatches.length, 0, "Must NEVER dispatch raw comma title when unmatched!");

  // wmctrl -lpxG empty window title preserves process name
  const wEng = unixPc.createEngine({
    platform: "linux",
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin, args) => {
      if (bin === "which") return "/usr/bin/wmctrl";
      if (bin === "wmctrl" && args[0] === "-lpxG") return "0x02000001  0 1234  0 0 800 600  code.Code myhost \n";
      return "";
    },
  });
  const wl = wEng.executeTool("desktop_windows", { action: "list" });
  assert.equal(wl.windows[0].process, "Code");
  assert.equal(wl.windows[0].title, "");

  // /proc scan returning 0 filter matches must NOT fall back to ps
  let psCalled = false;
  const pEng = unixPc.createEngine({
    platform: "linux",
    useProcFs: true,
    fs: {
      existsSync: (p) => p === "/proc",
      readdirSync: () => ["100"],
      readFileSync: (p) => (p.endsWith("/comm") ? "bash\n" : "/bin/bash\0"),
    },
    env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: path.join(os.tmpdir(), "rudex-pc-unix-iso-ud"), PATH: "/usr/bin" },
    execFileSync: (bin) => { if (bin === "ps") psCalled = true; return ""; },
  });
  const pr = pEng.executeTool("desktop_windows", { action: "processes", target: "does_not_exist_xyz" });
  assert.equal(pr.ok, true);
  assert.equal(pr.count, 0);
  assert.equal(psCalled, false, "0-match /proc scan must not redundantly invoke ps");
});

test("audit regressions: ocr skips full PNG decode, paint composite decodes first layer once & supports overlay_path, wait_change deletes temp shot, expect_text avoids duplicate listWindows", () => {
  const tmp = makeTmpDir("rudex-audit-");
  try {
    // 1. view='ocr' reads only 24-byte PNG header (no full readFileSync on the screenshot)
    let ocrReadFullCount = 0;
    let lastShotPath = "";
    const wrappedFs = Object.assign({}, fs, {
      readFileSync: (p, ...rest) => {
        if (lastShotPath && path.resolve(String(p)) === path.resolve(lastShotPath)) ocrReadFullCount += 1;
        return fs.readFileSync(p, ...rest);
      },
    });
    const ocrEng = unixPc.createEngine({
      platform: "darwin",
      tmpdir: tmp,
      fs: wrappedFs,
      env: { AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        if (bin === "which" && args[0] === "tesseract") return "/usr/bin/tesseract";
        if (bin === "screencapture") {
          lastShotPath = args[args.length - 1];
          fs.writeFileSync(lastShotPath, makeTinyPng(64, 32));
        }
        if (bin === "tesseract") return "Hello World\n";
        return "";
      },
    });
    const or = ocrEng.executeTool("desktop_observe", { view: "ocr" });
    assert.equal(or.ok, true);
    assert.equal(or.text, "Hello World");
    assert.equal(ocrReadFullCount, 0, "OCR screenshot probe should read only PNG IHDR, not full file");

    // 2. desktop_paint composite without base_image_path accepts overlay_path and reads layer[0] only once (also validates CRC32 streaming & RGBA colorType=6 decode)
    const drawEng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: () => "",
    });
    const layerFile = path.join(tmp, "layer0.png");
    const dr = drawEng.executeTool("desktop_paint", {
      action: "draw",
      width: 64,
      height: 64,
      background_color: "#224466",
      commands: [{ type: "rect", x: 8, y: 8, width: 24, height: 24, fill: "#ff8800" }],
      output_path: layerFile,
      open_in_paint: false,
    });
    assert.equal(dr.ok, true);
    assert.ok(fs.existsSync(layerFile));
    let layerReads = 0;
    const compOut = path.join(tmp, "comp.png");
    const compEng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      fs: Object.assign({}, fs, {
        readFileSync: (p, ...rest) => {
          if (path.resolve(String(p)) === path.resolve(layerFile)) layerReads += 1;
          return fs.readFileSync(p, ...rest);
        },
      }),
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: () => "",
    });
    const cr = compEng.executeTool("desktop_paint", {
      action: "composite",
      layers: [{ overlay_path: layerFile, opacity: 100 }],
      output_path: compOut,
      open_in_paint: false,
    });
    assert.equal(cr.ok, true);
    assert.equal(cr.width, 64);
    assert.equal(cr.height, 64);
    assert.equal(layerReads, 1, "composite must decode first layer once without redundant probe read");

    // 3. wait_change cleans up baseline screenshot even when frame_hash is empty (corrupt/empty file)
    const wcTmp = makeTmpDir("rudex-wc-");
    try {
      let wcFile = "";
      const wcEng = unixPc.createEngine({
        platform: "darwin",
        tmpdir: wcTmp,
        env: { AGY_STUDIO_USER_DATA: wcTmp, PATH: "/usr/bin" },
        execFileSync: (bin, args) => {
          if (bin === "screencapture") {
            wcFile = args[args.length - 1];
            fs.writeFileSync(wcFile, makeTinyPng(16, 16));
          }
          return "";
        },
      });
      const wcr = wcEng.executeTool("desktop_run", { script: "wait_change 0" });
      assert.equal(wcr.ok, true);
      assert.ok(wcFile.length > 0);
      assert.equal(fs.existsSync(wcFile), false, "wait_change must remove baseline temp image_path");
    } finally {
      fs.rmSync(wcTmp, { recursive: true, force: true });
    }

    // 4. Linux windows_only expect_text without bound window calls wmctrl only once
    let wmctrlCalls = 0;
    const lxEng = unixPc.createEngine({
      platform: "linux",
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: (bin, args) => {
        if (bin === "which" && args[0] === "wmctrl") return "/usr/bin/wmctrl";
        if (bin === "wmctrl" && args[0] === "-lpxG") {
          wmctrlCalls += 1;
          return "0x02000001  0 1234  0 0 800 600  code.Code myhost SomeTitle\n";
        }
        return "";
      },
    });
    const lr = lxEng.executeTool("desktop_run", { script: 'expect_text "MissingText" 0' });
    assert.equal(lr.ok, false);
    assert.equal(wmctrlCalls, 1, "expect_text on unbound Linux windows_only must not double-call listWindows()");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("v644 regressions: desktop_observe defaults (compact/inline/path/invalid view), no cross-window coord_space hijack, kill_process fail-closed, batch abort, paint hardening, macOS dash guard, schema", () => {
  const { spawn } = require("node:child_process");
  const tmp = makeTmpDir("rudex-v644-");
  try {
    const cliCalls = [];
    const eng = unixPc.createEngine({
      platform: "darwin",
      tmpdir: tmp,
      env: { AGY_STUDIO_USER_DATA: tmp, PATH: "/opt/homebrew/bin:/usr/bin" },
      execFileSync: (bin, args) => {
        if (bin === "which") return `/opt/homebrew/bin/${args[0]}`;
        if (bin === "osascript" && args.includes("JavaScript")) {
          const code = args[args.indexOf("-e") + 1] || "";
          if (code.includes("CGWindowListCopyWindowInfo")) {
            return JSON.stringify([
              { hwnd: 11, pid: 50, process: "WinA", title: "WinA", x: 100, y: 200, width: 400, height: 300 },
              { hwnd: 22, pid: 51, process: "WinB", title: "WinB", x: 500, y: 600, width: 400, height: 300 },
            ]);
          }
          return JSON.stringify([{ role: "button", axRole: "AXButton", name: "Save", x: 10, y: 20, width: 40, height: 20 }]);
        }
        if (bin === "screencapture") {
          fs.writeFileSync(args[args.length - 1], makeTinyPng(200, 150));
          return "";
        }
        if (bin === "cliclick") { cliCalls.push(args); return ""; }
        if (bin === "ps") return "";
        return "";
      },
    });

    // 1. desktop_observe defaults: format="compact", explicit "full" preserved, invalid view -> INVALID_ARGS
    const uiaDefault = eng.executeTool("desktop_observe", { view: "uia", window: "WinA" });
    assert.equal(uiaDefault.ok, true);
    assert.equal(uiaDefault.format, "compact");
    assert.equal(uiaDefault.raw, undefined);
    const uiaFull = eng.executeTool("desktop_observe", { view: "uia", window: "WinA", format: "full" });
    assert.equal(uiaFull.ok, true);
    assert.equal(uiaFull.format, "full");
    assert.ok(typeof uiaFull.raw === "string");
    const badView = eng.executeTool("desktop_observe", { view: "nonexistent_view" });
    assert.equal(badView.ok, false);
    assert.equal(badView.error, "INVALID_ARGS");
    assert.match(String(badView.detail || ""), /screenshot/i);

    // 2. inline defaults to true on screenshot & crop (unlinks temp file); inline:false persists; path alias works & rejects escape
    const shotDef = eng.executeTool("desktop_observe", { view: "screenshot", window: "WinA" });
    assert.equal(shotDef.ok, true);
    assert.ok(shotDef._inline_image_base64 && shotDef._inline_image_base64.length > 0);
    assert.equal(shotDef.path, "");
    const shotDisk = eng.executeTool("desktop_observe", { view: "screenshot", window: "WinA", inline: false });
    assert.equal(shotDisk.ok, true);
    assert.equal(shotDisk._inline_image_base64, undefined);
    assert.ok(shotDisk.path && fs.existsSync(shotDisk.path));
    const customPath = path.join(tmp, "custom-shot.png");
    const shotPath = eng.executeTool("desktop_observe", { view: "screenshot", path: customPath, inline: false });
    assert.equal(shotPath.ok, true);
    assert.equal(fs.realpathSync(shotPath.path), fs.realpathSync(customPath));
    assert.ok(fs.existsSync(customPath));
    const badShotPath = eng.executeTool("desktop_observe", { view: "screenshot", path: path.join(REPO_ROOT, "..", "outside.png") });
    assert.equal(badShotPath.ok, false);
    assert.equal(badShotPath.error, "INVALID_ARGS");

    // 3. No cross-window coord_space silent hijack when targeting WinB (only WinA was captured)
    cliCalls.length = 0;
    const hijack = eng.executeTool("desktop_run", {
      window: "WinB",
      coord_space: "image",
      background: false,
      script: "click 50 50",
    });
    assert.equal(hijack.ok, false);
    assert.equal(hijack.results[0].error, "NO_WINDOW_CAPTURE");
    assert.equal(cliCalls.length, 0, "Must never click using another window's capture scale");
    // Unbound image click falls back cleanly (full-screen shot recorded above)
    const unboundClick = eng.executeTool("desktop_run", { coord_space: "image", background: false, script: "click 10 20" });
    assert.equal(unboundClick.ok, true);
    assert.equal(cliCalls.length, 1);

    // 4. kill_process fail-closed when ps returns empty (live process stays alive -> PROCESS_LOOKUP_FAILED; dead PID -> NOT_FOUND)
    const dummy = spawn(process.execPath, ["-e", "setTimeout(() => {}, 15000)"], { stdio: "ignore", windowsHide: true });
    try {
      const kpLive = eng.executeTool("desktop_windows", { action: "kill_process", pid: dummy.pid });
      assert.equal(kpLive.ok, false);
      assert.equal(kpLive.error, "PROCESS_LOOKUP_FAILED");
      assert.doesNotThrow(() => process.kill(dummy.pid, 0), "Dummy process must remain alive when ps lookup fails");
    } finally {
      try { dummy.kill("SIGKILL"); } catch (_e) {}
    }
    const kpMissing = eng.executeTool("desktop_windows", { action: "kill_process", pid: 999999999 });
    assert.equal(kpMissing.ok, false);
    assert.equal(kpMissing.error, "NOT_FOUND");

    // 5. desktop_run aborts subsequent steps on failure when stop_on_error is omitted (default true), continues when false
    const abortedRun = eng.executeTool("desktop_run", { script: "click 10 20; wait 0; wait 0", background: true });
    assert.equal(abortedRun.ok, false);
    assert.equal(abortedRun.stepsExecuted, 1);
    const abortedWinOnly = eng.executeTool("desktop_run", { script: "toggle @e1; wait 0", background: true });
    assert.equal(abortedWinOnly.ok, false);
    assert.equal(abortedWinOnly.stepsExecuted, 1);
    const contRun = eng.executeTool("desktop_run", { script: "toggle @e1; wait 0", background: true, stop_on_error: false });
    assert.equal(contRun.ok, false);
    assert.equal(contRun.stepsExecuted, 2);
    assert.equal(contRun.steps_completed, 1);

    // 6. desktop_paint commands_file rejects non-regular/symlink before reading & hides JSON snippet leaks
    const secretFile = path.join(tmp, "notjson.json");
    fs.writeFileSync(secretFile, "TOP_SECRET_TOKEN_XYZ_98765", "utf8");
    const badJson = eng.executeTool("desktop_paint", { action: "draw", commands_file: secretFile, open_in_paint: false });
    assert.equal(badJson.ok, false);
    assert.equal(badJson.error, "Invalid JSON in commands_file");
    assert.equal(badJson.error.includes("TOP_SECRET"), false);

    let fifoRead = false;
    const fifoEng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      fs: Object.assign({}, fs, {
        lstatSync: (p) => (path.resolve(String(p)) === path.resolve(secretFile)
          ? { isSymbolicLink: () => false, isFile: () => false, size: 0 }
          : fs.lstatSync(p)),
        statSync: (p) => (path.resolve(String(p)) === path.resolve(secretFile)
          ? { isSymbolicLink: () => false, isFile: () => false, size: 0 }
          : fs.statSync(p)),
        readFileSync: (p, ...rest) => {
          if (path.resolve(String(p)) === path.resolve(secretFile)) fifoRead = true;
          return fs.readFileSync(p, ...rest);
        },
      }),
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: () => "",
    });
    const fifoRes = fifoEng.executeTool("desktop_paint", { action: "draw", commands_file: secretFile, open_in_paint: false });
    assert.equal(fifoRes.ok, false);
    assert.equal(fifoRead, false, "FIFO/non-regular commands_file must never be passed to readFileSync");

    const symEng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      fs: Object.assign({}, fs, {
        lstatSync: (p) => (path.resolve(String(p)) === path.resolve(secretFile)
          ? { isSymbolicLink: () => true, isFile: () => false, size: 0 }
          : fs.lstatSync(p)),
      }),
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: () => "",
    });
    const symRes = symEng.executeTool("desktop_paint", { action: "draw", commands_file: secretFile, open_in_paint: false });
    assert.equal(symRes.ok, false);
    assert.match(String(symRes.error || ""), /symbolic link/i);

    // 7. desktop_paint action="paint" with image_path without vector commands passes through cleanly with Windows-only CIELAB note
    const paintPass = eng.executeTool("desktop_paint", { action: "paint", image_path: customPath, open_in_paint: false });
    assert.equal(paintPass.ok, true);
    assert.equal(paintPass.action, "paint");
    assert.match(String(paintPass.note || ""), /Windows-only/i);

    // loadImageRgbaUnix size cap guard (> 64 MiB rejected before readFileSync)
    let bigImgRead = false;
    const bigImgEng = unixPc.createEngine({
      platform: "linux",
      tmpdir: tmp,
      fs: Object.assign({}, fs, {
        statSync: (p) => (path.resolve(String(p)) === path.resolve(customPath)
          ? { isFile: () => true, size: 65 * 1024 * 1024 }
          : fs.statSync(p)),
        readFileSync: (p, ...rest) => {
          if (path.resolve(String(p)) === path.resolve(customPath)) bigImgRead = true;
          return fs.readFileSync(p, ...rest);
        },
      }),
      env: { DISPLAY: ":0", AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      execFileSync: () => "",
    });
    const bigRes = bigImgEng.executeTool("desktop_paint", { action: "composite", image_path: customPath, open_in_paint: false });
    assert.equal(bigRes.ok, false);
    assert.equal(bigImgRead, false);
    assert.match(String(bigRes.error || ""), /64 MiB/i);

    // 8. macOS launchTarget rejects leading '-' target; schema descriptions + listChanged: false
    const dashLaunch = eng.executeTool("desktop_windows", { action: "launch", target: "-n" });
    assert.equal(dashLaunch.ok, false);
    assert.match(String(dashLaunch.error || ""), /starting with '-'/i);

    const initMsg = eng.handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    assert.equal(initMsg.result.capabilities.tools.listChanged, false);
    const listMsg = eng.handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    for (const tool of listMsg.result.tools) {
      for (const [k, v] of Object.entries(tool.inputSchema.properties)) {
        assert.ok(typeof v.description === "string" && v.description.length > 0, `Unix schema ${tool.name}.${k} missing description`);
      }
    }

    // 9. Disabled PC Control tab path updated
    const disDir = makeTmpDir("rudex-dis-");
    try {
      fs.writeFileSync(path.join(disDir, "rudex_pc_config.json"), JSON.stringify({ enabled: false }), "utf8");
      const disEng = unixPc.createEngine({ platform: "linux", env: { AGY_STUDIO_USER_DATA: disDir } });
      const disRes = disEng.executeTool("desktop_observe", { view: "system" });
      assert.equal(disRes.ok, false);
      assert.ok(String(disRes.error || "").includes("Rudex Studio → Агент → ПК и ADB"));
    } finally {
      fs.rmSync(disDir, { recursive: true, force: true });
    }

    // 10. Windows rudex-pc.exe rebuilt binary smoke checks
    const winExe = path.join(PC_ENGINE_DIR, "bin", "rudex-pc.exe");
    if (process.platform === "win32" && fs.existsSync(winExe)) {
      const envWin = Object.assign({}, process.env, { AGY_STUDIO_USER_DATA: tmp });
      const winBadView = spawnSync(winExe, ["--direct", "desktop_observe", "--stdin"], {
        input: JSON.stringify({ view: "bogus_view" }),
        env: envWin,
        encoding: "utf8",
        timeout: 8000,
        windowsHide: true,
      });
      const bv = JSON.parse(String(winBadView.stdout || "{}").trim());
      assert.equal(bv.ok, false);
      assert.equal(bv.error, "INVALID_ARGS");

      const winBadPaint = spawnSync(winExe, ["--direct", "desktop_paint", "--stdin"], {
        input: JSON.stringify({ action: "paint", commands: [{ tool: "circle", cx: 10, cy: 10, r: 5 }] }),
        env: envWin,
        encoding: "utf8",
        timeout: 8000,
        windowsHide: true,
      });
      const bp = JSON.parse(String(winBadPaint.stdout || "{}").trim());
      assert.equal(bp.ok, false);
      assert.equal(bp.error, "INVALID_ARGS");
      assert.match(String(bp.detail || ""), /draw/i);

      const winClipAct = spawnSync(winExe, ["--direct", "desktop_run", "--stdin"], {
        input: JSON.stringify({ actions: [{ op: "clip_get" }] }),
        env: envWin,
        encoding: "utf8",
        timeout: 8000,
        windowsHide: true,
      });
      const ca = JSON.parse(String(winClipAct.stdout || "{}").trim());
      assert.equal(ca.ok, true, `Expected actions:[{op:'clip_get'}] to succeed, got: ${winClipAct.stdout}`);

      const winMcp = spawnSync(winExe, ["--mcp"], {
        input: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) + "\n",
        env: envWin,
        encoding: "utf8",
        timeout: 8000,
        windowsHide: true,
      });
      const wm = JSON.parse(String(winMcp.stdout || "").trim().split(/\r?\n/).filter(Boolean)[0]);
      const byName = Object.fromEntries(wm.result.tools.map((t) => [t.name, t.inputSchema.properties]));
      assert.ok(Array.isArray(byName.desktop_observe.view.enum));
      assert.ok(Array.isArray(byName.desktop_observe.format.enum));
      assert.ok(byName.desktop_observe.path);
      assert.ok(Array.isArray(byName.desktop_run.coord_space.enum));
      assert.ok(Array.isArray(byName.desktop_run.after.enum));
      assert.ok(byName.desktop_run.script.description.includes("wait_settle 2000"));
      assert.ok(Array.isArray(byName.desktop_windows.action.enum));
      assert.ok(Array.isArray(byName.desktop_windows.background_style.enum));
      assert.ok(Array.isArray(byName.desktop_paint.action.enum));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("PC screenshot reuses captured bytes and internal waits avoid screenshot history maintenance", () => {
  const tmp = makeTmpDir("rudex-fast-shot-");
  let reads = 0, scans = 0;
  try {
    const eng = unixPc.createEngine({
      platform: "darwin", tmpdir: tmp,
      env: { AGY_STUDIO_USER_DATA: tmp, PATH: "/usr/bin" },
      fs: Object.assign({}, fs, {
        readFileSync(file, ...args) {
          if (String(file).endsWith(".png")) reads++;
          return fs.readFileSync(file, ...args);
        },
        readdirSync(...args) { scans++; return fs.readdirSync(...args); },
      }),
      execFileSync(bin, args) {
        if (bin === "screencapture") fs.writeFileSync(args.at(-1), makeTinyPng(100, 50));
        return "";
      },
    });
    const res = eng.executeTool("desktop_observe", { view: "screenshot", inline: true });
    assert.equal(res.ok, true);
    assert.equal(reads, 1);
    assert.equal(res._inline_image_base64, makeTinyPng(100, 50).toString("base64"));
    const previous = scans;
    const r = eng.executeTool("desktop_run", { script: "wait_settle 15" });
    assert.ok(r.ok);
    assert.ok(reads > 1);
    assert.equal(scans, previous);
    assert.equal(fs.readdirSync(tmp, {recursive:true}).some(x => String(x).endsWith(".png")), false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("MCP byte decoder accepts arbitrary UTF-8 fragmentation, LF/CRLF, mixed frames and final JSON without LF", () => {
  const {createDecoder} = require("../skills/rudex/scripts/mcp-stdio.js");
  const a = JSON.stringify({id:1, text:"Ёж 🦊"});
  const b = JSON.stringify({id:2, text:"東京"});
  const stream = Buffer.from(a + "\r\nContent-Type: application/json\r\nContent-Length: " + Buffer.byteLength(b) +
    "\r\n\r\n" + b + "content-length: " + Buffer.byteLength(a) + "\n\n" + a + b);
  for (const n of [1,2,3,7,15,16,24,64,stream.length]) {
    const found = [];
    const reader = createDecoder((s, framed) => found.push([JSON.parse(s).id,framed]), assert.fail);
    for(let i=0;i<stream.length;i+=n) reader.push(stream.subarray(i,i+n));
    reader.end();
    assert.deepEqual(found, [[1,false],[2,true],[1,true],[2,false]]);
  }
});

test("MCP decoder rejects ambiguous/truncated frames and recovers after oversized NDJSON", () => {
  const {createDecoder} = require("../skills/rudex/scripts/mcp-stdio.js");
  for (const header of ["Content-Length: 3\nContent-Length: 4\n\n", "Content-Length: 2x\n\n",
    "Content-Type: json\n\n", "Content-Length: 500\n\n", "Content-Type: " + "x".repeat(65537)]) {
    const errors = [];
    const reader = createDecoder(assert.fail, (e) => errors.push(e));
    reader.push(Buffer.from(header + "{}\n")); reader.end();
    assert.equal(errors.length, 1);
  }
  const lines = [];
  const reader = createDecoder(line => lines.push(line), () => lines.push("error"));
  const unit = Buffer.alloc(65536, 97);
  for (let i=0;i<257;i++) reader.push(unit);
  reader.push(Buffer.from('\n{}\n')); reader.end();
  assert.deepEqual(lines, ["error", "{}"]);
});

test("All Node MCP bridges preserve per-request framing through EOF and flush final output", () => {
  const body = JSON.stringify({jsonrpc:"2.0",id:2,method:"ping"});
  for(const entry of ["pc-engine/rudex-pc-unix.js","phone-engine/rudex-phone.js","ssh-engine/rudex-ssh.js"]) {
    const r = spawnSync(process.execPath,[path.join(PC_ENGINE_DIR,"..",entry),"--mcp"],{
      input: body.replace('"id":2','"id":1') + '\nContent-Length: ' + Buffer.byteLength(body) + '\r\n\r\n' + body +
        body.replace('"id":2','"id":3'), encoding:"utf8", timeout:8000,
    });
    assert.equal(r.status,0,entry + r.stderr);
    assert.equal((r.stdout.match(/Content-Length:/g)||[]).length,1);
    assert.match(r.stdout,/Content-Length: \d+\r\n\r\n\{[^}]*"id":2/);
    for(const id of [1,2,3]) assert.ok(r.stdout.includes('"id":'+id), entry);
  }
});

test("MCP decoder discards exactly one oversized framed message and rejects an overlong header", () => {
  const { createDecoder } = require("../skills/rudex/scripts/mcp-stdio.js");
  const huge = Buffer.alloc(16 * 1024 * 1024 + 8, 97);
  const events = [];
  const reader = createDecoder(s => events.push(s), (e, framed) => events.push(framed));
  reader.push(Buffer.from("Content-Length: " + huge.length + "\n\n"));
  reader.push(huge.subarray(0, huge.length - 1));
  reader.push(Buffer.from("a{}\n"));
  reader.end();
  assert.deepEqual(events, [true, "{}"]);
  const bad = createDecoder(assert.fail, (e, framed, fatal) => events.push(fatal));
  huge.write("Content-Type: ");
  bad.push(huge);
  bad.push(Buffer.from("\n{}\n"));
  bad.end();
  assert.deepEqual(events, [true, "{}", true]);
});
