"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const zlib = require("node:zlib");
const crypto = require("node:crypto");

const phone = require(path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "rudex-phone.js"));

// Hermetic process-wide isolation so tests never read host %APPDATA%\Antigravity\rudex_phone_config.json
const _TEST_ISOLATED_PHONE_USER_DATA = !process.env.RUDEX_USER_DATA_DIR && !process.env.AGY_STUDIO_USER_DATA
  ? fs.mkdtempSync(path.join(os.tmpdir(), "rudex-phone-test-ud-"))
  : "";
if (_TEST_ISOLATED_PHONE_USER_DATA) {
  process.env.AGY_STUDIO_USER_DATA = _TEST_ISOLATED_PHONE_USER_DATA;
  process.on("exit", () => {
    try { fs.rmSync(_TEST_ISOLATED_PHONE_USER_DATA, { recursive: true, force: true }); } catch {}
  });
}

// Inject the entire transport. No daemon, sockets, user profile or installed SDK.
function phoneFixture(t, config = {}) {
  const engine = phone.createPhoneEngine({
    config: { enabled: true, persistentShell: false, imageBackend: "none", ...config },
    autoStartDaemon: false, env: {}, spawnFn: () => assert.fail("unexpected process"),
  });
  t.after(() => engine.destroy());
  const calls = [];
  const c = engine.client;
  c.connectSocket = async () => assert.fail("unexpected socket");
  c.getVersion = async () => ({ version: 41, hex: "0029" });
  c.listDevices = async () => phone.parseDevicesLong("tablet device\ntv device\nold offline\n");
  c.shellOneshot = async (serial, command, options) => {
    calls.push({ serial, command, options });
    return { ok: true, stdout: "", exitCode: 0, transport: "oneshot" };
  };
  return { engine, c, calls, devices: args => engine.executeTool("phone_devices", args) };
}

test("Phone brief | focus only, work profiles, no window titles or fallback to stale foreground", async (t) => {
  const { engine, c, calls, devices } = phoneFixture(t, { readOnly: true });
  const base = c.shellOneshot;
  let stdout = "  mCurrentFocus=Window{f432 u10 org.example.tv/.Player}\n";
  c.shellOneshot = async (...args) => ({ ...await base(...args), stdout });
  const request = { action: "info", detail: "brief", serial: "tv" };
  const res = await devices(request);
  assert.equal(res.ok, true);
  assert.equal(res.focused_activity, "org.example.tv/.Player");
  assert.equal(res.interfaces, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].serial, "tv");
  assert.equal(calls[0].options.timeoutMs, 3000);
  assert.match(calls[0].command, /mCurrentFocus/);
  assert.doesNotMatch(calls[0].command, /getprop|battery|screencap|uiautomator|default_input_method|addr show/);
  engine.deviceState.get("tv").nodes = [{ text: "previous" }];
  stdout = "mCurrentFocus=Window{abcd u10 PRIVATE_TITLE}\nmFocusedApp=ActivityRecord{abcd u10 org.example.tv/.Player}";
  const missing = await devices(request);
  assert.equal(missing.ok, false);
  assert.equal(missing.error_code, "FOCUS_UNAVAILABLE");
  assert.equal(missing.focused_activity, null);
  assert.equal(engine.deviceState.get("tv").nodes.length, 0);
  assert.doesNotMatch(JSON.stringify(missing), /PRIVATE_TITLE/);
  await assert.rejects(devices({ ...request, detail: "bad" }), { code: "INVALID_ARGS" });
  assert.equal(calls.length, 2);
  assert.deepEqual(phone.getToolsSchema()[0].inputSchema.properties.detail.enum, ["brief", "full"]);
});

test("Phone brief | warmup honors serial and rejects bad targets without another shell", async (t) => {
  const { devices, calls, c } = phoneFixture(t);
  const req = serial => devices({ action: "warmup", serial });
  const one = await req("tv");
  assert.deepEqual(one.warmed.map(d => d.serial), ["tv"]);
  assert.deepEqual(one.devices.map(d => d.serial), ["tv"]);
  await assert.rejects(req("old"), { code: "DEVICE_OFFLINE" });
  await assert.rejects(req("other"), { code: "DEVICE_NOT_FOUND" });
  await assert.rejects(req("auto"), { code: "AMBIGUOUS_DEVICE" });
  for (const serial of [false, ["tv"], "", "a".repeat(129), "tv\x00"]) {
    await assert.rejects(req(serial), { code: "INVALID_SERIAL" });
  }
  assert.deepEqual(calls.map(x => x.serial), ["tv"]);
  const all = await devices({ action: "warmup" });
  assert.deepEqual(all.warmed.map(d => d.serial), ["tablet", "tv"]);
  c.shellOneshot = async () => ({ ok: false, exitCode: 1, stdout: "" });
  assert.equal((await req("tv")).ok, false);
  c.listDevices = async () => phone.parseDevicesLong("tv device");
  await assert.rejects(devices({ action: "info", serial: ["other"] }), { code: "INVALID_SERIAL" });
  const bad = phoneFixture(t, { defaultSerial: "a".repeat(129) });
  bad.c.listDevices = c.listDevices;
  await assert.rejects(bad.devices({ action: "info" }), { code: "INVALID_SERIAL" });
  assert.equal(bad.calls.length, 0);
});

test("Phone brief | disconnect and display changes clear stale UI on the intended serial", async (t) => {
  const { devices, c, engine } = phoneFixture(t);
  const st = { nodes: [{ text: "old" }], observedAt: Date.now(), physicalSize: [320, 480], imageSize: [160, 240] };
  engine.deviceState.set("tv", st);
  engine.deviceState.set("tablet:5555", { sdk: 34 });
  c.shellOneshot = async () => ({ ok: true, stdout: "WMSIZE=Physical size: 480x320\nFOCUS=Window{abc u10 org.example/.Main}" });
  const full = await devices({ action: "info", serial: "tv" });
  assert.equal(full.focused_activity, "org.example/.Main");
  assert.equal(st.nodes.length, 0);
  assert.equal(st.observedAt, 0);
  assert.equal(st.imageSize, null);
  const disconnected = [];
  c.hostQuery = async cmd => { disconnected.push(cmd); return "ok"; };
  await assert.rejects(devices({ action: "disconnect", address: [] }), { code: "INVALID_ARGS" });
  await devices({ action: "disconnect", address: "tablet" });
  assert.deepEqual(disconnected, ["host:disconnect:tablet"]);
  assert.deepEqual([...engine.deviceState.keys()], ["tv"]);
  await devices({ action: "disconnect" });
  assert.equal(engine.deviceState.size, 0);
});

test("Phone brief | preserve usable UI if image is invalid, avoid temp writes in read-only", async (t) => {
  const { engine, c, calls } = phoneFixture(t, { readOnly: true });
  const base = c.shellOneshot;
  c.execRaw = async () => Buffer.from("no PNG");
  const observe = () => engine.executeTool("phone_observe", { mode: "both", serial: "tv" });
  const xml = '<hierarchy rotation="0"><node class="android.widget.Button" text="Play" bounds="[10,10][50,50]" clickable="true" /></hierarchy>';
  c.shellOneshot = async (...args) => ({ ...await base(...args), stdout: xml });
  const r = await observe();
  assert.equal(r.partial, true);
  assert.equal(r.screen_error, "SCREENCAP_INVALID");
  assert.equal(r.node_count, 1);
  assert.equal(r.screen, undefined);
  assert.match(r.ui_dsl, /Play/);
  c.execRaw = async () => { throw new phone.AdbProtocolError("offline", "DEVICE_OFFLINE"); };
  await assert.rejects(observe(), { code: "DEVICE_OFFLINE" });
  c.execRaw = async () => Buffer.from("no PNG");
  c.shellOneshot = async (...args) => ({ ...await base(...args), stdout: "ENXIO /dev/tty" });
  await assert.rejects(observe(), { code: "SCREENCAP_INVALID" });
  assert.ok(calls.every(call => !call.command.includes("/data/local/tmp/")));
});

// =============================================================================
// Synthetic Minimal 8-bit RGB PNG Generator (zero deps)
// =============================================================================

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

function makeSyntheticPng(width, height, variant = 0) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const px = rowOff + 1 + x * 3;
      if (variant === 0) {
        // Horizontal + vertical distinct gradient blocks for deterministic non-zero dHash
        const r = x < width / 2 ? 230 : 30;
        const g = y < height / 2 ? 190 : 45;
        const b = ((x * 255) / width) | 0;
        raw[px] = r; raw[px + 1] = g; raw[px + 2] = b;
      } else if (variant === 1) {
        // Slightly perturbed (1 tiny pixel change -> same dHash!)
        const r = x < width / 2 ? 230 : 30;
        const g = y < height / 2 ? 190 : 45;
        const b = ((x * 255) / width) | 0;
        raw[px] = (x === 0 && y === 0) ? 229 : r;
        raw[px + 1] = g;
        raw[px + 2] = b;
      } else {
        // Inverted contrast -> large Hamming distance!
        const r = x < width / 2 ? 20 : 240;
        const g = y < height / 2 ? 30 : 220;
        const b = (255 - ((x * 255) / width)) | 0;
        raw[px] = r; raw[px + 1] = g; raw[px + 2] = b;
      }
    }
  }
  const idat = zlib.deflateSync(raw, { level: 1 });
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
}

// =============================================================================
// Mock ADB Smartsocket TCP Server (127.0.0.1:<ephemeral>)
// Supports host:*, transport:<serial>, exec:sh -s (persistent), exec:screencap -p,
// tcpip:<port>, and native sync: (STAT, LIST, RECV, SEND, QUIT).
// =============================================================================

function createMockAdbServer(initialOpts = {}) {
  const state = {
    versionHex: "0029",
    devices: initialOpts.devices || [
      { serial: "MOCKPHONE001", state: "device", product: "rodin_global", model: "2412DPC0AG", device: "rodin", transport_id: 1 },
    ],
    mdns: initialOpts.mdns || "adb-MOCKPHONE001-xyz\t_adb-tls-connect._tcp.\t192.168.1.50:41235\n",
    files: new Map(), // remotePath -> { data: Buffer, mode: number, mtime: number }
    pngBuffer: initialOpts.pngBuffer || makeSyntheticPng(122, 271, 0),
    uiaMode: "ok", // "ok" | "idle_timeout" | "hang" | "empty" | "permission_denied"
    uiaXml: initialOpts.uiaXml || `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<hierarchy rotation="0">
  <node index="0" text="" resource-id="" class="android.widget.FrameLayout" bounds="[0,0][1220,2712]" clickable="false" enabled="true">
    <node index="1" text="Подключить" resource-id="su.happ.proxyutility:id/btn_connect" class="android.widget.Button" content-desc="Connect VPN" bounds="[410,560][810,760]" clickable="true" enabled="true" />
    <node index="2" text="Подключить" resource-id="su.happ.proxyutility:id/btn_connect" class="android.widget.Button" content-desc="Connect VPN" bounds="[410,560][810,760]" clickable="true" enabled="true" />
    <node index="3" text="Germany | V2 StreamSplit" resource-id="su.happ.proxyutility:id/srv_title" class="android.widget.TextView" content-desc="" bounds="[80,1480][960,1630]" clickable="true" enabled="true" />
    <node index="4" text="" resource-id="su.happ.proxyutility:id/search_box" class="android.widget.EditText" content-desc="Поиск серверов" bounds="[60,200][1160,320]" clickable="true" enabled="true" focused="true" />
    <node index="5" text="Автоподключение" resource-id="su.happ.proxyutility:id/sw_auto" class="android.widget.Switch" content-desc="" bounds="[80,1800][1140,1920]" clickable="true" checkable="true" checked="true" enabled="true" />
    <node index="6" text="" resource-id="" class="android.view.View" content-desc="" bounds="[0,0][1220,2712]" clickable="false" enabled="true" />
  </node>
</hierarchy>`,
    adbKeyboardInstalled: false,
    adbKeyboardState: null, // optional: "active" | "inactive" | "none"
    denyInjectEvents: false,
    tvOnlyPackages: new Set(),
    noLauncherPackages: new Set(),
    hostKills: 0,
    shellCommands: [],
    shellConnections: 0,
    dropNextShellAfterConnect: false,
    splitCyrillicChunks: false,
    rejectExecShell: false,
    malformedTagOnce: false,
    failNextCommand: null,
  };

  function sendLenStr(sock, str) {
    const b = Buffer.from(str, "utf8");
    const hex = b.length.toString(16).padStart(4, "0");
    sock.write(Buffer.concat([Buffer.from("OKAY" + hex, "ascii"), b]));
  }

  function sendFail(sock, msg) {
    const b = Buffer.from(msg, "utf8");
    const hex = b.length.toString(16).padStart(4, "0");
    sock.write(Buffer.concat([Buffer.from("FAIL" + hex, "ascii"), b]));
  }

  function evalShellCmd(cmd) {
    state.shellCommands.push(cmd);
    if (cmd.includes("getprop ro.build.version.sdk") && !cmd.includes("MODEL=$(getprop")) {
      return { out: `${state.sdkProp !== undefined ? state.sdkProp : "34"}\n`, rc: 0 };
    }
    if (cmd.includes("echo SECRET_SPAN_OUTPUT")) {
      return { out: "P".repeat(260) + " vless://LEAK_HEAD_" + "Z".repeat(400) + "_LEAK_TAIL " + "Q".repeat(20) + "\n", rc: 0 };
    }
    if (cmd.includes("echo HANG_ONESHOT")) {
      return { hang: true };
    }
    if (cmd.includes("uiautomator dump")) {
      if (state.uiaMode === "null_root") return { out: "ERROR: null root node returned by UiTestAutomationBridge.\n", rc: 1 };
      if (state.uiaMode === "secret_err") return { out: "ERROR: failed dumping vless://uia-secret@1.2.3.4:443?token=tok123\n", rc: 1 };
      if (state.uiaMode === "idle_timeout") return { out: "ERROR: could not get idle state.\n", rc: 1 };
      if (state.uiaMode === "permission_denied") return { out: "java.lang.SecurityException: Permission denial: INJECT_EVENTS\n", rc: 1 };
      if (state.uiaMode === "empty") return { out: "<?xml version='1.0'?><hierarchy rotation=\"0\"><node class=\"android.view.View\" bounds=\"[0,0][1220,2712]\" /></hierarchy>\n", rc: 0 };
      if (state.uiaMode === "hang") return { hang: true };
      if (state.uiaMode === "tty_enxio_stdout_ok") {
        if (cmd.includes("/dev/tty")) return { out: "ERROR: could not open /dev/tty: ENXIO (No such device or address)\n", rc: 1 };
        if (cmd.includes("/dev/stdout")) return { out: state.uiaXml + "\n", rc: 0 };
      }
      if (state.uiaMode === "tty_enxio_tmpfile_ok") {
        if (cmd.includes("/dev/tty")) return { out: "ERROR: /dev/tty: No such device or address\n", rc: 1 };
        if (cmd.includes("/dev/stdout")) return { out: "ERROR: failed writing to /dev/stdout\n", rc: 1 };
        const mTmp = /\/data\/local\/tmp\/\.rdx_ui_[0-9a-f]{12}\.xml/.exec(cmd);
        if (mTmp) return { out: `UI hierchary dumped to: ${mTmp[0]}\n` + state.uiaXml + "\n", rc: 0 };
      }
      if (state.uiaMode === "tty_enxio_stdout_idle") {
        if (cmd.includes("/dev/tty")) return { out: "ERROR: /dev/tty: ENXIO\n", rc: 1 };
        if (cmd.includes("/dev/stdout")) return { out: "ERROR: could not get idle state.\n", rc: 1 };
      }
      return { out: state.uiaXml + "\nUI hierchary dumped to: /dev/tty\n", rc: 0 };
    }
    if (cmd.includes("MODEL=$(getprop")) {
      return {
        out: [
          "MODEL=2412DPC0AG",
          "BRAND=Xiaomi",
          "DEVICE=rodin",
          "PRODUCT=rodin_global",
          "ANDROID=16",
          "SDK=36",
          "ABI=arm64-v8a",
          "WMSIZE=Physical size: 1220x2712|",
          "WMDENS=Physical density: 480|",
          "BAT=  level: 84|  temperature: 315|",
          "FOCUS=  mCurrentFocus=Window{abc u0 su.happ.proxyutility/su.happ.proxyutility.MainActivity}|",
          "SCREEN=  mWakefulness=Awake|",
          "IP=ccmni2:10.1.2.3/32|tun0:26.26.26.1/30|",
          `IME=${state.adbKeyboardInstalled ? "com.android.adbkeyboard/.AdbIME" : "com.google.android.inputmethod.latin/com.android.inputmethod.latin.LatinIME"}`,
        ].join("\n") + "\n",
        rc: 0,
      };
    }
    if (cmd.includes("default_input_method") && cmd.includes("adbkeyboard")) {
      const kbState = state.adbKeyboardState || (state.adbKeyboardInstalled ? "active" : "none");
      if (kbState === "active") {
        return { out: "com.android.adbkeyboard/.AdbIME\npackage:com.android.adbkeyboard\n", rc: 0 };
      }
      if (kbState === "inactive") {
        return { out: "com.google.android.inputmethod.latin/.LatinIME\npackage:com.android.adbkeyboard\n", rc: 0 };
      }
      return { out: "com.google.android.inputmethod.latin/.LatinIME\n", rc: 0 };
    }
    if (state.denyInjectEvents && /\binput\s+(?:tap|swipe|keyevent|text)\b/.test(cmd)) {
      return {
        out: "Exception occurred while executing 'tap':\njava.lang.SecurityException: Injecting input events requires INJECT_EVENTS permission\n",
        rc: 0, // intentionally 0 to verify detection even when ROM returns exit 0
      };
    }
    if (cmd.startsWith("monkey -p ")) {
      const mPkg = /monkey -p '([^']+)'/.exec(cmd);
      const pkg = mPkg ? mPkg[1] : "";
      if (state.noLauncherPackages.has(pkg)) {
        return { out: "** No activities found to run, monkey aborted.\n", rc: 252 };
      }
      if (state.tvOnlyPackages.has(pkg)) {
        if (cmd.includes("LEANBACK_LAUNCHER")) {
          return { out: "Events injected: 1\n", rc: 0 };
        }
        return { out: "** No activities found to run, monkey aborted.\n", rc: 252 };
      }
      return { out: "Events injected: 1\n", rc: 0 };
    }
    if (cmd.includes("wm size")) {
      return {
        out: state.overrideWmSize
          ? "Physical size: 1220x2712\nOverride size: 1080x2400\n"
          : "Physical size: 1220x2712\n",
        rc: 0,
      };
    }
    if (cmd.includes("echo CYRILLIC_TEST")) return { out: "Привет мир — тест кириллицы 🚀\n", rc: 0, splitUtf8: true };
    if (cmd.includes("echo BIG_OUTPUT")) return { out: "A".repeat(12000) + "TAIL_MARKER_XYZ\n", rc: 0 };
    if (cmd.includes("echo BIG_EMDASH")) return { out: "—".repeat(2000), rc: 0 }; // 6000 UTF-8 bytes, no trailing newline
    if (cmd.includes("echo BIG_EMOJI")) return { out: "🚀".repeat(1500), rc: 0 }; // 6000 UTF-8 bytes, 4-byte surrogate pairs
    if (cmd.includes("echo SLOW_CMD")) return { out: "slow_ok\n", rc: 0, delayMs: 25 };
    if (cmd.includes("echo DROP_NOW")) return { drop: true };
    if (cmd.includes("exit 7")) return { out: "boom\n", rc: 7 };
    if (cmd.includes("echo ok")) return { out: "ok\n", rc: 0 };
    if (cmd.includes("am start -a android.intent.action.VIEW")) {
      if (cmd.includes("badscheme://") || cmd.includes("-d 'vless://")) {
        return { out: "Starting: Intent { act=android.intent.action.VIEW dat=vless://secret-xyz }\nError: Activity not started, unable to resolve Intent { act=android.intent.action.VIEW dat=vless://secret-xyz flg=0x10000000 }\n", rc: 0 };
      }
      if (cmd.includes("happ://deliver-top")) {
        return { out: "Starting: Intent { act=android.intent.action.VIEW dat=happ://deliver-top }\nWarning: Activity not started, intent has been delivered to currently running top-most instance.\n", rc: 0 };
      }
      if (cmd.includes("bareerr://")) {
        return { out: "Error: Failed to parse intent component\n", rc: 0 };
      }
      return { out: "Starting: Intent { act=android.intent.action.VIEW dat=happ://add/secret-token-123 }\n", rc: 0 };
    }
    if (cmd.includes("VERBATIM_QUOTE_PROBE")) {
      return { out: cmd + "\n", rc: 0, splitUtf8: true };
    }
    if (cmd.includes("rm -f") || cmd.includes("rm -rf")) {
      const m = /'([^']+)'/.exec(cmd) || /rm\s+-r?f\s+(\S+)/.exec(cmd);
      if (m) state.files.delete(m[1]);
      return { out: "", rc: 0 };
    }
    const scFile = /screencap\s+-p\s+(\/data\/local\/tmp\/\S+)/.exec(cmd);
    if (scFile) {
      if (state.filePullPngBuffer) {
        state.files.set(scFile[1], { data: state.filePullPngBuffer, mode: 0o100644, mtime: Math.floor(Date.now() / 1000) });
        return { out: "", rc: 0 };
      }
      return { out: "", rc: 1 };
    }
    return { out: "DONE\n", rc: 0 };
  }

  const sockets = new Set();
  const server = net.createServer((sock) => {
    sockets.add(sock);
    sock.on("close", () => sockets.delete(sock));
    let mode = "adb"; // "adb" | "shell" | "sync"
    let selectedSerial = null;
    let buf = Buffer.alloc(0);
    let syncSendState = null;

    function processAdb() {
      while (mode === "adb" && buf.length >= 4) {
        const lenHex = buf.toString("ascii", 0, 4);
        const len = parseInt(lenHex, 16);
        if (buf.length < 4 + len) return;
        const cmd = buf.toString("utf8", 4, 4 + len);
        buf = buf.subarray(4 + len);

        if (state.rawResponseOnce) {
          const raw = state.rawResponseOnce;
          state.rawResponseOnce = null;
          sock.write(raw);
          sock.end();
          return;
        }
        if (state.malformedTagOnce) {
          state.malformedTagOnce = false;
          sock.write("JUNK");
          sock.end();
          return;
        }
        if (state.failNextCommand) {
          const msg = state.failNextCommand;
          state.failNextCommand = null;
          sendFail(sock, msg);
          sock.end();
          return;
        }
        if (cmd === "host:version") {
          state.versionRequests = (state.versionRequests || 0) + 1;
          sendLenStr(sock, state.versionHex);
          sock.end();
        } else if (cmd === "host:kill") {
          state.hostKills += 1;
          sock.write("OKAY");
          sock.end();
        } else if (cmd === "host:devices-l") {
          const lines = state.devices.map((d) => `${d.serial} ${d.state} product:${d.product} model:${d.model} device:${d.device} transport_id:${d.transport_id}`).join("\n");
          sendLenStr(sock, lines ? lines + "\n" : "");
          sock.end();
        } else if (cmd === "host:mdns:services") {
          sendLenStr(sock, state.mdns);
          sock.end();
        } else if (cmd.startsWith("host:connect:")) {
          const addr = cmd.slice("host:connect:".length);
          sendLenStr(sock, `connected to ${addr}`);
          sock.end();
        } else if (cmd.startsWith("host:disconnect:")) {
          const addr = cmd.slice("host:disconnect:".length);
          sendLenStr(sock, addr ? `disconnected ${addr}` : "disconnected everything");
          sock.end();
        } else if (cmd.startsWith("host:pair:")) {
          sendLenStr(sock, state.pairResponse || "Successfully paired to 192.168.1.50:37123 [guid=abc]");
          sock.end();
        } else if (cmd.startsWith("host:transport:")) {
          const ser = cmd.slice("host:transport:".length);
          const dev = state.devices.find((d) => d.serial === ser);
          if (!dev) { sendFail(sock, `device '${ser}' not found`); sock.end(); return; }
          if (dev.state !== "device") { sendFail(sock, `device ${dev.state}`); sock.end(); return; }
          selectedSerial = ser;
          sock.write("OKAY");
        } else if (cmd === "host:transport-any") {
          const online = state.devices.filter((d) => d.state === "device");
          if (online.length !== 1) { sendFail(sock, online.length === 0 ? "no devices/emulators found" : "more than one device"); sock.end(); return; }
          selectedSerial = online[0].serial;
          sock.write("OKAY");
        } else if (cmd === "exec:screencap -p") {
          sock.write("OKAY");
          sock.end(state.pngBuffer);
        } else if (cmd.startsWith("tcpip:")) {
          const port = cmd.slice(6);
          sock.write("OKAY");
          sock.end(`restarting in TCP mode port: ${port}\n`);
        } else if (cmd === "exec:sh -s" || cmd === "shell:sh -s") {
          if (cmd === "exec:sh -s" && state.rejectExecShell) {
            sendFail(sock, "closed");
            sock.end();
            return;
          }
          state.shellConnections += 1;
          sock.write("OKAY");
          mode = "shell";
          processShell();
          return;
        } else if (cmd.startsWith("exec:") || cmd.startsWith("shell:")) {
          const raw = cmd.slice(cmd.indexOf(":") + 1);
          state.lastRawOneshot = raw;
          const mEval = /^\( eval '([\s\S]*)' \) <\/dev\/null 2>&1; printf '\\n%s%s:%d\\n' '([^']+)' '([^']+)' "\$\?"$/.exec(raw);
          const unquote = (q) => q.replace(/'\"'\"'/g, "'").replace(/\n$/, "");
          const inner = mEval ? unquote(mEval[1]) : raw;
          const tok = mEval ? (mEval[2] + mEval[3]) : null;
          const r = evalShellCmd(inner);
          sock.write("OKAY");
          if (r.hang) return;
          const body = tok ? `${r.out}\n${tok}:${r.rc}\n` : r.out;
          sock.end(Buffer.from(body, "utf8"));
        } else if (cmd === "sync:") {
          sock.write("OKAY");
          mode = "sync";
          processSync();
          return;
        } else {
          sendFail(sock, `unknown host service: ${cmd}`);
          sock.end();
        }
      }
    }

    function processShell() {
      const endRe = /; printf '\\n%s%s:%d\\n' '(__RDX_P_)' '([a-f0-9]+__)' "\$\?"\n/;
      const rdyRe = /(?:stty -echo 2>\/dev\/null; )?printf '(?:\\n)?%s%s\\n' '(__RDX_RDY_)' '([a-f0-9]+__)'\n/;
      while (mode === "shell" && buf.length > 0) {
        const txt = buf.toString("utf8");
        const mRdy = rdyRe.exec(txt);
        if (mRdy && mRdy.index === 0) {
          const fullLine = mRdy[0];
          buf = buf.subarray(Buffer.byteLength(fullLine, "utf8"));
          // Simulate PTY echoing raw command line in `shell:` mode before executing printf!
          if (state.echoPtyHandshake) {
            sock.write(fullLine.replace(/\n/g, "\r\n"));
          }
          sock.write(`${mRdy[1]}${mRdy[2]}\n`);
          continue;
        }
        const mEnd = endRe.exec(txt);
        if (!mEnd) return;
        const consumedStr = txt.slice(0, mEnd.index + mEnd[0].length);
        buf = buf.subarray(Buffer.byteLength(consumedStr, "utf8"));
        state.lastRawShellPayload = consumedStr;
        if (state.dropNextShellAfterConnect) {
          state.dropNextShellAfterConnect = false;
          sock.destroy();
          return;
        }
        const prefix = txt.slice(0, mEnd.index);
        const mEval = /^\( eval '([\s\S]*)' \) <\/dev\/null 2>&1$/.exec(prefix);
        if (!mEval) continue;
        const inner = mEval[1].replace(/'\"'\"'/g, "'").replace(/\n$/, "");
        const marker = mEnd[1] + mEnd[2];
        const r = evalShellCmd(inner);
        if (r.drop) { sock.destroy(); return; }
        if (r.hang) continue;
        const warmup = initialOpts.warmDelayMs && inner.includes("echo ok");
        if (warmup) {
          r.delayMs = initialOpts.warmDelayMs;
          state.activeWarm = (state.activeWarm || 0) + 1;
          state.maxWarm = Math.max(state.maxWarm || 0, state.activeWarm);
        }
        const emit = () => {
          if (warmup) state.activeWarm--;
          if (sock.destroyed) return;
          const fullBuf = Buffer.from(`${r.out}\n${marker}:${r.rc}\n`, "utf8");
          if (r.splitUtf8 || state.splitCyrillicChunks) {
            let idx = 0;
            const sendNext = () => {
              if (sock.destroyed || idx >= fullBuf.length) return;
              const step = idx < 30 ? 1 : (idx > fullBuf.length - 25 ? 3 : 7);
              sock.write(fullBuf.subarray(idx, Math.min(fullBuf.length, idx + step)));
              idx += step;
              if (idx < fullBuf.length) setTimeout(sendNext, 1);
            };
            sendNext();
          } else {
            sock.write(fullBuf);
          }
        };
        if (r.delayMs) setTimeout(emit, r.delayMs);
        else emit();
      }
    }

    function syncHdr(id, arg) {
      const b = Buffer.alloc(8);
      b.write(id, 0, 4, "ascii");
      b.writeUInt32LE(arg >>> 0, 4);
      return b;
    }

    function syncFail(msg) {
      const m = Buffer.from(msg, "utf8");
      sock.write(Buffer.concat([syncHdr("FAIL", m.length), m]));
    }

    function processSync() {
      while (mode === "sync") {
        if (syncSendState) {
          if (buf.length < 8) return;
          const tag = buf.toString("ascii", 0, 4);
          const arg = buf.readUInt32LE(4);
          if (tag === "DATA") {
            if (buf.length < 8 + arg) return;
            syncSendState.chunks.push(Buffer.from(buf.subarray(8, 8 + arg)));
            buf = buf.subarray(8 + arg);
          } else if (tag === "DONE") {
            buf = buf.subarray(8);
            const full = Buffer.concat(syncSendState.chunks);
            state.files.set(syncSendState.path, { data: full, mode: 0o100000 | syncSendState.mode, mtime: arg });
            syncSendState = null;
            sock.write(syncHdr("OKAY", 0));
          } else {
            syncSendState = null;
            syncFail("bad SEND packet " + tag);
            return;
          }
          continue;
        }
        if (buf.length < 8) return;
        const id = buf.toString("ascii", 0, 4);
        const len = buf.readUInt32LE(4);
        if (id === "QUIT") { buf = buf.subarray(8); sock.end(); return; }
        if (buf.length < 8 + len) return;
        const argStr = buf.toString("utf8", 8, 8 + len);
        buf = buf.subarray(8 + len);

        if (id === "STAT") {
          const f = state.files.get(argStr);
          const resp = Buffer.alloc(16);
          resp.write("STAT", 0, 4, "ascii");
          if (f) {
            resp.writeUInt32LE(f.mode >>> 0, 4);
            resp.writeUInt32LE(f.data.length >>> 0, 8);
            resp.writeUInt32LE(f.mtime >>> 0, 12);
          }
          sock.write(resp);
        } else if (id === "LIST") {
          if (state.hugeDentNameLenOnce) {
            state.hugeDentNameLenOnce = false;
            const d = Buffer.alloc(20);
            d.write("DENT", 0, 4, "ascii");
            d.writeUInt32LE(0o100644, 4);
            d.writeUInt32LE(0, 8);
            d.writeUInt32LE(0, 12);
            d.writeUInt32LE(0x01000000, 16); // 16 MiB bogus nameLen
            sock.write(d);
            continue;
          }
          const prefix = argStr.endsWith("/") ? argStr : argStr + "/";
          for (const [fp, f] of state.files.entries()) {
            if (!fp.startsWith(prefix)) continue;
            const rel = fp.slice(prefix.length);
            if (!rel || rel.includes("/")) continue;
            const nb = Buffer.from(rel, "utf8");
            const d = Buffer.alloc(20);
            d.write("DENT", 0, 4, "ascii");
            d.writeUInt32LE(f.mode >>> 0, 4);
            d.writeUInt32LE(f.data.length >>> 0, 8);
            d.writeUInt32LE(f.mtime >>> 0, 12);
            d.writeUInt32LE(nb.length >>> 0, 16);
            sock.write(Buffer.concat([d, nb]));
          }
          const done = Buffer.alloc(20);
          done.write("DONE", 0, 4, "ascii");
          sock.write(done);
        } else if (id === "RECV") {
          const f = state.files.get(argStr);
          if (!f) { syncFail("No such file or directory"); continue; }
          for (let off = 0; off < f.data.length; off += 16384) {
            const part = f.data.subarray(off, Math.min(off + 16384, f.data.length));
            sock.write(Buffer.concat([syncHdr("DATA", part.length), part]));
          }
          sock.write(syncHdr("DONE", 0));
        } else if (id === "SEND") {
          const comma = argStr.lastIndexOf(",");
          const rpath = comma > 0 ? argStr.slice(0, comma) : argStr;
          const rmode = comma > 0 ? parseInt(argStr.slice(comma + 1), 10) : 0o644;
          syncSendState = { path: rpath, mode: rmode & 0o7777, chunks: [] };
        } else {
          syncFail("unsupported sync command: " + id);
        }
      }
    }

    sock.on("data", (d) => {
      buf = buf.length === 0 ? d : Buffer.concat([buf, d]);
      if (mode === "adb") processAdb();
      else if (mode === "shell") processShell();
      else if (mode === "sync") processSync();
    });
  });

  return {
    state,
    server,
    start: () => new Promise((res) => server.listen(0, "127.0.0.1", () => res(server.address().port))),
    stop: () => new Promise((res) => {
      for (const s of sockets) { try { s.destroy(); } catch {} }
      server.close(() => res());
    }),
  };
}

// =============================================================================
// Unit & Integration Tests
// =============================================================================

test("1. ADB version parser, packet framing, redaction & safety validators", () => {
  const v37 = phone.parseAdbVersionOutput("Android Debug Bridge version 1.0.41\nVersion 37.0.1-15733141\n");
  const v36 = phone.parseAdbVersionOutput("Android Debug Bridge version 1.0.41\nVersion 36.0.0-13206524\n");
  assert.equal(v37.version, "37.0.1-15733141");
  assert.equal(v37.bridgeVersion, "1.0.41");
  assert.ok(phone.compareVersionTuples(v37.tuple, v36.tuple) > 0);

  assert.equal(phone.classifyAdbSource("C:\\Program Files\\Netease\\MuMuPlayer\\nx_main\\adb.exe").tier, "emulator");
  assert.equal(phone.classifyAdbSource("C:\\Users\\x\\.gemini\\antigravity\\scratch\\platform-tools\\adb.exe").tier, "official");
  assert.equal(phone.classifyAdbSource("C:\\Users\\x\\platform-tools\\platform-tools\\adb.exe").tier, "official_nested");

  const pkt = phone.encodeAdbPacket("host:version");
  assert.equal(pkt.toString("ascii"), "000chost:version");

  assert.equal(phone.redactSecrets("link vless://uuid@1.2.3.4:8443?pbk=secret#DE"), "link vless://REDACTED");
  assert.equal(phone.redactSecrets("happ://add/vless://abc123"), "happ://add/REDACTED");
  assert.equal(phone.redactSecrets("host:pair:123456:192.168.1.2:37000"), "host:pair:REDACTED:192.168.1.2:37000");

  assert.equal(phone.checkDangerousCommand("rm -rf /system").dangerous, true);
  assert.equal(phone.checkDangerousCommand("pm uninstall com.example.app").dangerous, true);
  assert.equal(phone.checkDangerousCommand("reboot bootloader").dangerous, true);
  assert.equal(phone.checkDangerousCommand("rm -f /data/local/tmp/test.png").dangerous, false);

  assert.equal(phone.isSafeAdbSerial("CUF6EEIBBQ4L9PT4"), true);
  assert.equal(phone.isSafeAdbSerial("192.168.1.50:5555"), true);
  assert.equal(phone.isSafeAdbSerial("-bad;rm"), false);
  assert.equal(phone.isSafePackageName("su.happ.proxyutility"), true);
  assert.equal(phone.isSafePackageName("su.happ.proxyutility/.MainActivity"), true);
  assert.equal(phone.isSafePackageName("bad pkg;id"), false);
});

test("2. ADB binary discovery picks highest official version over emulators when present", () => {
  const bins = phone.discoverAdbBinaries();
  assert.ok(Array.isArray(bins));
  if (bins.length >= 2) {
    const first = bins[0];
    const hasOfficial = bins.some((b) => b.tier !== "emulator");
    if (hasOfficial) assert.notEqual(first.tier, "emulator");
  }
});

test("3. Compact UIAutomator XML parser deduplicates, strips wrappers & formats concisely", () => {
  const xml = `<?xml version='1.0' encoding='UTF-8'?>
  <hierarchy rotation="0">
    <node text="" class="android.widget.FrameLayout" bounds="[0,0][1220,2712]" clickable="false" enabled="true">
      <node text="Подключить &amp; тест" resource-id="su.happ:id/btn_go" class="android.widget.Button" content-desc="Подключить &amp; тест" bounds="[400,500][800,700]" clickable="true" enabled="true" />
      <node text="Подключить &amp; тест" resource-id="su.happ:id/btn_go" class="android.widget.Button" content-desc="Подключить &amp; тест" bounds="[401,500][801,700]" clickable="true" enabled="true" />
      <node text="InvalidZero" class="android.widget.TextView" bounds="[10,10][10,10]" />
      <node text="" resource-id="su.happ:id/q" class="android.widget.EditText" content-desc="Search" bounds="[20,80][1000,180]" clickable="true" focused="true" />
    </node>
  </hierarchy>`;
  const parsed = phone.parseUiAutomatorXml(xml);
  assert.equal(parsed.hasHierarchy, true);
  assert.equal(parsed.nodes.length, 2); // deduped button + edittext, skipped zero-size & wrapper
  assert.equal(parsed.nodes[0].ref, "e1");
  assert.equal(parsed.nodes[0].cls, "btn");
  assert.equal(parsed.nodes[0].text, "Подключить & тест");
  assert.equal(parsed.nodes[0].desc, undefined); // omitted when equal to text
  assert.equal(parsed.nodes[0].cx, 600);
  assert.equal(parsed.nodes[0].cy, 600);
  assert.equal(parsed.nodes[0].id, "btn_go");
  const dsl = phone.formatNodesCompact(parsed.nodes);
  assert.ok(dsl.includes('e1 [btn] "Подключить & тест" (600,600) #btn_go click'));
  assert.ok(dsl.length < xml.length * 0.35, `expected compact DSL << XML (${dsl.length} vs ${xml.length})`);
});

test("4. DSL parser & coordinate auto-scaling (physical, image, norm1000)", () => {
  const steps = phone.parsePhoneDsl('tap @e2; wait 150; type "hello world"; swipe left 300; key enter; deeplink "happ://add/abc" su.happ.proxyutility');
  assert.equal(steps.length, 6);
  assert.deepEqual(steps[0], { action: "tap", ref: "e2" });
  assert.deepEqual(steps[1], { action: "wait", ms: 150 });
  assert.deepEqual(steps[2], { action: "type", text: "hello world" });
  assert.deepEqual(steps[3], { action: "swipe", direction: "left", duration_ms: 300 });
  assert.deepEqual(steps[4], { action: "key", key: "enter" });
  assert.deepEqual(steps[5], { action: "deeplink", uri: "happ://add/abc", package: "su.happ.proxyutility" });

  const st = { physicalSize: [1220, 2712], imageSize: [540, 1200] };
  assert.deepEqual(phone.scaleCoord(270, 600, "image", st), { x: 610, y: 1356 });
  assert.deepEqual(phone.scaleCoord(500, 500, "norm1000", st), { x: 610, y: 1356 });
  assert.deepEqual(phone.scaleCoord(333, 444, "physical", st), { x: 333, y: 444 });
  assert.equal(phone.escapeAndroidInputTextAscii("hello 100% ok"), "'hello%s100%%sok'");
});

test("5. Smartsocket client handles FAIL, malformed frames, devices, info, Wi-Fi & mDNS", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    const list = await engine.executeTool("phone_devices", { action: "list" });
    assert.equal(list.ok, true);
    assert.equal(list.onlineCount, 1);
    assert.equal(list.devices[0].serial, "MOCKPHONE001");
    assert.equal(list.devices[0].model, "2412DPC0AG");

    const info = await engine.executeTool("phone_devices", { action: "info" });
    assert.equal(info.ok, true);
    assert.equal(info.model, "2412DPC0AG");
    assert.equal(info.android, "16");
    assert.equal(info.sdk, 36);
    assert.deepEqual(info.physical_size, [1220, 2712]);
    assert.equal(info.battery.level, 84);
    assert.equal(info.battery.temp_c, 31.5);
    assert.equal(info.vpn_active, true);
    assert.equal(info.focused_activity, "su.happ.proxyutility/su.happ.proxyutility.MainActivity");

    const mdns = await engine.executeTool("phone_devices", { action: "mdns" });
    assert.equal(mdns.count, 1);
    assert.equal(mdns.services[0].address, "192.168.1.50:41235");

    const conn = await engine.executeTool("phone_devices", { action: "connect", address: "192.168.1.50:5555" });
    assert.equal(conn.ok, true);
    const pair = await engine.executeTool("phone_devices", { action: "pair", address: "192.168.1.50:37123", code: "654321" });
    assert.equal(pair.ok, true);
    const tcpip = await engine.executeTool("phone_devices", { action: "tcpip", port: 5555 });
    assert.equal(tcpip.ok, true);
    const disc = await engine.executeTool("phone_devices", { action: "disconnect", address: "192.168.1.50:5555" });
    assert.equal(disc.ok, true);

    // FAIL frame parsing
    mock.state.failNextCommand = "device 'NOPE' not found";
    await assert.rejects(() => engine.client.listDevices(), (e) => e.code === "DEVICE_NOT_FOUND");

    // Malformed status tag
    mock.state.malformedTagOnce = true;
    await assert.rejects(() => engine.client.getVersion(), (e) => e.code === "ADB_MALFORMED_FRAME");
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("6. Persistent shell pool reuse, split-chunk Cyrillic UTF-8, bounded truncation & auto-reconnect", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    // Warm reuse across 5 sequential commands -> only 1 TCP shell connection opened!
    for (let i = 0; i < 5; i++) {
      const r = await engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true });
      assert.equal(r.ok, true);
      assert.equal(r.stdout.trim(), "ok");
      assert.equal(r.transport, "pool");
    }
    assert.equal(mock.state.shellConnections, 1, "must reuse single persistent shell connection");

    // Split 1-byte TCP chunks across multi-byte Cyrillic + emoji UTF-8 and sentinel!
    const cyr = await engine.runShell("MOCKPHONE001", "echo CYRILLIC_TEST", { idempotent: true });
    assert.equal(cyr.ok, true);
    assert.equal(cyr.stdout.trim(), "Привет мир — тест кириллицы 🚀");

    // Non-zero exit code preserved
    const fail = await engine.runShell("MOCKPHONE001", "exit 7");
    assert.equal(fail.ok, false);
    assert.equal(fail.exitCode, 7);
    assert.equal(fail.stdout.trim(), "boom");

    // Bounded buffer truncation (head + tail preserved, no OOM)
    const big = await engine.runShell("MOCKPHONE001", "echo BIG_OUTPUT", { maxBytes: 1024 });
    assert.equal(big.truncated, true);
    assert.ok(big.stdout.includes("...[truncated "));
    assert.ok(big.stdout.includes("TAIL_MARKER_XYZ"));

    // Auto-reconnect on unexpected drop for idempotent read-only command
    mock.state.dropNextShellAfterConnect = true;
    const rec = await engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true });
    assert.equal(rec.ok, true);
    assert.equal(mock.state.shellConnections, 2, "must transparently reconnect dropped worker");

    // Fallback from `exec:sh -s` to `shell:sh -s` on legacy adbd (using fresh engine since destroy() is permanent)
    engine.destroy();
    await assert.rejects(() => engine.runShell("MOCKPHONE001", "echo ok"), (e) => e.code === "ENGINE_DESTROYED");
    mock.state.rejectExecShell = true;
    mock.state.echoPtyHandshake = true;
    const legEngine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
    try {
      const leg = await legEngine.runShell("MOCKPHONE001", "echo ok", { idempotent: true });
      assert.equal(leg.ok, true);
      assert.equal(leg.workerMode, "shell");
    } finally {
      legEngine.destroy();
    }
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("7. Native ADB `sync:` protocol: push, stat, ls, pull (inline + file), rm & SHA-256 check", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-phone-sync-"));
  try {
    // Multi-chunk (>64KB) binary file push & pull to verify chunk splitting + SHA-256!
    const srcBin = crypto.randomBytes(150 * 1024 + 137);
    const expectedSha = crypto.createHash("sha256").update(srcBin).digest("hex");
    const localSrc = path.join(tmpDir, "upload.bin");
    const localDst = path.join(tmpDir, "download.bin");
    fs.writeFileSync(localSrc, srcBin);

    const pushed = await engine.executeTool("phone_file", {
      action: "push",
      remote_path: "/data/local/tmp/upload.bin",
      local_path: localSrc,
      mode: "0755",
    });
    assert.equal(pushed.ok, true);
    assert.equal(pushed.transport, "sync");
    assert.equal(pushed.bytes, srcBin.length);
    assert.equal(pushed.sha256, expectedSha);
    assert.equal(pushed.modeOctal, "0755");

    const st = await engine.executeTool("phone_file", { action: "stat", remote_path: "/data/local/tmp/upload.bin" });
    assert.equal(st.exists, true);
    assert.equal(st.size, srcBin.length);
    assert.equal(st.type, "file");

    const ls = await engine.executeTool("phone_file", { action: "ls", remote_path: "/data/local/tmp" });
    assert.equal(ls.count, 1);
    assert.equal(ls.entries[0].name, "upload.bin");

    const pulled = await engine.executeTool("phone_file", {
      action: "pull",
      remote_path: "/data/local/tmp/upload.bin",
      local_path: localDst,
    });
    assert.equal(pulled.bytes, srcBin.length);
    assert.equal(pulled.sha256, expectedSha);
    assert.ok(fs.readFileSync(localDst).equals(srcBin));

    // Inline UTF-8 push & pull (Cyrillic)
    await engine.executeTool("phone_file", {
      action: "push",
      remote_path: "/data/local/tmp/note.txt",
      content_utf8: "Привет, Android!",
    });
    const inlinePull = await engine.executeTool("phone_file", {
      action: "pull",
      remote_path: "/data/local/tmp/note.txt",
      encoding: "utf8",
    });
    assert.equal(inlinePull.content_utf8, "Привет, Android!");

    // Missing file stat & pull FAIL
    const missing = await engine.executeTool("phone_file", { action: "stat", remote_path: "/data/local/tmp/missing" });
    assert.equal(missing.exists, false);
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "pull", remote_path: "/data/local/tmp/missing" }),
      (e) => e.code === "ADB_SYNC_FAIL"
    );

    // Safe rm + protected path block (unconditionally protected roots return PROTECTED_PATH_BLOCKED)
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "rm", remote_path: "/system" }),
      (e) => e.code === "PROTECTED_PATH_BLOCKED"
    );
    const rm = await engine.executeTool("phone_file", { action: "rm", remote_path: "/data/local/tmp/note.txt" });
    assert.equal(rm.ok, true);
  } finally {
    engine.destroy();
    await mock.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("8. phone_observe: auto UI mode, explicit idle_timeout fallback to inline JPEG & dHash only_if_changed", async () => {
  const pngA = makeSyntheticPng(240, 540, 0);
  const pngA2 = makeSyntheticPng(240, 540, 1);
  const pngB = makeSyntheticPng(240, 540, 2);
  const mock = createMockAdbServer({ pngBuffer: pngA });
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false });
  try {
    // Auto mode with working uiautomator -> skips screenshot!
    const uiRes = await engine.executeTool("phone_observe", { mode: "auto" });
    assert.equal(uiRes.uia_status, "ok");
    assert.equal(uiRes.node_count, 4);
    assert.equal(uiRes.screen, undefined);
    assert.ok(uiRes.ui_dsl.includes("Подключить"));

    // Animated screen (Happ timer) -> idle_timeout explicitly reported + auto fallback to inline downscaled JPEG!
    mock.state.uiaMode = "idle_timeout";
    const fbRes = await engine.executeTool("phone_observe", { mode: "auto", max_dim: 270, quality: 75 });
    assert.ok(Array.isArray(fbRes._mcpContent), "must return inline MCP image content block");
    assert.equal(fbRes._mcpContent[1].type, "image");
    assert.equal(fbRes._data.uia_status, "idle_timeout");
    assert.equal(fbRes._data.fallback_to_screen, true);
    assert.ok(fbRes._data.uia_error.includes("could not get idle state"));
    assert.ok(fbRes._data.ocr_hint);
    assert.deepEqual(fbRes._data.screen.physical_size, [240, 540]);
    const h1 = fbRes._data.screen.dhash64;
    assert.match(h1, /^[0-9a-f]{16}$/);

    // Same frame (1-pixel tweak) with only_if_changed -> changed: false & skipped image!
    mock.state.pngBuffer = pngA2;
    const sameRes = await engine.executeTool("phone_observe", { mode: "screen", only_if_changed: true, max_dim: 270 });
    assert.equal(sameRes._mcpContent, undefined, "unchanged frame must not emit inline image");
    assert.equal(sameRes.screen.changed, false);
    assert.equal(sameRes.screen.bytes, 0);
    assert.ok(sameRes.screen.hamming <= 2);

    // Visually inverted frame -> changed: true & emits inline image!
    mock.state.pngBuffer = pngB;
    const diffRes = await engine.executeTool("phone_observe", { mode: "screen", only_if_changed: true, max_dim: 270 });
    assert.ok(Array.isArray(diffRes._mcpContent));
    assert.equal(diffRes._data.screen.changed, true);
    assert.ok(diffRes._data.screen.hamming > 2);

    // Hanging uiautomator -> fast timeout (`uia_timeout_ms: 500`) instead of 20s stall!
    mock.state.uiaMode = "hang";
    const t0 = performance.now();
    const hangRes = await engine.executeTool("phone_observe", { mode: "ui", uia_timeout_ms: 500 });
    const dt = performance.now() - t0;
    assert.equal(hangRes.uia_status, "idle_timeout");
    assert.ok(dt < 2000, `expected fast uia timeout, got ${dt}ms`);
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("9. phone_run: batched shell fusion, @eN / tap_text, image coord scaling, Cyrillic guard, deeplink redaction & post_observe", async () => {
  const mock = createMockAdbServer({ pngBuffer: makeSyntheticPng(1220, 2712, 0) });
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    // Observe UI first to populate @eN cache
    await engine.executeTool("phone_observe", { mode: "ui" });
    mock.state.shellCommands = [];

    // 4 consecutive input steps fuse into 1 single shell round-trip!
    const fused = await engine.executeTool("phone_run", {
      coord_space: "image",
      image_size: [540, 1200],
      script: 'tap 270 600; wait 10; type "abc 123"; key ENTER',
    });
    assert.equal(fused.ok, true);
    assert.equal(fused.steps_completed, 4);
    assert.equal(fused.fused_batches, 1);
    const inputCmd = mock.state.shellCommands.find((c) => c.includes("input tap 610 1356"));
    assert.ok(inputCmd, "image coords (270,600) must auto-scale to physical (610,1356)");
    assert.ok(inputCmd.includes("input text 'abc%s123'"));
    assert.ok(inputCmd.includes("KEYCODE_ENTER"));

    // tap_text + deeplink secret redaction + post_observe in 1 call
    const combo = await engine.executeTool("phone_run", {
      steps: [
        { action: "tap_text", text: "Germany" },
        { action: "deeplink", uri: "happ://add/vless://super-secret-key@198.51.100.10:8443", package: "su.happ.proxyutility" },
      ],
      post_observe: "ui",
      post_wait_ms: 0,
    });
    assert.equal(combo.ok, true);
    assert.equal(combo.results[0].x, 520);
    assert.equal(combo.results[0].y, 1555);
    assert.equal(combo.results[1].uri, "happ://add/REDACTED");
    assert.ok(!JSON.stringify(combo).includes("super-secret-key"), "secret URI leaked!");
    assert.equal(combo.post_observe.uia_status, "ok");

    // Cyrillic text without ADBKeyboard returns explicit UNICODE_INPUT_UNSUPPORTED
    const cyrFail = await engine.executeTool("phone_run", { script: 'type "Привет"' });
    assert.equal(cyrFail.ok, false);
    assert.equal(cyrFail.results[0].error_code, "UNICODE_INPUT_UNSUPPORTED");

    // Cyrillic text WITH ADBKeyboard succeeds via ADB_INPUT_B64 broadcast
    mock.state.adbKeyboardInstalled = true;
    const cyrOk = await engine.executeTool("phone_run", { script: 'type "Привет"' });
    assert.equal(cyrOk.ok, true);
    assert.equal(cyrOk.results[0].method, "ADBKeyboard");

    // Read-only enforcement & dangerous shell guard
    const roEngine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, config: { readOnly: true } });
    await assert.rejects(() => roEngine.executeTool("phone_run", { script: "tap 10 10" }), (e) => e.code === "READ_ONLY_BLOCKED");
    roEngine.destroy();

    const dangRes = await engine.executeTool("phone_run", { script: 'shell "reboot bootloader"' });
    assert.equal(dangRes.ok, false);
    assert.equal(dangRes.results[0].error_code, "CONFIRM_DANGEROUS_REQUIRED");
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("10. Full MCP stdio JSON-RPC round-trip (NDJSON: initialize, ping, tools/list, tools/call w/ inline image)", async () => {
  const mock = createMockAdbServer({ pngBuffer: makeSyntheticPng(180, 360, 0) });
  mock.state.uiaMode = "idle_timeout";
  const port = await mock.start();
  const scriptPath = path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "rudex-phone.js");
  const child = cp.spawn(process.execPath, [scriptPath, "--mcp", "--adb-port", String(port), "--no-autostart"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });

  const responses = new Map();
  const waiters = new Map();
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d.toString("utf8");
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (waiters.has(msg.id)) {
        const w = waiters.get(msg.id);
        waiters.delete(msg.id);
        w(msg);
      } else {
        responses.set(msg.id, msg);
      }
    }
  });
  function rpc(id, method, params) {
    return new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error(`RPC ${method} timeout`)), 10000);
      waiters.set(id, (m) => { clearTimeout(timer); res(m); });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  try {
    const init = await rpc(1, "initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } });
    assert.equal(init.result.serverInfo.name, "rudex-phone");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

    const pong = await rpc(2, "ping", {});
    assert.deepEqual(pong.result, {});

    const list = await rpc(3, "tools/list", {});
    assert.deepEqual(list.result.tools.map((t) => t.name), ["phone_devices", "phone_observe", "phone_run", "phone_file"]);

    const devCall = await rpc(4, "tools/call", { name: "phone_devices", arguments: { action: "list" } });
    assert.equal(devCall.result.isError, false);
    const devData = JSON.parse(devCall.result.content[0].text);
    assert.equal(devData.onlineCount, 1);

    const obsCall = await rpc(5, "tools/call", { name: "phone_observe", arguments: { mode: "auto", max_dim: 240 } });
    assert.equal(obsCall.result.isError, false);
    assert.equal(obsCall.result.content.length, 2);
    assert.equal(obsCall.result.content[1].type, "image");
    assert.ok(obsCall.result.content[1].data.length > 50);

    // Ambiguous multi-device error check
    mock.state.devices.push({ serial: "MOCKTV002", state: "device", product: "mocktv", model: "TV", device: "mocktv", transport_id: 2 });
    const amb = await rpc(6, "tools/call", { name: "phone_devices", arguments: { action: "info" } });
    assert.equal(amb.result.isError, true);
    assert.equal(JSON.parse(amb.result.content[0].text).error_code, "AMBIGUOUS_DEVICE");
  } finally {
    child.stdin.end();
    await new Promise((r) => child.once("exit", r));
    await mock.stop();
  }
});

test("11. MCP Content-Length framing & concurrent FIFO shell pool burst reuse", async (t) => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  t.after(() => mock.stop());
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    await engine.executeTool("phone_devices", { action: "warmup" });
    const burst = await Promise.all([
      engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true }),
      engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true }),
      engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true }),
      engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true }),
    ]);
    assert.ok(burst.every((r) => r.ok && r.stdout.trim() === "ok" && r.transport === "pool"));
    assert.equal(mock.state.shellConnections, 1, "fast burst should queue onto 1 warm worker without spawning extra sockets");
  } finally {
    engine.destroy();
  }

  // Content-Length MCP framing round-trip
  const scriptPath = path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "rudex-phone.js");
  const child = cp.spawn(process.execPath, [scriptPath, "--mcp", "--adb-port", String(port), "--no-autostart"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  try {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "cl", version: "1" } } });
    child.stdin.write(`Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`);
    const reply = await new Promise((res, rej) => {
      let rx = Buffer.alloc(0);
      const t = setTimeout(() => rej(new Error("Content-Length timeout")), 5000);
      child.stdout.on("data", (d) => {
        rx = Buffer.concat([rx, d]);
        const sep = rx.indexOf("\r\n\r\n");
        if (sep >= 0) {
          const m = /Content-Length:\s*(\d+)/i.exec(rx.toString("ascii", 0, sep));
          const len = m ? parseInt(m[1], 10) : 0;
          if (rx.length >= sep + 4 + len) {
            clearTimeout(t);
            res(JSON.parse(rx.toString("utf8", sep + 4, sep + 4 + len)));
          }
        }
      });
    });
    assert.equal(reply.id, 1);
    assert.equal(reply.result.serverInfo.name, "rudex-phone");
    assert.ok(typeof reply.result.instructions === "string" && reply.result.instructions.includes("smartsocket"));
  } finally {
    child.stdin.end();
    await new Promise((r) => child.once("exit", r));
  }
});

test("12. PH-4 unresolved Android intents (exit 0 -> INTENT_UNRESOLVED) vs benign Warning delivery", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    // Bare vless:// returns exitCode=0 with 'Error: Activity not started, unable to resolve Intent'
    const unresolved = await engine.executeTool("phone_run", {
      steps: [{ action: "deeplink", uri: "vless://secret-uuid@198.51.100.10:8443#DE", package: "su.happ.proxyutility" }],
    });
    assert.equal(unresolved.ok, false);
    assert.equal(unresolved.results[0].ok, false);
    assert.equal(unresolved.results[0].error_code, "INTENT_UNRESOLVED");
    assert.ok(!JSON.stringify(unresolved).includes("secret-uuid"), "secret leaked in error output");

    // Generic `Error:` line on exitCode=0 -> INTENT_UNRESOLVED
    const bareErr = await engine.executeTool("phone_run", {
      steps: [{ action: "deeplink", uri: "bareerr://test" }],
    });
    assert.equal(bareErr.ok, false);
    assert.equal(bareErr.results[0].error_code, "INTENT_UNRESOLVED");

    // Benign singleTop delivery: `Warning: Activity not started, intent has been delivered...` -> ok: true!
    const delivered = await engine.executeTool("phone_run", {
      steps: [{ action: "deeplink", uri: "happ://deliver-top", package: "su.happ.proxyutility" }],
    });
    assert.equal(delivered.ok, true);
    assert.equal(delivered.results[0].ok, true);
    assert.equal(delivered.results[0].delivered_to_running, true);
    assert.equal(delivered.results[0].error_code, undefined);
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("13. PH-3 quoting regression: awk, $i:, trailing backslash & Cyrillic UTF-8 pass verbatim over smartsocket", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    const trickyCmd = "VERBATIM_QUOTE_PROBE; ip addr | awk '{print $2\":\"$4}'; for i in 1 2; do echo \"run$i: тест кириллицы\"; done; grep -E 'foo\\\\'";
    const res = await engine.executeTool("phone_run", {
      steps: [{ action: "shell", command: trickyCmd }],
    });
    assert.equal(res.ok, true);
    assert.equal(res.results[0].stdout.trim(), trickyCmd);
    // Also verify trailing single backslash right at end of command string
    const trailingBs = "VERBATIM_QUOTE_PROBE grep 'abc' \\";
    const res2 = await engine.executeTool("phone_run", {
      steps: [{ action: "shell", command: trailingBs }],
    });
    assert.equal(res2.ok, true);
    assert.equal(res2.results[0].stdout.trim(), trailingBs);
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("14. Verifier #1: eval wrapper isolates trailing # comment, unclosed quote, </dev/null & oneshot 2>&1", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    const c1 = await engine.runShell("MOCKPHONE001", "VERBATIM_QUOTE_PROBE echo hi # trailing comment");
    assert.equal(c1.ok, true);
    assert.equal(c1.stdout.trim(), "VERBATIM_QUOTE_PROBE echo hi # trailing comment");
    assert.ok(mock.state.lastRawShellPayload.includes("( eval '"));
    assert.ok(mock.state.lastRawShellPayload.includes(") </dev/null 2>&1;"));

    const c2 = await engine.runShell("MOCKPHONE001", "VERBATIM_QUOTE_PROBE echo 'unclosed");
    assert.equal(c2.ok, true);
    assert.equal(c2.stdout.trim(), "VERBATIM_QUOTE_PROBE echo 'unclosed");

    const oneshot = await engine.runShell("MOCKPHONE001", "echo ok # comment", { transport: "oneshot" });
    assert.equal(oneshot.ok, true);
    assert.ok(mock.state.lastRawOneshot.includes("</dev/null 2>&1"), "shellOneshot must capture stderr via 2>&1");

    // If POSIX `sh` exists on host (Git Bash / macOS / Linux), execute the actual eval payload!
    const shBin = cp.spawnSync("sh", ["-c", "echo yes"], { encoding: "utf8", windowsHide: true });
    if (shBin.status === 0 && shBin.stdout.trim() === "yes") {
      const m = "__RDX_TEST_MARK__";
      const p1 = `( eval ${phone.shellSingleQuote("echo hi # comment\n")} ) </dev/null 2>&1; printf '\\n%s%s:%d\\n' '${m.slice(0, 8)}' '${m.slice(8)}' "$?"\n`;
      const p2 = `( eval ${phone.shellSingleQuote("echo 'unclosed\n")} ) </dev/null 2>&1; printf '\\n%s%s:%d\\n' '${m.slice(0, 8)}' '${m.slice(8)}' "$?"\n`;
      const p3 = `( eval ${phone.shellSingleQuote("cat\n")} ) </dev/null 2>&1; printf '\\n%s%s:%d\\n' '${m.slice(0, 8)}' '${m.slice(8)}' "$?"\n`;
      const real = cp.spawnSync("sh", ["-s"], { input: p1 + p2 + p3, encoding: "utf8", windowsHide: true, timeout: 5000 });
      assert.equal(real.status, 0);
      assert.ok(real.stdout.includes(`hi\n\n${m}:0`), "trailing # comment must complete with marker:0");
      assert.match(real.stdout, new RegExp(`${m}:[1-9]`));
      assert.ok(real.stdout.endsWith(`${m}:0\n`), "cat with </dev/null must not swallow subsequent commands");
    }
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("15. Verifier #2: phone_file(rm) normalizes traversal/double-slash & rejects NUL/CR/LF", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "rm", remote_path: "/data/local/tmp/../../../system", recursive: true }),
      (e) => e.code === "PROTECTED_PATH_BLOCKED"
    );
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "rm", remote_path: "//system" }),
      (e) => e.code === "PROTECTED_PATH_BLOCKED"
    );
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "rm", remote_path: "/data/local/tmp/", recursive: true }),
      (e) => e.code === "PROTECTED_PATH_BLOCKED"
    );
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "stat", remote_path: "/data/local/tmp/a\0b" }),
      (e) => e.code === "INVALID_ARGS"
    );
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "stat", remote_path: "/data/local/tmp/a\nb" }),
      (e) => e.code === "INVALID_ARGS"
    );
    assert.equal(mock.state.shellCommands.length, 0, "blocked rm must never touch device shell");
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("16. Verifier #3: FIFO handoff never triggers WORKER_BUSY, close wakes waiters, destroy spawns 0 zombies", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    await engine.executeTool("phone_devices", { action: "warmup" });
    // Launch 8 overlapping delayed calls + immediate competitor right as worker releases -> 0 WORKER_BUSY!
    const p1 = engine.runShell("MOCKPHONE001", "echo SLOW_CMD", { idempotent: true });
    const queued = [
      engine.runShell("MOCKPHONE001", "echo SLOW_CMD", { idempotent: true }),
      engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true }),
      engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true }),
      engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true }),
    ];
    // Fire another concurrent call inside p1's microtask continuation to reproduce handoff steal race
    const racer = p1.then(() => engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true }));
    const all = await Promise.all([p1, ...queued, racer]);
    assert.ok(all.every((r) => r.ok));

    // When active worker drops unexpectedly, queued waiter must wake up immediately (<500ms, not 10s!)
    const t0 = performance.now();
    const dropP = engine.runShell("MOCKPHONE001", "echo DROP_NOW").catch((e) => e);
    const waitP = engine.runShell("MOCKPHONE001", "echo ok", { idempotent: true });
    const [dropRes, waitRes] = await Promise.all([dropP, waitP]);
    assert.equal(dropRes.code, "ADB_DISCONNECTED");
    assert.equal(waitRes.ok, true);
    assert.ok(performance.now() - t0 < 2000, "closed worker must wake queued waiter without stalling");

    // Post-destroy(): queued waiters reject with ENGINE_DESTROYED and open ZERO new sockets!
    const beforeConns = mock.state.shellConnections;
    const inFlight1 = engine.runShell("MOCKPHONE001", "echo SLOW_CMD").catch((e) => e);
    const inFlight2 = engine.runShell("MOCKPHONE001", "echo SLOW_CMD").catch((e) => e);
    const inFlight3 = engine.runShell("MOCKPHONE001", "echo SLOW_CMD").catch((e) => e);
    engine.destroy();
    const afterDestroy = await Promise.all([inFlight1, inFlight2, inFlight3]);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(mock.state.shellConnections, beforeConns, "destroy() must never spawn zombie shell sockets");
    assert.ok(afterDestroy.some((r) => r && (r.code === "ENGINE_DESTROYED" || r.code === "WORKER_CLOSED")));
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("17. Verifier #4: syncPull atomic write preserves pre-existing local file on FAIL", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-phone-atomic-"));
  try {
    const existing = path.join(tmpDir, "important.txt");
    fs.writeFileSync(existing, "KEEP_ME_SAFE", "utf8");
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "pull", remote_path: "/data/local/tmp/nope", local_path: existing }),
      (e) => e.code === "ADB_SYNC_FAIL"
    );
    assert.equal(fs.existsSync(existing), true, "existing local file must survive failed pull");
    assert.equal(fs.readFileSync(existing, "utf8"), "KEEP_ME_SAFE");
    assert.deepEqual(fs.readdirSync(tmpDir), ["important.txt"], "no leftover .rdxtmp files");
  } finally {
    engine.destroy();
    await mock.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("18. Verifier #5 & #6: strict FAIL hex length, sync LIST nameLen cap, phone-runner.cmd CRLF", async () => {
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    mock.state.rawResponseOnce = Buffer.from("FAIL05zzhello", "ascii");
    await assert.rejects(() => engine.client.getVersion(), (e) => e.code === "ADB_MALFORMED_FRAME");

    mock.state.hugeDentNameLenOnce = true;
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "ls", remote_path: "/data/local/tmp" }),
      (e) => e.code === "ADB_MALFORMED_FRAME"
    );

    const cmdBuf = fs.readFileSync(path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "phone-runner.cmd"));
    let hasCR = false;
    let hasBareLF = false;
    for (let i = 0; i < cmdBuf.length; i++) {
      if (cmdBuf[i] === 13) hasCR = true;
      if (cmdBuf[i] === 10 && (i === 0 || cmdBuf[i - 1] !== 13)) hasBareLF = true;
    }
    assert.equal(hasCR, true, "phone-runner.cmd must use CRLF");
    assert.equal(hasBareLF, false, "phone-runner.cmd must not have bare LF");
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("19. Verifier #7: corrupt PNG IDAT fallback, UTF-8 byte cap & exact totalBytes, scaleCoord, Override wm size, JSON redaction & MCP isError", async () => {
  // Corrupt PNG IDAT (valid PNG header, garbage zlib body) -> returns 16-hex fallback without throwing
  const corruptPng = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", Buffer.from([0, 0, 0, 16, 0, 0, 0, 16, 8, 2, 0, 0, 0])),
    pngChunk("IDAT", Buffer.from("NOT_VALID_ZLIB_DATA_AT_ALL")),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  assert.match(phone.computePngDHashPureJs(corruptPng), /^[0-9a-f]{16}$/);

  // scaleCoord rejects null / empty / boolean
  assert.throws(() => phone.scaleCoord(null, "", "physical", {}));
  assert.throws(() => phone.scaleCoord(true, 10, "physical", {}));
  assert.throws(() => phone.scaleCoord("   ", 10, "physical", {}));

  const mock = createMockAdbServer({
    uiaXml: `<?xml version='1.0'?><hierarchy rotation="0"><node text="vless://top-secret-uuid@1.2.3.4:443#DE" content-desc="happ://add/my-secret" class="android.widget.TextView" bounds="[0,0][500,100]" clickable="true" /></hierarchy>`,
  });
  mock.state.overrideWmSize = true;
  const port = await mock.start();
  try {
    const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
    try {
      // Byte-exact UTF-8 truncation on 3-byte em-dash & 4-byte emoji (exact totalBytes=6000, output <= 1024B, zero U+FFFD!)
      const em = await engine.runShell("MOCKPHONE001", "echo BIG_EMDASH", { maxBytes: 1024 });
      assert.equal(em.truncated, true);
      assert.equal(em.totalBytes, 6000, "totalBytes must exclude synthetic leading newline");
      assert.ok(Buffer.byteLength(em.stdout, "utf8") <= 1024, `expected <= 1024B, got ${Buffer.byteLength(em.stdout, "utf8")}`);
      assert.ok(!em.stdout.includes("\uFFFD"));

      const ej = await engine.runShell("MOCKPHONE001", "echo BIG_EMOJI", { maxBytes: 1024 });
      assert.equal(ej.totalBytes, 6000);
      assert.ok(Buffer.byteLength(ej.stdout, "utf8") <= 1024);
      assert.ok(!ej.stdout.includes("\uFFFD"));

      // JSON node redaction in phone_observe(format:"json")
      const obsJson = await engine.executeTool("phone_observe", { mode: "ui", format: "json" });
      assert.equal(obsJson.nodes[0].text, "vless://REDACTED");
      assert.equal(obsJson.nodes[0].desc, "happ://add/REDACTED");

      // phone_run prefers Override size (1080x2400) over Physical size (1220x2712)
      await engine.executeTool("phone_run", { coord_space: "norm1000", script: "tap 500 500" });
      assert.ok(mock.state.shellCommands.some((c) => c.includes("input tap 540 1200")), "must prefer Override size 1080x2400");
    } finally {
      engine.destroy();
    }

    // MCP stdio sets isError: true when tool returns { ok: false } (e.g. INTENT_UNRESOLVED)
    const scriptPath = path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "rudex-phone.js");
    const child = cp.spawn(process.execPath, [scriptPath, "--mcp", "--adb-port", String(port), "--no-autostart"], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    try {
      const rpc = (id, method, params) => new Promise((res, rej) => {
        const tm = setTimeout(() => rej(new Error("timeout")), 5000);
        const onData = (d) => {
          for (const l of d.toString("utf8").split("\n")) {
            if (!l.trim()) continue;
            const m = JSON.parse(l);
            if (m.id === id) { clearTimeout(tm); child.stdout.off("data", onData); res(m); }
          }
        };
        child.stdout.on("data", onData);
        child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
      });
      await rpc(1, "initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "t", version: "1" } });
      const badIntent = await rpc(2, "tools/call", { name: "phone_run", arguments: { steps: [{ action: "deeplink", uri: "vless://secret@1.2.3.4:443" }] } });
      assert.equal(badIntent.result.isError, true, "ok:false tool result must set MCP isError:true");
      assert.equal(JSON.parse(badIntent.result.content[0].text).results[0].error_code, "INTENT_UNRESOLVED");
    } finally {
      child.stdin.end();
      await new Promise((r) => child.once("exit", r));
    }
  } finally {
    await mock.stop();
  }
});

test("20. Cross-platform ADB host security, env parsing, CLI override precedence & keepDaemonAlive lifecycle", async () => {
  // isLoopbackHost validation
  for (const h of ["127.0.0.1", "127.0.0.2", "127.255.255.254", "localhost", "LOCALHOST", "::1", "[::1]"]) {
    assert.equal(phone.isLoopbackHost(h), true, `expected loopback for ${h}`);
  }
  for (const h of ["0.0.0.0", "192.168.1.50", "10.0.0.1", "127.999.0.1", "localhost.evil.com", "", "::"]) {
    assert.equal(phone.isLoopbackHost(h), false, `expected non-loopback for ${h}`);
  }

  // parseAdbServerEnv
  assert.deepEqual(phone.parseAdbServerEnv({ ADB_SERVER_SOCKET: "tcp:127.0.0.1:5038" }), {
    host: "127.0.0.1", port: 5038, source: "ADB_SERVER_SOCKET", unsupported: false, raw: "tcp:127.0.0.1:5038",
  });
  assert.deepEqual(phone.parseAdbServerEnv({ ADB_SERVER_SOCKET: "tcp:[::1]:5039" }), {
    host: "::1", port: 5039, source: "ADB_SERVER_SOCKET", unsupported: false, raw: "tcp:[::1]:5039",
  });
  assert.equal(phone.parseAdbServerEnv({ ADB_SERVER_SOCKET: "tcp:5040" }).port, 5040);
  assert.equal(phone.parseAdbServerEnv({ ADB_SERVER_SOCKET: "localfilesystem:/tmp/adb.sock" }).unsupported, true);
  assert.deepEqual(phone.parseAdbServerEnv({ ANDROID_ADB_SERVER_PORT: "15037" }), {
    host: undefined, port: 15037, source: "ANDROID_ADB_SERVER_PORT", unsupported: false, raw: "15037",
  });
  assert.equal(
    phone.parseAdbServerEnv({ ADB_SERVER_SOCKET: "tcp:127.0.0.1:5055", ANDROID_ADB_SERVER_PORT: "15037" }).port,
    5055,
    "ADB_SERVER_SOCKET must take precedence over ANDROID_ADB_SERVER_PORT"
  );

  // Remote adbHost blocked by default
  const blockedEngine = phone.createPhoneEngine({ adbHost: "192.0.2.10", adbPort: 5037, autoStartDaemon: true });
  try {
    await assert.rejects(() => blockedEngine.ensureAdbServer(), (e) => e.code === "REMOTE_ADB_HOST_BLOCKED");
  } finally {
    blockedEngine.destroy();
  }

  // Remote adbHost allowed -> fast REMOTE_ADB_SERVER_DOWN (no 8s local spawn hang)
  let spawnedForRemote = false;
  const remoteEngine = phone.createPhoneEngine({
    adbHost: "192.0.2.10",
    adbPort: 5037,
    config: { allowRemoteAdbHost: true },
    autoStartDaemon: true,
    spawnFn: () => { spawnedForRemote = true; return { once() {}, unref() {} }; },
    binariesOverride: [{ path: "fake-adb", version: "37.0.1", tier: "official" }],
  });
  try {
    // Deterministic ADB_SERVER_DOWN -> REMOTE_ADB_SERVER_DOWN with zero local spawn
    const origGetVersion = remoteEngine.client.getVersion.bind(remoteEngine.client);
    remoteEngine.client.getVersion = async () => { throw new phone.AdbProtocolError("refused", "ADB_SERVER_DOWN"); };
    await assert.rejects(() => remoteEngine.ensureAdbServer(), (e) => e.code === "REMOTE_ADB_SERVER_DOWN");
    assert.equal(spawnedForRemote, false, "must never spawn local adb daemon for remote host");

    // Live unroutable remote host -> fast rejection (<1500ms), zero local spawn (handles ECONNREFUSED, EHOSTUNREACH, and VPN SYN-ACK read timeout)
    remoteEngine.client.getVersion = origGetVersion;
    const t0 = performance.now();
    await assert.rejects(
      () => remoteEngine.ensureAdbServer(),
      (e) => e.code === "REMOTE_ADB_SERVER_DOWN" || e.code === "ADB_CONNECT_ERROR"
    );
    const dt = performance.now() - t0;
    assert.equal(spawnedForRemote, false, "must never spawn local adb daemon for remote host");
    assert.ok(dt < 2000, `remote host failure took too long: ${dt.toFixed(0)}ms`);
  } finally {
    remoteEngine.destroy();
  }

  // CLI/explicit adbPort & adbHost must survive loadConfig() when rudex_phone_config.json exists
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-phone-cfg-"));
  const cfgFile = path.join(tmpDir, "rudex_phone_config.json");
  try {
    fs.writeFileSync(cfgFile, JSON.stringify({ adbHost: "127.0.0.1", adbPort: 5037, imageBackend: "pillow" }), "utf8");
    const ovEngine = phone.createPhoneEngine({ configPath: cfgFile, adbHost: "[::1]", adbPort: 15099, autoStartDaemon: false });
    const loaded = ovEngine.loadConfig(true);
    assert.equal(loaded.adbPort, 15099);
    assert.equal(loaded.adbHost, "::1");
    assert.equal(ovEngine.client.port, 15099);
    assert.equal(ovEngine.client.host, "::1");
    assert.equal(loaded.imageBackend, "pillow");
    ovEngine.destroy();

    // Env port applies when config does not specify adbPort
    fs.writeFileSync(cfgFile, JSON.stringify({ readOnly: true }), "utf8");
    const envEngine = phone.createPhoneEngine({ configPath: cfgFile, env: { ANDROID_ADB_SERVER_PORT: "15123" }, autoStartDaemon: false });
    const loadedEnv = envEngine.loadConfig(true);
    assert.equal(loadedEnv.adbPort, 15123);
    assert.equal(envEngine.client.port, 15123);
    envEngine.destroy();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Spawn error aborts ensureAdbServer poll loop immediately (no 8s wait)
  const unusedProbe = net.createServer();
  const deadPort = await new Promise((res) => unusedProbe.listen(0, "127.0.0.1", () => res(unusedProbe.address().port)));
  await new Promise((res) => unusedProbe.close(res));
  const errEngine = phone.createPhoneEngine({
    adbPort: deadPort,
    autoStartDaemon: true,
    binariesOverride: [{ path: "/no/such/adb", version: "37.0.1", tier: "official" }],
    spawnFn: () => ({
      once(ev, cb) { if (ev === "error") setImmediate(() => cb(new Error("spawn ENOENT"))); },
      unref() {},
    }),
  });
  try {
    const t0 = performance.now();
    await assert.rejects(() => errEngine.ensureAdbServer(), (e) => e.code === "ADB_START_FAILED" && /ENOENT/.test(e.message));
    assert.ok(performance.now() - t0 < 1500, "spawn error must abort poll loop quickly");
  } finally {
    errEngine.destroy();
  }

  // keepDaemonAlive: false sends host:kill ONLY when daemon was started by us
  const mock = createMockAdbServer();
  const freeProbe = net.createServer();
  const reservedPort = await new Promise((res) => freeProbe.listen(0, "127.0.0.1", () => res(freeProbe.address().port)));
  await new Promise((res) => freeProbe.close(res));
  try {
    const starter = phone.createPhoneEngine({
      adbPort: reservedPort,
      config: { keepDaemonAlive: false },
      autoStartDaemon: true,
      binariesOverride: [{ path: "mock-adb", version: "37.0.1", tier: "official" }],
      spawnFn: () => {
        mock.server.listen(reservedPort, "127.0.0.1");
        return { once() {}, unref() {} };
      },
    });
    const d = await starter.ensureAdbServer();
    assert.equal(d.started, true);
    await starter.destroy();
    assert.equal(mock.state.hostKills, 1, "keepDaemonAlive:false must send host:kill when we started daemon");

    // Pre-existing daemon: keepDaemonAlive:false must NOT kill it
    const joiner = phone.createPhoneEngine({
      adbPort: reservedPort,
      config: { keepDaemonAlive: false },
      autoStartDaemon: true,
    });
    const d2 = await joiner.ensureAdbServer();
    assert.equal(d2.started, false);
    await joiner.destroy();
    assert.equal(mock.state.hostKills, 1, "must not kill pre-existing daemon");
  } finally {
    await mock.stop();
  }

  // CLI --direct status --adb-host <remote> reports blocked cleanly
  const scriptPath = path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "rudex-phone.js");
  const cli = cp.spawnSync(process.execPath, [scriptPath, "--direct", "status", "--adb-host", "192.0.2.10", "--no-autostart"], {
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(cli.status, 0);
  const out = JSON.parse(cli.stdout);
  assert.equal(out.adbHost, "192.0.2.10");
  assert.equal(out.adbServer.blocked, true);
  assert.equal(out.adbServer.error_code, "REMOTE_ADB_HOST_BLOCKED");
});

test("21. Android ROM/TV fallbacks, MIUI INJECT_EVENTS, ADBKeyboard inactive, raw_png warning & runner EOLs", async () => {
  // classifyAdbSource POSIX nox path & sanitizePhoneConfig new fields
  assert.equal(phone.classifyAdbSource("/opt/nox/adb").tier, "emulator");
  assert.equal(phone.classifyAdbSource("C:\\Program Files\\Nox\\bin\\adb.exe").tier, "emulator");
  const cfgIm = phone.sanitizePhoneConfig({ imageBackend: "imagemagick", allowRemoteAdbHost: true, adbHost: "[::1]" });
  assert.equal(cfgIm.imageBackend, "imagemagick");
  assert.equal(cfgIm.allowRemoteAdbHost, true);
  assert.equal(cfgIm.adbHost, "::1");

  // Create a valid >1.5 MiB PNG quickly using an ancillary tEXt chunk
  const tinyPng = makeSyntheticPng(32, 32, 0);
  const iendLen = 12;
  const bigChunk = pngChunk("tEXt", Buffer.concat([Buffer.from("pad\0", "ascii"), Buffer.alloc(1600 * 1024, 0x41)]));
  const bigPng = Buffer.concat([tinyPng.subarray(0, tinyPng.length - iendLen), bigChunk, tinyPng.subarray(tinyPng.length - iendLen)]);
  assert.ok(bigPng.length > 1.5 * 1024 * 1024);

  const mock = createMockAdbServer({ pngBuffer: bigPng });
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    // 1) phone_devices(info) uses pure POSIX shell (no awk) and skips blank lines
    await engine.executeTool("phone_devices", { action: "info" });
    const infoCmd = mock.state.shellCommands.find((c) => c.includes("MODEL=$(getprop"));
    assert.ok(infoCmd);
    assert.ok(!/\bawk\b/.test(infoCmd), "info probe must not rely on awk");
    assert.ok(infoCmd.includes('[ -n "$ifc" ] && [ -n "$addr" ] && [ "$ifc" != "lo" ]'), "info probe must guard empty ifc/addr");

    // 2) captureUi /dev/tty ENXIO -> /dev/stdout fallback
    mock.state.uiaMode = "tty_enxio_stdout_ok";
    const obsStdout = await engine.executeTool("phone_observe", { mode: "ui" });
    assert.equal(obsStdout.uia_status, "ok");
    assert.ok(obsStdout.node_count > 0);
    assert.ok(mock.state.shellCommands.some((c) => c.includes("uiautomator dump --compressed /dev/stdout")));

    // 3) captureUi /dev/tty & /dev/stdout fail -> randomized /data/local/tmp/.rdx_ui_<hex>.xml fallback
    mock.state.uiaMode = "tty_enxio_tmpfile_ok";
    const obsTmp = await engine.executeTool("phone_observe", { mode: "ui" });
    assert.equal(obsTmp.uia_status, "ok");
    const tmpDumpCmd = mock.state.shellCommands.find((c) => /\/data\/local\/tmp\/\.rdx_ui_[0-9a-f]{12}\.xml/.test(c));
    assert.ok(tmpDumpCmd, "expected randomized .rdx_ui_<12hex>.xml temp path");
    assert.ok(tmpDumpCmd.includes("rm -f /data/local/tmp/.rdx_ui_"), "must clean up temp XML file");

    // 3b) captureUi /dev/tty ENXIO -> /dev/stdout idle_timeout must NOT run a 3rd tmpfile dump
    const beforeIdleCount = mock.state.shellCommands.length;
    mock.state.uiaMode = "tty_enxio_stdout_idle";
    const obsIdle = await engine.executeTool("phone_observe", { mode: "ui" });
    assert.equal(obsIdle.uia_status, "idle_timeout");
    const afterIdleCmds = mock.state.shellCommands.slice(beforeIdleCount);
    assert.equal(afterIdleCmds.some((c) => c.includes(".rdx_ui_")), false, "must skip 3rd dump when /dev/stdout reports idle_timeout");
    mock.state.uiaMode = "ok";

    // 4) MIUI/HyperOS INJECT_EVENTS SecurityException (even with rc=0!)
    mock.state.denyInjectEvents = true;
    const fusedDenied = await engine.executeTool("phone_run", { steps: [{ action: "tap", x: 100, y: 200 }] });
    assert.equal(fusedDenied.ok, false);
    assert.equal(fusedDenied.results[0].error_code, "PERMISSION_DENIED");
    assert.match(fusedDenied.results[0].error, /USB debugging \(Security settings\)/i);

    await engine.executeTool("phone_observe", { mode: "ui" });
    const refDenied = await engine.executeTool("phone_run", { steps: [{ action: "tap", ref: "e1" }] });
    assert.equal(refDenied.ok, false);
    assert.equal(refDenied.results[0].error_code, "PERMISSION_DENIED");

    await engine.executeTool("phone_observe", { mode: "ui" });
    const lpDenied = await engine.executeTool("phone_run", { steps: [{ action: "long_press", ref: "e1", duration_ms: 400 }] });
    assert.equal(lpDenied.ok, false);
    assert.equal(lpDenied.results[0].error_code, "PERMISSION_DENIED");
    mock.state.denyInjectEvents = false;

    // 5) ADBKeyboard installed but inactive -> ADB_KEYBOARD_INACTIVE
    mock.state.adbKeyboardState = "inactive";
    const kbInactive = await engine.executeTool("phone_run", { steps: [{ action: "type", text: "Привет" }] });
    assert.equal(kbInactive.ok, false);
    assert.equal(kbInactive.results[0].error_code, "ADB_KEYBOARD_INACTIVE");
    assert.equal(kbInactive.results[0].adb_keyboard_installed, true);
    assert.equal(kbInactive.results[0].adb_keyboard_active, false);
    assert.match(kbInactive.results[0].hint, /ime set com\.android\.adbkeyboard\/\.AdbIME/);
    mock.state.adbKeyboardState = null;

    // 6) Android TV open LEANBACK_LAUNCHER fallback + total miss failure
    mock.state.tvOnlyPackages.add("org.example.tvapp");
    mock.state.noLauncherPackages.add("org.example.headless");
    const tvOpen = await engine.executeTool("phone_run", { steps: [{ action: "open", package: "org.example.tvapp" }] });
    assert.equal(tvOpen.ok, true);
    assert.equal(tvOpen.results[0].category, "LEANBACK_LAUNCHER");
    const noOpen = await engine.executeTool("phone_run", { steps: [{ action: "open", package: "org.example.headless" }] });
    assert.equal(noOpen.ok, false);

    // 7) raw_png > 1.5 MiB warning propagated to phone_observe payload.screen.warning
    const obsBig = await engine.executeTool("phone_observe", { mode: "screen", inline: false });
    assert.equal(obsBig.screen.backend, "raw_png");
    assert.match(obsBig.screen.warning, /Uncompressed raw PNG/i);

    // 8) Strict EOL checks: phone-runner.sh (LF only) & phone-runner.cmd (CRLF only)
    const shBuf = fs.readFileSync(path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "phone-runner.sh"));
    assert.equal(shBuf.includes(13), false, "phone-runner.sh must have zero CR bytes (strict LF)");
    assert.equal(shBuf.includes(10), true, "phone-runner.sh must contain LF bytes");
    const cmdBuf = fs.readFileSync(path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "phone-runner.cmd"));
    assert.equal(cmdBuf.includes(13), true, "phone-runner.cmd must contain CR bytes (CRLF)");
    for (let i = 0; i < cmdBuf.length; i++) {
      assert.notEqual(cmdBuf[i] === 10 && (i === 0 || cmdBuf[i - 1] !== 13), true, `phone-runner.cmd bare LF at offset ${i}`);
    }
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("22. Verifier #76: MCP server awaits keepDaemonAlive:false host:kill & honors disk rudex_phone_config.json imageBackend", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-phone-v76-"));
  const mock = createMockAdbServer();
  const port = await mock.start();
  try {
    // 1) Disk rudex_phone_config.json imageBackend="none" honored without ctor imageBackend override
    const cfgFile = path.join(tmpDir, "rudex_phone_config.json");
    fs.writeFileSync(cfgFile, JSON.stringify({ imageBackend: "none" }), "utf8");
    const diskEngine = phone.createPhoneEngine({ configPath: cfgFile, adbPort: port, autoStartDaemon: false });
    try {
      const obs = await diskEngine.executeTool("phone_observe", { mode: "screen", inline: false });
      assert.equal(obs.screen.backend, "raw_png", "disk imageBackend:'none' must produce raw_png");

      // Reload when config file updates on disk
      const future = new Date(Date.now() + 3000);
      fs.writeFileSync(cfgFile, JSON.stringify({ imageBackend: "auto" }), "utf8");
      fs.utimesSync(cfgFile, future, future);
      const reloaded = diskEngine.loadConfig();
      assert.equal(reloaded.imageBackend, "auto");
      assert.equal(diskEngine.downscaler.preferredBackend, "auto");

      // Per-call image_backend override still takes precedence over disk "auto"
      const obsOv = await diskEngine.executeTool("phone_observe", { mode: "screen", inline: false, image_backend: "none" });
      assert.equal(obsOv.screen.backend, "raw_png");
    } finally {
      diskEngine.destroy();
    }

    // 2) startStdioMcpServer awaits engine.destroy() host:kill on stdin EOF when keepDaemonAlive:false
    const probe = net.createServer();
    const mcpAdbPort = await new Promise((res) => probe.listen(0, "127.0.0.1", () => res(probe.address().port)));
    await new Promise((res) => probe.close(res));
    const resultFile = path.join(tmpDir, "kills.json");
    const harnessJs = path.join(tmpDir, "mcp-kill-harness.js");
    const modPath = path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "rudex-phone.js");
    fs.writeFileSync(
      harnessJs,
      [
        `"use strict";`,
        `const fs = require("node:fs");`,
        `const net = require("node:net");`,
        `const phone = require(${JSON.stringify(modPath)});`,
        `let hostKills = 0;`,
        `const srv = net.createServer((sock) => {`,
        `  let buf = Buffer.alloc(0);`,
        `  sock.on("data", (d) => {`,
        `    buf = Buffer.concat([buf, d]);`,
        `    if (buf.length < 4) return;`,
        `    const n = parseInt(buf.toString("ascii", 0, 4), 16);`,
        `    if (buf.length < 4 + n) return;`,
        `    const cmd = buf.toString("utf8", 4, 4 + n);`,
        `    if (cmd === "host:version") sock.end("OKAY00040029");`,
        `    else if (cmd === "host:devices-l") sock.end("OKAY0000");`,
        `    else if (cmd === "host:kill") {`,
        `      hostKills += 1;`,
        `      fs.writeFileSync(${JSON.stringify(resultFile)}, JSON.stringify({ hostKills }), "utf8");`,
        `      setTimeout(() => sock.end("OKAY"), 25);`,
        `    } else sock.end("FAIL0003bad");`,
        `  });`,
        `});`,
        `fs.writeFileSync(${JSON.stringify(resultFile)}, JSON.stringify({ hostKills: 0 }), "utf8");`,
        `phone.startStdioMcpServer({`,
        `  adbPort: ${mcpAdbPort},`,
        `  config: { keepDaemonAlive: false },`,
        `  autoStartDaemon: true,`,
        `  binariesOverride: [{ path: "mock-adb", version: "37.0.1", tier: "official" }],`,
        `  spawnFn: () => { srv.listen(${mcpAdbPort}, "127.0.0.1"); return { once() {}, unref() {} }; },`,
        `});`,
      ].join("\n"),
      "utf8"
    );

    const child = cp.spawn(process.execPath, [harnessJs], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    const rpc = (id, method, params) => new Promise((res, rej) => {
      const tm = setTimeout(() => rej(new Error(`RPC timeout for id=${id}`)), 5000);
      let acc = "";
      const onData = (d) => {
        acc += d.toString("utf8");
        let nl;
        while ((nl = acc.indexOf("\n")) >= 0) {
          const line = acc.slice(0, nl).trim();
          acc = acc.slice(nl + 1);
          if (!line) continue;
          const m = JSON.parse(line);
          if (m.id === id) { clearTimeout(tm); child.stdout.off("data", onData); res(m); }
        }
      };
      child.stdout.on("data", onData);
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
    await rpc(1, "initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    const listRes = await rpc(2, "tools/call", { name: "phone_devices", arguments: { action: "list" } });
    assert.equal(JSON.parse(listRes.result.content[0].text).daemon.started, true);
    child.stdin.end();
    const exitCode = await new Promise((res) => child.once("exit", res));
    assert.equal(exitCode, 0);
    const recorded = JSON.parse(fs.readFileSync(resultFile, "utf8"));
    assert.equal(recorded.hostKills, 1, "MCP shutdown must await host:kill before process.exit(0)");
  } finally {
    await mock.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("23. Disabled-mode config fallback, ENOENT reset, same-mtime reload & runtime pool drain", async () => {
  assert.equal(phone.DEFAULT_PHONE_CONFIG.autoInjectHint, true);
  assert.equal(phone.sanitizePhoneConfig({ autoInjectHint: false }).autoInjectHint, false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-phone-dis-"));
  const cfgFile = path.join(tmpDir, "rudex_phone_config.json");
  const stFile = path.join(tmpDir, "agy_studio_settings.json");
  const mock = createMockAdbServer();
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ userDataDir: tmpDir, adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    // 1) Enabled by default; open a persistent shell worker
    const okRes = await engine.executeTool("phone_run", { script: 'shell "echo ok"' });
    assert.equal(okRes.ok, true);
    assert.equal(engine.pools.get("MOCKPHONE001").workers.length, 1);

    // 2) Setting enabled:false in rudex_phone_config.json immediately blocks even invalid-arg phone_run and drains shell pool
    fs.writeFileSync(cfgFile, JSON.stringify({ enabled: false }), "utf8");
    const fixedTime = new Date(Date.now() + 2000);
    fs.utimesSync(cfgFile, fixedTime, fixedTime);
    await assert.rejects(() => engine.executeTool("phone_run", {}), (e) => e.code === "PHONE_DISABLED");
    await assert.rejects(() => engine.executeTool("phone_devices", { action: "list" }), (e) => e.code === "PHONE_DISABLED");
    assert.equal(engine.pools.size, 0, "disabling phone engine must drain open persistent shell pools");

    // 3) Same-timestamp write with different byte length triggers reload via mtimeMs:size:ino cache key
    fs.writeFileSync(cfgFile, JSON.stringify({ enabled: true, autoInjectHint: false }), "utf8");
    fs.utimesSync(cfgFile, fixedTime, fixedTime);
    const reEnabled = engine.loadConfig();
    assert.equal(reEnabled.enabled, true);
    assert.equal(reEnabled.autoInjectHint, false);

    // 4) Per-field fallback to agy_studio_settings.json when rudex_phone_config.json omits boolean enabled
    fs.writeFileSync(stFile, JSON.stringify({ phoneControl: { enabled: false, readOnly: true, autoInjectHint: false } }), "utf8");
    fs.writeFileSync(cfgFile, JSON.stringify({ adbPath: "" }), "utf8");
    const viaSettingsPartial = engine.loadConfig();
    assert.equal(viaSettingsPartial.enabled, false);
    assert.equal(viaSettingsPartial.readOnly, true);
    assert.equal(viaSettingsPartial.autoInjectHint, false);
    await assert.rejects(() => engine.executeTool("phone_observe", { mode: "ui" }), (e) => e.code === "PHONE_DISABLED");

    // 5) Explicit rudex_phone_config.json enabled:true overrides agy_studio_settings.json enabled:false
    fs.writeFileSync(cfgFile, JSON.stringify({ enabled: true }), "utf8");
    assert.equal(engine.loadConfig().enabled, true);

    // 6) Removing rudex_phone_config.json falls back to agy_studio_settings.json; removing both resets to defaults
    fs.unlinkSync(cfgFile);
    assert.equal(engine.loadConfig().enabled, false);
    fs.unlinkSync(stFile);
    const resetCfg = engine.loadConfig();
    assert.equal(resetCfg.enabled, true);
    assert.equal(resetCfg.readOnly, false);
    assert.equal(resetCfg.autoInjectHint, true);

    // Unknown tool still throws UNKNOWN_TOOL even when disabled
    fs.writeFileSync(cfgFile, JSON.stringify({ enabled: false }), "utf8");
    await assert.rejects(() => engine.executeTool("no_such_tool", {}), (e) => e.code === "UNKNOWN_TOOL");
  } finally {
    engine.destroy();
    await mock.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("24. Daemon start coalescing, non-zero exit fast-fail, XML edge cases, shell CRLF split, batch lookahead & sync unicode paths", async () => {
  // 1) XML attribute containing literal '>' and out-of-range numeric entity
  const parsed = phone.parseUiAutomatorXml(
    `<hierarchy><node text="Next &gt; A > B &#x110000;" class="android.widget.Button" bounds="[10,20][110,80]" clickable="true" /></hierarchy>`
  );
  assert.equal(parsed.nodes.length, 1);
  assert.equal(parsed.nodes[0].text, "Next > A > B");
  assert.equal(parsed.nodes[0].cx, 60);

  // 2) IPv6 Wi-Fi serial transport classification
  const devs = phone.parseDevicesLong("[fe80::1]:5555 device model:Pixel transport_id:3\n");
  assert.equal(devs[0].transport, "wifi");

  // 3) Coalesce concurrent ensureAdbServer() calls into 1 spawn
  const mock = createMockAdbServer();
  const freeProbe = net.createServer();
  const port = await new Promise((res) => freeProbe.listen(0, "127.0.0.1", () => res(freeProbe.address().port)));
  await new Promise((res) => freeProbe.close(res));
  let spawns = 0;
  const coalEngine = phone.createPhoneEngine({
    adbPort: port,
    autoStartDaemon: true,
    binariesOverride: [{ path: "mock-adb", version: "37.0.1", tier: "official" }],
    spawnFn: () => {
      spawns += 1;
      setTimeout(() => mock.server.listen(port, "127.0.0.1"), 40);
      return { once() {}, unref() {} };
    },
  });
  try {
    const [r1, r2] = await Promise.all([coalEngine.ensureAdbServer(), coalEngine.ensureAdbServer()]);
    assert.equal(spawns, 1, "concurrent ensureAdbServer calls must coalesce into one adb start-server spawn");
    assert.equal(r1.running, true);
    assert.equal(r2.running, true);

    // 4) Batch lookahead error with stop_on_error:false still runs preceding valid step cleanly
    mock.state.shellCommands = [];
    const batchRes = await coalEngine.executeTool("phone_run", {
      stop_on_error: false,
      steps: [
        { action: "tap", x: 10, y: 20 },
        { action: "tap", x: "bad", y: 30 },
        { action: "type", text: "" },
      ],
    });
    assert.equal(batchRes.ok, false);
    assert.equal(batchRes.results[0].ok, true);
    assert.equal(batchRes.results[0].step, 0);
    assert.equal(batchRes.results[1].ok, false);
    assert.equal(batchRes.results[1].step, 1);
    assert.equal(batchRes.results[2].ok, true);
    assert.ok(mock.state.shellCommands.some((c) => c === "input tap 10 20"));
    assert.ok(!mock.state.shellCommands.some((c) => c.includes("input text ''")));

    // 5) Invalid steps array entries throw INVALID_ARGS; multi-statement DSL string is expanded
    await assert.rejects(() => coalEngine.executeTool("phone_run", { steps: [""] }), (e) => e.code === "INVALID_ARGS");
    await assert.rejects(() => coalEngine.executeTool("phone_run", { steps: [null] }), (e) => e.code === "INVALID_ARGS");
    const expanded = await coalEngine.executeTool("phone_run", { steps: ["tap 1 2; tap 3 4"] });
    assert.equal(expanded.steps_requested, 2);
    assert.equal(expanded.ok, true);

    // 6) Spaces & Unicode remote paths over native sync:
    const uniPath = "/data/local/tmp/папка с пробелом/файл 1.txt";
    await coalEngine.executeTool("phone_file", { action: "push", remote_path: uniPath, content_utf8: "привет" });
    const uniPull = await coalEngine.executeTool("phone_file", { action: "pull", remote_path: uniPath, encoding: "utf8" });
    assert.equal(uniPull.content_utf8, "привет");
  } finally {
    coalEngine.destroy();
    await mock.stop();
  }

  // 7) Non-zero exit of adb start-server aborts fast (no 8s wait)
  const deadProbe = net.createServer();
  const deadPort = await new Promise((res) => deadProbe.listen(0, "127.0.0.1", () => res(deadProbe.address().port)));
  await new Promise((res) => deadProbe.close(res));
  const failExitEngine = phone.createPhoneEngine({
    adbPort: deadPort,
    autoStartDaemon: true,
    binariesOverride: [{ path: "bad-adb", version: "37.0.1", tier: "official" }],
    spawnFn: () => ({
      once(ev, cb) { if (ev === "exit") setTimeout(() => cb(1), 20); },
      unref() {},
    }),
  });
  try {
    const t0 = performance.now();
    await assert.rejects(() => failExitEngine.ensureAdbServer(), (e) => e.code === "ADB_START_FAILED" && /exited with code 1/.test(e.message));
    assert.ok(performance.now() - t0 < 2000);
  } finally {
    failExitEngine.destroy();
  }

  // 8) PersistentAdbShellWorker normalizes split CR/LF boundary in shell: mode & closes socket if destroyed mid-connect
  const crWorker = new phone.PersistentAdbShellWorker(null, "S");
  crWorker.mode = "shell";
  let crDone = null;
  crWorker.current = {
    handshake: false,
    marker: "__M__",
    t0: performance.now(),
    maxBytes: 4096,
    head: "",
    headBytes: 0,
    headCap: 2048,
    tailBuf: Buffer.alloc(0),
    tailCapBytes: 1024,
    searchTail: "",
    truncated: false,
    totalBytes: 0,
    resolve: (v) => { crDone = v; },
    reject: (e) => { throw e; },
  };
  for (const ch of "line1\r\nline2\r\n__M__:0\r\n") {
    crWorker._onData(Buffer.from(ch, "utf8"));
  }
  assert.ok(crDone);
  assert.equal(crDone.stdout, "line1\nline2");
  crWorker.destroy();

  let sockDestroyed = false;
  let readerDetached = false;
  let resolveOpen;
  const fakeClient = {
    openDeviceService: () => new Promise((r) => { resolveOpen = r; }),
  };
  const leakWorker = new phone.PersistentAdbShellWorker(fakeClient, "S");
  const connP = leakWorker.connect(2000).catch((e) => e);
  leakWorker.destroy();
  resolveOpen({
    sock: { destroy() { sockDestroyed = true; } },
    reader: { detach() { readerDetached = true; } },
  });
  const connErr = await connP;
  assert.equal(connErr.code, "WORKER_CLOSED");
  assert.equal(sockDestroyed, true);
  assert.equal(readerDetached, true);

  // 9) Oversized Content-Length frame followed by valid ping in the same buffer recovers cleanly
  const scriptPath = path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "rudex-phone.js");
  const child = cp.spawn(process.execPath, [scriptPath, "--mcp", "--no-autostart"], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  try {
    const oversizedLen = 16 * 1024 * 1024 + 16;
    const pingBody = JSON.stringify({ jsonrpc: "2.0", id: 99, method: "ping", params: {} });
    const pingFrame = `Content-Length: ${Buffer.byteLength(pingBody, "utf8")}\r\n\r\n${pingBody}`;
    const hdr = Buffer.from(`Content-Length: ${oversizedLen}\r\n\r\n`, "ascii");
    const chunkZero = Buffer.alloc(1024 * 1024);
    child.stdin.write(Buffer.concat([hdr, Buffer.alloc(16, 0x78)]));
    for (let i = 0; i < 15; i++) child.stdin.write(chunkZero);
    child.stdin.write(Buffer.concat([chunkZero, Buffer.from(pingFrame, "utf8")]));

    const msgs = await new Promise((res, rej) => {
      const out = [];
      let rx = Buffer.alloc(0);
      const t = setTimeout(() => rej(new Error(`Timed out waiting for MCP recovery (got ${out.length})`)), 8000);
      child.stdout.on("data", (d) => {
        rx = Buffer.concat([rx, d]);
        while (true) {
          const sep = rx.indexOf("\r\n\r\n");
          if (sep < 0) break;
          const m = /Content-Length:\s*(\d+)/i.exec(rx.toString("ascii", 0, sep));
          const len = m ? parseInt(m[1], 10) : 0;
          if (rx.length < sep + 4 + len) break;
          out.push(JSON.parse(rx.toString("utf8", sep + 4, sep + 4 + len)));
          rx = rx.subarray(sep + 4 + len);
          if (out.length >= 2) { clearTimeout(t); res(out); return; }
        }
      });
    });
    assert.equal(msgs[0].error.code, -32600);
    assert.equal(msgs[1].id, 99);
    assert.deepEqual(msgs[1].result, {});
  } finally {
    child.stdin.end();
    await new Promise((r) => child.once("exit", r));
  }
});

test("25. Audit Waves 1+2 regressions: SELECT_ALL SDK guard, octal mode, redaction, @eN lifecycle, post_observe, coord_space, shell safety, DSL & medium fixes", async () => {
  // 1) SERVER_NAME preserved & SELECT_ALL blind alias removed
  assert.equal(phone.SERVER_NAME, "rudex-phone");
  assert.equal(phone.KEYCODE_ALIASES.SELECT_ALL, undefined);
  assert.equal(phone.resolveKeycode("SELECT_ALL"), null);

  // 2) phone_file.mode schema is strictly octal string
  const fileTool = phone.getToolsSchema().find((t) => t.name === "phone_file");
  assert.equal(fileTool.inputSchema.properties.mode.type, "string");
  assert.equal(fileTool.inputSchema.properties.mode.pattern, "^[0-7]{3,4}$");

  // 3) redactSecrets preserves wss:// & rss:// and masks new sensitive patterns
  assert.equal(phone.redactSecrets("wss://example.com/socket"), "wss://example.com/socket");
  assert.equal(phone.redactSecrets("rss://example.com/feed.xml"), "rss://example.com/feed.xml");
  assert.equal(phone.redactSecrets("ss://YWVz@1.2.3.4:8388#tag"), "ss://REDACTED");
  assert.equal(phone.redactSecrets("otpauth://totp/App:u?secret=ABC"), "otpauth://REDACTED");
  assert.equal(phone.redactSecrets("happ://sub/secret-feed"), "happ://sub/REDACTED");
  assert.equal(phone.redactSecrets("clash://install?url=https://x"), "clash://REDACTED");
  assert.equal(phone.redactSecrets("sing-box://import?url=https://x"), "sing-box://REDACTED");
  assert.equal(phone.redactSecrets("amnezia://vpn-blob"), "amnezia://REDACTED");
  assert.equal(phone.redactSecrets("https://alice:pw123@example.com/p"), "https://REDACTED@example.com/p");
  assert.equal(
    phone.redactSecrets("https://example.com/a?access_token=1&token=2&api_key=3&secret=4&password=5&auth=6&ok=yes"),
    "https://example.com/a?access_token=REDACTED&token=REDACTED&api_key=REDACTED&secret=REDACTED&password=REDACTED&auth=REDACTED&ok=yes"
  );
  assert.equal(phone.redactSecrets("Authorization: Basic dXNlcjpwYXNz"), "Authorization: Basic REDACTED");
  assert.equal(phone.redactSecrets("Basic dXNlcjpwYXNz"), "Basic REDACTED");
  assert.equal(phone.redactSecrets("Cookie: sid=topsecret; a=1\nnext"), "Cookie: REDACTED\nnext");
  assert.equal(phone.redactSecrets("jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sigValue123 end"), "jwt REDACTED end");

  // 7) DANGEROUS_SHELL_PATTERNS coverage & reduced false positives
  for (const bad of [
    'rm -rf "/sdcard"',
    "rm -r -f /sdcard",
    "rm -r -- /data",
    "rm -rf /sdcard/DCIM",
    "rm -rf /sdcard/*",
    "rm -rf /storage/emulated/0",
    "rm -rf /product/app",
    "rm -rf /system_ext",
    "rm -rf /odm",
    "rm -rf /apex",
    "rm -rf /proc",
    "rm -rf /sys",
    "rm -rf /dev",
    "rm -rf /etc/hosts",
    "rm -rf /mnt/vendor",
    "rm -rf /data/local/tmp2",
    "rm -rf /data/local/tmp/../../data",
    "rm -rf /data/local/tmp",
    "cmd package uninstall com.example.app",
    "cmd package clear com.example.app",
    "reboot",
    "svc power reboot",
    "settings put global adb_wifi_enabled 0",
    "settings put global development_settings_enabled 0",
    "stop adbd",
    "locksettings clear",
    "locksettings set-pin 1234",
    "echo x > /dev/block/sda1",
    'echo "rm -rf /sdcard" | sh',
    "sh -c 'rm -rf \"/sdcard\"'",
  ]) {
    assert.equal(phone.checkDangerousCommand(bad).dangerous, true, `expected dangerous: ${bad}`);
  }
  for (const okCmd of [
    "logcat -d | grep -i wipe",
    'logcat -d | grep -i "pm uninstall"',
    'grep "pm clear" /data/local/tmp/out.log',
    'echo "pm uninstall com.example.app"',
    "rm -f /data/local/tmp/wipe.log",
    "rm -rf /data/local/tmp/scratch_dir",
  ]) {
    assert.equal(phone.checkDangerousCommand(okCmd).dangerous, false, `expected safe: ${okCmd}`);
  }

  // 8) DSL parser: unclosed quotes, raw shell command preservation & unquoted intent://...#Intent;...;end
  assert.throws(() => phone.parsePhoneDsl("type don't; key ENTER"), (e) => e.code === "INVALID_ARGS");
  assert.throws(() => phone.parsePhoneDsl('type "unclosed'), (e) => e.code === "INVALID_ARGS");
  const rawShellSteps = phone.parsePhoneDsl("shell grep   'foo bar' a.txt");
  assert.deepEqual(rawShellSteps, [{ action: "shell", command: "grep   'foo bar' a.txt" }]);
  const intentSteps = phone.parsePhoneDsl("deeplink intent://host/path#Intent;scheme=app;package=com.foo;end; tap 10 20");
  assert.deepEqual(intentSteps, [
    { action: "deeplink", uri: "intent://host/path#Intent;scheme=app;package=com.foo;end", package: undefined },
    { action: "tap", x: 10, y: 20 },
  ]);

  // 9a) classifyUiaFailure checks "null root node" before generic "ERROR:"
  assert.equal(phone.classifyUiaFailure("ERROR: null root node returned by UiTestAutomationBridge.").status, "empty");

  const mock = createMockAdbServer({ pngBuffer: makeSyntheticPng(240, 480, 0) });
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    // 1b) SELECT_ALL on API >= 31 uses input keycombination 113 29, not fused, caches st.sdk once
    mock.state.sdkProp = "33";
    mock.state.shellCommands = [];
    const selOk = await engine.executeTool("phone_run", { script: "tap 10 20; key SELECT_ALL; key DEL" });
    assert.equal(selOk.ok, true);
    assert.equal(selOk.results[1].command, "input keycombination 113 29");
    assert.ok(mock.state.shellCommands.includes("input keycombination 113 29"));
    assert.equal(mock.state.shellCommands.some((c) => c.includes("KEYCODE_A")), false);
    assert.equal(mock.state.shellCommands.filter((c) => c.includes("getprop ro.build.version.sdk")).length, 1);
    await engine.executeTool("phone_run", { script: "key SELECT_ALL" });
    assert.equal(mock.state.shellCommands.filter((c) => c.includes("getprop ro.build.version.sdk")).length, 1, "st.sdk must be cached");

    // 1c) SELECT_ALL on API < 31 and unparseable SDK -> UNSUPPORTED_ANDROID_API
    engine.deviceState.get("MOCKPHONE001").sdk = 30;
    const selOld = await engine.executeTool("phone_run", { script: "key SELECT_ALL" });
    assert.equal(selOld.ok, false);
    assert.equal(selOld.results[0].error_code, "UNSUPPORTED_ANDROID_API");
    assert.match(selOld.results[0].error, /Android 12\+/i);

    engine.deviceState.get("MOCKPHONE001").sdk = undefined;
    mock.state.sdkProp = "not-a-number";
    const selBad = await engine.executeTool("phone_run", { script: "key SELECT_ALL" });
    assert.equal(selBad.ok, false);
    assert.equal(selBad.results[0].error_code, "UNSUPPORTED_ANDROID_API");

    // 2b) phone_file.mode rejects numeric integer & invalid octal at MCP boundary; accepts "755" & syncPush numeric
    const expectedModeErr = {
      ok: false,
      error: "INVALID_ARGS",
      error_code: "INVALID_ARGS",
      message: 'Invalid file mode: pass an octal string of 3-4 digits such as "0644" or "0755".',
    };
    assert.deepEqual(await engine.executeTool("phone_file", { action: "push", remote_path: "/data/local/tmp/m", content_utf8: "x", mode: 644 }), expectedModeErr);
    assert.deepEqual(await engine.executeTool("phone_file", { action: "push", remote_path: "/data/local/tmp/m", content_utf8: "x", mode: "0999" }), expectedModeErr);
    const push755 = await engine.executeTool("phone_file", { action: "push", remote_path: "/data/local/tmp/m", content_utf8: "x", mode: "755" });
    assert.equal(push755.ok, true);
    assert.equal(push755.modeOctal, "0755");
    const directPush = await engine.client.syncPush("MOCKPHONE001", "/data/local/tmp/m2", Buffer.from("y"), { mode: 0o750 });
    assert.equal(directPush.modeOctal, "0750");

    // 3b) uia_error, err.detail.suggestions[].text, pairing code echo, and pre-truncation shell redaction
    mock.state.uiaMode = "secret_err";
    const obsErr = await engine.executeTool("phone_observe", { mode: "ui" });
    assert.ok(!obsErr.uia_error.includes("uia-secret"));
    assert.ok(!obsErr.uia_error.includes("tok123"));

    mock.state.uiaMode = "null_root";
    const obsNull = await engine.executeTool("phone_observe", { mode: "ui" });
    assert.equal(obsNull.uia_status, "empty");
    assert.ok(obsNull.ocr_hint);

    mock.state.uiaMode = "ok";
    mock.state.uiaXml = `<?xml version='1.0'?><hierarchy><node text="vless://node-secret@1.2.3.4:443" class="android.widget.Button" bounds="[0,0][100,100]" clickable="true" /></hierarchy>`;
    const miss = await engine.executeTool("phone_run", { steps: [{ action: "tap_text", text: "nonexistent" }] });
    assert.equal(miss.results[0].error_code, "NODE_NOT_FOUND");
    assert.ok(!JSON.stringify(miss).includes("node-secret"));

    mock.state.pairResponse = "Failed to pair using code 987654 on host:pair:987654:192.168.1.50:37123";
    const pairFail = await engine.executeTool("phone_devices", { action: "pair", address: "192.168.1.50:37123", code: "987654" });
    assert.ok(!pairFail.message.includes("987654"));

    const poolRed = await engine.executeTool("phone_run", { steps: [{ action: "shell", command: "echo SECRET_SPAN_OUTPUT", max_output_bytes: 512 }] });
    assert.ok(poolRed.results[0].stdout.includes("vless://REDACTED"));
    assert.ok(!poolRed.results[0].stdout.includes("LEAK_HEAD_"));
    assert.ok(!poolRed.results[0].stdout.includes("_LEAK_TAIL"));
    const oneshotRed = await engine.client.shellOneshot("MOCKPHONE001", "echo SECRET_SPAN_OUTPUT", { maxBytes: 512 });
    assert.ok(oneshotRed.stdout.includes("vless://REDACTED"));
    assert.ok(!oneshotRed.stdout.includes("LEAK_HEAD_"));
    assert.ok(!oneshotRed.stdout.includes("_LEAK_TAIL"));

    // 4) @eN lifecycle: no blind auto-capture, TTL expiration -> REF_STALE, screen observe does not refresh UI TTL, mutation & failed captureUi invalidate, semantic miss refreshes once
    engine.deviceState.get("MOCKPHONE001").nodes = [];
    engine.deviceState.get("MOCKPHONE001").observedAt = 0;
    const beforeBlind = mock.state.shellCommands.length;
    const blindRef = await engine.executeTool("phone_run", { steps: [{ action: "tap", ref: "e1" }] });
    assert.equal(blindRef.results[0].error_code, "REF_NOT_FOUND");
    assert.equal(mock.state.shellCommands.slice(beforeBlind).some((c) => c.includes("uiautomator")), false, "tap @eN must not auto-capture UI");

    await engine.executeTool("phone_observe", { mode: "ui" });
    engine.deviceState.get("MOCKPHONE001").observedAt = Date.now() - 65_000;
    await engine.executeTool("phone_observe", { mode: "screen", inline: false });
    const staleRef = await engine.executeTool("phone_run", { steps: [{ action: "tap", ref: "e1" }] });
    assert.equal(staleRef.results[0].error_code, "REF_STALE");

    await engine.executeTool("phone_observe", { mode: "ui" });
    await engine.executeTool("phone_run", { steps: [{ action: "tap", x: 5, y: 5 }] });
    assert.equal(engine.deviceState.get("MOCKPHONE001").nodes.length, 0);

    await engine.executeTool("phone_observe", { mode: "ui" });
    mock.state.uiaMode = "idle_timeout";
    await engine.executeTool("phone_observe", { mode: "ui" });
    assert.equal(engine.deviceState.get("MOCKPHONE001").nodes.length, 0);

    // Semantic selector refreshes once when cached snapshot misses updated screen
    mock.state.uiaMode = "ok";
    mock.state.uiaXml = `<?xml version='1.0'?><hierarchy><node text="OldButton" class="android.widget.Button" bounds="[0,0][100,100]" clickable="true" /></hierarchy>`;
    await engine.executeTool("phone_observe", { mode: "ui" });
    mock.state.uiaXml = `<?xml version='1.0'?><hierarchy><node text="NewButton" class="android.widget.Button" bounds="[10,20][110,120]" clickable="true" /></hierarchy>`;
    const semHit = await engine.executeTool("phone_run", { steps: [{ action: "tap_text", text: "NewButton" }] });
    assert.equal(semHit.ok, true);
    assert.equal(semHit.results[0].x, 60);

    // 5) post_observe isolated in try/catch + string "false" skipped
    const origPng = mock.state.pngBuffer;
    mock.state.pngBuffer = Buffer.from("NOT_A_PNG");
    const postErr = await engine.executeTool("phone_run", { script: "tap 10 20", post_observe: "screen", post_wait_ms: 0 });
    assert.equal(postErr.ok, true);
    assert.equal(postErr.results.length, 1);
    assert.equal(postErr.post_observe_error.error, "SCREENCAP_INVALID");

    const postFalseStr = await engine.executeTool("phone_run", { script: "tap 10 20", post_observe: "false", post_wait_ms: 0 });
    assert.equal(postFalseStr.ok, true);
    assert.equal(postFalseStr.post_observe, undefined);
    assert.equal(postFalseStr.post_observe_error, undefined);
    mock.state.pngBuffer = origPng;

    // 6) changed === false does not overwrite dhash64/imageSize/scale (incl. raw_png); info clears imageSize & scale
    const firstScr = await engine.executeTool("phone_observe", { mode: "screen", inline: false, max_dim: 240 });
    assert.equal(firstScr.screen.backend, "raw_png");
    const devSt = engine.deviceState.get("MOCKPHONE001");
    assert.deepEqual(devSt.imageSize, [240, 480]);
    assert.equal(devSt.scale, 1);
    const savedHash = devSt.dhash64;
    mock.state.pngBuffer = makeSyntheticPng(240, 480, 1);
    const sameScr = await engine.executeTool("phone_observe", { mode: "screen", only_if_changed: true, max_dim: 240 });
    assert.equal(sameScr.screen.changed, false);
    assert.equal(devSt.dhash64, savedHash);
    assert.deepEqual(devSt.imageSize, [240, 480]);
    assert.equal(devSt.scale, 1);

    await engine.executeTool("phone_devices", { action: "info" });
    assert.equal(devSt.imageSize, null);
    assert.equal(devSt.scale, null);

    // 9b) deeplink uses -n for pkg/Activity (both package field and bare component uri)
    mock.state.shellCommands = [];
    await engine.executeTool("phone_run", { steps: [{ action: "deeplink", uri: "https://example.com", package: "com.example.app/.MainActivity" }] });
    assert.ok(mock.state.shellCommands.some((c) => c.includes(" -n 'com.example.app/.MainActivity' -d 'https://example.com'")));
    mock.state.shellCommands = [];
    await engine.executeTool("phone_run", { steps: [{ action: "deeplink", uri: "com.example.app/.MainActivity" }] });
    assert.ok(mock.state.shellCommands.some((c) => c === "am start -n 'com.example.app/.MainActivity'"));

    // 9c) phone_file(rm) protected root stays PROTECTED_PATH_BLOCKED even with confirm_dangerous:true; recursive non-root still CONFIRM_DANGEROUS_REQUIRED
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "rm", remote_path: "/system", confirm_dangerous: true }),
      (e) => e.code === "PROTECTED_PATH_BLOCKED"
    );
    await assert.rejects(
      () => engine.executeTool("phone_file", { action: "rm", remote_path: "/sdcard/some_folder", recursive: true }),
      (e) => e.code === "CONFIRM_DANGEROUS_REQUIRED"
    );

    // 9d) invalid phone_observe.format -> INVALID_ARGS
    await assert.rejects(
      () => engine.executeTool("phone_observe", { mode: "ui", format: "xml" }),
      (e) => e.code === "INVALID_ARGS"
    );

    // 9e) 8 missing DSL aliases work in steps[]
    mock.state.shellCommands = [];
    const aliasRes = await engine.executeTool("phone_run", {
      steps: [
        { action: "click", x: 1, y: 2 },
        { action: "lpress", x: 3, y: 4, duration_ms: 200 },
        { action: "text", text: "hi" },
        { action: "keyevent", key: "ENTER" },
        { action: "launch", package: "com.example.app" },
        { action: "force_stop", package: "com.example.app" },
        { action: "uri", uri: "https://example.com" },
        { action: "clip", text: "abc" },
      ],
    });
    assert.equal(aliasRes.ok, true);
    assert.deepEqual(
      aliasRes.results.map((r) => r.action),
      ["tap", "long_press", "type", "key", "open", "stop", "deeplink", "clipboard_set"]
    );

    // 9f) Negative timeout_ms is clamped to 1000ms (never disables timeout forever)
    const t0 = performance.now();
    await assert.rejects(
      () => engine.client.shellOneshot("MOCKPHONE001", "echo HANG_ONESHOT", { timeoutMs: -1 }),
      (e) => e.code === "ADB_TIMEOUT"
    );
    assert.ok(performance.now() - t0 >= 850 && performance.now() - t0 < 4000);
  } finally {
    engine.destroy();
    await mock.stop();
  }
});

test("phone_run reuses daemon check and never returns an old screenshot after UI-only confirmation", async () => {
  const mock = createMockAdbServer({ pngBuffer: makeSyntheticPng(240, 540, 0) });
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  try {
    const res = await engine.executeTool("phone_run", {
      steps: [{ action: "observe", mode: "screen" }, { action: "observe", mode: "ui" }],
      post_observe: "ui", post_wait_ms: 0,
    });
    assert.equal(res.ok, true);
    assert.equal(res.results[0].observe.screen.physical_size[0], 240);
    assert.equal(res.post_observe.uia_status, "ok");
    assert.equal(res._mcpContent, undefined);
    assert.equal(mock.state.versionRequests, 1);
    const independent = await engine.executeTool("phone_run", { steps: [{ action: "observe", mode: "ui" }], post_observe: " FALSE " });
    assert.equal(independent.post_observe_ok, undefined);
    assert.equal(mock.state.versionRequests, 2);
  } finally {
    await engine.destroy();
    await mock.stop();
  }
});

test("phone_devices warms at most three online devices concurrently and preserves list order", async () => {
  const devices = Array.from({ length: 8 }, (_, i) => ({
    serial: "TEST_" + i, transport_id: i + 1, state: i === 3 ? "offline" : "device",
    product: "test", model: "test", device: "test",
  }));
  const mock = createMockAdbServer({ devices, warmDelayMs: 65 });
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false });
  try {
    const res = await engine.executeTool("phone_devices", { action: "warmup" });
    assert.ok(res.warmed.every(r => r.ok));
    assert.deepEqual(res.warmed.map(r => r.serial), devices.filter(d => d.state === "device").map(d => d.serial));
    assert.equal(mock.state.maxWarm, 3);
    assert.equal(mock.state.activeWarm, 0);
  } finally {
    await engine.destroy();
    await mock.stop();
  }
});

// TV regression cases use only the loopback fixture and generated frames.
async function withMockTv(check) {
  const mock = createMockAdbServer({ pngBuffer: makeSyntheticPng(240, 136, 0) });
  const port = await mock.start();
  const engine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none" });
  mock.state.uiaMode = "idle_timeout";
  try {
    await check((name, args) => engine.executeTool(name, args), mock.state);
  } finally {
    await engine.destroy();
    await mock.stop();
  }
}

test("TV | successful action, invalid capture, then empty UI do not imply an available frame", () =>
  withMockTv(async (call, state) => {
    state.pngBuffer = Buffer.from("invalid image");
    const launch = await call("phone_run", { script: "key RIGHT", post_observe: "screen", post_wait_ms: 0 });
    assert.equal(launch.ok, true);
    assert.equal(launch.post_observe_ok, false);
    assert.equal(launch.post_observe_error.error, "SCREENCAP_INVALID");
    assert.match(launch.verification_hint, /before repeating/i);
    assert.equal(launch._mcpContent, undefined);
    const ui = await call("phone_observe", { mode: "ui" });
    assert.equal(ui.uia_status, "idle_timeout");
    assert.equal(ui.node_count, 0);
    assert.equal(ui.screen, undefined);
    assert.equal(ui._mcpContent, undefined);
    assert.match(ui.ocr_hint, /no UI nodes or image/i);
    assert.doesNotMatch(ui.ocr_hint, /inline screenshot|attached image/i);
    assert.equal(state.shellCommands.filter(c => c.includes("input keyevent")).length, 1);
  }));

test("TV | observation status and failed check survive a long result prefix", () =>
  withMockTv(async (call, state) => {
    state.pngBuffer = Buffer.alloc(0);
    const res = await call("phone_run", {
      steps: Array.from({length: 48}, () => ({ action: "observe", mode: "ui" })),
      post_observe: "screen", post_wait_ms: 0,
    });
    const text = JSON.stringify(res);
    assert.ok(text.length > 4096);
    assert.match(text.slice(0, 512), /"post_observe_ok":false/);
    assert.match(text.slice(0, 512), /SCREENCAP_INVALID/);
    assert.match(text.slice(0, 512), /verification_hint/);
    assert.equal(res.results.length, 48);
  }));

test("TV | a UI-only post check can run successfully and still return no evidence", () =>
  withMockTv(async (call, state) => {
    const args = { script: "wait 1", post_observe: "ui", post_wait_ms: 0 };
    const empty = await call("phone_run", args);
    assert.equal(empty.post_observe_ok, true);
    assert.equal(empty.post_observe.node_count, 0);
    assert.match(empty.verification_hint, /No fresh UI/);
    state.uiaMode = "ok";
    const good = await call("phone_run", args);
    assert.ok(good.post_observe.node_count > 0);
    assert.equal(good.verification_hint, undefined);
    assert.equal(good.post_observe.ocr_hint, undefined);
    const miss = await call("phone_observe", { mode: "ui", filter: "NO_SUCH_TV_CHANNEL" });
    assert.match(miss.ocr_hint, /filter/);
    assert.equal(miss._mcpContent, undefined);
  }));

test("TV | image, metadata, saved file and skipped frame get distinct hints", () =>
  withMockTv(async (call) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-tv-"));
    try {
      const shown = await call("phone_observe", { mode: "auto" });
      assert.equal(shown._mcpContent[1].type, "image");
      assert.match(JSON.parse(shown._mcpContent[0].text).ocr_hint, /attached image/);
      const hidden = await call("phone_observe", { mode: "both", inline: false });
      assert.equal(hidden._mcpContent, undefined);
      assert.match(hidden.ocr_hint, /metadata/);
      const file = path.join(dir, "tv.png");
      const saved = await call("phone_observe", { mode: "auto", inline: false, save_path: file });
      assert.ok(fs.existsSync(file));
      assert.equal(saved.screen.saved_path, file);
      assert.match(saved.ocr_hint, /saved_path/);
      const same = await call("phone_observe", { mode: "auto", only_if_changed: true });
      assert.equal(same.screen.changed, false);
      assert.equal(same._mcpContent, undefined);
      assert.match(same.ocr_hint, /only_if_changed=false/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }));

test("TV | later observation supersedes earlier image guidance within a batch", () =>
  withMockTv(async (call) => {
    for (const tail of [{script: "observe auto; observe ui"}, {script: "observe auto", post_observe: "ui", post_wait_ms: 0}]) {
      const res = await call("phone_run", tail);
      assert.equal(res._mcpContent, undefined);
      assert.match(res.results[0].observe.ocr_hint, /omitted/i);
      assert.doesNotMatch(JSON.stringify(res), /attached image/);
    }
    const good = await call("phone_run", { script: "wait 1", post_observe: "auto", post_wait_ms: 0 });
    assert.equal(good._mcpContent[1].type, "image");
    assert.equal(good._data.verification_hint, undefined);
  }));

test("TV | structured steps explain action and command and never silently run malformed input", () =>
  withMockTv(async (call, state) => {
    const schema = phone.getToolsSchema().find(t => t.name === "phone_run").inputSchema.properties.steps;
    assert.equal(schema.items.properties.action.type, "string");
    assert.equal(schema.items.properties.command.type, "string");
    const wrong = await call("phone_run", { steps: [{ type: "shell", cmd: "date" }] });
    assert.equal(wrong.ok, false);
    assert.equal(wrong.results[0].error_code, "INVALID_ARGS");
    assert.match(wrong.results[0].error, /steps\[\]\.action/);
    assert.throws(() => phone.parsePhoneDsl("shell date; date"), /action and command/);
    assert.equal(state.shellCommands.length, 0);
    const good = await call("phone_run", { steps: [{ action: "shell", command: "date" }] });
    assert.equal(good.ok, true);
    assert.equal(good.verification_hint, undefined);
    assert.equal(state.shellCommands.length, 1);
  }));

test("TV | muting a session hint leaves Android enabled and respects read-only and real shutdown", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-tv-hint-"));
  const hook = path.resolve(__dirname, "..", "skills", "rudex", "scripts", "rudex-hook.js");
  let step = 0;
  function start(cfg) {
    fs.writeFileSync(path.join(dir, "rudex_phone_config.json"), JSON.stringify(cfg));
    const r = cp.spawnSync(process.execPath, [hook, "--event=SessionStart"], {
      env: { ...process.env, AGY_STUDIO_USER_DATA: dir, RUDEX_PLUGIN_DIR: dir, RUDEX_SKIP_AUTO_REPATCH: "1" },
      input: JSON.stringify({ hookEventName: "SessionStart", conversationId: "tv-test", initialNumSteps: ++step }),
      encoding: "utf8", windowsHide: true, timeout: 8000,
    });
    assert.equal(r.status, 0, r.stderr);
    return (JSON.parse(r.stdout).injectSteps || []).map(x => x.systemMessage?.systemMessage || "")
      .filter(x => x.startsWith("[Rudex Phone")).join(" ");
  }
  try {
    fs.writeFileSync(path.join(dir, "mcp_config.json"), JSON.stringify({ mcpServers: { phone: {} } }));
    const normal = { enabled: true, readOnly: false, autoInjectHint: true };
    const muted = { ...normal, autoInjectHint: false };
    const text = start(normal);
    assert.match(text, /rudex_phone/);
    assert.doesNotMatch(text, /ALWAYS|read-only/i);
    assert.equal(start(muted), "");
    assert.equal(start(muted), "");
    assert.equal(start(normal), text);
    assert.match(start({ ...normal, readOnly: true }), /read-only/i);
    assert.equal(start(muted), "");
    assert.match(start({ ...muted, enabled: false }), /Rudex Phone: OFF/);
    assert.equal(start({ ...muted, enabled: false }), "");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("TV | 6.4.9 captureScreen trims stderr prefix and falls back to /data/local/tmp file-pull when exec:screencap fails", async () => {
  const validPng = makeSyntheticPng(240, 136, 42);
  // 1) Stderr warning prefix before PNG header -> exec_trimmed
  await withMockTv(async (call, state) => {
    state.pngBuffer = Buffer.concat([Buffer.from("WARNING: linker: display warning\n"), validPng]);
    const obs = await call("phone_observe", { mode: "screen", inline: false });
    assert.equal(obs.screen.capture_method, "exec_trimmed");
    assert.deepEqual(obs.screen.physical_size, [240, 136]);
  });

  // 2) Truncated/corrupted exec:screencap -p (Android TV quirk) -> automatic file_pull + temp cleanup
  await withMockTv(async (call, state) => {
    state.pngBuffer = Buffer.from("corrupted-tv-exec-stream-23471-bytes");
    state.filePullPngBuffer = validPng;
    const obs = await call("phone_observe", { mode: "screen", inline: false });
    assert.equal(obs.screen.capture_method, "file_pull");
    assert.deepEqual(obs.screen.physical_size, [240, 136]);
    assert.ok(state.shellCommands.some((c) => c.includes("screencap -p /data/local/tmp/.rudex_cap_")));
    assert.ok(state.shellCommands.some((c) => c.includes("rm -f /data/local/tmp/.rudex_cap_")));
    // Verify temp file was cleaned up from mock device
    assert.equal(Array.from(state.files.keys()).some((k) => k.includes(".rudex_cap_")), false);
  });

  // 3) readOnly mode does NOT write temp files on device -> still returns SCREENCAP_INVALID
  const mock = createMockAdbServer({ pngBuffer: Buffer.from("corrupted-tv-stream") });
  mock.state.filePullPngBuffer = validPng;
  const port = await mock.start();
  const roEngine = phone.createPhoneEngine({ adbPort: port, autoStartDaemon: false, imageBackend: "none", config: { readOnly: true } });
  try {
    await assert.rejects(
      () => roEngine.executeTool("phone_observe", { mode: "screen", inline: false }),
      /No usable screenshot/
    );
    assert.equal(mock.state.shellCommands.some((c) => c.includes("screencap -p /data/local/tmp/.rudex_cap_")), false);
  } finally {
    await roEngine.destroy();
    await mock.stop();
  }
});

test("TV | 6.4.9 truncated body, false header and missing IEND cannot be shown as complete frames", () => {
  const img = makeSyntheticPng(240, 136, 0);
  for (const n of [24, 33, 61, img.length - 12, img.length - 1]) {
    assert.equal(phone.extractValidPngBuffer(img.subarray(0, n)), null);
  }
  const bad = Buffer.from(img);
  bad[5] = 0;
  assert.equal(phone.extractValidPngBuffer(bad), null);
  const missingData = Buffer.concat([img.subarray(0, 33), img.subarray(-12)]);
  assert.equal(phone.extractValidPngBuffer(missingData), null);
  const framed = Buffer.concat([Buffer.alloc(4095), img, Buffer.from("trailer")]);
  assert.deepEqual(phone.extractValidPngBuffer(framed), { buf: img, trimmedBytes: 4095 });
  assert.equal(phone.extractValidPngBuffer(Buffer.concat([Buffer.alloc(4096), img])), null);
});

test("TV | 6.4.9 a failed partial capture never returns an inline image", () =>
  withMockTv(async (call, state) => {
    state.pngBuffer = state.pngBuffer.subarray(0, 33);
    const res = await call("phone_run", { script: "wait 1", post_observe: "screen", post_wait_ms: 0 });
    assert.equal(res.ok, true);
    assert.equal(res.post_observe_ok, false);
    assert.equal(res.post_observe_error.error, "SCREENCAP_INVALID");
    assert.equal(res._mcpContent, undefined);
    assert.match(res.verification_hint, /before repeating/);
  }));

test("v6.7.0 engine audit: AGY_STUDIO_USER_DATA fallback, full MCP annotations, and phone-runner.sh cross-OS PATH/LF", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-phone-v670-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "rudex_phone_config.json"), JSON.stringify({ enabled: false }), "utf8");
  const eng = phone.createPhoneEngine({
    env: { AGY_STUDIO_USER_DATA: dir },
    autoStartDaemon: false,
    imageBackend: "none",
  });
  t.after(() => eng.destroy());
  await assert.rejects(() => eng.executeTool("phone_devices", { action: "list" }), { code: "PHONE_DISABLED" });

  const schema = phone.getToolsSchema();
  assert.equal(schema.length, 4);
  for (const tool of schema) {
    assert.ok(tool.annotations && typeof tool.annotations.title === "string" && tool.annotations.title.length > 0, `${tool.name} missing annotations.title`);
    assert.equal(typeof tool.annotations.readOnlyHint, "boolean", `${tool.name} missing readOnlyHint`);
    assert.equal(typeof tool.annotations.destructiveHint, "boolean", `${tool.name} missing destructiveHint`);
    assert.equal(typeof tool.annotations.idempotentHint, "boolean", `${tool.name} missing idempotentHint`);
    assert.equal(typeof tool.annotations.openWorldHint, "boolean", `${tool.name} missing openWorldHint`);
  }
  const obsTool = schema.find((x) => x.name === "phone_observe");
  assert.equal(obsTool.annotations.readOnlyHint, true);
  assert.equal(obsTool.annotations.destructiveHint, false);

  const runnerBytes = fs.readFileSync(path.resolve(__dirname, "..", "skills", "rudex", "phone-engine", "phone-runner.sh"));
  assert.equal(runnerBytes.includes(0x0d), false, "phone-runner.sh must be strict LF");
  assert.equal(runnerBytes[0] === 0xef && runnerBytes[1] === 0xbb && runnerBytes[2] === 0xbf, false, "phone-runner.sh must have no BOM");
  const runnerText = runnerBytes.toString("utf8");
  assert.ok(runnerText.includes("/opt/homebrew/bin") && runnerText.includes("/opt/local/bin") && runnerText.includes("/home/linuxbrew/.linuxbrew/bin") && runnerText.includes("ASDF_DATA_DIR"));
});
