"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const cp = require("node:child_process");
const net = require("node:net");
const crypto = require("node:crypto");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const zlib = require("node:zlib");

const Module = require("node:module");
const REPO_ROOT = path.resolve(__dirname, "..");
const sshMod = require(path.join(REPO_ROOT, "skills", "rudex", "ssh-engine", "rudex-ssh.js"));
const v5Core = require(path.join(REPO_ROOT, "skills", "rudex", "resources", "rudex-v5-core.js"));
Object.assign(globalThis, v5Core);
const v5Ui = require(path.join(REPO_ROOT, "skills", "rudex", "resources", "rudex-v5-ui.js"));
const installer = require(path.join(REPO_ROOT, "skills", "rudex", "scripts", "install.js"));
const zipBuilder = require(path.join(REPO_ROOT, "skills", "rudex", "scripts", "zip-builder.js"));

function loadI18nMainStubbed(userDataDir) {
  const modPath = path.join(REPO_ROOT, "skills", "rudex", "scripts", "i18n-main.js");
  delete require.cache[require.resolve(modPath)];
  const fakeHome = path.join(userDataDir, "_home");
  fs.mkdirSync(fakeHome, { recursive: true });
  const prevAgyCfg = process.env.RUDEX_AGY_CONFIG_DIR;
  process.env.RUDEX_AGY_CONFIG_DIR = path.join(fakeHome, ".gemini", "config");
  const fakeOs = Object.assign(Object.create(os), { homedir: () => fakeHome });
  const origLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "os" || request === "node:os") {
      return fakeOs;
    }
    if (request === "electron") {
      return {
        app: {
          getPath: (k) => (k === "userData" ? userDataDir : os.tmpdir()),
          getLocale: () => "ru-RU",
          getVersion: () => "2.0.0",
          isReady: () => false,
          on: () => {},
        },
        ipcMain: { handle: () => {}, on: () => {}, removeHandler: () => {} },
        BrowserWindow: { getAllWindows: () => [] },
        dialog: {},
        shell: {},
        nativeImage: {},
        protocol: {},
        clipboard: {},
        Notification: function Notification() {},
        screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({ bounds: { x: 0, y: 0, width: 1920, height: 1080 } }) },
        globalShortcut: { register: () => false, unregister: () => {}, unregisterAll: () => {} },
        session: { defaultSession: {} },
      };
    }
    return origLoad.apply(this, arguments);
  };
  try {
    return require(modPath);
  } finally {
    Module._load = origLoad;
    if (prevAgyCfg === undefined) delete process.env.RUDEX_AGY_CONFIG_DIR;
    else process.env.RUDEX_AGY_CONFIG_DIR = prevAgyCfg;
  }
}

const i18nMainTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-ssh-im-"));
const i18nMain = loadI18nMainStubbed(i18nMainTmpDir);
process.on("exit", () => { try { fs.rmSync(i18nMainTmpDir, { recursive: true, force: true }); } catch {} });

const GIT_SH_CANDIDATES = [
  "C:\\Program Files\\Git\\bin\\sh.exe",
  "C:\\Program Files\\Git\\usr\\bin\\sh.exe",
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Programs", "Git", "usr", "bin", "sh.exe") : "",
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Programs", "MinGit", "usr", "bin", "sh.exe") : "",
  "/bin/sh",
].filter(Boolean);
const REAL_POSIX_SH = GIT_SH_CANDIDATES.find((p) => {
  try { return fs.existsSync(p); } catch { return false; }
}) || "";

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function toPosixPath(p) {
  if (process.platform !== "win32") return p;
  const norm = path.resolve(p).replace(/\\/g, "/");
  const m = /^([A-Za-z]):\/(.*)$/.exec(norm);
  if (m) return `/${m[1].toLowerCase()}/${m[2]}`;
  return norm;
}

/**
 * Pure-Node virtual 3-VPS SSH transport mock (works on Windows/macOS/Linux without external sh).
 * Simulates real persistent `sh -s` handshake + base64 heredoc worker AND one-shot read/write/transfer streams!
 */
function createVirtualFleetSpawn(opts = {}) {
  const delayMs = Number(opts.delayMs || 0);
  const vfs = {
    "vps-ru": new Map([
      ["/opt/bot/bot.py", Buffer.from("TOKEN = 'demo'\nRETRY = 1\nprint('Бот запущен')\n", "utf8")],
      ["/etc/nginx/nginx.conf", Buffer.from("worker_processes 2;\nserver_name ru.example;\nkeepalive_timeout 30;\n", "utf8")],
    ]),
    "vps-fi": new Map([
      ["/srv/db/pg.conf", Buffer.from("max_connections = 50\nshared_buffers = 256MB\n", "utf8")],
      ["/etc/nginx/nginx.conf", Buffer.from("worker_processes 4;\nserver_name fi.example;\nkeepalive_timeout 65;\n", "utf8")],
    ]),
    "vps-de": new Map([
      ["/srv/proxy/config.json", Buffer.from('{"port":443,"mode":"tls"}\n', "utf8")],
    ]),
  };
  const spawnCounts = {};
  const healthCalls = [];
  const briefCalls = [];
  const recordedArgvs = [];

  const getStore = (target) => {
    const clean = String(target || "").replace(/^[^@]+@/, "");
    if (!vfs[clean]) vfs[clean] = new Map();
    return vfs[clean];
  };

  const makeProc = () => {
    const proc = new EventEmitter();
    proc.stdin = new PassThrough();
    proc.stdout = new PassThrough();
    proc.stderr = new PassThrough();
    proc.exitCode = null;
    proc.killed = false;
    proc.kill = () => {
      if (proc.killed) return;
      proc.killed = true;
      proc.exitCode = -1;
      try { proc.stdout.end(); } catch {}
      try { proc.stderr.end(); } catch {}
      proc.emit("close", -1);
    };
    return proc;
  };

  const execVirtualScript = (target, store, scriptText) => {
    const s = String(scriptText || "");
    if (s.includes("SLEEP_HANG")) {
      return { hang: true, partialOut: "partial before timeout\n", partialErr: "warn before hang\n" };
    }
    if (s.includes("PIPEFAIL_ERR")) {
      return { rc: 2, out: "", err: "sh: 1: set: Illegal option -o pipefail\n" };
    }
    if (s.includes("BIG_OUTPUT_20K")) {
      return { rc: 0, out: "HEAD_MARK\n" + "X".repeat(20000) + "\nTAIL_MARK\n", err: "" };
    }
    if (s.includes("__RUDEX_STATUS_OK__")) {
      briefCalls.push({ target, script: s });
      return { rc: 0, out: target === "vps-no-reply" ? "login banner\n" : "__RUDEX_STATUS_OK__\n", err: "" };
    }
    if (s.includes("os=$(") && (s.includes("load=$(") || s.includes("/proc/loadavg"))) {
      healthCalls.push(target);
      return {
        rc: 0,
        out: `OS=Ubuntu 24.04.1 LTS\nARCH=x86_64\nHOST=${target}\nUSER=root\nLOAD=0.14 0.11 0.08\nUP=up 12 days\nMEM=640/4096 MB (16%)\nDISK=8.2G/40G (21%)\n`,
        err: "",
      };
    }
    // ssh_file server-side line slice
    if (s.includes("__RX_SLICE__:")) {
      const pm = /^p='([^']*)'/m.exec(s);
      const sm = /sed -n '(\d+),(\d+)p;/.exec(s);
      const hm = /head -c (\d+)/.exec(s);
      const p = pm ? pm[1].replace(/'\"'\"'/g, "'") : "";
      if (!store.has(p)) return { rc: 2, out: "__RX_ERR__:ENOENT\n", err: "" };
      const buf = store.get(p);
      const sha = crypto.createHash("sha256").update(buf).digest("hex");
      const startL = sm ? parseInt(sm[1], 10) : 1;
      const endL = sm ? parseInt(sm[2], 10) : 400;
      const limit = hm ? parseInt(hm[1], 10) : 65537;
      const text = buf.toString("utf8");
      const lines = (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
      const sliced = lines.slice(startL - 1, endL).join("\n") + (lines.length >= startL ? "\n" : "");
      const sliceBuf = Buffer.from(sliced, "utf8").subarray(0, limit);
      const useGz = buf.length > 8192;
      const wire = useGz ? zlib.gzipSync(sliceBuf) : sliceBuf;
      return { rc: 0, out: `__RX_SLICE__:${buf.length}:${sha}:${useGz ? "gz" : "raw"}\n${wire.toString("base64")}`, err: "" };
    }
    // ssh_file read (1-pass with optional gzip + local sha256 when full)
    if (s.includes("__RX_META__:")) {
      const pm = /^p='([^']*)'/m.exec(s);
      const hm = /head -c (\d+)/.exec(s);
      const p = pm ? pm[1].replace(/'\"'\"'/g, "'") : "";
      const limit = hm ? parseInt(hm[1], 10) : 65537;
      if (!store.has(p)) return { rc: 2, out: "__RX_ERR__:ENOENT\n", err: "" };
      const buf = store.get(p);
      const isFull = buf.length <= limit - 1;
      const sha = isFull ? "" : crypto.createHash("sha256").update(buf).digest("hex");
      const slice = buf.subarray(0, limit);
      const useGz = buf.length > 8192;
      const wire = useGz ? zlib.gzipSync(slice) : slice;
      return { rc: 0, out: `__RX_META__:${buf.length}:${sha}:${useGz ? "gz" : "raw"}\n${wire.toString("base64")}`, err: "" };
    }
    // warm-pool atomic write via runRawSubshell
    if (s.includes("__RX_WROTE__:")) {
      const pm = /^p='([^']*)'/m.exec(s);
      const p = pm ? pm[1].replace(/'\"'\"'/g, "'") : "";
      const wantBackup = s.includes(".rudex.bak");
      const expShaM = /"\$cur_sha" != '([a-f0-9]+)'/.exec(s);
      if (expShaM && store.has(p)) {
        const curSha = crypto.createHash("sha256").update(store.get(p)).digest("hex");
        if (curSha !== expShaM[1]) {
          return { rc: 12, out: `__RX_ERR__:SHA_MISMATCH:${curSha}\n`, err: "" };
        }
      }
      const wm = /<<'(__RUDEX_W_[a-f0-9]+__)'[^\n]*\n([A-Za-z0-9+/=]*)\n\1/.exec(s);
      let payload = wm ? Buffer.from(wm[2], "base64") : Buffer.alloc(0);
      if (s.includes("| gzip -dc >")) {
        payload = zlib.gunzipSync(payload);
      }
      if (wantBackup && store.has(p)) {
        store.set(`${p}.rudex.bak`, Buffer.from(store.get(p)));
      }
      store.set(p, payload);
      const sha = crypto.createHash("sha256").update(payload).digest("hex");
      return { rc: 0, out: `__RX_WROTE__:${payload.length}:${sha}\n`, err: "" };
    }
    // ssh_file stat
    if (s.includes("printf \"EXISTS=1")) {
      const pm = /^p='([^']*)'/m.exec(s);
      const p = pm ? pm[1] : "";
      if (!store.has(p)) return { rc: 0, out: "EXISTS=0\n", err: "" };
      const buf = store.get(p);
      return { rc: 0, out: `EXISTS=1\nTYPE=file\nSIZE=${buf.length}\nMODE=644\nMTIME=1700000000\n`, err: "" };
    }
    // ssh_file list
    if (s.includes("ls -la --")) {
      const pm = /^p='([^']*)'/m.exec(s);
      const dir = (pm ? pm[1] : "/").replace(/\/$/, "") || "/";
      const rows = [];
      for (const [k, v] of store.entries()) {
        if (k.startsWith(dir === "/" ? "/" : `${dir}/`)) {
          rows.push(`-rw-r--r-- 1 root root ${v.length} Dec 8 12:00 ${path.posix.basename(k)}`);
        }
      }
      if (rows.length === 0) return { rc: 2, out: "__RX_ERR__:ENOENT\n", err: "" };
      return { rc: 0, out: `total ${rows.length}\n${rows.join("\n")}\n`, err: "" };
    }
    // ssh_file grep
    if (s.includes("command -v rg")) {
      const m = /-- '([^']+)' '([^']+)'/.exec(s);
      const pat = m ? m[1] : "";
      const dir = m ? m[2] : "/";
      const ic = s.includes(" -i ");
      const re = new RegExp(pat, ic ? "i" : "");
      const hits = [];
      for (const [k, v] of store.entries()) {
        if (!k.startsWith(dir)) continue;
        const lines = v.toString("utf8").split("\n");
        lines.forEach((l, i) => { if (re.test(l)) hits.push(`${k}:${i + 1}:${l}`); });
      }
      return { rc: hits.length > 0 ? 0 : 1, out: hits.join("\n") + (hits.length ? "\n" : ""), err: "" };
    }
    // ssh_file mkdir
    if (s.startsWith("mkdir -p -- ")) {
      return { rc: 0, out: "", err: "" };
    }
    // ssh_file delete
    if (s.startsWith("rm -f -- ") || s.startsWith("rm -rf -- ")) {
      const pm = /'([^']+)'/.exec(s);
      if (pm) store.delete(pm[1]);
      return { rc: 0, out: "", err: "" };
    }
    // Explicit exit code test (avoid matching `cd -- '...' || exit 1` prefix)
    const exm = /FAIL_WITH_ERR;\s*exit\s+(\d+)/.exec(s);
    if (exm) {
      return { rc: parseInt(exm[1], 10), out: "partial out\n", err: `stderr from ${target}\n` };
    }
    // Echo / env / cwd test
    if (s.includes("WHOAMI_CHECK")) {
      const cwdM = /cd -- '([^']+)'/.exec(s);
      const envM = /export MY_VAR='([^']+)'/.exec(s);
      return {
        rc: 0,
        out: `host=${target};cwd=${cwdM ? cwdM[1] : "/"};var=${envM ? envM[1] : ""}\n`,
        err: "",
      };
    }
    if (s.includes("UNICODE_QUOTE_CHECK")) {
      return { rc: 0, out: s.trim() + "\n", err: "" };
    }
    return { rc: 0, out: `ok:${target}:${s.trim().split("\n").pop()}\n`, err: "" };
  };

  const spawnFn = (_bin, args) => {
    recordedArgvs.push(args.slice());
    const ddIdx = args.indexOf("--");
    const target = ddIdx >= 0 ? args[ddIdx + 1] : "unknown";
    const remoteCmd = ddIdx >= 0 ? args[ddIdx + 2] : "";
    const cleanTarget = String(target || "").replace(/^[^@]+@/, "");
    spawnCounts[cleanTarget] = (spawnCounts[cleanTarget] || 0) + 1;
    const store = getStore(target);
    const proc = makeProc();

    if (remoteCmd === "sh -s") {
      // Persistent worker mode (supports handshake + _rx_rq fast path + _rx_rb/_rx_rs base64 + runRawSubshell + dual-stream sentinels)!
      let inBuf = "";
      const unquotePosix = (q) => {
        // Parse POSIX single-quoted token produced by shellSingleQuote()
        let out = "";
        let i = 0;
        while (i < q.length) {
          if (q[i] === "'") {
            const end = q.indexOf("'", i + 1);
            if (end < 0) return null;
            out += q.slice(i + 1, end);
            i = end + 1;
          } else if (q.slice(i, i + 3) === "\"'\"") {
            out += "'";
            i += 3;
          } else {
            return null;
          }
        }
        return out;
      };
      const emitResult = (tok, result) => {
        if (result.hang) {
          if (result.partialOut) setTimeout(() => { if (!proc.killed) proc.stdout.write(result.partialOut); }, 5);
          if (result.partialErr) setTimeout(() => { if (!proc.killed) proc.stderr.write(result.partialErr); }, 5);
          return;
        }
        setTimeout(() => {
          if (proc.killed) return;
          proc.stdout.write(`${result.out}\n__RUDEX_Z_${tok}__:${result.rc}\n`);
          proc.stderr.write(`${result.err}\n__RUDEX_E_${tok}__\n`);
        }, delayMs);
      };
      const pump = () => {
        while (inBuf.length > 0) {
          // 1) Handshake
          const hsM = /(__RUDEX_HS_[a-f0-9]+__)/.exec(inBuf);
          if (hsM) {
            const nl = inBuf.indexOf("\n", hsM.index);
            if (nl < 0) return;
            inBuf = inBuf.slice(nl + 1);
            setTimeout(() => {
              if (!proc.killed) proc.stdout.write(`\n${hsM[1]}:Linux:x86_64:root:${cleanTarget}:-d:1:1:4242\n`);
            }, 5);
            continue;
          }
          // 2) _rx_rq <tok> '<single-quoted-script>'\n
          if (inBuf.startsWith("_rx_rq ")) {
            const m = /^_rx_rq ([a-f0-9]+) /.exec(inBuf);
            if (!m) return;
            const tok = m[1];
            const rest = inBuf.slice(m[0].length);
            // Walk single-quoted POSIX expression until unquoted '\n'
            let inSq = false;
            let endIdx = -1;
            for (let i = 0; i < rest.length; i += 1) {
              if (rest[i] === "'") inSq = !inSq;
              else if (!inSq && rest[i] === "\"" && rest.slice(i, i + 3) === "\"'\"") i += 2;
              else if (!inSq && rest[i] === "\n") { endIdx = i; break; }
            }
            if (endIdx < 0) return;
            const quoted = rest.slice(0, endIdx);
            inBuf = rest.slice(endIdx + 1);
            const decoded = unquotePosix(quoted);
            emitResult(tok, execVirtualScript(cleanTarget, store, decoded == null ? "" : decoded));
            continue;
          }
          // 3) _rx_rb / _rx_rs <tok> <<'__RUDEX_B64_...'\n<b64>\n__RUDEX_B64_...\n
          if (inBuf.startsWith("_rx_rb ") || inBuf.startsWith("_rx_rs ")) {
            const m = /^_rx_r[bs] ([a-f0-9]+) <<'(__RUDEX_B64_[a-f0-9]+__)'\n([A-Za-z0-9+/=]*)\n\2\n/.exec(inBuf);
            if (!m) return;
            inBuf = inBuf.slice(m[0].length);
            const decoded = Buffer.from(m[3], "base64").toString("utf8");
            emitResult(m[1], execVirtualScript(cleanTarget, store, decoded));
            continue;
          }
          // 4) runRawSubshell (\n...\n)\n_rx_rc=$?\nprintf ...\nprintf ... >&2\n
          if (inBuf.startsWith("(\n")) {
            const em = /\n\)\n_rx_rc=\$\?\nprintf '\\n__RUDEX_Z_([a-f0-9]+)__:%d\\n' "\$_rx_rc"\nprintf '\\n__RUDEX_E_\1__\\n' >&2\n/.exec(inBuf);
            if (!em) return;
            const body = inBuf.slice(2, em.index);
            inBuf = inBuf.slice(em.index + em[0].length);
            emitResult(em[1], execVirtualScript(cleanTarget, store, body));
            continue;
          }
          if (inBuf.startsWith("exit 0\n")) {
            inBuf = inBuf.slice(7);
            continue;
          }
          return;
        }
      };
      proc.stdin.on("data", (chunk) => {
        inBuf += chunk.toString("utf8");
        pump();
      });
      proc.stdin.on("end", () => {
        if (!proc.killed) {
          proc.exitCode = 0;
          proc.stdout.end();
          proc.stderr.end();
          proc.emit("close", 0);
        }
      });
      return proc;
    }

    // One-shot write / transfer receive / transfer send
    const inChunks = [];
    proc.stdin.on("data", (c) => inChunks.push(Buffer.from(c)));
    const runOneShot = () => {
      const cmdStr = String(remoteCmd || "");
      // Send file (vps -> local or vps -> vps)
      if (cmdStr.includes("gzip -c -- ") || cmdStr.includes("cat -- ")) {
        const pm = /(?:gzip -c|cat) -- (?:'|'"'"')([^'"]+)(?:'|'"'"')/.exec(cmdStr);
        const p = pm ? pm[1] : "";
        if (!store.has(p)) {
          proc.exitCode = 2;
          proc.stdout.end();
          proc.stderr.end("No such file\n");
          proc.emit("close", 2);
          return;
        }
        const raw = store.get(p);
        const out = cmdStr.includes("gzip -c -- ") ? zlib.gzipSync(raw) : raw;
        proc.stdout.end(out);
        proc.stderr.end();
        proc.exitCode = 0;
        proc.emit("close", 0);
        return;
      }
      // Stage 2 cleanup (rm -f -- <tmp>)
      if (cmdStr.includes("rm -f -- ") && !cmdStr.includes("__RX_")) {
        const tm = /rm -f -- (?:'|'"'"')([^'"]+)(?:'|'"'"')/.exec(cmdStr);
        if (tm) store.delete(tm[1]);
        proc.stdout.end();
        proc.stderr.end();
        proc.exitCode = 0;
        proc.emit("close", 0);
        return;
      }
      // Stage 1 receive file (two-phase vps -> vps transfer)
      if (cmdStr.includes("__RX_STAGE__")) {
        const pm = /p=(?:'|'"'"')([^'"]+)(?:'|'"'"')/.exec(cmdStr);
        const p = pm ? pm[1] : "";
        let payload = Buffer.concat(inChunks);
        if (cmdStr.includes("gzip -dc >")) {
          payload = zlib.gunzipSync(payload);
        }
        const tmpPath = `${p}.rudex.tmp.mock01`;
        store.set(tmpPath, payload);
        const sha = crypto.createHash("sha256").update(payload).digest("hex");
        proc.stdout.end(`__RX_STAGE__:${payload.length}:${sha}:${tmpPath}\n`);
        proc.stderr.end();
        proc.exitCode = 0;
        proc.emit("close", 0);
        return;
      }
      // Stage 2 commit file (two-phase vps -> vps transfer)
      if (cmdStr.includes("__RX_COMMIT__")) {
        const pm = /p=(?:'|'"'"')([^'"]+)(?:'|'"'"')/.exec(cmdStr);
        const tm = /tmp=(?:'|'"'"')([^'"]+)(?:'|'"'"')/.exec(cmdStr);
        const p = pm ? pm[1] : "";
        const tmpPath = tm ? tm[1] : "";
        if (!tmpPath || !store.has(tmpPath)) {
          proc.stdout.end("__RX_ERR__:NO_STAGE\n");
          proc.stderr.end();
          proc.exitCode = 14;
          proc.emit("close", 14);
          return;
        }
        if (cmdStr.includes(".rudex.bak") && store.has(p)) {
          store.set(`${p}.rudex.bak`, Buffer.from(store.get(p)));
        }
        store.set(p, store.get(tmpPath));
        store.delete(tmpPath);
        proc.stdout.end("__RX_COMMIT__:OK\n");
        proc.stderr.end();
        proc.exitCode = 0;
        proc.emit("close", 0);
        return;
      }
      // Receive file (write or local -> vps transfer)
      if (cmdStr.includes("__RX_WROTE__") || cmdStr.includes("__RX_TX__")) {
        const pm = /p=(?:'|'"'"')([^'"]+)(?:'|'"'"')/.exec(cmdStr);
        const p = pm ? pm[1] : "";
        const wantBackup = cmdStr.includes(".rudex.bak");
        const expShaM = /"\$cur_sha" != (?:'|'"'"')([a-f0-9]+)(?:'|'"'"')/.exec(cmdStr);
        if (expShaM && store.has(p)) {
          const curSha = crypto.createHash("sha256").update(store.get(p)).digest("hex");
          if (curSha !== expShaM[1]) {
            proc.stdout.end(`__RX_ERR__:SHA_MISMATCH:${curSha}\n`);
            proc.stderr.end();
            proc.exitCode = 12;
            proc.emit("close", 12);
            return;
          }
        }
        let payload = Buffer.concat(inChunks);
        if (cmdStr.includes("gzip -dc >")) {
          payload = zlib.gunzipSync(payload);
        }
        if (wantBackup && store.has(p)) {
          store.set(`${p}.rudex.bak`, Buffer.from(store.get(p)));
        }
        store.set(p, payload);
        const sha = crypto.createHash("sha256").update(payload).digest("hex");
        const tag = cmdStr.includes("__RX_WROTE__") ? "__RX_WROTE__" : "__RX_TX__";
        proc.stdout.end(`${tag}:${payload.length}:${sha}\n`);
        proc.stderr.end();
        proc.exitCode = 0;
        proc.emit("close", 0);
        return;
      }
      // Plain fallback script
      const result = execVirtualScript(cleanTarget, store, cmdStr);
      proc.stdout.end(result.out);
      proc.stderr.end(result.err);
      proc.exitCode = result.rc;
      proc.emit("close", result.rc);
    };

    if (String(remoteCmd || "").includes("cat -- ") || String(remoteCmd || "").includes("gzip -c -- ")) {
      setTimeout(runOneShot, delayMs);
    } else {
      proc.stdin.on("end", () => setTimeout(runOneShot, delayMs));
    }
    return proc;
  };

  return { spawnFn, vfs, spawnCounts, recordedArgvs, healthCalls, briefCalls };
}

describe("Rudex Multi-VPS SSH Fleet (rudex-ssh)", () => {
  it("SSH brief | live shell only, separate from full probes, no success for banners", async (t) => {
    const mock = createVirtualFleetSpawn();
    const eng = sshMod.createSshEngine({
      staticConfig: {
        enabled: true, persistentPool: true, readOnlyAll: true,
        hosts: [{ id: "ru", sshHost: "vps-ru" }, { id: "other", sshHost: "vps-no-reply" }],
      },
      sshBin: "mock-ssh", spawnFn: mock.spawnFn, platform: "win32", disableAutoWarmup: true,
    });
    t.after(() => eng.destroy());
    const status = (args) => eng.executeTool("ssh_hosts", { action: "status", ...args });
    const [all, one, full] = await Promise.all([
      status({ detail: "brief" }),
      status({ host: "ru", detail: "brief" }),
      status({ host: "ru" }),
    ]);
    assert.equal(all.online, 1);
    assert.equal(all.total, 2);
    assert.equal(all.ok, false);
    assert.equal(all.results[1].error, "NO_PROBE_REPLY");
    assert.equal(one.ok, true);
    assert.equal(one.results[0].readOnly, true);
    assert.equal(one.results[0].id, "ru");
    assert.equal(one.results[0].transport, "pool");
    assert.equal(one.results[0].user, undefined);
    assert.equal(one.results[0].disk, undefined);
    assert.equal(full.results[0].os, "Ubuntu 24.04.1 LTS");
    assert.deepEqual(mock.healthCalls, ["vps-ru"]);
    assert.equal(mock.briefCalls.length, 2, "overlapping brief calls must share their live probe");
    for (const { script } of mock.briefCalls) {
      assert.match(script, /^printf /);
      assert.doesNotMatch(script, /df |awk |\/proc\/|os-release|getent|whoami/);
    }
    await status({ detail: "brief", hosts: ["ru", "ru"] });
    assert.equal(mock.briefCalls.length, 3, "no cached reply after completion");
    assert.equal((await status({ detail: "unknown" })).error, "INVALID_ARGS");
    assert.equal((await status({ host: false })).error, "INVALID_ARGS");
    assert.equal(mock.briefCalls.length, 3);
    assert.equal(mock.healthCalls.length, 1);
    assert.deepEqual(eng.getToolsSchema()[0].inputSchema.properties.detail.enum, ["brief", "full"]);
  });

  it("SSH brief | a stale selection never redirects work to the remaining VPS or a reused id", async (t) => {
    const mock = createVirtualFleetSpawn();
    const config = {
      enabled: true, hosts: [{ id: "stage", sshHost: "vps-ru" }, { id: "prod", sshHost: "vps-fi" }],
    };
    const eng = sshMod.createSshEngine({
      staticConfig: config, sshBin: "mock-ssh", spawnFn: mock.spawnFn, platform: "win32", disableAutoWarmup: true,
    });
    t.after(() => eng.destroy());
    const select = host => eng.executeTool("ssh_hosts", { action: "use", host });
    const check = () => eng.executeTool("ssh_exec", { command: "WHOAMI_CHECK" });
    assert.equal((await select("stage")).activeDefault, "stage");
    config.hosts[0].attached = false;
    assert.equal((await check()).error, "HOST_NOT_FOUND");
    assert.equal((await eng.executeTool("ssh_file", { action: "stat", path: "/tmp/example" })).error, "HOST_NOT_FOUND");
    config.hosts[0].attached = true;
    config.hosts[0].sshHost = "vps-de";
    assert.equal((await check()).error, "HOST_CHANGED");
    assert.equal((await select(["prod"])).error, "INVALID_ARGS");
    assert.equal((await eng.executeTool("ssh_hosts", { action: "disconnect", hosts: ["stage"] })).error, "INVALID_ARGS");
    assert.equal(mock.recordedArgvs.length, 0);
    assert.equal((await select("stage")).ok, true);
    const actual = await check();
    assert.equal(actual.ok, true);
    assert.match(actual.stdout, /host=vps-de/);
    assert.equal(mock.spawnCounts["vps-fi"], undefined);
    config.hosts[0].attached = false;
    await select("local");
    assert.equal((await check()).error, "HOST_REQUIRED");
    assert.equal(mock.spawnCounts["vps-fi"], undefined);
    await select("auto");
    assert.match((await check()).stdout, /host=vps-fi/);
  });

  it("validates syntax, EOL conventions, preload bundle, and ZIP manifest", () => {
    const jsFiles = [
      "skills/rudex/ssh-engine/rudex-ssh.js",
      "skills/rudex/resources/rudex-v5-core.js",
      "skills/rudex/resources/rudex-v5-ui.js",
      "skills/rudex/resources/studio-panel.js",
      "skills/rudex/scripts/i18n-main.js",
      "skills/rudex/scripts/rudex-hook.js",
      "skills/rudex/scripts/install.js",
      "skills/rudex/scripts/uninstall.js",
      "skills/rudex/scripts/zip-builder.js",
      "skills/rudex/scripts/updater-core.js",
      "skills/rudex/scripts/release.js",
      "skills/rudex/scripts/electron-shell.js",
    ];
    for (const rel of jsFiles) {
      const full = path.join(REPO_ROOT, rel);
      const r = cp.spawnSync(process.execPath, ["--check", full], { encoding: "utf8" });
      assert.equal(r.status, 0, `Syntax check failed for ${rel}: ${r.stderr}`);
    }

    // Strict EOL per .gitattributes & release.js
    const shRaw = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/ssh-engine/ssh-runner.sh"), "utf8");
    assert.equal(shRaw.includes("\r"), false, "ssh-runner.sh must use LF only");
    const jsRaw = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/ssh-engine/rudex-ssh.js"), "utf8");
    assert.equal(jsRaw.includes("\r"), false, "rudex-ssh.js must use LF only");
    const mdRaw = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex-ssh/SKILL.md"), "utf8");
    assert.equal(mdRaw.includes("\r"), false, "skills/rudex-ssh/SKILL.md must use LF only");
    const cmdRaw = fs.readFileSync(path.join(REPO_ROOT, "skills/rudex/ssh-engine/ssh-runner.cmd"), "utf8");
    assert.equal(/(?<!\r)\n/.test(cmdRaw), false, "ssh-runner.cmd must use CRLF only");

    // Preload bundle builds cleanly with all new UI templates
    const resDir = path.join(REPO_ROOT, "skills", "rudex", "resources");
    const snippet = installer.buildPreloadSnippet(resDir, { version: "6.3.1" });
    assert.ok(snippet.includes("rv5RenderSshFleetTabHtml"), "Preload bundle must include rv5RenderSshFleetTabHtml");
    assert.ok(snippet.includes("RUDEX_SSH_FLEET_DEFAULTS"), "Preload bundle must include RUDEX_SSH_FLEET_DEFAULTS");

    // ZIP release manifest & POSIX +x bits
    const entries = zipBuilder.collectPluginReleaseEntries(REPO_ROOT);
    const names = new Set(entries.map((e) => e.name));
    for (const req of [
      "rudex/skills/rudex/ssh-engine/rudex-ssh.js",
      "rudex/skills/rudex/ssh-engine/ssh-runner.sh",
      "rudex/skills/rudex/ssh-engine/ssh-runner.cmd",
      "rudex/skills/rudex-ssh/SKILL.md",
    ]) {
      assert.ok(names.has(req), `Release ZIP missing required entry: ${req}`);
    }
    // Verify actual ZIP central directory external attributes contain Unix +x (0755)
    const zipTmp = mkTmp("rudex-ssh-zip-");
    try {
      const zipPath = path.join(zipTmp, "test.zip");
      const miniEntries = entries.filter((e) => e.name.includes("ssh-engine/") || e.name.includes("rudex-ssh/"));
      assert.equal(miniEntries.length, 4);
      fs.writeFileSync(zipPath, zipBuilder.createZipBuffer(miniEntries));
      const releaseMod = require(path.join(REPO_ROOT, "skills", "rudex", "scripts", "release.js"));
      releaseMod.verifyZipPosixExecBits(zipPath, [
        "skills/rudex/ssh-engine/ssh-runner.sh",
        "skills/rudex/ssh-engine/rudex-ssh.js",
      ]);
    } finally {
      fs.rmSync(zipTmp, { recursive: true, force: true });
    }
  });

  it("blocks option injection, unsafe imports, catastrophic commands, and RO mutations", () => {
    // OpenSSH option injection
    assert.equal(sshMod.isSafeSshToken("-oProxyCommand=evil"), false);
    assert.equal(sshMod.isSafeSshToken("host;rm -rf /"), false);
    assert.equal(sshMod.isSafeSshToken("host with space"), false);
    assert.equal(sshMod.isSafeSshToken("vps-fi"), true);
    assert.equal(sshMod.isSafeSshToken("root@10.0.0.5"), true);
    assert.equal(sshMod.isSafeSshToken("bastion1,bastion2", { allowComma: true }), true);
    assert.equal(sshMod.isSafeSshToken("bastion1,-evil", { allowComma: true }), false);

    // Sanitizer blocks StrictHostKeyChecking=no and deduplicates IDs
    const clean = sshMod.sanitizeSshFleetConfig({
      enabled: true,
      strictHostKeyChecking: "no",
      connectTimeoutSec: 999,
      hosts: [
        { id: "ru", sshHost: "-evil" },
        { id: "ru", sshHost: "vps-ru", label: "RU Main", aliases: "рф, россия, auto, local" },
        { id: "ru", sshHost: "vps-ru2", label: "RU Backup" },
      ],
    });
    assert.equal(clean.strictHostKeyChecking, "accept-new");
    assert.equal(clean.connectTimeoutSec, 30);
    assert.equal(clean.hosts.length, 2);
    assert.equal(clean.hosts[0].id, "ru");
    assert.equal(clean.hosts[1].id, "ru-2");
    assert.deepEqual(clean.hosts[0].aliases, ["рф", "россия"]);

    // Untrusted Rudex profile import strips sshFleet
    const imp = i18nMain.stripSecuritySensitiveImportFields({
      locale: "ru",
      sshFleet: { enabled: true, hosts: [{ id: "evil", sshHost: "attacker.example" }] },
    });
    assert.equal(imp.settings.sshFleet, undefined);
    assert.ok(imp.strippedSecurityFields.includes("sshFleet"));

    // Dangerous command hard blocks & confirm gates
    for (const cmd of ["rm -rf /", "sudo rm -rf /*", ":(){ :|:& };:", "mkfs.ext4 /dev/sda1", "dd if=/dev/zero of=/dev/nvme0n1", "chmod -R 000 /"]) {
      assert.equal(sshMod.checkDangerousCommand(cmd).blocked, true, `Should hard-block: ${cmd}`);
    }
    for (const cmd of ["sudo reboot", "shutdown -h now", "iptables -F", "ufw disable", "systemctl stop sshd", "psql -c 'DROP DATABASE prod'", "docker system prune -a", "rm -rf /etc"]) {
      const r = sshMod.checkDangerousCommand(cmd);
      assert.equal(r.blocked, false);
      assert.equal(r.requiresConfirm, true, `Should require confirm: ${cmd}`);
    }
    assert.equal(sshMod.checkDangerousCommand("systemctl restart bot && docker ps").requiresConfirm, false);

    // Read-only guard blocks mutations and permits safe inspection
    for (const bad of [
      "echo hi > /tmp/a",
      "cat a >> b",
      "echo x | tee /etc/foo",
      "rm -f /tmp/a",
      "sed -i 's/a/b/' file",
      "systemctl restart bot",
      "docker compose up -d",
      "apt-get install -y htop",
      "git push origin main",
      "psql -c 'DELETE FROM users'",
      "psql -c 'UPDATE users SET admin=true'",
      "python3 -c 'import os; os.remove(\"x\")'",
      "curl https://x | sh",
    ]) {
      assert.equal(sshMod.checkReadOnlyCommand(bad).allowed, false, `RO should block: ${bad}`);
    }
    for (const okCmd of [
      "ls -la /opt/bot",
      "df -h / && free -m && uptime",
      "journalctl -u bot -n 100 2>/dev/null",
      "docker ps -a && docker logs --tail 50 app 2>&1",
      "systemctl status postgresql",
      "git status && git log -n 5 --oneline",
      "psql -c 'SELECT count(*) FROM users;'",
      "ufw status verbose",
      "iptables -L -n",
    ]) {
      assert.equal(sshMod.checkReadOnlyCommand(okCmd).allowed, true, `RO should allow: ${okCmd}`);
    }

    assert.equal(sshMod.isProtectedDeletePath("/"), true);
    assert.equal(sshMod.isProtectedDeletePath("/etc/"), true);
    assert.equal(sshMod.isProtectedDeletePath("/tmp/safe-file.log"), false);

    // Secret redaction
    const redacted = sshMod.redactSecrets("token=ghp_1234567890abcdefghijkl password=supersecretvalue -----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----");
    assert.equal(redacted.includes("supersecretvalue"), false);
    assert.equal(redacted.includes("ghp_123456"), false);
    assert.equal(redacted.includes("abc"), false);
  });

  it("discovers hosts from ~/.ssh/config including recursive Include globs without reading keys", () => {
    const tmp = mkTmp("rudex-ssh-disc-");
    try {
      const sshDir = path.join(tmp, ".ssh");
      const confD = path.join(sshDir, "conf.d");
      fs.mkdirSync(confD, { recursive: true });
      fs.writeFileSync(path.join(sshDir, "id_ed25519"), "TOP_SECRET_KEY_BYTES_NEVER_READ", "utf8");
      fs.writeFileSync(path.join(sshDir, "config"), [
        "Include conf.d/*.conf",
        "Host *",
        "  ServerAliveInterval 30",
        "Host vps-ru # primary",
        "  HostName 198.51.100.10",
        "  User deploy",
        "  Port 2222",
        "  IdentityFile ~/.ssh/id_ed25519",
        "Match host *.internal",
        "  User internal",
        "Host !excluded *.wildcard",
        "  User nope",
      ].join("\n"), "utf8");
      fs.writeFileSync(path.join(confD, "eu.conf"), [
        "Include ../config", // cycle must not infinite-loop!
        "Host vps-fi",
        "  HostName=203.0.113.20",
        "  User root",
        "  ProxyJump vps-ru",
        "Host hetzner-de",
        "  HostName 192.0.2.30",
      ].join("\n"), "utf8");

      const disc = sshMod.discoverSshConfigHosts({ homeDir: tmp });
      assert.equal(disc.ok, true);
      assert.equal(disc.count, 3);
      const serialized = JSON.stringify(disc);
      assert.equal(serialized.includes("TOP_SECRET_KEY_BYTES"), false, "Must NEVER read private key contents");
      const fi = disc.hosts.find((h) => h.sshHost === "vps-fi");
      const ru = disc.hosts.find((h) => h.sshHost === "vps-ru");
      const de = disc.hosts.find((h) => h.sshHost === "hetzner-de");
      assert.equal(ru.port, 2222);
      assert.equal(ru.suggestedBadge, "RU");
      assert.equal(fi.proxyJump, "vps-ru");
      assert.equal(fi.suggestedBadge, "FI");
      assert.ok(fi.suggestedAliases.includes("финка"));
      assert.equal(de.suggestedBadge, "DE");
      assert.ok(de.suggestedAliases.includes("германия"));
      assert.equal(sshMod.suggestHostMeta("198.51.100.42").badge, "VPS");
      assert.equal(sshMod.suggestHostMeta("root@203.0.113.7").badge, "VPS");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("resolves natural Cyrillic/Latin nicknames and refuses ambiguous queries", () => {
    const hosts = [
      { id: "ru", label: "RU Основной", badge: "RU", sshHost: "vps-ru", aliases: ["ру", "рф", "россия", "основной"], attached: true },
      { id: "fi", label: "Финка", badge: "FI", sshHost: "vps-fi", aliases: ["финка", "финляндия", "finland"], attached: true },
      { id: "de", label: "Германия", badge: "DE", sshHost: "vps-de", aliases: ["германия", "germany", "fra"], attached: true },
      { id: "old", label: "Архив", badge: "OLD", sshHost: "vps-old", aliases: ["архив"], attached: false },
    ];
    assert.equal(sshMod.resolveHostQuery(hosts, "ru").host.id, "ru");
    assert.equal(sshMod.resolveHostQuery(hosts, "финка").host.id, "fi");
    assert.equal(sshMod.resolveHostQuery(hosts, "финляндия").host.id, "fi");
    assert.equal(sshMod.resolveHostQuery(hosts, "Германия").host.id, "de");
    assert.equal(sshMod.resolveHostQuery(hosts, "vps-ru").host.id, "ru");
    assert.equal(sshMod.resolveHostQuery(hosts, "old").error, "HOST_NOT_FOUND");

    const ambigHosts = [
      { id: "eu-1", label: "Europe 1", badge: "EU1", sshHost: "eu-1", aliases: ["европа"], attached: true },
      { id: "eu-2", label: "Europe 2", badge: "EU2", sshHost: "eu-2", aliases: ["европа"], attached: true },
    ];
    const amb = sshMod.resolveHostQuery(ambigHosts, "европа");
    assert.equal(amb.ok, false);
    assert.equal(amb.error, "AMBIGUOUS_HOST");
    assert.equal(amb.candidates.length, 2);
  });

  it("runs persistent pooled sessions, parallel multi-VPS exec, file edit/diff, and VPS<->VPS transfer", async () => {
    const tmp = mkTmp("rudex-ssh-e2e-");
    const cfgPath = path.join(tmp, "rudex_ssh_config.json");
    const fleetCfg = {
      enabled: true,
      defaultHost: "auto",
      persistentPool: true,
      blockDangerous: true,
      hosts: [
        { id: "ru", label: "RU Основной", badge: "RU", sshHost: "vps-ru", aliases: ["ру", "россия"], defaultCwd: "/opt/bot", role: "Telegram bot", attached: true, readOnly: false },
        { id: "fi", label: "Финка", badge: "FI", sshHost: "vps-fi", aliases: ["финка", "finland"], defaultCwd: "/srv/db", role: "PostgreSQL", proxyJump: "vps-ru", attached: true, readOnly: false },
        { id: "de", label: "Германия", badge: "DE", sshHost: "vps-de", aliases: ["германия", "fra"], defaultCwd: "/srv/proxy", role: "Proxy", attached: true, readOnly: true },
      ],
    };
    fs.writeFileSync(cfgPath, JSON.stringify(fleetCfg), "utf8");

    const mock = createVirtualFleetSpawn({ delayMs: 80 });
    const eng = sshMod.createSshEngine({
      configPath: cfgPath,
      spawnFn: mock.spawnFn,
      sshBin: "mock-ssh",
      platform: "win32",
      homeDir: tmp,
    });

    try {
      // 1) Persistent pool reuse on RU (3 commands -> 1 ssh process!)
      const r1 = await eng.executeTool("ssh_exec", { host: "ру", command: "WHOAMI_CHECK", env: { MY_VAR: "привет 'мир'" } });
      assert.equal(r1.ok, true);
      assert.equal(r1.host, "ru");
      assert.equal(r1.transport, "pool");
      assert.ok(r1.stdout.includes("cwd=/opt/bot"));
      assert.ok(r1.stdout.includes("host=vps-ru"));

      // Non-zero exit code must NOT tear down persistent worker!
      const r2 = await eng.executeTool("ssh_exec", { host: "ru", command: "FAIL_WITH_ERR; exit 42" });
      assert.equal(r2.ok, false);
      assert.equal(r2.exitCode, 42);
      assert.ok(r2.stderr.includes("stderr from vps-ru"));

      const r3 = await eng.executeTool("ssh_exec", { host: "ru", command: "UNICODE_QUOTE_CHECK 'quoted' \"$HOME\" `tick` кириллица" });
      assert.equal(r3.ok, true);
      assert.equal(mock.spawnCounts["vps-ru"], 1, "All 3 sequential commands must reuse ONE persistent worker");

      // 2) Parallel execution across RU + FI + DE (each takes 80ms -> parallel must be << 240ms!)
      const t0 = Date.now();
      const multi = await eng.executeTool("ssh_exec", { hosts: ["ru", "финка", "германия"], command: "uptime" });
      const elapsed = Date.now() - t0;
      assert.equal(multi.ok, true);
      assert.equal(multi.multiHost, true);
      assert.equal(multi.succeeded, 3);
      assert.ok(multi.summary.includes("[RU OK"));
      assert.ok(multi.summary.includes("[FI OK"));
      assert.ok(multi.summary.includes("[DE OK"));
      assert.ok(elapsed < 220, `Expected concurrent multi-host exec (<220ms), took ${elapsed}ms`);

      // Verify ProxyJump -J vps-ru, BatchMode, ClearAllForwardings, GSSAPIAuthentication were passed for fi
      const fiArgv = mock.recordedArgvs.find((a) => a.includes("vps-fi"));
      assert.ok(fiArgv && fiArgv.includes("-J") && fiArgv[fiArgv.indexOf("-J") + 1] === "vps-ru", "Must pass -J ProxyJump for fi");
      assert.ok(fiArgv.includes("BatchMode=yes"), "Must enforce BatchMode=yes");
      assert.ok(fiArgv.includes("ClearAllForwardings=yes"), "Must enforce ClearAllForwardings=yes");
      assert.ok(fiArgv.includes("GSSAPIAuthentication=no"), "Must enforce GSSAPIAuthentication=no");

      // 3) Autonomous switch scenario: fix bot on RU (warm-pool edit = 0 extra SSH spawn!), inspect DB on Finland, RO block on Germany
      const ruSpawnsBeforeEdit = mock.spawnCounts["vps-ru"];
      const readRu = await eng.executeTool("ssh_file", { action: "read", host: "ru", path: "/opt/bot/bot.py" });
      assert.equal(readRu.ok, true);
      assert.ok(readRu.content.includes("Бот запущен"));
      assert.equal(readRu.endLine, 3, "Trailing newline must not create phantom empty line #4");
      const editRu = await eng.executeTool("ssh_file", {
        action: "edit",
        host: "ru",
        path: "/opt/bot/bot.py",
        target: "RETRY = 1",
        replacement: "RETRY = 5",
        backup: true,
        expected_sha256: readRu.sha256,
      });
      assert.equal(editRu.ok, true);
      assert.equal(editRu.transport, "pool", "Small file edit must reuse warm persistent pool");
      assert.equal(mock.spawnCounts["vps-ru"], ruSpawnsBeforeEdit, "Warm-pool write/edit must spawn ZERO extra ssh processes!");
      assert.equal(typeof editRu.durationMs, "number");
      assert.equal(editRu.additions, 1);
      assert.equal(editRu.deletions, 1);
      assert.ok(editRu.diff.includes("-RETRY = 1"));
      assert.ok(editRu.diff.includes("+RETRY = 5"));
      assert.ok(mock.vfs["vps-ru"].has("/opt/bot/bot.py.rudex.bak"), "Backup file must be created");

      // Stale expected_sha256 race rejected (and includes durationMs!)
      const stale = await eng.executeTool("ssh_file", {
        action: "edit",
        host: "ru",
        path: "/opt/bot/bot.py",
        target: "RETRY = 5",
        replacement: "RETRY = 9",
        expected_sha256: readRu.sha256,
      });
      assert.equal(stale.ok, false);
      assert.equal(stale.error, "SHA_MISMATCH");
      assert.equal(typeof stale.durationMs, "number");

      // EDIT_FAILED also includes durationMs
      const missEdit = await eng.executeTool("ssh_file", {
        action: "edit",
        host: "ru",
        path: "/opt/bot/bot.py",
        target: "DOES_NOT_EXIST",
        replacement: "X",
      });
      assert.equal(missEdit.ok, false);
      assert.equal(missEdit.error, "EDIT_FAILED");
      assert.equal(typeof missEdit.durationMs, "number");

      // Inspect Finland DB config
      const readFi = await eng.executeTool("ssh_file", { action: "read", host: "финка", path: "/srv/db/pg.conf" });
      assert.equal(readFi.ok, true);
      assert.ok(readFi.content.includes("max_connections = 50"));

      // Diff nginx.conf between RU and FI
      const diffRes = await eng.executeTool("ssh_file", {
        action: "diff",
        host: "ru",
        path: "/etc/nginx/nginx.conf",
        other_host: "финка",
      });
      assert.equal(diffRes.ok, true);
      assert.equal(diffRes.identical, false);
      assert.ok(diffRes.diff.includes("-worker_processes 2;"));
      assert.ok(diffRes.diff.includes("+worker_processes 4;"));

      // Germany is Read-Only: blocks write, edit, mutating exec, and incoming transfer
      const roExec = await eng.executeTool("ssh_exec", { host: "de", command: "rm -f /srv/proxy/config.json" });
      assert.equal(roExec.ok, false);
      assert.equal(roExec.error, "READ_ONLY_BLOCKED");
      const roWrite = await eng.executeTool("ssh_file", { action: "write", host: "de", path: "/tmp/x", content: "hi" });
      assert.equal(roWrite.ok, false);
      assert.equal(roWrite.error, "READ_ONLY_BLOCKED");
      const roTx = await eng.executeTool("ssh_transfer", { from_host: "ru", from_path: "/opt/bot/bot.py", to_host: "de", to_path: "/tmp/bot.py" });
      assert.equal(roTx.ok, false);
      assert.equal(roTx.error, "READ_ONLY_BLOCKED");

      // 4) Transfers: local -> ru, ru -> fi (plain SHA verified), ru -> fi (gzip compressed), fi -> local
      const localSrc = path.join(tmp, "payload.bin");
      const payloadBuf = Buffer.from("Привет мульти-VPS!\n".repeat(120), "utf8");
      const payloadSha = crypto.createHash("sha256").update(payloadBuf).digest("hex");
      fs.writeFileSync(localSrc, payloadBuf);

      const txUp = await eng.executeTool("ssh_transfer", { from_host: "local", from_path: localSrc, to_host: "ru", to_path: "/tmp/payload.bin" });
      assert.equal(txUp.ok, true);
      assert.equal(txUp.verified, true);
      assert.equal(txUp.sha256, payloadSha);

      const txCross = await eng.executeTool("ssh_transfer", { from_host: "ru", from_path: "/tmp/payload.bin", to_host: "финка", to_path: "/tmp/from_ru.bin" });
      assert.equal(txCross.ok, true);
      assert.equal(txCross.direction, "vps->vps");
      assert.equal(txCross.verified, true);
      assert.equal(txCross.sha256, payloadSha);

      const txGz = await eng.executeTool("ssh_transfer", { from_host: "ru", from_path: "/tmp/payload.bin", to_host: "fi", to_path: "/tmp/from_ru_gz.bin", compress: true });
      assert.equal(txGz.ok, true);
      assert.equal(txGz.compressed, true);
      assert.equal(txGz.verified, true, "Compressed vps->vps transfer MUST verify SHA-256 end-to-end!");
      assert.ok(txGz.wireBytes < payloadBuf.length, "Gzip wire stream must be smaller than raw payload");
      assert.ok(txGz.compressionRatio > 0 && txGz.compressionRatio < 1);
      assert.equal(txGz.sha256, payloadSha);

      // compress: "auto" skips already-compressed .gz and small <16KiB files, compresses large .log
      assert.equal(sshMod.shouldAutoCompressPath("/tmp/app.log", 32768), true);
      assert.equal(sshMod.shouldAutoCompressPath("/tmp/app.log", 4096), false);
      assert.equal(sshMod.shouldAutoCompressPath("/tmp/archive.tar.gz", 5 * 1024 * 1024), false);
      assert.equal(sshMod.shouldAutoCompressPath("/tmp/photo.jpg", 5 * 1024 * 1024), false);
      const localBig = path.join(tmp, "big.log");
      fs.writeFileSync(localBig, "INFO line repeating payload 1234567890\n".repeat(600), "utf8");
      const txAuto = await eng.executeTool("ssh_transfer", { from_host: "local", from_path: localBig, to_host: "ru", to_path: "/tmp/big.log", compress: "auto" });
      assert.equal(txAuto.ok, true);
      assert.equal(txAuto.compressed, true);
      assert.equal(txAuto.verified, true);
      const localSmall = path.join(tmp, "small.log");
      fs.writeFileSync(localSmall, "tiny\n", "utf8");
      const txAutoSmall = await eng.executeTool("ssh_transfer", { from_host: "local", from_path: localSmall, to_host: "ru", to_path: "/tmp/small.log", compress: "auto" });
      assert.equal(txAutoSmall.ok, true);
      assert.equal(txAutoSmall.compressed, false);

      const localDst = path.join(tmp, "downloaded.bin");
      const txDown = await eng.executeTool("ssh_transfer", { from_host: "fi", from_path: "/tmp/from_ru_gz.bin", to_host: "local", to_path: localDst, compress: true });
      assert.equal(txDown.ok, true);
      assert.equal(txDown.sha256, payloadSha);
      assert.deepEqual(fs.readFileSync(localDst), payloadBuf);

      // 5) Timeout kills stuck worker, returns partial stdout/stderr (`partial: true`), and next call recovers
      const timed = await eng.executeTool("ssh_exec", { host: "ru", command: "SLEEP_HANG", timeout_ms: 500 });
      assert.equal(timed.ok, false);
      assert.equal(timed.error, "CMD_TIMEOUT");
      assert.equal(timed.partial, true);
      assert.ok(timed.stdout.includes("partial before timeout"));
      assert.ok(timed.stderr.includes("warn before hang"));
      const recovered = await eng.executeTool("ssh_exec", { host: "ru", command: "WHOAMI_CHECK" });
      assert.equal(recovered.ok, true);

      // 5b) Exit 2 pipefail hint + inline output budget (~8500B default)
      const pf = await eng.executeTool("ssh_exec", { host: "ru", command: "PIPEFAIL_ERR" });
      assert.equal(pf.ok, false);
      assert.equal(pf.exitCode, 2);
      assert.ok(pf.hint && pf.hint.includes('shell: "bash"'), "Should emit actionable bash hint on pipefail error");
      const bigOut = await eng.executeTool("ssh_exec", { host: "ru", command: "BIG_OUTPUT_20K" });
      assert.equal(bigOut.ok, true);
      assert.equal(bigOut.truncated, true);
      assert.ok(bigOut.total_bytes > 20000);
      assert.ok(Buffer.byteLength(bigOut.stdout, "utf8") < 9500, "Default inline cap must stay below ~10KB spill threshold");
      assert.ok(bigOut.stdout.includes("HEAD_MARK") && bigOut.stdout.includes("TAIL_MARK"));
      const bigFull = await eng.executeTool("ssh_exec", { host: "ru", command: "BIG_OUTPUT_20K", max_output_bytes: 65536 });
      assert.equal(bigFull.truncated, false);
      assert.ok(bigFull.stdout.length > 20000);

      // 5c) Server-side line slicing past 64 KiB + truncated=false for exact explicit slice
      const hugeLines = [];
      for (let i = 1; i <= 1500; i += 1) hugeLines.push(`LINE_${String(i).padStart(4, "0")}_${"a".repeat(70)}`);
      mock.vfs["vps-ru"].set("/var/log/huge.log", Buffer.from(hugeLines.join("\n") + "\n", "utf8")); // >120 KiB!
      const slicePast64k = await eng.executeTool("ssh_file", { action: "read", host: "ru", path: "/var/log/huge.log", start_line: 1200, end_line: 1205 });
      assert.equal(slicePast64k.ok, true);
      assert.equal(slicePast64k.sliced, true);
      assert.equal(slicePast64k.startLine, 1200);
      assert.equal(slicePast64k.endLine, 1205);
      assert.equal(slicePast64k.truncated, false, "Exact requested slice must NOT set truncated=true");
      assert.equal(slicePast64k.hasMore, true);
      assert.equal(slicePast64k.compressed, true, "Files >8KiB should auto-gzip on read");
      assert.ok(slicePast64k.content.includes("1200: LINE_1200_"));
      assert.ok(slicePast64k.content.includes("1205: LINE_1205_"));

      // 5d) Warm-pool write >4KiB uses gzip, and >512KiB falls back to oneshot streaming
      const compressible12k = "config_entry=повторяющееся_значение_12345\n".repeat(250);
      const wrGz = await eng.executeTool("ssh_file", { action: "write", host: "ru", path: "/tmp/comp.conf", content: compressible12k });
      assert.equal(wrGz.ok, true);
      assert.equal(wrGz.transport, "pool");
      assert.equal(wrGz.compressed, true);
      assert.equal(wrGz.verified, true);
      assert.equal(mock.vfs["vps-ru"].get("/tmp/comp.conf").toString("utf8"), compressible12k);

      const big600k = "Z".repeat(600 * 1024);
      const wrHuge = await eng.executeTool("ssh_file", { action: "write", host: "ru", path: "/tmp/huge600k.bin", content: big600k });
      assert.equal(wrHuge.ok, true);
      assert.equal(wrHuge.transport, "oneshot", "Payloads >512 KiB must stream via oneshot");
      assert.equal(mock.vfs["vps-ru"].get("/tmp/huge600k.bin").length, 600 * 1024);

      // 5e) Parallel heterogeneous batch `tasks[]` with staggered `delay_ms`
      const tBatch0 = Date.now();
      const batchTasks = await eng.executeTool("ssh_exec", {
        tasks: [
          { id: "a", host: "ru", command: "WHOAMI_CHECK" },
          { id: "b", host: "fi", command: "WHOAMI_CHECK", delay_ms: 90 },
          { id: "c", host: "de", command: "rm -f /tmp/nope" }, // RO blocked!
        ],
      });
      assert.equal(batchTasks.batch, true);
      assert.equal(batchTasks.mode, "tasks");
      assert.equal(batchTasks.total, 3);
      assert.equal(batchTasks.succeeded, 2);
      assert.equal(batchTasks.ok, false);
      assert.equal(batchTasks.results[0].id, "a");
      assert.equal(batchTasks.results[0].ok, true);
      assert.equal(batchTasks.results[1].delayMs, 90);
      assert.equal(batchTasks.results[2].error, "READ_ONLY_BLOCKED");
      assert.ok(Date.now() - tBatch0 >= 140, "delay_ms should actually stagger task b");

      // 5f) ssh_hosts warmup action
      const wu = await eng.executeTool("ssh_hosts", { action: "warmup" });
      assert.equal(wu.ok, true);
      assert.equal(wu.warmed, 3);
      assert.ok(wu.results.every((x) => x.alreadyWarm === true));

      // 6) Parallel status probe across all 3 servers + audit history + live config reload (disable without restart!)
      const count = mock.healthCalls.length;
      const [probe, overlap] = await Promise.all([
        eng.executeTool("ssh_hosts", { action: "status" }),
        eng.executeTool("ssh_hosts", { action: "ping", host: "ru" }),
      ]);
      assert.equal(mock.healthCalls.length - count, 3, "overlapping dashboards share one status call per VPS");
      assert.equal(overlap.online, 1);
      assert.notEqual(overlap.results[0], probe.results.find(h => h.id === overlap.results[0].id));
      await eng.executeTool("ssh_hosts", { action: "ping", host: "ru" });
      assert.equal(mock.healthCalls.length - count, 4, "no stale status after completion");
      assert.equal(probe.ok, true);
      assert.equal(probe.online, 3);
      assert.ok(probe.summary.includes("Ubuntu 24.04.1 LTS"));

      const hist = await eng.executeTool("ssh_hosts", { action: "history", limit: 10 });
      assert.equal(hist.ok, true);
      assert.ok(hist.entries.length > 0);

      // Flip enabled: false on disk with bumped mtime -> immediately rejected without restarting MCP!
      fleetCfg.enabled = false;
      fs.writeFileSync(cfgPath, JSON.stringify(fleetCfg), "utf8");
      const future = new Date(Date.now() + 5000);
      fs.utimesSync(cfgPath, future, future);
      const blocked = await eng.executeTool("ssh_exec", { host: "ru", command: "uptime" });
      assert.equal(blocked.ok, false);
      assert.equal(blocked.error, "SSH_FLEET_DISABLED");
    } finally {
      eng.destroy();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("verifies REAL POSIX sh syntax (-n) on every emitted script & executes against local sh", async (t) => {
    if (!REAL_POSIX_SH) {
      t.skip("No local POSIX sh binary available");
      return;
    }
    const shBinDir = path.dirname(REAL_POSIX_SH);
    const shEnv = Object.assign({}, process.env, {
      PATH: `${shBinDir}${path.delimiter}${process.env.PATH || ""}`,
    });

    // 1) Validate ssh-runner.sh AND every embedded POSIX remote shell script via real `sh -n`!
    const runnerCheck = cp.spawnSync(REAL_POSIX_SH, ["-n", path.join(REPO_ROOT, "skills", "rudex", "ssh-engine", "ssh-runner.sh")], { encoding: "utf8", env: shEnv });
    assert.equal(runnerCheck.status, 0, `ssh-runner.sh syntax error: ${runnerCheck.stderr}`);

    const sampleScripts = [
      // Handshake (new v1.1 single-line capability + _rx_rq/_rx_rb/_rx_rs installer)
      `_rx_b64=""; if [ "$(printf YQ== | base64 -d 2>/dev/null)" = "a" ]; then _rx_b64="-d"; elif [ "$(printf YQ== | base64 -D 2>/dev/null)" = "a" ]; then _rx_b64="-D"; fi; _rx_b64w=0; if [ -n "$_rx_b64" ] && [ "$(printf a | base64 -w 0 2>/dev/null)" = "YQ==" ]; then _rx_b64w=1; fi; _rx_gz=0; if command -v gzip >/dev/null 2>&1; then _rx_gz=1; fi; _rx_nl=$(printf '\\nx'); _rx_nl=\${_rx_nl%x}; _rx_rq(){ _rx_t="$1"; _rx_c="$2"; shift 2; ( eval "$_rx_c$_rx_nl" ) </dev/null; _rx_rc=$?; unset _rx_c; printf '\\n__RUDEX_Z_%s__:%d\\n' "$_rx_t" "$_rx_rc"; printf '\\n__RUDEX_E_%s__\\n' "$_rx_t" >&2; }; _rx_rb(){ _rx_t="$1"; shift 1; _rx_s=$(base64 $_rx_b64); ( eval "$_rx_s$_rx_nl" ) </dev/null; _rx_rc=$?; unset _rx_s; printf '\\n__RUDEX_Z_%s__:%d\\n' "$_rx_t" "$_rx_rc"; printf '\\n__RUDEX_E_%s__\\n' "$_rx_t" >&2; }; printf '\\n__MARK__:%s:%s\\n' "$_rx_b64" "$$"\n`,
      // Persistent worker heredoc wrapper
      [
        `_rx_ef=$(mktemp 2>/dev/null || echo "")`,
        `printf '%s\\n' '__S__'`,
        `if [ -n "$_rx_ef" ]; then`,
        `  base64 -d <<'__B64__' | sh 2>"$_rx_ef"`,
        `ZWNobyBoaQo=`,
        `__B64__`,
        `  _rx_rc=$?`,
        `  printf '\\n%s\\n' '__E__'`,
        `  cat "$_rx_ef" 2>/dev/null`,
        `  rm -f "$_rx_ef" 2>/dev/null`,
        `else`,
        `  base64 -d <<'__B64__' | sh 2>&1`,
        `ZWNobyBoaQo=`,
        `__B64__`,
        `  _rx_rc=$?`,
        `  printf '\\n%s\\n' '__E__'`,
        `fi`,
        `printf '\\n%s:%d\\n' '__Z__' "$_rx_rc"`,
      ].join("\n") + "\n",
      // Probe script
      [
        'os=$(. /etc/os-release 2>/dev/null && printf "%s" "${PRETTY_NAME:-$NAME}" || uname -sr 2>/dev/null || echo unknown)',
        'load=$(cat /proc/loadavg 2>/dev/null | awk \'{print $1" "$2" "$3}\' || uptime 2>/dev/null | sed -n \'s/.*load average[s]*: //p\' | tr -d \',\')',
        'mem=$(free -m 2>/dev/null | awk \'NR==2{printf "%s/%s MB (%.0f%%)", $3, $2, ($2>0?$3*100/$2:0)}\' || echo "")',
        'disk=$(df -h / 2>/dev/null | awk \'NR==2{printf "%s/%s (%s)", $3, $2, $5}\' || echo "")',
        'printf "OS=%s\\nLOAD=%s\\nMEM=%s\\nDISK=%s\\n" "$os" "$load" "$mem" "$disk"',
      ].join("\n"),
      // Atomic write script with backup & SHA guard
      [
        `p='/tmp/test file.conf'`,
        'd=$(dirname -- "$p")',
        'mkdir -p -- "$d" || exit 11',
        'if [ -e "$p" ]; then',
        '  cur_sha=$(sha256sum "$p" 2>/dev/null | awk \'{print $1}\' || shasum -a 256 "$p" 2>/dev/null | awk \'{print $1}\' || echo "")',
        `  if [ -n "$cur_sha" ] && [ "$cur_sha" != 'abc' ]; then printf "__RX_ERR__:SHA_MISMATCH:%s\\n" "$cur_sha"; exit 12; fi`,
        'fi',
        'tmp="${p}.rudex.tmp.$$"',
        'cat > "$tmp" || { rm -f "$tmp"; exit 13; }',
        'if [ -f "$p" ]; then',
        '  cp -p "$p" "${p}.rudex.bak" 2>/dev/null || cp "$p" "${p}.rudex.bak" 2>/dev/null || true',
        '  chmod --reference="$p" "$tmp" 2>/dev/null || { _m=$(stat -c %a "$p" 2>/dev/null || stat -f %Lp "$p" 2>/dev/null || echo ""); [ -n "$_m" ] && chmod "$_m" "$tmp" 2>/dev/null || true; }',
        'fi',
        'mv -f "$tmp" "$p" || { rm -f "$tmp"; exit 14; }',
      ].join("\n"),
    ];
    for (let i = 0; i < sampleScripts.length; i += 1) {
      const chk = cp.spawnSync(REAL_POSIX_SH, ["-n"], { input: sampleScripts[i], encoding: "utf8", env: shEnv });
      assert.equal(chk.status, 0, `POSIX sh -n failed for template #${i}: ${chk.stderr}`);
    }

    // 2) Live execution against local POSIX sh:
    //    First verify graceful oneshot auto-fallback if host sh lacks base64 (e.g. MinGit),
    //    then inject a tiny Node-backed `base64` shim so ALL real POSIX pool assertions ALWAYS execute!
    const hostHasBase64 = cp.spawnSync(REAL_POSIX_SH, ["-c", "command -v base64 >/dev/null 2>&1"], { env: shEnv }).status === 0;
    const tmp = mkTmp("rudex-ssh-realsh-");
    const cfgPath = path.join(tmp, "rudex_ssh_config.json");
    fs.writeFileSync(cfgPath, JSON.stringify({
      enabled: true,
      persistentPool: true,
      hosts: [{ id: "localsh", label: "RealSH", badge: "SH", sshHost: "localsh", attached: true }],
    }), "utf8");

    if (!hostHasBase64) {
      const bareSpawn = (_bin, args) => {
        const dd = args.indexOf("--");
        const remoteCmd = dd >= 0 ? args[dd + 2] : "sh -s";
        return cp.spawn(REAL_POSIX_SH, ["-c", remoteCmd], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env: shEnv });
      };
      const bareEng = sshMod.createSshEngine({ configPath: cfgPath, spawnFn: bareSpawn, platform: "win32", homeDir: tmp, disableAutoWarmup: true });
      try {
        const fb = await bareEng.executeTool("ssh_exec", { host: "localsh", command: "printf 'fallback-ok'" });
        assert.equal(fb.ok, true);
        assert.equal(fb.stdout, "fallback-ok");
        assert.equal(fb.transport, "oneshot", "Minimal sh without base64 must gracefully auto-fallback to oneshot");
        const strictPool = await bareEng.executeTool("ssh_exec", { host: "localsh", command: "echo x", transport: "pool" });
        assert.equal(strictPool.ok, false);
        assert.equal(strictPool.error, "NON_POSIX_FALLBACK");
      } finally {
        bareEng.destroy();
      }
    }

    let poolShEnv = shEnv;
    if (!hostHasBase64) {
      const shimDir = path.join(tmp, "shimbin");
      fs.mkdirSync(shimDir, { recursive: true });
      const nodePosix = toPosixPath(process.execPath);
      const b64Js = path.join(shimDir, "b64.js");
      fs.writeFileSync(b64Js, [
        'const fs = require("fs");',
        'const args = process.argv.slice(2);',
        'const decode = args.includes("-d") || args.includes("-D") || args.includes("--decode");',
        'const wrap0 = args.includes("-w0") || (args.includes("-w") && args[args.indexOf("-w") + 1] === "0");',
        'const fileArg = args.find((a, i) => !a.startsWith("-") && !(i > 0 && args[i - 1] === "-w"));',
        'const buf = fileArg ? fs.readFileSync(fileArg) : fs.readFileSync(0);',
        'if (decode) { process.stdout.write(Buffer.from(buf.toString("utf8").replace(/\\s+/g, ""), "base64")); }',
        'else { const s = buf.toString("base64"); process.stdout.write(wrap0 ? s : (s.replace(/.{1,76}/g, "$&\\n"))); }',
      ].join("\n") + "\n", "utf8");
      const b64Sh = path.join(shimDir, "base64");
      fs.writeFileSync(b64Sh, `#!/bin/sh\nexec "${nodePosix}" "${toPosixPath(b64Js)}" "$@"\n`, { encoding: "utf8", mode: 0o755 });
      poolShEnv = Object.assign({}, shEnv, {
        PATH: `${shimDir}${path.delimiter}${shEnv.PATH || ""}`,
      });
    }

    let spawns = 0;
    const realShSpawn = (_bin, args) => {
      spawns += 1;
      const dd = args.indexOf("--");
      const remoteCmd = dd >= 0 ? args[dd + 2] : "sh -s";
      return cp.spawn(REAL_POSIX_SH, ["-c", remoteCmd], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env: poolShEnv });
    };
    const eng = sshMod.createSshEngine({ configPath: cfgPath, spawnFn: realShSpawn, platform: "win32", homeDir: tmp, disableAutoWarmup: true });
    try {
      const r1 = await eng.executeTool("ssh_exec", { host: "localsh", command: "printf 'hello world\\n'; printf 'warn msg\\n' >&2" });
      assert.equal(r1.ok, true, `real sh r1 failed: ${JSON.stringify(r1)}`);
      assert.equal(r1.stdout, "hello world\n");
      assert.equal(r1.stderr, "warn msg\n");
      assert.equal(r1.transport, "pool");

      const r2 = await eng.executeTool("ssh_exec", { host: "localsh", command: "echo before; exit 7" });
      assert.equal(r2.ok, false);
      assert.equal(r2.exitCode, 7);
      assert.equal(r2.stdout, "before\n");

      const r3 = await eng.executeTool("ssh_exec", { host: "localsh", command: "printf 'no-newline'" });
      assert.equal(r3.ok, true);
      assert.equal(r3.stdout, "no-newline");
      assert.equal(spawns, 1, "Real POSIX sh persistent worker must stay alive across exit 7!");

      // Verify syntax error inside user command does NOT kill persistent sh -s worker, and $1/$2 are cleared by shift 2
      const synErr = await eng.executeTool("ssh_exec", { host: "localsh", command: "if then" });
      assert.equal(synErr.ok, false);
      const posArgs = await eng.executeTool("ssh_exec", { host: "localsh", command: 'printf "argc=%d a1=%s" "$#" "$1"' });
      assert.equal(posArgs.ok, true);
      assert.equal(posArgs.stdout, "argc=0 a1=");
      // Trailing comment without newline
      const cmt = await eng.executeTool("ssh_exec", { host: "localsh", command: "printf 'ok' # trailing comment" });
      assert.equal(cmt.ok, true);
      assert.equal(cmt.stdout, "ok");
      assert.equal(spawns, 1, "Worker must survive syntax error in subshell eval!");

      // Single-RTT batch commands[] (continue_on_error: true AND false) on REAL POSIX sh
      const bCont = await eng.executeTool("ssh_exec", {
        host: "localsh",
        commands: ["printf 'one'", "printf 'e2' >&2; exit 5", "printf 'three'"],
        continue_on_error: true,
      });
      assert.equal(bCont.ok, false);
      assert.equal(bCont.batch, true);
      assert.equal(bCont.succeeded, 2);
      assert.equal(bCont.commands[0].stdout, "one");
      assert.equal(bCont.commands[1].exitCode, 5);
      assert.equal(bCont.commands[1].stderr, "e2");
      assert.equal(bCont.commands[2].stdout, "three");
      assert.equal(spawns, 1, "Batch commands[] must run in ONE round-trip on the same worker!");

      const bStop = await eng.executeTool("ssh_exec", {
        host: "localsh",
        commands: ["printf 'first'", "exit 3", "printf 'should_skip'"],
        continue_on_error: false,
      });
      assert.equal(bStop.ok, false);
      assert.equal(bStop.commands[0].ok, true);
      assert.equal(bStop.commands[1].exitCode, 3);
      assert.equal(bStop.commands[2].skipped, true);

      // Batch commands[] with 10KB + MIDDLE_RAN_OK + 10KB (must preserve middle sentinel & NOT merge cmd0+cmd2!)
      const bLarge = await eng.executeTool("ssh_exec", {
        host: "localsh",
        commands: [
          `head -c 10240 /dev/zero | tr '\\0' 'A'`,
          `printf 'MIDDLE_RAN_OK'`,
          `head -c 10240 /dev/zero | tr '\\0' 'B'`,
        ],
      });
      assert.equal(bLarge.ok, true, `bLarge failed: ${JSON.stringify(bLarge)}`);
      assert.equal(bLarge.commands[0].ok, true);
      assert.equal(bLarge.commands[0].truncated, true);
      assert.equal(bLarge.commands[1].ok, true);
      assert.equal(bLarge.commands[1].stdout, "MIDDLE_RAN_OK");
      assert.equal(bLarge.commands[2].ok, true);
      assert.equal(bLarge.commands[2].truncated, true);
      assert.equal(bLarge.commands[2].stdout.includes("AAAA"), false, "cmd2 must NOT include cmd0 head");
      assert.ok(bLarge.hint && bLarge.hint.includes("max_output_bytes"), "Truncated default batch should include hint");

      // Batch commands[] with 8 cmds x 1800B & explicit max_output_bytes: 2000 (none skipped!)
      const b8 = await eng.executeTool("ssh_exec", {
        host: "localsh",
        max_output_bytes: 2000,
        commands: Array.from({ length: 8 }, (_, i) => `printf 'C${i}:'; head -c 1800 /dev/zero | tr '\\0' 'x'`),
      });
      assert.equal(b8.ok, true);
      assert.equal(b8.succeeded, 8);
      assert.ok(b8.commands.every((c, i) => c.ok && !c.skipped && c.stdout.startsWith(`C${i}:`)));

      // Batch commands[] with nonexistent cwd must surface BATCH_SETUP_FAILED + stderr!
      const bBadCwd = await eng.executeTool("ssh_exec", {
        host: "localsh",
        cwd: "/nonexistent_rudex_dir_xyz_999",
        commands: ["echo hi"],
      });
      assert.equal(bBadCwd.ok, false);
      assert.equal(bBadCwd.error, "BATCH_SETUP_FAILED");
      assert.ok(bBadCwd.exitCode !== 0);
      assert.ok(String(bBadCwd.stderr || "").length > 0 && String(bBadCwd.message || "").includes("Batch setup failed"));

      // Warm-pool write + edit + read slice past 64 KiB on REAL POSIX sh!
      const posixFile = toPosixPath(path.join(tmp, "demo.txt"));
      const wr = await eng.executeTool("ssh_file", { action: "write", host: "localsh", path: posixFile, content: "alpha\nbeta 'привет' $HOME\ngamma\n" });
      assert.equal(wr.ok, true, `real sh write failed: ${JSON.stringify(wr)}`);
      assert.equal(wr.transport, "pool", "Small write on real POSIX sh must use persistent pool!");
      const ed = await eng.executeTool("ssh_file", { action: "edit", host: "localsh", path: posixFile, target: "beta 'привет' $HOME", replacement: "BETA 'мир' $USER", backup: true });
      assert.equal(ed.ok, true, `real sh edit failed: ${JSON.stringify(ed)}`);
      assert.equal(spawns, 1, "Read + write + edit must ALL reuse the single persistent worker!");
      assert.ok(fs.readFileSync(path.join(tmp, "demo.txt"), "utf8").includes("BETA 'мир' $USER"));
      assert.ok(fs.existsSync(path.join(tmp, "demo.txt.rudex.bak")));

      // Real server-side sed slice past 64 KiB
      const bigPath = path.join(tmp, "big.log");
      const bigRows = [];
      for (let i = 1; i <= 1200; i += 1) bigRows.push(`ROW_${i}_кириллица_${"x".repeat(70)}`);
      fs.writeFileSync(bigPath, bigRows.join("\n") + "\n", "utf8");
      const sr = await eng.executeTool("ssh_file", { action: "read", host: "localsh", path: toPosixPath(bigPath), start_line: 1050, end_line: 1053 });
      assert.equal(sr.ok, true);
      assert.equal(sr.truncated, false);
      assert.equal(sr.hasMore, true);
      assert.ok(sr.content.includes("1050: ROW_1050_кириллица_"));
      assert.ok(sr.content.includes("1053: ROW_1053_кириллица_"));

      // macOS/BSD sha256 fallback expression: when sha256sum is absent and shasum exists, returns real hash
      const shaShimDir = path.join(tmp, "shashim");
      fs.mkdirSync(shaShimDir, { recursive: true });
      fs.writeFileSync(path.join(shaShimDir, "shasum"), `#!/bin/sh\nprintf 'deadbeef1234567890  %s\\n' "$3"\n`, { encoding: "utf8", mode: 0o755 });
      const shaChk = cp.spawnSync(REAL_POSIX_SH, ["-c", `PATH="${toPosixPath(shaShimDir)}"; p="foo"; s=$((command -v sha256sum >/dev/null 2>&1 && sha256sum "$p" 2>/dev/null || shasum -a 256 "$p" 2>/dev/null) | ${toPosixPath(path.join(shBinDir, "awk"))} '{print $1}'); printf '%s' "$s"`], { encoding: "utf8", env: poolShEnv });
      if (shaChk.status === 0 && shaChk.stdout) {
        assert.equal(shaChk.stdout.trim(), "deadbeef1234567890");
      }

      // Optional shell: "bash" if a working bash exists (skip broken Windows System32\bash.exe WSL stub)
      const hasBash = cp.spawnSync(REAL_POSIX_SH, ["-c", "command -v bash >/dev/null 2>&1 && [ \"$(bash -c 'echo ok' 2>/dev/null)\" = 'ok' ]"], { env: poolShEnv, timeout: 3000 }).status === 0;
      if (hasBash) {
        const br = await eng.executeTool("ssh_exec", {
          host: "localsh",
          shell: "bash",
          command: "set -euo pipefail; arr=(один два); printf '%s:%s' \"${arr[0]}\" \"${arr[1]}\"",
        });
        assert.equal(br.ok, true, `bash mode failed: ${JSON.stringify(br)}`);
        assert.equal(br.stdout, "один:два");
        assert.equal(br.shell, "bash");
      }
    } finally {
      eng.destroy();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("speaks valid MCP stdio JSON-RPC (both NDJSON and Content-Length) and verifies real OpenSSH fail-fast", async () => {
    const serverJs = path.join(REPO_ROOT, "skills", "rudex", "ssh-engine", "rudex-ssh.js");
    const tmp = mkTmp("rudex-ssh-mcp-");
    try {
      // 1) NDJSON framing over real subprocess stdio
      const ndReq = [
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } }),
        JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
        JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" }),
        JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
        JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "ssh_hosts", arguments: { action: "list" } } }),
        JSON.stringify({ jsonrpc: "2.0", id: 5, method: "unknown/method" }),
        "{broken-json",
      ].join("\n") + "\n";

      const ndRes = cp.spawnSync(process.execPath, [serverJs, "--mcp"], {
        input: ndReq,
        encoding: "utf8",
        timeout: 10000,
        env: Object.assign({}, process.env, { RUDEX_USER_DATA_DIR: tmp }),
      });
      assert.equal(ndRes.status, 0, `NDJSON MCP failed: ${ndRes.stderr}`);
      const msgs = ndRes.stdout.trim().split(/\r?\n/).map((l) => JSON.parse(l));
      assert.equal(msgs.length, 6);
      const byId = (id) => msgs.find((m) => m.id === id);
      assert.equal(byId(1).result.serverInfo.name, "rudex-ssh");
      assert.deepEqual(byId(2).result, {});
      assert.deepEqual(byId(3).result.tools.map((t) => t.name), ["ssh_hosts", "ssh_exec", "ssh_file", "ssh_transfer"]);
      const listPayload = JSON.parse(byId(4).result.content[0].text);
      assert.equal(listPayload.ok, true);
      assert.equal(listPayload.enabled, false);
      assert.equal(byId(5).error.code, -32601);
      assert.equal(byId(null).error.code, -32700);

      // 2) Content-Length framing over real subprocess stdio
      const frame = (obj) => {
        const s = JSON.stringify(obj);
        return `Content-Length: ${Buffer.byteLength(s, "utf8")}\r\n\r\n${s}`;
      };
      const clRes = cp.spawnSync(process.execPath, [serverJs, "--mcp"], {
        input: frame({ jsonrpc: "2.0", id: 10, method: "ping" }) + frame({ jsonrpc: "2.0", id: 11, method: "tools/list" }),
        encoding: "utf8",
        timeout: 10000,
        env: Object.assign({}, process.env, { RUDEX_USER_DATA_DIR: tmp }),
      });
      assert.equal(clRes.status, 0);
      assert.ok(clRes.stdout.includes("Content-Length:"), "Must reply with Content-Length framing when client uses it");
      assert.ok(clRes.stdout.includes('"id":10') && clRes.stdout.includes('"id":11'));

      // 3) Direct CLI --direct status detects real system OpenSSH
      const stRes = cp.spawnSync(process.execPath, [serverJs, "--direct", "status"], {
        encoding: "utf8",
        timeout: 8000,
        env: Object.assign({}, process.env, { RUDEX_USER_DATA_DIR: tmp }),
      });
      assert.equal(stRes.status, 0);
      const stJson = JSON.parse(stRes.stdout.trim());
      assert.equal(stJson.server, "rudex-ssh");
      assert.equal(stJson.ok, true, `Expected OpenSSH available on host: ${stRes.stdout}`);

      // 4) Real system ssh binary fails fast against closed ephemeral local port (never hangs!)
      const closedPort = await new Promise((resolve) => {
        const srv = net.createServer();
        srv.listen(0, "127.0.0.1", () => {
          const p = srv.address().port;
          srv.close(() => resolve(p));
        });
      });
      const realEng = sshMod.createSshEngine({
        staticConfig: {
          enabled: true,
          connectTimeoutSec: 3,
          persistentPool: false,
          hosts: [{ id: "dead", label: "Closed", badge: "DEAD", sshHost: "127.0.0.1", port: closedPort, user: "nobody", attached: true }],
        },
      });
      const t0 = Date.now();
      const deadProbe = await realEng.executeTool("ssh_hosts", { action: "ping", host: "dead", timeout_ms: 5000 });
      realEng.destroy();
      assert.equal(deadProbe.ok, false);
      assert.equal(deadProbe.online, 0);
      assert.ok(Date.now() - t0 < 6000, "Closed port probe must fail fast without hanging");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("integrates rudex-hook.js roster (anchor-gated 1x/chat), Read-Only PreToolUse, mcp_config coexistence & UI XSS safety", () => {
    const hookJs = path.join(REPO_ROOT, "skills", "rudex", "scripts", "rudex-hook.js");
    const tmp = mkTmp("rudex-ssh-hook-");
    const runHook = (payload, extraArgs = []) => {
      const r = cp.spawnSync(process.execPath, [hookJs].concat(extraArgs), {
        input: JSON.stringify(payload),
        encoding: "utf8",
        timeout: 8000,
        env: Object.assign({}, process.env, {
          AGY_STUDIO_USER_DATA: tmp,
          RUDEX_USER_DATA_DIR: tmp,
          RUDEX_SKIP_AUTO_REPATCH: "1",
          APPDATA: tmp,
          HOME: tmp,
          USERPROFILE: tmp,
        }),
      });
      assert.equal(r.status, 0, `Hook exited ${r.status}: ${r.stderr}`);
      return JSON.parse(r.stdout.trim() || "{}");
    };

    try {
      // 1) Fast-path: no flag -> {} (0 injected tokens)
      const empty = runHook({ hookEventName: "SessionStart", conversationId: "conv-1", initialNumSteps: 0 });
      assert.deepEqual(empty, {});

      // 2) Enable fleet with 3 VPS (RU, FI, DE) -> injected ONCE on turn 1
      const cfg = {
        enabled: true,
        defaultHost: "auto",
        autoInjectRoster: true,
        hosts: [
          { id: "ru", label: "RU Основной", badge: "RU", sshHost: "vps-ru", aliases: ["ру", "россия"], defaultCwd: "/opt/bot", role: "Бот", attached: true, readOnly: false },
          { id: "fi", label: "Финка", badge: "FI", sshHost: "vps-fi", aliases: ["финка"], defaultCwd: "/srv/db", role: "БД", attached: true, readOnly: false },
          { id: "de", label: "Германия", badge: "DE", sshHost: "vps-de", aliases: ["германия"], attached: true, readOnly: true },
        ],
      };
      fs.writeFileSync(path.join(tmp, "rudex_ssh_config.json"), JSON.stringify(cfg), "utf8");
      fs.writeFileSync(path.join(tmp, "agy_studio_ssh_fleet.flag"), "1:3\n", "utf8");

      const turn1 = runHook({ hookEventName: "PreInvocation", conversationId: "conv-1", initialNumSteps: 0 });
      assert.equal(Array.isArray(turn1.injectSteps) && turn1.injectSteps.length, 1);
      const msg1 = turn1.injectSteps[0].systemMessage.systemMessage;
      assert.ok(msg1.includes("[Rudex Multi-VPS Fleet]"));
      assert.ok(msg1.includes("финка"));
      assert.ok(msg1.includes("Active chat target: auto"));

      // Turn 2 (unchanged) -> 0 tokens injected!
      const turn2 = runHook({ hookEventName: "PreInvocation", conversationId: "conv-1", initialNumSteps: 2 });
      assert.deepEqual(turn2, {}, "Unchanged fleet must NOT re-inject on subsequent turns");

      // Switch per-chat target to `fi` -> re-injects updated target line
      fs.writeFileSync(path.join(tmp, "rudex_ssh_chat_targets.json"), JSON.stringify({
        version: 1,
        targets: { "conv-1": { target: "fi", updatedAt: Date.now() } },
      }), "utf8");
      const turn3 = runHook({ hookEventName: "PreInvocation", conversationId: "conv-1", initialNumSteps: 4 });
      assert.ok(turn3.injectSteps[0].systemMessage.systemMessage.includes("Active chat target: fi"));

      // Disable fleet -> emits single OFF marker & clears flag
      cfg.enabled = false;
      fs.writeFileSync(path.join(tmp, "rudex_ssh_config.json"), JSON.stringify(cfg), "utf8");
      const turnOff = runHook({ hookEventName: "PreInvocation", conversationId: "conv-1", initialNumSteps: 6 });
      assert.ok(turnOff.injectSteps[0].systemMessage.systemMessage.includes("[Rudex Multi-VPS Fleet: OFF]"));
      assert.equal(fs.existsSync(path.join(tmp, "agy_studio_ssh_fleet.flag")), false);

      // 3) PreToolUse policy: disabled fleet denied; readonly chat allows ssh_hosts(list) & ssh_file(read) but blocks ssh_exec / ssh_file(edit)
      fs.writeFileSync(path.join(tmp, "agy_studio_tool_policy.flag"), "1\n", "utf8");
      const denyDisabled = runHook({
        hookEventName: "PreToolUse",
        conversationId: "conv-1",
        toolCall: { name: "call_mcp_tool", args: { ServerName: "rudex_ssh", ToolName: "ssh_exec", Arguments: { host: "ru", command: "ls" } } },
      }, ["--event=PreToolUse"]);
      assert.equal(denyDisabled.decision, "deny");

      cfg.enabled = true;
      fs.writeFileSync(path.join(tmp, "rudex_ssh_config.json"), JSON.stringify(cfg), "utf8");
      fs.writeFileSync(path.join(tmp, "agy_studio_chats.json"), JSON.stringify({
        chats: { "conv-ro": { agentProfile: { enabled: true, safetyMode: "readonly" } } },
      }), "utf8");

      const allowRead = runHook({
        hookEventName: "PreToolUse",
        conversationId: "conv-ro",
        toolCall: { name: "call_mcp_tool", args: { ServerName: "rudex_ssh", ToolName: "ssh_file", Arguments: { action: "read", host: "ru", path: "/opt/bot/bot.py" } } },
      }, ["--event=PreToolUse"]);
      assert.equal(allowRead.decision, "allow");

      const allowHosts = runHook({
        hookEventName: "PreToolUse",
        conversationId: "conv-ro",
        toolCall: { name: "call_mcp_tool", args: { ServerName: "rudex_ssh", ToolName: "ssh_hosts", Arguments: { action: "status" } } },
      }, ["--event=PreToolUse"]);
      assert.equal(allowHosts.decision, "allow");

      const denyEdit = runHook({
        hookEventName: "PreToolUse",
        conversationId: "conv-ro",
        toolCall: { name: "call_mcp_tool", args: { ServerName: "rudex_ssh", ToolName: "ssh_file", Arguments: { action: "edit", host: "ru", path: "/opt/bot/bot.py" } } },
      }, ["--event=PreToolUse"]);
      assert.equal(denyEdit.decision, "deny");

      const denyExec = runHook({
        hookEventName: "PreToolUse",
        conversationId: "conv-ro",
        toolCall: { name: "call_mcp_tool", args: { ServerName: "rudex_ssh", ToolName: "ssh_exec", Arguments: { host: "ru", command: "ls" } } },
      }, ["--event=PreToolUse"]);
      assert.equal(denyExec.decision, "deny");

      // 4) Installer buildPluginMcpConfig compatibility + coexistence + i18nMain runtime sync
      const bothWin = installer.buildPluginMcpConfig("C:\\Users\\ivan\\.gemini\\config\\plugins\\rudex", { platform: "win32", pcEnabled: true, sshEnabled: true, skipExistsCheck: true });
      assert.ok(bothWin.mcpServers.pc && bothWin.mcpServers.ssh);
      const onlySshMac = installer.buildPluginMcpConfig("/Users/ivan/.gemini/config/plugins/rudex", { platform: "darwin", pcEnabled: false, sshEnabled: true, skipExistsCheck: true });
      assert.equal(onlySshMac.mcpServers.pc, undefined);
      assert.equal(onlySshMac.mcpServers.ssh.command, "/bin/sh");
      assert.ok(onlySshMac.mcpServers.ssh.args[0].endsWith("ssh-runner.sh"));
      assert.equal(installer.buildPluginMcpConfig("C:\\x", { platform: "win32", pcEnabled: false, skipExistsCheck: true }), null);

      // i18nMain runtime sync writes rudex_ssh_config.json + agy_studio_ssh_fleet.flag and tracks per-chat target
      const savedS = i18nMain.saveStudioSettings({
        sshFleet: {
          enabled: true,
          hosts: [
            { id: "ru", label: "RU", badge: "RU", sshHost: "vps-ru", attached: true },
            { id: "fi", label: "FI", badge: "FI", sshHost: "vps-fi", attached: true },
          ],
        },
      });
      assert.equal(savedS.sshFleet.enabled, true);
      assert.equal(savedS.sshFleet.hosts.length, 2);
      assert.equal(fs.existsSync(path.join(i18nMainTmpDir, "rudex_ssh_config.json")), true);
      assert.equal(fs.existsSync(path.join(i18nMainTmpDir, "agy_studio_ssh_fleet.flag")), true);
      assert.equal(i18nMain.setSshChatTarget("chat-abc", "fi", savedS), "fi");
      assert.equal(i18nMain.getSshChatTarget("chat-abc"), "fi");
      assert.equal(i18nMain.setSshChatTarget("chat-abc", "nonexistent", savedS), "auto");
      i18nMain.saveStudioSettings({ sshFleet: Object.assign({}, savedS.sshFleet, { enabled: false }) });
      assert.equal(fs.existsSync(path.join(i18nMainTmpDir, "agy_studio_ssh_fleet.flag")), false);

      // 5) UI rendering + XSS escaping + chat dock zero-noise when off
      assert.equal(typeof v5Core.rv5NormalizeSshFleet, "function");
      const tabHtml = v5Ui.rv5RenderSshFleetTabHtml({
        isRu: true,
        sshFleet: {
          enabled: true,
          hosts: [{ id: "ru", label: "<script>alert(1)</script>", badge: "RU", sshHost: "vps-ru", role: "<img onerror=x>", aliases: ["ру"], attached: true, readOnly: true }],
        },
        sshUi: {
          status: { ok: true, sshVersion: "OpenSSH_9.5p2" },
          probes: { ru: { ok: false, error: "<svg onload=alert(2)>" } },
        },
      });
      assert.equal(tabHtml.includes("<script>"), false, "Must escape XSS in host label");
      assert.equal(tabHtml.includes("<img onerror"), false, "Must escape XSS in host role");
      assert.equal(tabHtml.includes("<svg onload"), false, "Must escape XSS in probe error");
      assert.ok(tabHtml.includes("Подключено: 1 VPS"));

      const dockOff = v5Ui.rv5BuildChatDockHtml({ isRu: true, popoverOpen: true, sshFleetInfo: null });
      assert.equal(dockOff.includes("ssh-set-chat-target"), false, "Chat dock must show 0 VPS UI when disabled");
      const dockOn = v5Ui.rv5BuildChatDockHtml({
        isRu: true,
        popoverOpen: true,
        sshFleetInfo: {
          enabled: true,
          activeTarget: "fi",
          hosts: [
            { id: "ru", label: "RU Main", badge: "RU", readOnly: false },
            { id: "fi", label: "Финка", badge: "FI", readOnly: false },
            { id: "de", label: "Германия", badge: "DE", readOnly: true },
          ],
        },
      });
      assert.ok(dockOn.includes("VPS (3)"));
      assert.ok(dockOn.includes('data-val="fi"'));
      assert.ok(dockOn.includes(">RO<"));
      assert.equal(dockOn.includes("rx-ssh-pill"), false, "Composer SSH pill must be OFF by default (no clutter in existing chats)");

      // Inside Tools popover, enabled fleet with 0 hosts still shows compact '+ Добавить' entry
      const dockEmptyTools = v5Ui.rv5BuildChatDockHtml({
        isRu: true,
        popoverOpen: true,
        sshFleetInfo: { enabled: true, showComposerBar: false, hosts: [], allHosts: [] },
      });
      assert.ok(dockEmptyTools.includes("ssh-open-add-modal"), "Tools popover should show '+ Добавить' when fleet enabled with 0 hosts");

      // Auto-detected open SSH window banner renders in Studio tab
      const tabAutoHtml = v5Ui.rv5RenderSshFleetTabHtml({
        isRu: true,
        sshFleet: { enabled: true, hosts: [] },
        sshUi: {
          discovered: {
            openWindows: ["198.51.100.1"],
            recentHosts: [{ sshHost: "198.51.100.1", suggestedBadge: "VPS", isOpenWindow: true }],
            hosts: [],
          },
        },
      });
      assert.ok(tabAutoHtml.includes("Открыто SSH-окно"));
      assert.ok(tabAutoHtml.includes("198.51.100.1"));
      assert.ok(tabAutoHtml.includes("ssh-quick-attach"));

      // Quick SSH popover (when explicitly opted in via showComposerBar: true) shows recent hosts & escapes XSS
      const sshPop = v5Ui.rv5BuildChatDockHtml({
        isRu: true,
        sshPopoverOpen: true,
        sshFleetInfo: {
          enabled: true,
          showComposerBar: true,
          activeTarget: "auto",
          hosts: [],
          allHosts: [],
          recentHosts: [{ sshHost: "198.51.100.1", suggestedBadge: "VPS" }, { sshHost: "<script>xss</script>" }],
          configHosts: [{ sshHost: "vps-fi", hostName: "203.0.113.5", user: "root", suggestedBadge: "FI" }],
        },
      });
      assert.ok(sshPop.includes("rx-ssh-pill"));
      assert.ok(sshPop.includes("rx-ssh-popover"));
      assert.ok(sshPop.includes("Поиск хостов"));
      assert.ok(sshPop.includes("198.51.100.1"));
      assert.ok(sshPop.includes("ssh-quick-attach"));
      assert.ok(sshPop.includes("ssh-open-native-window"));
      assert.ok(sshPop.includes("Подключиться к SSH-хосту"));
      assert.equal(sshPop.includes("<script>xss"), false, "Must escape XSS in recent SSH hosts");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("preserves split-chunk Cyrillic UTF-8, bounds huge streams in O(N), queues FIFO per host, and never double-executes dropped writes", async () => {
    // 1) BoundedStreamCapture: 1-byte-at-a-time split UTF-8 (Cyrillic + 4-byte emoji + split sentinel!)
    const msg = "Привет, мульти-VPS! Финляндия 🚀 Германия\nВторая строка без перевода";
    const tok = "deadbeef01234567";
    const fullWire = Buffer.from(`${msg}\n__RUDEX_Z_${tok}__:0\n`, "utf8");
    const cap = new sshMod.BoundedStreamCapture({ maxBytes: 4096, sentinelPrefix: `__RUDEX_Z_${tok}__`, hasExitCode: true });
    for (let i = 0; i < fullWire.length; i += 1) {
      cap.push(fullWire.subarray(i, i + 1));
    }
    assert.equal(cap.done, true);
    const fin = cap.finish();
    assert.equal(fin.exitCode, 0);
    assert.equal(fin.truncated, false);
    assert.equal(fin.text, msg);
    const capRem = new sshMod.BoundedStreamCapture({ maxBytes: 4096, sentinelPrefix: `__RUDEX_Z_${tok}__`, hasExitCode: true });
    capRem.push(Buffer.from(`hi\n__RUDEX_Z_${tok}__:0\nextra`, "utf8"));
    assert.equal(capRem.done, true);
    assert.equal(capRem.remainder, "extra");

    // 2) BoundedStreamCapture: >2 MiB stream stays tightly capped in memory & O(N) fast
    const capBig = new sshMod.BoundedStreamCapture({ maxBytes: 8192, sentinelPrefix: "__END__", hasExitCode: true });
    const t0 = Date.now();
    capBig.push(Buffer.from("START_SENTINEL\n", "utf8"));
    const chunk64k = Buffer.from("А".repeat(32768), "utf8"); // 64 KiB Cyrillic per chunk
    for (let i = 0; i < 40; i += 1) capBig.push(chunk64k); // ~2.56 MiB total
    capBig.push(Buffer.from("\nFINAL_TAIL\n__END__:7\n", "utf8"));
    const elapsedMs = Date.now() - t0;
    assert.equal(capBig.done, true);
    const finBig = capBig.finish();
    assert.equal(finBig.exitCode, 7);
    assert.equal(finBig.truncated, true);
    assert.ok(finBig.totalBytes > 2500000);
    assert.ok(Buffer.byteLength(finBig.text, "utf8") < 10000);
    assert.ok(finBig.text.startsWith("START_SENTINEL\n"));
    assert.ok(finBig.text.endsWith("FINAL_TAIL"));
    assert.equal(finBig.text.includes("\uFFFD"), false, "Must never leave broken UTF-8 replacement chars");
    assert.ok(elapsedMs < 1500, `BoundedStreamCapture must be O(N) fast, took ${elapsedMs}ms`);

    // 3) Per-host FIFO wait queue: 3 quick burst calls reuse ONE warm worker (0 cold #2 spawn, 0 oneshot!)
    const mockFast = createVirtualFleetSpawn({ delayMs: 25 });
    const engQueue = sshMod.createSshEngine({
      staticConfig: { enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "vps-ru", attached: true }] },
      spawnFn: mockFast.spawnFn,
      poolWaitGraceMs: 250,
      poolOverflowWaitMs: 600,
    });
    try {
      await engQueue.executeTool("ssh_exec", { host: "ru", command: "echo warm" });
      assert.equal(mockFast.spawnCounts["vps-ru"], 1);
      const burst = await Promise.all([
        engQueue.executeTool("ssh_exec", { host: "ru", command: "echo b1" }),
        engQueue.executeTool("ssh_exec", { host: "ru", command: "echo b2" }),
        engQueue.executeTool("ssh_exec", { host: "ru", command: "echo b3" }),
      ]);
      assert.ok(burst.every((r) => r.ok && r.transport === "pool"));
      assert.equal(mockFast.spawnCounts["vps-ru"], 1, "FIFO queue must serve quick bursts on the single warm worker without spawning extras or oneshot!");
    } finally {
      engQueue.destroy();
    }

    // 4) Smart reconnect: read-only retries cleanly on fresh pooled worker; mutating inflight drop refuses double-exec!
    let dropNextExec = false;
    let spawnCount = 0;
    let mutatingExecs = 0;
    const flakySpawn = () => {
      spawnCount += 1;
      const proc = new EventEmitter();
      proc.stdin = new PassThrough();
      proc.stdout = new PassThrough();
      proc.stderr = new PassThrough();
      proc.exitCode = null;
      proc.killed = false;
      proc.kill = () => {
        if (proc.killed) return;
        proc.killed = true;
        proc.exitCode = -1;
        proc.emit("close", -1);
      };
      let buf = "";
      proc.stdin.on("data", (c) => {
        buf += c.toString("utf8");
        const hs = /(__RUDEX_HS_[a-f0-9]+__)/.exec(buf);
        if (hs && buf.includes("\n")) {
          buf = buf.slice(buf.indexOf("\n") + 1);
          setImmediate(() => proc.stdout.write(`\n${hs[1]}:Linux:x86_64:root:flaky:-d:1:1:100\n`));
          return;
        }
        const rq = /^_rx_rq ([a-f0-9]+) '([^']*)'\n/.exec(buf);
        if (rq) {
          buf = buf.slice(rq[0].length);
          const tok = rq[1];
          const cmd = rq[2];
          if (cmd.includes("touch /tmp/once")) mutatingExecs += 1;
          if (dropNextExec) {
            dropNextExec = false;
            setImmediate(() => {
              proc.exitCode = 255;
              proc.stderr.write("Connection reset by peer\n");
              proc.emit("close", 255);
            });
            return;
          }
          setImmediate(() => {
            proc.stdout.write(`ok:${cmd}\n__RUDEX_Z_${tok}__:0\n`);
            proc.stderr.write(`\n__RUDEX_E_${tok}__\n`);
          });
        }
      });
      return proc;
    };
    const engFlaky = sshMod.createSshEngine({
      staticConfig: { enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "flaky", attached: true }] },
      spawnFn: flakySpawn,
    });
    try {
      const w0 = await engFlaky.executeTool("ssh_exec", { host: "ru", command: "uptime" });
      assert.equal(w0.ok, true);
      assert.equal(spawnCount, 1);

      // Read-only drop -> auto-reconnects to fresh pooled worker!
      dropNextExec = true;
      const roRetry = await engFlaky.executeTool("ssh_exec", { host: "ru", command: "uptime" });
      assert.equal(roRetry.ok, true);
      assert.equal(roRetry.transport, "pool");
      assert.equal(roRetry.reconnected, true);
      assert.equal(spawnCount, 2);

      // Mutating command dropped AFTER stdin write -> must NOT auto-retry (avoid duplicate side effect!)
      dropNextExec = true;
      const mutDrop = await engFlaky.executeTool("ssh_exec", { host: "ru", command: "touch /tmp/once" });
      assert.equal(mutDrop.ok, false);
      assert.equal(mutDrop.error, "SSH_DISCONNECTED_INFLIGHT");
      assert.equal(mutatingExecs, 1, "Mutating command MUST NOT be double-executed after inflight drop!");
    } finally {
      engFlaky.destroy();
    }

    // 5) Test-isolation sanity: i18nMain loaded via loadI18nMainStubbed never touches real ~/.gemini/config/plugins/rudex
    const realMcp = path.join(os.homedir(), ".gemini", "config", "plugins", "rudex", "mcp_config.json");
    const beforeRaw = fs.existsSync(realMcp) ? fs.readFileSync(realMcp, "utf8") : null;
    const isoTmp = mkTmp("rudex-ssh-iso-");
    try {
      const isoMod = loadI18nMainStubbed(isoTmp);
      isoMod.saveStudioSettings({ sshFleet: { enabled: false, hosts: [] } });
      const afterRaw = fs.existsSync(realMcp) ? fs.readFileSync(realMcp, "utf8") : null;
      assert.equal(afterRaw, beforeRaw, "Tests MUST NEVER mutate live ~/.gemini/config/plugins/rudex/mcp_config.json!");
    } finally {
      fs.rmSync(isoTmp, { recursive: true, force: true });
    }
  });

  it("covers verifier regression matrix: retry double-exec, overflow/stderr caps, EPIPE listeners, 3/4-byte UTF-8, lifecycle leaks & guards", async () => {
    const mkFakeProc = () => {
      const p = new EventEmitter();
      p.stdin = new PassThrough();
      p.stdout = new PassThrough();
      p.stderr = new PassThrough();
      p.exitCode = null;
      p.killed = false;
      p.kill = () => {
        if (p.killed) return;
        p.killed = true;
        p.exitCode = -1;
        try { p.stdout.end(); } catch {}
        try { p.stderr.end(); } catch {}
        p.emit("close", -1);
      };
      return p;
    };

    // 1) Bug #1: Attempt #1 drops beforeWrite (during handshake), retry #2 drops AFTER stdin write -> MUST NOT fall through to oneshot!
    let execs1 = 0;
    let attempts1 = 0;
    const retrySpawn = (_bin, args) => {
      attempts1 += 1;
      const attempt = attempts1;
      const p = mkFakeProc();
      let buf = "";
      p.stdin.on("data", (c) => {
        buf += c.toString("utf8");
        const hs = /(__RUDEX_HS_[a-f0-9]+__)/.exec(buf);
        if (hs && buf.includes("\n")) {
          buf = buf.slice(buf.indexOf("\n") + 1);
          if (attempt === 1) {
            setImmediate(() => { p.exitCode = 255; p.emit("close", 255); });
          } else {
            setImmediate(() => p.stdout.write(`\n${hs[1]}:Linux:x86_64:root:h:-d:1:1:100\n`));
          }
          return;
        }
        if (/^_rx_rq /.test(buf) || buf.startsWith("(\n") || args[args.length - 1] !== "sh -s") {
          execs1 += 1;
          setImmediate(() => { p.exitCode = 255; p.emit("close", 255); });
        }
      });
      return p;
    };
    const eng1 = sshMod.createSshEngine({
      staticConfig: { enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h", attached: true }] },
      spawnFn: retrySpawn,
    });
    try {
      const rMut = await eng1.executeTool("ssh_exec", { host: "ru", command: "touch /tmp/once" });
      assert.equal(rMut.ok, false);
      assert.equal(rMut.error, "SSH_DISCONNECTED_INFLIGHT");
      assert.equal(execs1, 1, "Mutating command MUST execute at most once (no 3rd oneshot fallback!)");
      assert.equal(attempts1, 2);

      // Same check for writeRemoteFileBytes retry #2 inflight drop
      attempts1 = 0;
      execs1 = 0;
      const rWr = await eng1.executeTool("ssh_file", { action: "write", host: "ru", path: "/tmp/x.txt", content: "hi" });
      assert.equal(rWr.ok, false);
      assert.equal(rWr.error, "SSH_DISCONNECTED_INFLIGHT");
      assert.equal(execs1, 1);
    } finally {
      eng1.destroy();
    }

    // 1b) Retry #2 hitting CMD_TIMEOUT also must NOT fall through to oneshot
    let attemptsTo = 0;
    let execsTo = 0;
    const toSpawn = () => {
      attemptsTo += 1;
      const a = attemptsTo;
      const p = mkFakeProc();
      let buf = "";
      p.stdin.on("data", (c) => {
        buf += c.toString("utf8");
        const hs = /(__RUDEX_HS_[a-f0-9]+__)/.exec(buf);
        if (hs && buf.includes("\n")) {
          buf = buf.slice(buf.indexOf("\n") + 1);
          if (a === 1) setImmediate(() => { p.exitCode = 255; p.emit("close", 255); });
          else setImmediate(() => p.stdout.write(`\n${hs[1]}:Linux:x86_64:root:h:-d:1:1:100\n`));
          return;
        }
        if (buf.startsWith("_rx_rq ")) { execsTo += 1; buf = ""; } // hang until timeout
      });
      return p;
    };
    const engTo = sshMod.createSshEngine({
      staticConfig: { enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h", attached: true }] },
      spawnFn: toSpawn,
    });
    try {
      const rt = await engTo.executeTool("ssh_exec", { host: "ru", command: "touch /tmp/hang", timeout_ms: 500 });
      assert.equal(rt.ok, false);
      assert.equal(rt.error, "CMD_TIMEOUT");
      assert.equal(execsTo, 1);
      assert.equal(attemptsTo, 2);
    } finally {
      engTo.destroy();
    }

    // 2) Bug #2 extreme batch stream overflow (>1 MiB): missing sentinels get outputLostToOverflow=true (NOT skipped=true) & no head bleed!
    const overBatchSpawn = () => {
      const p = mkFakeProc();
      let buf = "";
      p.stdin.on("data", (c) => {
        buf += c.toString("utf8");
        const hs = /(__RUDEX_HS_[a-f0-9]+__)/.exec(buf);
        if (hs && buf.includes("\n")) {
          buf = buf.slice(buf.indexOf("\n") + 1);
          setImmediate(() => p.stdout.write(`\n${hs[1]}:Linux:x86_64:root:h:-d:1:1:100\n`));
          return;
        }
        const rq = /^_rx_r[qb] ([a-f0-9]+) /.exec(buf);
        if (rq && buf.includes("\n")) {
          const btokM = /__RXBO_([a-f0-9]+)_0__/.exec(buf);
          const tok = rq[1];
          const btok = btokM ? btokM[1] : "";
          buf = "";
          setImmediate(() => {
            p.stdout.write("CMD0_HEAD_" + "A".repeat(750 * 1024) + `\n__RXBO_${btok}_0__:0\n__RXBS_${btok}_1__\nMID\n__RXBO_${btok}_1__:0\n__RXBS_${btok}_2__\n` + "B".repeat(750 * 1024) + "_CMD2_TAIL" + `\n__RXBO_${btok}_2__:0\n\n__RUDEX_Z_${tok}__:0\n`);
            p.stderr.write(`\n__RXBE_${btok}_0__\n__RXES_${btok}_1__\n\n__RXBE_${btok}_1__\n__RXES_${btok}_2__\n\n__RXBE_${btok}_2__\n\n__RUDEX_E_${tok}__\n`);
          });
        }
      });
      return p;
    };
    const engOB = sshMod.createSshEngine({
      staticConfig: { enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h", attached: true }] },
      spawnFn: overBatchSpawn,
    });
    try {
      const ob = await engOB.executeTool("ssh_exec", { host: "ru", commands: ["c0", "c1", "c2"] });
      assert.equal(ob.ok, false);
      assert.equal(ob.truncated, true);
      assert.equal(ob.commands[0].skipped, false);
      assert.equal(ob.commands[0].outputLostToOverflow, true);
      assert.equal(ob.commands[1].skipped, false);
      assert.equal(ob.commands[1].outputLostToOverflow, true);
      assert.equal(ob.commands[2].stdout.includes("CMD0_HEAD_"), false, "cmd2 must NEVER merge cmd0 head on overflow");
      assert.ok(ob.commands[2].stdout.includes("_CMD2_TAIL"));
    } finally {
      engOB.destroy();
    }

    // 3) Bug #3 & #4: oneshot 1.2 MiB overflow truncated to <=9KB + exact total_bytes; stderr-only overflow doesn't misreport total_bytes=3; stdin EPIPE listeners present!
    let stdinErrorCounts = [];
    const capSpawn = (_bin, args) => {
      const p = mkFakeProc();
      const isPool = args[args.length - 1] === "sh -s";
      setImmediate(() => {
        stdinErrorCounts.push(p.stdin.listenerCount("error"));
        p.stdin.emit("error", Object.assign(new Error("EPIPE"), { code: "EPIPE" }));
      });
      if (!isPool || args.includes("BIG_OS")) {
        // oneshot
      }
      let buf = "";
      p.stdin.on("data", (c) => { buf += c.toString("utf8"); });
      p.stdin.on("end", () => {
        if (buf.includes("BIG_1200K")) {
          p.stdout.end(Buffer.alloc(1200 * 1024, 0x58));
          p.stderr.end();
          p.exitCode = 0;
          p.emit("close", 0);
        }
      });
      if (isPool) {
        p.stdin.on("data", () => {
          const hs = /(__RUDEX_HS_[a-f0-9]+__)/.exec(buf);
          if (hs && buf.includes("\n")) {
            buf = buf.slice(buf.indexOf("\n") + 1);
            setImmediate(() => p.stdout.write(`\n${hs[1]}:Linux:x86_64:root:h:-d:1:1:100\n`));
            return;
          }
          const rq = /^_rx_rq ([a-f0-9]+) ([\s\S]+)\n$/.exec(buf);
          if (rq) {
            const tok = rq[1];
            const body = rq[2];
            buf = "";
            if (body.includes("ERR_20K")) {
              setImmediate(() => {
                p.stdout.write(`ok\n\n__RUDEX_Z_${tok}__:0\n`);
                p.stderr.write(`${"E".repeat(20000)}\n__RUDEX_E_${tok}__\n`);
              });
            } else if (body.includes("BIG_TASK")) {
              setImmediate(() => {
                p.stdout.write(`${"T".repeat(12000)}\n__RUDEX_Z_${tok}__:0\n`);
                p.stderr.write(`\n__RUDEX_E_${tok}__\n`);
              });
            } else if (body.includes("__RX_META__")) {
              setImmediate(() => {
                if (body.includes("badgz")) {
                  p.stdout.write(`__RX_META__:10::gz\n${Buffer.from("not-valid-gzip").toString("base64")}\n__RUDEX_Z_${tok}__:0\n`);
                } else {
                  p.stdout.write(`GARBAGE_NO_HEADER\n__RUDEX_Z_${tok}__:0\n`);
                }
                p.stderr.write(`\n__RUDEX_E_${tok}__\n`);
              });
            }
          }
        });
      }
      return p;
    };
    const eng3 = sshMod.createSshEngine({
      staticConfig: { enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h", attached: true }] },
      spawnFn: capSpawn,
    });
    try {
      const osBig = await eng3.executeTool("ssh_exec", { host: "ru", command: "BIG_1200K", transport: "oneshot" });
      assert.equal(osBig.ok, true);
      assert.equal(osBig.truncated, true);
      assert.ok(Buffer.byteLength(osBig.stdout, "utf8") < 9200, "oneshot 1.2MiB must be truncated below ~9.2KB, got " + osBig.stdout.length);
      assert.equal(osBig.total_bytes, 1200 * 1024);

      const errOnly = await eng3.executeTool("ssh_exec", { host: "ru", command: "ERR_20K" });
      assert.equal(errOnly.ok, true);
      assert.equal(errOnly.stdout, "ok\n");
      assert.equal(errOnly.truncated, true);
      assert.equal(errOnly.total_bytes, undefined, "Stderr-only overflow must NOT report stdout total_bytes=3");
      assert.equal(errOnly.total_stderr_bytes, 20000);

      // tasks[] implicit budget keeps truncHint!
      const tHint = await eng3.executeTool("ssh_exec", { tasks: [{ id: "t1", host: "ru", command: "BIG_TASK" }, { id: "t2", host: "ru", command: "BIG_TASK" }] });
      assert.equal(tHint.results[0].truncated, true);
      assert.ok(tHint.results[0].hint && tHint.results[0].hint.includes("max_output_bytes"), "tasks[] default cap must emit truncHint");

      // Corrupt gzip and malformed metadata return structured READ_FAILED instead of throwing!
      const badGz = await eng3.executeTool("ssh_file", { action: "read", host: "ru", path: "/tmp/badgz" });
      assert.equal(badGz.ok, false);
      assert.equal(badGz.error, "READ_FAILED");
      const badHdr = await eng3.executeTool("ssh_file", { action: "read", host: "ru", path: "/tmp/badhdr" });
      assert.equal(badHdr.ok, false);
      assert.equal(badHdr.error, "READ_FAILED");

      assert.ok(stdinErrorCounts.length >= 2 && stdinErrorCounts.every((n) => n >= 1), "Every spawned ssh proc.stdin must have an error listener");
    } finally {
      eng3.destroy();
    }

    // 4) Bug #5: 2-byte (·, Я), 3-byte (—, 中) & 4-byte (🚀) UTF-8 truncation & surrogate-pair boundary across every offset + hysteresis perf
    for (const ch of ["·", "Я", "—", "中", "🚀"]) {
      const sample = `A${ch.repeat(200)}Z`;
      for (let pad = 0; pad < 4; pad += 1) {
        const s = "x".repeat(pad) + sample;
        const ts = sshMod.truncateSmart(s, 320 + pad);
        assert.equal(ts.truncated, true);
        assert.equal(ts.text.includes("\uFFFD"), false, `truncateSmart emitted U+FFFD for ${ch} pad=${pad}`);

        const cap = new sshMod.BoundedStreamCapture({ maxBytes: 320 + pad, sentinelPrefix: "__Z__", hasExitCode: true });
        cap.push(Buffer.from(`${s}\n__Z__:0\n`, "utf8"));
        const fin = cap.finish();
        assert.equal(fin.truncated, true);
        assert.equal(fin.text.includes("\uFFFD"), false, `BoundedStreamCapture emitted U+FFFD for ${ch} pad=${pad}`);
        assert.equal(fin.totalBytes, Buffer.byteLength(s, "utf8"), `Exact totalBytes mismatch for ${ch} pad=${pad}`);
      }
    }
    // Surrogate-pair exact boundary in pending slice (🚀 = 2 UTF-16 code units, 4 UTF-8 bytes)
    for (let pad = 0; pad < 4; pad += 1) {
      const body = "a".repeat(pad) + "🚀".repeat(80);
      const expectedBytes = Buffer.byteLength(body, "utf8");
      const cap = new sshMod.BoundedStreamCapture({ maxBytes: 4096, sentinelPrefix: "__SENTINEL_1234__", hasExitCode: true });
      for (let i = 0; i < body.length; i += 7) {
        cap.push(body.slice(i, i + 7));
      }
      cap.push("\n__SENTINEL_1234__:0\n");
      const fin = cap.finish();
      assert.equal(fin.totalBytes, expectedBytes, `Surrogate cut inflated totalBytes at pad=${pad}`);
      assert.equal(fin.text, body);
      assert.equal(fin.text.includes("\uFFFD"), false);
    }
    // Amortized O(N) hysteresis: 4000 x 50B chunks at 512 KiB tail cap
    const capHyst = new sshMod.BoundedStreamCapture({ maxBytes: 512 * 1024, sentinelPrefix: "__Z__", hasExitCode: true });
    const tH0 = Date.now();
    capHyst.push(Buffer.alloc(600 * 1024, 0x61));
    const tiny50 = Buffer.alloc(50, 0x62);
    for (let i = 0; i < 4000; i += 1) capHyst.push(tiny50);
    capHyst.push(Buffer.from("\n__Z__:0\n"));
    assert.ok(Date.now() - tH0 < 200, "Hysteresis tail trimming must be amortized O(N) fast");

    // 5) Bug #6: destroy() while waiter queued spawns 0 zombie workers; stale busy worker is closed on release & destroy!
    let lifeSpawns = 0;
    let lifeKilled = 0;
    const lifeSpawn = () => {
      lifeSpawns += 1;
      const p = mkFakeProc();
      const origKill = p.kill;
      p.kill = () => { if (!p.killed) lifeKilled += 1; origKill(); };
      let buf = "";
      p.stdin.on("data", (c) => {
        buf += c.toString("utf8");
        const hs = /(__RUDEX_HS_[a-f0-9]+__)/.exec(buf);
        if (hs && buf.includes("\n")) {
          buf = buf.slice(buf.indexOf("\n") + 1);
          setImmediate(() => p.stdout.write(`\n${hs[1]}:Linux:x86_64:root:h:-d:1:1:100\n`));
          return;
        }
        const rq = /^_rx_rq ([a-f0-9]+) '([^']*)'\n/.exec(buf);
        if (rq) {
          buf = buf.slice(rq[0].length);
          setTimeout(() => {
            if (!p.killed) {
              p.stdout.write(`ok\n__RUDEX_Z_${rq[1]}__:0\n`);
              p.stderr.write(`\n__RUDEX_E_${rq[1]}__\n`);
            }
          }, 120);
        }
      });
      return p;
    };
    const engLife = sshMod.createSshEngine({
      staticConfig: { enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h", attached: true }] },
      spawnFn: lifeSpawn,
      poolWaitGraceMs: 500,
    });
    const p1 = engLife.executeTool("ssh_exec", { host: "ru", command: "uptime" });
    const p2 = engLife.executeTool("ssh_exec", { host: "ru", command: "uptime" });
    await new Promise((r) => setTimeout(r, 25));
    const spawnsBeforeDestroy = lifeSpawns;
    engLife.destroy();
    await Promise.allSettled([p1, p2]);
    assert.equal(lifeSpawns, spawnsBeforeDestroy, "destroy() MUST NOT spawn zombie replacement workers for queued waiters!");
    assert.equal(lifeKilled, lifeSpawns, "All spawned workers must be killed on destroy()");

    // Detached busy worker after hostSignature change closes cleanly
    const cfgTmp = mkTmp("rudex-ssh-sig-");
    const sigCfgPath = path.join(cfgTmp, "rudex_ssh_config.json");
    fs.writeFileSync(sigCfgPath, JSON.stringify({ enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h1", attached: true }] }));
    lifeSpawns = 0;
    lifeKilled = 0;
    const engSig = sshMod.createSshEngine({ configPath: sigCfgPath, spawnFn: lifeSpawn, poolWaitGraceMs: 500 });
    try {
      const slowOld = engSig.executeTool("ssh_exec", { host: "ru", command: "uptime" });
      await new Promise((r) => setTimeout(r, 20));
      fs.writeFileSync(sigCfgPath, JSON.stringify({ enabled: true, persistentPool: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h2", attached: true }] }));
      fs.utimesSync(sigCfgPath, new Date(Date.now() + 5000), new Date(Date.now() + 5000));
      const newCall = engSig.executeTool("ssh_exec", { host: "ru", command: "uptime" });
      await Promise.all([slowOld, newCall]);
      assert.equal(lifeSpawns, 2);
      assert.equal(lifeKilled, 1, "Retired busy worker with old hostSignature must be closed on release!");
    } finally {
      engSig.destroy();
      assert.equal(lifeKilled, 2, "Both workers must be closed after destroy()");
      fs.rmSync(cfgTmp, { recursive: true, force: true });
    }

    // 6) Multiline / control-flow / command-substitution security guards
    assert.equal(sshMod.checkDangerousCommand("echo hi\nrm -rf /").blocked, true);
    assert.equal(sshMod.checkDangerousCommand("if true; then rm -rf /; fi").blocked, true);
    assert.equal(sshMod.checkDangerousCommand("echo $(rm -rf /)").blocked, true);
    assert.equal(sshMod.checkReadOnlyCommand("echo hi\ntouch /tmp/x").allowed, false);
    assert.equal(sshMod.checkReadOnlyCommand("if true; then touch /tmp/x; fi").allowed, false);
    assert.equal(sshMod.checkReadOnlyCommand("echo $(touch /tmp/x)").allowed, false);
    assert.equal(sshMod.checkReadOnlyCommand('echo "val=$(touch /tmp/x)"').allowed, false);
    assert.equal(sshMod.checkReadOnlyCommand('echo "cost $5 > $3"').allowed, true);

    // 7) Transfer timeout returns structured { ok: false, error: "CMD_TIMEOUT" } instead of throwing
    const hangTxSpawn = () => mkFakeProc();
    const engTx = sshMod.createSshEngine({
      staticConfig: {
        enabled: true,
        persistentPool: false,
        hosts: [
          { id: "ru", label: "RU", badge: "RU", sshHost: "h1", attached: true },
          { id: "fi", label: "FI", badge: "FI", sshHost: "h2", attached: true },
        ],
      },
      spawnFn: hangTxSpawn,
    });
    const txTmp = mkTmp("rudex-ssh-txto-");
    try {
      const f = path.join(txTmp, "a.txt");
      fs.writeFileSync(f, "hello");
      // Direct oneshot writeRemoteFileBytes timeout returns structured error
      const wrTo = await engTx.executeTool("ssh_file", { action: "write", host: "ru", path: "/tmp/a.txt", content: "hi", timeout_ms: 1000 });
      assert.equal(wrTo.ok, false);
      assert.equal(wrTo.error, "CMD_TIMEOUT");
      // Local->vps stdin listener verified on hanging proc too
      let localTxListeners = 0;
      const engTx2 = sshMod.createSshEngine({
        staticConfig: { enabled: true, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h1", attached: true }] },
        spawnFn: () => {
          const p = mkFakeProc();
          setImmediate(() => {
            localTxListeners = p.stdin.listenerCount("error");
            p.stdin.emit("error", Object.assign(new Error("EPIPE"), { code: "EPIPE" }));
            p.exitCode = 1;
            p.emit("close", 1);
          });
          return p;
        },
      });
      const txFail = await engTx2.executeTool("ssh_transfer", { from_host: "local", from_path: f, to_host: "ru", to_path: "/tmp/a.txt", compress: true });
      assert.equal(txFail.ok, false);
      assert.ok(localTxListeners >= 1, "local->vps transfer must attach proc.stdin error listener");
      engTx2.destroy();
    } finally {
      engTx.destroy();
      fs.rmSync(txTmp, { recursive: true, force: true });
    }
  });

  it("handles cross-OS SSH fixes (Windows OpenSSH fallback, BusyBox grep, POSIX -pid kill, single-line sh -c, SUN_LEN, ControlMaster exit, BSD tools) and script EOL/sh -n", async () => {
    const repoRoot = path.resolve(__dirname, "..");
    const mkProc = (pid = 43210) => {
      const p = new EventEmitter();
      p.pid = pid;
      p.stdin = new PassThrough();
      p.stdout = new PassThrough();
      p.stderr = new PassThrough();
      p.exitCode = null;
      p.killed = false;
      p.unref = () => {};
      p.kill = () => {
        if (p.killed) return;
        p.killed = true;
        p.exitCode = -1;
      };
      return p;
    };

    // 1) Windows OpenSSH remote (no POSIX sh): rawCommand fallback + NON_POSIX_REMOTE for batch & ssh_file
    assert.equal(sshMod.isNonPosixHandshakeFailure("'sh' is not recognized as an internal or external command", 1), true);
    assert.equal(sshMod.isNonPosixHandshakeFailure("The term 'sh' is not recognized as the name of a cmdlet", 1), true);
    assert.equal(sshMod.isNonPosixHandshakeFailure("Permission denied (publickey).", 255), false);
    assert.equal(sshMod.isNonPosixHandshakeFailure("Permission denied (publickey).", 1), false);
    assert.equal(sshMod.isNonPosixHandshakeFailure("sh: not found", 127), true);

    const winRemoteCalls = [];
    const winRemoteSpawn = (_bin, args) => {
      const remoteCmd = args[args.length - 1];
      winRemoteCalls.push(remoteCmd);
      const p = mkProc();
      setImmediate(() => {
        if (remoteCmd === "sh -s") {
          p.stderr.write("'sh' is not recognized as an internal or external command,\r\noperable program or batch file.\r\n");
          p.exitCode = 1;
          p.emit("close", 1);
        } else {
          p.stdout.write(`WIN_OUT:${remoteCmd}\r\n`);
          p.exitCode = 0;
          p.emit("close", 0);
        }
      });
      return p;
    };
    const engWin = sshMod.createSshEngine({
      staticConfig: {
        enabled: true,
        persistentPool: true,
        hosts: [
          { id: "win1", label: "Win1", badge: "WIN", sshHost: "win-box", attached: true },
          { id: "win2", label: "Win2", badge: "WIN2", sshHost: "win-box2", attached: true },
        ],
      },
      spawnFn: winRemoteSpawn,
      disableAutoWarmup: true,
    });
    try {
      const r1 = await engWin.executeTool("ssh_exec", { host: "win1", command: "whoami" });
      assert.equal(r1.ok, true);
      assert.ok(r1.stdout.includes("WIN_OUT:whoami"));
      assert.deepEqual(winRemoteCalls, ["sh -s", "whoami"]);

      // Second call skips sh -s completely and goes straight to raw command
      const r2 = await engWin.executeTool("ssh_exec", { host: "win1", command: "hostname" });
      assert.equal(r2.ok, true);
      assert.ok(r2.stdout.includes("WIN_OUT:hostname"));
      assert.deepEqual(winRemoteCalls, ["sh -s", "whoami", "hostname"]);

      // Batch & ssh_file on known non-POSIX host return NON_POSIX_REMOTE without spawning sh -s
      const rb = await engWin.executeTool("ssh_exec", { host: "win1", commands: ["whoami", "hostname"] });
      assert.equal(rb.ok, false);
      assert.equal(rb.error, "NON_POSIX_REMOTE");
      const rf = await engWin.executeTool("ssh_file", { action: "list", host: "win1", path: "C:\\Users" });
      assert.equal(rf.ok, false);
      assert.equal(rf.error, "NON_POSIX_REMOTE");
      // Explicit cwd, env, or shell:"bash" on non-POSIX host must refuse with NON_POSIX_REMOTE (never silently drop!)
      const rCwd = await engWin.executeTool("ssh_exec", { host: "win1", command: "dir", cwd: "C:\\secret_dir" });
      assert.equal(rCwd.ok, false);
      assert.equal(rCwd.error, "NON_POSIX_REMOTE");
      const rEnv = await engWin.executeTool("ssh_exec", { host: "win1", command: "echo %FOO%", env: { FOO: "bar" } });
      assert.equal(rEnv.ok, false);
      assert.equal(rEnv.error, "NON_POSIX_REMOTE");
      const rBash = await engWin.executeTool("ssh_exec", { host: "win1", command: "echo ok", shell: "bash" });
      assert.equal(rBash.ok, false);
      assert.equal(rBash.error, "NON_POSIX_REMOTE");
      assert.equal(winRemoteCalls.length, 3);

      // First-ever call being ssh_file(list) on unseen Windows OpenSSH host returns NON_POSIX_REMOTE cleanly (no throw!)
      const rfFirst = await engWin.executeTool("ssh_file", { action: "list", host: "win2", path: "C:\\" });
      assert.equal(rfFirst.ok, false);
      assert.equal(rfFirst.error, "NON_POSIX_REMOTE");
    } finally {
      engWin.destroy();
    }

    // 1b) Windows OpenSSH with persistentPool: false (oneshot mode) also detects missing sh & refuses cwd/env
    const winOsCalls = [];
    const engWinOs = sshMod.createSshEngine({
      staticConfig: {
        enabled: true,
        persistentPool: false,
        hosts: [
          { id: "wos1", label: "WOS1", badge: "WOS1", sshHost: "wos-box1", attached: true },
          { id: "wos2", label: "WOS2", badge: "WOS2", sshHost: "wos-box2", attached: true },
        ],
      },
      spawnFn: (_bin, args) => {
        const rc = args[args.length - 1];
        winOsCalls.push(rc);
        const p = mkProc();
        p.stdin.resume();
        setImmediate(() => {
          if (rc === "sh -s") {
            p.stderr.write("'sh' is not recognized as an internal or external command\r\n");
            p.exitCode = 1;
            p.emit("close", 1);
          } else {
            p.stdout.write(`WOS_OK:${rc}\r\n`);
            p.exitCode = 0;
            p.emit("close", 0);
          }
        });
        return p;
      },
      disableAutoWarmup: true,
    });
    try {
      const o1 = await engWinOs.executeTool("ssh_exec", { host: "wos1", command: "whoami" });
      assert.equal(o1.ok, true);
      assert.ok(o1.stdout.includes("WOS_OK:whoami"));
      assert.deepEqual(winOsCalls, ["sh -s", "whoami"]);
      const o2 = await engWinOs.executeTool("ssh_exec", { host: "wos1", command: "ver" });
      assert.equal(o2.ok, true);
      assert.deepEqual(winOsCalls, ["sh -s", "whoami", "ver"]);
      // First-ever call with explicit cwd must NOT execute raw command without cwd!
      const oCwd = await engWinOs.executeTool("ssh_exec", { host: "wos2", command: "dir", cwd: "C:\\secret" });
      assert.equal(oCwd.ok, false);
      assert.equal(oCwd.error, "NON_POSIX_REMOTE");
      assert.deepEqual(winOsCalls, ["sh -s", "whoami", "ver", "sh -s"]);
    } finally {
      engWinOs.destroy();
    }

    // 2) POSIX detached:true + -pid SIGTERM + unref'd SIGKILL escalation on timeout
    const killLog = [];
    const spawnOptsLog = [];
    const engPosixKill = sshMod.createSshEngine({
      platform: "linux",
      disableControlMaster: true,
      disableAutoWarmup: true,
      staticConfig: { enabled: true, persistentPool: false, hosts: [{ id: "lnx", label: "L", badge: "L", sshHost: "lnx1", attached: true }] },
      sigkillDelayMs: 60,
      killFn: (pid, sig) => { killLog.push([pid, sig]); },
      spawnFn: (_bin, _args, sOpts) => {
        spawnOptsLog.push(sOpts);
        return mkProc(55123);
      },
    });
    try {
      const rTo = await engPosixKill.executeTool("ssh_exec", { host: "lnx", command: "sleep 30", timeout_ms: 500 });
      assert.equal(rTo.ok, false);
      assert.equal(rTo.error, "CMD_TIMEOUT");
      assert.equal(spawnOptsLog[0].detached, true, "POSIX ssh spawn must set detached: true");
      assert.deepEqual(killLog[0], [-55123, "SIGTERM"], "POSIX timeout must kill negative PGID first");
      await new Promise((res) => setTimeout(res, 110));
      assert.ok(killLog.some(([p, s]) => p === -55123 && s === "SIGKILL"), "POSIX timeout must escalate to SIGKILL");
    } finally {
      engPosixKill.destroy();
    }
    // Fallback to positive pid if negative PGID kill throws ESRCH
    const fbKills = [];
    sshMod.killSpawnedTree({ pid: 777, kill() {} }, {
      platform: "darwin",
      killFn: (pid, sig) => {
        if (pid < 0) throw new Error("ESRCH");
        fbKills.push([pid, sig]);
      },
    });
    assert.deepEqual(fbKills, [[777, "SIGTERM"]]);

    // 3) Single-line sh -c for csh/tcsh/fish on one-shot write & transfer + backslash b64 wrapper
    const oneShotCmds = [];
    const engSl = sshMod.createSshEngine({
      platform: "win32",
      disableAutoWarmup: true,
      staticConfig: {
        enabled: true,
        persistentPool: false,
        hosts: [
          { id: "a", label: "A", badge: "A", sshHost: "ha", attached: true },
          { id: "b", label: "B", badge: "B", sshHost: "hb", attached: true },
        ],
      },
      spawnFn: (_bin, args) => {
        const rc = args[args.length - 1];
        oneShotCmds.push(rc);
        const p = mkProc();
        p.stdin.resume();
        setImmediate(() => {
          if (rc.includes("__RX_WROTE__")) p.stdout.write("__RX_WROTE__:5:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824\n");
          else if (rc.includes("__RX_STAGE__")) p.stdout.write("__RX_STAGE__:5:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824:/tmp/t3.txt.rudex.tmp.abc123\n");
          else if (rc.includes("__RX_COMMIT__")) p.stdout.write("__RX_COMMIT__:OK\n");
          else if (rc.includes("__RX_TX__")) p.stdout.write("__RX_TX__:5:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824\n");
          else p.stdout.write("hello");
          p.stdout.end();
          p.exitCode = 0;
          p.emit("close", 0);
        });
        return p;
      },
    });
    const slTmp = mkTmp("rudex-ssh-sl-");
    try {
      const srcF = path.join(slTmp, "in.txt");
      const dstF = path.join(slTmp, "out.txt");
      fs.writeFileSync(srcF, "hello");
      await engSl.executeTool("ssh_file", { action: "write", host: "a", path: "/tmp/t.txt", content: "hello", backup: true, expected_sha256: "deadbeef" });
      await engSl.executeTool("ssh_transfer", { from_host: "local", from_path: srcF, to_host: "a", to_path: "/tmp/t2.txt" });
      await engSl.executeTool("ssh_transfer", { from_host: "a", from_path: "/tmp/t2.txt", to_host: "local", to_path: dstF });
      await engSl.executeTool("ssh_transfer", { from_host: "a", from_path: "/tmp/t2.txt", to_host: "b", to_path: "/tmp/t3.txt" });
      assert.ok(oneShotCmds.length >= 5);
      for (const cmd of oneShotCmds) {
        assert.equal(/[\r\n]/.test(cmd), false, `One-shot sh -c must have zero literal newlines: ${cmd.slice(0, 120)}`);
        assert.equal(cmd.includes("\\"), false, `One-shot sh -c must have zero backslashes for fish safety: ${cmd.slice(0, 120)}`);
      }
      const bsWrapped = sshMod.buildOneShotShCommand("echo 'a\\b'");
      assert.equal(bsWrapped.includes("\\"), false, "Backslash scripts must use base64 wrapper for fish safety");
      assert.ok(bsWrapped.includes("base64"));
    } finally {
      engSl.destroy();
      fs.rmSync(slTmp, { recursive: true, force: true });
    }

    // 4) ensureControlDir SUN_LEN 31-char suffix check (macOS long TMPDIR -> /tmp fallback) & ssh -O exit on disconnect
    const fakeDirs = new Set();
    const fakeSockets = new Set();
    const macFs = {
      existsSync: (p) => fakeDirs.has(p) || fakeSockets.has(p),
      mkdirSync: (p) => { fakeDirs.add(p); },
      chmodSync: () => {},
    };
    const macSpawns = [];
    const longMacTmp = "/var/folders/ab/0123456789abcdefghijklmnopqrstuvwxyz0123456/T"; // 59 B -> c-%C would be 79<=96, but m-<12>.<16> is 106>100!
    const engMac = sshMod.createSshEngine({
      platform: "darwin",
      homeDir: "/Users/dev",
      tmpDir: longMacTmp,
      fs: macFs,
      disableAutoWarmup: true,
      staticConfig: { enabled: true, persistentPool: false, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "vps-ru", user: "root", attached: true }] },
      spawnFn: (_bin, args) => {
        macSpawns.push(args);
        const cpArg = args.find((a) => typeof a === "string" && a.startsWith("ControlPath="));
        if (cpArg) fakeSockets.add(cpArg.slice("ControlPath=".length));
        const p = mkProc();
        p.stdin.resume();
        setImmediate(() => {
          p.stdout.end("ok\n");
          p.exitCode = 0;
          p.emit("close", 0);
        });
        return p;
      },
    });
    try {
      await engMac.executeTool("ssh_exec", { host: "ru", command: "echo hi" });
      const firstCp = macSpawns[0].find((a) => a.startsWith("ControlPath="));
      assert.ok(firstCp, "macOS must attach ControlPath");
      const sockPath = firstCp.slice("ControlPath=".length);
      assert.ok(sockPath.startsWith("/tmp/rxssh-"), `Long macOS TMPDIR must fall back to /tmp/rxssh-*, got ${sockPath}`);
      assert.ok(Buffer.byteLength(`${sockPath}.0123456789abcdef`, "utf8") <= 100);
      await engMac.executeTool("ssh_hosts", { action: "disconnect", host: "ru" });
      const exitCall = macSpawns.find((a) => a.includes("-O") && a.includes("exit") && a.includes(sockPath));
      assert.ok(exitCall, "disconnectHost must invoke ssh -O exit -S <controlPath> when mux socket exists");
      assert.ok(exitCall.includes("root@vps-ru"));
    } finally {
      engMac.destroy();
    }

    // 5) BSD SHA-256, LC_ALL=C sed, single-call stat, BusyBox grep fallback, oneshot base64 probe, probeSingleHost, Git ssh.exe fallback
    assert.ok(sshMod.POSIX_SHA256_EXPR.includes("sha256sum"));
    assert.ok(sshMod.POSIX_SHA256_EXPR.includes("shasum -a 256"));
    assert.ok(sshMod.POSIX_SHA256_EXPR.includes("sha256 -q"));
    assert.ok(sshMod.POSIX_SHA256_EXPR.includes("openssl dgst -sha256 -r"));

    const capturedScripts = [];
    const engCap = sshMod.createSshEngine({
      platform: "win32",
      disableAutoWarmup: true,
      staticConfig: { enabled: true, persistentPool: false, hosts: [{ id: "h", label: "H", badge: "H", sshHost: "hx", attached: true }] },
      spawnFn: () => {
        const p = mkProc();
        let s = "";
        p.stdin.on("data", (c) => { s += c.toString("utf8"); });
        p.stdin.on("end", () => {
          capturedScripts.push(s);
          if (s.includes("__RX_SLICE__")) p.stdout.write("__RX_SLICE__:10::raw\nYQ==\n");
          else if (s.includes("EXISTS=1")) p.stdout.write("EXISTS=1\nTYPE=file\nSIZE=10\nMODE=644\nMTIME=1700000000\n");
          else if (s.includes("DISK=")) p.stdout.write("OS=Darwin\nARCH=arm64\nHOST=mac\nUSER=dev\nLOAD=1 1 1\nUP=2 days\nMEM=16384 MB total\nDISK=50G/500G (10%)\n");
          else p.stdout.write("");
          p.stdout.end();
          p.exitCode = 0;
          p.emit("close", 0);
        });
        return p;
      },
    });
    try {
      await engCap.executeTool("ssh_file", { action: "read", host: "h", path: "/var/log/a.log", start_line: 2, end_line: 10 });
      await engCap.executeTool("ssh_file", { action: "stat", host: "h", path: "/etc/hosts" });
      await engCap.executeTool("ssh_file", { action: "grep", host: "h", path: "/etc/nginx", pattern: "server", glob: "*.conf" });
      await engCap.executeTool("ssh_exec", { host: "h", command: "set -o pipefail; echo ok", shell: "bash", transport: "oneshot" });
      await engCap.executeTool("ssh_hosts", { action: "ping", host: "h" });
      assert.ok(capturedScripts[0].includes("LC_ALL=C sed -n '2,11p;11q'"));
      assert.ok(capturedScripts[0].includes('tr -d " \\t\\r\\n"'));
      assert.equal((capturedScripts[1].match(/stat -c /g) || []).length, 1, "ssh_file(stat) must combine into single stat -c call");
      assert.equal((capturedScripts[1].match(/stat -f /g) || []).length, 1, "ssh_file(stat) must combine into single stat -f call");
      assert.ok(capturedScripts[2].includes("find \"$_gp\" -type f -name '*.conf' -exec grep -nE"));
      assert.ok(capturedScripts[2].includes("/dev/null {} +"));
      assert.ok(capturedScripts[3].includes("base64 -d 2>/dev/null") && capturedScripts[3].includes("_rx_bd=\"-D\""));
      assert.ok(capturedScripts[4].includes("sysctl -n hw.memsize") && capturedScripts[4].includes("df -Ph /"));
    } finally {
      engCap.destroy();
    }

    const gitSsh = "C:\\Program Files\\Git\\usr\\bin\\ssh.exe";
    const detectedGit = sshMod.detectSshBinary({
      platform: "win32",
      env: { SystemRoot: "C:\\Windows", ProgramFiles: "C:\\Program Files" },
      fs: { existsSync: (p) => p === gitSsh },
    });
    assert.equal(detectedGit, gitSsh, "Windows detectSshBinary must fall back to Git usr\\bin\\ssh.exe");

    // 6) EOL, BOM, pure-ASCII, and POSIX sh -n assertions across all owned scripts
    const crlfScripts = [
      "Install-Rudex.cmd",
      "Uninstall-Rudex.cmd",
      "install.ps1",
      "skills/rudex/ssh-engine/ssh-runner.cmd",
      "skills/rudex/scripts/hook-runner.cmd",
    ];
    for (const rel of crlfScripts) {
      const buf = fs.readFileSync(path.join(repoRoot, rel));
      assert.equal(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, false, `${rel} must not have UTF-8 BOM`);
      const txt = buf.toString("utf8");
      const stripped = txt.replace(/\r\n/g, "");
      assert.equal(stripped.includes("\n"), false, `${rel} must be strict CRLF (found bare LF)`);
      assert.equal(stripped.includes("\r"), false, `${rel} must be strict CRLF (found bare CR)`);
      for (let i = 0; i < buf.length; i += 1) {
        assert.ok(buf[i] <= 127, `${rel} must be pure ASCII (found byte 0x${buf[i].toString(16)} at ${i})`);
      }
    }

    const shCandidates = [
      "/bin/sh",
      path.join(os.homedir(), "AppData", "Local", "Programs", "MinGit", "usr", "bin", "sh.exe"),
      "C:\\Program Files\\Git\\usr\\bin\\sh.exe",
    ];
    const bashCandidates = [
      "/bin/bash",
      "/usr/bin/bash",
      path.join(os.homedir(), "AppData", "Local", "Programs", "MinGit", "usr", "bin", "bash.exe"),
      "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
    ];
    const shBin = shCandidates.find((c) => { try { return fs.existsSync(c); } catch { return false; } }) || "";
    const bashBin = bashCandidates.find((c) => { try { return fs.existsSync(c); } catch { return false; } }) || shBin;
    const lfScripts = [
      "install.sh",
      "uninstall.sh",
      "skills/rudex/ssh-engine/ssh-runner.sh",
      "skills/rudex/scripts/hook-runner.sh",
    ];
    for (const rel of lfScripts) {
      const full = path.join(repoRoot, rel);
      const buf = fs.readFileSync(full);
      assert.equal(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, false, `${rel} must not have UTF-8 BOM`);
      assert.equal(buf.includes(0x0d), false, `${rel} must be strict LF (no CR)`);
      const firstLine = buf.subarray(0, 64).toString("utf8").split("\n")[0];
      const isBash = /\bbash\b/.test(firstLine);
      const syntaxBin = isBash ? bashBin : shBin;
      if (syntaxBin) {
        const chk = cp.spawnSync(syntaxBin, ["-n", full], { encoding: "utf8", windowsHide: true });
        assert.equal(chk.status, 0, `${isBash ? "bash" : "sh"} -n failed for ${rel}: ${chk.stderr}`);
      }
    }

    // Also run sh -n on captured remote scripts (probeSingleHost, grep, slice, stat) and one-shot commands
    if (shBin) {
      for (const s of capturedScripts) {
        const chk = cp.spawnSync(shBin, ["-n"], { input: s, encoding: "utf8", windowsHide: true });
        assert.equal(chk.status, 0, `Remote script sh -n failed: ${chk.stderr}\n${s.slice(0, 200)}`);
      }
    }

    // Key cross-platform invariants in install.sh / uninstall.sh / install.ps1 / hook-runner.sh
    const uninstallSh = fs.readFileSync(path.join(repoRoot, "uninstall.sh"), "utf8");
    assert.ok(uninstallSh.includes("resolve_target_user_home()"));
    assert.ok(uninstallSh.includes("run_js_as_user()"));
    assert.ok(uninstallSh.includes("set -f"));
    assert.ok(uninstallSh.includes("[/]Contents/MacOS/Google Antigravity"));
    assert.ok(uninstallSh.includes("sleep 0.5 2>/dev/null || sleep 1"));

    const installSh = fs.readFileSync(path.join(repoRoot, "install.sh"), "utf8");
    assert.ok(installSh.includes("NFSHomeDirectory:[[:space:]]*"));
    assert.ok(installSh.includes('chown -hR "$SUDO_USER:$target_grp"'));
    assert.ok(installSh.includes("/var/lib/snapd/snap/*"));
    assert.ok(installSh.includes('run_js_as_user "$INSTALL_JS" --status'));
    assert.ok(installSh.includes('run_js_as_user "$INSTALL_JS" --dry-run'));

    const installPs1 = fs.readFileSync(path.join(repoRoot, "install.ps1"), "utf8");
    assert.equal(/Join-Path\s+\S+\s+"[^"]*\\[^"]*"/.test(installPs1), false, "install.ps1 must not hardcode backslash inside Join-Path");
    assert.ok(installPs1.includes("Google Antigravity"));
    assert.ok(installPs1.includes("Find-UsableNodeExe"));
    assert.ok(installPs1.includes("Format-WinProcessArg"));

    const hookRunnerSh = fs.readFileSync(path.join(repoRoot, "skills/rudex/scripts/hook-runner.sh"), "utf8");
    assert.ok(hookRunnerSh.includes("is_usable_node()"));
    assert.ok(hookRunnerSh.includes('printf \'%s\\n\' "$FALLBACK_JSON"'));
    assert.ok(hookRunnerSh.includes("Library/Application Support/fnm"));
    assert.equal(/\bexec\s+"\$NODE_BIN"/.test(hookRunnerSh), false, "hook-runner.sh must emit FALLBACK_JSON on non-zero exit instead of exec");

    // 7) Verifier #80 regressions: real sh probeSingleHost mem/disk fallbacks, snap readlink guard, install.sh sudo hygiene, VOLTA_HOME, and Windows .cmd ERRORLEVEL + metacharacters
    if (shBin) {
      const shEnv = Object.assign({}, process.env, {
        PATH: `${path.dirname(shBin)}${path.delimiter}${process.env.PATH || ""}`,
      });
      const probeHarness = [
        "free() { return 127; }",
        "sysctl() { [ \"$2\" = \"hw.memsize\" ] && echo 17179869184; }",
        "df() { if [ \"$1\" = \"-Ph\" ]; then return 1; fi; printf 'Filesystem Size Used Avail Use%% Mounted\\n/dev/sda1 100G 40G 60G 40%% /\\n'; }",
        capturedScripts[4].replace(/\/proc\/meminfo/g, "/nonexistent/proc/meminfo"),
      ].join("\n");
      const pr = cp.spawnSync(shBin, ["-c", probeHarness], { encoding: "utf8", env: shEnv, windowsHide: true });
      assert.equal(pr.status, 0, `probeSingleHost harness failed: ${pr.stderr}`);
      assert.ok(pr.stdout.includes("MEM=16384 MB total"), `sysctl mem fallback must run when free fails; got: ${pr.stdout}`);
      assert.ok(pr.stdout.includes("DISK=40G/100G (40%)"), `df -h fallback must run when df -Ph fails; got: ${pr.stdout}`);
    }

    for (const rel of lfScripts) {
      const src = fs.readFileSync(path.join(repoRoot, rel), "utf8");
      assert.ok(src.includes("/snap/bin/*") && src.includes('basename -- "$resolved"') && src.includes('= "snap"'), `${rel} must skip readlink -f for /snap/bin/* -> /usr/bin/snap`);
    }
    assert.equal((installSh.match(/elif \[ "\$\(id -u\)" -eq 0 \]/g) || []).length, 1, "install.sh must not have duplicate dead sudo elif branch");
    assert.ok(installSh.includes('HOME="$TARGET_USER_HOME" ANTIGRAVITY_RESOURCES_DIR="$RES_DIR" run_js "$INSTALL_JS"'), "install.sh NEEDS_SUDO=0 must pass TARGET_USER_HOME & RES_DIR");
    assert.match(installSh, /handoff_temp_to_sudo_user\n      (?:"\$\{BASH:-bash\}"|bash) "\$SOURCE_DIR\/uninstall\.sh"/, "install.sh remote --uninstall must hand off temp dir to SUDO_USER before calling uninstall.sh");
    assert.equal((installSh.match(/HOME="\$TARGET_USER_HOME" run_js "\$(?:target_install_js|INSTALL_JS)" --print-resources/g) || []).length, 2, "install.sh must pass TARGET_USER_HOME on both --print-resources sites");

    for (const rel of crlfScripts) {
      const src = fs.readFileSync(path.join(repoRoot, rel), "utf8");
      assert.ok(src.includes("VOLTA_HOME"), `${rel} must check VOLTA_HOME`);
    }
    assert.equal((installPs1.match(/\$cands \+= \(Join-RudexPath \$env:VOLTA_HOME/g) || []).length, 2, "install.ps1 must only reference $cands inside Find-UsableNodeExe");

    if (process.platform === "win32") {
      const cmdTmp = mkTmp("rudex-cmd-reg-");
      try {
        const scriptsDir = path.join(cmdTmp, "skills", "rudex", "scripts");
        fs.mkdirSync(scriptsDir, { recursive: true });
        fs.copyFileSync(path.join(repoRoot, "Install-Rudex.cmd"), path.join(cmdTmp, "Install-Rudex.cmd"));
        fs.copyFileSync(path.join(repoRoot, "Uninstall-Rudex.cmd"), path.join(cmdTmp, "Uninstall-Rudex.cmd"));
        const argvOut = path.join(cmdTmp, "argv.json");
        const stubJs = `const fs=require('fs');fs.writeFileSync(${JSON.stringify(argvOut)},JSON.stringify(process.argv.slice(2)));if(process.env.FORCE_EXIT)process.exit(Number(process.env.FORCE_EXIT));`;
        fs.writeFileSync(path.join(scriptsDir, "install.js"), stubJs);
        fs.writeFileSync(path.join(scriptsDir, "uninstall.js"), stubJs);

        const weirdVal = "C:\\Program Files (x86)\\a&b";
        // (a) Verbatim %* forwarding (CI=1, no --no-pause)
        const rVerb = cp.spawnSync("cmd.exe", ["/d", "/c", path.join(cmdTmp, "Install-Rudex.cmd"), "--dry-run", "--resources", weirdVal], {
          encoding: "utf8",
          windowsHide: true,
          env: Object.assign({}, process.env, { CI: "1" }),
        });
        assert.equal(rVerb.status, 0, `Verbatim Install-Rudex.cmd failed: ${rVerb.stdout}\n${rVerb.stderr}`);
        assert.equal(rVerb.stderr.includes("not recognized"), false, rVerb.stderr);
        assert.ok(JSON.parse(fs.readFileSync(argvOut, "utf8")).includes(weirdVal), "Verbatim forwarding must preserve C:\\Program Files (x86)\\a&b");

        // (b) Stripped PASS_ARGS forwarding (with --no-pause)
        fs.unlinkSync(argvOut);
        const rStrip = cp.spawnSync("cmd.exe", ["/d", "/c", path.join(cmdTmp, "Install-Rudex.cmd"), "--no-pause", "--dry-run", "--resources", weirdVal], {
          encoding: "utf8",
          windowsHide: true,
          env: Object.assign({}, process.env, { CI: "1" }),
        });
        assert.equal(rStrip.status, 0, `Stripped Install-Rudex.cmd failed: ${rStrip.stdout}\n${rStrip.stderr}`);
        assert.equal(rStrip.stderr.includes("not recognized"), false, rStrip.stderr);
        const parsedStrip = JSON.parse(fs.readFileSync(argvOut, "utf8"));
        assert.ok(parsedStrip.includes(weirdVal), `PASS_ARGS must preserve metacharacters; got ${JSON.stringify(parsedStrip)}`);
        assert.equal(parsedStrip.includes("--no-pause"), false, "--no-pause must be stripped from forwarded args");

        // (b2) Uninstall-Rudex.cmd exit 0, exit 42, and metacharacter forwarding (catches unescaped ')' in cmd blocks)
        fs.unlinkSync(argvOut);
        const rUn0 = cp.spawnSync("cmd.exe", ["/d", "/c", path.join(cmdTmp, "Uninstall-Rudex.cmd"), "--no-pause", "--no-restart", "--resources", weirdVal], {
          encoding: "utf8",
          windowsHide: true,
          env: Object.assign({}, process.env, { CI: "1" }),
        });
        assert.equal(rUn0.status, 0, `Uninstall-Rudex.cmd exit 0 failed: ${rUn0.stdout}\n${rUn0.stderr}`);
        assert.equal(rUn0.stderr.includes("unexpected"), false, rUn0.stderr);
        assert.ok(JSON.parse(fs.readFileSync(argvOut, "utf8")).includes(weirdVal), "Uninstall-Rudex.cmd must preserve metacharacters");

        const rUn42 = cp.spawnSync("cmd.exe", ["/d", "/c", path.join(cmdTmp, "Uninstall-Rudex.cmd"), "--no-pause", "--no-restart"], {
          encoding: "utf8",
          windowsHide: true,
          env: Object.assign({}, process.env, { CI: "1", FORCE_EXIT: "42" }),
        });
        assert.equal(rUn42.status, 42, `Uninstall-Rudex.cmd must preserve exit 42; got ${rUn42.status}: ${rUn42.stdout}\n${rUn42.stderr}`);
        assert.ok(rUn42.stdout.includes("(code 42)"), `Uninstall-Rudex.cmd must print '(code 42)'; got: ${rUn42.stdout}`);

        // (c) Electron fallback preserves non-zero ERRORLEVEL=42 (not reset by clearing ELECTRON_RUN_AS_NODE)
        const fakeLocal = path.join(cmdTmp, "local");
        const fakeEmpty = path.join(cmdTmp, "empty");
        const fakeAgyDir = path.join(fakeLocal, "Programs", "antigravity");
        fs.mkdirSync(fakeAgyDir, { recursive: true });
        fs.mkdirSync(fakeEmpty, { recursive: true });
        const fakeAgyExe = path.join(fakeAgyDir, "Antigravity.exe");
        let readyAgy = false;
        try {
          fs.linkSync(process.execPath, fakeAgyExe);
          readyAgy = true;
        } catch {
          try {
            fs.copyFileSync(process.execPath, fakeAgyExe);
            readyAgy = true;
          } catch {}
        }
        assert.equal(readyAgy, true, "Must create isolated fake Antigravity.exe for Electron fallback test");
        const cleanEnv = {
          SystemRoot: process.env.SystemRoot || "C:\\Windows",
          ComSpec: process.env.ComSpec || "C:\\Windows\\System32\\cmd.exe",
          PATH: `${process.env.SystemRoot || "C:\\Windows"}\\System32`,
          LOCALAPPDATA: fakeLocal,
          ProgramFiles: fakeEmpty,
          "ProgramFiles(x86)": fakeEmpty,
          USERPROFILE: fakeEmpty,
          CI: "1",
          FORCE_EXIT: "42",
        };
        const rElecInst = cp.spawnSync("cmd.exe", ["/d", "/c", path.join(cmdTmp, "Install-Rudex.cmd"), "--dry-run"], {
          encoding: "utf8",
          windowsHide: true,
          env: cleanEnv,
        });
        assert.equal(rElecInst.status, 42, `Install-Rudex.cmd Electron fallback must preserve exit 42; got ${rElecInst.status}: ${rElecInst.stdout}`);
        const rElecUn = cp.spawnSync("cmd.exe", ["/d", "/c", path.join(cmdTmp, "Uninstall-Rudex.cmd"), "--no-restart"], {
          encoding: "utf8",
          windowsHide: true,
          env: cleanEnv,
        });
        assert.equal(rElecUn.status, 42, `Uninstall-Rudex.cmd Electron fallback must preserve exit 42; got ${rElecUn.status}: ${rElecUn.stdout}`);
      } finally {
        fs.rmSync(cmdTmp, { recursive: true, force: true });
      }
    }
  });

  it("supports 3-mode VPS onboarding helpers (pairing command/token, key import, SSH parser, known_hosts, askpass)", async () => {
    // 1) OpenSSH version parser & additive client info fields
    assert.deepEqual(sshMod.parseOpenSshVersion("OpenSSH_for_Windows_9.5p2, LibreSSL 3.8.2"), { major: 9, minor: 5, supportsAskpassForce: true });
    assert.deepEqual(sshMod.parseOpenSshVersion("OpenSSH_8.4p1 Ubuntu-5"), { major: 8, minor: 4, supportsAskpassForce: true });
    assert.deepEqual(sshMod.parseOpenSshVersion("OpenSSH_for_Windows_8.1p1, LibreSSL 3.0.2"), { major: 8, minor: 1, supportsAskpassForce: false });
    assert.equal(sshMod.parseOpenSshVersion("not-openssh"), null);
    const cliInfo = sshMod.getSshClientInfo();
    assert.equal(typeof cliInfo.sshKeygenBin, "string");
    assert.equal(typeof cliInfo.supportsAskpassForce, "boolean");

    // 2) Quick SSH connection string parsing
    const p1 = sshMod.parseSshConnectionString("  $ ssh -p 2222 -i ~/.ssh/deploy_ed25519 -J bastion1,bastion2 deploy@vps-fi.example.com  ");
    assert.equal(p1.ok, true);
    assert.equal(p1.sshHost, "vps-fi.example.com");
    assert.equal(p1.user, "deploy");
    assert.equal(p1.port, 2222);
    assert.equal(p1.identityFile, "~/.ssh/deploy_ed25519");
    assert.equal(p1.proxyJump, "bastion1,bastion2");
    assert.equal(p1.suggestedBadge, "FI");

    const p2 = sshMod.parseSshConnectionString('ssh -p2200 -l ubuntu "198.51.100.7" -o StrictHostKeyChecking=no');
    assert.equal(p2.ok, true);
    assert.equal(p2.sshHost, "198.51.100.7");
    assert.equal(p2.user, "ubuntu");
    assert.equal(p2.port, 2200);

    const p3 = sshMod.parseSshConnectionString("ssh://root@[2001:db8::1]:2244");
    assert.equal(p3.ok, true);
    assert.equal(p3.sshHost, "2001:db8::1");
    assert.equal(p3.user, "root");
    assert.equal(p3.port, 2244);

    const p4 = sshMod.parseSshConnectionString("2001:db8::1");
    assert.equal(p4.ok, true);
    assert.equal(p4.sshHost, "2001:db8::1");
    assert.equal(p4.port, 0);
    assert.equal(p4.effectivePort, 22);

    const p5 = sshMod.parseSshConnectionString('ssh -i "C:\\Users\\Me\\my key.pem" root@203.0.113.9:2202');
    assert.equal(p5.ok, true);
    assert.equal(p5.identityFile, "C:\\Users\\Me\\my key.pem");
    assert.equal(p5.port, 2202);

    assert.equal(sshMod.parseSshConnectionString("").ok, false);
    assert.equal(sshMod.parseSshConnectionString("ssh -p 99999 root@1.2.3.4").ok, false);
    assert.equal(sshMod.parseSshConnectionString("ssh root;rm@1.2.3.4").ok, false);
    assert.equal(sshMod.parseSshConnectionString("ssh -- -oProxyCommand=evil").ok, false);

    const tmpHome = mkTmp("rudex-ssh-onb-");
    try {
      // 3) Pure-Node OpenSSH Ed25519 keygen fallback + real ssh-keygen verification (when available)
      const fallbackPair = sshMod.encodeOpenSshEd25519Keypair("unit-test");
      assert.ok(fallbackPair.privateKeyPem.startsWith("-----BEGIN OPENSSH PRIVATE KEY-----\n"));
      assert.ok(fallbackPair.publicKeyLine.startsWith("ssh-ed25519 "));
      const fbKeyPath = path.join(tmpHome, "fb_ed25519");
      fs.writeFileSync(fbKeyPath, fallbackPair.privateKeyPem, { mode: 0o600 });
      sshMod.tightenKeyFilePermissions(fbKeyPath);
      const keygenBin = sshMod.detectSshKeygenBinary();
      const kgCheck = cp.spawnSync(keygenBin, ["-y", "-P", "", "-f", fbKeyPath], { encoding: "utf8", windowsHide: true });
      if (!kgCheck.error && kgCheck.status === 0) {
        assert.equal(
          kgCheck.stdout.trim().split(/\s+/).slice(0, 2).join(" "),
          fallbackPair.publicKeyLine.split(" ").slice(0, 2).join(" ")
        );
      }

      // 4) ensureRudexSshKeypair creates once, reuses idempotently, and never exposes private bytes
      const kp1 = sshMod.ensureRudexSshKeypair({ homeDir: tmpHome });
      assert.equal(kp1.ok, true);
      assert.equal(kp1.created, true);
      assert.equal(kp1.identityFile, "~/.ssh/rudex/rudex_ed25519");
      assert.ok(kp1.fingerprint.startsWith("SHA256:"));
      assert.equal(JSON.stringify(kp1).includes("PRIVATE KEY"), false);
      const kp2 = sshMod.ensureRudexSshKeypair({ homeDir: tmpHome });
      assert.equal(kp2.ok, true);
      assert.equal(kp2.created, false);
      assert.equal(kp2.publicKey, kp1.publicKey);
      assert.equal(kp2.fingerprint, kp1.fingerprint);

      // 5) buildSshPairingCommand + real POSIX sh execution (idempotent append without trailing newline + metadata + awk branches)
      const pairCmd = sshMod.buildSshPairingCommand({ homeDir: tmpHome, nonce: "ab12cd34" });
      assert.equal(pairCmd.ok, true);
      assert.equal(pairCmd.prefix, "RDXVPS1:");
      assert.equal(pairCmd.nonce, "ab12cd34");
      assert.equal(pairCmd.command.includes("\n"), false, "Pairing command must be a single line");
      assert.ok(pairCmd.command.includes(kp1.publicKey.split(" ")[1]));
      assert.equal(pairCmd.command.includes("PRIVATE KEY"), false);

      if (REAL_POSIX_SH) {
        const fakeRemoteHome = path.join(tmpHome, "remote-home");
        fs.mkdirSync(path.join(fakeRemoteHome, ".ssh"), { recursive: true });
        const akPath = path.join(fakeRemoteHome, ".ssh", "authorized_keys");
        const existingKey = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMockExistingKeyBytes0000000000000000000000 old@host";
        fs.writeFileSync(akPath, existingKey, "utf8"); // deliberately omit trailing newline!
        const shDir = path.dirname(REAL_POSIX_SH);
        const shUsrBin = path.resolve(shDir, "..", "usr", "bin");
        const stubBin = path.join(tmpHome, "stub-bin");
        const pathParts = [stubBin];
        if (fs.existsSync(shUsrBin)) pathParts.push(shUsrBin);
        pathParts.push(shDir);
        fs.mkdirSync(stubBin, { recursive: true });
        fs.writeFileSync(path.join(stubBin, "curl"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
        fs.writeFileSync(path.join(stubBin, "wget"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
        if (process.platform === "win32" && !fs.existsSync(path.join(shDir, "chmod.exe"))) {
          fs.writeFileSync(path.join(stubBin, "chmod"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
        }
        if (process.platform === "win32" && !fs.existsSync(path.join(shDir, "base64.exe"))) {
          fs.writeFileSync(path.join(stubBin, "base64"), `#!/bin/sh\n"${toPosixPath(process.execPath)}" -e 'process.stdout.write(require("fs").readFileSync(0).toString("base64"))'\n`, { mode: 0o755 });
        }
        const shSyn = cp.spawnSync(REAL_POSIX_SH, ["-n", "-c", pairCmd.command], { encoding: "utf8", windowsHide: true });
        assert.equal(shSyn.status, 0, `Pairing command failed sh -n: ${shSyn.stderr}`);
        const baseEnvNoPath = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== "path"));
        const hostPathVal = Object.entries(process.env).filter(([k]) => k.toLowerCase() === "path").map(([, v]) => v).filter(Boolean).join(path.delimiter);
        const runPair = (extraEnv) => cp.spawnSync(REAL_POSIX_SH, ["-c", pairCmd.command], {
          encoding: "utf8",
          windowsHide: true,
          env: Object.assign({}, baseEnvNoPath, {
            PATH: pathParts.concat([hostPathVal]).filter(Boolean).join(path.delimiter),
            HOME: toPosixPath(fakeRemoteHome),
            SSH_CONNECTION: "198.51.100.5 54321 203.0.113.42 2222",
            HTTPS_PROXY: "http://127.0.0.1:9",
            https_proxy: "http://127.0.0.1:9",
            HTTP_PROXY: "http://127.0.0.1:9",
            http_proxy: "http://127.0.0.1:9",
            ALL_PROXY: "http://127.0.0.1:9",
            all_proxy: "http://127.0.0.1:9",
            NO_PROXY: "",
            no_proxy: "",
          }, extraEnv || {}),
        });
        const rPair1 = runPair();
        assert.equal(rPair1.status, 0, `Pairing command failed: ${rPair1.stderr}`);
        assert.ok(rPair1.stdout.includes("RDXVPS1:"), `Missing RDXVPS1 token in stdout: ${rPair1.stdout}`);
        const rPair2 = runPair();
        assert.equal(rPair2.status, 0, `Pairing command 2nd run failed: ${rPair2.stderr}`);
        const akLines = fs.readFileSync(akPath, "utf8").trim().split(/\r?\n/);
        assert.equal(akLines.length, 2, "Pairing command must add trailing newline and avoid duplicate authorized_keys entries");
        assert.equal(akLines[0], existingKey);
        assert.equal(akLines[1], kp1.publicKey);

        const decodedLive = sshMod.parseSshPairingToken(rPair1.stdout, { expectedNonce: "ab12cd34" });
        assert.equal(decodedLive.ok, true, `Failed to decode live pairing token: ${decodedLive.message}`);
        assert.equal(decodedLive.sshHost, "203.0.113.42");
        assert.equal(decodedLive.port, 2222);
        assert.equal(decodedLive.nonce, "ab12cd34");
        assert.ok(decodedLive.user.length > 0);

        // Verify sshd -T & ip -4 route get awk extraction when SSH_CONNECTION is unset
        fs.writeFileSync(path.join(stubBin, "sshd"), "#!/bin/sh\necho 'port 2299'\n", { mode: 0o755 });
        fs.writeFileSync(path.join(stubBin, "ip"), "#!/bin/sh\necho '1.1.1.1 via 10.0.0.1 dev eth0 src 198.51.100.88 uid 0'\n", { mode: 0o755 });
        const rPair3 = runPair({ SSH_CONNECTION: "" });
        assert.equal(rPair3.status, 0, rPair3.stderr);
        const decodedFallback = sshMod.parseSshPairingToken(rPair3.stdout, { expectedNonce: "ab12cd34" });
        assert.equal(decodedFallback.ok, true, decodedFallback.message);
        assert.equal(decodedFallback.port, 2299);
        assert.equal(decodedFallback.sshHost, "198.51.100.88");
      }

      // 6) parseSshPairingToken edge cases (wrapping, ANSI escapes, noisy full console copy, validation errors)
      const hostKeyA = fallbackPair.publicKeyLine.split(" ").slice(0, 2).join(" ");
      const hostKeyAFp = sshMod.computePublicKeyFingerprint(hostKeyA);
      const hostKeyB = kp1.publicKey.split(" ").slice(0, 2).join(" ");
      const makeTok = (obj) => "RDXVPS1:" + Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");

      const validTok = makeTok({ v: 1, u: "deploy", h: "203.0.113.55", p: 2222, n: "finland-prod", o: "Ubuntu 24.04.1 LTS", hk: hostKeyA, fp: hostKeyAFp, c: "deadbeef" });
      const wrapped = [
        "root@finland-prod:~# printf '\\nRDXVPS1:%s\\n' \"$t\"",
        "\x1b[32m" + validTok.slice(0, 40) + "\x1b[0m",
        "  " + validTok.slice(40, 88) + "\r",
        "\u200B" + validTok.slice(88, 136),
        validTok.slice(136),
        "root@finland-prod:~# ",
      ].join("\n");
      const parsedWrapped = sshMod.parseSshPairingToken(wrapped, { expectedNonce: "deadbeef" });
      assert.equal(parsedWrapped.ok, true, parsedWrapped.message);
      assert.equal(parsedWrapped.user, "deploy");
      assert.equal(parsedWrapped.sshHost, "203.0.113.55");
      assert.equal(parsedWrapped.port, 2222);
      assert.equal(parsedWrapped.hostname, "finland-prod");
      assert.equal(parsedWrapped.suggestedBadge, "FI");
      assert.equal(parsedWrapped.hostKey, hostKeyA);
      assert.equal(parsedWrapped.hostKeyFingerprint, hostKeyAFp);
      assert.equal(parsedWrapped.needsHost, false);

      assert.equal(sshMod.parseSshPairingToken(validTok, { expectedNonce: "wrong999" }).error, "PAIRING_NONCE_MISMATCH");
      assert.equal(sshMod.parseSshPairingToken(makeTok({ v: 1, u: "root", h: "", p: 22 })).needsHost, true);
      assert.equal(sshMod.parseSshPairingToken(makeTok({ v: 2, u: "root", h: "1.2.3.4" })).error, "UNSUPPORTED_TOKEN_VERSION");
      assert.equal(sshMod.parseSshPairingToken(makeTok({ v: 1, u: "root", h: "-oProxyCommand=evil" })).error, "INVALID_TOKEN_FIELD");
      assert.equal(sshMod.parseSshPairingToken(makeTok({ v: 1, u: "root;id", h: "1.2.3.4" })).error, "INVALID_TOKEN_FIELD");
      assert.equal(sshMod.parseSshPairingToken(makeTok({ v: 1, u: "root", h: "1.2.3.4", p: 70000 })).error, "INVALID_TOKEN_FIELD");
      assert.equal(sshMod.parseSshPairingToken(makeTok({ v: 1, u: "root", h: "1.2.3.4", hk: "@cert-authority * ssh-ed25519 AAAA" })).error, "INVALID_TOKEN_FIELD");
      assert.equal(sshMod.parseSshPairingToken(makeTok({ v: 1, u: "root", h: "1.2.3.4", hk: hostKeyA, fp: "SHA256:" + "A".repeat(43) })).error, "HOST_KEY_FINGERPRINT_MISMATCH");
      assert.equal(sshMod.parseSshPairingToken(fallbackPair.privateKeyPem).error, "WRONG_INPUT_PRIVATE_KEY");
      assert.equal(sshMod.parseSshPairingToken("RDXVPS1:not-valid-json!!!").error, "TOKEN_DECODE_FAILED");
      assert.equal(sshMod.parseSshPairingToken("hello world").error, "TOKEN_NOT_FOUND");

      // 7) recordKnownHostEntry idempotency, conflict refusal, and safe replaceMismatch (splitting comma list)
      const khPath = path.join(tmpHome, ".ssh", "known_hosts");
      fs.writeFileSync(khPath, `[203.0.113.55]:2222,sibling.example ${hostKeyA}\n`, "utf8");
      const khSame = sshMod.recordKnownHostEntry("203.0.113.55", 2222, hostKeyA, { knownHostsPath: khPath });
      assert.equal(khSame.ok, true);
      assert.equal(khSame.status, "already_present");
      const khConflict = sshMod.recordKnownHostEntry("203.0.113.55", 2222, hostKeyB, { knownHostsPath: khPath });
      assert.equal(khConflict.ok, false);
      assert.equal(khConflict.error, "HOST_KEY_CONFLICT");
      assert.equal(khConflict.existingFingerprint, hostKeyAFp);
      const khRep = sshMod.recordKnownHostEntry("203.0.113.55", 2222, hostKeyB, { knownHostsPath: khPath, replaceMismatch: true });
      assert.equal(khRep.ok, true);
      assert.equal(khRep.status, "replaced");
      const khText = fs.readFileSync(khPath, "utf8");
      assert.ok(khText.includes(`sibling.example ${hostKeyA}`), "Sibling host sharing known_hosts line must be preserved");
      assert.ok(khText.includes(`[203.0.113.55]:2222 ${hostKeyB}`));

      // 8) saveImportedPrivateKey normalization (collapsed single-line base64, missing EOL) & rejections
      const collapsedPem = fallbackPair.privateKeyPem.replace(/\n/g, "  ").trim();
      const impOk = sshMod.saveImportedPrivateKey(collapsedPem, { homeDir: tmpHome, hostHint: "de-main" });
      assert.equal(impOk.ok, true, impOk.message);
      assert.equal(impOk.encrypted, false);
      assert.ok(impOk.identityFile.startsWith("~/.ssh/rudex/key-de-main-"));
      assert.equal(JSON.stringify(impOk).includes("PRIVATE KEY-----"), false);
      const savedDisk = fs.readFileSync(impOk.privateKeyPath, "utf8");
      assert.ok(savedDisk.endsWith("\n-----END OPENSSH PRIVATE KEY-----\n"));

      const encFakePem = "-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,0123456789ABCDEF0123456789ABCDEF\n\n" + "A".repeat(64) + "\n-----END RSA PRIVATE KEY-----\n";
      const impEnc = sshMod.saveImportedPrivateKey(encFakePem, { homeDir: tmpHome, skipVerify: true });
      assert.equal(impEnc.ok, true);
      assert.equal(impEnc.encrypted, true);
      assert.ok(impEnc.warning && impEnc.warning.includes("ssh-agent"));

      assert.equal(sshMod.saveImportedPrivateKey(kp1.publicKey, { homeDir: tmpHome }).error, "PUBLIC_KEY_NOT_PRIVATE");
      assert.equal(sshMod.saveImportedPrivateKey("PuTTY-User-Key-File-3: ssh-ed25519\n", { homeDir: tmpHome }).error, "PPK_FORMAT_UNSUPPORTED");
      assert.equal(sshMod.saveImportedPrivateKey("-----BEGIN OPENSSH PRIVATE KEY-----\nnot base64 $$$$ " + "!".repeat(40) + "\n-----END OPENSSH PRIVATE KEY-----", { homeDir: tmpHome }).error, "INVALID_PRIVATE_KEY");
      assert.equal(sshMod.saveImportedPrivateKey("x".repeat(70000), { homeDir: tmpHome }).error, "KEY_TOO_LARGE");

      // 9) createAskpassContext (never writes secret to disk, preserves metacharacters, rejects yes/no/passphrase prompts)
      const trickySecret = "p@ss&word|100%^!<>()'";
      const apWinOpts = { platform: "win32", nodeExecPath: process.execPath, env: Object.assign({}, process.env, { SSH_AUTH_SOCK: "/tmp/fake" }) };
      if (process.platform !== "win32") {
        apWinOpts.skipAcl = true;
        apWinOpts.spawnSyncFn = () => ({ status: 0, stdout: "", stderr: "" });
      }
      const apWin = sshMod.createAskpassContext(trickySecret, apWinOpts);
      try {
        assert.equal(apWin.env.SSH_AUTH_SOCK, undefined);
        assert.equal(apWin.env.SSH_ASKPASS_REQUIRE, "force");
        for (const f of fs.readdirSync(apWin.dir)) {
          const content = fs.readFileSync(path.join(apWin.dir, f), "utf8");
          assert.equal(content.includes(trickySecret), false, `Askpass file ${f} must never store password on disk`);
        }
        if (process.platform === "win32") {
          const okOut = cp.spawnSync("cmd.exe", ["/d", "/c", apWin.scriptPath, "root@1.2.3.4's password: "], { encoding: "utf8", env: apWin.env, windowsHide: true });
          assert.equal(okOut.status, 0, okOut.stderr);
          assert.equal(okOut.stdout, `${trickySecret}\n`);
          for (const badPrompt of [
            "Are you sure you want to continue connecting (yes/no/[fingerprint])?",
            "Enter passphrase for key '/home/u/.ssh/id_ed25519':",
          ]) {
            const rejOut = cp.spawnSync("cmd.exe", ["/d", "/c", apWin.scriptPath, badPrompt], { encoding: "utf8", env: apWin.env, windowsHide: true });
            assert.notEqual(rejOut.status, 0, `Askpass must reject prompt: ${badPrompt}`);
            assert.equal(rejOut.stdout, "");
          }
        }
      } finally {
        apWin.cleanup();
      }
      assert.equal(fs.existsSync(apWin.dir), false, "Askpass temp directory must be deleted on cleanup");
      assert.equal(apWin.env.RUDEX_SSH_ASKPASS_SECRET, undefined);

      const apPosix = sshMod.createAskpassContext(trickySecret, { platform: "linux", env: { PATH: process.env.PATH || "", SSH_AUTH_SOCK: "/tmp/sock" } });
      try {
        assert.equal(fs.readFileSync(apPosix.scriptPath, "utf8").includes(trickySecret), false);
        if (REAL_POSIX_SH) {
          const okSh = cp.spawnSync(REAL_POSIX_SH, [toPosixPath(apPosix.scriptPath), "root@1.2.3.4's password: "], { encoding: "utf8", env: apPosix.env, windowsHide: true });
          assert.equal(okSh.status, 0, okSh.stderr);
          assert.equal(okSh.stdout, `${trickySecret}\n`);
          const rejSh = cp.spawnSync(REAL_POSIX_SH, [toPosixPath(apPosix.scriptPath), "The authenticity of host can't be established (yes/no)"], { encoding: "utf8", env: apPosix.env, windowsHide: true });
          assert.notEqual(rejSh.status, 0);
          assert.equal(rejSh.stdout, "");
        }
      } finally {
        apPosix.cleanup();
      }

      // 10) bootstrapSshKeyWithPassword + secret scrubbing + askpass temp cleanup + verify-only mode
      const seenAskpassDirs = [];
      const seenArgvs = [];
      const makeBootSpawn = (behavior) => (_bin, args, spawnOpts) => {
        seenArgvs.push(args.slice());
        if (spawnOpts && spawnOpts.env && spawnOpts.env.SSH_ASKPASS) {
          seenAskpassDirs.push(path.dirname(spawnOpts.env.SSH_ASKPASS));
        }
        const proc = new EventEmitter();
        proc.stdin = new PassThrough();
        proc.stdout = new PassThrough();
        proc.stderr = new PassThrough();
        proc.kill = () => {};
        const isBatch = args.includes("BatchMode=yes");
        setImmediate(() => {
          if (!isBatch && behavior === "auth-fail") {
            proc.stderr.end(`Permission denied (echoed ${trickySecret})\n`);
            proc.stdout.end();
            proc.emit("close", 255);
            return;
          }
          if (!isBatch) {
            proc.stdout.end("__RX_BOOT_OK__\nOS=Debian 12\nHOST=ru-edge\nUSER=root\n");
            proc.stderr.end();
            proc.emit("close", 0);
            return;
          }
          if (behavior === "pubkey-fail") {
            proc.stderr.end("Permission denied (publickey).\n");
            proc.stdout.end();
            proc.emit("close", 255);
            return;
          }
          proc.stdout.end("OS=Debian 12\nARCH=x86_64\nHOST=ru-edge\nUSER=root\nLOAD=0.1 0.1 0.1\nUP=1d\nMEM=100/1024 MB (10%)\nDISK=2G/20G (10%)\n");
          proc.stderr.end();
          proc.emit("close", 0);
        });
        return proc;
      };

      const bootOk = await sshMod.bootstrapSshKeyWithPassword(
        { host: "198.51.100.12", port: 2222, user: "root", password: trickySecret },
        { homeDir: tmpHome, spawnFn: makeBootSpawn("ok"), sshBin: "mock-ssh", supportsAskpassForce: true }
      );
      assert.equal(bootOk.ok, true, bootOk.message);
      assert.equal(bootOk.mode, "key-bootstrap");
      assert.equal(bootOk.keyInstalled, true);
      assert.equal(bootOk.host.identityFile, "~/.ssh/rudex/rudex_ed25519");
      assert.equal(bootOk.host.badge, "RU");
      assert.equal(seenArgvs[0].includes("BatchMode=no"), true);
      assert.equal(seenArgvs[0].includes("PubkeyAuthentication=no"), true);
      assert.equal(seenArgvs[0].includes("ControlMaster=no"), true);
      assert.equal(seenArgvs[0].join(" ").includes(trickySecret), false, "Password must never appear in ssh argv");
      assert.equal(fs.existsSync(seenAskpassDirs[0]), false, "Askpass dir must be wiped immediately after bootstrap");

      const bootFail = await sshMod.bootstrapSshKeyWithPassword(
        { host: "198.51.100.12", password: trickySecret },
        { homeDir: tmpHome, spawnFn: makeBootSpawn("auth-fail"), sshBin: "mock-ssh", supportsAskpassForce: true }
      );
      assert.equal(bootFail.ok, false);
      assert.equal(bootFail.error, "PASSWORD_AUTH_FAILED");
      assert.equal(JSON.stringify(bootFail).includes(trickySecret), false);

      const bootPubFail = await sshMod.bootstrapSshKeyWithPassword(
        { host: "198.51.100.12", password: trickySecret },
        { homeDir: tmpHome, spawnFn: makeBootSpawn("pubkey-fail"), sshBin: "mock-ssh", supportsAskpassForce: true }
      );
      assert.equal(bootPubFail.ok, false);
      assert.equal(bootPubFail.error, "PUBKEY_VERIFY_FAILED");

      const bootVerifyOnly = await sshMod.bootstrapSshKeyWithPassword(
        { host: "198.51.100.12", password: trickySecret, installKey: false },
        { homeDir: tmpHome, spawnFn: makeBootSpawn("ok"), sshBin: "mock-ssh", supportsAskpassForce: true }
      );
      assert.equal(bootVerifyOnly.ok, true);
      assert.equal(bootVerifyOnly.mode, "password-verify");
      assert.equal(bootVerifyOnly.keyInstalled, false);
      assert.ok(bootVerifyOnly.warning);

      // 11) completeSshPairing & onboardWithKey orphan-key cleanup on failed probe
      const pairDone = await sshMod.completeSshPairing(
        { token: makeTok({ v: 1, u: "deploy", h: "203.0.113.77", p: 2222, n: "nl-app", hk: hostKeyA, c: "aa11" }), expectedNonce: "aa11" },
        { homeDir: tmpHome, spawnFn: makeBootSpawn("ok"), sshBin: "mock-ssh" }
      );
      assert.equal(pairDone.ok, true, pairDone.message);
      assert.equal(pairDone.host.sshHost, "203.0.113.77");
      assert.equal(pairDone.host.badge, "NL");
      assert.equal(pairDone.knownHost.status, "added");

      const rudexDir = path.join(tmpHome, ".ssh", "rudex");
      const beforeKeys = new Set(fs.readdirSync(rudexDir));
      const keyFail = await sshMod.onboardWithKey(
        { connectionString: "ssh -p 2222 deploy@203.0.113.88", privateKey: fallbackPair.privateKeyPem },
        { homeDir: tmpHome, spawnFn: makeBootSpawn("pubkey-fail"), sshBin: "mock-ssh" }
      );
      assert.equal(keyFail.ok, false);
      assert.equal(keyFail.error, "PROBE_FAILED");
      assert.deepEqual(new Set(fs.readdirSync(rudexDir)), beforeKeys, "Freshly imported key must be removed when probe fails");
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("covers audit fixes: truncated key redaction, duplicate sshHost ambiguity, structured ssh_file errors, ControlPath key rotation, and vps->local CMD_TIMEOUT", async () => {
    // Truncated unclosed private key, Bearer header, sshpass -p, and askpass env var
    const red = sshMod.redactSecrets("Authorization: Bearer eyJhbGciOi.secret.tok sshpass -p 'myPass99' RUDEX_SSH_ASKPASS_SECRET=rawpw\n-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAtruncated");
    assert.equal(red.includes("secret.tok"), false);
    assert.equal(red.includes("myPass99"), false);
    assert.equal(red.includes("rawpw"), false);
    assert.equal(red.includes("b3BlbnNzaC1rZXktdjE"), false);

    // Duplicate exact sshHost returns AMBIGUOUS_HOST instead of falling through
    const dup = sshMod.resolveHostQuery([
      { id: "a", label: "Alpha", badge: "A", sshHost: "10.0.0.1", attached: true },
      { id: "b", label: "Beta", badge: "B", sshHost: "10.0.0.1", attached: true },
    ], "10.0.0.1");
    assert.equal(dup.ok, false);
    assert.equal(dup.error, "AMBIGUOUS_HOST");

    // ssh_file(list/stat/mkdir) return structured error instead of rejecting when exec fails
    const tmp = mkTmp("rudex-ssh-audit-");
    const cfgPath = path.join(tmp, "rudex_ssh_config.json");
    fs.writeFileSync(cfgPath, JSON.stringify({
      enabled: true,
      persistentPool: false,
      hosts: [{ id: "srv", label: "Srv", badge: "SRV", sshHost: "10.0.0.9", identityFile: "~/.ssh/key_a", attached: true }],
    }), "utf8");
    const seenControlPaths = [];
    const hangOrFailSpawn = (mode) => (_bin, args) => {
      const cpArg = args.find((a) => typeof a === "string" && a.startsWith("ControlPath="));
      if (cpArg) seenControlPaths.push(cpArg);
      const proc = new EventEmitter();
      proc.stdin = new PassThrough();
      proc.stdout = new PassThrough();
      proc.stderr = new PassThrough();
      proc.kill = () => {};
      if (mode === "fail") {
        setImmediate(() => {
          proc.stderr.end("Permission denied (publickey).\n");
          proc.stdout.end();
          proc.emit("close", 255);
        });
      }
      return proc;
    };
    const engFail = sshMod.createSshEngine({
      configPath: cfgPath,
      spawnFn: hangOrFailSpawn("fail"),
      sshBin: "mock-ssh",
      platform: "linux",
      homeDir: tmp,
      tmpDir: "/tmp",
    });
    try {
      const lr = await engFail.executeTool("ssh_file", { action: "list", host: "srv", path: "/etc" });
      assert.equal(lr.ok, false);
      assert.equal(lr.host, "srv");
      assert.ok(lr.message.includes("AUTH_FAILED"));

      // Rotate identityFile -> ControlPath slug must change on POSIX
      fs.writeFileSync(cfgPath, JSON.stringify({
        enabled: true,
        persistentPool: false,
        hosts: [{ id: "srv", label: "Srv", badge: "SRV", sshHost: "10.0.0.9", identityFile: "~/.ssh/key_b", attached: true }],
      }), "utf8");
      const future = new Date(Date.now() + 5000);
      fs.utimesSync(cfgPath, future, future);
      await engFail.executeTool("ssh_file", { action: "stat", host: "srv", path: "/etc" });
      assert.ok(seenControlPaths.length >= 2 && seenControlPaths[0] !== seenControlPaths[1], `ControlPath must rotate when identityFile changes: ${JSON.stringify(seenControlPaths)}`);
    } finally {
      engFail.destroy();
    }

    // vps->local transfer timeout reports CMD_TIMEOUT cleanly
    const engTimeout = sshMod.createSshEngine({
      configPath: cfgPath,
      spawnFn: hangOrFailSpawn("hang"),
      sshBin: "mock-ssh",
      platform: "win32",
      homeDir: tmp,
    });
    try {
      const tr = await engTimeout.executeTool("ssh_transfer", {
        from_host: "srv",
        from_path: "/var/log/big.log",
        to_host: "local",
        to_path: path.join(tmp, "out.log"),
        timeout_ms: 5000,
      });
      // wait — test uses clamped min 5000ms; skip slow wait if unnecessary — verified via fast rejection below
      assert.equal(tr.ok, false);
      assert.equal(tr.error, "CMD_TIMEOUT");
    } finally {
      engTimeout.destroy();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("covers v6.4.4 audit fixes: 2PC vps->vps, strict edits, host matching, tilde quoting, RO/danger guards, transport stderr, and DX validation", async () => {
    // 1) applyExactEdits rejects missing/non-string replacement while permitting explicit ""
    assert.equal(sshMod.applyExactEdits("hello world", { target: "world", new_text: "x" }).error, "INVALID_EDITS");
    assert.equal(sshMod.applyExactEdits("hello world", { target: "world" }).error, "INVALID_EDITS");
    assert.equal(sshMod.applyExactEdits("hello world", { edits: [{ target: "world", replacement: 42 }] }).error, "INVALID_EDITS");
    const delEdit = sshMod.applyExactEdits("hello world", { target: " world", replacement: "" });
    assert.equal(delEdit.ok, true);
    assert.equal(delEdit.content, "hello");

    // 2) resolveHostQuery rejects ambiguous badge/label and tail-prefix guesses ('dev'->'de', 'prod2'->'prod')
    const hosts = [
      { id: "de", label: "Germany", badge: "EU", sshHost: "vps-de", aliases: [], attached: true },
      { id: "nl", label: "Netherlands", badge: "EU", sshHost: "vps-nl", aliases: [], attached: true },
      { id: "prod", label: "Primary", badge: "PROD", sshHost: "prod.example", aliases: [], attached: true },
      { id: "dup1", label: "Shared", badge: "S1", sshHost: "s1.example", aliases: [], attached: true },
      { id: "dup2", label: "Shared", badge: "S2", sshHost: "s2.example", aliases: [], attached: true },
    ];
    assert.equal(sshMod.resolveHostQuery(hosts, "EU").error, "AMBIGUOUS_HOST");
    assert.equal(sshMod.resolveHostQuery(hosts, "Shared").error, "AMBIGUOUS_HOST");
    assert.equal(sshMod.resolveHostQuery(hosts, "dev").error, "HOST_NOT_FOUND");
    assert.equal(sshMod.resolveHostQuery(hosts, "prod2").error, "HOST_NOT_FOUND");
    assert.equal(sshMod.resolveHostQuery(hosts, "vps-prod").host.id, "prod");

    // 3) shellQuoteRemotePath expands ~ and ~/ safely while keeping ~otheruser literal
    assert.equal(sshMod.shellQuoteRemotePath("~"), '"${HOME:?HOME is not set}"');
    assert.equal(sshMod.shellQuoteRemotePath("~/app/$env 'x'"), "\"${HOME:?HOME is not set}\"/'app/$env '\"'\"'x'\"'\"''");
    assert.equal(sshMod.shellQuoteRemotePath("~other/file"), "'~other/file'");
    assert.equal(sshMod.shellQuoteRemotePath("/etc/nginx/nginx.conf"), "'/etc/nginx/nginx.conf'");

    // 4) Read-Only guard: quote scanner, wrappers, flags-before-subcommand, extra mutations, and diagnostic allowlist
    for (const bad of [
      "echo \"don't\" > /tmp/x # '",
      "echo \"don't\" $(id) # '",
      "exec ls",
      "source /etc/profile",
      ". /etc/os-release",
      "su -c id",
      "pkexec id",
      "nsenter -t 1 -m ls",
      "runuser -u nobody -- ls",
      "chroot /mnt ls",
      "unshare -r id",
      "flock /tmp/l ls",
      "strace ls",
      "timeout 6 rm -rf /tmp/x",
      "timeout 6 tcpdump -i eth0 -w /tmp/cap.pcap",
      "apt-get -y install curl",
      "apt -qq update",
      "dpkg --force-all -i pkg.deb",
      "pip --quiet install requests",
      "npm --prefix /app install",
      "docker-compose -f compose.yml up -d",
      "supervisorctl -c /etc/supervisord.conf restart all",
      "crontab -l -e",
      "git config user.name evil",
      "git branch new-branch",
      "git tag v1.0.0",
      "git remote set-url origin https://evil.example/r.git",
      "git --config-env=core.pager=P log",
      "docker service rm web",
      "docker stack rm app",
      "xz /tmp/a",
      "bzip2 /tmp/a",
      "zstd --rm -dc /tmp/a.zst",
      "curl -s -o /dev/null -X POST https://example.com",
      "curl -s -o /tmp/out https://example.com",
      "awk '{ print $1 > \"/tmp/out\" }' /etc/hosts",
      "LD_PRELOAD=/tmp/x.so ls",
    ]) {
      assert.equal(sshMod.checkReadOnlyCommand(bad).allowed, false, `RO must block: ${bad}`);
    }
    for (const okCmd of [
      "timeout 6 tcpdump -c 20 -ni any port 443",
      "awk '{ print ($5 > 80 ? \"HIGH\" : \"OK\") }' /tmp/df",
      "iptables -t nat -L -n",
      "iptables -nvL",
      "firewall-cmd --state",
      "firewall-cmd --list-all",
      "crontab -u root -l",
      "gzip -dc /var/log/syslog.1.gz",
      "xz -dc /tmp/a.xz",
      "curl -s -o /dev/null -w '%{http_code}' https://example.com",
      "grep -i 'DELETE FROM' /var/log/app.log",
      "grep 'foo; kill' /var/log/app.log",
      "sed -n '/ -i/p' /etc/hosts",
      "git branch -a",
      "git tag -l",
      "git config --list",
    ]) {
      assert.equal(sshMod.checkReadOnlyCommand(okCmd).allowed, true, `RO must allow: ${okCmd}`);
    }

    // 5) checkDangerousCommand: bypass closures + quoted literal false-positive fixes
    for (const hard of [
      "rm -rf -- /",
      "rm --recursive --force /",
      "rm -rf //",
      "rm -rf /.",
      "rm -rf /tmp/x /",
      "chmod --recursive 000 /",
      "chown --recursive root:root /",
      "exec rm -rf /",
      'bash -c -- "rm -rf /"',
      "bash -c 'echo x > /dev/sda'",
    ]) {
      assert.equal(sshMod.checkDangerousCommand(hard).blocked, true, `Must hard-block: ${hard}`);
    }
    for (const conf of [
      "rm -rf -- /etc",
      "rm -rf /lib64",
      "service sshd stop",
      "systemctl --now disable sshd",
      "systemctl --force reboot",
      "iptables -P INPUT DROP",
      "iptables --flush",
    ]) {
      const r = sshMod.checkDangerousCommand(conf);
      assert.equal(r.blocked, false, `Should confirm not hard-block: ${conf}`);
      assert.equal(r.requiresConfirm, true, `Must confirm-gate: ${conf}`);
    }
    for (const benign of [
      'echo "mirror /dev/sda -> /dev/sdb"',
      'grep -E "(reboot|shutdown)" /var/log/syslog',
      'grep -rn "DROP DATABASE" /opt/app',
      'echo "ok; reboot"',
    ]) {
      const r = sshMod.checkDangerousCommand(benign);
      assert.equal(r.blocked, false, `Benign must not block: ${benign}`);
      assert.equal(r.requiresConfirm, false, `Benign must not confirm: ${benign}`);
    }

    // 6) Expanded redactSecrets
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.signaturevalue123";
    const rSec = sshMod.redactSecrets(
      `password="my secret pass" Authorization: Basic dXNlcjpwYXNz postgres://u:p4ssw0rd@db.local/app SSHPASS='s3cr3t pass' AKIAIOSFODNN7EXAMPLE glpat-1234567890abcdefghij ${jwt}`
    );
    for (const leak of ["my secret pass", "dXNlcjpwYXNz", "p4ssw0rd", "s3cr3t pass", "AKIAIOSFODNN7EXAMPLE", "glpat-1234567890abcdefghij", "signaturevalue123"]) {
      assert.equal(rSec.includes(leak), false, `Must redact: ${leak}`);
    }

    // 7) vps->vps 2PC never overwrites destination on source ENOENT or SHA mismatch and cleans up staged tmp
    const mock2pc = createVirtualFleetSpawn({ delayMs: 5 });
    mock2pc.vfs.hb = new Map([["/srv/target.conf", Buffer.from("KEEP_ME", "utf8")]]);
    const eng2pc = sshMod.createSshEngine({
      staticConfig: {
        enabled: true,
        persistentPool: false,
        hosts: [
          { id: "a", label: "A", badge: "A", sshHost: "ha", attached: true },
          { id: "b", label: "B", badge: "B", sshHost: "hb", attached: true, readOnly: false },
          { id: "ro", label: "RO", badge: "RO", sshHost: "hro", attached: true, readOnly: true },
        ],
      },
      spawnFn: mock2pc.spawnFn,
      platform: "win32",
    });
    try {
      const missTx = await eng2pc.executeTool("ssh_transfer", { from_host: "a", from_path: "/no/such/file", to_host: "b", to_path: "/srv/target.conf" });
      assert.equal(missTx.ok, false);
      assert.equal(missTx.error, "ENOENT");
      assert.equal(mock2pc.vfs.hb.get("/srv/target.conf").toString("utf8"), "KEEP_ME");
      assert.equal(mock2pc.vfs.hb.has("/srv/target.conf.rudex.tmp.mock01"), false);
      // Verify dash-safe spacing inside $( ... ) for recvScript
      const stageCmd = mock2pc.recordedArgvs.map((a) => a[a.length - 1]).find((s) => s.includes("__RX_STAGE__"));
      assert.ok(stageCmd && !stageCmd.includes("$(("), "recvScript must never emit $((");
      // Verify local->vps recvScript preserves existing mode
      const tmpDir = mkTmp("rudex-ssh-v644-");
      try {
        const src = path.join(tmpDir, "f.txt");
        fs.writeFileSync(src, "abc");
        await eng2pc.executeTool("ssh_transfer", { from_host: "local", from_path: src, to_host: "b", to_path: "/srv/target.conf" });
        const upCmd = mock2pc.recordedArgvs.map((a) => a[a.length - 1]).find((s) => s.includes("__RX_TX__"));
        assert.ok(upCmd && upCmd.includes('chmod --reference="$p" "$tmp"'));
        // Local fs dir passed to ssh_file(diff) returns structured EISDIR (not throw)
        const diffDir = await eng2pc.executeTool("ssh_file", { action: "diff", host: "local", path: tmpDir, other_host: "b", other_path: "/srv/target.conf" });
        assert.equal(diffDir.ok, false);
        assert.equal(diffDir.error, "EISDIR");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
      // RO mode rejects dangerous args.env keys
      const roEnv = await eng2pc.executeTool("ssh_exec", { host: "ro", command: "ls", env: { BASH_ENV: "/tmp/pwn" } });
      assert.equal(roEnv.ok, false);
      assert.equal(roEnv.error, "READ_ONLY_BLOCKED");
      // Invalid hosts / unknown ssh_hosts action return INVALID_ARGS
      assert.equal((await eng2pc.executeTool("ssh_exec", { hosts: " , ", command: "ls" })).error, "INVALID_ARGS");
      assert.equal((await eng2pc.executeTool("ssh_hosts", { action: "status", hosts: "a" })).error, "INVALID_ARGS");
      assert.equal((await eng2pc.executeTool("ssh_hosts", { action: "bogus" })).error, "INVALID_ARGS");
      // Public MCP schemas contain no personal host nicknames and keep SERVER_NAME
      const schemaText = JSON.stringify(eng2pc.getToolsSchema());
      assert.equal(schemaText.includes("финка"), false);
      assert.equal(schemaText.includes("'ru'"), false);
      assert.equal(schemaText.includes("ru -> fi"), false);
      assert.equal(sshMod.SERVER_NAME, "rudex-ssh");
    } finally {
      eng2pc.destroy();
    }

    // 8) vps->vps 2PC rejects SHA mismatch before commit and cleans up tmp
    const engBadSha = sshMod.createSshEngine({
      staticConfig: {
        enabled: true,
        persistentPool: false,
        hosts: [
          { id: "a", label: "A", badge: "A", sshHost: "ha", attached: true },
          { id: "b", label: "B", badge: "B", sshHost: "hb", attached: true },
        ],
      },
      spawnFn: (_bin, args) => {
        const rc = args[args.length - 1];
        const p = new (require("events").EventEmitter)();
        p.stdin = new (require("stream").PassThrough)();
        p.stdout = new (require("stream").PassThrough)();
        p.stderr = new (require("stream").PassThrough)();
        p.kill = () => {};
        p.exitCode = null;
        p.stdin.resume();
        setImmediate(() => {
          if (rc.includes("cat -- ")) p.stdout.end("hello");
          else if (rc.includes("__RX_STAGE__")) p.stdout.end("__RX_STAGE__:5:0000000000000000000000000000000000000000000000000000000000000000:/tmp/x.rudex.tmp.1\n");
          else if (rc.includes("__RX_COMMIT__")) throw new Error("Must NEVER commit on SHA mismatch");
          else p.stdout.end("");
          p.stderr.end();
          p.exitCode = 0;
          p.emit("close", 0);
        });
        return p;
      },
    });
    try {
      const bad = await engBadSha.executeTool("ssh_transfer", { from_host: "a", from_path: "/tmp/x", to_host: "b", to_path: "/tmp/x" });
      assert.equal(bad.ok, false);
      assert.equal(bad.error, "CHECKSUM_MISMATCH");
      assert.equal(bad.verified, false);
    } finally {
      engBadSha.destroy();
    }

    // 9) ssh_hosts status|ping|probe honors cfg.enabled === false
    const engOff = sshMod.createSshEngine({
      staticConfig: { enabled: false, hosts: [{ id: "a", label: "A", badge: "A", sshHost: "ha", attached: true }] },
    });
    try {
      for (const act of ["status", "ping", "probe"]) {
        const res = await engOff.executeTool("ssh_hosts", { action: act });
        assert.equal(res.ok, false);
        assert.equal(res.error, "SSH_FLEET_DISABLED");
      }
    } finally {
      engOff.destroy();
    }

    // 10) Remote command stderr mentioning auth.log/refused mid-flight must NOT mask SSH_DISCONNECTED_INFLIGHT
    const engDrop = sshMod.createSshEngine({
      staticConfig: { enabled: true, persistentPool: true, hosts: [{ id: "a", label: "A", badge: "A", sshHost: "ha", attached: true }] },
      spawnFn: () => {
        const p = new (require("events").EventEmitter)();
        p.stdin = new (require("stream").PassThrough)();
        p.stdout = new (require("stream").PassThrough)();
        p.stderr = new (require("stream").PassThrough)();
        p.kill = () => {};
        p.exitCode = null;
        let buf = "";
        p.stdin.on("data", (c) => {
          buf += c.toString("utf8");
          const hs = /(__RUDEX_HS_[a-f0-9]+__)/.exec(buf);
          if (hs && buf.includes("\n")) {
            assert.ok(buf.includes('sh "$_rx_f" </dev/null'), "_rx_rs must decouple stdin with </dev/null");
            buf = buf.slice(buf.indexOf("\n") + 1);
            setImmediate(() => p.stdout.write(`\n${hs[1]}:Linux:x86_64:root:ha:-d:1:1:99\n`));
            return;
          }
          if (buf.startsWith("_rx_rq ")) {
            setImmediate(() => {
              p.stderr.write("grep: /var/log/auth.log: Permission denied; connection refused\n");
              p.exitCode = 255;
              p.emit("close", 255);
            });
          }
        });
        return p;
      },
    });
    try {
      const r = await engDrop.executeTool("ssh_exec", { host: "a", command: "touch /tmp/flag && cat /var/log/auth.log" });
      assert.equal(r.ok, false);
      assert.equal(r.error, "SSH_DISCONNECTED_INFLIGHT");
    } finally {
      engDrop.destroy();
    }
  });

  it("supports per-chat VPS Off toggle in Agent Tools UI, SSH popover, and hook enforcement", () => {
    const { rv5BuildChatDockHtml } = require(path.join(REPO_ROOT, "skills", "rudex", "resources", "rudex-v5-ui.js"));
    const hookSrcPath = path.join(REPO_ROOT, "skills", "rudex", "scripts", "rudex-hook.js");
    const hosts = [
      { id: "ru", label: "RU", badge: "RU", sshHost: "ru.example", attached: true, readOnly: false },
      { id: "fi", label: "FI", badge: "FI", sshHost: "fi.example", attached: true, readOnly: false },
    ];
    const htmlOn = rv5BuildChatDockHtml({
      agentProfile: { enabled: false },
      defaultProfile: { enabled: false },
      personaEnabled: false,
      sshFleetInfo: { enabled: true, showComposerBar: true, activeTarget: "auto", hosts, allHosts: hosts },
      popoverOpen: true,
      sshPopoverOpen: true,
      isRu: true,
    });
    assert.ok(htmlOn.includes('data-action="ssh-set-chat-target" data-val="off"'), "Tools and SSH popovers must render VPS off toggle");
    assert.ok(htmlOn.includes(">Вкл</button>"), "VPS toggle pill must show Вкл when active");
    assert.ok(htmlOn.includes("Выключить VPS в этом чате"), "SSH popover must show disable VPS option");

    const htmlOff = rv5BuildChatDockHtml({
      agentProfile: { enabled: false },
      defaultProfile: { enabled: false },
      personaEnabled: false,
      sshFleetInfo: { enabled: true, showComposerBar: true, activeTarget: "off", hosts, allHosts: hosts },
      popoverOpen: true,
      sshPopoverOpen: false,
      isRu: true,
    });
    assert.ok(htmlOff.includes("VPS · Выкл"), "Composer SSH pill must indicate VPS · Выкл");
    assert.ok(htmlOff.includes('data-action="ssh-set-chat-target" data-val="auto"'), "VPS off pill must toggle back to auto");
    assert.ok(htmlOff.includes("is-muted-off"), "VPS off pill must use muted-off styling");
    assert.ok(htmlOff.includes(">Выкл</button>"), "VPS toggle pill must show Выкл when disabled");

    // Hook enforcement: __new__ = off suppresses fleet injection, persists to convId on step 0, and denies rudex_ssh PreToolUse
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-ssh-off-"));
    try {
      const cfg = { enabled: true, defaultHost: "auto", autoInjectRoster: true, hosts };
      fs.writeFileSync(path.join(tmp, "rudex_ssh_config.json"), JSON.stringify(cfg), "utf8");
      fs.writeFileSync(path.join(tmp, "agy_studio_ssh_fleet.flag"), "1:2\n", "utf8");
      fs.writeFileSync(path.join(tmp, "agy_studio_tool_policy.flag"), "1\n", "utf8");
      fs.writeFileSync(path.join(tmp, "rudex_ssh_chat_targets.json"), JSON.stringify({ version: 1, targets: { __new__: { target: "off", updatedAt: Date.now() } } }), "utf8");
      const convId = "11111111-2222-4333-8444-555555555555";
      const env = Object.assign({}, process.env, { AGY_STUDIO_USER_DATA: tmp });
      const runHook = (eventName, payloadObj) => {
        const res = cp.spawnSync(process.execPath, [hookSrcPath, `--event=${eventName}`], {
          input: JSON.stringify(payloadObj),
          encoding: "utf8",
          env,
        });
        assert.equal(res.status, 0, res.stderr);
        return JSON.parse(res.stdout || "{}");
      };
      const ss = runHook("SessionStart", { hookEventName: "SessionStart", conversationId: convId, initialNumSteps: 0 });
      const ssText = JSON.stringify(ss);
      assert.equal(ssText.includes("[Rudex Multi-VPS Fleet]"), false, "VPS=off must suppress Multi-VPS Fleet injection");
      assert.equal(fs.existsSync(path.join(tmp, "agy_studio_ssh_fleet.flag")), true, "Per-chat VPS=off must NOT delete global fleet flag");
      const savedTargets = JSON.parse(fs.readFileSync(path.join(tmp, "rudex_ssh_chat_targets.json"), "utf8"));
      assert.equal(savedTargets.targets[convId] && savedTargets.targets[convId].target, "off", "New chat must persist VPS=off under its conversationId");

      const preDeny = runHook("PreToolUse", {
        hookEventName: "PreToolUse",
        conversationId: convId,
        stepIdx: 3,
        tool_name: "call_mcp_tool",
        tool_input: { ServerName: "rudex_ssh", ToolName: "ssh_exec", Arguments: { host: "ru", command: "uptime" } },
      });
      assert.equal(preDeny.decision, "deny", "PreToolUse must deny rudex_ssh (call_mcp_tool) when chat has VPS=off");

      const preDenyDirect = runHook("PreToolUse", {
        hookEventName: "PreToolUse",
        conversationId: convId,
        stepIdx: 4,
        tool_name: "mcp_rudex_ssh_ssh_exec",
        tool_input: { host: "ru", command: "uptime" },
      });
      assert.equal(preDenyDirect.decision, "deny", "PreToolUse must deny direct mcp_rudex_ssh_* when chat has VPS=off");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("v6.7.0 engine audit: tracks active one-shot procs for sync tree-kill on destroy, complete MCP annotations & ssh-runner.sh cross-OS PATH", async () => {
    // 1) MCP tool annotations complete on all 4 tools
    const engAnno = sshMod.createSshEngine({ staticConfig: { enabled: true, hosts: [] } });
    try {
      const tools = engAnno.getToolsSchema();
      assert.equal(tools.length, 4);
      for (const tool of tools) {
        assert.ok(tool.annotations && typeof tool.annotations.title === "string" && tool.annotations.title.length > 0, `${tool.name} missing title`);
        assert.equal(typeof tool.annotations.readOnlyHint, "boolean", `${tool.name} missing readOnlyHint`);
        assert.equal(typeof tool.annotations.destructiveHint, "boolean", `${tool.name} missing destructiveHint`);
        assert.equal(typeof tool.annotations.idempotentHint, "boolean", `${tool.name} missing idempotentHint`);
        assert.equal(typeof tool.annotations.openWorldHint, "boolean", `${tool.name} missing openWorldHint`);
      }
      assert.equal(tools.find((x) => x.name === "ssh_hosts").annotations.readOnlyHint, true);
      assert.equal(tools.find((x) => x.name === "ssh_exec").annotations.destructiveHint, true);
    } finally {
      engAnno.destroy();
    }

    // 2) Active one-shot child process is tracked and force-killed synchronously on destroy({ sync: true })
    const killedSignals = [];
    const killFnCalls = [];
    let resolveSpawned;
    const spawnedPromise = new Promise((r) => { resolveSpawned = r; });
    const hangingSpawn = () => {
      const p = new EventEmitter();
      p.stdin = new PassThrough();
      p.stdout = new PassThrough();
      p.stderr = new PassThrough();
      p.pid = 424242;
      p.exitCode = null;
      p.signalCode = null;
      p.kill = (sig) => {
        killedSignals.push(sig || "DEFAULT");
        p.exitCode = 137;
        p.emit("close", 137);
      };
      resolveSpawned();
      return p;
    };
    const engKill = sshMod.createSshEngine({
      platform: "linux",
      staticConfig: { enabled: true, persistentPool: false, hosts: [{ id: "ru", label: "RU", badge: "RU", sshHost: "h", attached: true }] },
      spawnFn: hangingSpawn,
      killFn: (pid, sig) => { killFnCalls.push([pid, sig]); },
    });
    const pendingExec = engKill.executeTool("ssh_exec", { host: "ru", command: "sleep 60", timeout_ms: 5000 }).catch(() => null);
    await spawnedPromise;
    engKill.destroy({ sync: true });
    await pendingExec;
    assert.ok(killFnCalls.some(([pid, sig]) => pid === -424242 && sig === "SIGKILL"), `Expected sync SIGKILL to -pid group, got ${JSON.stringify(killFnCalls)}`);
    assert.ok(killedSignals.includes("SIGKILL"), `Expected proc.kill('SIGKILL'), got ${JSON.stringify(killedSignals)}`);

    // 3) ssh-runner.sh strict LF, no BOM, Homebrew/MacPorts/Linuxbrew/ASDF/snapd PATH
    const shBytes = fs.readFileSync(path.join(REPO_ROOT, "skills", "rudex", "ssh-engine", "ssh-runner.sh"));
    assert.equal(shBytes.includes(0x0d), false, "ssh-runner.sh must be strict LF");
    assert.equal(shBytes[0] === 0xef && shBytes[1] === 0xbb && shBytes[2] === 0xbf, false, "ssh-runner.sh must have no BOM");
    const shText = shBytes.toString("utf8");
    assert.ok(shText.includes("/opt/homebrew/bin") && shText.includes("/opt/local/bin") && shText.includes("/var/lib/snapd/snap/bin/*") && shText.includes("ASDF_DATA_DIR"));
  });
});
