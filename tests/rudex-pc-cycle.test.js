"use strict";

// The fixture references the built assembly but does not run Program.Main, MCP,
// the radar, GUI input, shell commands or live capture. All pixels are in memory.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const fixture = String.raw`
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Reflection;
using WinPilot;
using Map = System.Collections.Generic.Dictionary<string, object>;

class Fixture {
    static object Call(Type t, object instance, string name, params object[] args) {
        return t.GetMethod(name, BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.Static)
            .Invoke(instance, args);
    }

    static bool Baseline(string after, string op, Map args, Map extra) {
        extra["op"] = op;
        var steps = new List<object> { new Map {{"op","click"}}, extra };
        return (bool)Call(typeof(CommandRouter), null, "NeedsVisualBaseline", args, after, steps);
    }

    static Map Probe(int budget, int floor, bool moving) {
        long clock = 0;
        int frames = 0;
        Func<long> time = () => clock;
        Func<byte[]> sample = () => new byte[] { (byte)(moving ? 40 * ((frames++) % 2) : (frames++ == 0 ? 0 : 40)) };
        Action<int> pause = ms => clock += ms;
        return (Map)Call(typeof(CommandRouter), null, "PollSettle", budget, floor, time, sample, pause);
    }

    static CaptureResult Encode(Bitmap image, string since) {
        object[] args = { image, -120, 45, image.Width, image.Height, "synthetic",
            null, false, false, 768, 55, null, true, false, since, since == null ? -1 : 2, false, null };
        var result = (CaptureResult)Call(typeof(ScreenCapture), null, "EncodeScreenshotIfChanged", args);
        if ((bool)args[16] != (result == null) || String.IsNullOrEmpty((string)args[17]))
            throw new Exception("inconsistent image delta");
        return result;
    }

    static void Main() {
        var r = new Map();
        var t = typeof(CommandRouter);
        var router = new CommandRouter();
        r["schema"] = Call(typeof(McpServer), null, "BuildToolSchemas");
        r["plain"] = Baseline("observe", "click", new Map(), new Map());
        r["assert"] = Baseline("observe", "expect_text", new Map(), new Map());
        r["named"] = Baseline("observe", "expect_element", new Map(), new Map {{"expect","Details"}});
        r["cached"] = Baseline("observe", "expect_element", new Map(), new Map {{"ref","@e4"}});
        r["conditional"] = Baseline("observe", "expect_text", new Map(), new Map {{"if_el","OK"}});
        r["optional"] = Baseline("observe", "expect_element", new Map(), new Map {{"optional",true}});
        r["other"] = Baseline("observe", "expect_text", new Map(), new Map {{"hwnd",7}});
        r["explicit"] = Baseline("observe", "expect_text", new Map {{"after_wait_ms",200}}, new Map());
        r["noDelay"] = Baseline("screenshot", "click", new Map {{"after_wait_ms",0}}, new Map());
        r["wait"] = Baseline("screenshot", "wait_settle", new Map(), new Map());
        r["change"] = Baseline("screenshot", "wait_change", new Map(), new Map());
        r["scan"] = Baseline("scan", "click", new Map(), new Map());
        r["settled"] = Probe(300, 0, false);
        r["browser"] = Probe(1200, 360, false);
        r["timeout"] = Probe(150, 0, true);
        r["tooShort"] = Probe(65, 0, false);
        var batch1 = new List<object> { new Map {{"op","click"}}, new Map {{"op","wait"}}, new Map {{"op","type"}} };
        var batch2 = new List<object> { new Map {{"op","click"}}, new Map {{"op","wait_settle"}} };
        var batch3 = new List<object> { new Map {{"op","observe"}}, new Map {{"op","wait"}} };
        r["lastMutType"] = Call(t, null, "FindLastMutatingStepIndex", batch1);
        r["lastMutWait"] = Call(t, null, "FindLastMutatingStepIndex", batch2);
        r["lastMutNone"] = Call(t, null, "FindLastMutatingStepIndex", batch3);
        r["settleClick"] = Call(t, null, "ComputeFastPathMinSettleMs", "click", 500);
        r["settleType"] = Call(t, null, "ComputeFastPathMinSettleMs", "type", 500);
        r["settleTypeCap"] = Call(t, null, "ComputeFastPathMinSettleMs", "type", 80);
        r["settleHotkey"] = Call(t, null, "ComputeFastPathMinSettleMs", "hotkey", 300);

        var obs = new ObserveResult { Hwnd = 77, Elements = new List<ElementInfo>(), TotalElements = 40 };
        for (int i = 1; i <= 40; ++i) {
            obs.Elements.Add(new ElementInfo { Id = i.ToString(), Ref = "e" + i, ShortType = "Btn", ToggleState = -1,
                Name = "Option " + i, Left = 120, Top = 20 * i, Right = 240, Bottom = 20 * i + 18, Cx = 180, Cy = 20 * i + 9 });
        }
        r["fullDsl"] = Uia3Engine.FormatFullDslPublic(obs, null);
        r["compactDsl"] = Uia3Engine.FormatCompactDsl(obs, null);

        using (var image = new Bitmap(1536, 864)) {
            using (var g = Graphics.FromImage(image)) {
                g.Clear(Color.White);
                for (int x = 0; x < image.Width; x += 192)
                    for (int y = 0; y < image.Height; y += 26)
                        g.FillRectangle((x / 192) % 2 == 0 ? Brushes.Teal : Brushes.Black, x, y, 150, 20);
            }
            var first = Encode(image, null);
            r["width"] = first.OutWidth;
            r["path"] = first.Path;
            r["jpegBytes"] = Convert.FromBase64String(first.Base64Jpeg).Length;
            Call(t, router, "RecordCaptureMeta", 77L, first);
            var w = new WindowInfo { Hwnd = 77, Left = -120, Top = 45, Right = 1416, Bottom = 909 };
            string hash = (string)Call(t, router, "ScreenshotBaseline", 77L, w, null);
            r["unchanged"] = Encode(image, hash) == null;
            r["otherWindow"] = Call(t, router, "ScreenshotBaseline", 88L, null, null);
            r["otherHash"] = Call(t, router, "ScreenshotBaseline", 88L, null, hash);
            object[] point = { "image", 77L, 300.0, 200.0, 0, 0 };
            Call(t, router, "TranslateCoordPair", point);
            r["point"] = new object[] {point[4], point[5]};
            w.Left += 10;
            w.Right += 10;
            r["moved"] = Call(t, router, "ScreenshotBaseline", 77L, w, hash);
            Call(t, router, "RecordCaptureMeta", 77L, new CaptureResult { IsBlankFallback = true });
            r["blank"] = Call(t, router, "ScreenshotBaseline", 77L, null, null);
            r["afterBlank"] = Call(t, router, "ScreenshotBaseline", 77L, null, hash);
            // Informational only. Timings depend on hardware and exclude OS capture.
            int samples = 24;
            long totalBytes = 0;
            var sw = Stopwatch.StartNew();
            for (int i = 0; i < samples; i++) totalBytes += Encode(image, null).Base64Jpeg.Length;
            r["fullMs"] = Math.Round(sw.Elapsed.TotalMilliseconds, 3);
            sw.Restart();
            for (int i = 0; i < samples; i++)
                if (Encode(image, hash) != null) throw new Exception("redundant JPEG");
            r["deltaMs"] = Math.Round(sw.Elapsed.TotalMilliseconds, 3);
            r["savedBase64"] = totalBytes;
            r["samples"] = samples;
            using (var g = Graphics.FromImage(image))
                g.Clear(Color.White);
            r["different"] = Encode(image, hash) != null;
        }
        Console.WriteLine(JsonLite.Serialize(r));
    }
}
`;

test("Windows PC cycle: compiled schema, batch planning, settle status, coordinates and in-memory deltas",
  { skip: process.platform !== "win32" }, t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rudex-pc-cycle-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const bin = path.resolve(__dirname, "../skills/rudex/pc-engine/bin");
    const csc = path.join(process.env.SystemRoot, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");
    const options = { cwd: dir, windowsHide: true, encoding: "utf8", timeout: 30000,
      env: { ...process.env, AGY_STUDIO_USER_DATA: dir } };
    for (const file of ["rudex-pc.exe", "Interop.UIAutomationClient.dll"]) {
      fs.copyFileSync(path.join(bin, file), path.join(dir, file));
    }
    fs.writeFileSync(path.join(dir, "fixture.cs"), fixture);
    const build = spawnSync(csc, ["/nologo", "/platform:x64", "/r:rudex-pc.exe",
      "/r:System.Drawing.dll", "/out:fixture.exe", "fixture.cs"], options);
    assert.equal(build.status, 0, String(build.error || build.stdout + build.stderr));
    const run = spawnSync(path.join(dir, "fixture.exe"), [], options);
    assert.equal(run.status, 0, String(run.error || run.stdout + run.stderr));
    const r = JSON.parse(run.stdout);
    assert.equal(r.schema.some(s => s.name === "desktop_shell"), false);
    const schema = r.schema.find(s => s.name === "desktop_run").inputSchema.properties;
    for (const k of ["only_if_changed", "since_hash", "max_width", "quality", "save_to_disk", "format"]) assert.ok(schema[k], k);
    for (const k of ["plain", "conditional", "optional", "other", "explicit", "cached"]) assert.equal(r[k], true, k);
    for (const k of ["assert", "named", "noDelay", "wait", "change", "scan"]) assert.equal(r[k], false, k);
    assert.deepEqual(r.settled, { settled: true, timed_out: false, changed: true, wait_ms: 90 });
    assert.equal(r.browser.settled, true);
    assert.ok(r.browser.wait_ms >= 360);
    assert.deepEqual(r.timeout, { settled: false, timed_out: true, changed: true, wait_ms: 150 });
    assert.deepEqual(r.tooShort, { settled: false, timed_out: true, changed: true, wait_ms: 65 });
    assert.equal(r.lastMutType, 2);
    assert.equal(r.lastMutWait, 0);
    assert.equal(r.lastMutNone, -1);
    assert.equal(r.settleClick, 35);
    assert.equal(r.settleType, 140);
    assert.equal(r.settleTypeCap, 80);
    assert.equal(r.settleHotkey, 140);
    assert.match(r.compactDsl, /e40 Btn Option 40 180,809/);
    assert.ok(Buffer.byteLength(r.compactDsl) < Buffer.byteLength(r.fullDsl));
    t.diagnostic(`40 controls, full ${Buffer.byteLength(r.fullDsl)} B, compact ${Buffer.byteLength(r.compactDsl)} B.`);
    assert.deepEqual(r.point, [480, 445]);
    assert.equal(r.width, 768);
    assert.equal(r.path, "");
    assert.equal(r.unchanged, true);
    assert.equal(r.different, true);
    for (const k of ["otherWindow", "otherHash", "moved", "blank", "afterBlank"]) assert.equal(r[k], null, k);
    t.diagnostic(`${r.samples} synthetic frames, JPEG ${r.jpegBytes} B, full ${r.fullMs} ms, delta ${r.deltaMs} ms, saved ${r.savedBase64} base64 bytes. OS capture excluded.`);
  });
