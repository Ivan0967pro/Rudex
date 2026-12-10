"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const { pathToFileURL } = require("node:url");

const LAUNCHER = path.resolve(__dirname, "..", "skills", "rudex", "scripts", "chrome-devtools-launcher.mjs");
let mod;

test.before(async () => {
  mod = await import(pathToFileURL(LAUNCHER).href);
});

function writeMockPkg(npxRoot, hashDir, pkgJson, relBin, binCode = "process.stdout.write('MOCK:' + JSON.stringify(process.argv.slice(2)) + '\\n');") {
  const pkgDir = path.join(npxRoot, hashDir, "node_modules", "chrome-devtools-mcp");
  fs.mkdirSync(pkgDir, { recursive: true });
  fs.writeFileSync(path.join(pkgDir, "package.json"), typeof pkgJson === "string" ? pkgJson : JSON.stringify(pkgJson), "utf8");
  if (relBin) {
    const abs = path.join(pkgDir, relBin);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, binCode, "utf8");
    return abs;
  }
  return null;
}

test("1. SemVer parsing & ordering (SemVer 2.0.0 §11.4, end-anchored, build metadata)", () => {
  assert.ok(mod.compareSemver("1.15.0", "1.9.9") > 0);
  assert.ok(mod.compareSemver("2.0.0", "1.99.99") > 0);
  assert.ok(mod.compareSemver("1.15.0", "1.15.0-beta.1") > 0);
  assert.ok(mod.compareSemver("1.15.0-beta.10", "1.15.0-beta.2") > 0, "beta.10 must beat beta.2 numerically");
  assert.ok(mod.compareSemver("1.15.0-alpha.beta", "1.15.0-alpha.1") > 0, "non-numeric prerelease > numeric");
  assert.ok(mod.compareSemver("1.15.0-alpha.1", "1.15.0-alpha") > 0, "longer prerelease beats shorter prefix");
  assert.equal(mod.compareSemver("v1.15.0", "1.15.0+build.42"), 0);
  assert.equal(mod.parseSemver("1.0.0garbage").valid, false, "trailing garbage must be invalid");
  assert.equal(mod.parseSemver("1.0.0+build.1").valid, true);
  assert.ok(mod.compareSemver("1.0.0", "not-a-version") > 0);
  assert.ok(mod.compareSemver("0.1.0", "1.0.0garbage") > 0);
});

test("2. Cross-platform npm _npx cache roots", () => {
  const winRoots = mod.getNpxCacheRoots({ LOCALAPPDATA: "C:\\Local", APPDATA: "C:\\Roam" }, "win32", "C:\\Users\\u");
  assert.ok(winRoots.some((r) => r.includes("npm-cache")));
  const macRoots = mod.getNpxCacheRoots({ npm_config_cache: "/tmp/nc" }, "darwin", "/Users/u");
  assert.equal(macRoots[0], path.join("/tmp/nc", "_npx"));
  assert.ok(macRoots.includes(path.join("/Users/u", ".npm", "_npx")));
  const override = mod.getNpxCacheRoots({ RUDEX_CHROME_DEVTOOLS_CACHE_DIR: "/custom/npx" }, "linux", "/home/u");
  assert.deepEqual(override, ["/custom/npx"]);
});

test("3. Picks highest valid semver, prioritizes chrome-devtools-mcp bin over CLI bin, supports legacy build/src/index.js", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-cdt-"));
  try {
    // Legacy v1.4.0 layout without bin field (uses build/src/index.js fallback)
    writeMockPkg(tmp, "hash_old", { name: "chrome-devtools-mcp", version: "1.4.0", type: "module" }, "build/src/index.js");
    // Corrupt package.json -> skipped safely
    writeMockPkg(tmp, "hash_bad", "{broken json", null);
    // Missing bin file -> skipped safely
    writeMockPkg(tmp, "hash_missing", { name: "chrome-devtools-mcp", version: "9.9.9", bin: "./does-not-exist.js" }, null);
    // Path traversal attempt -> rejected safely!
    const outside = path.join(tmp, "evil.js");
    fs.writeFileSync(outside, "console.log('EVIL');", "utf8");
    writeMockPkg(tmp, "hash_trav", { name: "chrome-devtools-mcp", version: "8.0.0", bin: "../../../../evil.js" }, null);
    // Prerelease 1.16.0-rc.1 vs stable 1.15.0 (1.16.0-rc.1 > 1.15.0) and dual bin (MCP vs CLI)
    const mcpBin = writeMockPkg(
      tmp,
      "hash_15",
      {
        name: "chrome-devtools-mcp",
        version: "1.15.0",
        type: "module",
        bin: {
          "chrome-devtools": "./out/Default/gen/src/bin/chrome-devtools.js",
          "chrome-devtools-mcp": "./out/Default/gen/src/bin/chrome-devtools-mcp.js",
        },
      },
      "out/Default/gen/src/bin/chrome-devtools-mcp.js"
    );
    fs.writeFileSync(path.join(path.dirname(mcpBin), "chrome-devtools.js"), "console.log('CLI');", "utf8");

    // Partial cache with ONLY non-MCP `chrome-devtools` CLI bin (missing MCP bin) -> must NOT pick CLI!
    const partialCliDir = path.join(tmp, "hash_cli_only", "node_modules", "chrome-devtools-mcp");
    writeMockPkg(
      tmp,
      "hash_cli_only",
      {
        name: "chrome-devtools-mcp",
        version: "9.0.0",
        type: "module",
        bin: {
          "chrome-devtools-mcp": "./missing-mcp.js",
          "chrome-devtools": "./out/Default/gen/src/bin/chrome-devtools.js",
        },
      },
      "out/Default/gen/src/bin/chrome-devtools.js",
      "console.log('WRONG_CLI');"
    );
    assert.equal(mod.resolvePackageBin(partialCliDir), null, "must never select non-MCP chrome-devtools CLI binary");

    // Partial cache with broken bin["chrome-devtools-mcp"] + working fallback entrypoint -> picks fallback over CLI!
    writeMockPkg(
      tmp,
      "hash_fb_over_cli",
      {
        name: "chrome-devtools-mcp",
        version: "1.14.0",
        type: "module",
        bin: {
          "chrome-devtools-mcp": "   ",
          "chrome-devtools": "./out/Default/gen/src/bin/chrome-devtools.js",
        },
      },
      "out/Default/gen/src/bin/chrome-devtools.js",
      "console.log('WRONG_CLI');"
    );
    const fbFile = path.join(tmp, "hash_fb_over_cli", "node_modules", "chrome-devtools-mcp", "build", "src", "index.js");
    fs.mkdirSync(path.dirname(fbFile), { recursive: true });
    fs.writeFileSync(fbFile, "console.log('OK_FB');", "utf8");
    const fbResolved = mod.resolvePackageBin(path.join(tmp, "hash_fb_over_cli", "node_modules", "chrome-devtools-mcp"));
    assert.ok(fbResolved && fbResolved.bin.endsWith(path.join("build", "src", "index.js")));

    const best = mod.findCachedChromeDevtoolsBin({ roots: [tmp] });
    assert.ok(best);
    assert.equal(best.version, "1.15.0");
    assert.equal(path.basename(best.bin), "chrome-devtools-mcp.js");

    // Verify legacy build/src/index.js resolves when it is the only version
    const legacyDir = path.join(tmp, "hash_old", "node_modules", "chrome-devtools-mcp");
    const legacy = mod.resolvePackageBin(legacyDir);
    assert.ok(legacy);
    assert.equal(legacy.version, "1.4.0");
    assert.ok(legacy.bin.endsWith(path.join("build", "src", "index.js")));

    // CLI execution with RUDEX_CHROME_DEVTOOLS_CACHE_DIR forwards all args in-process!
    const r = cp.spawnSync(
      process.execPath,
      [LAUNCHER, "--autoConnect", "--backgroundNewPages", "--usageStatistics=false"],
      {
        encoding: "utf8",
        windowsHide: true,
        env: { ...process.env, RUDEX_CHROME_DEVTOOLS_CACHE_DIR: tmp },
      }
    );
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), 'MOCK:["--autoConnect","--backgroundNewPages","--usageStatistics=false"]');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("4. --launcher-info reports npx_fallback on empty cache & spawnNpxFallback forwards args + exit code", async () => {
  const emptyTmp = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-cdt-empty-"));
  try {
    const infoRes = cp.spawnSync(process.execPath, [LAUNCHER, "--launcher-info"], {
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, RUDEX_CHROME_DEVTOOLS_CACHE_DIR: emptyTmp },
    });
    assert.equal(infoRes.status, 0);
    const info = JSON.parse(infoRes.stdout);
    assert.equal(info.mode, "npx_fallback");
    assert.equal(info.selected, null);

    // Hermetic fake npx executable (via node script) verifies arg & exit code forwarding without touching network
    const fakeScript = path.join(emptyTmp, "fake-npx.js");
    const outFile = path.join(emptyTmp, "args.json");
    fs.writeFileSync(
      fakeScript,
      `require("fs").writeFileSync(${JSON.stringify(outFile)}, JSON.stringify(process.argv.slice(2))); process.exit(42);\n`,
      "utf8"
    );
    const fakeCmd = process.platform === "win32" ? path.join(emptyTmp, "fake-npx.cmd") : path.join(emptyTmp, "fake-npx.sh");
    if (process.platform === "win32") {
      fs.writeFileSync(fakeCmd, `@echo off\r\n"${process.execPath}" "${fakeScript}" %*\r\nexit /b %errorlevel%\r\n`, "utf8");
    } else {
      fs.writeFileSync(fakeCmd, `#!/bin/sh\nexec "${process.execPath}" "${fakeScript}" "$@"\n`, { mode: 0o755 });
    }
    // Direct opts.npxCommand test (including .cmd wrapping via cmd.exe /d /c on Windows — no EINVAL!)
    const rc = await mod.spawnNpxFallback(["--autoConnect", "--backgroundNewPages"], {
      npxCommand: fakeCmd,
      stdio: "ignore",
    });
    assert.equal(rc, 42);
    assert.deepEqual(JSON.parse(fs.readFileSync(outFile, "utf8")), ["-y", "chrome-devtools-mcp@latest", "--autoConnect", "--backgroundNewPages"]);

    // Verify default Windows/POSIX fallback via PATH shim as well
    fs.unlinkSync(outFile);
    const shimName = process.platform === "win32" ? "npx.cmd" : "npx";
    fs.copyFileSync(fakeCmd, path.join(emptyTmp, shimName));
    const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== "path"));
    const curPath = Object.entries(process.env).filter(([k]) => k.toLowerCase() === "path").map(([, v]) => v).filter(Boolean).join(path.delimiter);
    const rcPath = await mod.spawnNpxFallback(["--autoConnect"], {
      stdio: "ignore",
      env: { ...cleanEnv, PATH: `${emptyTmp}${path.delimiter}${curPath}` },
    });
    assert.equal(rcPath, 42);
    assert.deepEqual(JSON.parse(fs.readFileSync(outFile, "utf8")), ["-y", "chrome-devtools-mcp@latest", "--autoConnect"]);
  } finally {
    fs.rmSync(emptyTmp, { recursive: true, force: true });
  }
});

test("5. Real cached chrome-devtools-mcp MCP stdio initialize + tools/list (no Chrome connect/popup)", async (t) => {
  const realCached = mod.findCachedChromeDevtoolsBin();
  if (!realCached) {
    t.skip("No cached chrome-devtools-mcp found on host");
    return;
  }
  const t0 = performance.now();
  const child = cp.spawn(
    process.execPath,
    [LAUNCHER, "--autoConnect", "--backgroundNewPages", "--usageStatistics=false"],
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }
  );
  try {
    let buf = "";
    let initRes = null;
    let listRes = null;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("MCP init timeout")), 10000);
      child.stdout.on("data", (d) => {
        buf += d.toString("utf8");
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("{")) continue;
          const msg = JSON.parse(line);
          if (msg.id === 1) {
            initRes = msg.result;
            child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
            child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }) + "\n");
          } else if (msg.id === 2) {
            listRes = msg.result;
            clearTimeout(timer);
            resolve();
          }
        }
      });
      let err = "";
      child.stderr.on("data", (d) => { err += d.toString("utf8"); });
      child.once("exit", (c) => { clearTimeout(timer); if (!listRes) reject(new Error(`exit ${c}: ${err}`)); });
      child.stdin.write(JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "launcher-test", version: "1.0" } },
      }) + "\n");
    });
    const elapsed = performance.now() - t0;
    assert.equal(initRes.serverInfo.version, realCached.version);
    assert.ok(Array.isArray(listRes.tools) && listRes.tools.length >= 25);
    assert.ok(elapsed < 2000, `expected fast cached init, got ${elapsed.toFixed(1)}ms`);
  } finally {
    try { child.stdin.end(); child.kill(); } catch {}
    await new Promise((r) => child.once("exit", r));
  }
});

test("6. Leading-zero SemVer antisymmetry, macOS/Linux cache roots & global dir isolation", () => {
  assert.equal(mod.compareSemver("1.15.0-01", "1.15.0-1"), 0);
  assert.equal(mod.compareSemver("1.15.0-1", "1.15.0-01"), 0);
  assert.ok(mod.compareSemver("1.15.0-01.alpha", "1.15.0-1.beta") < 0);
  assert.ok(mod.compareSemver("1.15.0-1.beta", "1.15.0-01.alpha") > 0);

  const macRoots = mod.getNpxCacheRoots({}, "darwin", "/Users/u");
  assert.ok(macRoots.includes(path.join("/Users/u", "Library", "Caches", "npm", "_npx")));
  assert.ok(macRoots.includes(path.join("/Users/u", ".npm", "_npx")));

  const linuxDefault = mod.getNpxCacheRoots({}, "linux", "/home/u");
  assert.ok(linuxDefault.includes(path.join("/home/u", ".cache", "npm", "_npx")));
  assert.ok(linuxDefault.includes(path.join("/home/u", ".npm", "_npx")));

  const linuxXdg = mod.getNpxCacheRoots({ XDG_CACHE_HOME: "/xdg" }, "linux", "/home/u");
  assert.ok(linuxXdg.includes(path.join("/xdg", "npm", "_npx")));

  // Platform-aware delimiter for RUDEX_CHROME_DEVTOOLS_CACHE_DIR (regardless of host OS)
  assert.deepEqual(
    mod.getNpxCacheRoots({ RUDEX_CHROME_DEVTOOLS_CACHE_DIR: "/a/npx:/b/npx" }, "linux", "/home/u"),
    ["/a/npx", "/b/npx"]
  );
  assert.deepEqual(
    mod.getNpxCacheRoots({ RUDEX_CHROME_DEVTOOLS_CACHE_DIR: "C:\\a\\npx;D:\\b\\npx" }, "win32", "C:\\Users\\u"),
    ["C:\\a\\npx", "D:\\b\\npx"]
  );

  // Global dirs respect RUDEX_CHROME_DEVTOOLS_CACHE_DIR isolation
  assert.deepEqual(mod.getGlobalPkgDirs({ RUDEX_CHROME_DEVTOOLS_CACHE_DIR: "/isolated" }, "linux", "/home/u"), []);
  const macGlobal = mod.getGlobalPkgDirs({ npm_config_prefix: "/custom/prefix" }, "darwin", "/Users/u", "/opt/node/bin/node");
  assert.ok(macGlobal.includes(path.join("/custom/prefix", "lib", "node_modules", "chrome-devtools-mcp")));
  assert.ok(macGlobal.includes("/opt/homebrew/lib/node_modules/chrome-devtools-mcp"));

  // Global pkg picked up when includeGlobal is enabled via npm_config_prefix
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-cdt-glob-"));
  try {
    const globBase = process.platform === "win32"
      ? path.join(tmp, "node_modules", "chrome-devtools-mcp")
      : path.join(tmp, "lib", "node_modules", "chrome-devtools-mcp");
    fs.mkdirSync(globBase, { recursive: true });
    fs.writeFileSync(path.join(globBase, "package.json"), JSON.stringify({
      name: "chrome-devtools-mcp",
      version: "1.18.0",
      bin: { "chrome-devtools-mcp": "./index.js" },
    }), "utf8");
    fs.writeFileSync(path.join(globBase, "index.js"), "console.log('GLOB');\n", "utf8");

    const emptyCache = path.join(tmp, "empty");
    fs.mkdirSync(emptyCache, { recursive: true });
    const isolated = mod.findCachedChromeDevtoolsBin({ roots: [emptyCache], env: { npm_config_prefix: tmp } });
    assert.equal(isolated, null, "explicit roots must default includeGlobal to false");

    const found = mod.findCachedChromeDevtoolsBin({
      roots: [emptyCache],
      includeGlobal: true,
      env: { npm_config_prefix: tmp },
      execPath: path.join(tmp, "nonexistent", "node"),
    });
    assert.ok(found);
    assert.equal(found.version, "1.18.0");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("7. Symlinked _npx cache entry, findNpxBinary (sibling + Windows npx-cli.js + PATH prepend) & isMainModule", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-cdt-sym-"));
  try {
    // Symlinked _npx hash subdir (use junction on win32 when symlink privilege is unavailable)
    const realRoot = path.join(tmp, "real-store");
    writeMockPkg(realRoot, "target-hash", { name: "chrome-devtools-mcp", version: "1.19.0", bin: "./idx.js" }, "idx.js");
    const symCache = path.join(tmp, "npx-cache");
    fs.mkdirSync(symCache, { recursive: true });
    let symOk = false;
    try {
      fs.symlinkSync(path.join(realRoot, "target-hash"), path.join(symCache, "link-hash"), process.platform === "win32" ? "junction" : "dir");
      symOk = true;
    } catch {}
    if (symOk) {
      const best = mod.findCachedChromeDevtoolsBin({ roots: [symCache] });
      assert.ok(best, "must follow symlinked/junctioned _npx entry");
      assert.equal(best.version, "1.19.0");
    }

    // findNpxBinary sibling under empty PATH + direct node.exe npx-cli.js upgrade on Windows
    const fakeNodeDir = path.join(tmp, "node-home");
    const cliDir = path.join(fakeNodeDir, "node_modules", "npm", "bin");
    fs.mkdirSync(cliDir, { recursive: true });
    const fakeNodeExe = path.join(fakeNodeDir, process.platform === "win32" ? "node.exe" : "node");
    fs.writeFileSync(fakeNodeExe, "stub", { mode: 0o755 });
    const fakeNpxCli = path.join(cliDir, "npx-cli.js");
    const envDump = path.join(tmp, "env-dump.json");
    fs.writeFileSync(
      fakeNpxCli,
      `const fs=require("fs");const pathKeys=Object.keys(process.env).filter(k=>k.toLowerCase()==="path");fs.writeFileSync(${JSON.stringify(envDump)},JSON.stringify({argv:process.argv.slice(2),pathKeys,pathVal:process.env.PATH||process.env.Path||""}));process.exit(0);\n`,
      "utf8"
    );
    const fakeNpx = path.join(fakeNodeDir, process.platform === "win32" ? "npx.cmd" : "npx");
    fs.writeFileSync(fakeNpx, process.platform === "win32" ? "@echo off\r\n" : "#!/bin/sh\nexit 0\n", { mode: 0o755 });

    if (process.platform === "win32") {
      const resWin = mod.findNpxBinary({
        env: { PATH: "" },
        platform: "win32",
        homeDir: tmp,
        execPath: fakeNodeExe,
      });
      assert.equal(resWin.kind, "node_npx_cli");
      assert.equal(resWin.command, fakeNodeExe);
      assert.deepEqual(resWin.prefixArgs, [fakeNpxCli]);
      assert.equal(resWin.binDir, fakeNodeDir);

      // Verify spawnNpxFallback prepends/uses binDir without duplicate Path/PATH keys (100% hermetic)
      const realNodeDir = path.join(tmp, "real-node-wrap");
      const realCliDir = path.join(realNodeDir, "node_modules", "npm", "bin");
      fs.mkdirSync(realCliDir, { recursive: true });
      fs.copyFileSync(fakeNpxCli, path.join(realCliDir, "npx-cli.js"));
      fs.writeFileSync(path.join(realNodeDir, "npx.cmd"), "@echo off\r\n", "utf8");

      const rc2 = await mod.spawnNpxFallback(["--autoConnect"], {
        env: { Path: `${realNodeDir};C:\\Windows\\System32`, SystemRoot: process.env.SystemRoot || "C:\\Windows" },
        platform: "win32",
        homeDir: tmp,
        execPath: process.execPath,
        stdio: "ignore",
      });
      assert.equal(rc2, 0);
      const dumped = JSON.parse(fs.readFileSync(envDump, "utf8"));
      assert.deepEqual(dumped.argv, ["-y", "chrome-devtools-mcp@latest", "--autoConnect"]);
      assert.equal(dumped.pathKeys.length, 1, "must not duplicate Path/PATH keys on Windows");
      assert.ok(dumped.pathVal.toLowerCase().includes(realNodeDir.toLowerCase()));

      // Also test binDir prepend when NOT initially in Path (via explicit npxCommand)
      fs.unlinkSync(envDump);
      const sepDir = path.join(tmp, "extra-bin");
      fs.mkdirSync(sepDir, { recursive: true });
      const cmdShim = path.join(sepDir, "my-npx.cmd");
      fs.writeFileSync(cmdShim, `@echo off\r\n"${process.execPath}" "${fakeNpxCli}" %*\r\n`, "utf8");
      const rc3 = await mod.spawnNpxFallback(["--flag"], {
        npxCommand: cmdShim,
        env: { Path: "C:\\Windows\\System32", SystemRoot: process.env.SystemRoot || "C:\\Windows", ComSpec: process.env.ComSpec || "C:\\Windows\\System32\\cmd.exe" },
        stdio: "ignore",
      });
      assert.equal(rc3, 0);
      const dumped3 = JSON.parse(fs.readFileSync(envDump, "utf8"));
      assert.equal(dumped3.pathKeys.length, 1);
      assert.ok(dumped3.pathVal.toLowerCase().startsWith(sepDir.toLowerCase()));
    } else {
      const resPosix = mod.findNpxBinary({
        env: { PATH: "" },
        platform: process.platform,
        homeDir: tmp,
        execPath: fakeNodeExe,
      });
      assert.equal(resPosix.kind, "sibling");
      assert.equal(resPosix.command, fakeNpx);
    }

    // isMainModule mixed-case drive letter on win32 & empty argv1
    assert.equal(mod.isMainModule(pathToFileURL(LAUNCHER).href, "", process.platform), false);
    if (process.platform === "win32") {
      const swapped = /^[A-Z]:/.test(LAUNCHER)
        ? LAUNCHER[0].toLowerCase() + LAUNCHER.slice(1)
        : LAUNCHER[0].toUpperCase() + LAUNCHER.slice(1);
      assert.equal(mod.isMainModule(pathToFileURL(LAUNCHER).href, swapped, "win32"), true);
    } else {
      assert.equal(mod.isMainModule(pathToFileURL(LAUNCHER).href, LAUNCHER, process.platform), true);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("8. Verifier #76: plain-object lowercase/duplicate Windows path merging & opts.env FORCE_NPX", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rdx-cdt-v76-"));
  try {
    // opts.env.RUDEX_CHROME_DEVTOOLS_FORCE_NPX must override process.env in launchChromeDevtools
    writeMockPkg(tmp, "h1", { name: "chrome-devtools-mcp", version: "1.20.0", bin: "./idx.js" }, "idx.js");
    let captured = "";
    const origWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = (chunk) => { captured += String(chunk); return true; };
    try {
      const code = await mod.launchChromeDevtools(["--launcher-info"], {
        roots: [tmp],
        env: { RUDEX_CHROME_DEVTOOLS_FORCE_NPX: "1", PATH: "" },
      });
      assert.equal(code, 0);
    } finally {
      process.stdout.write = origWrite;
    }
    const info = JSON.parse(captured);
    assert.equal(info.mode, "npx_fallback");
    assert.equal(info.selected, null);

    if (process.platform === "win32") {
      const shimDir = path.join(tmp, "lower-shim");
      fs.mkdirSync(shimDir, { recursive: true });
      const dumpJs = path.join(tmp, "dump.js");
      const dumpOut = path.join(tmp, "dump.json");
      fs.writeFileSync(
        dumpJs,
        `const fs=require("fs");const keys=Object.keys(process.env).filter(k=>k.toLowerCase()==="path");fs.writeFileSync(${JSON.stringify(dumpOut)},JSON.stringify({keys,val:keys.map(k=>process.env[k]).join("|")}));process.exit(0);\n`,
        "utf8"
      );
      const shimCmd = path.join(shimDir, "npx.cmd");
      fs.writeFileSync(shimCmd, `@echo off\r\n"${process.execPath}" "${dumpJs}" %*\r\n`, "utf8");

      // Lowercase `path` plain object must be respected by findNpxBinary (not skipped to node_npx_cli!)
      const foundLower = mod.findNpxBinary({
        env: { path: shimDir },
        platform: "win32",
        homeDir: tmp,
        execPath: process.execPath,
      });
      assert.equal(foundLower.kind, "path");
      assert.equal(foundLower.command, shimCmd);

      // spawnNpxFallback with lowercase `path` must preserve C:\Windows\System32 and C:\KeepMe (no ENOENT!)
      const otherDir = path.join(tmp, "other-bin");
      fs.mkdirSync(otherDir, { recursive: true });
      const otherCmd = path.join(otherDir, "custom-npx.cmd");
      fs.copyFileSync(shimCmd, otherCmd);
      const sysRoot = process.env.SystemRoot || "C:\\Windows";
      const comSpec = process.env.ComSpec || path.join(sysRoot, "System32", "cmd.exe");
      const rcLower = await mod.spawnNpxFallback([], {
        npxCommand: otherCmd,
        platform: "win32",
        env: { path: `${path.join(sysRoot, "System32")};C:\\KeepMe`, SystemRoot: sysRoot, ComSpec: comSpec },
        stdio: "ignore",
      });
      assert.equal(rcLower, 0);
      const d1 = JSON.parse(fs.readFileSync(dumpOut, "utf8"));
      assert.equal(d1.keys.length, 1);
      assert.ok(d1.val.toLowerCase().includes(otherDir.toLowerCase()));
      assert.ok(d1.val.toLowerCase().includes("system32"));
      assert.ok(d1.val.toLowerCase().includes("c:\\keepme"));

      // Duplicate PATH + Path + path keys must merge & deduplicate even when binDir is already present
      fs.unlinkSync(dumpOut);
      const rcDup = await mod.spawnNpxFallback([], {
        npxCommand: otherCmd,
        platform: "win32",
        env: {
          PATH: `${otherDir};C:\\FirstOne`,
          Path: path.join(sysRoot, "System32"),
          path: "C:\\KeepDup",
          SystemRoot: sysRoot,
          ComSpec: comSpec,
        },
        stdio: "ignore",
      });
      assert.equal(rcDup, 0);
      const d2 = JSON.parse(fs.readFileSync(dumpOut, "utf8"));
      assert.equal(d2.keys.length, 1);
      assert.ok(d2.val.toLowerCase().includes("c:\\firstone"));
      assert.ok(d2.val.toLowerCase().includes("system32"));
      assert.ok(d2.val.toLowerCase().includes("c:\\keepdup"));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
