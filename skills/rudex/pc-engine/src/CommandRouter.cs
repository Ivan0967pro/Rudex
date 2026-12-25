using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

namespace WinPilot
{
    public class CommandRouter
    {
        private readonly Uia3Engine _uia = new Uia3Engine();
        private readonly BackgroundRadar _radar;
        private readonly DateTime _startedUtc = DateTime.UtcNow;
        private long _requestsServed;
        private long _totalObserveMs;
        private long _observeCount;
        private long _activeHwnd;
        private long _explicitTargetHwnd;
        private bool _preferBackground;
        private ulong _preActionDHash;
        private long _preActionDHashHwnd;
        private bool _preActionDHashValid;
        private bool _lastBatchMutated;
        private bool _lastBatchGlobalMutated;

        private static readonly object _cdpProbeLock = new object();
        private static DateTime _cdpLastProbeUtc = DateTime.MinValue;
        private static bool _cdpLastReady;
        private static int _cdpLastPort = 9222;
        private static double _cdpLastFileAgeSec = -1.0;
        private static bool _cdpLastHasFile;

        private sealed class LastCaptureMeta
        {
            public int OrigX;
            public int OrigY;
            public int OrigW;
            public int OrigH;
            public int OutW;
            public int OutH;
            public double Scale;
            public string FrameHash;
        }

        private sealed class RichStepException : InvalidOperationException
        {
            public readonly Dictionary<string, object> Extras;
            public RichStepException(string message, Dictionary<string, object> extras) : base(message)
            {
                Extras = extras;
            }
        }

        private const int MaxCaptureCacheEntries = 32;
        private readonly Dictionary<long, LastCaptureMeta> _lastCapByHwnd = new Dictionary<long, LastCaptureMeta>();
        private LastCaptureMeta _lastCapAny;
        private string _defaultCoordSpace = "screen";

        private readonly Dictionary<int, ScanCardBadge> _scanRegistry = new Dictionary<int, ScanCardBadge>();
        private long _scanHwnd;
        private int _scanCurrentPage;
        private int _scanScrollStep = -9;
        private int _scanScrollCx;
        private int _scanScrollCy;

        public CommandRouter()
        {
            _radar = new BackgroundRadar(_uia);
        }

        public void StartRadar()
        {
            _radar.Start();
        }

        public void InitRuntimeIfConfigured()
        {
            // HUD overlay and global hotkey overlay disabled by design — pure background execution
        }

        public void StopRadar()
        {
            _radar.Stop();
        }

        private static bool IsVisualHeavyProcess(string proc)
        {
            if (string.IsNullOrEmpty(proc)) return false;
            string p = proc.ToLowerInvariant();
            return p.Contains("chrome") || p.Contains("msedge") || p.Contains("firefox") ||
                   p.Contains("brave") || p.Contains("opera") || p.Contains("mspaint") ||
                   p.Contains("photos") || p.Contains("telegram") || p.Contains("discord") ||
                   p.Contains("photoshop") || p.Contains("figma");
        }

        private static bool IsActiveHudTool(string lowTool)
        {
            return lowTool != "desktop_status" && lowTool != "desktop_context" && lowTool != "desktop_clipboard";
        }

        private static string FormatHudToolLabel(string lowTool)
        {
            switch (lowTool)
            {
                case "desktop_run": return "Управление ПК…";
                case "desktop_batch": return "Цепочка действий…";
                case "desktop_act": return "Выполнение действия…";
                case "desktop_observe": return "Анализ интерфейса окна…";
                case "desktop_ocr": return "Распознавание текста (OCR)…";
                case "desktop_screenshot": return "Снимок и разметка экрана…";
                case "desktop_snapshot": return "Снимок состояния окна…";
                case "desktop_crop": return "Увеличенный фрагмент экрана…";
                case "desktop_windows": return "Управление окнами…";
                case "desktop_wait": return "Ожидание события…";
                case "desktop_shell": return "Host Shell · команда…";
                case "desktop_paint": return "Paint Studio · рисование…";
                default: return "Управление ПК…";
            }
        }

        private static string FormatHudOpLabel(string op, int stepIdx, int totalSteps)
        {
            string label;
            switch (op)
            {
                case "goto": label = "Открытие сайта"; break;
                case "new_tab": label = "Новая вкладка"; break;
                case "switch": case "focus": label = "Переключение окна"; break;
                case "switch_click_xy": case "switch_click_name": case "click": case "click_id": case "click_name": case "click_scan": case "click_ocr": label = "Клик по элементу"; break;
                case "double_click": case "double_click_id": case "dclick_ocr": label = "Двойной клик"; break;
                case "right_click": case "right_click_id": label = "Правый клик"; break;
                case "switch_type": case "switch_keys": case "type": case "keys": label = "Ввод текста"; break;
                case "hotkey": case "key": label = "Нажатие клавиш"; break;
                case "scroll": label = "Прокрутка страницы"; break;
                case "scan_feed": label = "Сканирование ленты"; break;
                case "wait_settle": case "wait_visual_change": case "wait_window": case "wait_element": case "wait_ocr": label = "Ожидание загрузки"; break;
                case "open": case "launch": label = "Запуск приложения"; break;
                case "explorer": case "select_file": label = "Проводник Windows"; break;
                case "media": label = "Управление медиа"; break;
                case "hold": case "look": case "game_click": label = "Игровое управление"; break;
                default: label = op; break;
            }
            return totalSteps > 1
                ? string.Format(CultureInfo.InvariantCulture, "{0} ({1}/{2})", label, stepIdx + 1, totalSteps)
                : label;
        }

        public Dictionary<string, object> Execute(string tool, Dictionary<string, object> args)
        {
            if (args == null) args = new Dictionary<string, object>();
            Interlocked.Increment(ref _requestsServed);
            Stopwatch sw = Stopwatch.StartNew();
            _radar.BeginBusy();
            string lowTool = (tool ?? "").ToLowerInvariant();
            bool useHudSession = false;

            try
            {
                PcConfigState cfg = PcConfig.Current;
                if (!cfg.Enabled && lowTool != "desktop_status")
                {
                    return MakeError("Управление ПК (Rudex PC) отключено в настройках Rudex Studio -> Агент -> ПК и ADB.", sw.ElapsedMilliseconds);
                }

                _preferBackground = args.ContainsKey("background")
                    ? JsonLite.GetBool(args, "background", true)
                    : true;
                _explicitTargetHwnd = 0;

                if (cfg.HudEnabled && IsActiveHudTool(lowTool) && JsonLite.GetBool(args, "hud", true))
                {
                    useHudSession = true;
                    HudEnsureAndShowSession(_radar, _uia, FormatHudToolLabel(lowTool), 15000);
                }

                NativeWin32.ResetFailSafeBaseline();

                Dictionary<string, object> data;
                switch (lowTool)
                {
                    case "desktop_run":
                        _lastBatchMutated = true;
                        _lastBatchGlobalMutated = false;
                        try
                        {
                            data = HandleRun(args);
                        }
                        finally
                        {
                            if (_lastBatchGlobalMutated) _radar.InvalidateObserve(0);
                            else if (_lastBatchMutated) _radar.InvalidateObserve(_activeHwnd);
                        }
                        break;
                    case "desktop_context":
                        data = HandleContext(args);
                        break;
                    case "desktop_shell":
                        if (!cfg.AllowHostShell)
                        {
                            return MakeError("Host Shell (desktop_shell) отключён в настройках Rudex Studio -> Агент -> ПК и ADB.", sw.ElapsedMilliseconds);
                        }
                        data = HandleShell(args);
                        _radar.InvalidateObserve(0);
                        break;
                    case "desktop_snapshot":
                        data = HandleSnapshot(args);
                        break;
                    case "desktop_windows":
                        data = HandleWindows(args);
                        break;
                    case "desktop_observe":
                        data = HandleObserve(args);
                        break;
                    case "desktop_ocr":
                        data = HandleOcr(args);
                        break;
                    case "desktop_screenshot":
                        data = HandleScreenshot(args);
                        break;
                    case "desktop_crop":
                        data = HandleCrop(args);
                        break;
                    case "desktop_act":
                        try
                        {
                            data = HandleAct(args);
                        }
                        finally
                        {
                            _radar.InvalidateObserve(_activeHwnd);
                        }
                        break;
                    case "desktop_batch":
                        _lastBatchMutated = true;
                        _lastBatchGlobalMutated = false;
                        try
                        {
                            data = HandleBatch(args);
                        }
                        finally
                        {
                            if (_lastBatchGlobalMutated) _radar.InvalidateObserve(0);
                            else if (_lastBatchMutated) _radar.InvalidateObserve(_activeHwnd);
                        }
                        break;
                    case "desktop_wait":
                        data = HandleWait(args);
                        break;
                    case "desktop_clipboard":
                        data = HandleClipboard(args);
                        break;
                    case "desktop_paint":
                        data = PaintStudioEngine.Execute(_uia, args);
                        _radar.InvalidateObserve();
                        break;
                    case "desktop_status":
                        data = HandleStatus(args);
                        break;
                    default:
                        return MakeError("Unknown tool: " + tool, sw.ElapsedMilliseconds);
                }
                sw.Stop();
                if (!data.ContainsKey("ok")) data["ok"] = true;
                data["elapsed_ms"] = sw.ElapsedMilliseconds;
                return data;
            }
            catch (Exception ex)
            {
                sw.Stop();
                if (ex.Message != null && ex.Message.StartsWith("ABORTED_BY_FAILSAFE", StringComparison.Ordinal))
                {
                    if (PcConfig.Current.HudEnabled) HudHide();
                    useHudSession = false;
                }
                Dictionary<string, object> errObj = MakeError(ex.Message, sw.ElapsedMilliseconds);
                RichStepException rex = ex as RichStepException;
                if (rex != null && rex.Extras != null)
                {
                    foreach (KeyValuePair<string, object> kv in rex.Extras)
                    {
                        errObj[kv.Key] = kv.Value;
                    }
                }
                return errObj;
            }
            finally
            {
                bool isLivePaint = lowTool == "desktop_paint" &&
                    string.Equals(JsonLite.GetStr(args, "mode", ""), "live_strokes", StringComparison.OrdinalIgnoreCase);
                if (useHudSession && !isLivePaint)
                {
                    // Hide HUD cleanly as soon as the PC tool finishes (never leave a 15-second sticky pill on screen!)
                    HudHide();
                }
                _radar.EndBusy();
            }
        }

        private Dictionary<string, object> HandleSnapshot(Dictionary<string, object> args)
        {
            bool winHit;
            List<WindowInfo> wins = _radar.GetFreshWindows(400, out winHit);
            System.Text.StringBuilder winSb = new System.Text.StringBuilder();
            for (int i = 0; i < wins.Count; i++)
            {
                WindowInfo w = wins[i];
                if (i > 0) winSb.Append('\n');
                winSb.AppendFormat(CultureInfo.InvariantCulture, "{0}hwnd={1} \"{2}\" ({3}) [{4},{5},{6}x{7}]",
                    w.IsForeground ? "[FG] " : "     ",
                    w.Hwnd, w.Title, w.ProcessName,
                    w.Left, w.Top, w.Right - w.Left, w.Bottom - w.Top);
            }

            long reqHwnd = JsonLite.GetLong(args, "hwnd", 0);
            string reqWin = JsonLite.GetStr(args, "window", null);
            WindowInfo target = null;
            if (reqHwnd != 0)
            {
                for (int i = 0; i < wins.Count; i++) { if (wins[i].Hwnd == reqHwnd) { target = wins[i]; break; } }
                if (target == null) target = NativeWin32.GetWindowInfoByHwnd(reqHwnd);
            }
            else if (!string.IsNullOrEmpty(reqWin))
            {
                target = NativeWin32.MatchWindowInList(wins, reqWin);
            }
            else
            {
                long fgNow = NativeWin32.GetForegroundWindow().ToInt64();
                for (int i = 0; i < wins.Count; i++) { if (wins[i].Hwnd == fgNow) { target = wins[i]; break; } }
                if (target == null && wins.Count > 0) target = wins[0];
            }
            if (target != null) _activeHwnd = target.Hwnd;

            string filter = JsonLite.GetStr(args, "filter", null);
            int maxEl = JsonLite.GetInt(args, "max_elements", 70);
            string includeImg = JsonLite.GetStr(args, "include_image", "auto").ToLowerInvariant();
            bool som = JsonLite.GetBool(args, "som", false);
            bool grid = JsonLite.GetBool(args, "grid", true);
            int maxW = JsonLite.GetInt(args, "max_width", 768);
            int quality = JsonLite.GetInt(args, "quality", 55);

            bool obsHit = false;
            ObserveResult obs = null;
            if (target != null)
            {
                obs = _radar.GetFreshObserve(target, "all", "auto", filter, maxEl, 2500, out obsHit);
            }

            bool attachImage = false;
            if (target != null)
            {
                if (includeImg == "always" || includeImg == "true" || includeImg == "inline") attachImage = true;
                else if (includeImg == "auto")
                {
                    if (IsVisualHeavyProcess(target.ProcessName) || (obs != null && obs.InteractiveCount < 8))
                        attachImage = true;
                }
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["window_count"] = wins.Count;
            res["windows_dsl"] = winSb.ToString();
            res["radar_win_hit"] = winHit;
            res["radar_obs_hit"] = obsHit;
            if (target != null && obs != null)
            {
                res["active_hwnd"] = target.Hwnd;
                res["active_title"] = target.Title;
                res["active_process"] = target.ProcessName;
                res["engine"] = obs.EngineUsed;
                res["elements_count"] = obs.TotalElements;
                res["active_dsl"] = obs.TextDsl;
            }
            if (attachImage && target != null)
            {
                bool sendInline = (includeImg == "inline");
                CaptureResult cap = ScreenCapture.SaveAnnotatedScreenshot(
                    target.Hwnd, som && obs != null ? obs.Elements : null, som, grid, maxW, quality, null, sendInline);
                RecordCaptureMeta(target.Hwnd, cap);
                res["image_attached"] = sendInline;
                res["image_path"] = cap.Path;
                res["image_origin"] = new int[] { cap.OrigX, cap.OrigY };
                res["image_orig_size"] = new int[] { cap.OrigWidth, cap.OrigHeight };
                res["image_out_size"] = new int[] { cap.OutWidth, cap.OutHeight };
                res["image_scale"] = Math.Round(cap.Scale, 4);
                res["coord_note"] = "Use yellow grid labels on image directly as physical screen X/Y coordinates";
                if (sendInline && !string.IsNullOrEmpty(cap.Base64Jpeg))
                    res["_inline_image_base64"] = cap.Base64Jpeg;
            }
            else
            {
                res["image_attached"] = false;
            }
            return res;
        }

        private void ApplyAfterVerify(Dictionary<string, object> args, Dictionary<string, object> res,
            long preActionHwnd = 0, byte[] preActionHash = null, string lastMutatingOp = null)
        {
            bool launchedNew = res.ContainsKey("_launched_new") && (res["_launched_new"] is bool) && ((bool)res["_launched_new"]);
            if (res.ContainsKey("_launched_new")) res.Remove("_launched_new");
            bool skipAfterWait = res.ContainsKey("_ended_with_sleep") && (res["_ended_with_sleep"] is bool) && ((bool)res["_ended_with_sleep"]);
            if (res.ContainsKey("_ended_with_sleep")) res.Remove("_ended_with_sleep");

            string after = JsonLite.GetStr(args, "after", "none").ToLowerInvariant();
            if (after == "none" || string.IsNullOrEmpty(after)) return;

            long targetHwnd = _activeHwnd;
            if (targetHwnd == 0 || (launchedNew && !_preferBackground))
            {
                IntPtr fg = NativeWin32.GetForegroundWindow();
                if (fg != IntPtr.Zero)
                {
                    targetHwnd = fg.ToInt64();
                    _activeHwnd = targetHwnd;
                }
            }
            if (targetHwnd == 0) return;

            if (after == "scan")
            {
                Dictionary<string, object> scanRes = ExecuteScanFeed(targetHwnd, 3, -9);
                foreach (KeyValuePair<string, object> kv in scanRes)
                {
                    if (kv.Key != "op") res[kv.Key] = kv.Value;
                }
                return;
            }

            int defaultWait = skipAfterWait ? 0 : (res.ContainsKey("ghost") && (res["ghost"] is bool) && ((bool)res["ghost"]) ? 70 : 185);
            int requestedWait = JsonLite.GetInt(args, "after_wait_ms", defaultWait);
            // PC-4 fix: never stack after_wait_ms on top of a batch that already ended in wait_change / wait_settle / wait / sleep!
            int waitMs = skipAfterWait ? 0 : requestedWait;
            if (skipAfterWait && args.ContainsKey("after_wait_ms") && requestedWait > 0)
            {
                res["after_wait_skipped"] = true;
            }
            if (waitMs > 0)
            {
                bool alreadyChangedFromPre = false;
                byte[] latest = null;
                int fastSettleMs = ComputeFastPathMinSettleMs(lastMutatingOp, waitMs);
                if (preActionHash != null && preActionHwnd == targetHwnd)
                {
                    byte[] postNow = ScreenCapture.ComputeFrameHash(targetHwnd);
                    latest = postNow;
                    int preMax;
                    double preDiff = ScreenCapture.FrameHashDiff(preActionHash, postNow, out preMax);
                    if (preDiff >= 0.25 || preMax >= 5)
                    {
                        alreadyChangedFromPre = true;
                        Thread.Sleep(fastSettleMs);
                        byte[] postSettle = ScreenCapture.ComputeFrameHash(targetHwnd);
                        latest = postSettle;
                        int settleMax;
                        double settleDiff = ScreenCapture.FrameHashDiff(postNow, postSettle, out settleMax);
                        if (settleDiff < 0.22 && settleMax < 4)
                        {
                            res["after_visual_changed"] = true;
                            res["after_wait_ms"] = fastSettleMs;
                            waitMs = 0;
                        }
                    }
                }
                if (waitMs > 0)
                {
                    Dictionary<string, object> wArgs = new Dictionary<string, object>();
                    wArgs["kind"] = "visual_change";
                    wArgs["hwnd"] = targetHwnd;
                    int visualBudget = alreadyChangedFromPre ? Math.Min(waitMs, Math.Max(110, fastSettleMs)) : waitMs;
                    wArgs["timeout_ms"] = visualBudget;
                    wArgs["poll_ms"] = 20;
                    // Keep the most recent sample; recapturing here can miss an instant change.
                    Dictionary<string, object> wRes = HandleWait(wArgs, latest);
                    long waitedMs = JsonLite.GetLong(wRes, "wait_ms", 0);
                    bool matchedChange = JsonLite.GetBool(wRes, "matched", false);
                    if (IsTextInputBatchOp(lastMutatingOp) && matchedChange && waitedMs < fastSettleMs)
                    {
                        int remMs = (int)Math.Min((long)waitMs - waitedMs, (long)fastSettleMs - waitedMs);
                        if (remMs > 0)
                        {
                            Thread.Sleep(remMs);
                            waitedMs += remMs;
                        }
                    }
                    res["after_visual_changed"] = alreadyChangedFromPre || matchedChange;
                    res["after_wait_ms"] = waitedMs;
                }
            }

            WindowInfo w = NativeWin32.FindWindow(targetHwnd, null);
            if (w == null)
            {
                RecordCaptureMeta(targetHwnd, null);
                res["after_error"] = "Target window closed before verification";
                return;
            }

            if (after == "som")
            {
                _radar.InvalidateObserve();
                bool isWebWin = IsWebBrowserProcess(w.ProcessName);
                ObserveResult somObs = _uia.Observe(w, "interactive_only", false, 180, false, "auto", null, false);
                List<ElementInfo> filteredSom = FilterSmartSomElements(w, somObs != null ? somObs.Elements : null);

                // Auto-heal mid-load browser tabs: if SoM only saw Chrome top bar (0 elements inside page body),
                // wait briefly until webpage Document elements mount so we NEVER return a blank/loading screenshot!
                if (isWebWin && CountBodyElements(w, filteredSom) < 3)
                {
                    Stopwatch somWait = Stopwatch.StartNew();
                    while (somWait.ElapsedMilliseconds < 2200)
                    {
                        string fs = NativeWin32.CheckFailSafe(true);
                        if (fs != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fs);
                        Thread.Sleep(160);
                        int docCnt;
                        if (_uia.ProbeBrowserPageReady(w.Hwnd, "", out docCnt) && docCnt >= 6)
                        {
                            Thread.Sleep(140);
                            break;
                        }
                    }
                    _radar.InvalidateObserve();
                    somObs = _uia.Observe(w, "interactive_only", false, 180, false, "auto", null, false);
                    filteredSom = FilterSmartSomElements(w, somObs != null ? somObs.Elements : null);
                }

                System.Text.StringBuilder somDsl = new System.Text.StringBuilder();
                _scanRegistry.Clear();
                _scanHwnd = w.Hwnd;
                _scanCurrentPage = 0;
                for (int i = 0; i < filteredSom.Count; i++)
                {
                    ElementInfo el = filteredSom[i];
                    int numId;
                    if (int.TryParse(el.Id, NumberStyles.Integer, CultureInfo.InvariantCulture, out numId) && numId > 0)
                    {
                        ScanCardBadge sb = new ScanCardBadge();
                        sb.ScanId = numId;
                        sb.PageIndex = 0;
                        sb.Name = el.Name ?? "";
                        sb.Left = el.Left; sb.Top = el.Top; sb.Right = el.Right; sb.Bottom = el.Bottom;
                        sb.Cx = el.Cx; sb.Cy = el.Cy;
                        _scanRegistry[numId] = sb;
                    }
                    if (somDsl.Length > 0) somDsl.Append('\n');
                    somDsl.AppendFormat(CultureInfo.InvariantCulture, "[{0}] {1} \"{2}\" ({3},{4})",
                        el.Id, el.ShortType, el.Name ?? "", el.Cx, el.Cy);
                }
                res["after_dsl"] = somDsl.ToString();
                bool attachSomInline = JsonLite.GetBool(args, "inline", true);
                CaptureResult somCap = ScreenCapture.SaveAnnotatedScreenshot(w.Hwnd, filteredSom, true, true, 1280, 76, null, attachSomInline,
                    !attachSomInline || JsonLite.GetBool(args, "save_to_disk", false));
                RecordCaptureMeta(w.Hwnd, somCap);
                if (somCap.IsBlankFallback)
                {
                    res["after_error"] = somCap.CaptureWarning ?? "Capture unavailable";
                    res["capture_blank"] = true;
                    return;
                }
                res["path"] = somCap.Path;
                res["image_path"] = somCap.Path;
                res["origin"] = new int[] { somCap.OrigX, somCap.OrigY };
                res["orig_size"] = new int[] { somCap.OrigWidth, somCap.OrigHeight };
                res["out_size"] = new int[] { somCap.OutWidth, somCap.OutHeight };
                res["scale"] = somCap.Scale;
                res["frame_hash"] = somCap.FrameHash;
                if (attachSomInline)
                {
                    res["image_attached"] = true;
                    if (!string.IsNullOrEmpty(somCap.Base64Jpeg))
                    {
                        res["_inline_image_base64"] = somCap.Base64Jpeg;
                        if (!string.IsNullOrEmpty(somCap.MimeType)) res["_inline_image_mime"] = somCap.MimeType;
                    }
                }
                return;
            }

            if (after == "ocr")
            {
                Dictionary<string, object> ocrArgs = new Dictionary<string, object>();
                ocrArgs["hwnd"] = w.Hwnd;
                ocrArgs["fresh"] = true;
                Dictionary<string, object> ocrOut = HandleOcr(ocrArgs);
                res["after_ocr_dsl"] = JsonLite.GetStr(ocrOut, "dsl", "");
                res["ocr_count"] = JsonLite.GetInt(ocrOut, "count", 0);
                return;
            }

            if (after == "observe" || after == "diff" || after == "snapshot" || after == "auto" || after == "colors" || after == "observe_colors")
            {
                bool wantColors = (after == "colors" || after == "observe_colors");
                bool compact = after == "observe" && string.Equals(JsonLite.GetStr(args, "format", "full"), "compact", StringComparison.OrdinalIgnoreCase);
                _radar.InvalidateObserve();
                ObserveResult obs = _uia.Observe(w, "all", after == "diff", 140, false, "auto", null, wantColors, compact);
                res["after_dsl"] = compact ? Uia3Engine.FormatCompactDsl(obs, null) : obs.TextDsl;
                res["after_hwnd"] = w.Hwnd;
                if (after == "auto" && (IsVisualHeavyProcess(w.ProcessName) || obs.InteractiveCount < 8))
                {
                    CaptureResult cap = ScreenCapture.SaveAnnotatedScreenshot(w.Hwnd, null, false, true, 1280, 74, null, false);
                    RecordCaptureMeta(w.Hwnd, cap);
                    res["path"] = cap.Path;
                    res["image_path"] = cap.Path;
                }
            }
            else if (after == "image" || after == "screenshot" || after == "shot")
            {
                // Return the same geometry and dHash as desktop_observe. Nested steps may
                // carry unrelated fields, so do not forward paths or full_screen here.
                Dictionary<string, object> shot = CaptureScreenshot(args, w.Hwnd, w, null, true);
                if (!JsonLite.GetBool(shot, "ok", true))
                {
                    res["after_error"] = JsonLite.GetStr(shot, "error", "Capture failed");
                    res["capture_blank"] = true;
                    return;
                }
                foreach (var kv in shot) res[kv.Key] = kv.Value;
                if (shot.ContainsKey("path")) res["image_path"] = shot["path"];
                res["image_attached"] = shot.ContainsKey("_inline_image_base64");
            }
        }

        private static Dictionary<string, object> MakeError(string msg, long ms)
        {
            Dictionary<string, object> err = new Dictionary<string, object>();
            err["ok"] = false;
            err["error"] = msg;
            err["elapsed_ms"] = ms;
            return err;
        }

        private Dictionary<string, object> HandleContext(Dictionary<string, object> args)
        {
            if (JsonLite.GetBool(args, "summon", false))
            {
                if (!PcConfig.Current.GlobalSummonEnabled)
                    throw new InvalidOperationException("Global summon is disabled (globalSummonEnabled: false in rudex_pc_config.json).");
                if (_preferBackground)
                    throw new InvalidOperationException("Background mode refused foreground global summon. Pass background: false to summon.");
                bool withVoice = JsonLite.GetBool(args, "with_voice", false);
                Dictionary<string, object> sum = HudTriggerGlobalSummon(withVoice, _radar, _uia);
                if (sum != null) return sum;
            }
            bool hit;
            List<WindowInfo> wins = _radar.GetFreshWindows(250, out hit);
            long fgId = NativeWin32.GetForegroundWindow().ToInt64();
            WindowInfo fgWin = null;
            for (int i = 0; i < wins.Count; i++)
            {
                if (wins[i].Hwnd == fgId) { fgWin = wins[i]; break; }
            }
            List<ExplorerWindowState> exp = OsFusionEngine.GetExplorerWindows(400);
            bool includeClip = JsonLite.GetBool(args, "include_clipboard", true);
            ObserveResult extObs = _radar.GetCachedObserveForHwnd(_radar.LastExternalHwnd, 8000);
            Dictionary<string, object> ctx = OsFusionEngine.BuildContextSnapshot(wins, fgWin, _radar.LastExternalHwnd, exp, _uia, includeClip, extObs);
            ctx["radar_win_hit"] = hit;
            int cdpPort;
            bool hasDapFile;
            double dapAgeSec;
            bool cdpReady = CheckChromeCdpReadyCached(out cdpPort, out hasDapFile, out dapAgeSec);
            ctx["chrome_remote_debugging_ready"] = cdpReady;
            if (hasDapFile)
            {
                Dictionary<string, object> dap = new Dictionary<string, object>();
                dap["port"] = cdpPort;
                dap["age_sec"] = Math.Round(dapAgeSec, 1);
                ctx["chrome_devtools_active_port"] = dap;
            }
            if (cdpReady)
            {
                bool chromeIsFg = fgWin != null && (fgWin.ProcessName ?? "").IndexOf("chrome", StringComparison.OrdinalIgnoreCase) >= 0;
                if (!chromeIsFg)
                {
                    ctx["chrome_cdp_hint"] = "Chrome CDP is open, but Chrome is not foreground: Chrome 144+ --autoConnect shows an in-browser Allow consent prompt; if chrome-devtools list_pages hangs, bring Chrome forward briefly or ask user to click Allow.";
                }
            }
            return ctx;
        }

        private static bool CheckChromeCdpReadyCached(out int port, out bool hasFile, out double fileAgeSec)
        {
            DateTime now = DateTime.UtcNow;
            lock (_cdpProbeLock)
            {
                if ((now - _cdpLastProbeUtc).TotalMilliseconds <= 3000.0)
                {
                    port = _cdpLastPort;
                    hasFile = _cdpLastHasFile;
                    fileAgeSec = _cdpLastFileAgeSec;
                    return _cdpLastReady;
                }
            }

            int probePort = 9222;
            bool foundFile = false;
            double ageSec = -1.0;
            try
            {
                string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                if (!string.IsNullOrEmpty(localApp))
                {
                    string dapPath = System.IO.Path.Combine(localApp, @"Google\Chrome\User Data\DevToolsActivePort");
                    if (System.IO.File.Exists(dapPath))
                    {
                        foundFile = true;
                        DateTime mtime = System.IO.File.GetLastWriteTimeUtc(dapPath);
                        ageSec = Math.Max(0.0, (now - mtime).TotalSeconds);
                        string[] lines = System.IO.File.ReadAllLines(dapPath);
                        int parsed;
                        if (lines != null && lines.Length > 0 && int.TryParse(lines[0].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed) && parsed >= 1 && parsed <= 65535)
                        {
                            probePort = parsed;
                        }
                    }
                }
            }
            catch { }

            bool ready = ProbeTcpPortOpen("127.0.0.1", probePort, 150);
            if (!ready && probePort != 9222)
            {
                if (ProbeTcpPortOpen("127.0.0.1", 9222, 150))
                {
                    ready = true;
                    probePort = 9222;
                }
            }

            lock (_cdpProbeLock)
            {
                _cdpLastProbeUtc = DateTime.UtcNow;
                _cdpLastReady = ready;
                _cdpLastPort = probePort;
                _cdpLastHasFile = foundFile;
                _cdpLastFileAgeSec = ageSec;
            }
            port = probePort;
            hasFile = foundFile;
            fileAgeSec = ageSec;
            return ready;
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void HudEnsureAndShowSession(BackgroundRadar radar, Uia3Engine uia, string label, int ms)
        {
            LiveHudOverlay.EnsureStarted(radar, uia);
            LiveHudOverlay.ShowSessionStatus(label, ms);
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void HudShowSession(string label, int ms)
        {
            LiveHudOverlay.ShowSessionStatus(label, ms);
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void HudShowStatus(string label, int ms)
        {
            LiveHudOverlay.ShowStatus(label, ms);
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void HudHide()
        {
            LiveHudOverlay.Hide();
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static Dictionary<string, object> HudTriggerGlobalSummon(bool withVoice, BackgroundRadar radar, Uia3Engine uia)
        {
            return LiveHudOverlay.TriggerGlobalOsSummon(withVoice, radar, uia);
        }

        private static bool ProbeTcpPortOpen(string host, int port, int timeoutMs)
        {
            System.Net.Sockets.TcpClient client = null;
            IAsyncResult ar = null;
            System.Threading.WaitHandle waitHandle = null;
            int refCount = 2;
            bool signaled = false;
            try
            {
                client = new System.Net.Sockets.TcpClient();
                System.Net.Sockets.TcpClient capturedClient = client;
                ar = client.BeginConnect(host, port, delegate(IAsyncResult asyncResult)
                {
                    if (System.Threading.Interlocked.Decrement(ref refCount) == 0)
                    {
                        try { capturedClient.EndConnect(asyncResult); } catch { }
                        try { asyncResult.AsyncWaitHandle.Close(); } catch { }
                    }
                }, null);
                waitHandle = ar.AsyncWaitHandle;
                signaled = waitHandle.WaitOne(timeoutMs, false);
                if (!signaled) return false;
                client.EndConnect(ar);
                return client.Connected;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (client != null) { try { client.Close(); } catch { } }
                if (ar != null && System.Threading.Interlocked.Decrement(ref refCount) == 0)
                {
                    try { (waitHandle ?? ar.AsyncWaitHandle).Close(); } catch { }
                }
            }
        }

        private Dictionary<string, object> HandleShell(Dictionary<string, object> args)
        {
            if (!PcConfig.Current.AllowHostShell)
            {
                throw new InvalidOperationException("Мост Host Shell отключён пользователем в Rudex Studio -> Агент -> ПК и ADB.");
            }
            string act = JsonLite.GetStr(args, "action", "exec").ToLowerInvariant();
            if (PcConfig.Current.HudEnabled && JsonLite.GetBool(args, "hud", true) && act != "list" && act != "read")
            {
                HudShowSession("Host Shell · выполнение команды", 30000);
            }
            return ShellSessionManager.Execute(args);
        }

        private static bool IsAntigravityWin(WindowInfo w)
        {
            if (w == null) return false;
            string p = (w.ProcessName ?? "").ToLowerInvariant();
            if (NativeWin32.IsHostAntigravityProcess(w.Pid, p)) return true;
            if (p.Length == 0)
            {
                string t = (w.Title ?? "");
                return t.IndexOf("Antigravity", StringComparison.OrdinalIgnoreCase) >= 0;
            }
            return false;
        }

        private void EnsureForegroundTargetReady(long targetHwnd, int clickX, int clickY, bool isKeyboardInput)
        {
            if (_preferBackground || targetHwnd == 0) return;
            IntPtr targetPtr = new IntPtr(targetHwnd);
            if (!NativeWin32.IsWindow(targetPtr)) return;

            int targetPid = 0;
            NativeWin32.GetWindowThreadProcessId(targetPtr, out targetPid);
            string targetProc = NativeWin32.FastGetProcessName(targetPid) ?? "";

            IntPtr fg = NativeWin32.GetForegroundWindow();
            int fgPid = 0;
            if (fg != IntPtr.Zero) NativeWin32.GetWindowThreadProcessId(fg, out fgPid);
            if (fg != targetPtr && (targetPid == 0 || fgPid != targetPid))
            {
                NativeWin32.FocusWindow(targetPtr);
                Thread.Sleep(24);
                fg = NativeWin32.GetForegroundWindow();
                fgPid = 0;
                if (fg != IntPtr.Zero) NativeWin32.GetWindowThreadProcessId(fg, out fgPid);
            }

            if (isKeyboardInput && fg != targetPtr && (targetPid == 0 || fgPid != targetPid))
            {
                string fgProc = fgPid > 0 ? (NativeWin32.FastGetProcessName(fgPid) ?? "") : "";
                if (NativeWin32.IsHostAntigravityProcess(fgPid, fgProc) && !NativeWin32.IsHostAntigravityProcess(targetPid, targetProc))
                {
                    throw new InvalidOperationException(
                        "Refused foreground keyboard input because bound target window (hwnd=" + targetHwnd.ToString(CultureInfo.InvariantCulture) +
                        ", " + targetProc + ") could not acquire foreground focus over host Antigravity. Focus/restore target window first.");
                }
            }

            if (clickX != int.MinValue && clickY != int.MinValue)
            {
                for (int attempt = 0; attempt < 2; attempt++)
                {
                    NativeWin32.POINT pt;
                    pt.X = clickX;
                    pt.Y = clickY;
                    IntPtr hit = NativeWin32.WindowFromPoint(pt);
                    if (hit == IntPtr.Zero) break;
                    IntPtr hitRoot = NativeWin32.GetAncestor(hit, NativeWin32.GA_ROOT);
                    if (hitRoot == IntPtr.Zero) hitRoot = hit;
                    if (hitRoot == targetPtr) break;
                    int hitPid = 0;
                    NativeWin32.GetWindowThreadProcessId(hitRoot, out hitPid);
                    if (targetPid != 0 && hitPid == targetPid) break;

                    if (attempt == 0)
                    {
                        NativeWin32.FocusWindow(targetPtr);
                        Thread.Sleep(28);
                        continue;
                    }

                    string hitProc = hitPid > 0 ? (NativeWin32.FastGetProcessName(hitPid) ?? "") : "";
                    System.Text.StringBuilder sbOcc = new System.Text.StringBuilder(160);
                    NativeWin32.GetWindowText(hitRoot, sbOcc, sbOcc.Capacity);
                    throw new InvalidOperationException(
                        "Refused physical click at (" + clickX.ToString(CultureInfo.InvariantCulture) + "," + clickY.ToString(CultureInfo.InvariantCulture) +
                        ") because bound target window (hwnd=" + targetHwnd.ToString(CultureInfo.InvariantCulture) + ", " + targetProc +
                        ") is occluded at that point by '" + sbOcc.ToString() + "' (" + hitProc + ", hwnd=" + hitRoot.ToInt64().ToString(CultureInfo.InvariantCulture) +
                        "). Check window rect/coordinates or restore/move target window first.");
                }
            }
        }

        private WindowInfo TryAutoLaunchWindowQuery(string query)
        {
            if (string.IsNullOrEmpty(query)) return null;
            string q = query.Trim().ToLowerInvariant().Replace('ё', 'е');
            string targetExe = null;
            if (q == "браузер" || q == "хром" || q == "гугл" || q == "chrome") targetExe = "chrome.exe";
            else if (q == "эдж" || q == "edge" || q == "msedge") targetExe = "msedge.exe";
            else if (q == "пейнт" || q == "пэйнт" || q == "пеинт" || q == "пэинт" || q == "paint" || q == "mspaint") targetExe = "mspaint.exe";
            else if (q == "калькулятор" || q == "кальк" || q == "calc" || q == "calculator") targetExe = "calc.exe";
            else if (q == "блокнот" || q == "notepad") targetExe = "notepad.exe";
            else if (q == "проводник" || q == "папка" || q == "файлы" || q == "explorer") targetExe = "explorer.exe";

            if (targetExe == null) return null;
            IntPtr prevFg = _preferBackground ? NativeWin32.GetForegroundWindow() : IntPtr.Zero;
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo(targetExe);
                psi.UseShellExecute = true;
                Process started = Process.Start(psi);
                if (started != null) { try { started.Dispose(); } catch { } }
            }
            catch
            {
                if (targetExe == "chrome.exe")
                {
                    try
                    {
                        ProcessStartInfo fallbackPsi = new ProcessStartInfo("https://www.google.com");
                        fallbackPsi.UseShellExecute = true;
                        Process fb = Process.Start(fallbackPsi);
                        if (fb != null) { try { fb.Dispose(); } catch { } }
                    }
                    catch { return null; }
                }
                else
                {
                    return null;
                }
            }

            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < 3800)
            {
                Thread.Sleep(65);
                WindowInfo w = _radar.FindWindowCached(0, query, 0);
                if (w != null && !IsAntigravityWin(w))
                {
                    _activeHwnd = w.Hwnd;
                    if (_preferBackground && prevFg != IntPtr.Zero && NativeWin32.IsWindow(prevFg) && w.Hwnd != prevFg.ToInt64())
                    {
                        NativeWin32.TuckWindowBehindUser(new IntPtr(w.Hwnd), prevFg, false);
                    }
                    return w;
                }
            }
            return null;
        }

        private WindowInfo ResolveTargetWindow(Dictionary<string, object> args)
        {
            return ResolveTargetWindow(args, true);
        }

        private WindowInfo ResolveTargetWindow(Dictionary<string, object> args, bool allowAutoHealAndLaunch)
        {
            long hwnd = JsonLite.GetLong(args, "hwnd", 0);
            string query = JsonLite.GetStr(args, "window", null);
            if (hwnd == 0 && !string.IsNullOrEmpty(query))
            {
                long parsedHwnd;
                if (long.TryParse(query.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out parsedHwnd) && parsedHwnd > 1000)
                {
                    hwnd = parsedHwnd;
                    query = null;
                }
            }
            if (hwnd == 0 && string.IsNullOrEmpty(query))
            {
                if (_activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                {
                    hwnd = _activeHwnd;
                }
                else if (_radar.LastExternalHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_radar.LastExternalHwnd)))
                {
                    hwnd = _radar.LastExternalHwnd;
                }
            }

            WindowInfo w = _radar.FindWindowCached(hwnd, query, 180);

            // Self-heal stale HWND from cached telemetry: fall back to active external window instead of failing Turn 1!
            if (w == null && allowAutoHealAndLaunch && hwnd != 0 && string.IsNullOrEmpty(query))
            {
                long extId = _radar.LastExternalHwnd;
                if (extId != 0 && extId != hwnd && NativeWin32.IsWindow(new IntPtr(extId)))
                {
                    w = _radar.FindWindowCached(extId, null, 0);
                }
                if (w == null)
                {
                    bool hit;
                    List<WindowInfo> wins = _radar.GetFreshWindows(0, out hit);
                    for (int i = 0; i < wins.Count; i++)
                    {
                        if (!wins[i].IsMinimized && !IsAntigravityWin(wins[i]))
                        {
                            w = wins[i];
                            break;
                        }
                    }
                }
            }

            // Self-heal closed common app aliases (browser/paint/calc/notepad/explorer) by auto-launching them cleanly!
            if (w == null && allowAutoHealAndLaunch && !string.IsNullOrEmpty(query))
            {
                w = TryAutoLaunchWindowQuery(query);
            }

            if (w != null) _activeHwnd = w.Hwnd;
            return w;
        }

        private Dictionary<string, object> HandleWindows(Dictionary<string, object> args)
        {
            string action = JsonLite.GetStr(args, "action", "list").ToLowerInvariant();
            if (action == "list")
            {
                string filter = JsonLite.GetStr(args, "window", null);
                List<WindowInfo> wins = NativeWin32.ListWindows();
                List<object> items = new List<object>();
                List<string> filterAliases = string.IsNullOrEmpty(filter) ? null : NativeWin32.ExpandWindowQueryAliases(filter);
                using (NativeWin32.VirtualDesktopChecker vdm = new NativeWin32.VirtualDesktopChecker())
                {
                    for (int i = 0; i < wins.Count; i++)
                    {
                        WindowInfo w = wins[i];
                        if (filterAliases != null && filterAliases.Count > 0)
                        {
                            string wt = (w.Title ?? "").ToLowerInvariant().Replace('ё', 'е');
                            string wp = (w.ProcessName ?? "").ToLowerInvariant();
                            bool matched = false;
                            for (int a = 0; a < filterAliases.Count; a++)
                            {
                                if (wt.Contains(filterAliases[a]) || wp.Contains(filterAliases[a])) { matched = true; break; }
                            }
                            if (!matched) continue;
                        }
                        Dictionary<string, object> row = new Dictionary<string, object>();
                        row["hwnd"] = w.Hwnd;
                        row["title"] = w.Title;
                        row["process"] = w.ProcessName;
                        row["pid"] = w.Pid;
                        row["rect"] = new int[] { w.Left, w.Top, w.Right - w.Left, w.Bottom - w.Top };
                        row["fg"] = w.IsForeground;
                        row["min"] = w.IsMinimized;
                        row["max"] = w.IsMaximized;
                        row["on_other_desktop"] = !vdm.IsOnCurrentDesktop(new IntPtr(w.Hwnd));
                        items.Add(row);
                    }
                }
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["count"] = items.Count;
                res["windows"] = items;
                return res;
            }

            if (action == "monitors")
            {
                List<object> mons = NativeWin32.GetMonitorsInfo();
                Dictionary<string, object> mres = new Dictionary<string, object>();
                mres["count"] = mons.Count;
                mres["monitors"] = mons;
                return mres;
            }

            if (action == "clipboard")
            {
                Dictionary<string, object> cArgs = new Dictionary<string, object>(args);
                string subAct = JsonLite.GetStr(args, "clipboard_action", "");
                if (string.IsNullOrEmpty(subAct))
                {
                    if (JsonLite.GetBool(args, "clear", false)) subAct = "clear";
                    else if (args.ContainsKey("files")) subAct = "set_files";
                    else if (args.ContainsKey("text")) subAct = "set";
                    else subAct = "get";
                }
                cArgs["action"] = subAct;
                return HandleClipboard(cArgs);
            }

            if (action == "audio")
            {
                if (args.ContainsKey("volume"))
                {
                    int vol = JsonLite.GetInt(args, "volume", 50);
                    NativeWin32.SetMasterVolume(vol);
                }
                if (JsonLite.GetBool(args, "toggle_mute", false))
                {
                    bool nowMutedToggle;
                    NativeWin32.ToggleMasterMute(out nowMutedToggle);
                }
                else if (args.ContainsKey("mute"))
                {
                    string mStr = JsonLite.GetStr(args, "mute", "").Trim().ToLowerInvariant();
                    if (mStr == "toggle")
                    {
                        bool nowMuted;
                        NativeWin32.ToggleMasterMute(out nowMuted);
                    }
                    else
                    {
                        NativeWin32.SetMasterMute(JsonLite.GetBool(args, "mute", false));
                    }
                }
                return NativeWin32.GetAudioState();
            }

            if (action == "processes")
            {
                string filter = (JsonLite.GetStr(args, "window", JsonLite.GetStr(args, "target", "")) ?? "").Trim().ToLowerInvariant();
                int maxProcs = JsonLite.GetInt(args, "limit", 45);
                if (maxProcs < 1) maxProcs = 1;
                if (maxProcs > 200) maxProcs = 200;
                List<Dictionary<string, object>> procs = new List<Dictionary<string, object>>();
                Process[] all = Process.GetProcesses();
                try
                {
                    long[] wsBytes = new long[all.Length];
                    int[] order = new int[all.Length];
                    for (int i = 0; i < all.Length; i++)
                    {
                        order[i] = i;
                        try { wsBytes[i] = all[i].WorkingSet64; } catch { wsBytes[i] = 0; }
                    }
                    Array.Sort(order, delegate(int ia, int ib)
                    {
                        return wsBytes[ib].CompareTo(wsBytes[ia]);
                    });
                    for (int oi = 0; oi < order.Length && procs.Count < maxProcs; oi++)
                    {
                        int idx = order[oi];
                        Process p = all[idx];
                        try
                        {
                            string pname = p.ProcessName ?? "";
                            string title = "";
                            try { title = p.MainWindowTitle ?? ""; } catch { }
                            if (filter.Length > 0 &&
                                pname.ToLowerInvariant().IndexOf(filter, StringComparison.Ordinal) < 0 &&
                                title.ToLowerInvariant().IndexOf(filter, StringComparison.Ordinal) < 0)
                                continue;
                            long memMb = wsBytes[idx] / (1024L * 1024L);
                            Dictionary<string, object> row = new Dictionary<string, object>();
                            row["pid"] = p.Id;
                            row["name"] = pname;
                            row["title"] = title;
                            row["memory_mb"] = memMb;
                            procs.Add(row);
                        }
                        catch { }
                    }
                }
                finally
                {
                    for (int i = 0; i < all.Length; i++)
                    {
                        try { if (all[i] != null) all[i].Dispose(); } catch { }
                    }
                }
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["count"] = procs.Count;
                res["processes"] = procs;
                return res;
            }

            if (action == "kill_process")
            {
                int targetPid = JsonLite.GetInt(args, "pid", 0);
                string targetName = (JsonLite.GetStr(args, "target", JsonLite.GetStr(args, "window", "")) ?? "").Trim();
                HashSet<string> protectedProcs = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
                {
                    "system", "idle", "csrss", "wininit", "winlogon", "lsass", "services", "smss", "svchost", "explorer", "dwm", "antigravity", "rudex-pc", "language_server_windows_x64", "language_server"
                };
                int selfPid;
                using (Process curProc = Process.GetCurrentProcess()) selfPid = curProc.Id;
                HashSet<int> protectedPids = NativeWin32.GetProtectedHostPids(selfPid);
                int killed = 0;
                if (targetPid > 0)
                {
                    if (protectedPids.Contains(targetPid))
                        throw new InvalidOperationException("Refusing to terminate protected host/ancestor/rudex-pc process PID: " + targetPid.ToString(CultureInfo.InvariantCulture));
                    using (Process p = Process.GetProcessById(targetPid))
                    {
                        string pname = p.ProcessName ?? "";
                        if (protectedProcs.Contains(pname) || pname.IndexOf("language_server", StringComparison.OrdinalIgnoreCase) >= 0)
                            throw new InvalidOperationException("Refusing to terminate protected system/host process: " + pname);
                        p.Kill();
                        killed = 1;
                    }
                }
                else if (targetName.Length > 0)
                {
                    string clean = targetName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                        ? targetName.Substring(0, targetName.Length - 4)
                        : targetName;
                    if (protectedProcs.Contains(clean) || clean.IndexOf("language_server", StringComparison.OrdinalIgnoreCase) >= 0)
                        throw new InvalidOperationException("Refusing to terminate protected system/host process: " + clean);
                    Process[] matches = Process.GetProcessesByName(clean);
                    for (int i = 0; i < matches.Length; i++)
                    {
                        try
                        {
                            if (protectedPids.Contains(matches[i].Id)) continue;
                            matches[i].Kill();
                            killed++;
                        }
                        catch { }
                        finally { try { matches[i].Dispose(); } catch { } }
                    }
                }
                else
                {
                    throw new ArgumentException("Missing pid or target process name for kill_process");
                }
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["killed"] = killed;
                return res;
            }

            if (action == "find_app" || action == "apps")
            {
                string query = JsonLite.GetStr(args, "target", JsonLite.GetStr(args, "window", JsonLite.GetStr(args, "query", "")));
                int limit = JsonLite.GetInt(args, "limit", 15);
                bool refresh = JsonLite.GetBool(args, "refresh", false);
                List<AppMatch> matches = AppResolver.FindApps(query, limit, refresh);
                List<object> list = new List<object>(matches.Count);
                for (int i = 0; i < matches.Count; i++)
                {
                    AppMatch m = matches[i];
                    Dictionary<string, object> row = new Dictionary<string, object>();
                    row["name"] = m.Entry.Name;
                    row["target"] = m.Entry.Target;
                    if (!string.IsNullOrEmpty(m.Entry.Args)) row["args"] = m.Entry.Args;
                    row["source"] = m.Entry.Source;
                    row["score"] = m.Score;
                    if (!string.IsNullOrEmpty(m.MatchedTerm)) row["matched_term"] = m.MatchedTerm;
                    list.Add(row);
                }
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["query"] = query;
                res["count"] = list.Count;
                res["matches"] = list;
                return res;
            }

            if (action == "launch")
            {
                string rawTarget = JsonLite.GetStr(args, "target", JsonLite.GetStr(args, "app", ""));
                if (string.IsNullOrEmpty(rawTarget)) throw new ArgumentException("Missing target to launch");
                string cleanRawTarget = NativeWin32.StripOuterQuotes(rawTarget);
                if (string.IsNullOrWhiteSpace(cleanRawTarget)) throw new ArgumentException("Missing target to launch");
                string rawExpandErr;
                if (!NativeWin32.TryExpandLaunchTarget(cleanRawTarget, out cleanRawTarget, out rawExpandErr))
                    throw new InvalidOperationException(rawExpandErr);
                if (string.IsNullOrWhiteSpace(cleanRawTarget)) throw new ArgumentException("Missing target to launch");
                if (NativeWin32.IsUncOrDevicePath(cleanRawTarget))
                    throw new InvalidOperationException("Blocked launching UNC or device path '" + cleanRawTarget + "'.");
                if (NativeWin32.IsDisallowedLaunchUri(cleanRawTarget))
                    throw new InvalidOperationException("Blocked URI scheme in launch target '" + cleanRawTarget + "': only http:// and https:// URLs or local apps are allowed.");
                if (NativeWin32.HasNtfsAlternateDataStream(cleanRawTarget))
                    throw new InvalidOperationException("Blocked launching NTFS alternate data stream path '" + cleanRawTarget + "'.");

                string procArgs = JsonLite.GetStr(args, "args", "");
                string resolvedRawTarget = NativeWin32.ResolveExecutableWithPathExt(cleanRawTarget);
                if (!string.IsNullOrEmpty(resolvedRawTarget) && !string.Equals(resolvedRawTarget, cleanRawTarget, StringComparison.OrdinalIgnoreCase) && System.IO.File.Exists(resolvedRawTarget))
                {
                    cleanRawTarget = resolvedRawTarget;
                }
                if (!PcConfig.Current.AllowHostShell)
                {
                    if (NativeWin32.IsDirectScriptFile(cleanRawTarget))
                        throw new InvalidOperationException("Blocked launching script/dangerous file '" + cleanRawTarget + "' while allowHostShell is false in rudex_pc_config.json.");
                    if (NativeWin32.IsShellInterpreterExe(cleanRawTarget))
                        throw new InvalidOperationException("Blocked launching shell interpreter/runtime '" + cleanRawTarget + "' while allowHostShell is false in rudex_pc_config.json.");
                    if (NativeWin32.IsExplorerWithUnsafeArgs(cleanRawTarget, procArgs))
                        throw new InvalidOperationException("Blocked launching explorer with unsafe/script arguments while allowHostShell is false in rudex_pc_config.json.");
                    if (NativeWin32.HasDangerousLauncherArgs(procArgs))
                        throw new InvalidOperationException("Blocked dangerous launcher argument flag while allowHostShell is false in rudex_pc_config.json.");
                }

                string launchTarget = cleanRawTarget;
                string matchedName = null;
                string matchedSource = null;

                if (!AppResolver.IsDirectLaunchTarget(cleanRawTarget))
                {
                    AppMatch resolved = AppResolver.ResolveBest(cleanRawTarget);
                    if (resolved != null && resolved.Entry != null)
                    {
                        launchTarget = NativeWin32.StripOuterQuotes(resolved.Entry.Target);
                        if (string.IsNullOrEmpty(procArgs) && !string.IsNullOrEmpty(resolved.Entry.Args))
                        {
                            procArgs = resolved.Entry.Args;
                        }
                        matchedName = resolved.Entry.Name;
                        matchedSource = resolved.Entry.Source;
                    }
                }

                string workDir = "";
                if (NativeWin32.IsShortcutFile(launchTarget))
                {
                    string firstExe, firstArgs, firstWd;
                    if (AppResolver.ResolveShortcutTarget(launchTarget.Trim().TrimEnd('.', ' '), out firstExe, out firstArgs, out firstWd) && !string.IsNullOrEmpty(firstWd))
                        workDir = firstWd;
                    string resolvedLnkTarget, resolvedLnkArgs, lnkErr;
                    if (!NativeWin32.ResolveShortcutIterative(launchTarget, procArgs, 5, out resolvedLnkTarget, out resolvedLnkArgs, out lnkErr))
                    {
                        throw new InvalidOperationException(lnkErr ?? ("Blocked unresolved .lnk shortcut '" + launchTarget + "'."));
                    }
                    launchTarget = resolvedLnkTarget;
                    procArgs = resolvedLnkArgs;
                }

                launchTarget = NativeWin32.StripOuterQuotes(launchTarget);
                string launchExpandErr;
                if (!NativeWin32.TryExpandLaunchTarget(launchTarget, out launchTarget, out launchExpandErr))
                    throw new InvalidOperationException(launchExpandErr);
                if (string.IsNullOrWhiteSpace(launchTarget))
                    throw new InvalidOperationException("Resolved launch target is empty.");
                if (NativeWin32.IsUncOrDevicePath(launchTarget))
                    throw new InvalidOperationException("Blocked launching UNC or device path '" + launchTarget + "'.");
                if (NativeWin32.IsDisallowedLaunchUri(launchTarget))
                    throw new InvalidOperationException("Blocked URI scheme in resolved launch target '" + launchTarget + "': only http:// and https:// URLs or local apps are allowed.");
                if (NativeWin32.HasNtfsAlternateDataStream(launchTarget))
                    throw new InvalidOperationException("Blocked launching NTFS alternate data stream path '" + launchTarget + "'.");
                string resolvedLaunchTarget = NativeWin32.ResolveExecutableWithPathExt(launchTarget);
                if (!string.IsNullOrEmpty(resolvedLaunchTarget))
                    launchTarget = resolvedLaunchTarget;
                if (NativeWin32.IsUncOrDevicePath(launchTarget))
                    throw new InvalidOperationException("Blocked launching UNC or device path '" + launchTarget + "'.");
                if (NativeWin32.IsDisallowedLaunchUri(launchTarget))
                    throw new InvalidOperationException("Blocked URI scheme in resolved launch target '" + launchTarget + "': only http:// and https:// URLs or local apps are allowed.");
                if (NativeWin32.HasNtfsAlternateDataStream(launchTarget))
                    throw new InvalidOperationException("Blocked launching NTFS alternate data stream path '" + launchTarget + "'.");

                string launchExeLow = "";
                try
                {
                    string localCheck = NativeWin32.ExtractLocalPathForSafetyCheck(launchTarget);
                    if (!string.IsNullOrEmpty(localCheck))
                        launchExeLow = System.IO.Path.GetFileName(localCheck.Trim().TrimEnd('.', ' ')).ToLowerInvariant();
                }
                catch { launchExeLow = ""; }
                bool isDirectScript = NativeWin32.IsDirectScriptFile(launchTarget);
                if (isDirectScript && !PcConfig.Current.AllowHostShell)
                {
                    throw new InvalidOperationException("Blocked launching script/dangerous file '" + (string.IsNullOrEmpty(launchExeLow) ? launchTarget : launchExeLow) + "' while allowHostShell is false in rudex_pc_config.json.");
                }
                bool isShellInterp = NativeWin32.IsShellInterpreterExe(launchTarget);
                if (isShellInterp)
                {
                    if (!PcConfig.Current.AllowHostShell)
                    {
                        throw new InvalidOperationException("Blocked launching shell interpreter/runtime '" + (string.IsNullOrEmpty(launchExeLow) ? launchTarget : launchExeLow) + "' while allowHostShell is false in rudex_pc_config.json.");
                    }
                    if (!string.IsNullOrEmpty(procArgs))
                        OsFusionEngine.ValidateShellCommandSafety(procArgs);
                }
                if (!PcConfig.Current.AllowHostShell && NativeWin32.IsExplorerWithUnsafeArgs(launchTarget, procArgs))
                {
                    throw new InvalidOperationException("Blocked launching explorer with unsafe/script arguments while allowHostShell is false in rudex_pc_config.json.");
                }
                if (!PcConfig.Current.AllowHostShell && NativeWin32.HasDangerousLauncherArgs(procArgs))
                {
                    throw new InvalidOperationException("Blocked dangerous launcher argument flag while allowHostShell is false in rudex_pc_config.json.");
                }
                bool isAllowedUri = NativeWin32.IsHttpOrHttpsUri(launchTarget) || NativeWin32.IsAllowedSteamLaunchUri(launchTarget);
                bool isExistingDir = !isAllowedUri
                    && !NativeWin32.IsUncOrDevicePath(launchTarget)
                    && !NativeWin32.HasNtfsAlternateDataStream(launchTarget)
                    && System.IO.Directory.Exists(launchTarget);
                bool isDirectExe = !isAllowedUri
                    && !isExistingDir
                    && !NativeWin32.IsUncOrDevicePath(launchTarget)
                    && !NativeWin32.HasNtfsAlternateDataStream(launchTarget)
                    && launchTarget.Trim().EndsWith(".exe", StringComparison.OrdinalIgnoreCase)
                    && System.IO.File.Exists(launchTarget);
                if (!PcConfig.Current.AllowHostShell && !isAllowedUri && !isExistingDir && !isDirectExe)
                {
                    string cleanFinal = launchTarget.Trim().TrimEnd('.', ' ');
                    string finalExt = "";
                    try { finalExt = System.IO.Path.GetExtension(cleanFinal).Trim(); }
                    catch { finalExt = ""; }
                    if (string.IsNullOrEmpty(finalExt) || !System.IO.File.Exists(cleanFinal) || NativeWin32.IsShortcutFile(cleanFinal))
                    {
                        throw new InvalidOperationException("Blocked ShellExecute launch of unresolved or extensionless local target '" + launchTarget + "' while allowHostShell is false in rudex_pc_config.json.");
                    }
                }

                string bgStyle = JsonLite.GetStr(args, "background_style", "behind").ToLowerInvariant();
                bool minimizeBg = (bgStyle == "minimized" || bgStyle == "min");
                IntPtr prevFg = _preferBackground ? NativeWin32.GetForegroundWindow() : IntPtr.Zero;
                HashSet<long> beforeHwnds = null;
                if (_preferBackground)
                {
                    beforeHwnds = new HashSet<long>();
                    List<WindowInfo> existing = NativeWin32.ListWindows();
                    for (int i = 0; i < existing.Count; i++) beforeHwnds.Add(existing[i].Hwnd);
                }

                Process p = null;
                try
                {
                    ProcessStartInfo psi = new ProcessStartInfo(launchTarget, procArgs);
                    psi.UseShellExecute = !isDirectExe;
                    if (!string.IsNullOrEmpty(workDir) && System.IO.Directory.Exists(workDir))
                        psi.WorkingDirectory = workDir;
                    if (_preferBackground && minimizeBg)
                    {
                        psi.WindowStyle = ProcessWindowStyle.Minimized;
                    }
                    p = Process.Start(psi);
                }
                catch (Exception ex)
                {
                    throw new InvalidOperationException(
                        "Could not launch '" + rawTarget + "' (" + ex.Message + "). Try desktop_windows({ action: \"find_app\", target: \"\" }) to inspect installed apps and launchers.");
                }

                int launchedPid = 0;
                if (p != null)
                {
                    try { launchedPid = p.Id; } catch { }
                    try { p.Dispose(); } catch { }
                }
                string expectedProcHint = "";
                try
                {
                    if (!launchTarget.Contains("://"))
                    {
                        expectedProcHint = System.IO.Path.GetFileNameWithoutExtension(launchTarget).ToLowerInvariant();
                    }
                }
                catch { expectedProcHint = ""; }
                long launchedHwnd = 0;
                string launchedTitle = null;

                if (_preferBackground && prevFg != IntPtr.Zero && NativeWin32.IsWindow(prevFg))
                {
                    long prevFgVal = prevFg.ToInt64();
                    bool isUrlLaunch = launchTarget.IndexOf("://", StringComparison.Ordinal) >= 0;
                    // Fast initial window capture & silent tuck behind user's active window (PID-matched, expected proc, or URL browser only!)
                    for (int attempt = 0; attempt < 8; attempt++)
                    {
                        Thread.Sleep(45);
                        WindowInfo newly = FindNewlyLaunchedWindow(beforeHwnds, launchedPid, prevFgVal, expectedProcHint);
                        if (newly != null)
                        {
                            launchedHwnd = newly.Hwnd;
                            launchedTitle = newly.Title;
                            _activeHwnd = launchedHwnd;
                            NativeWin32.TuckWindowBehindUser(new IntPtr(launchedHwnd), prevFg, minimizeBg);
                            break;
                        }
                        if (isUrlLaunch)
                        {
                            IntPtr curFg = NativeWin32.GetForegroundWindow();
                            if (curFg != IntPtr.Zero && curFg != prevFg)
                            {
                                int fgPid;
                                NativeWin32.GetWindowThreadProcessId(curFg, out fgPid);
                                if (IsWebBrowserProcess(NativeWin32.FastGetProcessName(fgPid)))
                                {
                                    launchedHwnd = curFg.ToInt64();
                                    _activeHwnd = launchedHwnd;
                                    NativeWin32.TuckWindowBehindUser(curFg, prevFg, minimizeBg);
                                    break;
                                }
                            }
                        }
                    }

                    // Background guard for slower launchers/apps (Qt/Electron/Java/Store/URL browser) up to 6.0s —
                    // strictly PID/process/browser matched, and stops fighting the user after the initial 1.2s settle window!
                    HashSet<long> snapBefore = beforeHwnds;
                    long firstSeen = launchedHwnd;
                    string procHintCopy = expectedProcHint;
                    bool isUrlCopy = isUrlLaunch;
                    Thread guardThread = new Thread(delegate ()
                    {
                        try
                        {
                            long tracked = firstSeen;
                            int tuckedCount = tracked != 0 ? 1 : 0;
                            DateTime firstTuckedUtc = tracked != 0 ? DateTime.UtcNow : DateTime.MinValue;
                            DateTime deadline = DateTime.UtcNow.AddMilliseconds(6000);
                            while (DateTime.UtcNow < deadline)
                            {
                                Thread.Sleep(90);
                                if (!NativeWin32.IsWindow(prevFg)) break;
                                if (tuckedCount > 0 && (DateTime.UtcNow - firstTuckedUtc).TotalMilliseconds > 1200.0)
                                    break;
                                if (tracked == 0)
                                {
                                    WindowInfo lateWin = FindNewlyLaunchedWindow(snapBefore, launchedPid, prevFgVal, procHintCopy);
                                    if (lateWin != null)
                                    {
                                        tracked = lateWin.Hwnd;
                                    }
                                    else if (isUrlCopy)
                                    {
                                        IntPtr curFg = NativeWin32.GetForegroundWindow();
                                        if (curFg != IntPtr.Zero && curFg != prevFg)
                                        {
                                            int fgPid;
                                            NativeWin32.GetWindowThreadProcessId(curFg, out fgPid);
                                            if (IsWebBrowserProcess(NativeWin32.FastGetProcessName(fgPid)))
                                                tracked = curFg.ToInt64();
                                        }
                                    }
                                }
                                if (tracked != 0)
                                {
                                    IntPtr th = new IntPtr(tracked);
                                    if (!NativeWin32.IsWindow(th)) break;
                                    if (NativeWin32.GetForegroundWindow() == th || tuckedCount == 0)
                                    {
                                        NativeWin32.TuckWindowBehindUser(th, prevFg, minimizeBg);
                                        if (tuckedCount == 0) firstTuckedUtc = DateTime.UtcNow;
                                        tuckedCount++;
                                    }
                                }
                            }
                        }
                        catch { }
                    });
                    guardThread.IsBackground = true;
                    guardThread.Start();
                }

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["launched"] = launchTarget;
                if (!string.IsNullOrEmpty(matchedName))
                {
                    res["matched_name"] = matchedName;
                    res["resolved_from"] = rawTarget;
                    res["source"] = matchedSource;
                }
                res["pid"] = launchedPid;
                if (launchedHwnd != 0) res["hwnd"] = launchedHwnd;
                if (!string.IsNullOrEmpty(launchedTitle)) res["title"] = launchedTitle;
                res["background"] = _preferBackground;
                if (_preferBackground) res["background_style"] = minimizeBg ? "minimized" : "behind";
                return res;
            }

            WindowInfo win = ResolveTargetWindow(args, false);
            if (win == null) throw new InvalidOperationException("Target window not found");
            IntPtr h = new IntPtr(win.Hwnd);

            if (action == "focus")
            {
                bool fromBatch = JsonLite.GetBool(args, "_from_batch", false);
                bool focused = false;
                if (!(_preferBackground && fromBatch))
                {
                    focused = NativeWin32.FocusWindow(h);
                }
                _activeHwnd = win.Hwnd;
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["hwnd"] = win.Hwnd;
                res["title"] = win.Title;
                res["focused"] = focused;
                res["background_bound"] = (_preferBackground && fromBatch);
                return res;
            }
            if (action == "minimize")
            {
                NativeWin32.ShowWindowAsync(h, NativeWin32.SW_SHOWMINNOACTIVE);
            }
            else if (action == "maximize")
            {
                if (_preferBackground)
                {
                    IntPtr prevFg = NativeWin32.GetForegroundWindow();
                    bool wasMin = NativeWin32.IsIconic(h);
                    if (wasMin) NativeWin32.ShowWindowNoActivateSafe(h);
                    System.Drawing.Rectangle wa = NativeWin32.GetMonitorWorkArea(h, -1);
                    NativeWin32.SetWindowPos(h, IntPtr.Zero, wa.Left, wa.Top, wa.Width, wa.Height, NativeWin32.SWP_NOACTIVATE | 0x0004u);
                    if (wasMin && prevFg != IntPtr.Zero && prevFg != h && NativeWin32.IsWindow(prevFg))
                        NativeWin32.TuckWindowBehindUser(h, prevFg, false);
                }
                else
                {
                    NativeWin32.ShowWindowAsync(h, NativeWin32.SW_SHOWMAXIMIZED);
                }
            }
            else if (action == "restore")
            {
                bool wasMin = NativeWin32.IsIconic(h);
                if (_preferBackground)
                {
                    IntPtr prevFg = NativeWin32.GetForegroundWindow();
                    NativeWin32.ShowWindowNoActivateSafe(h);
                    if (wasMin)
                    {
                        // Verify un-minimize actually took effect (some Chromium/Electron windows ignore SW_SHOWNOACTIVATE)
                        for (int attempt = 0; attempt < 3; attempt++)
                        {
                            Thread.Sleep(40);
                            if (!NativeWin32.IsIconic(h)) break;
                            if (attempt == 1)
                            {
                                try { NativeWin32.ShowWindowAsync(h, NativeWin32.SW_SHOWNA); } catch { }
                            }
                        }
                        if (!NativeWin32.IsIconic(h) && prevFg != IntPtr.Zero && prevFg != h && NativeWin32.IsWindow(prevFg))
                            NativeWin32.TuckWindowBehindUser(h, prevFg, false);
                    }
                }
                else
                {
                    NativeWin32.ShowWindowAsync(h, NativeWin32.SW_RESTORE);
                    if (wasMin)
                    {
                        for (int attempt = 0; attempt < 3; attempt++)
                        {
                            Thread.Sleep(35);
                            if (!NativeWin32.IsIconic(h)) break;
                        }
                    }
                }
                bool stillMin = NativeWin32.IsIconic(h);
                NativeWin32.RECT afterR = NativeWin32.GetAccurateWindowRect(h);
                bool offscreenMin = stillMin || (afterR.Left <= -30000 && afterR.Top <= -30000);
                Dictionary<string, object> rOut = new Dictionary<string, object>();
                rOut["hwnd"] = win.Hwnd;
                rOut["title"] = win.Title;
                rOut["action"] = "restore";
                rOut["restored"] = !offscreenMin;
                rOut["still_minimized"] = offscreenMin;
                rOut["rect"] = new int[] { afterR.Left, afterR.Top, afterR.Right - afterR.Left, afterR.Bottom - afterR.Top };
                if (offscreenMin)
                {
                    rOut["hint"] = _preferBackground
                        ? "Window stayed minimized under background:true (SW_SHOWNOACTIVATE ignored). Retry desktop_windows({action:'restore', hwnd:" + win.Hwnd.ToString(CultureInfo.InvariantCulture) + ", background:false}) or focus before observing."
                        : "Window is still minimized after SW_RESTORE (it may be elevated under UIPI or animating).";
                }
                return rOut;
            }
            else if (action == "close")
            {
                if (NativeWin32.IsHostAntigravityProcess(win.Pid, win.ProcessName))
                {
                    throw new InvalidOperationException("Refused to close host Antigravity IDE window from an active turn.");
                }
                if (!NativeWin32.PostMessage(h, NativeWin32.WM_CLOSE, IntPtr.Zero, IntPtr.Zero))
                {
                    int closeErr = Marshal.GetLastWin32Error();
                    if (closeErr == 5)
                        throw new UnauthorizedAccessException("UIPI_ACCESS_DENIED: WM_CLOSE blocked because target window is elevated (win32 err=5, run as administrator)");
                    throw new InvalidOperationException("PostMessage(WM_CLOSE) failed (win32 err=" + closeErr + ")");
                }
            }
            else if (action == "move")
            {
                int x = JsonLite.GetInt(args, "x", win.Left);
                int y = JsonLite.GetInt(args, "y", win.Top);
                int w = JsonLite.GetInt(args, "width", win.Right - win.Left);
                int ht = JsonLite.GetInt(args, "height", win.Bottom - win.Top);
                IntPtr prevFg = _preferBackground ? NativeWin32.GetForegroundWindow() : IntPtr.Zero;
                bool wasMin = NativeWin32.IsIconic(h);
                if (wasMin || NativeWin32.IsZoomed(h))
                {
                    if (_preferBackground) NativeWin32.ShowWindowNoActivateSafe(h);
                    else NativeWin32.ShowWindow(h, NativeWin32.SW_RESTORE);
                }
                NativeWin32.SetWindowPos(h, IntPtr.Zero, x, y, w, ht, NativeWin32.SWP_NOACTIVATE | 0x0004u);
                if (_preferBackground && wasMin && prevFg != IntPtr.Zero && prevFg != h && NativeWin32.IsWindow(prevFg))
                    NativeWin32.TuckWindowBehindUser(h, prevFg, false);
            }
            else if (action == "snap")
            {
                string pos = JsonLite.GetStr(args, "position", JsonLite.GetStr(args, "side", "left")).Trim().ToLowerInvariant().Replace('-', '_');
                int monIdx = JsonLite.GetInt(args, "monitor", -1);
                System.Drawing.Rectangle wa = NativeWin32.GetMonitorWorkArea(h, monIdx);
                int halfW = wa.Width / 2;
                int halfH = wa.Height / 2;
                int tx = wa.Left, ty = wa.Top, tw = wa.Width, th = wa.Height;
                if (pos == "left") { tw = halfW; }
                else if (pos == "right") { tx = wa.Left + halfW; tw = wa.Width - halfW; }
                else if (pos == "top") { th = halfH; }
                else if (pos == "bottom") { ty = wa.Top + halfH; th = wa.Height - halfH; }
                else if (pos == "top_left") { tw = halfW; th = halfH; }
                else if (pos == "top_right") { tx = wa.Left + halfW; tw = wa.Width - halfW; th = halfH; }
                else if (pos == "bottom_left") { ty = wa.Top + halfH; tw = halfW; th = wa.Height - halfH; }
                else if (pos == "bottom_right") { tx = wa.Left + halfW; ty = wa.Top + halfH; tw = wa.Width - halfW; th = wa.Height - halfH; }
                else if (pos == "maximize" || pos == "max" || pos == "full") { /* full working area */ }
                else if (pos == "center")
                {
                    tw = Math.Max(480, Math.Min(wa.Width - 40, win.Right - win.Left));
                    th = Math.Max(360, Math.Min(wa.Height - 40, win.Bottom - win.Top));
                    tx = wa.Left + (wa.Width - tw) / 2;
                    ty = wa.Top + (wa.Height - th) / 2;
                }
                IntPtr prevFg = _preferBackground ? NativeWin32.GetForegroundWindow() : IntPtr.Zero;
                bool wasMin = NativeWin32.IsIconic(h);
                if (wasMin || NativeWin32.IsZoomed(h))
                {
                    if (_preferBackground) NativeWin32.ShowWindowNoActivateSafe(h);
                    else NativeWin32.ShowWindow(h, NativeWin32.SW_RESTORE);
                }
                NativeWin32.SetWindowPos(h, IntPtr.Zero, tx, ty, tw, th, NativeWin32.SWP_NOACTIVATE | 0x0004u);
                if (_preferBackground && wasMin && prevFg != IntPtr.Zero && prevFg != h && NativeWin32.IsWindow(prevFg))
                    NativeWin32.TuckWindowBehindUser(h, prevFg, false);
                Dictionary<string, object> snapOut = new Dictionary<string, object>();
                snapOut["hwnd"] = win.Hwnd;
                snapOut["title"] = win.Title;
                snapOut["action"] = "snap";
                snapOut["position"] = pos;
                snapOut["rect"] = new int[] { tx, ty, tw, th };
                return snapOut;
            }
            else
            {
                throw new ArgumentException("Unknown window action: " + action);
            }

            Dictionary<string, object> outMap = new Dictionary<string, object>();
            outMap["hwnd"] = win.Hwnd;
            outMap["title"] = win.Title;
            outMap["action"] = action;
            return outMap;
        }

        private static WindowInfo FindNewlyLaunchedWindow(HashSet<long> beforeHwnds, int launchedPid, long excludeHwnd, string expectedProcHint)
        {
            List<WindowInfo> cur = NativeWin32.ListWindows();
            WindowInfo procMatch = null;
            for (int i = 0; i < cur.Count; i++)
            {
                WindowInfo w = cur[i];
                if (w.Hwnd == excludeHwnd) continue;
                bool isNew = (beforeHwnds == null || !beforeHwnds.Contains(w.Hwnd));
                if (!isNew) continue;
                if (launchedPid > 0 && w.Pid == launchedPid) return w;
                if (!string.IsNullOrEmpty(expectedProcHint))
                {
                    string wp = (w.ProcessName ?? "").ToLowerInvariant();
                    if (wp.Length > 0 && (wp.Contains(expectedProcHint) || expectedProcHint.Contains(wp)))
                    {
                        if (procMatch == null) procMatch = w;
                    }
                }
            }
            return procMatch;
        }

        private void RecordCaptureMeta(long hwnd, CaptureResult cap)
        {
            if (cap == null || cap.IsBlankFallback)
            {
                LastCaptureMeta previous;
                if (_lastCapByHwnd.TryGetValue(hwnd, out previous) && _lastCapAny == previous) _lastCapAny = null;
                _lastCapByHwnd.Remove(hwnd);
                return;
            }
            LastCaptureMeta meta = new LastCaptureMeta();
            meta.OrigX = cap.OrigX;
            meta.OrigY = cap.OrigY;
            meta.OrigW = cap.OrigWidth;
            meta.OrigH = cap.OrigHeight;
            meta.OutW = cap.OutWidth;
            meta.OutH = cap.OutHeight;
            meta.Scale = cap.Scale;
            meta.FrameHash = cap.FrameHash;
            _lastCapAny = meta;
            if (_lastCapByHwnd.Count >= MaxCaptureCacheEntries)
            {
                List<long> dead = new List<long>();
                foreach (long k in _lastCapByHwnd.Keys)
                {
                    if (k != 0 && !NativeWin32.IsWindow(new IntPtr(k))) dead.Add(k);
                }
                for (int i = 0; i < dead.Count; i++)
                {
                    _lastCapByHwnd.Remove(dead[i]);
                }
                if (_lastCapByHwnd.Count >= MaxCaptureCacheEntries)
                {
                    _lastCapByHwnd.Clear();
                }
            }
            _lastCapByHwnd[hwnd] = meta;
        }

        private static bool TryParseZoomRect(Dictionary<string, object> args, out int zx, out int zy, out int zw, out int zh)
        {
            zx = 0; zy = 0; zw = 0; zh = 0;
            if (args == null || !args.ContainsKey("zoom_rect") || args["zoom_rect"] == null) return false;
            List<object> arr = args["zoom_rect"] as List<object>;
            if (arr != null && arr.Count >= 4)
            {
                try
                {
                    zx = (int)Math.Round(Convert.ToDouble(arr[0], CultureInfo.InvariantCulture));
                    zy = (int)Math.Round(Convert.ToDouble(arr[1], CultureInfo.InvariantCulture));
                    zw = (int)Math.Round(Convert.ToDouble(arr[2], CultureInfo.InvariantCulture));
                    zh = (int)Math.Round(Convert.ToDouble(arr[3], CultureInfo.InvariantCulture));
                    return zw > 0 && zh > 0;
                }
                catch { return false; }
            }
            Dictionary<string, object> obj = args["zoom_rect"] as Dictionary<string, object>;
            if (obj != null)
            {
                zx = JsonLite.GetInt(obj, "x", 0);
                zy = JsonLite.GetInt(obj, "y", 0);
                zw = JsonLite.GetInt(obj, "w", JsonLite.GetInt(obj, "width", 0));
                zh = JsonLite.GetInt(obj, "h", JsonLite.GetInt(obj, "height", 0));
                return zw > 0 && zh > 0;
            }
            return false;
        }

        private void TranslateCoordPair(string coordSpace, long hwnd, double rawX, double rawY, out int outX, out int outY)
        {
            string cs = (coordSpace ?? _defaultCoordSpace ?? "screen").Trim().ToLowerInvariant();
            if (cs == "norm1000" || cs == "normalized" || cs == "norm")
            {
                double nx = Math.Max(0.0, Math.Min(1000.0, rawX)) / 1000.0;
                double ny = Math.Max(0.0, Math.Min(1000.0, rawY)) / 1000.0;
                if (hwnd != 0 && NativeWin32.IsWindow(new IntPtr(hwnd)))
                {
                    NativeWin32.RECT wr = NativeWin32.GetAccurateWindowRect(new IntPtr(hwnd));
                    int rw = wr.Right - wr.Left;
                    int rh = wr.Bottom - wr.Top;
                    if (rw > 0 && rh > 0)
                    {
                        outX = wr.Left + Math.Min(rw - 1, Math.Max(0, (int)Math.Round(nx * rw)));
                        outY = wr.Top + Math.Min(rh - 1, Math.Max(0, (int)Math.Round(ny * rh)));
                        return;
                    }
                }
                LastCaptureMeta cap;
                bool hasNormCap = (hwnd != 0)
                    ? _lastCapByHwnd.TryGetValue(hwnd, out cap)
                    : (_lastCapByHwnd.TryGetValue(0, out cap) || (cap = _lastCapAny) != null);
                if (hasNormCap && cap != null && cap.OrigW > 0 && cap.OrigH > 0)
                {
                    outX = cap.OrigX + Math.Min(cap.OrigW - 1, Math.Max(0, (int)Math.Round(nx * cap.OrigW)));
                    outY = cap.OrigY + Math.Min(cap.OrigH - 1, Math.Max(0, (int)Math.Round(ny * cap.OrigH)));
                    return;
                }
                if (hwnd != 0)
                {
                    Dictionary<string, object> exNorm = new Dictionary<string, object>();
                    exNorm["code"] = "NO_WINDOW_CAPTURE";
                    exNorm["hwnd"] = hwnd;
                    exNorm["coord_space"] = cs;
                    throw new RichStepException("No window bounds or prior screenshot exists for target hwnd " + hwnd.ToString(CultureInfo.InvariantCulture) + " with coord_space:'" + cs + "'. Capture that window first via desktop_observe({ view: 'screenshot', hwnd: " + hwnd.ToString(CultureInfo.InvariantCulture) + " }).", exNorm);
                }
                int vx = NativeWin32.GetSystemMetrics(NativeWin32.SM_XVIRTUALSCREEN);
                int vy = NativeWin32.GetSystemMetrics(NativeWin32.SM_YVIRTUALSCREEN);
                int vw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXVIRTUALSCREEN);
                int vh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYVIRTUALSCREEN);
                if (vw <= 0 || vh <= 0)
                {
                    vx = 0; vy = 0;
                    vw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXSCREEN);
                    vh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYSCREEN);
                }
                int safeVw = Math.Max(1, vw);
                int safeVh = Math.Max(1, vh);
                outX = vx + Math.Min(safeVw - 1, Math.Max(0, (int)Math.Round(nx * safeVw)));
                outY = vy + Math.Min(safeVh - 1, Math.Max(0, (int)Math.Round(ny * safeVh)));
                return;
            }
            if (cs == "image")
            {
                LastCaptureMeta cap;
                bool hasImgCap = (hwnd != 0)
                    ? _lastCapByHwnd.TryGetValue(hwnd, out cap)
                    : (_lastCapByHwnd.TryGetValue(0, out cap) || (cap = _lastCapAny) != null);
                if (hasImgCap && cap != null && cap.OutW > 0 && cap.OutH > 0)
                {
                    outX = cap.OrigX + Math.Min(cap.OrigW - 1, Math.Max(0, (int)Math.Round((rawX * cap.OrigW) / cap.OutW)));
                    outY = cap.OrigY + Math.Min(cap.OrigH - 1, Math.Max(0, (int)Math.Round((rawY * cap.OrigH) / cap.OutH)));
                    return;
                }
                if (hwnd != 0)
                {
                    Dictionary<string, object> exImg = new Dictionary<string, object>();
                    exImg["code"] = "NO_WINDOW_CAPTURE";
                    exImg["hwnd"] = hwnd;
                    exImg["coord_space"] = cs;
                    throw new RichStepException("No prior screenshot/crop exists for target hwnd " + hwnd.ToString(CultureInfo.InvariantCulture) + " with coord_space:'image'. Capture that window first via desktop_observe({ view: 'screenshot', hwnd: " + hwnd.ToString(CultureInfo.InvariantCulture) + " }).", exImg);
                }
            }
            if (cs == "window" && hwnd != 0)
            {
                if (NativeWin32.IsWindow(new IntPtr(hwnd)))
                {
                    NativeWin32.RECT wr = NativeWin32.GetAccurateWindowRect(new IntPtr(hwnd));
                    outX = wr.Left + (int)Math.Round(rawX);
                    outY = wr.Top + (int)Math.Round(rawY);
                    return;
                }
                LastCaptureMeta winCap;
                if (_lastCapByHwnd.TryGetValue(hwnd, out winCap) && winCap != null)
                {
                    outX = winCap.OrigX + (int)Math.Round(rawX);
                    outY = winCap.OrigY + (int)Math.Round(rawY);
                    return;
                }
                Dictionary<string, object> exWin = new Dictionary<string, object>();
                exWin["code"] = "NO_WINDOW_CAPTURE";
                exWin["hwnd"] = hwnd;
                exWin["coord_space"] = cs;
                throw new RichStepException("No valid window handle or prior screenshot exists for target hwnd " + hwnd.ToString(CultureInfo.InvariantCulture) + " with coord_space:'window'. Capture that window first via desktop_observe({ view: 'screenshot', hwnd: " + hwnd.ToString(CultureInfo.InvariantCulture) + " }).", exWin);
            }
            outX = (int)Math.Round(rawX);
            outY = (int)Math.Round(rawY);
        }

        private RichStepException BuildMissingTargetException(string baseMsg, long hwnd, string query)
        {
            List<Dictionary<string, object>> sugs = _uia.FindFuzzySuggestions(hwnd != 0 ? hwnd : _activeHwnd, query, 3);
            Dictionary<string, object> extras = new Dictionary<string, object>();
            extras["suggestions"] = sugs;
            if (sugs.Count > 0)
            {
                System.Text.StringBuilder hint = new System.Text.StringBuilder();
                hint.Append(baseMsg).Append(" | Suggestions: ");
                for (int i = 0; i < sugs.Count; i++)
                {
                    if (i > 0) hint.Append(", ");
                    hint.Append("@").Append(JsonLite.GetStr(sugs[i], "ref", ""))
                        .Append(" [").Append(JsonLite.GetStr(sugs[i], "role", "")).Append("] \"")
                        .Append(JsonLite.GetStr(sugs[i], "name", "")).Append("\" (score ")
                        .Append(JsonLite.GetInt(sugs[i], "score", 0).ToString(CultureInfo.InvariantCulture)).Append(")");
                }
                return new RichStepException(hint.ToString(), extras);
            }
            return new RichStepException(baseMsg, extras);
        }

        private static readonly string[] AllowedObserveOutputExts = new string[] { ".jpg", ".jpeg", ".png" };

        private Dictionary<string, object> HandleObserve(Dictionary<string, object> args)
        {
            if (args != null && (args.ContainsKey("path") || args.ContainsKey("save_path")))
            {
                string rawObsPath = JsonLite.GetStr(args, "path", JsonLite.GetStr(args, "save_path", null));
                if (!string.IsNullOrWhiteSpace(rawObsPath))
                    NativeWin32.ValidateSafeTempOutputPath(rawObsPath, AllowedObserveOutputExts, args.ContainsKey("path") ? "path" : "save_path");
            }
            int zx, zy, zw, zh;
            if (TryParseZoomRect(args, out zx, out zy, out zw, out zh))
            {
                Dictionary<string, object> zArgs = new Dictionary<string, object>(args);
                zArgs["x"] = zx;
                zArgs["y"] = zy;
                zArgs["width"] = zw;
                zArgs["height"] = zh;
                Dictionary<string, object> zRes = HandleCrop(zArgs);
                zRes["zoom_rect"] = new int[] { zx, zy, zw, zh };
                return zRes;
            }

            string view = JsonLite.GetStr(args, "view", "uia").Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(view)) view = "uia";
            if (view == "ocr") return HandleOcr(args);
            if (view == "screenshot" || view == "screen" || view == "image") return HandleScreenshot(args);
            if (view == "crop") return HandleCrop(args);
            if (view == "context") return HandleContext(args);
            if (view == "snapshot") return HandleSnapshot(args);
            if (view == "clipboard") return NativeWin32.GetClipboardRichInfo(JsonLite.GetBool(args, "save_image", true));
            if (view == "audio") return NativeWin32.GetAudioState();
            if (view == "system") return NativeWin32.GetSystemInfo();
            if (view != "uia")
            {
                Dictionary<string, object> badView = new Dictionary<string, object>();
                badView["ok"] = false;
                badView["error"] = "INVALID_ARGS";
                badView["detail"] = "Unknown desktop_observe view '" + view + "'. Valid views: uia, ocr, screenshot, crop, context, snapshot, clipboard, audio, system.";
                return badView;
            }

            Stopwatch sw = Stopwatch.StartNew();
            WindowInfo win = ResolveTargetWindow(args, false);
            if (win == null) throw new InvalidOperationException("No target window found");
            string mode = JsonLite.GetStr(args, "mode", "all");
            string format = JsonLite.GetStr(args, "format", "compact").Trim().ToLowerInvariant();
            bool diff = JsonLite.GetBool(args, "diff", false);
            bool forceFresh = JsonLite.GetBool(args, "fresh", false);
            int maxEl = JsonLite.GetInt(args, "max_elements", 150);
            bool autoOcr = JsonLite.GetBool(args, "auto_ocr_fallback", true);
            string engine = JsonLite.GetStr(args, "engine", "auto");
            string filter = JsonLite.GetStr(args, "filter", null);
            bool sampleColors = JsonLite.GetBool(args, "sample_colors", false);
            bool isCompact = (format == "compact");

            bool obsCacheHit = false;
            ObserveResult obs;
            if (!diff && !sampleColors && !forceFresh)
            {
                obs = _radar.GetFreshObserve(win, mode, engine, filter, maxEl, 300, autoOcr, isCompact, out obsCacheHit);
            }
            else
            {
                obs = _uia.Observe(win, mode, diff, maxEl, autoOcr, engine, filter, sampleColors, isCompact && !diff);
            }
            sw.Stop();
            Interlocked.Add(ref _totalObserveMs, sw.ElapsedMilliseconds);
            Interlocked.Increment(ref _observeCount);

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["hwnd"] = obs.Hwnd;
            res["title"] = obs.WindowTitle;
            res["process"] = obs.ProcessName;
            res["engine"] = obs.EngineUsed;
            res["format"] = isCompact ? "compact" : "full";
            res["total_elements"] = obs.TotalElements;
            res["interactive_count"] = obs.InteractiveCount;
            res["ref_count"] = obs.TotalElements;
            if (obsCacheHit) res["cache_hit"] = true;
            if (!isCompact)
            {
                res["used_ocr_fallback"] = obs.UsedOcrFallback;
                res["is_diff"] = obs.IsDiff;
            }
            // PC-3 diagnostic: never silently return empty total_elements=0 without explaining why!
            if (obs.TotalElements == 0)
            {
                bool isMinNow = win.IsMinimized || NativeWin32.IsIconic(new IntPtr(win.Hwnd)) || (win.Left <= -30000 && win.Top <= -30000);
                res["is_minimized"] = isMinNow;
                res["window_rect"] = new int[] { win.Left, win.Top, win.Right - win.Left, win.Bottom - win.Top };
                if (isMinNow)
                {
                    res["hint"] = "Window is minimized (offscreen rect). Un-minimize via desktop_windows({action:'restore', hwnd:" + win.Hwnd.ToString(CultureInfo.InvariantCulture) + ", background:false}) before observing.";
                }
                else
                {
                    res["hint"] = "UIA3 returned 0 elements (custom GPU/Canvas/game, elevated UIPI window, or uninitialized accessibility tree). Try view:'ocr' or view:'screenshot' with inline:true (or chrome-devtools MCP for Chrome).";
                }
            }
            res["dsl"] = (isCompact && !obs.IsDiff) ? Uia3Engine.FormatCompactDsl(obs, filter) : (obs.TextDsl ?? Uia3Engine.FormatFullDslPublic(obs, filter));
            return res;
        }

        private Dictionary<string, object> HandleOcr(Dictionary<string, object> args)
        {
            string lang = JsonLite.GetStr(args, "lang", "ru");
            long hwnd = JsonLite.GetLong(args, "hwnd", 0);
            string winQuery = JsonLite.GetStr(args, "window", null);
            int rx = JsonLite.GetInt(args, "x", int.MinValue);
            int ry = JsonLite.GetInt(args, "y", int.MinValue);
            int rw = JsonLite.GetInt(args, "width", 0);
            int rh = JsonLite.GetInt(args, "height", 0);

            int ox = 0, oy = 0;
            Bitmap bmp;
            bool hasExplicitWin = hwnd != 0 || !string.IsNullOrEmpty(winQuery);
            if (rx != int.MinValue && ry != int.MinValue && rw > 0 && rh > 0)
            {
                ox = rx; oy = ry;
                long cropHwnd = hwnd;
                if (hasExplicitWin)
                {
                    WindowInfo rWin = NativeWin32.FindWindow(hwnd, winQuery);
                    if (rWin == null)
                        throw new InvalidOperationException("Target window not found for OCR: " + (string.IsNullOrEmpty(winQuery) ? hwnd.ToString(CultureInfo.InvariantCulture) : winQuery));
                    cropHwnd = rWin.Hwnd;
                }
                else if (cropHwnd == 0 && _activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                {
                    cropHwnd = _activeHwnd;
                }
                IntPtr cropPtr = new IntPtr(cropHwnd);
                bool hasWin = cropHwnd != 0 && NativeWin32.IsWindow(cropPtr);
                bool winIsFg = hasWin && NativeWin32.GetForegroundWindow() == cropPtr && !NativeWin32.IsIconic(cropPtr);
                if (hasWin && !winIsFg)
                {
                    bmp = ScreenCapture.TryCropFromWindow(cropHwnd, rx, ry, rw, rh);
                    if (bmp == null)
                        throw new InvalidOperationException("Background OCR crop failed: PrintWindow returned blank/unavailable or region is outside target window");
                }
                else
                {
                    bmp = ScreenCapture.CaptureRegion(rx, ry, rw, rh);
                }
                hwnd = cropHwnd;
            }
            else
            {
                WindowInfo win = hasExplicitWin
                    ? NativeWin32.FindWindow(hwnd, winQuery)
                    : ResolveTargetWindow(args, false);
                if (hasExplicitWin && win == null)
                    throw new InvalidOperationException("Target window not found for OCR: " + (string.IsNullOrEmpty(winQuery) ? hwnd.ToString(CultureInfo.InvariantCulture) : winQuery));
                long targetHwnd = win != null ? win.Hwnd : 0;
                bool isBlankOcr;
                string capMethodOcr;
                int rawOcrW, rawOcrH;
                bmp = ScreenCapture.CaptureWindowOrRegion(targetHwnd, out ox, out oy, out isBlankOcr, out capMethodOcr, out rawOcrW, out rawOcrH);
                if (isBlankOcr)
                {
                    if (bmp != null) bmp.Dispose();
                    throw new InvalidOperationException("OCR capture failed: PrintWindow returned blank/unavailable frame (" + capMethodOcr + ")");
                }
                hwnd = targetHwnd;
                // Preserve real >8192px virtual screen coordinates when CaptureWindowOrRegion pre-scaled via fullscreen_scaled
                if (capMethodOcr == "fullscreen_scaled" && bmp != null && bmp.Width > 0 && bmp.Height > 0 && (rawOcrW > bmp.Width || rawOcrH > bmp.Height))
                {
                    args = new Dictionary<string, object>(args);
                    args["__ocr_scale_x"] = (double)rawOcrW / bmp.Width;
                    args["__ocr_scale_y"] = (double)rawOcrH / bmp.Height;
                }
            }

            using (bmp)
            {
                bool freshOcr = JsonLite.GetBool(args, "fresh", false);
                string usedLang;
                bool ocrCacheHit = false;
                List<OcrItem> items = freshOcr
                    ? WinRtOcr.RecognizeBitmap(bmp, ox, oy, lang, out usedLang)
                    : WinRtOcr.RecognizeBitmapCached(bmp, hwnd, ox, oy, lang, out usedLang, out ocrCacheHit);
                if (args.ContainsKey("__ocr_scale_x") && args["__ocr_scale_x"] is double && args.ContainsKey("__ocr_scale_y") && args["__ocr_scale_y"] is double)
                {
                    double sx = (double)args["__ocr_scale_x"];
                    double sy = (double)args["__ocr_scale_y"];
                    List<OcrItem> scaledItems = new List<OcrItem>(items.Count);
                    for (int si = 0; si < items.Count; si++)
                    {
                        OcrItem srcOi = items[si];
                        OcrItem copy = new OcrItem();
                        copy.Index = srcOi.Index;
                        copy.Text = srcOi.Text;
                        copy.Left = ox + (int)Math.Round((srcOi.Left - ox) * sx);
                        copy.Right = ox + (int)Math.Round((srcOi.Right - ox) * sx);
                        copy.Top = oy + (int)Math.Round((srcOi.Top - oy) * sy);
                        copy.Bottom = oy + (int)Math.Round((srcOi.Bottom - oy) * sy);
                        copy.Cx = (copy.Left + copy.Right) / 2;
                        copy.Cy = (copy.Top + copy.Bottom) / 2;
                        scaledItems.Add(copy);
                    }
                    items = scaledItems;
                }
                _uia.RegisterOcrElements(hwnd, items);

                bool includeItems = JsonLite.GetBool(args, "include_items", false);
                List<object> list = includeItems ? new List<object>(items.Count) : null;
                System.Text.StringBuilder dsl = new System.Text.StringBuilder();
                for (int i = 0; i < items.Count; i++)
                {
                    OcrItem o = items[i];
                    if (includeItems)
                    {
                        Dictionary<string, object> row = new Dictionary<string, object>();
                        row["id"] = "O" + o.Index.ToString(CultureInfo.InvariantCulture);
                        row["text"] = o.Text;
                        row["cx"] = o.Cx;
                        row["cy"] = o.Cy;
                        row["rect"] = new int[] { o.Left, o.Top, o.Right - o.Left, o.Bottom - o.Top };
                        list.Add(row);
                    }
                    if (dsl.Length > 0) dsl.Append('\n');
                    dsl.AppendFormat(CultureInfo.InvariantCulture, "[O{0}] \"{1}\" ({2},{3})", o.Index, o.Text, o.Cx, o.Cy);
                }

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["lang"] = usedLang;
                res["count"] = items.Count;
                if (ocrCacheHit) res["cache_hit"] = true;
                res["dsl"] = dsl.ToString();
                if (includeItems) res["items"] = list;
                return res;
            }
        }

        private Dictionary<string, object> HandleScreenshot(Dictionary<string, object> args)
        {
            string outPath = JsonLite.GetStr(args, "path", JsonLite.GetStr(args, "save_path", null));
            if (!string.IsNullOrWhiteSpace(outPath))
                outPath = NativeWin32.ValidateSafeTempOutputPath(outPath, AllowedObserveOutputExts, args.ContainsKey("path") ? "path" : "save_path");
            bool fullScreen = JsonLite.GetBool(args, "full_screen", false);
            long hwnd = 0;
            WindowInfo resolvedWin = null;
            if (!fullScreen)
            {
                bool hasExplicit = JsonLite.GetLong(args, "hwnd", 0) != 0 || !string.IsNullOrEmpty(JsonLite.GetStr(args, "window", null));
                resolvedWin = ResolveTargetWindow(args, false);
                if (hasExplicit && resolvedWin == null)
                    throw new InvalidOperationException("Target window not found for screenshot: " + JsonLite.GetStr(args, "window", JsonLite.GetStr(args, "hwnd", "")));
                if (resolvedWin != null) hwnd = resolvedWin.Hwnd;
            }
            return CaptureScreenshot(args, hwnd, resolvedWin, outPath, false);
        }

        private string ScreenshotBaseline(long hwnd, WindowInfo w, string since)
        {
            LastCaptureMeta previous;
            // A hash supplied by the caller is not evidence that we have a
            // coordinate mapping for this particular window in this process.
            if (!_lastCapByHwnd.TryGetValue(hwnd, out previous)) return null;
            // A dHash is translation-invariant. A moved window (or an earlier crop)
            // must produce a new image and coordinate mapping even if it looks identical.
            if (w != null && (previous.OrigX != w.Left || previous.OrigY != w.Top ||
                previous.OrigW != w.Right - w.Left || previous.OrigH != w.Bottom - w.Top))
                return null;
            return string.IsNullOrEmpty(since) ? previous.FrameHash : since;
        }

        private Dictionary<string, object> CaptureScreenshot(Dictionary<string, object> args,
            long hwnd, WindowInfo resolvedWin, string outPath, bool after)
        {
            bool som = !after && JsonLite.GetBool(args, "som", false);
            bool annotated = !after && JsonLite.GetBool(args, "annotated", false);
            bool drawSom = som || annotated;
            bool grid = JsonLite.GetBool(args, "grid", false);
            bool onlyIfChanged = JsonLite.GetBool(args, "only_if_changed", false);
            string sinceHash = JsonLite.GetStr(args, "since_hash", null);
            if (onlyIfChanged) sinceHash = ScreenshotBaseline(hwnd, resolvedWin, sinceHash);
            bool inline = JsonLite.GetBool(args, "inline", true);
            int maxWidth = JsonLite.GetInt(args, "max_width", after && inline ? 768 : 1280);
            int quality = JsonLite.GetInt(args, "quality", after && inline ? 55 : 78);
            bool saveToDisk = (after && !inline) || !string.IsNullOrEmpty(outPath) || JsonLite.GetBool(args, "save_to_disk", !inline);

            List<ElementInfo> els = null;
            if (drawSom && hwnd != 0)
            {
                // Strict per-HWND lookup with TTL prevents stamping another window's badges onto this screenshot!
                els = _uia.GetStrictCachedElements(hwnd, 8000);
                if (els == null)
                {
                    WindowInfo w = resolvedWin ?? NativeWin32.GetWindowInfoByHwnd(hwnd);
                    if (w != null) els = _uia.Observe(w, "all", false, 150, false, "auto", null, false, true).Elements;
                }
            }

            bool unchanged;
            string frameHash;
            CaptureResult cap = ScreenCapture.SaveAnnotatedScreenshotIfChanged(
                hwnd, els, drawSom, grid, maxWidth, quality, outPath, inline, saveToDisk,
                sinceHash, onlyIfChanged ? 2 : -1, out unchanged, out frameHash);
            if (unchanged)
            {
                Dictionary<string, object> unch = new Dictionary<string, object>();
                unch["changed"] = false;
                unch["frame_hash"] = frameHash;
                unch["hwnd"] = hwnd;
                return unch;
            }
            if (cap.IsBlankFallback)
            {
                RecordCaptureMeta(hwnd, null);
                Dictionary<string, object> blankErr = new Dictionary<string, object>();
                blankErr["ok"] = false;
                blankErr["error"] = !string.IsNullOrEmpty(cap.CaptureWarning) ? cap.CaptureWarning : "Window capture failed (PrintWindow returned blank frame)";
                blankErr["capture_blank"] = true;
                blankErr["capture_method"] = cap.CaptureMethod ?? "blank_fallback";
                blankErr["hwnd"] = hwnd;
                return blankErr;
            }
            RecordCaptureMeta(hwnd, cap);
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["changed"] = true;
            res["frame_hash"] = cap.FrameHash ?? frameHash;
            res["path"] = cap.Path;
            res["hwnd"] = hwnd;
            if (!string.IsNullOrEmpty(cap.CaptureMethod)) res["capture_method"] = cap.CaptureMethod;
            if (drawSom) res["annotated"] = true;
            res["origin"] = new int[] { cap.OrigX, cap.OrigY };
            res["orig_size"] = new int[] { cap.OrigWidth, cap.OrigHeight };
            res["out_size"] = new int[] { cap.OutWidth, cap.OutHeight };
            res["scale"] = cap.Scale;
            if (cap.Scale > 0.01 && cap.Scale < 0.999)
            {
                res["coord_scale"] = Math.Round(1.0 / cap.Scale, 4);
                res["click_coords_note"] = "Image is downscaled; use coord_space:'image' or multiply image pixel (x,y) by coord_scale and add origin to get screen coordinates.";
            }
            if (inline && !string.IsNullOrEmpty(cap.Base64Jpeg))
            {
                res["_inline_image_base64"] = cap.Base64Jpeg;
                if (!string.IsNullOrEmpty(cap.MimeType)) res["_inline_image_mime"] = cap.MimeType;
            }
            return res;
        }

        private Dictionary<string, object> HandleCrop(Dictionary<string, object> args)
        {
            string outPath = JsonLite.GetStr(args, "path", JsonLite.GetStr(args, "save_path", null));
            if (!string.IsNullOrWhiteSpace(outPath))
                outPath = NativeWin32.ValidateSafeTempOutputPath(outPath, AllowedObserveOutputExts, args.ContainsKey("path") ? "path" : "save_path");
            int x = JsonLite.GetInt(args, "x", 0);
            int y = JsonLite.GetInt(args, "y", 0);
            int w = JsonLite.GetInt(args, "width", 300);
            int h = JsonLite.GetInt(args, "height", 200);
            bool hasGridStep = args.ContainsKey("grid_step");
            bool showGrid = JsonLite.GetBool(args, "grid", false);
            int gridStep = hasGridStep
                ? Math.Max(0, JsonLite.GetInt(args, "grid_step", 0))
                : (showGrid ? 50 : 0);
            bool inline = JsonLite.GetBool(args, "inline", true);
            bool saveToDisk = !string.IsNullOrWhiteSpace(outPath) || JsonLite.GetBool(args, "save_to_disk", !inline);

            long hwnd = JsonLite.GetLong(args, "hwnd", 0);
            string cropWinQ = JsonLite.GetStr(args, "window", null);
            if (hwnd != 0 && !NativeWin32.IsWindow(new IntPtr(hwnd)))
                throw new InvalidOperationException("Target window handle not found for crop: " + hwnd.ToString(CultureInfo.InvariantCulture));
            if (hwnd == 0 && !string.IsNullOrEmpty(cropWinQ))
            {
                WindowInfo targetWin = ResolveTargetWindow(args, false);
                if (targetWin == null)
                    throw new InvalidOperationException("Target window not found for crop: " + cropWinQ);
                hwnd = targetWin.Hwnd;
            }
            if (hwnd == 0) hwnd = _activeHwnd;
            CaptureResult cap = ScreenCapture.SaveCrop(x, y, w, h, gridStep, outPath, inline, hwnd, saveToDisk);
            if (cap.IsBlankFallback)
            {
                Dictionary<string, object> blankErr = new Dictionary<string, object>();
                blankErr["ok"] = false;
                blankErr["error"] = !string.IsNullOrEmpty(cap.CaptureWarning) ? cap.CaptureWarning : "Crop capture failed (PrintWindow returned blank frame)";
                blankErr["capture_blank"] = true;
                blankErr["capture_method"] = cap.CaptureMethod ?? "blank_fallback";
                if (hwnd != 0) blankErr["hwnd"] = hwnd;
                return blankErr;
            }
            RecordCaptureMeta(hwnd, cap);
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["path"] = cap.Path;
            if (hwnd != 0) res["hwnd"] = hwnd;
            if (!string.IsNullOrEmpty(cap.CaptureMethod)) res["capture_method"] = cap.CaptureMethod;
            res["frame_hash"] = cap.FrameHash ?? "";
            res["origin"] = new int[] { cap.OrigX, cap.OrigY };
            res["orig_size"] = new int[] { cap.OrigWidth, cap.OrigHeight };
            res["size"] = new int[] { cap.OutWidth, cap.OutHeight };
            res["scale"] = 1.0;
            if (inline && !string.IsNullOrEmpty(cap.Base64Jpeg))
            {
                res["_inline_image_base64"] = cap.Base64Jpeg;
                if (!string.IsNullOrEmpty(cap.MimeType)) res["_inline_image_mime"] = cap.MimeType;
            }
            return res;
        }

        private WindowSignal _liveWindow;
        private long ResolveBgTargetHwndAtPoint(int screenX, int screenY)
        {
            if (_liveWindow != null)
                return _liveWindow.Bound && _activeHwnd == _liveWindow.Handle ? _activeHwnd : 0;
            if (_activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                return _activeHwnd;
            if (screenX != int.MinValue && screenY != int.MinValue)
            {
                NativeWin32.POINT pt;
                pt.X = screenX;
                pt.Y = screenY;
                IntPtr hit = NativeWin32.WindowFromPoint(pt);
                if (hit != IntPtr.Zero)
                {
                    IntPtr root = NativeWin32.GetAncestor(hit, NativeWin32.GA_ROOT);
                    if (root == IntPtr.Zero) root = hit;
                    int pid;
                    NativeWin32.GetWindowThreadProcessId(root, out pid);
                    string proc = (NativeWin32.FastGetProcessName(pid) ?? "").ToLowerInvariant();
                    if (!NativeWin32.IsHostAntigravityProcess(pid, proc))
                        return root.ToInt64();
                }
            }
            return 0;
        }

        private Dictionary<string, object> HandleAct(Dictionary<string, object> args)
        {
            string type = JsonLite.GetStr(args, "type", JsonLite.GetStr(args, "action", "click")).ToLowerInvariant();
            string mode = JsonLite.GetStr(args, "mode", "auto").ToLowerInvariant();
            string typeModeTop = JsonLite.GetStr(args, "type_mode", "").ToLowerInvariant();
            if (_preferBackground && (mode == "physical" || typeModeTop == "physical"))
                throw new InvalidOperationException("Background mode refused explicit physical mode for '" + type + "'. Pass background: false to allow foreground physical input.");
            string cursor = JsonLite.GetStr(args, "cursor", PcConfig.Current.CursorMode).ToLowerInvariant();
            int moveMs = JsonLite.GetInt(args, "move_ms", 0);
            string id = JsonLite.GetStr(args, "ref", JsonLite.GetStr(args, "id", null));
            string coordSpace = JsonLite.GetStr(args, "coord_space", _defaultCoordSpace).Trim().ToLowerInvariant();
            string button = JsonLite.GetStr(args, "button", "left");
            int clicks = JsonLite.GetInt(args, "clicks", 1);
            bool hasRawXY = args.ContainsKey("x") && args.ContainsKey("y") && args["x"] != null && args["y"] != null;
            int x = JsonLite.GetInt(args, "x", int.MinValue);
            int y = JsonLite.GetInt(args, "y", int.MinValue);
            if (hasRawXY && coordSpace != "screen" && coordSpace.Length > 0)
            {
                long csHwnd = JsonLite.GetLong(args, "hwnd", _activeHwnd);
                string csWinQ = JsonLite.GetStr(args, "window", null);
                if (csHwnd == 0 && !string.IsNullOrEmpty(csWinQ))
                {
                    WindowInfo csWin = ResolveTargetWindow(args, false);
                    if (csWin == null)
                        throw new InvalidOperationException("Target window not found for coord_space:'" + coordSpace + "': " + csWinQ);
                    csHwnd = csWin.Hwnd;
                }
                TranslateCoordPair(coordSpace, csHwnd, JsonLite.GetDouble(args, "x", x), JsonLite.GetDouble(args, "y", y), out x, out y);
            }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["type"] = type;

            if (type == "read_id" || (type == "read" && !string.IsNullOrEmpty(id)))
            {
                string cleanId = Uia3Engine.NormalizeElementRef(id);
                ElementInfo el = _uia.ResolveCachedRef(_activeHwnd, cleanId);
                if (el == null) throw BuildMissingTargetException("Element ref not in cache: " + id, _activeHwnd, id);
                res["ref"] = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
                res["id"] = el.Id;
                res["name"] = el.Name ?? "";
                res["role"] = Uia3Engine.CompactRoleName(el.ControlTypeId, el.ShortType);
                res["text"] = _uia.ReadSingleElementText(_activeHwnd, el);
                res["rect"] = new int[] { el.Left, el.Top, Math.Max(0, el.Right - el.Left), Math.Max(0, el.Bottom - el.Top) };
                if (el.ToggleState >= 0) res["toggle_state"] = el.ToggleState;
                return res;
            }

            if (type == "hover" || type == "hover_id")
            {
                if (!string.IsNullOrEmpty(id))
                {
                    string cleanId = Uia3Engine.NormalizeElementRef(id);
                    ElementInfo el = _uia.ResolveCachedRef(_activeHwnd, cleanId);
                    if (el == null) throw BuildMissingTargetException("Element ref not in cache: " + id, _activeHwnd, id);
                    x = el.Cx; y = el.Cy;
                    res["ref"] = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
                }
                if (x == int.MinValue || y == int.MinValue) throw new ArgumentException("hover requires @eN ref or x y coordinates");
                if (_preferBackground)
                {
                    long bgTarget = ResolveBgTargetHwndAtPoint(x, y);
                    if (bgTarget == 0)
                        throw new InvalidOperationException("Background mode refused physical hover because no target window is bound. Pass window/hwnd or background: false.");
                    int cxClient, cyClient;
                    IntPtr child = NativeWin32.ResolveDeepChildAtScreenPoint(new IntPtr(bgTarget), x, y, out cxClient, out cyClient);
                    NativeWin32.PostMessage(child != IntPtr.Zero ? child : new IntPtr(bgTarget), NativeWin32.WM_MOUSEMOVE, IntPtr.Zero, NativeWin32.MakeLParam(cxClient, cyClient));
                    res["hwnd"] = bgTarget; res["x"] = x; res["y"] = y; res["background"] = true; res["method"] = "Win32.PostMessage(WM_MOUSEMOVE)";
                }
                else
                {
                    InputEngine.MoveCursor(x, y, cursor, moveMs);
                    res["x"] = x; res["y"] = y; res["cursor"] = cursor;
                }
                return res;
            }

            if (type == "click_id" || type == "double_click_id" || type == "right_click_id" ||
                type == "invoke_id" || type == "set_value_id" || type == "toggle_id" || type == "select_id" || type == "focus_id" ||
                ((type == "click" || type == "double_click" || type == "right_click" || type == "dblclick" || type == "rclick" || type == "type" || type == "toggle" || type == "select") && !string.IsNullOrEmpty(id)))
            {
                if (string.IsNullOrEmpty(id)) throw new ArgumentException("Missing element id/ref");
                string cleanId = Uia3Engine.NormalizeElementRef(id);
                ElementInfo el = _uia.ResolveCachedRef(_activeHwnd, cleanId);
                if (el == null)
                {
                    // Seamless fallback to _scanRegistry if click_id is called with a scan_feed badge number!
                    int scanNum;
                    string numPart = (cleanId.Length >= 2 && (cleanId[0] == 'e' || cleanId[0] == 'E')) ? cleanId.Substring(1) : cleanId;
                    if (int.TryParse(numPart, NumberStyles.Integer, CultureInfo.InvariantCulture, out scanNum) && _scanRegistry.ContainsKey(scanNum))
                    {
                        return ExecuteClickScan(scanNum);
                    }
                    throw BuildMissingTargetException("Element ref not in cache (run desktop_observe or after:'som' first): " + id, _activeHwnd, id);
                }

                bool isSetVal = (type == "set_value_id" || type == "type");
                bool isToggle = (type == "toggle_id" || type == "toggle");
                bool isSelect = (type == "select_id" || type == "select");
                bool isFocusEl = (type == "focus_id");
                if (type == "double_click_id" || type == "double_click" || type == "dblclick") { clicks = 2; button = "left"; }
                else if (type == "right_click_id" || type == "right_click" || type == "rclick") { clicks = 1; button = "right"; }

                bool allowGhost = (mode == "auto" || mode == "pattern") && clicks == 1 && button == "left" && !cleanId.StartsWith("O", StringComparison.OrdinalIgnoreCase);
                if (type == "invoke_id" || isSetVal || isToggle || isSelect || isFocusEl) allowGhost = true;

                if (allowGhost)
                {
                    string ghostAction = isSetVal ? "set_value" : (isToggle ? "toggle" : (isSelect ? "select" : (isFocusEl ? "focus" : "invoke")));
                    string val = JsonLite.GetStr(args, "text", JsonLite.GetStr(args, "value", ""));
                    string method;
                    if (isFocusEl && _preferBackground)
                    {
                        // Avoid stealing global foreground focus in background mode: send WM_SETFOCUS to element HWND/child
                        IntPtr fTarget = (el.NativeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(el.NativeHwnd)))
                            ? new IntPtr(el.NativeHwnd)
                            : new IntPtr(_activeHwnd);
                        if (fTarget != IntPtr.Zero) NativeWin32.PostMessage(fTarget, 0x0007u, IntPtr.Zero, IntPtr.Zero);
                        res["id"] = el.Id; res["ref"] = el.Ref ?? ("e" + el.Id); res["method"] = "Win32.PostMessage(WM_SETFOCUS)"; res["ghost"] = true; res["background"] = true;
                        ApplyAfterVerify(args, res);
                        return res;
                    }
                    if (_uia.GhostAct(_activeHwnd, el, ghostAction, val, out method, _preferBackground))
                    {
                        if (isSetVal && JsonLite.GetBool(args, "enter", false) && _activeHwnd != 0)
                        {
                            Thread.Sleep(12);
                            long enterTarget;
                            if (el.NativeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(el.NativeHwnd)))
                            {
                                enterTarget = el.NativeHwnd;
                                InputEngine.SetBgKeyboardTarget(_activeHwnd, new IntPtr(el.NativeHwnd));
                            }
                            else
                            {
                                // Avoid blindly sending Enter to window center when element has no child HWND:
                                // route Enter to the exact deep child HWND under (el.Cx, el.Cy).
                                int dummyCx, dummyCy;
                                IntPtr childAtEl = NativeWin32.ResolveDeepChildAtScreenPoint(new IntPtr(_activeHwnd), el.Cx, el.Cy, out dummyCx, out dummyCy);
                                if (childAtEl != IntPtr.Zero)
                                    InputEngine.SetBgKeyboardTarget(_activeHwnd, childAtEl);
                                enterTarget = _activeHwnd;
                            }
                            if (!InputEngine.BgSendKey(enterTarget, "Enter", 1))
                                throw new InvalidOperationException(InputEngine.FormatBgFailure("BgSendKey(Enter)"));
                        }
                        res["id"] = el.Id;
                        res["ref"] = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
                        res["method"] = method;
                        res["ghost"] = true;
                        res["background"] = true;
                        ApplyAfterVerify(args, res);
                        return res;
                    }
                    if (mode == "pattern")
                        throw new InvalidOperationException("Ghost pattern execution failed for element " + id);
                }

                // Background Win32 PostMessage fallback (ZERO cursor hijack & ZERO focus steal!)
                if (_preferBackground)
                {
                    if (_activeHwnd == 0 || !NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                    {
                        throw new InvalidOperationException("Background mode refused physical click on element " + id + " because no target window is bound. Bind a window or pass background: false.");
                    }
                    if (isSetVal)
                    {
                        string val = JsonLite.GetStr(args, "text", JsonLite.GetStr(args, "value", ""));
                        if (!InputEngine.BgClick(_activeHwnd, el.Cx, el.Cy, "left", 1))
                            throw new InvalidOperationException(InputEngine.FormatBgFailure("BgClick"));
                        Thread.Sleep(16);
                        if (!InputEngine.BgTypeText(_activeHwnd, val, JsonLite.GetBool(args, "clear", false), JsonLite.GetBool(args, "enter", false)))
                            throw new InvalidOperationException(InputEngine.FormatBgFailure("BgTypeText"));
                        res["method"] = "Win32.BgClick+BgType";
                    }
                    else
                    {
                        if (!InputEngine.BgClick(_activeHwnd, el.Cx, el.Cy, button, clicks))
                            throw new InvalidOperationException(InputEngine.FormatBgFailure("BgClick"));
                        res["method"] = "Win32.BgClick";
                    }
                    res["id"] = el.Id;
                    res["ref"] = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
                    res["x"] = el.Cx;
                    res["y"] = el.Cy;
                    res["ghost"] = true;
                    res["background"] = true;
                    string bgHintEl = InputEngine.GetBgInputHint(_activeHwnd, InputEngine.LastBgTargetClass);
                    if (!string.IsNullOrEmpty(bgHintEl)) res["bg_hint"] = bgHintEl;
                    ApplyAfterVerify(args, res);
                    return res;
                }

                // Physical fallback — focus target window & clamp coordinates safely inside visible window bounds
                int clickX = el.Cx;
                int clickY = el.Cy;
                if (_activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                {
                    NativeWin32.FocusWindow(new IntPtr(_activeHwnd));
                    NativeWin32.RECT wr = NativeWin32.GetAccurateWindowRect(new IntPtr(_activeHwnd));
                    if (wr.Right - wr.Left > 20 && wr.Bottom - wr.Top > 20)
                    {
                        if (clickX < wr.Left + 2) clickX = wr.Left + 2;
                        else if (clickX > wr.Right - 2) clickX = wr.Right - 2;
                        if (clickY < wr.Top + 2) clickY = wr.Top + 2;
                        else if (clickY > wr.Bottom - 2) clickY = wr.Bottom - 2;
                    }
                    EnsureForegroundTargetReady(_activeHwnd, clickX, clickY, isSetVal);
                }
                if (isSetVal)
                {
                    InputEngine.Click(clickX, clickY, "left", 1, cursor, moveMs);
                    Thread.Sleep(16);
                    string val = JsonLite.GetStr(args, "text", JsonLite.GetStr(args, "value", ""));
                    InputEngine.TypeText(val, "auto", JsonLite.GetBool(args, "clear", true), JsonLite.GetBool(args, "enter", false));
                    res["method"] = "SendInput.Click+Type";
                }
                else
                {
                    InputEngine.Click(clickX, clickY, button, clicks, cursor, moveMs);
                    res["method"] = "SendInput.Click";
                }
                res["id"] = el.Id;
                res["ref"] = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
                res["x"] = clickX;
                res["y"] = clickY;
                res["ghost"] = false;
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "click" || type == "double_click" || type == "right_click")
            {
                if (x == int.MinValue || y == int.MinValue) throw new ArgumentException("Missing x/y coordinates");
                if (type == "double_click") clicks = 2;
                if (type == "right_click") button = "right";
                if (_preferBackground && mode != "physical")
                {
                    long bgTarget = ResolveBgTargetHwndAtPoint(x, y);
                    if (bgTarget == 0)
                        throw new InvalidOperationException("Background mode refused physical cursor click because no non-Antigravity target window is bound or under (" + x + "," + y + "). Pass window/hwnd or background: false.");
                    if (!InputEngine.BgClick(bgTarget, x, y, button, clicks))
                        throw new InvalidOperationException(InputEngine.FormatBgFailure("BgClick"));
                    res["hwnd"] = bgTarget; res["x"] = x; res["y"] = y; res["background"] = true; res["ghost"] = true; res["method"] = "Win32.BgClick";
                    string bgHintRaw = InputEngine.GetBgInputHint(bgTarget, InputEngine.LastBgTargetClass);
                    if (!string.IsNullOrEmpty(bgHintRaw)) res["bg_hint"] = bgHintRaw;
                }
                else
                {
                    long explicitFg = _explicitTargetHwnd;
                    if (explicitFg == 0 && (args.ContainsKey("hwnd") || args.ContainsKey("window")))
                    {
                        WindowInfo cw = ResolveTargetWindow(args, false);
                        if (cw != null) explicitFg = cw.Hwnd;
                    }
                    EnsureForegroundTargetReady(explicitFg, x, y, false);
                    InputEngine.Click(x, y, button, clicks, cursor, moveMs);
                    res["x"] = x; res["y"] = y; res["cursor"] = cursor; res["method"] = "SendInput.Click";
                }
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "move")
            {
                if (_preferBackground && mode != "physical")
                    throw new InvalidOperationException("Background mode refused foreground cursor verb 'move'. Use UIA/background verbs or pass background: false.");
                if (x == int.MinValue || y == int.MinValue) throw new ArgumentException("Missing x/y coordinates");
                InputEngine.MoveCursor(x, y, cursor, moveMs);
                res["x"] = x; res["y"] = y; res["cursor"] = cursor;
                return res;
            }

            if (type == "drag")
            {
                if (_preferBackground && mode != "physical")
                    throw new InvalidOperationException("Background mode refused foreground cursor verb 'drag'. Use UIA/background verbs or pass background: false.");
                string refFrom = JsonLite.GetStr(args, "from_ref", null);
                string refTo = JsonLite.GetStr(args, "to_ref", null);
                int x2 = JsonLite.GetInt(args, "x2", int.MinValue);
                int y2 = JsonLite.GetInt(args, "y2", int.MinValue);
                if (!string.IsNullOrEmpty(refFrom))
                {
                    ElementInfo eFrom = _uia.ResolveCachedRef(_activeHwnd, refFrom);
                    if (eFrom == null) throw BuildMissingTargetException("Drag source ref not in cache: " + refFrom, _activeHwnd, refFrom);
                    x = eFrom.Cx; y = eFrom.Cy;
                }
                if (!string.IsNullOrEmpty(refTo))
                {
                    ElementInfo eTo = _uia.ResolveCachedRef(_activeHwnd, refTo);
                    if (eTo == null) throw BuildMissingTargetException("Drag target ref not in cache: " + refTo, _activeHwnd, refTo);
                    x2 = eTo.Cx; y2 = eTo.Cy;
                }
                else if (args.ContainsKey("x2") && args.ContainsKey("y2") && coordSpace != "screen" && coordSpace.Length > 0)
                {
                    long csHwnd = JsonLite.GetLong(args, "hwnd", _activeHwnd);
                    string csWinQ = JsonLite.GetStr(args, "window", null);
                    if (csHwnd == 0 && !string.IsNullOrEmpty(csWinQ))
                    {
                        WindowInfo csWin = ResolveTargetWindow(args, false);
                        if (csWin == null)
                            throw new InvalidOperationException("Target window not found for coord_space:'" + coordSpace + "': " + csWinQ);
                        csHwnd = csWin.Hwnd;
                    }
                    TranslateCoordPair(coordSpace, csHwnd, JsonLite.GetDouble(args, "x2", x2), JsonLite.GetDouble(args, "y2", y2), out x2, out y2);
                }
                if (x == int.MinValue || y == int.MinValue || x2 == int.MinValue || y2 == int.MinValue)
                    throw new ArgumentException("Missing drag coordinates x,y,x2,y2 (or @e1 @e2 refs)");
                string dragCursor = JsonLite.GetStr(args, "cursor", "turbo").ToLowerInvariant();
                if (dragCursor == "human") InputEngine.MoveSmooth(x, y, moveMs);
                int steps = JsonLite.GetInt(args, "steps", 4);
                int stepDelay = JsonLite.GetInt(args, "step_delay_ms", 2);
                int preDelay = JsonLite.GetInt(args, "pre_delay_ms", 2);
                int postDelay = JsonLite.GetInt(args, "post_delay_ms", 2);
                InputEngine.Drag(x, y, x2, y2, button, steps, stepDelay, preDelay, postDelay);
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "polyline")
            {
                if (_preferBackground && mode != "physical")
                    throw new InvalidOperationException("Background mode refused foreground cursor verb 'polyline'. Use desktop_paint background mode or pass background: false.");
                List<object> rawPts = JsonLite.GetList(args, "points");
                if (rawPts == null || rawPts.Count < 2)
                    throw new ArgumentException("Missing polyline points array (need >= 2)");
                List<int[]> pts = new List<int[]>(rawPts.Count);
                for (int i = 0; i < rawPts.Count; i++)
                {
                    List<object> pair = rawPts[i] as List<object>;
                    if (pair != null && pair.Count >= 2)
                    {
                        int px = Convert.ToInt32(pair[0], CultureInfo.InvariantCulture);
                        int py = Convert.ToInt32(pair[1], CultureInfo.InvariantCulture);
                        pts.Add(new int[] { px, py });
                    }
                }
                int stepDelay = JsonLite.GetInt(args, "step_delay_ms", 2);
                InputEngine.Polyline(pts, button, stepDelay);
                res["points_count"] = pts.Count;
                return res;
            }

            if (type == "scroll_into_view")
            {
                if (string.IsNullOrEmpty(id)) throw new ArgumentException("Missing element id for scroll_into_view");
                string cleanId = Uia3Engine.NormalizeElementRef(id);
                ElementInfo el = _uia.ResolveCachedRef(_activeHwnd, cleanId);
                if (el == null) throw BuildMissingTargetException("Element ref not in cache: " + id, _activeHwnd, id);
                string method;
                if (!_uia.GhostAct(_activeHwnd, el, "scroll_into_view", "", out method, true))
                    throw new InvalidOperationException("Element does not support ScrollItemPattern: " + id);
                res["id"] = el.Id;
                res["ref"] = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
                res["method"] = method;
                res["background"] = true;
                return res;
            }

            if (type == "click_name")
            {
                string nameQ = JsonLite.GetStr(args, "name", JsonLite.GetStr(args, "query", JsonLite.GetStr(args, "text", JsonLite.GetStr(args, "target", ""))));
                bool hasExplicit = JsonLite.GetLong(args, "hwnd", 0) != 0 || !string.IsNullOrEmpty(JsonLite.GetStr(args, "window", null));
                WindowInfo w = hasExplicit ? ResolveTargetWindow(args, false) : ResolveTargetWindow(args);
                if (hasExplicit && w == null)
                    throw new InvalidOperationException("Target window not found for click_name: " + JsonLite.GetStr(args, "window", JsonLite.GetStr(args, "hwnd", "")));
                string healStage;
                ElementInfo found = _uia.FindSelfHealingByName(w, nameQ, true, out healStage);
                if (found == null) throw BuildMissingTargetException("Element not found by name (even after RU/EN + OCR self-healing): " + nameQ, w != null ? w.Hwnd : _activeHwnd, nameQ);
                Dictionary<string, object> sub = new Dictionary<string, object>(args);
                sub["type"] = "click_id";
                sub["id"] = found.Id;
                Dictionary<string, object> outAct = HandleAct(sub);
                outAct["heal_stage"] = healStage;
                outAct["matched_name"] = found.Name;
                return outAct;
            }

            if (type == "set_value_name" || type == "type_name")
            {
                string nameQ = JsonLite.GetStr(args, "name", JsonLite.GetStr(args, "query", JsonLite.GetStr(args, "target", "")));
                bool hasExplicit = JsonLite.GetLong(args, "hwnd", 0) != 0 || !string.IsNullOrEmpty(JsonLite.GetStr(args, "window", null));
                WindowInfo w = hasExplicit ? ResolveTargetWindow(args, false) : ResolveTargetWindow(args);
                if (hasExplicit && w == null)
                    throw new InvalidOperationException("Target window not found for " + type + ": " + JsonLite.GetStr(args, "window", JsonLite.GetStr(args, "hwnd", "")));
                string healStage;
                ElementInfo found = _uia.FindSelfHealingByName(w, nameQ, false, out healStage);
                if (found == null) throw BuildMissingTargetException("Element not found by name: " + nameQ, w != null ? w.Hwnd : _activeHwnd, nameQ);
                Dictionary<string, object> sub = new Dictionary<string, object>(args);
                sub["type"] = "set_value_id";
                sub["id"] = found.Id;
                Dictionary<string, object> outAct = HandleAct(sub);
                outAct["heal_stage"] = healStage;
                return outAct;
            }

            if (type == "scroll")
            {
                if (!string.IsNullOrEmpty(id))
                {
                    ElementInfo scrollEl = _uia.ResolveCachedRef(_activeHwnd, id);
                    if (scrollEl == null) throw BuildMissingTargetException("Scroll element ref not in cache: " + id, _activeHwnd, id);
                    x = scrollEl.Cx;
                    y = scrollEl.Cy;
                    res["ref"] = !string.IsNullOrEmpty(scrollEl.Ref) ? scrollEl.Ref : ("e" + scrollEl.Id);
                }
                int dy = JsonLite.GetInt(args, "delta_y", JsonLite.GetInt(args, "dy", JsonLite.GetInt(args, "delta", JsonLite.GetInt(args, "amount", -5))));
                int dx = JsonLite.GetInt(args, "delta_x", JsonLite.GetInt(args, "dx", 0));
                WindowInfo sw = ResolveTargetWindow(args, false);
                if (x == int.MinValue || y == int.MinValue)
                {
                    if (sw != null)
                    {
                        if (!_preferBackground && !sw.IsForeground) NativeWin32.FocusWindow(new IntPtr(sw.Hwnd));
                        x = (sw.Left + sw.Right) / 2;
                        y = sw.Top + ((sw.Bottom - sw.Top) * 55) / 100;
                    }
                }
                long bgHwnd = (sw != null && sw.Hwnd != 0) ? sw.Hwnd : ResolveBgTargetHwndAtPoint(x, y);
                if (_preferBackground && mode != "physical")
                {
                    if (bgHwnd == 0 || !NativeWin32.IsWindow(new IntPtr(bgHwnd)))
                        throw new InvalidOperationException("Background mode refused physical scroll because no target window is bound. Pass window/hwnd or background: false.");
                    if (!InputEngine.BgScroll(bgHwnd, x, y, dy, dx))
                        throw new InvalidOperationException(InputEngine.FormatBgFailure("BgScroll"));
                    res["hwnd"] = bgHwnd;
                    res["background"] = true;
                    res["method"] = "Win32.BgScroll";
                }
                else
                {
                    InputEngine.Scroll(x, y, dy, dx);
                }
                res["delta_y"] = dy;
                if (dx != 0) res["delta_x"] = dx;
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "type")
            {
                string text = JsonLite.GetStr(args, "text", "");
                string tmode = JsonLite.GetStr(args, "type_mode", JsonLite.GetStr(args, "mode", "auto"));
                if (tmode == "pattern") tmode = "auto";
                bool clear = JsonLite.GetBool(args, "clear", false);
                bool enter = JsonLite.GetBool(args, "enter", false);
                if (_preferBackground && tmode != "physical")
                {
                    long bgTarget = (_activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd))) ? _activeHwnd : 0;
                    if (bgTarget == 0)
                    {
                        WindowInfo tw = ResolveTargetWindow(args, false);
                        if (tw != null && !IsAntigravityWin(tw)) bgTarget = tw.Hwnd;
                    }
                    if (bgTarget == 0)
                        throw new InvalidOperationException("Background mode refused global SendInput typing because no target window is bound. Bind a window via switch/window param or pass background: false.");
                    if (!InputEngine.BgTypeText(bgTarget, text, clear, enter))
                        throw new InvalidOperationException(InputEngine.FormatBgFailure("BgTypeText"));
                    res["hwnd"] = bgTarget;
                    res["length"] = text.Length;
                    res["type_mode"] = "background_postmessage";
                    res["background"] = true;
                }
                else
                {
                    long explicitFg = _explicitTargetHwnd;
                    if (explicitFg == 0 && (args.ContainsKey("hwnd") || args.ContainsKey("window")))
                    {
                        WindowInfo tw = ResolveTargetWindow(args, false);
                        if (tw != null) explicitFg = tw.Hwnd;
                    }
                    EnsureForegroundTargetReady(explicitFg, int.MinValue, int.MinValue, true);
                    InputEngine.TypeText(text, tmode, clear, enter);
                    res["length"] = text.Length;
                    res["type_mode"] = tmode;
                }
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "hotkey")
            {
                List<object> keysObj = JsonLite.GetList(args, "keys");
                string[] keys;
                if (keysObj != null && keysObj.Count > 0)
                {
                    keys = new string[keysObj.Count];
                    for (int i = 0; i < keysObj.Count; i++) keys[i] = Convert.ToString(keysObj[i], CultureInfo.InvariantCulture);
                }
                else
                {
                    string ks = JsonLite.GetStr(args, "keys", "");
                    keys = ParseHotkeyString(ks);
                }
                if (_preferBackground && mode != "physical")
                {
                    if (_activeHwnd == 0 || !NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                        throw new InvalidOperationException("Background mode refused foreground hotkey '" + string.Join("+", keys) + "' with no bound window. Use click_id/click_name/set_value/goto or pass background: false.");
                    if (keys.Length == 1)
                    {
                        if (!InputEngine.BgSendKey(_activeHwnd, keys[0], 1))
                            throw new InvalidOperationException(InputEngine.FormatBgFailure("BgSendKey"));
                        res["keys"] = keys;
                        res["background"] = true;
                        ApplyAfterVerify(args, res);
                        return res;
                    }
                    if (keys.Length == 2 &&
                        (keys[0].Equals("alt", StringComparison.OrdinalIgnoreCase) && keys[1].Equals("f4", StringComparison.OrdinalIgnoreCase)))
                    {
                        IntPtr closeHwnd = new IntPtr(_activeHwnd);
                        int closePid = 0;
                        NativeWin32.GetWindowThreadProcessId(closeHwnd, out closePid);
                        string closeProc = NativeWin32.FastGetProcessName(closePid);
                        if (NativeWin32.IsHostAntigravityProcess(closePid, closeProc))
                        {
                            throw new InvalidOperationException("Refused to close host Antigravity IDE window via Alt+F4 from an active turn.");
                        }
                        if (!NativeWin32.PostMessage(closeHwnd, NativeWin32.WM_CLOSE, IntPtr.Zero, IntPtr.Zero))
                        {
                            int closeErr = Marshal.GetLastWin32Error();
                            if (closeErr == 5)
                                throw new UnauthorizedAccessException("UIPI_ACCESS_DENIED: WM_CLOSE blocked because target window is elevated (win32 err=5, run as administrator)");
                            throw new InvalidOperationException("PostMessage(WM_CLOSE) failed (win32 err=" + closeErr + ")");
                        }
                        res["keys"] = keys;
                        res["background"] = true;
                        res["method"] = "WM_CLOSE";
                        ApplyAfterVerify(args, res);
                        return res;
                    }
                    throw new InvalidOperationException(
                        "Background mode refused foreground modifier hotkey '" + string.Join("+", keys) +
                        "' (prevents sending global modifier input to user's active app). Use click_id/click_name/set_value/goto, or pass background: false.");
                }
                EnsureForegroundTargetReady(_explicitTargetHwnd, int.MinValue, int.MinValue, true);
                InputEngine.SendHotkey(keys);
                res["keys"] = keys;
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "key")
            {
                string k = JsonLite.GetStr(args, "key", "");
                int repeat = JsonLite.GetInt(args, "repeat", 1);
                int holdMs = JsonLite.GetInt(args, "hold_ms", 0);
                if (holdMs > 0)
                {
                    if (_preferBackground && mode != "physical")
                        throw new InvalidOperationException("Background mode refused foreground hardware key hold. Pass background: false for foreground game/hardware holds.");
                    InputEngine.HoldKeys(new string[] { k }, holdMs);
                    res["hold_ms"] = holdMs;
                }
                else if (_preferBackground && mode != "physical")
                {
                    if (_activeHwnd == 0 || !NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                        throw new InvalidOperationException("Background mode refused global SendKey because no target window is bound. Bind a window first or pass background: false.");
                    if (!InputEngine.BgSendKey(_activeHwnd, k, repeat))
                        throw new InvalidOperationException(InputEngine.FormatBgFailure("BgSendKey"));
                    res["background"] = true;
                }
                else
                {
                    EnsureForegroundTargetReady(_explicitTargetHwnd, int.MinValue, int.MinValue, true);
                    InputEngine.SendKey(k, repeat);
                }
                res["key"] = k;
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "hold")
            {
                if (_preferBackground && mode != "physical")
                    throw new InvalidOperationException("Background mode refused foreground hardware verb 'hold'. Pass background: false for foreground game input.");
                List<object> keysObj = JsonLite.GetList(args, "keys");
                string[] keys;
                if (keysObj != null && keysObj.Count > 0)
                {
                    keys = new string[keysObj.Count];
                    for (int i = 0; i < keysObj.Count; i++) keys[i] = Convert.ToString(keysObj[i], CultureInfo.InvariantCulture);
                }
                else
                {
                    string ks = JsonLite.GetStr(args, "keys", JsonLite.GetStr(args, "key", ""));
                    keys = ks.Split(new char[] { '+', ' ', ',' }, StringSplitOptions.RemoveEmptyEntries);
                }
                int durMs = JsonLite.GetInt(args, "ms", JsonLite.GetInt(args, "duration_ms", 600));
                InputEngine.HoldKeys(keys, durMs);
                res["keys"] = keys;
                res["ms"] = durMs;
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "key_down" || type == "key_up")
            {
                if (_preferBackground && mode != "physical")
                    throw new InvalidOperationException("Background mode refused foreground hardware verb '" + type + "'. Pass background: false for foreground input.");
                string k = JsonLite.GetStr(args, "key", "");
                InputEngine.SetKeyState(k, type == "key_down");
                res["key"] = k;
                return res;
            }

            if (type == "mouse_down" || type == "mouse_up")
            {
                if (_preferBackground && mode != "physical")
                    throw new InvalidOperationException("Background mode refused foreground cursor verb '" + type + "'. Pass background: false for foreground input.");
                string btn = JsonLite.GetStr(args, "button", "left");
                InputEngine.SetMouseButtonState(btn, type == "mouse_down");
                res["button"] = btn;
                return res;
            }

            if (type == "look")
            {
                if (_preferBackground && mode != "physical")
                    throw new InvalidOperationException("Background mode refused foreground cursor verb 'look'. Pass background: false for 3D game camera input.");
                int ldx = JsonLite.GetInt(args, "dx", JsonLite.GetInt(args, "x", 0));
                int ldy = JsonLite.GetInt(args, "dy", JsonLite.GetInt(args, "y", 0));
                int durMs = JsonLite.GetInt(args, "ms", JsonLite.GetInt(args, "duration_ms", 180));
                InputEngine.LookRelative(ldx, ldy, durMs);
                res["dx"] = ldx;
                res["dy"] = ldy;
                res["ms"] = durMs;
                return res;
            }

            if (type == "game_click")
            {
                if (_preferBackground && mode != "physical")
                    throw new InvalidOperationException("Background mode refused foreground cursor verb 'game_click'. Pass background: false for foreground game input.");
                string btn = JsonLite.GetStr(args, "button", "left");
                int holdMs = JsonLite.GetInt(args, "ms", JsonLite.GetInt(args, "hold_ms", 45));
                int rep = JsonLite.GetInt(args, "repeat", JsonLite.GetInt(args, "clicks", 1));
                InputEngine.GameClick(btn, holdMs, rep);
                res["button"] = btn;
                res["ms"] = holdMs;
                return res;
            }

            if (type == "click_ocr" || type == "dclick_ocr")
            {
                string q = JsonLite.GetStr(args, "name", JsonLite.GetStr(args, "query", JsonLite.GetStr(args, "text", "")));
                bool hasExplicit = JsonLite.GetLong(args, "hwnd", 0) != 0 || !string.IsNullOrEmpty(JsonLite.GetStr(args, "window", null));
                WindowInfo w = hasExplicit ? ResolveTargetWindow(args, false) : ResolveTargetWindow(args);
                if (hasExplicit && w == null)
                    throw new InvalidOperationException("Target window not found for " + type + ": " + JsonLite.GetStr(args, "window", JsonLite.GetStr(args, "hwnd", "")));
                ElementInfo hit = _uia.FindByLiveOcr(w, q, PcConfig.Current.SelfHealSynonyms);
                if (hit == null) throw new InvalidOperationException("OCR text not found on screen: " + q);
                int clkCnt = (type == "dclick_ocr") ? 2 : 1;
                if (_preferBackground && mode != "physical")
                {
                    long bgH = (w != null && w.Hwnd != 0) ? w.Hwnd : ResolveBgTargetHwndAtPoint(hit.Cx, hit.Cy);
                    if (bgH == 0 || !NativeWin32.IsWindow(new IntPtr(bgH)))
                        throw new InvalidOperationException("Background mode refused physical OCR click because target window handle is unavailable. Pass window/hwnd or background: false.");
                    if (!InputEngine.BgClick(bgH, hit.Cx, hit.Cy, button, clkCnt))
                        throw new InvalidOperationException(InputEngine.FormatBgFailure("BgClick"));
                    res["background"] = true;
                    res["method"] = "Background.PostMessage.OCR";
                    string bgHintOcr = InputEngine.GetBgInputHint(bgH, InputEngine.LastBgTargetClass);
                    if (!string.IsNullOrEmpty(bgHintOcr)) res["bg_hint"] = bgHintOcr;
                }
                else
                {
                    if (w != null)
                    {
                        NativeWin32.FocusWindow(new IntPtr(w.Hwnd));
                        EnsureForegroundTargetReady(w.Hwnd, hit.Cx, hit.Cy, false);
                    }
                    InputEngine.Click(hit.Cx, hit.Cy, button, clkCnt, cursor, moveMs);
                    res["method"] = "SendInput.Click.OCR";
                }
                res["matched_text"] = hit.Name;
                res["x"] = hit.Cx;
                res["y"] = hit.Cy;
                ApplyAfterVerify(args, res);
                return res;
            }

            throw new ArgumentException("Unknown action type: " + type);
        }

        private Dictionary<string, object> HandleWait(Dictionary<string, object> args, byte[] visualBaseline = null)
        {
            string kind = JsonLite.GetStr(args, "kind", "visual_change").ToLowerInvariant();
            int timeoutMs = JsonLite.GetInt(args, "timeout_ms", 3000);
            if (timeoutMs < 0) timeoutMs = 0;
            if (timeoutMs > 60000) timeoutMs = 60000;
            int pollMs = JsonLite.GetInt(args, "poll_ms", 25);
            if (pollMs < 15) pollMs = 15;

            Stopwatch sw = Stopwatch.StartNew();
            byte[] baseline = null;
            long targetHwnd = JsonLite.GetLong(args, "hwnd", _activeHwnd);
            string query = JsonLite.GetStr(args, "query", JsonLite.GetStr(args, "window", ""));
            double threshold = 0.25;

            List<string> elementQueryVars = null;
            if (kind == "element")
            {
                elementQueryVars = PcConfig.Current.SelfHealSynonyms
                    ? Uia3Engine.ExpandUiSynonyms(query)
                    : new List<string>((query ?? "").ToLowerInvariant().Split(new char[] { '|' }, StringSplitOptions.RemoveEmptyEntries));
            }

            if (kind == "visual_change")
            {
                baseline = visualBaseline ?? ScreenCapture.ComputeFrameHash(targetHwnd);
            }

            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                string fs = NativeWin32.CheckFailSafe(true);
                if (fs != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fs);

                if (kind == "window")
                {
                    WindowInfo w = _radar.FindWindowCached(0, query, 0);
                    if (w != null)
                    {
                        _activeHwnd = w.Hwnd;
                        Dictionary<string, object> res = new Dictionary<string, object>();
                        res["matched"] = true;
                        res["hwnd"] = w.Hwnd;
                        res["title"] = w.Title;
                        res["wait_ms"] = sw.ElapsedMilliseconds;
                        return res;
                    }
                }
                else if (kind == "gone")
                {
                    WindowInfo w = _radar.FindWindowCached(0, query, 0);
                    if (w == null)
                    {
                        Dictionary<string, object> res = new Dictionary<string, object>();
                        res["matched"] = true;
                        res["wait_ms"] = sw.ElapsedMilliseconds;
                        return res;
                    }
                }
                else if (kind == "element")
                {
                    WindowInfo w = ResolveTargetWindow(args, false);
                    if (w != null)
                    {
                        ObserveResult obs = _uia.Observe(w, "all", false, 180, false, "auto");
                        List<string> qVars = elementQueryVars;
                        for (int qIdx = 0; qIdx < qVars.Count; qIdx++)
                        {
                            string ql = qVars[qIdx].Trim();
                            if (ql.Length == 0) continue;
                            for (int i = 0; i < obs.Elements.Count; i++)
                            {
                                ElementInfo el = obs.Elements[i];
                                if ((el.Name ?? "").ToLowerInvariant().Contains(ql) ||
                                    (el.AutomationId ?? "").ToLowerInvariant().Contains(ql) ||
                                    (el.Value ?? "").ToLowerInvariant().Contains(ql))
                                {
                                    Dictionary<string, object> res = new Dictionary<string, object>();
                                    res["matched"] = true;
                                    res["id"] = el.Id;
                                    res["name"] = el.Name;
                                    res["wait_ms"] = sw.ElapsedMilliseconds;
                                    return res;
                                }
                            }
                        }
                    }
                }
                else if (kind == "ocr")
                {
                    WindowInfo w = ResolveTargetWindow(args, false);
                    ElementInfo ocrHit = _uia.FindByLiveOcr(w, query, PcConfig.Current.SelfHealSynonyms, true);
                    if (ocrHit != null)
                    {
                        Dictionary<string, object> res = new Dictionary<string, object>();
                        res["matched"] = true;
                        res["id"] = ocrHit.Id;
                        res["name"] = ocrHit.Name;
                        res["x"] = ocrHit.Cx;
                        res["y"] = ocrHit.Cy;
                        res["wait_ms"] = sw.ElapsedMilliseconds;
                        return res;
                    }
                    Thread.Sleep(Math.Max(pollMs, 110));
                    continue;
                }
                else if (kind == "visual_change")
                {
                    byte[] cur = ScreenCapture.ComputeFrameHash(targetHwnd);
                    int maxCell;
                    double diff = ScreenCapture.FrameHashDiff(baseline, cur, out maxCell);
                    if (diff >= threshold || maxCell >= 5)
                    {
                        Dictionary<string, object> res = new Dictionary<string, object>();
                        res["matched"] = true;
                        res["mad"] = diff;
                        res["max_cell_diff"] = maxCell;
                        res["wait_ms"] = sw.ElapsedMilliseconds;
                        return res;
                    }
                }
                Thread.Sleep(pollMs);
            }

            Dictionary<string, object> timeoutRes = new Dictionary<string, object>();
            timeoutRes["matched"] = false;
            timeoutRes["timeout"] = true;
            timeoutRes["wait_ms"] = sw.ElapsedMilliseconds;
            return timeoutRes;
        }

        private Dictionary<string, object> HandleBatch(Dictionary<string, object> args)
        {
            List<object> steps = JsonLite.GetList(args, "steps");
            if (steps == null && args.ContainsKey("steps") && args["steps"] is string)
            {
                steps = JsonLite.Parse((string)args["steps"]) as List<object>;
            }
            if (steps == null && args.ContainsKey("Arguments"))
            {
                steps = args["Arguments"] as List<object>;
            }
            string filePath = JsonLite.GetStr(args, "file", null);
            if ((steps == null || steps.Count == 0) && !string.IsNullOrEmpty(filePath))
            {
                string safeFilePath = NativeWin32.ValidateSafeCommandsFilePath(filePath, "file");
                System.IO.FileInfo fi = new System.IO.FileInfo(safeFilePath);
                if (!fi.Exists) throw new System.IO.FileNotFoundException("Batch file not found", safeFilePath);
                if (fi.Length > 16L * 1024L * 1024L)
                    throw new ArgumentException("Blocked file: batch JSON exceeds 16 MiB size limit");
                string rawJson = System.IO.File.ReadAllText(safeFilePath, new System.Text.UTF8Encoding(false));
                object parsed = JsonLite.Parse(rawJson);
                steps = parsed as List<object>;
                if (steps == null)
                {
                    Dictionary<string, object> obj = parsed as Dictionary<string, object>;
                    if (obj != null) steps = JsonLite.GetList(obj, "steps");
                }
            }
            if (steps == null) throw new ArgumentException("Missing steps array or file");
            bool returnObserve = JsonLite.GetBool(args, "observe_after", false);
            bool observeDiff = JsonLite.GetBool(args, "observe_diff", false);
            bool compactTrace = JsonLite.GetBool(args, "compact_trace", steps.Count > 25);
            bool showHud = JsonLite.GetBool(args, "hud", true);
            string cfgCursor = PcConfig.Current.CursorMode;
            string batchDefaultCursor = (cfgCursor == "smart") ? "snappy" : cfgCursor;

            bool batchHasWaitChange = false;
            for (int si = 0; si < steps.Count; si++)
            {
                Dictionary<string, object> sCheck = steps[si] as Dictionary<string, object>;
                if (sCheck == null) continue;
                string sOp = JsonLite.GetStr(sCheck, "op", JsonLite.GetStr(sCheck, "type", JsonLite.GetStr(sCheck, "action", ""))).ToLowerInvariant();
                if (sOp == "wait_change") { batchHasWaitChange = true; break; }
            }

            _preActionDHashValid = false;
            _preActionDHashHwnd = 0;
            string batchAfter = JsonLite.GetStr(args, "after", "none").ToLowerInvariant();
            bool needVisualBaseline = NeedsVisualBaseline(args, batchAfter, steps);
            int lastMutatingIdx = needVisualBaseline ? FindLastMutatingStepIndex(steps) : -1;
            string lastMutatingOp = null;
            byte[] preActionHash = null;
            long preTarget = _activeHwnd != 0 ? _activeHwnd : _radar.LastExternalHwnd;
            if (preTarget != 0 && NativeWin32.IsWindow(new IntPtr(preTarget)))
            {
                if (needVisualBaseline)
                {
                    try
                    {
                        preActionHash = ScreenCapture.ComputeFrameHash(preTarget);
                    }
                    catch { preActionHash = null; }
                }
                if (batchHasWaitChange)
                {
                    try
                    {
                        _preActionDHash = ScreenCapture.ComputeWindowDHash64(preTarget);
                        _preActionDHashHwnd = preTarget;
                        _preActionDHashValid = true;
                    }
                    catch { _preActionDHashValid = false; }
                }
            }

            List<object> trace = compactTrace ? null : new List<object>(steps.Count);
            List<object> dataResults = new List<object>();
            Dictionary<string, object> hoistedScanOut = null;
            string hoistedBgHint = null;
            int completed = 0;
            int skipped = 0;
            long sumStepMs = 0;
            bool skipVisualWait = false;
            bool anyMutated = false;
            bool anyGlobalMutated = false;
            for (int i = 0; i < steps.Count; i++)
            {
                string fs = NativeWin32.CheckFailSafe(true);
                if (fs != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fs);

                Dictionary<string, object> step = steps[i] as Dictionary<string, object>;
                if (step == null) continue;
                string op = JsonLite.GetStr(step, "op", JsonLite.GetStr(step, "type", JsonLite.GetStr(step, "action", ""))).ToLowerInvariant();
                bool optional = JsonLite.GetBool(step, "optional", false);
                Stopwatch ssw = Stopwatch.StartNew();

                // Conditional reactive guards (if_win / unless_win / if_el / unless_el)
                string ifWin = JsonLite.GetStr(step, "if_win", null);
                string unlessWin = JsonLite.GetStr(step, "unless_win", null);
                string ifEl = JsonLite.GetStr(step, "if_el", null);
                string unlessEl = JsonLite.GetStr(step, "unless_el", null);
                if (!string.IsNullOrEmpty(ifWin) && _radar.FindWindowCached(0, ifWin, 120) == null) { skipped++; continue; }
                if (!string.IsNullOrEmpty(unlessWin) && _radar.FindWindowCached(0, unlessWin, 120) != null) { skipped++; continue; }
                if (!string.IsNullOrEmpty(ifEl) || !string.IsNullOrEmpty(unlessEl))
                {
                    WindowInfo cw = ResolveTargetWindow(step);
                    string qEl = !string.IsNullOrEmpty(ifEl) ? ifEl : unlessEl;
                    string dummyStage;
                    ElementInfo elMatch = cw != null ? _uia.FindSelfHealingByName(cw, qEl, false, out dummyStage) : null;
                    if (!string.IsNullOrEmpty(ifEl) && elMatch == null) { skipped++; continue; }
                    if (!string.IsNullOrEmpty(unlessEl) && elMatch != null) { skipped++; continue; }
                }

                if (PcConfig.Current.HudEnabled && showHud && (i == 0 || steps.Count <= 12 || (i & 31) == 0))
                {
                    string hudTxt = op == "hud" ? JsonLite.GetStr(step, "text", "") : FormatHudOpLabel(op, i, steps.Count);
                    if (!string.IsNullOrEmpty(hudTxt))
                    {
                        if (op == "hud") HudShowStatus(hudTxt, JsonLite.GetInt(step, "ms", 1600));
                        else HudShowSession(hudTxt, 30000);
                    }
                }

                bool isWindowMove = (op == "move") && (step.ContainsKey("hwnd") || step.ContainsKey("window") || step.ContainsKey("width") || step.ContainsKey("height"));

                // Refresh pre-action baseline right before the final mutating step of a multi-step batch
                // so earlier steps (e.g. click tab -> wait -> type) never short-circuit after_wait_ms before the final step paints.
                if (needVisualBaseline && i == lastMutatingIdx && lastMutatingIdx > 0 && anyMutated)
                {
                    long refreshTarget = _activeHwnd != 0 ? _activeHwnd : preTarget;
                    if (refreshTarget != 0 && NativeWin32.IsWindow(new IntPtr(refreshTarget)))
                    {
                        try
                        {
                            preActionHash = ScreenCapture.ComputeFrameHash(refreshTarget);
                            preTarget = refreshTarget;
                        }
                        catch { }
                    }
                }

                Dictionary<string, object> stepOut = null;
                try
                {
                    if (op == "hud")
                    {
                        string msg = JsonLite.GetStr(step, "text", "");
                        int ms = JsonLite.GetInt(step, "ms", 1600);
                        if (PcConfig.Current.HudEnabled) HudShowStatus(msg, ms);
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "hud";
                    }
                    else if (op == "explorer")
                    {
                        long usedH;
                        string folder = JsonLite.GetStr(step, "path", JsonLite.GetStr(step, "target", ""));
                        bool reuse = JsonLite.GetBool(step, "reuse", true);
                        OsFusionEngine.NavigateExplorer(folder, reuse, _preferBackground, out usedH);
                        if (usedH != 0) _activeHwnd = usedH;
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "explorer";
                        stepOut["hwnd"] = usedH;
                        stepOut["path"] = OsFusionEngine.ExpandSpecialPath(folder);
                        stepOut["background"] = _preferBackground;
                    }
                    else if (op == "select_file")
                    {
                        string fp = JsonLite.GetStr(step, "path", JsonLite.GetStr(step, "target", ""));
                        bool okSel = OsFusionEngine.RevealAndSelectFile(fp, _preferBackground);
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "select_file";
                        stepOut["selected"] = okSel;
                        stepOut["background"] = _preferBackground;
                    }
                    else if (op == "media")
                    {
                        string ma = JsonLite.GetStr(step, "media_action", JsonLite.GetStr(step, "target", "play_pause"));
                        string lowMa = (ma ?? "").Trim().ToLowerInvariant();
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "media";
                        stepOut["media_action"] = ma;
                        if (lowMa == "mute" && NativeWin32.SetMasterMute(true))
                        {
                            stepOut["muted"] = true;
                            stepOut["method"] = "COM.IAudioEndpointVolume";
                        }
                        else if (lowMa == "unmute" && NativeWin32.SetMasterMute(false))
                        {
                            stepOut["muted"] = false;
                            stepOut["method"] = "COM.IAudioEndpointVolume";
                        }
                        else
                        {
                            NativeWin32.SendMediaKey(ma);
                        }
                    }
                    else if (op == "volume")
                    {
                        int vol;
                        if (step.ContainsKey("volume_delta"))
                        {
                            Dictionary<string, object> curAud = NativeWin32.GetAudioState();
                            int curVol = JsonLite.GetInt(curAud, "volume_percent", 50);
                            if (curVol < 0) curVol = 50;
                            vol = Math.Max(0, Math.Min(100, curVol + JsonLite.GetInt(step, "volume_delta", 0)));
                        }
                        else
                        {
                            vol = JsonLite.GetInt(step, "volume", 50);
                        }
                        bool setOk = NativeWin32.SetMasterVolume(vol);
                        stepOut = NativeWin32.GetAudioState();
                        stepOut["op"] = "volume";
                        stepOut["set"] = setOk;
                    }
                    else if (op == "mute")
                    {
                        string modeMute = JsonLite.GetStr(step, "mode", "toggle").Trim().ToLowerInvariant();
                        bool setOk;
                        if (modeMute == "on" || modeMute == "true" || modeMute == "1") setOk = NativeWin32.SetMasterMute(true);
                        else if (modeMute == "off" || modeMute == "false" || modeMute == "0" || modeMute == "unmute") setOk = NativeWin32.SetMasterMute(false);
                        else { bool nowM; setOk = NativeWin32.ToggleMasterMute(out nowM); }
                        stepOut = NativeWin32.GetAudioState();
                        stepOut["op"] = "mute";
                        stepOut["set"] = setOk;
                    }
                    else if (op == "fill_dialog")
                    {
                        string dlgPath = OsFusionEngine.ExpandSpecialPath(JsonLite.GetStr(step, "path", JsonLite.GetStr(step, "target", "")));
                        if (string.IsNullOrEmpty(dlgPath)) throw new ArgumentException("fill_dialog requires a file path");
                        stepOut = ExecuteFillFileDialog(dlgPath);
                        stepOut["op"] = "fill_dialog";
                    }
                    else if (op == "shell")
                    {
                        stepOut = HandleShell(step);
                        stepOut["op"] = "shell";
                    }
                    else if (op == "summon")
                    {
                        if (!PcConfig.Current.GlobalSummonEnabled)
                            throw new InvalidOperationException("Global summon is disabled (globalSummonEnabled: false in rudex_pc_config.json).");
                        if (_preferBackground)
                            throw new InvalidOperationException("Background mode refused foreground global summon. Pass background: false to summon.");
                        bool wv = JsonLite.GetBool(step, "with_voice", false);
                        stepOut = LiveHudOverlay.TriggerGlobalOsSummon(wv, _radar, _uia) ?? new Dictionary<string, object>();
                        stepOut["op"] = "summon";
                    }
                    else if (op == "sleep")
                    {
                        int ms = JsonLite.GetInt(step, "ms", 100);
                        if (ms < 0) ms = 0;
                        if (ms > 30000) ms = 30000;
                        int remaining = ms;
                        while (remaining > 0)
                        {
                            string fsReason = NativeWin32.CheckFailSafe(true);
                            if (fsReason != null)
                                throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fsReason);
                            int slice = remaining > 50 ? 50 : remaining;
                            Thread.Sleep(slice);
                            remaining -= slice;
                        }
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "sleep";
                        stepOut["ms"] = ms;
                    }
                    else if (op == "wait_change")
                    {
                        int maxMs = JsonLite.GetInt(step, "timeout_ms", JsonLite.GetInt(step, "ms", 3000));
                        if (maxMs < 0) maxMs = 0;
                        if (maxMs > 30000) maxMs = 30000;
                        bool explicitTarget = step.ContainsKey("window") || step.ContainsKey("hwnd");
                        WindowInfo wcWin = explicitTarget ? ResolveTargetWindow(step, false) : null;
                        if (explicitTarget && wcWin == null) throw new InvalidOperationException("Target window not found for wait_change");
                        long wcHwnd = wcWin != null ? wcWin.Hwnd : _activeHwnd;
                        string sinceHex = JsonLite.GetStr(step, "since_hash", null);
                        ulong baseHash;
                        bool usedPreActionBaseline = false;
                        if (!string.IsNullOrEmpty(sinceHex) && ScreenCapture.TryParseDHashHex(sinceHex, out baseHash))
                        {
                            usedPreActionBaseline = true;
                        }
                        else if (_preActionDHashValid && _preActionDHashHwnd == wcHwnd && anyMutated)
                        {
                            // Reuse pre-mutation dHash so instant UI updates during preceding click/type don't hang for the full timeout!
                            baseHash = _preActionDHash;
                            usedPreActionBaseline = true;
                        }
                        else
                        {
                            baseHash = ScreenCapture.ComputeWindowDHash64(wcHwnd);
                        }
                        _preActionDHashValid = false;
                        Stopwatch wcSw = Stopwatch.StartNew();
                        bool changed = false;
                        ulong curHash = baseHash;
                        int hamming = 0;
                        if (usedPreActionBaseline)
                        {
                            curHash = ScreenCapture.ComputeWindowDHash64(wcHwnd);
                            hamming = ScreenCapture.HammingDistance64(baseHash, curHash);
                            if (hamming > 2) changed = true;
                        }
                        int pollIdx = 0;
                        while (!changed && wcSw.ElapsedMilliseconds < maxMs)
                        {
                            string fsWc = NativeWin32.CheckFailSafe(true);
                            if (fsWc != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fsWc);
                            int delay = pollIdx < 4 ? 40 : (pollIdx < 10 ? 80 : 120);
                            pollIdx++;
                            int rem = maxMs - (int)wcSw.ElapsedMilliseconds;
                            if (rem <= 0) break;
                            Thread.Sleep(delay < rem ? delay : rem);
                            curHash = ScreenCapture.ComputeWindowDHash64(wcHwnd);
                            hamming = ScreenCapture.HammingDistance64(baseHash, curHash);
                            if (hamming > 2)
                            {
                                changed = true;
                                break;
                            }
                        }
                        string curHex = ScreenCapture.FormatDHashHex(curHash);
                        // This hash belongs to an internal poll, not the last image shown to the agent.
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "wait_change";
                        stepOut["hwnd"] = wcHwnd;
                        stepOut["changed"] = changed;
                        stepOut["frame_hash"] = curHex;
                        stepOut["hamming"] = hamming;
                        stepOut["wait_ms"] = wcSw.ElapsedMilliseconds;
                        if (usedPreActionBaseline) stepOut["used_pre_action_hash"] = true;
                    }
                    else if (op == "wait_text_gone")
                    {
                        string goneQuery = JsonLite.GetStr(step, "query", JsonLite.GetStr(step, "text", JsonLite.GetStr(step, "expect", "")));
                        if (string.IsNullOrEmpty(goneQuery)) throw new ArgumentException("wait_text_gone requires text query");
                        int maxMs = Math.Max(0, Math.Min(30000, JsonLite.GetInt(step, "timeout_ms", JsonLite.GetInt(step, "ms", 5000))));
                        Stopwatch gSw = Stopwatch.StartNew();
                        bool isGone = false;
                        bool usedOcrFallback = false;
                        bool ocrTrackMode = false;
                        bool readUncertain = false;
                        int pollIter = 0;
                        while (true)
                        {
                            WindowInfo gw = ResolveTargetWindow(step, false);
                            if (gw == null) { isGone = true; break; }
                            string txtNow = null;
                            bool uiaError = false;
                            try
                            {
                                txtNow = _uia.ReadElementText(gw.Hwnd, null);
                            }
                            catch
                            {
                                uiaError = true;
                            }
                            bool titleMatch = (gw.Title != null && gw.Title.IndexOf(goneQuery, StringComparison.OrdinalIgnoreCase) >= 0);
                            bool uiaMatch = (!uiaError && txtNow != null && txtNow.IndexOf(goneQuery, StringComparison.OrdinalIgnoreCase) >= 0);
                            bool stillThere = titleMatch || uiaMatch;
                            readUncertain = false;
                            if (!stillThere && (uiaError || string.IsNullOrWhiteSpace(txtNow) || ocrTrackMode || pollIter == 0))
                            {
                                // GPU/Canvas/overlay windows may not expose target text via UIA: verify with live OCR (pixel-hash cached).
                                // On transient capture/OCR failure, treat state as uncertain (stillThere = true) instead of false gone!
                                try
                                {
                                    usedOcrFallback = true;
                                    bool ocrHit = (_uia.FindByLiveOcr(gw, goneQuery, false, true) != null);
                                    if (ocrHit)
                                    {
                                        ocrTrackMode = true;
                                        stillThere = true;
                                    }
                                }
                                catch
                                {
                                    readUncertain = true;
                                    stillThere = true;
                                }
                            }
                            pollIter++;
                            if (!stillThere) { isGone = true; break; }
                            if (gSw.ElapsedMilliseconds >= maxMs) break;
                            string fsG = NativeWin32.CheckFailSafe(true);
                            if (fsG != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fsG);
                            Thread.Sleep(usedOcrFallback ? 150 : 90);
                        }
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "wait_text_gone";
                        stepOut["query"] = goneQuery;
                        stepOut["gone"] = isGone;
                        if (readUncertain) stepOut["uncertain"] = true;
                        if (usedOcrFallback) stepOut["source"] = "ocr";
                        stepOut["wait_ms"] = gSw.ElapsedMilliseconds;
                        if (!isGone)
                            throw new TimeoutException("wait_text_gone timed out at step " + (i + 1).ToString(CultureInfo.InvariantCulture) + ": '" + goneQuery + "'" + (readUncertain ? " could not be verified (read error)" : " still present"));
                    }
                    else if (op == "wait_settle")
                    {
                        int maxMs = JsonLite.GetInt(step, "timeout_ms", JsonLite.GetInt(step, "ms", 1600));
                        if (maxMs < 0) maxMs = 0;
                        if (maxMs > 60000) maxMs = 60000;
                        WindowInfo stWin = ResolveTargetWindow(step, false);
                        if (stWin == null && (step.ContainsKey("window") || step.ContainsKey("hwnd")))
                            throw new InvalidOperationException("Target window not found for wait_settle");
                        long stHwnd = stWin != null ? stWin.Hwnd : _activeHwnd;
                        stepOut = WaitVisualSettle(stHwnd, maxMs);
                        stepOut["op"] = "wait_settle";
                    }
                    else if (op == "goto" || op == "new_tab")
                    {
                        if (op == "new_tab") step["new_tab"] = true;
                        stepOut = ExecuteGoto(step);
                        stepOut["op"] = op;
                    }
                    else if (op == "scan_feed")
                    {
                        WindowInfo sfWin = ResolveTargetWindow(step, true);
                        if (sfWin == null) throw new InvalidOperationException("No target window for scan_feed");
                        int pages = JsonLite.GetInt(step, "pages", 3);
                        int scrollDelta = JsonLite.GetInt(step, "scroll", -9);
                        stepOut = ExecuteScanFeed(sfWin.Hwnd, pages, scrollDelta);
                        stepOut["op"] = "scan_feed";
                        hoistedScanOut = stepOut;
                    }
                    else if (op == "click_scan")
                    {
                        int scanId = JsonLite.GetInt(step, "scan_id", 0);
                        stepOut = ExecuteClickScan(scanId);
                        stepOut["op"] = "click_scan";
                    }
                    else if (op == "switch_click_xy" || op == "switch_click_name" || op == "switch_type" || op == "switch_keys")
                    {
                        WindowInfo swWin = ResolveTargetWindow(step);
                        if (swWin == null) throw new InvalidOperationException("Target window not found for " + op + ": " + JsonLite.GetStr(step, "window", ""));
                        if (!_preferBackground) NativeWin32.FocusWindow(new IntPtr(swWin.Hwnd));
                        _activeHwnd = swWin.Hwnd;
                        if (!_preferBackground) _explicitTargetHwnd = swWin.Hwnd;

                        if (op == "switch_click_xy")
                        {
                            Dictionary<string, object> sub = new Dictionary<string, object>(step);
                            sub["type"] = "click";
                            if (!sub.ContainsKey("cursor")) sub["cursor"] = "snappy";
                            stepOut = HandleAct(sub);
                        }
                        else if (op == "switch_click_name")
                        {
                            Dictionary<string, object> sub = new Dictionary<string, object>(step);
                            sub["type"] = "click_name";
                            sub["hwnd"] = swWin.Hwnd;
                            if (!sub.ContainsKey("cursor")) sub["cursor"] = "snappy";
                            stepOut = HandleAct(sub);
                        }
                        else if (op == "switch_keys")
                        {
                            string kTxt = JsonLite.GetStr(step, "text", "");
                            if (_preferBackground)
                            {
                                if (!InputEngine.BgTypeText(swWin.Hwnd, kTxt, JsonLite.GetBool(step, "clear", false), JsonLite.GetBool(step, "enter", false)))
                                    throw new InvalidOperationException(InputEngine.FormatBgFailure("BgTypeText"));
                            }
                            else
                            {
                                WaitMicrosecondsFast(16000);
                                InputEngine.TypeText(kTxt, "keys", JsonLite.GetBool(step, "clear", false), JsonLite.GetBool(step, "enter", false));
                            }
                            stepOut = new Dictionary<string, object>();
                            stepOut["hwnd"] = swWin.Hwnd;
                            stepOut["typed_len"] = kTxt.Length;
                            stepOut["type_mode"] = _preferBackground ? "background_keys" : "keys";
                        }
                        else
                        {
                            string txt = JsonLite.GetStr(step, "text", "");
                            if (_preferBackground)
                            {
                                Dictionary<string, object> sub = new Dictionary<string, object>(step);
                                sub["type"] = "set_value_name";
                                sub["hwnd"] = swWin.Hwnd;
                                sub["text"] = txt;
                                stepOut = HandleAct(sub);
                            }
                            else
                            {
                                Dictionary<string, object> sub = new Dictionary<string, object>(step);
                                sub["type"] = "click_name";
                                sub["hwnd"] = swWin.Hwnd;
                                sub["mode"] = "physical";
                                sub["cursor"] = "snappy";
                                HandleAct(sub);
                                WaitMicrosecondsFast(16000);
                                InputEngine.TypeText(txt, "auto", JsonLite.GetBool(step, "clear", false), JsonLite.GetBool(step, "enter", false));
                                stepOut = new Dictionary<string, object>();
                                stepOut["hwnd"] = swWin.Hwnd;
                                stepOut["typed_len"] = txt.Length;
                            }
                        }
                        stepOut["op"] = op;
                    }
                    else if (op == "launch" || op == "focus" || op == "minimize" || op == "maximize" || op == "close" || op == "restore" || op == "snap" || isWindowMove)
                    {
                        Dictionary<string, object> wArgs = new Dictionary<string, object>(step);
                        wArgs["action"] = op;
                        wArgs["_from_batch"] = true;
                        stepOut = HandleWindows(wArgs);
                        stepOut["op"] = op;
                        if (op == "focus" && !_preferBackground)
                        {
                            long focusedHwnd = JsonLite.GetLong(stepOut, "hwnd", 0);
                            if (focusedHwnd != 0) _explicitTargetHwnd = focusedHwnd;
                        }
                        if (op == "launch")
                        {
                            long launchedHwnd = JsonLite.GetLong(stepOut, "hwnd", 0);
                            if (launchedHwnd != 0)
                            {
                                _activeHwnd = launchedHwnd;
                                if (!_preferBackground) _explicitTargetHwnd = launchedHwnd;
                            }
                            else if (!_preferBackground)
                            {
                                _activeHwnd = 0;
                                _explicitTargetHwnd = 0;
                            }
                        }
                    }
                    else if (op == "observe")
                    {
                        stepOut = HandleObserve(step);
                        stepOut["op"] = "observe";
                    }
                    else if (op == "wait_window" || op == "wait_element" || op == "wait_visual_change" || op == "wait_gone" || op == "wait_ocr")
                    {
                        Dictionary<string, object> wArgs = new Dictionary<string, object>(step);
                        wArgs["kind"] = op.Substring(5);
                        stepOut = HandleWait(wArgs);
                        stepOut["op"] = op;
                        if (!JsonLite.GetBool(stepOut, "matched", false))
                            throw new TimeoutException("Batch wait timed out at step " + i + ": " + op);
                        long matchedHwnd = JsonLite.GetLong(stepOut, "hwnd", 0);
                        if (op == "wait_window" && matchedHwnd != 0) _activeHwnd = matchedHwnd;
                    }
                    else if (op == "assert_text" || op == "expect_text")
                    {
                        string expect = JsonLite.GetStr(step, "expect", JsonLite.GetStr(step, "text", JsonLite.GetStr(step, "target", "")));
                        if (string.IsNullOrEmpty(expect))
                        {
                            Dictionary<string, object> exEmpty = new Dictionary<string, object>();
                            exEmpty["failed_step"] = i + 1;
                            exEmpty["failed_op"] = op;
                            exEmpty["expect"] = "";
                            throw new RichStepException(op + " failed at step " + (i + 1).ToString(CultureInfo.InvariantCulture) + ": expected text cannot be empty", exEmpty);
                        }
                        string query = JsonLite.GetStr(step, "query", null);
                        int maxMs = Math.Max(0, Math.Min(30000, JsonLite.GetInt(step, "timeout_ms", 0)));
                        Stopwatch asw = Stopwatch.StartNew();
                        WindowInfo w = null;
                        string actual = "";
                        bool contains = false;
                        while (true)
                        {
                            w = ResolveTargetWindow(step, false);
                            if (w != null)
                            {
                                actual = _uia.ReadElementText(w.Hwnd, query);
                                contains = actual.IndexOf(expect, StringComparison.OrdinalIgnoreCase) >= 0 ||
                                           (w.Title ?? "").IndexOf(expect, StringComparison.OrdinalIgnoreCase) >= 0;
                            }
                            if (contains || asw.ElapsedMilliseconds >= maxMs) break;
                            string fsA = NativeWin32.CheckFailSafe(true);
                            if (fsA != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fsA);
                            PauseAssertionPoll(maxMs - (int)asw.ElapsedMilliseconds);
                        }
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = op;
                        stepOut["expect"] = expect;
                        stepOut["passed"] = contains;
                        stepOut["wait_ms"] = asw.ElapsedMilliseconds;
                        if (!contains)
                        {
                            Dictionary<string, object> exInfo = new Dictionary<string, object>();
                            exInfo["failed_step"] = i + 1;
                            exInfo["failed_op"] = op;
                            exInfo["expect"] = expect;
                            exInfo["context_hwnd"] = w != null ? w.Hwnd : _activeHwnd;
                            exInfo["context_title"] = w != null ? (w.Title ?? "") : "";
                            exInfo["suggestions"] = _uia.FindFuzzySuggestions(w != null ? w.Hwnd : _activeHwnd, expect, 3);
                            string snippet = actual.Length > 240 ? actual.Substring(0, 240) + "..." : actual;
                            throw new RichStepException(op + " failed at step " + (i + 1).ToString(CultureInfo.InvariantCulture) + ": expected '" + expect + "' (title='" + (w != null ? w.Title : "") + "', sample='" + snippet + "')", exInfo);
                        }
                    }
                    else if (op == "expect_element")
                    {
                        string expect = ExpectedElement(step);
                        if (string.IsNullOrEmpty(expect != null ? expect.Trim() : ""))
                        {
                            Dictionary<string, object> exEmpty = new Dictionary<string, object>();
                            exEmpty["failed_step"] = i + 1;
                            exEmpty["failed_op"] = "expect_element";
                            exEmpty["expect"] = "";
                            throw new RichStepException("expect_element failed at step " + (i + 1).ToString(CultureInfo.InvariantCulture) + ": expected element name or @eN ref cannot be empty", exEmpty);
                        }
                        int maxMs = Math.Max(0, Math.Min(30000, JsonLite.GetInt(step, "timeout_ms", 0)));
                        Stopwatch asw = Stopwatch.StartNew();
                        WindowInfo w = null;
                        ElementInfo hitEl = null;
                        string stage = "";
                        while (true)
                        {
                            w = ResolveTargetWindow(step, false);
                            if (w != null)
                            {
                                hitEl = Uia3Engine.IsExplicitElementRefToken(expect)
                                    ? _uia.ResolveCachedRef(w.Hwnd, expect)
                                    : _uia.FindSelfHealingByName(w, expect, false, out stage);
                            }
                            if (hitEl != null || asw.ElapsedMilliseconds >= maxMs) break;
                            string fsA = NativeWin32.CheckFailSafe(true);
                            if (fsA != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fsA);
                            PauseAssertionPoll(maxMs - (int)asw.ElapsedMilliseconds);
                        }
                        if (hitEl == null)
                        {
                            Dictionary<string, object> exInfo = new Dictionary<string, object>();
                            exInfo["failed_step"] = i + 1;
                            exInfo["failed_op"] = "expect_element";
                            exInfo["expect"] = expect;
                            exInfo["context_hwnd"] = w != null ? w.Hwnd : _activeHwnd;
                            exInfo["context_title"] = w != null ? (w.Title ?? "") : "";
                            exInfo["suggestions"] = _uia.FindFuzzySuggestions(w != null ? w.Hwnd : _activeHwnd, expect, 3);
                            throw new RichStepException("expect_element failed at step " + (i + 1).ToString(CultureInfo.InvariantCulture) + ": '" + expect + "' not found", exInfo);
                        }
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "expect_element";
                        stepOut["expect"] = expect;
                        stepOut["ref"] = !string.IsNullOrEmpty(hitEl.Ref) ? hitEl.Ref : ("e" + hitEl.Id);
                        stepOut["name"] = hitEl.Name ?? "";
                        stepOut["passed"] = true;
                        stepOut["wait_ms"] = asw.ElapsedMilliseconds;
                    }
                    else if (op == "expect_window")
                    {
                        string expect = JsonLite.GetStr(step, "expect",
                            JsonLite.GetStr(step, "target",
                                JsonLite.GetStr(step, "title",
                                    JsonLite.GetStr(step, "name",
                                        JsonLite.GetStr(step, "query",
                                            JsonLite.GetStr(step, "window", ""))))));
                        if (string.IsNullOrEmpty(expect != null ? expect.Trim() : ""))
                        {
                            Dictionary<string, object> exEmpty = new Dictionary<string, object>();
                            exEmpty["failed_step"] = i + 1;
                            exEmpty["failed_op"] = "expect_window";
                            exEmpty["expect"] = "";
                            throw new RichStepException("expect_window failed at step " + (i + 1).ToString(CultureInfo.InvariantCulture) + ": expected window title/process query cannot be empty", exEmpty);
                        }
                        int maxMs = Math.Max(0, Math.Min(30000, JsonLite.GetInt(step, "timeout_ms", 0)));
                        Stopwatch asw = Stopwatch.StartNew();
                        WindowInfo hitWin = null;
                        while (true)
                        {
                            hitWin = _radar.FindWindowCached(0, expect, 0);
                            if (hitWin != null || asw.ElapsedMilliseconds >= maxMs) break;
                            string fsA = NativeWin32.CheckFailSafe(true);
                            if (fsA != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fsA);
                            PauseAssertionPoll(maxMs - (int)asw.ElapsedMilliseconds);
                        }
                        if (hitWin == null)
                        {
                            Dictionary<string, object> exInfo = new Dictionary<string, object>();
                            exInfo["failed_step"] = i + 1;
                            exInfo["failed_op"] = "expect_window";
                            exInfo["expect"] = expect;
                            throw new RichStepException("expect_window failed at step " + (i + 1).ToString(CultureInfo.InvariantCulture) + ": window '" + expect + "' not found", exInfo);
                        }
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "expect_window";
                        stepOut["expect"] = expect;
                        stepOut["hwnd"] = hitWin.Hwnd;
                        stepOut["title"] = hitWin.Title ?? "";
                        stepOut["passed"] = true;
                        stepOut["wait_ms"] = asw.ElapsedMilliseconds;
                    }
                    else if (op == "clipboard_get" || op == "clipboard_set")
                    {
                        Dictionary<string, object> cArgs = new Dictionary<string, object>(step);
                        cArgs["action"] = (op == "clipboard_get") ? "get" : "set";
                        stepOut = HandleClipboard(cArgs);
                        stepOut["op"] = op;
                    }
                    else
                    {
                        Dictionary<string, object> aArgs = new Dictionary<string, object>(step);
                        aArgs["type"] = op;
                        if (!aArgs.ContainsKey("cursor")) aArgs["cursor"] = batchDefaultCursor;
                        stepOut = HandleAct(aArgs);
                        stepOut["op"] = op;
                    }
                }
                catch (Exception stepEx)
                {
                    InputEngine.ReleaseAllHeldKeys();
                    _lastBatchMutated = anyMutated;
                    _lastBatchGlobalMutated = anyGlobalMutated;
                    bool isFailSafe = stepEx.Message != null && stepEx.Message.StartsWith("ABORTED_BY_FAILSAFE", StringComparison.Ordinal);
                    if (!optional || isFailSafe)
                    {
                        // PC-1 fix: if >=1 mutating step already succeeded before failure, attach steps_completed + requested after-verify!
                        if (!isFailSafe && anyMutated)
                        {
                            _radar.InvalidateObserve(anyGlobalMutated ? 0 : _activeHwnd);
                            Dictionary<string, object> partialExtras = new Dictionary<string, object>();
                            RichStepException prevRich = stepEx as RichStepException;
                            if (prevRich != null && prevRich.Extras != null)
                            {
                                foreach (KeyValuePair<string, object> kv in prevRich.Extras) partialExtras[kv.Key] = kv.Value;
                            }
                            partialExtras["steps_completed"] = completed;
                            if (!string.IsNullOrEmpty(hoistedBgHint) && !partialExtras.ContainsKey("bg_hint")) partialExtras["bg_hint"] = hoistedBgHint;
                            if (!partialExtras.ContainsKey("failed_step")) partialExtras["failed_step"] = i + 1;
                            if (!partialExtras.ContainsKey("failed_op")) partialExtras["failed_op"] = op;
                            if (batchAfter != "none" && !string.IsNullOrEmpty(batchAfter) && _activeHwnd != 0)
                            {
                                try
                                {
                                    Dictionary<string, object> pArgs = new Dictionary<string, object>(args);
                                    pArgs["after_wait_ms"] = 0;
                                    partialExtras["_ended_with_sleep"] = true;
                                    ApplyAfterVerify(pArgs, partialExtras);
                                    partialExtras["partial_after_verify"] = !partialExtras.ContainsKey("after_error");
                                }
                                catch { }
                                finally
                                {
                                    partialExtras.Remove("_ended_with_sleep");
                                    partialExtras.Remove("_launched_new");
                                }
                            }
                            throw new RichStepException(stepEx.Message, partialExtras);
                        }
                        throw;
                    }
                    skipped++;
                    stepOut = new Dictionary<string, object>();
                    stepOut["op"] = op;
                    stepOut["skipped_optional"] = true;
                    stepOut["reason"] = stepEx.Message;
                }

                ssw.Stop();
                completed++;
                sumStepMs += ssw.ElapsedMilliseconds;
                skipVisualWait = !JsonLite.GetBool(stepOut, "skipped_optional", false) &&
                    SupersedesVisualWait(args, op, step);
                bool isReadOnlyOp = IsReadOnlyBatchOp(op);
                if (!isReadOnlyOp)
                {
                    anyMutated = true;
                    lastMutatingOp = op;
                    if (op == "launch" || op == "open" || op == "close" || op == "shell" || op == "explorer")
                        anyGlobalMutated = true;
                }
                if (batchHasWaitChange && (op == "focus" || op == "wait_window" || op == "expect_window") && _activeHwnd != 0 && _preActionDHashHwnd != _activeHwnd)
                {
                    try
                    {
                        _preActionDHash = ScreenCapture.ComputeWindowDHash64(_activeHwnd);
                        _preActionDHashHwnd = _activeHwnd;
                        _preActionDHashValid = true;
                    }
                    catch { }
                }
                if (stepOut != null)
                {
                    string stepBgHint = JsonLite.GetStr(stepOut, "bg_hint", null);
                    if (!string.IsNullOrEmpty(stepBgHint)) hoistedBgHint = stepBgHint;
                    if (trace != null)
                    {
                        stepOut["step_ms"] = ssw.ElapsedMilliseconds;
                        trace.Add(stepOut);
                    }
                    else if (op == "clipboard_get" || op == "observe" || op == "assert_text" ||
                             op == "expect_text" || op == "expect_element" || op == "expect_window" ||
                             op == "wait_change" || op == "wait_settle" || op == "wait_text_gone" || op == "read" || op == "read_id" ||
                             op == "fill_dialog" || op == "volume" || op == "mute" || op == "media" || op == "shell")
                    {
                        dataResults.Add(stepOut);
                    }
                }
            }
            InputEngine.ReleaseAllHeldKeys();
            _lastBatchMutated = anyMutated;
            _lastBatchGlobalMutated = anyGlobalMutated;

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["steps_completed"] = completed;
            if (skipped > 0) res["steps_skipped"] = skipped;
            res["avg_step_ms"] = completed > 0 ? Math.Round((double)sumStepMs / completed, 2) : 0.0;
            if (trace != null) res["trace"] = trace;
            else
            {
                if (dataResults.Count > 0) res["results"] = dataResults;
                if (!string.IsNullOrEmpty(hoistedBgHint)) res["bg_hint"] = hoistedBgHint;
            }
            if (returnObserve && _activeHwnd != 0)
            {
                if (anyGlobalMutated) _radar.InvalidateObserve(0);
                else if (anyMutated) _radar.InvalidateObserve(_activeHwnd);
                Dictionary<string, object> obsArgs = new Dictionary<string, object>();
                obsArgs["hwnd"] = _activeHwnd;
                obsArgs["diff"] = observeDiff;
                if (anyMutated || anyGlobalMutated) obsArgs["fresh"] = true;
                res["observe"] = HandleObserve(obsArgs);
            }
            if (skipVisualWait)
                res["_ended_with_sleep"] = true;
            if (hoistedScanOut != null)
            {
                foreach (KeyValuePair<string, object> kv in hoistedScanOut)
                {
                    if (kv.Key != "op" && kv.Key != "step_ms") res[kv.Key] = kv.Value;
                }
            }
            try
            {
                ApplyAfterVerify(args, res, preTarget, preActionHash, lastMutatingOp);
            }
            catch (Exception ex)
            {
                if (ex.Message.StartsWith("ABORTED_BY_FAILSAFE", StringComparison.Ordinal)) throw;
                // Verification may race a window closing. Never lose the completed
                // step count or induce a blind replay of a successful mutation.
                RecordCaptureMeta(_activeHwnd, null);
                res["after_error"] = ex.Message;
            }
            if (res.ContainsKey("after_error"))
            {
                res["ok"] = false;
                res["error"] = "Post-action verification failed: " + res["after_error"];
            }
            return res;
        }

        private static string ExpectedElement(Dictionary<string, object> step)
        {
            return JsonLite.GetStr(step, "expect", JsonLite.GetStr(step, "ref", JsonLite.GetStr(step, "target",
                JsonLite.GetStr(step, "name", JsonLite.GetStr(step, "query", "")))));
        }

        // A successful assertion on this target already observes the result. Keep an
        // explicitly requested delay, and never predict success for optional/guarded steps.
        private static bool SupersedesVisualWait(Dictionary<string, object> args, string op, Dictionary<string, object> step)
        {
            if (op == "sleep" || op == "goto" || op == "new_tab" || op == "scan_feed" ||
                op.StartsWith("wait_", StringComparison.Ordinal)) return true;
            // A cached element reference alone says nothing about the live window.
            bool liveElement = op == "expect_element" && !Uia3Engine.IsExplicitElementRefToken(ExpectedElement(step));
            return (op == "expect_text" || op == "assert_text" || liveElement) &&
                !step.ContainsKey("window") && !step.ContainsKey("hwnd") && !args.ContainsKey("after_wait_ms");
        }

        private static bool IsReadOnlyBatchOp(string op)
        {
            if (string.IsNullOrEmpty(op)) return true;
            return op == "read" || op == "read_id" || op == "observe" || op == "sleep" || op == "wait" ||
                   op == "clip_get" || op == "clipboard_get" || op == "assert_text" || op == "expect_text" ||
                   op == "expect_element" || op == "expect_window" || op == "hud" ||
                   op.StartsWith("wait_", StringComparison.Ordinal);
        }

        private static bool IsTextInputBatchOp(string op)
        {
            if (string.IsNullOrEmpty(op)) return false;
            return op == "type" || op == "keys" || op == "hotkey" ||
                   op == "switch_type" || op == "switch_keys" || op == "fill_dialog";
        }

        private static int FindLastMutatingStepIndex(List<object> steps)
        {
            if (steps == null) return -1;
            for (int i = steps.Count - 1; i >= 0; i--)
            {
                Dictionary<string, object> s = steps[i] as Dictionary<string, object>;
                if (s == null) continue;
                string op = JsonLite.GetStr(s, "op", JsonLite.GetStr(s, "type", JsonLite.GetStr(s, "action", ""))).ToLowerInvariant();
                if (!IsReadOnlyBatchOp(op)) return i;
            }
            return -1;
        }

        private static int ComputeFastPathMinSettleMs(string lastMutatingOp, int waitMs)
        {
            if (waitMs <= 0) return 0;
            int floor = IsTextInputBatchOp(lastMutatingOp) ? 140 : 35;
            return waitMs < floor ? waitMs : floor;
        }

        private static bool NeedsVisualBaseline(Dictionary<string, object> args, string after, List<object> steps)
        {
            if (string.IsNullOrEmpty(after) || after == "none" || after == "scan" ||
                JsonLite.GetInt(args, "after_wait_ms", 185) <= 0) return false;
            var last = steps.Count > 0 ? steps[steps.Count - 1] as Dictionary<string, object> : null;
            if (last == null || JsonLite.GetBool(last, "optional", false) || last.ContainsKey("if_win") ||
                last.ContainsKey("unless_win") || last.ContainsKey("if_el") || last.ContainsKey("unless_el")) return true;
            string op = JsonLite.GetStr(last, "op", JsonLite.GetStr(last, "type", JsonLite.GetStr(last, "action", "")));
            return !SupersedesVisualWait(args, op.ToLowerInvariant(), last);
        }

        private static void PauseAssertionPoll(int remainingMs)
        {
            if (remainingMs > 0) Thread.Sleep(Math.Min(remainingMs, 80));
        }

        private Dictionary<string, object> WaitVisualSettle(long hwnd, int maxMs)
        {
            if (maxMs < 50) maxMs = 50;
            if (maxMs > 12000) maxMs = 12000;
            int minWaitMs = 0;
            if (maxMs > 650 && hwnd != 0)
            {
                try
                {
                    int pid;
                    NativeWin32.GetWindowThreadProcessId(new IntPtr(hwnd), out pid);
                    if (IsWebBrowserProcess(NativeWin32.FastGetProcessName(pid))) minWaitMs = 360;
                }
                catch { }
            }
            Stopwatch sw = Stopwatch.StartNew();
            return PollSettle(maxMs, minWaitMs, () => sw.ElapsedMilliseconds,
                () => ScreenCapture.ComputeFrameHash(hwnd), ms =>
                {
                    string fs = NativeWin32.CheckFailSafe(true);
                    if (fs != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fs);
                    Thread.Sleep(ms);
                });
        }

        private static Dictionary<string, object> PollSettle(int maxMs, int minWaitMs, Func<long> elapsed,
            Func<byte[]> sample, Action<int> pause)
        {
            byte[] prev = sample();
            bool sawChange = false;
            int stableFrames = 0;
            bool isNavWait = maxMs > 650;
            int pollMs = isNavWait ? 40 : 30;
            int needStable = isNavWait ? 4 : 2;
            int changeDeadline = isNavWait ? Math.Min(650, maxMs / 2) : Math.Min(320, (maxMs * 2) / 3);
            while (stableFrames < needStable)
            {
                long remaining = maxMs - elapsed();
                if (remaining <= 0) break;
                // Keep the timeout, but don't count a shortened interval as a stable sample.
                if (remaining < pollMs)
                {
                    pause((int)remaining);
                    break;
                }
                pause(pollMs);
                byte[] cur = sample();
                if (elapsed() > maxMs) break;
                int maxCell;
                double diff = ScreenCapture.FrameHashDiff(prev, cur, out maxCell);
                prev = cur;

                if (diff >= 0.25 || maxCell >= 5)
                {
                    sawChange = true;
                    stableFrames = 0;
                }
                else if ((sawChange || elapsed() >= changeDeadline) && elapsed() >= minWaitMs)
                {
                    stableFrames++;
                }
            }

            Dictionary<string, object> outMap = new Dictionary<string, object>();
            outMap["settled"] = stableFrames >= needStable;
            outMap["timed_out"] = stableFrames < needStable;
            outMap["changed"] = sawChange;
            outMap["wait_ms"] = elapsed();
            return outMap;
        }

        private static bool IsWebBrowserProcess(string proc)
        {
            if (string.IsNullOrEmpty(proc)) return false;
            string p = proc.ToLowerInvariant();
            return p.Contains("chrome") || p.Contains("msedge") || p == "browser" || p.Contains("brave") || p.Contains("opera") || p.Contains("firefox") || p.Contains("vivaldi");
        }

        private static int CountBodyElements(WindowInfo w, List<ElementInfo> list)
        {
            if (w == null || list == null) return 0;
            double dpiScale = NativeWin32.GetWindowDpiSafe(new IntPtr(w.Hwnd)) / 96.0;
            int bodyY = w.Top + (int)Math.Round(135.0 * dpiScale);
            int cnt = 0;
            for (int i = 0; i < list.Count; i++)
            {
                if (list[i] != null && list[i].Cy > bodyY) cnt++;
            }
            return cnt;
        }

        private static bool IsNoisyFeedActionControl(ElementInfo el)
        {
            if (el == null) return true;
            int ew = el.Right - el.Left;
            int eh = el.Bottom - el.Top;
            string nm = (el.Name ?? "").Trim();
            string low = nm.ToLowerInvariant();
            if (nm.Length == 0 && ew < 48 && eh < 48) return true;
            if (low == "ещё" || low == "еще" || low == "действия" || low == "more actions" ||
                low == "меню действий" || low == "action menu" || low == "развернуть" ||
                low == "закрыть" || low == "close" || low == "отключить звук" || low == "включить звук" ||
                low == "shorts – ещё" || low == "shorts\u00A0– ещё")
                return true;
            if (low.StartsWith("перейти на канал ", StringComparison.Ordinal) ||
                low.StartsWith("go to channel ", StringComparison.Ordinal))
                return true;
            if (ew < 16 || eh < 14) return true;
            return false;
        }

        private static List<ElementInfo> FilterSmartSomElements(WindowInfo w, List<ElementInfo> raw)
        {
            List<ElementInfo> result = new List<ElementInfo>();
            if (w == null || raw == null || raw.Count == 0) return result;
            bool isBrowser = IsWebBrowserProcess(w.ProcessName);
            int winW = Math.Max(200, w.Right - w.Left);
            int winH = Math.Max(200, w.Bottom - w.Top);
            double dpiScale = NativeWin32.GetWindowDpiSafe(new IntPtr(w.Hwnd)) / 96.0;
            int bodyY = w.Top + (int)Math.Round(135.0 * dpiScale);
            int nearDx = (int)Math.Round(24.0 * dpiScale);
            int nearDy = (int)Math.Round(20.0 * dpiScale);
            int subLinkDy = (int)Math.Round(46.0 * dpiScale);
            int subLinkDx = (int)Math.Round(100.0 * dpiScale);

            // Keep full viewport accessible (search bar, tabs, sidebar, cards, buttons) while removing dense card sub-label clutter
            // so the vision model sees <= 48 crisp, unambiguous badges and decides in <1s!
            for (int i = 0; i < raw.Count && result.Count < 48; i++)
            {
                ElementInfo el = raw[i];
                if (el == null) continue;
                int ew = el.Right - el.Left;
                int eh = el.Bottom - el.Top;
                if (ew > (winW * 92) / 100 && eh > (winH * 78) / 100) continue; // skip root Document container
                if (isBrowser && IsNoisyFeedActionControl(el)) continue;

                // Deduplicate overlapping nested elements AND redundant secondary channel sub-links right below a video title
                bool dup = false;
                for (int k = 0; k < result.Count; k++)
                {
                    ElementInfo prev = result[k];
                    int dx = Math.Abs(prev.Cx - el.Cx);
                    int dy = Math.Abs(prev.Cy - el.Cy);
                    if (dx < nearDx && dy < nearDy) { dup = true; break; }
                    if (isBrowser && el.Cy > bodyY && el.ShortType == "Link" && prev.ShortType == "Link" &&
                        el.Cy > prev.Cy && (el.Cy - prev.Cy) <= subLinkDy && Math.Abs(el.Left - prev.Left) <= subLinkDx &&
                        (prev.Name ?? "").Length > (el.Name ?? "").Length + 6)
                    {
                        dup = true;
                        break;
                    }
                }
                if (dup) continue;
                result.Add(el);
            }

            if (result.Count < 4)
            {
                result.Clear();
                for (int i = 0; i < raw.Count && result.Count < 48; i++)
                {
                    ElementInfo el = raw[i];
                    if (el == null) continue;
                    int ew = el.Right - el.Left;
                    int eh = el.Bottom - el.Top;
                    if (ew > (winW * 92) / 100 && eh > (winH * 78) / 100) continue;
                    result.Add(el);
                }
            }
            return result;
        }

        private static string ExtractUrlHost(string url)
        {
            if (string.IsNullOrEmpty(url)) return "";
            try
            {
                Uri u = new Uri(url);
                string h = (u.Host ?? "").ToLowerInvariant();
                if (h.StartsWith("www.", StringComparison.Ordinal)) h = h.Substring(4);
                return h;
            }
            catch { return ""; }
        }

        private Dictionary<string, object> WaitBrowserContentPainted(long hwnd, int maxMs, byte[] preNavHash, string targetUrl)
        {
            if (maxMs < 800) maxMs = 800;
            if (maxMs > 8000) maxMs = 8000;
            string expectedHost = ExtractUrlHost(targetUrl);
            Stopwatch sw = Stopwatch.StartNew();

            // Wait minimum commit window so Chrome leaves New Tab / previous DOM before we sample frames
            Thread.Sleep(Math.Min(320, maxMs / 4));
            FrameMetrics32 prevM = ScreenCapture.ComputeFrameMetrics32(hwnd);
            byte[] prevHash = prevM.Luma16;
            bool sawNavChange = (preNavHash == null);
            bool domReady = false;
            int lastDocCount = 0;
            int stablePainted = 0;
            int lastVivid = prevM.VividCells;
            int lastEdges = prevM.EdgeEnergy;
            long lastDomProbeMs = 0;

            while (sw.ElapsedMilliseconds < maxMs)
            {
                string fs = NativeWin32.CheckFailSafe(true);
                if (fs != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fs);
                Thread.Sleep(55);
                FrameMetrics32 curM = ScreenCapture.ComputeFrameMetrics32(hwnd);
                byte[] curHash = curM.Luma16;
                int maxCell;
                double diff = ScreenCapture.FrameHashDiff(prevHash, curHash, out maxCell);
                prevHash = curHash;

                if (!sawNavChange && preNavHash != null)
                {
                    int navMax;
                    double navDiff = ScreenCapture.FrameHashDiff(preNavHash, curHash, out navMax);
                    if (navDiff >= 0.45 || navMax >= 10) sawNavChange = true;
                }

                lastVivid = curM.VividCells;
                lastEdges = curM.EdgeEnergy;
                bool hasPaintedContent = (lastVivid >= 6 || lastEdges >= 16) && curM.NonWhiteCells > 0;
                bool frameStable = (diff < 0.35 && maxCell < 8);

                // Confirm real webpage Document DOM mounted (prevents exiting early on Chrome New Tab or dark YouTube skeleton!)
                if (!domReady && (sw.ElapsedMilliseconds - lastDomProbeMs) >= 160)
                {
                    lastDomProbeMs = sw.ElapsedMilliseconds;
                    domReady = _uia.ProbeBrowserPageReady(hwnd, expectedHost, out lastDocCount);
                }

                bool readyToSettle = (domReady && hasPaintedContent) ||
                                     (sawNavChange && hasPaintedContent && sw.ElapsedMilliseconds >= 1700);

                if (readyToSettle && frameStable)
                {
                    stablePainted++;
                    if (stablePainted >= 2) break;
                }
                else
                {
                    stablePainted = 0;
                }
            }

            Dictionary<string, object> outMap = new Dictionary<string, object>();
            outMap["settled"] = true;
            outMap["dom_ready"] = domReady;
            outMap["doc_elements"] = lastDocCount;
            outMap["vivid_samples"] = lastVivid;
            outMap["edge_energy"] = lastEdges;
            outMap["wait_ms"] = sw.ElapsedMilliseconds;
            return outMap;
        }

        private Dictionary<string, object> ExecuteFillFileDialog(string filePath)
        {
            List<WindowInfo> wins = NativeWin32.ListWindows();
            WindowInfo dlg = null;
            for (int i = 0; i < wins.Count; i++)
            {
                if (wins[i] != null && wins[i].ClassName == "#32770")
                {
                    dlg = wins[i];
                    break;
                }
            }
            if (dlg == null && _activeHwnd != 0)
            {
                dlg = NativeWin32.FindWindow(_activeHwnd, null);
            }
            if (dlg == null) throw new InvalidOperationException("No open File Open/Save dialog (#32770) found.");

            IntPtr dlgHwnd = new IntPtr(dlg.Hwnd);
            IntPtr editHwnd = IntPtr.Zero;
            IntPtr confirmBtnHwnd = IntPtr.Zero;

            NativeWin32.EnumChildWindows(dlgHwnd, delegate (IntPtr ch, IntPtr lp)
            {
                if (!NativeWin32.IsWindowVisible(ch) || !NativeWin32.IsWindowEnabled(ch)) return true;
                System.Text.StringBuilder sbCls = new System.Text.StringBuilder(64);
                NativeWin32.GetClassName(ch, sbCls, sbCls.Capacity);
                string cls = sbCls.ToString();
                if (cls.Equals("Edit", StringComparison.OrdinalIgnoreCase))
                {
                    IntPtr par = NativeWin32.GetParent(ch);
                    System.Text.StringBuilder pCls = new System.Text.StringBuilder(64);
                    if (par != IntPtr.Zero) NativeWin32.GetClassName(par, pCls, pCls.Capacity);
                    // Prefer the File Name ComboBox Edit over Toolbar/Search edits
                    if (pCls.ToString().IndexOf("ComboBox", StringComparison.OrdinalIgnoreCase) >= 0)
                        editHwnd = ch;
                    else if (editHwnd == IntPtr.Zero)
                        editHwnd = ch;
                }
                else if (cls.Equals("Button", StringComparison.OrdinalIgnoreCase) && confirmBtnHwnd == IntPtr.Zero)
                {
                    string txt = (NativeWin32.GetControlText(ch) ?? "").Replace("&", "").Trim().ToLowerInvariant();
                    if (txt == "open" || txt == "save" || txt == "открыть" || txt == "сохранить" || txt == "ok" || txt == "ок" || txt == "выбрать" || txt == "select")
                    {
                        confirmBtnHwnd = ch;
                    }
                }
                return true;
            }, IntPtr.Zero);

            bool textSet = false;
            bool confirmed = false;
            if (editHwnd != IntPtr.Zero)
            {
                IntPtr smRes;
                textSet = NativeWin32.SendMessageTimeout(editHwnd, NativeWin32.WM_SETTEXT, IntPtr.Zero, filePath, NativeWin32.SMTO_ABORTIFHUNG, 1000, out smRes) != IntPtr.Zero;
                Thread.Sleep(25);
                if (confirmBtnHwnd != IntPtr.Zero)
                {
                    confirmed = NativeWin32.PostMessage(confirmBtnHwnd, NativeWin32.BM_CLICK, IntPtr.Zero, IntPtr.Zero);
                }
                else
                {
                    bool kd = NativeWin32.PostMessage(editHwnd, NativeWin32.WM_KEYDOWN, new IntPtr(0x0D), new IntPtr(1L));
                    bool ku = NativeWin32.PostMessage(editHwnd, NativeWin32.WM_KEYUP, new IntPtr(0x0D), new IntPtr(unchecked((long)0xC0000001UL)));
                    confirmed = kd && ku;
                }
            }
            else
            {
                string stage;
                ElementInfo editEl = _uia.FindSelfHealingByName(dlg, "Имя файла|File name", false, out stage);
                if (editEl != null)
                {
                    string m1;
                    textSet = _uia.GhostAct(dlg.Hwnd, editEl, "set_value", filePath, out m1, true);
                }
                ElementInfo okEl = _uia.FindSelfHealingByName(dlg, "Открыть|Сохранить|Open|Save|OK", false, out stage);
                if (okEl != null)
                {
                    string m2;
                    confirmed = _uia.GhostAct(dlg.Hwnd, okEl, "invoke", "", out m2, true);
                }
            }

            if (!textSet) throw new InvalidOperationException("Could not locate filename Edit control in dialog '" + dlg.Title + "'.");
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["hwnd"] = dlg.Hwnd;
            res["dialog_title"] = dlg.Title;
            res["path"] = filePath;
            res["confirmed"] = confirmed;
            res["background"] = true;
            return res;
        }

        private Dictionary<string, object> ExecuteGoto(Dictionary<string, object> step)
        {
            string rawUrl = JsonLite.GetStr(step, "url", JsonLite.GetStr(step, "target", ""));
            if (string.IsNullOrEmpty(rawUrl)) throw new ArgumentException("goto requires a URL");
            string url;
            string gotoErr;
            if (!NativeWin32.IsAllowedGotoUri(rawUrl, out url, out gotoErr))
            {
                throw new ArgumentException(gotoErr ?? "Blocked URI scheme in goto: only http://, https://, and about:blank are allowed");
            }

            bool isAboutBlank = string.Equals(url, "about:blank", StringComparison.OrdinalIgnoreCase);
            bool openNewTab = JsonLite.GetBool(step, "new_tab", false);
            int maxWait = JsonLite.GetInt(step, "timeout_ms", 4200);
            string winHint = JsonLite.GetStr(step, "window", "браузер");
            if (_preferBackground)
            {
                IntPtr prevFg = NativeWin32.GetForegroundWindow();
                if (isAboutBlank)
                {
                    WindowInfo existingBg = _radar.FindWindowCached(0, winHint, 0);
                    if (existingBg == null || IsAntigravityWin(existingBg))
                    {
                        string[] blankBrowsers = new string[] { "msedge.exe", "chrome.exe" };
                        bool launchedBlank = false;
                        for (int bi = 0; bi < blankBrowsers.Length; bi++)
                        {
                            try
                            {
                                ProcessStartInfo blankPsi = new ProcessStartInfo(blankBrowsers[bi], "about:blank");
                                blankPsi.UseShellExecute = true;
                                Process blankProc = Process.Start(blankPsi);
                                if (blankProc != null) { try { blankProc.Dispose(); } catch { } }
                                launchedBlank = true;
                                break;
                            }
                            catch { }
                        }
                        if (!launchedBlank)
                            throw new InvalidOperationException("about:blank is not a Windows shell protocol handler and no supported browser (msedge.exe/chrome.exe) could be launched in background mode. Pass background: false with an open browser window or use CDP.");
                    }
                }
                else
                {
                    ProcessStartInfo bgPsi = new ProcessStartInfo(url);
                    bgPsi.UseShellExecute = true;
                    Process started = Process.Start(bgPsi);
                    if (started != null) { try { started.Dispose(); } catch { } }
                }

                Stopwatch bgSw = Stopwatch.StartNew();
                WindowInfo openedBg = null;
                while (bgSw.ElapsedMilliseconds < 2400)
                {
                    Thread.Sleep(60);
                    openedBg = _radar.FindWindowCached(0, winHint, 0);
                    if (openedBg != null && !IsAntigravityWin(openedBg))
                    {
                        if (prevFg != IntPtr.Zero && NativeWin32.IsWindow(prevFg) && openedBg.Hwnd != prevFg.ToInt64())
                        {
                            NativeWin32.TuckWindowBehindUser(new IntPtr(openedBg.Hwnd), prevFg, false);
                        }
                        break;
                    }
                }
                long bgTargetH = openedBg != null ? openedBg.Hwnd : 0;
                if (bgTargetH != 0) _activeHwnd = bgTargetH;
                if (prevFg != IntPtr.Zero && NativeWin32.IsWindow(prevFg))
                {
                    long watchHwnd = bgTargetH;
                    Thread gotoGuard = new Thread(delegate ()
                    {
                        try
                        {
                            DateTime deadline = DateTime.UtcNow.AddMilliseconds(1400);
                            while (DateTime.UtcNow < deadline)
                            {
                                Thread.Sleep(75);
                                if (!NativeWin32.IsWindow(prevFg)) break;
                                IntPtr curFg = NativeWin32.GetForegroundWindow();
                                if (curFg == IntPtr.Zero || curFg == prevFg) continue;
                                if (watchHwnd != 0 && curFg.ToInt64() == watchHwnd)
                                {
                                    NativeWin32.TuckWindowBehindUser(curFg, prevFg, false);
                                }
                                else
                                {
                                    int fgPid;
                                    NativeWin32.GetWindowThreadProcessId(curFg, out fgPid);
                                    if (IsWebBrowserProcess(NativeWin32.FastGetProcessName(fgPid)))
                                    {
                                        NativeWin32.TuckWindowBehindUser(curFg, prevFg, false);
                                    }
                                }
                            }
                        }
                        catch { }
                    });
                    gotoGuard.IsBackground = true;
                    gotoGuard.Start();
                }
                Dictionary<string, object> bgOut = new Dictionary<string, object>();
                bgOut["hwnd"] = bgTargetH;
                bgOut["url"] = url;
                bgOut["background"] = true;
                bgOut["wait_ms"] = bgSw.ElapsedMilliseconds;
                return bgOut;
            }
            WindowInfo bw = _radar.FindWindowCached(0, winHint, 0);
            if (bw != null && !IsAntigravityWin(bw))
            {
                NativeWin32.FocusWindow(new IntPtr(bw.Hwnd));
                _activeHwnd = bw.Hwnd;
                InputEngine.SendHotkey(new string[] { "Ctrl", openNewTab ? "T" : "L" });
                Thread.Sleep(openNewTab ? 65 : 22);
                // Capture preNav AFTER Ctrl+T so the New Tab Page itself never masquerades as the loaded destination!
                byte[] preNav = ScreenCapture.ComputeFrameHash(bw.Hwnd);
                InputEngine.TypeText(url, url.Length <= 64 ? "unicode" : "paste", false, true);
                Dictionary<string, object> settle = WaitBrowserContentPainted(bw.Hwnd, maxWait, preNav, url);
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["hwnd"] = bw.Hwnd;
                res["url"] = url;
                res["reused_browser"] = true;
                res["new_tab"] = openNewTab;
                res["dom_ready"] = JsonLite.GetBool(settle, "dom_ready", false);
                res["vivid_samples"] = JsonLite.GetInt(settle, "vivid_samples", 0);
                res["settle_ms"] = JsonLite.GetLong(settle, "wait_ms", 0);
                return res;
            }

            ProcessStartInfo psi = new ProcessStartInfo(url);
            psi.UseShellExecute = true;
            Process startedFg = Process.Start(psi);
            if (startedFg != null) { try { startedFg.Dispose(); } catch { } }

            Stopwatch sw = Stopwatch.StartNew();
            WindowInfo opened = null;
            while (sw.ElapsedMilliseconds < 4200)
            {
                Thread.Sleep(55);
                opened = _radar.FindWindowCached(0, "браузер", 0);
                if (opened != null && !IsAntigravityWin(opened)) break;
            }
            long targetH = opened != null ? opened.Hwnd : 0;
            if (targetH != 0)
            {
                NativeWin32.FocusWindow(new IntPtr(targetH));
                _activeHwnd = targetH;
                WaitBrowserContentPainted(targetH, maxWait, null, url);
            }

            Dictionary<string, object> outLaunch = new Dictionary<string, object>();
            outLaunch["hwnd"] = targetH;
            outLaunch["url"] = url;
            outLaunch["reused_browser"] = false;
            outLaunch["wait_ms"] = sw.ElapsedMilliseconds;
            return outLaunch;
        }

        private Dictionary<string, object> ExecuteScanFeed(long hwnd, int pages, int scrollStep)
        {
            if (pages < 1) pages = 1;
            if (pages > 5) pages = 5;
            if (scrollStep == 0) scrollStep = -8;

            WindowInfo w = NativeWin32.FindWindow(hwnd, null);
            if (w == null) throw new InvalidOperationException("Target window not found for scan_feed");
            if (!_preferBackground) NativeWin32.FocusWindow(new IntPtr(w.Hwnd));
            _activeHwnd = w.Hwnd;
            Thread.Sleep(20);

            bool isBrowser = IsWebBrowserProcess(w.ProcessName);
            int winW = Math.Max(200, w.Right - w.Left);
            int winH = Math.Max(200, w.Bottom - w.Top);
            int scrollCx = w.Left + winW / 2;
            int scrollCy = w.Top + (winH * 56) / 100;

            _scanRegistry.Clear();
            _scanHwnd = w.Hwnd;
            _scanScrollStep = scrollStep;
            _scanScrollCx = scrollCx;
            _scanScrollCy = scrollCy;
            _scanCurrentPage = 0;

            List<Bitmap> panels = new List<Bitmap>(pages);
            List<string> headers = new List<string>(pages);
            System.Text.StringBuilder dslSb = new System.Text.StringBuilder();
            int nextId = 1;

            try
            {
                for (int p = 0; p < pages; p++)
                {
                    if (p > 0)
                    {
                        if (_preferBackground) InputEngine.BgScroll(w.Hwnd, scrollCx, scrollCy, scrollStep, 0);
                        else InputEngine.Scroll(scrollCx, scrollCy, scrollStep, 0);
                        _scanCurrentPage = p;
                        WaitVisualSettle(w.Hwnd, 380);
                    }

                    _radar.InvalidateObserve();
                    ObserveResult obs = null;
                    try { obs = _uia.Observe(w, "interactive_only", false, 180, false, "auto", null, false); }
                    catch { obs = null; }

                    List<ScanCardBadge> pageBadges = new List<ScanCardBadge>();
                    double scanDpi = NativeWin32.GetWindowDpiSafe(new IntPtr(w.Hwnd)) / 96.0;
                    int scaledTopBrowser = (int)Math.Round(232.0 * scanDpi);
                    int scaledTopOther = (int)Math.Round(135.0 * scanDpi);
                    int contentTop = (isBrowser && winH >= (int)Math.Round(720.0 * scanDpi))
                        ? (w.Top + Math.Max(scaledTopBrowser, (winH * 17) / 100))
                        : (w.Top + Math.Min(scaledTopOther, winH / 7));
                    int contentBottom = w.Bottom - (int)Math.Round(20.0 * scanDpi);
                    int sidebarCutoff = (int)Math.Round(225.0 * scanDpi);
                    int badgeNearDx = (int)Math.Round(68.0 * scanDpi);
                    int badgeNearDy = (int)Math.Round(48.0 * scanDpi);

                    if (obs != null && obs.Elements != null)
                    {
                        for (int i = 0; i < obs.Elements.Count && pageBadges.Count < 28; i++)
                        {
                            ElementInfo el = obs.Elements[i];
                            if (el == null) continue;
                            int ew = el.Right - el.Left;
                            int eh = el.Bottom - el.Top;
                            if (el.Cy < contentTop || el.Cy > contentBottom) continue;
                            if (ew < (int)Math.Round(42.0 * scanDpi) || eh < (int)Math.Round(20.0 * scanDpi)) continue;
                            if (ew > (winW * 92) / 100 && eh > (winH * 78) / 100) continue;
                            if (winW >= (int)Math.Round(1100.0 * scanDpi) && el.Right < w.Left + sidebarCutoff) continue;
                            if (isBrowser && IsNoisyFeedActionControl(el)) continue;

                            bool nearDup = false;
                            for (int k = 0; k < pageBadges.Count; k++)
                            {
                                int dx = Math.Abs(pageBadges[k].Cx - el.Cx);
                                int dy = Math.Abs(pageBadges[k].Cy - el.Cy);
                                if (dx < badgeNearDx && dy < badgeNearDy) { nearDup = true; break; }
                            }
                            if (nearDup) continue;

                            ScanCardBadge b = new ScanCardBadge();
                            b.ScanId = nextId++;
                            b.PageIndex = p;
                            b.Name = el.Name ?? "";
                            b.Left = el.Left;
                            b.Top = el.Top;
                            b.Right = el.Right;
                            b.Bottom = el.Bottom;
                            b.Cx = el.Cx;
                            b.Cy = el.Cy;
                            pageBadges.Add(b);
                            _scanRegistry[b.ScanId] = b;

                            if (dslSb.Length > 0) dslSb.Append('\n');
                            dslSb.AppendFormat(CultureInfo.InvariantCulture, "[#{0} p{1}] \"{2}\" ({3},{4})",
                                b.ScanId, p + 1, b.Name, b.Cx, b.Cy);
                        }
                    }

                    // Fallback 3x2 grid badges when custom canvas/webview exposes <2 UIA items
                    if (pageBadges.Count < 2)
                    {
                        int cols = 3;
                        int rows = 2;
                        int usableL = w.Left + (winW >= 1100 ? 240 : 40);
                        int usableW = Math.Max(180, w.Right - 40 - usableL);
                        int usableH = Math.Max(160, contentBottom - contentTop);
                        for (int r = 0; r < rows; r++)
                        {
                            for (int c = 0; c < cols; c++)
                            {
                                ScanCardBadge gb = new ScanCardBadge();
                                gb.ScanId = nextId++;
                                gb.PageIndex = p;
                                gb.Left = usableL + (usableW * c) / cols + 8;
                                gb.Right = usableL + (usableW * (c + 1)) / cols - 8;
                                gb.Top = contentTop + (usableH * r) / rows + 8;
                                gb.Bottom = contentTop + (usableH * (r + 1)) / rows - 8;
                                gb.Cx = (gb.Left + gb.Right) / 2;
                                gb.Cy = (gb.Top + gb.Bottom) / 2;
                                gb.Name = string.Format(CultureInfo.InvariantCulture, "GridSlot_r{0}_c{1}", r + 1, c + 1);
                                pageBadges.Add(gb);
                                _scanRegistry[gb.ScanId] = gb;
                            }
                        }
                    }

                    headers.Add(string.Format(CultureInfo.InvariantCulture,
                        "VIEWPORT {0}/{1}  |  ALWAYS click via: click_scan <number>  (NEVER raw click x y on scrolled panels!)",
                        p + 1, pages));
                    panels.Add(ScreenCapture.CaptureScanPanelBitmap(w.Hwnd, pageBadges, 1280));
                }

                // Scroll back to Viewport 1 so Screen 1 remains visible and consistent if user/agent inspects it!
                if (_scanCurrentPage > 0)
                {
                    if (_preferBackground) InputEngine.BgScroll(w.Hwnd, scrollCx, scrollCy, -(_scanCurrentPage * scrollStep), 0);
                    else InputEngine.Scroll(scrollCx, scrollCy, -(_scanCurrentPage * scrollStep), 0);
                    _scanCurrentPage = 0;
                    WaitVisualSettle(w.Hwnd, 280);
                }

                CaptureResult sheet = ScreenCapture.SaveContactSheet(panels, headers, 76);
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["path"] = sheet.Path;
                res["image_path"] = sheet.Path;
                res["pages_scanned"] = pages;
                res["scan_count"] = _scanRegistry.Count;
                res["scan_dsl"] = dslSb.ToString();
                res["usage_hint"] = "Inspect path ONCE via read_file (if needed), then run desktop_run with: click_scan <number>";
                return res;
            }
            finally
            {
                for (int i = 0; i < panels.Count; i++)
                {
                    if (panels[i] != null) panels[i].Dispose();
                }
            }
        }

        private Dictionary<string, object> ExecuteClickScan(int scanId)
        {
            ScanCardBadge target;
            if (!_scanRegistry.TryGetValue(scanId, out target))
                throw new InvalidOperationException("Scan badge #" + scanId.ToString(CultureInfo.InvariantCulture) + " not in cache (run scan_feed first)");

            if (_scanHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_scanHwnd)))
            {
                if (!_preferBackground) NativeWin32.FocusWindow(new IntPtr(_scanHwnd));
                _activeHwnd = _scanHwnd;
            }

            int pageDiff = target.PageIndex - _scanCurrentPage;
            if (pageDiff != 0)
            {
                int reverseDelta = pageDiff * _scanScrollStep;
                if (_preferBackground && _scanHwnd != 0) InputEngine.BgScroll(_scanHwnd, _scanScrollCx, _scanScrollCy, reverseDelta, 0);
                else InputEngine.Scroll(_scanScrollCx, _scanScrollCy, reverseDelta, 0);
                _scanCurrentPage = target.PageIndex;
                WaitVisualSettle(_scanHwnd, 420);
            }

            int clickX = target.Cx;
            int clickY = target.Cy;
            string anchorMode = "scan_coords";

            // Re-anchor on live UIA element name if available so smooth-scroll inertia offsets never miss!
            if (_scanHwnd != 0 && !string.IsNullOrEmpty(target.Name) && target.Name.Length >= 5 && !target.Name.StartsWith("GridSlot_", StringComparison.Ordinal))
            {
                try
                {
                    WindowInfo w = NativeWin32.FindWindow(_scanHwnd, null);
                    if (w != null)
                    {
                        ObserveResult liveObs = _uia.Observe(w, "interactive_only", false, 160, false, "auto", null, false);
                        if (liveObs != null && liveObs.Elements != null)
                        {
                            string q = target.Name.ToLowerInvariant();
                            int bestDist = int.MaxValue;
                            for (int i = 0; i < liveObs.Elements.Count; i++)
                            {
                                ElementInfo el = liveObs.Elements[i];
                                if (el == null || string.IsNullOrEmpty(el.Name)) continue;
                                if (el.Name.Equals(target.Name, StringComparison.OrdinalIgnoreCase) || el.Name.ToLowerInvariant().Contains(q))
                                {
                                    int d = Math.Abs(el.Cx - target.Cx) + Math.Abs(el.Cy - target.Cy);
                                    if (d < bestDist)
                                    {
                                        bestDist = d;
                                        clickX = el.Cx;
                                        clickY = el.Cy;
                                        anchorMode = "live_uia_reanchored";
                                    }
                                }
                            }
                        }
                    }
                }
                catch { }
            }

            if (_preferBackground)
            {
                if (_scanHwnd == 0 || !NativeWin32.IsWindow(new IntPtr(_scanHwnd)))
                    throw new InvalidOperationException("Background mode refused physical click_scan because scanned window is no longer valid.");
                if (!InputEngine.BgClick(_scanHwnd, clickX, clickY, "left", 1))
                    throw new InvalidOperationException(InputEngine.FormatBgFailure("BgClick"));
            }
            else
            {
                InputEngine.Click(clickX, clickY, "left", 1, "snappy", 0);
            }
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["scan_id"] = scanId;
            res["name"] = target.Name;
            res["x"] = clickX;
            res["y"] = clickY;
            res["anchor"] = anchorMode;
            if (_preferBackground) res["background"] = true;
            return res;
        }

        private Dictionary<string, object> HandleClipboard(Dictionary<string, object> args)
        {
            string action = JsonLite.GetStr(args, "action", "get").ToLowerInvariant();
            if (action == "get" || action == "read")
            {
                return NativeWin32.GetClipboardRichInfo();
            }
            Dictionary<string, object> res = new Dictionary<string, object>();
            if (action == "clear")
            {
                res["cleared"] = NativeWin32.ClearClipboard();
            }
            else if (action == "set")
            {
                string text = JsonLite.GetStr(args, "text", "");
                res["set"] = NativeWin32.SetClipboardText(text);
                res["length"] = text.Length;
            }
            else if (action == "get_files")
            {
                List<string> files = NativeWin32.GetClipboardFiles();
                res["files"] = files;
                res["count"] = files.Count;
            }
            else if (action == "set_files")
            {
                List<object> raw = JsonLite.GetList(args, "files");
                List<string> paths = new List<string>();
                if (raw != null)
                {
                    for (int i = 0; i < raw.Count; i++)
                    {
                        string p = Convert.ToString(raw[i], CultureInfo.InvariantCulture);
                        if (!string.IsNullOrEmpty(p)) paths.Add(OsFusionEngine.ExpandSpecialPath(p));
                    }
                }
                res["set"] = NativeWin32.SetClipboardFiles(paths);
                res["count"] = paths.Count;
            }
            else
            {
                return NativeWin32.GetClipboardRichInfo();
            }
            return res;
        }

        // One exact target and one mutation. Subscribe before the click so
        // changes made synchronously in a control handler cannot be missed.
        private static bool ContainsName(ObserveResult obs, string name)
        {
            return obs.Elements != null && obs.Elements.Exists(e => e != null && !e.IsPassword &&
                string.Equals(e.Name, name, StringComparison.OrdinalIgnoreCase));
        }

        private Dictionary<string, object> RunLive(Dictionary<string, object> args,
            Dictionary<string, object> batch, List<object> steps)
        {
            long hwnd = JsonLite.GetLong(args, "hwnd", 0);
            var step = steps.Count == 1 ? steps[0] as Dictionary<string, object> : null;
            string op = step == null ? "" : JsonLite.GetStr(step, "op", "");
            if (hwnd == 0 || _activeHwnd != hwnd || !_preferBackground || step == null ||
                (op != "click" && op != "click_id" && op != "scroll" && op != "click_exact") ||
                step.ContainsKey("window") || step.ContainsKey("hwnd") || step.ContainsKey("mode") ||
                step.ContainsKey("background") || step.ContainsKey("optional") || step.ContainsKey("if_el") ||
                step.ContainsKey("unless_el") || step.ContainsKey("if_win") || step.ContainsKey("unless_win"))
                throw new ArgumentException("live requires one background click or scroll on an explicit hwnd");
            var target = NativeWin32.FindWindow(hwnd, null);
            if (target == null || target.Hwnd != hwnd || target.IsMinimized)
                throw new InvalidOperationException("Live target unavailable");
            string expected = JsonLite.GetStr(args, "live_expect", "").Trim();
            if (expected.Length > 240) throw new ArgumentException("live_expect too long");
            int budget = Math.Min(3000, Math.Max(0, JsonLite.GetInt(args, "after_wait_ms", 185)));
            bool compact = JsonLite.GetStr(args, "format", "compact") != "full";
            if (op == "click_exact") {
                string name = JsonLite.GetStr(step, "name", "").Trim();
                string before = JsonLite.GetStr(step, "before", "").Trim();
                if (name.Length == 0 || name.Length > 240 || before.Length > 240 || expected.Length == 0)
                    throw new ArgumentException("click_exact requires a button name and live_expect");
                var obs = _uia.Observe(target, "all", false, 300, false, "auto", null, false, true);
                if (obs.Elements == null || obs.Elements.Count >= 300 || obs.TotalElements > 300)
                    throw new InvalidOperationException("Incomplete button lookup");
                var buttons = obs.Elements.FindAll(e => e != null && !e.IsPassword &&
                    (e.ControlTypeId == 50000 || e.ShortType == "Btn") &&
                    string.Equals(e.Name, name, StringComparison.OrdinalIgnoreCase));
                if (buttons.Count != 1) throw new InvalidOperationException("Unique button not found");
                if (before.Length > 0 && !ContainsName(obs, before))
                    throw new InvalidOperationException("Stale prerequisite. Observe again.");
                if (ContainsName(obs, expected))
                    throw new InvalidOperationException("Expected state already present. No click sent.");
                var button = buttons[0];
                if (button.Cx < target.Left || button.Cx >= target.Right || button.Cy < target.Top || button.Cy >= target.Bottom)
                    throw new InvalidOperationException("Button outside the target");
                steps[0] = new Dictionary<string, object> { {"op", "click_id"}, {"id", button.Ref ?? button.Id} };
            }
            batch["after"] = "none";
            batch["observe_after"] = false;
            using (var signal = new WindowSignal(hwnd, target.Pid))
            {
                if (!signal.Bound) throw new InvalidOperationException("Live window changed");
                var watch = Stopwatch.StartNew();
                Dictionary<string, object> result;
                _liveWindow = signal;
                try { result = HandleBatch(batch); }
                finally { _liveWindow = null; }
                result["action_ms"] = watch.ElapsedMilliseconds;
                if (!JsonLite.GetBool(result, "ok", true)) return result;
                watch.Restart();
                int reads = 0;
                try {
                    bool seen = false;
                    for (;;) {
                        int remaining = budget - (int)watch.ElapsedMilliseconds;
                        if (remaining > 0) {
                            // A missing event cannot prevent an exact-name check.
                            int maxWait = expected.Length == 0 ? remaining : (reads == 0 ? 14 : 42);
                            if (signal.Wait(Math.Min(remaining, maxWait))) {
                                seen = true;
                                Thread.Sleep(Math.Min(8, remaining));
                            }
                        }
                        if (!signal.Bound || _activeHwnd != hwnd) throw new InvalidOperationException("Target lost");
                        string stop = NativeWin32.CheckFailSafe(true);
                        if (stop != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + stop);
                        WindowInfo current = NativeWin32.FindWindow(hwnd, null);
                        if (current == null || current.Pid != target.Pid || current.Hwnd != hwnd || current.IsMinimized)
                            throw new InvalidOperationException("Live target no longer visible");
                        _radar.InvalidateObserve(hwnd);
                        var obs = _uia.Observe(current, "all", false, 140, false, "auto", null, false, compact);
                        reads++;
                        if (!signal.Bound) throw new InvalidOperationException("Target changed during read");
                        bool matched = expected.Length > 0 && ContainsName(obs, expected);
                        if (expected.Length > 0 && !matched && watch.ElapsedMilliseconds < budget) continue;
                        result["after_dsl"] = compact ? Uia3Engine.FormatCompactDsl(obs, null) : obs.TextDsl;
                        result["after_hwnd"] = hwnd;
                        result["live_events"] = signal.Revision;
                        result["live_reads"] = reads;
                        result["live_status"] = matched ? "matched" : expected.Length > 0 ? "unconfirmed" :
                            seen ? "event" : signal.Active ? "timeout" : "fallback";
                        result["after_wait_ms"] = watch.ElapsedMilliseconds;
                        if (expected.Length > 0 && !matched)
                            throw new InvalidOperationException("Expected UI name absent. Inspect the result, do not replay the action.");
                        return result;
                    }
                } catch (Exception ex) {
                    result["ok"] = false;
                    result["after_error"] = ex.Message;
                    result["error"] = "Live verification: " + ex.Message;
                    return result;
                }
            }
        }

        private Dictionary<string, object> HandleRun(Dictionary<string, object> args)
        {
            string script = JsonLite.GetStr(args, "script", JsonLite.GetStr(args, "commands", ""));
            List<object> jsonActions = JsonLite.GetList(args, "actions");
            if (jsonActions == null) jsonActions = JsonLite.GetList(args, "steps");
            if (string.IsNullOrEmpty(script) && (jsonActions == null || jsonActions.Count == 0))
                throw new ArgumentException("Missing script string or actions array for desktop_run");

            bool live = string.Equals(JsonLite.GetStr(args, "after", ""), "live", StringComparison.OrdinalIgnoreCase);
            if (live && (!_preferBackground || JsonLite.GetLong(args, "hwnd", 0) == 0 || args.ContainsKey("window")))
                throw new ArgumentException("Live requires an exact hwnd and background mode");
            // Bind optional top-level window/hwnd BEFORE executing DSL/JSON steps so background targeting works without an explicit `switch`,
            // AND when `background: false` is requested, immediately focus the bound target window so foreground SendInput never leaks into an occluding window!
            if (args.ContainsKey("hwnd") || args.ContainsKey("window"))
            {
                WindowInfo boundWin = ResolveTargetWindow(args, false);
                if (boundWin == null)
                {
                    throw new InvalidOperationException("Target window not found for desktop_run: " + JsonLite.GetStr(args, "window", JsonLite.GetStr(args, "hwnd", "")));
                }
                _activeHwnd = boundWin.Hwnd;
                if (!_preferBackground)
                {
                    _explicitTargetHwnd = boundWin.Hwnd;
                    NativeWin32.FocusWindow(new IntPtr(boundWin.Hwnd));
                    Thread.Sleep(24);
                }
            }

            List<object> steps = new List<object>();
            if (jsonActions != null && jsonActions.Count > 0)
            {
                for (int i = 0; i < jsonActions.Count; i++)
                {
                    Dictionary<string, object> act = jsonActions[i] as Dictionary<string, object>;
                    if (act == null) continue;
                    Dictionary<string, object> copy = new Dictionary<string, object>(act);
                    string rawOp = JsonLite.GetStr(copy, "op", JsonLite.GetStr(copy, "type", JsonLite.GetStr(copy, "action", ""))).Trim().ToLowerInvariant();
                    if (rawOp == "dblclick" || rawOp == "dclick") rawOp = "double_click";
                    else if (rawOp == "rclick") rawOp = "right_click";
                    else if (rawOp == "open") rawOp = "launch";
                    else if (rawOp == "switch") rawOp = "focus";
                    else if (rawOp == "min") rawOp = "minimize";
                    else if (rawOp == "max") rawOp = "maximize";
                    else if (rawOp == "clip_get") rawOp = "clipboard_get";
                    else if (rawOp == "clip_set") rawOp = "clipboard_set";
                    else if (rawOp == "wait" && (copy.ContainsKey("ms") || (!copy.ContainsKey("window") && !copy.ContainsKey("query") && !copy.ContainsKey("target"))))
                    {
                        rawOp = "sleep";
                        if (!copy.ContainsKey("ms") && copy.ContainsKey("timeout_ms")) copy["ms"] = copy["timeout_ms"];
                    }
                    if ((rawOp == "focus" || rawOp == "minimize" || rawOp == "maximize" || rawOp == "restore" || rawOp == "close") &&
                        !copy.ContainsKey("window") && !copy.ContainsKey("hwnd") && copy.ContainsKey("target"))
                    {
                        copy["window"] = copy["target"];
                    }
                    if (rawOp == "focus" && (copy.ContainsKey("ref") || copy.ContainsKey("id"))) rawOp = "focus_id";
                    copy["op"] = rawOp;
                    steps.Add(copy);
                }
            }
            if (!string.IsNullOrEmpty(script))
            {
                List<string> rawCmds = SplitScriptCommands(script);
                for (int i = 0; i < rawCmds.Count; i++)
                {
                    List<string> tok = TokenizeCommand(rawCmds[i]);
                    if (tok.Count == 0) continue;
                    Dictionary<string, object> step = CompileDslCommand(tok);
                    if (step != null) steps.Add(step);
                }
            }
            if (steps.Count == 0) throw new ArgumentException("No executable commands found in script/actions");

            Dictionary<string, object> batchArgs = new Dictionary<string, object>();
            batchArgs["steps"] = steps;
            batchArgs["compact_trace"] = JsonLite.GetBool(args, "compact_trace", true);
            batchArgs["hud"] = JsonLite.GetBool(args, "hud", true);
            batchArgs["after"] = JsonLite.GetStr(args, "after", "none");
            if (args.ContainsKey("after_wait_ms"))
                batchArgs["after_wait_ms"] = JsonLite.GetInt(args, "after_wait_ms", 0);
            batchArgs["observe_after"] = JsonLite.GetBool(args, "observe_after", false);
            batchArgs["observe_diff"] = JsonLite.GetBool(args, "observe_diff", false);
            if (args.ContainsKey("grid")) batchArgs["grid"] = JsonLite.GetBool(args, "grid", false);
            if (args.ContainsKey("som")) batchArgs["som"] = JsonLite.GetBool(args, "som", false);
            if (args.ContainsKey("inline")) batchArgs["inline"] = JsonLite.GetBool(args, "inline", true);
            foreach (string key in new[] { "only_if_changed", "since_hash", "max_width", "quality", "save_to_disk", "format" })
                if (args.ContainsKey(key)) batchArgs[key] = args[key];

            string prevCs = _defaultCoordSpace;
            _defaultCoordSpace = JsonLite.GetStr(args, "coord_space", "screen").Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(_defaultCoordSpace)) _defaultCoordSpace = "screen";
            try
            {
                if (live) return RunLive(args, batchArgs, steps);
                return HandleBatch(batchArgs);
            }
            finally
            {
                _defaultCoordSpace = prevCs;
            }
        }

        private static string[] ParseHotkeyString(string ks)
        {
            List<string> outKeys = new List<string>();
            if (string.IsNullOrEmpty(ks)) return outKeys.ToArray();
            string s = ks.Trim();
            int i = 0;
            while (i < s.Length)
            {
                while (i < s.Length && char.IsWhiteSpace(s[i])) i++;
                if (i >= s.Length) break;
                if (s[i] == '+' || s[i] == ',')
                {
                    // Standalone trailing or double '+' / ',' means the literal '+' or ',' key
                    outKeys.Add(s[i].ToString());
                    i++;
                    continue;
                }
                int start = i;
                while (i < s.Length && s[i] != '+' && s[i] != ',' && !char.IsWhiteSpace(s[i])) i++;
                if (i > start) outKeys.Add(s.Substring(start, i - start));
                if (i < s.Length && (s[i] == '+' || s[i] == ','))
                {
                    // Skip single separator '+' or ',' unless followed by end-of-string (e.g. "Ctrl++" -> after "Ctrl", skip first '+', next iteration sees literal '+')
                    if (i + 1 < s.Length) i++;
                    else { outKeys.Add(s[i].ToString()); i++; }
                }
            }
            return outKeys.ToArray();
        }

        private static bool LooksLikeWindowsPathPrefix(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            if (s.Length >= 3 && char.IsLetter(s[0]) && s[1] == ':' && (s[2] == '\\' || s[2] == '/')) return true;
            if (s.Length >= 2 && s[0] == '\\' && s[1] == '\\') return true;
            return false;
        }

        private static bool IsUncDoubleBackslashStart(string cmd, int backslashIndex)
        {
            // Distinguish UNC literal "\\server\share" from escaped backslash string like "\\n", "\\t", or "\\"
            int hostStart = backslashIndex + 2;
            if (hostStart >= cmd.Length) return false;
            char firstHost = cmd[hostStart];
            if (firstHost == '"' || firstHost == '\\' || char.IsWhiteSpace(firstHost)) return false;
            int nextQuote = cmd.IndexOf('"', hostStart);
            int nextSlash = cmd.IndexOf('\\', hostStart);
            return nextSlash > hostStart && (nextQuote < 0 || nextSlash < nextQuote);
        }

        private static List<string> SplitScriptCommands(string script)
        {
            List<string> result = new List<string>();
            System.Text.StringBuilder cur = new System.Text.StringBuilder();
            bool inDouble = false;
            bool inSingle = false;
            for (int i = 0; i < script.Length; i++)
            {
                char c = script[i];
                if (c == '\\' && inDouble && i + 1 < script.Length && script[i + 1] == '\\')
                {
                    cur.Append(c);
                    cur.Append(script[++i]);
                    continue;
                }
                if (c == '\\' && inDouble && i + 1 < script.Length && script[i + 1] == '"')
                {
                    // Treat \" as escaped quote ONLY when NOT a trailing Windows directory slash like "C:\dir\" (followed by whitespace, ';', or EOF)
                    bool followedByDelim = (i + 2 >= script.Length) || script[i + 2] == ';' || script[i + 2] == '\n' || script[i + 2] == '\r' || char.IsWhiteSpace(script[i + 2]);
                    bool hasWinRoot = cur.Length >= 3 && cur.ToString().IndexOf(":\\", StringComparison.Ordinal) >= 0;
                    if (!(followedByDelim && hasWinRoot))
                    {
                        cur.Append(c);
                        cur.Append(script[++i]);
                        continue;
                    }
                }
                if (c == '"' && !inSingle)
                {
                    inDouble = !inDouble;
                    cur.Append(c);
                    continue;
                }
                if (c == '\'' && !inDouble)
                {
                    inSingle = !inSingle;
                    cur.Append(c);
                    continue;
                }
                if (!inDouble && !inSingle && (c == ';' || c == '\n' || c == '\r'))
                {
                    string item = cur.ToString().Trim();
                    if (item.Length > 0) result.Add(item);
                    cur.Length = 0;
                    continue;
                }
                cur.Append(c);
            }
            string last = cur.ToString().Trim();
            if (last.Length > 0) result.Add(last);
            return result;
        }

        private static List<string> TokenizeCommand(string cmd)
        {
            List<string> tokens = new List<string>();
            System.Text.StringBuilder cur = new System.Text.StringBuilder();
            bool inDouble = false;
            bool inSingle = false;
            bool hasToken = false;

            for (int i = 0; i < cmd.Length; i++)
            {
                char c = cmd[i];
                if (c == '\\' && inDouble && i + 1 < cmd.Length)
                {
                    char next = cmd[i + 1];
                    string soFar = cur.ToString();
                    // Treat "C:" immediately before '\' (e.g. "C:\temp\report.pdf", "D:\node\app.js") as a Windows path prefix!
                    bool isWinPath = LooksLikeWindowsPathPrefix(soFar) ||
                                     (soFar.Length == 2 && char.IsLetter(soFar[0]) && soFar[1] == ':');
                    if (next == '"')
                    {
                        bool followedByDelim = (i + 2 >= cmd.Length) || char.IsWhiteSpace(cmd[i + 2]);
                        if (isWinPath && followedByDelim)
                        {
                            // Preserve trailing backslash in Windows directory path like "C:\Users\"
                            cur.Append('\\');
                            hasToken = true;
                            continue;
                        }
                        cur.Append('"');
                        i++;
                        hasToken = true;
                        continue;
                    }
                    if (!isWinPath && next == '\\')
                    {
                        if (cur.Length == 0 && IsUncDoubleBackslashStart(cmd, i))
                        {
                            cur.Append("\\\\");
                            i++;
                            hasToken = true;
                            continue;
                        }
                        cur.Append('\\');
                        i++;
                        hasToken = true;
                        continue;
                    }
                    if (!isWinPath && next == 'n') { cur.Append('\n'); i++; hasToken = true; continue; }
                    if (!isWinPath && next == 't') { cur.Append('\t'); i++; hasToken = true; continue; }
                    // Keep literal backslash intact for Windows paths (e.g. C:\temp\report.pdf, D:\node\app.js)
                    cur.Append('\\');
                    hasToken = true;
                    continue;
                }
                if (c == '"' && !inSingle)
                {
                    inDouble = !inDouble;
                    hasToken = true;
                    continue;
                }
                if (c == '\'' && !inDouble)
                {
                    inSingle = !inSingle;
                    hasToken = true;
                    continue;
                }
                if (!inDouble && !inSingle && char.IsWhiteSpace(c))
                {
                    if (hasToken)
                    {
                        tokens.Add(cur.ToString());
                        cur.Length = 0;
                        hasToken = false;
                    }
                    continue;
                }
                cur.Append(c);
                hasToken = true;
            }
            if (hasToken) tokens.Add(cur.ToString());
            return tokens;
        }

        private static int ParseDslInt(string s, int fallback)
        {
            int v;
            if (int.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out v)) return v;
            return fallback;
        }

        private static bool IsDslInt(string s)
        {
            int v;
            return int.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out v);
        }

        private const int MaxDslPrefixDepth = 12;

        private static bool IsDslNumber(string s)
        {
            double d;
            return !string.IsNullOrWhiteSpace(s) &&
                   double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d) &&
                   !double.IsNaN(d) && !double.IsInfinity(d);
        }

        private static int ParseDslCoord(string s, string label)
        {
            double d;
            if (string.IsNullOrWhiteSpace(s) ||
                !double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d) ||
                double.IsNaN(d) || double.IsInfinity(d))
            {
                throw new ArgumentException("Invalid numeric " + label + " coordinate in DSL: '" + (s ?? "") + "'");
            }
            if (d > int.MaxValue || d < int.MinValue)
                throw new ArgumentException("Coordinate out of range in DSL: '" + s + "'");
            return (int)Math.Round(d, MidpointRounding.AwayFromZero);
        }

        private static Dictionary<string, object> CompileDslCommand(List<string> tok)
        {
            return CompileDslCommand(tok, 0);
        }

        private static Dictionary<string, object> CompileDslCommand(List<string> tok, int depth)
        {
            if (depth > MaxDslPrefixDepth)
                throw new ArgumentException("DSL prefix nesting exceeds maximum depth (" + MaxDslPrefixDepth + ")");

            string verb = tok[0].ToLowerInvariant();

            // Reactive prefix wrappers: try <cmd>, if_win "W" <cmd>, unless_win "W" <cmd>, if_el "Q" <cmd>, unless_el "Q" <cmd>
            if (verb == "try")
            {
                if (tok.Count < 2) throw new ArgumentException("try requires an inner command");
                List<string> subTok = tok.GetRange(1, tok.Count - 1);
                Dictionary<string, object> inner = CompileDslCommand(subTok, depth + 1);
                if (inner != null) inner["optional"] = true;
                return inner;
            }
            if (verb == "if_win" || verb == "unless_win" || verb == "if_el" || verb == "unless_el")
            {
                if (tok.Count < 3) throw new ArgumentException(verb + " requires <query> <command...>");
                string condVal = tok[1];
                List<string> subTok = tok.GetRange(2, tok.Count - 2);
                Dictionary<string, object> inner = CompileDslCommand(subTok, depth + 1);
                if (inner != null) inner[verb] = condVal;
                return inner;
            }

            Dictionary<string, object> step = new Dictionary<string, object>();

            if (verb == "hud")
            {
                step["op"] = "hud";
                step["text"] = tok.Count > 1 ? tok[1] : "";
                if (tok.Count > 2) step["ms"] = ParseDslInt(tok[2], 1600);
                return step;
            }
            if (verb == "explorer")
            {
                if (tok.Count < 2) throw new ArgumentException("explorer requires folder path or alias");
                step["op"] = "explorer";
                step["path"] = tok[1];
                if (tok.Count > 2 && tok[2].ToLowerInvariant() == "new") step["reuse"] = false;
                return step;
            }
            if (verb == "select_file" || verb == "reveal")
            {
                if (tok.Count < 2) throw new ArgumentException("select_file requires file path");
                step["op"] = "select_file";
                step["path"] = tok[1];
                return step;
            }
            if (verb == "media")
            {
                step["op"] = "media";
                step["media_action"] = tok.Count > 1 ? tok[1] : "play_pause";
                return step;
            }
            if (verb == "volume" || verb == "vol")
            {
                if (tok.Count < 2) throw new ArgumentException("volume requires percent (0..100 or +N/-N)");
                step["op"] = "volume";
                string rawVol = tok[1].Trim();
                if (rawVol.StartsWith("+", StringComparison.Ordinal) || rawVol.StartsWith("-", StringComparison.Ordinal))
                    step["volume_delta"] = ParseDslInt(rawVol, 0);
                else
                    step["volume"] = ParseDslInt(rawVol, 50);
                return step;
            }
            if (verb == "mute")
            {
                step["op"] = "mute";
                step["mode"] = tok.Count > 1 ? tok[1] : "toggle";
                return step;
            }
            if (verb == "fill_dialog" || verb == "file_dialog")
            {
                if (tok.Count < 2) throw new ArgumentException("fill_dialog requires a file path");
                step["op"] = "fill_dialog";
                step["path"] = tok[1];
                return step;
            }
            if (verb == "scroll_into_view")
            {
                if (tok.Count < 2) throw new ArgumentException("scroll_into_view requires element id");
                step["op"] = "scroll_into_view";
                step["id"] = tok[1];
                return step;
            }
            if (verb == "shell" || verb == "exec")
            {
                if (tok.Count < 2) throw new ArgumentException("shell requires command string");
                step["op"] = "shell";
                step["command"] = tok[1];
                if (tok.Count > 2) step["cwd"] = tok[2];
                return step;
            }
            if (verb == "summon")
            {
                step["op"] = "summon";
                step["with_voice"] = (tok.Count > 1 && tok[1].ToLowerInvariant() == "voice");
                return step;
            }

            if (verb == "open" || verb == "launch")
            {
                if (tok.Count < 2) throw new ArgumentException("open requires a target");
                string raw = tok[1];
                string low = raw.ToLowerInvariant();
                string target = raw;
                string extraArgs = "";
                if (tok.Count > 2)
                {
                    System.Text.StringBuilder sb = new System.Text.StringBuilder();
                    for (int i = 2; i < tok.Count; i++)
                    {
                        if (i > 2) sb.Append(' ');
                        sb.Append(tok[i]);
                    }
                    extraArgs = sb.ToString();
                }

                if (low == "desktop")
                {
                    target = "explorer.exe";
                    extraArgs = "\"" + Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory) + "\"";
                }
                else if (low == "downloads")
                {
                    target = "explorer.exe";
                    extraArgs = "\"" + System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads") + "\"";
                }
                else if (low == "docs" || low == "documents")
                {
                    target = "explorer.exe";
                    extraArgs = "\"" + Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments) + "\"";
                }
                else if (low == "pictures")
                {
                    target = "explorer.exe";
                    extraArgs = "\"" + Environment.GetFolderPath(Environment.SpecialFolder.MyPictures) + "\"";
                }
                else if (low == "explorer")
                {
                    target = "explorer.exe";
                }
                else if (low == "calc" || low == "calculator")
                {
                    target = "calc.exe";
                }
                else if (low == "paint" || low == "mspaint")
                {
                    target = "mspaint.exe";
                }
                else if (low == "notepad")
                {
                    target = "notepad.exe";
                }
                else if (low == "chrome")
                {
                    target = "chrome.exe";
                }
                else if (low == "youtube")
                {
                    target = "https://www.youtube.com";
                }

                step["op"] = "launch";
                step["target"] = target;
                if (!string.IsNullOrEmpty(extraArgs)) step["args"] = extraArgs;
                return step;
            }

            if (verb == "wait" || verb == "wait_window" || verb == "wait_win")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires duration ms (for wait) or window query");
                if (verb == "wait")
                {
                    string arg1 = tok[1].Trim();
                    string numPart = arg1.EndsWith("ms", StringComparison.OrdinalIgnoreCase) && arg1.Length > 2
                        ? arg1.Substring(0, arg1.Length - 2).Trim()
                        : arg1;
                    if (IsDslInt(numPart) && tok.Count == 2)
                    {
                        step["op"] = "sleep";
                        step["ms"] = Math.Max(0, Math.Min(30000, ParseDslInt(numPart, 100)));
                        return step;
                    }
                }
                step["op"] = "wait_window";
                step["query"] = tok[1];
                step["timeout_ms"] = tok.Count > 2 ? ParseDslInt(tok[2], 4000) : 4000;
                return step;
            }

            if (verb == "wait_text_gone" || verb == "wait_gone_text")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires text query");
                step["op"] = "wait_text_gone";
                step["query"] = tok[1];
                step["timeout_ms"] = tok.Count > 2 ? ParseDslInt(tok[2], 5000) : 5000;
                return step;
            }

            if (verb == "wait_gone")
            {
                if (tok.Count < 2) throw new ArgumentException("wait_gone requires window query");
                step["op"] = "wait_gone";
                step["query"] = tok[1];
                step["timeout_ms"] = tok.Count > 2 ? ParseDslInt(tok[2], 4000) : 4000;
                return step;
            }

            if (verb == "wait_el" || verb == "wait_element")
            {
                if (tok.Count < 2) throw new ArgumentException("wait_el requires element query");
                step["op"] = "wait_element";
                step["query"] = tok[1];
                step["timeout_ms"] = tok.Count > 2 ? ParseDslInt(tok[2], 4000) : 4000;
                return step;
            }

            if (verb == "wait_ocr" || verb == "wait_text")
            {
                if (tok.Count < 2) throw new ArgumentException("wait_ocr requires text query (e.g. \"Играть|Play\")");
                step["op"] = "wait_ocr";
                if (tok.Count >= 3 && !IsDslInt(tok[2]))
                {
                    step["window"] = tok[1];
                    step["query"] = tok[2];
                    step["timeout_ms"] = tok.Count > 3 ? ParseDslInt(tok[3], 15000) : 15000;
                }
                else
                {
                    step["query"] = tok[1];
                    step["timeout_ms"] = tok.Count > 2 ? ParseDslInt(tok[2], 15000) : 15000;
                }
                return step;
            }

            if (verb == "click_ocr" || verb == "dclick_ocr")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires text query");
                step["op"] = verb;
                if (tok.Count >= 3)
                {
                    step["window"] = tok[1];
                    step["query"] = tok[2];
                }
                else
                {
                    step["query"] = tok[1];
                }
                return step;
            }

            if (verb == "hold")
            {
                if (tok.Count < 2) throw new ArgumentException("hold requires key(s) [duration_ms], e.g. hold Ctrl+W+Space 2000");
                step["op"] = "hold";
                step["keys"] = tok[1];
                step["ms"] = tok.Count > 2 ? ParseDslInt(tok[2], 800) : 800;
                return step;
            }

            if (verb == "key_down" || verb == "key_up")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires key");
                step["op"] = verb;
                step["key"] = tok[1];
                return step;
            }

            if (verb == "mouse_down" || verb == "mouse_up")
            {
                step["op"] = verb;
                step["button"] = tok.Count > 1 ? tok[1] : "left";
                return step;
            }

            if (verb == "look")
            {
                if (tok.Count < 3) throw new ArgumentException("look requires dx dy [duration_ms]");
                step["op"] = "look";
                step["dx"] = ParseDslInt(tok[1], 0);
                step["dy"] = ParseDslInt(tok[2], 0);
                step["ms"] = tok.Count > 3 ? ParseDslInt(tok[3], 220) : 220;
                return step;
            }

            if (verb == "game_click")
            {
                step["op"] = "game_click";
                step["button"] = tok.Count > 1 ? tok[1] : "left";
                step["ms"] = tok.Count > 2 ? ParseDslInt(tok[2], 45) : 45;
                if (tok.Count > 3) step["repeat"] = ParseDslInt(tok[3], 1);
                return step;
            }

            if (verb == "wait_change")
            {
                step["op"] = "wait_change";
                step["timeout_ms"] = tok.Count > 1 ? ParseDslInt(tok[1], 3000) : 3000;
                return step;
            }

            if (verb == "wait_vis" || verb == "wait_visual_change")
            {
                step["op"] = "wait_visual_change";
                step["timeout_ms"] = tok.Count > 1 ? ParseDslInt(tok[1], 1500) : 1500;
                return step;
            }

            if (verb == "wait_settle" || verb == "settle")
            {
                step["op"] = "wait_settle";
                step["timeout_ms"] = tok.Count > 1 ? ParseDslInt(tok[1], 1600) : 1600;
                return step;
            }

            if (verb == "goto" || verb == "navigate" || verb == "open_url" || verb == "new_tab" || verb == "tab")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires URL (or <window> <url>)");
                step["op"] = (verb == "new_tab" || verb == "tab") ? "new_tab" : "goto";
                if (tok.Count >= 3 && tok[1].IndexOf('.') < 0 && tok[1].IndexOf("://", StringComparison.Ordinal) < 0)
                {
                    step["window"] = tok[1];
                    step["url"] = tok[2];
                }
                else
                {
                    step["url"] = tok[1];
                }
                return step;
            }

            if (verb == "scan_feed" || verb == "scan")
            {
                step["op"] = "scan_feed";
                int idx = 1;
                if (tok.Count > idx && !IsDslInt(tok[idx]))
                {
                    step["window"] = tok[idx];
                    idx++;
                }
                if (tok.Count > idx) step["pages"] = ParseDslInt(tok[idx++], 3);
                if (tok.Count > idx) step["scroll"] = ParseDslInt(tok[idx++], -9);
                return step;
            }

            if (verb == "click_scan")
            {
                if (tok.Count < 2) throw new ArgumentException("click_scan requires badge id (e.g. click_scan 5)");
                string rawId = tok[1].Trim().TrimStart('[', '#').TrimEnd(']');
                int sid = ParseDslInt(rawId, 0);
                if (sid <= 0) throw new ArgumentException("Invalid click_scan id: " + tok[1]);
                step["op"] = "click_scan";
                step["scan_id"] = sid;
                return step;
            }

            if (verb == "sleep")
            {
                step["op"] = "sleep";
                step["ms"] = tok.Count > 1 ? ParseDslInt(tok[1], 150) : 150;
                return step;
            }

            if (verb == "snap")
            {
                if (tok.Count < 2) throw new ArgumentException("snap requires position (e.g. snap left OR snap \"Notepad\" right)");
                step["op"] = "snap";
                if (tok.Count >= 3)
                {
                    step["window"] = tok[1];
                    step["position"] = tok[2];
                }
                else
                {
                    step["position"] = tok[1];
                }
                return step;
            }

            if (verb == "focus" || verb == "switch" || verb == "close" || verb == "min" || verb == "minimize" || verb == "max" || verb == "maximize" || verb == "restore")
            {
                if (verb == "focus" && tok.Count == 2 && Uia3Engine.IsExplicitElementRefToken(tok[1]))
                {
                    step["op"] = "focus_id";
                    step["ref"] = tok[1];
                    return step;
                }
                string mapped = (verb == "switch") ? "focus" : verb;
                if (verb == "min") mapped = "minimize";
                else if (verb == "max") mapped = "maximize";
                step["op"] = mapped;
                if (tok.Count > 1) step["window"] = tok[1];
                return step;
            }

            if (verb == "hover")
            {
                if (tok.Count >= 2 && Uia3Engine.IsExplicitElementRefToken(tok[1]))
                {
                    step["op"] = "hover_id";
                    step["ref"] = tok[1];
                    return step;
                }
                if (tok.Count < 3) throw new ArgumentException("hover requires @eN ref or x y");
                step["op"] = "hover";
                step["x"] = ParseDslCoord(tok[1], "x");
                step["y"] = ParseDslCoord(tok[2], "y");
                return step;
            }

            if (verb == "toggle" || verb == "select" || verb == "read")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires @eN element ref");
                step["op"] = verb + "_id";
                step["ref"] = tok[1];
                return step;
            }

            if (verb == "switch_click")
            {
                if (tok.Count < 3) throw new ArgumentException("switch_click requires <window> <element_name_or_x> [y]");
                if (tok.Count >= 4 && IsDslNumber(tok[2]) && IsDslNumber(tok[3]))
                {
                    step["op"] = "switch_click_xy";
                    step["window"] = tok[1];
                    step["x"] = ParseDslCoord(tok[2], "x");
                    step["y"] = ParseDslCoord(tok[3], "y");
                    step["cursor"] = "snappy";
                }
                else
                {
                    step["op"] = "switch_click_name";
                    step["window"] = tok[1];
                    step["name"] = tok[2];
                    step["cursor"] = "snappy";
                }
                return step;
            }

            if (verb == "switch_type")
            {
                if (tok.Count < 4) throw new ArgumentException("switch_type requires <window> <field_name> <text> [clear] [enter]");
                step["op"] = "switch_type";
                step["window"] = tok[1];
                step["name"] = tok[2];
                step["text"] = tok[3];
                step["cursor"] = "snappy";
                for (int i = 4; i < tok.Count; i++)
                {
                    string f = tok[i].ToLowerInvariant();
                    if (f == "enter") step["enter"] = true;
                    else if (f == "clear") step["clear"] = true;
                }
                return step;
            }

            if (verb == "switch_keys")
            {
                if (tok.Count < 3) throw new ArgumentException("switch_keys requires <window> <text> [clear] [enter]");
                step["op"] = "switch_keys";
                step["window"] = tok[1];
                step["text"] = tok[2];
                for (int i = 3; i < tok.Count; i++)
                {
                    string f = tok[i].ToLowerInvariant();
                    if (f == "enter") step["enter"] = true;
                    else if (f == "clear") step["clear"] = true;
                }
                return step;
            }

            if (verb == "move")
            {
                if (tok.Count >= 6 && !IsDslNumber(tok[1]))
                {
                    step["op"] = "move";
                    step["window"] = tok[1];
                    step["x"] = ParseDslCoord(tok[2], "x");
                    step["y"] = ParseDslCoord(tok[3], "y");
                    step["width"] = ParseDslCoord(tok[4], "width");
                    step["height"] = ParseDslCoord(tok[5], "height");
                    return step;
                }
                if (tok.Count >= 3 && IsDslNumber(tok[1]) && IsDslNumber(tok[2]))
                {
                    step["op"] = "move";
                    step["x"] = ParseDslCoord(tok[1], "x");
                    step["y"] = ParseDslCoord(tok[2], "y");
                    if (tok.Count > 3 && IsDslInt(tok[3])) step["move_ms"] = ParseDslInt(tok[3], 0);
                    return step;
                }
                throw new ArgumentException("move expects either: move \"win\" x y w h OR move x y [ms]");
            }

            if (verb == "glide" || verb == "tp")
            {
                if (tok.Count < 3) throw new ArgumentException(verb + " requires x y");
                step["op"] = "move";
                step["x"] = ParseDslCoord(tok[1], "x");
                step["y"] = ParseDslCoord(tok[2], "y");
                step["cursor"] = (verb == "tp") ? "turbo" : "human";
                if (tok.Count > 3 && IsDslInt(tok[3])) step["move_ms"] = ParseDslInt(tok[3], 0);
                return step;
            }

            if (verb == "click" || verb == "dclick" || verb == "dblclick" || verb == "double_click" || verb == "rclick" || verb == "right_click")
            {
                if (tok.Count >= 2 && Uia3Engine.IsExplicitElementRefToken(tok[1]))
                {
                    string idOp = "click_id";
                    if (verb == "dclick" || verb == "dblclick" || verb == "double_click") idOp = "double_click_id";
                    else if (verb == "rclick" || verb == "right_click") idOp = "right_click_id";
                    step["op"] = idOp;
                    step["ref"] = tok[1];
                    if (tok.Count > 2) step["mode"] = tok[2].ToLowerInvariant();
                    return step;
                }
                if (tok.Count < 3) throw new ArgumentException(verb + " requires @eN ref or x y");
                string opName = "click";
                if (verb == "dclick" || verb == "dblclick" || verb == "double_click") opName = "double_click";
                else if (verb == "rclick" || verb == "right_click") opName = "right_click";
                step["op"] = opName;
                step["x"] = ParseDslCoord(tok[1], "x");
                step["y"] = ParseDslCoord(tok[2], "y");
                if (tok.Count > 3)
                {
                    string cm = tok[3].ToLowerInvariant();
                    if (cm == "turbo" || cm == "human" || cm == "smart" || cm == "snappy" || cm == "fast") step["cursor"] = cm;
                    else if (cm == "physical" || cm == "auto" || cm == "pattern") step["mode"] = cm;
                }
                return step;
            }

            if (verb == "click_id" || verb == "invoke" || verb == "invoke_id")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires element id");
                step["op"] = (verb == "click_id") ? "click_id" : "invoke_id";
                step["id"] = tok[1];
                if (tok.Count > 2) step["mode"] = tok[2].ToLowerInvariant();
                return step;
            }

            if (verb == "click_name")
            {
                if (tok.Count < 2) throw new ArgumentException("click_name requires name");
                step["op"] = "click_name";
                if (tok.Count == 2)
                {
                    step["name"] = tok[1];
                }
                else if (tok.Count == 3)
                {
                    string t2 = tok[2].ToLowerInvariant();
                    if (t2 == "auto" || t2 == "pattern" || t2 == "physical")
                    {
                        step["name"] = tok[1];
                        step["mode"] = t2;
                    }
                    else
                    {
                        step["window"] = tok[1];
                        step["name"] = tok[2];
                    }
                }
                else
                {
                    step["window"] = tok[1];
                    step["name"] = tok[2];
                    step["mode"] = tok[3].ToLowerInvariant();
                }
                return step;
            }

            if (verb == "set_value" || verb == "set_val")
            {
                if (tok.Count < 3) throw new ArgumentException("set_value requires [window] name value");
                step["op"] = "set_value_name";
                if (tok.Count == 3)
                {
                    step["name"] = tok[1];
                    step["value"] = tok[2];
                }
                else
                {
                    step["window"] = tok[1];
                    step["name"] = tok[2];
                    step["value"] = tok[3];
                }
                return step;
            }

            if (verb == "observe")
            {
                step["op"] = "observe";
                if (tok.Count > 1) step["window"] = tok[1];
                if (tok.Count > 2) step["filter"] = tok[2];
                return step;
            }

            if (verb == "drag")
            {
                if (tok.Count >= 3 && Uia3Engine.IsExplicitElementRefToken(tok[1]) && Uia3Engine.IsExplicitElementRefToken(tok[2]))
                {
                    step["op"] = "drag";
                    step["from_ref"] = tok[1];
                    step["to_ref"] = tok[2];
                    if (tok.Count > 3) step["steps"] = ParseDslInt(tok[3], 4);
                    if (tok.Count > 4) step["step_delay_ms"] = ParseDslInt(tok[4], 2);
                    return step;
                }
                if (tok.Count < 5) throw new ArgumentException("drag requires x1 y1 x2 y2 or @e1 @e2");
                step["op"] = "drag";
                step["x"] = ParseDslCoord(tok[1], "x");
                step["y"] = ParseDslCoord(tok[2], "y");
                step["x2"] = ParseDslCoord(tok[3], "x2");
                step["y2"] = ParseDslCoord(tok[4], "y2");
                if (tok.Count > 5) step["steps"] = ParseDslInt(tok[5], 4);
                if (tok.Count > 6) step["step_delay_ms"] = ParseDslInt(tok[6], 2);
                return step;
            }

            if (verb == "scroll")
            {
                if (tok.Count < 2) throw new ArgumentException("scroll requires delta_y (or @eN delta_y or x y delta_y)");
                step["op"] = "scroll";
                bool horiz = false;
                int argCount = tok.Count;
                string lastTok = tok[tok.Count - 1].ToLowerInvariant();
                if (lastTok == "h" || lastTok == "horiz" || lastTok == "horizontal")
                {
                    horiz = true;
                    argCount--;
                }
                if (argCount >= 3 && Uia3Engine.IsExplicitElementRefToken(tok[1]))
                {
                    step["ref"] = tok[1];
                    int rDelta = ParseDslInt(tok[2], -5);
                    if (horiz) { step["delta_x"] = rDelta; step["delta_y"] = 0; }
                    else step["delta_y"] = rDelta;
                    return step;
                }
                if (argCount >= 4)
                {
                    int n1 = ParseDslCoord(tok[1], "scroll arg1");
                    int n2 = ParseDslCoord(tok[2], "scroll arg2");
                    int n3 = ParseDslCoord(tok[3], "scroll arg3");
                    // Default to documented natural `scroll <x> <y> <delta>` (including low coords like `scroll 30 500 -5` or negative monitor X).
                    // Only swap to legacy `scroll <delta> <x> <y>` when arg1 is a small non-zero delta (<= 60) and arg3 is clearly a Y coordinate (> 60).
                    bool isLegacyDeltaFirst = (n1 != 0 && Math.Abs(n1) <= 60 && Math.Abs(n3) > 60);
                    if (!isLegacyDeltaFirst)
                    {
                        step["x"] = n1;
                        step["y"] = n2;
                        if (horiz) { step["delta_x"] = n3; step["delta_y"] = 0; }
                        else step["delta_y"] = n3;
                    }
                    else
                    {
                        if (horiz) { step["delta_x"] = n1; step["delta_y"] = 0; }
                        else step["delta_y"] = n1;
                        step["x"] = n2;
                        step["y"] = n3;
                    }
                }
                else
                {
                    int dVal = ParseDslInt(tok[1], -5);
                    if (horiz) { step["delta_x"] = dVal; step["delta_y"] = 0; }
                    else step["delta_y"] = dVal;
                }
                return step;
            }

            if (verb == "type" || verb == "keys" || verb == "press_keys")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires text");
                if (verb == "type" && tok.Count >= 3 && Uia3Engine.IsExplicitElementRefToken(tok[1]))
                {
                    step["op"] = "set_value_id";
                    step["ref"] = tok[1];
                    step["text"] = tok[2];
                    for (int i = 3; i < tok.Count; i++)
                    {
                        string f = tok[i].ToLowerInvariant();
                        if (f == "enter") step["enter"] = true;
                        else if (f == "clear") step["clear"] = true;
                        else if (f == "physical" || f == "pattern" || f == "auto") step["mode"] = f;
                    }
                    return step;
                }
                if ((verb == "keys" || verb == "press_keys") && tok.Count == 2 && tok[1].Length > 1 && InputEngine.ResolveVk(tok[1]) != 0)
                {
                    step["op"] = "key";
                    step["key"] = tok[1];
                    return step;
                }
                step["op"] = "type";
                step["text"] = tok[1];
                if (verb == "keys" || verb == "press_keys") step["type_mode"] = "keys";
                for (int i = 2; i < tok.Count; i++)
                {
                    string f = tok[i].ToLowerInvariant();
                    if (f == "enter") step["enter"] = true;
                    else if (f == "clear") step["clear"] = true;
                    else if (f == "paste" || f == "unicode" || f == "keys" || f == "physical") step["type_mode"] = f;
                }
                return step;
            }

            if (verb == "hotkey")
            {
                if (tok.Count < 2) throw new ArgumentException("hotkey requires keys e.g. Ctrl+T");
                List<object> keys = new List<object>();
                for (int i = 1; i < tok.Count; i++)
                {
                    string[] parts = ParseHotkeyString(tok[i]);
                    for (int j = 0; j < parts.Length; j++) keys.Add(parts[j]);
                }
                step["op"] = "hotkey";
                step["keys"] = keys;
                return step;
            }

            if (verb == "key")
            {
                if (tok.Count < 2) throw new ArgumentException("key requires key name");
                step["op"] = "key";
                step["key"] = tok[1];
                if (tok.Count > 2) step["repeat"] = ParseDslInt(tok[2], 1);
                return step;
            }

            if (verb == "assert" || verb == "assert_text" || verb == "expect_text")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires expected text");
                step["op"] = (verb == "expect_text") ? "expect_text" : "assert_text";
                step["expect"] = tok[1];
                if (tok.Count > 2)
                {
                    if (IsDslInt(tok[2])) step["timeout_ms"] = ParseDslInt(tok[2], 0);
                    else
                    {
                        step["window"] = tok[2];
                        if (tok.Count > 3 && IsDslInt(tok[3])) step["timeout_ms"] = ParseDslInt(tok[3], 0);
                    }
                }
                return step;
            }

            if (verb == "expect_element" || verb == "expect_el")
            {
                if (tok.Count < 2) throw new ArgumentException("expect_element requires element name or @eN ref");
                step["op"] = "expect_element";
                step["expect"] = tok[1];
                if (tok.Count > 2 && IsDslInt(tok[2])) step["timeout_ms"] = ParseDslInt(tok[2], 0);
                return step;
            }

            if (verb == "expect_window" || verb == "expect_win")
            {
                if (tok.Count < 2) throw new ArgumentException("expect_window requires window title/process query");
                step["op"] = "expect_window";
                step["expect"] = tok[1];
                if (tok.Count > 2 && IsDslInt(tok[2])) step["timeout_ms"] = ParseDslInt(tok[2], 0);
                return step;
            }

            if (verb == "clip_set")
            {
                step["op"] = "clipboard_set";
                step["text"] = tok.Count > 1 ? tok[1] : "";
                return step;
            }

            if (verb == "clip_get")
            {
                step["op"] = "clipboard_get";
                return step;
            }

            throw new ArgumentException("Unknown desktop_run verb: " + verb);
        }

        private static void WaitMicrosecondsFast(int us)
        {
            Thread.Sleep(Math.Max(1, us / 1000));
        }

        private Dictionary<string, object> HandleStatus(Dictionary<string, object> args)
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["version"] = "6.3.0";
            using (Process curProc = Process.GetCurrentProcess()) res["pid"] = curProc.Id;
            res["uptime_sec"] = Math.Round((DateTime.UtcNow - _startedUtc).TotalSeconds, 1);
            res["requests_served"] = _requestsServed;
            res["observe_count"] = _observeCount;
            res["avg_observe_ms"] = _observeCount > 0 ? Math.Round((double)_totalObserveMs / _observeCount, 2) : 0.0;
            res["active_hwnd"] = _activeHwnd;
            res["last_external_hwnd"] = _radar.LastExternalHwnd;
            res["radar_cache_hits"] = _radar.CacheHits;
            res["radar_cached_hwnd"] = _radar.CachedObserveHwnd;
            PcConfigState cfg = PcConfig.Current;
            res["pc_enabled"] = cfg.Enabled;
            res["background_mode"] = cfg.BackgroundMode;
            res["hud_enabled"] = cfg.HudEnabled;
            res["cursor_mode"] = cfg.CursorMode;
            res["host_shell_enabled"] = cfg.AllowHostShell;
            res["zero_turn_enabled"] = cfg.ZeroTurnTelemetry;
            res["live_context_path"] = OsFusionEngine.LiveContextPath;
            return res;
        }
    }
}
