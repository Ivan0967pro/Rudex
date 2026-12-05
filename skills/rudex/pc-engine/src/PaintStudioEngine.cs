using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace WinPilot
{
    public class PaintUiMap
    {
        public long Hwnd;
        public string WindowTitle;
        public int WinLeft;
        public int WinTop;
        public int WinWidth;
        public int WinHeight;
        public int CanvasLeft;
        public int CanvasTop;
        public int CanvasWidth;
        public int CanvasHeight;

        public ElementInfo BrushEl;
        public ElementInfo PencilEl;
        public ElementInfo FillEl;
        public ElementInfo EraserEl;
        public ElementInfo SizeSliderEl;
        public ElementInfo OpacitySliderEl;
        public ElementInfo ZoomSliderEl;
        public ElementInfo EditColorsEl;
        public ElementInfo Color1El;
        public ElementInfo BlackEl;
        public ElementInfo WhiteEl;

        public int ModalOkX;
        public int ModalOkY;
        public int ModalHexX;
        public int ModalHexY;
        public bool ModalCalibrated;

        public int ActiveR = -1;
        public int ActiveG = -1;
        public int ActiveB = -1;
        public int ActiveSize = -1;
        public int ActiveOpacity = -1;
    }

    public static class PaintStudioEngine
    {
        public static readonly string PaintJobStatePath = Path.Combine(ScreenCapture.TempDir, "paint_job_state.json");
        private class PaletteEntry
        {
            public int OriginalIdx;
            public int R;
            public int G;
            public int B;
            public double L;
            public double A;
            public double LabB;
            public int PixelCount;
            public double AvgEdge;
            public double LayerPriority; // Low = painted early (background/large), High = painted late (accents/dark lines)
        }

        private class PaintStageGroup
        {
            public string StageName;
            public string ToolName;   // "brush" (default), "pencil" (true 1px crisp pixel pen), or "fill_center" (80ms bucket fill)
            public int BrushPx;       // MS Paint slider value: 32, 16, 8, 4, 2, 1
            public int PhysicalWidth; // Real measured pixel width in Win11 Paint: 30, 15, 8, 5, 3, 2 (or 1 for Pencil)
            public int OpacityPct;
            public int R;
            public int G;
            public int B;
            public List<List<int[]>> Strokes;
        }

        private class CompiledPainting
        {
            public int OutW;
            public int OutH;
            public string Style;
            public List<PaletteEntry> Palette;
            public List<PaintStageGroup> Groups;
            public int SketchStrokes;
            public int CoarseStrokes;
            public int MediumStrokes;
            public int FineStrokes;
            public int TotalStrokes;
            public int TotalPoints;
            public double MeanDeltaE;
            public string PreviewPath;
            public string ZoomPath;
        }

        public static Dictionary<string, object> Execute(Uia3Engine uia, Dictionary<string, object> args)
        {
            string action = JsonLite.GetStr(args, "action", "paint").Trim().ToLowerInvariant();
            if (action == "inspect" || action == "calibrate")
            {
                if (ShouldUseBackgroundPaintMode(args))
                {
                    int bw = Math.Max(200, Math.Min(2560, JsonLite.GetInt(args, "width", 1280)));
                    int bh = Math.Max(150, Math.Min(1600, JsonLite.GetInt(args, "height", 760)));
                    Dictionary<string, object> bgRes = new Dictionary<string, object>();
                    bgRes["mode"] = "background";
                    bgRes["zero_cursor_hijack"] = true;
                    bgRes["canvas_rect"] = new int[] { 0, 0, bw, bh };
                    bgRes["note"] = "Background mode renders off-screen; call action='paint' or action='draw' directly without inspect/clear.";
                    return bgRes;
                }
                bool clear = JsonLite.GetBool(args, "clear", false);
                PaintUiMap ui = InspectAndPreparePaint(uia, clear, true);
                return BuildInspectResponse(ui);
            }
            if (action == "clear")
            {
                if (ShouldUseBackgroundPaintMode(args))
                {
                    int bw = Math.Max(200, Math.Min(2560, JsonLite.GetInt(args, "width", 1280)));
                    int bh = Math.Max(150, Math.Min(1600, JsonLite.GetInt(args, "height", 760)));
                    Dictionary<string, object> bgRes = new Dictionary<string, object>();
                    bgRes["mode"] = "background";
                    bgRes["zero_cursor_hijack"] = true;
                    bgRes["cleared"] = true;
                    bgRes["canvas_rect"] = new int[] { 0, 0, bw, bh };
                    return bgRes;
                }
                PaintUiMap ui = InspectAndPreparePaint(uia, true, true);
                Dictionary<string, object> res = BuildInspectResponse(ui);
                res["cleared"] = true;
                return res;
            }
            if (action == "setup" || action == "set_brush" || action == "set_color" || action == "set_tool")
            {
                if (ShouldUseBackgroundPaintMode(args))
                {
                    string bTool = JsonLite.GetStr(args, "tool", "brush").ToLowerInvariant();
                    string bHex = JsonLite.GetStr(args, "hex", JsonLite.GetStr(args, "color", ""));
                    int br = JsonLite.GetInt(args, "r", -1);
                    int bg = JsonLite.GetInt(args, "g", -1);
                    int bb = JsonLite.GetInt(args, "b", -1);
                    if (!string.IsNullOrEmpty(bHex)) ParseHexColor(bHex, out br, out bg, out bb);
                    Dictionary<string, object> bgRes = new Dictionary<string, object>();
                    bgRes["mode"] = "background";
                    bgRes["zero_cursor_hijack"] = true;
                    bgRes["tool"] = bTool;
                    bgRes["active_color"] = (br >= 0 && bg >= 0 && bb >= 0)
                        ? string.Format(CultureInfo.InvariantCulture, "#{0:X2}{1:X2}{2:X2}", br, bg, bb)
                        : bHex;
                    bgRes["active_size"] = JsonLite.GetInt(args, "size", 6);
                    bgRes["active_opacity"] = JsonLite.GetInt(args, "opacity", 100);
                    return bgRes;
                }
                PaintUiMap ui = InspectAndPreparePaint(uia, JsonLite.GetBool(args, "clear", false), false);
                string tool = JsonLite.GetStr(args, "tool", "brush").ToLowerInvariant();
                SelectPaintTool(ui, tool);
                int sz = JsonLite.GetInt(args, "size", 0);
                if (sz > 0) SetBrushSize(uia, ui, sz);
                int op = JsonLite.GetInt(args, "opacity", 0);
                if (op > 0) SetBrushOpacity(uia, ui, op);

                string hex = JsonLite.GetStr(args, "hex", JsonLite.GetStr(args, "color", ""));
                int cr = JsonLite.GetInt(args, "r", -1);
                int cg = JsonLite.GetInt(args, "g", -1);
                int cb = JsonLite.GetInt(args, "b", -1);
                if (!string.IsNullOrEmpty(hex)) ParseHexColor(hex, out cr, out cg, out cb);
                if (cr >= 0 && cg >= 0 && cb >= 0) SelectPaintColorRgb(ui, cr, cg, cb);

                Dictionary<string, object> res = BuildInspectResponse(ui);
                res["active_color"] = ui.ActiveR >= 0
                    ? string.Format(CultureInfo.InvariantCulture, "#{0:X2}{1:X2}{2:X2}", ui.ActiveR, ui.ActiveG, ui.ActiveB)
                    : "";
                res["active_size"] = ui.ActiveSize;
                res["active_opacity"] = ui.ActiveOpacity;
                return res;
            }
            if (action == "draw")
            {
                return ExecuteSemanticDraw(uia, args);
            }
            if (action == "status" || action == "wait")
            {
                return ExecutePaintStatus(args);
            }
            if (action == "preview")
            {
                return ExecutePreviewOrPaint(uia, args, true);
            }
            if (action == "paint" || action == "render")
            {
                bool previewOnly = JsonLite.GetBool(args, "preview_only", false);
                return ExecutePreviewOrPaint(uia, args, previewOnly);
            }

            throw new ArgumentException("Unknown desktop_paint action: " + action);
        }

        private static void WriteJobStateSafe(Dictionary<string, object> st)
        {
            try
            {
                Directory.CreateDirectory(ScreenCapture.TempDir);
                string tmp = PaintJobStatePath + ".tmp";
                File.WriteAllText(tmp, JsonLite.Serialize(st), new UTF8Encoding(false));
                if (File.Exists(PaintJobStatePath)) File.Delete(PaintJobStatePath);
                File.Move(tmp, PaintJobStatePath);
            }
            catch { }
        }

        private static Dictionary<string, object> ExecutePaintStatus(Dictionary<string, object> args)
        {
            int maxWaitMs = Math.Max(0, Math.Min(110000, JsonLite.GetInt(args, "wait_ms", 75000)));
            bool autoFinish = JsonLite.GetBool(args, "wait_if_near_end", true);
            Stopwatch sw = Stopwatch.StartNew();

            while (true)
            {
                if (!File.Exists(PaintJobStatePath))
                {
                    Dictionary<string, object> none = new Dictionary<string, object>();
                    none["status"] = "idle";
                    return none;
                }

                Dictionary<string, object> st = null;
                try { st = JsonLite.ParseObject(File.ReadAllText(PaintJobStatePath, Encoding.UTF8)); }
                catch { st = null; }

                if (st == null)
                {
                    Thread.Sleep(150);
                    if (sw.ElapsedMilliseconds >= 1500)
                    {
                        Dictionary<string, object> retry = new Dictionary<string, object>();
                        retry["status"] = "running";
                        return retry;
                    }
                    continue;
                }

                string status = JsonLite.GetStr(st, "status", "idle");
                if (status != "running")
                {
                    return st;
                }

                int pid = JsonLite.GetInt(st, "pid", 0);
                bool alive = false;
                if (pid > 0)
                {
                    try
                    {
                        using (Process p = Process.GetProcessById(pid))
                        {
                            alive = !p.HasExited;
                        }
                    }
                    catch { alive = false; }
                }
                if (pid > 0 && !alive)
                {
                    // Re-read once in case final state was written right as process exited
                    Thread.Sleep(120);
                    try
                    {
                        Dictionary<string, object> st2 = JsonLite.ParseObject(File.ReadAllText(PaintJobStatePath, Encoding.UTF8));
                        if (st2 != null && JsonLite.GetStr(st2, "status", "") != "running") return st2;
                    }
                    catch { }
                    st["status"] = "stopped";
                    return st;
                }

                int pct = JsonLite.GetInt(st, "percent", 0);
                int etaSec = JsonLite.GetInt(st, "eta_sec", 999);
                bool shouldWait = autoFinish && maxWaitMs > 0 && (pct >= 72 || etaSec <= 70) && sw.ElapsedMilliseconds < maxWaitMs;
                if (!shouldWait)
                {
                    return st;
                }
                Thread.Sleep(450);
            }
        }

        private static Dictionary<string, object> BuildInspectResponse(PaintUiMap ui)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["hwnd"] = ui.Hwnd;
            res["title"] = ui.WindowTitle;
            res["window_rect"] = new int[] { ui.WinLeft, ui.WinTop, ui.WinWidth, ui.WinHeight };
            res["canvas_rect"] = new int[] { ui.CanvasLeft, ui.CanvasTop, ui.CanvasWidth, ui.CanvasHeight };
            res["has_brush"] = ui.BrushEl != null;
            res["has_fill"] = ui.FillEl != null;
            res["has_size_slider"] = ui.SizeSliderEl != null;
            res["has_opacity_slider"] = ui.OpacitySliderEl != null;
            res["has_edit_colors"] = ui.EditColorsEl != null;
            return res;
        }

        public static PaintUiMap InspectAndPreparePaint(Uia3Engine uia, bool clearCanvas, bool ensureAdequateCanvas)
        {
            WindowInfo win = FindPaintWindow();
            if (win == null)
            {
                ProcessStartInfo psi = new ProcessStartInfo("mspaint.exe");
                psi.UseShellExecute = true;
                Process startedPaint = Process.Start(psi);
                if (startedPaint != null) { try { startedPaint.Dispose(); } catch { } }
                Stopwatch wsw = Stopwatch.StartNew();
                while (wsw.ElapsedMilliseconds < 7000)
                {
                    Thread.Sleep(180);
                    win = FindPaintWindow();
                    if (win != null) break;
                }
                if (win == null) throw new InvalidOperationException("Failed to launch or locate Microsoft Paint (mspaint.exe)");
                Thread.Sleep(350);
            }

            IntPtr hPtr = new IntPtr(win.Hwnd);
            NativeWin32.FocusWindow(hPtr);
            Thread.Sleep(80);

            InputEngine.SendKey("Escape", 1);
            Thread.Sleep(80);
            InputEngine.SendKey("Escape", 1);
            Thread.Sleep(80);

            if (!NativeWin32.IsZoomed(hPtr))
            {
                NativeWin32.ShowWindowAsync(hPtr, NativeWin32.SW_SHOWMAXIMIZED);
                Thread.Sleep(320);
            }

            win = FindPaintWindow();
            if (win == null) throw new InvalidOperationException("Paint window disappeared during preparation");

            ObserveResult obs = uia.Observe(win, "all", false, 180, false, "uia3", null);
            PaintUiMap ui = new PaintUiMap();
            ui.Hwnd = win.Hwnd;
            ui.WindowTitle = win.Title;
            ui.WinLeft = obs.WinLeft;
            ui.WinTop = obs.WinTop;
            ui.WinWidth = obs.WinWidth;
            ui.WinHeight = obs.WinHeight;

            MapPaintElements(obs.Elements, ui);

            if (ui.ZoomSliderEl != null)
            {
                string m;
                uia.GhostAct(ui.Hwnd, ui.ZoomSliderEl, "set_value", "100", out m);
                Thread.Sleep(70);
            }

            MeasureWhiteCanvas(ui);

            if (ensureAdequateCanvas && (ui.CanvasWidth < 900 || ui.CanvasHeight < 540))
            {
                int targetRight = Math.Min(ui.WinLeft + ui.WinWidth - 140, ui.CanvasLeft + 1420);
                int targetBottom = Math.Min(ui.WinTop + ui.WinHeight - 85, ui.CanvasTop + 830);
                int handleX = ui.CanvasLeft + ui.CanvasWidth + 3;
                int handleY = ui.CanvasTop + ui.CanvasHeight + 3;
                if (targetRight > handleX + 60 || targetBottom > handleY + 60)
                {
                    InputEngine.Drag(handleX, handleY, Math.Max(handleX, targetRight), Math.Max(handleY, targetBottom), "left", 6, 4, 6, 8);
                    Thread.Sleep(180);
                    MeasureWhiteCanvas(ui);
                }
            }

            if (clearCanvas)
            {
                int cx = ui.CanvasLeft + ui.CanvasWidth / 2;
                int cy = ui.CanvasTop + ui.CanvasHeight / 2;
                InputEngine.Click(cx, cy, "left", 1, "turbo", 0);
                Thread.Sleep(40);
                InputEngine.SendHotkey(new string[] { "Ctrl", "A" });
                Thread.Sleep(65);
                InputEngine.SendKey("Delete", 1);
                Thread.Sleep(85);
                InputEngine.SendKey("Escape", 1);
                Thread.Sleep(75);
                MeasureWhiteCanvas(ui);
            }

            if (ui.BrushEl != null)
            {
                InputEngine.ClickUiReliable(ui.BrushEl.Cx, ui.BrushEl.Cy);
                Thread.Sleep(140);
            }
            SetBrushOpacity(uia, ui, 100);

            return ui;
        }

        private static WindowInfo FindPaintWindow()
        {
            List<WindowInfo> wins = NativeWin32.ListWindows();
            WindowInfo fallback = null;
            for (int i = 0; i < wins.Count; i++)
            {
                WindowInfo w = wins[i];
                string p = (w.ProcessName ?? "").ToLowerInvariant();
                if (p != "mspaint" && !p.Contains("mspaint")) continue;
                int ww = w.Right - w.Left;
                int wh = w.Bottom - w.Top;
                string t = (w.Title ?? "").Trim().ToLowerInvariant();
                if (t == "popuphost" || (!w.IsMinimized && (ww < 320 || wh < 240)))
                {
                    if (fallback == null && t != "popuphost") fallback = w;
                    continue;
                }
                return w;
            }
            return fallback;
        }

        private static void MapPaintElements(List<ElementInfo> els, PaintUiMap ui)
        {
            if (els == null) return;
            for (int i = 0; i < els.Count; i++)
            {
                ElementInfo e = els[i];
                string nl = (e.Name ?? "").Trim().ToLowerInvariant();
                if (ui.BrushEl == null && (nl == "кисти" || nl == "brushes" || nl == "кисть" || nl == "brush"))
                    ui.BrushEl = e;
                else if (ui.PencilEl == null && (nl == "карандаш" || nl == "pencil"))
                    ui.PencilEl = e;
                else if (ui.FillEl == null && (nl == "заливка" || nl == "fill" || nl.Contains("fill with color")))
                    ui.FillEl = e;
                else if (ui.EraserEl == null && (nl == "ластик" || nl == "eraser"))
                    ui.EraserEl = e;
                else if (e.ShortType == "Slider" && ui.SizeSliderEl == null && (nl.Contains("размер") || nl.Contains("size") || nl.Contains("толщин")))
                    ui.SizeSliderEl = e;
                else if (e.ShortType == "Slider" && ui.OpacitySliderEl == null && (nl.Contains("прозрачн") || nl.Contains("opacity")))
                    ui.OpacitySliderEl = e;
                else if (e.ShortType == "Slider" && ui.ZoomSliderEl == null && (nl.Contains("масштаб") || nl.Contains("zoom")))
                    ui.ZoomSliderEl = e;
                else if (ui.EditColorsEl == null && (nl.Contains("изменить цвета") || nl.Contains("edit colors")))
                    ui.EditColorsEl = e;
                else if (ui.Color1El == null && (nl.StartsWith("цвет 1") || nl.StartsWith("color 1")))
                    ui.Color1El = e;
                else if (ui.BlackEl == null && (nl == "черный" || nl == "чёрный" || nl == "black"))
                    ui.BlackEl = e;
                else if (ui.WhiteEl == null && (nl == "белый" || nl == "white"))
                    ui.WhiteEl = e;
            }
        }

        private static void MeasureWhiteCanvas(PaintUiMap ui)
        {
            using (Bitmap bmp = ScreenCapture.CaptureRegion(ui.WinLeft, ui.WinTop, ui.WinWidth, ui.WinHeight))
            {
                int x0 = Math.Max(0, 62);
                int x1 = Math.Min(bmp.Width - 1, bmp.Width - 22);
                int y0 = Math.Max(0, 175);
                int y1 = Math.Min(bmp.Height - 1, bmp.Height - 42);

                int[] probeX = new int[] { x0 + (int)((x1 - x0) * 0.30), x0 + (int)((x1 - x0) * 0.70) };
                int[] probeY = new int[] { y0 + (int)((y1 - y0) * 0.42), y0 + (int)((y1 - y0) * 0.58) };

                int cL = int.MaxValue, cR = -1, cT = int.MaxValue, cB = -1;
                BitmapData bd = bmp.LockBits(new Rectangle(0, 0, bmp.Width, bmp.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                try
                {
                    int stride = bd.Stride;
                    byte[] buf = new byte[Math.Abs(stride) * bmp.Height];
                    Marshal.Copy(bd.Scan0, buf, 0, buf.Length);

                    for (int p = 0; p < probeY.Length; p++)
                    {
                        int py = probeY[p];
                        int row = py * stride;
                        int xl = -1, xr = -1;
                        for (int x = x0; x <= x1; x++)
                        {
                            int idx = row + x * 4;
                            if (buf[idx] >= 238 && buf[idx + 1] >= 238 && buf[idx + 2] >= 238)
                            {
                                if (xl < 0) xl = x;
                                xr = x;
                            }
                        }
                        if (xl >= 0 && xl < cL) cL = xl;
                        if (xr > cR) cR = xr;
                    }

                    for (int p = 0; p < probeX.Length; p++)
                    {
                        int px = probeX[p];
                        int yt = -1, yb = -1;
                        for (int y = y0; y <= y1; y++)
                        {
                            int idx = y * stride + px * 4;
                            if (buf[idx] >= 238 && buf[idx + 1] >= 238 && buf[idx + 2] >= 238)
                            {
                                if (yt < 0) yt = y;
                                yb = y;
                            }
                        }
                        if (yt >= 0 && yt < cT) cT = yt;
                        if (yb > cB) cB = yb;
                    }
                }
                finally
                {
                    bmp.UnlockBits(bd);
                }

                if (cL == int.MaxValue || cT == int.MaxValue || cR <= cL + 40 || cB <= cT + 40)
                {
                    cL = 160; cT = 220; cR = bmp.Width - 160; cB = bmp.Height - 80;
                }

                ui.CanvasLeft = ui.WinLeft + cL;
                ui.CanvasTop = ui.WinTop + cT;
                ui.CanvasWidth = cR - cL + 1;
                ui.CanvasHeight = cB - cT + 1;
            }
        }

        private static void SelectPaintTool(PaintUiMap ui, string tool)
        {
            ElementInfo target = ui.BrushEl;
            if (tool == "pencil" || tool == "карандаш") target = ui.PencilEl != null ? ui.PencilEl : ui.BrushEl;
            else if (tool == "fill" || tool == "bucket" || tool == "заливка") target = ui.FillEl;
            else if (tool == "eraser" || tool == "ластик") target = ui.EraserEl;
            if (target != null)
            {
                InputEngine.ClickUiReliable(target.Cx, target.Cy);
                Thread.Sleep(80);
            }
        }

        private static void SetBrushSize(Uia3Engine uia, PaintUiMap ui, int px)
        {
            if (px < 1) px = 1;
            if (px > 50) px = 50;
            if (ui.ActiveSize == px) return;
            if (ui.SizeSliderEl != null)
            {
                string m;
                if (uia.GhostAct(ui.Hwnd, ui.SizeSliderEl, "set_value", px.ToString(CultureInfo.InvariantCulture), out m))
                {
                    ui.ActiveSize = px;
                    Thread.Sleep(14);
                    return;
                }
            }
            ui.ActiveSize = px;
        }

        private static void SetBrushOpacity(Uia3Engine uia, PaintUiMap ui, int pct)
        {
            if (pct < 5) pct = 5;
            if (pct > 100) pct = 100;
            if (ui.ActiveOpacity == pct) return;
            if (ui.OpacitySliderEl != null)
            {
                string m;
                if (uia.GhostAct(ui.Hwnd, ui.OpacitySliderEl, "set_value", pct.ToString(CultureInfo.InvariantCulture), out m))
                {
                    ui.ActiveOpacity = pct;
                    Thread.Sleep(14);
                    return;
                }
            }
            ui.ActiveOpacity = pct;
        }

        private static void SelectPaintColorRgb(PaintUiMap ui, int r, int g, int b)
        {
            r = Math.Max(0, Math.Min(255, r));
            g = Math.Max(0, Math.Min(255, g));
            b = Math.Max(0, Math.Min(255, b));
            if (ui.ActiveR >= 0 && Math.Abs(ui.ActiveR - r) <= 1 && Math.Abs(ui.ActiveG - g) <= 1 && Math.Abs(ui.ActiveB - b) <= 1)
                return;

            string fs = NativeWin32.CheckFailSafe(true);
            if (fs != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fs);

            if (ui.EditColorsEl == null)
                throw new InvalidOperationException("Edit Colors button ('Изменить цвета') not found in Paint toolbar");

            ApplyModalHexColorOnce(ui, r, g, b, false);

            // Closed-loop RGB check on toolbar 'Color 1' swatch: if Paint kept previous color, self-heal immediately with full reliable clicks!
            if (ui.Color1El != null && !VerifyToolbarColor1Rgb(ui, r, g, b))
            {
                Thread.Sleep(35);
                ApplyModalHexColorOnce(ui, r, g, b, true);
            }

            ui.ActiveR = r;
            ui.ActiveG = g;
            ui.ActiveB = b;
        }

        private static bool VerifyToolbarColor1Rgb(PaintUiMap ui, int targetR, int targetG, int targetB)
        {
            try
            {
                using (Bitmap b = ScreenCapture.CaptureRegion(Math.Max(0, ui.Color1El.Cx - 2), Math.Max(0, ui.Color1El.Cy - 2), 5, 5))
                {
                    Color c = b.GetPixel(2, 2);
                    int diff = Math.Abs(c.R - targetR) + Math.Abs(c.G - targetG) + Math.Abs(c.B - targetB);
                    return diff <= 48;
                }
            }
            catch
            {
                return true;
            }
        }

        private static void ApplyModalHexColorOnce(PaintUiMap ui, int r, int g, int b, bool slowFallback)
        {
            InputEngine.ClickUiReliable(ui.EditColorsEl.Cx, ui.EditColorsEl.Cy);

            if (!ui.ModalCalibrated)
            {
                CalibrateEditColorsModal(ui);
            }
            else
            {
                if (!WaitModalOpenFast(ui.ModalOkX, ui.ModalOkY, 850))
                {
                    InputEngine.ClickUiReliable(ui.EditColorsEl.Cx, ui.EditColorsEl.Cy);
                    if (!WaitModalOpenFast(ui.ModalOkX, ui.ModalOkY, 850))
                        throw new InvalidOperationException("Paint 'Edit Colors' dialog did not open");
                }
            }

            try
            {
                string hex6 = string.Format(CultureInfo.InvariantCulture, "#{0:X2}{1:X2}{2:X2}", r, g, b);
                if (slowFallback) InputEngine.ClickUiReliable(ui.ModalHexX, ui.ModalHexY);
                else InputEngine.ClickModalFast(ui.ModalHexX, ui.ModalHexY);

                InputEngine.SendHotkey(new string[] { "Ctrl", "A" });
                Thread.Sleep(slowFallback ? 18 : 10);
                InputEngine.TypeText(hex6, "unicode", false, false);
                Thread.Sleep(slowFallback ? 20 : 12);

                // Commit LostFocus on neutral dark title header inside modal
                if (slowFallback) InputEngine.ClickUiReliable(ui.ModalOkX, ui.ModalHexY - 46);
                else InputEngine.ClickModalFast(ui.ModalOkX, ui.ModalHexY - 46);
                Thread.Sleep(slowFallback ? 20 : 10);

                if (slowFallback) InputEngine.ClickUiReliable(ui.ModalOkX, ui.ModalOkY);
                else InputEngine.ClickModalFast(ui.ModalOkX, ui.ModalOkY);
                bool closed = WaitModalCloseFast(ui.ModalOkX, ui.ModalOkY, 650);
                if (!closed)
                {
                    InputEngine.ClickUiReliable(ui.ModalOkX, ui.ModalOkY);
                    closed = WaitModalCloseFast(ui.ModalOkX, ui.ModalOkY, 600);
                }
                if (!closed)
                {
                    InputEngine.SendKey("Escape", 1);
                    Thread.Sleep(100);
                    throw new InvalidOperationException("Paint 'Edit Colors' modal failed to close after clicking OK");
                }
            }
            catch
            {
                try { InputEngine.SendKey("Escape", 1); Thread.Sleep(80); } catch { }
                throw;
            }
        }

        private static void CalibrateEditColorsModal(PaintUiMap ui)
        {
            int cx = ui.WinLeft + ui.WinWidth / 2;
            int cy = ui.WinTop + ui.WinHeight / 2;
            int rx = Math.Max(0, cx - 380);
            int ry = Math.Max(0, cy - 340);
            int rw = 760;
            int rh = 720;

            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < 1200)
            {
                Thread.Sleep(30);
                using (Bitmap bmp = ScreenCapture.CaptureRegion(rx, ry, rw, rh))
                {
                    int barMinY = 9999, barMaxY = -1;
                    int barLeft = 9999, barRight = -1;
                    BitmapData bd = bmp.LockBits(new Rectangle(0, 0, rw, rh), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                    try
                    {
                        int stride = bd.Stride;
                        byte[] buf = new byte[Math.Abs(stride) * rh];
                        Marshal.Copy(bd.Scan0, buf, 0, buf.Length);
                        for (int y = rh * 2 / 3; y < rh - 6; y++)
                        {
                            int row = y * stride;
                            int blueCnt = 0, firstB = -1, lastB = -1;
                            for (int x = 10; x < rw / 2 + 80; x++)
                            {
                                int idx = row + x * 4;
                                if (buf[idx] >= 205 && buf[idx + 1] >= 155 && buf[idx + 2] <= 130)
                                {
                                    blueCnt++;
                                    if (firstB < 0) firstB = x;
                                    lastB = x;
                                }
                            }
                            if (blueCnt >= 180 && (lastB - firstB) >= 220)
                            {
                                if (y < barMinY) barMinY = y;
                                if (y > barMaxY) barMaxY = y;
                                if (firstB < barLeft) barLeft = firstB;
                                if (lastB > barRight) barRight = lastB;
                            }
                        }
                    }
                    finally
                    {
                        bmp.UnlockBits(bd);
                    }

                    if (barMaxY - barMinY >= 14 && barRight - barLeft >= 220)
                    {
                        ui.ModalOkX = rx + (barLeft + barRight) / 2;
                        ui.ModalOkY = ry + (barMinY + barMaxY) / 2;
                        ui.ModalHexX = ui.ModalOkX + 277;
                        ui.ModalHexY = ui.ModalOkY - 521;
                        ui.ModalCalibrated = true;
                        Thread.Sleep(20);
                        return;
                    }
                }
            }

            ui.ModalOkX = cx - 157;
            ui.ModalOkY = cy + 292;
            ui.ModalHexX = ui.ModalOkX + 277;
            ui.ModalHexY = ui.ModalOkY - 521;
            ui.ModalCalibrated = true;
        }

        private static bool IsSkyBlueOkPixel(int okX, int okY)
        {
            using (Bitmap b = ScreenCapture.CaptureRegion(Math.Max(0, okX - 85), okY, 4, 4))
            {
                Color c = b.GetPixel(1, 1);
                return (c.B >= 200 && c.G >= 150 && c.R <= 135);
            }
        }

        private static bool WaitModalOpenFast(int okX, int okY, int maxMs)
        {
            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < maxMs)
            {
                Thread.Sleep(20);
                if (IsSkyBlueOkPixel(okX, okY))
                {
                    Thread.Sleep(20);
                    return true;
                }
            }
            return false;
        }

        private static bool WaitModalCloseFast(int okX, int okY, int maxMs)
        {
            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < maxMs)
            {
                Thread.Sleep(18);
                if (!IsSkyBlueOkPixel(okX, okY))
                {
                    Thread.Sleep(18);
                    return true;
                }
            }
            return false;
        }

        private static int CountChangedCanvasSamples(PaintUiMap ui, byte[] beforeSample)
        {
            byte[] afterSample = SampleCanvasGrid(ui);
            if (beforeSample == null || afterSample == null || beforeSample.Length != afterSample.Length) return 0;
            int changed = 0;
            for (int i = 0; i < beforeSample.Length; i += 3)
            {
                int dr = Math.Abs(afterSample[i] - beforeSample[i]);
                int dg = Math.Abs(afterSample[i + 1] - beforeSample[i + 1]);
                int db = Math.Abs(afterSample[i + 2] - beforeSample[i + 2]);
                if (dr + dg + db >= 14) changed++;
            }
            return changed;
        }

        private static byte[] SampleCanvasGrid(PaintUiMap ui)
        {
            int cols = 24, rows = 16;
            byte[] samples = new byte[cols * rows * 3];
            using (Bitmap bmp = ScreenCapture.CaptureRegion(ui.CanvasLeft, ui.CanvasTop, ui.CanvasWidth, ui.CanvasHeight))
            {
                int k = 0;
                for (int r = 0; r < rows; r++)
                {
                    int py = (r * (bmp.Height - 1)) / Math.Max(1, rows - 1);
                    for (int c = 0; c < cols; c++)
                    {
                        int px = (c * (bmp.Width - 1)) / Math.Max(1, cols - 1);
                        Color col = bmp.GetPixel(px, py);
                        samples[k++] = col.R;
                        samples[k++] = col.G;
                        samples[k++] = col.B;
                    }
                }
            }
            return samples;
        }

        private static bool ShouldUseBackgroundPaintMode(Dictionary<string, object> args)
        {
            string m = JsonLite.GetStr(args, "mode", "auto").Trim().ToLowerInvariant();
            if (m == "live" || m == "live_strokes" || m == "physical" || m == "foreground") return false;
            if (m == "background" || m == "bg" || m == "canvas" || m == "silent") return true;
            if (args != null && args.ContainsKey("background"))
                return JsonLite.GetBool(args, "background", PcConfig.Current.BackgroundMode);
            return PcConfig.Current.BackgroundMode;
        }

        private static void OpenImageInPaintQuietly(string pngPath, bool openInPaint)
        {
            if (!openInPaint || string.IsNullOrEmpty(pngPath) || !File.Exists(pngPath)) return;
            IntPtr prevFg = NativeWin32.GetForegroundWindow();
            HashSet<long> beforeHwnds = new HashSet<long>();
            try
            {
                List<WindowInfo> beforeWins = NativeWin32.ListWindows();
                for (int i = 0; i < beforeWins.Count; i++) beforeHwnds.Add(beforeWins[i].Hwnd);
            }
            catch { }
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo("mspaint.exe", "\"" + pngPath + "\"");
                psi.UseShellExecute = true;
                int launchedPid = 0;
                IntPtr firstMainHwnd = IntPtr.Zero;
                Process p = Process.Start(psi);
                if (p != null)
                {
                    try { launchedPid = p.Id; } catch { }
                    try { firstMainHwnd = p.MainWindowHandle; } catch { }
                    try { p.Dispose(); } catch { }
                }
                // Tuck MS Paint cleanly behind user's current foreground window (both immediately and via 2.2s guard for Win11 Store Paint cold start)
                if (prevFg != IntPtr.Zero && NativeWin32.IsWindow(prevFg))
                {
                    IntPtr trackedPaint = IntPtr.Zero;
                    if (firstMainHwnd != IntPtr.Zero && firstMainHwnd != prevFg && NativeWin32.IsWindow(firstMainHwnd))
                    {
                        trackedPaint = firstMainHwnd;
                        NativeWin32.TuckWindowBehindUser(trackedPaint, prevFg, false);
                    }
                    for (int attempt = 0; attempt < 8 && trackedPaint == IntPtr.Zero; attempt++)
                    {
                        Thread.Sleep(55);
                        IntPtr curFg = NativeWin32.GetForegroundWindow();
                        if (curFg != IntPtr.Zero && curFg != prevFg && !beforeHwnds.Contains(curFg.ToInt64()))
                        {
                            trackedPaint = curFg;
                            NativeWin32.TuckWindowBehindUser(curFg, prevFg, false);
                            break;
                        }
                    }

                    Thread guard = new Thread(delegate ()
                    {
                        try
                        {
                            IntPtr tracked = trackedPaint;
                            DateTime deadline = DateTime.UtcNow.AddMilliseconds(2200);
                            while (DateTime.UtcNow < deadline)
                            {
                                Thread.Sleep(75);
                                if (!NativeWin32.IsWindow(prevFg)) break;
                                if (tracked == IntPtr.Zero)
                                {
                                    List<WindowInfo> curWins = NativeWin32.ListWindows();
                                    for (int i = 0; i < curWins.Count; i++)
                                    {
                                        WindowInfo w = curWins[i];
                                        if (w == null || w.Hwnd == prevFg.ToInt64()) continue;
                                        bool isNewPaint = !beforeHwnds.Contains(w.Hwnd) &&
                                            ((w.Pid == launchedPid && launchedPid > 0) ||
                                             ((w.ProcessName ?? "").ToLowerInvariant().Contains("mspaint")));
                                        if (isNewPaint)
                                        {
                                            tracked = new IntPtr(w.Hwnd);
                                            break;
                                        }
                                    }
                                }
                                if (tracked != IntPtr.Zero)
                                {
                                    if (!NativeWin32.IsWindow(tracked)) break;
                                    if (NativeWin32.GetForegroundWindow() == tracked)
                                    {
                                        NativeWin32.TuckWindowBehindUser(tracked, prevFg, false);
                                    }
                                }
                                else
                                {
                                    IntPtr curFg = NativeWin32.GetForegroundWindow();
                                    if (curFg != IntPtr.Zero && curFg != prevFg && !beforeHwnds.Contains(curFg.ToInt64()))
                                    {
                                        tracked = curFg;
                                        NativeWin32.TuckWindowBehindUser(curFg, prevFg, false);
                                    }
                                }
                            }
                        }
                        catch { }
                    });
                    guard.IsBackground = true;
                    guard.Start();
                }
            }
            catch { }
        }

        private static void FloodFillBitmap(Bitmap bmp, int startX, int startY, Color fillColor)
        {
            if (bmp == null) return;
            int w = bmp.Width, h = bmp.Height;
            if (startX < 0 || startX >= w || startY < 0 || startY >= h) return;
            Color target = bmp.GetPixel(startX, startY);
            if (Math.Abs(target.R - fillColor.R) <= 4 && Math.Abs(target.G - fillColor.G) <= 4 && Math.Abs(target.B - fillColor.B) <= 4)
                return;

            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
            try
            {
                int stride = bd.Stride;
                byte[] buf = new byte[Math.Abs(stride) * h];
                Marshal.Copy(bd.Scan0, buf, 0, buf.Length);
                bool[] vis = new bool[w * h];
                Queue<int> q = new Queue<int>();
                q.Enqueue(startY * w + startX);
                vis[startY * w + startX] = true;
                int tr = target.R, tg = target.G, tb = target.B;
                byte fr = fillColor.R, fg = fillColor.G, fb = fillColor.B;

                while (q.Count > 0)
                {
                    int idx = q.Dequeue();
                    int px = idx % w;
                    int py = idx / w;
                    int off = py * stride + px * 4;
                    buf[off] = fb;
                    buf[off + 1] = fg;
                    buf[off + 2] = fr;
                    buf[off + 3] = 255;

                    int[] nxs = new int[] { px - 1, px + 1, px, px };
                    int[] nys = new int[] { py, py, py - 1, py + 1 };
                    for (int k = 0; k < 4; k++)
                    {
                        int nx = nxs[k], ny = nys[k];
                        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                        int nIdx = ny * w + nx;
                        if (vis[nIdx]) continue;
                        int nOff = ny * stride + nx * 4;
                        int diff = Math.Abs(buf[nOff + 2] - tr) + Math.Abs(buf[nOff + 1] - tg) + Math.Abs(buf[nOff] - tb);
                        if (diff <= 36)
                        {
                            vis[nIdx] = true;
                            q.Enqueue(nIdx);
                        }
                    }
                }
                Marshal.Copy(buf, 0, bd.Scan0, buf.Length);
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
        }

        private static Dictionary<string, object> ExecuteBackgroundSemanticDraw(Dictionary<string, object> args)
        {
            List<object> cmds = JsonLite.GetList(args, "commands");
            if (cmds == null) throw new ArgumentException("Missing 'commands' array for desktop_paint action='draw'");
            int w = Math.Max(200, Math.Min(2560, JsonLite.GetInt(args, "width", 1280)));
            int h = Math.Max(150, Math.Min(1600, JsonLite.GetInt(args, "height", 760)));
            string outDir = JsonLite.GetStr(args, "out_dir", ScreenCapture.TempDir);
            Directory.CreateDirectory(outDir);
            string baseImg = JsonLite.GetStr(args, "image_path", "");
            bool clear = JsonLite.GetBool(args, "clear", true);
            bool openInPaint = JsonLite.GetBool(args, "open_in_paint", true);

            Bitmap bmp;
            if (!clear && !string.IsNullOrEmpty(baseImg) && File.Exists(baseImg))
            {
                using (Bitmap loaded = new Bitmap(baseImg))
                {
                    bmp = new Bitmap(loaded.Width, loaded.Height, PixelFormat.Format32bppArgb);
                    using (Graphics g0 = Graphics.FromImage(bmp)) g0.DrawImage(loaded, 0, 0, loaded.Width, loaded.Height);
                }
            }
            else
            {
                bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
                using (Graphics g0 = Graphics.FromImage(bmp)) g0.Clear(Color.White);
            }

            int executed = 0;
            try
            {
                Color curCol = Color.Black;
                for (int i = 0; i < cmds.Count; i++)
                {
                    Dictionary<string, object> cmd = cmds[i] as Dictionary<string, object>;
                    if (cmd == null) continue;
                    string tool = JsonLite.GetStr(cmd, "tool", "brush").ToLowerInvariant();
                    string hex = JsonLite.GetStr(cmd, "color", JsonLite.GetStr(cmd, "hex", ""));
                    if (!string.IsNullOrEmpty(hex))
                    {
                        int cr, cg, cb;
                        ParseHexColor(hex, out cr, out cg, out cb);
                        curCol = Color.FromArgb(255, cr, cg, cb);
                    }
                    int opPct = Math.Max(5, Math.Min(100, JsonLite.GetInt(cmd, "opacity", 100)));
                    int alpha = (int)Math.Round(opPct * 2.55);
                    Color drawCol = (tool == "eraser" || tool == "ластик")
                        ? Color.White
                        : Color.FromArgb(alpha, curCol.R, curCol.G, curCol.B);

                    if (tool == "fill" || tool == "bucket" || tool == "заливка")
                    {
                        int fx = JsonLite.GetInt(cmd, "x", bmp.Width / 2);
                        int fy = JsonLite.GetInt(cmd, "y", bmp.Height / 2);
                        FloodFillBitmap(bmp, fx, fy, Color.FromArgb(255, curCol.R, curCol.G, curCol.B));
                        executed++;
                        continue;
                    }

                    List<object> rawPts = JsonLite.GetList(cmd, "points");
                    if (rawPts == null || rawPts.Count == 0) continue;
                    List<Point> pts = new List<Point>(rawPts.Count);
                    for (int p = 0; p < rawPts.Count; p++)
                    {
                        List<object> pair = rawPts[p] as List<object>;
                        if (pair != null && pair.Count >= 2)
                        {
                            pts.Add(new Point(
                                Convert.ToInt32(pair[0], CultureInfo.InvariantCulture),
                                Convert.ToInt32(pair[1], CultureInfo.InvariantCulture)));
                        }
                    }
                    if (pts.Count == 0) continue;
                    float sz = (tool == "pencil" || tool == "карандаш")
                        ? Math.Max(1.0f, JsonLite.GetInt(cmd, "size", 2))
                        : Math.Max(1.0f, JsonLite.GetInt(cmd, "size", 6));

                    using (Graphics g = Graphics.FromImage(bmp))
                    using (Pen pen = new Pen(drawCol, sz))
                    using (SolidBrush br = new SolidBrush(drawCol))
                    {
                        g.SmoothingMode = (tool == "pencil" || tool == "карандаш") ? SmoothingMode.None : SmoothingMode.AntiAlias;
                        pen.StartCap = LineCap.Round;
                        pen.EndCap = LineCap.Round;
                        pen.LineJoin = LineJoin.Round;
                        if (pts.Count == 1)
                        {
                            float rad = sz * 0.5f;
                            g.FillEllipse(br, pts[0].X - rad, pts[0].Y - rad, sz, sz);
                        }
                        else
                        {
                            g.DrawLines(pen, pts.ToArray());
                        }
                    }
                    executed++;
                }

                string outPng = Path.Combine(outDir, "rudex_paint_draw_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff") + ".png");
                bmp.Save(outPng, ImageFormat.Png);
                OpenImageInPaintQuietly(outPng, openInPaint);

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["mode"] = "background";
                res["zero_cursor_hijack"] = true;
                res["status"] = "completed";
                res["commands_executed"] = executed;
                res["canvas_rect"] = new int[] { 0, 0, bmp.Width, bmp.Height };
                res["paint_file"] = outPng;
                res["result_path"] = outPng;
                res["opened_in_paint"] = openInPaint;
                return res;
            }
            finally
            {
                bmp.Dispose();
            }
        }

        private static Dictionary<string, object> ExecuteSemanticDraw(Uia3Engine uia, Dictionary<string, object> args)
        {
            if (ShouldUseBackgroundPaintMode(args))
            {
                return ExecuteBackgroundSemanticDraw(args);
            }
            bool clear = JsonLite.GetBool(args, "clear", false);
            PaintUiMap ui = InspectAndPreparePaint(uia, clear, true);
            List<object> cmds = JsonLite.GetList(args, "commands");
            if (cmds == null) throw new ArgumentException("Missing 'commands' array for desktop_paint action='draw'");

            int executed = 0;
            for (int i = 0; i < cmds.Count; i++)
            {
                Dictionary<string, object> cmd = cmds[i] as Dictionary<string, object>;
                if (cmd == null) continue;
                string tool = JsonLite.GetStr(cmd, "tool", "brush").ToLowerInvariant();
                string hex = JsonLite.GetStr(cmd, "color", JsonLite.GetStr(cmd, "hex", ""));
                if (!string.IsNullOrEmpty(hex))
                {
                    int cr, cg, cb;
                    ParseHexColor(hex, out cr, out cg, out cb);
                    SelectPaintColorRgb(ui, cr, cg, cb);
                }

                if (tool == "fill" || tool == "bucket")
                {
                    SelectPaintTool(ui, "fill");
                    int fx = ui.CanvasLeft + JsonLite.GetInt(cmd, "x", ui.CanvasWidth / 2);
                    int fy = ui.CanvasTop + JsonLite.GetInt(cmd, "y", ui.CanvasHeight / 2);
                    InputEngine.ClickUiReliable(fx, fy);
                    SelectPaintTool(ui, "brush");
                    executed++;
                    continue;
                }

                SelectPaintTool(ui, tool);
                SetBrushSize(uia, ui, JsonLite.GetInt(cmd, "size", 4));
                SetBrushOpacity(uia, ui, JsonLite.GetInt(cmd, "opacity", 100));

                List<object> rawPts = JsonLite.GetList(cmd, "points");
                if (rawPts != null && rawPts.Count >= 1)
                {
                    List<int[]> stroke = new List<int[]>(rawPts.Count);
                    for (int p = 0; p < rawPts.Count; p++)
                    {
                        List<object> pair = rawPts[p] as List<object>;
                        if (pair != null && pair.Count >= 2)
                        {
                            int px = ui.CanvasLeft + Convert.ToInt32(pair[0], CultureInfo.InvariantCulture);
                            int py = ui.CanvasTop + Convert.ToInt32(pair[1], CultureInfo.InvariantCulture);
                            stroke.Add(new int[] { px, py });
                        }
                    }
                    if (stroke.Count >= 1)
                    {
                        List<List<int[]>> one = new List<List<int[]>>(1);
                        one.Add(stroke);
                        InputEngine.PaintStrokesBatch(one, 7, 1, 1);
                        executed++;
                    }
                }
            }

            SetBrushOpacity(uia, ui, 100);
            Dictionary<string, object> res = BuildInspectResponse(ui);
            res["commands_executed"] = executed;
            return res;
        }

        private static Dictionary<string, object> ExecutePreviewOrPaint(Uia3Engine uia, Dictionary<string, object> args, bool previewOnly)
        {
            string imgPath = JsonLite.GetStr(args, "image_path", JsonLite.GetStr(args, "src_path", JsonLite.GetStr(args, "path", "")));
            if (string.IsNullOrEmpty(imgPath) || !File.Exists(imgPath))
                throw new ArgumentException("Reference image file not found: " + imgPath);

            string style = JsonLite.GetStr(args, "style", "masterpiece").Trim().ToLowerInvariant();
            int paletteSize = JsonLite.GetInt(args, "palette_size", 56);
            if (paletteSize < 12) paletteSize = 12;
            if (paletteSize > 96) paletteSize = 96;
            string detail = JsonLite.GetStr(args, "detail", "high").Trim().ToLowerInvariant();
            int margin = JsonLite.GetInt(args, "margin", 12);
            bool clear = JsonLite.GetBool(args, "clear", true);
            bool isWorker = JsonLite.GetBool(args, "_worker", false);
            string asyncMode = JsonLite.GetStr(args, "async", "auto").Trim().ToLowerInvariant();
            string outDir = JsonLite.GetStr(args, "out_dir", ScreenCapture.TempDir);
            Directory.CreateDirectory(outDir);

            bool bgMode = !previewOnly && !isWorker && ShouldUseBackgroundPaintMode(args);
            bool openInPaint = JsonLite.GetBool(args, "open_in_paint", true);

            PaintUiMap ui = null;
            int availW = JsonLite.GetInt(args, "max_width", JsonLite.GetInt(args, "width", 1370));
            int availH = JsonLite.GetInt(args, "max_height", JsonLite.GetInt(args, "height", 795));

            if (!previewOnly && !bgMode)
            {
                LiveHudOverlay.ShowStatus("Paint v5.2 · калибровка холста Windows 11 Paint", 2200);
                ui = InspectAndPreparePaint(uia, clear, true);
                availW = Math.Max(200, ui.CanvasWidth - margin * 2);
                availH = Math.Max(200, ui.CanvasHeight - margin * 2);
            }

            Stopwatch csw = Stopwatch.StartNew();
            CompiledPainting plan = CompilePrecisionMasterpiece(imgPath, availW, availH, style, paletteSize, detail, outDir, !bgMode);
            csw.Stop();

            double estSec = Math.Round(plan.Palette.Count * 0.30 + plan.TotalStrokes * 0.0092 + plan.TotalPoints * 0.00014, 1);

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["style"] = plan.Style;
            res["painting_size"] = new int[] { plan.OutW, plan.OutH };
            res["palette_colors"] = plan.Palette.Count;
            res["stage_groups"] = plan.Groups.Count;
            res["sketch_strokes"] = plan.SketchStrokes;
            res["coarse_strokes"] = plan.CoarseStrokes;
            res["medium_strokes"] = plan.MediumStrokes;
            res["fine_strokes"] = plan.FineStrokes;
            res["total_strokes"] = plan.TotalStrokes;
            res["total_points"] = plan.TotalPoints;
            res["mean_delta_e"] = Math.Round(plan.MeanDeltaE, 2);
            res["compile_ms"] = csw.ElapsedMilliseconds;
            if (!bgMode)
            {
                res["preview_path"] = plan.PreviewPath;
                res["zoom_path"] = plan.ZoomPath;
                res["estimated_draw_sec"] = estSec;
            }

            if (previewOnly)
            {
                res["preview_only"] = true;
                return res;
            }

            if (bgMode)
            {
                Stopwatch rsw = Stopwatch.StartNew();
                string outPng = Path.Combine(outDir, "rudex_paint_art_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff") + ".png");
                using (Bitmap canvas = new Bitmap(plan.OutW, plan.OutH, PixelFormat.Format24bppRgb))
                {
                    using (Graphics g0 = Graphics.FromImage(canvas)) g0.Clear(Color.White);
                    RenderGroupsOnBitmap(canvas, plan.Groups);
                    canvas.Save(outPng, ImageFormat.Png);
                }
                OpenImageInPaintQuietly(outPng, openInPaint);
                rsw.Stop();
                res["mode"] = "background";
                res["zero_cursor_hijack"] = true;
                res["status"] = "completed";
                res["strokes_drawn"] = plan.TotalStrokes;
                res["draw_ms"] = rsw.ElapsedMilliseconds;
                res["paint_file"] = outPng;
                res["result_path"] = outPng;
                res["opened_in_paint"] = openInPaint;
                return res;
            }

            bool runAsync = !isWorker && (asyncMode == "true" || asyncMode == "1" || (asyncMode == "auto" && estSec > 130.0));
            if (runAsync)
            {
                string exePath = Process.GetCurrentProcess().MainModule.FileName;
                string reqPath = Path.Combine(ScreenCapture.TempDir, "paint_worker_req.json");
                string outPath = Path.Combine(ScreenCapture.TempDir, "paint_worker_out.json");
                Dictionary<string, object> wArgs = new Dictionary<string, object>(args);
                wArgs["_worker"] = true;
                wArgs["async"] = "false";
                wArgs["clear"] = false; // Canvas was just prepared & cleared above!
                File.WriteAllText(reqPath, JsonLite.Serialize(wArgs), new UTF8Encoding(false));

                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = exePath;
                psi.Arguments = "--direct desktop_paint --req-file \"" + reqPath + "\" --out-file \"" + outPath + "\"";
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process wp = Process.Start(psi);
                int workerPid = 0;
                if (wp != null)
                {
                    try { workerPid = wp.Id; } catch { }
                    try { wp.Dispose(); } catch { }
                }

                int recTimer = Math.Max(30, (int)Math.Ceiling(estSec) + 5);
                Dictionary<string, object> initSt = new Dictionary<string, object>();
                initSt["status"] = "running";
                initSt["pid"] = workerPid;
                initSt["percent"] = 0;
                initSt["strokes_drawn"] = 0;
                initSt["total_strokes"] = plan.TotalStrokes;
                initSt["palette_colors"] = plan.Palette.Count;
                initSt["eta_sec"] = (int)Math.Ceiling(estSec);
                initSt["preview_path"] = plan.PreviewPath;
                initSt["mean_delta_e"] = Math.Round(plan.MeanDeltaE, 2);
                WriteJobStateSafe(initSt);

                res["status"] = "running_async";
                res["async"] = true;
                res["pid"] = workerPid;
                res["recommended_timer_sec"] = recTimer;
                res["next_step"] = "Call schedule(DurationSeconds=" + recTimer + ") ONCE without polling, then call desktop_paint({\"action\":\"status\"}) to get result_path.";
                return res;
            }

            int curPid = Process.GetCurrentProcess().Id;
            int originX = ui.CanvasLeft + (ui.CanvasWidth - plan.OutW) / 2;
            int originY = ui.CanvasTop + (ui.CanvasHeight - plan.OutH) / 2;

            Stopwatch dsw = Stopwatch.StartNew();
            int drawnStrokes = 0;
            int colorChanges = 0;
            string lastStage = "";
            string activeTool = "brush";
            bool canvasVerified = false;
            byte[] canvasBeforeFirst = SampleCanvasGrid(ui);

            try
            {
                for (int gIdx = 0; gIdx < plan.Groups.Count; gIdx++)
                {
                    string fs = NativeWin32.CheckFailSafe(true);
                    if (fs != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fs);

                    if (NativeWin32.GetForegroundWindow().ToInt64() != ui.Hwnd)
                    {
                        NativeWin32.FocusWindow(new IntPtr(ui.Hwnd));
                        Thread.Sleep(40);
                    }

                    PaintStageGroup grp = plan.Groups[gIdx];
                    if (grp.Strokes == null || grp.Strokes.Count == 0) continue;

                    if (grp.StageName != lastStage)
                    {
                        lastStage = grp.StageName;
                        LiveHudOverlay.ShowStatus("Paint · " + lastStage, 3500);
                    }

                    int prevR = ui.ActiveR, prevG = ui.ActiveG, prevB = ui.ActiveB;
                    SelectPaintColorRgb(ui, grp.R, grp.G, grp.B);
                    if (ui.ActiveR != prevR || ui.ActiveG != prevG || ui.ActiveB != prevB) colorChanges++;

                    string grpTool = string.IsNullOrEmpty(grp.ToolName) ? "brush" : grp.ToolName;
                    if (grpTool == "fill_center")
                    {
                        if (ui.FillEl != null)
                        {
                            SelectPaintTool(ui, "fill");
                            int fx = originX + plan.OutW / 2;
                            int fy = originY + plan.OutH / 2;
                            InputEngine.ClickModalFast(fx, fy);
                            SelectPaintTool(ui, "brush");
                            activeTool = "brush";
                            drawnStrokes++;
                        }
                        else
                        {
                            if (activeTool != "brush") { SelectPaintTool(ui, "brush"); activeTool = "brush"; }
                            SetBrushSize(uia, ui, 32);
                            SetBrushOpacity(uia, ui, 100);
                            List<List<int[]>> fallbackZig = BuildSolidFrameUndercoat(plan.OutW, plan.OutH, 14, 22);
                            List<List<int[]>> absZig = OffsetStrokes(fallbackZig, originX, originY);
                            drawnStrokes += InputEngine.PaintStrokesBatch(absZig, 14, 2, 3);
                        }
                        continue;
                    }

                    if (grpTool != activeTool)
                    {
                        SelectPaintTool(ui, grpTool);
                        activeTool = grpTool;
                        ui.ActiveSize = -1;
                    }

                    SetBrushSize(uia, ui, grp.BrushPx);
                    if (grpTool == "brush") SetBrushOpacity(uia, ui, grp.OpacityPct);

                    List<List<int[]>> screenStrokes = OffsetStrokes(grp.Strokes, originX, originY);

                    int subPx = grp.BrushPx >= 24 ? 14 : (grp.BrushPx >= 12 ? 10 : (grp.BrushPx >= 4 ? 7 : 5));
                    drawnStrokes += InputEngine.PaintStrokesBatch(screenStrokes, subPx, 2, 3);

                    if ((gIdx & 3) == 0 || gIdx == plan.Groups.Count - 1)
                    {
                        int pct = (plan.TotalStrokes > 0) ? Math.Min(99, (drawnStrokes * 100) / plan.TotalStrokes) : 50;
                        double elapsedSec = Math.Max(0.2, dsw.ElapsedMilliseconds / 1000.0);
                        int remSec = (drawnStrokes > 40 && plan.TotalStrokes > drawnStrokes)
                            ? (int)Math.Ceiling((elapsedSec / drawnStrokes) * (plan.TotalStrokes - drawnStrokes))
                            : (int)Math.Max(1.0, estSec - elapsedSec);
                        Dictionary<string, object> prog = new Dictionary<string, object>();
                        prog["status"] = "running";
                        prog["pid"] = curPid;
                        prog["stage"] = lastStage;
                        prog["percent"] = pct;
                        prog["strokes_drawn"] = drawnStrokes;
                        prog["total_strokes"] = plan.TotalStrokes;
                        prog["color_switches"] = colorChanges;
                        prog["palette_colors"] = plan.Palette.Count;
                        prog["eta_sec"] = remSec;
                        WriteJobStateSafe(prog);
                    }

                    if (!canvasVerified && drawnStrokes >= 20)
                    {
                        int changed = CountChangedCanvasSamples(ui, canvasBeforeFirst);
                        if (changed < 2)
                        {
                            InputEngine.SendKey("Escape", 1);
                            Thread.Sleep(70);
                            if (ui.BrushEl != null) { InputEngine.ClickUiReliable(ui.BrushEl.Cx, ui.BrushEl.Cy); Thread.Sleep(120); }
                            SelectPaintColorRgb(ui, grp.R, grp.G, grp.B);
                            InputEngine.PaintStrokesBatch(screenStrokes.GetRange(0, Math.Min(12, screenStrokes.Count)), subPx, 2, 2);
                            if (CountChangedCanvasSamples(ui, canvasBeforeFirst) < 2)
                                throw new InvalidOperationException("CLOSED_LOOP_ABORT: Paint canvas pixels did not change after drawing strokes.");
                        }
                        canvasVerified = true;
                    }
                }

                if (activeTool != "brush") SelectPaintTool(ui, "brush");
                SetBrushOpacity(uia, ui, 100);
                dsw.Stop();

                LiveHudOverlay.Hide();
                Thread.Sleep(60);
                string resultPath = Path.Combine(outDir, "paint_result_" + DateTime.UtcNow.ToString("HHmmss_fff") + ".jpg");
                using (Bitmap canvasBmp = ScreenCapture.CaptureRegion(ui.CanvasLeft, ui.CanvasTop, ui.CanvasWidth, ui.CanvasHeight))
                {
                    canvasBmp.Save(resultPath, ImageFormat.Jpeg);
                }

                res["status"] = "completed";
                res["hwnd"] = ui.Hwnd;
                res["canvas_rect"] = new int[] { ui.CanvasLeft, ui.CanvasTop, ui.CanvasWidth, ui.CanvasHeight };
                res["painting_origin"] = new int[] { originX, originY };
                res["strokes_drawn"] = drawnStrokes;
                res["color_switches"] = colorChanges;
                res["draw_ms"] = dsw.ElapsedMilliseconds;
                res["result_path"] = resultPath;
                WriteJobStateSafe(res);
                return res;
            }
            catch (Exception ex)
            {
                Dictionary<string, object> errSt = new Dictionary<string, object>();
                errSt["status"] = "failed";
                errSt["error"] = ex.Message;
                errSt["strokes_drawn"] = drawnStrokes;
                WriteJobStateSafe(errSt);
                throw;
            }
        }

        // ============================================================================================
        // v4.0 PAINTER'S OCCLUSION + CHAMFER DISTANCE-TRANSFORM MULTI-BRUSH ENGINE
        // Mathematical guarantee: 0.0px bleed onto finished regions, 2px anti-seam underlap into
        // upcoming layers, serpentine boustrophedon fills, and 1px razor-sharp final details/linework!
        // ============================================================================================
        private static CompiledPainting CompilePrecisionMasterpiece(
            string srcPath, int maxW, int maxH, string style, int paletteSize, string detail, string outDir, bool savePreviewFiles)
        {
            Bitmap refBmp = null;
            Bitmap simBmp = null;
            try
            {
            using (Bitmap raw = (Bitmap)Bitmap.FromFile(srcPath))
            {
                double sc = Math.Min((double)maxW / Math.Max(1, raw.Width), (double)maxH / Math.Max(1, raw.Height));
                int capLong = (detail == "ultra") ? 880 : ((detail == "normal") ? 680 : 795);
                if (Math.Max(raw.Width * sc, raw.Height * sc) > capLong)
                {
                    sc = (double)capLong / Math.Max(raw.Width, raw.Height);
                }
                int outW = Math.Max(96, (int)Math.Round(raw.Width * sc));
                int outH = Math.Max(96, (int)Math.Round(raw.Height * sc));
                refBmp = new Bitmap(outW, outH, PixelFormat.Format24bppRgb);
                using (Graphics g = Graphics.FromImage(refBmp))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.SmoothingMode = SmoothingMode.HighQuality;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(raw, 0, 0, outW, outH);
                }
            }

            int W = refBmp.Width;
            int H = refBmp.Height;
            byte[,] rawR = new byte[W, H], rawG = new byte[W, H], rawB = new byte[W, H];
            ExtractBitmapRgb(refBmp, rawR, rawG, rawB, W, H);

            // Mild edge-preserving 3x3 bilateral denoise (wipes JPEG mosquito blocks while keeping 1px lines crisp!)
            byte[,] refR = new byte[W, H], refG = new byte[W, H], refB = new byte[W, H];
            BilateralClean3x3(rawR, rawG, rawB, refR, refG, refB, W, H);

            double[,] refL = new double[W, H], refA = new double[W, H], refLabB = new double[W, H];
            for (int y = 0; y < H; y++)
            {
                for (int x = 0; x < W; x++)
                {
                    double l, a, lb;
                    RgbToLabFast(refR[x, y], refG[x, y], refB[x, y], out l, out a, out lb);
                    refL[x, y] = l; refA[x, y] = a; refLabB[x, y] = lb;
                }
            }

            double[,] edgeMag = new double[W, H];
            double[,] tx = new double[W, H], ty = new double[W, H];
            ComputeEdgeField(refL, refA, refLabB, W, H, edgeMag, tx, ty);

            bool sketchOnly = (style == "sketch" || style == "lineart" || style == "manga" || style == "bw");
            List<PaintStageGroup> allGroups = new List<PaintStageGroup>();
            int sketchCnt = 0, coarseCnt = 0, medCnt = 0, fineCnt = 0;
            List<PaletteEntry> orderedPalette = new List<PaletteEntry>();

            if (sketchOnly)
            {
                orderedPalette = BuildMonochromePalette();
                List<List<int[]>> t1, t2, t3;
                ExtractCrispContours(refL, edgeMag, tx, ty, W, H, detail, out t1, out t2, out t3);
                if (t1.Count > 0) allGroups.Add(MakeGroup("Эскиз · тонкие линии (1px)", 1, 2, 100, 45, 45, 50, OrderChainsNearest(t1)));
                if (t2.Count > 0) allGroups.Add(MakeGroup("Контур · основные линии (2px)", 2, 3, 100, 15, 15, 18, OrderChainsNearest(t2)));
                if (t3.Count > 0) allGroups.Add(MakeGroup("Акценты · глубокие тени (4px)", 4, 5, 100, 0, 0, 0, OrderChainsNearest(t3)));
                sketchCnt = t1.Count + t2.Count + t3.Count;
            }
            else
            {
                // 1. Build High-Fidelity K-Means++ Palette balanced across smooth gradients, chroma accents & crisp lineart!
                List<PaletteEntry> rawPal = BuildDetailWeightedPalette(refR, refG, refB, refL, refA, refLabB, edgeMag, W, H, paletteSize);

                // 2. Assign every pixel (x,y) to its perceptual palette color, with smooth-gradient 6x2 macro-feathering
                // ONLY inside ultra-smooth zones (edgeMag < 6.5) to eliminate artificial Mach-band contour rings!
                int[,] label = AssignPaletteWithSmoothFeathering(rawPal, refL, refA, refLabB, edgeMag, W, H);

                // Despeckle isolated 1-pixel JPEG quantization dots (ONLY where edgeMag is flat < 14 so 1px lines stay 100% intact!)
                int[,] cleanLabel = (int[,])label.Clone();
                for (int y = 1; y < H - 1; y++)
                {
                    for (int x = 1; x < W - 1; x++)
                    {
                        if (edgeMag[x, y] >= 14.0) continue;
                        int c = label[x, y];
                        int n0 = label[x - 1, y], n1 = label[x + 1, y], n2 = label[x, y - 1], n3 = label[x, y + 1];
                        if (n0 != c && n0 == n1 && n0 == n2) cleanLabel[x, y] = n0;
                        else if (n0 != c && n0 == n1 && n0 == n3) cleanLabel[x, y] = n0;
                        else if (n2 != c && n2 == n3 && n2 == n0) cleanLabel[x, y] = n2;
                    }
                }
                label = cleanLabel;

                // Compute pixel count and average edge sharpness per palette color for Painter's Back-to-Front Layer Order
                for (int i = 0; i < rawPal.Count; i++) { rawPal[i].PixelCount = 0; rawPal[i].AvgEdge = 0; }
                for (int y = 0; y < H; y++)
                {
                    for (int x = 0; x < W; x++)
                    {
                        int c = label[x, y];
                        rawPal[c].PixelCount++;
                        rawPal[c].AvgEdge += edgeMag[x, y];
                    }
                }

                for (int i = 0; i < rawPal.Count; i++)
                {
                    PaletteEntry p = rawPal[i];
                    if (p.PixelCount > 0) p.AvgEdge /= p.PixelCount;
                    double areaFrac = (double)p.PixelCount / Math.Max(1, W * H);
                    // Low LayerPriority = painted FIRST (large smooth light/mid background zones)
                    // High LayerPriority = painted LAST (small details, saturated hearts/eyes, and crisp dark lineart!)
                    bool isDarkInk = (p.L < 38.0 && p.AvgEdge > 14.0);
                    p.LayerPriority = (1.0 - Math.Min(1.0, areaFrac * 6.0)) * 35.0
                                    + p.AvgEdge * 1.15
                                    + (100.0 - p.L) * 0.28
                                    + (isDarkInk ? 60.0 : 0.0);
                    if (p.PixelCount > 0) orderedPalette.Add(p);
                }

                orderedPalette.Sort(delegate(PaletteEntry a, PaletteEntry b)
                {
                    return a.LayerPriority.CompareTo(b.LayerPriority);
                });

                int[] origToRank = new int[rawPal.Count];
                for (int r = 0; r < orderedPalette.Count; r++)
                {
                    origToRank[orderedPalette[r].OriginalIdx] = r;
                }

                int[,] rankMap = new int[W, H];
                for (int y = 0; y < H; y++)
                    for (int x = 0; x < W; x++)
                        rankMap[x, y] = origToRank[label[x, y]];

                // Reinforce 1-2px artist valley lines (tile grout, finger/toe creases, fabric seams, hair strands)
                // directly in rankMap so they stay continuous instead of fragmenting across palette quantization!
                ReinforceCrispValleyLinesInRankMap(refL, refA, refLabB, tx, ty, orderedPalette, rankMap, W, H);

                // STAGE 1A (0.12s): Instant Sealed Frame + Bucket Fill ('Заливка') of Layer 0 on clean white canvas!
                // Executed BEFORE sketch lines so zero closed sketch loops can trap the flood-fill!
                if (orderedPalette.Count > 0)
                {
                    PaletteEntry basePe = orderedPalette[0];
                    List<List<int[]>> edgeTrim = BuildCrispFramePerimeter(W, H, 3);
                    allGroups.Add(MakeGroupTool("Этап 1/4 · Грунтовка холста и эскиз", "brush", 4, 5, 100, basePe.R, basePe.G, basePe.B, edgeTrim));
                    List<List<int[]>> centerSeed = new List<List<int[]>>(1);
                    List<int[]> pt = new List<int[]>(1);
                    pt.Add(new int[] { W / 2, H / 2 });
                    centerSeed.Add(pt);
                    allGroups.Add(MakeGroupTool("Этап 1/4 · Грунтовка холста и эскиз", "fill_center", 1, 1, 100, basePe.R, basePe.G, basePe.B, centerSeed));
                    coarseCnt += 2;
                }

                // STAGE 1B (1.5s): Crisp True-1px Pencil Layout Sketch on primed canvas!
                if (style != "pure_color")
                {
                    List<List<int[]>> sketchChains = ExtractCleanSketch(edgeMag, tx, ty, W, H, 130);
                    if (sketchChains.Count > 0)
                    {
                        allGroups.Add(MakeGroupTool("Этап 1/4 · Карандашный эскиз (1px)", "pencil", 1, 1, 100, 48, 44, 52, OrderChainsNearest(sketchChains)));
                        sketchCnt = sketchChains.Count;
                    }
                }

                // STAGES 2..4: Exact Painter's Occlusion + 6-Tier Distance-Transform Multi-Brush (32->16->8->4->2->1) for Layers 1..K-1!
                int totalRanks = orderedPalette.Count;
                for (int rank = 1; rank < totalRanks; rank++)
                {
                    PaletteEntry pe = orderedPalette[rank];
                    string stageLabel;
                    if (rank < totalRanks * 32 / 100) stageLabel = "Этап 2/4 · Фон и базовые плоскости";
                    else if (rank < totalRanks * 74 / 100) stageLabel = "Этап 3/4 · Объём, одежда и светотень";
                    else stageLabel = "Этап 4/4 · Тонкие детали, блики и контуры";

                    List<List<int[]>> s32, s16, s8, s4, s2, s1;
                    DecomposeColorLayerMultiBrush(rank, rankMap, edgeMag, W, H, out s32, out s16, out s8, out s4, out s2, out s1);

                    if (s32.Count > 0) { allGroups.Add(MakeGroup(stageLabel, 32, 30, 100, pe.R, pe.G, pe.B, s32)); coarseCnt += s32.Count; }
                    if (s16.Count > 0) { allGroups.Add(MakeGroup(stageLabel, 16, 15, 100, pe.R, pe.G, pe.B, s16)); coarseCnt += s16.Count; }
                    if (s8.Count > 0)  { allGroups.Add(MakeGroup(stageLabel, 8,  8,  100, pe.R, pe.G, pe.B, s8));  coarseCnt += s8.Count; }
                    if (s4.Count > 0)  { allGroups.Add(MakeGroup(stageLabel, 4,  5,  100, pe.R, pe.G, pe.B, s4));  medCnt += s4.Count; }
                    if (s2.Count > 0)  { allGroups.Add(MakeGroup(stageLabel, 2,  3,  100, pe.R, pe.G, pe.B, s2));  medCnt += s2.Count; }
                    if (s1.Count > 0)  { allGroups.Add(MakeGroup(stageLabel, 1,  2,  100, pe.R, pe.G, pe.B, s1));  fineCnt += s1.Count; }
                }

                // STAGE 4 FINALE: True 1-Pixel Pencil ('Карандаш' Size=1) Razor Micro-Lineart for deepest dark ink contours!
                if (orderedPalette.Count > 1)
                {
                    PaletteEntry inkPe = orderedPalette[orderedPalette.Count - 1];
                    if (inkPe.L < 36.0)
                    {
                        List<List<int[]>> microInk = ExtractRazorDarkPencilValleys(refL, tx, ty, W, H, 160);
                        if (microInk.Count > 0)
                        {
                            allGroups.Add(MakeGroupTool("Этап 4/4 · Финальное перо 1px", "pencil", 1, 1, 100, inkPe.R, inkPe.G, inkPe.B, OrderChainsNearest(microInk)));
                            fineCnt += microInk.Count;
                        }
                    }
                }
            }

            // Simulate exact MS Paint brush widths on white canvas & compute objective Mean ΔE vs Reference!
            simBmp = new Bitmap(W, H, PixelFormat.Format24bppRgb);
            using (Graphics sg = Graphics.FromImage(simBmp))
            {
                sg.Clear(Color.White);
                sg.SmoothingMode = SmoothingMode.AntiAlias;
            }
            RenderGroupsOnBitmap(simBmp, allGroups);

            double meanDe = ComputeMeanDeltaE(simBmp, refL, refA, refLabB, W, H);
            string previewPath = "";
            string zoomPath = "";
            if (savePreviewFiles)
            {
                string stamp = DateTime.UtcNow.ToString("HHmmss_fff");
                previewPath = Path.Combine(outDir, "paint_preview_" + stamp + ".png");
                zoomPath = Path.Combine(outDir, "paint_zoom_" + stamp + ".png");
                SaveSideBySidePreview(refBmp, simBmp, edgeMag, previewPath, zoomPath);
            }
            ThreadPool.QueueUserWorkItem(delegate { ScreenCapture.CleanupOldShots(); });

            refBmp.Dispose();
            refBmp = null;
            simBmp.Dispose();
            simBmp = null;

            CompiledPainting cp = new CompiledPainting();
            cp.OutW = W;
            cp.OutH = H;
            cp.Style = sketchOnly ? "sketch" : "masterpiece";
            cp.Palette = orderedPalette;
            cp.Groups = allGroups;
            cp.SketchStrokes = sketchCnt;
            cp.CoarseStrokes = coarseCnt;
            cp.MediumStrokes = medCnt;
            cp.FineStrokes = fineCnt;
            cp.TotalStrokes = sketchCnt + coarseCnt + medCnt + fineCnt;
            int pts = 0;
            for (int i = 0; i < allGroups.Count; i++)
                for (int j = 0; j < allGroups[i].Strokes.Count; j++)
                    pts += allGroups[i].Strokes[j].Count;
            cp.TotalPoints = pts;
            cp.MeanDeltaE = meanDe;
            cp.PreviewPath = previewPath;
            cp.ZoomPath = zoomPath;
            return cp;
            }
            finally
            {
                if (refBmp != null) { try { refBmp.Dispose(); } catch { } }
                if (simBmp != null) { try { simBmp.Dispose(); } catch { } }
            }
        }

        private static int[,] AssignPaletteWithSmoothFeathering(
            List<PaletteEntry> rawPal,
            double[,] refL, double[,] refA, double[,] refLabB,
            double[,] edgeMag, int W, int H)
        {
            // 4x4 Bayer matrix mapped onto horizontal 5x2 brush-aligned stipple cells so smooth shading
            // (white shorts, skin gradients, cabinet doors) blends seamlessly without Mach-band steps!
            double[,] bayer4 = new double[,]
            {
                { -0.4375,  0.0625, -0.3125,  0.1875 },
                {  0.3125, -0.1875,  0.4375, -0.0625 },
                { -0.2500,  0.2500, -0.3750,  0.1250 },
                {  0.5000,  0.0000,  0.3750, -0.1250 }
            };

            int[,] label = new int[W, H];
            for (int y = 0; y < H; y++)
            {
                int by = (y / 3) & 3;
                for (int x = 0; x < W; x++)
                {
                    double l = refL[x, y], a = refA[x, y], b = refLabB[x, y];
                    double em = edgeMag[x, y];
                    if (em >= 5.8)
                    {
                        label[x, y] = FindNearestPalette(rawPal, l, a, b);
                        continue;
                    }

                    // Smooth interior: find 1st and 2nd nearest palette colors
                    int best1 = 0, best2 = 0;
                    double d1 = double.MaxValue, d2 = double.MaxValue;
                    for (int i = 0; i < rawPal.Count; i++)
                    {
                        PaletteEntry p = rawPal[i];
                        double d = (p.L - l) * (p.L - l) + (p.A - a) * (p.A - a) + (p.LabB - b) * (p.LabB - b);
                        if (d < d1)
                        {
                            d2 = d1; best2 = best1;
                            d1 = d;  best1 = i;
                        }
                        else if (d < d2)
                        {
                            d2 = d;  best2 = i;
                        }
                    }

                    if (best1 != best2 && d2 > 1e-6)
                    {
                        PaletteEntry p1 = rawPal[best1], p2 = rawPal[best2];
                        double dA = Math.Abs(p1.A - p2.A);
                        double dB = Math.Abs(p1.LabB - p2.LabB);
                        bool sameHueFamily = (dA <= 2.6 && dB <= 2.8 && (p1.A * p2.A >= -0.4) && (p1.LabB * p2.LabB >= -0.4));
                        if (sameHueFamily)
                        {
                            double pairDe = Math.Sqrt((p1.L - p2.L) * (p1.L - p2.L) + dA * dA + dB * dB);
                            // Only feather closely related neighboring tones of the SAME hue family (never cross warm skin with cool grey/lavender!)
                            if (pairDe <= 6.2)
                            {
                                double s1 = Math.Sqrt(d1), s2 = Math.Sqrt(d2);
                                double ratio = s1 / (s1 + s2);
                                double taper = (5.8 - em) / 5.8;
                                int bx = (x / 6) & 3;
                                double thresh = 0.50 + bayer4[by, bx] * 0.24 * taper;
                                if (ratio > thresh)
                                {
                                    label[x, y] = best2;
                                    continue;
                                }
                            }
                        }
                    }
                    label[x, y] = best1;
                }
            }
            return label;
        }

        private static void ReinforceCrispValleyLinesInRankMap(
            double[,] L, double[,] A, double[,] B,
            double[,] tx, double[,] ty,
            List<PaletteEntry> orderedPalette, int[,] rankMap, int W, int H)
        {
            byte[,] strongMask = new byte[W, H];
            byte[,] subtleMask = new byte[W, H];
            for (int y = 3; y < H - 3; y++)
            {
                for (int x = 3; x < W - 3; x++)
                {
                    double nx = -ty[x, y];
                    double ny = tx[x, y];
                    int x1p = x + (int)Math.Round(nx), y1p = y + (int)Math.Round(ny);
                    int x1m = x - (int)Math.Round(nx), y1m = y - (int)Math.Round(ny);
                    int x2p = x + (int)Math.Round(nx * 2.0), y2p = y + (int)Math.Round(ny * 2.0);
                    int x2m = x - (int)Math.Round(nx * 2.0), y2m = y - (int)Math.Round(ny * 2.0);

                    double lc = L[x, y];
                    if (lc > L[x1p, y1p] + 0.25 || lc > L[x1m, y1m] + 0.25) continue;
                    double sideMin = Math.Min(L[x2p, y2p], L[x2m, y2m]);
                    double dip = sideMin - lc;
                    if (dip >= 4.8)
                    {
                        strongMask[x, y] = 1;
                        subtleMask[x, y] = 1;
                    }
                    else if (dip >= 2.8)
                    {
                        subtleMask[x, y] = 1;
                    }
                }
            }

            // Subtle geometric valleys (tile grout, woven basket ribs) require longer >=11px chains; strong creases >=6px
            List<List<int[]>> vChains = TraceBinaryMaskChains(subtleMask, tx, ty, W, H, 11, 180);
            List<List<int[]>> sChains = TraceBinaryMaskChains(strongMask, tx, ty, W, H, 6, 160);
            vChains.AddRange(sChains);

            for (int i = 0; i < vChains.Count; i++)
            {
                List<int[]> ch = vChains[i];
                double sumL = 0, sumA = 0, sumB = 0;
                for (int p = 0; p < ch.Count; p++)
                {
                    int px = ch[p][0], py = ch[p][1];
                    sumL += L[px, py];
                    sumA += A[px, py];
                    sumB += B[px, py];
                }
                double mL = sumL / ch.Count;
                double mA = sumA / ch.Count;
                double mB = sumB / ch.Count;
                int bestRank = FindNearestPalette(orderedPalette, mL - 1.2, mA, mB);
                for (int p = 0; p < ch.Count; p++)
                {
                    int px = ch[p][0], py = ch[p][1];
                    if (bestRank > rankMap[px, py])
                    {
                        rankMap[px, py] = bestRank;
                    }
                }
            }
        }

        private static List<List<int[]>> BuildSolidFrameUndercoat(int W, int H, int padInset, int rowStep)
        {
            List<int[]> zig = new List<int[]>();
            int x0 = Math.Max(3, padInset);
            int x1 = Math.Max(x0 + 4, W - 1 - padInset);
            int y0 = Math.Max(3, padInset);
            int y1 = Math.Max(y0 + 4, H - 1 - padInset);
            bool l2r = true;
            for (int y = y0; y <= y1; y += rowStep)
            {
                if (l2r) { zig.Add(new int[] { x0, y }); zig.Add(new int[] { x1, y }); }
                else     { zig.Add(new int[] { x1, y }); zig.Add(new int[] { x0, y }); }
                l2r = !l2r;
            }
            if ((y1 - y0) % rowStep != 0)
            {
                if (l2r) { zig.Add(new int[] { x0, y1 }); zig.Add(new int[] { x1, y1 }); }
                else     { zig.Add(new int[] { x1, y1 }); zig.Add(new int[] { x0, y1 }); }
            }
            List<List<int[]>> list = new List<List<int[]>>(1);
            list.Add(zig);
            return list;
        }

        private static List<List<int[]>> BuildCrispFramePerimeter(int W, int H, int inset)
        {
            int x0 = Math.Max(1, inset), x1 = Math.Max(x0 + 2, W - 1 - inset);
            int y0 = Math.Max(1, inset), y1 = Math.Max(y0 + 2, H - 1 - inset);
            List<int[]> rect = new List<int[]>(5);
            rect.Add(new int[] { x0, y0 });
            rect.Add(new int[] { x1, y0 });
            rect.Add(new int[] { x1, y1 });
            rect.Add(new int[] { x0, y1 });
            rect.Add(new int[] { x0, y0 });
            List<List<int[]>> list = new List<List<int[]>>(1);
            list.Add(rect);
            return list;
        }

        private static List<List<int[]>> OffsetStrokes(List<List<int[]>> strokes, int ox, int oy)
        {
            List<List<int[]>> res = new List<List<int[]>>(strokes.Count);
            for (int s = 0; s < strokes.Count; s++)
            {
                List<int[]> rel = strokes[s];
                List<int[]> abs = new List<int[]>(rel.Count);
                for (int p = 0; p < rel.Count; p++)
                {
                    abs.Add(new int[] { ox + rel[p][0], oy + rel[p][1] });
                }
                res.Add(abs);
            }
            return res;
        }

        private static List<List<int[]>> ExtractRazorDarkPencilValleys(double[,] L, double[,] tx, double[,] ty, int W, int H, int maxChains)
        {
            byte[,] mask = new byte[W, H];
            for (int y = 3; y < H - 3; y++)
            {
                for (int x = 3; x < W - 3; x++)
                {
                    double lc = L[x, y];
                    if (lc > 38.0) continue;
                    double nx = -ty[x, y], ny = tx[x, y];
                    int x1p = x + (int)Math.Round(nx), y1p = y + (int)Math.Round(ny);
                    int x1m = x - (int)Math.Round(nx), y1m = y - (int)Math.Round(ny);
                    int x2p = x + (int)Math.Round(nx * 2.0), y2p = y + (int)Math.Round(ny * 2.0);
                    int x2m = x - (int)Math.Round(nx * 2.0), y2m = y - (int)Math.Round(ny * 2.0);
                    if (lc > L[x1p, y1p] + 0.2 || lc > L[x1m, y1m] + 0.2) continue;
                    if (Math.Min(L[x2p, y2p], L[x2m, y2m]) - lc >= 5.5) mask[x, y] = 1;
                }
            }
            List<List<int[]>> chains = TraceBinaryMaskChains(mask, tx, ty, W, H, 6, 150);
            chains.Sort(delegate(List<int[]> a, List<int[]> b) { return b.Count.CompareTo(a.Count); });
            if (chains.Count > maxChains) chains = chains.GetRange(0, maxChains);
            for (int i = 0; i < chains.Count; i++) chains[i] = SimplifyIntChain(chains[i], 0.55);
            return chains;
        }

        private static void DecomposeColorLayerMultiBrush(
            int rank, int[,] rankMap, double[,] edgeMag, int W, int H,
            out List<List<int[]>> strokes32,
            out List<List<int[]>> strokes16,
            out List<List<int[]>> strokes8,
            out List<List<int[]>> strokes4,
            out List<List<int[]>> strokes2,
            out List<List<int[]>> strokes1)
        {
            strokes32 = new List<List<int[]>>();
            strokes16 = new List<List<int[]>>();
            strokes8 = new List<List<int[]>>();
            strokes4 = new List<List<int[]>>();
            strokes2 = new List<List<int[]>>();
            strokes1 = new List<List<int[]>>();

            bool[,] need = new bool[W, H];
            bool[,] painted = new bool[W, H];
            int needCount = 0;
            int minX = W, maxX = -1, minY = H, maxY = -1;

            for (int y = 0; y < H; y++)
            {
                for (int x = 0; x < W; x++)
                {
                    if (rankMap[x, y] == rank)
                    {
                        need[x, y] = true;
                        needCount++;
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            if (needCount == 0) return;

            minX = Math.Max(0, minX - 4);
            maxX = Math.Min(W - 1, maxX + 4);
            minY = Math.Max(0, minY - 4);
            maxY = Math.Min(H - 1, maxY + 4);

            // Build 'safe' mask:
            // - Every pixel of THIS layer (rankMap == rank) is safe.
            // - Future layers (rankMap > rank) within 3px of 'need' are ALSO safe (3px underlap -> ZERO seams & fewer tiny strokes!).
            // - Past already-painted layers (rankMap < rank) are STRICTLY FORBIDDEN (!safe -> 0.0px bleed!).
            bool[,] safe = new bool[W, H];
            for (int y = minY; y <= maxY; y++)
            {
                for (int x = minX; x <= maxX; x++)
                {
                    if (need[x, y])
                    {
                        safe[x, y] = true;
                    }
                    else if (rankMap[x, y] > rank)
                    {
                        bool nearNeed = false;
                        for (int dy = -3; dy <= 3 && !nearNeed; dy++)
                        {
                            int ny = y + dy;
                            if (ny < 0 || ny >= H) continue;
                            for (int dx = -3; dx <= 3; dx++)
                            {
                                int nx = x + dx;
                                if (nx >= 0 && nx < W && need[nx, ny]) { nearNeed = true; break; }
                            }
                        }
                        if (nearNeed) safe[x, y] = true;
                    }
                }
            }

            // Fast 2-pass Chamfer Distance Transform inside [minX..maxX, minY..maxY] (3=ortho, 4=diag -> divide by 3 for px radius)
            int[,] dist = new int[W, H];
            for (int y = minY; y <= maxY; y++)
            {
                for (int x = minX; x <= maxX; x++)
                {
                    if (!safe[x, y]) { dist[x, y] = 0; continue; }
                    int d = 999;
                    if (x == 0 || y == 0 || x == W - 1 || y == H - 1) d = 3;
                    else
                    {
                        if (dist[x - 1, y] + 3 < d) d = dist[x - 1, y] + 3;
                        if (dist[x, y - 1] + 3 < d) d = dist[x, y - 1] + 3;
                        if (dist[x - 1, y - 1] + 4 < d) d = dist[x - 1, y - 1] + 4;
                        if (dist[x + 1, y - 1] + 4 < d) d = dist[x + 1, y - 1] + 4;
                    }
                    dist[x, y] = d;
                }
            }
            for (int y = maxY; y >= minY; y--)
            {
                for (int x = maxX; x >= minX; x--)
                {
                    if (!safe[x, y]) continue;
                    int d = dist[x, y];
                    if (x + 1 < W && dist[x + 1, y] + 3 < d) d = dist[x + 1, y] + 3;
                    if (y + 1 < H && dist[x, y + 1] + 3 < d) d = dist[x, y + 1] + 3;
                    if (x + 1 < W && y + 1 < H && dist[x + 1, y + 1] + 4 < d) d = dist[x + 1, y + 1] + 4;
                    if (x > 0 && y + 1 < H && dist[x - 1, y + 1] + 4 < d) d = dist[x - 1, y + 1] + 4;
                    dist[x, y] = d;
                }
            }

            // Tier 0: Brush 32 (solid=30px -> safe radius 15px -> dist>=46; mark core rad=13, rowStep=20)
            if (needCount >= 420)
            {
                EmitSafeScanTier(need, painted, dist, minX, maxX, minY, maxY, W, H, 46, 15, 13, 20, strokes32);
            }
            // Tier 1: Brush 16 (solid=15px -> safe radius 7px -> dist>=22; mark core rad=6)
            if (needCount >= 120)
            {
                EmitSafeScanTier(need, painted, dist, minX, maxX, minY, maxY, W, H, 22, 7, 6, 9, strokes16);
            }
            // Tier 2: Brush 8 (solid=8px -> safe radius 4px -> dist>=12; mark core rad=3)
            if (needCount >= 28)
            {
                EmitSafeScanTier(need, painted, dist, minX, maxX, minY, maxY, W, H, 12, 4, 3, 4, strokes8);
            }
            // Tier 3: Brush 4 (solid=5px -> safe radius 2px -> dist>=7; mark core rad=2)
            if (needCount >= 8)
            {
                EmitSafeScanTier(need, painted, dist, minX, maxX, minY, maxY, W, H, 7, 2, 2, 2, strokes4);
            }
            // Tier 4: Brush 2 (solid=3px -> safe radius 1px -> dist>=4; mark core rad=1)
            if (needCount >= 4)
            {
                EmitSafeScanTier(need, painted, dist, minX, maxX, minY, maxY, W, H, 4, 1, 1, 2, strokes2);
            }
            // Tier 5: Brush 1 (solid=2px -> finest pen! Horizontal+Vertical scans + 1px curve chains + safe bridge merging!)
            TraceRemainingDetailStrokes(need, painted, safe, dist, edgeMag, minX, maxX, minY, maxY, W, H, strokes1);
        }

        private static void EmitSafeScanTier(
            bool[,] need, bool[,] painted, int[,] dist,
            int minX, int maxX, int minY, int maxY, int W, int H,
            int minChamferDist, int brushRad, int markCoreRad, int rowStep, List<List<int[]>> outStrokes)
        {
            List<int[]> rawSegs = new List<int[]>();
            for (int y = minY; y <= maxY; y += rowStep)
            {
                int x = minX;
                while (x <= maxX)
                {
                    if (dist[x, y] < minChamferDist) { x++; continue; }
                    int runStart = x;
                    bool hasUnpaintedNeed = false;
                    while (x <= maxX && dist[x, y] >= minChamferDist)
                    {
                        if (!hasUnpaintedNeed)
                        {
                            for (int dy = -markCoreRad; dy <= markCoreRad; dy++)
                            {
                                int ny = y + dy;
                                if (ny >= 0 && ny < H && need[x, ny] && !painted[x, ny])
                                {
                                    hasUnpaintedNeed = true;
                                    break;
                                }
                            }
                        }
                        x++;
                    }
                    int runEnd = x - 1;
                    if (hasUnpaintedNeed && (runEnd - runStart) >= Math.Max(1, brushRad))
                    {
                        rawSegs.Add(new int[] { y, runStart, runEnd });
                        MarkPaintedCapsule(painted, W, H, runStart, y, runEnd, y, markCoreRad);
                    }
                }
            }

            if (rawSegs.Count == 0) return;

            bool[] used = new bool[rawSegs.Count];
            for (int i = 0; i < rawSegs.Count; i++)
            {
                if (used[i]) continue;
                used[i] = true;
                List<int[]> poly = new List<int[]>();
                int curY = rawSegs[i][0], curL = rawSegs[i][1], curR = rawSegs[i][2];
                bool leftToRight = true;
                poly.Add(new int[] { curL, curY });
                if (curR > curL) poly.Add(new int[] { curR, curY });
                int endX = curR;

                while (true)
                {
                    int nextIdx = -1;
                    int bestDx = 9999;
                    for (int j = i + 1; j < rawSegs.Count; j++)
                    {
                        if (used[j]) continue;
                        int ny = rawSegs[j][0];
                        if (ny > curY + rowStep) break;
                        if (ny != curY + rowStep) continue;
                        int nl = rawSegs[j][1], nr = rawSegs[j][2];
                        if (nr >= curL - brushRad && nl <= curR + brushRad)
                        {
                            int d = Math.Min(Math.Abs(endX - nl), Math.Abs(endX - nr));
                            if (d <= brushRad * 3 + 6 && d < bestDx)
                            {
                                bestDx = d;
                                nextIdx = j;
                            }
                        }
                    }
                    if (nextIdx < 0) break;
                    int nY = rawSegs[nextIdx][0], nL = rawSegs[nextIdx][1], nR = rawSegs[nextIdx][2];
                    int targetStartX = (Math.Abs(endX - nR) <= Math.Abs(endX - nL)) ? nR : nL;
                    if (!IsSegmentSafeChamfer(dist, W, H, endX, curY, targetStartX, nY, minChamferDist)) break;

                    used[nextIdx] = true;
                    leftToRight = (targetStartX == nL);
                    poly.Add(new int[] { targetStartX, nY });
                    int otherX = leftToRight ? nR : nL;
                    if (otherX != targetStartX) poly.Add(new int[] { otherX, nY });
                    curY = nY; curL = nL; curR = nR; endX = otherX;
                }
                outStrokes.Add(poly);
            }

            List<List<int[]>> ordered = MergeSafeOrderedStrokes(OrderChainsNearest(outStrokes), dist, W, H, minChamferDist, 14);
            outStrokes.Clear();
            outStrokes.AddRange(ordered);
        }

        private static void TraceRemainingDetailStrokes(
            bool[,] need, bool[,] painted, bool[,] safe, int[,] dist, double[,] edgeMag,
            int minX, int maxX, int minY, int maxY, int W, int H,
            List<List<int[]>> outStrokes)
        {
            // 1A. Horizontal 2px-tall scan runs connected into serpentine polylines
            List<int[]> hSegs = new List<int[]>();
            for (int y = minY; y <= maxY; y += 2)
            {
                int x = minX;
                while (x <= maxX)
                {
                    if (!need[x, y] || painted[x, y]) { x++; continue; }
                    int rs = x;
                    while (x <= maxX && safe[x, y] && (need[x, y] || (x + 1 <= maxX && need[x + 1, y])))
                    {
                        x++;
                    }
                    int re = x - 1;
                    if (re - rs >= 2)
                    {
                        hSegs.Add(new int[] { y, rs, re });
                        for (int xx = rs; xx <= re; xx++)
                        {
                            painted[xx, y] = true;
                            if (y + 1 < H && safe[xx, y + 1]) painted[xx, y + 1] = true;
                            if (y > 0 && safe[xx, y - 1]) painted[xx, y - 1] = true;
                        }
                    }
                    else
                    {
                        x = rs + 1;
                    }
                }
            }

            bool[] usedH = new bool[hSegs.Count];
            for (int i = 0; i < hSegs.Count; i++)
            {
                if (usedH[i]) continue;
                usedH[i] = true;
                List<int[]> poly = new List<int[]>();
                int curY = hSegs[i][0], curL = hSegs[i][1], curR = hSegs[i][2];
                poly.Add(new int[] { curL, curY });
                poly.Add(new int[] { curR, curY });
                int endX = curR;

                while (true)
                {
                    int nextIdx = -1, bestDx = 9999;
                    for (int j = i + 1; j < hSegs.Count; j++)
                    {
                        if (usedH[j]) continue;
                        int ny = hSegs[j][0];
                        if (ny > curY + 2) break;
                        if (ny != curY + 2) continue;
                        int nl = hSegs[j][1], nr = hSegs[j][2];
                        int d = Math.Min(Math.Abs(endX - nl), Math.Abs(endX - nr));
                        if (d <= 6 && d < bestDx) { bestDx = d; nextIdx = j; }
                    }
                    if (nextIdx < 0) break;
                    int nY = hSegs[nextIdx][0], nL = hSegs[nextIdx][1], nR = hSegs[nextIdx][2];
                    int targetStart = (Math.Abs(endX - nR) <= Math.Abs(endX - nL)) ? nR : nL;
                    if (!IsSegmentSafeChamfer(dist, W, H, endX, curY, targetStart, nY, 3)) break;

                    usedH[nextIdx] = true;
                    int other = (targetStart == nL) ? nR : nL;
                    poly.Add(new int[] { targetStart, nY });
                    if (other != targetStart) poly.Add(new int[] { other, nY });
                    curY = nY; curL = nL; curR = nR; endX = other;
                }
                outStrokes.Add(poly);
            }

            // 1B. Vertical 2px-wide scan runs connected into vertical serpentine polylines (legs, hair strands, basket ribs, tile grout!)
            List<int[]> vSegs = new List<int[]>();
            for (int x = minX; x <= maxX; x += 2)
            {
                int y = minY;
                while (y <= maxY)
                {
                    if (!need[x, y] || painted[x, y]) { y++; continue; }
                    int bs = y;
                    while (y <= maxY && safe[x, y] && (need[x, y] || (y + 1 <= maxY && need[x, y + 1])))
                    {
                        y++;
                    }
                    int be = y - 1;
                    if (be - bs >= 2)
                    {
                        vSegs.Add(new int[] { x, bs, be });
                        for (int yy = bs; yy <= be; yy++)
                        {
                            painted[x, yy] = true;
                            if (x + 1 < W && safe[x + 1, yy]) painted[x + 1, yy] = true;
                            if (x > 0 && safe[x - 1, yy]) painted[x - 1, yy] = true;
                        }
                    }
                    else
                    {
                        y = bs + 1;
                    }
                }
            }

            bool[] usedV = new bool[vSegs.Count];
            for (int i = 0; i < vSegs.Count; i++)
            {
                if (usedV[i]) continue;
                usedV[i] = true;
                List<int[]> poly = new List<int[]>();
                int curX = vSegs[i][0], curT = vSegs[i][1], curB = vSegs[i][2];
                poly.Add(new int[] { curX, curT });
                poly.Add(new int[] { curX, curB });
                int endY = curB;

                while (true)
                {
                    int nextIdx = -1, bestDy = 9999;
                    for (int j = i + 1; j < vSegs.Count; j++)
                    {
                        if (usedV[j]) continue;
                        int nx = vSegs[j][0];
                        if (nx > curX + 2) break;
                        if (nx != curX + 2) continue;
                        int nt = vSegs[j][1], nb = vSegs[j][2];
                        int d = Math.Min(Math.Abs(endY - nt), Math.Abs(endY - nb));
                        if (d <= 6 && d < bestDy) { bestDy = d; nextIdx = j; }
                    }
                    if (nextIdx < 0) break;
                    int nX = vSegs[nextIdx][0], nT = vSegs[nextIdx][1], nB = vSegs[nextIdx][2];
                    int targetStart = (Math.Abs(endY - nB) <= Math.Abs(endY - nT)) ? nB : nT;
                    if (!IsSegmentSafeChamfer(dist, W, H, curX, endY, nX, targetStart, 3)) break;

                    usedV[nextIdx] = true;
                    int other = (targetStart == nT) ? nB : nT;
                    poly.Add(new int[] { nX, targetStart });
                    if (other != targetStart) poly.Add(new int[] { nX, other });
                    curX = nX; curT = nT; curB = nB; endY = other;
                }
                outStrokes.Add(poly);
            }

            // 2. Trace remaining fine curves, contours, fingers & hearts with 1-2px safe bridging!
            int[] dx = new int[] { 1, 1, 0, -1, -1, -1, 0, 1 };
            int[] dy = new int[] { 0, 1, 1, 1, 0, -1, -1, -1 };
            List<List<int[]>> raw = new List<List<int[]>>();

            for (int y = minY; y <= maxY; y++)
            {
                for (int x = minX; x <= maxX; x++)
                {
                    if (!need[x, y] || painted[x, y]) continue;

                    // Check if an adjacent pixel of this same layer was already painted (since Brush 1 physical diameter = 2px!)
                    bool touchesPaintedNeed = false;
                    for (int nd = 0; nd < 8; nd++)
                    {
                        int ax = x + dx[nd], ay = y + dy[nd];
                        if (ax >= 0 && ay >= 0 && ax < W && ay < H && need[ax, ay] && painted[ax, ay])
                        {
                            touchesPaintedNeed = true;
                            break;
                        }
                    }

                    List<int[]> pts = new List<int[]>();
                    int cx = x, cy = y;
                    pts.Add(new int[] { cx, cy });
                    painted[cx, cy] = true;

                    double dirX = 1.0, dirY = 0.0;
                    while (pts.Count < 240)
                    {
                        int bestX = -1, bestY = -1;
                        double bestSc = -999.0;
                        for (int d = 0; d < 8; d++)
                        {
                            for (int step = 1; step <= 2; step++)
                            {
                                int nx = cx + dx[d] * step;
                                int ny = cy + dy[d] * step;
                                if (nx < minX || ny < minY || nx > maxX || ny > maxY) continue;
                                if (!need[nx, ny] || painted[nx, ny]) continue;
                                if (step == 2 && !safe[cx + dx[d], cy + dy[d]]) continue;
                                double sl = (dx[d] != 0 && dy[d] != 0) ? 1.414 : 1.0;
                                double align = (pts.Count == 1) ? 0.5 : (dirX * (dx[d] / sl) + dirY * (dy[d] / sl));
                                double sc = align - (step - 1) * 0.3;
                                if (sc > bestSc) { bestSc = sc; bestX = nx; bestY = ny; }
                            }
                        }
                        if (bestX < 0) break;
                        double sdx = bestX - cx, sdy = bestY - cy;
                        double slen = Math.Sqrt(sdx * sdx + sdy * sdy);
                        dirX = 0.6 * dirX + 0.4 * (sdx / slen);
                        dirY = 0.6 * dirY + 0.4 * (sdy / slen);
                        double dl = Math.Sqrt(dirX * dirX + dirY * dirY);
                        if (dl > 1e-4) { dirX /= dl; dirY /= dl; }

                        pts.Add(new int[] { bestX, bestY });
                        painted[bestX, bestY] = true;
                        for (int oy = -1; oy <= 1; oy++)
                            for (int ox = -1; ox <= 1; ox++)
                                if ((ox == 0 || oy == 0) && cx + ox >= 0 && cy + oy >= 0 && cx + ox < W && cy + oy < H && safe[cx + ox, cy + oy])
                                    painted[cx + ox, cy + oy] = true;

                        cx = bestX; cy = bestY;
                    }

                    // Prune redundant 1-2px anti-aliasing staircase crumbs along step edges; keep true contours & catchlights!
                    if (pts.Count == 1 && (touchesPaintedNeed || edgeMag[x, y] < 34.0)) continue;
                    if (pts.Count == 2 && touchesPaintedNeed && edgeMag[x, y] >= 16.0 && edgeMag[x, y] < 42.0) continue;
                    if (pts.Count <= 2)
                    {
                        if (x + 1 < W && safe[x + 1, y]) painted[x + 1, y] = true;
                        if (y + 1 < H && safe[x, y + 1]) painted[x, y + 1] = true;
                    }
                    raw.Add(SimplifyIntChain(pts, 0.55));
                }
            }

            outStrokes.AddRange(raw);
            List<List<int[]>> ordered = MergeSafeOrderedStrokes(OrderChainsNearest(outStrokes), dist, W, H, 3, 10);
            outStrokes.Clear();
            outStrokes.AddRange(ordered);
        }

        private static bool IsSegmentSafeChamfer(int[,] dist, int W, int H, int x0, int y0, int x1, int y1, int minChamfer)
        {
            int dx = x1 - x0, dy = y1 - y0;
            int steps = Math.Max(1, Math.Max(Math.Abs(dx), Math.Abs(dy)));
            for (int s = 0; s <= steps; s++)
            {
                int px = x0 + (dx * s) / steps;
                int py = y0 + (dy * s) / steps;
                if (px < 0 || py < 0 || px >= W || py >= H) return false;
                if (dist[px, py] < minChamfer) return false;
            }
            return true;
        }

        private static List<List<int[]>> MergeSafeOrderedStrokes(
            List<List<int[]>> strokes, int[,] dist, int W, int H, int minChamfer, int maxBridgePx)
        {
            if (strokes == null || strokes.Count <= 1) return strokes;
            int maxD2 = maxBridgePx * maxBridgePx;
            List<List<int[]>> merged = new List<List<int[]>>(strokes.Count);
            List<int[]> cur = new List<int[]>(strokes[0]);
            merged.Add(cur);

            for (int i = 1; i < strokes.Count; i++)
            {
                List<int[]> nxt = strokes[i];
                if (nxt == null || nxt.Count == 0) continue;
                int[] pEnd = cur[cur.Count - 1];
                int[] pStart = nxt[0];
                int dx = pStart[0] - pEnd[0];
                int dy = pStart[1] - pEnd[1];
                if (dx * dx + dy * dy <= maxD2 && IsSegmentSafeChamfer(dist, W, H, pEnd[0], pEnd[1], pStart[0], pStart[1], minChamfer))
                {
                    for (int k = 0; k < nxt.Count; k++) cur.Add(nxt[k]);
                }
                else
                {
                    cur = new List<int[]>(nxt);
                    merged.Add(cur);
                }
            }
            return merged;
        }

        private static void MarkPaintedCapsule(bool[,] painted, int W, int H, int x0, int y0, int x1, int y1, int rad)
        {
            int dx = x1 - x0, dy = y1 - y0;
            int steps = Math.Max(1, Math.Max(Math.Abs(dx), Math.Abs(dy)));
            for (int s = 0; s <= steps; s++)
            {
                int px = x0 + (dx * s) / steps;
                int py = y0 + (dy * s) / steps;
                MarkPaintedDisc(painted, W, H, px, py, rad);
            }
        }

        private static void MarkPaintedDisc(bool[,] painted, int W, int H, int cx, int cy, int rad)
        {
            int r2 = rad * rad;
            int yMin = Math.Max(0, cy - rad), yMax = Math.Min(H - 1, cy + rad);
            int xMin = Math.Max(0, cx - rad), xMax = Math.Min(W - 1, cx + rad);
            for (int y = yMin; y <= yMax; y++)
            {
                int dy = y - cy;
                int dy2 = dy * dy;
                for (int x = xMin; x <= xMax; x++)
                {
                    int dx = x - cx;
                    if (dx * dx + dy2 <= r2) painted[x, y] = true;
                }
            }
        }

        private static void BilateralClean3x3(byte[,] sR, byte[,] sG, byte[,] sB, byte[,] dR, byte[,] dG, byte[,] dB, int W, int H)
        {
            for (int y = 0; y < H; y++)
            {
                for (int x = 0; x < W; x++)
                {
                    if (x == 0 || y == 0 || x == W - 1 || y == H - 1)
                    {
                        dR[x, y] = sR[x, y]; dG[x, y] = sG[x, y]; dB[x, y] = sB[x, y];
                        continue;
                    }
                    int cr = sR[x, y], cg = sG[x, y], cb = sB[x, y];
                    double wr = cr * 4.0, wg = cg * 4.0, wb = cb * 4.0, wsum = 4.0;
                    for (int dy = -1; dy <= 1; dy++)
                    {
                        for (int dx = -1; dx <= 1; dx++)
                        {
                            if (dx == 0 && dy == 0) continue;
                            int nr = sR[x + dx, y + dy], ng = sG[x + dx, y + dy], nb = sB[x + dx, y + dy];
                            int diff = Math.Abs(nr - cr) + Math.Abs(ng - cg) + Math.Abs(nb - cb);
                            if (diff <= 13)
                            {
                                double w = (15.0 - diff) / 15.0;
                                wr += nr * w; wg += ng * w; wb += nb * w; wsum += w;
                            }
                        }
                    }
                    dR[x, y] = (byte)Math.Round(wr / wsum);
                    dG[x, y] = (byte)Math.Round(wg / wsum);
                    dB[x, y] = (byte)Math.Round(wb / wsum);
                }
            }
        }

        private static void ComputeEdgeField(double[,] L, double[,] A, double[,] B, int W, int H, double[,] edgeMag, double[,] tx, double[,] ty)
        {
            for (int y = 1; y < H - 1; y++)
            {
                for (int x = 1; x < W - 1; x++)
                {
                    double gxL = (L[x + 1, y - 1] + 2 * L[x + 1, y] + L[x + 1, y + 1]) - (L[x - 1, y - 1] + 2 * L[x - 1, y] + L[x - 1, y + 1]);
                    double gyL = (L[x - 1, y + 1] + 2 * L[x, y + 1] + L[x + 1, y + 1]) - (L[x - 1, y - 1] + 2 * L[x, y - 1] + L[x + 1, y - 1]);
                    double gxA = (A[x + 1, y] - A[x - 1, y]) * 2.0;
                    double gyA = (A[x, y + 1] - A[x, y - 1]) * 2.0;
                    double gxB = (B[x + 1, y] - B[x - 1, y]) * 2.0;
                    double gyB = (B[x, y + 1] - B[x, y - 1]) * 2.0;

                    double gx = gxL * 0.26;
                    double gy = gyL * 0.26;
                    double mag = Math.Sqrt(gx * gx + gy * gy + 0.16 * (gxA * gxA + gyA * gyA + gxB * gxB + gyB * gyB));
                    edgeMag[x, y] = mag;
                    double gl = Math.Sqrt(gx * gx + gy * gy);
                    if (gl > 1e-4) { tx[x, y] = -gy / gl; ty[x, y] = gx / gl; }
                    else { tx[x, y] = 1.0; ty[x, y] = 0.0; }
                }
            }
        }

        private static List<PaletteEntry> BuildDetailWeightedPalette(
            byte[,] R, byte[,] G, byte[,] B,
            double[,] L, double[,] A, double[,] LabB,
            double[,] edgeMag, int W, int H, int K)
        {
            List<double[]> samples = new List<double[]>(12000);
            int step = Math.Max(1, (int)Math.Sqrt((W * H) / 9500.0));
            for (int y = 0; y < H; y += step)
            {
                for (int x = 0; x < W; x += step)
                {
                    double chroma = Math.Sqrt(A[x, y] * A[x, y] + LabB[x, y] * LabB[x, y]);
                    bool isDarkInk = (L[x, y] < 36.0);
                    // Balanced perceptual weight: preserves rich tonal steps in smooth skin/pastel gradients AND crisp accents/lineart!
                    double w = 1.15
                             + Math.Min(2.1, edgeMag[x, y] * 0.065)
                             + Math.Min(2.2, chroma * 0.055)
                             + (isDarkInk ? 1.65 : 0.0);
                    samples.Add(new double[] { L[x, y], A[x, y], LabB[x, y], R[x, y], G[x, y], B[x, y], w });
                }
            }

            if (samples.Count == 0) return BuildMonochromePalette();
            if (K > samples.Count) K = samples.Count;

            Random rng = new Random(20261128);
            List<double[]> centers = new List<double[]>(K);
            centers.Add((double[])samples[samples.Count / 2].Clone());
            double[] minD2 = new double[samples.Count];
            for (int i = 0; i < samples.Count; i++) minD2[i] = double.MaxValue;

            for (int c = 1; c < K; c++)
            {
                double[] prev = centers[c - 1];
                double totalW = 0;
                for (int i = 0; i < samples.Count; i++)
                {
                    double dl = samples[i][0] - prev[0];
                    double da = samples[i][1] - prev[1];
                    double db = samples[i][2] - prev[2];
                    double d2 = (dl * dl + da * da + db * db) * samples[i][6];
                    if (d2 < minD2[i]) minD2[i] = d2;
                    totalW += minD2[i];
                }
                double pick = rng.NextDouble() * totalW;
                double acc = 0;
                int chosen = samples.Count - 1;
                for (int i = 0; i < samples.Count; i++)
                {
                    acc += minD2[i];
                    if (acc >= pick) { chosen = i; break; }
                }
                centers.Add((double[])samples[chosen].Clone());
            }

            for (int iter = 0; iter < 14; iter++)
            {
                double[,] sum = new double[K, 7];
                for (int i = 0; i < samples.Count; i++)
                {
                    double[] s = samples[i];
                    int bestC = 0;
                    double bestD = double.MaxValue;
                    for (int c = 0; c < K; c++)
                    {
                        double dl = s[0] - centers[c][0];
                        double da = s[1] - centers[c][1];
                        double db = s[2] - centers[c][2];
                        double d = dl * dl + da * da + db * db;
                        if (d < bestD) { bestD = d; bestC = c; }
                    }
                    double w = s[6];
                    for (int f = 0; f < 6; f++) sum[bestC, f] += s[f] * w;
                    sum[bestC, 6] += w;
                }
                for (int c = 0; c < K; c++)
                {
                    if (sum[c, 6] > 1e-6)
                    {
                        for (int f = 0; f < 6; f++) centers[c][f] = sum[c, f] / sum[c, 6];
                    }
                }
            }

            List<PaletteEntry> palette = new List<PaletteEntry>(K);
            for (int c = 0; c < K; c++)
            {
                PaletteEntry pe = new PaletteEntry();
                pe.OriginalIdx = c;
                pe.R = Math.Max(0, Math.Min(255, (int)Math.Round(centers[c][3])));
                pe.G = Math.Max(0, Math.Min(255, (int)Math.Round(centers[c][4])));
                pe.B = Math.Max(0, Math.Min(255, (int)Math.Round(centers[c][5])));
                RgbToLabFast((byte)pe.R, (byte)pe.G, (byte)pe.B, out pe.L, out pe.A, out pe.LabB);
                palette.Add(pe);
            }
            return palette;
        }

        private static List<List<int[]>> ExtractCleanSketch(double[,] edgeMag, double[,] tx, double[,] ty, int W, int H, int maxChains)
        {
            byte[,] mask = new byte[W, H];
            for (int y = 2; y < H - 2; y++)
            {
                for (int x = 2; x < W - 2; x++)
                {
                    double m = edgeMag[x, y];
                    if (m < 22.0) continue;
                    int nx1 = x + (int)Math.Round(-ty[x, y]);
                    int ny1 = y + (int)Math.Round(tx[x, y]);
                    int nx2 = x - (int)Math.Round(-ty[x, y]);
                    int ny2 = y - (int)Math.Round(tx[x, y]);
                    if (m >= edgeMag[nx1, ny1] && m >= edgeMag[nx2, ny2]) mask[x, y] = 1;
                }
            }
            List<List<int[]>> chains = TraceBinaryMaskChains(mask, tx, ty, W, H, 14, 140);
            chains.Sort(delegate(List<int[]> a, List<int[]> b) { return b.Count.CompareTo(a.Count); });
            if (chains.Count > maxChains) chains = chains.GetRange(0, maxChains);
            for (int i = 0; i < chains.Count; i++) chains[i] = SimplifyIntChain(chains[i], 0.85);
            return chains;
        }

        private static void ExtractCrispContours(
            double[,] refL, double[,] edgeMag, double[,] tx, double[,] ty, int W, int H, string detail,
            out List<List<int[]>> t1, out List<List<int[]>> t2, out List<List<int[]>> t3)
        {
            t1 = new List<List<int[]>>();
            t2 = new List<List<int[]>>();
            t3 = new List<List<int[]>>();
            byte[,] mask = new byte[W, H];
            double minEdge = (detail == "ultra") ? 11.0 : 14.0;
            for (int y = 2; y < H - 2; y++)
            {
                for (int x = 2; x < W - 2; x++)
                {
                    double m = edgeMag[x, y];
                    if (m < minEdge && refL[x, y] > 38.0) continue;
                    int nx1 = x + (int)Math.Round(-ty[x, y]);
                    int ny1 = y + (int)Math.Round(tx[x, y]);
                    int nx2 = x - (int)Math.Round(-ty[x, y]);
                    int ny2 = y - (int)Math.Round(tx[x, y]);
                    if (m >= edgeMag[nx1, ny1] && m >= edgeMag[nx2, ny2]) mask[x, y] = 1;
                }
            }
            List<List<int[]>> all = TraceBinaryMaskChains(mask, tx, ty, W, H, 6, 180);
            for (int i = 0; i < all.Count; i++)
            {
                List<int[]> ch = SimplifyIntChain(all[i], 0.75);
                if (ch.Count < 2) continue;
                double sumM = 0;
                for (int j = 0; j < ch.Count; j++) sumM += edgeMag[ch[j][0], ch[j][1]];
                double avgM = sumM / ch.Count;
                if (avgM >= 32.0 && ch.Count >= 10) t3.Add(ch);
                else if (avgM >= 20.0) t2.Add(ch);
                else t1.Add(ch);
            }
        }

        private static List<List<int[]>> TraceBinaryMaskChains(byte[,] mask, double[,] tx, double[,] ty, int W, int H, int minLen, int maxLen)
        {
            bool[,] vis = new bool[W, H];
            int[] dx = new int[] { 1, 1, 0, -1, -1, -1, 0, 1 };
            int[] dy = new int[] { 0, 1, 1, 1, 0, -1, -1, -1 };
            List<List<int[]>> chains = new List<List<int[]>>();

            for (int y = 2; y < H - 2; y++)
            {
                for (int x = 2; x < W - 2; x++)
                {
                    if (mask[x, y] == 0 || vis[x, y]) continue;
                    List<int[]> pts = new List<int[]>();
                    int cx = x, cy = y;
                    vis[cx, cy] = true;
                    pts.Add(new int[] { cx, cy });
                    double dirX = tx[cx, cy], dirY = ty[cx, cy];

                    while (pts.Count < maxLen)
                    {
                        int bestX = -1, bestY = -1;
                        double bestSc = -999.0;
                        for (int d = 0; d < 8; d++)
                        {
                            int nx = cx + dx[d], ny = cy + dy[d];
                            if (nx <= 1 || ny <= 1 || nx >= W - 2 || ny >= H - 2) continue;
                            if (mask[nx, ny] == 0 || vis[nx, ny]) continue;
                            double sl = (dx[d] != 0 && dy[d] != 0) ? 1.414 : 1.0;
                            double ndx = dx[d] / sl, ndy = dy[d] / sl;
                            double align = (pts.Count == 1) ? Math.Abs(dirX * ndx + dirY * ndy) : (dirX * ndx + dirY * ndy);
                            if (align > bestSc) { bestSc = align; bestX = nx; bestY = ny; }
                        }
                        if (bestX < 0 || (pts.Count >= 4 && bestSc < -0.25)) break;
                        double sdx = bestX - cx, sdy = bestY - cy;
                        double slen = Math.Sqrt(sdx * sdx + sdy * sdy);
                        dirX = 0.6 * dirX + 0.4 * (sdx / slen);
                        dirY = 0.6 * dirY + 0.4 * (sdy / slen);
                        double dl = Math.Sqrt(dirX * dirX + dirY * dirY);
                        if (dl > 1e-4) { dirX /= dl; dirY /= dl; }
                        vis[bestX, bestY] = true;
                        pts.Add(new int[] { bestX, bestY });
                        cx = bestX; cy = bestY;
                    }
                    if (pts.Count >= minLen) chains.Add(pts);
                }
            }
            return chains;
        }

        private static List<PaletteEntry> BuildMonochromePalette()
        {
            List<PaletteEntry> p = new List<PaletteEntry>(3);
            int[] greys = new int[] { 0, 20, 50 };
            for (int i = 0; i < greys.Length; i++)
            {
                PaletteEntry e = new PaletteEntry();
                e.OriginalIdx = i;
                e.R = e.G = e.B = greys[i];
                RgbToLabFast((byte)e.R, (byte)e.G, (byte)e.B, out e.L, out e.A, out e.LabB);
                p.Add(e);
            }
            return p;
        }

        private static int FindNearestPalette(List<PaletteEntry> palette, double l, double a, double b)
        {
            int best = 0;
            double bestD = double.MaxValue;
            for (int i = 0; i < palette.Count; i++)
            {
                PaletteEntry p = palette[i];
                double d = (p.L - l) * (p.L - l) + (p.A - a) * (p.A - a) + (p.LabB - b) * (p.LabB - b);
                if (d < bestD) { bestD = d; best = i; }
            }
            return best;
        }

        private static double ComputeMeanDeltaE(Bitmap simBmp, double[,] refL, double[,] refA, double[,] refB, int W, int H)
        {
            byte[,] sR = new byte[W, H], sG = new byte[W, H], sB = new byte[W, H];
            ExtractBitmapRgb(simBmp, sR, sG, sB, W, H);
            double sum = 0;
            int cnt = 0;
            for (int y = 0; y < H; y += 2)
            {
                for (int x = 0; x < W; x += 2)
                {
                    double l, a, b;
                    RgbToLabFast(sR[x, y], sG[x, y], sB[x, y], out l, out a, out b);
                    double dl = l - refL[x, y], da = a - refA[x, y], db = b - refB[x, y];
                    sum += Math.Sqrt(dl * dl + da * da + db * db);
                    cnt++;
                }
            }
            return cnt > 0 ? sum / cnt : 0.0;
        }

        private static void RenderGroupsOnBitmap(Bitmap bmp, List<PaintStageGroup> groups)
        {
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                for (int i = 0; i < groups.Count; i++)
                {
                    PaintStageGroup grp = groups[i];
                    int alpha = Math.Max(15, Math.Min(255, (int)Math.Round(grp.OpacityPct * 2.55)));
                    Color col = Color.FromArgb(alpha, grp.R, grp.G, grp.B);
                    if (grp.ToolName == "fill_center")
                    {
                        using (SolidBrush fb = new SolidBrush(col))
                        {
                            g.FillRectangle(fb, 3, 3, Math.Max(1, bmp.Width - 6), Math.Max(1, bmp.Height - 6));
                        }
                        continue;
                    }
                    float w = (grp.ToolName == "pencil") ? Math.Max(1.0f, grp.PhysicalWidth) : Math.Max(2.0f, grp.PhysicalWidth);
                    using (Pen pen = new Pen(col, w))
                    using (SolidBrush br = new SolidBrush(col))
                    {
                        pen.StartCap = LineCap.Round;
                        pen.EndCap = LineCap.Round;
                        pen.LineJoin = LineJoin.Round;
                        for (int s = 0; s < grp.Strokes.Count; s++)
                        {
                            List<int[]> pts = grp.Strokes[s];
                            if (pts.Count == 1)
                            {
                                float rad = w * 0.5f;
                                g.FillEllipse(br, pts[0][0] - rad, pts[0][1] - rad, w, w);
                            }
                            else if (pts.Count >= 2)
                            {
                                Point[] arr = new Point[pts.Count];
                                for (int p = 0; p < pts.Count; p++) arr[p] = new Point(pts[p][0], pts[p][1]);
                                g.DrawLines(pen, arr);
                            }
                        }
                    }
                }
            }
        }

        private static void SaveSideBySidePreview(Bitmap refBmp, Bitmap simBmp, double[,] edgeMag, string previewPath, string zoomPath)
        {
            int W = refBmp.Width, H = refBmp.Height;
            int pad = 12;
            using (Bitmap side = new Bitmap(W * 2 + pad * 3, H + pad * 2, PixelFormat.Format24bppRgb))
            {
                using (Graphics g = Graphics.FromImage(side))
                {
                    g.Clear(Color.FromArgb(24, 24, 28));
                    g.DrawImage(refBmp, pad, pad, W, H);
                    g.DrawImage(simBmp, W + pad * 2, pad, W, H);
                }
                side.Save(previewPath, ImageFormat.Png);
            }

            int zw = Math.Min(W, Math.Max(200, W * 46 / 100));
            int zh = Math.Min(H, Math.Max(200, H * 46 / 100));
            int bestX = (W - zw) / 2, bestY = (H - zh) / 3;
            double bestSum = -1;
            int step = Math.Max(12, Math.Min(W, H) / 18);
            for (int y = 0; y <= H - zh; y += step)
            {
                for (int x = 0; x <= W - zw; x += step)
                {
                    double s = edgeMag[x + zw / 2, y + zh / 2] + edgeMag[x + zw / 3, y + zh / 3] + edgeMag[x + zw * 2 / 3, y + zh * 2 / 3];
                    if (s > bestSum) { bestSum = s; bestX = x; bestY = y; }
                }
            }
            Rectangle zr = new Rectangle(bestX, bestY, zw, zh);
            using (Bitmap zoom = new Bitmap(zw * 2 + 8, zh, PixelFormat.Format24bppRgb))
            {
                using (Graphics g = Graphics.FromImage(zoom))
                {
                    g.Clear(Color.FromArgb(24, 24, 28));
                    g.DrawImage(refBmp, new Rectangle(0, 0, zw, zh), zr, GraphicsUnit.Pixel);
                    g.DrawImage(simBmp, new Rectangle(zw + 8, 0, zw, zh), zr, GraphicsUnit.Pixel);
                }
                zoom.Save(zoomPath, ImageFormat.Png);
            }
        }

        private static void ExtractBitmapRgb(Bitmap bmp, byte[,] R, byte[,] G, byte[,] B, int W, int H)
        {
            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            try
            {
                int stride = bd.Stride;
                byte[] buf = new byte[Math.Abs(stride) * H];
                Marshal.Copy(bd.Scan0, buf, 0, buf.Length);
                for (int y = 0; y < H; y++)
                {
                    int row = y * stride;
                    for (int x = 0; x < W; x++)
                    {
                        int idx = row + x * 3;
                        B[x, y] = buf[idx];
                        G[x, y] = buf[idx + 1];
                        R[x, y] = buf[idx + 2];
                    }
                }
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
        }

        private static void RgbToLabFast(byte r8, byte g8, byte b8, out double L, out double a, out double b)
        {
            double r = r8 / 255.0, g = g8 / 255.0, bl = b8 / 255.0;
            r = (r > 0.04045) ? Math.Pow((r + 0.055) / 1.055, 2.4) : (r / 12.92);
            g = (g > 0.04045) ? Math.Pow((g + 0.055) / 1.055, 2.4) : (g / 12.92);
            bl = (bl > 0.04045) ? Math.Pow((bl + 0.055) / 1.055, 2.4) : (bl / 12.92);

            double x = (r * 0.4124 + g * 0.3576 + bl * 0.1805) / 0.95047;
            double y = (r * 0.2126 + g * 0.7152 + bl * 0.0722);
            double z = (r * 0.0193 + g * 0.1192 + bl * 0.9505) / 1.08883;

            x = (x > 0.008856) ? Math.Pow(x, 1.0 / 3.0) : (7.787 * x + 16.0 / 116.0);
            y = (y > 0.008856) ? Math.Pow(y, 1.0 / 3.0) : (7.787 * y + 16.0 / 116.0);
            z = (z > 0.008856) ? Math.Pow(z, 1.0 / 3.0) : (7.787 * z + 16.0 / 116.0);

            L = 116.0 * y - 16.0;
            a = 500.0 * (x - y);
            b = 200.0 * (y - z);
        }

        private static PaintStageGroup MakeGroup(string name, int sliderPx, int physWidth, int op, int r, int g, int b, List<List<int[]>> strokes)
        {
            return MakeGroupTool(name, "brush", sliderPx, physWidth, op, r, g, b, strokes);
        }

        private static PaintStageGroup MakeGroupTool(string name, string toolName, int sliderPx, int physWidth, int op, int r, int g, int b, List<List<int[]>> strokes)
        {
            PaintStageGroup grp = new PaintStageGroup();
            grp.StageName = name;
            grp.ToolName = toolName;
            grp.BrushPx = sliderPx;
            grp.PhysicalWidth = physWidth;
            grp.OpacityPct = op;
            grp.R = r; grp.G = g; grp.B = b;
            grp.Strokes = strokes;
            return grp;
        }

        private static List<int[]> SimplifyIntChain(List<int[]> pts, double eps)
        {
            if (pts == null || pts.Count <= 2) return pts;
            double maxD = 0;
            int idx = 0;
            int[] a = pts[0], b = pts[pts.Count - 1];
            double dx = b[0] - a[0], dy = b[1] - a[1];
            double len2 = dx * dx + dy * dy;
            for (int i = 1; i < pts.Count - 1; i++)
            {
                double d;
                if (len2 < 1e-6)
                {
                    double ex = pts[i][0] - a[0], ey = pts[i][1] - a[1];
                    d = Math.Sqrt(ex * ex + ey * ey);
                }
                else
                {
                    d = Math.Abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / Math.Sqrt(len2);
                }
                if (d > maxD) { maxD = d; idx = i; }
            }
            if (maxD > eps)
            {
                List<int[]> left = SimplifyIntChain(pts.GetRange(0, idx + 1), eps);
                List<int[]> right = SimplifyIntChain(pts.GetRange(idx, pts.Count - idx), eps);
                left.RemoveAt(left.Count - 1);
                left.AddRange(right);
                return left;
            }
            List<int[]> res = new List<int[]>(2);
            res.Add(a);
            res.Add(b);
            return res;
        }

        private static List<List<int[]>> OrderChainsNearestInPlace(List<List<int[]>> chains)
        {
            return OrderChainsNearest(chains);
        }

        private static List<List<int[]>> OrderChainsNearest(List<List<int[]>> chains)
        {
            if (chains == null || chains.Count <= 1) return chains;
            List<List<int[]>> ordered = new List<List<int[]>>(chains.Count);
            bool[] used = new bool[chains.Count];
            int lx = chains[0][0][0], ly = chains[0][0][1];

            for (int n = 0; n < chains.Count; n++)
            {
                int best = -1, bestD = int.MaxValue;
                bool rev = false;
                for (int i = 0; i < chains.Count; i++)
                {
                    if (used[i]) continue;
                    List<int[]> c = chains[i];
                    int[] p0 = c[0], pe = c[c.Count - 1];
                    int d0 = Math.Abs(p0[0] - lx) + Math.Abs(p0[1] - ly);
                    if (d0 < bestD) { bestD = d0; best = i; rev = false; }
                    if (c.Count > 1)
                    {
                        int de = Math.Abs(pe[0] - lx) + Math.Abs(pe[1] - ly);
                        if (de < bestD) { bestD = de; best = i; rev = true; }
                    }
                }
                if (best < 0) break;
                used[best] = true;
                List<int[]> chosen = chains[best];
                if (rev && chosen.Count > 1) chosen.Reverse();
                ordered.Add(chosen);
                int[] endPt = chosen[chosen.Count - 1];
                lx = endPt[0]; ly = endPt[1];
            }
            return ordered;
        }

        private static void ParseHexColor(string s, out int r, out int g, out int b)
        {
            r = 0; g = 0; b = 0;
            if (string.IsNullOrEmpty(s)) return;
            string clean = s.Trim().TrimStart('#');
            if (clean.Length == 6)
            {
                int.TryParse(clean.Substring(0, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out r);
                int.TryParse(clean.Substring(2, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out g);
                int.TryParse(clean.Substring(4, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out b);
            }
        }
    }
}
