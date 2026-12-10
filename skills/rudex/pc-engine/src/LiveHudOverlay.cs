using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace WinPilot
{
    public static class LiveHudOverlay
    {
        private const int WM_HOTKEY = 0x0312;
        private const uint MOD_ALT = 0x0001;
        private const uint MOD_CONTROL = 0x0002;
        private const uint MOD_SHIFT = 0x0004;
        private const uint MOD_NOREPEAT = 0x4000;
        private const int HOTKEY_SUMMON = 9101;
        private const int HOTKEY_SUMMON_VOICE = 9102;

        private const int WS_EX_LAYERED = 0x00080000;
        private const int WS_EX_TRANSPARENT = 0x00000020;
        private const int WS_EX_TOPMOST = 0x00000008;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int WS_EX_NOACTIVATE = 0x08000000;
        private const byte AC_SRC_OVER = 0x00;
        private const byte AC_SRC_ALPHA = 0x01;
        private const int ULW_ALPHA = 0x00000002;
        private const int SW_SHOWNOACTIVATE = 4;

        [StructLayout(LayoutKind.Sequential)]
        private struct SIZE
        {
            public int cx;
            public int cy;
        }

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        private struct BLENDFUNCTION
        {
            public byte BlendOp;
            public byte BlendFlags;
            public byte SourceConstantAlpha;
            public byte AlphaFormat;
        }

        [DllImport("user32.dll", ExactSpelling = true, SetLastError = true)]
        private static extern bool UpdateLayeredWindow(
            IntPtr hwnd, IntPtr hdcDst, ref NativeWin32.POINT pptDst, ref SIZE psize,
            IntPtr hdcSrc, ref NativeWin32.POINT pptSrc, int crKey, ref BLENDFUNCTION pblend, int dwFlags);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool UnregisterHotKey(IntPtr hWnd, int id);

        [DllImport("dwmapi.dll")]
        private static extern int DwmFlush();

        private class HudForm : Form
        {
            private readonly System.Windows.Forms.Timer _hideTimer;
            private readonly System.Windows.Forms.Timer _watchTimer;
            private BackgroundRadar _radar;
            private Uia3Engine _uia;
            private volatile bool _isShown;
            private volatile bool _suspendedForCapture;
            private volatile bool _hotkeysRegistered;
            private int _lastPosX;
            private int _lastPosY = 10;
            private int _lastW = 500;
            private int _lastH = 36;
            private int _zOrderTick;

            public HudForm(BackgroundRadar radar, Uia3Engine uia)
            {
                _radar = radar;
                _uia = uia;
                FormBorderStyle = FormBorderStyle.None;
                ShowInTaskbar = false;
                StartPosition = FormStartPosition.Manual;
                TopMost = true;
                Width = 500;
                Height = 36;

                _hideTimer = new System.Windows.Forms.Timer();
                _hideTimer.Interval = 3000;
                _hideTimer.Tick += delegate
                {
                    _hideTimer.Stop();
                    HidePill();
                };

                // Watch timer stays STOPPED when hidden (0% idle CPU, zero disk polling!).
                // Starts ONLY while pill is actively displayed during a PC tool call.
                _watchTimer = new System.Windows.Forms.Timer();
                _watchTimer.Interval = 180;
                _watchTimer.Tick += delegate { OnWatchTick(); };
            }

            public void SyncHotkeys(bool wantHotkeys)
            {
                if (!IsHandleCreated) return;
                if (wantHotkeys && !_hotkeysRegistered)
                {
                    try
                    {
                        RegisterHotKey(Handle, HOTKEY_SUMMON, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 0x20);
                        RegisterHotKey(Handle, HOTKEY_SUMMON_VOICE, MOD_CONTROL | MOD_ALT | MOD_SHIFT | MOD_NOREPEAT, 0x20);
                        _hotkeysRegistered = true;
                    }
                    catch { }
                }
                else if (!wantHotkeys && _hotkeysRegistered)
                {
                    try
                    {
                        UnregisterHotKey(Handle, HOTKEY_SUMMON);
                        UnregisterHotKey(Handle, HOTKEY_SUMMON_VOICE);
                    }
                    catch { }
                    _hotkeysRegistered = false;
                }
            }

            private void OnWatchTick()
            {
                try
                {
                    if (!_isShown)
                    {
                        _watchTimer.Stop();
                        return;
                    }
                    PcConfigState cfg = PcConfig.Current;
                    if (!cfg.Enabled || !cfg.HudEnabled || !_hudEnabled)
                    {
                        HidePill();
                        return;
                    }
                    // Instant Esc dismiss if user cancels
                    if ((NativeWin32.GetAsyncKeyState(0x1B) & 0x8000) != 0)
                    {
                        HidePill();
                        return;
                    }
                    // Periodically re-assert HWND_TOPMOST while an action is actively running
                    _zOrderTick++;
                    if ((_zOrderTick & 3) == 0 && !_suspendedForCapture && IsHandleCreated)
                    {
                        NativeWin32.SetWindowPos(Handle, NativeWin32.HWND_TOPMOST, _lastPosX, _lastPosY, _lastW, _lastH,
                            NativeWin32.SWP_NOACTIVATE | NativeWin32.SWP_SHOWWINDOW);
                    }
                }
                catch { }
            }

            protected override bool ShowWithoutActivation
            {
                get { return true; }
            }

            protected override CreateParams CreateParams
            {
                get
                {
                    CreateParams cp = base.CreateParams;
                    cp.ExStyle |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
                    return cp;
                }
            }

            protected override void OnHandleCreated(EventArgs e)
            {
                base.OnHandleCreated(e);
                try
                {
                    if (NativeWin32.SetWindowDisplayAffinity(Handle, NativeWin32.WDA_EXCLUDEFROMCAPTURE))
                        _hudExcluded = true;
                }
                catch { }
                PcConfigState cfg = PcConfig.Current;
                SyncHotkeys(cfg.Enabled && cfg.GlobalSummonEnabled);
            }

            protected override void OnHandleDestroyed(EventArgs e)
            {
                SyncHotkeys(false);
                base.OnHandleDestroyed(e);
            }

            protected override void WndProc(ref Message m)
            {
                if (m.Msg == WM_HOTKEY)
                {
                    int id = m.WParam.ToInt32();
                    if (id == HOTKEY_SUMMON || id == HOTKEY_SUMMON_VOICE)
                    {
                        PcConfigState cfg = PcConfig.Current;
                        if (!cfg.Enabled || !cfg.GlobalSummonEnabled) return;
                        bool withVoice = (id == HOTKEY_SUMMON_VOICE);
                        ThreadPool.QueueUserWorkItem(delegate { TriggerGlobalOsSummon(withVoice, _radar, _uia); });
                        return;
                    }
                }
                base.WndProc(ref m);
            }

            public bool IsPillVisible
            {
                get { return _isShown && !_suspendedForCapture; }
            }

            public void SetCaptureSuspend(bool suspend)
            {
                _suspendedForCapture = suspend;
                if (!IsHandleCreated) return;
                if (suspend && _isShown)
                {
                    NativeWin32.ShowWindow(Handle, NativeWin32.SW_HIDE);
                }
                else if (!suspend && _isShown)
                {
                    NativeWin32.SetWindowPos(Handle, NativeWin32.HWND_TOPMOST, _lastPosX, _lastPosY, _lastW, _lastH,
                        NativeWin32.SWP_NOACTIVATE | NativeWin32.SWP_SHOWWINDOW);
                }
            }

            public void RenderPill(string statusText, int autoHideMs, bool sessionOwned)
            {
                RenderPill(statusText, autoHideMs);
            }

            public void RenderPill(string statusText, int autoHideMs)
            {
                if (!IsHandleCreated || string.IsNullOrEmpty(statusText)) return;
                string clean = statusText.Length > 52 ? statusText.Substring(0, 50) + "…" : statusText;
                int screenW = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXSCREEN);
                int w = 500;
                int h = 36;
                int posX = Math.Max(16, (screenW - w) / 2);
                int posY = 10;
                _lastPosX = posX;
                _lastPosY = posY;
                _lastW = w;
                _lastH = h;

                using (Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        g.SmoothingMode = SmoothingMode.AntiAlias;
                        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
                        g.Clear(Color.Transparent);

                        using (GraphicsPath path = CreateRoundRect(1, 1, w - 2, h - 2, 17))
                        using (SolidBrush bg = new SolidBrush(Color.FromArgb(232, 13, 16, 25)))
                        using (Pen border = new Pen(Color.FromArgb(180, 56, 189, 248), 1.3f))
                        {
                            g.FillPath(bg, path);
                            g.DrawPath(border, path);
                        }

                        using (SolidBrush dotGlow = new SolidBrush(Color.FromArgb(85, 56, 189, 248)))
                        using (SolidBrush dotCore = new SolidBrush(Color.FromArgb(255, 56, 189, 248)))
                        {
                            g.FillEllipse(dotGlow, 11, 10, 16, 16);
                            g.FillEllipse(dotCore, 15, 14, 8, 8);
                        }

                        using (Font fBold = new Font("Segoe UI", 9.0f, FontStyle.Bold))
                        using (Font fHint = new Font("Segoe UI", 8.0f, FontStyle.Regular))
                        using (SolidBrush fg = new SolidBrush(Color.FromArgb(248, 246, 250, 255)))
                        using (SolidBrush muted = new SolidBrush(Color.FromArgb(190, 165, 180, 200)))
                        {
                            g.DrawString("Rudex PC · " + clean, fBold, fg, 31f, 9f);
                            string escLbl = "Esc — Стоп";
                            SizeF esz = g.MeasureString(escLbl, fHint);
                            g.DrawString(escLbl, fHint, muted, w - esz.Width - 14f, 10f);
                        }
                    }

                    IntPtr screenDc = IntPtr.Zero;
                    IntPtr memDc = IntPtr.Zero;
                    IntPtr hBmp = IntPtr.Zero;
                    IntPtr oldBmp = IntPtr.Zero;
                    try
                    {
                        screenDc = NativeWin32.GetDC(IntPtr.Zero);
                        if (screenDc != IntPtr.Zero)
                        {
                            memDc = NativeWin32.CreateCompatibleDC(screenDc);
                            if (memDc != IntPtr.Zero)
                            {
                                hBmp = bmp.GetHbitmap(Color.FromArgb(0));
                                if (hBmp != IntPtr.Zero)
                                {
                                    oldBmp = NativeWin32.SelectObject(memDc, hBmp);
                                    SIZE sz = new SIZE { cx = w, cy = h };
                                    NativeWin32.POINT ptSrc = new NativeWin32.POINT { X = 0, Y = 0 };
                                    NativeWin32.POINT ptDst = new NativeWin32.POINT { X = posX, Y = posY };
                                    BLENDFUNCTION blend = new BLENDFUNCTION
                                    {
                                        BlendOp = AC_SRC_OVER,
                                        BlendFlags = 0,
                                        SourceConstantAlpha = 255,
                                        AlphaFormat = AC_SRC_ALPHA
                                    };
                                    UpdateLayeredWindow(Handle, screenDc, ref ptDst, ref sz, memDc, ref ptSrc, 0, ref blend, ULW_ALPHA);
                                }
                            }
                        }
                    }
                    finally
                    {
                        if (memDc != IntPtr.Zero && oldBmp != IntPtr.Zero) NativeWin32.SelectObject(memDc, oldBmp);
                        if (hBmp != IntPtr.Zero) NativeWin32.DeleteObject(hBmp);
                        if (memDc != IntPtr.Zero) NativeWin32.DeleteDC(memDc);
                        if (screenDc != IntPtr.Zero) NativeWin32.ReleaseDC(IntPtr.Zero, screenDc);
                    }
                }

                _isShown = true;
                if (!_suspendedForCapture)
                {
                    NativeWin32.SetWindowPos(Handle, NativeWin32.HWND_TOPMOST, posX, posY, w, h,
                        NativeWin32.SWP_NOACTIVATE | NativeWin32.SWP_SHOWWINDOW);
                }
                _hideTimer.Stop();
                _hideTimer.Interval = Math.Max(400, autoHideMs);
                _hideTimer.Start();
                if (!_watchTimer.Enabled) _watchTimer.Start();
            }

            public void HidePill()
            {
                _isShown = false;
                _hideTimer.Stop();
                _watchTimer.Stop();
                if (IsHandleCreated)
                {
                    NativeWin32.ShowWindow(Handle, NativeWin32.SW_HIDE);
                }
            }

            private static GraphicsPath CreateRoundRect(float x, float y, float w, float h, float r)
            {
                GraphicsPath gp = new GraphicsPath();
                float d = r * 2f;
                gp.AddArc(x, y, d, d, 180, 90);
                gp.AddArc(x + w - d, y, d, d, 270, 90);
                gp.AddArc(x + w - d, y + h - d, d, d, 0, 90);
                gp.AddArc(x, y + h - d, d, d, 90, 90);
                gp.CloseFigure();
                return gp;
            }
        }

        private class RippleForm : Form
        {
            private readonly System.Windows.Forms.Timer _animTimer;
            private int _cx;
            private int _cy;
            private Color _accent;
            private long _startTicks;
            private volatile bool _active;
            private volatile bool _suspended;
            private const int BoxSize = 64;
            private const double DurationMs = 185.0;

            public RippleForm()
            {
                FormBorderStyle = FormBorderStyle.None;
                ShowInTaskbar = false;
                StartPosition = FormStartPosition.Manual;
                TopMost = true;
                Width = BoxSize;
                Height = BoxSize;

                _animTimer = new System.Windows.Forms.Timer();
                _animTimer.Interval = 15;
                _animTimer.Tick += delegate { StepFrame(); };
            }

            protected override bool ShowWithoutActivation
            {
                get { return true; }
            }

            protected override CreateParams CreateParams
            {
                get
                {
                    CreateParams cp = base.CreateParams;
                    cp.ExStyle |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
                    return cp;
                }
            }

            protected override void OnHandleCreated(EventArgs e)
            {
                base.OnHandleCreated(e);
                try
                {
                    if (NativeWin32.SetWindowDisplayAffinity(Handle, NativeWin32.WDA_EXCLUDEFROMCAPTURE))
                        _rippleExcluded = true;
                }
                catch { }
            }

            public bool IsRippleVisible
            {
                get { return _active && !_suspended; }
            }

            public void SetCaptureSuspend(bool suspend)
            {
                _suspended = suspend;
                if (!IsHandleCreated) return;
                if (suspend && _active)
                {
                    NativeWin32.ShowWindow(Handle, NativeWin32.SW_HIDE);
                }
                else if (!suspend && _active)
                {
                    NativeWin32.ShowWindow(Handle, SW_SHOWNOACTIVATE);
                }
            }

            public void Trigger(int screenX, int screenY, string button)
            {
                if (!IsHandleCreated) return;
                _cx = screenX;
                _cy = screenY;
                string b = (button ?? "left").ToLowerInvariant();
                _accent = (b == "right" || b == "rmb")
                    ? Color.FromArgb(255, 251, 191, 36)
                    : Color.FromArgb(255, 56, 189, 248);
                _startTicks = DateTime.UtcNow.Ticks;
                _active = true;
                StepFrame();
                if (!_animTimer.Enabled) _animTimer.Start();
            }

            private void StepFrame()
            {
                if (!IsHandleCreated || !_active)
                {
                    _animTimer.Stop();
                    return;
                }
                double elapsedMs = new TimeSpan(DateTime.UtcNow.Ticks - _startTicks).TotalMilliseconds;
                double p = elapsedMs / DurationMs;
                if (p >= 1.0)
                {
                    _active = false;
                    _animTimer.Stop();
                    NativeWin32.ShowWindow(Handle, NativeWin32.SW_HIDE);
                    return;
                }
                if (_suspended) return;

                double ease = 1.0 - Math.Pow(1.0 - p, 2.6);
                float radius = (float)(5.0 + 21.0 * ease);
                int alphaRing = Math.Max(0, Math.Min(235, (int)Math.Round(235.0 * (1.0 - p))));
                int alphaCore = Math.Max(0, Math.Min(180, (int)Math.Round(180.0 * Math.Pow(1.0 - p, 1.8))));

                using (Bitmap bmp = new Bitmap(BoxSize, BoxSize, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(bmp))
                    {
                        g.SmoothingMode = SmoothingMode.AntiAlias;
                        g.Clear(Color.Transparent);
                        float mid = BoxSize * 0.5f;
                        if (alphaCore > 6)
                        {
                            using (SolidBrush core = new SolidBrush(Color.FromArgb(alphaCore, _accent.R, _accent.G, _accent.B)))
                            {
                                g.FillEllipse(core, mid - 4f, mid - 4f, 8f, 8f);
                            }
                        }
                        if (alphaRing > 6)
                        {
                            using (Pen ringPen = new Pen(Color.FromArgb(alphaRing, _accent.R, _accent.G, _accent.B), 2.1f))
                            {
                                g.DrawEllipse(ringPen, mid - radius, mid - radius, radius * 2f, radius * 2f);
                            }
                        }
                    }

                    IntPtr screenDc = NativeWin32.GetDC(IntPtr.Zero);
                    IntPtr memDc = NativeWin32.CreateCompatibleDC(screenDc);
                    IntPtr hBmp = bmp.GetHbitmap(Color.FromArgb(0));
                    IntPtr oldBmp = NativeWin32.SelectObject(memDc, hBmp);
                    try
                    {
                        SIZE sz = new SIZE { cx = BoxSize, cy = BoxSize };
                        NativeWin32.POINT ptSrc = new NativeWin32.POINT { X = 0, Y = 0 };
                        NativeWin32.POINT ptDst = new NativeWin32.POINT { X = _cx - BoxSize / 2, Y = _cy - BoxSize / 2 };
                        BLENDFUNCTION blend = new BLENDFUNCTION
                        {
                            BlendOp = AC_SRC_OVER,
                            BlendFlags = 0,
                            SourceConstantAlpha = 255,
                            AlphaFormat = AC_SRC_ALPHA
                        };
                        UpdateLayeredWindow(Handle, screenDc, ref ptDst, ref sz, memDc, ref ptSrc, 0, ref blend, ULW_ALPHA);
                    }
                    finally
                    {
                        NativeWin32.SelectObject(memDc, oldBmp);
                        NativeWin32.DeleteObject(hBmp);
                        NativeWin32.DeleteDC(memDc);
                        NativeWin32.ReleaseDC(IntPtr.Zero, screenDc);
                    }
                }
                NativeWin32.ShowWindow(Handle, SW_SHOWNOACTIVATE);
            }
        }

        public static readonly string HudActiveFlagPath = Path.Combine(ScreenCapture.TempDir, "hud_active.flag");
        private static readonly object _initLock = new object();
        private static HudForm _form;
        private static RippleForm _ripple;
        private static Thread _uiThread;
        private static long _lastSummonTicks;
        private static bool _hudEnabled = false;
        private static volatile bool _hudExcluded;
        private static volatile bool _rippleExcluded;

        private static void TouchSessionFlagFile(string label)
        {
            try
            {
                Directory.CreateDirectory(ScreenCapture.TempDir);
                File.WriteAllText(HudActiveFlagPath, label ?? "active", new UTF8Encoding(false));
            }
            catch { }
        }

        private static void ClearSessionFlagFile()
        {
            try
            {
                if (File.Exists(HudActiveFlagPath)) File.Delete(HudActiveFlagPath);
            }
            catch { }
        }

        public static bool HudEnabled
        {
            get { return _hudEnabled; }
            set { _hudEnabled = value; }
        }

        public static void SyncConfig(PcConfigState cfg)
        {
            if (cfg == null) return;
            HudForm f = _form;
            if (f == null || !f.IsHandleCreated) return;
            bool wantHotkeys = cfg.Enabled && cfg.GlobalSummonEnabled;
            try
            {
                f.BeginInvoke((MethodInvoker)delegate
                {
                    try
                    {
                        f.SyncHotkeys(wantHotkeys);
                        if (!cfg.Enabled || !cfg.HudEnabled) f.HidePill();
                    }
                    catch { }
                });
            }
            catch { }
        }

        public static void EnsureStarted(BackgroundRadar radar, Uia3Engine uia)
        {
            if (_uiThread != null) return;
            Start(radar, uia);
        }

        public static void Start(BackgroundRadar radar, Uia3Engine uia)
        {
            lock (_initLock)
            {
                if (_uiThread != null) return;
                ManualResetEventSlim ready = new ManualResetEventSlim(false);
                _uiThread = new Thread(delegate()
                {
                    try
                    {
                        _form = new HudForm(radar, uia);
                        _ripple = new RippleForm();
                        IntPtr h = _form.Handle; // force handle creation & hotkey registration
                        IntPtr hr = _ripple.Handle;
                        NativeWin32.ShowWindow(h, NativeWin32.SW_HIDE);
                        NativeWin32.ShowWindow(hr, NativeWin32.SW_HIDE);
                        ready.Set();
                        Application.Run();
                    }
                    catch
                    {
                        ready.Set();
                    }
                });
                _uiThread.IsBackground = true;
                _uiThread.SetApartmentState(ApartmentState.STA);
                _uiThread.Start();
                ready.Wait(800);
            }
        }

        public static void ShowClickRipple(int screenX, int screenY, string button)
        {
            PcConfigState cfg = PcConfig.Current;
            if (!cfg.Enabled || !cfg.HudEnabled || !_hudEnabled) return;
            RippleForm rf = _ripple;
            if (rf == null || !rf.IsHandleCreated) return;
            try
            {
                rf.BeginInvoke((MethodInvoker)delegate
                {
                    try { rf.Trigger(screenX, screenY, button); } catch { }
                });
            }
            catch { }
        }

        public static void ShowSessionStatus(string text, int keepAliveMs)
        {
            PcConfigState cfg = PcConfig.Current;
            if (!cfg.Enabled || !cfg.HudEnabled || !_hudEnabled || string.IsNullOrEmpty(text)) return;
            HudForm f = _form;
            if (f == null || !f.IsHandleCreated) return;
            int ttl = keepAliveMs > 0 ? keepAliveMs : 15000;
            try
            {
                f.BeginInvoke((MethodInvoker)delegate
                {
                    try { f.RenderPill(text, ttl, false); } catch { }
                });
            }
            catch { }
        }

        public static void ShowStatus(string text, int autoHideMs)
        {
            PcConfigState cfg = PcConfig.Current;
            if (!cfg.Enabled || !cfg.HudEnabled || !_hudEnabled || string.IsNullOrEmpty(text)) return;
            HudForm f = _form;
            if (f == null || !f.IsHandleCreated) return;
            try
            {
                f.BeginInvoke((MethodInvoker)delegate
                {
                    try { f.RenderPill(text, autoHideMs, false); } catch { }
                });
            }
            catch { }
        }

        public static void Hide()
        {
            ClearSessionFlagFile();
            HudForm f = _form;
            if (f == null || !f.IsHandleCreated) return;
            try
            {
                f.BeginInvoke((MethodInvoker)delegate
                {
                    try { f.HidePill(); } catch { }
                });
            }
            catch { }
        }

        public static bool SuspendForCapture()
        {
            // On Windows 10 2004+ / Windows 11, WDA_EXCLUDEFROMCAPTURE hides HUD & ripple from BitBlt natively at 0.00ms with zero VSync stall!
            if (_hudExcluded && _rippleExcluded) return false;
            HudForm f = _form;
            RippleForm rf = _ripple;
            bool pillVis = !_hudExcluded && (f != null && f.IsHandleCreated && f.IsPillVisible);
            bool ripVis = !_rippleExcluded && (rf != null && rf.IsHandleCreated && rf.IsRippleVisible);
            if (!pillVis && !ripVis) return false;
            try
            {
                f.Invoke((MethodInvoker)delegate
                {
                    if (pillVis && f != null) f.SetCaptureSuspend(true);
                    if (ripVis && rf != null) rf.SetCaptureSuspend(true);
                });
                try { DwmFlush(); } catch { }
                return true;
            }
            catch { return false; }
        }

        public static void ResumeAfterCapture()
        {
            HudForm f = _form;
            RippleForm rf = _ripple;
            if (f == null || !f.IsHandleCreated) return;
            try
            {
                f.BeginInvoke((MethodInvoker)delegate
                {
                    if (f != null) f.SetCaptureSuspend(false);
                    if (rf != null) rf.SetCaptureSuspend(false);
                });
            }
            catch { }
        }

        public static Dictionary<string, object> TriggerGlobalOsSummon(bool withVoice, BackgroundRadar radar, Uia3Engine uia)
        {
            long nowTicks = DateTime.UtcNow.Ticks;
            long prev = Interlocked.Exchange(ref _lastSummonTicks, nowTicks);
            if (new TimeSpan(nowTicks - prev).TotalMilliseconds < 350.0)
                return null;

            try
            {
                List<WindowInfo> wins = NativeWin32.ListWindows();
                long fg = NativeWin32.GetForegroundWindow().ToInt64();
                WindowInfo target = null;

                for (int i = 0; i < wins.Count; i++)
                {
                    if (wins[i].Hwnd == fg) { target = wins[i]; break; }
                }

                // If Antigravity is already focused, grab the last external desktop window!
                if (target != null && (target.ProcessName ?? "").IndexOf("antigravity", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    long extHwnd = radar != null ? radar.LastExternalHwnd : 0;
                    WindowInfo extWin = null;
                    if (extHwnd != 0)
                    {
                        for (int i = 0; i < wins.Count; i++)
                        {
                            if (wins[i].Hwnd == extHwnd) { extWin = wins[i]; break; }
                        }
                    }
                    if (extWin == null)
                    {
                        for (int i = 0; i < wins.Count; i++)
                        {
                            if (!wins[i].IsMinimized && (wins[i].ProcessName ?? "").IndexOf("antigravity", StringComparison.OrdinalIgnoreCase) < 0)
                            {
                                extWin = wins[i];
                                break;
                            }
                        }
                    }
                    if (extWin != null) target = extWin;
                }

                long captureHwnd = target != null ? target.Hwnd : 0;
                CaptureResult shot = ScreenCapture.SaveAnnotatedScreenshot(captureHwnd, null, false, false, 1280, 80, null, true, true);
                List<ExplorerWindowState> exp = OsFusionEngine.GetExplorerWindows(0);
                List<string> selectedFiles = new List<string>();
                for (int i = 0; i < exp.Count; i++)
                {
                    for (int j = 0; j < exp[i].SelectedFiles.Count && selectedFiles.Count < 20; j++)
                        selectedFiles.Add(exp[i].SelectedFiles[j]);
                }

                string selText = "";
                if (uia != null && captureHwnd != 0)
                {
                    selText = uia.ReadFocusedSelectionText(captureHwnd) ?? "";
                }

                Dictionary<string, object> payload = new Dictionary<string, object>();
                payload["id"] = "summon_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff");
                payload["createdAt"] = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                payload["withVoice"] = withVoice;
                payload["hwnd"] = captureHwnd;
                payload["windowTitle"] = target != null ? target.Title : "Экран Windows";
                payload["processName"] = target != null ? target.ProcessName : "";
                if (target != null)
                {
                    payload["rect"] = new int[] { target.Left, target.Top, target.Right - target.Left, target.Bottom - target.Top };
                }
                payload["screenshotPath"] = shot.Path;
                if (!string.IsNullOrEmpty(shot.Base64Jpeg))
                {
                    payload["dataUrl"] = "data:image/jpeg;base64," + shot.Base64Jpeg;
                }
                payload["selectedFiles"] = selectedFiles;
                payload["selectedText"] = selText;

                string envUserData = Environment.GetEnvironmentVariable("AGY_STUDIO_USER_DATA");
                string agyDir = !string.IsNullOrEmpty(envUserData)
                    ? envUserData
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Antigravity");
                Directory.CreateDirectory(agyDir);

                // Lightweight metadata file (no base64 image) for 0.05ms PreInvocation hook pickup
                Dictionary<string, object> agentMeta = new Dictionary<string, object>(payload);
                agentMeta.Remove("dataUrl");
                string agentMetaPath = Path.Combine(agyDir, "rudex_os_summon_agent.json");
                string tmpMeta = agentMetaPath + ".tmp";
                File.WriteAllText(tmpMeta, JsonLite.Serialize(agentMeta), new UTF8Encoding(false));
                if (File.Exists(agentMetaPath)) { try { File.Delete(agentMetaPath); } catch { } }
                File.Move(tmpMeta, agentMetaPath);

                // Rich UI payload with inline JPEG dataUrl for Rudex Studio Electron composer attachment
                string summonPath = Path.Combine(agyDir, "rudex_os_summon.json");
                string tmp = summonPath + ".tmp";
                File.WriteAllText(tmp, JsonLite.Serialize(payload), new UTF8Encoding(false));
                if (File.Exists(summonPath))
                {
                    try { File.Delete(summonPath); } catch { }
                }
                File.Move(tmp, summonPath);

                // Focus Antigravity window immediately
                for (int i = 0; i < wins.Count; i++)
                {
                    if ((wins[i].ProcessName ?? "").IndexOf("antigravity", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        NativeWin32.FocusWindow(new IntPtr(wins[i].Hwnd));
                        break;
                    }
                }

                ShowStatus(withVoice ? "Окно захвачено + Голос ВКЛ" : "Окно передано в Antigravity", 1800);
                return payload;
            }
            catch
            {
                return null;
            }
        }
    }
}
