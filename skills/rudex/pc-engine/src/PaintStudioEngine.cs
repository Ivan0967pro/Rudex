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
        private static readonly int CurrentPid = InitCurrentPid();
        private static readonly string CurrentExePath = InitCurrentExePath();
        private static readonly int[] FloodDx = new int[] { -1, 1, 0, 0 };
        private static readonly int[] FloodDy = new int[] { 0, 0, -1, 1 };
        private static readonly double[] SrgbToLinLut = BuildSrgbToLinLut();
        private static readonly ImageCodecInfo JpegCodec = FindJpegCodec();

        private static int InitCurrentPid()
        {
            using (Process p = Process.GetCurrentProcess()) return p.Id;
        }

        private static string InitCurrentExePath()
        {
            using (Process p = Process.GetCurrentProcess())
            {
                try { return p.MainModule != null ? p.MainModule.FileName : ""; }
                catch { return ""; }
            }
        }

        private static double[] BuildSrgbToLinLut()
        {
            double[] lut = new double[256];
            for (int i = 0; i < 256; i++)
            {
                double v = i / 255.0;
                lut[i] = (v > 0.04045) ? Math.Pow((v + 0.055) / 1.055, 2.4) : (v / 12.92);
            }
            return lut;
        }

        private static ImageCodecInfo FindJpegCodec()
        {
            try
            {
                ImageCodecInfo[] codecs = ImageCodecInfo.GetImageEncoders();
                for (int i = 0; i < codecs.Length; i++)
                {
                    if (codecs[i].FormatID == ImageFormat.Jpeg.Guid) return codecs[i];
                }
            }
            catch { }
            return null;
        }

        private static void SaveBitmapByExtension(Bitmap bmp, string outPath)
        {
            if (bmp == null || string.IsNullOrEmpty(outPath)) return;
            string ext = (Path.GetExtension(outPath) ?? "").ToLowerInvariant();
            if (ext == ".jpg" || ext == ".jpeg")
            {
                if (JpegCodec != null)
                {
                    using (EncoderParameters ep = new EncoderParameters(1))
                    {
                        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 92L);
                        bmp.Save(outPath, JpegCodec, ep);
                        return;
                    }
                }
                bmp.Save(outPath, ImageFormat.Jpeg);
                return;
            }
            if (ext == ".bmp")
            {
                bmp.Save(outPath, ImageFormat.Bmp);
                return;
            }
            bmp.Save(outPath, ImageFormat.Png);
        }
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
            public Bitmap RenderedBitmap;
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
            if (action == "open")
            {
                string openPath = NativeWin32.StripOuterQuotes(JsonLite.GetStr(args, "image_path", JsonLite.GetStr(args, "result_path", JsonLite.GetStr(args, "path", ""))));
                if (string.IsNullOrEmpty(openPath))
                    throw new ArgumentException("Image file not found for action='open': " + openPath);
                if (NativeWin32.IsUncOrDevicePath(openPath) || NativeWin32.HasNtfsAlternateDataStream(openPath))
                    throw new ArgumentException("Invalid or unsafe input image path for action='open': " + openPath);
                if (!File.Exists(openPath))
                    throw new ArgumentException("Image file not found for action='open': " + openPath);
                if (!PcConfig.Current.AllowHostShell && !NativeWin32.IsAllowedPaintImageExtension(openPath))
                    throw new InvalidOperationException("desktop_paint action='open' only accepts image files when allowHostShell is false.");
                bool doOpen = JsonLite.GetBool(args, "open_in_paint", true);
                string targetApp = JsonLite.GetStr(args, "target_app", JsonLite.GetStr(args, "app", ""));
                string openedApp = OpenImageInPaintQuietly(openPath, doOpen, targetApp);
                Dictionary<string, object> openRes = new Dictionary<string, object>();
                openRes["mode"] = "background";
                openRes["zero_cursor_hijack"] = true;
                openRes["status"] = "completed";
                openRes["paint_file"] = openPath;
                openRes["result_path"] = openPath;
                openRes["opened_in_paint"] = !string.IsNullOrEmpty(openedApp);
                openRes["opened_app"] = openedApp;
                return openRes;
            }
            if (action == "composite" || action == "layer" || action == "merge")
            {
                return ExecuteCompositeLayers(args);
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
                string paintImg = JsonLite.GetStr(args, "image_path", JsonLite.GetStr(args, "src_path", JsonLite.GetStr(args, "path", "")));
                List<object> rawCmds = JsonLite.GetList(args, "commands");
                bool hasVec = (rawCmds != null && rawCmds.Count > 0) ||
                              !string.IsNullOrWhiteSpace(JsonLite.GetStr(args, "commands_file", "")) ||
                              !string.IsNullOrWhiteSpace(JsonLite.GetStr(args, "commands_json", ""));
                if (string.IsNullOrEmpty(paintImg) && hasVec)
                {
                    Dictionary<string, object> badPaint = new Dictionary<string, object>();
                    badPaint["ok"] = false;
                    badPaint["error"] = "INVALID_ARGS";
                    badPaint["detail"] = "desktop_paint action='" + action + "' requires image_path for CIELAB stroke rendering. Use action='draw' for vector commands or action='composite' for layer/region blending.";
                    return badPaint;
                }
                bool previewOnly = JsonLite.GetBool(args, "preview_only", false);
                return ExecutePreviewOrPaint(uia, args, previewOnly);
            }

            throw new ArgumentException("Unknown desktop_paint action: " + action);
        }

        private static void WriteJobStateSafe(Dictionary<string, object> st)
        {
            string tmp = null;
            try
            {
                Directory.CreateDirectory(ScreenCapture.TempDir);
                tmp = PaintJobStatePath + "." + CurrentPid.ToString(CultureInfo.InvariantCulture) + "." + DateTime.UtcNow.Ticks.ToString(CultureInfo.InvariantCulture) + ".tmp";
                File.WriteAllText(tmp, JsonLite.Serialize(st), new UTF8Encoding(false));
                if (File.Exists(PaintJobStatePath))
                {
                    try
                    {
                        File.Replace(tmp, PaintJobStatePath, null);
                        tmp = null;
                        return;
                    }
                    catch
                    {
                        File.Delete(PaintJobStatePath);
                    }
                }
                File.Move(tmp, PaintJobStatePath);
                tmp = null;
            }
            catch { }
            finally
            {
                if (tmp != null) { try { if (File.Exists(tmp)) File.Delete(tmp); } catch { } }
            }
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
                string sysRootPaint = Environment.GetEnvironmentVariable("SystemRoot") ?? @"C:\Windows";
                string sysPaintPath = Path.Combine(sysRootPaint, "System32", "mspaint.exe");
                bool directSysPaint = File.Exists(sysPaintPath);
                ProcessStartInfo psi = new ProcessStartInfo(directSysPaint ? sysPaintPath : "mspaint.exe");
                psi.UseShellExecute = !directSysPaint;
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

        private static int ClampToVirtualX(int x)
        {
            int vx = NativeWin32.GetSystemMetrics(NativeWin32.SM_XVIRTUALSCREEN);
            int vw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXVIRTUALSCREEN);
            if (vw > 0)
            {
                if (x < vx) return vx;
                if (x > vx + vw - 1) return vx + vw - 1;
            }
            return x;
        }

        private static int ClampToVirtualY(int y)
        {
            int vy = NativeWin32.GetSystemMetrics(NativeWin32.SM_YVIRTUALSCREEN);
            int vh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYVIRTUALSCREEN);
            if (vh > 0)
            {
                if (y < vy) return vy;
                if (y > vy + vh - 1) return vy + vh - 1;
            }
            return y;
        }

        private static bool VerifyToolbarColor1Rgb(PaintUiMap ui, int targetR, int targetG, int targetB)
        {
            try
            {
                using (Bitmap b = ScreenCapture.CaptureRegion(ClampToVirtualX(ui.Color1El.Cx - 2), ClampToVirtualY(ui.Color1El.Cy - 2), 5, 5))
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

                // Commit LostFocus on neutral dark title header inside modal (DPI-scaled offset)
                double modalDpiScale = NativeWin32.GetWindowDpiSafe(new IntPtr(ui.Hwnd)) / 96.0;
                int headerOffY = (int)Math.Round(46.0 * modalDpiScale);
                if (slowFallback) InputEngine.ClickUiReliable(ui.ModalOkX, ui.ModalHexY - headerOffY);
                else InputEngine.ClickModalFast(ui.ModalOkX, ui.ModalHexY - headerOffY);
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
            double dpiScale = NativeWin32.GetWindowDpiSafe(new IntPtr(ui.Hwnd)) / 96.0;
            int rw = (int)Math.Round(760.0 * dpiScale);
            int rh = (int)Math.Round(720.0 * dpiScale);
            int cx = ui.WinLeft + ui.WinWidth / 2;
            int cy = ui.WinTop + ui.WinHeight / 2;
            int vx = NativeWin32.GetSystemMetrics(NativeWin32.SM_XVIRTUALSCREEN);
            int vy = NativeWin32.GetSystemMetrics(NativeWin32.SM_YVIRTUALSCREEN);
            int vw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXVIRTUALSCREEN);
            int vh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYVIRTUALSCREEN);
            int rx = cx - rw / 2;
            int ry = cy - (int)Math.Round(340.0 * dpiScale);
            if (vw > 0 && vh > 0)
            {
                if (rx < vx) rx = vx;
                if (ry < vy) ry = vy;
            }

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

                    if (barMaxY - barMinY >= (int)Math.Round(14.0 * dpiScale) && barRight - barLeft >= (int)Math.Round(180.0 * dpiScale))
                    {
                        ui.ModalOkX = rx + (barLeft + barRight) / 2;
                        ui.ModalOkY = ry + (barMinY + barMaxY) / 2;
                        ui.ModalHexX = ui.ModalOkX + (int)Math.Round(277.0 * dpiScale);
                        ui.ModalHexY = ui.ModalOkY - (int)Math.Round(521.0 * dpiScale);
                        ui.ModalCalibrated = true;
                        Thread.Sleep(20);
                        return;
                    }
                }
            }

            ui.ModalOkX = cx - (int)Math.Round(157.0 * dpiScale);
            ui.ModalOkY = cy + (int)Math.Round(292.0 * dpiScale);
            ui.ModalHexX = ui.ModalOkX + (int)Math.Round(277.0 * dpiScale);
            ui.ModalHexY = ui.ModalOkY - (int)Math.Round(521.0 * dpiScale);
            ui.ModalCalibrated = true;
        }

        private static bool IsSkyBlueOkPixel(int okX, int okY)
        {
            using (Bitmap b = ScreenCapture.CaptureRegion(ClampToVirtualX(okX - 85), ClampToVirtualY(okY), 4, 4))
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

        private static string OpenImageInPaintQuietly(string pngPath, bool openInPaint)
        {
            return OpenImageInPaintQuietly(pngPath, openInPaint, "");
        }

        private static string OpenImageInPaintQuietly(string pngPath, bool openInPaint, string targetApp)
        {
            if (!openInPaint || string.IsNullOrEmpty(pngPath) || NativeWin32.IsUncOrDevicePath(pngPath) || NativeWin32.HasNtfsAlternateDataStream(pngPath) || !File.Exists(pngPath)) return "";
            string launchExe = "mspaint.exe";
            string expectedProcHint = "mspaint";
            string openedLabel = "mspaint";
            string cleanApp = NativeWin32.StripOuterQuotes(targetApp ?? "");
            if (!string.IsNullOrEmpty(cleanApp))
            {
                string appExpandErr;
                if (!NativeWin32.TryExpandLaunchTarget(cleanApp, out cleanApp, out appExpandErr))
                    throw new InvalidOperationException(appExpandErr);
                if (NativeWin32.IsUncOrDevicePath(cleanApp))
                    throw new InvalidOperationException("Blocked UNC/device path in target_app: " + cleanApp);
                if (NativeWin32.IsDisallowedLaunchUri(cleanApp) || NativeWin32.IsAllowedSteamLaunchUri(cleanApp))
                    throw new InvalidOperationException("Blocked URI scheme in target_app: " + cleanApp);
                if (NativeWin32.HasNtfsAlternateDataStream(cleanApp))
                    throw new InvalidOperationException("Blocked NTFS alternate data stream in target_app: " + cleanApp);
                string resolvedCleanApp = NativeWin32.ResolveExecutableWithPathExt(cleanApp);
                if (!string.IsNullOrEmpty(resolvedCleanApp) && !string.Equals(resolvedCleanApp, cleanApp, StringComparison.OrdinalIgnoreCase) && File.Exists(resolvedCleanApp))
                    cleanApp = resolvedCleanApp;
                if (!PcConfig.Current.AllowHostShell && (NativeWin32.IsShellInterpreterExe(cleanApp) || NativeWin32.IsDirectScriptFile(cleanApp)))
                {
                    throw new InvalidOperationException("Refused to open image with shell/script interpreter '" + Path.GetFileName(cleanApp) + "' while allowHostShell is false.");
                }
                string lowApp = cleanApp.ToLowerInvariant();
                if (lowApp != "paint" && lowApp != "mspaint" && lowApp != "mspaint.exe" && lowApp != "ms paint" && lowApp != "microsoft paint")
                {
                    if (File.Exists(cleanApp) || NativeWin32.IsShortcutFile(cleanApp))
                    {
                        string resolvedFile = cleanApp;
                        if (NativeWin32.IsShortcutFile(resolvedFile))
                        {
                            string scTarget, scArgs, scErr;
                            if (!NativeWin32.ResolveShortcutIterative(resolvedFile, "", 5, out scTarget, out scArgs, out scErr))
                                throw new InvalidOperationException(scErr ?? ("Blocked unresolved shortcut in target_app: " + resolvedFile));
                            resolvedFile = scTarget;
                            if (!PcConfig.Current.AllowHostShell && !string.IsNullOrWhiteSpace(scArgs) &&
                                (NativeWin32.IsShellInterpreterExe(resolvedFile) || NativeWin32.IsExplorerWithUnsafeArgs(resolvedFile, scArgs) || NativeWin32.HasDangerousLauncherArgs(scArgs)))
                                throw new InvalidOperationException("Blocked shortcut arguments in target_app while allowHostShell is false.");
                        }
                        launchExe = resolvedFile;
                        expectedProcHint = Path.GetFileNameWithoutExtension(resolvedFile).ToLowerInvariant();
                        openedLabel = Path.GetFileNameWithoutExtension(resolvedFile);
                    }
                    else
                    {
                        AppMatch resolved = null;
                        try { resolved = AppResolver.ResolveBest(cleanApp); } catch { }
                        if (resolved != null && resolved.Entry != null && !string.IsNullOrEmpty(resolved.Entry.Target))
                        {
                            string t = NativeWin32.StripOuterQuotes(resolved.Entry.Target);
                            if (NativeWin32.IsShortcutFile(t))
                            {
                                string scTarget, scArgs, scErr;
                                if (!NativeWin32.ResolveShortcutIterative(t, "", 5, out scTarget, out scArgs, out scErr))
                                    throw new InvalidOperationException(scErr ?? ("Blocked unresolved shortcut for target_app: " + cleanApp));
                                t = scTarget;
                                if (!PcConfig.Current.AllowHostShell && !string.IsNullOrWhiteSpace(scArgs) &&
                                    (NativeWin32.IsShellInterpreterExe(t) || NativeWin32.IsExplorerWithUnsafeArgs(t, scArgs) || NativeWin32.HasDangerousLauncherArgs(scArgs)))
                                    throw new InvalidOperationException("Blocked shortcut arguments for target_app while allowHostShell is false.");
                            }
                            if (!string.IsNullOrEmpty(t))
                            {
                                launchExe = t;
                                expectedProcHint = Path.GetFileNameWithoutExtension(t).ToLowerInvariant();
                                openedLabel = resolved.Entry.Name ?? Path.GetFileNameWithoutExtension(t);
                            }
                        }
                    }
                }
            }

            launchExe = NativeWin32.StripOuterQuotes(launchExe);
            string exeExpandErr;
            if (!NativeWin32.TryExpandLaunchTarget(launchExe, out launchExe, out exeExpandErr))
            {
                throw new InvalidOperationException(exeExpandErr);
            }
            if (string.Equals(launchExe, "mspaint.exe", StringComparison.OrdinalIgnoreCase))
            {
                string sysRoot = Environment.GetEnvironmentVariable("SystemRoot") ?? @"C:\Windows";
                string sysPaint = Path.Combine(sysRoot, "System32", "mspaint.exe");
                if (File.Exists(sysPaint)) launchExe = sysPaint;
            }
            string resolvedLaunchExe = NativeWin32.ResolveExecutableWithPathExt(launchExe);
            if (!string.IsNullOrEmpty(resolvedLaunchExe))
                launchExe = resolvedLaunchExe;
            if (NativeWin32.IsUncOrDevicePath(launchExe) || NativeWin32.HasNtfsAlternateDataStream(launchExe) || NativeWin32.IsDisallowedLaunchUri(launchExe) || NativeWin32.IsAllowedSteamLaunchUri(launchExe))
            {
                throw new InvalidOperationException("Blocked unsafe target_app executable path: " + launchExe);
            }
            if (!PcConfig.Current.AllowHostShell && (NativeWin32.IsShellInterpreterExe(launchExe) || NativeWin32.IsDirectScriptFile(launchExe) || NativeWin32.IsShortcutFile(launchExe)))
            {
                throw new InvalidOperationException("Refused to open image with shell/script/shortcut '" + Path.GetFileName(launchExe) + "' while allowHostShell is false.");
            }
            bool isDirectExe = !NativeWin32.IsUncOrDevicePath(launchExe)
                && !NativeWin32.HasNtfsAlternateDataStream(launchExe)
                && launchExe.Trim().EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                && File.Exists(launchExe);
            if (!PcConfig.Current.AllowHostShell && !isDirectExe)
            {
                string cleanExeFinal = launchExe.Trim().TrimEnd('.', ' ');
                string exeExtFinal = "";
                try { exeExtFinal = Path.GetExtension(cleanExeFinal).Trim(); }
                catch { exeExtFinal = ""; }
                if (string.IsNullOrEmpty(exeExtFinal) || !File.Exists(cleanExeFinal))
                {
                    throw new InvalidOperationException("Refused ShellExecute launch of unresolved or extensionless target_app '" + launchExe + "' while allowHostShell is false.");
                }
            }
            string cleanPng = NativeWin32.StripOuterQuotes(pngPath);
            if (cleanPng.IndexOf('"') >= 0 || cleanPng.IndexOf('\0') >= 0 || NativeWin32.IsUncOrDevicePath(cleanPng) || NativeWin32.HasNtfsAlternateDataStream(cleanPng))
            {
                throw new ArgumentException("Invalid or unsafe image path");
            }
            if (!PcConfig.Current.AllowHostShell && !NativeWin32.IsAllowedPaintImageExtension(cleanPng))
            {
                throw new InvalidOperationException("Refused to open non-image file while allowHostShell is false.");
            }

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
                ProcessStartInfo psi = new ProcessStartInfo(launchExe, "\"" + cleanPng + "\"");
                psi.UseShellExecute = !isDirectExe;
                int launchedPid = 0;
                IntPtr firstMainHwnd = IntPtr.Zero;
                Process p = Process.Start(psi);
                if (p != null)
                {
                    try { launchedPid = p.Id; } catch { }
                    try { firstMainHwnd = p.MainWindowHandle; } catch { }
                    try { p.Dispose(); } catch { }
                }
                string procMatch = expectedProcHint;
                Func<IntPtr, bool> matchesTarget = delegate(IntPtr hw)
                {
                    if (hw == IntPtr.Zero || !NativeWin32.IsWindow(hw)) return false;
                    int hPid = 0;
                    NativeWin32.GetWindowThreadProcessId(hw, out hPid);
                    if (launchedPid > 0 && hPid == launchedPid) return true;
                    if (!string.IsNullOrEmpty(procMatch))
                    {
                        string pn = (NativeWin32.FastGetProcessName(hPid) ?? "").ToLowerInvariant();
                        if (pn.Contains(procMatch)) return true;
                    }
                    return false;
                };
                // Tuck target app cleanly behind user's current foreground window (both immediately and via 2.2s guard)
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
                        if (curFg != IntPtr.Zero && curFg != prevFg && !beforeHwnds.Contains(curFg.ToInt64()) && matchesTarget(curFg))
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
                                        bool isNewWin = !beforeHwnds.Contains(w.Hwnd) &&
                                            ((w.Pid == launchedPid && launchedPid > 0) ||
                                             (!string.IsNullOrEmpty(procMatch) && (w.ProcessName ?? "").ToLowerInvariant().Contains(procMatch)));
                                        if (isNewWin)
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
                                    if (curFg != IntPtr.Zero && curFg != prevFg && !beforeHwnds.Contains(curFg.ToInt64()) && matchesTarget(curFg))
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
                return openedLabel;
            }
            catch
            {
                return "";
            }
        }

        private const int MaxPaintImageDim = 8192;
        private const long MaxPaintImagePixels = 33554432L; // 32 MP (~128 MB RGBA)
        private static readonly string[] AllowedPaintOutputExts = new string[] { ".png", ".jpg", ".jpeg" };

        private static Bitmap LoadBitmap32(string path)
        {
            string clean = NativeWin32.StripOuterQuotes(path);
            if (string.IsNullOrWhiteSpace(clean) || NativeWin32.IsUncOrDevicePath(clean) || NativeWin32.HasNtfsAlternateDataStream(clean))
                throw new ArgumentException("Invalid or unsafe input image path: " + path);
            using (FileStream fs = new FileStream(clean, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (Image raw = Image.FromStream(fs, false, false))
            {
                if (raw.Width <= 0 || raw.Height <= 0 || raw.Width > MaxPaintImageDim || raw.Height > MaxPaintImageDim || ((long)raw.Width * (long)raw.Height) > MaxPaintImagePixels)
                    throw new ArgumentException("Input image dimensions (" + raw.Width + "x" + raw.Height + ") exceed safe limit (" + MaxPaintImageDim + "x" + MaxPaintImageDim + ", max 32 MP)");
                Bitmap copy = new Bitmap(raw.Width, raw.Height, PixelFormat.Format32bppArgb);
                using (Graphics g = Graphics.FromImage(copy))
                {
                    g.CompositingMode = CompositingMode.SourceCopy;
                    g.DrawImage(raw, 0, 0, raw.Width, raw.Height);
                }
                return copy;
            }
        }

        private static double SmoothStep01(double t)
        {
            if (t <= 0.0) return 0.0;
            if (t >= 1.0) return 1.0;
            return t * t * (3.0 - 2.0 * t);
        }

        private static void CompositeOverlayBitmap(Bitmap baseBmp, Bitmap overlayRaw, Dictionary<string, object> cfg)
        {
            if (baseBmp == null || overlayRaw == null) return;
            int bw = baseBmp.Width;
            int bh = baseBmp.Height;
            string blend = JsonLite.GetStr(cfg, "blend_mode", JsonLite.GetStr(cfg, "blend", "normal")).Trim().ToLowerInvariant();
            double opacity = Math.Max(0.0, Math.Min(100.0, JsonLite.GetDouble(cfg, "opacity", 100.0))) / 100.0;
            if (opacity <= 0.0001) return;

            int dstX = JsonLite.GetInt(cfg, "x", 0);
            int dstY = JsonLite.GetInt(cfg, "y", 0);
            int dstW = JsonLite.GetInt(cfg, "width", bw);
            int dstH = JsonLite.GetInt(cfg, "height", bh);
            if (dstW <= 0) dstW = bw;
            if (dstH <= 0) dstH = bh;

            Bitmap overlayScaled = new Bitmap(bw, bh, PixelFormat.Format32bppArgb);
            try
            {
                using (Graphics g = Graphics.FromImage(overlayScaled))
                {
                    g.Clear(Color.Transparent);
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.SmoothingMode = SmoothingMode.HighQuality;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(overlayRaw, new Rectangle(dstX, dstY, dstW, dstH));
                }

                bool hasRegion = false;
                double rx = 0, ry = 0, rw = bw, rh = bh;
                List<object> regList = JsonLite.GetList(cfg, "region");
                if (regList != null && regList.Count >= 4)
                {
                    double v0 = Convert.ToDouble(regList[0], CultureInfo.InvariantCulture);
                    double v1 = Convert.ToDouble(regList[1], CultureInfo.InvariantCulture);
                    double v2 = Convert.ToDouble(regList[2], CultureInfo.InvariantCulture);
                    double v3 = Convert.ToDouble(regList[3], CultureInfo.InvariantCulture);
                    bool normalized = (v0 >= 0.0 && v1 >= 0.0 && v2 > 0.0 && v3 > 0.0 && v0 <= 1.05 && v1 <= 1.05 && v2 <= 1.05 && v3 <= 1.05);
                    if (normalized)
                    {
                        rx = v0 * bw;
                        ry = v1 * bh;
                        rw = v2 * bw;
                        rh = v3 * bh;
                    }
                    else
                    {
                        rx = v0;
                        ry = v1;
                        rw = v2;
                        rh = v3;
                    }
                    if (rw > 1.0 && rh > 1.0) hasRegion = true;
                }

                double feather = Math.Max(0.0, JsonLite.GetDouble(cfg, "feather", hasRegion ? 18.0 : 0.0));
                string maskShape = JsonLite.GetStr(cfg, "mask_shape", "rounded").Trim().ToLowerInvariant();
                double rcx = rx + rw * 0.5;
                double rcy = ry + rh * 0.5;
                double halfW = Math.Max(1.0, rw * 0.5);
                double halfH = Math.Max(1.0, rh * 0.5);
                double cornerR = Math.Min(Math.Min(halfW, halfH) * 0.38, Math.Max(10.0, feather * 1.4));

                BitmapData bdBase = null;
                BitmapData bdOver = null;
                try
                {
                    bdBase = baseBmp.LockBits(new Rectangle(0, 0, bw, bh), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
                    bdOver = overlayScaled.LockBits(new Rectangle(0, 0, bw, bh), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                    int bytes = Math.Abs(bdBase.Stride) * bh;
                    byte[] baseBuf = new byte[bytes];
                    byte[] overBuf = new byte[bytes];
                    Marshal.Copy(bdBase.Scan0, baseBuf, 0, bytes);
                    Marshal.Copy(bdOver.Scan0, overBuf, 0, bytes);
                    int stride = bdBase.Stride;

                    int yMin = hasRegion ? Math.Max(0, (int)Math.Floor(ry - feather - 2)) : 0;
                    int yMax = hasRegion ? Math.Min(bh - 1, (int)Math.Ceiling(ry + rh + feather + 2)) : (bh - 1);
                    int xMin = hasRegion ? Math.Max(0, (int)Math.Floor(rx - feather - 2)) : 0;
                    int xMax = hasRegion ? Math.Min(bw - 1, (int)Math.Ceiling(rx + rw + feather + 2)) : (bw - 1);

                    for (int y = yMin; y <= yMax; y++)
                    {
                        int rowOff = y * stride;
                        for (int x = xMin; x <= xMax; x++)
                        {
                            double mask = 1.0;
                            if (hasRegion)
                            {
                                if (maskShape == "ellipse" || maskShape == "oval" || maskShape == "circle")
                                {
                                    double dx = (x + 0.5 - rcx) / halfW;
                                    double dy = (y + 0.5 - rcy) / halfH;
                                    double dist = Math.Sqrt(dx * dx + dy * dy);
                                    double normFeather = feather > 0.0 ? (feather / Math.Max(1.0, Math.Min(halfW, halfH))) : 0.0;
                                    if (normFeather <= 0.0001) mask = (dist <= 1.0) ? 1.0 : 0.0;
                                    else mask = SmoothStep01((1.0 - dist) / normFeather);
                                }
                                else if (maskShape == "rect" || maskShape == "box")
                                {
                                    double dInside = Math.Min(Math.Min(x - rx, (rx + rw) - x), Math.Min(y - ry, (ry + rh) - y));
                                    if (feather <= 0.0001) mask = (dInside >= 0.0) ? 1.0 : 0.0;
                                    else mask = SmoothStep01(dInside / feather);
                                }
                                else
                                {
                                    // Smooth rounded-rectangle SDF feathering
                                    double qx = Math.Abs(x + 0.5 - rcx) - (halfW - cornerR);
                                    double qy = Math.Abs(y + 0.5 - rcy) - (halfH - cornerR);
                                    double outsideDist = Math.Sqrt(Math.Max(qx, 0.0) * Math.Max(qx, 0.0) + Math.Max(qy, 0.0) * Math.Max(qy, 0.0));
                                    double insideDist = Math.Min(Math.Max(qx, qy), 0.0);
                                    double sdf = outsideDist + insideDist - cornerR; // negative inside, positive outside
                                    if (feather <= 0.0001) mask = (sdf <= 0.0) ? 1.0 : 0.0;
                                    else mask = SmoothStep01((-sdf) / feather);
                                }
                                if (mask <= 0.0001) continue;
                            }

                            int off = rowOff + x * 4;
                            double oa = (overBuf[off + 3] / 255.0) * opacity * mask;
                            if (oa <= 0.0001) continue;

                            double bb = baseBuf[off];
                            double bg = baseBuf[off + 1];
                            double br = baseBuf[off + 2];
                            double ob = overBuf[off];
                            double og = overBuf[off + 1];
                            double orr = overBuf[off + 2];

                            double rb, rg, rr;
                            if (blend == "multiply" || blend == "mul")
                            {
                                rb = (bb * ob) / 255.0;
                                rg = (bg * og) / 255.0;
                                rr = (br * orr) / 255.0;
                            }
                            else if (blend == "darken" || blend == "min")
                            {
                                rb = Math.Min(bb, ob);
                                rg = Math.Min(bg, og);
                                rr = Math.Min(br, orr);
                            }
                            else if (blend == "screen" || blend == "lighten")
                            {
                                rb = 255.0 - ((255.0 - bb) * (255.0 - ob)) / 255.0;
                                rg = 255.0 - ((255.0 - bg) * (255.0 - og)) / 255.0;
                                rr = 255.0 - ((255.0 - br) * (255.0 - orr)) / 255.0;
                            }
                            else
                            {
                                rb = ob;
                                rg = og;
                                rr = orr;
                            }

                            double inv = 1.0 - oa;
                            baseBuf[off] = (byte)Math.Max(0, Math.Min(255, (int)Math.Round(bb * inv + rb * oa)));
                            baseBuf[off + 1] = (byte)Math.Max(0, Math.Min(255, (int)Math.Round(bg * inv + rg * oa)));
                            baseBuf[off + 2] = (byte)Math.Max(0, Math.Min(255, (int)Math.Round(br * inv + rr * oa)));
                            baseBuf[off + 3] = 255;
                        }
                    }

                    Marshal.Copy(baseBuf, 0, bdBase.Scan0, bytes);
                }
                finally
                {
                    if (bdOver != null) overlayScaled.UnlockBits(bdOver);
                    if (bdBase != null) baseBmp.UnlockBits(bdBase);
                }
            }
            finally
            {
                overlayScaled.Dispose();
            }
        }

        private static Dictionary<string, object> ExecuteCompositeLayers(Dictionary<string, object> args)
        {
            Stopwatch sw = Stopwatch.StartNew();
            string basePath = JsonLite.GetStr(args, "base_image_path", JsonLite.GetStr(args, "base_path", ""));
            List<object> rawLayers = JsonLite.GetList(args, "layers");
            List<Dictionary<string, object>> layerList = new List<Dictionary<string, object>>();

            if (rawLayers != null && rawLayers.Count > 0)
            {
                for (int i = 0; i < rawLayers.Count; i++)
                {
                    Dictionary<string, object> item = rawLayers[i] as Dictionary<string, object>;
                    if (item != null) layerList.Add(item);
                }
            }
            else
            {
                string singlePath = JsonLite.GetStr(args, "image_path", JsonLite.GetStr(args, "overlay_path", ""));
                if (!string.IsNullOrEmpty(singlePath))
                {
                    layerList.Add(args);
                }
            }

            if (string.IsNullOrEmpty(basePath) && layerList.Count == 0)
            {
                throw new ArgumentException("desktop_paint action='composite' requires base_image_path and/or image_path / layers.");
            }

            Bitmap canvas = null;
            Bitmap firstLayerBmp = null;
            try
            {
                if (!string.IsNullOrEmpty(basePath))
                {
                    if (NativeWin32.IsUncOrDevicePath(basePath) || NativeWin32.HasNtfsAlternateDataStream(basePath))
                        throw new ArgumentException("Invalid or unsafe input image path: " + basePath);
                    if (!File.Exists(basePath)) throw new FileNotFoundException("base_image_path not found: " + basePath);
                    canvas = LoadBitmap32(basePath);
                }
                else
                {
                    string firstImg = JsonLite.GetStr(layerList[0], "image_path", JsonLite.GetStr(layerList[0], "overlay_path", JsonLite.GetStr(layerList[0], "path", "")));
                    if (string.IsNullOrEmpty(firstImg))
                        throw new FileNotFoundException("Layer image_path not found: " + firstImg);
                    if (NativeWin32.IsUncOrDevicePath(firstImg) || NativeWin32.HasNtfsAlternateDataStream(firstImg))
                        throw new ArgumentException("Invalid or unsafe input image path: " + firstImg);
                    if (!File.Exists(firstImg))
                        throw new FileNotFoundException("Layer image_path not found: " + firstImg);
                    firstLayerBmp = LoadBitmap32(firstImg);
                    int cw = Math.Min(4096, Math.Max(64, JsonLite.GetInt(args, "width", firstLayerBmp.Width)));
                    int ch = Math.Min(4096, Math.Max(64, JsonLite.GetInt(args, "height", firstLayerBmp.Height)));
                    canvas = new Bitmap(cw, ch, PixelFormat.Format32bppArgb);
                    string bgHex = JsonLite.GetStr(args, "background_color", "#FFFFFF");
                    Color bgCol = Color.White;
                    Color parsedBg;
                    if (!string.IsNullOrEmpty(bgHex) && TryParseRichColor(bgHex, out parsedBg)) bgCol = Color.FromArgb(255, parsedBg.R, parsedBg.G, parsedBg.B);
                    using (Graphics g0 = Graphics.FromImage(canvas)) g0.Clear(bgCol);
                }

                int composited = 0;
                try
                {
                    for (int i = 0; i < layerList.Count; i++)
                    {
                        Dictionary<string, object> lcfg = layerList[i];
                        Bitmap over;
                        if (i == 0 && firstLayerBmp != null)
                        {
                            over = firstLayerBmp;
                            firstLayerBmp = null;
                        }
                        else
                        {
                            string lp = JsonLite.GetStr(lcfg, "image_path", JsonLite.GetStr(lcfg, "overlay_path", JsonLite.GetStr(lcfg, "path", "")));
                            if (string.IsNullOrEmpty(lp))
                                throw new FileNotFoundException("Layer image_path not found: " + lp);
                            if (NativeWin32.IsUncOrDevicePath(lp) || NativeWin32.HasNtfsAlternateDataStream(lp))
                                throw new ArgumentException("Invalid or unsafe input image path: " + lp);
                            if (!File.Exists(lp))
                                throw new FileNotFoundException("Layer image_path not found: " + lp);
                            over = LoadBitmap32(lp);
                        }
                        using (over)
                        {
                            CompositeOverlayBitmap(canvas, over, lcfg);
                            composited++;
                        }
                    }
                }
                finally
                {
                    if (firstLayerBmp != null) { firstLayerBmp.Dispose(); firstLayerBmp = null; }
                }

                string rawOutDir = JsonLite.GetStr(args, "out_dir", ScreenCapture.TempDir);
                string outDir = NativeWin32.ValidateSafeTempOutputDir(string.IsNullOrWhiteSpace(rawOutDir) ? ScreenCapture.TempDir : rawOutDir, "out_dir");
                string explicitOut = JsonLite.GetStr(args, "output_path", "");
                if (!string.IsNullOrEmpty(explicitOut))
                {
                    explicitOut = NativeWin32.ValidateSafeTempOutputPath(explicitOut, AllowedPaintOutputExts, "output_path");
                    string explicitDir = Path.GetDirectoryName(explicitOut);
                    if (!string.IsNullOrEmpty(explicitDir)) Directory.CreateDirectory(explicitDir);
                }
                Directory.CreateDirectory(outDir);
                string outPng = !string.IsNullOrEmpty(explicitOut)
                    ? explicitOut
                    : Path.Combine(outDir, "rudex_paint_layer_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff") + ".png");
                SaveBitmapByExtension(canvas, outPng);

                bool openInPaint = JsonLite.GetBool(args, "open_in_paint", true);
                string targetApp = JsonLite.GetStr(args, "target_app", JsonLite.GetStr(args, "app", ""));
                string openedApp = OpenImageInPaintQuietly(outPng, openInPaint, targetApp);
                sw.Stop();

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["action"] = "composite";
                res["mode"] = "background";
                res["zero_cursor_hijack"] = true;
                res["status"] = "completed";
                res["layers_composited"] = composited;
                res["canvas_rect"] = new int[] { 0, 0, canvas.Width, canvas.Height };
                res["width"] = canvas.Width;
                res["height"] = canvas.Height;
                res["paint_file"] = outPng;
                res["result_path"] = outPng;
                res["opened_in_paint"] = !string.IsNullOrEmpty(openedApp);
                res["opened_app"] = openedApp;
                res["elapsed_ms"] = sw.ElapsedMilliseconds;
                return res;
            }
            finally
            {
                if (canvas != null) canvas.Dispose();
            }
        }

        private static void FloodFillBitmap(Bitmap bmp, int startX, int startY, Color fillColor, int tolerance)
        {
            if (bmp == null) return;
            int w = bmp.Width, h = bmp.Height;
            if (startX < 0 || startX >= w || startY < 0 || startY >= h) return;
            Color target = bmp.GetPixel(startX, startY);
            if (Math.Abs(target.R - fillColor.R) <= 4 && Math.Abs(target.G - fillColor.G) <= 4 && Math.Abs(target.B - fillColor.B) <= 4)
                return;

            int tol = Math.Max(4, Math.Min(220, tolerance));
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

                    for (int k = 0; k < 4; k++)
                    {
                        int nx = px + FloodDx[k], ny = py + FloodDy[k];
                        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                        int nIdx = ny * w + nx;
                        if (vis[nIdx]) continue;
                        int nOff = ny * stride + nx * 4;
                        int diff = Math.Abs(buf[nOff + 2] - tr) + Math.Abs(buf[nOff + 1] - tg) + Math.Abs(buf[nOff] - tb);
                        if (diff <= tol)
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

        private static int ResolveOpacityAlpha(Dictionary<string, object> cmd, int defaultAlpha)
        {
            if (cmd == null || !cmd.ContainsKey("opacity") || cmd["opacity"] == null)
                return defaultAlpha;
            object rawObj = cmd["opacity"];
            double raw = JsonLite.GetDouble(cmd, "opacity", -1.0);
            if (double.IsNaN(raw) || double.IsInfinity(raw) || raw < 0.0) return defaultAlpha;
            if (raw == 0.0) return 0;
            bool isFrac = (rawObj is double || rawObj is float || rawObj is decimal ||
                           Convert.ToString(rawObj, CultureInfo.InvariantCulture).Contains("."));
            if (raw > 0.0 && raw <= 1.0 && isFrac)
                return Math.Max(1, Math.Min(255, (int)Math.Round(raw * 255.0)));
            int pct = Math.Max(0, Math.Min(100, (int)Math.Round(raw)));
            return Math.Max(0, Math.Min(255, (int)Math.Round(pct * 2.55)));
        }

        private static bool TryParseRichColor(string s, out Color col)
        {
            col = Color.Black;
            if (string.IsNullOrEmpty(s)) return false;
            string t = s.Trim();
            if (t.Length == 0 || string.Equals(t, "none", StringComparison.OrdinalIgnoreCase) || string.Equals(t, "transparent", StringComparison.OrdinalIgnoreCase))
            {
                col = Color.Transparent;
                return false;
            }
            if (t[0] == '#')
            {
                int r, g, b, a;
                if (ParseHexColorRgba(t, out r, out g, out b, out a))
                {
                    col = Color.FromArgb(a, r, g, b);
                    return true;
                }
            }
            if (t.StartsWith("rgb", StringComparison.OrdinalIgnoreCase))
            {
                int lp = t.IndexOf('(');
                int rp = t.LastIndexOf(')');
                if (lp > 0 && rp > lp)
                {
                    string[] parts = t.Substring(lp + 1, rp - lp - 1).Split(',');
                    if (parts.Length >= 3)
                    {
                        int rr = Math.Max(0, Math.Min(255, (int)Math.Round(ParseFloatSafe(parts[0], 0f))));
                        int gg = Math.Max(0, Math.Min(255, (int)Math.Round(ParseFloatSafe(parts[1], 0f))));
                        int bb = Math.Max(0, Math.Min(255, (int)Math.Round(ParseFloatSafe(parts[2], 0f))));
                        int aa = 255;
                        if (parts.Length >= 4)
                        {
                            float af = ParseFloatSafe(parts[3], 1f);
                            aa = af <= 1.0f ? Math.Max(0, Math.Min(255, (int)Math.Round(af * 255f))) : Math.Max(0, Math.Min(255, (int)Math.Round(af)));
                        }
                        col = Color.FromArgb(aa, rr, gg, bb);
                        return true;
                    }
                }
            }
            try
            {
                Color named = Color.FromName(t);
                if (named.IsKnownColor)
                {
                    col = Color.FromArgb(255, named.R, named.G, named.B);
                    return true;
                }
            }
            catch { }
            int hr, hg, hb, ha;
            if (ParseHexColorRgba(t, out hr, out hg, out hb, out ha))
            {
                col = Color.FromArgb(ha, hr, hg, hb);
                return true;
            }
            return false;
        }

        private static float ParseFloatSafe(string s, float defVal)
        {
            if (string.IsNullOrEmpty(s)) return defVal;
            float v;
            if (float.TryParse(s.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out v)) return v;
            return defVal;
        }

        private static List<PointF> ExtractPointFList(Dictionary<string, object> cmd, string key)
        {
            List<object> raw = JsonLite.GetList(cmd, key);
            List<PointF> pts = new List<PointF>();
            if (raw == null) return pts;
            for (int i = 0; i < raw.Count; i++)
            {
                List<object> pair = raw[i] as List<object>;
                if (pair != null && pair.Count >= 2)
                {
                    pts.Add(new PointF(
                        (float)Convert.ToDouble(pair[0], CultureInfo.InvariantCulture),
                        (float)Convert.ToDouble(pair[1], CultureInfo.InvariantCulture)));
                    continue;
                }
                Dictionary<string, object> ptObj = raw[i] as Dictionary<string, object>;
                if (ptObj != null)
                {
                    pts.Add(new PointF(
                        (float)JsonLite.GetDouble(ptObj, "x", 0.0),
                        (float)JsonLite.GetDouble(ptObj, "y", 0.0)));
                }
            }
            return pts;
        }

        private static List<PointF> DedupePointsF(List<PointF> src, float minDist)
        {
            List<PointF> res = new List<PointF>();
            if (src == null) return res;
            float minSq = minDist * minDist;
            for (int i = 0; i < src.Count; i++)
            {
                PointF p = src[i];
                if (float.IsNaN(p.X) || float.IsInfinity(p.X) || float.IsNaN(p.Y) || float.IsInfinity(p.Y)) continue;
                if (res.Count > 0)
                {
                    float dx = p.X - res[res.Count - 1].X;
                    float dy = p.Y - res[res.Count - 1].Y;
                    if (dx * dx + dy * dy < minSq) continue;
                }
                res.Add(p);
            }
            return res;
        }

        private static List<PointF> SubdivideCatmullRom(List<PointF> ctrl, bool closed, float tension)
        {
            List<PointF> clean = DedupePointsF(ctrl, 0.25f);
            if (clean.Count <= 2) return clean;
            List<PointF> outPts = new List<PointF>(clean.Count * 8);
            int n = clean.Count;
            int segCount = closed ? n : (n - 1);
            float tau = Math.Max(0.1f, Math.Min(1.0f, tension));

            for (int i = 0; i < segCount; i++)
            {
                PointF p0 = closed ? clean[(i - 1 + n) % n] : clean[Math.Max(0, i - 1)];
                PointF p1 = clean[i];
                PointF p2 = clean[(i + 1) % n];
                PointF p3 = closed ? clean[(i + 2) % n] : clean[Math.Min(n - 1, i + 2)];

                float segLen = (float)Math.Sqrt((p2.X - p1.X) * (p2.X - p1.X) + (p2.Y - p1.Y) * (p2.Y - p1.Y));
                int steps = Math.Max(4, Math.Min(36, (int)Math.Ceiling(segLen / 3.0f)));
                int sMax = (i == segCount - 1 && !closed) ? steps : (steps - 1);
                for (int s = 0; s <= sMax; s++)
                {
                    float t = (float)s / (float)steps;
                    float t2 = t * t;
                    float t3 = t2 * t;
                    float m1x = tau * (p2.X - p0.X);
                    float m1y = tau * (p2.Y - p0.Y);
                    float m2x = tau * (p3.X - p1.X);
                    float m2y = tau * (p3.Y - p1.Y);
                    float h00 = 2f * t3 - 3f * t2 + 1f;
                    float h10 = t3 - 2f * t2 + t;
                    float h01 = -2f * t3 + 3f * t2;
                    float h11 = t3 - t2;
                    outPts.Add(new PointF(
                        h00 * p1.X + h10 * m1x + h01 * p2.X + h11 * m2x,
                        h00 * p1.Y + h10 * m1y + h01 * p2.Y + h11 * m2y));
                }
            }
            return DedupePointsF(outPts, 0.2f);
        }

        private static void DrawTaperedInkStroke(Graphics g, List<PointF> polyRaw, Color col, float maxSize, float taperStart, float taperEnd, float jitterPx, int seed)
        {
            List<PointF> pts = DedupePointsF(polyRaw, 0.25f);
            if (pts.Count == 0 || col.A <= 0) return;
            if (pts.Count == 1)
            {
                using (SolidBrush sb = new SolidBrush(col))
                {
                    float r = Math.Max(0.6f, maxSize * 0.5f);
                    g.FillEllipse(sb, pts[0].X - r, pts[0].Y - r, r * 2f, r * 2f);
                }
                return;
            }

            int n = pts.Count;
            float[] cumDist = new float[n];
            cumDist[0] = 0f;
            for (int i = 1; i < n; i++)
            {
                float dx = pts[i].X - pts[i - 1].X;
                float dy = pts[i].Y - pts[i - 1].Y;
                cumDist[i] = cumDist[i - 1] + (float)Math.Sqrt(dx * dx + dy * dy);
            }
            float totalLen = cumDist[n - 1];
            if (totalLen < 0.5f)
            {
                using (SolidBrush sb = new SolidBrush(col))
                {
                    float r = Math.Max(0.6f, maxSize * 0.5f);
                    g.FillEllipse(sb, pts[0].X - r, pts[0].Y - r, r * 2f, r * 2f);
                }
                return;
            }

            PointF[] leftSide = new PointF[n];
            PointF[] rightSide = new PointF[n];
            float phase = (seed % 97) * 0.17f;

            for (int i = 0; i < n; i++)
            {
                PointF prev = pts[Math.Max(0, i - 1)];
                PointF next = pts[Math.Min(n - 1, i + 1)];
                float tx = next.X - prev.X;
                float ty = next.Y - prev.Y;
                float tLen = (float)Math.Sqrt(tx * tx + ty * ty);
                if (tLen < 0.001f) { tx = 1f; ty = 0f; tLen = 1f; }
                float nx = -ty / tLen;
                float ny = tx / tLen;

                float t = cumDist[i] / totalLen;
                float wScale = 1.0f;
                if (taperStart > 0.001f && t < taperStart)
                {
                    float u = t / taperStart;
                    wScale = Math.Min(wScale, 0.12f + 0.88f * (float)Math.Sin(u * Math.PI * 0.5));
                }
                if (taperEnd > 0.001f && t > (1.0f - taperEnd))
                {
                    float u = (1.0f - t) / taperEnd;
                    wScale = Math.Min(wScale, 0.08f + 0.92f * (float)Math.Sin(Math.Max(0f, u) * Math.PI * 0.5));
                }
                wScale *= (0.92f + 0.08f * (float)Math.Sin(t * Math.PI));

                float tremor = 0f;
                if (jitterPx > 0.01f)
                {
                    float env = (float)Math.Sin(t * Math.PI);
                    tremor = jitterPx * env * (float)(0.65 * Math.Sin(cumDist[i] * 0.055 + phase) + 0.35 * Math.Cos(cumDist[i] * 0.13 - phase * 1.7));
                }

                float cx = pts[i].X + nx * tremor;
                float cy = pts[i].Y + ny * tremor;
                float halfW = Math.Max(0.32f, maxSize * 0.5f * wScale);
                leftSide[i] = new PointF(cx + nx * halfW, cy + ny * halfW);
                rightSide[i] = new PointF(cx - nx * halfW, cy - ny * halfW);
            }

            List<PointF> outline = new List<PointF>(n * 2 + 2);
            for (int i = 0; i < n; i++) outline.Add(leftSide[i]);
            for (int i = n - 1; i >= 0; i--) outline.Add(rightSide[i]);

            using (GraphicsPath gp = new GraphicsPath(FillMode.Winding))
            using (SolidBrush sb = new SolidBrush(col))
            {
                gp.AddPolygon(outline.ToArray());
                g.FillPath(sb, gp);

                float rStart = Math.Max(0.3f, (float)Math.Sqrt((leftSide[0].X - rightSide[0].X) * (leftSide[0].X - rightSide[0].X) + (leftSide[0].Y - rightSide[0].Y) * (leftSide[0].Y - rightSide[0].Y)) * 0.5f);
                float rEnd = Math.Max(0.25f, (float)Math.Sqrt((leftSide[n - 1].X - rightSide[n - 1].X) * (leftSide[n - 1].X - rightSide[n - 1].X) + (leftSide[n - 1].Y - rightSide[n - 1].Y) * (leftSide[n - 1].Y - rightSide[n - 1].Y)) * 0.5f);
                if (rStart >= 0.8f) g.FillEllipse(sb, pts[0].X - rStart, pts[0].Y - rStart, rStart * 2f, rStart * 2f);
                if (rEnd >= 0.8f) g.FillEllipse(sb, pts[n - 1].X - rEnd, pts[n - 1].Y - rEnd, rEnd * 2f, rEnd * 2f);
            }
        }

        private static void StampSoftAirbrush(Graphics g, float cx, float cy, float rx, float ry, float angleDeg, Color baseCol)
        {
            if (baseCol.A <= 0 || rx < 0.5f || ry < 0.5f) return;
            int rings = 16;
            double targetFrac = Math.Max(0.01, Math.Min(0.995, baseCol.A / 255.0));
            double perRingFrac = 1.0 - Math.Pow(1.0 - targetFrac, 1.0 / rings);
            int ringAlpha = Math.Max(2, Math.Min(180, (int)Math.Round(perRingFrac * 255.0)));

            GraphicsState st = g.Save();
            try
            {
                g.TranslateTransform(cx, cy);
                if (Math.Abs(angleDeg) > 0.05f) g.RotateTransform(angleDeg);
                using (SolidBrush br = new SolidBrush(Color.FromArgb(ringAlpha, baseCol.R, baseCol.G, baseCol.B)))
                {
                    for (int k = 0; k < rings; k++)
                    {
                        float t = 1.0f - ((float)k / (float)rings) * 0.90f;
                        float wr = rx * t;
                        float hr = ry * t;
                        g.FillEllipse(br, -wr, -hr, wr * 2f, hr * 2f);
                    }
                }
            }
            finally
            {
                g.Restore(st);
            }
        }

        private static List<string> TokenizeSvgPath(string d)
        {
            List<string> tokens = new List<string>();
            if (string.IsNullOrEmpty(d)) return tokens;
            int i = 0, n = d.Length;
            while (i < n)
            {
                char c = d[i];
                if (c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == ',') { i++; continue; }
                if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z'))
                {
                    tokens.Add(c.ToString());
                    i++;
                    continue;
                }
                int start = i;
                if (d[i] == '+' || d[i] == '-') i++;
                bool seenDot = false;
                bool seenExp = false;
                while (i < n)
                {
                    char ch = d[i];
                    if (ch >= '0' && ch <= '9') { i++; continue; }
                    if (ch == '.' && !seenDot && !seenExp) { seenDot = true; i++; continue; }
                    if ((ch == 'e' || ch == 'E') && !seenExp)
                    {
                        seenExp = true;
                        i++;
                        if (i < n && (d[i] == '+' || d[i] == '-')) i++;
                        continue;
                    }
                    break;
                }
                if (i > start) tokens.Add(d.Substring(start, i - start));
                else i++;
            }
            return tokens;
        }

        private static GraphicsPath ParseSvgPathData(string d, FillMode fillMode)
        {
            GraphicsPath gp = new GraphicsPath(fillMode);
            List<string> tok = TokenizeSvgPath(d);
            if (tok.Count == 0) return gp;

            int idx = 0;
            char cmd = 'M';
            float curX = 0f, curY = 0f;
            float startX = 0f, startY = 0f;
            float lastCtrlX = 0f, lastCtrlY = 0f;
            char prevCmd = '\0';
            bool figureOpen = false;

            while (idx < tok.Count)
            {
                string t0 = tok[idx];
                if (t0.Length == 1 && ((t0[0] >= 'A' && t0[0] <= 'Z') || (t0[0] >= 'a' && t0[0] <= 'z')))
                {
                    cmd = t0[0];
                    idx++;
                }

                if (cmd == 'Z' || cmd == 'z')
                {
                    if (figureOpen) gp.CloseFigure();
                    curX = startX; curY = startY;
                    figureOpen = false;
                    prevCmd = cmd;
                    continue;
                }

                bool rel = (cmd >= 'a' && cmd <= 'z');
                char up = char.ToUpperInvariant(cmd);

                if (up == 'M')
                {
                    if (idx + 1 >= tok.Count) break;
                    float x = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    gp.StartFigure();
                    curX = x; curY = y; startX = x; startY = y;
                    figureOpen = true;
                    prevCmd = cmd;
                    cmd = rel ? 'l' : 'L';
                }
                else if (up == 'L')
                {
                    if (idx + 1 >= tok.Count) break;
                    float x = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    if (!figureOpen) { gp.StartFigure(); startX = curX; startY = curY; figureOpen = true; }
                    if (Math.Abs(x - curX) > 0.01f || Math.Abs(y - curY) > 0.01f)
                        gp.AddLine(curX, curY, x, y);
                    curX = x; curY = y;
                    prevCmd = cmd;
                }
                else if (up == 'H')
                {
                    if (idx >= tok.Count) break;
                    float x = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    if (!figureOpen) { gp.StartFigure(); startX = curX; startY = curY; figureOpen = true; }
                    if (Math.Abs(x - curX) > 0.01f)
                        gp.AddLine(curX, curY, x, curY);
                    curX = x;
                    prevCmd = cmd;
                }
                else if (up == 'V')
                {
                    if (idx >= tok.Count) break;
                    float y = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    if (!figureOpen) { gp.StartFigure(); startX = curX; startY = curY; figureOpen = true; }
                    if (Math.Abs(y - curY) > 0.01f)
                        gp.AddLine(curX, curY, curX, y);
                    curY = y;
                    prevCmd = cmd;
                }
                else if (up == 'C')
                {
                    if (idx + 5 >= tok.Count) break;
                    float x1 = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y1 = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    float x2 = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y2 = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    float x = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    if (!figureOpen) { gp.StartFigure(); startX = curX; startY = curY; figureOpen = true; }
                    gp.AddBezier(curX, curY, x1, y1, x2, y2, x, y);
                    lastCtrlX = x2; lastCtrlY = y2;
                    curX = x; curY = y;
                    prevCmd = cmd;
                }
                else if (up == 'S')
                {
                    if (idx + 3 >= tok.Count) break;
                    char pu = char.ToUpperInvariant(prevCmd);
                    float x1 = (pu == 'C' || pu == 'S') ? (2f * curX - lastCtrlX) : curX;
                    float y1 = (pu == 'C' || pu == 'S') ? (2f * curY - lastCtrlY) : curY;
                    float x2 = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y2 = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    float x = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    if (!figureOpen) { gp.StartFigure(); startX = curX; startY = curY; figureOpen = true; }
                    gp.AddBezier(curX, curY, x1, y1, x2, y2, x, y);
                    lastCtrlX = x2; lastCtrlY = y2;
                    curX = x; curY = y;
                    prevCmd = cmd;
                }
                else if (up == 'Q')
                {
                    if (idx + 3 >= tok.Count) break;
                    float qx = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float qy = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    float x = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    if (!figureOpen) { gp.StartFigure(); startX = curX; startY = curY; figureOpen = true; }
                    float c1x = curX + (2f / 3f) * (qx - curX);
                    float c1y = curY + (2f / 3f) * (qy - curY);
                    float c2x = x + (2f / 3f) * (qx - x);
                    float c2y = y + (2f / 3f) * (qy - y);
                    gp.AddBezier(curX, curY, c1x, c1y, c2x, c2y, x, y);
                    lastCtrlX = qx; lastCtrlY = qy;
                    curX = x; curY = y;
                    prevCmd = cmd;
                }
                else if (up == 'T')
                {
                    if (idx + 1 >= tok.Count) break;
                    char pu = char.ToUpperInvariant(prevCmd);
                    float qx = (pu == 'Q' || pu == 'T') ? (2f * curX - lastCtrlX) : curX;
                    float qy = (pu == 'Q' || pu == 'T') ? (2f * curY - lastCtrlY) : curY;
                    float x = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    if (!figureOpen) { gp.StartFigure(); startX = curX; startY = curY; figureOpen = true; }
                    float c1x = curX + (2f / 3f) * (qx - curX);
                    float c1y = curY + (2f / 3f) * (qy - curY);
                    float c2x = x + (2f / 3f) * (qx - x);
                    float c2y = y + (2f / 3f) * (qy - y);
                    gp.AddBezier(curX, curY, c1x, c1y, c2x, c2y, x, y);
                    lastCtrlX = qx; lastCtrlY = qy;
                    curX = x; curY = y;
                    prevCmd = cmd;
                }
                else if (up == 'A')
                {
                    if (idx + 6 >= tok.Count) break;
                    double rx = Math.Abs(ParseFloatSafe(tok[idx++], 0f));
                    double ry = Math.Abs(ParseFloatSafe(tok[idx++], 0f));
                    double xRotDeg = ParseFloatSafe(tok[idx++], 0f);
                    bool largeArc = ParseFloatSafe(tok[idx++], 0f) != 0f;
                    bool sweep = ParseFloatSafe(tok[idx++], 0f) != 0f;
                    float x = ParseFloatSafe(tok[idx++], 0f) + (rel ? curX : 0f);
                    float y = ParseFloatSafe(tok[idx++], 0f) + (rel ? curY : 0f);
                    if (!figureOpen) { gp.StartFigure(); startX = curX; startY = curY; figureOpen = true; }
                    if (Math.Abs(x - curX) > 0.01f || Math.Abs(y - curY) > 0.01f)
                    {
                        if (rx < 1e-4 || ry < 1e-4)
                        {
                            gp.AddLine(curX, curY, x, y);
                        }
                        else
                        {
                            AddSvgEllipticalArcBeziers(gp, curX, curY, rx, ry, xRotDeg, largeArc, sweep, x, y);
                        }
                    }
                    curX = x; curY = y;
                    prevCmd = cmd;
                }
                else
                {
                    idx++;
                }
            }
            return gp;
        }

        private static void AddSvgEllipticalArcBeziers(
            GraphicsPath gp, double x1, double y1, double rx, double ry,
            double xRotDeg, bool largeArc, bool sweep, double x2, double y2)
        {
            // W3C SVG 1.1 Implementation Notes F.6.5 & F.6.6 endpoint-to-center -> cubic Beziers
            double phi = xRotDeg * Math.PI / 180.0;
            double cosPhi = Math.Cos(phi);
            double sinPhi = Math.Sin(phi);
            double dx2 = (x1 - x2) * 0.5;
            double dy2 = (y1 - y2) * 0.5;
            double x1p = cosPhi * dx2 + sinPhi * dy2;
            double y1p = -sinPhi * dx2 + cosPhi * dy2;

            double rxSq = rx * rx;
            double rySq = ry * ry;
            double x1pSq = x1p * x1p;
            double y1pSq = y1p * y1p;
            double lambda = x1pSq / rxSq + y1pSq / rySq;
            if (lambda > 1.0)
            {
                double s = Math.Sqrt(lambda);
                rx *= s;
                ry *= s;
                rxSq = rx * rx;
                rySq = ry * ry;
            }

            double num = Math.Max(0.0, rxSq * rySq - rxSq * y1pSq - rySq * x1pSq);
            double den = rxSq * y1pSq + rySq * x1pSq;
            double coef = (den > 1e-12) ? Math.Sqrt(num / den) : 0.0;
            if (largeArc == sweep) coef = -coef;
            double cxp = coef * ((rx * y1p) / ry);
            double cyp = coef * (-(ry * x1p) / rx);

            double cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) * 0.5;
            double cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) * 0.5;

            double ux = (x1p - cxp) / rx;
            double uy = (y1p - cyp) / ry;
            double vx = (-x1p - cxp) / rx;
            double vy = (-y1p - cyp) / ry;

            double theta1 = Math.Atan2(uy, ux);
            double dot = ux * vx + uy * vy;
            double len = Math.Sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy));
            double cosD = len > 1e-12 ? Math.Max(-1.0, Math.Min(1.0, dot / len)) : 1.0;
            double dTheta = Math.Acos(cosD);
            if (ux * vy - uy * vx < 0.0) dTheta = -dTheta;
            if (!sweep && dTheta > 0.0) dTheta -= 2.0 * Math.PI;
            else if (sweep && dTheta < 0.0) dTheta += 2.0 * Math.PI;

            int segs = Math.Max(1, (int)Math.Ceiling(Math.Abs(dTheta) / (Math.PI * 0.5)));
            double delta = dTheta / segs;
            double alpha = (4.0 / 3.0) * Math.Tan(delta * 0.25);

            double t1 = theta1;
            for (int s = 0; s < segs; s++)
            {
                double t2 = t1 + delta;
                double cos1 = Math.Cos(t1), sin1 = Math.Sin(t1);
                double cos2 = Math.Cos(t2), sin2 = Math.Sin(t2);

                double p1x = cos1, p1y = sin1;
                double q1x = p1x - alpha * sin1, q1y = p1y + alpha * cos1;
                double p2x = cos2, p2y = sin2;
                double q2x = p2x + alpha * sin2, q2y = p2y - alpha * cos2;

                float ax0 = (float)(cx + cosPhi * rx * p1x - sinPhi * ry * p1y);
                float ay0 = (float)(cy + sinPhi * rx * p1x + cosPhi * ry * p1y);
                float c1x = (float)(cx + cosPhi * rx * q1x - sinPhi * ry * q1y);
                float c1y = (float)(cy + sinPhi * rx * q1x + cosPhi * ry * q1y);
                float c2x = (float)(cx + cosPhi * rx * q2x - sinPhi * ry * q2y);
                float c2y = (float)(cy + sinPhi * rx * q2x + cosPhi * ry * q2y);
                float ax1 = (s == segs - 1) ? (float)x2 : (float)(cx + cosPhi * rx * p2x - sinPhi * ry * p2y);
                float ay1 = (s == segs - 1) ? (float)y2 : (float)(cy + sinPhi * rx * p2x + cosPhi * ry * p2y);

                gp.AddBezier(ax0, ay0, c1x, c1y, c2x, c2y, ax1, ay1);
                t1 = t2;
            }
        }

        private static void ApplyPaperGrain(Bitmap bmp, int amplitude)
        {
            if (bmp == null || amplitude <= 0) return;
            int w = bmp.Width, h = bmp.Height;
            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
            try
            {
                int stride = bd.Stride;
                byte[] buf = new byte[Math.Abs(stride) * h];
                Marshal.Copy(bd.Scan0, buf, 0, buf.Length);
                for (int y = 0; y < h; y++)
                {
                    int rowOff = y * stride;
                    int yHash = y * 374761393;
                    for (int x = 0; x < w; x++)
                    {
                        int off = rowOff + x * 4;
                        int hVal = yHash + x * 668265263;
                        hVal = (hVal ^ (hVal >> 13)) * 1274126177;
                        int grain = ((hVal >> 24) & 7) - 3;
                        int weave = (((x + y * 2) & 3) == 0) ? -1 : 0;
                        int delta = ((grain + weave) * amplitude) / 3;
                        if (delta == 0) continue;
                        int b = buf[off] + delta - 1;
                        int gg = buf[off + 1] + delta;
                        int r = buf[off + 2] + delta;
                        buf[off] = (byte)(b < 0 ? 0 : (b > 255 ? 255 : b));
                        buf[off + 1] = (byte)(gg < 0 ? 0 : (gg > 255 ? 255 : gg));
                        buf[off + 2] = (byte)(r < 0 ? 0 : (r > 255 ? 255 : r));
                    }
                }
                Marshal.Copy(buf, 0, bd.Scan0, buf.Length);
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
        }

        private static void DrawGraphicsPathTaperedSubpaths(Graphics g, GraphicsPath srcPath, Color strokeCol, float sz, float tStart, float tEnd, float jitter, int seed)
        {
            if (srcPath == null || srcPath.PointCount < 2) return;
            using (GraphicsPath flat = (GraphicsPath)srcPath.Clone())
            {
                flat.Flatten(null, 0.65f);
                if (flat.PointCount < 2) return;
                PointF[] pts = flat.PathPoints;
                byte[] types = flat.PathTypes;
                List<PointF> curSub = new List<PointF>();
                int subIdx = 0;
                for (int i = 0; i < pts.Length; i++)
                {
                    byte ptType = (byte)(types[i] & 0x07);
                    bool isClosed = (types[i] & 0x80) != 0;
                    if (ptType == 0 && curSub.Count > 0)
                    {
                        DrawTaperedInkStroke(g, curSub, strokeCol, sz, tStart, tEnd, jitter, seed + subIdx * 13);
                        curSub.Clear();
                        subIdx++;
                    }
                    curSub.Add(pts[i]);
                    if (isClosed && curSub.Count > 1)
                    {
                        curSub.Add(curSub[0]);
                        DrawTaperedInkStroke(g, curSub, strokeCol, sz, 0f, 0f, jitter, seed + subIdx * 13);
                        curSub.Clear();
                        subIdx++;
                    }
                }
                if (curSub.Count > 0)
                {
                    DrawTaperedInkStroke(g, curSub, strokeCol, sz, tStart, tEnd, jitter, seed + subIdx * 13);
                }
            }
        }

        private static List<object> ResolveDrawCommands(Dictionary<string, object> args)
        {
            List<object> cmds = null;
            string cmdFile = JsonLite.GetStr(args, "commands_file", "");
            if (!string.IsNullOrEmpty(cmdFile))
            {
                string safeCmdFile = NativeWin32.ValidateSafeCommandsFilePath(cmdFile);
                if (!File.Exists(safeCmdFile))
                {
                    throw new FileNotFoundException("commands_file not found: " + safeCmdFile);
                }
                FileInfo fi = new FileInfo(safeCmdFile);
                if (fi.Length > 16L * 1024L * 1024L)
                {
                    throw new ArgumentException("commands_file exceeds 16 MiB limit: " + safeCmdFile);
                }
                string raw = File.ReadAllText(safeCmdFile, Encoding.UTF8);
                object parsed = JsonLite.Parse(raw);
                if (parsed is List<object>)
                {
                    cmds = (List<object>)parsed;
                }
                else if (parsed is Dictionary<string, object>)
                {
                    cmds = JsonLite.GetList((Dictionary<string, object>)parsed, "commands");
                }
            }
            if (cmds == null || cmds.Count == 0)
            {
                string cmdJson = JsonLite.GetStr(args, "commands_json", "");
                if (!string.IsNullOrEmpty(cmdJson))
                {
                    object parsed = JsonLite.Parse(cmdJson);
                    if (parsed is List<object>)
                    {
                        cmds = (List<object>)parsed;
                    }
                    else if (parsed is Dictionary<string, object>)
                    {
                        cmds = JsonLite.GetList((Dictionary<string, object>)parsed, "commands");
                    }
                }
            }
            if (cmds == null || cmds.Count == 0)
            {
                cmds = JsonLite.GetList(args, "commands");
            }
            if (cmds == null || cmds.Count == 0)
            {
                throw new ArgumentException("desktop_paint action='draw' received 0 drawing commands. Write your JSON array of commands to a .json file with write_file and pass commands_file: '<path>' (or pass a non-empty commands array / commands_json string).");
            }
            return cmds;
        }

        private static Dictionary<string, object> ExecuteBackgroundSemanticDraw(Dictionary<string, object> args)
        {
            List<object> cmds = ResolveDrawCommands(args);
            int w = Math.Max(120, Math.Min(2560, JsonLite.GetInt(args, "width", 1280)));
            int h = Math.Max(120, Math.Min(1800, JsonLite.GetInt(args, "height", 760)));
            string rawOutDir = JsonLite.GetStr(args, "out_dir", ScreenCapture.TempDir);
            string outDir = NativeWin32.ValidateSafeTempOutputDir(string.IsNullOrWhiteSpace(rawOutDir) ? ScreenCapture.TempDir : rawOutDir, "out_dir");
            string explicitOut = JsonLite.GetStr(args, "output_path", "");
            if (!string.IsNullOrEmpty(explicitOut))
            {
                explicitOut = NativeWin32.ValidateSafeTempOutputPath(explicitOut, AllowedPaintOutputExts, "output_path");
                string explicitDir = Path.GetDirectoryName(explicitOut);
                if (!string.IsNullOrEmpty(explicitDir)) Directory.CreateDirectory(explicitDir);
            }
            Directory.CreateDirectory(outDir);
            string baseImg = JsonLite.GetStr(args, "image_path", "");
            bool clear = JsonLite.GetBool(args, "clear", true);
            bool openInPaint = JsonLite.GetBool(args, "open_in_paint", true);
            string finish = JsonLite.GetStr(args, "finish", JsonLite.GetStr(args, "paper", "clean")).Trim().ToLowerInvariant();
            bool isHandDrawn = (finish == "hand_drawn" || finish == "sketchbook" || finish == "warm" || finish == "organic");
            bool isPainterly = (finish == "painterly" || finish == "impasto" || finish == "oil");
            float defaultJitter = isHandDrawn ? 0.42f : 0.0f;

            string bgHex = JsonLite.GetStr(args, "background_color", JsonLite.GetStr(args, "bg", ""));
            Color bgCol = isHandDrawn ? Color.FromArgb(255, 250, 246, 239) : Color.White;
            if (!string.IsNullOrEmpty(bgHex))
            {
                Color parsedBg;
                if (TryParseRichColor(bgHex, out parsedBg)) bgCol = Color.FromArgb(255, parsedBg.R, parsedBg.G, parsedBg.B);
            }

            if (!clear && !string.IsNullOrEmpty(baseImg) && (NativeWin32.IsUncOrDevicePath(baseImg) || NativeWin32.HasNtfsAlternateDataStream(baseImg)))
                throw new ArgumentException("Invalid or unsafe base image path: " + baseImg);

            Bitmap bmp;
            if (!clear && !string.IsNullOrEmpty(baseImg) && File.Exists(baseImg))
            {
                bmp = LoadBitmap32(baseImg);
            }
            else
            {
                bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
                using (Graphics g0 = Graphics.FromImage(bmp)) g0.Clear(bgCol);
                if (isHandDrawn) ApplyPaperGrain(bmp, 3);
            }

            int executed = 0;
            try
            {
                Color curCol = Color.FromArgb(255, 28, 25, 38);
                for (int i = 0; i < cmds.Count; i++)
                {
                    Dictionary<string, object> cmd = cmds[i] as Dictionary<string, object>;
                    if (cmd == null) continue;
                    string tool = JsonLite.GetStr(cmd, "tool", JsonLite.GetStr(cmd, "type", JsonLite.GetStr(cmd, "op", "brush"))).Trim().ToLowerInvariant();

                    string strokeStr = JsonLite.GetStr(cmd, "stroke", JsonLite.GetStr(cmd, "color", JsonLite.GetStr(cmd, "hex", "")));
                    Color parsedStroke;
                    bool hasExplicitStroke = !string.IsNullOrEmpty(cmd.ContainsKey("stroke") ? JsonLite.GetStr(cmd, "stroke", "") : "");
                    if (!string.IsNullOrEmpty(strokeStr) && TryParseRichColor(strokeStr, out parsedStroke))
                    {
                        curCol = parsedStroke;
                    }

                    int alpha = ResolveOpacityAlpha(cmd, curCol.A > 0 ? curCol.A : 255);
                    Color drawCol = (tool == "eraser" || tool == "ластик")
                        ? bgCol
                        : Color.FromArgb(alpha, curCol.R, curCol.G, curCol.B);

                    string fillStr = (cmd.ContainsKey("fill") && !(cmd["fill"] is bool)) ? JsonLite.GetStr(cmd, "fill", "") : "";
                    Color fillCol = Color.Transparent;
                    bool hasFillCol = false;
                    if (!string.IsNullOrEmpty(fillStr) && TryParseRichColor(fillStr, out fillCol))
                    {
                        int fAlpha = ResolveOpacityAlpha(cmd, fillCol.A > 0 ? fillCol.A : 255);
                        fillCol = Color.FromArgb(fAlpha, fillCol.R, fillCol.G, fillCol.B);
                        hasFillCol = true;
                    }

                    double defaultSz = (tool == "pencil" || tool == "карандаш") ? 2.0 : 3.5;
                    float sz = (float)JsonLite.GetDouble(cmd, "stroke_width", JsonLite.GetDouble(cmd, "line_width", JsonLite.GetDouble(cmd, "size", JsonLite.GetDouble(cmd, "thickness", defaultSz))));
                    if (sz < 0.5f) sz = 0.5f;
                    if (sz > 512f) sz = 512f;
                    float jitter = (float)JsonLite.GetDouble(cmd, "jitter", defaultJitter);
                    bool wantTaper = (tool == "ink" || tool == "pen" || tool == "calligraphy" || tool == "taper") || JsonLite.GetBool(cmd, "taper", false);
                    float taperStart = (float)JsonLite.GetDouble(cmd, "taper_start", wantTaper ? 0.22 : 0.0);
                    float taperEnd = (float)JsonLite.GetDouble(cmd, "taper_end", wantTaper ? 0.38 : 0.0);

                    if (tool == "background" || tool == "clear")
                    {
                        Color clearC = hasFillCol ? fillCol : Color.FromArgb(255, curCol.R, curCol.G, curCol.B);
                        using (Graphics gc = Graphics.FromImage(bmp)) gc.Clear(clearC);
                        bgCol = clearC;
                        if (isHandDrawn) ApplyPaperGrain(bmp, 3);
                        executed++;
                        continue;
                    }

                    if (tool == "fill" || tool == "bucket" || tool == "flood_fill" || tool == "заливка")
                    {
                        int fx = JsonLite.GetInt(cmd, "x", bmp.Width / 2);
                        int fy = JsonLite.GetInt(cmd, "y", bmp.Height / 2);
                        int tol = JsonLite.GetInt(cmd, "tolerance", 36);
                        Color fc = hasFillCol ? Color.FromArgb(255, fillCol.R, fillCol.G, fillCol.B) : Color.FromArgb(255, curCol.R, curCol.G, curCol.B);
                        FloodFillBitmap(bmp, fx, fy, fc, tol);
                        executed++;
                        continue;
                    }

                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        g.SmoothingMode = (tool == "pencil" || tool == "карандаш") ? SmoothingMode.None : SmoothingMode.HighQuality;
                        g.PixelOffsetMode = PixelOffsetMode.HighQuality;

                        if (tool == "gradient")
                        {
                            Color cFrom = Color.FromArgb(alpha, 245, 238, 232);
                            Color cTo = Color.FromArgb(alpha, 224, 212, 235);
                            Color tmpC;
                            if (TryParseRichColor(JsonLite.GetStr(cmd, "from", JsonLite.GetStr(cmd, "top", "")), out tmpC))
                                cFrom = Color.FromArgb(ResolveOpacityAlpha(cmd, tmpC.A), tmpC.R, tmpC.G, tmpC.B);
                            if (TryParseRichColor(JsonLite.GetStr(cmd, "to", JsonLite.GetStr(cmd, "bottom", "")), out tmpC))
                                cTo = Color.FromArgb(ResolveOpacityAlpha(cmd, tmpC.A), tmpC.R, tmpC.G, tmpC.B);

                            string kind = JsonLite.GetStr(cmd, "kind", "linear").Trim().ToLowerInvariant();
                            if (kind == "radial")
                            {
                                float gcx = (float)JsonLite.GetDouble(cmd, "cx", JsonLite.GetDouble(cmd, "x", bmp.Width * 0.5));
                                float gcy = (float)JsonLite.GetDouble(cmd, "cy", JsonLite.GetDouble(cmd, "y", bmp.Height * 0.5));
                                float grx = Math.Max(4f, (float)JsonLite.GetDouble(cmd, "rx", JsonLite.GetDouble(cmd, "r", Math.Max(bmp.Width, bmp.Height) * 0.5)));
                                float gry = Math.Max(4f, (float)JsonLite.GetDouble(cmd, "ry", JsonLite.GetDouble(cmd, "r", Math.Max(bmp.Width, bmp.Height) * 0.5)));
                                using (GraphicsPath gpGrad = new GraphicsPath())
                                {
                                    gpGrad.AddEllipse(gcx - grx, gcy - gry, grx * 2f, gry * 2f);
                                    using (PathGradientBrush pgb = new PathGradientBrush(gpGrad))
                                    {
                                        pgb.CenterPoint = new PointF(gcx, gcy);
                                        pgb.CenterColor = cFrom;
                                        pgb.SurroundColors = new Color[] { cTo };
                                        g.FillPath(pgb, gpGrad);
                                    }
                                }
                            }
                            else
                            {
                                float gx = (float)JsonLite.GetDouble(cmd, "x", 0.0);
                                float gy = (float)JsonLite.GetDouble(cmd, "y", 0.0);
                                float gw = Math.Max(2f, (float)JsonLite.GetDouble(cmd, "w", bmp.Width));
                                float gh = Math.Max(2f, (float)JsonLite.GetDouble(cmd, "h", bmp.Height));
                                float ang = (float)JsonLite.GetDouble(cmd, "angle", 90.0);
                                RectangleF rectG = new RectangleF(gx, gy, gw, gh);
                                using (LinearGradientBrush lgb = new LinearGradientBrush(rectG, cFrom, cTo, ang))
                                {
                                    g.FillRectangle(lgb, rectG);
                                }
                            }
                            executed++;
                            continue;
                        }

                        if (tool == "airbrush" || tool == "blush" || tool == "soft_brush" || tool == "glow")
                        {
                            Color abCol = hasFillCol ? fillCol : Color.FromArgb(ResolveOpacityAlpha(cmd, 90), curCol.R, curCol.G, curCol.B);
                            float angle = (float)JsonLite.GetDouble(cmd, "angle", 0.0);
                            float defR = Math.Max(6f, (float)JsonLite.GetDouble(cmd, "r", JsonLite.GetDouble(cmd, "radius", sz >= 8f ? sz : 28.0)));
                            float rx = Math.Max(2f, (float)JsonLite.GetDouble(cmd, "rx", defR));
                            float ry = Math.Max(2f, (float)JsonLite.GetDouble(cmd, "ry", tool == "blush" && !cmd.ContainsKey("ry") ? defR * 0.52f : defR));
                            List<PointF> abPts = ExtractPointFList(cmd, "points");
                            if (abPts.Count == 0)
                            {
                                float ax = (float)JsonLite.GetDouble(cmd, "cx", JsonLite.GetDouble(cmd, "x", bmp.Width * 0.5));
                                float ay = (float)JsonLite.GetDouble(cmd, "cy", JsonLite.GetDouble(cmd, "y", bmp.Height * 0.5));
                                StampSoftAirbrush(g, ax, ay, rx, ry, angle, abCol);
                            }
                            else if (abPts.Count == 1)
                            {
                                StampSoftAirbrush(g, abPts[0].X, abPts[0].Y, rx, ry, angle, abCol);
                            }
                            else
                            {
                                List<PointF> smoothAb = SubdivideCatmullRom(abPts, false, 0.45f);
                                float stepDist = Math.Max(2.5f, Math.Min(rx, ry) * 0.35f);
                                Color sweepCol = Color.FromArgb(Math.Max(4, abCol.A / 2), abCol.R, abCol.G, abCol.B);
                                StampSoftAirbrush(g, smoothAb[0].X, smoothAb[0].Y, rx, ry, angle, sweepCol);
                                float acc = 0f;
                                for (int p = 1; p < smoothAb.Count; p++)
                                {
                                    float dx = smoothAb[p].X - smoothAb[p - 1].X;
                                    float dy = smoothAb[p].Y - smoothAb[p - 1].Y;
                                    float d = (float)Math.Sqrt(dx * dx + dy * dy);
                                    acc += d;
                                    if (acc >= stepDist || p == smoothAb.Count - 1)
                                    {
                                        StampSoftAirbrush(g, smoothAb[p].X, smoothAb[p].Y, rx, ry, angle, sweepCol);
                                        acc = 0f;
                                    }
                                }
                            }
                            executed++;
                            continue;
                        }

                        if (tool == "hatch")
                        {
                            float hcx = (float)JsonLite.GetDouble(cmd, "cx", JsonLite.GetDouble(cmd, "x", bmp.Width * 0.5));
                            float hcy = (float)JsonLite.GetDouble(cmd, "cy", JsonLite.GetDouble(cmd, "y", bmp.Height * 0.5));
                            float hrx = Math.Min(4096f, Math.Max(4f, (float)JsonLite.GetDouble(cmd, "rx", JsonLite.GetDouble(cmd, "w", 46.0) * 0.5)));
                            float hry = Math.Min(4096f, Math.Max(4f, (float)JsonLite.GetDouble(cmd, "ry", JsonLite.GetDouble(cmd, "h", 24.0) * 0.5)));
                            float lineAng = (float)JsonLite.GetDouble(cmd, "angle", -28.0);
                            float regAng = (float)JsonLite.GetDouble(cmd, "region_angle", 0.0);
                            float spacing = Math.Max(2.5f, (float)JsonLite.GetDouble(cmd, "spacing", 6.5));
                            float hSize = (float)JsonLite.GetDouble(cmd, "size", 1.8);
                            bool isRectHatch = string.Equals(JsonLite.GetStr(cmd, "shape", "ellipse"), "rect", StringComparison.OrdinalIgnoreCase);
                            bool cross = JsonLite.GetBool(cmd, "cross", false);

                            GraphicsState hst = g.Save();
                            try
                            {
                                using (GraphicsPath clipGp = new GraphicsPath())
                                {
                                    if (isRectHatch) clipGp.AddRectangle(new RectangleF(hcx - hrx, hcy - hry, hrx * 2f, hry * 2f));
                                    else clipGp.AddEllipse(hcx - hrx, hcy - hry, hrx * 2f, hry * 2f);
                                    if (Math.Abs(regAng) > 0.05f)
                                    {
                                        using (Matrix rm = new Matrix())
                                        {
                                            rm.RotateAt(regAng, new PointF(hcx, hcy));
                                            clipGp.Transform(rm);
                                        }
                                    }
                                    g.SetClip(clipGp, CombineMode.Intersect);
                                    float diag = (float)Math.Sqrt(hrx * hrx + hry * hry) + 6f;
                                    int passes = cross ? 2 : 1;
                                    for (int pass = 0; pass < passes; pass++)
                                    {
                                        double rad = (lineAng + pass * 68.0) * Math.PI / 180.0;
                                        float dirX = (float)Math.Cos(rad);
                                        float dirY = (float)Math.Sin(rad);
                                        float normX = -dirY;
                                        float normY = dirX;
                                        int idxSeed = 0;
                                        for (float off = -diag; off <= diag && idxSeed < 2000; off += spacing)
                                        {
                                            float mx = hcx + normX * off;
                                            float my = hcy + normY * off;
                                            float span = diag * 0.92f;
                                            List<PointF> hLine = new List<PointF>(3);
                                            hLine.Add(new PointF(mx - dirX * span, my - dirY * span));
                                            hLine.Add(new PointF(mx + normX * 0.6f, my + normY * 0.6f));
                                            hLine.Add(new PointF(mx + dirX * span, my + dirY * span));
                                            DrawTaperedInkStroke(g, hLine, drawCol, hSize, 0.35f, 0.35f, 0.25f, i * 31 + idxSeed++);
                                        }
                                    }
                                }
                            }
                            finally
                            {
                                g.Restore(hst);
                            }
                            executed++;
                            continue;
                        }

                        if (tool == "ellipse" || tool == "circle" || tool == "dot")
                        {
                            float cx = (float)JsonLite.GetDouble(cmd, "cx", JsonLite.GetDouble(cmd, "x", 0.0));
                            float cy = (float)JsonLite.GetDouble(cmd, "cy", JsonLite.GetDouble(cmd, "y", 0.0));
                            float defR = (float)JsonLite.GetDouble(cmd, "r", JsonLite.GetDouble(cmd, "radius", 20.0));
                            float rx = Math.Max(0.5f, (tool == "circle" || tool == "dot") ? defR : (float)JsonLite.GetDouble(cmd, "rx", defR));
                            float ry = Math.Max(0.5f, (tool == "circle" || tool == "dot") ? defR : (float)JsonLite.GetDouble(cmd, "ry", defR));
                            float angle = (float)JsonLite.GetDouble(cmd, "angle", 0.0);
                            bool filled = hasFillCol || (cmd.ContainsKey("filled") ? JsonLite.GetBool(cmd, "filled", true) : (!hasExplicitStroke));

                            GraphicsState est = g.Save();
                            try
                            {
                                g.TranslateTransform(cx, cy);
                                if (Math.Abs(angle) > 0.05f) g.RotateTransform(angle);
                                if (filled)
                                {
                                    using (SolidBrush fb = new SolidBrush(hasFillCol ? fillCol : drawCol))
                                        g.FillEllipse(fb, -rx, -ry, rx * 2f, ry * 2f);
                                }
                                if (!filled || hasExplicitStroke)
                                {
                                    using (Pen ep = new Pen(drawCol, sz))
                                        g.DrawEllipse(ep, -rx, -ry, rx * 2f, ry * 2f);
                                }
                            }
                            finally
                            {
                                g.Restore(est);
                            }
                            executed++;
                            continue;
                        }

                        if (tool == "arc")
                        {
                            float cx = (float)JsonLite.GetDouble(cmd, "cx", JsonLite.GetDouble(cmd, "x", 0.0));
                            float cy = (float)JsonLite.GetDouble(cmd, "cy", JsonLite.GetDouble(cmd, "y", 0.0));
                            float defR = (float)JsonLite.GetDouble(cmd, "r", JsonLite.GetDouble(cmd, "radius", 30.0));
                            float rx = Math.Max(1f, (float)JsonLite.GetDouble(cmd, "rx", defR));
                            float ry = Math.Max(1f, (float)JsonLite.GetDouble(cmd, "ry", defR));
                            float startA = (float)JsonLite.GetDouble(cmd, "start_angle", 0.0);
                            float sweepA = (float)JsonLite.GetDouble(cmd, "sweep_angle", 180.0);
                            float rotA = (float)JsonLite.GetDouble(cmd, "angle", 0.0);

                            if (Math.Abs(sweepA) > 0.1f)
                            {
                                using (GraphicsPath arcGp = new GraphicsPath())
                                {
                                    arcGp.AddArc(cx - rx, cy - ry, rx * 2f, ry * 2f, startA, sweepA);
                                    if (Math.Abs(rotA) > 0.05f)
                                    {
                                        using (Matrix rm = new Matrix())
                                        {
                                            rm.RotateAt(rotA, new PointF(cx, cy));
                                            arcGp.Transform(rm);
                                        }
                                    }
                                    if (wantTaper)
                                    {
                                        DrawGraphicsPathTaperedSubpaths(g, arcGp, drawCol, sz, taperStart, taperEnd, jitter, i);
                                    }
                                    else
                                    {
                                        using (Pen ap = new Pen(drawCol, sz))
                                        {
                                            ap.StartCap = LineCap.Round;
                                            ap.EndCap = LineCap.Round;
                                            g.DrawPath(ap, arcGp);
                                        }
                                    }
                                }
                            }
                            executed++;
                            continue;
                        }

                        if (tool == "rect" || tool == "box")
                        {
                            float rx0 = (float)JsonLite.GetDouble(cmd, "x", 0.0);
                            float ry0 = (float)JsonLite.GetDouble(cmd, "y", 0.0);
                            float rw = Math.Max(1f, (float)JsonLite.GetDouble(cmd, "w", JsonLite.GetDouble(cmd, "width", 50.0)));
                            float rh = Math.Max(1f, (float)JsonLite.GetDouble(cmd, "h", JsonLite.GetDouble(cmd, "height", 50.0)));
                            float cornerR = Math.Max(0f, (float)JsonLite.GetDouble(cmd, "radius", JsonLite.GetDouble(cmd, "r", 0.0)));
                            float angle = (float)JsonLite.GetDouble(cmd, "angle", 0.0);
                            bool filled = hasFillCol || (cmd.ContainsKey("filled") ? JsonLite.GetBool(cmd, "filled", true) : (!hasExplicitStroke));

                            using (GraphicsPath rgp = new GraphicsPath())
                            {
                                if (cornerR > 0.5f)
                                {
                                    float d = Math.Min(cornerR * 2f, Math.Min(rw, rh));
                                    rgp.AddArc(rx0, ry0, d, d, 180f, 90f);
                                    rgp.AddArc(rx0 + rw - d, ry0, d, d, 270f, 90f);
                                    rgp.AddArc(rx0 + rw - d, ry0 + rh - d, d, d, 0f, 90f);
                                    rgp.AddArc(rx0, ry0 + rh - d, d, d, 90f, 90f);
                                    rgp.CloseFigure();
                                }
                                else
                                {
                                    rgp.AddRectangle(new RectangleF(rx0, ry0, rw, rh));
                                }
                                if (Math.Abs(angle) > 0.05f)
                                {
                                    using (Matrix rm = new Matrix())
                                    {
                                        rm.RotateAt(angle, new PointF(rx0 + rw * 0.5f, ry0 + rh * 0.5f));
                                        rgp.Transform(rm);
                                    }
                                }
                                if (filled)
                                {
                                    using (SolidBrush fb = new SolidBrush(hasFillCol ? fillCol : drawCol))
                                        g.FillPath(fb, rgp);
                                }
                                if (!filled || hasExplicitStroke)
                                {
                                    using (Pen rp = new Pen(drawCol, sz))
                                    {
                                        rp.LineJoin = LineJoin.Round;
                                        g.DrawPath(rp, rgp);
                                    }
                                }
                            }
                            executed++;
                            continue;
                        }

                        if (tool == "heart" || tool == "star")
                        {
                            float cx = (float)JsonLite.GetDouble(cmd, "cx", JsonLite.GetDouble(cmd, "x", bmp.Width * 0.5));
                            float cy = (float)JsonLite.GetDouble(cmd, "cy", JsonLite.GetDouble(cmd, "y", bmp.Height * 0.5));
                            float r = Math.Max(2f, (float)JsonLite.GetDouble(cmd, "r", JsonLite.GetDouble(cmd, "outerRadius", sz >= 4f ? sz : 18.0)));
                            float angle = (float)JsonLite.GetDouble(cmd, "angle", 0.0);
                            bool filled = hasFillCol || JsonLite.GetBool(cmd, "filled", true);

                            using (GraphicsPath sgp = new GraphicsPath())
                            {
                                if (tool == "heart")
                                {
                                    sgp.StartFigure();
                                    sgp.AddBezier(cx, cy + r * 0.85f, cx - r * 1.15f, cy + r * 0.15f, cx - r * 1.05f, cy - r * 0.82f, cx, cy - r * 0.30f);
                                    sgp.AddBezier(cx, cy - r * 0.30f, cx + r * 1.05f, cy - r * 0.82f, cx + r * 1.15f, cy + r * 0.15f, cx, cy + r * 0.85f);
                                    sgp.CloseFigure();
                                }
                                else
                                {
                                    int spikes = Math.Min(256, Math.Max(3, JsonLite.GetInt(cmd, "spikes", 5)));
                                    float rIn = (float)JsonLite.GetDouble(cmd, "innerRadius", r * 0.44);
                                    PointF[] sPts = new PointF[spikes * 2];
                                    for (int k = 0; k < spikes * 2; k++)
                                    {
                                        float rk = (k % 2 == 0) ? r : rIn;
                                        double ak = (k * Math.PI) / spikes - Math.PI * 0.5;
                                        sPts[k] = new PointF(cx + (float)Math.Cos(ak) * rk, cy + (float)Math.Sin(ak) * rk);
                                    }
                                    sgp.AddPolygon(sPts);
                                }
                                if (Math.Abs(angle) > 0.05f)
                                {
                                    using (Matrix rm = new Matrix())
                                    {
                                        rm.RotateAt(angle, new PointF(cx, cy));
                                        sgp.Transform(rm);
                                    }
                                }
                                if (filled)
                                {
                                    using (SolidBrush fb = new SolidBrush(hasFillCol ? fillCol : drawCol))
                                        g.FillPath(fb, sgp);
                                }
                                if (!filled || hasExplicitStroke)
                                {
                                    using (Pen sp = new Pen(drawCol, Math.Max(1f, (float)JsonLite.GetDouble(cmd, "stroke_width", JsonLite.GetDouble(cmd, "line_width", 1.8)))))
                                    {
                                        sp.LineJoin = LineJoin.Round;
                                        g.DrawPath(sp, sgp);
                                    }
                                }
                            }
                            executed++;
                            continue;
                        }

                        if (tool == "svg_path" || tool == "path")
                        {
                            string dStr = JsonLite.GetStr(cmd, "d", JsonLite.GetStr(cmd, "path", ""));
                            if (!string.IsNullOrEmpty(dStr))
                            {
                                FillMode fm = string.Equals(JsonLite.GetStr(cmd, "fill_rule", "winding"), "evenodd", StringComparison.OrdinalIgnoreCase)
                                    ? FillMode.Alternate : FillMode.Winding;
                                using (GraphicsPath svgGp = ParseSvgPathData(dStr, fm))
                                {
                                    if (svgGp.PointCount > 0)
                                    {
                                        float tx = (float)JsonLite.GetDouble(cmd, "tx", JsonLite.GetDouble(cmd, "dx", 0.0));
                                        float ty = (float)JsonLite.GetDouble(cmd, "ty", JsonLite.GetDouble(cmd, "dy", 0.0));
                                        float sc = (float)JsonLite.GetDouble(cmd, "scale", 1.0);
                                        float scX = (float)JsonLite.GetDouble(cmd, "scale_x", sc);
                                        float scY = (float)JsonLite.GetDouble(cmd, "scale_y", sc);
                                        bool flipX = JsonLite.GetBool(cmd, "flip_x", false);
                                        float mirrorX = (float)JsonLite.GetDouble(cmd, "mirror_x", bmp.Width * 0.5);
                                        float rotDeg = (float)JsonLite.GetDouble(cmd, "angle", 0.0);

                                        using (Matrix m = new Matrix())
                                        {
                                            if (Math.Abs(scX - 1f) > 0.001f || Math.Abs(scY - 1f) > 0.001f)
                                                m.Scale(scX, scY, MatrixOrder.Append);
                                            if (Math.Abs(tx) > 0.01f || Math.Abs(ty) > 0.01f)
                                                m.Translate(tx, ty, MatrixOrder.Append);
                                            if (flipX)
                                            {
                                                m.Translate(-mirrorX, 0f, MatrixOrder.Append);
                                                m.Scale(-1f, 1f, MatrixOrder.Append);
                                                m.Translate(mirrorX, 0f, MatrixOrder.Append);
                                            }
                                            if (Math.Abs(rotDeg) > 0.05f)
                                            {
                                                RectangleF bnd = svgGp.GetBounds(m);
                                                float rcx = (float)JsonLite.GetDouble(cmd, "cx", bnd.Left + bnd.Width * 0.5f);
                                                float rcy = (float)JsonLite.GetDouble(cmd, "cy", bnd.Top + bnd.Height * 0.5f);
                                                m.RotateAt(rotDeg, new PointF(rcx, rcy), MatrixOrder.Append);
                                            }
                                            svgGp.Transform(m);
                                        }

                                        bool doFill = hasFillCol || JsonLite.GetBool(cmd, "filled", false);
                                        bool doStroke = !doFill || hasExplicitStroke || !string.IsNullOrEmpty(JsonLite.GetStr(cmd, "color", ""));
                                        if (hasFillCol && !hasExplicitStroke && string.IsNullOrEmpty(JsonLite.GetStr(cmd, "color", "")))
                                            doStroke = false;

                                        if (doFill)
                                        {
                                            using (SolidBrush fb = new SolidBrush(hasFillCol ? fillCol : drawCol))
                                                g.FillPath(fb, svgGp);
                                        }
                                        if (doStroke)
                                        {
                                            if (wantTaper)
                                            {
                                                DrawGraphicsPathTaperedSubpaths(g, svgGp, drawCol, sz, taperStart, taperEnd, jitter, i);
                                            }
                                            else
                                            {
                                                using (Pen sp = new Pen(drawCol, sz))
                                                {
                                                    sp.StartCap = LineCap.Round;
                                                    sp.EndCap = LineCap.Round;
                                                    sp.LineJoin = LineJoin.Round;
                                                    g.DrawPath(sp, svgGp);
                                                }
                                            }
                                        }
                                    }
                                }
                                executed++;
                            }
                            continue;
                        }

                        if (tool == "line")
                        {
                            PointF pA = new PointF((float)JsonLite.GetDouble(cmd, "x1", 0.0), (float)JsonLite.GetDouble(cmd, "y1", 0.0));
                            PointF pB = new PointF((float)JsonLite.GetDouble(cmd, "x2", 0.0), (float)JsonLite.GetDouble(cmd, "y2", 0.0));
                            if (wantTaper || jitter > 0.01f)
                            {
                                List<PointF> seg = new List<PointF>(2);
                                seg.Add(pA);
                                seg.Add(pB);
                                DrawTaperedInkStroke(g, SubdivideCatmullRom(seg, false, 0.5f), drawCol, sz, taperStart, taperEnd, jitter, i);
                            }
                            else
                            {
                                using (Pen lp = new Pen(drawCol, sz))
                                {
                                    lp.StartCap = LineCap.Round;
                                    lp.EndCap = LineCap.Round;
                                    g.DrawLine(lp, pA, pB);
                                }
                            }
                            executed++;
                            continue;
                        }

                        List<PointF> ptsF = DedupePointsF(ExtractPointFList(cmd, "points"), 0.2f);
                        if (ptsF.Count == 0) continue;

                        if (JsonLite.GetBool(cmd, "flip_x", false))
                        {
                            float mirrorX = (float)JsonLite.GetDouble(cmd, "mirror_x", bmp.Width * 0.5);
                            for (int p = 0; p < ptsF.Count; p++)
                                ptsF[p] = new PointF(2f * mirrorX - ptsF[p].X, ptsF[p].Y);
                        }

                        if (tool == "polygon" || tool == "triangle" || tool == "shape" || tool == "closed_curve")
                        {
                            if (ptsF.Count >= 3)
                            {
                                bool smoothShape = (tool == "shape" || tool == "closed_curve") || JsonLite.GetBool(cmd, "smooth", false);
                                float tension = (float)JsonLite.GetDouble(cmd, "tension", 0.45);
                                List<PointF> polyShape = smoothShape ? SubdivideCatmullRom(ptsF, true, tension) : ptsF;
                                bool filled = hasFillCol || (cmd.ContainsKey("filled") ? JsonLite.GetBool(cmd, "filled", true) : (!hasExplicitStroke));
                                if (filled && polyShape.Count >= 3)
                                {
                                    using (SolidBrush fb = new SolidBrush(hasFillCol ? fillCol : drawCol))
                                        g.FillPolygon(fb, polyShape.ToArray());
                                }
                                if (!filled || hasExplicitStroke)
                                {
                                    if (wantTaper)
                                    {
                                        List<PointF> closedLoop = new List<PointF>(polyShape);
                                        closedLoop.Add(polyShape[0]);
                                        DrawTaperedInkStroke(g, closedLoop, drawCol, sz, 0f, 0f, jitter, i);
                                    }
                                    else
                                    {
                                        using (Pen pp = new Pen(drawCol, sz))
                                        {
                                            pp.LineJoin = LineJoin.Round;
                                            g.DrawPolygon(pp, polyShape.ToArray());
                                        }
                                    }
                                }
                                executed++;
                            }
                            continue;
                        }

                        if (tool == "bezier")
                        {
                            using (GraphicsPath bgp = new GraphicsPath())
                            {
                                if (ptsF.Count == 3)
                                {
                                    PointF p0 = ptsF[0], q1 = ptsF[1], p2 = ptsF[2];
                                    PointF c1 = new PointF(p0.X + (2f / 3f) * (q1.X - p0.X), p0.Y + (2f / 3f) * (q1.Y - p0.Y));
                                    PointF c2 = new PointF(p2.X + (2f / 3f) * (q1.X - p2.X), p2.Y + (2f / 3f) * (q1.Y - p2.Y));
                                    bgp.AddBezier(p0, c1, c2, p2);
                                }
                                else if (ptsF.Count >= 4)
                                {
                                    int usable = 1 + ((ptsF.Count - 1) / 3) * 3;
                                    PointF[] bArr = new PointF[usable];
                                    for (int k = 0; k < usable; k++) bArr[k] = ptsF[k];
                                    bgp.AddBeziers(bArr);
                                }
                                if (bgp.PointCount > 0)
                                {
                                    if (JsonLite.GetBool(cmd, "closed", false)) bgp.CloseFigure();
                                    if (hasFillCol)
                                    {
                                        using (SolidBrush fb = new SolidBrush(fillCol)) g.FillPath(fb, bgp);
                                    }
                                    if (!hasFillCol || hasExplicitStroke || !string.IsNullOrEmpty(JsonLite.GetStr(cmd, "color", "")))
                                    {
                                        if (wantTaper)
                                        {
                                            DrawGraphicsPathTaperedSubpaths(g, bgp, drawCol, sz, taperStart, taperEnd, jitter, i);
                                        }
                                        else
                                        {
                                            using (Pen bp = new Pen(drawCol, sz))
                                            {
                                                bp.StartCap = LineCap.Round;
                                                bp.EndCap = LineCap.Round;
                                                bp.LineJoin = LineJoin.Round;
                                                g.DrawPath(bp, bgp);
                                            }
                                        }
                                    }
                                    executed++;
                                }
                            }
                            continue;
                        }

                        if (tool == "ink" || tool == "pen" || tool == "calligraphy" || tool == "taper" || tool == "curve" || tool == "spline")
                        {
                            bool closedCurve = JsonLite.GetBool(cmd, "closed", false);
                            float tension = (float)JsonLite.GetDouble(cmd, "tension", 0.48);
                            List<PointF> smooth = SubdivideCatmullRom(ptsF, closedCurve, tension);
                            if (hasFillCol && smooth.Count >= 3)
                            {
                                using (SolidBrush fb = new SolidBrush(fillCol))
                                    g.FillPolygon(fb, smooth.ToArray());
                            }
                            bool doOutline = !hasFillCol || hasExplicitStroke || !string.IsNullOrEmpty(JsonLite.GetStr(cmd, "color", ""));
                            if (doOutline)
                            {
                                if (wantTaper || jitter > 0.01f)
                                {
                                    if (closedCurve && smooth.Count > 1) smooth.Add(smooth[0]);
                                    DrawTaperedInkStroke(g, smooth, drawCol, sz, closedCurve ? 0f : taperStart, closedCurve ? 0f : taperEnd, jitter, i);
                                }
                                else if (smooth.Count >= 2)
                                {
                                    using (Pen cp = new Pen(drawCol, sz))
                                    {
                                        cp.StartCap = LineCap.Round;
                                        cp.EndCap = LineCap.Round;
                                        cp.LineJoin = LineJoin.Round;
                                        if (closedCurve && smooth.Count >= 3) g.DrawPolygon(cp, smooth.ToArray());
                                        else g.DrawLines(cp, smooth.ToArray());
                                    }
                                }
                            }
                            executed++;
                            continue;
                        }

                        // Standard brush / pencil / eraser / polyline
                        using (Pen pen = new Pen(drawCol, sz))
                        using (SolidBrush br = new SolidBrush(drawCol))
                        {
                            pen.StartCap = LineCap.Round;
                            pen.EndCap = LineCap.Round;
                            pen.LineJoin = LineJoin.Round;
                            if (ptsF.Count == 1)
                            {
                                float rad = sz * 0.5f;
                                g.FillEllipse(br, ptsF[0].X - rad, ptsF[0].Y - rad, sz, sz);
                            }
                            else if (wantTaper || (isHandDrawn && tool != "pencil" && tool != "карандаш" && tool != "eraser"))
                            {
                                List<PointF> sub = ptsF.Count >= 3 ? SubdivideCatmullRom(ptsF, false, 0.35f) : ptsF;
                                DrawTaperedInkStroke(g, sub, drawCol, sz, taperStart, taperEnd, jitter, i);
                            }
                            else
                            {
                                g.DrawLines(pen, ptsF.ToArray());
                            }
                        }
                        executed++;
                    }
                }

                string outPng = !string.IsNullOrEmpty(explicitOut)
                    ? explicitOut
                    : Path.Combine(outDir, "rudex_paint_draw_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff") + ".png");

                if (isPainterly)
                {
                    string tmpRaw = Path.Combine(outDir, "rudex_paint_raw_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff") + ".png");
                    bmp.Save(tmpRaw, ImageFormat.Png);
                    try
                    {
                        string pStyle = JsonLite.GetStr(args, "style", "pure_color").Trim().ToLowerInvariant();
                        int pPal = Math.Max(16, Math.Min(96, JsonLite.GetInt(args, "palette_size", 64)));
                        string pDetail = JsonLite.GetStr(args, "detail", "high").Trim().ToLowerInvariant();
                        CompiledPainting plan = CompilePrecisionMasterpiece(tmpRaw, bmp.Width, bmp.Height, pStyle, pPal, pDetail, outDir, false, false);
                        using (Bitmap painted = new Bitmap(plan.OutW, plan.OutH, PixelFormat.Format24bppRgb))
                        {
                            using (Graphics gp0 = Graphics.FromImage(painted)) gp0.Clear(bgCol);
                            RenderGroupsOnBitmap(painted, plan.Groups);
                            SaveBitmapByExtension(painted, outPng);
                        }
                    }
                    finally
                    {
                        try { if (File.Exists(tmpRaw)) File.Delete(tmpRaw); } catch { }
                    }
                }
                else
                {
                    SaveBitmapByExtension(bmp, outPng);
                }

                string targetApp = JsonLite.GetStr(args, "target_app", JsonLite.GetStr(args, "app", ""));
                string openedApp = OpenImageInPaintQuietly(outPng, openInPaint, targetApp);

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["mode"] = "background";
                res["finish"] = finish;
                res["zero_cursor_hijack"] = true;
                res["status"] = "completed";
                res["commands_executed"] = executed;
                res["canvas_rect"] = new int[] { 0, 0, bmp.Width, bmp.Height };
                res["paint_file"] = outPng;
                res["result_path"] = outPng;
                res["opened_in_paint"] = !string.IsNullOrEmpty(openedApp);
                res["opened_app"] = openedApp;
                return res;
            }
            finally
            {
                bmp.Dispose();
            }
        }

        private static bool CommandsContainRichPrimitives(List<object> cmds)
        {
            if (cmds == null) return false;
            for (int i = 0; i < cmds.Count; i++)
            {
                Dictionary<string, object> c = cmds[i] as Dictionary<string, object>;
                if (c == null) continue;
                string t = JsonLite.GetStr(c, "tool", JsonLite.GetStr(c, "type", JsonLite.GetStr(c, "op", "brush"))).Trim().ToLowerInvariant();
                if (t != "brush" && t != "pencil" && t != "карандаш" && t != "eraser" && t != "ластик" && t != "fill" && t != "bucket" && t != "заливка")
                    return true;
                if (JsonLite.GetBool(c, "taper", false) || JsonLite.GetBool(c, "flip_x", false))
                    return true;
            }
            return false;
        }

        private static Dictionary<string, object> ExecuteSemanticDraw(Uia3Engine uia, Dictionary<string, object> args)
        {
            if (ShouldUseBackgroundPaintMode(args))
            {
                return ExecuteBackgroundSemanticDraw(args);
            }
            List<object> cmds = ResolveDrawCommands(args);

            if (CommandsContainRichPrimitives(cmds))
            {
                Dictionary<string, object> bgArgs = new Dictionary<string, object>(args);
                bgArgs["mode"] = "background";
                bgArgs["open_in_paint"] = false;
                Dictionary<string, object> rendered = ExecuteBackgroundSemanticDraw(bgArgs);
                string refPath = JsonLite.GetStr(rendered, "result_path", "");
                if (!string.IsNullOrEmpty(refPath) && File.Exists(refPath))
                {
                    Dictionary<string, object> liveArgs = new Dictionary<string, object>(args);
                    liveArgs["action"] = "paint";
                    liveArgs["mode"] = "live_strokes";
                    liveArgs["image_path"] = refPath;
                    if (!liveArgs.ContainsKey("style")) liveArgs["style"] = "masterpiece";
                    return ExecutePreviewOrPaint(uia, liveArgs, false);
                }
            }

            bool clear = JsonLite.GetBool(args, "clear", false);
            PaintUiMap ui = InspectAndPreparePaint(uia, clear, true);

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
            if (string.IsNullOrEmpty(imgPath) || NativeWin32.IsUncOrDevicePath(imgPath) || NativeWin32.HasNtfsAlternateDataStream(imgPath) || !File.Exists(imgPath))
                throw new ArgumentException("Reference image file not found or blocked: " + imgPath);

            string style = JsonLite.GetStr(args, "style", "masterpiece").Trim().ToLowerInvariant();
            int paletteSize = JsonLite.GetInt(args, "palette_size", 56);
            if (paletteSize < 12) paletteSize = 12;
            if (paletteSize > 96) paletteSize = 96;
            string detail = JsonLite.GetStr(args, "detail", "high").Trim().ToLowerInvariant();
            int margin = JsonLite.GetInt(args, "margin", 12);
            bool clear = JsonLite.GetBool(args, "clear", true);
            bool isWorker = JsonLite.GetBool(args, "_worker", false);
            string workerReqFile = isWorker ? JsonLite.GetStr(args, "_worker_req_file", "") : "";
            try
            {
                if (isWorker) CleanupStaleWorkerTempFiles(null, null);
            string asyncMode = JsonLite.GetStr(args, "async", "auto").Trim().ToLowerInvariant();
            string rawOutDir = JsonLite.GetStr(args, "out_dir", ScreenCapture.TempDir);
            string outDir = NativeWin32.ValidateSafeTempOutputDir(string.IsNullOrWhiteSpace(rawOutDir) ? ScreenCapture.TempDir : rawOutDir, "out_dir");
            string explicitOutValidated = JsonLite.GetStr(args, "output_path", "");
            if (!string.IsNullOrEmpty(explicitOutValidated))
            {
                explicitOutValidated = NativeWin32.ValidateSafeTempOutputPath(explicitOutValidated, AllowedPaintOutputExts, "output_path");
            }
            Directory.CreateDirectory(outDir);

            bool bgMode = !previewOnly && !isWorker && ShouldUseBackgroundPaintMode(args);
            bool openInPaint = JsonLite.GetBool(args, "open_in_paint", true);

            PaintUiMap ui = null;
            int availW = JsonLite.GetInt(args, "max_width", JsonLite.GetInt(args, "width", 1370));
            int availH = JsonLite.GetInt(args, "max_height", JsonLite.GetInt(args, "height", 795));

            if (!previewOnly && !bgMode)
            {
                LiveHudOverlay.ShowStatus("Paint v6.3.0 · калибровка холста Windows 11 Paint", 2200);
                ui = InspectAndPreparePaint(uia, clear, true);
                availW = Math.Max(200, ui.CanvasWidth - margin * 2);
                availH = Math.Max(200, ui.CanvasHeight - margin * 2);
            }

            Stopwatch csw = Stopwatch.StartNew();
            CompiledPainting plan = CompilePrecisionMasterpiece(imgPath, availW, availH, style, paletteSize, detail, outDir, !bgMode, bgMode && !previewOnly);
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
                if (plan.RenderedBitmap != null) { plan.RenderedBitmap.Dispose(); plan.RenderedBitmap = null; }
                res["preview_only"] = true;
                return res;
            }

            if (bgMode)
            {
                Stopwatch rsw = Stopwatch.StartNew();
                string explicitOut = explicitOutValidated;
                if (!string.IsNullOrEmpty(explicitOut))
                {
                    string explicitDir = Path.GetDirectoryName(explicitOut);
                    if (!string.IsNullOrEmpty(explicitDir)) Directory.CreateDirectory(explicitDir);
                }
                string outPng = !string.IsNullOrEmpty(explicitOut)
                    ? explicitOut
                    : Path.Combine(outDir, "rudex_paint_art_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff") + ".png");
                string baseImgPath = JsonLite.GetStr(args, "base_image_path", JsonLite.GetStr(args, "base_path", ""));
                // Reuse simBmp already rendered during CompilePrecisionMasterpiece (eliminates full second GDI+ pass!)
                Bitmap canvas = plan.RenderedBitmap;
                plan.RenderedBitmap = null;
                try
                {
                    if (canvas == null)
                    {
                        canvas = new Bitmap(plan.OutW, plan.OutH, PixelFormat.Format32bppArgb);
                        using (Graphics g0 = Graphics.FromImage(canvas)) g0.Clear(Color.White);
                        RenderGroupsOnBitmap(canvas, plan.Groups);
                    }
                    if (!string.IsNullOrEmpty(baseImgPath) && (NativeWin32.IsUncOrDevicePath(baseImgPath) || NativeWin32.HasNtfsAlternateDataStream(baseImgPath)))
                        throw new ArgumentException("Invalid or unsafe base image path: " + baseImgPath);
                    if (!string.IsNullOrEmpty(baseImgPath) && File.Exists(baseImgPath))
                    {
                        using (Bitmap baseCanvas = LoadBitmap32(baseImgPath))
                        {
                            CompositeOverlayBitmap(baseCanvas, canvas, args);
                            SaveBitmapByExtension(baseCanvas, outPng);
                            res["composited_onto_base"] = true;
                        }
                    }
                    else
                    {
                        SaveBitmapByExtension(canvas, outPng);
                    }
                }
                finally
                {
                    if (canvas != null) canvas.Dispose();
                }
                string targetApp = JsonLite.GetStr(args, "target_app", JsonLite.GetStr(args, "app", ""));
                string openedApp = OpenImageInPaintQuietly(outPng, openInPaint, targetApp);
                rsw.Stop();
                res["mode"] = "background";
                res["zero_cursor_hijack"] = true;
                res["status"] = "completed";
                res["strokes_drawn"] = plan.TotalStrokes;
                res["draw_ms"] = rsw.ElapsedMilliseconds;
                res["paint_file"] = outPng;
                res["result_path"] = outPng;
                res["opened_in_paint"] = !string.IsNullOrEmpty(openedApp);
                res["opened_app"] = openedApp;
                return res;
            }
            if (plan.RenderedBitmap != null) { plan.RenderedBitmap.Dispose(); plan.RenderedBitmap = null; }

            bool runAsync = !isWorker && (asyncMode == "true" || asyncMode == "1" || (asyncMode == "auto" && estSec > 130.0));
            if (runAsync)
            {
                string exePath = CurrentExePath;
                string workerTag = CurrentPid.ToString(CultureInfo.InvariantCulture) + "_" + DateTime.UtcNow.Ticks.ToString(CultureInfo.InvariantCulture);
                string reqPath = Path.Combine(ScreenCapture.TempDir, "paint_worker_req_" + workerTag + ".json");
                string outPath = Path.Combine(ScreenCapture.TempDir, "paint_worker_out_" + workerTag + ".json");
                CleanupStaleWorkerTempFiles(reqPath, outPath);
                Dictionary<string, object> wArgs = new Dictionary<string, object>(args);
                wArgs["_worker"] = true;
                wArgs["_worker_req_file"] = reqPath;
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

            int curPid = CurrentPid;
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
            finally
            {
                if (isWorker && !string.IsNullOrEmpty(workerReqFile))
                {
                    try
                    {
                        string fullTemp = Path.GetFullPath(ScreenCapture.TempDir).TrimEnd('\\', '/') + Path.DirectorySeparatorChar;
                        string fullReq = Path.GetFullPath(workerReqFile);
                        string reqName = Path.GetFileName(fullReq) ?? "";
                        if (fullReq.StartsWith(fullTemp, StringComparison.OrdinalIgnoreCase) &&
                            reqName.StartsWith("paint_worker_req_", StringComparison.OrdinalIgnoreCase) &&
                            reqName.EndsWith(".json", StringComparison.OrdinalIgnoreCase) &&
                            File.Exists(fullReq))
                        {
                            File.Delete(fullReq);
                        }
                    }
                    catch { }
                }
            }
        }

        private static void CleanupStaleWorkerTempFiles(string keepReqPath, string keepOutPath)
        {
            try
            {
                string dir = ScreenCapture.TempDir;
                if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return;
                DateTime cutoff = DateTime.UtcNow.AddMinutes(-15);
                string[] files = Directory.GetFiles(dir, "paint_worker_*.json");
                for (int i = 0; i < files.Length; i++)
                {
                    string f = files[i];
                    if (!string.IsNullOrEmpty(keepReqPath) && string.Equals(f, keepReqPath, StringComparison.OrdinalIgnoreCase)) continue;
                    if (!string.IsNullOrEmpty(keepOutPath) && string.Equals(f, keepOutPath, StringComparison.OrdinalIgnoreCase)) continue;
                    try
                    {
                        if (File.GetLastWriteTimeUtc(f) < cutoff) File.Delete(f);
                    }
                    catch { }
                }
            }
            catch { }
        }

        // ============================================================================================
        // v4.0 PAINTER'S OCCLUSION + CHAMFER DISTANCE-TRANSFORM MULTI-BRUSH ENGINE
        // Mathematical guarantee: 0.0px bleed onto finished regions, 2px anti-seam underlap into
        // upcoming layers, serpentine boustrophedon fills, and 1px razor-sharp final details/linework!
        // ============================================================================================
        private static CompiledPainting CompilePrecisionMasterpiece(
            string srcPath, int maxW, int maxH, string style, int paletteSize, string detail, string outDir, bool savePreviewFiles, bool keepRenderedBitmap)
        {
            Bitmap refBmp = null;
            Bitmap simBmp = null;
            try
            {
            using (FileStream fs = new FileStream(srcPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (Image raw = Image.FromStream(fs, false, false))
            {
                if (raw.Width <= 0 || raw.Height <= 0 || raw.Width > MaxPaintImageDim || raw.Height > MaxPaintImageDim || ((long)raw.Width * (long)raw.Height) > MaxPaintImagePixels)
                    throw new ArgumentException("Reference image dimensions (" + raw.Width + "x" + raw.Height + ") exceed safe limit (" + MaxPaintImageDim + "x" + MaxPaintImageDim + ", max 32 MP)");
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
            Bitmap retainedSim = null;
            if (keepRenderedBitmap)
            {
                retainedSim = simBmp;
                simBmp = null;
            }
            else
            {
                simBmp.Dispose();
                simBmp = null;
            }

            CompiledPainting cp = new CompiledPainting();
            cp.OutW = W;
            cp.OutH = H;
            cp.Style = sketchOnly
                ? "sketch"
                : (string.Equals((style ?? "").Trim(), "pure_color", StringComparison.OrdinalIgnoreCase) ? "pure_color" : "masterpiece");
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
            cp.RenderedBitmap = retainedSim;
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

            // Build 'safe' mask via separable 7x7 dilation (2x 1D 7-tap passes = 14 ops instead of 49 ops per pixel):
            // - Every pixel of THIS layer (rankMap == rank) is safe.
            // - Future layers (rankMap > rank) within 3px (Chebyshev L-inf <= 3) of 'need' are ALSO safe (3px underlap -> ZERO seams).
            // - Past already-painted layers (rankMap < rank) are STRICTLY FORBIDDEN (!safe -> 0.0px bleed!).
            bool[,] safe = new bool[W, H];
            int dilY0 = Math.Max(0, minY - 3);
            int dilY1 = Math.Min(H - 1, maxY + 3);
            int dilX0 = Math.Max(0, minX - 3);
            int dilX1 = Math.Min(W - 1, maxX + 3);
            bool[] nearH = new bool[W * H];
            for (int y = dilY0; y <= dilY1; y++)
            {
                int rowOff = y * W;
                int run = 0;
                int initEnd = Math.Min(dilX1, minX + 3);
                for (int x = dilX0; x <= initEnd; x++)
                    if (need[x, y]) run++;
                for (int x = minX; x <= maxX; x++)
                {
                    if (x > minX)
                    {
                        int addX = x + 3;
                        int remX = x - 4;
                        if (addX <= dilX1 && need[addX, y]) run++;
                        if (remX >= dilX0 && need[remX, y]) run--;
                    }
                    if (run > 0) nearH[rowOff + x] = true;
                }
            }
            for (int x = minX; x <= maxX; x++)
            {
                int run = 0;
                int initEndY = Math.Min(dilY1, minY + 3);
                for (int y = dilY0; y <= initEndY; y++)
                    if (nearH[y * W + x]) run++;
                for (int y = minY; y <= maxY; y++)
                {
                    if (y > minY)
                    {
                        int addY = y + 3;
                        int remY = y - 4;
                        if (addY <= dilY1 && nearH[addY * W + x]) run++;
                        if (remY >= dilY0 && nearH[remY * W + x]) run--;
                    }
                    if (need[x, y] || (run > 0 && rankMap[x, y] > rank))
                    {
                        safe[x, y] = true;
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
            double r = SrgbToLinLut[r8];
            double g = SrgbToLinLut[g8];
            double bl = SrgbToLinLut[b8];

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
            int count = chains.Count;
            List<List<int[]>> ordered = new List<List<int[]>>(count);
            bool[] used = new bool[count];
            int[] sx = new int[count], sy = new int[count], ex = new int[count], ey = new int[count];
            for (int i = 0; i < count; i++)
            {
                List<int[]> c = chains[i];
                int[] p0 = c[0], pe = c[c.Count - 1];
                sx[i] = p0[0]; sy[i] = p0[1];
                ex[i] = pe[0]; ey[i] = pe[1];
            }

            // Spatial cell bucket index for large stroke lists (>120) avoids O(N^2) scans
            Dictionary<long, List<int>> grid = null;
            const int CellShift = 6; // 64px cells
            if (count > 120)
            {
                grid = new Dictionary<long, List<int>>(count);
                for (int i = 0; i < count; i++)
                {
                    long k0 = (((long)(sx[i] >> CellShift)) << 32) | (uint)(sy[i] >> CellShift);
                    List<int> b0;
                    if (!grid.TryGetValue(k0, out b0)) { b0 = new List<int>(4); grid[k0] = b0; }
                    b0.Add(i);
                    long ke = (((long)(ex[i] >> CellShift)) << 32) | (uint)(ey[i] >> CellShift);
                    if (ke != k0)
                    {
                        List<int> be;
                        if (!grid.TryGetValue(ke, out be)) { be = new List<int>(4); grid[ke] = be; }
                        be.Add(i);
                    }
                }
            }

            int lx = sx[0], ly = sy[0];
            for (int n = 0; n < count; n++)
            {
                int best = -1, bestD = int.MaxValue;
                bool rev = false;

                if (grid != null)
                {
                    int cx = lx >> CellShift;
                    int cy = ly >> CellShift;
                    for (int ring = 0; ring <= 4; ring++)
                    {
                        if (best >= 0 && bestD <= Math.Max(0, ring - 1) * 64) break;
                        for (int dy = -ring; dy <= ring; dy++)
                        {
                            for (int dx = -ring; dx <= ring; dx++)
                            {
                                if (ring > 0 && Math.Abs(dx) != ring && Math.Abs(dy) != ring) continue;
                                long k = (((long)(cx + dx)) << 32) | (uint)(cy + dy);
                                List<int> bucket;
                                if (!grid.TryGetValue(k, out bucket)) continue;
                                for (int bi = 0; bi < bucket.Count; bi++)
                                {
                                    int idx = bucket[bi];
                                    if (used[idx]) continue;
                                    int d0 = Math.Abs(sx[idx] - lx) + Math.Abs(sy[idx] - ly);
                                    if (d0 < bestD) { bestD = d0; best = idx; rev = false; }
                                    if (chains[idx].Count > 1)
                                    {
                                        int de = Math.Abs(ex[idx] - lx) + Math.Abs(ey[idx] - ly);
                                        if (de < bestD) { bestD = de; best = idx; rev = true; }
                                    }
                                }
                            }
                        }
                    }
                }

                if (best < 0)
                {
                    for (int i = 0; i < count; i++)
                    {
                        if (used[i]) continue;
                        int d0 = Math.Abs(sx[i] - lx) + Math.Abs(sy[i] - ly);
                        if (d0 < bestD) { bestD = d0; best = i; rev = false; }
                        if (chains[i].Count > 1)
                        {
                            int de = Math.Abs(ex[i] - lx) + Math.Abs(ey[i] - ly);
                            if (de < bestD) { bestD = de; best = i; rev = true; }
                        }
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

        private static bool ParseHexColorRgba(string s, out int r, out int g, out int b, out int a)
        {
            r = 0; g = 0; b = 0; a = 255;
            if (string.IsNullOrEmpty(s)) return false;
            string clean = s.Trim().TrimStart('#');
            if (clean.Length == 3)
            {
                int r1, g1, b1;
                if (int.TryParse(clean.Substring(0, 1), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out r1) &&
                    int.TryParse(clean.Substring(1, 1), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out g1) &&
                    int.TryParse(clean.Substring(2, 1), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out b1))
                {
                    r = r1 * 17; g = g1 * 17; b = b1 * 17;
                    return true;
                }
                return false;
            }
            if (clean.Length == 6)
            {
                return int.TryParse(clean.Substring(0, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out r) &&
                       int.TryParse(clean.Substring(2, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out g) &&
                       int.TryParse(clean.Substring(4, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out b);
            }
            if (clean.Length == 8)
            {
                return int.TryParse(clean.Substring(0, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out a) &&
                       int.TryParse(clean.Substring(2, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out r) &&
                       int.TryParse(clean.Substring(4, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out g) &&
                       int.TryParse(clean.Substring(6, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out b);
            }
            return false;
        }

        private static void ParseHexColor(string s, out int r, out int g, out int b)
        {
            int a;
            if (ParseHexColorRgba(s, out r, out g, out b, out a)) return;
            try
            {
                if (!string.IsNullOrEmpty(s))
                {
                    Color named = Color.FromName(s.Trim());
                    if (named.IsKnownColor) { r = named.R; g = named.G; b = named.B; }
                }
            }
            catch { }
        }
    }
}
