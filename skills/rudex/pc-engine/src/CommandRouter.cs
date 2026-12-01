using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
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
        private bool _preferBackground;
        private byte[] _preActionHash;
        private long _preActionHwnd;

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
                    return MakeError("Управление ПК (Rudex PC) отключено в настройках Rudex -> Управление ПК.", sw.ElapsedMilliseconds);
                }

                _preferBackground = args.ContainsKey("background")
                    ? JsonLite.GetBool(args, "background", true)
                    : true;

                if (cfg.HudEnabled && IsActiveHudTool(lowTool) && JsonLite.GetBool(args, "hud", true))
                {
                    LiveHudOverlay.EnsureStarted(_radar, _uia);
                    useHudSession = true;
                    LiveHudOverlay.ShowSessionStatus(FormatHudToolLabel(lowTool), 15000);
                }

                NativeWin32.ResetFailSafeBaseline();

                Dictionary<string, object> data;
                switch (lowTool)
                {
                    case "desktop_run":
                        data = HandleRun(args);
                        _radar.InvalidateObserve();
                        break;
                    case "desktop_context":
                        data = HandleContext(args);
                        break;
                    case "desktop_shell":
                        if (!cfg.AllowHostShell)
                        {
                            return MakeError("Host Shell (desktop_shell) отключён в настройках Rudex Studio -> Управление ПК.", sw.ElapsedMilliseconds);
                        }
                        data = HandleShell(args);
                        _radar.InvalidateObserve();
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
                        data = HandleAct(args);
                        _radar.InvalidateObserve();
                        break;
                    case "desktop_batch":
                        data = HandleBatch(args);
                        _radar.InvalidateObserve();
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
                data["ok"] = true;
                data["elapsed_ms"] = sw.ElapsedMilliseconds;
                return data;
            }
            catch (Exception ex)
            {
                sw.Stop();
                if (ex.Message != null && ex.Message.StartsWith("ABORTED_BY_FAILSAFE", StringComparison.Ordinal))
                {
                    LiveHudOverlay.Hide();
                    useHudSession = false;
                }
                return MakeError(ex.Message, sw.ElapsedMilliseconds);
            }
            finally
            {
                bool isLivePaint = lowTool == "desktop_paint" &&
                    string.Equals(JsonLite.GetStr(args, "mode", ""), "live_strokes", StringComparison.OrdinalIgnoreCase);
                if (useHudSession && !isLivePaint)
                {
                    // Hide HUD cleanly as soon as the PC tool finishes (never leave a 15-second sticky pill on screen!)
                    LiveHudOverlay.Hide();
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
            WindowInfo target = (reqHwnd != 0 || !string.IsNullOrEmpty(reqWin))
                ? NativeWin32.FindWindow(reqHwnd, reqWin)
                : NativeWin32.FindWindow(0, null);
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
                if (includeImg == "always" || includeImg == "true") attachImage = true;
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

        private void ApplyAfterVerify(Dictionary<string, object> args, Dictionary<string, object> res)
        {
            string after = JsonLite.GetStr(args, "after", "none").ToLowerInvariant();
            if (after == "none" || string.IsNullOrEmpty(after)) return;

            long targetHwnd = _activeHwnd;
            bool launchedNew = res.ContainsKey("_launched_new") && (res["_launched_new"] is bool) && ((bool)res["_launched_new"]);
            if (targetHwnd == 0 || (launchedNew && !_preferBackground))
            {
                IntPtr fg = NativeWin32.GetForegroundWindow();
                if (fg != IntPtr.Zero)
                {
                    targetHwnd = fg.ToInt64();
                    _activeHwnd = targetHwnd;
                }
            }
            if (res.ContainsKey("_launched_new")) res.Remove("_launched_new");
            if (targetHwnd == 0) return;

            bool skipAfterWait = res.ContainsKey("_ended_with_sleep") && (res["_ended_with_sleep"] is bool) && ((bool)res["_ended_with_sleep"]);
            if (res.ContainsKey("_ended_with_sleep")) res.Remove("_ended_with_sleep");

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
            int waitMs = JsonLite.GetInt(args, "after_wait_ms", defaultWait);
            if (waitMs > 0)
            {
                bool alreadyChangedFromPre = false;
                if (_preActionHash != null && _preActionHwnd == targetHwnd)
                {
                    byte[] postNow = ScreenCapture.ComputeFrameHash(targetHwnd);
                    int preMax;
                    double preDiff = ScreenCapture.FrameHashDiff(_preActionHash, postNow, out preMax);
                    if (preDiff >= 0.25 || preMax >= 5)
                    {
                        alreadyChangedFromPre = true;
                        Thread.Sleep(35);
                        byte[] postSettle = ScreenCapture.ComputeFrameHash(targetHwnd);
                        int settleMax;
                        double settleDiff = ScreenCapture.FrameHashDiff(postNow, postSettle, out settleMax);
                        if (settleDiff < 0.22 && settleMax < 4)
                        {
                            res["after_visual_changed"] = true;
                            res["after_wait_ms"] = 35;
                            waitMs = 0;
                        }
                    }
                }
                if (waitMs > 0)
                {
                    Dictionary<string, object> wArgs = new Dictionary<string, object>();
                    wArgs["kind"] = "visual_change";
                    wArgs["hwnd"] = targetHwnd;
                    wArgs["timeout_ms"] = alreadyChangedFromPre ? Math.Min(waitMs, 110) : waitMs;
                    wArgs["poll_ms"] = 20;
                    Dictionary<string, object> wRes = HandleWait(wArgs);
                    res["after_visual_changed"] = alreadyChangedFromPre || JsonLite.GetBool(wRes, "matched", false);
                    res["after_wait_ms"] = JsonLite.GetLong(wRes, "wait_ms", 0);
                }
            }

            WindowInfo w = NativeWin32.FindWindow(targetHwnd, null);
            if (w == null) return;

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
                CaptureResult somCap = ScreenCapture.SaveAnnotatedScreenshot(w.Hwnd, filteredSom, true, true, 1280, 76, null, false);
                res["path"] = somCap.Path;
                res["image_path"] = somCap.Path;
                res["origin"] = new int[] { somCap.OrigX, somCap.OrigY };
                res["orig_size"] = new int[] { somCap.OrigWidth, somCap.OrigHeight };
                return;
            }

            if (after == "ocr")
            {
                Dictionary<string, object> ocrArgs = new Dictionary<string, object>();
                ocrArgs["hwnd"] = w.Hwnd;
                Dictionary<string, object> ocrOut = HandleOcr(ocrArgs);
                res["after_ocr_dsl"] = JsonLite.GetStr(ocrOut, "dsl", "");
                res["ocr_count"] = JsonLite.GetInt(ocrOut, "count", 0);
                return;
            }

            if (after == "observe" || after == "diff" || after == "snapshot" || after == "auto" || after == "colors" || after == "observe_colors")
            {
                bool wantColors = (after == "colors" || after == "observe_colors");
                _radar.InvalidateObserve();
                ObserveResult obs = _uia.Observe(w, "all", after == "diff", 140, false, "auto", null, wantColors);
                res["after_dsl"] = obs.TextDsl;
                if (after == "auto" && (IsVisualHeavyProcess(w.ProcessName) || obs.InteractiveCount < 8))
                {
                    CaptureResult cap = ScreenCapture.SaveAnnotatedScreenshot(w.Hwnd, null, false, true, 1280, 74, null, false);
                    res["path"] = cap.Path;
                    res["image_path"] = cap.Path;
                }
            }
            else if (after == "image" || after == "screenshot" || after == "shot")
            {
                bool attachInline = (after == "image");
                CaptureResult cap = ScreenCapture.SaveAnnotatedScreenshot(w.Hwnd, null, false, true, attachInline ? 768 : 1280, attachInline ? 55 : 75, null, attachInline);
                res["path"] = cap.Path;
                res["image_path"] = cap.Path;
                if (attachInline)
                {
                    res["image_attached"] = true;
                    if (!string.IsNullOrEmpty(cap.Base64Jpeg))
                        res["_inline_image_base64"] = cap.Base64Jpeg;
                }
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
                bool withVoice = JsonLite.GetBool(args, "with_voice", false);
                Dictionary<string, object> sum = LiveHudOverlay.TriggerGlobalOsSummon(withVoice, _radar, _uia);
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
            return ctx;
        }

        private Dictionary<string, object> HandleShell(Dictionary<string, object> args)
        {
            if (!PcConfig.Current.AllowHostShell)
            {
                throw new InvalidOperationException("Мост Host Shell отключён пользователем в Rudex Studio -> Управление ПК.");
            }
            string act = JsonLite.GetStr(args, "action", "exec").ToLowerInvariant();
            if (JsonLite.GetBool(args, "hud", true) && act != "list" && act != "read")
            {
                LiveHudOverlay.ShowSessionStatus("Host Shell · выполнение команды", 30000);
            }
            return ShellSessionManager.Execute(args);
        }

        private static bool IsAntigravityWin(WindowInfo w)
        {
            if (w == null) return false;
            string p = (w.ProcessName ?? "").ToLowerInvariant();
            if (p.Contains("antigravity")) return true;
            string t = (w.Title ?? "");
            return t.IndexOf("Antigravity", StringComparison.OrdinalIgnoreCase) >= 0;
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
                    items.Add(row);
                }
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["count"] = items.Count;
                res["windows"] = items;
                return res;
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
                    Array.Sort(all, delegate(Process a, Process b)
                    {
                        long ma = 0, mb = 0;
                        try { ma = a.WorkingSet64; } catch { }
                        try { mb = b.WorkingSet64; } catch { }
                        return mb.CompareTo(ma);
                    });
                    for (int i = 0; i < all.Length && procs.Count < maxProcs; i++)
                    {
                        Process p = all[i];
                        try
                        {
                            string pname = p.ProcessName ?? "";
                            string title = "";
                            try { title = p.MainWindowTitle ?? ""; } catch { }
                            if (filter.Length > 0 &&
                                pname.ToLowerInvariant().IndexOf(filter, StringComparison.Ordinal) < 0 &&
                                title.ToLowerInvariant().IndexOf(filter, StringComparison.Ordinal) < 0)
                                continue;
                            long memMb = 0;
                            try { memMb = p.WorkingSet64 / (1024L * 1024L); } catch { }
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
                int selfPid = Process.GetCurrentProcess().Id;
                int killed = 0;
                if (targetPid > 0)
                {
                    if (targetPid == selfPid)
                        throw new InvalidOperationException("Refusing to terminate own rudex-pc process PID.");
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
                            if (matches[i].Id == selfPid) continue;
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
                string procArgs = JsonLite.GetStr(args, "args", "");
                string launchTarget = rawTarget;
                string matchedName = null;
                string matchedSource = null;

                if (!AppResolver.IsDirectLaunchTarget(rawTarget))
                {
                    AppMatch resolved = AppResolver.ResolveBest(rawTarget);
                    if (resolved != null && resolved.Entry != null)
                    {
                        launchTarget = resolved.Entry.Target;
                        if (string.IsNullOrEmpty(procArgs) && !string.IsNullOrEmpty(resolved.Entry.Args))
                        {
                            procArgs = resolved.Entry.Args;
                        }
                        matchedName = resolved.Entry.Name;
                        matchedSource = resolved.Entry.Source;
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
                    psi.UseShellExecute = true;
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
                long launchedHwnd = 0;
                string launchedTitle = null;

                if (_preferBackground && prevFg != IntPtr.Zero && NativeWin32.IsWindow(prevFg))
                {
                    long prevFgVal = prevFg.ToInt64();
                    // Fast initial window capture & silent tuck behind user's active window (e.g. Telegram)
                    for (int attempt = 0; attempt < 8; attempt++)
                    {
                        Thread.Sleep(45);
                        WindowInfo newly = FindNewlyLaunchedWindow(beforeHwnds, launchedPid, prevFgVal);
                        if (newly != null)
                        {
                            launchedHwnd = newly.Hwnd;
                            launchedTitle = newly.Title;
                            _activeHwnd = launchedHwnd;
                            NativeWin32.TuckWindowBehindUser(new IntPtr(launchedHwnd), prevFg, minimizeBg);
                            break;
                        }
                        IntPtr curFg = NativeWin32.GetForegroundWindow();
                        if (curFg != IntPtr.Zero && curFg != prevFg && beforeHwnds != null && !beforeHwnds.Contains(curFg.ToInt64()))
                        {
                            launchedHwnd = curFg.ToInt64();
                            NativeWin32.TuckWindowBehindUser(curFg, prevFg, minimizeBg);
                            break;
                        }
                    }

                    // Lightweight background guard for slower launchers/apps (Qt/Electron/Java) up to 2.2s
                    HashSet<long> snapBefore = beforeHwnds;
                    long firstSeen = launchedHwnd;
                    Thread guardThread = new Thread(delegate ()
                    {
                        try
                        {
                            long tracked = firstSeen;
                            int tuckedCount = tracked != 0 ? 1 : 0;
                            DateTime deadline = DateTime.UtcNow.AddMilliseconds(2200);
                            while (DateTime.UtcNow < deadline)
                            {
                                Thread.Sleep(75);
                                if (!NativeWin32.IsWindow(prevFg)) break;
                                if (tracked == 0)
                                {
                                    WindowInfo lateWin = FindNewlyLaunchedWindow(snapBefore, launchedPid, prevFgVal);
                                    if (lateWin != null)
                                    {
                                        tracked = lateWin.Hwnd;
                                        _activeHwnd = tracked;
                                    }
                                }
                                if (tracked != 0)
                                {
                                    IntPtr th = new IntPtr(tracked);
                                    if (!NativeWin32.IsWindow(th)) break;
                                    if (NativeWin32.GetForegroundWindow() == th || tuckedCount == 0)
                                    {
                                        NativeWin32.TuckWindowBehindUser(th, prevFg, minimizeBg);
                                        tuckedCount++;
                                    }
                                }
                                else
                                {
                                    IntPtr curFg = NativeWin32.GetForegroundWindow();
                                    if (curFg != IntPtr.Zero && curFg != prevFg && snapBefore != null && !snapBefore.Contains(curFg.ToInt64()))
                                    {
                                        tracked = curFg.ToInt64();
                                        _activeHwnd = tracked;
                                        NativeWin32.TuckWindowBehindUser(curFg, prevFg, minimizeBg);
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

            WindowInfo win = ResolveTargetWindow(args);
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
                NativeWin32.ShowWindowAsync(h, NativeWin32.SW_SHOWMINIMIZED);
            }
            else if (action == "maximize")
            {
                NativeWin32.ShowWindowAsync(h, NativeWin32.SW_SHOWMAXIMIZED);
            }
            else if (action == "restore")
            {
                NativeWin32.ShowWindowAsync(h, NativeWin32.SW_RESTORE);
            }
            else if (action == "close")
            {
                NativeWin32.PostMessage(h, NativeWin32.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
            }
            else if (action == "move")
            {
                int x = JsonLite.GetInt(args, "x", win.Left);
                int y = JsonLite.GetInt(args, "y", win.Top);
                int w = JsonLite.GetInt(args, "width", win.Right - win.Left);
                int ht = JsonLite.GetInt(args, "height", win.Bottom - win.Top);
                NativeWin32.MoveWindow(h, x, y, w, ht, true);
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

        private static WindowInfo FindNewlyLaunchedWindow(HashSet<long> beforeHwnds, int launchedPid, long excludeHwnd)
        {
            List<WindowInfo> cur = NativeWin32.ListWindows();
            WindowInfo fallbackNew = null;
            for (int i = 0; i < cur.Count; i++)
            {
                WindowInfo w = cur[i];
                if (w.Hwnd == excludeHwnd) continue;
                bool isNew = (beforeHwnds == null || !beforeHwnds.Contains(w.Hwnd));
                if (!isNew) continue;
                if (launchedPid > 0 && w.Pid == launchedPid) return w;
                if (fallbackNew == null) fallbackNew = w;
            }
            return fallbackNew;
        }

        private Dictionary<string, object> HandleObserve(Dictionary<string, object> args)
        {
            string view = JsonLite.GetStr(args, "view", "uia").Trim().ToLowerInvariant();
            if (view == "ocr") return HandleOcr(args);
            if (view == "screenshot" || view == "screen" || view == "image") return HandleScreenshot(args);
            if (view == "crop") return HandleCrop(args);
            if (view == "context") return HandleContext(args);
            if (view == "snapshot") return HandleSnapshot(args);

            Stopwatch sw = Stopwatch.StartNew();
            WindowInfo win = ResolveTargetWindow(args);
            if (win == null) throw new InvalidOperationException("No target window found");
            string mode = JsonLite.GetStr(args, "mode", "all");
            bool diff = JsonLite.GetBool(args, "diff", false);
            int maxEl = JsonLite.GetInt(args, "max_elements", 150);
            bool autoOcr = JsonLite.GetBool(args, "auto_ocr_fallback", true);
            string engine = JsonLite.GetStr(args, "engine", "auto");
            string filter = JsonLite.GetStr(args, "filter", null);
            bool sampleColors = JsonLite.GetBool(args, "sample_colors", false);

            ObserveResult obs = _uia.Observe(win, mode, diff, maxEl, autoOcr, engine, filter, sampleColors);
            sw.Stop();
            Interlocked.Add(ref _totalObserveMs, sw.ElapsedMilliseconds);
            Interlocked.Increment(ref _observeCount);

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["hwnd"] = obs.Hwnd;
            res["title"] = obs.WindowTitle;
            res["process"] = obs.ProcessName;
            res["engine"] = obs.EngineUsed;
            res["total_elements"] = obs.TotalElements;
            res["interactive_count"] = obs.InteractiveCount;
            res["used_ocr_fallback"] = obs.UsedOcrFallback;
            res["is_diff"] = obs.IsDiff;
            res["dsl"] = obs.TextDsl;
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
            if (rx != int.MinValue && ry != int.MinValue && rw > 0 && rh > 0)
            {
                ox = rx; oy = ry;
                bmp = ScreenCapture.CaptureRegion(rx, ry, rw, rh);
            }
            else
            {
                WindowInfo win = (hwnd != 0 || !string.IsNullOrEmpty(winQuery))
                    ? NativeWin32.FindWindow(hwnd, winQuery)
                    : ResolveTargetWindow(args);
                long targetHwnd = win != null ? win.Hwnd : 0;
                bmp = ScreenCapture.CaptureWindowOrRegion(targetHwnd, out ox, out oy);
                hwnd = targetHwnd;
            }

            using (bmp)
            {
                string usedLang;
                List<OcrItem> items = WinRtOcr.RecognizeBitmap(bmp, ox, oy, lang, out usedLang);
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
                res["dsl"] = dsl.ToString();
                if (includeItems) res["items"] = list;
                return res;
            }
        }

        private Dictionary<string, object> HandleScreenshot(Dictionary<string, object> args)
        {
            bool fullScreen = JsonLite.GetBool(args, "full_screen", false);
            long hwnd = 0;
            if (!fullScreen)
            {
                WindowInfo win = ResolveTargetWindow(args);
                if (win != null) hwnd = win.Hwnd;
            }
            bool som = JsonLite.GetBool(args, "som", true);
            bool grid = JsonLite.GetBool(args, "grid", true);
            int maxWidth = JsonLite.GetInt(args, "max_width", 1280);
            int quality = JsonLite.GetInt(args, "quality", 78);
            string outPath = JsonLite.GetStr(args, "path", null);
            bool inline = JsonLite.GetBool(args, "inline", false);

            List<ElementInfo> els = null;
            if (som && hwnd != 0)
            {
                els = _uia.GetCachedElements(hwnd);
                if (els == null)
                {
                    WindowInfo w = NativeWin32.FindWindow(hwnd, null);
                    if (w != null) els = _uia.Observe(w, "all", false, 150, false, "auto").Elements;
                }
            }

            CaptureResult cap = ScreenCapture.SaveAnnotatedScreenshot(hwnd, els, som, grid, maxWidth, quality, outPath, inline);
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["path"] = cap.Path;
            res["hwnd"] = hwnd;
            res["origin"] = new int[] { cap.OrigX, cap.OrigY };
            res["orig_size"] = new int[] { cap.OrigWidth, cap.OrigHeight };
            res["out_size"] = new int[] { cap.OutWidth, cap.OutHeight };
            res["scale"] = cap.Scale;
            if (inline && !string.IsNullOrEmpty(cap.Base64Jpeg))
                res["_inline_image_base64"] = cap.Base64Jpeg;
            return res;
        }

        private Dictionary<string, object> HandleCrop(Dictionary<string, object> args)
        {
            int x = JsonLite.GetInt(args, "x", 0);
            int y = JsonLite.GetInt(args, "y", 0);
            int w = JsonLite.GetInt(args, "width", 300);
            int h = JsonLite.GetInt(args, "height", 200);
            int gridStep = JsonLite.GetInt(args, "grid_step", 50);
            string outPath = JsonLite.GetStr(args, "path", null);
            bool inline = JsonLite.GetBool(args, "inline", false);

            long hwnd = JsonLite.GetLong(args, "hwnd", _activeHwnd);
            CaptureResult cap = ScreenCapture.SaveCrop(x, y, w, h, gridStep, outPath, inline, hwnd);
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["path"] = cap.Path;
            res["origin"] = new int[] { cap.OrigX, cap.OrigY };
            res["size"] = new int[] { cap.OutWidth, cap.OutHeight };
            if (inline && !string.IsNullOrEmpty(cap.Base64Jpeg))
                res["_inline_image_base64"] = cap.Base64Jpeg;
            return res;
        }

        private Dictionary<string, object> HandleAct(Dictionary<string, object> args)
        {
            string type = JsonLite.GetStr(args, "type", JsonLite.GetStr(args, "action", "click")).ToLowerInvariant();
            string mode = JsonLite.GetStr(args, "mode", "auto").ToLowerInvariant();
            string cursor = JsonLite.GetStr(args, "cursor", PcConfig.Current.CursorMode).ToLowerInvariant();
            int moveMs = JsonLite.GetInt(args, "move_ms", 0);
            string id = JsonLite.GetStr(args, "id", null);
            string button = JsonLite.GetStr(args, "button", "left");
            int clicks = JsonLite.GetInt(args, "clicks", 1);
            int x = JsonLite.GetInt(args, "x", int.MinValue);
            int y = JsonLite.GetInt(args, "y", int.MinValue);

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["type"] = type;

            if (type == "click_id" || type == "double_click_id" || type == "right_click_id" ||
                type == "invoke_id" || type == "set_value_id" ||
                (type == "click" && !string.IsNullOrEmpty(id)))
            {
                if (string.IsNullOrEmpty(id)) throw new ArgumentException("Missing element id");
                string cleanId = id.Trim().TrimStart('[', '#').TrimEnd(']');
                ElementInfo el = _uia.ResolveCachedId(cleanId);
                if (el == null)
                {
                    // Seamless fallback to _scanRegistry if click_id is called with a scan_feed badge number!
                    int scanNum;
                    if (int.TryParse(cleanId, NumberStyles.Integer, CultureInfo.InvariantCulture, out scanNum) && _scanRegistry.ContainsKey(scanNum))
                    {
                        return ExecuteClickScan(scanNum);
                    }
                    throw new InvalidOperationException("Element id not in cache (run desktop_observe or after:'som' first): " + id);
                }

                if (type == "double_click_id") { clicks = 2; button = "left"; }
                else if (type == "right_click_id") { clicks = 1; button = "right"; }

                bool allowGhost = (mode == "auto" || mode == "pattern") && clicks == 1 && button == "left" && !cleanId.StartsWith("O", StringComparison.OrdinalIgnoreCase);
                if (type == "invoke_id" || type == "set_value_id") allowGhost = true;

                if (allowGhost)
                {
                    string ghostAction = (type == "set_value_id") ? "set_value" : "invoke";
                    string val = JsonLite.GetStr(args, "text", JsonLite.GetStr(args, "value", ""));
                    string method;
                    if (_uia.GhostAct(_activeHwnd, el, ghostAction, val, out method, _preferBackground))
                    {
                        res["id"] = cleanId;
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
                if (_preferBackground && mode != "physical" && _activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                {
                    if (type == "set_value_id")
                    {
                        string val = JsonLite.GetStr(args, "text", JsonLite.GetStr(args, "value", ""));
                        InputEngine.BgClick(_activeHwnd, el.Cx, el.Cy, "left", 1);
                        Thread.Sleep(16);
                        InputEngine.BgTypeText(_activeHwnd, val, JsonLite.GetBool(args, "enter", false));
                        res["method"] = "Win32.BgClick+BgType";
                    }
                    else
                    {
                        InputEngine.BgClick(_activeHwnd, el.Cx, el.Cy, button, clicks);
                        res["method"] = "Win32.BgClick";
                    }
                    res["id"] = cleanId;
                    res["x"] = el.Cx;
                    res["y"] = el.Cy;
                    res["ghost"] = true;
                    res["background"] = true;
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
                }
                if (type == "set_value_id")
                {
                    InputEngine.Click(clickX, clickY, "left", 1, cursor, moveMs);
                    Thread.Sleep(16);
                    string val = JsonLite.GetStr(args, "text", JsonLite.GetStr(args, "value", ""));
                    InputEngine.TypeText(val, "auto", true, JsonLite.GetBool(args, "enter", false));
                    res["method"] = "SendInput.Click+Type";
                }
                else
                {
                    InputEngine.Click(clickX, clickY, button, clicks, cursor, moveMs);
                    res["method"] = "SendInput.Click";
                }
                res["id"] = cleanId;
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
                if (_preferBackground && mode != "physical" && _activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                {
                    InputEngine.BgClick(_activeHwnd, x, y, button, clicks);
                    res["x"] = x; res["y"] = y; res["background"] = true; res["ghost"] = true; res["method"] = "Win32.BgClick";
                }
                else
                {
                    InputEngine.Click(x, y, button, clicks, cursor, moveMs);
                    res["x"] = x; res["y"] = y; res["cursor"] = cursor; res["method"] = "SendInput.Click";
                }
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "move")
            {
                if (x == int.MinValue || y == int.MinValue) throw new ArgumentException("Missing x/y coordinates");
                InputEngine.MoveCursor(x, y, cursor, moveMs);
                res["x"] = x; res["y"] = y; res["cursor"] = cursor;
                return res;
            }

            if (type == "drag")
            {
                int x2 = JsonLite.GetInt(args, "x2", int.MinValue);
                int y2 = JsonLite.GetInt(args, "y2", int.MinValue);
                if (x == int.MinValue || y == int.MinValue || x2 == int.MinValue || y2 == int.MinValue)
                    throw new ArgumentException("Missing drag coordinates x,y,x2,y2");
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

            if (type == "click_name")
            {
                string nameQ = JsonLite.GetStr(args, "name", JsonLite.GetStr(args, "query", JsonLite.GetStr(args, "text", JsonLite.GetStr(args, "target", ""))));
                WindowInfo w = ResolveTargetWindow(args);
                string healStage;
                ElementInfo found = _uia.FindSelfHealingByName(w, nameQ, true, out healStage);
                if (found == null) throw new InvalidOperationException("Element not found by name (even after RU/EN + OCR self-healing): " + nameQ);
                Dictionary<string, object> sub = new Dictionary<string, object>(args);
                sub["type"] = "click_id";
                sub["id"] = found.Id;
                Dictionary<string, object> outAct = HandleAct(sub);
                outAct["heal_stage"] = healStage;
                outAct["matched_name"] = found.Name;
                return outAct;
            }

            if (type == "set_value_name")
            {
                string nameQ = JsonLite.GetStr(args, "name", JsonLite.GetStr(args, "query", JsonLite.GetStr(args, "target", "")));
                WindowInfo w = ResolveTargetWindow(args);
                string healStage;
                ElementInfo found = _uia.FindSelfHealingByName(w, nameQ, false, out healStage);
                if (found == null) throw new InvalidOperationException("Element not found by name: " + nameQ);
                Dictionary<string, object> sub = new Dictionary<string, object>(args);
                sub["type"] = "set_value_id";
                sub["id"] = found.Id;
                Dictionary<string, object> outAct = HandleAct(sub);
                outAct["heal_stage"] = healStage;
                return outAct;
            }

            if (type == "scroll")
            {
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
                long bgHwnd = sw != null ? sw.Hwnd : _activeHwnd;
                if (_preferBackground && mode != "physical" && dx == 0 && bgHwnd != 0 && NativeWin32.IsWindow(new IntPtr(bgHwnd)))
                {
                    InputEngine.BgScroll(bgHwnd, x, y, dy);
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
                bool targetIsFg = _activeHwnd != 0 && NativeWin32.GetForegroundWindow().ToInt64() == _activeHwnd;
                if (_preferBackground && tmode != "physical" && !targetIsFg && _activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)))
                {
                    InputEngine.BgTypeText(_activeHwnd, text, clear, enter);
                    res["length"] = text.Length;
                    res["type_mode"] = "background_postmessage";
                    res["background"] = true;
                }
                else
                {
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
                    keys = ks.Split(new char[] { '+', ' ', ',' }, StringSplitOptions.RemoveEmptyEntries);
                }
                bool targetIsFg = _activeHwnd != 0 && NativeWin32.GetForegroundWindow().ToInt64() == _activeHwnd;
                if (_preferBackground && mode != "physical" && _activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)) && !targetIsFg)
                {
                    if (keys.Length == 1)
                    {
                        InputEngine.BgSendKey(_activeHwnd, keys[0], 1);
                        res["keys"] = keys;
                        res["background"] = true;
                        ApplyAfterVerify(args, res);
                        return res;
                    }
                    if (keys.Length == 2 &&
                        (keys[0].Equals("alt", StringComparison.OrdinalIgnoreCase) && keys[1].Equals("f4", StringComparison.OrdinalIgnoreCase)))
                    {
                        NativeWin32.PostMessage(new IntPtr(_activeHwnd), NativeWin32.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                        res["keys"] = keys;
                        res["background"] = true;
                        res["method"] = "WM_CLOSE";
                        ApplyAfterVerify(args, res);
                        return res;
                    }
                    throw new InvalidOperationException(
                        "Background mode refused foreground modifier hotkey '" + string.Join("+", keys) +
                        "' because target window is not focused (prevents sending keys to user's active app). Use click_id/click_name/set_value_id/goto, or pass background=false.");
                }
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
                bool targetIsFg = _activeHwnd != 0 && NativeWin32.GetForegroundWindow().ToInt64() == _activeHwnd;
                if (holdMs > 0)
                {
                    InputEngine.HoldKeys(new string[] { k }, holdMs);
                    res["hold_ms"] = holdMs;
                }
                else if (_preferBackground && mode != "physical" && _activeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(_activeHwnd)) && !targetIsFg)
                {
                    InputEngine.BgSendKey(_activeHwnd, k, repeat);
                    res["background"] = true;
                }
                else
                {
                    InputEngine.SendKey(k, repeat);
                }
                res["key"] = k;
                ApplyAfterVerify(args, res);
                return res;
            }

            if (type == "hold")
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
                string k = JsonLite.GetStr(args, "key", "");
                InputEngine.SetKeyState(k, type == "key_down");
                res["key"] = k;
                return res;
            }

            if (type == "mouse_down" || type == "mouse_up")
            {
                string btn = JsonLite.GetStr(args, "button", "left");
                InputEngine.SetMouseButtonState(btn, type == "mouse_down");
                res["button"] = btn;
                return res;
            }

            if (type == "look")
            {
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
                WindowInfo w = ResolveTargetWindow(args);
                ElementInfo hit = _uia.FindByLiveOcr(w, q, PcConfig.Current.SelfHealSynonyms);
                if (hit == null) throw new InvalidOperationException("OCR text not found on screen: " + q);
                int clkCnt = (type == "dclick_ocr") ? 2 : 1;
                if (_preferBackground && mode != "physical" && w != null && w.Hwnd != 0 && NativeWin32.IsWindow(new IntPtr(w.Hwnd)))
                {
                    InputEngine.BgClick(w.Hwnd, hit.Cx, hit.Cy, button, clkCnt);
                    res["background"] = true;
                    res["method"] = "Background.PostMessage.OCR";
                }
                else
                {
                    if (w != null) NativeWin32.FocusWindow(new IntPtr(w.Hwnd));
                    InputEngine.Click(hit.Cx, hit.Cy, button, clkCnt, cursor, moveMs);
                }
                res["matched_text"] = hit.Name;
                res["x"] = hit.Cx;
                res["y"] = hit.Cy;
                return res;
            }

            throw new ArgumentException("Unknown action type: " + type);
        }

        private Dictionary<string, object> HandleWait(Dictionary<string, object> args)
        {
            string kind = JsonLite.GetStr(args, "kind", "visual_change").ToLowerInvariant();
            int timeoutMs = JsonLite.GetInt(args, "timeout_ms", 3000);
            int pollMs = JsonLite.GetInt(args, "poll_ms", 25);
            if (pollMs < 15) pollMs = 15;

            Stopwatch sw = Stopwatch.StartNew();
            byte[] baseline = null;
            long targetHwnd = JsonLite.GetLong(args, "hwnd", _activeHwnd);
            string query = JsonLite.GetStr(args, "query", JsonLite.GetStr(args, "window", ""));
            double threshold = 0.25;

            if (kind == "visual_change")
            {
                baseline = ScreenCapture.ComputeFrameHash(targetHwnd);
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
                    WindowInfo w = ResolveTargetWindow(args);
                    if (w != null)
                    {
                        ObserveResult obs = _uia.Observe(w, "all", false, 180, false, "auto");
                        List<string> qVars = PcConfig.Current.SelfHealSynonyms
                            ? Uia3Engine.ExpandUiSynonyms(query)
                            : new List<string>((query ?? "").ToLowerInvariant().Split(new char[] { '|' }, StringSplitOptions.RemoveEmptyEntries));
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
                    WindowInfo w = ResolveTargetWindow(args);
                    ElementInfo ocrHit = _uia.FindByLiveOcr(w, query, PcConfig.Current.SelfHealSynonyms);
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
                string rawJson = System.IO.File.ReadAllText(filePath, new System.Text.UTF8Encoding(false));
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

            long preTarget = _activeHwnd != 0 ? _activeHwnd : _radar.LastExternalHwnd;
            if (preTarget != 0 && NativeWin32.IsWindow(new IntPtr(preTarget)))
            {
                try
                {
                    _preActionHwnd = preTarget;
                    _preActionHash = ScreenCapture.ComputeFrameHash(preTarget);
                }
                catch { _preActionHash = null; }
            }

            List<object> trace = compactTrace ? null : new List<object>(steps.Count);
            Dictionary<string, object> hoistedScanOut = null;
            int completed = 0;
            int skipped = 0;
            long sumStepMs = 0;
            string lastExecutedOp = "";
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

                if (showHud && (i == 0 || steps.Count <= 12 || (i & 31) == 0))
                {
                    string hudTxt = op == "hud" ? JsonLite.GetStr(step, "text", "") : FormatHudOpLabel(op, i, steps.Count);
                    if (!string.IsNullOrEmpty(hudTxt))
                    {
                        if (op == "hud") LiveHudOverlay.ShowStatus(hudTxt, JsonLite.GetInt(step, "ms", 1600));
                        else LiveHudOverlay.ShowSessionStatus(hudTxt, 30000);
                    }
                }

                bool isWindowMove = (op == "move") && (step.ContainsKey("hwnd") || step.ContainsKey("window") || step.ContainsKey("width") || step.ContainsKey("height"));

                Dictionary<string, object> stepOut = null;
                try
                {
                    if (op == "hud")
                    {
                        string msg = JsonLite.GetStr(step, "text", "");
                        int ms = JsonLite.GetInt(step, "ms", 1600);
                        LiveHudOverlay.ShowStatus(msg, ms);
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "hud";
                    }
                    else if (op == "explorer")
                    {
                        long usedH;
                        string folder = JsonLite.GetStr(step, "path", JsonLite.GetStr(step, "target", ""));
                        bool reuse = JsonLite.GetBool(step, "reuse", true);
                        OsFusionEngine.NavigateExplorer(folder, reuse, out usedH);
                        if (usedH != 0) _activeHwnd = usedH;
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "explorer";
                        stepOut["hwnd"] = usedH;
                        stepOut["path"] = OsFusionEngine.ExpandSpecialPath(folder);
                    }
                    else if (op == "select_file")
                    {
                        string fp = JsonLite.GetStr(step, "path", JsonLite.GetStr(step, "target", ""));
                        bool okSel = OsFusionEngine.RevealAndSelectFile(fp);
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "select_file";
                        stepOut["selected"] = okSel;
                    }
                    else if (op == "media")
                    {
                        string ma = JsonLite.GetStr(step, "media_action", JsonLite.GetStr(step, "target", "play_pause"));
                        NativeWin32.SendMediaKey(ma);
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "media";
                        stepOut["media_action"] = ma;
                    }
                    else if (op == "shell")
                    {
                        stepOut = HandleShell(step);
                        stepOut["op"] = "shell";
                    }
                    else if (op == "summon")
                    {
                        bool wv = JsonLite.GetBool(step, "with_voice", false);
                        stepOut = LiveHudOverlay.TriggerGlobalOsSummon(wv, _radar, _uia) ?? new Dictionary<string, object>();
                        stepOut["op"] = "summon";
                    }
                    else if (op == "sleep")
                    {
                        int ms = JsonLite.GetInt(step, "ms", 100);
                        Thread.Sleep(ms);
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "sleep";
                        stepOut["ms"] = ms;
                    }
                    else if (op == "wait_settle")
                    {
                        int maxMs = JsonLite.GetInt(step, "timeout_ms", JsonLite.GetInt(step, "ms", 1600));
                        WindowInfo stWin = ResolveTargetWindow(step, false);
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
                                InputEngine.BgTypeText(swWin.Hwnd, kTxt, JsonLite.GetBool(step, "enter", false));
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
                    else if (op == "launch" || op == "focus" || op == "minimize" || op == "maximize" || op == "close" || op == "restore" || isWindowMove)
                    {
                        Dictionary<string, object> wArgs = new Dictionary<string, object>(step);
                        wArgs["action"] = op;
                        wArgs["_from_batch"] = true;
                        stepOut = HandleWindows(wArgs);
                        stepOut["op"] = op;
                        if (op == "launch")
                        {
                            long launchedHwnd = JsonLite.GetLong(stepOut, "hwnd", 0);
                            if (launchedHwnd != 0) _activeHwnd = launchedHwnd;
                            else if (!_preferBackground) _activeHwnd = 0;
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
                    else if (op == "assert_text")
                    {
                        WindowInfo w = ResolveTargetWindow(step);
                        if (w == null) throw new InvalidOperationException("No target window for assert_text");
                        string expect = JsonLite.GetStr(step, "expect", JsonLite.GetStr(step, "text", ""));
                        string query = JsonLite.GetStr(step, "query", null);
                        string actual = _uia.ReadElementText(w.Hwnd, query);
                        bool contains = actual.IndexOf(expect, StringComparison.OrdinalIgnoreCase) >= 0;
                        stepOut = new Dictionary<string, object>();
                        stepOut["op"] = "assert_text";
                        stepOut["expect"] = expect;
                        stepOut["actual"] = actual;
                        stepOut["passed"] = contains;
                        if (!contains) throw new InvalidOperationException("assert_text failed: expected '" + expect + "' in '" + actual + "'");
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
                    if (!optional || stepEx.Message.StartsWith("ABORTED_BY_FAILSAFE", StringComparison.Ordinal))
                        throw;
                    skipped++;
                    stepOut = new Dictionary<string, object>();
                    stepOut["op"] = op;
                    stepOut["skipped_optional"] = true;
                    stepOut["reason"] = stepEx.Message;
                }

                ssw.Stop();
                completed++;
                sumStepMs += ssw.ElapsedMilliseconds;
                lastExecutedOp = op;
                if (trace != null && stepOut != null)
                {
                    stepOut["step_ms"] = ssw.ElapsedMilliseconds;
                    trace.Add(stepOut);
                }
            }
            InputEngine.ReleaseAllHeldKeys();

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["steps_completed"] = completed;
            if (skipped > 0) res["steps_skipped"] = skipped;
            res["avg_step_ms"] = completed > 0 ? Math.Round((double)sumStepMs / completed, 2) : 0.0;
            if (trace != null) res["trace"] = trace;
            if (returnObserve && _activeHwnd != 0)
            {
                Dictionary<string, object> obsArgs = new Dictionary<string, object>();
                obsArgs["hwnd"] = _activeHwnd;
                obsArgs["diff"] = observeDiff;
                res["observe"] = HandleObserve(obsArgs);
            }
            if (lastExecutedOp == "sleep" || lastExecutedOp == "goto" || lastExecutedOp == "new_tab" || lastExecutedOp == "scan_feed" || lastExecutedOp.StartsWith("wait_", StringComparison.Ordinal))
                res["_ended_with_sleep"] = true;
            if (hoistedScanOut != null)
            {
                foreach (KeyValuePair<string, object> kv in hoistedScanOut)
                {
                    if (kv.Key != "op" && kv.Key != "step_ms") res[kv.Key] = kv.Value;
                }
            }
            ApplyAfterVerify(args, res);
            return res;
        }

        private Dictionary<string, object> WaitVisualSettle(long hwnd, int maxMs)
        {
            if (maxMs < 50) maxMs = 50;
            if (maxMs > 12000) maxMs = 12000;
            Stopwatch sw = Stopwatch.StartNew();
            byte[] prev = ScreenCapture.ComputeFrameHash(hwnd);
            bool sawChange = false;
            int stableFrames = 0;
            bool isNavWait = (maxMs > 650);
            int pollMs = isNavWait ? 40 : 30;
            int needStable = isNavWait ? 4 : 2; // 160ms real stillness for SPA page transitions vs 60ms for quick UI clicks
            int minWaitMs = 0;
            if (isNavWait && hwnd != 0)
            {
                try
                {
                    int pid;
                    NativeWin32.GetWindowThreadProcessId(new IntPtr(hwnd), out pid);
                    if (IsWebBrowserProcess(NativeWin32.FastGetProcessName(pid))) minWaitMs = 360;
                }
                catch { }
            }
            int changeDeadline = isNavWait ? Math.Min(650, maxMs / 2) : Math.Min(320, (maxMs * 2) / 3);

            while (sw.ElapsedMilliseconds < maxMs)
            {
                string fs = NativeWin32.CheckFailSafe(true);
                if (fs != null) throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + fs);
                Thread.Sleep(pollMs);
                byte[] cur = ScreenCapture.ComputeFrameHash(hwnd);
                int maxCell;
                double diff = ScreenCapture.FrameHashDiff(prev, cur, out maxCell);
                prev = cur;

                if (diff >= 0.25 || maxCell >= 5)
                {
                    sawChange = true;
                    stableFrames = 0;
                }
                else if ((sawChange || sw.ElapsedMilliseconds >= changeDeadline) && sw.ElapsedMilliseconds >= minWaitMs)
                {
                    stableFrames++;
                    if (stableFrames >= needStable) break;
                }
            }

            Dictionary<string, object> outMap = new Dictionary<string, object>();
            outMap["settled"] = true;
            outMap["changed"] = sawChange;
            outMap["wait_ms"] = sw.ElapsedMilliseconds;
            return outMap;
        }

        private static bool IsWebBrowserProcess(string proc)
        {
            if (string.IsNullOrEmpty(proc)) return false;
            string p = proc.ToLowerInvariant();
            return p.Contains("chrome") || p.Contains("msedge") || p.Contains("brave") || p.Contains("opera") || p.Contains("firefox") || p.Contains("vivaldi");
        }

        private static int CountBodyElements(WindowInfo w, List<ElementInfo> list)
        {
            if (w == null || list == null) return 0;
            int bodyY = w.Top + 135;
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
            int bodyY = w.Top + 135;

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
                    if (dx < 24 && dy < 20) { dup = true; break; }
                    if (isBrowser && el.Cy > bodyY && el.ShortType == "Link" && prev.ShortType == "Link" &&
                        el.Cy > prev.Cy && (el.Cy - prev.Cy) <= 46 && Math.Abs(el.Left - prev.Left) <= 100 &&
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

        private Dictionary<string, object> ExecuteGoto(Dictionary<string, object> step)
        {
            string rawUrl = JsonLite.GetStr(step, "url", JsonLite.GetStr(step, "target", ""));
            if (string.IsNullOrEmpty(rawUrl)) throw new ArgumentException("goto requires a URL");
            string url = rawUrl.Trim();
            if (url.IndexOf("://", StringComparison.Ordinal) < 0 && !url.StartsWith("about:", StringComparison.OrdinalIgnoreCase))
            {
                url = "https://" + url;
            }

            bool openNewTab = JsonLite.GetBool(step, "new_tab", false);
            int maxWait = JsonLite.GetInt(step, "timeout_ms", 4200);
            string winHint = JsonLite.GetStr(step, "window", "браузер");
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
            Process.Start(psi);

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
            NativeWin32.FocusWindow(new IntPtr(w.Hwnd));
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
                        InputEngine.Scroll(scrollCx, scrollCy, scrollStep, 0);
                        _scanCurrentPage = p;
                        WaitVisualSettle(w.Hwnd, 380);
                    }

                    _radar.InvalidateObserve();
                    ObserveResult obs = null;
                    try { obs = _uia.Observe(w, "interactive_only", false, 180, false, "auto", null, false); }
                    catch { obs = null; }

                    List<ScanCardBadge> pageBadges = new List<ScanCardBadge>();
                    int contentTop = (isBrowser && winH >= 720)
                        ? (w.Top + Math.Max(232, (winH * 17) / 100))
                        : (w.Top + Math.Min(135, winH / 7));
                    int contentBottom = w.Bottom - 20;

                    if (obs != null && obs.Elements != null)
                    {
                        for (int i = 0; i < obs.Elements.Count && pageBadges.Count < 28; i++)
                        {
                            ElementInfo el = obs.Elements[i];
                            if (el == null) continue;
                            int ew = el.Right - el.Left;
                            int eh = el.Bottom - el.Top;
                            if (el.Cy < contentTop || el.Cy > contentBottom) continue;
                            if (ew < 42 || eh < 20) continue;
                            if (ew > (winW * 92) / 100 && eh > (winH * 78) / 100) continue;
                            if (winW >= 1100 && el.Right < w.Left + 225) continue;
                            if (isBrowser && IsNoisyFeedActionControl(el)) continue;

                            bool nearDup = false;
                            for (int k = 0; k < pageBadges.Count; k++)
                            {
                                int dx = Math.Abs(pageBadges[k].Cx - el.Cx);
                                int dy = Math.Abs(pageBadges[k].Cy - el.Cy);
                                if (dx < 68 && dy < 48) { nearDup = true; break; }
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
                    InputEngine.Scroll(scrollCx, scrollCy, -(_scanCurrentPage * scrollStep), 0);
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
                NativeWin32.FocusWindow(new IntPtr(_scanHwnd));
                _activeHwnd = _scanHwnd;
            }

            int pageDiff = target.PageIndex - _scanCurrentPage;
            if (pageDiff != 0)
            {
                int reverseDelta = pageDiff * _scanScrollStep;
                InputEngine.Scroll(_scanScrollCx, _scanScrollCy, reverseDelta, 0);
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

            InputEngine.Click(clickX, clickY, "left", 1, "snappy", 0);
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["scan_id"] = scanId;
            res["name"] = target.Name;
            res["x"] = clickX;
            res["y"] = clickY;
            res["anchor"] = anchorMode;
            return res;
        }

        private Dictionary<string, object> HandleClipboard(Dictionary<string, object> args)
        {
            string action = JsonLite.GetStr(args, "action", "get").ToLowerInvariant();
            Dictionary<string, object> res = new Dictionary<string, object>();
            if (action == "set")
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
                res["text"] = NativeWin32.GetClipboardText() ?? "";
                List<string> cfiles = NativeWin32.GetClipboardFiles();
                if (cfiles.Count > 0) res["files"] = cfiles;
            }
            return res;
        }

        private Dictionary<string, object> HandleRun(Dictionary<string, object> args)
        {
            string script = JsonLite.GetStr(args, "script", JsonLite.GetStr(args, "commands", ""));
            if (string.IsNullOrEmpty(script)) throw new ArgumentException("Missing script string for desktop_run");

            List<string> rawCmds = SplitScriptCommands(script);
            List<object> steps = new List<object>(rawCmds.Count);
            for (int i = 0; i < rawCmds.Count; i++)
            {
                List<string> tok = TokenizeCommand(rawCmds[i]);
                if (tok.Count == 0) continue;
                Dictionary<string, object> step = CompileDslCommand(tok);
                if (step != null) steps.Add(step);
            }
            if (steps.Count == 0) throw new ArgumentException("No executable commands found in script");

            Dictionary<string, object> batchArgs = new Dictionary<string, object>();
            batchArgs["steps"] = steps;
            batchArgs["compact_trace"] = JsonLite.GetBool(args, "compact_trace", true);
            batchArgs["hud"] = JsonLite.GetBool(args, "hud", true);
            batchArgs["after"] = JsonLite.GetStr(args, "after", "none");
            if (args.ContainsKey("after_wait_ms"))
                batchArgs["after_wait_ms"] = JsonLite.GetInt(args, "after_wait_ms", 0);
            batchArgs["observe_after"] = JsonLite.GetBool(args, "observe_after", false);
            batchArgs["observe_diff"] = JsonLite.GetBool(args, "observe_diff", false);
            return HandleBatch(batchArgs);
        }

        private static List<string> SplitScriptCommands(string script)
        {
            List<string> result = new List<string>();
            System.Text.StringBuilder cur = new System.Text.StringBuilder();
            bool inDouble = false;
            bool inSingle = false;
            bool escaped = false;
            for (int i = 0; i < script.Length; i++)
            {
                char c = script[i];
                if (escaped)
                {
                    cur.Append(c);
                    escaped = false;
                    continue;
                }
                if (c == '\\' && (inDouble || inSingle))
                {
                    cur.Append(c);
                    escaped = true;
                    continue;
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
            bool escaped = false;
            bool hasToken = false;

            for (int i = 0; i < cmd.Length; i++)
            {
                char c = cmd[i];
                if (escaped)
                {
                    if (c == 'n') cur.Append('\n');
                    else if (c == 't') cur.Append('\t');
                    else cur.Append(c);
                    escaped = false;
                    hasToken = true;
                    continue;
                }
                if (c == '\\' && (inDouble || inSingle))
                {
                    escaped = true;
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

        private static Dictionary<string, object> CompileDslCommand(List<string> tok)
        {
            string verb = tok[0].ToLowerInvariant();

            // Reactive prefix wrappers: try <cmd>, if_win "W" <cmd>, unless_win "W" <cmd>, if_el "Q" <cmd>, unless_el "Q" <cmd>
            if (verb == "try")
            {
                if (tok.Count < 2) throw new ArgumentException("try requires an inner command");
                List<string> subTok = tok.GetRange(1, tok.Count - 1);
                Dictionary<string, object> inner = CompileDslCommand(subTok);
                if (inner != null) inner["optional"] = true;
                return inner;
            }
            if (verb == "if_win" || verb == "unless_win" || verb == "if_el" || verb == "unless_el")
            {
                if (tok.Count < 3) throw new ArgumentException(verb + " requires <query> <command...>");
                string condVal = tok[1];
                List<string> subTok = tok.GetRange(2, tok.Count - 2);
                Dictionary<string, object> inner = CompileDslCommand(subTok);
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
                    extraArgs = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                }
                else if (low == "downloads")
                {
                    target = "explorer.exe";
                    extraArgs = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
                }
                else if (low == "docs" || low == "documents")
                {
                    target = "explorer.exe";
                    extraArgs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
                }
                else if (low == "pictures")
                {
                    target = "explorer.exe";
                    extraArgs = Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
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
                if (tok.Count < 2) throw new ArgumentException(verb + " requires window query");
                step["op"] = "wait_window";
                step["query"] = tok[1];
                step["timeout_ms"] = tok.Count > 2 ? ParseDslInt(tok[2], 4000) : 4000;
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

            if (verb == "focus" || verb == "switch" || verb == "close" || verb == "min" || verb == "minimize" || verb == "max" || verb == "maximize" || verb == "restore")
            {
                string mapped = (verb == "switch") ? "focus" : verb;
                if (verb == "min") mapped = "minimize";
                else if (verb == "max") mapped = "maximize";
                step["op"] = mapped;
                if (tok.Count > 1) step["window"] = tok[1];
                return step;
            }

            if (verb == "switch_click")
            {
                if (tok.Count < 3) throw new ArgumentException("switch_click requires <window> <element_name_or_x> [y]");
                if (tok.Count >= 4 && IsDslInt(tok[2]) && IsDslInt(tok[3]))
                {
                    step["op"] = "switch_click_xy";
                    step["window"] = tok[1];
                    step["x"] = ParseDslInt(tok[2], 0);
                    step["y"] = ParseDslInt(tok[3], 0);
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
                if (tok.Count >= 6 && !IsDslInt(tok[1]))
                {
                    step["op"] = "move";
                    step["window"] = tok[1];
                    step["x"] = ParseDslInt(tok[2], 0);
                    step["y"] = ParseDslInt(tok[3], 0);
                    step["width"] = ParseDslInt(tok[4], 800);
                    step["height"] = ParseDslInt(tok[5], 600);
                    return step;
                }
                if (tok.Count >= 3 && IsDslInt(tok[1]) && IsDslInt(tok[2]))
                {
                    step["op"] = "move";
                    step["x"] = ParseDslInt(tok[1], 0);
                    step["y"] = ParseDslInt(tok[2], 0);
                    if (tok.Count > 3 && IsDslInt(tok[3])) step["move_ms"] = ParseDslInt(tok[3], 0);
                    return step;
                }
                throw new ArgumentException("move expects either: move \"win\" x y w h OR move x y [ms]");
            }

            if (verb == "glide" || verb == "tp")
            {
                if (tok.Count < 3) throw new ArgumentException(verb + " requires x y");
                step["op"] = "move";
                step["x"] = ParseDslInt(tok[1], 0);
                step["y"] = ParseDslInt(tok[2], 0);
                step["cursor"] = (verb == "tp") ? "turbo" : "human";
                if (tok.Count > 3 && IsDslInt(tok[3])) step["move_ms"] = ParseDslInt(tok[3], 0);
                return step;
            }

            if (verb == "click" || verb == "dclick" || verb == "double_click" || verb == "rclick" || verb == "right_click")
            {
                if (tok.Count < 3) throw new ArgumentException(verb + " requires x y");
                string opName = "click";
                if (verb == "dclick" || verb == "double_click") opName = "double_click";
                else if (verb == "rclick" || verb == "right_click") opName = "right_click";
                step["op"] = opName;
                step["x"] = ParseDslInt(tok[1], 0);
                step["y"] = ParseDslInt(tok[2], 0);
                if (tok.Count > 3)
                {
                    string cm = tok[3].ToLowerInvariant();
                    if (cm == "turbo" || cm == "human" || cm == "smart" || cm == "snappy" || cm == "fast") step["cursor"] = cm;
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
                if (tok.Count < 5) throw new ArgumentException("drag requires x1 y1 x2 y2");
                step["op"] = "drag";
                step["x"] = ParseDslInt(tok[1], 0);
                step["y"] = ParseDslInt(tok[2], 0);
                step["x2"] = ParseDslInt(tok[3], 0);
                step["y2"] = ParseDslInt(tok[4], 0);
                if (tok.Count > 5) step["steps"] = ParseDslInt(tok[5], 4);
                if (tok.Count > 6) step["step_delay_ms"] = ParseDslInt(tok[6], 2);
                return step;
            }

            if (verb == "scroll")
            {
                if (tok.Count < 2) throw new ArgumentException("scroll requires delta_y (or x y delta_y)");
                step["op"] = "scroll";
                if (tok.Count >= 4)
                {
                    int n1 = ParseDslInt(tok[1], -5);
                    int n2 = ParseDslInt(tok[2], 0);
                    int n3 = ParseDslInt(tok[3], -5);
                    // Support BOTH natural `scroll <x> <y> <delta>` (e.g. `scroll 1280 500 -8`) AND legacy `scroll <delta> <x> <y>`
                    if (Math.Abs(n1) > 60 && Math.Abs(n2) > 60 && Math.Abs(n3) <= 60)
                    {
                        step["x"] = n1;
                        step["y"] = n2;
                        step["delta_y"] = n3;
                    }
                    else
                    {
                        step["delta_y"] = n1;
                        step["x"] = n2;
                        step["y"] = n3;
                    }
                }
                else
                {
                    step["delta_y"] = ParseDslInt(tok[1], -5);
                }
                return step;
            }

            if (verb == "type" || verb == "keys" || verb == "press_keys")
            {
                if (tok.Count < 2) throw new ArgumentException(verb + " requires text");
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
                    string[] parts = tok[i].Split(new char[] { '+', ',' }, StringSplitOptions.RemoveEmptyEntries);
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

            if (verb == "assert" || verb == "assert_text")
            {
                if (tok.Count < 2) throw new ArgumentException("assert requires expected text");
                step["op"] = "assert_text";
                step["expect"] = tok[1];
                if (tok.Count > 2) step["window"] = tok[2];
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
            res["version"] = "7.2.0";
            res["pid"] = Process.GetCurrentProcess().Id;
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
